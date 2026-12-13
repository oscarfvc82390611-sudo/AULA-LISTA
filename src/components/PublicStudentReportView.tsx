import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  GraduationCap,
  Lock,
  MessageSquareText,
  Printer,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { AcademicPeriod, StudentReportCard } from '../types';
import {
  ACADEMIC_PERIODS,
  ATTENDANCE_STATUS_LABELS,
  GRADE_CATEGORY_LABELS,
  OBSERVATION_TYPE_LABELS,
  STANDING_META,
  formatGrade,
} from '../services/studentAnalytics';
import { fetchPublicStudentReportCard } from '../services/studentReportCardService';

interface PublicStudentReportViewProps {
  shareToken: string;
  isSignedInTeacher?: boolean;
  onGoHome: () => void;
}

type PeriodFilter = 'ALL' | AcademicPeriod;

function formatUpdatedAt(card: StudentReportCard): string {
  try {
    const ts = card.updatedAt;
    if (ts && typeof ts.toDate === 'function') {
      return ts.toDate().toLocaleDateString('es-CO', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  } catch {
    // Fallback below
  }
  return new Date().toLocaleDateString('es-CO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function getScoreBadgeClasses(score: number, passingGrade: number): string {
  if (score >= 4.5) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (score >= passingGrade + 0.5) return 'bg-blue-50 text-blue-800 border-blue-200';
  if (score >= passingGrade) return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-red-50 text-red-700 border-red-200';
}

function getAttendanceChipClasses(status: string): string {
  if (status === 'presente') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (status === 'ausente') return 'bg-red-50 text-red-700 border-red-200';
  if (status === 'tardanza') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-blue-50 text-blue-800 border-blue-200';
}

function getObservationBadgeClasses(type: string): string {
  if (type === 'positiva') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (type === 'convivencia') return 'bg-amber-50 text-amber-800 border-amber-200';
  if (type === 'acudiente') return 'bg-indigo-50 text-indigo-800 border-indigo-200';
  return 'bg-blue-50 text-blue-800 border-blue-200';
}

export const PublicStudentReportView: React.FC<PublicStudentReportViewProps> = ({
  shareToken,
  isSignedInTeacher = false,
  onGoHome,
}) => {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'ok' | 'invalid' | 'unavailable'>('ok');
  const [card, setCard] = useState<StudentReportCard | null>(null);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('ALL');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchPublicStudentReportCard(shareToken).then((res) => {
      if (cancelled) return;
      setStatus(res.status);
      setCard(res.status === 'ok' ? res.card : null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [shareToken]);

  const filteredGrades = useMemo(() => {
    if (!card) return [];
    const list =
      periodFilter === 'ALL'
        ? card.grades
        : card.grades.filter((g) => g.period === periodFilter);
    return [...list].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [card, periodFilter]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-8 max-w-md w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#0B1F3A] text-white flex items-center justify-center mx-auto animate-pulse">
            <GraduationCap className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-[#0B1F3A]">Cargando boletín individual...</h1>
          <p className="text-sm text-slate-500">
            Verificando el código QR confidencial del estudiante en AULALISTA.
          </p>
        </div>
      </div>
    );
  }

  if (status !== 'ok' || !card) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-md max-w-lg w-full overflow-hidden">
          <div className="bg-[#0B1F3A] px-6 py-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-amber-400">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold tracking-wider text-amber-300 uppercase">
                  AULALISTA · Boletín Confidencial
                </p>
                <h1 className="text-white font-bold text-lg">Código QR no disponible</h1>
              </div>
            </div>
          </div>
          <div className="p-6 space-y-4">
            <p className="text-sm text-slate-700 leading-relaxed">
              {status === 'invalid'
                ? 'El código QR escaneado no corresponde a un enlace válido de boletín estudiantil.'
                : 'Este boletín individual fue pausado o renovado por el docente. Por privacidad, los códigos anteriores se desactivan automáticamente.'}
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-[#0B1F3A] shrink-0 mt-0.5" />
              <span>
                Solicita al docente el nuevo código QR o enlace actualizado para consultar el
                informe individual del estudiante.
              </span>
            </div>
            {isSignedInTeacher && (
              <button
                type="button"
                onClick={onGoHome}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#132E54] transition cursor-pointer"
              >
                Volver a mi panel docente
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const standingInfo = STANDING_META[card.standing] || STANDING_META.sin_notas;
  const displayAvg = card.hasAverage ? formatGrade(card.average) : '—';
  const attendancePct =
    card.attendanceSummary.attendancePct >= 0
      ? `${card.attendanceSummary.attendancePct.toFixed(0)}%`
      : '—';

  return (
    <div className="min-h-screen bg-[#F4F7FC] py-6 px-3 sm:px-6 print:bg-white print:p-0">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Top utility bar (hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 px-3 py-1.5 rounded-lg">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Informe académico individual · Privado para este estudiante</span>
          </div>
          <div className="flex items-center gap-2">
            {isSignedInTeacher && (
              <button
                type="button"
                onClick={onGoHome}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition cursor-pointer"
              >
                Volver a AULALISTA
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#132E54] transition shadow-sm cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir / Guardar PDF</span>
            </button>
          </div>
        </div>

        {/* Main Institutional Report Sheet */}
        <article className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden print:border-0 print:shadow-none print:rounded-none">
          {/* Navy & Gold Institutional Header */}
          <header className="bg-[#0B1F3A] text-white px-6 py-6 sm:px-8 border-b-4 border-[#D99B26]">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center text-[#F2C14E]">
                    <GraduationCap className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-bold tracking-[0.18em] text-[#F2C14E] uppercase">
                      AULALISTA · Boletín Académico Individual
                    </p>
                    {card.institution && (
                      <p className="text-xs text-slate-200 font-medium">{card.institution}</p>
                    )}
                  </div>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight pt-2">
                  {card.studentName}
                </h1>
              </div>

              <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-3 text-xs space-y-1 sm:text-right min-w-[210px]">
                <p className="font-bold text-white text-sm">
                  {card.courseName} · {card.subject}
                </p>
                <p className="text-slate-200">
                  {card.level} · Año {card.academicYear}
                </p>
                {card.teacherName && (
                  <p className="text-slate-300">Docente: {card.teacherName}</p>
                )}
              </div>
            </div>
          </header>

          {/* Body */}
          <div className="p-6 sm:p-8 space-y-7">
            {/* Primary KPI Strip */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Overall Average */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Promedio acumulado
                  </span>
                  <Award className="w-4 h-4 text-[#1D63FF]" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold tabular-nums text-[#0B1F3A]">
                    {displayAvg}
                  </span>
                  <span className="text-xs text-slate-500 font-medium">/ 5.00</span>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border ${standingInfo.badgeClass}`}
                  >
                    {standingInfo.label}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Aprueba ≥ {card.passingGrade.toFixed(1)}
                  </span>
                </div>
              </div>

              {/* Grades Count & Evaluated Weight */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Actividades calificadas
                  </span>
                  <BookOpen className="w-4 h-4 text-[#0B1F3A]" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold tabular-nums text-[#0B1F3A]">
                    {card.grades.length}
                  </span>
                  <span className="text-xs text-slate-500 font-medium">
                    {card.grades.length === 1 ? 'nota registrada' : 'notas registradas'}
                  </span>
                </div>
                <p className="mt-2.5 text-xs text-slate-600">
                  {card.evaluatedWeight > 0
                    ? `Peso evaluado acumulado: ${card.evaluatedWeight}%`
                    : 'Promedio calculado en escala de 0.0 a 5.0'}
                </p>
              </div>

              {/* Attendance Summary */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Asistencia a clases
                  </span>
                  <UserCheck className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold tabular-nums text-[#0B1F3A]">
                    {attendancePct}
                  </span>
                  <span className="text-xs text-slate-500 font-medium">
                    ({card.attendanceSummary.total} registros)
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
                  <span>Presente: <strong>{card.attendanceSummary.present}</strong></span>
                  <span className={card.attendanceSummary.absent > 0 ? 'text-red-700' : ''}>
                    Fallas: <strong>{card.attendanceSummary.absent}</strong>
                  </span>
                  <span>Tardanzas: <strong>{card.attendanceSummary.late}</strong></span>
                  {card.attendanceSummary.excused > 0 && (
                    <span>Excusas: <strong>{card.attendanceSummary.excused}</strong></span>
                  )}
                </div>
              </div>
            </section>

            {/* Period Averages Breakdown */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0B1F3A] uppercase tracking-wide">
                  Resumen por período académico
                </h2>
                <span className="text-xs text-slate-500 print:hidden">
                  Toca un período para filtrar las notas
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {ACADEMIC_PERIODS.map((p) => {
                  const raw = card.periodAverages[p.id];
                  const hasVal = typeof raw === 'number' && raw >= 0;
                  const isSelected = periodFilter === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setPeriodFilter((prev) => (prev === p.id ? 'ALL' : p.id))
                      }
                      className={`text-left rounded-xl border p-3.5 transition cursor-pointer ${
                        isSelected
                          ? 'border-[#1D63FF] bg-blue-50/70 ring-2 ring-[#1D63FF]/15'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-500">{p.label}</p>
                      <p
                        className={`text-xl font-extrabold tabular-nums mt-1 ${
                          !hasVal
                            ? 'text-slate-400'
                            : raw < card.passingGrade
                            ? 'text-red-700'
                            : raw >= 4.5
                            ? 'text-emerald-700'
                            : 'text-[#0B1F3A]'
                        }`}
                      >
                        {hasVal ? raw.toFixed(2) : '—'}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Detailed Grades Table */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#0B1F3A]" />
                  <h2 className="text-base font-bold text-[#0B1F3A]">
                    Detalle de calificaciones ({filteredGrades.length})
                  </h2>
                </div>
                <div className="flex flex-wrap gap-1.5 print:hidden">
                  {(['ALL', 'P1', 'P2', 'P3', 'P4'] as PeriodFilter[]).map((pf) => (
                    <button
                      key={pf}
                      type="button"
                      onClick={() => setPeriodFilter(pf)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        periodFilter === pf
                          ? 'bg-[#0B1F3A] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {pf === 'ALL' ? 'Todos' : pf}
                    </button>
                  ))}
                </div>
              </div>

              {filteredGrades.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                  Aún no hay calificaciones registradas
                  {periodFilter !== 'ALL' ? ` en el período ${periodFilter}` : ''}.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-4">Actividad / Evaluación</th>
                        <th className="py-3 px-3">Período</th>
                        <th className="py-3 px-3">Fecha</th>
                        <th className="py-3 px-3 text-right">Peso</th>
                        <th className="py-3 px-4 text-right">Nota</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredGrades.map((g, idx) => (
                        <tr key={`${g.title}-${g.date}-${idx}`} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#0B1F3A]">{g.title}</p>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5">
                              <span className="text-[11px] font-medium text-slate-500">
                                {GRADE_CATEGORY_LABELS[g.category] || g.category}
                              </span>
                              {g.comment && (
                                <span className="text-xs text-slate-600 italic">
                                  · &ldquo;{g.comment}&rdquo;
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs font-semibold text-slate-600">
                            {g.period}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                            {g.date || '—'}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-600 text-right tabular-nums">
                            {g.weight > 0 ? `${g.weight}%` : '—'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span
                              className={`inline-flex items-center justify-center min-w-[52px] px-2.5 py-1 rounded-lg text-sm font-extrabold tabular-nums border ${getScoreBadgeClasses(
                                g.score,
                                card.passingGrade
                              )}`}
                            >
                              {g.score.toFixed(2)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Recent Attendance Section */}
            {card.recentAttendance.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#0B1F3A]" />
                  <h2 className="text-base font-bold text-[#0B1F3A]">
                    Registro reciente de asistencia
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  {card.recentAttendance.slice(0, 30).map((att, idx) => (
                    <div
                      key={`${att.date}-${idx}`}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold ${getAttendanceChipClasses(
                        att.status
                      )}`}
                    >
                      <span className="tabular-nums">{att.date}</span>
                      <span className="opacity-60">·</span>
                      <span>
                        {ATTENDANCE_STATUS_LABELS[att.status]?.split(' ')[0] || att.status}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Pedagogical Observations Section */}
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <MessageSquareText className="w-4 h-4 text-[#0B1F3A]" />
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  Observaciones del docente ({card.observations.length})
                </h2>
              </div>
              {card.observations.length === 0 ? (
                <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4">
                  Sin observaciones pedagógicas registradas por el momento.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {card.observations.map((obs, idx) => (
                    <div
                      key={`${obs.date}-${idx}`}
                      className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${getObservationBadgeClasses(
                            obs.type
                          )}`}
                        >
                          {OBSERVATION_TYPE_LABELS[obs.type] || obs.type}
                        </span>
                        <span className="text-xs text-slate-500 tabular-nums">{obs.date}</span>
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {obs.text}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Confidentiality & Timestamp Footer */}
          <footer className="bg-slate-50 border-t border-slate-200 px-6 py-4 sm:px-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500">
            <div className="flex items-start sm:items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                Informe individual y confidencial · Solo visible para este estudiante, su acudiente
                o la institución. No expone datos de otros estudiantes.
              </span>
            </div>
            <div className="flex items-center gap-1.5 whitespace-nowrap text-slate-500">
              <Clock className="w-3.5 h-3.5" />
              <span>Actualizado: {formatUpdatedAt(card)}</span>
            </div>
          </footer>
        </article>
      </div>
    </div>
  );
};
