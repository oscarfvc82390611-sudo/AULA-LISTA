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
// SERVER-SIDE CRYPTOGRAPHIC ADMIN PASSKEY API CALLS
// ============================================================

export async function apiGetAdminSecurityStatus(): Promise<{ envPasscodeConfigured: boolean }> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/admin-security/status', {
    method: 'GET',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'No se pudo consultar el estado de seguridad administrativa.');
  }
  return { envPasscodeConfigured: Boolean(data.envPasscodeConfigured) };
}

export async function apiSetupAdminPasscode(passcode: string): Promise<AdminPasscodeSetupResponse> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/admin-security/setup', {
    method: 'POST',
    headers,
    body: JSON.stringify({ passcode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'No se pudo configurar la clave de administración.');
  }
  return data as AdminPasscodeSetupResponse;
}

export async function apiVerifyAdminPasscode(
  passcode: string,
  config: AdminSecurityConfig | null
): Promise<AdminPasscodeVerifyResult> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/admin-security/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      passcode,
      storedHash: config?.passHash || '',
      storedSalt: config?.passSalt || '',
      passVersion: config?.passVersion || 1,
      storedFailedAttempts: config?.failedAttempts || 0,
      storedLockedUntilMs: config?.lockedUntilMs || 0,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) {
    return data as AdminPasscodeVerifyResult;
  }
  return {
    verified: false,
    locked: Boolean(data.locked || res.status === 423),
    lockedUntilMs: Number(data.lockedUntilMs || 0),
    failedAttempts: Number(data.failedAttempts ?? (config?.failedAttempts || 0)),
    remainingAttempts: typeof data.remainingAttempts === 'number' ? data.remainingAttempts : undefined,
    error: data.error || 'Clave de administración incorrecta.',
  };
}

export async function apiChangeAdminPasscode(
  currentPasscode: string,
  newPasscode: string,
  config: AdminSecurityConfig
): Promise<AdminPasscodeSetupResponse> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/admin-security/change', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      currentPasscode,
      newPasscode,
      storedHash: config.passHash,
      storedSalt: config.passSalt,
      currentPassVersion: config.passVersion,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'No se pudo cambiar la clave de administración.');
  }
  return data as AdminPasscodeSetupResponse;
}

export async function apiResetAdminPasscode(
  newPasscode: string,
  currentPassVersion: number
): Promise<AdminPasscodeSetupResponse> {
  const headers = await getAdminAuthHeaders(true);
  const res = await fetch('/api/admin-security/reset', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      newPasscode,
      currentPassVersion,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'No se pudo restablecer la clave de administración.') as Error & {
      code?: string;
    };
    err.code = data.code;
    throw err;
  }
  return data as AdminPasscodeSetupResponse;
}
