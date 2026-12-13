import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { AdminSecurityConfig } from '../types';

export interface AdminSessionState {
  token: string;
  expiresAtMs: number;
}

export interface AdminPasscodeSetupResponse {
  passHash: string;
  passSalt: string;
  passVersion: number;
  adminSessionToken: string;
  expiresAtMs: number;
}

export interface AdminPasscodeVerifyResult {
  verified: boolean;
  locked: boolean;
  lockedUntilMs: number;
  failedAttempts: number;
  remainingAttempts?: number;
  adminSessionToken?: string;
  expiresAtMs?: number;
  error?: string;
}

async function getAdminAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Debes iniciar sesión como administrador para continuar.');
  }
  const idToken = await currentUser.getIdToken(forceRefresh);
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

// ============================================================
// FIRESTORE OPERATIONS — STRICTLY ADMIN-OWNER ISOLATED
// ============================================================

export async function getAdminSecurityConfig(adminUid: string): Promise<AdminSecurityConfig | null> {
  const path = `adminSecurity/${adminUid}`;
  try {
    const snap = await getDoc(doc(db, 'adminSecurity', adminUid));
    if (!snap.exists()) return null;
    return snap.data() as AdminSecurityConfig;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveNewAdminSecurityConfig(
  adminUid: string,
  params: { passHash: string; passSalt: string }
): Promise<AdminSecurityConfig> {
  const path = `adminSecurity/${adminUid}`;
  try {
    await setDoc(doc(db, 'adminSecurity', adminUid), {
      uid: adminUid,
      passHash: params.passHash,
      passSalt: params.passSalt,
      passVersion: 1,
      failedAttempts: 0,
      lockedUntilMs: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const saved = await getDoc(doc(db, 'adminSecurity', adminUid));
    return saved.data() as AdminSecurityConfig;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAdminSecuritySecret(
  adminUid: string,
  params: { passHash: string; passSalt: string; passVersion: number }
): Promise<AdminSecurityConfig> {
  const path = `adminSecurity/${adminUid}`;
  try {
    await updateDoc(doc(db, 'adminSecurity', adminUid), {
      passHash: params.passHash,
      passSalt: params.passSalt,
      passVersion: Math.round(params.passVersion),
      failedAttempts: 0,
      lockedUntilMs: 0,
      updatedAt: serverTimestamp(),
    });
    const updated = await getDoc(doc(db, 'adminSecurity', adminUid));
    return updated.data() as AdminSecurityConfig;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncAdminLockoutState(
  adminUid: string,
  failedAttempts: number,
  lockedUntilMs: number
): Promise<void> {
  const path = `adminSecurity/${adminUid}`;
  try {
    await updateDoc(doc(db, 'adminSecurity', adminUid), {
      failedAttempts: Math.max(0, Math.min(100, Math.round(failedAttempts))),
      lockedUntilMs: Math.max(0, Math.round(lockedUntilMs)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================
// CROSS-PLATFORM PBKDF2-SHA256 FALLBACK (STATIC HOSTS / VERCEL)
// Matches server.ts PBKDF2 parameters byte-for-byte so keys work
// seamlessly across both full-stack servers and static hosting.
// ============================================================

const PBKDF2_PREFIX = 'pbkdf2$';
const PBKDF2_ITERATIONS = 210000;
const PBKDF2_KEYLEN_BYTES = 32;
const ADMIN_MAX_ATTEMPTS = 5;
const ADMIN_LOCKOUT_MS = 15 * 60 * 1000;
const ADMIN_SESSION_TTL_MS = 45 * 60 * 1000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePbkdf2Hex(secret: string, salt: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Tu navegador no soporta cifrado seguro Web Crypto (HTTPS requerido).');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    PBKDF2_KEYLEN_BYTES * 8
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

async function hashAdminPasscodeClient(passcode: string): Promise<{ passHash: string; passSalt: string }> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const passSalt = bytesToHex(saltBytes);
  const derivedHex = await derivePbkdf2Hex(passcode, passSalt);
  return { passHash: `${PBKDF2_PREFIX}${derivedHex}`, passSalt };
}

async function verifyAdminPasscodeClient(
  passcode: string,
  salt: string,
  expectedHash: string
): Promise<{ ok: boolean; legacyServerOnly?: boolean }> {
  if (!salt || !expectedHash || salt.length < 32 || expectedHash.length < 64) {
    return { ok: false };
  }
  if (!expectedHash.startsWith(PBKDF2_PREFIX)) {
    return { ok: false, legacyServerOnly: true };
  }
  const expectedHex = expectedHash.slice(PBKDF2_PREFIX.length);
  const derivedHex = await derivePbkdf2Hex(passcode, salt);
  return { ok: timingSafeEqualHex(derivedHex, expectedHex) };
}

function createLocalAdminSession(passVersion: number): { adminSessionToken: string; expiresAtMs: number } {
  const randomBytes = new Uint8Array(24);
  crypto.getRandomValues(randomBytes);
  return {
    adminSessionToken: `local.v${passVersion}.${bytesToHex(randomBytes)}`,
    expiresAtMs: Date.now() + ADMIN_SESSION_TTL_MS,
  };
}

interface ApiAttemptResult {
  available: boolean;
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
}

async function callAdminSecurityApi(
  endpoint: string,
  method: 'GET' | 'POST',
  body?: Record<string, unknown>,
  forceRefreshToken = false
): Promise<ApiAttemptResult> {
  const headers = await getAdminAuthHeaders(forceRefreshToken);
  try {
    const res = await fetch(endpoint, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.toLowerCase().includes('application/json');
    if (!isJson) {
      return { available: false, ok: false, status: res.status, data: {} };
    }
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data || typeof data !== 'object') {
      return { available: false, ok: false, status: res.status, data: {} };
    }
    // 404/405/502/503 without structured error means backend API is not mounted on this host
    if ((res.status === 404 || res.status === 405 || res.status >= 502) && !data.error) {
      return { available: false, ok: false, status: res.status, data };
    }
    return { available: true, ok: res.ok, status: res.status, data };
  } catch {
    return { available: false, ok: false, status: 0, data: {} };
  }
}

// ============================================================
// SERVER-SIDE CRYPTOGRAPHIC ADMIN PASSKEY API CALLS
// (With automatic Web Crypto PBKDF2-SHA256 fallback on static hosts)
// ============================================================

export async function apiGetAdminSecurityStatus(): Promise<{ envPasscodeConfigured: boolean }> {
  const attempt = await callAdminSecurityApi('/api/admin-security/status', 'GET');
  if (!attempt.available) {
    return { envPasscodeConfigured: false };
  }
  if (!attempt.ok) {
    throw new Error(
      String(attempt.data.error || 'No se pudo consultar el estado de seguridad administrativa.')
    );
  }
  return { envPasscodeConfigured: Boolean(attempt.data.envPasscodeConfigured) };
}

export async function apiSetupAdminPasscode(passcode: string): Promise<AdminPasscodeSetupResponse> {
  const cleanPass = passcode.trim();
  if (cleanPass.length < 6 || cleanPass.length > 40) {
    throw new Error('La clave de administración debe tener entre 6 y 40 caracteres.');
  }

  const attempt = await callAdminSecurityApi('/api/admin-security/setup', 'POST', {
    passcode: cleanPass,
  });
  if (attempt.available) {
    if (!attempt.ok) {
      throw new Error(String(attempt.data.error || 'No se pudo configurar la clave de administración.'));
    }
    return attempt.data as unknown as AdminPasscodeSetupResponse;
  }

  // Static deployment fallback (e.g., Vercel): hash with Web Crypto PBKDF2-SHA256 (210k iterations)
  const { passHash, passSalt } = await hashAdminPasscodeClient(cleanPass);
  const { adminSessionToken, expiresAtMs } = createLocalAdminSession(1);
  return {
    passHash,
    passSalt,
    passVersion: 1,
    adminSessionToken,
    expiresAtMs,
  };
}

export async function apiVerifyAdminPasscode(
  passcode: string,
  config: AdminSecurityConfig | null
): Promise<AdminPasscodeVerifyResult> {
  const cleanPass = passcode.trim();
  const attempt = await callAdminSecurityApi('/api/admin-security/verify', 'POST', {
    passcode: cleanPass,
    storedHash: config?.passHash || '',
    storedSalt: config?.passSalt || '',
    passVersion: config?.passVersion || 1,
    storedFailedAttempts: config?.failedAttempts || 0,
    storedLockedUntilMs: config?.lockedUntilMs || 0,
  });

  if (attempt.available) {
    if (attempt.ok) {
      return attempt.data as unknown as AdminPasscodeVerifyResult;
    }
    return {
      verified: false,
      locked: Boolean(attempt.data.locked || attempt.status === 423),
      lockedUntilMs: Number(attempt.data.lockedUntilMs || 0),
      failedAttempts: Number(attempt.data.failedAttempts ?? (config?.failedAttempts || 0)),
      remainingAttempts:
        typeof attempt.data.remainingAttempts === 'number'
          ? attempt.data.remainingAttempts
          : undefined,
      error: String(attempt.data.error || 'Clave de administración incorrecta.'),
    };
  }

  // Static deployment fallback (e.g., Vercel)
  const now = Date.now();
  const storedLockedUntilMs = Number(config?.lockedUntilMs || 0);
  const storedFailedAttempts = Number(config?.failedAttempts || 0);

  if (storedLockedUntilMs > now) {
    const remainingMin = Math.ceil((storedLockedUntilMs - now) / 60000);
    return {
      verified: false,
      locked: true,
      lockedUntilMs: storedLockedUntilMs,
      failedAttempts: Math.max(storedFailedAttempts, ADMIN_MAX_ATTEMPTS),
      remainingAttempts: 0,
      error: `Panel administrativo bloqueado temporalmente por intentos fallidos. Intenta en ${remainingMin} min o restablece con Google.`,
    };
  }

  const check = await verifyAdminPasscodeClient(
    cleanPass,
    config?.passSalt || '',
    config?.passHash || ''
  );

  if (check.legacyServerOnly) {
    return {
      verified: false,
      locked: false,
      lockedUntilMs: 0,
      failedAttempts: storedFailedAttempts,
      error:
        'Tu clave anterior requiere actualizarse para este dominio. Pulsa "Restablecer con Google" abajo para definirla nuevamente.',
    };
  }

  if (!check.ok) {
    const prior = storedLockedUntilMs > 0 && storedLockedUntilMs <= now ? 0 : storedFailedAttempts;
    const nextFailures = prior + 1;
    if (nextFailures >= ADMIN_MAX_ATTEMPTS) {
      return {
        verified: false,
        locked: true,
        lockedUntilMs: now + ADMIN_LOCKOUT_MS,
        failedAttempts: nextFailures,
        remainingAttempts: 0,
        error: 'Se superó el límite de 5 intentos. El Panel Administrativo quedó bloqueado 15 minutos.',
      };
    }
    const remainingAttempts = ADMIN_MAX_ATTEMPTS - nextFailures;
    return {
      verified: false,
      locked: false,
      lockedUntilMs: 0,
      failedAttempts: nextFailures,
      remainingAttempts,
      error: `Clave de administración incorrecta. Te quedan ${remainingAttempts} intento(s).`,
    };
  }

  const version = Math.max(1, Number(config?.passVersion) || 1);
  const { adminSessionToken, expiresAtMs } = createLocalAdminSession(version);
  return {
    verified: true,
    locked: false,
    failedAttempts: 0,
    lockedUntilMs: 0,
    adminSessionToken,
    expiresAtMs,
  };
}

export async function apiChangeAdminPasscode(
  currentPasscode: string,
  newPasscode: string,
  config: AdminSecurityConfig
): Promise<AdminPasscodeSetupResponse> {
  const cleanCurrent = currentPasscode.trim();
  const cleanNew = newPasscode.trim();
  if (cleanNew.length < 6 || cleanNew.length > 40) {
    throw new Error('La nueva clave de administración debe tener entre 6 y 40 caracteres.');
  }

  const attempt = await callAdminSecurityApi('/api/admin-security/change', 'POST', {
    currentPasscode: cleanCurrent,
    newPasscode: cleanNew,
    storedHash: config.passHash,
    storedSalt: config.passSalt,
    currentPassVersion: config.passVersion,
  });

  if (attempt.available) {
    if (!attempt.ok) {
      throw new Error(String(attempt.data.error || 'No se pudo cambiar la clave de administración.'));
    }
    return attempt.data as unknown as AdminPasscodeSetupResponse;
  }

  // Static deployment fallback (e.g., Vercel)
  const check = await verifyAdminPasscodeClient(cleanCurrent, config.passSalt, config.passHash);
  if (check.legacyServerOnly) {
    throw new Error(
      'Para migrar tu clave anterior en este dominio, bloquea el panel y usa "Restablecer con Google".'
    );
  }
  if (!check.ok) {
    throw new Error('La clave de administración actual es incorrecta.');
  }

  const { passHash, passSalt } = await hashAdminPasscodeClient(cleanNew);
  const nextVersion = Math.max(1, Number(config.passVersion) || 1) + 1;
  const { adminSessionToken, expiresAtMs } = createLocalAdminSession(nextVersion);
  return {
    passHash,
    passSalt,
    passVersion: nextVersion,
    adminSessionToken,
    expiresAtMs,
  };
}

export async function apiResetAdminPasscode(
  newPasscode: string,
  currentPassVersion: number
): Promise<AdminPasscodeSetupResponse> {
  const cleanNew = newPasscode.trim();
  if (cleanNew.length < 6 || cleanNew.length > 40) {
    throw new Error('La nueva clave de administración debe tener entre 6 y 40 caracteres.');
  }

  const attempt = await callAdminSecurityApi(
    '/api/admin-security/reset',
    'POST',
    {
      newPasscode: cleanNew,
      currentPassVersion,
    },
    true
  );

  if (attempt.available) {
    if (!attempt.ok) {
      const err = new Error(
        String(attempt.data.error || 'No se pudo restablecer la clave de administración.')
      ) as Error & { code?: string };
      err.code = typeof attempt.data.code === 'string' ? attempt.data.code : undefined;
      throw err;
    }
    return attempt.data as unknown as AdminPasscodeSetupResponse;
  }

  // Static deployment fallback (e.g., Vercel): enforce fresh Google re-authentication (<= 5 min)
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Debes iniciar sesión como administrador para continuar.');
  }
  const tokenResult = await currentUser.getIdTokenResult(true);
  const authTimeMs = Date.parse(tokenResult.authTime);
  if (!Number.isFinite(authTimeMs) || Date.now() - authTimeMs > 300_000) {
    const err = new Error(
      'Confirma primero tu identidad reciente con Google para restablecer la clave de administración.'
    ) as Error & { code?: string };
    err.code = 'REAUTH_REQUIRED';
    throw err;
  }

  const { passHash, passSalt } = await hashAdminPasscodeClient(cleanNew);
  const nextVersion = Math.max(1, Number(currentPassVersion) || 1) + 1;
  const { adminSessionToken, expiresAtMs } = createLocalAdminSession(nextVersion);
  return {
    passHash,
    passSalt,
    passVersion: nextVersion,
    adminSessionToken,
    expiresAtMs,
  };
}
