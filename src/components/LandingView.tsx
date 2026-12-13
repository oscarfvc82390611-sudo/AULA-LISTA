import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  KeyRound,
  MessageSquare,
  Palette,
  Phone,
  Presentation,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  BRAND_NAME,
  BRAND_SLOGAN,
  buildWhatsAppLink,
  COMMERCIAL_PHONE_DISPLAY,
  COMMERCIAL_PHONE_RAW,
  DEFAULT_SUBJECTS,
  DEFAULT_SYSTEM_CONFIG,
  EDUCATION_LEVELS,
  formatCop,
  IMAGES,
} from '../constants/education';
import { getThemeById, type AppThemeId } from '../constants/themes';
import { AulaListaLogo } from './AulaListaLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeGalleryGrid } from './ThemeBackdropPicker';

interface LandingViewProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
  entryPlan?: 'prueba' | 'licencia' | null;
  prefilledLicenseCode?: string | null;
  selectedThemeId: AppThemeId;
  onSelectTheme: (id: AppThemeId) => void;
}

export const LandingView: React.FC<LandingViewProps> = ({
  onSignIn,
  authError,
  entryPlan,
  prefilledLicenseCode,
  selectedThemeId,
  onSelectTheme,
}) => {
  const [signingIn, setSigningIn] = useState(false);
  const activeTheme = getThemeById(selectedThemeId);

  const handleLogin = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#0F172A] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a href="#inicio" className="shrink-0">
            <AulaListaLogo variant="dark" size="sm" />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#modulos" className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0">
              Módulos
            </a>
            <a href="#materias" className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0">
              Asignaturas
            </a>
            <a href="#licencia" className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0">
              Plan mensual
            </a>
            <a href="#contacto" className="hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0">
              Contacto
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleLogin}
              disabled={signingIn}
              style={{ backgroundColor: activeTheme.accentBg }}
              className="px-4 py-2 rounded-xl text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              {signingIn ? 'Ingresando...' : 'Iniciar sesión'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section with Full-Bleed Live Photographic Background */}
        <section
          id="inicio"
          style={{ backgroundColor: activeTheme.sidebarBg }}
          className="relative overflow-hidden border-b border-slate-200 text-white"
        >
          {activeTheme.imageUrl && (
            <img
              src={activeTheme.imageUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none transition-all duration-500"
            />
          )}
          <div
            className={`absolute inset-0 bg-gradient-to-br ${activeTheme.heroScrimClass} pointer-events-none`}
          />

          <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-14 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-center">
                <p
                  style={{ color: activeTheme.goldText }}
                  className="text-sm font-semibold mb-3 tracking-wide"
                >
                  {BRAND_NAME} · {BRAND_SLOGAN}
                </p>
                <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1] max-w-2xl">
                  Prepara clases, talleres y evaluaciones en minutos para cualquier materia.
                </h1>
                <p className="mt-5 text-base sm:text-lg text-slate-100/90 leading-relaxed max-w-xl">
                  Plataforma educativa profesional con inteligencia artificial diseñada para profesores,
                  docentes particulares, colegios, universidades y academias. Exporta en Word, PDF y Excel,
                  califica con QR y entrega boletines individuales.
                </p>

                {entryPlan === 'prueba' && (
                  <div className="mt-5 p-4 rounded-xl bg-white/12 backdrop-blur border border-white/25 text-sm text-white flex items-start gap-3">
                    <Sparkles className="w-5 h-5 text-[#F2D27A] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        Invitación Oficial · Prueba Gratuita ({DEFAULT_SYSTEM_CONFIG.trialLimit} créditos IA)
                      </p>
                      <p className="text-xs text-slate-100/90 mt-0.5 leading-relaxed">
                        Inicia sesión con tu cuenta Google para activar tus {DEFAULT_SYSTEM_CONFIG.trialLimit} generaciones gratuitas y probar todos los módulos.
                      </p>
                    </div>
                  </div>
                )}

                {entryPlan === 'licencia' && (
                  <div className="mt-5 p-4 rounded-xl bg-white/12 backdrop-blur border border-white/25 text-sm text-white flex items-start gap-3">
                    <KeyRound className="w-5 h-5 text-[#F2D27A] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        {prefilledLicenseCode
                          ? 'Tu código personal de Suscripción Mensual está listo'
                          : `Plan Mensual Docente · ${formatCop(DEFAULT_SYSTEM_CONFIG.lifetimePriceCop)} COP / mes`}
                      </p>
                      <p className="text-xs text-slate-100/90 mt-0.5 leading-relaxed">
                        {prefilledLicenseCode
                          ? `Inicia sesión con Google para activar el código ${prefilledLicenseCode} y disfrutar ${DEFAULT_SYSTEM_CONFIG.lifetimeMonthlyLimit} generaciones mensuales con IA.`
                          : `Suscripción mensual accesible con ${DEFAULT_SYSTEM_CONFIG.lifetimeMonthlyLimit} generaciones con IA al mes, estudiantes ilimitados y boletines QR. Inicia sesión con Google para activar tu código.`}
                      </p>
                    </div>
                  </div>
                )}

                {authError && (
                  <div className="mt-5 p-3.5 rounded-xl bg-red-500/20 border border-red-300/40 text-sm text-red-100">
                    {authError}
                  </div>
                )}

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={handleLogin}
                    disabled={signingIn}
                    style={{ backgroundColor: activeTheme.accentBg }}
                    className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity whitespace-nowrap cursor-pointer shadow-lg"
                  >
                    <span>
                      {signingIn
                        ? 'Conectando cuenta...'
                        : entryPlan === 'prueba'
                        ? `Activar ${DEFAULT_SYSTEM_CONFIG.trialLimit} créditos gratis con Google`
                        : entryPlan === 'licencia'
                        ? 'Ingresar con Google y activar plan'
                        : 'Comenzar con Google'}
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                  <PWAInstallButton variant="sidebar" />
                </div>

                <div className="mt-8 pt-6 border-t border-white/20 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-200">
                  <span>Todas las materias</span>
                  <span aria-hidden="true">·</span>
                  <span>Solo {formatCop(DEFAULT_SYSTEM_CONFIG.lifetimePriceCop)} COP / mes</span>
                  <span aria-hidden="true">·</span>
                  <span>Boletines individuales con QR</span>
                  <span aria-hidden="true">·</span>
                  <span>Word, PDF y Excel</span>
                </div>
              </div>

              <div className="lg:col-span-5 flex items-center">
                <div className="w-full rounded-2xl bg-white/12 backdrop-blur-md border border-white/20 p-6 sm:p-7 space-y-5 shadow-2xl">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      style={{ color: activeTheme.goldText }}
                      className="text-xs font-bold uppercase tracking-wider"
                    >
                      Plan Mensual Docente
                    </span>
                    <span className="text-xs text-white/80">Sin contratos forzosos</span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono tabular-nums text-4xl font-extrabold text-white">
                      {formatCop(DEFAULT_SYSTEM_CONFIG.lifetimePriceCop)}
                    </span>
                    <span className="text-sm text-slate-200">COP / mes</span>
                  </div>
                  <ul className="space-y-2.5 text-sm text-slate-100">
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#F2D27A] shrink-0 mt-0.5" />
                      <span>{DEFAULT_SYSTEM_CONFIG.lifetimeMonthlyLimit} generaciones IA al mes (clases, talleres, exámenes, guías)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#F2D27A] shrink-0 mt-0.5" />
                      <span>Gestión de estudiantes, notas, asistencia y boletín QR individual ilimitado</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#F2D27A] shrink-0 mt-0.5" />
                      <span>Actualizaciones automáticas en celular y computador</span>
                    </li>
                  </ul>
                  <div className="pt-3 border-t border-white/15 text-xs text-slate-200">
                    Estilo activo: <strong className="text-white">{activeTheme.name}</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Live Photo-Background & Color Style Preview Bar */}
        <section id="estilos" className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1D63FF] mb-1">
                  <Palette className="w-4 h-4" />
                  <span>Personalización visual en vivo</span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0B1F3A]">
                  Elige el fondo y color que más te guste para AULALISTA
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  Toca cualquier fotografía para ver al instante cómo cambia el fondo, la barra y los colores de toda la plataforma.
                </p>
              </div>
            </div>
            <ThemeGalleryGrid
              selectedThemeId={selectedThemeId}
              onSelectTheme={onSelectTheme}
              compact
            />
          </div>
        </section>

        {/* Core Modules Section */}
        <section id="modulos" className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-20">
          <div className="max-w-2xl mb-12">
            <p className="text-sm font-semibold text-[#1D63FF] mb-2">Herramientas diseñadas para el aula</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1F3A]">
              Seis módulos pedagógicos conectados con tu biblioteca personal
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: BookOpen,
                title: '01. Crear Clases',
                desc: 'Genera planes completos con objetivos medibles, introducción, explicaciones claras, ejemplos aplicados, actividades y duración estimada.',
              },
              {
                icon: FileSpreadsheet,
                title: '02. Crear Talleres',
                desc: 'Diseña talleres prácticos con instrucciones, ejercicios graduados, espacios de respuesta imprimibles, rúbrica y solucionario para el docente.',
              },
              {
                icon: GraduationCap,
                title: '03. Evaluaciones',
                desc: 'Construye exámenes con selección múltiple, verdadero/falso, preguntas abiertas, puntajes y clave de calificación en segundos.',
              },
              {
                icon: Presentation,
                title: '04. Presentaciones',
                desc: 'Organiza el tema por diapositivas con notas del expositor y proyecta directamente en pantalla completa durante tu clase.',
              },
              {
                icon: FileText,
                title: '05. Guías de Aprendizaje',
                desc: 'Produce guías académicas listas para imprimir con portada, tablas resumen, práctica guiada y autoevaluación estudiantil.',
              },
              {
                icon: MessageSquare,
                title: '06. Asistente Educativo IA',
                desc: 'Conversa con tu copiloto pedagógico para aclarar conceptos, adaptar explicaciones por edad y proponer dinámicas participativas.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-white flex items-center justify-center mb-4">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#0B1F3A] mb-2">
                      {item.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Multidisciplinary Coverage Section */}
        <section id="materias" className="bg-white border-y border-slate-200">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-5">
                <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[4/3]">
                  <img
                    src={IMAGES.multidisciplinaryDesk}
                    alt="Instrumentos de enseñanza multidisciplinaria para todas las materias"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
              <div className="lg:col-span-7">
                <p className="text-sm font-semibold text-[#0891B2] mb-2">Cobertura curricular total</p>
                <h2 className="font-display text-3xl font-bold text-[#0B1F3A] mb-4">
                  Funciona para todas las materias, especialidades técnicas y niveles educativos
                </h2>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed mb-6">
                  Incluye 22 asignaturas académicas y especialidades de formación técnica y profesional predeterminadas, además de la opción abierta «Otra» para escribir y guardar cualquier oficio, programa o especialidad.
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-sm text-slate-700 pb-6 border-b border-slate-200">
                  {DEFAULT_SUBJECTS.map((subject) => (
                    <div key={subject} className="truncate py-0.5">
                      {subject}
                    </div>
                  ))}
                </div>

                <div className="mt-5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-500">
                  {EDUCATION_LEVELS.map((lvl, idx) => (
                    <React.Fragment key={lvl}>
                      <span>{lvl}</span>
                      {idx < EDUCATION_LEVELS.length - 1 && <span aria-hidden="true">·</span>}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Commercial Monthly Subscription Section */}
        <section id="licencia" className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div
              style={{ backgroundColor: activeTheme.sidebarBg }}
              className="lg:col-span-7 text-white rounded-2xl p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden"
            >
              <img
                src={activeTheme.imageUrl || IMAGES.brandCover}
                alt="Fondo editorial de AULALISTA"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
              />
              <div className="relative z-10">
                <p
                  style={{ color: activeTheme.goldText }}
                  className="text-xs font-semibold mb-2"
                >
                  Modelo mensual accesible y transparente
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold leading-tight">
                  Solo {formatCop(DEFAULT_SYSTEM_CONFIG.lifetimePriceCop)} COP al mes. Cancela o renueva cuando quieras.
                </h2>
                <p className="mt-4 text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
                  Activa tu suscripción mensual docente con un código único vinculado a tu cuenta.
                  Incluye generaciones IA de alta calidad cada mes, control completo de estudiantes,
                  calificador con QR y boletines individuales sin costo adicional.
                </p>

                <ul className="mt-7 space-y-3 text-sm text-slate-100">
                  {[
                    `Suscripción Mensual Docente (${formatCop(DEFAULT_SYSTEM_CONFIG.lifetimePriceCop)} COP / mes)`,
                    `Incluye ${DEFAULT_SYSTEM_CONFIG.lifetimeMonthlyLimit} generaciones con IA cada mes para clases, talleres, exámenes y guías`,
                    'Mis Estudiantes y Notas, asistencia y boletines individuales con QR ilimitados (0 créditos IA)',
                    `Paquetes adicionales opcionales de +${DEFAULT_SYSTEM_CONFIG.defaultPackCredits} generaciones (${formatCop(DEFAULT_SYSTEM_CONFIG.packPriceCop)} COP)`,
                    'Cuenta privada personal (1 docente · 1 dispositivo activo) con respaldo en la nube',
                  ].map((benefit) => (
                    <li key={benefit} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#06B6D4] shrink-0 mt-0.5" />
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="relative z-10 mt-8 pt-6 border-t border-white/15 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={signingIn}
                  style={{ backgroundColor: activeTheme.accentBg }}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-white text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Probar gratis ahora ({DEFAULT_SYSTEM_CONFIG.trialLimit} generaciones)</span>
                </button>
                <a
                  href={buildWhatsAppLink(
                    `Hola, deseo información para activar el Plan Mensual Docente de AULALISTA (${formatCop(DEFAULT_SYSTEM_CONFIG.lifetimePriceCop)} COP/mes).`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 text-white border border-white/20 text-sm font-medium hover:bg-white/15 transition-colors whitespace-nowrap"
                >
                  <KeyRound className="w-4 h-4 text-[#DFB75B]" />
                  <span>Activar plan mensual</span>
                </a>
              </div>
            </div>

            {/* Commercial Contact Card */}
            <div
              id="contacto"
              className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 flex flex-col justify-between"
            >
              <div>
                <p className="text-sm font-semibold text-[#0891B2] mb-2">Contacto y soporte</p>
                <h3 className="font-display text-2xl font-bold text-[#0B1F3A]">
                  Atención comercial directa en Colombia
                </h3>
                <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                  ¿Deseas activar tu suscripción mensual, adquirir planes para tu colegio, universidad o
                  academia, o resolver una duda técnica? Comunícate directamente con nuestro equipo comercial.
                </p>

                <div className="mt-6 py-5 border-y border-slate-200">
                  <p className="text-xs text-slate-500">Línea oficial de ventas y soporte AULALISTA</p>
                  <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#0B1F3A]">
                    +57 {COMMERCIAL_PHONE_DISPLAY}
                  </p>
                </div>

                <div className="mt-6 space-y-3">
                  <a
                    href={buildWhatsAppLink(
                      'Hola equipo de AULALISTA, quiero recibir asesoría sobre licencias y planes educativos.'
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#112C52] transition-colors"
                  >
                    <MessageSquare className="w-4 h-4 text-[#06B6D4]" />
                    <span>Escribir por WhatsApp ({COMMERCIAL_PHONE_RAW})</span>
                  </a>

                  <a
                    href={`tel:+57${COMMERCIAL_PHONE_RAW}`}
                    className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-white border border-slate-300 text-[#0B1F3A] text-sm font-semibold hover:bg-slate-50 transition-colors"
                  >
                    <Phone className="w-4 h-4 text-[#1D63FF]" />
                    <span>Llamar ahora ({COMMERCIAL_PHONE_DISPLAY})</span>
                  </a>
                </div>
              </div>

              <div className="mt-6 pt-5 border-t border-slate-200 flex items-center gap-2.5 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-[#0891B2] shrink-0" />
                <span>Activación inmediata mediante código único vinculado a tu cuenta.</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <AulaListaLogo variant="dark" size="sm" />
            <span aria-hidden="true">·</span>
            <span>{BRAND_SLOGAN}</span>
          </div>
          <p>
            © {new Date().getFullYear()} {BRAND_NAME}. Todos los derechos reservados. Contacto: {COMMERCIAL_PHONE_DISPLAY}
          </p>
        </div>
      </footer>
    </div>
  );
};
