import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  BookOpen,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Headphones,
  Home,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Palette,
  Presentation,
  QrCode,
  Shield,
  Smartphone,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { DEFAULT_SYSTEM_CONFIG } from './constants/education';
import {
  getThemeById,
  isValidThemeId,
  loadSavedThemeId,
  saveThemeId,
  type AppThemeId,
} from './constants/themes';
import { auth, db, signInWithGoogle, signOutUser } from './lib/firebase';
import type { AdminSessionState } from './services/adminSecurityService';
import {
  activateOfficialTrialLink,
  checkAndRenewMonthlyQuota,
  checkIsUserAdmin,
  ensureUserProfile,
  fetchAuthoritativeServerTime,
  getOrCreateLocalDeviceId,
  getSystemConfig,
  listUserMaterials,
  registerActiveDevice,
  saveUserPreferredTheme,
} from './services/firestoreService';
import {
  apiRevokeGradingSession,
  extractQrTokenFromText,
  type GradingSessionState,
} from './services/qrSecurityService';
import type {
  AppSection,
  EducationalMaterial,
  ServerTimeInfo,
  SystemConfig,
  UserProfile,
} from './types';
import { AdminPanelView } from './components/AdminPanelView';
import { AssistantView } from './components/AssistantView';
import { AulaListaLogo } from './components/AulaListaLogo';
import { CalificadorView } from './components/CalificadorView';
import { DashboardHome } from './components/DashboardHome';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingView } from './components/LandingView';
import { LibraryView } from './components/LibraryView';
import { LicenseRequiredGate } from './components/LicenseRequiredGate';
import { ModuleGenerator } from './components/ModuleGenerator';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ProfileView } from './components/ProfileView';
import { PublicOnlineExamView } from './components/PublicOnlineExamView';
import { PublicStudentReportView } from './components/PublicStudentReportView';
import { StudentQrNoticeView } from './components/StudentQrNoticeView';
import { StudentsOrganizerView } from './components/StudentsOrganizerView';
import { SupportView } from './components/SupportView';
import { ThemePickerModal, ThemeShowcasePage } from './components/ThemeBackdropPicker';
import { isValidOnlineExamToken } from './services/onlineExamService';
import { isValidReportShareToken } from './services/studentReportCardService';

const SECTION_LABELS: Record<AppSection, string> = {
  inicio: 'Panel Principal',
  clase: 'Crear Clases',
  taller: 'Crear Talleres',
  evaluacion: 'Evaluaciones',
  presentacion: 'Presentaciones',
  guia: 'Guías de Aprendizaje',
  calificador: 'Calificador IA (QR)',
  estudiantes: 'Mis Estudiantes y Notas',
  asistente: 'Asistente Educativo IA',
  biblioteca: 'Mi Biblioteca',
  perfil: 'Mi Perfil',
  soporte: 'Contacto y Soporte',
  admin: 'Panel Administrativo',
};

function AulaListaWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [systemConfig, setSystemConfig] = useState<SystemConfig>(DEFAULT_SYSTEM_CONFIG);
  const [serverTime, setServerTime] = useState<ServerTimeInfo | null>(null);
  const [materials, setMaterials] = useState<EducationalMaterial[]>([]);
  const [loadingMaterials, setLoadingMaterials] = useState(false);

  const [section, setSection] = useState<AppSection>('inicio');
  const [selectedLibraryMaterial, setSelectedLibraryMaterial] = useState<EducationalMaterial | null>(
    null
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Windows-Style 8-Palette Visual Theme (live preview + explicit Guardar + cloud sync)
  const [themeId, setThemeId] = useState<AppThemeId>(() => loadSavedThemeId());
  const [draftThemeId, setDraftThemeId] = useState<AppThemeId | null>(null);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [savingTheme, setSavingTheme] = useState(false);
  const [themeToast, setThemeToast] = useState<string | null>(null);

  const effectiveThemeId = draftThemeId ?? themeId;
  const activeTheme = useMemo(() => getThemeById(effectiveThemeId), [effectiveThemeId]);

  const handleOpenThemePicker = useCallback(() => {
    setDraftThemeId(themeId);
    setThemePickerOpen(true);
    setMobileMenuOpen(false);
  }, [themeId]);

  const handleCancelThemePicker = useCallback(() => {
    setDraftThemeId(null);
    setThemePickerOpen(false);
  }, []);

  const handleSaveTheme = useCallback(
    async (nextId: AppThemeId) => {
      setSavingTheme(true);
      try {
        setThemeId(nextId);
        saveThemeId(nextId);
        if (user) {
          await saveUserPreferredTheme(user.uid, nextId);
        }
        const chosen = getThemeById(nextId);
        setDraftThemeId(null);
        setThemePickerOpen(false);
        setThemeToast(
          `Estilo guardado: ${chosen.optionNumber ? `Opción ${chosen.optionNumber} · ` : ''}${chosen.name}`
        );
      } catch {
        const chosen = getThemeById(nextId);
        setDraftThemeId(null);
        setThemePickerOpen(false);
        setThemeToast(
          `Estilo aplicado en este dispositivo: ${chosen.name}`
        );
      } finally {
        setSavingTheme(false);
      }
    },
    [user]
  );

  // Sync saved cloud theme automatically when the teacher's profile loads across devices
  useEffect(() => {
    if (profile?.preferredTheme && isValidThemeId(profile.preferredTheme)) {
      setThemeId(profile.preferredTheme);
      saveThemeId(profile.preferredTheme);
    }
  }, [profile?.preferredTheme]);

  // Auto-dismiss theme confirmation toast
  useEffect(() => {
    if (!themeToast) return;
    const timer = window.setTimeout(() => setThemeToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [themeToast]);

  // Apply root .dark class only inside authenticated workspace when Option 6 (Negro Ónix y Oro) is active
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const shouldBeDark = Boolean(user && profile && activeTheme.isDark);
    document.documentElement.classList.toggle('dark', shouldBeDark);
    return () => {
      document.documentElement.classList.remove('dark');
    };
  }, [user, profile, activeTheme.isDark]);

  const workspaceCssVars = useMemo(
    () =>
      ({
        '--al-canvas': activeTheme.canvasBg,
        '--al-surface': activeTheme.surfaceBg,
        '--al-surface-alt': activeTheme.surfaceAltBg,
        '--al-border': activeTheme.headerBorder,
        '--al-heading': activeTheme.headingColor,
        '--al-sidebar': activeTheme.sidebarBg,
        '--al-accent': activeTheme.accentBg,
        '--al-accent-hover': activeTheme.accentHoverBg,
        '--al-accent-text': activeTheme.accentText,
        '--al-gold': activeTheme.goldText,
        '--al-header-bg': activeTheme.headerBg,
        '--al-header-border': activeTheme.headerBorder,
        '--al-soft-tint': activeTheme.softTintBg,
      }) as React.CSSProperties,
    [activeTheme]
  );

  // Security: Grading PIN & Admin Passkey session tokens are held STRICTLY in React memory
  const [gradingSession, setGradingSession] = useState<GradingSessionState | null>(null);
  const [adminSession, setAdminSession] = useState<AdminSessionState | null>(null);

  // Anti-Account Sharing: Single Active Device ID & live conflict detection
  const localDeviceId = useMemo(() => getOrCreateLocalDeviceId(), []);
  const [deviceConflictLabel, setDeviceConflictLabel] = useState<string | null>(null);
  const [reclaimingDevice, setReclaimingDevice] = useState(false);

  const [pendingQrToken, setPendingQrToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const param = new URLSearchParams(window.location.search).get('qr');
    return param ? extractQrTokenFromText(param) : null;
  });

  // Zero-Leak Individual Student QR Report (?boletin=REP-...)
  const [pendingBoletinToken, setPendingBoletinToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const param = new URLSearchParams(window.location.search).get('boletin')?.trim();
    return param && isValidReportShareToken(param) ? param : param ? param.slice(0, 60) : null;
  });

  // Answer-Key-Free Student Online Exam (?examen=EXM-...)
  const [pendingExamToken, setPendingExamToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const param = new URLSearchParams(window.location.search).get('examen')?.trim();
    return param && isValidOnlineExamToken(param) ? param : param ? param.slice(0, 60) : null;
  });

  // Visual 8-Style Photo Showcase (?fondos=1)
  const [showThemeGalleryPage, setShowThemeGalleryPage] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('fondos') === '1';
  });

  // Official Trial Link (?plan=prueba&t=...) & Official Sales Link (?plan=licencia&codigo=...)
  const [entryPlan, setEntryPlan] = useState<'prueba' | 'licencia' | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = new URLSearchParams(window.location.search).get('plan')?.toLowerCase();
    return p === 'prueba' || p === 'licencia' ? p : null;
  });
  const [pendingTrialToken, setPendingTrialToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get('plan')?.toLowerCase() !== 'prueba') return null;
    return params.get('t')?.trim().toUpperCase() || null;
  });
  const [pendingLicenseCode, setPendingLicenseCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const code = new URLSearchParams(window.location.search).get('codigo')?.trim().toUpperCase();
    return code && code.length >= 6 ? code.slice(0, 40) : null;
  });
  const [trialBannerMessage, setTrialBannerMessage] = useState<string | null>(null);

  const refreshProfileAndConfig = useCallback(async (firebaseUser: User, bindDevice = false) => {
    const authServerTime = await fetchAuthoritativeServerTime(true);
    setServerTime(authServerTime);
    const [initialProf, adminFlag, cfg] = await Promise.all([
      ensureUserProfile(firebaseUser, authServerTime.currentCycleKey),
      checkIsUserAdmin(firebaseUser),
      getSystemConfig().catch(() => DEFAULT_SYSTEM_CONFIG),
    ]);
    let prof = await checkAndRenewMonthlyQuota(initialProf, authServerTime.currentCycleKey);
    if (bindDevice) {
      prof = await registerActiveDevice(prof);
      setDeviceConflictLabel(null);
    }
    setProfile(prof);
    setIsAdmin(adminFlag);
    setSystemConfig(cfg);
  }, []);

  const refreshMaterials = useCallback(async (uid: string) => {
    setLoadingMaterials(true);
    try {
      const list = await listUserMaterials(uid);
      setMaterials(list);
    } finally {
      setLoadingMaterials(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          await refreshProfileAndConfig(firebaseUser, true);
          await refreshMaterials(firebaseUser.uid);
        } catch (err) {
          console.error('Error initializing user workspace:', err);
          setAuthError(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar tu cuenta docente. Intenta de nuevo.'
          );
        }
      } else {
        setProfile(null);
        setIsAdmin(false);
        setMaterials([]);
        setGradingSession(null);
        setAdminSession(null);
        setDeviceConflictLabel(null);
        setSection('inicio');
      }
      setAuthReady(true);
    });
    return unsub;
  }, [refreshProfileAndConfig, refreshMaterials]);

  // Real-time listener on user profile to enforce single active device per license
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (!snap.exists()) return;
        const live = snap.data() as UserProfile;
        setProfile(live);
        if (live.activeDeviceId && live.activeDeviceId !== localDeviceId) {
          setDeviceConflictLabel(live.activeDeviceLabel || 'otro dispositivo');
        } else {
          setDeviceConflictLabel(null);
        }
      },
      () => {
        // Ignore transient snapshot listener errors
      }
    );
    return unsub;
  }, [user, localDeviceId]);

  // Keep server clock synchronized and automatically renew lifetime credits across Day-1 midnight even if tab stays open
  useEffect(() => {
    if (!user || !profile) return;
    let active = true;

    const syncServerCycle = async () => {
      const freshTime = await fetchAuthoritativeServerTime(true);
      if (!active) return;
      setServerTime(freshTime);
      if (profile.licenseStatus === 'lifetime' && profile.usageCycleKey !== freshTime.currentCycleKey) {
        const renewed = await checkAndRenewMonthlyQuota(profile, freshTime.currentCycleKey);
        if (active) setProfile(renewed);
      }
    };

    const intervalId = window.setInterval(() => {
      void syncServerCycle();
    }, 5 * 60 * 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncServerCycle();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user, profile]);

  const handleReclaimDevice = async () => {
    if (!profile) return;
    setReclaimingDevice(true);
    try {
      const updated = await registerActiveDevice(profile);
      setProfile(updated);
      setDeviceConflictLabel(null);
    } finally {
      setReclaimingDevice(false);
    }
  };

  // If an authenticated teacher arrived via /?qr=QR-..., clean URL and route to Calificador IA (PIN gate)
  useEffect(() => {
    if (user && profile && pendingQrToken) {
      if (typeof window !== 'undefined' && window.location.search.includes('qr=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
      setSection('calificador');
    }
  }, [user, profile, pendingQrToken]);

  // Handle Official 15-Credit Trial Link (?plan=prueba&t=...) once signed in
  useEffect(() => {
    if (!user || !profile || !pendingTrialToken) return;
    let active = true;
    const run = async () => {
      const result = await activateOfficialTrialLink(profile, pendingTrialToken, systemConfig);
      if (!active) return;
      if (result.unlocked) {
        setProfile(result.profile);
      }
      if (result.message) {
        setTrialBannerMessage(result.message);
      }
      setPendingTrialToken(null);
      setEntryPlan(null);
      if (typeof window !== 'undefined' && window.location.search.includes('plan=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [user, profile, pendingTrialToken, systemConfig]);

  // Handle Official Sales Link (?plan=licencia&codigo=...) once signed in
  useEffect(() => {
    if (!user || !profile || entryPlan !== 'licencia') return;
    if (typeof window !== 'undefined' && window.location.search.includes('plan=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    if (profile.licenseStatus !== 'lifetime' && !isAdmin) {
      setSection('clase');
    }
    setEntryPlan(null);
  }, [user, profile, entryPlan, isAdmin]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : String(err);
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        msg.includes('popup-closed-by-user')
      ) {
        setAuthError('Inicio de sesión cancelado. Intenta nuevamente cuando estés listo.');
      } else if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          `El dominio "${currentHost}" aún no está autorizado en Firebase Authentication. Agrégalo exactamente así (sin https:// ni barras) en Firebase → Authentication → Settings → Dominios autorizados.`
        );
      } else if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        setAuthError(
          'Tu navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para este sitio e intenta de nuevo.'
        );
      } else if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
        setAuthError(
          'No se pudo conectar con Google por un problema de red. Verifica tu conexión a internet e intenta nuevamente.'
        );
      } else {
        setAuthError(
          `No fue posible iniciar sesión con Google${code ? ` (${code})` : ''}. Intenta nuevamente o verifica los permisos del navegador.`
        );
      }
    }
  };

  const handleSignOut = async () => {
    await apiRevokeGradingSession();
    setGradingSession(null);
    setAdminSession(null);
    setDeviceConflictLabel(null);
    await signOutUser();
    setMobileMenuOpen(false);
  };

  const navigateTo = (target: AppSection) => {
    if (target === 'admin' && !isAdmin) return;
    if (target !== 'biblioteca') {
      setSelectedLibraryMaterial(null);
    }
    setSection(target);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenCalificador = (qrToken?: string) => {
    if (qrToken) {
      setPendingQrToken(qrToken);
    }
    setSelectedLibraryMaterial(null);
    setSection('calificador');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenMaterial = (mat: EducationalMaterial) => {
    setSelectedLibraryMaterial(mat);
    setSection('biblioteca');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMaterialSaved = (saved: EducationalMaterial) => {
    setMaterials((prev) => {
      const exists = prev.some((m) => m.id === saved.id);
      if (exists) {
        return prev.map((m) => (m.id === saved.id ? saved : m));
      }
      return [saved, ...prev];
    });
  };

  // Public Zero-Leak Individual Student Report Card (/?boletin=REP-...)
  // Accessible directly by parents, students, or principals without requiring Google login
  if (pendingBoletinToken) {
    return (
      <>
        <PublicStudentReportView
          shareToken={pendingBoletinToken}
          isSignedInTeacher={Boolean(user && profile)}
          onGoHome={() => {
            setPendingBoletinToken(null);
            if (typeof window !== 'undefined') {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  // Answer-Key-Free Student Online Exam (?examen=EXM-...) — accessible without student login
  if (pendingExamToken) {
    return (
      <>
        <PublicOnlineExamView
          shareToken={pendingExamToken}
          isSignedInTeacher={Boolean(user && profile)}
          onGoHome={() => {
            setPendingExamToken(null);
            if (typeof window !== 'undefined') {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  // Dedicated 8-Photo Color & Background Showcase (?fondos=1)
  if (showThemeGalleryPage) {
    return (
      <ThemeShowcasePage
        selectedThemeId={themeId}
        onSelectTheme={handleSaveTheme}
        onBackToApp={() => {
          setShowThemeGalleryPage(false);
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, '', window.location.pathname);
          }
        }}
      />
    );
  }

  // Loading gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B1F3A] text-white flex flex-col items-center justify-center p-6 gap-5">
        <AulaListaLogo variant="light" size="lg" />
        <div className="flex items-center gap-2.5 text-sm text-blue-200">
          <Loader2 className="w-4 h-4 animate-spin text-[#06B6D4]" />
          <span>Cargando tu espacio docente...</span>
        </div>
      </div>
    );
  }

  // Public Landing + Login (or Zero-Leak Student QR Notice if arrived via /?qr=...)
  if (!user || !profile) {
    if (pendingQrToken) {
      return (
        <>
          <StudentQrNoticeView
            qrToken={pendingQrToken}
            onSignIn={handleSignIn}
            onBackHome={() => {
              setPendingQrToken(null);
              if (typeof window !== 'undefined') {
                window.history.replaceState({}, '', window.location.pathname);
              }
            }}
            authError={authError}
          />
          <OfflineIndicator />
        </>
      );
    }
    return (
      <>
        <LandingView
          onSignIn={handleSignIn}
          authError={authError}
          entryPlan={entryPlan}
          prefilledLicenseCode={pendingLicenseCode}
          selectedThemeId={themeId}
        />
        <OfflineIndicator />
      </>
    );
  }

  const totalQuota = profile.aiMonthlyLimit + profile.aiBonusCredits;
  const remainingQuota = Math.max(0, totalQuota - profile.aiUsedCount);
  const isPausedSubscription = Boolean(!isAdmin && profile.licenseStatus === 'revoked');
  const isLicenseLocked = Boolean(
    !isAdmin &&
      (isPausedSubscription ||
        (systemConfig.requireLicenseToUse &&
          profile.licenseStatus !== 'lifetime' &&
          !profile.trialUnlocked))
  );
  const aiLockedSections = new Set<AppSection>([
    'clase',
    'taller',
    'evaluacion',
    'presentacion',
    'guia',
    'calificador',
    'asistente',
  ]);

  const navGroups: Array<{
    title: string;
    items: Array<{ id: AppSection; label: string; icon: React.ElementType }>;
  }> = [
    {
      title: 'Principal',
      items: [{ id: 'inicio', label: 'Inicio', icon: Home }],
    },
    {
      title: 'Generadores IA',
      items: [
        { id: 'clase', label: 'Crear Clases', icon: BookOpen },
        { id: 'taller', label: 'Crear Talleres', icon: FileSpreadsheet },
        { id: 'evaluacion', label: 'Evaluaciones', icon: GraduationCap },
        { id: 'presentacion', label: 'Presentaciones', icon: Presentation },
        { id: 'guia', label: 'Guías de Aprendizaje', icon: FileText },
        { id: 'calificador', label: 'Calificador IA (QR)', icon: QrCode },
        { id: 'asistente', label: 'Asistente Educativo IA', icon: MessageSquare },
      ],
    },
    {
      title: 'Mi Espacio',
      items: [
        { id: 'estudiantes', label: 'Estudiantes y Notas', icon: Users },
        { id: 'biblioteca', label: 'Mi Biblioteca', icon: FolderOpen },
        { id: 'perfil', label: 'Mi Perfil', icon: UserIcon },
        { id: 'soporte', label: 'Contacto y Soporte', icon: Headphones },
      ],
    },
  ];

  if (isAdmin) {
    navGroups.push({
      title: 'Administración',
      items: [{ id: 'admin', label: 'Panel Administrativo', icon: Shield }],
    });
  }

  const renderSidebarNav = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 h-16 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => navigateTo('inicio')}
          className="cursor-pointer"
        >
          <AulaListaLogo variant="light" size="sm" />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-blue-200 hover:bg-white/10 cursor-pointer"
          aria-label="Cerrar menú"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3.5 py-4 space-y-5">
        {navGroups.map((group) => (
          <div key={group.title}>
            <p className="px-3 mb-1.5 text-[11px] font-medium text-blue-300/75">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    style={
                      active
                        ? {
                            backgroundColor: activeTheme.accentBg,
                            color: activeTheme.accentText,
                          }
                        : undefined
                    }
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'shadow-xs font-semibold'
                        : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate flex-1 text-left">{item.label}</span>
                    {isLicenseLocked && aiLockedSections.has(item.id) && (
                      <Lock className="w-3.5 h-3.5 text-amber-300/80 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Sidebar Footer: Paleta de colores + Quota + PWA Install */}
      <div className="p-4 border-t border-white/10 space-y-2.5 shrink-0">
        <button
          type="button"
          onClick={handleOpenThemePicker}
          className="al-palette-btn w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Palette className="w-4 h-4 text-[#F0CE7B] shrink-0" />
            <span className="truncate">Paleta de colores</span>
          </span>
          <span className="flex items-center -space-x-1 shrink-0">
            {activeTheme.swatches.map((hex, i) => (
              <span
                key={i}
                className="w-3.5 h-3.5 rounded-full border border-white/80"
                style={{ backgroundColor: hex }}
              />
            ))}
          </span>
        </button>

        <div className="px-3 py-2.5 rounded-xl bg-white/5 border border-white/10">
          <div className="flex items-center justify-between text-xs">
            <span className="text-blue-200">Generaciones IA</span>
            <span
              style={{ color: activeTheme.goldText }}
              className="font-mono tabular-nums font-semibold"
            >
              {remainingQuota} / {totalQuota}
            </span>
          </div>
          <p className="text-[11px] text-blue-200/75 mt-1 truncate">
            {isPausedSubscription
              ? 'Plan pausado · Estudiantes activos'
              : profile.licenseStatus === 'lifetime'
              ? 'Suscripción Mensual Activa'
              : isLicenseLocked
              ? 'Requiere código de acceso'
              : 'Plan de prueba'}
          </p>
          {profile.email && (
            <p className="text-[10px] text-blue-300/60 mt-0.5 truncate" title={profile.email}>
              {profile.email}
            </p>
          )}
        </div>
        <PWAInstallButton variant="sidebar" fullWidth />
      </div>
    </div>
  );

  return (
    <div
      data-theme={activeTheme.id}
      data-dark={activeTheme.isDark ? 'true' : 'false'}
      style={workspaceCssVars}
      className="aulalista-workspace min-h-screen flex relative"
    >
      {/* Subtle Full-Bleed Academic Photographic or Gradient Backdrop behind Workspace */}
      {activeTheme.imageUrl ? (
        <div
          className="fixed inset-0 lg:left-64 pointer-events-none z-0 overflow-hidden print:hidden"
          aria-hidden="true"
        >
          <img
            src={activeTheme.imageUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover scale-[1.01]"
          />
          <div className={`absolute inset-0 ${activeTheme.workspaceVeilClass}`} />
        </div>
      ) : (
        <div
          className={`fixed inset-0 lg:left-64 pointer-events-none z-0 print:hidden ${activeTheme.workspaceVeilClass}`}
          aria-hidden="true"
        />
      )}

      {/* Desktop Fixed Sidebar */}
      <aside
        style={{ backgroundColor: activeTheme.sidebarBg }}
        className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 text-white z-30 border-r border-white/10 transition-colors duration-300"
      >
        {renderSidebarNav()}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#061325]/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            style={{ backgroundColor: activeTheme.sidebarBg }}
            className="relative w-72 max-w-[85vw] text-white h-full z-10 shadow-2xl"
          >
            {renderSidebarNav()}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0 relative z-10">
        {/* Top Workspace Header */}
        <header className="al-workspace-header sticky top-0 z-20 h-14 lg:h-16 backdrop-blur-md border-b px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 print:hidden transition-colors duration-300">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 overflow-hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`lg:hidden p-1.5 sm:p-2 -ml-1 rounded-xl shrink-0 cursor-pointer transition-colors ${
                activeTheme.isDark
                  ? 'text-white hover:bg-white/10'
                  : 'text-[#0B1F3A] hover:bg-slate-100'
              }`}
              aria-label="Abrir menú de navegación"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden min-w-0 truncate">
              <AulaListaLogo variant={activeTheme.isDark ? 'light' : 'dark'} size="sm" />
            </div>
            <div className="hidden lg:flex items-center gap-2 text-sm min-w-0">
              <span className={activeTheme.isDark ? 'text-slate-400' : 'text-slate-400'}>
                AULALISTA
              </span>
              <span className={activeTheme.isDark ? 'text-slate-600' : 'text-slate-300'}>/</span>
              <span
                style={{ color: activeTheme.headingColor }}
                className="font-semibold truncate"
              >
                {SECTION_LABELS[section]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={handleOpenThemePicker}
              className="al-palette-btn inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer"
              title="Abrir Paleta de colores (8 estilos ejecutivos)"
            >
              <Palette className="w-3.5 h-3.5 text-[#F0CE7B] shrink-0" />
              <span className="hidden sm:inline">Paleta de colores</span>
              <span className="hidden min-[390px]:inline sm:hidden">Colores</span>
              <span className="hidden md:flex items-center -space-x-1 ml-0.5">
                {activeTheme.swatches.map((hex, i) => (
                  <span
                    key={i}
                    className="w-3 h-3 rounded-full border border-white/80"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigateTo('admin')}
                className={`inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  section === 'admin'
                    ? 'bg-[#0B1F3A] text-[#F2D27A] border border-[#C89B3C]/50'
                    : activeTheme.isDark
                    ? 'bg-white/10 text-white hover:bg-white/20'
                    : 'bg-[#0B1F3A]/10 text-[#0B1F3A] hover:bg-[#0B1F3A] hover:text-white'
                }`}
              >
                <Shield className="w-3.5 h-3.5 text-[#C89B3C]" />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateTo('perfil')}
              className={`inline-flex items-center gap-2.5 px-1.5 sm:px-3 py-1.5 rounded-xl transition-colors cursor-pointer ${
                activeTheme.isDark ? 'hover:bg-white/10' : 'hover:bg-slate-100'
              }`}
            >
              <span
                style={{
                  backgroundColor: activeTheme.isDark ? activeTheme.accentBg : activeTheme.sidebarBg,
                  color: activeTheme.isDark ? activeTheme.accentText : '#FFFFFF',
                }}
                className="w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0"
              >
                {(profile.displayName || 'D').charAt(0).toUpperCase()}
              </span>
              <span
                style={{ color: activeTheme.headingColor }}
                className="hidden sm:inline text-xs font-semibold max-w-[140px] truncate"
              >
                {profile.displayName}
              </span>
            </button>
          </div>
        </header>

        {/* Active Section Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 lg:pb-12">
          {themeToast && (
            <div className="mb-5 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-medium text-emerald-900 flex items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <Palette className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="truncate">{themeToast}</span>
              </div>
              <button
                type="button"
                onClick={() => setThemeToast(null)}
                className="p-1 rounded-lg hover:bg-emerald-100 cursor-pointer shrink-0"
                aria-label="Cerrar notificación de estilo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {trialBannerMessage && (
            <div className="mb-6 p-4 rounded-2xl bg-cyan-50 border border-cyan-200 text-xs sm:text-sm text-[#0B1F3A] flex items-center justify-between gap-3">
              <span>{trialBannerMessage}</span>
              <button
                type="button"
                onClick={() => setTrialBannerMessage(null)}
                className="p-1 rounded-lg text-slate-500 hover:text-[#0B1F3A] cursor-pointer"
                aria-label="Cerrar aviso"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {section === 'inicio' && (
            <DashboardHome
              profile={profile}
              systemConfig={systemConfig}
              serverTime={serverTime}
              isAdmin={isAdmin}
              materials={materials}
              onNavigate={navigateTo}
              onOpenMaterial={handleOpenMaterial}
            />
          )}

          {(section === 'clase' ||
            section === 'taller' ||
            section === 'evaluacion' ||
            section === 'presentacion' ||
            section === 'guia') &&
            (isLicenseLocked ? (
              <LicenseRequiredGate
                profile={profile}
                systemConfig={systemConfig}
                initialCode={pendingLicenseCode}
                onNavigate={navigateTo}
                onActivated={async () => {
                  setPendingLicenseCode(null);
                  await refreshProfileAndConfig(user);
                }}
              />
            ) : (
              <ModuleGenerator
                key={section}
                moduleType={section}
                profile={profile}
                serverTime={serverTime}
                onProfileRefresh={() => refreshProfileAndConfig(user)}
                onMaterialSaved={handleMaterialSaved}
                onNavigate={navigateTo}
                onOpenCalificador={handleOpenCalificador}
              />
            ))}

          {section === 'calificador' &&
            (isLicenseLocked ? (
              <LicenseRequiredGate
                profile={profile}
                systemConfig={systemConfig}
                initialCode={pendingLicenseCode}
                onNavigate={navigateTo}
                onActivated={async () => {
                  setPendingLicenseCode(null);
                  await refreshProfileAndConfig(user);
                }}
              />
            ) : (
              <CalificadorView
                profile={profile}
                materials={materials}
                gradingSession={gradingSession}
                onSessionChange={setGradingSession}
                initialQrToken={pendingQrToken}
                onClearInitialQrToken={() => setPendingQrToken(null)}
                onProfileRefresh={() => refreshProfileAndConfig(user)}
                onNavigate={navigateTo}
              />
            ))}

          {section === 'asistente' &&
            (isLicenseLocked ? (
              <LicenseRequiredGate
                profile={profile}
                systemConfig={systemConfig}
                initialCode={pendingLicenseCode}
                onNavigate={navigateTo}
                onActivated={async () => {
                  setPendingLicenseCode(null);
                  await refreshProfileAndConfig(user);
                }}
              />
            ) : (
              <AssistantView
                profile={profile}
                serverTime={serverTime}
                onProfileRefresh={() => refreshProfileAndConfig(user)}
              />
            ))}

          {section === 'estudiantes' && <StudentsOrganizerView profile={profile} />}

          {section === 'biblioteca' && (
            <LibraryView
              profile={profile}
              materials={materials}
              loading={loadingMaterials}
              initialSelected={selectedLibraryMaterial}
              onRefresh={() => refreshMaterials(user.uid)}
              onNavigate={navigateTo}
              onOpenCalificador={handleOpenCalificador}
            />
          )}

          {section === 'perfil' && (
            <ProfileView
              profile={profile}
              systemConfig={systemConfig}
              serverTime={serverTime}
              materialsCount={materials.length}
              selectedThemeId={themeId}
              onSelectTheme={handleSaveTheme}
              onOpenThemePicker={handleOpenThemePicker}
              onProfileRefresh={() => refreshProfileAndConfig(user)}
              onSignOut={handleSignOut}
            />
          )}

          {section === 'soporte' && (
            <SupportView profile={profile} systemConfig={systemConfig} />
          )}

          {section === 'admin' && isAdmin && (
            <AdminPanelView
              currentAdmin={profile}
              systemConfig={systemConfig}
              serverTime={serverTime}
              adminSession={adminSession}
              onAdminSessionChange={setAdminSession}
              onConfigUpdated={() => refreshProfileAndConfig(user)}
            />
          )}
        </main>

        <ThemePickerModal
          open={themePickerOpen}
          savedThemeId={themeId}
          previewThemeId={effectiveThemeId}
          saving={savingTheme}
          onPreviewTheme={(id) => setDraftThemeId(id)}
          onSaveTheme={handleSaveTheme}
          onCancel={handleCancelThemePicker}
        />

        {/* Mobile Bottom Thumb Navigation (Compact <= 56px, respects 15% mobile sticky cap) */}
        <nav
          aria-label="Navegación móvil"
          className="al-mobile-nav lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 border-t grid grid-cols-5 transition-colors duration-300"
        >
          {(
            [
              { id: 'inicio', label: 'Inicio', icon: Home },
              { id: 'clase', label: 'Clases', icon: BookOpen },
              { id: 'estudiantes', label: 'Estudiantes', icon: Users },
              { id: 'biblioteca', label: 'Biblioteca', icon: FolderOpen },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                style={
                  active
                    ? { color: activeTheme.isDark ? '#F0CE7B' : activeTheme.accentBg }
                    : undefined
                }
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                  active
                    ? 'font-semibold'
                    : activeTheme.isDark
                    ? 'text-slate-400'
                    : 'text-slate-500'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
              activeTheme.isDark ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            <Menu className="w-4 h-4" />
            <span>Más</span>
          </button>
        </nav>
      </div>

      {/* Single Active Device Conflict Overlay (Anti-Account Sharing) */}
      {deviceConflictLabel && (
        <div className="fixed inset-0 z-50 bg-[#061325]/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="bg-[#0B1F3A] text-white px-6 py-5 border-b-2 border-[#C89B3C]">
              <div className="flex items-center gap-2 text-[#DFB75B] text-xs font-semibold mb-1">
                <Smartphone className="w-4 h-4" />
                <span>Protección de licencia personal (1 dispositivo)</span>
              </div>
              <h2 className="font-display text-lg font-bold">
                Sesión abierta en otro dispositivo
              </h2>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600 leading-relaxed">
                Tu cuenta personal de AULALISTA se abrió recientemente desde{' '}
                <strong className="text-[#0B1F3A]">{deviceConflictLabel}</strong>. Cada licencia es personal e intransferible y solo puede permanecer activa en un dispositivo a la vez.
              </p>
              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={reclaimingDevice}
                  onClick={() => void handleReclaimDevice()}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-50 cursor-pointer"
                >
                  {reclaimingDevice
                    ? 'Activando este dispositivo...'
                    : 'Usar AULALISTA en este dispositivo'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Cerrar sesión aquí</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AulaListaWorkspace />
    </ErrorBoundary>
  );
}
