import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  computeNextRenewalFromCycleKey,
  DEFAULT_SYSTEM_CONFIG,
  DEFAULT_TRIAL_LINK_TOKEN,
  getCurrentCycleKey,
  SUPER_ADMIN_EMAIL,
} from '../constants/education';
import type {
  ActivityConfig,
  AdminClientRecord,
  AssistantMessage,
  CommercialLicense,
  EducationalMaterial,
  LicenseType,
  MaterialContent,
  ModuleType,
  PaymentMethod,
  SalePaymentStatus,
  ServerTimeInfo,
  SystemConfig,
  UsageLog,
  UserProfile,
} from '../types';

let cachedServerTime: { info: ServerTimeInfo; fetchedAtMs: number } | null = null;

/**
 * Fetches authoritative UTC time, active billing cycle (YYYY-MM), and next renewal date
 * exclusively from the backend server (/api/system/server-time).
 */
export async function fetchAuthoritativeServerTime(forceRefresh = false): Promise<ServerTimeInfo> {
  if (!forceRefresh && cachedServerTime && Date.now() - cachedServerTime.fetchedAtMs < 60_000) {
    return cachedServerTime.info;
  }
  try {
    const res = await fetch('/api/system/server-time', {
      method: 'GET',
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json()) as Partial<ServerTimeInfo>;
      if (data.currentCycleKey && /^\d{4}-(0[1-9]|1[0-2])$/.test(data.currentCycleKey)) {
        const computed = computeNextRenewalFromCycleKey(data.currentCycleKey);
        const info: ServerTimeInfo = {
          serverNowMs: Number(data.serverNowMs || Date.now()),
          serverNowIso: String(data.serverNowIso || new Date().toISOString()),
          currentCycleKey: data.currentCycleKey,
          nextRenewalIso: data.nextRenewalIso || computed.nextRenewalIso,
          nextRenewalLabel: data.nextRenewalLabel || computed.nextRenewalLabel,
          timezone: 'UTC',
        };
        cachedServerTime = { info, fetchedAtMs: Date.now() };
        return info;
      }
    }
  } catch {
    // Offline fallback only; Firestore Rules still strictly enforce server request.time on writes
  }
  const fallbackCycle = getCurrentCycleKey();
  const computed = computeNextRenewalFromCycleKey(fallbackCycle);
  return {
    serverNowMs: Date.now(),
    serverNowIso: new Date().toISOString(),
    currentCycleKey: fallbackCycle,
    nextRenewalIso: computed.nextRenewalIso,
    nextRenewalLabel: computed.nextRenewalLabel,
    timezone: 'UTC',
  };
}

/**
 * Asks the backend server (/api/quota/check-renewal) to verify the active cycle and execute
 * Day-1 monthly renewal server-side when eligible.
 */
export async function requestServerQuotaRenewalCheck(): Promise<{
  renewed: boolean;
  serverTime: ServerTimeInfo;
} | null> {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch('/api/quota/check-renewal', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { renewed?: boolean; serverTime?: ServerTimeInfo };
    if (data.serverTime?.currentCycleKey) {
      cachedServerTime = { info: data.serverTime, fetchedAtMs: Date.now() };
      return { renewed: Boolean(data.renewed), serverTime: data.serverTime };
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function generateId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14) + Date.now().toString(36);
  return sanitizeId(`${prefix}_${random}`);
}

export function generateCommercialCode(type: LicenseType): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const segment = (len: number) => {
    let out = '';
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    for (let i = 0; i < len; i++) {
      out += alphabet[arr[i] % alphabet.length];
    }
    return out;
  };
  const prefix = type === 'lifetime' ? 'AULA' : 'PACK';
  return `${prefix}-${segment(4)}-${segment(4)}-${segment(4)}`;
}

export function generateTrialLinkToken(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(6);
  crypto.getRandomValues(arr);
  let suffix = '';
  for (let i = 0; i < arr.length; i++) {
    suffix += alphabet[arr[i] % alphabet.length];
  }
  return `PRUEBA-${suffix}`;
}

export async function getSystemConfig(): Promise<SystemConfig> {
  const path = 'systemConfig/global';
  try {
    const snap = await getDoc(doc(db, 'systemConfig', 'global'));
    if (!snap.exists()) {
      return DEFAULT_SYSTEM_CONFIG;
    }
    const data = snap.data();
    return {
      trialLimit: Number(data.trialLimit ?? DEFAULT_SYSTEM_CONFIG.trialLimit),
      lifetimeMonthlyLimit: Number(data.lifetimeMonthlyLimit ?? DEFAULT_SYSTEM_CONFIG.lifetimeMonthlyLimit),
      defaultPackCredits: Number(data.defaultPackCredits ?? DEFAULT_SYSTEM_CONFIG.defaultPackCredits),
      lifetimePriceCop: Number(data.lifetimePriceCop ?? DEFAULT_SYSTEM_CONFIG.lifetimePriceCop),
      packPriceCop: Number(data.packPriceCop ?? DEFAULT_SYSTEM_CONFIG.packPriceCop),
      requireLicenseToUse:
        typeof data.requireLicenseToUse === 'boolean'
          ? data.requireLicenseToUse
          : DEFAULT_SYSTEM_CONFIG.requireLicenseToUse,
      trialLinkEnabled:
        typeof data.trialLinkEnabled === 'boolean'
          ? data.trialLinkEnabled
          : DEFAULT_SYSTEM_CONFIG.trialLinkEnabled,
      trialLinkToken:
        typeof data.trialLinkToken === 'string' && data.trialLinkToken.trim().length >= 4
          ? data.trialLinkToken.trim().toUpperCase()
          : DEFAULT_TRIAL_LINK_TOKEN,
      updatedAt: data.updatedAt ?? null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSystemConfig(config: Omit<SystemConfig, 'updatedAt'>): Promise<void> {
  const path = 'systemConfig/global';
  const cleanToken = (config.trialLinkToken || DEFAULT_TRIAL_LINK_TOKEN)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 40);
  try {
    await setDoc(doc(db, 'systemConfig', 'global'), {
      trialLimit: Math.max(1, Math.min(1000, Math.round(config.trialLimit))),
      lifetimeMonthlyLimit: Math.max(10, Math.min(10000, Math.round(config.lifetimeMonthlyLimit))),
      defaultPackCredits: Math.max(5, Math.min(5000, Math.round(config.defaultPackCredits))),
      lifetimePriceCop: Math.max(0, Math.min(50000000, Math.round(config.lifetimePriceCop))),
      packPriceCop: Math.max(0, Math.min(50000000, Math.round(config.packPriceCop))),
      requireLicenseToUse: Boolean(config.requireLicenseToUse),
      trialLinkEnabled: config.trialLinkEnabled !== false,
      trialLinkToken: cleanToken.length >= 4 ? cleanToken : DEFAULT_TRIAL_LINK_TOKEN,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase());
}

export async function checkIsUserAdmin(user: User): Promise<boolean> {
  if (isBootstrappedAdminEmail(user.email) && user.emailVerified) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function ensureUserProfile(
  user: User,
  serverCycleKey?: string
): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const isSuperAdmin = isBootstrappedAdminEmail(user.email) && user.emailVerified;
    const currentCycle =
      serverCycleKey && /^\d{4}-(0[1-9]|1[0-2])$/.test(serverCycleKey)
        ? serverCycleKey
        : (await fetchAuthoritativeServerTime()).currentCycleKey;

    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      // Guarantee bootstrapped super-admin always has admin role & lifetime quota even if created earlier as trial
      if (isSuperAdmin && (existing.role !== 'admin' || existing.licenseStatus !== 'lifetime')) {
        await updateDoc(userRef, {
          role: 'admin',
          licenseStatus: 'lifetime',
          aiMonthlyLimit: Math.max(existing.aiMonthlyLimit || 0, DEFAULT_SYSTEM_CONFIG.lifetimeMonthlyLimit),
          usageCycleKey: existing.usageCycleKey || currentCycle,
          updatedAt: serverTimestamp(),
        });
        const refreshed = await getDoc(userRef);
        return refreshed.data() as UserProfile;
      }
      return existing;
    }

    const nowPayload = {
      uid: user.uid,
      email: (user.email || '').slice(0, 200),
      displayName: (user.displayName || user.email?.split('@')[0] || 'Docente').slice(0, 120),
      institution: '',
      defaultLevel: 'Secundaria',
      customSubjects: [] as string[],
      role: isSuperAdmin ? ('admin' as const) : ('teacher' as const),
      licenseStatus: isSuperAdmin ? ('lifetime' as const) : ('trial' as const),
      licenseCode: '',
      lastPackCode: '',
      aiMonthlyLimit: isSuperAdmin ? DEFAULT_SYSTEM_CONFIG.lifetimeMonthlyLimit : DEFAULT_SYSTEM_CONFIG.trialLimit,
      aiBonusCredits: 0,
      aiUsedCount: 0,
      usageCycleKey: currentCycle,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, nowPayload);
    const createdSnap = await getDoc(userRef);
    return createdSnap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Automatically and idempotently renews the monthly AI quota for active Lifetime Licenses
 * once per UTC calendar month using exclusively the server clock (backend + Firestore Rules Tier 2E).
 * Trial and revoked accounts are strictly excluded and never renewed.
 */
export async function checkAndRenewMonthlyQuota(
  profile: UserProfile,
  serverCycleKey?: string
): Promise<UserProfile> {
  if (profile.licenseStatus !== 'lifetime') return profile;
  const authoritativeCycle =
    serverCycleKey && /^\d{4}-(0[1-9]|1[0-2])$/.test(serverCycleKey)
      ? serverCycleKey
      : (await fetchAuthoritativeServerTime()).currentCycleKey;

  if (profile.usageCycleKey === authoritativeCycle) return profile;

  const userRef = doc(db, 'users', profile.uid);

  // First try authoritative backend renewal endpoint (executes strictly with server UTC time)
  const serverCheck = await requestServerQuotaRenewalCheck();
  if (serverCheck?.renewed) {
    const refreshed = await getDoc(userRef);
    return refreshed.exists() ? (refreshed.data() as UserProfile) : profile;
  }

  // Transactional idempotent fallback (still strictly enforced by Firestore Rules request.time Tier 2E)
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) return;
      const latest = snap.data() as UserProfile;
      if (latest.licenseStatus !== 'lifetime') return;
      if (latest.usageCycleKey === authoritativeCycle) return;
      tx.update(userRef, {
        aiUsedCount: 0,
        usageCycleKey: authoritativeCycle,
        deviceSwitchCount: 0,
        updatedAt: serverTimestamp(),
      });
    });
    const refreshed = await getDoc(userRef);
    return refreshed.exists() ? (refreshed.data() as UserProfile) : profile;
  } catch {
    // Clock boundary or already renewed concurrently — safe to ignore and retry next check
    const refreshed = await getDoc(userRef).catch(() => null);
    return refreshed?.exists() ? (refreshed.data() as UserProfile) : profile;
  }
}

const LOCAL_DEVICE_ID_KEY = 'aulalista_device_id_v1';

export function getOrCreateLocalDeviceId(): string {
  if (typeof window === 'undefined') return 'server_device';
  try {
    const existing = window.localStorage.getItem(LOCAL_DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      return existing;
    }
    const generated = generateId('dev');
    window.localStorage.setItem(LOCAL_DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return generateId('dev');
  }
}

export function getLocalDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Dispositivo web';
  const ua = navigator.userAgent || '';
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Windows/i.test(ua)
    ? 'Windows'
    : /Mac OS X/i.test(ua)
    ? 'macOS'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Navegador';
  const browser = /Edg/i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua)
    ? 'Chrome'
    : /Safari/i.test(ua)
    ? 'Safari'
    : /Firefox/i.test(ua)
    ? 'Firefox'
    : 'Web';
  return `${os} · ${browser}`.slice(0, 120);
}

/**
 * Registers this browser as the single active device for the teacher's account
 * (enforced by Firestore Rules Tier 2F). Opening the account on another device
 * immediately notifies and locks the previous session.
 */
export async function registerActiveDevice(profile: UserProfile): Promise<UserProfile> {
  const localId = getOrCreateLocalDeviceId();
  const localLabel = getLocalDeviceLabel();
  if (profile.activeDeviceId === localId && profile.activeDeviceLabel === localLabel) {
    return profile;
  }

  const prevSwitches = typeof profile.deviceSwitchCount === 'number' ? profile.deviceSwitchCount : 0;
  const isSwitchFromOther = Boolean(profile.activeDeviceId && profile.activeDeviceId !== localId);
  const nextSwitchCount = Math.min(500, isSwitchFromOther ? prevSwitches + 1 : prevSwitches);

  const userRef = doc(db, 'users', profile.uid);
  try {
    await updateDoc(userRef, {
      activeDeviceId: localId,
      activeDeviceLabel: localLabel,
      deviceSwitchCount: nextSwitchCount,
      updatedAt: serverTimestamp(),
    });
    const refreshed = await getDoc(userRef);
    return refreshed.exists() ? (refreshed.data() as UserProfile) : profile;
  } catch {
    return profile;
  }
}

/**
 * Activates the one-time 15-credit trial for a teacher who opened the Official Trial Link
 * (/?plan=prueba&t=...). Validated server-side by Firestore Rules Tier 2G.
 */
export async function activateOfficialTrialLink(
  profile: UserProfile,
  rawToken: string,
  systemConfig: SystemConfig
): Promise<{ profile: UserProfile; unlocked: boolean; message?: string }> {
  if (profile.licenseStatus !== 'trial' || profile.trialUnlocked) {
    return { profile, unlocked: false };
  }
  const cleanToken = rawToken.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
  const expectedToken = (systemConfig.trialLinkToken || DEFAULT_TRIAL_LINK_TOKEN).trim().toUpperCase();
  if (systemConfig.trialLinkEnabled === false || !cleanToken || cleanToken !== expectedToken) {
    return {
      profile,
      unlocked: false,
      message: 'Este enlace de prueba gratuita ya no está activo. Solicita uno vigente o tu Plan Mensual Docente al 310 570 5568.',
    };
  }

  const trialCredits = Math.max(1, Math.min(25, Math.round(systemConfig.trialLimit || 15)));
  const userRef = doc(db, 'users', profile.uid);
  try {
    await updateDoc(userRef, {
      trialUnlocked: true,
      trialTokenUsed: cleanToken,
      aiMonthlyLimit: trialCredits,
      updatedAt: serverTimestamp(),
    });
    const refreshed = await getDoc(userRef);
    return {
      profile: refreshed.exists() ? (refreshed.data() as UserProfile) : profile,
      unlocked: true,
      message: `¡Prueba oficial activada! Tienes ${trialCredits} generaciones gratuitas para probar AULALISTA.`,
    };
  } catch {
    return {
      profile,
      unlocked: false,
      message: 'No se pudo activar la prueba con este enlace. Verifica con soporte al 310 570 5568.',
    };
  }
}

export function sanitizeTeacherPhone(raw?: string): string {
  const cleaned = String(raw || '')
    .replace(/[^0-9+()\-\s]/g, '')
    .trim()
    .slice(0, 30);
  if (!cleaned) return '';
  return cleaned.length >= 7 ? cleaned : '';
}

export async function updateUserPreferences(
  uid: string,
  updates: {
    displayName: string;
    institution: string;
    defaultLevel: string;
    phone?: string;
    customSubjects: string[];
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const cleanSubjects = Array.from(
      new Set(
        updates.customSubjects
          .map((s) => s.trim().slice(0, 60))
          .filter((s) => s.length > 0)
      )
    ).slice(0, 30);

    const rawPhone = String(updates.phone ?? '').trim();
    if (rawPhone) {
      const sanitized = sanitizeTeacherPhone(rawPhone);
      if (!sanitized) {
        throw new Error('Ingresa un número de celular/WhatsApp válido (mínimo 7 dígitos, ej: +57 310 570 5568).');
      }
    }

    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, 120) || 'Docente',
      institution: updates.institution.trim().slice(0, 160),
      defaultLevel: updates.defaultLevel.trim().slice(0, 80) || 'Secundaria',
      phone: sanitizeTeacherPhone(updates.phone),
      customSubjects: cleanSubjects,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('número de celular')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveUserPhone(uid: string, rawPhone: string): Promise<string> {
  const path = `users/${uid}`;
  const trimmed = String(rawPhone || '').trim();
  const sanitized = sanitizeTeacherPhone(trimmed);
  if (trimmed && !sanitized) {
    throw new Error('Ingresa un número de celular/WhatsApp válido (mínimo 7 dígitos, ej: +57 310 570 5568).');
  }
  try {
    await updateDoc(doc(db, 'users', uid), {
      phone: sanitized,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveUserPreferredTheme(uid: string, themeId: string): Promise<void> {
  const path = `users/${uid}`;
  const cleanThemeId = themeId.trim().toLowerCase().slice(0, 40);
  if (!/^[a-z0-9-]+$/.test(cleanThemeId)) return;
  try {
    await updateDoc(doc(db, 'users', uid), {
      preferredTheme: cleanThemeId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementUserUsageAndLog(
  profile: UserProfile,
  moduleType: ModuleType | 'asistente',
  subject: string,
  level: string
): Promise<void> {
  const userPath = `users/${profile.uid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', profile.uid), {
      aiUsedCount: profile.aiUsedCount + 1,
      updatedAt: serverTimestamp(),
    });

    const logId = generateId('log');
    batch.set(doc(db, 'usageLogs', logId), {
      ownerId: profile.uid,
      moduleType,
      subject: subject.trim().slice(0, 100) || 'General',
      level: level.trim().slice(0, 80) || 'General',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function redeemLicenseCode(
  profile: UserProfile,
  rawCode: string
): Promise<{ type: LicenseType; message: string }> {
  const normalizedCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (normalizedCode.length < 6 || normalizedCode.length > 40) {
    throw new Error('Formato de código inválido. Verifica el código entregado por AULALISTA.');
  }

  const licPath = `licenses/${normalizedCode}`;
  let licSnap;
  try {
    licSnap = await getDoc(doc(db, 'licenses', normalizedCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, licPath);
  }

  if (!licSnap.exists()) {
    throw new Error('El código ingresado no existe. Verifica cada carácter e intenta nuevamente.');
  }

  const license = licSnap.data() as CommercialLicense;
  if (license.status === 'active') {
    throw new Error('Este código ya fue activado anteriormente en una cuenta personal.');
  }
  if (license.status === 'revoked') {
    throw new Error('Este código ha sido revocado. Contacta a soporte comercial al 310 570 5568.');
  }
  const reserved = (license.reservedEmail || '').trim().toLowerCase();
  if (reserved && reserved !== profile.email.trim().toLowerCase()) {
    throw new Error(
      `Este código es exclusivo para el correo autorizado (${reserved}) y no puede ser usado en otra cuenta.`
    );
  }

  try {
    const batch = writeBatch(db);
    const licRef = doc(db, 'licenses', normalizedCode);
    const userRef = doc(db, 'users', profile.uid);

    batch.update(licRef, {
      status: 'active',
      assignedToUid: profile.uid,
      assignedToEmail: profile.email,
      activatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (license.type === 'lifetime') {
      const serverTime = await fetchAuthoritativeServerTime();
      batch.update(userRef, {
        licenseStatus: 'lifetime',
        licenseCode: normalizedCode,
        licenseActivatedAt: serverTimestamp(),
        aiMonthlyLimit: license.monthlyLimit,
        aiBonusCredits: profile.aiBonusCredits + license.bonusCredits,
        aiUsedCount: 0,
        usageCycleKey: serverTime.currentCycleKey,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(userRef, {
        lastPackCode: normalizedCode,
        aiBonusCredits: profile.aiBonusCredits + license.bonusCredits,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return {
      type: license.type,
      message:
        license.type === 'lifetime'
          ? `¡Plan Mensual Docente activado! Dispones de ${license.monthlyLimit} generaciones mensuales con renovación automática cada mes${
              license.bonusCredits > 0 ? ` + ${license.bonusCredits} créditos extra` : ''
            }.`
          : `¡Paquete de generaciones activado! Se sumaron ${license.bonusCredits} generaciones adicionales a tu cuenta.`,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, licPath);
  }
}

// Materials Library (Strictly Private per Teacher)
export async function listUserMaterials(uid: string): Promise<EducationalMaterial[]> {
  const path = 'materials';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<EducationalMaterial, 'id'>),
    }));
  } catch {
    // Fallback without composite index if Firestore index is still building
    try {
      const fallbackQ = query(collection(db, path), where('ownerId', '==', uid), limit(100));
      const snap = await getDocs(fallbackQ);
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<EducationalMaterial, 'id'>),
      }));
      return list.sort((a, b) => {
        const ta = a.updatedAt?.toMillis?.() ?? 0;
        const tb = b.updatedAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.LIST, path);
    }
  }
}

export async function saveMaterialToLibrary(
  uid: string,
  type: ModuleType,
  config: ActivityConfig,
  content: MaterialContent
): Promise<EducationalMaterial> {
  const materialId = generateId('mat');
  const path = `materials/${materialId}`;
  try {
    const payload = {
      ownerId: uid,
      type,
      title: (content.title || `${config.topic}`).trim().slice(0, 200),
      subject: config.subject.trim().slice(0, 100),
      topic: config.topic.trim().slice(0, 200),
      level: config.level.trim().slice(0, 80),
      studentAge: config.studentAge.trim().slice(0, 40),
      studentCount: Math.max(1, Math.min(500, Math.round(Number(config.studentCount) || 25))),
      duration: config.duration.trim().slice(0, 60) || '60 minutos',
      difficulty: config.difficulty,
      learningObjective: config.learningObjective.trim().slice(0, 600),
      extraInstructions: config.extraInstructions.trim().slice(0, 1000),
      content,
      favorite: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'materials', materialId), payload);
    const saved = await getDoc(doc(db, 'materials', materialId));
    return { id: saved.id, ...(saved.data() as Omit<EducationalMaterial, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMaterialInLibrary(
  materialId: string,
  updates: {
    title: string;
    subject: string;
    topic: string;
    level: string;
    studentAge: string;
    studentCount: number;
    duration: string;
    difficulty: 'Básica' | 'Intermedia' | 'Avanzada';
    learningObjective: string;
    extraInstructions: string;
    content: MaterialContent;
    favorite: boolean;
  }
): Promise<void> {
  const path = `materials/${materialId}`;
  try {
    await updateDoc(doc(db, 'materials', materialId), {
      title: updates.title.trim().slice(0, 200),
      subject: updates.subject.trim().slice(0, 100),
      topic: updates.topic.trim().slice(0, 200),
      level: updates.level.trim().slice(0, 80),
      studentAge: updates.studentAge.trim().slice(0, 40),
      studentCount: Math.max(1, Math.min(500, Math.round(updates.studentCount))),
      duration: updates.duration.trim().slice(0, 60),
      difficulty: updates.difficulty,
      learningObjective: updates.learningObjective.trim().slice(0, 600),
      extraInstructions: updates.extraInstructions.trim().slice(0, 1000),
      content: updates.content,
      favorite: updates.favorite,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleMaterialFavorite(materialId: string, favorite: boolean): Promise<void> {
  const path = `materials/${materialId}`;
  try {
    await updateDoc(doc(db, 'materials', materialId), {
      favorite,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMaterialFromLibrary(materialId: string): Promise<void> {
  const path = `materials/${materialId}`;
  try {
    await deleteDoc(doc(db, 'materials', materialId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// AI Educational Assistant Chat History (Strictly Private per Teacher)
export async function listChatMessages(uid: string): Promise<AssistantMessage[]> {
  const path = 'chatMessages';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(60));
    const snap = await getDocs(q);
    const msgs = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AssistantMessage, 'id'>),
    }));
    return msgs.sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveChatMessage(
  uid: string,
  role: 'user' | 'assistant',
  text: string,
  subject: string
): Promise<AssistantMessage> {
  const msgId = generateId('msg');
  const path = `chatMessages/${msgId}`;
  try {
    const payload = {
      ownerId: uid,
      role,
      text: text.trim().slice(0, 12000),
      subject: subject.trim().slice(0, 100),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'chatMessages', msgId), payload);
    const snap = await getDoc(doc(db, 'chatMessages', msgId));
    return { id: snap.id, ...(snap.data() as Omit<AssistantMessage, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearChatHistory(messages: AssistantMessage[]): Promise<void> {
  const path = 'chatMessages';
  try {
    const batch = writeBatch(db);
    messages.slice(0, 50).forEach((m) => {
      batch.delete(doc(db, 'chatMessages', m.id));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================
// ADMIN-ONLY OPERATIONS (Enforced by Firestore Rules isAdmin())
// ============================================================
export async function adminListUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListLicenses(): Promise<CommercialLicense[]> {
  const path = 'licenses';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as CommercialLicense);
    return list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListUsageLogs(): Promise<UsageLog[]> {
  const path = 'usageLogs';
  try {
    const q = query(collection(db, path), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<UsageLog, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminCreateLicense(
  adminUid: string,
  params: {
    type: LicenseType;
    monthlyLimit: number;
    bonusCredits: number;
    priceCop: number;
    notes: string;
    reservedEmail?: string;
    buyerName?: string;
    buyerPhone?: string;
    paymentMethod?: PaymentMethod;
    paymentStatus?: SalePaymentStatus;
    customCode?: string;
  }
): Promise<CommercialLicense> {
  const code = params.customCode
    ? params.customCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40)
    : generateCommercialCode(params.type);
  const cleanReserved = (params.reservedEmail || '').trim().toLowerCase().slice(0, 200);
  const path = `licenses/${code}`;
  try {
    const payload = {
      code,
      type: params.type,
      status: 'available' as const,
      monthlyLimit: Math.max(0, Math.min(10000, Math.round(params.monthlyLimit))),
      bonusCredits: Math.max(0, Math.min(10000, Math.round(params.bonusCredits))),
      priceCop: Math.max(0, Math.min(50000000, Math.round(params.priceCop))),
      notes: params.notes.trim().slice(0, 300),
      reservedEmail: cleanReserved,
      buyerName: (params.buyerName || '').trim().slice(0, 140),
      buyerPhone: (params.buyerPhone || '').trim().slice(0, 40),
      paymentMethod: params.paymentMethod || ('Nequi' as PaymentMethod),
      paymentStatus: params.paymentStatus || ('paid' as SalePaymentStatus),
      assignedToUid: '',
      assignedToEmail: '',
      createdByUid: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'licenses', code), payload);
    const snap = await getDoc(doc(db, 'licenses', code));
    return snap.data() as CommercialLicense;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminUpdateLicenseSale(
  code: string,
  updates: {
    buyerName: string;
    buyerPhone: string;
    reservedEmail: string;
    priceCop: number;
    paymentMethod: PaymentMethod;
    paymentStatus: SalePaymentStatus;
    notes: string;
  }
): Promise<void> {
  const path = `licenses/${code}`;
  try {
    await updateDoc(doc(db, 'licenses', code), {
      buyerName: updates.buyerName.trim().slice(0, 140),
      buyerPhone: updates.buyerPhone.trim().slice(0, 40),
      reservedEmail: updates.reservedEmail.trim().toLowerCase().slice(0, 200),
      priceCop: Math.max(0, Math.min(50000000, Math.round(updates.priceCop))),
      paymentMethod: updates.paymentMethod,
      paymentStatus: updates.paymentStatus,
      notes: updates.notes.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateLicenseStatus(
  license: CommercialLicense,
  newStatus: 'available' | 'active' | 'revoked'
): Promise<void> {
  const path = `licenses/${license.code}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'licenses', license.code), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
    if (license.assignedToUid && license.type === 'lifetime') {
      batch.update(doc(db, 'users', license.assignedToUid), {
        licenseStatus: newStatus === 'revoked' ? 'revoked' : 'lifetime',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteAvailableLicense(code: string): Promise<void> {
  const path = `licenses/${code}`;
  try {
    await deleteDoc(doc(db, 'licenses', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminUpdateUserAccount(
  targetUser: UserProfile,
  adminUid: string,
  updates: {
    role: 'teacher' | 'admin';
    licenseStatus: 'trial' | 'lifetime' | 'revoked';
    aiMonthlyLimit: number;
    aiBonusCredits: number;
    aiUsedCount: number;
  }
): Promise<void> {
  const path = `users/${targetUser.uid}`;
  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      role: updates.role,
      licenseStatus: updates.licenseStatus,
      aiMonthlyLimit: Math.max(0, Math.min(10000, Math.round(updates.aiMonthlyLimit))),
      aiBonusCredits: Math.max(0, Math.min(10000, Math.round(updates.aiBonusCredits))),
      aiUsedCount: Math.max(0, Math.min(100000, Math.round(updates.aiUsedCount))),
      updatedAt: serverTimestamp(),
    });

    if (updates.role === 'admin' && targetUser.role !== 'admin') {
      await setDoc(doc(db, 'admins', targetUser.uid), {
        uid: targetUser.uid,
        email: targetUser.email,
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
      });
    } else if (updates.role === 'teacher' && targetUser.role === 'admin' && targetUser.uid !== adminUid) {
      await deleteDoc(doc(db, 'admins', targetUser.uid));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Idempotently renews all active Lifetime accounts whose usageCycleKey is behind the
 * authoritative server month — even if those users have not opened the app yet.
 * Strictly skips trial/revoked users and users already synced for the current month.
 */
export async function adminSyncAllLifetimeRenewals(
  users: UserProfile[],
  serverCycleKey?: string
): Promise<{ syncedCount: number; currentCycleKey: string }> {
  const authoritativeCycle =
    serverCycleKey && /^\d{4}-(0[1-9]|1[0-2])$/.test(serverCycleKey)
      ? serverCycleKey
      : (await fetchAuthoritativeServerTime(true)).currentCycleKey;

  const pending = users.filter(
    (u) => u.licenseStatus === 'lifetime' && u.usageCycleKey !== authoritativeCycle
  );

  if (pending.length === 0) {
    return { syncedCount: 0, currentCycleKey: authoritativeCycle };
  }

  let syncedCount = 0;
  // Firestore writeBatch limit is 500 writes per batch; chunk cleanly by 400
  for (let i = 0; i < pending.length; i += 400) {
    const chunk = pending.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const u of chunk) {
      batch.update(doc(db, 'users', u.uid), {
        aiUsedCount: 0,
        usageCycleKey: authoritativeCycle,
        deviceSwitchCount: 0,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      syncedCount += chunk.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'users');
    }
  }

  return { syncedCount, currentCycleKey: authoritativeCycle };
}

// ============================================================
// ADMIN-ONLY CLIENT SUBSCRIPTION DATABASE (/adminClients)
// ============================================================

function sanitizePaidMonths(months: string[]): string[] {
  const valid = months
    .map((m) => m.trim())
    .filter((m) => /^20[2-9][0-9]-(0[1-9]|1[0-2])$/.test(m));
  return Array.from(new Set(valid)).sort().slice(0, 60);
}

export async function adminListClients(): Promise<AdminClientRecord[]> {
  const path = 'adminClients';
  try {
    const q = query(collection(db, path), limit(300));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as AdminClientRecord);
    return list.sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpsertClient(
  adminUid: string,
  params: {
    id?: string;
    linkedUid?: string;
    fullName: string;
    email: string;
    phone: string;
    institution: string;
    active: boolean;
    monthlyFeeCop: number;
    paymentMethod: PaymentMethod;
    paidMonths: string[];
    notes: string;
    syncUserAccount?: boolean;
    existingUserMonthlyLimit?: number;
    defaultMonthlyLimit?: number;
    serverCycleKey?: string;
  }
): Promise<AdminClientRecord> {
  const isUpdate = Boolean(params.id);
  const clientId = params.id ? sanitizeId(params.id) : generateId('cli');
  const path = `adminClients/${clientId}`;
  const cleanPaidMonths = sanitizePaidMonths(params.paidMonths);
  const cleanLinkedUid = sanitizeId(params.linkedUid || '');
  const cleanFee = Math.max(0, Math.min(50000000, Math.round(params.monthlyFeeCop || 0)));

  try {
    const batch = writeBatch(db);
    const clientRef = doc(db, 'adminClients', clientId);

    if (isUpdate) {
      batch.update(clientRef, {
        linkedUid: cleanLinkedUid,
        fullName: params.fullName.trim().slice(0, 140) || 'Cliente',
        email: params.email.trim().toLowerCase().slice(0, 200),
        phone: params.phone.trim().slice(0, 40),
        institution: params.institution.trim().slice(0, 160),
        active: Boolean(params.active),
        monthlyFeeCop: cleanFee,
        paymentMethod: params.paymentMethod || 'Nequi',
        paidMonths: cleanPaidMonths,
        notes: params.notes.trim().slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(clientRef, {
        id: clientId,
        linkedUid: cleanLinkedUid,
        fullName: params.fullName.trim().slice(0, 140) || 'Cliente',
        email: params.email.trim().toLowerCase().slice(0, 200),
        phone: params.phone.trim().slice(0, 40),
        institution: params.institution.trim().slice(0, 160),
        active: Boolean(params.active),
        monthlyFeeCop: cleanFee,
        paymentMethod: params.paymentMethod || 'Nequi',
        paidMonths: cleanPaidMonths,
        notes: params.notes.trim().slice(0, 500),
        createdByUid: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (params.syncUserAccount && cleanLinkedUid) {
      const userRef = doc(db, 'users', cleanLinkedUid);
      if (params.active) {
        const cycle =
          params.serverCycleKey && /^20[2-9][0-9]-(0[1-9]|1[0-2])$/.test(params.serverCycleKey)
            ? params.serverCycleKey
            : getCurrentCycleKey();
        const targetLimit = Math.max(
          params.existingUserMonthlyLimit || 0,
          params.defaultMonthlyLimit || DEFAULT_SYSTEM_CONFIG.lifetimeMonthlyLimit
        );
        batch.update(userRef, {
          licenseStatus: 'lifetime',
          aiMonthlyLimit: Math.max(10, Math.min(10000, Math.round(targetLimit))),
          usageCycleKey: cycle,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(userRef, {
          licenseStatus: 'revoked',
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    const snap = await getDoc(clientRef);
    return snap.data() as AdminClientRecord;
  } catch (error) {
    handleFirestoreError(error, isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function adminDeleteClient(clientId: string): Promise<void> {
  const cleanId = sanitizeId(clientId);
  const path = `adminClients/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'adminClients', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

