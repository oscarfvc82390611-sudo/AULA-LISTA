export type AppThemeId =
  | 'academia-azul'
  | 'biblioteca-clasica'
  | 'estudio-marfil'
  | 'campus-atardecer'
  | 'institucional-limpio';

export interface AppThemeOption {
  id: AppThemeId;
  name: string;
  subtitle: string;
  imageUrl: string | null;
  swatches: [string, string, string];
  sidebarBg: string;
  accentBg: string;
  accentHoverBg: string;
  goldText: string;
  workspaceVeilClass: string;
  heroScrimClass: string;
}

export const APP_THEME_STORAGE_KEY = 'aulalista_visual_theme_v1';

export const APP_THEMES: AppThemeOption[] = [
  {
    id: 'academia-azul',
    name: 'Salón Azul Marino y Oro',
    subtitle: 'Institucional y lujoso · Identidad AULALISTA',
    imageUrl: '/src/assets/images/bg_academia_azul_dorado_1797177198938.jpg',
    swatches: ['#0B1F3A', '#1D63FF', '#D99B26'],
    sidebarBg: '#0B1F3A',
    accentBg: '#1D63FF',
    accentHoverBg: '#154ED6',
    goldText: '#DFB75B',
    workspaceVeilClass: 'bg-[#F3F6FB]/84 backdrop-blur-[2px]',
    heroScrimClass: 'from-[#071529]/88 via-[#0B1F3A]/72 to-[#0B1F3A]/52',
  },
  {
    id: 'biblioteca-clasica',
    name: 'Biblioteca Clásica Dorada',
    subtitle: 'Madera noble, libros y luz cálida académica',
    imageUrl: '/src/assets/images/bg_biblioteca_clasica_1797177196291.jpg',
    swatches: ['#2A1910', '#B4691E', '#E8C57B'],
    sidebarBg: '#261710',
    accentBg: '#B4691E',
    accentHoverBg: '#965414',
    goldText: '#E8C57B',
    workspaceVeilClass: 'bg-[#FAF6EE]/84 backdrop-blur-[2px]',
    heroScrimClass: 'from-[#1F120A]/88 via-[#2A1910]/70 to-[#1F120A]/50',
  },
  {
    id: 'estudio-marfil',
    name: 'Estudio Luminoso Marfil',
    subtitle: 'Claro, sereno y descansado para largas jornadas',
    imageUrl: '/src/assets/images/bg_editorial_papel_luz_1797177198776.jpg',
    swatches: ['#1E293B', '#2E6F5E', '#EDE9E0'],
    sidebarBg: '#1E293B',
    accentBg: '#2E6F5E',
    accentHoverBg: '#23594B',
    goldText: '#D9BC7A',
    workspaceVeilClass: 'bg-[#F8F6F1]/82 backdrop-blur-[2px]',
    heroScrimClass: 'from-[#18222B]/84 via-[#1E293B]/66 to-[#1E293B]/45',
  },
  {
    id: 'campus-atardecer',
    name: 'Biblioteca Moderna de Cristal',
    subtitle: 'Roble claro y luz dorada universitaria',
    imageUrl: '/src/assets/images/bg_campus_atardecer_1797177199243.jpg',
    swatches: ['#102A43', '#2563EB', '#E6A23C'],
    sidebarBg: '#102A43',
    accentBg: '#2563EB',
    accentHoverBg: '#1D4ED8',
    goldText: '#F0C05A',
    workspaceVeilClass: 'bg-[#F6F8FB]/84 backdrop-blur-[2px]',
    heroScrimClass: 'from-[#0D2136]/86 via-[#102A43]/68 to-[#102A43]/46',
  },
  {
    id: 'institucional-limpio',
    name: 'Clásico Institucional Limpio',
    subtitle: 'Fondo claro minimalista sin fotografía',
    imageUrl: null,
    swatches: ['#0B1F3A', '#1D63FF', '#F7F9FC'],
    sidebarBg: '#0B1F3A',
    accentBg: '#1D63FF',
    accentHoverBg: '#154ED6',
    goldText: '#DFB75B',
    workspaceVeilClass: 'bg-[#F7F9FC]',
    heroScrimClass: 'from-[#0B1F3A]/95 via-[#0B1F3A]/85 to-[#0B1F3A]/75',
  },
];

export const DEFAULT_APP_THEME_ID: AppThemeId = 'academia-azul';

export function getThemeById(id: string | null | undefined): AppThemeOption {
  return APP_THEMES.find((t) => t.id === id) || APP_THEMES[0];
}

export function loadSavedThemeId(): AppThemeId {
  if (typeof window === 'undefined') return DEFAULT_APP_THEME_ID;
  try {
    const raw = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
    if (raw && APP_THEMES.some((t) => t.id === raw)) {
      return raw as AppThemeId;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return DEFAULT_APP_THEME_ID;
}

export function saveThemeId(id: AppThemeId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APP_THEME_STORAGE_KEY, id);
  } catch {
    // Ignore storage access restrictions
  }
}
