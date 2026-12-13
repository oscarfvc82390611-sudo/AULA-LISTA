import React from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  KeyRound,
  Lock,
  MessageSquare,
  Presentation,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  formatCop,
  getNextRenewalDateLabel,
  MODULE_METADATA,
} from '../constants/education';
import type {
  AppSection,
  EducationalMaterial,
  ServerTimeInfo,
  SystemConfig,
  UserProfile,
} from '../types';

interface DashboardHomeProps {
  profile: UserProfile;
  systemConfig: SystemConfig;
  serverTime?: ServerTimeInfo | null;
  isAdmin: boolean;
  materials: EducationalMaterial[];
  onNavigate: (section: AppSection) => void;
  onOpenMaterial: (material: EducationalMaterial) => void;
}

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  profile,
  systemConfig,
  serverTime,
  isAdmin,
  materials,
  onNavigate,
  onOpenMaterial,
}) => {
  const totalQuota = profile.aiMonthlyLimit + profile.aiBonusCredits;
  const remainingQuota = Math.max(0, totalQuota - profile.aiUsedCount);
  const usedPct = totalQuota > 0 ? Math.min(100, Math.round((profile.aiUsedCount / totalQuota) * 100)) : 100;
  const nextRenewalDate =
    serverTime?.nextRenewalLabel || getNextRenewalDateLabel(serverTime?.currentCycleKey || profile.usageCycleKey);
  const isPausedSubscription = Boolean(!isAdmin && profile.licenseStatus === 'revoked');
  const isLicenseLocked = Boolean(
    !isAdmin &&
      (isPausedSubscription ||
        (systemConfig.requireLicenseToUse &&
          profile.licenseStatus !== 'lifetime' &&
          !profile.trialUnlocked))
  );

  const quickTools: { id: AppSection; title: string; subtitle: string; icon: React.ElementType }[] = [
    {
      id: 'clase',
      title: 'Crear Clases',
      subtitle: 'Objetivos, explicaciones, ejemplos y actividades',
      icon: BookOpen,
    },
    {
      id: 'taller',
      title: 'Crear Talleres',
      subtitle: 'Ejercicios prácticos, rúbrica y solucionario',
      icon: FileSpreadsheet,
    },
    {
      id: 'evaluacion',
      title: 'Evaluaciones',
      subtitle: 'Selección múltiple, V/F, abiertas y respuestas',
      icon: GraduationCap,
    },
    {
      id: 'presentacion',
      title: 'Presentaciones',
      subtitle: 'Diapositivas y modo proyección en el aula',
      icon: Presentation,
    },
    {
      id: 'guia',
      title: 'Guías de Aprendizaje',
      subtitle: 'Documentos imprimibles con tablas y práctica',
      icon: FileText,
    },
    {
      id: 'asistente',
      title: 'Asistente Educativo IA',
      subtitle: 'Resuelve dudas y diseña dinámicas con Gemini',
      icon: MessageSquare,
    },
  ];

  const licenseLabel =
    profile.role === 'admin'
      ? 'Cuenta Administrador · Plan Activo'
      : profile.licenseStatus === 'lifetime'
      ? 'Plan Mensual Docente · Activo'
      : profile.licenseStatus === 'revoked'
      ? 'Suscripción Suspendida'
      : isLicenseLocked
      ? 'Activación de Plan Requerida'
      : 'Cuenta de Prueba Gratuita';

  return (
    <div className="space-y-8">
      {/* Executive Welcome + Quota Strip */}
      <section className="bg-[#0B1F3A] text-white rounded-2xl p-6 sm:p-8 border-b-2 border-[#C89B3C]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-[#DFB75B]">
              {licenseLabel} · {profile.institution || 'Espacio Docente Personal'}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1.5">
              Hola, {profile.displayName}
            </h1>
            <p className="text-sm text-blue-100 mt-1.5 max-w-xl leading-relaxed">
              Selecciona el tipo de recurso que necesitas preparar hoy. Todos tus materiales quedan guardados en tu biblioteca privada y listos para exportar a Word y PDF.
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#C89B3C] text-[#061325] text-xs font-bold hover:bg-[#DFB75B] transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Abrir Panel Administrativo (Ventas y Links)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="bg-white/10 border border-white/15 rounded-xl p-5 min-w-[270px]">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-xs text-blue-200">
                {profile.licenseStatus === 'lifetime'
                  ? 'Cupo mensual disponible'
                  : 'Capacidad IA disponible'}
              </span>
              <span className="font-mono tabular-nums text-xl font-bold text-white">
                {remainingQuota} <span className="text-xs font-normal text-blue-200">/ {totalQuota}</span>
              </span>
            </div>
            <div className="mt-3 h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#06B6D4] transition-all"
                style={{ width: `${Math.max(4, 100 - usedPct)}%` }}
              />
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 text-xs text-blue-200">
              <span className="tabular-nums">{materials.length} materiales guardados</span>
              {profile.licenseStatus === 'lifetime' ? (
                <span className="text-[#F2D27A] font-medium">
                  Renueva: {nextRenewalDate}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('perfil')}
                  className="inline-flex items-center gap-1 text-[#F2D27A] hover:underline font-medium cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Activar licencia</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Transparent Monthly Quota & Personal License Box */}
      {profile.licenseStatus === 'lifetime' ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#F7F9FC] border border-slate-200 text-[#0891B2] flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#0B1F3A]">
                Tu plan mensual incluye {profile.aiMonthlyLimit} generaciones renovables cada mes
              </p>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Usadas este mes: <strong className="font-mono text-[#0B1F3A]">{profile.aiUsedCount}</strong> de{' '}
                <strong className="font-mono text-[#0B1F3A]">{totalQuota}</strong>. Tu cupo mensual se renueva automáticamente el{' '}
                <strong className="text-[#0B1F3A]">{nextRenewalDate}</strong> con tu suscripción mensual activa. Cuenta personal e intransferible para 1 dispositivo activo.
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 shrink-0">
            <ShieldCheck className="w-4 h-4" />
            <span>Plan mensual activo</span>
          </div>
        </section>
      ) : (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-white border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#0B1F3A]">
                {isPausedSubscription
                  ? 'Suscripción mensual pausada · Mis Estudiantes y Mi Biblioteca siguen disponibles'
                  : isLicenseLocked
                  ? 'Activa tu código personal para desbloquear los generadores IA'
                  : `Plan Mensual Docente: ${formatCop(systemConfig.lifetimePriceCop)} COP / mes`}
              </p>
              <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                {isPausedSubscription
                  ? `Los módulos de creación (Clases, Talleres, Evaluaciones, Presentaciones y Guías) están pausados hasta confirmar tu mensualidad de ${formatCop(
                      systemConfig.lifetimePriceCop
                    )} COP. Puedes seguir consultando y registrando tus Estudiantes y Notas con total normalidad.`
                  : `Con tu Plan Mensual Docente (${formatCop(
                      systemConfig.lifetimePriceCop
                    )} COP/mes) recibes ${systemConfig.lifetimeMonthlyLimit} generaciones mensuales que se renuevan el 1 de cada mes, más boletines QR, planilla de notas y exportación Word, PDF y Excel.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(isPausedSubscription ? 'soporte' : 'perfil')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#DFB75B]" />
            <span>{isPausedSubscription ? 'Renovar plan' : 'Activar código'}</span>
          </button>
        </section>
      )}

      {/* Quick Launch Tools */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl font-bold text-[#0B1F3A]">Crear nuevo recurso</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {quickTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onNavigate(tool.id)}
                className="group text-left bg-white border border-slate-200 hover:border-[#1D63FF] rounded-2xl p-5 transition-colors flex flex-col justify-between cursor-pointer"
              >
                <div>
                  <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-white group-hover:bg-[#1D63FF] transition-colors flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-base font-bold text-[#0B1F3A]">{tool.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">{tool.subtitle}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-[#1D63FF]">
                  <span>Abrir módulo</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>

        {/* Quick Operational Banners: Students Organizer + Calificador IA */}
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('estudiantes')}
            className="w-full group text-left bg-white border border-slate-200 hover:border-[#1D63FF] rounded-2xl p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer"
          >
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-[#0B1F3A] text-[#DFB75B] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                  Mis Estudiantes, Notas y Cumpleaños
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-relaxed">
                  Un registro integral por alumno: acudiente, notas con porcentajes, asistencia, alertas de quién va perdiendo y reportes en PDF, Word y Excel.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D63FF] whitespace-nowrap shrink-0">
              <span>Abrir planilla</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('calificador')}
            className="w-full group text-left bg-white border border-slate-200 hover:border-[#0891B2] rounded-2xl p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer"
          >
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-[#0B1F3A] text-[#06B6D4] flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                  Calificador IA · Protección QR
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-relaxed">
                  Escanea códigos QR exclusivos de tus evaluaciones con tu PIN privado, califica entregas con IA y consulta tu auditoría de seguridad.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0891B2] whitespace-nowrap shrink-0">
              <span>Abrir Calificador</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>
        </div>
      </section>

      {/* Recent Materials from Private Library */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
              Materiales recientes en Mi Biblioteca
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Acceso rápido a tus últimos recursos guardados
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('biblioteca')}
            className="text-xs font-semibold text-[#1D63FF] hover:underline whitespace-nowrap cursor-pointer"
          >
            Ver biblioteca completa
          </button>
        </div>

        {materials.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-[#F7F9FC] border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
              <FolderOpen className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-[#0B1F3A]">Aún no has guardado materiales</p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Crea tu primera clase, taller o evaluación y quedará almacenada de forma privada en tu cuenta.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('clase')}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] cursor-pointer"
            >
              <span>Crear mi primera clase</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {materials.slice(0, 5).map((mat) => (
              <button
                key={mat.id}
                type="button"
                onClick={() => onOpenMaterial(mat)}
                className="w-full py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-[#F7F9FC] px-2 -mx-2 rounded-xl transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0B1F3A] truncate">{mat.title}</p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                    <span className="font-medium text-[#0891B2]">
                      {MODULE_METADATA[mat.type].shortLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{mat.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>{mat.level}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{mat.duration}</span>
                  </div>
                </div>
                <span className="text-xs font-medium text-[#1D63FF] whitespace-nowrap shrink-0">
                  Abrir recurso →
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
