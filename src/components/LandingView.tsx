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
import { AulaListaLogo } from './AulaListaLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingViewProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
  entryPlan?: 'prueba' | 'licencia' | null;
  prefilledLicenseCode?: string | null;
}

export const LandingView: React.FC<LandingViewProps> = ({
  onSignIn,
  authError,
  entryPlan,
  prefilledLicenseCode,
}) => {
  const [signingIn, setSigningIn] = useState(false);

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
              Licencia vitalicia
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
              className="px-4 py-2 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {signingIn ? 'Ingresando...' : 'Iniciar sesión'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split Section */}
        <section id="inicio" className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-sm font-semibold text-[#0891B2] mb-3">
                  {BRAND_NAME} · {BRAND_SLOGAN}
                </p>
                <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#0B1F3A] leading-[1.1] max-w-xl">
                  Prepara clases, talleres y evaluaciones en minutos para cualquier materia.
                </h1>
                <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                  Plataforma educativa profesional con inteligencia artificial diseñada para profesores,
                  docentes particulares, colegios, universidades y academias. Exporta en Word y PDF con
                  portadas, tablas y solucionarios listos para imprimir.
                </p>

                {entryPlan === 'prueba' && (
                  <div className="mt-5 p-4 rounded-xl bg-cyan-50 border border-cyan-200 text-sm text-[#0B1F3A] flex items-start gap-3">
                    <Sparkles className="w-5 h-5 text-[#0891B2] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        Invitación Oficial · Prueba Gratuita ({DEFAULT_SYSTEM_CONFIG.trialLimit} créditos IA)
                      </p>
                      <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">
                        Inicia sesión con tu cuenta Google para activar tus {DEFAULT_SYSTEM_CONFIG.trialLimit} generaciones gratuitas y probar todos los módulos.
                      </p>
                    </div>
                  </div>
                )}

                {entryPlan === 'licencia' && (
                  <div className="mt-5 p-4 rounded-xl bg-blue-50 border border-blue-200 text-sm text-[#0B1F3A] flex items-start gap-3">
                    <KeyRound className="w-5 h-5 text-[#1D63FF] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        {prefilledLicenseCode
                          ? 'Tu código personal de Licencia Vitalicia está listo'
                          : `Licencia Vitalicia Personal · ${formatCop(DEFAULT_SYSTEM_CONFIG.lifetimePriceCop)} COP (pago único)`}
                      </p>
                      <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">
                        {prefilledLicenseCode
                          ? `Inicia sesión con Google para activar el código ${prefilledLicenseCode} y disfrutar ${DEFAULT_SYSTEM_CONFIG.lifetimeMonthlyLimit} generaciones mensuales renovables gratis.`
                          : `Un solo pago de por vida con ${DEFAULT_SYSTEM_CONFIG.lifetimeMonthlyLimit} créditos mensuales renovables automáticamente el día 1 de cada mes. Inicia sesión con Google para activar tu código.`}
                      </p>
                    </div>
                  </div>
                )}

                {authError && (
                  <div className="mt-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                    {authError}
                  </div>
                )}

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={handleLogin}
                    disabled={signingIn}
                    className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>
                      {signingIn
                        ? 'Conectando cuenta...'
                        : entryPlan === 'prueba'
                        ? `Activar ${DEFAULT_SYSTEM_CONFIG.trialLimit} créditos gratis con Google`
                        : entryPlan === 'licencia'
                        ? 'Ingresar con Google y activar licencia'
                        : 'Comenzar con Google'}
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                  <PWAInstallButton variant="outline" />
                </div>

                <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                  <span>Todas las materias</span>
                  <span aria-hidden="true">·</span>
                  <span>Un solo pago de por vida</span>
                  <span aria-hidden="true">·</span>
                  <span>Biblioteca privada en la nube</span>
                  <span aria-hidden="true">·</span>
                  <span>Exportación Word y PDF</span>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="relative h-full min-h-[300px] lg:min-h-[440px] rounded-2xl overflow-hidden border border-slate-200 bg-[#0B1F3A]">
                  <img
                    src={IMAGES.heroClassroom}
                    alt="Espacio moderno de preparación docente con AULALISTA"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A]/85 via-[#0B1F3A]/20 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8 text-white">
                    <p className="text-xs font-medium text-[#DFB75B]">
                      Colombia y Latinoamérica · Todos los niveles educativos
                    </p>
                    <p className="mt-1.5 text-lg sm:text-xl font-display font-semibold leading-snug">
                      De educación inicial a formación universitaria y técnica, en un solo espacio docente.
                    </p>
                  </div>
                </div>
              </div>
            </div>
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

        {/* Commercial Lifetime Model Section */}
        <section id="licencia" className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 bg-[#0B1F3A] text-white rounded-2xl p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden">
              <img
                src={IMAGES.brandCover}
                alt="Arte editorial de AULALISTA"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
              />
              <div className="relative z-10">
                <p className="text-xs font-semibold text-[#DFB75B] mb-2">
                  Modelo comercial sostenible y transparente
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold leading-tight">
                  Un solo pago de por vida. Sin suscripciones mensuales obligatorias.
                </h2>
                <p className="mt-4 text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
                  Adquiere tu licencia vitalicia con un código único vinculado a tu cuenta docente.
                  Mantenemos límites claros y sostenibles de generación IA para garantizar calidad real y
                  velocidad, con paquetes adicionales opcionales cuando necesites más capacidad.
                </p>

                <ul className="mt-7 space-y-3 text-sm text-slate-100">
                  {[
                    `Licencia vitalicia personal de pago único (${formatCop(DEFAULT_SYSTEM_CONFIG.lifetimePriceCop)} COP)`,
                    `Incluye ${DEFAULT_SYSTEM_CONFIG.lifetimeMonthlyLimit} generaciones mensuales con IA renovables gratis el día 1 de cada mes`,
                    'Plantillas Inteligentes ilimitadas (0 créditos) y exportación ilimitada a Word (.docx) y PDF (.pdf)',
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
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Probar gratis ahora ({DEFAULT_SYSTEM_CONFIG.trialLimit} generaciones)</span>
                </button>
                <a
                  href={buildWhatsAppLink(
                    'Hola, deseo información para adquirir la Licencia Vitalicia de pago único de AULALISTA.'
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 text-white border border-white/20 text-sm font-medium hover:bg-white/15 transition-colors whitespace-nowrap"
                >
                  <KeyRound className="w-4 h-4 text-[#DFB75B]" />
                  <span>Solicitar código de licencia</span>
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
                  ¿Deseas activar tu licencia de por vida, adquirir licencias para tu colegio, universidad o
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
