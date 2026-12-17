import 'dotenv/config';
import crypto from 'crypto';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  buildCustomEvaluationPrompt,
  buildModulePrompt,
  evaluationJsonSchema,
  getSchemaForModule,
  gradingSchema,
} from './aiSchemas.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase public config robustly across AI Studio, Node, and Vercel Serverless
let firebaseWebApiKey = '';
let firebaseProjectId = '';
let firestoreDatabaseId = '(default)';

function loadFirebaseAppletConfig(): void {
  const candidates = [
    path.resolve(__dirname, '../firebase-applet-config.json'),
    path.resolve(__dirname, '../../firebase-applet-config.json'),
    path.resolve(__dirname, 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const configPath of candidates) {
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
          apiKey?: unknown;
          projectId?: unknown;
          firestoreDatabaseId?: unknown;
        };
        firebaseWebApiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
        firebaseProjectId = typeof parsed.projectId === 'string' ? parsed.projectId : '';
        firestoreDatabaseId =
          typeof parsed.firestoreDatabaseId === 'string' && parsed.firestoreDatabaseId.trim()
            ? parsed.firestoreDatabaseId.trim()
            : '(default)';
        return;
      }
    } catch (err) {
      console.error('Error reading firebase-applet-config.json:', err);
    }
  }
}

loadFirebaseAppletConfig();

// Server-side Gemini client (API key stays strictly on the server)
const GEMINI_TEXT_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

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

function safeParseGeminiJson<T = unknown>(rawText: string): T {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(unfenced) as T;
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
  isModelNotFound: boolean;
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
  const isModelNotFound = message.includes('404') || message.includes('NOT_FOUND');
  return { isQuota, isDailyQuota, isAuthError, isModelNotFound, retryDelaySec, message };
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
        ? 'Se alcanzó el límite diario gratuito de solicitudes de Gemini API. Espera a que se restablezca la cuota o configura una clave con facturación en el servidor.'
        : 'Se alcanzó temporalmente el límite por minuto de Gemini. Espera unos segundos e intenta nuevamente.',
    });
    return;
  }
  if (info.isAuthError) {
    console.warn(`[AULALISTA] ${endpoint} clave GEMINI_API_KEY inválida o sin permisos.`);
    res.status(503).json({
      error:
        'La clave GEMINI_API_KEY del servidor no es válida o no tiene permisos. Verifícala en Settings > Secrets o en Vercel → Environment Variables.',
    });
    return;
  }
  if (info.isModelNotFound) {
    console.warn(`[AULALISTA] ${endpoint} modelo Gemini no disponible: ${GEMINI_TEXT_MODEL}`);
    res.status(503).json({
      error:
        'El modelo de IA configurado no está disponible para esta clave API. Verifica tu configuración de Gemini en el servidor.',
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

export function startMonthlyCycleMonitor(): void {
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
      statusCode: 429,
      code: 'QUOTA_EXHAUSTED',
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
function resolveSessionSecret(): string {
  const explicit = process.env.GRADING_SESSION_SECRET?.trim();
  if (explicit) return explicit;
  // Keep HMAC tokens consistent across Vercel serverless instances using server-only env entropy
  const serverKey = process.env.GEMINI_API_KEY?.trim();
  if (serverKey && serverKey !== 'MY_GEMINI_API_KEY') {
    return crypto
      .createHash('sha256')
      .update(`aulalista-session-v1:${serverKey}:${firebaseProjectId}`)
      .digest('hex');
  }
  return crypto.randomBytes(32).toString('hex');
}

const GRADING_SESSION_SECRET = resolveSessionSecret();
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

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);

  // Normalize Vercel rewrite URLs (/api/index?__path=...) back to /api/<subpath>
  app.use((req: Request, _res: Response, next: NextFunction) => {
    try {
      if (req.url.includes('__path=') || req.url === '/api/index' || req.url.startsWith('/api/index?')) {
        const urlObj = new URL(req.url, 'http://localhost');
        const rewrittenPath = urlObj.searchParams.get('__path');
        urlObj.searchParams.delete('__path');
        const remainingQuery = urlObj.searchParams.toString();
        if (rewrittenPath && (urlObj.pathname === '/api/index' || urlObj.pathname === '/api')) {
          const normalizedSubpath = rewrittenPath.replace(/^\/+/, '');
          req.url = `/api/${normalizedSubpath}${remainingQuery ? `?${remainingQuery}` : ''}`;
        } else if (rewrittenPath !== null) {
          req.url = `${urlObj.pathname}${remainingQuery ? `?${remainingQuery}` : ''}`;
        }
      }
    } catch {
      // Leave req.url untouched if malformed
    }
    next();
  });

  app.use(express.json({ limit: '6mb' }));

  // Health endpoint (exposes only boolean readiness, never secrets)
  app.get('/api/health', (_req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const geminiConfigured = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
    const serverTime = getAuthoritativeServerTime();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
      service: 'AULALISTA API',
      geminiConfigured,
      firebaseConfigured: Boolean(firebaseWebApiKey && firebaseProjectId),
      currentCycleKey: serverTime.currentCycleKey,
      nextRenewalIso: serverTime.nextRenewalIso,
    });
  });

  // Authoritative Server UTC Time & Monthly Renewal Cycle Endpoint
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
            'Falta configurar la variable GEMINI_API_KEY en el servidor (en AI Studio: Settings > Secrets, o en Vercel: Settings > Environment Variables).',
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

      const content = safeParseGeminiJson(rawText);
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

  // Server-side Gemini Custom Teacher Evaluation Organizer (Photos, PDF, Word .docx text, or pasted text)
  app.post('/api/ai/custom-evaluation', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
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
            'Falta configurar la variable GEMINI_API_KEY en el servidor (en AI Studio: Settings > Secrets, o en Vercel: Settings > Environment Variables).',
        });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        subject?: unknown;
        topic?: unknown;
        level?: unknown;
        duration?: unknown;
        fidelityMode?: unknown;
        rawText?: unknown;
        sourceFileName?: unknown;
        sheetImages?: Array<{ base64?: unknown; mime?: unknown }>;
        pdfDocument?: { base64?: unknown; mime?: unknown; fileName?: unknown } | null;
      };

      const subject = String(body.subject || '').trim().slice(0, 100);
      const topic = String(body.topic || '').trim().slice(0, 200);
      const level = String(body.level || 'Secundaria').trim().slice(0, 80);
      const duration = String(body.duration || '60 minutos').trim().slice(0, 60);
      const fidelityMode: 'exact' | 'polish' = body.fidelityMode === 'polish' ? 'polish' : 'exact';
      const rawText = String(body.rawText || '').trim().slice(0, 30_000);
      const sourceFileName = String(body.sourceFileName || '').trim().slice(0, 140);

      if (!subject) {
        res.status(400).json({ error: 'Selecciona o escribe la asignatura antes de organizar tus preguntas.' });
        return;
      }

      const allowedImageMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
      const MAX_CUSTOM_IMAGES = 6;
      const MAX_TOTAL_BINARY_BASE64_CHARS = 3_600_000;
      const normalizedImages: Array<{ mimeType: string; data: string }> = [];
      let totalBase64Chars = 0;

      if (Array.isArray(body.sheetImages)) {
        for (const img of body.sheetImages.slice(0, MAX_CUSTOM_IMAGES)) {
          if (!img || typeof img.base64 !== 'string') continue;
          const cleanBase64 = img.base64.replace(/^data:image\/\w+;base64,/, '').trim();
          if (!cleanBase64) continue;
          if (totalBase64Chars + cleanBase64.length > MAX_TOTAL_BINARY_BASE64_CHARS) {
            break;
          }
          const safeMime = allowedImageMimes.has(String(img.mime)) ? String(img.mime) : 'image/jpeg';
          normalizedImages.push({ mimeType: safeMime, data: cleanBase64 });
          totalBase64Chars += cleanBase64.length;
        }
      }

      let normalizedPdf: { data: string; fileName: string } | null = null;
      if (body.pdfDocument && typeof body.pdfDocument === 'object' && typeof body.pdfDocument.base64 === 'string') {
        const cleanPdfBase64 = body.pdfDocument.base64
          .replace(/^data:application\/pdf;base64,/i, '')
          .trim();
        if (cleanPdfBase64) {
          if (totalBase64Chars + cleanPdfBase64.length > MAX_TOTAL_BINARY_BASE64_CHARS) {
            res.status(400).json({
              error:
                'El archivo PDF o las fotos exceden el tamaño permitido para el servidor. Sube un PDF de hasta 2.5 MB, un archivo Word (.docx) o hasta 6 fotos.',
            });
            return;
          }
          normalizedPdf = {
            data: cleanPdfBase64,
            fileName: String(body.pdfDocument.fileName || sourceFileName || 'evaluacion.pdf')
              .trim()
              .slice(0, 140),
          };
          totalBase64Chars += cleanPdfBase64.length;
        }
      }

      if (normalizedImages.length === 0 && !normalizedPdf && rawText.length < 5) {
        res.status(400).json({
          error:
            'Adjunta al menos una foto de tus preguntas, un archivo (Word .docx, PDF o TXT), o escribe tus preguntas antes de organizar.',
        });
        return;
      }

      const promptText = buildCustomEvaluationPrompt({
        subject,
        topic,
        level,
        duration,
        fidelityMode,
        rawText,
        sourceFileName: normalizedPdf?.fileName || sourceFileName,
        imageCount: normalizedImages.length,
        hasPdf: Boolean(normalizedPdf),
      });

      const inputBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; data: string }
      > = [];

      normalizedImages.forEach((img, index) => {
        inputBlocks.push({
          type: 'text',
          text: `--- FOTO ${index + 1} DE ${normalizedImages.length} CON LAS PREGUNTAS DEL DOCENTE ---`,
        });
        inputBlocks.push({
          type: 'image',
          mime_type: img.mimeType,
          data: img.data,
        });
      });

      if (normalizedPdf) {
        inputBlocks.push({
          type: 'text',
          text: `--- ARCHIVO PDF ADJUNTO DEL DOCENTE (${normalizedPdf.fileName}) ---`,
        });
        inputBlocks.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: normalizedPdf.data,
        });
      }

      inputBlocks.push({
        type: 'text',
        text: promptText,
      });

      const interaction = await callGeminiWithBackoff(() =>
        ai.interactions.create({
          model: GEMINI_TEXT_MODEL,
          input: inputBlocks,
          system_instruction:
            'Eres el organizador oficial de evaluaciones personalizadas de AULALISTA. Transcribes y estructuras fielmente las preguntas propias del docente desde fotografías, documentos PDF, archivos Word o texto, respetando estrictamente su nivel de dificultad y sin inventar preguntas adicionales.',
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: evaluationJsonSchema,
          },
          store: false,
        })
      );

      const rawOutput = (interaction.output_text ?? '').trim();
      if (!rawOutput) {
        res.status(502).json({
          error: 'No se recibió respuesta del motor de IA al organizar tus preguntas. Intenta nuevamente.',
        });
        return;
      }

      const parsed = safeParseGeminiJson<Record<string, unknown>>(rawOutput);

      const rawMc = Array.isArray(parsed.multipleChoice) ? parsed.multipleChoice : [];
      const rawTf = Array.isArray(parsed.trueFalse) ? parsed.trueFalse : [];
      const rawOpen = Array.isArray(parsed.openQuestions) ? parsed.openQuestions : [];

      const multipleChoice = rawMc
        .slice(0, 40)
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => {
          const question = String(item.question || '').trim();
          const options = Array.isArray(item.options)
            ? item.options.map((opt) => String(opt || '').trim()).filter(Boolean).slice(0, 8)
            : [];
          const points = Math.max(1, Math.min(100, Math.round(Number(item.points) || 5)));
          return {
            number: idx + 1,
            question,
            options,
            correctOption: String(item.correctOption || 'A').trim().slice(0, 120),
            explanation: String(item.explanation || 'Respuesta verificada según la clave docente.').trim(),
            points,
          };
        })
        .filter((item) => item.question.length > 0 && item.options.length >= 2);

      const trueFalse = rawTf
        .slice(0, 40)
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => {
          const statement = String(item.statement || '').trim();
          const points = Math.max(1, Math.min(100, Math.round(Number(item.points) || 5)));
          return {
            number: idx + 1,
            statement,
            answer: Boolean(item.answer),
            justification: String(item.justification || 'Justificación según el contenido evaluado.').trim(),
            points,
          };
        })
        .filter((item) => item.statement.length > 0);

      const openQuestions = rawOpen
        .slice(0, 40)
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => {
          const question = String(item.question || '').trim();
          const points = Math.max(1, Math.min(100, Math.round(Number(item.points) || 10)));
          const responseLines = Math.max(2, Math.min(8, Math.round(Number(item.responseLines) || 3)));
          return {
            number: idx + 1,
            question,
            expectedAnswer: String(item.expectedAnswer || 'Respuesta clara acorde al tema visto en clase.').trim(),
            gradingCriteria: String(
              item.gradingCriteria || 'Se evalúa claridad, pertinencia y comprensión del concepto.'
            ).trim(),
            responseLines,
            points,
          };
        })
        .filter((item) => item.question.length > 0);

      const detectedTotalQuestions = multipleChoice.length + trueFalse.length + openQuestions.length;
      if (detectedTotalQuestions === 0) {
        res.status(422).json({
          error:
            'No logramos identificar preguntas legibles en el archivo o las fotos enviadas. Asegúrate de que la foto esté bien iluminada y enfocada, o que el documento contenga texto de preguntas.',
        });
        return;
      }

      const computedTotalPoints =
        multipleChoice.reduce((sum, q) => sum + q.points, 0) +
        trueFalse.reduce((sum, q) => sum + q.points, 0) +
        openQuestions.reduce((sum, q) => sum + q.points, 0);

      const rawDiagram = parsed.diagram && typeof parsed.diagram === 'object'
        ? (parsed.diagram as Record<string, unknown>)
        : null;
      const rawNodes = Array.isArray(rawDiagram?.nodes)
        ? rawDiagram.nodes
            .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === 'object'))
            .map((n) => ({
              label: String(n.label || '').trim().slice(0, 80),
              detail: String(n.detail || '').trim().slice(0, 180),
            }))
            .filter((n) => n.label.length > 0)
            .slice(0, 6)
        : [];

      const safeTitle =
        String(parsed.title || '').trim().slice(0, 190) ||
        (topic ? `Evaluación de ${subject}: ${topic}` : `Evaluación personalizada de ${subject}`).slice(0, 190);

      const content = {
        title: safeTitle,
        instructions:
          String(parsed.instructions || '').trim().slice(0, 1200) ||
          'Lee cuidadosamente cada pregunta antes de responder. Responde con claridad y revisa tus respuestas antes de entregar.',
        totalPoints: computedTotalPoints,
        estimatedDuration: String(parsed.estimatedDuration || duration).trim().slice(0, 60) || duration,
        multipleChoice,
        trueFalse,
        openQuestions,
        diagram: {
          title: String(rawDiagram?.title || `Mapa de temas: ${safeTitle}`).trim().slice(0, 120),
          subtitle: String(rawDiagram?.subtitle || `${subject} · ${level}`).trim().slice(0, 160),
          nodes:
            rawNodes.length >= 2
              ? rawNodes
              : [
                  { label: subject, detail: 'Asignatura o especialidad evaluada.' },
                  { label: `${detectedTotalQuestions} preguntas`, detail: 'Preguntas personalizadas del docente.' },
                  { label: `Puntaje total: ${computedTotalPoints}`, detail: 'Distribución equilibrada para calificar.' },
                ],
        },
      };

      res.json({
        content,
        detectedTopic: topic || safeTitle,
        detectedCount: detectedTotalQuestions,
      });
    } catch (err: unknown) {
      respondGeminiError(
        res,
        '/api/ai/custom-evaluation',
        err,
        'No fue posible organizar tus preguntas personalizadas. Intenta nuevamente.'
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
            'Falta configurar la variable GEMINI_API_KEY en el servidor (en AI Studio: Settings > Secrets, o en Vercel: Settings > Environment Variables).',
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
        res.status(400).json({ error: 'Escribe una consulta para el asistente educativo.' });
        return;
      }

      const safeHistory = Array.isArray(history)
        ? history.slice(-10).map((item) => ({
            role: item.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(item.text || '').slice(0, 4000) }],
          }))
        : [];

      const systemInstruction = `Eres el Asistente Educativo oficial de AULALISTA, especializado en apoyar a docentes, instructores y formadores en Colombia y Latinoamérica en cualquier asignatura escolar, universitaria, técnica, tecnológica, profesional u oficio (incluyendo áreas como Mecánica, Criminalística, Electricidad, Electrónica, Seguridad y Salud en el Trabajo o cualquier especialidad personalizada).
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

  app.post('/api/qr-security/setup', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        secret?: string;
        secretMode?: 'pin' | 'password';
      };
      const { secret, secretMode } = body;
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
    } catch (err) {
      console.error('Error in /api/qr-security/setup:', err);
      res.status(500).json({ error: 'Error interno al configurar la clave de seguridad QR. Intenta nuevamente.' });
    }
  });

  app.post('/api/qr-security/verify', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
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
      } = (req.body && typeof req.body === 'object' ? req.body : {}) as {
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
    } catch (err) {
      console.error('Error in /api/qr-security/verify:', err);
      res.status(500).json({
        verified: false,
        locked: false,
        lockedUntilMs: 0,
        failedAttempts: 0,
        error: 'Error interno al verificar la clave de seguridad QR. Intenta nuevamente.',
      });
    }
  });

  app.post('/api/qr-security/change', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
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
      } = (req.body && typeof req.body === 'object' ? req.body : {}) as {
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
    } catch (err) {
      console.error('Error in /api/qr-security/change:', err);
      res.status(500).json({
        locked: false,
        lockedUntilMs: 0,
        error: 'Error interno al actualizar la clave de seguridad QR. Intenta nuevamente.',
      });
    }
  });

  interface QrRecoveryOtpRecord {
    codeHash: string;
    salt: string;
    expiresAtMs: number;
    attempts: number;
    lastSentMs: number;
  }

  const qrRecoveryOtpStore = new Map<string, QrRecoveryOtpRecord>();
  const OTP_TTL_MS = 10 * 60 * 1000;
  const OTP_COOLDOWN_MS = 60 * 1000;
  const OTP_MAX_ATTEMPTS = 5;

  function hashRecoveryOtp(code: string, salt: string): string {
    return crypto.createHmac('sha256', salt).update(code).digest('hex');
  }

  function verifyRecoveryOtpHash(code: string, salt: string, expectedHex: string): boolean {
    const candidateHex = hashRecoveryOtp(code, salt);
    const a = Buffer.from(candidateHex, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  app.get('/api/qr-security/recovery-options', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const resendKey = process.env.RESEND_API_KEY?.trim() || '';
    res.json({
      email: req.user!.email || '',
      emailOtpEnabled: Boolean(resendKey),
      googleReauthEnabled: true,
    });
  });

  app.post('/api/qr-security/send-email-code', verifyFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const email = (req.user!.email || '').trim();
    const resendKey = process.env.RESEND_API_KEY?.trim() || '';

    if (!resendKey) {
      res.status(503).json({
        code: 'EMAIL_NOT_CONFIGURED',
        error:
          'El envío automático de códigos por correo aún no está activado en el servidor. Puedes restablecer tu clave ahora mismo con la verificación directa de tu cuenta de Google.',
      });
      return;
    }

    if (!email) {
      res.status(400).json({ error: 'Tu cuenta no tiene un correo verificado registrado.' });
      return;
    }

    const now = Date.now();
    const existing = qrRecoveryOtpStore.get(uid);
    if (existing && now - existing.lastSentMs < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existing.lastSentMs)) / 1000);
      res.status(429).json({
        error: `Ya enviamos un código recientemente. Espera ${waitSec} segundos antes de solicitar otro.`,
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const salt = crypto.randomBytes(16).toString('hex');
    const codeHash = hashRecoveryOtp(code, salt);
    const fromEmail = process.env.RECOVERY_FROM_EMAIL?.trim() || 'AULALISTA <onboarding@resend.dev>';

    try {
      const emailResp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [email],
          subject: 'Código de recuperación para tu Calificador QR — AULALISTA',
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
              <h2 style="color: #0B1F3A; margin: 0 0 12px;">AULALISTA · Recuperación de clave QR</h2>
              <p style="color: #334155; font-size: 14px; line-height: 1.5;">
                Recibimos una solicitud para restablecer el PIN o contraseña de tu Calificador IA. Ingresa el siguiente código de verificación en la aplicación:
              </p>
              <div style="background: #0B1F3A; color: #06B6D4; font-size: 28px; font-weight: bold; letter-spacing: 6px; text-align: center; padding: 16px; border-radius: 10px; margin: 20px 0;">
                ${code}
              </div>
              <p style="color: #64748b; font-size: 12px;">
                Este código vence en 10 minutos y es de un solo uso. Si no solicitaste este cambio, puedes ignorar este mensaje.
              </p>
            </div>
          `,
          text: `AULALISTA - Tu código para restablecer la contraseña/PIN del Calificador QR es: ${code}. Válido por 10 minutos.`,
        }),
      });

      if (!emailResp.ok) {
        console.error('Resend API error:', emailResp.status);
        res.status(502).json({
          error:
            'No se pudo enviar el correo de verificación en este momento. Puedes usar la opción inmediata de verificación con Google.',
        });
        return;
      }

      qrRecoveryOtpStore.set(uid, {
        codeHash,
        salt,
        expiresAtMs: now + OTP_TTL_MS,
        attempts: 0,
        lastSentMs: now,
      });

      res.json({
        sent: true,
        expiresInMinutes: 10,
      });
    } catch (err) {
      console.error('Error sending recovery email code:', err);
      res.status(502).json({
        error:
          'Error de conexión al enviar el correo. Puedes usar la opción inmediata de verificación con Google.',
      });
    }
  });

  app.post('/api/qr-security/reset', verifyFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const authTimeSec = req.user!.authTimeSec;
      const nowSec = Math.floor(Date.now() / 1000);

      const { newSecret, newSecretMode, currentPinVersion, emailOtpCode } = (
        req.body && typeof req.body === 'object' ? req.body : {}
      ) as {
        newSecret?: string;
        newSecretMode?: 'pin' | 'password';
        currentPinVersion?: number;
        emailOtpCode?: string;
      };

    const cleanOtp = String(emailOtpCode || '').trim();
    let authorized = false;

    if (cleanOtp) {
      const record = qrRecoveryOtpStore.get(uid);
      if (!record || Date.now() > record.expiresAtMs) {
        qrRecoveryOtpStore.delete(uid);
        res.status(403).json({
          code: 'OTP_EXPIRED',
          error: 'El código de correo venció o no existe. Solicita uno nuevo o verifica con Google.',
        });
        return;
      }
      if (record.attempts >= OTP_MAX_ATTEMPTS) {
        qrRecoveryOtpStore.delete(uid);
        res.status(403).json({
          code: 'OTP_EXPIRED',
          error: 'Demasiados intentos incorrectos con el código. Solicita uno nuevo o verifica con Google.',
        });
        return;
      }
      if (!/^\d{6}$/.test(cleanOtp) || !verifyRecoveryOtpHash(cleanOtp, record.salt, record.codeHash)) {
        record.attempts += 1;
        res.status(403).json({
          code: 'OTP_INVALID',
          error: `Código incorrecto. Te quedan ${Math.max(0, OTP_MAX_ATTEMPTS - record.attempts)} intentos.`,
        });
        return;
      }
      // Valid single-use email OTP -> consume immediately
      qrRecoveryOtpStore.delete(uid);
      authorized = true;
    } else if (authTimeSec && nowSec - authTimeSec <= 300) {
      authorized = true;
    }

    if (!authorized) {
      res.status(403).json({
        code: 'REAUTH_REQUIRED',
        error:
          'Por seguridad, debes confirmar tu identidad con Google (reautenticación reciente) o ingresar el código enviado a tu correo antes de crear una nueva clave.',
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
    } catch (err) {
      console.error('Error in /api/qr-security/reset:', err);
      res.status(500).json({ error: 'Error interno al restablecer la clave de seguridad QR. Intenta nuevamente.' });
    }
  });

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

  // Server-Side Gemini AI Grading Endpoint (Requires BOTH Firebase Auth AND valid PIN Grading Session)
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
              'El Calificador IA requiere configurar GEMINI_API_KEY en el servidor (AI Studio Secrets o Vercel Environment Variables).',
          });
          return;
        }

        const {
          evaluationTitle,
          subject,
          level,
          evaluationContent,
          studentLabel,
          studentResponses,
          sheetImageBase64,
          sheetImageMime,
          sheetImages,
        } = req.body as {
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
          sheetImages?: Array<{ base64?: string; mime?: string }>;
        };

        if (!evaluationContent || typeof evaluationContent !== 'object') {
          res.status(400).json({ error: 'Falta la estructura de la evaluación para calificar.' });
          return;
        }

        const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
        const MAX_SHEET_PAGES = 6;
        const MAX_TOTAL_BASE64_CHARS = 5_000_000;
        const normalizedImages: Array<{ mimeType: string; data: string }> = [];
        let totalBase64Chars = 0;

        const rawImagesList: Array<{ base64?: string; mime?: string }> = Array.isArray(sheetImages) && sheetImages.length > 0
          ? sheetImages.slice(0, MAX_SHEET_PAGES)
          : sheetImageBase64
            ? [{ base64: sheetImageBase64, mime: sheetImageMime }]
            : [];

        for (const img of rawImagesList) {
          if (!img || typeof img.base64 !== 'string') continue;
          const cleanBase64 = img.base64.replace(/^data:image\/\w+;base64,/, '').trim();
          if (!cleanBase64) continue;
          if (totalBase64Chars + cleanBase64.length > MAX_TOTAL_BASE64_CHARS) {
            break;
          }
          const safeMime = allowedMimes.has(String(img.mime)) ? String(img.mime) : 'image/jpeg';
          normalizedImages.push({ mimeType: safeMime, data: cleanBase64 });
          totalBase64Chars += cleanBase64.length;
        }

        const cleanStudentLabel = String(studentLabel || '').trim().slice(0, 120);
        const pageCount = normalizedImages.length;

        const promptText = `
Actúa como un evaluador pedagógico riguroso, preciso y justo de AULALISTA.
Tu tarea es calificar automáticamente la evaluación del estudiante comparándola estrictamente con la clave y criterios oficiales del docente.

EVALUACIÓN:
- Título: ${String(evaluationTitle || '').slice(0, 200)}
- Asignatura o especialidad: ${String(subject || '').slice(0, 100)}
- Nivel: ${String(level || '').slice(0, 80)}
- Nombre indicado por el docente: ${cleanStudentLabel || '(No ingresado manualmente — intenta leer el nombre del estudiante en el encabezado de las hojas si aparece)'}

CLAVE Y PREGUNTAS DE LA EVALUACIÓN (JSON):
${JSON.stringify(evaluationContent).slice(0, 45000)}

RESPUESTAS DIGITADAS POR EL DOCENTE (JSON — puede estar vacío si el docente solo subió fotos):
${JSON.stringify(studentResponses || {}).slice(0, 20000)}

${
  pageCount > 0
    ? `HOJAS FOTOGRAFIADAS ADJUNTAS: Se adjuntan ${pageCount} fotografía(s) en orden (Hoja 1 a Hoja ${pageCount}) del examen respondido por el estudiante.
INSTRUCCIONES DE LECTURA VISUAL MULTI-HOJA:
- Examina TODAS las ${pageCount} hojas con sumo cuidado: busca respuestas de selección múltiple (círculos, X, subrayados, chulitos o letras escritas), respuestas de Verdadero/Falso (V/F o palabras marcadas) y textos manuscritos de preguntas abiertas que pueden estar repartidos en cualquiera de las hojas.
- Si una pregunta fue respondida en una hoja distinta o continúa en la siguiente hoja, intégrala completa antes de asignar puntaje.
- Si el campo "RESPUESTAS DIGITADAS POR EL DOCENTE" está vacío, califica 100% automáticamente a partir de lo que leas en las fotografías. Si hay respuestas digitadas manualmente, combínalas dando prioridad a las correcciones manuales si difieren.
- Si una pregunta no aparece respondida en ninguna hoja, registra studentAnswer como "Sin respuesta" y asigna 0 puntos en esa pregunta.
- Si en el encabezado o portada de alguna hoja aparece escrito el nombre del estudiante, devuélvelo limpio en "detectedStudentName". Si no es legible o no aparece, devuelve "".`
    : 'No se adjuntaron fotografías; califica usando las respuestas digitadas por el docente y devuelve detectedStudentName como "".'
}

REGLAS DE CALIFICACIÓN:
- Evalúa CADA pregunta de selección múltiple (multipleChoice), verdadero/falso (trueFalse) y preguntas abiertas (openQuestion) en el orden exacto de la evaluación.
- En preguntas abiertas, otorga puntaje parcial justo según los criterios de calificación (gradingCriteria) y la respuesta esperada.
- Verifica que scoreEarned sea exactamente la suma de pointsEarned de todos los itemResults, y totalPoints sea la suma de maxPoints.
- Calcula percentage (0 a 100 redondeado) y gradeScale5 (escala colombiana de 0.0 a 5.0 redondeada a 1 decimal, calculada proporcionalmente como (scoreEarned / totalPoints) * 5).
- Devuelve retroalimentación clara, cordial y formativa en español.
`.trim();

        const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
        normalizedImages.forEach((img, index) => {
          parts.push({
            text: `--- HOJA ${index + 1} DE ${pageCount} DEL EXAMEN DEL ESTUDIANTE ---`,
          });
          parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
        });
        parts.push({ text: promptText });

        const response = await callGeminiWithBackoff(() =>
          ai.models.generateContent({
            model: GEMINI_TEXT_MODEL,
            contents: { parts },
            config: {
              systemInstruction:
                'Eres el Calificador IA oficial de AULALISTA. Lees exámenes reales fotografiados de una o varias hojas con alta precisión visual, calificas automáticamente contra la clave oficial con exactitud matemática y entregas retroalimentación pedagógica clara en español.',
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

        const result = safeParseGeminiJson(raw);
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

  // Guaranteed JSON 404 for unknown /api/* routes (never leak HTML pages to fetch clients)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Ruta de servicio API no encontrada en este servidor.' });
  });

  // Global Express JSON error handler for /api/* routes (e.g. malformed JSON body or unexpected runtime errors)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    console.error('Unhandled Express API error:', err);
    if (res.headersSent) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    res.status(status).json({
      error:
        status === 400
          ? 'Solicitud JSON inválida enviada al servidor.'
          : 'Ocurrió un error interno en el servidor de AULALISTA. Intenta nuevamente.',
    });
  });

  return app;
}
