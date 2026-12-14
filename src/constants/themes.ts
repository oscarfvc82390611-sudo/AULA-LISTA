import bgAcademiaAzul from '../assets/images/bg_academia_azul_dorado_1797177198938.jpg';
import bgBibliotecaClasica from '../assets/images/bg_biblioteca_clasica_1797177196291.jpg';
import bgCampusAtardecer from '../assets/images/bg_campus_atardecer_1797177199243.jpg';
import bgEditorialPapel from '../assets/images/bg_editorial_papel_luz_1797177198776.jpg';
import fondoAzulZafiro from '../assets/images/fondo_azul_zafiro_1797252315928.jpg';
import fondoEsmeraldaDorado from '../assets/images/fondo_esmeralda_dorado_1797252318186.jpg';
import fondoIndigoLino from '../assets/images/fondo_indigo_lino_1797252523137.jpg';
import fondoMarfilEditorial from '../assets/images/fondo_marfil_editorial_1797252318909.jpg';
import fondoOnixDorado from '../assets/images/fondo_onix_dorado_1797252516868.jpg';
import fondoPetroleoPerla from '../assets/images/fondo_petroleo_perla_1797252522965.jpg';
import fondoPizarraAurora from '../assets/images/fondo_pizarra_aurora_1797252322828.jpg';
import fondoVinotintoOro from '../assets/images/fondo_vinotinto_oro_1797252538140.jpg';

export type AppThemeId =
  | 'academia-azul'
  | 'azul-zafiro'
  | 'marfil-editorial'
  | 'verde-esmeralda'
  | 'glacial-aurora'
  | 'vinotinto-oro'
  | 'onix-dorado'
  | 'petroleo-perla'
  | 'indigo-lino'
  | 'biblioteca-clasica'
  | 'estudio-marfil'
  | 'campus-atardecer'
  | 'institucional-limpio';

export interface AppThemeOption {
  id: AppThemeId;
  optionNumber?: number;
  name: string;
  subtitle: string;
  isDark: boolean;
  imageUrl: string | null;
  previewMockupUrl?: string;
  swatches: [string, string, string];
  sidebarBg: string;
  accentBg: string;
  accentHoverBg: string;
  accentText: string;
  goldText: string;
  canvasBg: string;
  surfaceBg: string;
  surfaceAltBg: string;
  headerBg: string;
  headerBorder: string;
  headingColor: string;
  softTintBg: string;
  workspaceVeilClass: string;
  heroScrimClass: string;
}

export const APP_THEME_STORAGE_KEY = 'aulalista_visual_theme_v1';

export const APP_THEMES: AppThemeOption[] = [
  {
    id: 'azul-zafiro',
    optionNumber: 1,
    name: 'Azul Zafiro y Dorado',
    subtitle: 'Ejecutivo universitario · Azul profundo con líneas doradas y tarjetas blancas',
    isDark: false,
    imageUrl: bgAcademiaAzul,
    previewMockupUrl: fondoAzulZafiro,
    swatches: ['#061325', '#1D63FF', '#DFB75B'],
    sidebarBg: '#061325',
    accentBg: '#1D63FF',
    accentHoverBg: '#154ED6',
    accentText: '#FFFFFF',
    goldText: '#DFB75B',
    canvasBg: '#EFF4FB',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#F4F7FC',
    headerBg: 'rgba(255, 255, 255, 0.92)',
    headerBorder: '#DCE5F2',
    headingColor: '#061325',
    softTintBg: '#EAF1FF',
    workspaceVeilClass: 'bg-[#EFF4FB]/88 backdrop-blur-[2px]',
    heroScrimClass: 'from-[#061325]/92 via-[#0B1F3A]/78 to-[#0B1F3A]/58',
  },
  {
    id: 'marfil-editorial',
    optionNumber: 2,
    name: 'Marfil Editorial y Azul Marino',
    subtitle: 'Clásico luminoso · Papel marfil cálido y menú azul marino descansado',
    isDark: false,
    imageUrl: bgEditorialPapel,
    previewMockupUrl: fondoMarfilEditorial,
    swatches: ['#0B1F3A', '#C89B3C', '#F6F4EF'],
    sidebarBg: '#0B1F3A',
    accentBg: '#1E4E8C',
    accentHoverBg: '#163B6B',
    accentText: '#FFFFFF',
    goldText: '#DFB75B',
    canvasBg: '#F5F2EA',
    surfaceBg: '#FFFDF9',
    surfaceAltBg: '#F7F4EC',
    headerBg: 'rgba(255, 253, 249, 0.94)',
    headerBorder: '#E5DEC9',
    headingColor: '#0B1F3A',
    softTintBg: '#F4EFE1',
    workspaceVeilClass: 'bg-[#F5F2EA]/88 backdrop-blur-[2px]',
    heroScrimClass: 'from-[#0B1F3A]/90 via-[#112A4A]/74 to-[#0B1F3A]/54',
  },
  {
    id: 'verde-esmeralda',
    optionNumber: 3,
    name: 'Verde Esmeralda y Champán',
    subtitle: 'Academia clásica · Verde bosque elegante con acentos en oro champán',
    isDark: false,
    imageUrl: null,
    previewMockupUrl: fondoEsmeraldaDorado,
    swatches: ['#07231E', '#0F6347', '#DFB75B'],
    sidebarBg: '#07231E',
    accentBg: '#0F6347',
    accentHoverBg: '#0A4B35',
    accentText: '#FFFFFF',
    goldText: '#E2C37B',
    canvasBg: '#EDF5F1',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#F2F8F5',
    headerBg: 'rgba(252, 255, 253, 0.93)',
    headerBorder: '#CFE3D9',
    headingColor: '#092B24',
    softTintBg: '#E4F3EC',
    workspaceVeilClass: 'bg-gradient-to-br from-[#EAF4EF] via-[#F5FAF7] to-[#E3F0EA]',
    heroScrimClass: 'from-[#07231E]/95 via-[#0B332C]/88 to-[#0F3F36]/82',
  },
  {
    id: 'glacial-aurora',
    optionNumber: 4,
    name: 'Blanco Glacial y Aurora Azul-Turquesa',
    subtitle: 'Moderno fresco · Fondo luminoso con destellos suaves en azul y turquesa',
    isDark: false,
    imageUrl: null,
    previewMockupUrl: fondoPizarraAurora,
    swatches: ['#0B2340', '#0284C7', '#06B6D4'],
    sidebarBg: '#0B2340',
    accentBg: '#0284C7',
    accentHoverBg: '#0369A1',
    accentText: '#FFFFFF',
    goldText: '#38BDF8',
    canvasBg: '#ECF6FA',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#F2FAFD',
    headerBg: 'rgba(250, 254, 255, 0.93)',
    headerBorder: '#CCE7F2',
    headingColor: '#0B2547',
    softTintBg: '#E0F4FC',
    workspaceVeilClass: 'bg-gradient-to-br from-[#EAF5FC] via-[#F7FCFF] to-[#E2F6F9]',
    heroScrimClass: 'from-[#081A33]/94 via-[#0B2547]/86 to-[#0E3954]/80',
  },
  {
    id: 'vinotinto-oro',
    optionNumber: 5,
    name: 'Vinotinto Real y Crema',
    subtitle: 'Prestigio universitario · Borgoña elegante con detalles dorados y área clara',
    isDark: false,
    imageUrl: null,
    previewMockupUrl: fondoVinotintoOro,
    swatches: ['#2B0A16', '#881D42', '#E5C17B'],
    sidebarBg: '#2B0A16',
    accentBg: '#881D42',
    accentHoverBg: '#6A1432',
    accentText: '#FFFFFF',
    goldText: '#E5C17B',
    canvasBg: '#F8F2F3',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#FBF6F7',
    headerBg: 'rgba(255, 252, 252, 0.94)',
    headerBorder: '#E9D4DA',
    headingColor: '#3B0E1E',
    softTintBg: '#F7E7EC',
    workspaceVeilClass: 'bg-gradient-to-br from-[#FAF4F5] via-[#FDFBFA] to-[#F3E7EB]',
    heroScrimClass: 'from-[#2B0A16]/95 via-[#431123]/88 to-[#58162E]/80',
  },
  {
    id: 'onix-dorado',
    optionNumber: 6,
    name: 'Negro Ónix y Oro',
    subtitle: 'Modo oscuro ejecutivo · Grafito profundo con acentos en oro cepillado',
    isDark: true,
    imageUrl: null,
    previewMockupUrl: fondoOnixDorado,
    swatches: ['#0B0F16', '#D4A745', '#1C2433'],
    sidebarBg: '#090D13',
    accentBg: '#D4A745',
    accentHoverBg: '#E2B95B',
    accentText: '#0B0F16',
    goldText: '#F0CE7B',
    canvasBg: '#0E131C',
    surfaceBg: '#161E2B',
    surfaceAltBg: '#1E2838',
    headerBg: 'rgba(13, 18, 27, 0.94)',
    headerBorder: '#283447',
    headingColor: '#F8FAFC',
    softTintBg: 'rgba(212, 167, 69, 0.14)',
    workspaceVeilClass: 'bg-gradient-to-br from-[#0B0F16] via-[#0F1520] to-[#131B28]',
    heroScrimClass: 'from-[#0B0F16]/96 via-[#141C29]/90 to-[#1D2738]/84',
  },
  {
    id: 'petroleo-perla',
    optionNumber: 7,
    name: 'Azul Petróleo y Perla',
    subtitle: 'Sereno y contemporáneo · Petróleo océano con fondo perla muy limpio',
    isDark: false,
    imageUrl: null,
    previewMockupUrl: fondoPetroleoPerla,
    swatches: ['#0B3948', '#0E6B7E', '#DFB75B'],
    sidebarBg: '#0B3948',
    accentBg: '#0E6B7E',
    accentHoverBg: '#0A5463',
    accentText: '#FFFFFF',
    goldText: '#E5C57A',
    canvasBg: '#EBF4F6',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#F2F8F9',
    headerBg: 'rgba(251, 254, 255, 0.94)',
    headerBorder: '#CBE0E6',
    headingColor: '#0B3948',
    softTintBg: '#E1F1F4',
    workspaceVeilClass: 'bg-gradient-to-br from-[#E9F3F5] via-[#F6FAFB] to-[#E1EFF2]',
    heroScrimClass: 'from-[#082B36]/95 via-[#0B3948]/88 to-[#0E4D5F]/82',
  },
  {
    id: 'indigo-lino',
    optionNumber: 8,
    name: 'Índigo Real y Lino Claro',
    subtitle: 'Académico actual · Menú azul índigo profundo con fondo lino luminoso',
    isDark: false,
    imageUrl: null,
    previewMockupUrl: fondoIndigoLino,
    swatches: ['#1B1A4B', '#4338CA', '#E5B756'],
    sidebarBg: '#1B1A4B',
    accentBg: '#4338CA',
    accentHoverBg: '#3730A3',
    accentText: '#FFFFFF',
    goldText: '#E5B756',
    canvasBg: '#F1F2FA',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#F6F7FC',
    headerBg: 'rgba(253, 253, 255, 0.94)',
    headerBorder: '#D7D9F2',
    headingColor: '#1B1A4B',
    softTintBg: '#EAEBFD',
    workspaceVeilClass: 'bg-gradient-to-br from-[#F1F2FA] via-[#FAFBFD] to-[#E9EBF9]',
    heroScrimClass: 'from-[#16153F]/95 via-[#1E1B59]/88 to-[#2A2673]/82',
  },
  {
    id: 'academia-azul',
    name: 'Salón Azul Marino y Oro',
    subtitle: 'Fotografía institucional clásica de AULALISTA',
    isDark: false,
    imageUrl: bgAcademiaAzul,
    swatches: ['#0B1F3A', '#1D63FF', '#D99B26'],
    sidebarBg: '#0B1F3A',
    accentBg: '#1D63FF',
    accentHoverBg: '#154ED6',
    accentText: '#FFFFFF',
    goldText: '#DFB75B',
    canvasBg: '#F3F6FB',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#F7F9FC',
    headerBg: 'rgba(255, 255, 255, 0.92)',
    headerBorder: '#E2E8F0',
    headingColor: '#0B1F3A',
    softTintBg: '#EAF1FF',
    workspaceVeilClass: 'bg-[#F3F6FB]/84 backdrop-blur-[2px]',
    heroScrimClass: 'from-[#071529]/88 via-[#0B1F3A]/72 to-[#0B1F3A]/52',
  },
  {
    id: 'biblioteca-clasica',
    name: 'Biblioteca Clásica Dorada',
    subtitle: 'Madera noble, libros y luz cálida académica',
    isDark: false,
    imageUrl: bgBibliotecaClasica,
    swatches: ['#2A1910', '#B4691E', '#E8C57B'],
    sidebarBg: '#261710',
    accentBg: '#B4691E',
    accentHoverBg: '#965414',
    accentText: '#FFFFFF',
    goldText: '#E8C57B',
    canvasBg: '#FAF6EE',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#FCF9F2',
    headerBg: 'rgba(255, 253, 249, 0.92)',
    headerBorder: '#EAE0CE',
    headingColor: '#2A1910',
    softTintBg: '#F8EFE0',
    workspaceVeilClass: 'bg-[#FAF6EE]/84 backdrop-blur-[2px]',
    heroScrimClass: 'from-[#1F120A]/88 via-[#2A1910]/70 to-[#1F120A]/50',
  },
  {
    id: 'estudio-marfil',
    name: 'Estudio Luminoso Marfil',
    subtitle: 'Claro, sereno y descansado para largas jornadas',
    isDark: false,
    imageUrl: bgEditorialPapel,
    swatches: ['#1E293B', '#2E6F5E', '#EDE9E0'],
    sidebarBg: '#1E293B',
    accentBg: '#2E6F5E',
    accentHoverBg: '#23594B',
    accentText: '#FFFFFF',
    goldText: '#D9BC7A',
    canvasBg: '#F8F6F1',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#FAF8F4',
    headerBg: 'rgba(255, 254, 251, 0.92)',
    headerBorder: '#E6E1D6',
    headingColor: '#1E293B',
    softTintBg: '#EAF4F0',
    workspaceVeilClass: 'bg-[#F8F6F1]/82 backdrop-blur-[2px]',
    heroScrimClass: 'from-[#18222B]/84 via-[#1E293B]/66 to-[#1E293B]/45',
  },
  {
    id: 'campus-atardecer',
    name: 'Biblioteca Moderna de Cristal',
    subtitle: 'Roble claro y luz dorada universitaria',
    isDark: false,
    imageUrl: bgCampusAtardecer,
    swatches: ['#102A43', '#2563EB', '#E6A23C'],
    sidebarBg: '#102A43',
    accentBg: '#2563EB',
    accentHoverBg: '#1D4ED8',
    accentText: '#FFFFFF',
    goldText: '#F0C05A',
    canvasBg: '#F6F8FB',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#F8FAFD',
    headerBg: 'rgba(255, 255, 255, 0.92)',
    headerBorder: '#E2E8F0',
    headingColor: '#102A43',
    softTintBg: '#EAF2FF',
    workspaceVeilClass: 'bg-[#F6F8FB]/84 backdrop-blur-[2px]',
    heroScrimClass: 'from-[#0D2136]/86 via-[#102A43]/68 to-[#102A43]/46',
  },
  {
    id: 'institucional-limpio',
    name: 'Clásico Institucional Limpio',
    subtitle: 'Fondo claro minimalista sin fotografía',
    isDark: false,
    imageUrl: null,
    swatches: ['#0B1F3A', '#1D63FF', '#F7F9FC'],
    sidebarBg: '#0B1F3A',
    accentBg: '#1D63FF',
    accentHoverBg: '#154ED6',
    accentText: '#FFFFFF',
    goldText: '#DFB75B',
    canvasBg: '#F7F9FC',
    surfaceBg: '#FFFFFF',
    surfaceAltBg: '#F7F9FC',
    headerBg: 'rgba(255, 255, 255, 0.94)',
    headerBorder: '#E2E8F0',
    headingColor: '#0B1F3A',
    softTintBg: '#EAF1FF',
    workspaceVeilClass: 'bg-[#F7F9FC]',
    heroScrimClass: 'from-[#0B1F3A]/95 via-[#0B1F3A]/85 to-[#0B1F3A]/75',
  },
];

export const COLOR_SHOWCASE_THEMES: AppThemeOption[] = APP_THEMES.filter(
  (t) => typeof t.optionNumber === 'number'
);

export const DEFAULT_APP_THEME_ID: AppThemeId = 'azul-zafiro';

export function isValidThemeId(id: string | null | undefined): id is AppThemeId {
  return Boolean(id && APP_THEMES.some((t) => t.id === id));
}

export function getThemeById(id: string | null | undefined): AppThemeOption {
  return (
    APP_THEMES.find((t) => t.id === id) ||
    APP_THEMES.find((t) => t.id === DEFAULT_APP_THEME_ID) ||
    APP_THEMES[0]
  );
}

export function loadSavedThemeId(): AppThemeId {
  if (typeof window === 'undefined') return DEFAULT_APP_THEME_ID;
  try {
    const raw = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
    if (isValidThemeId(raw)) {
      return raw;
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
