import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, type Schema } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Load Firebase public config for verifying Firebase ID tokens & Firestore REST quota enforcement
let firebaseWebApiKey = '';
let firebaseProjectId = '';
let firestoreDatabaseId = '(default)';
try {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    firebaseWebApiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
    firebaseProjectId = typeof parsed.projectId === 'string' ? parsed.projectId : '';
    firestoreDatabaseId =
      typeof parsed.firestoreDatabaseId === 'string' && parsed.firestoreDatabaseId.trim()
        ? parsed.firestoreDatabaseId.trim()
        : '(default)';
  }
} catch (err) {
  console.error('Error reading firebase-applet-config.json:', err);
}

// Server-side Gemini client (API key stays strictly on the server)
const GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Short-lived response cache (15 min, max 50 entries) to avoid redundant Gemini quota calls on identical requests
const generateCache = new Map<string, { content: unknown; expiresAt: number }>();
const GENERATE_CACHE_TTL_MS = 15 * 60 * 1000;

function buildGenerateCacheKey(moduleType: string, config: Record<string, unknown>): string {
  const normalize = (v: unknown) => String(v ?? '').trim().toLowerCase();
  return JSON.stringify([
    moduleType,
    normalize(config.subject),
    normalize(config.topic),
    normalize(config.level),
    normalize(config.difficulty),
    normalize(config.duration),
    normalize(config.studentAge),
    Number(config.studentCount || 25),
    normalize(config.learningObjective),
    normalize(config.extraInstructions),
  ]);
}

function getCachedGeneration(key: string): unknown | null {
  const entry = generateCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    generateCache.delete(key);
    return null;
  }
  return entry.content;
}

function setCachedGeneration(key: string, content: unknown): void {
  if (generateCache.size >= 50) {
    const oldestKey = generateCache.keys().next().value;
    if (oldestKey !== undefined) generateCache.delete(oldestKey);
  }
  generateCache.set(key, { content, expiresAt: Date.now() + GENERATE_CACHE_TTL_MS });
}

function parseGeminiErrorInfo(err: unknown): {
  isQuota: boolean;
  isDailyQuota: boolean;
  isAuthError: boolean;
  retryDelaySec: number;
  message: string;
} {
  const message = err instanceof Error ? err.message : String(err ?? '');
  const isQuota = message.includes('429') || message.includes('RESOURCE_EXHAUSTED');
  const retryMatch = message.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  const retryDelaySec = retryMatch ? Math.ceil(Number(retryMatch[1])) : 0;
  const isDailyQuota =
    isQuota &&
    (message.includes('RequestsPerDay') ||
      message.includes('per day') ||
      retryDelaySec > 120);
  const isAuthError =
    message.includes('API_KEY_INVALID') ||
    message.includes('403') ||
    message.includes('PERMISSION_DENIED');
  return { isQuota, isDailyQuota, isAuthError, retryDelaySec, message };
}

async function callGeminiWithBackoff<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const info = parseGeminiErrorInfo(err);
    // Retry once automatically ONLY for short per-minute bursts, never for daily quota exhaustion
    if (info.isQuota && !info.isDailyQuota && info.retryDelaySec > 0 && info.retryDelaySec <= 15) {
      await new Promise((resolve) => setTimeout(resolve, (info.retryDelaySec + 1) * 1000));
      return fn();
    }
    throw err;
  }
}

function respondGeminiError(
  res: Response,
  endpoint: string,
  err: unknown,
  fallbackMessage: string
): void {
  const info = parseGeminiErrorInfo(err);
  if (info.isQuota) {
    console.warn(`[AULALISTA] ${endpoint} cuota Gemini alcanzada (${info.isDailyQuota ? 'diaria' : 'por minuto'}).`);
    res.status(429).json({
      error: info.isDailyQuota
        ? 'Se alcanzó el límite diario gratuito de solicitudes de Gemini API. Espera a que se restablezca la cuota o configura una clave con facturación en Settings > Secrets.'
        : 'Se alcanzó temporalmente el límite por minuto de Gemini. Espera unos segundos e intenta nuevamente.',
    });
    return;
  }
  if (info.isAuthError) {
    console.warn(`[AULALISTA] ${endpoint} clave GEMINI_API_KEY inválida o sin permisos.`);
    res.status(503).json({
      error: 'Verifica tu clave GEMINI_API_KEY en el panel Settings > Secrets.',
    });
    return;
  }
  console.error(`Gemini ${endpoint} error:`, err);
  res.status(500).json({ error: fallbackMessage });
}

// In-memory rate limiter per authenticated UID (20 requests per minute)
const rateBucket = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const entry = rateBucket.get(uid);
  if (!entry || now > entry.resetAt) {
    rateBucket.set(uid, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 20) {
    return false;
  }
  entry.count += 1;
  return true;
}

interface AuthenticatedRequest extends Request {
  user?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    authTimeSec: number;
    idToken: string;
  };
}

function decodeVerifiedJwtAuthTime(idToken: string): number {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return 0;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8')) as {
      auth_time?: number;
    };
    return typeof payload.auth_time === 'number' ? payload.auth_time : 0;
  } catch {
    return 0;
  }
}

async function verifyFirebaseAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sesión no autenticada. Inicia sesión para continuar.' });
      return;
    }
    const idToken = authHeader.slice(7).trim();
    if (!idToken || idToken.length > 4096) {
      res.status(401).json({ error: 'Token de sesión inválido.' });
      return;
    }
    if (!firebaseWebApiKey) {
      res.status(500).json({ error: 'Configuración de autenticación de Firebase incompleta en el servidor.' });
      return;
    }

    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Tu sesión expiró o no es válida. Vuelve a iniciar sesión.' });
      return;
    }

    const data = (await verifyRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const userRecord = data.users?.[0];
    if (!userRecord?.localId || !userRecord.emailVerified) {
      res.status(403).json({ error: 'Se requiere una cuenta con correo verificado para usar la IA.' });
      return;
    }

    if (!checkRateLimit(userRecord.localId)) {
      res.status(429).json({ error: 'Has realizado demasiadas solicitudes en un minuto. Espera unos segundos.' });
      return;
    }

    req.user = {
      uid: userRecord.localId,
      email: userRecord.email || '',
      emailVerified: Boolean(userRecord.emailVerified),
      authTimeSec: decodeVerifiedJwtAuthTime(idToken),
      idToken,
    };
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(500).json({ error: 'Error al verificar la sesión de usuario.' });
  }
}

// ============================================================
// AUTHORITATIVE SERVER CLOCK & MONTHLY QUOTA RENEWAL ENGINE
// ============================================================
interface AuthoritativeServerTime {
  serverNowMs: number;
  serverNowIso: string;
  currentCycleKey: string;
  nextRenewalIso: string;
  nextRenewalLabel: string;
  timezone: 'UTC';
}

function getAuthoritativeServerTime(nowMs = Date.now()): AuthoritativeServerTime {
  const now = new Date(nowMs);
  const year = now.getUTCFullYear();
  const monthIdx = now.getUTCMonth();
  const currentCycleKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  const nextMonth = new Date(Date.UTC(year, monthIdx + 1, 1, 0, 0, 0, 0));
  const nextRenewalLabel = nextMonth.toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return {
    serverNowMs: nowMs,
    serverNowIso: now.toISOString(),
    currentCycleKey,
    nextRenewalIso: nextMonth.toISOString(),
    nextRenewalLabel,
    timezone: 'UTC',
  };
}

let lastMonitoredCycleKey = getAuthoritativeServerTime().currentCycleKey;
let lastCycleCheckIso = new Date().toISOString();

function startMonthlyCycleMonitor(): void {
  const timer = setInterval(() => {
    const info = getAuthoritativeServerTime();
    lastCycleCheckIso = info.serverNowIso;
    if (info.currentCycleKey !== lastMonitoredCycleKey) {
      console.log(
        `[AULALISTA] Nuevo ciclo mensual detectado por reloj del servidor: ${lastMonitoredCycleKey} -> ${info.currentCycleKey}`
      );
      lastMonitoredCycleKey = info.currentCycleKey;
    }
  }, 60_000);
  timer.unref();
}

interface FirestoreFieldValue {
  stringValue?: string;
  integerValue?: string;
  booleanValue?: boolean;
}

function readFsString(fields: Record<string, FirestoreFieldValue> | undefined, key: string): string {
  const val = fields?.[key]?.stringValue;
  return typeof val === 'string' ? val : '';
}

function readFsInt(fields: Record<string, FirestoreFieldValue> | undefined, key: string): number {
  const raw = fields?.[key]?.integerValue;
  const parsed = raw !== undefined ? Number.parseInt(raw, 10) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function readFsBool(fields: Record<string, FirestoreFieldValue> | undefined, key: string): boolean {
  return fields?.[key]?.booleanValue === true;
}

interface QuotaCheckResult {
  allowed: boolean;
  statusCode: number;
  error?: string;
  code?: string;
  renewed: boolean;
  licenseStatus: string;
  aiMonthlyLimit: number;
  aiBonusCredits: number;
  aiUsedCount: number;
  remainingQuota: number;
  usageCycleKey: string;
  serverTime: AuthoritativeServerTime;
}

/**
 * Authoritatively reads the caller's Firestore profile using their verified Firebase ID token,
 * enforces server-clock idempotent Day-1 monthly renewal for lifetime licenses ONLY (never trial),
 * and validates available quota before any AI generation or grading runs.
 */
async function ensureBackendQuotaAndAutoRenew(
  uid: string,
  idToken: string
): Promise<QuotaCheckResult> {
  const serverTime = getAuthoritativeServerTime();
  if (!firebaseProjectId) {
    return {
      allowed: true,
      statusCode: 200,
      renewed: false,
      licenseStatus: 'unknown',
      aiMonthlyLimit: 0,
      aiBonusCredits: 0,
      aiUsedCount: 0,
      remainingQuota: 0,
      usageCycleKey: serverTime.currentCycleKey,
      serverTime,
    };
  }

  const dbPath = `projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(
    firestoreDatabaseId
  )}/documents`;
  const userDocName = `projects/${firebaseProjectId}/databases/${firestoreDatabaseId}/documents/users/${uid}`;
  const userDocUrl = `https://firestore.googleapis.com/v1/${dbPath}/users/${encodeURIComponent(uid)}`;

  const docRes = await fetch(userDocUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
  });

  if (!docRes.ok) {
    return {
      allowed: false,
      statusCode: 403,
      code: 'PROFILE_UNAVAILABLE',
      error: 'No se pudo verificar tu cuenta docente en el servidor. Recarga e intenta de nuevo.',
      renewed: false,
      licenseStatus: 'unknown',
      aiMonthlyLimit: 0,
      aiBonusCredits: 0,
      aiUsedCount: 0,
      remainingQuota: 0,
      usageCycleKey: '',
      serverTime,
    };
  }

  const docJson = (await docRes.json()) as { fields?: Record<string, FirestoreFieldValue> };
  const fields = docJson.fields;
  const licenseStatus = readFsString(fields, 'licenseStatus');
  const role = readFsString(fields, 'role');
  const aiMonthlyLimit = readFsInt(fields, 'aiMonthlyLimit');
  const aiBonusCredits = readFsInt(fields, 'aiBonusCredits');
  let aiUsedCount = readFsInt(fields, 'aiUsedCount');
  let usageCycleKey = readFsString(fields, 'usageCycleKey');
  const trialUnlocked = readFsBool(fields, 'trialUnlocked');

  if (licenseStatus === 'revoked') {
    return {
      allowed: false,
      statusCode: 403,
      code: 'LICENSE_REVOKED',
      error: 'Tu licencia se encuentra suspendida. Contacta a soporte comercial al 310 570 5568.',
      renewed: false,
      licenseStatus,
      aiMonthlyLimit,
      aiBonusCredits,
      aiUsedCount,
      remainingQuota: 0,
      usageCycleKey,
      serverTime,
    };
  }

  // Enforce license gate on non-admin, non-lifetime, non-trialUnlocked accounts
  if (role !== 'admin' && licenseStatus !== 'lifetime' && !trialUnlocked) {
    const cfgUrl = `https://firestore.googleapis.com/v1/${dbPath}/systemConfig/global`;
    let requireLicense = true;
    try {
      const cfgRes = await fetch(cfgUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (cfgRes.ok) {
        const cfgJson = (await cfgRes.json()) as { fields?: Record<string, FirestoreFieldValue> };
        if (cfgJson.fields && 'requireLicenseToUse' in cfgJson.fields) {
          requireLicense = readFsBool(cfgJson.fields, 'requireLicenseToUse');
        }
      }
    } catch {
      // Default to strict license requirement
    }
    if (requireLicense) {
      return {
        allowed: false,
        statusCode: 403,
        code: 'LICENSE_REQUIRED',
        error: 'Se requiere una Licencia Vitalicia Personal o un enlace oficial de prueba activo.',
        renewed: false,
        licenseStatus,
        aiMonthlyLimit,
        aiBonusCredits,
        aiUsedCount,
        remainingQuota: 0,
        usageCycleKey,
        serverTime,
      };
    }
  }

  // Authoritative Idempotent Monthly Renewal: STRICTLY lifetime accounts ONLY, NEVER trial!
  let renewed = false;
  if (licenseStatus === 'lifetime' && usageCycleKey !== serverTime.currentCycleKey) {
    const commitUrl = `https://firestore.googleapis.com/v1/${dbPath}:commit`;
    const commitRes = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: userDocName,
              fields: {
                aiUsedCount: { integerValue: '0' },
                usageCycleKey: { stringValue: serverTime.currentCycleKey },
                deviceSwitchCount: { integerValue: '0' },
              },
            },
            updateMask: {
              fieldPaths: ['aiUsedCount', 'usageCycleKey', 'deviceSwitchCount'],
            },
            updateTransforms: [
              {
                fieldPath: 'updatedAt',
                setToServerValue: 'REQUEST_TIME',
              },
            ],
          },
        ],
      }),
    });

    if (commitRes.ok) {
      aiUsedCount = 0;
      usageCycleKey = serverTime.currentCycleKey;
      renewed = true;
    } else {
      // If another tab/device renewed concurrently at the same millisecond, re-read fresh doc
      const retryRes = await fetch(userDocUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (retryRes.ok) {
        const retryJson = (await retryRes.json()) as { fields?: Record<string, FirestoreFieldValue> };
        aiUsedCount = readFsInt(retryJson.fields, 'aiUsedCount');
        usageCycleKey = readFsString(retryJson.fields, 'usageCycleKey');
      }
    }
  }

  const totalQuota = aiMonthlyLimit + aiBonusCredits;
  const remainingQuota = Math.max(0, totalQuota - aiUsedCount);

  if (remainingQuota <= 0) {
    const exhaustedMessage =
      licenseStatus === 'lifetime'
        ? `Has utilizado tus ${totalQuota} créditos de este mes. Tu cupo de ${aiMonthlyLimit} créditos se renovará automáticamente el ${serverTime.nextRenewalLabel} sin pagos adicionales.`
        : `Has agotado tus ${totalQuota} generaciones de prueba gratuita. Activa tu Licencia Vitalicia Personal para obtener 200 créditos mensuales renovables.`;
    return {
      allowed: false,
      statusCode: 403,
      code: 'QUOTA_EXCEEDED',
      error: exhaustedMessage,
      renewed,
      licenseStatus,
      aiMonthlyLimit,
      aiBonusCredits,
      aiUsedCount,
      remainingQuota: 0,
      usageCycleKey,
      serverTime,
    };
  }

  return {
    allowed: true,
    statusCode: 200,
    renewed,
    licenseStatus,
    aiMonthlyLimit,
    aiBonusCredits,
    aiUsedCount,
    remainingQuota,
    usageCycleKey,
    serverTime,
  };
}

// ============================================================
// SERVER-SIDE QR SECURITY & GRADING SESSION ENGINE
// ============================================================
const GRADING_SESSION_SECRET =
  process.env.GRADING_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const GRADING_SESSION_TTL_MS = 15 * 60 * 1000; // 15 minutes

interface ServerSecurityState {
  failedAttempts: number;
  lockedUntilMs: number;
  minValidPinVersion: number;
  revokedBeforeMs: number;
}

const teacherSecurityState = new Map<string, ServerSecurityState>();

function getOrCreateSecurityState(uid: string): ServerSecurityState {
  const existing = teacherSecurityState.get(uid);
  if (existing) return existing;
  const created: ServerSecurityState = {
    failedAttempts: 0,
    lockedUntilMs: 0,
    minValidPinVersion: 1,
    revokedBeforeMs: 0,
  };
  teacherSecurityState.set(uid, created);
  return created;
}

function validateTeacherSecretFormat(secret: string, mode: 'pin' | 'password'): string | null {
  if (mode === 'pin') {
    if (!/^\d{4,8}$/.test(secret)) {
      return 'El PIN debe tener entre 4 y 8 dígitos numéricos.';
    }
    if (/^(\d)\1+$/.test(secret) || secret === '1234' || secret === '123456' || secret === '0000') {
      return 'Por seguridad, evita PINs triviales como 1234 o dígitos repetidos.';
    }
    return null;
  }
  if (secret.length < 6 || secret.length > 32) {
    return 'La contraseña de seguridad QR debe tener entre 6 y 32 caracteres.';
  }
  return null;
}

const PBKDF2_PREFIX = 'pbkdf2$';
const PBKDF2_ITERATIONS = 210000;
const PBKDF2_KEYLEN = 32;

function hashTeacherSecret(secret: string): { pinHash: string; pinSalt: string } {
  const pinSalt = crypto.randomBytes(16).toString('hex');
  const derivedHex = crypto
    .pbkdf2Sync(secret, pinSalt, PBKDF2_ITERATIONS, PBKDF2_KEYLEN, 'sha256')
    .toString('hex');
  return { pinHash: `${PBKDF2_PREFIX}${derivedHex}`, pinSalt };
}

function verifyTeacherSecret(secret: string, salt: string, expectedHash: string): boolean {
  try {
    if (!salt || !expectedHash || salt.length < 32 || expectedHash.length < 64) {
      return false;
    }
    if (expectedHash.startsWith(PBKDF2_PREFIX)) {
      const expectedHex = expectedHash.slice(PBKDF2_PREFIX.length);
      const derived = crypto.pbkdf2Sync(secret, salt, PBKDF2_ITERATIONS, PBKDF2_KEYLEN, 'sha256');
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    }
    // Legacy scrypt format backward compatibility
    const derived = crypto.scryptSync(secret, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signGradingSessionToken(uid: string, pinVersion: number): { token: string; expiresAtMs: number } {
  const issuedAtMs = Date.now();
  const expiresAtMs = issuedAtMs + GRADING_SESSION_TTL_MS;
  const payloadObj = { uid, pv: pinVersion, iat: issuedAtMs, exp: expiresAtMs };
  const encodedPayload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', GRADING_SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return { token: `${encodedPayload}.${sig}`, expiresAtMs };
}

function verifyGradingSessionToken(
  token: string,
  expectedUid: string
): { valid: boolean; reason?: string } {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return { valid: false, reason: 'Token de calificación malformado.' };
    const [encodedPayload, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', GRADING_SESSION_SECRET)
      .update(encodedPayload)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false, reason: 'Firma de sesión de calificación inválida.' };
    }
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as {
      uid?: string;
      pv?: number;
      iat?: number;
      exp?: number;
    };
    const now = Date.now();
    if (!payload.uid || payload.uid !== expectedUid) {
      return { valid: false, reason: 'La sesión de calificación no pertenece a este docente.' };
    }
    if (!payload.exp || now > payload.exp) {
      return { valid: false, reason: 'Tu autorización PIN expiró. Valida tu PIN nuevamente.' };
    }
    const state = getOrCreateSecurityState(expectedUid);
    if (state.lockedUntilMs > now) {
      return { valid: false, reason: 'Acceso bloqueado temporalmente por intentos sospechosos.' };
    }
    if ((payload.pv || 0) < state.minValidPinVersion || (payload.iat || 0) < state.revokedBeforeMs) {
      return { valid: false, reason: 'La sesión fue revocada. Ingresa tu PIN actual.' };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'No se pudo validar la sesión de calificación.' };
  }
}

function verifyGradingSessionMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({ error: 'Sesión docente no autenticada.' });
    return;
  }
  const sessionToken = String(req.headers['x-grading-session'] || '').trim();
  if (!sessionToken) {
    res.status(403).json({
      code: 'PIN_REQUIRED',
      error: 'Debes validar tu PIN o contraseña de seguridad QR antes de calificar.',
    });
    return;
  }
  const check = verifyGradingSessionToken(sessionToken, uid);
  if (!check.valid) {
    res.status(403).json({
      code: 'PIN_SESSION_INVALID',
      error: check.reason || 'Sesión de calificación inválida o expirada.',
    });
    return;
  }
  next();
}

const diagramSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Título corto del esquema conceptual.' },
    subtitle: { type: Type.STRING, description: 'Subtítulo breve del mapa o secuencia.' },
    nodes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING, description: 'Concepto o paso principal (máx. 5 palabras).' },
          detail: { type: Type.STRING, description: 'Explicación breve de 1 línea.' },
        },
        required: ['label', 'detail'],
      },
      description: 'Entre 4 y 5 nodos clave del esquema visual educativo.',
    },
  },
  required: ['title', 'subtitle', 'nodes'],
};

function getSchemaForModule(moduleType: string): Schema {
  switch (moduleType) {
    case 'clase':
      return {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          estimatedDuration: { type: Type.STRING },
          objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
          introduction: { type: Type.STRING },
          explanations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                heading: { type: Type.STRING },
                explanation: { type: Type.STRING },
                keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['heading', 'explanation', 'keyPoints'],
            },
          },
          examples: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                scenario: { type: Type.STRING },
                walkthrough: { type: Type.STRING },
              },
              required: ['title', 'scenario', 'walkthrough'],
            },
          },
          activities: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                duration: { type: Type.STRING },
                modality: { type: Type.STRING },
                instructions: { type: Type.STRING },
              },
              required: ['name', 'duration', 'modality', 'instructions'],
            },
          },
          materialsNeeded: { type: Type.ARRAY, items: { type: Type.STRING } },
          conclusion: { type: Type.STRING },
          diagram: diagramSchema,
        },
        required: [
          'title',
          'summary',
          'estimatedDuration',
          'objectives',
          'introduction',
          'explanations',
          'examples',
          'activities',
          'materialsNeeded',
          'conclusion',
          'diagram',
        ],
      };

    case 'taller':
      return {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          introduction: { type: Type.STRING },
          generalInstructions: { type: Type.ARRAY, items: { type: Type.STRING } },
          estimatedDuration: { type: Type.STRING },
          exercises: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                category: { type: Type.STRING },
                prompt: { type: Type.STRING },
                responseLines: { type: Type.INTEGER },
                points: { type: Type.INTEGER },
              },
              required: ['number', 'category', 'prompt', 'responseLines', 'points'],
            },
          },
          rubric: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                criterion: { type: Type.STRING },
                excellent: { type: Type.STRING },
                good: { type: Type.STRING },
                needsWork: { type: Type.STRING },
              },
              required: ['criterion', 'excellent', 'good', 'needsWork'],
            },
          },
          answerKey: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                exerciseNumber: { type: Type.INTEGER },
                solution: { type: Type.STRING },
                teacherTip: { type: Type.STRING },
              },
              required: ['exerciseNumber', 'solution', 'teacherTip'],
            },
          },
          diagram: diagramSchema,
        },
        required: [
          'title',
          'introduction',
          'generalInstructions',
          'estimatedDuration',
          'exercises',
          'rubric',
          'answerKey',
          'diagram',
        ],
      };

    case 'evaluacion':
      return {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          instructions: { type: Type.STRING },
          totalPoints: { type: Type.INTEGER },
          estimatedDuration: { type: Type.STRING },
          multipleChoice: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctOption: { type: Type.STRING },
                explanation: { type: Type.STRING },
                points: { type: Type.INTEGER },
              },
              required: ['number', 'question', 'options', 'correctOption', 'explanation', 'points'],
            },
          },
          trueFalse: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                statement: { type: Type.STRING },
                answer: { type: Type.BOOLEAN },
                justification: { type: Type.STRING },
                points: { type: Type.INTEGER },
              },
              required: ['number', 'statement', 'answer', 'justification', 'points'],
            },
          },
          openQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                question: { type: Type.STRING },
                expectedAnswer: { type: Type.STRING },
                gradingCriteria: { type: Type.STRING },
                responseLines: { type: Type.INTEGER },
                points: { type: Type.INTEGER },
              },
              required: ['number', 'question', 'expectedAnswer', 'gradingCriteria', 'responseLines', 'points'],
            },
          },
          diagram: diagramSchema,
        },
        required: [
          'title',
          'instructions',
          'totalPoints',
          'estimatedDuration',
          'multipleChoice',
          'trueFalse',
          'openQuestions',
          'diagram',
        ],
      };

    case 'presentacion':
      return {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          estimatedDuration: { type: Type.STRING },
          slides: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                slideNumber: { type: Type.INTEGER },
                title: { type: Type.STRING },
                layout: {
                  type: Type.STRING,
                  enum: ['portada', 'objetivos', 'contenido', 'ejemplo', 'actividad', 'cierre'],
                },
                bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                visualSuggestion: { type: Type.STRING },
                speakerNotes: { type: Type.STRING },
              },
              required: ['slideNumber', 'title', 'layout', 'bullets', 'visualSuggestion', 'speakerNotes'],
            },
          },
          diagram: diagramSchema,
        },
        required: ['title', 'subtitle', 'estimatedDuration', 'slides', 'diagram'],
      };

    case 'guia':
    default:
      return {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          estimatedDuration: { type: Type.STRING },
          introduction: { type: Type.STRING },
          learningGoals: { type: Type.ARRAY, items: { type: Type.STRING } },
          conceptualSections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                body: { type: Type.STRING },
                summaryTable: {
                  type: Type.OBJECT,
                  properties: {
                    headers: { type: Type.ARRAY, items: { type: Type.STRING } },
                    rows: {
                      type: Type.ARRAY,
                      items: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                  },
                  required: ['headers', 'rows'],
                },
              },
              required: ['title', 'body'],
            },
          },
          guidedPractice: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                prompt: { type: Type.STRING },
                responseLines: { type: Type.INTEGER },
              },
              required: ['number', 'prompt', 'responseLines'],
            },
          },
          selfAssessment: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendedResources: { type: Type.ARRAY, items: { type: Type.STRING } },
          diagram: diagramSchema,
        },
        required: [
          'title',
          'subtitle',
          'estimatedDuration',
          'introduction',
          'learningGoals',
          'conceptualSections',
          'guidedPractice',
          'selfAssessment',
          'recommendedResources',
          'diagram',
        ],
      };
  }
}

function buildModulePrompt(moduleType: string, config: Record<string, unknown>): string {
  const subject = String(config.subject || '').slice(0, 100);
  const topic = String(config.topic || '').slice(0, 200);
  const level = String(config.level || '').slice(0, 80);
  const studentAge = String(config.studentAge || '').slice(0, 40);
  const studentCount = Number(config.studentCount || 25);
  const duration = String(config.duration || '60 minutos').slice(0, 60);
  const difficulty = String(config.difficulty || 'Intermedia').slice(0, 40);
  const learningObjective = String(config.learningObjective || '').slice(0, 600);
  const extraInstructions = String(config.extraInstructions || '').slice(0, 1000);

  const moduleDirectives: Record<string, string> = {
    clase:
      'Diseña una CLASE COMPLETA lista para dictar: 3-4 objetivos medibles, introducción motivadora, 3-4 explicaciones claras por subtema con puntos clave, 2-3 ejemplos concretos aplicados al contexto latinoamericano/colombiano, 2-3 actividades prácticas adaptadas al tamaño del grupo con tiempos definidos, materiales requeridos, conclusión y esquema visual de 4-5 nodos.',
    taller:
      'Diseña un TALLER PRÁCTICO imprimible: introducción breve, 4-5 instrucciones generales claras, 6 ejercicios variados y graduados (comprensión, aplicación, análisis y creación) con número sugerido de líneas para responder (3 a 6) y puntaje, una rúbrica de 3-4 criterios en tabla, un SOLUCIONARIO DETALLADO completo para cada ejercicio con consejos pedagógicos para el profesor, y un esquema visual de 4-5 nodos.',
    evaluacion:
      'Diseña una EVALUACIÓN ACADÉMICA rigurosa y justa: instrucciones claras, 5 preguntas de selección múltiple (con 4 opciones rotuladas A, B, C, D, opción correcta y retroalimentación), 4 enunciados de verdadero o falso (con respuesta booleana y justificación), 3 preguntas abiertas con respuesta esperada, criterios de calificación y líneas para escribir, puntaje total coherente, y un esquema visual de 4-5 nodos.',
    presentacion:
      'Diseña una PRESENTACIÓN EDUCATIVA DE 8 DIAPOSITIVAS lista para proyectar en clase: incluye portada, objetivos, 3-4 diapositivas de contenido claro (máx. 4 viñetas concisas por diapositiva), 1 diapositiva de ejemplo resuelto, 1 diapositiva de actividad en aula y 1 de cierre. Incluye sugerencia visual y notas completas del presentador (guion para el docente) en cada diapositiva, más un esquema visual de 4-5 nodos.',
    guia:
      'Diseña una GUÍA DE APRENDIZAJE PROFESIONAL lista para imprimir: portada/subtítulo, introducción, metas de aprendizaje, 3 secciones conceptuales profundas (incluye al menos 2 tablas comparativas o resumen estructuradas en summaryTable), 5 ejercicios de práctica guiada con líneas para responder, lista de verificación de autoevaluación (5 ítems), recursos recomendados y esquema visual de 4-5 nodos.',
  };

  return `
Actúa como un especialista senior en pedagogía, diseño curricular, formación técnica, tecnológica, profesional y didáctica en español para Colombia y Latinoamérica.
Crea un material educativo de calidad comercial listo para usar inmediatamente en clase, taller o formación práctica.

PARÁMETROS DE CONFIGURACIÓN:
- Asignatura o especialidad: ${subject}
- Tema central: ${topic}
- Nivel educativo: ${level}
- Edad aproximada de estudiantes: ${studentAge || 'Acorde al nivel educativo'}
- Cantidad de estudiantes: ${studentCount}
- Duración estimada: ${duration}
- Nivel de dificultad: ${difficulty}
- Objetivo de aprendizaje: ${learningObjective || 'Comprender y aplicar los fundamentos del tema con rigor y claridad.'}
- Instrucciones adicionales del docente: ${extraInstructions || 'Ninguna adicional.'}

TAREA ESPECÍFICA:
${moduleDirectives[moduleType] || moduleDirectives.clase}

REGLAS DE CALIDAD:
- Todo el contenido debe estar estrictamente enfocado en la asignatura o especialidad "${subject}", reflejando su nombre, terminología técnica/disciplinar real, procedimientos, normativas o casos prácticos propios de esa área en títulos, instrucciones, ejercicios, rúbricas y criterios de evaluación.
- Si "${subject}" corresponde a un área técnica, tecnológica, profesional u oficio (por ejemplo Mecánica, Criminalística, Electricidad, Electrónica, Seguridad y Salud en el Trabajo o cualquier especialidad personalizada), aplica rigor técnico, ejemplos reales de práctica profesional y criterios de desempeño acordes al área.
- Todo el contenido debe estar escrito en excelente español académico y técnico, claro, inclusivo y adaptado a la edad y nivel indicados.
- No uses texto de relleno, marcadores genéricos ni explicaciones superficiales; entrega contenido real, completo y útil.
- Responde únicamente con el objeto JSON solicitado según el esquema.
`.trim();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));

  // Health endpoint (exposes only boolean readiness, never secrets)
  app.get('/api/health', (_req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const geminiConfigured = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
    const serverTime = getAuthoritativeServerTime();
    res.json({
      status: 'ok',
      service: 'AULALISTA API',
      geminiConfigured,
      currentCycleKey: serverTime.currentCycleKey,
      nextRenewalIso: serverTime.nextRenewalIso,
    });
  });

  // Authoritative Server UTC Time & Monthly Renewal Cycle Endpoint (never relies on client clock)
  app.get('/api/system/server-time', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const info = getAuthoritativeServerTime();
    res.json({
      ...info,
      schedulerActive: true,
      lastCycleCheckIso,
    });
  });

  // Authoritative Server-Side Monthly Quota Check & Idempotent Auto-Renewal Endpoint
  app.post('/api/quota/check-renewal', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const result = await ensureBackendQuotaAndAutoRenew(req.user!.uid, req.user!.idToken);
      res.json({
        renewed: result.renewed,
        allowed: result.allowed,
        licenseStatus: result.licenseStatus,
        aiMonthlyLimit: result.aiMonthlyLimit,
        aiBonusCredits: result.aiBonusCredits,
        aiUsedCount: result.aiUsedCount,
        remainingQuota: result.remainingQuota,
        usageCycleKey: result.usageCycleKey,
        serverTime: result.serverTime,
      });
    } catch (err) {
      console.error('Error in /api/quota/check-renewal:', err);
      res.status(500).json({ error: 'No fue posible verificar el ciclo mensual en el servidor.' });
    }
  });

  // Server-side Gemini Educational Material Generator
  app.post('/api/ai/generate', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const quotaCheck = await ensureBackendQuotaAndAutoRenew(req.user!.uid, req.user!.idToken);
      if (!quotaCheck.allowed) {
        res.status(quotaCheck.statusCode).json({
          code: quotaCheck.code,
          error: quotaCheck.error,
          nextRenewalLabel: quotaCheck.serverTime.nextRenewalLabel,
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'El servicio de Gemini IA no tiene una clave configurada en el servidor. Configura GEMINI_API_KEY en Settings > Secrets.',
        });
        return;
      }

      const { moduleType, config } = req.body as {
        moduleType?: string;
        config?: Record<string, unknown>;
      };

      const validTypes = new Set(['clase', 'taller', 'evaluacion', 'presentacion', 'guia']);
      if (!moduleType || !validTypes.has(moduleType) || !config || typeof config !== 'object') {
        res.status(400).json({ error: 'Parámetros inválidos para generar el material educativo.' });
        return;
      }

      const subject = String(config.subject || '').trim();
      const topic = String(config.topic || '').trim();
      if (!subject || !topic) {
        res.status(400).json({ error: 'Debes indicar la asignatura y el tema antes de generar.' });
        return;
      }

      const cacheKey = buildGenerateCacheKey(moduleType, config);
      const cached = getCachedGeneration(cacheKey);
      if (cached) {
        res.json({ content: cached });
        return;
      }

      const prompt = buildModulePrompt(moduleType, config);
      const responseSchema = getSchemaForModule(moduleType);

      const response = await callGeminiWithBackoff(() =>
        ai.models.generateContent({
          model: GEMINI_TEXT_MODEL,
          contents: prompt,
          config: {
            systemInstruction:
              'Eres el motor pedagógico oficial de AULALISTA. Diseñas recursos docentes y de formación técnica o profesional de máxima calidad académica, claros, aplicables y 100% estructurados en español.',
            responseMimeType: 'application/json',
            responseSchema,
          },
        })
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini no devolvió contenido. Intenta nuevamente.' });
        return;
      }

      const content = JSON.parse(rawText);
      setCachedGeneration(cacheKey, content);
      res.json({ content });
    } catch (err: unknown) {
      respondGeminiError(
        res,
        '/api/ai/generate',
        err,
        'No fue posible generar el material con IA. Intenta nuevamente.'
      );
    }
  });

  // Server-side Gemini AI Educational Assistant (Multi-turn chat)
  app.post('/api/ai/assistant', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const quotaCheck = await ensureBackendQuotaAndAutoRenew(req.user!.uid, req.user!.idToken);
      if (!quotaCheck.allowed) {
        res.status(quotaCheck.statusCode).json({
          code: quotaCheck.code,
          error: quotaCheck.error,
          nextRenewalLabel: quotaCheck.serverTime.nextRenewalLabel,
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'El Asistente IA requiere configurar GEMINI_API_KEY en el servidor (Settings > Secrets).',
        });
        return;
      }

      const { message, subject, level, history } = req.body as {
        message?: string;
        subject?: string;
        level?: string;
        history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      };

      const cleanMessage = String(message || '').trim().slice(0, 4000);
      if (!cleanMessage) {
        res.status(400).json({ error: 'Escribe una consulta o solicitud para el asistente.' });
        return;
      }

      const safeHistory = Array.isArray(history)
        ? history.slice(-10).map((item) => ({
            role: item.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(item.text || '').slice(0, 3000) }],
          }))
        : [];

      const systemInstruction = `Eres el Asistente Educativo de AULALISTA ("Tu aliado inteligente para enseñar mejor").
Ayudas a profesores, instructores de formación técnica, tecnológica y profesional, docentes particulares, colegios, universidades y academias en TODAS las materias y especialidades.
Contexto actual del docente:
- Asignatura o especialidad seleccionada: ${String(subject || 'Todas las materias').slice(0, 100)}
- Nivel educativo preferido: ${String(level || 'General').slice(0, 80)}

Directrices:
- Responde siempre en español claro, práctico y pedagógico, utilizando terminología real y rigurosa propia de la especialidad seleccionada.
- Propón ejemplos concretos, dinámicas de aula o taller, explicaciones paso a paso, estrategias de evaluación y adaptaciones para distintos ritmos de aprendizaje.
- Usa formato Markdown limpio con subtítulos y listas cuando ayude a la lectura rápida del docente.`;

      const contents = [
        ...safeHistory,
        { role: 'user', parts: [{ text: cleanMessage }] },
      ];

      const response = await callGeminiWithBackoff(() =>
        ai.models.generateContent({
          model: GEMINI_TEXT_MODEL,
          contents,
          config: {
            systemInstruction,
          },
        })
      );

      const reply = (response.text ?? '').trim();
      if (!reply) {
        res.status(502).json({ error: 'El asistente no devolvió respuesta. Intenta nuevamente.' });
        return;
      }

      res.json({ reply });
    } catch (err: unknown) {
      respondGeminiError(
        res,
        '/api/ai/assistant',
        err,
        'Error al consultar el Asistente Educativo IA. Intenta de nuevo.'
      );
    }
  });

  // ============================================================
  // QR SECURITY PIN/PASSWORD & SERVER-SIDE GRADING ROUTES
  // ============================================================

  // 1. First-time PIN / Password Setup (Hashes on server with scrypt + random salt)
  app.post('/api/qr-security/setup', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const { secret, secretMode } = req.body as { secret?: string; secretMode?: 'pin' | 'password' };
    const mode: 'pin' | 'password' = secretMode === 'password' ? 'password' : 'pin';
    const cleanSecret = String(secret || '').trim();
    const validationErr = validateTeacherSecretFormat(cleanSecret, mode);
    if (validationErr) {
      res.status(400).json({ error: validationErr });
      return;
    }

    const { pinHash, pinSalt } = hashTeacherSecret(cleanSecret);
    const state = getOrCreateSecurityState(uid);
    state.failedAttempts = 0;
    state.lockedUntilMs = 0;
    state.minValidPinVersion = 1;

    const { token, expiresAtMs } = signGradingSessionToken(uid, 1);
    res.json({
      pinHash,
      pinSalt,
      secretMode: mode,
      pinVersion: 1,
      gradingSessionToken: token,
      expiresAtMs,
    });
  });

  // 2. Verify Teacher PIN / Password with Authoritative Server-Side Attempt Limits & Lockout
  app.post('/api/qr-security/verify', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const {
      secret,
      storedHash,
      storedSalt,
      pinVersion,
      storedFailedAttempts,
      storedLockedUntilMs,
      maxAttempts,
      lockoutMinutes,
    } = req.body as {
      secret?: string;
      storedHash?: string;
      storedSalt?: string;
      pinVersion?: number;
      storedFailedAttempts?: number;
      storedLockedUntilMs?: number;
      maxAttempts?: number;
      lockoutMinutes?: number;
    };

    const now = Date.now();
    const state = getOrCreateSecurityState(uid);
    const safeMax = Math.max(3, Math.min(10, Number(maxAttempts) || 5));
    const safeLockoutMin = Math.max(5, Math.min(60, Number(lockoutMinutes) || 15));
    const effectiveLockedUntil = Math.max(state.lockedUntilMs, Number(storedLockedUntilMs) || 0);

    if (effectiveLockedUntil > now) {
      state.lockedUntilMs = effectiveLockedUntil;
      const remainingSec = Math.ceil((effectiveLockedUntil - now) / 1000);
      res.status(423).json({
        verified: false,
        locked: true,
        lockedUntilMs: effectiveLockedUntil,
        failedAttempts: Math.max(state.failedAttempts, Number(storedFailedAttempts) || safeMax),
        remainingAttempts: 0,
        error: `Acceso bloqueado temporalmente por intentos fallidos. Intenta de nuevo en ${Math.ceil(
          remainingSec / 60
        )} min.`,
      });
      return;
    }

    // Lockout window expired -> reset in-memory counter if needed
    if (state.lockedUntilMs > 0 && state.lockedUntilMs <= now) {
      state.lockedUntilMs = 0;
      state.failedAttempts = 0;
    }

    const cleanSecret = String(secret || '').trim();
    const ok = verifyTeacherSecret(cleanSecret, String(storedSalt || ''), String(storedHash || ''));

    if (!ok) {
      const priorFailures =
        Number(storedLockedUntilMs) > 0 && Number(storedLockedUntilMs) <= now
          ? 0
          : Math.max(state.failedAttempts, Number(storedFailedAttempts) || 0);
      const nextFailures = priorFailures + 1;
      state.failedAttempts = nextFailures;

      if (nextFailures >= safeMax) {
        const lockedUntilMs = now + safeLockoutMin * 60 * 1000;
        state.lockedUntilMs = lockedUntilMs;
        res.status(423).json({
          verified: false,
          locked: true,
          lockedUntilMs,
          failedAttempts: nextFailures,
          remainingAttempts: 0,
          error: `Se alcanzó el límite de ${safeMax} intentos fallidos. El Calificador IA quedó bloqueado durante ${safeLockoutMin} minutos.`,
        });
        return;
      }

      const remainingAttempts = safeMax - nextFailures;
      res.status(401).json({
        verified: false,
        locked: false,
        lockedUntilMs: 0,
        failedAttempts: nextFailures,
        remainingAttempts,
        error: `PIN o contraseña incorrectos. Te quedan ${remainingAttempts} intento(s) antes del bloqueo temporal.`,
      });
      return;
    }

    // Verification succeeded
    const version = Math.max(1, Number(pinVersion) || 1);
    state.failedAttempts = 0;
    state.lockedUntilMs = 0;
    state.minValidPinVersion = Math.max(state.minValidPinVersion, version);

    const { token, expiresAtMs } = signGradingSessionToken(uid, version);
    res.json({
      verified: true,
      locked: false,
      failedAttempts: 0,
      lockedUntilMs: 0,
      gradingSessionToken: token,
      expiresAtMs,
    });
  });

  // 3. Change Teacher PIN / Password (Requires verifying current PIN first)
  app.post('/api/qr-security/change', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const {
      currentSecret,
      newSecret,
      newSecretMode,
      storedHash,
      storedSalt,
      currentPinVersion,
      storedFailedAttempts,
      storedLockedUntilMs,
      maxAttempts,
      lockoutMinutes,
    } = req.body as {
      currentSecret?: string;
      newSecret?: string;
      newSecretMode?: 'pin' | 'password';
      storedHash?: string;
      storedSalt?: string;
      currentPinVersion?: number;
      storedFailedAttempts?: number;
      storedLockedUntilMs?: number;
      maxAttempts?: number;
      lockoutMinutes?: number;
    };

    const now = Date.now();
    const state = getOrCreateSecurityState(uid);
    const safeMax = Math.max(3, Math.min(10, Number(maxAttempts) || 5));
    const safeLockoutMin = Math.max(5, Math.min(60, Number(lockoutMinutes) || 15));
    const effectiveLockedUntil = Math.max(state.lockedUntilMs, Number(storedLockedUntilMs) || 0);

    if (effectiveLockedUntil > now) {
      res.status(423).json({
        locked: true,
        lockedUntilMs: effectiveLockedUntil,
        error: 'Cuenta temporalmente bloqueada por intentos fallidos. Usa el restablecimiento seguro con Google o espera.',
      });
      return;
    }

    const ok = verifyTeacherSecret(
      String(currentSecret || '').trim(),
      String(storedSalt || ''),
      String(storedHash || '')
    );
    if (!ok) {
      const nextFailures = Math.max(state.failedAttempts, Number(storedFailedAttempts) || 0) + 1;
      state.failedAttempts = nextFailures;
      const lockedUntilMs = nextFailures >= safeMax ? now + safeLockoutMin * 60 * 1000 : 0;
      if (lockedUntilMs) state.lockedUntilMs = lockedUntilMs;
      res.status(lockedUntilMs ? 423 : 401).json({
        locked: Boolean(lockedUntilMs),
        lockedUntilMs,
        failedAttempts: nextFailures,
        error: lockedUntilMs
          ? `Límite de intentos excedido. Bloqueado por ${safeLockoutMin} minutos.`
          : 'El PIN o contraseña actual no es correcto.',
      });
      return;
    }

    const mode: 'pin' | 'password' = newSecretMode === 'password' ? 'password' : 'pin';
    const cleanNew = String(newSecret || '').trim();
    const validationErr = validateTeacherSecretFormat(cleanNew, mode);
    if (validationErr) {
      res.status(400).json({ error: validationErr });
      return;
    }

    const { pinHash, pinSalt } = hashTeacherSecret(cleanNew);
    const nextVersion = Math.max(1, Number(currentPinVersion) || 1) + 1;
    state.failedAttempts = 0;
    state.lockedUntilMs = 0;
    state.minValidPinVersion = nextVersion;

    const { token, expiresAtMs } = signGradingSessionToken(uid, nextVersion);
    res.json({
      pinHash,
      pinSalt,
      secretMode: mode,
      pinVersion: nextVersion,
      gradingSessionToken: token,
      expiresAtMs,
    });
  });

  // 4. Secure PIN Reset (Strictly requires fresh Google re-authentication within last 5 minutes)
  app.post('/api/qr-security/reset', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const authTimeSec = req.user!.authTimeSec;
    const nowSec = Math.floor(Date.now() / 1000);

    if (!authTimeSec || nowSec - authTimeSec > 300) {
      res.status(403).json({
        code: 'REAUTH_REQUIRED',
        error:
          'Por seguridad, debes volver a confirmar tu identidad con Google (reautenticación reciente) antes de restablecer tu PIN.',
      });
      return;
    }

    const { newSecret, newSecretMode, currentPinVersion } = req.body as {
      newSecret?: string;
      newSecretMode?: 'pin' | 'password';
      currentPinVersion?: number;
    };

    const mode: 'pin' | 'password' = newSecretMode === 'password' ? 'password' : 'pin';
    const cleanNew = String(newSecret || '').trim();
    const validationErr = validateTeacherSecretFormat(cleanNew, mode);
    if (validationErr) {
      res.status(400).json({ error: validationErr });
      return;
    }

    const { pinHash, pinSalt } = hashTeacherSecret(cleanNew);
    const nextVersion = Math.max(1, Number(currentPinVersion) || 1) + 1;
    const state = getOrCreateSecurityState(uid);
    state.failedAttempts = 0;
    state.lockedUntilMs = 0;
    state.minValidPinVersion = nextVersion;

    const { token, expiresAtMs } = signGradingSessionToken(uid, nextVersion);
    res.json({
      pinHash,
      pinSalt,
      secretMode: mode,
      pinVersion: nextVersion,
      gradingSessionToken: token,
      expiresAtMs,
    });
  });

  // 5. Revoke Active Grading Session (Lock Grader immediately)
  app.post('/api/qr-security/revoke-session', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const state = getOrCreateSecurityState(uid);
    state.revokedBeforeMs = Date.now();
    res.json({ revoked: true });
  });

  // ============================================================
  // ADMIN PANEL PASSKEY ROUTES (Private Administrator Lock)
  // ============================================================
  const ADMIN_MAX_ATTEMPTS = 5;
  const ADMIN_LOCKOUT_MS = 15 * 60 * 1000;

  function verifyEnvAdminPasscode(candidate: string): boolean {
    const envCode = process.env.ADMIN_PANEL_PASSCODE?.trim();
    if (!envCode) return false;
    const h1 = crypto.createHash('sha256').update(candidate).digest();
    const h2 = crypto.createHash('sha256').update(envCode).digest();
    return crypto.timingSafeEqual(h1, h2);
  }

  app.get('/api/admin-security/status', verifyFirebaseAuth, (_req: AuthenticatedRequest, res: Response) => {
    const envConfigured = Boolean(process.env.ADMIN_PANEL_PASSCODE?.trim());
    res.json({ envPasscodeConfigured: envConfigured });
  });

  app.post('/api/admin-security/setup', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const cleanPass = String((req.body as { passcode?: string }).passcode || '').trim();
    if (cleanPass.length < 6 || cleanPass.length > 40) {
      res.status(400).json({ error: 'La clave de administración debe tener entre 6 y 40 caracteres.' });
      return;
    }
    const { pinHash: passHash, pinSalt: passSalt } = hashTeacherSecret(cleanPass);
    const { token, expiresAtMs } = signGradingSessionToken(`admin:${uid}`, 1);
    res.json({
      passHash,
      passSalt,
      passVersion: 1,
      adminSessionToken: token,
      expiresAtMs,
    });
  });

  app.post('/api/admin-security/verify', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const {
      passcode,
      storedHash,
      storedSalt,
      passVersion,
      storedFailedAttempts,
      storedLockedUntilMs,
    } = req.body as {
      passcode?: string;
      storedHash?: string;
      storedSalt?: string;
      passVersion?: number;
      storedFailedAttempts?: number;
      storedLockedUntilMs?: number;
    };

    const now = Date.now();
    const state = getOrCreateSecurityState(`admin:${uid}`);
    const effectiveLockedUntil = Math.max(state.lockedUntilMs, Number(storedLockedUntilMs) || 0);

    if (effectiveLockedUntil > now) {
      state.lockedUntilMs = effectiveLockedUntil;
      const remainingMin = Math.ceil((effectiveLockedUntil - now) / 60000);
      res.status(423).json({
        verified: false,
        locked: true,
        lockedUntilMs: effectiveLockedUntil,
        failedAttempts: Math.max(state.failedAttempts, Number(storedFailedAttempts) || ADMIN_MAX_ATTEMPTS),
        remainingAttempts: 0,
        error: `Panel administrativo bloqueado temporalmente por intentos fallidos. Intenta en ${remainingMin} min o restablece con Google.`,
      });
      return;
    }

    if (state.lockedUntilMs > 0 && state.lockedUntilMs <= now) {
      state.lockedUntilMs = 0;
      state.failedAttempts = 0;
    }

    const cleanPass = String(passcode || '').trim();
    const envConfigured = Boolean(process.env.ADMIN_PANEL_PASSCODE?.trim());
    const ok = envConfigured
      ? verifyEnvAdminPasscode(cleanPass)
      : verifyTeacherSecret(cleanPass, String(storedSalt || ''), String(storedHash || ''));

    if (!ok) {
      const prior =
        Number(storedLockedUntilMs) > 0 && Number(storedLockedUntilMs) <= now
          ? 0
          : Math.max(state.failedAttempts, Number(storedFailedAttempts) || 0);
      const nextFailures = prior + 1;
      state.failedAttempts = nextFailures;

      if (nextFailures >= ADMIN_MAX_ATTEMPTS) {
        const lockedUntilMs = now + ADMIN_LOCKOUT_MS;
        state.lockedUntilMs = lockedUntilMs;
        res.status(423).json({
          verified: false,
          locked: true,
          lockedUntilMs,
          failedAttempts: nextFailures,
          remainingAttempts: 0,
          error: 'Se superó el límite de 5 intentos. El Panel Administrativo quedó bloqueado 15 minutos.',
        });
        return;
      }

      const remainingAttempts = ADMIN_MAX_ATTEMPTS - nextFailures;
      res.status(401).json({
        verified: false,
        locked: false,
        lockedUntilMs: 0,
        failedAttempts: nextFailures,
        remainingAttempts,
        error: `Clave de administración incorrecta. Te quedan ${remainingAttempts} intento(s).`,
      });
      return;
    }

    const version = Math.max(1, Number(passVersion) || 1);
    state.failedAttempts = 0;
    state.lockedUntilMs = 0;
    const { token, expiresAtMs } = signGradingSessionToken(`admin:${uid}`, version);
    res.json({
      verified: true,
      locked: false,
      failedAttempts: 0,
      lockedUntilMs: 0,
      adminSessionToken: token,
      expiresAtMs,
    });
  });

  app.post('/api/admin-security/change', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const { currentPasscode, newPasscode, storedHash, storedSalt, currentPassVersion } = req.body as {
      currentPasscode?: string;
      newPasscode?: string;
      storedHash?: string;
      storedSalt?: string;
      currentPassVersion?: number;
    };

    const ok = verifyTeacherSecret(
      String(currentPasscode || '').trim(),
      String(storedSalt || ''),
      String(storedHash || '')
    );
    if (!ok) {
      res.status(401).json({ error: 'La clave de administración actual es incorrecta.' });
      return;
    }

    const cleanNew = String(newPasscode || '').trim();
    if (cleanNew.length < 6 || cleanNew.length > 40) {
      res.status(400).json({ error: 'La nueva clave de administración debe tener entre 6 y 40 caracteres.' });
      return;
    }

    const { pinHash: passHash, pinSalt: passSalt } = hashTeacherSecret(cleanNew);
    const nextVersion = Math.max(1, Number(currentPassVersion) || 1) + 1;
    const state = getOrCreateSecurityState(`admin:${uid}`);
    state.failedAttempts = 0;
    state.lockedUntilMs = 0;
    const { token, expiresAtMs } = signGradingSessionToken(`admin:${uid}`, nextVersion);
    res.json({
      passHash,
      passSalt,
      passVersion: nextVersion,
      adminSessionToken: token,
      expiresAtMs,
    });
  });

  app.post('/api/admin-security/reset', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const authTimeSec = req.user!.authTimeSec;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!authTimeSec || nowSec - authTimeSec > 300) {
      res.status(403).json({
        code: 'REAUTH_REQUIRED',
        error: 'Confirma primero tu identidad reciente con Google para restablecer la clave de administración.',
      });
      return;
    }

    const { newPasscode, currentPassVersion } = req.body as {
      newPasscode?: string;
      currentPassVersion?: number;
    };
    const cleanNew = String(newPasscode || '').trim();
    if (cleanNew.length < 6 || cleanNew.length > 40) {
      res.status(400).json({ error: 'La nueva clave de administración debe tener entre 6 y 40 caracteres.' });
      return;
    }

    const { pinHash: passHash, pinSalt: passSalt } = hashTeacherSecret(cleanNew);
    const nextVersion = Math.max(1, Number(currentPassVersion) || 1) + 1;
    const state = getOrCreateSecurityState(`admin:${uid}`);
    state.failedAttempts = 0;
    state.lockedUntilMs = 0;
    const { token, expiresAtMs } = signGradingSessionToken(`admin:${uid}`, nextVersion);
    res.json({
      passHash,
      passSalt,
      passVersion: nextVersion,
      adminSessionToken: token,
      expiresAtMs,
    });
  });

  // 6. Server-Side Gemini AI Grading Endpoint (Requires BOTH Firebase Auth AND valid PIN Grading Session)
  app.post(
    '/api/ai/grade',
    verifyFirebaseAuth,
    verifyGradingSessionMiddleware,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const quotaCheck = await ensureBackendQuotaAndAutoRenew(req.user!.uid, req.user!.idToken);
        if (!quotaCheck.allowed) {
          res.status(quotaCheck.statusCode).json({
            code: quotaCheck.code,
            error: quotaCheck.error,
            nextRenewalLabel: quotaCheck.serverTime.nextRenewalLabel,
          });
          return;
        }

        const ai = getGeminiClient();
        if (!ai) {
          res.status(503).json({
            error:
              'El Calificador IA requiere configurar GEMINI_API_KEY en el servidor (Settings > Secrets).',
          });
          return;
        }

        const { evaluationTitle, subject, level, evaluationContent, studentLabel, studentResponses, sheetImageBase64, sheetImageMime } =
          req.body as {
            evaluationTitle?: string;
            subject?: string;
            level?: string;
            evaluationContent?: Record<string, unknown>;
            studentLabel?: string;
            studentResponses?: {
              multipleChoice?: Record<string, string>;
              trueFalse?: Record<string, string>;
              openQuestions?: Record<string, string>;
            };
            sheetImageBase64?: string;
            sheetImageMime?: string;
          };

        if (!evaluationContent || typeof evaluationContent !== 'object') {
          res.status(400).json({ error: 'Falta la estructura de la evaluación para calificar.' });
          return;
        }

        const cleanStudentLabel = String(studentLabel || 'Estudiante').trim().slice(0, 120);

        const gradingSchema: Schema = {
          type: Type.OBJECT,
          properties: {
            scoreEarned: { type: Type.NUMBER, description: 'Puntaje total obtenido por el estudiante.' },
            totalPoints: { type: Type.NUMBER, description: 'Puntaje máximo posible de la evaluación.' },
            percentage: { type: Type.NUMBER, description: 'Porcentaje de acierto de 0 a 100.' },
            gradeScale5: { type: Type.NUMBER, description: 'Nota equivalente en escala colombiana de 0.0 a 5.0.' },
            overallFeedback: {
              type: Type.STRING,
              description: 'Retroalimentación pedagógica constructiva para el profesor y el estudiante.',
            },
            itemResults: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  section: {
                    type: Type.STRING,
                    enum: ['multipleChoice', 'trueFalse', 'openQuestion'],
                  },
                  number: { type: Type.INTEGER },
                  studentAnswer: { type: Type.STRING },
                  expectedAnswer: { type: Type.STRING },
                  pointsEarned: { type: Type.NUMBER },
                  maxPoints: { type: Type.NUMBER },
                  isCorrect: { type: Type.BOOLEAN },
                  feedback: { type: Type.STRING },
                },
                required: [
                  'section',
                  'number',
                  'studentAnswer',
                  'expectedAnswer',
                  'pointsEarned',
                  'maxPoints',
                  'isCorrect',
                  'feedback',
                ],
              },
            },
          },
          required: [
            'scoreEarned',
            'totalPoints',
            'percentage',
            'gradeScale5',
            'overallFeedback',
            'itemResults',
          ],
        };

        const promptText = `
Actúa como un evaluador pedagógico riguroso y justo de AULALISTA.
Califica la entrega del estudiante comparándola estrictamente con la clave y criterios de la evaluación del docente.

EVALUACIÓN:
- Título: ${String(evaluationTitle || '').slice(0, 200)}
- Asignatura o especialidad: ${String(subject || '').slice(0, 100)}
- Nivel: ${String(level || '').slice(0, 80)}
- Estudiante / Código: ${cleanStudentLabel}

CLAVE Y PREGUNTAS DE LA EVALUACIÓN (JSON):
${JSON.stringify(evaluationContent).slice(0, 14000)}

RESPUESTAS REGISTRADAS DEL ESTUDIANTE (JSON):
${JSON.stringify(studentResponses || {}).slice(0, 8000)}

${
  sheetImageBase64
    ? 'ADJUNTO: También se incluye una fotografía de la hoja de respuestas del estudiante. Lee las respuestas manuscritas o marcadas en la imagen y combínalas con las respuestas registradas (prioriza la imagen si algún campo en texto está vacío).'
    : ''
}

REGLAS DE CALIFICACIÓN:
- Evalúa CADA pregunta de selección múltiple (multipleChoice), verdadero/falso (trueFalse) y preguntas abiertas (openQuestion).
- En preguntas abiertas, otorga puntaje parcial justo según los criterios de calificación (gradingCriteria) y la respuesta esperada.
- Calcula scoreEarned, totalPoints, percentage (0 a 100) y gradeScale5 (escala colombiana 0.0 a 5.0 con 1 decimal).
- Devuelve retroalimentación clara y formativa en español.
`.trim();

        const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
        if (sheetImageBase64 && typeof sheetImageBase64 === 'string') {
          const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
          const safeMime = allowedMimes.has(String(sheetImageMime)) ? String(sheetImageMime) : 'image/jpeg';
          const cleanBase64 = sheetImageBase64.replace(/^data:image\/\w+;base64,/, '');
          if (cleanBase64.length > 0 && cleanBase64.length <= 5_500_000) {
            parts.push({ inlineData: { mimeType: safeMime, data: cleanBase64 } });
          }
        }
        parts.push({ text: promptText });

        const response = await callGeminiWithBackoff(() =>
          ai.models.generateContent({
            model: GEMINI_TEXT_MODEL,
            contents: { parts },
            config: {
              systemInstruction:
                'Eres el Calificador oficial de AULALISTA. Calificas evaluaciones docentes con precisión matemática, equidad pedagógica y claridad en español.',
              responseMimeType: 'application/json',
              responseSchema: gradingSchema,
            },
          })
        );

        const raw = (response.text ?? '').trim();
        if (!raw) {
          res.status(502).json({ error: 'Gemini no devolvió resultados de calificación. Intenta de nuevo.' });
          return;
        }

        const result = JSON.parse(raw);
        res.json({ result });
      } catch (err) {
        respondGeminiError(
          res,
          '/api/ai/grade',
          err,
          'No fue posible completar la calificación con IA. Intenta nuevamente.'
        );
      }
    }
  );

  // Serve Vite dev middleware in development or static dist in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ...(disableHmr ? { ws: false } : {}),
      },
      appType: 'spa',
    });

    if (disableHmr) {
      // Serve a zero-WebSocket /@vite/client shim when DISABLE_HMR=true so Vite CSS/React modules
      // load cleanly without attempting wss://...:24678 connections that throw unhandled rejections.
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  startMonthlyCycleMonitor();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AULALISTA server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AULALISTA server:', err);
  process.exit(1);
});
