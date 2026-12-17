import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  Loader2,
  Lock,
  Send,
  ShieldCheck,
  User,
} from 'lucide-react';
import { AulaListaLogo } from './AulaListaLogo';
import {
  fetchPublicOnlineExam,
  submitOnlineExamResponses,
} from '../services/onlineExamService';
import type { OnlineExam, OnlineExamResponses } from '../types';

interface PublicOnlineExamViewProps {
  shareToken: string;
  isSignedInTeacher?: boolean;
  onGoHome: () => void;
}

const SUBMITTED_STORAGE_PREFIX = 'aulalista_exam_sent_v1_';

interface SavedReceipt {
  studentName: string;
  submittedAtIso: string;
  answeredCount: number;
  totalQuestions: number;
}

function readLocalReceipt(shareToken: string): SavedReceipt | null {
  try {
    const raw = localStorage.getItem(`${SUBMITTED_STORAGE_PREFIX}${shareToken}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedReceipt;
    return parsed && typeof parsed.studentName === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalReceipt(shareToken: string, receipt: SavedReceipt): void {
  try {
    localStorage.setItem(`${SUBMITTED_STORAGE_PREFIX}${shareToken}`, JSON.stringify(receipt));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function clearLocalReceipt(shareToken: string): void {
  try {
    localStorage.removeItem(`${SUBMITTED_STORAGE_PREFIX}${shareToken}`);
  } catch {
    // Ignore
  }
}

export const PublicOnlineExamView: React.FC<PublicOnlineExamViewProps> = ({
  shareToken,
  isSignedInTeacher = false,
  onGoHome,
}) => {
  const [loading, setLoading] = useState(true);
  const [examStatus, setExamStatus] = useState<'ok' | 'invalid' | 'closed'>('ok');
  const [exam, setExam] = useState<OnlineExam | null>(null);

  const [studentName, setStudentName] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [mcAnswers, setMcAnswers] = useState<Record<string, string>>({});
  const [tfAnswers, setTfAnswers] = useState<Record<string, string>>({});
  const [openAnswers, setOpenAnswers] = useState<Record<string, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmIncomplete, setConfirmIncomplete] = useState(false);
  const [receipt, setReceipt] = useState<SavedReceipt | null>(() => readLocalReceipt(shareToken));

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setReceipt(readLocalReceipt(shareToken));
    fetchPublicOnlineExam(shareToken).then((res) => {
      if (cancelled) return;
      setExamStatus(res.status);
      setExam(res.status === 'ok' ? res.exam : null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [shareToken]);

  const totalQuestions = useMemo(() => {
    if (!exam) return 0;
    return (
      (exam.multipleChoice?.length || 0) +
      (exam.trueFalse?.length || 0) +
      (exam.openQuestions?.length || 0)
    );
  }, [exam]);

  const answeredCount = useMemo(() => {
    if (!exam) return 0;
    let count = 0;
    for (const q of exam.multipleChoice || []) {
      if (mcAnswers[String(q.number)]?.trim()) count += 1;
    }
    for (const q of exam.trueFalse || []) {
      if (tfAnswers[String(q.number)]?.trim()) count += 1;
    }
    for (const q of exam.openQuestions || []) {
      if (openAnswers[String(q.number)]?.trim()) count += 1;
    }
    return count;
  }, [exam, mcAnswers, tfAnswers, openAnswers]);

  const progressPct = totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exam) return;
    setSubmitError(null);

    const cleanName = studentName.trim();
    if (cleanName.length < 2) {
      setSubmitError('Por favor escribe tu nombre y apellido antes de enviar el examen.');
      return;
    }

    if (answeredCount < totalQuestions && !confirmIncomplete) {
      setConfirmIncomplete(true);
      return;
    }

    setSubmitting(true);
    try {
      const responses: OnlineExamResponses = {
        multipleChoice: mcAnswers,
        trueFalse: tfAnswers,
        openQuestions: openAnswers,
      };
      await submitOnlineExamResponses({
        exam,
        studentName: cleanName,
        studentCode: studentCode.trim(),
        responses,
      });

      const savedReceipt: SavedReceipt = {
        studentName: cleanName,
        submittedAtIso: new Date().toISOString(),
        answeredCount,
        totalQuestions,
      };
      writeLocalReceipt(shareToken, savedReceipt);
      setReceipt(savedReceipt);
      setConfirmIncomplete(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'No se pudieron enviar tus respuestas. Intenta nuevamente.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetForAnotherStudent = () => {
    clearLocalReceipt(shareToken);
    setReceipt(null);
    setStudentName('');
    setStudentCode('');
    setMcAnswers({});
    setTfAnswers({});
    setOpenAnswers({});
    setSubmitError(null);
    setConfirmIncomplete(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 gap-4">
        <AulaListaLogo variant="dark" size="md" />
        <div className="flex items-center gap-2.5 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-[#1D63FF]" />
          <span>Cargando evaluación en línea...</span>
        </div>
      </div>
    );
  }

  if (examStatus !== 'ok' || !exam) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-5">
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-7 text-center space-y-5">
          <div className="flex justify-center">
            <AulaListaLogo variant="dark" size="sm" />
          </div>
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-[#0B1F3A]">
              {examStatus === 'invalid' ? 'Enlace de evaluación no válido' : 'Evaluación cerrada o no disponible'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {examStatus === 'invalid'
                ? 'Verifica que hayas abierto el enlace completo que te compartió tu profesor por WhatsApp.'
                : 'Esta evaluación ya no está recibiendo respuestas o fue cerrada por tu profesor. Consulta con tu docente si necesitas acceso.'}
            </p>
          </div>
          {isSignedInTeacher && (
            <button
              type="button"
              onClick={onGoHome}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#132f57] cursor-pointer"
            >
              Volver a mi espacio docente
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-14">
      {/* Top Brand Bar */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <AulaListaLogo variant="dark" size="sm" />
          <div className="flex items-center gap-2">
            {!receipt && totalQuestions > 0 && (
              <div className="text-right">
                <p className="text-[11px] font-semibold text-slate-500">
                  {answeredCount} / {totalQuestions} respondidas
                </p>
                <div className="w-24 sm:w-32 h-1.5 bg-slate-200 rounded-full overflow-hidden mt-1">
                  <div
                    className="h-full bg-[#1D63FF] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}
            {isSignedInTeacher && (
              <button
                type="button"
                onClick={onGoHome}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0B1F3A] cursor-pointer"
              >
                Volver
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        {/* Exam Header Banner */}
        <div className="bg-[#0B1F3A] text-white rounded-2xl p-5 sm:p-6 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#7DD3FC] font-semibold">
            <GraduationCap className="w-4 h-4" />
            <span>Evaluación en línea</span>
            {exam.institution && (
              <>
                <span className="opacity-50">·</span>
                <span>{exam.institution}</span>
              </>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold leading-snug">{exam.title}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm text-blue-100">
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[#06B6D4]" />
              {exam.subject} · {exam.level}
            </span>
            {exam.teacherName && (
              <span className="inline-flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#06B6D4]" />
                Docente: {exam.teacherName}
              </span>
            )}
            {exam.estimatedDuration && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#06B6D4]" />
                {exam.estimatedDuration}
              </span>
            )}
          </div>
          {exam.instructions && (
            <div className="mt-2 p-3.5 rounded-xl bg-white/10 border border-white/15 text-xs sm:text-sm text-blue-50 leading-relaxed">
              <span className="font-semibold text-white">Instrucciones: </span>
              {exam.instructions}
            </div>
          )}
        </div>

        {/* Receipt View After Submitting */}
        {receipt ? (
          <div className="bg-white rounded-2xl border border-emerald-200 p-6 sm:p-8 text-center space-y-5 shadow-xs">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl font-bold text-[#0B1F3A]">¡Respuestas enviadas con éxito!</h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                Tus respuestas quedaron registradas correctamente para{' '}
                <strong className="text-[#0B1F3A]">{receipt.studentName}</strong> ({receipt.answeredCount} de{' '}
                {receipt.totalQuestions} preguntas respondidas). Tu profesor ya recibió tu entrega en{' '}
                <strong>AULALISTA</strong> para su calificación.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>
                Enviado el{' '}
                {new Date(receipt.submittedAtIso).toLocaleString('es-CO', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={handleResetForAnotherStudent}
                className="text-xs font-semibold text-slate-500 hover:text-[#1D63FF] underline cursor-pointer"
              >
                ¿Otro estudiante va a responder desde este mismo dispositivo?
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Student Identification Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
              <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
                <User className="w-4 h-4 text-[#1D63FF]" />
                Tus datos antes de empezar
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nombre y apellido completo *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={studentName}
                    onChange={(e) => {
                      setStudentName(e.target.value);
                      setSubmitError(null);
                    }}
                    placeholder="Ej. María Fernanda Gómez"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D63FF]/30 focus:border-[#1D63FF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Grupo / Curso o Documento (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={studentCode}
                    onChange={(e) => setStudentCode(e.target.value)}
                    placeholder="Ej. 9°A o código"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D63FF]/30 focus:border-[#1D63FF]"
                  />
                </div>
              </div>
            </div>

            {/* Section 1: Multiple Choice */}
            {exam.multipleChoice && exam.multipleChoice.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h2 className="text-base font-bold text-[#0B1F3A]">
                    Selección múltiple
                  </h2>
                  <span className="text-xs font-semibold text-slate-500">
                    {exam.multipleChoice.length} pregunta(s)
                  </span>
                </div>

                <div className="space-y-5">
                  {exam.multipleChoice.map((q) => {
                    const selected = mcAnswers[String(q.number)] || '';
                    return (
                      <div key={`mc-${q.number}`} className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm sm:text-base font-semibold text-[#0B1F3A] leading-snug">
                            <span className="text-[#1D63FF] mr-1.5">{q.number}.</span>
                            {q.question}
                          </p>
                          <span className="shrink-0 text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                            {q.points} pts
                          </span>
                        </div>
                        <div className="space-y-2">
                          {q.options.map((opt, idx) => {
                            const isPicked = selected === opt;
                            return (
                              <button
                                key={`mc-${q.number}-${idx}`}
                                type="button"
                                onClick={() => {
                                  setMcAnswers((prev) => ({ ...prev, [String(q.number)]: opt }));
                                  setConfirmIncomplete(false);
                                }}
                                className={`w-full text-left px-4 py-3 rounded-xl border text-sm transition-all flex items-center gap-3 cursor-pointer ${
                                  isPicked
                                    ? 'bg-[#1D63FF]/10 border-[#1D63FF] text-[#0B1F3A] font-semibold'
                                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                <span
                                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                    isPicked ? 'border-[#1D63FF] bg-[#1D63FF]' : 'border-slate-300'
                                  }`}
                                >
                                  {isPicked && <span className="w-2 h-2 rounded-full bg-white" />}
                                </span>
                                <span className="leading-snug">{opt}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Section 2: True / False */}
            {exam.trueFalse && exam.trueFalse.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h2 className="text-base font-bold text-[#0B1F3A]">
                    Verdadero o Falso
                  </h2>
                  <span className="text-xs font-semibold text-slate-500">
                    {exam.trueFalse.length} afirmación(es)
                  </span>
                </div>

                <div className="space-y-4">
                  {exam.trueFalse.map((q) => {
                    const selected = tfAnswers[String(q.number)] || '';
                    return (
                      <div
                        key={`tf-${q.number}`}
                        className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm sm:text-base font-medium text-[#0B1F3A] leading-snug">
                            <span className="font-bold text-[#1D63FF] mr-1.5">{q.number}.</span>
                            {q.statement}
                          </p>
                          <span className="shrink-0 text-[11px] font-semibold text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                            {q.points} pts
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          {(['Verdadero', 'Falso'] as const).map((option) => {
                            const active = selected === option;
                            return (
                              <button
                                key={option}
                                type="button"
                                onClick={() => {
                                  setTfAnswers((prev) => ({ ...prev, [String(q.number)]: option }));
                                  setConfirmIncomplete(false);
                                }}
                                className={`py-2.5 px-3 rounded-xl border text-sm font-semibold transition-all cursor-pointer ${
                                  active
                                    ? option === 'Verdadero'
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : 'bg-rose-600 border-rose-600 text-white'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {option}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Section 3: Open Questions */}
            {exam.openQuestions && exam.openQuestions.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h2 className="text-base font-bold text-[#0B1F3A]">
                    Preguntas abiertas
                  </h2>
                  <span className="text-xs font-semibold text-slate-500">
                    {exam.openQuestions.length} pregunta(s)
                  </span>
                </div>

                <div className="space-y-5">
                  {exam.openQuestions.map((q) => (
                    <div key={`open-${q.number}`} className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <label className="text-sm sm:text-base font-semibold text-[#0B1F3A] leading-snug">
                          <span className="text-[#1D63FF] mr-1.5">{q.number}.</span>
                          {q.question}
                        </label>
                        <span className="shrink-0 text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                          {q.points} pts
                        </span>
                      </div>
                      <textarea
                        rows={Math.max(3, Math.min(6, q.responseLines || 4))}
                        maxLength={2500}
                        value={openAnswers[String(q.number)] || ''}
                        onChange={(e) => {
                          setOpenAnswers((prev) => ({ ...prev, [String(q.number)]: e.target.value }));
                          setConfirmIncomplete(false);
                        }}
                        placeholder="Escribe aquí tu respuesta con claridad..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D63FF]/30 focus:border-[#1D63FF]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {submitError && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            {confirmIncomplete && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm space-y-1">
                <p className="font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  Te faltan {totalQuestions - answeredCount} pregunta(s) por responder
                </p>
                <p className="text-xs text-amber-800">
                  Si deseas entregar así, vuelve a tocar el botón «Confirmar y enviar mis respuestas».
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 px-6 rounded-2xl bg-[#1D63FF] hover:bg-[#1550D6] disabled:opacity-60 text-white font-bold text-base shadow-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Enviando respuestas...
                </>
              ) : (
                <>
                  <Send className="w-5 h-5" />
                  {confirmIncomplete ? 'Confirmar y enviar mis respuestas' : 'Enviar mis respuestas'}
                </>
              )}
            </button>
          </form>
        )}
      </main>
    </div>
  );
};
