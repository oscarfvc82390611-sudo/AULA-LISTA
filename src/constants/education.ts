import type { DifficultyLevel, ModuleType, SystemConfig } from '../types';

export const BRAND_NAME = 'AULALISTA';
export const BRAND_SLOGAN = 'Tu aliado inteligente para enseñar mejor';
export const SUPER_ADMIN_EMAIL = 'oscarfvc82390611@gmail.com';

export const COMMERCIAL_PHONE_DISPLAY = '310 570 5568';
export const COMMERCIAL_PHONE_RAW = '3105705568';
export const COMMERCIAL_WHATSAPP_NUMBER = '573105705568';

export const IMAGES = {
  heroClassroom: '/src/assets/images/hero_aulalista_classroom_1796958353548.jpg',
  brandCover: '/src/assets/images/brand_aulalista_cover_1796958356900.jpg',
  multidisciplinaryDesk: '/src/assets/images/multidisciplinary_education_desk_1796958357544.jpg',
};

export const OTHER_SUBJECT_OPTION = 'Otra';

export const DEFAULT_SUBJECTS: string[] = [
  'Matemáticas',
  'Español y Literatura',
  'Ciencias Naturales',
  'Biología',
  'Física',
  'Química',
  'Ciencias Sociales',
  'Historia',
  'Geografía',
  'Inglés',
  'Informática y Tecnología',
  'Educación Física',
  'Artes',
  'Contabilidad',
  'Administración',
  'Electricidad',
  'Electrónica',
  'Mecánica',
  'Criminalística',
  'Seguridad y Salud en el Trabajo',
  'Emprendimiento',
  'Formación Técnica',
];

export const EDUCATION_LEVELS: string[] = [
  'Educación Inicial',
  'Primaria',
  'Secundaria',
  'Educación Media',
  'Formación Técnica',
  'Formación Tecnológica',
  'Universitaria',
  'Formación para Adultos',
];

export const DIFFICULTY_LEVELS: DifficultyLevel[] = ['Básica', 'Intermedia', 'Avanzada'];

export const DURATION_PRESETS: string[] = [
  '30 minutos',
  '45 minutos',
  '60 minutos',
  '90 minutos',
  '120 minutos',
  '2 sesiones (180 min)',
];

export const MODULE_METADATA: Record<
  ModuleType,
  {
    label: string;
    shortLabel: string;
    description: string;
    actionLabel: string;
    accentColor: string;
  }
> = {
  clase: {
    label: 'Crear Clases',
    shortLabel: 'Clase',
    description: 'Plan de clase completo con objetivos, inicio, explicaciones claras, ejemplos, actividades y cierre.',
    actionLabel: 'Generar clase completa',
    accentColor: '#1D63FF',
  },
  taller: {
    label: 'Crear Talleres',
    shortLabel: 'Taller',
    description: 'Talleres prácticos con instrucciones, ejercicios paso a paso, espacios de respuesta y solucionario.',
    actionLabel: 'Generar taller práctico',
    accentColor: '#0891B2',
  },
  evaluacion: {
    label: 'Evaluaciones',
    shortLabel: 'Evaluación',
    description: 'Exámenes con selección múltiple, verdadero/falso, preguntas abiertas y guía de respuestas.',
    actionLabel: 'Generar evaluación',
    accentColor: '#0B1F3A',
  },
  presentacion: {
    label: 'Presentaciones',
    shortLabel: 'Presentación',
    description: 'Diapositivas organizadas con notas del docente para proyectar y guiar la sesión.',
    actionLabel: 'Generar presentación',
    accentColor: '#1D63FF',
  },
  guia: {
    label: 'Guías de Aprendizaje',
    shortLabel: 'Guía',
    description: 'Documentos académicos estructurados con tablas, ejercicios guiados y autoevaluación listos para imprimir.',
    actionLabel: 'Generar guía imprimible',
    accentColor: '#0E7490',
  },
};

export const DEFAULT_TRIAL_LINK_TOKEN = 'AULA15';

export const PAYMENT_METHODS = [
  'Nequi',
  'Daviplata',
  'Bancolombia',
  'Efectivo',
  'Transferencia',
  'Otro',
] as const;

export const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  trialLimit: 15,
  lifetimeMonthlyLimit: 200,
  defaultPackCredits: 100,
  lifetimePriceCop: 90000,
  packPriceCop: 25000,
  requireLicenseToUse: true,
  trialLinkEnabled: true,
  trialLinkToken: DEFAULT_TRIAL_LINK_TOKEN,
};

export function getAppBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location.origin) {
    return window.location.origin;
  }
  return '';
}

export function buildOfficialTrialUrl(token?: string): string {
  const cleanToken = (token || DEFAULT_TRIAL_LINK_TOKEN).trim().toUpperCase();
  return `${getAppBaseUrl()}/?plan=prueba&t=${encodeURIComponent(cleanToken)}`;
}

export function buildOfficialSalesUrl(licenseCode?: string): string {
  const base = `${getAppBaseUrl()}/?plan=licencia`;
  if (licenseCode && licenseCode.trim()) {
    return `${base}&codigo=${encodeURIComponent(licenseCode.trim().toUpperCase())}`;
  }
  return base;
}

/**
 * Returns the canonical UTC YYYY-MM cycle key (matches Firestore Rules request.time.year()/month()).
 */
export function getCurrentCycleKey(date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Deterministically computes the next monthly renewal date (1st of next UTC month)
 * strictly from an authoritative server YYYY-MM cycle key.
 */
export function computeNextRenewalFromCycleKey(cycleKey: string): {
  nextRenewalIso: string;
  nextRenewalLabel: string;
} {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec((cycleKey || '').trim());
  const year = match ? Number(match[1]) : new Date().getUTCFullYear();
  const monthIndex = match ? Number(match[2]) - 1 : new Date().getUTCMonth();
  const nextMonth = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));
  return {
    nextRenewalIso: nextMonth.toISOString(),
    nextRenewalLabel: nextMonth.toLocaleDateString('es-CO', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
  };
}

export function getNextRenewalDateLabel(serverCycleKey?: string | null): string {
  if (serverCycleKey && /^\d{4}-(0[1-9]|1[0-2])$/.test(serverCycleKey)) {
    return computeNextRenewalFromCycleKey(serverCycleKey).nextRenewalLabel;
  }
  const now = new Date();
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return nextMonth.toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function buildWhatsAppLink(message: string): string {
  return `https://wa.me/${COMMERCIAL_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export function formatCop(amount: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(amount);
}
