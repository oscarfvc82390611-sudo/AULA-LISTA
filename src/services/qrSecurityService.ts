import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import QRCode from 'qrcode';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  AiGradeResponse,
  EducationalMaterial,
  EvaluationContent,
  EvaluationQr,
  GradingItemResult,
  GradingRecord,
  QrAuditEventType,
  QrAuditLog,
  QrSecretMode,
  QrSecurityConfig,
} from '../types';

export interface GradingSessionState {
  token: string;
  expiresAtMs: number;
}

const QR_TOKEN_REGEX = /^QR-[A-Z0-9]{10,32}$/;

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function generateDocId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14) + Date.now().toString(36);
  return sanitizeId(`${prefix}_${random}`);
}

export function generateOpaqueQrToken(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `QR-${suffix}`;
}

export function isValidQrTokenFormat(token: string): boolean {
  return QR_TOKEN_REGEX.test(token.trim().toUpperCase());
}

/**
 * Builds the ONLY payload encoded in an evaluation QR code:
 * an opaque URL pointing to this app with ONLY the evaluation's opaque QR token.
 * NEVER contains passwords, answers, solutions, personal data, or grades.
 */
export function buildEvaluationQrUrl(qrToken: string): string {
  const clean = qrToken.trim().toUpperCase();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?qr=${encodeURIComponent(clean)}`;
}

export function extractQrTokenFromText(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  // Direct token match
  const upperDirect = trimmed.toUpperCase();
  if (QR_TOKEN_REGEX.test(upperDirect)) {
    return upperDirect;
  }

  // URL with ?qr= parameter
  try {
    const parsed = new URL(trimmed);
    const param = parsed.searchParams.get('qr')?.trim().toUpperCase() || '';
    if (QR_TOKEN_REGEX.test(param)) {
      return param;
    }
  } catch {
    // Fallback regex search in raw text
  }

  const match = upperDirect.match(/QR-[A-Z0-9]{10,32}/);
  return match ? match[0] : null;
}

export async function renderQrCodeDataUrl(qrToken: string, width = 280): Promise<string> {
  const payload = buildEvaluationQrUrl(qrToken);
  return QRCode.toDataURL(payload, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0B1F3A',
      light: '#FFFFFF',
    },
  });
}

async function getAuthHeaders(extraHeaders?: Record<string, string>, forceRefresh = false): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Debes iniciar sesión como docente para continuar.');
  }
  const idToken = await currentUser.getIdToken(forceRefresh);
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
    ...(extraHeaders || {}),
  };
}

// ============================================================
// FIRESTORE OPERATIONS — STRICTLY OWNER-ISOLATED
// ============================================================

export async function getQrSecurityConfig(uid: string): Promise<QrSecurityConfig | null> {
  const path = `qrSecurity/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'qrSecurity', uid));
    if (!snap.exists()) return null;
    return snap.data() as QrSecurityConfig;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveNewQrSecurityConfig(
  uid: string,
  params: {
    pinHash: string;
    pinSalt: string;
    secretMode: QrSecretMode;
    maxAttempts?: number;
    lockoutMinutes?: number;
  }
): Promise<QrSecurityConfig> {
  const path = `qrSecurity/${uid}`;
  try {
    const payload = {
      uid,
      pinHash: params.pinHash,
      pinSalt: params.pinSalt,
      secretMode: params.secretMode,
      pinVersion: 1,
      maxAttempts: Math.max(3, Math.min(10, Math.round(params.maxAttempts ?? 5))),
      lockoutMinutes: Math.max(5, Math.min(60, Math.round(params.lockoutMinutes ?? 15))),
      failedAttempts: 0,
      lockedUntilMs: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'qrSecurity', uid), payload);
    const saved = await getDoc(doc(db, 'qrSecurity', uid));
    return saved.data() as QrSecurityConfig;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateQrSecuritySecret(
  uid: string,
  params: {
    pinHash: string;
    pinSalt: string;
    secretMode: QrSecretMode;
    pinVersion: number;
  }
): Promise<QrSecurityConfig> {
  const path = `qrSecurity/${uid}`;
  try {
    await updateDoc(doc(db, 'qrSecurity', uid), {
      pinHash: params.pinHash,
      pinSalt: params.pinSalt,
      secretMode: params.secretMode,
      pinVersion: Math.round(params.pinVersion),
      failedAttempts: 0,
      lockedUntilMs: 0,
      updatedAt: serverTimestamp(),
    });
    const updated = await getDoc(doc(db, 'qrSecurity', uid));
    return updated.data() as QrSecurityConfig;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncQrLockoutState(
  uid: string,
  failedAttempts: number,
  lockedUntilMs: number
): Promise<void> {
  const path = `qrSecurity/${uid}`;
  try {
    await updateDoc(doc(db, 'qrSecurity', uid), {
      failedAttempts: Math.max(0, Math.min(100, Math.round(failedAttempts))),
      lockedUntilMs: Math.max(0, Math.round(lockedUntilMs)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateQrSecurityPolicy(
  uid: string,
  maxAttempts: number,
  lockoutMinutes: number
): Promise<QrSecurityConfig> {
  const path = `qrSecurity/${uid}`;
  try {
    await updateDoc(doc(db, 'qrSecurity', uid), {
      maxAttempts: Math.max(3, Math.min(10, Math.round(maxAttempts))),
      lockoutMinutes: Math.max(5, Math.min(60, Math.round(lockoutMinutes))),
      updatedAt: serverTimestamp(),
    });
    const updated = await getDoc(doc(db, 'qrSecurity', uid));
    return updated.data() as QrSecurityConfig;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Evaluation QR Registry (Owned per teacher + evaluation)
export async function listTeacherEvaluationQrs(uid: string): Promise<EvaluationQr[]> {
  const path = 'evaluationQrs';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(120));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as EvaluationQr);
    return items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createEvaluationQr(
  uid: string,
  evaluation: Pick<EducationalMaterial, 'id' | 'title' | 'subject' | 'level'>
): Promise<EvaluationQr> {
  const qrToken = generateOpaqueQrToken();
  const path = `evaluationQrs/${qrToken}`;
  try {
    const payload = {
      qrToken,
      evaluationId: evaluation.id,
      ownerId: uid,
      evaluationTitle: (evaluation.title || 'Evaluación').trim().slice(0, 200),
      subject: (evaluation.subject || 'General').trim().slice(0, 100),
      level: (evaluation.level || 'Secundaria').trim().slice(0, 80),
      status: 'active' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'evaluationQrs', qrToken), payload);
    const saved = await getDoc(doc(db, 'evaluationQrs', qrToken));
    await logQrAuditEvent(
      uid,
      'qr_generated',
      'info',
      qrToken,
      `QR único generado para la evaluación "${payload.evaluationTitle}".`
    ).catch(() => {});
    return saved.data() as EvaluationQr;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function getOrCreateEvaluationQr(
  uid: string,
  evaluation: Pick<EducationalMaterial, 'id' | 'title' | 'subject' | 'level'>
): Promise<EvaluationQr> {
  const existing = await listTeacherEvaluationQrs(uid);
  const active = existing.find((item) => item.evaluationId === evaluation.id && item.status === 'active');
  if (active) return active;
  return createEvaluationQr(uid, evaluation);
}

export async function revokeEvaluationQr(uid: string, qrToken: string, evaluationTitle: string): Promise<void> {
  const path = `evaluationQrs/${qrToken}`;
  try {
    await updateDoc(doc(db, 'evaluationQrs', qrToken), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
    await logQrAuditEvent(
      uid,
      'qr_revoked',
      'warning',
      qrToken,
      `Código QR revocado por el docente para "${evaluationTitle.slice(0, 120)}".`
    ).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Looks up a scanned QR token in Firestore.
 * Because Firestore rules restrict /evaluationQrs/{qrToken} strictly to ownerId == request.auth.uid,
 * scanning another teacher's QR or an invalid QR throws permission-denied or returns non-existent.
 * We handle that cleanly and return { status: 'denied' } so zero private data leaks.
 */
export async function lookupOwnedEvaluationQr(
  qrToken: string
): Promise<
  | { status: 'ok'; qr: EvaluationQr }
  | { status: 'revoked'; qr: EvaluationQr }
  | { status: 'denied'; reason: string }
> {
  const clean = qrToken.trim().toUpperCase();
  if (!isValidQrTokenFormat(clean)) {
    return { status: 'denied', reason: 'El código QR escaneado no corresponde a un formato válido de AULALISTA.' };
  }

  try {
    const snap = await getDoc(doc(db, 'evaluationQrs', clean));
    if (!snap.exists()) {
      return {
        status: 'denied',
        reason: 'Este código QR no existe o no pertenece a tu cuenta docente.',
      };
    }
    const qr = snap.data() as EvaluationQr;
    if (qr.status === 'revoked') {
      return { status: 'revoked', qr };
    }
    return { status: 'ok', qr };
  } catch {
    return {
      status: 'denied',
      reason: 'Acceso denegado: este código QR pertenece a otro profesor o no tienes permisos para abrirlo.',
    };
  }
}

// Private Teacher Grading Records
export async function listTeacherGradingRecords(uid: string): Promise<GradingRecord[]> {
  const path = 'gradingRecords';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(150));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<GradingRecord, 'id'>),
    }));
    return items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveGradingRecord(
  uid: string,
  params: {
    evaluationId: string;
    qrToken: string;
    evaluationTitle: string;
    subject: string;
    studentLabel: string;
    gradeResult: AiGradeResponse;
  }
): Promise<GradingRecord> {
  const recordId = generateDocId('grd');
  const path = `gradingRecords/${recordId}`;
  try {
    const totalPoints = Math.max(1, Math.min(10000, Number(params.gradeResult.totalPoints) || 100));
    const scoreEarned = Math.max(0, Math.min(totalPoints, Number(params.gradeResult.scoreEarned) || 0));
    const percentage = Math.max(
      0,
      Math.min(100, Number(params.gradeResult.percentage ?? (scoreEarned / totalPoints) * 100))
    );
    const gradeScale5 = Math.max(
      0,
      Math.min(5, Number(params.gradeResult.gradeScale5 ?? Number(((percentage / 100) * 5).toFixed(1))))
    );
    const cleanItems: GradingItemResult[] = (params.gradeResult.itemResults || []).slice(0, 40).map((it) => ({
      section:
        it.section === 'trueFalse' || it.section === 'openQuestion' ? it.section : 'multipleChoice',
      number: Math.max(1, Math.round(Number(it.number) || 1)),
      studentAnswer: String(it.studentAnswer || '').slice(0, 500),
      expectedAnswer: String(it.expectedAnswer || '').slice(0, 500),
      pointsEarned: Math.max(0, Number(it.pointsEarned) || 0),
      maxPoints: Math.max(0, Number(it.maxPoints) || 0),
      isCorrect: Boolean(it.isCorrect),
      feedback: String(it.feedback || '').slice(0, 500),
    }));

    const payload = {
      ownerId: uid,
      evaluationId: params.evaluationId,
      qrToken: params.qrToken.slice(0, 40),
      evaluationTitle: params.evaluationTitle.trim().slice(0, 200),
      subject: params.subject.trim().slice(0, 100),
      studentLabel: params.studentLabel.trim().slice(0, 120) || 'Estudiante',
      scoreEarned: Number(scoreEarned.toFixed(2)),
      totalPoints: Number(totalPoints.toFixed(2)),
      percentage: Number(percentage.toFixed(1)),
      gradeScale5: Number(gradeScale5.toFixed(1)),
      overallFeedback: String(params.gradeResult.overallFeedback || '').trim().slice(0, 3000),
      itemResults: cleanItems,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'gradingRecords', recordId), payload);
    const saved = await getDoc(doc(db, 'gradingRecords', recordId));
    return { id: saved.id, ...(saved.data() as Omit<GradingRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteGradingRecord(recordId: string): Promise<void> {
  const path = `gradingRecords/${recordId}`;
  try {
    await deleteDoc(doc(db, 'gradingRecords', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Immutable Security Audit Log (Append-Only)
export async function logQrAuditEvent(
  uid: string,
  eventType: QrAuditEventType,
  severity: 'info' | 'warning' | 'alert',
  qrToken: string,
  details: string
): Promise<void> {
  const logId = generateDocId('aud');
  const path = `qrAuditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'qrAuditLogs', logId), {
      ownerId: uid,
      eventType,
      severity,
      qrToken: String(qrToken || '').trim().slice(0, 40),
      details: String(details || 'Evento de seguridad QR').trim().slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listQrAuditLogs(uid: string): Promise<QrAuditLog[]> {
  const path = 'qrAuditLogs';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<QrAuditLog, 'id'>),
    }));
    return items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ============================================================
// SERVER-SIDE CRYPTOGRAPHIC PIN & AI GRADING API CALLS
// ============================================================

export interface SetupSecretResponse {
  pinHash: string;
  pinSalt: string;
  secretMode: QrSecretMode;
  pinVersion: number;
  gradingSessionToken: string;
  expiresAtMs: number;
}

async function fetchQrApi(
  url: string,
  init: RequestInit,
  networkErrorMsg: string
): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Error(networkErrorMsg);
  }
}

async function readQrApiPayload(
  res: Response
): Promise<{ isJson: boolean; data: Record<string, unknown> }> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return { isJson: false, data: {} };
  }
  const parsed = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { isJson: true, data: parsed && typeof parsed === 'object' ? parsed : {} };
}

function buildNonJsonErrorMessage(res: Response, fallbackMessage: string): string {
  if (res.status === 504) {
    return 'El servidor tardó más de lo esperado en responder. Intenta nuevamente en unos segundos.';
  }
  if (res.status === 404 || res.status === 405) {
    return 'El servicio de seguridad QR no está disponible temporalmente en este servidor (HTTP ' + res.status + '). Actualiza la aplicación e intenta de nuevo.';
  }
  if (res.status >= 500) {
    return 'El servidor de seguridad QR presentó una falla temporal (HTTP ' + res.status + '). Intenta nuevamente en unos momentos.';
  }
  return fallbackMessage;
}

export async function apiSetupQrSecret(
  secret: string,
  secretMode: QrSecretMode
): Promise<SetupSecretResponse> {
  const headers = await getAuthHeaders();
  const res = await fetchQrApi(
    '/api/qr-security/setup',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ secret, secretMode }),
    },
    'No se pudo conectar con el servidor de AULALISTA. Verifica tu conexión a internet e intenta nuevamente.'
  );
  const { isJson, data } = await readQrApiPayload(res);
  if (!res.ok) {
    if (!isJson) {
      throw new Error(buildNonJsonErrorMessage(res, 'No se pudo configurar el PIN o contraseña de seguridad QR.'));
    }
    throw new Error(
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : 'No se pudo configurar el PIN o contraseña de seguridad QR.'
    );
  }
  if (!isJson || !data.pinHash || !data.pinSalt) {
    throw new Error('El servidor devolvió una respuesta incompleta al crear tu clave QR. Intenta nuevamente.');
  }
  return data as unknown as SetupSecretResponse;
}

export interface VerifySecretResult {
  verified: boolean;
  locked: boolean;
  lockedUntilMs: number;
  failedAttempts: number;
  remainingAttempts?: number;
  gradingSessionToken?: string;
  expiresAtMs?: number;
  error?: string;
}

export async function apiVerifyQrSecret(
  secret: string,
  config: QrSecurityConfig
): Promise<VerifySecretResult> {
  const headers = await getAuthHeaders();
  const res = await fetchQrApi(
    '/api/qr-security/verify',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        secret,
        storedHash: config.pinHash,
        storedSalt: config.pinSalt,
        pinVersion: config.pinVersion,
        storedFailedAttempts: config.failedAttempts,
        storedLockedUntilMs: config.lockedUntilMs,
        maxAttempts: config.maxAttempts,
        lockoutMinutes: config.lockoutMinutes,
      }),
    },
    'No se pudo conectar con el servidor para validar tu clave QR. Verifica tu conexión a internet.'
  );
  const { isJson, data } = await readQrApiPayload(res);
  if (res.ok && isJson) {
    return data as unknown as VerifySecretResult;
  }
  return {
    verified: false,
    locked: Boolean(data.locked || res.status === 423),
    lockedUntilMs: Number(data.lockedUntilMs || 0),
    failedAttempts: Number(data.failedAttempts ?? config.failedAttempts),
    remainingAttempts: typeof data.remainingAttempts === 'number' ? data.remainingAttempts : undefined,
    error: !isJson
      ? buildNonJsonErrorMessage(res, 'No se pudo verificar tu clave QR en el servidor.')
      : typeof data.error === 'string' && data.error.trim()
        ? data.error
        : 'PIN o contraseña incorrectos.',
  };
}

export async function apiChangeQrSecret(
  currentSecret: string,
  newSecret: string,
  newSecretMode: QrSecretMode,
  config: QrSecurityConfig
): Promise<
  | { ok: true; data: SetupSecretResponse }
  | { ok: false; locked: boolean; lockedUntilMs: number; failedAttempts?: number; error: string }
> {
  const headers = await getAuthHeaders();
  const res = await fetchQrApi(
    '/api/qr-security/change',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        currentSecret,
        newSecret,
        newSecretMode,
        storedHash: config.pinHash,
        storedSalt: config.pinSalt,
        currentPinVersion: config.pinVersion,
        storedFailedAttempts: config.failedAttempts,
        storedLockedUntilMs: config.lockedUntilMs,
        maxAttempts: config.maxAttempts,
        lockoutMinutes: config.lockoutMinutes,
      }),
    },
    'No se pudo conectar con el servidor para cambiar tu clave QR. Verifica tu conexión a internet.'
  );
  const { isJson, data } = await readQrApiPayload(res);
  if (res.ok && isJson) {
    return { ok: true, data: data as unknown as SetupSecretResponse };
  }
  return {
    ok: false,
    locked: Boolean(data.locked || res.status === 423),
    lockedUntilMs: Number(data.lockedUntilMs || 0),
    failedAttempts: typeof data.failedAttempts === 'number' ? data.failedAttempts : undefined,
    error: !isJson
      ? buildNonJsonErrorMessage(res, 'No se pudo cambiar el PIN o contraseña.')
      : typeof data.error === 'string' && data.error.trim()
        ? data.error
        : 'No se pudo cambiar el PIN o contraseña.',
  };
}

export interface QrRecoveryOptions {
  email: string;
  emailOtpEnabled: boolean;
  googleReauthEnabled: boolean;
}

export async function apiGetQrRecoveryOptions(): Promise<QrRecoveryOptions> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/qr-security/recovery-options', {
    method: 'GET',
    headers,
  });
  const { isJson, data } = await readQrApiPayload(res);
  if (!res.ok || !isJson) {
    return { email: '', emailOtpEnabled: false, googleReauthEnabled: true };
  }
  return {
    email: String(data.email || ''),
    emailOtpEnabled: Boolean(data.emailOtpEnabled),
    googleReauthEnabled: data.googleReauthEnabled !== false,
  };
}

export async function apiSendQrRecoveryEmailCode(): Promise<{ sent: boolean; expiresInMinutes: number }> {
  const headers = await getAuthHeaders();
  const res = await fetchQrApi(
    '/api/qr-security/send-email-code',
    {
      method: 'POST',
      headers,
    },
    'No se pudo conectar con el servidor para enviar el código al correo.'
  );
  const { isJson, data } = await readQrApiPayload(res);
  if (!res.ok || !isJson) {
    const err = new Error(
      !isJson
        ? buildNonJsonErrorMessage(res, 'No se pudo enviar el código de recuperación al correo.')
        : typeof data.error === 'string' && data.error.trim()
          ? data.error
          : 'No se pudo enviar el código de recuperación al correo.'
    ) as Error & { code?: string };
    err.code = typeof data.code === 'string' ? data.code : undefined;
    throw err;
  }
  return {
    sent: Boolean(data.sent),
    expiresInMinutes: Number(data.expiresInMinutes || 10),
  };
}

export async function apiResetQrSecret(
  newSecret: string,
  newSecretMode: QrSecretMode,
  currentPinVersion: number,
  emailOtpCode?: string
): Promise<SetupSecretResponse> {
  // Force-refresh Firebase ID token when using Google re-auth so the server sees the fresh auth_time
  const headers = await getAuthHeaders(undefined, !emailOtpCode);
  const res = await fetchQrApi(
    '/api/qr-security/reset',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        newSecret,
        newSecretMode,
        currentPinVersion,
        ...(emailOtpCode ? { emailOtpCode: emailOtpCode.trim() } : {}),
      }),
    },
    'No se pudo conectar con el servidor para restablecer tu clave QR. Verifica tu conexión a internet.'
  );
  const { isJson, data } = await readQrApiPayload(res);
  if (!res.ok || !isJson) {
    const err = new Error(
      !isJson
        ? buildNonJsonErrorMessage(res, 'No se pudo restablecer el PIN.')
        : typeof data.error === 'string' && data.error.trim()
          ? data.error
          : 'No se pudo restablecer el PIN.'
    ) as Error & { code?: string };
    err.code = typeof data.code === 'string' ? data.code : undefined;
    throw err;
  }
  return data as unknown as SetupSecretResponse;
}

export async function apiRevokeGradingSession(): Promise<void> {
  try {
    const headers = await getAuthHeaders();
    await fetch('/api/qr-security/revoke-session', {
      method: 'POST',
      headers,
    });
  } catch {
    // Best-effort server revocation even if offline
  }
}

export async function apiGradeWithAi(
  gradingSessionToken: string,
  payload: {
    evaluationTitle: string;
    subject: string;
    level: string;
    evaluationContent: EvaluationContent;
    studentLabel: string;
    studentResponses: {
      multipleChoice: Record<string, string>;
      trueFalse: Record<string, string>;
      openQuestions: Record<string, string>;
    };
    sheetImageBase64?: string;
    sheetImageMime?: string;
    sheetImages?: Array<{ base64: string; mime: string }>;
  }
): Promise<AiGradeResponse> {
  const headers = await getAuthHeaders({
    'X-Grading-Session': gradingSessionToken,
  });

  let res: Response;
  try {
    res = await fetch('/api/ai/grade', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor de calificación IA. Revisa tu conexión e intenta nuevamente.');
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    if (res.status === 504) {
      throw new Error('La calificación IA tardó más de lo esperado. Intenta nuevamente en unos segundos.');
    }
    throw new Error(
      'El servicio de Calificador IA (/api/ai/grade) no respondió correctamente en este dominio. Verifica el despliegue y GEMINI_API_KEY.'
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'No fue posible completar la calificación con IA.') as Error & {
      code?: string;
    };
    err.code = data.code;
    throw err;
  }
  return data.result as AiGradeResponse;
}
