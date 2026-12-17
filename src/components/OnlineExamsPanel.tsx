import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Unlock,
  UserCheck,
  Users,
} from 'lucide-react';
import { incrementUserUsageAndLog } from '../services/firestoreService';
import {
  buildOnlineExamUrl,
  buildOnlineExamWhatsAppUrl,
  deleteOnlineSubmission,
  listTeacherOnlineExams,
  listTeacherOnlineSubmissions,
  markSubmissionGraded,
  markSubmissionSyncedToStudent,
  publishOrSyncOnlineExam,
  setOnlineExamActive,
  tryGradeObjectiveOnlyLocally,
} from '../services/onlineExamService';
import {
  apiGradeWithAi,
  logQrAuditEvent,
  saveGradingRecord,
  type GradingSessionState,
} from '../services/qrSecurityService';
import { generateLocalEntryId } from '../services/studentAnalytics';
import { updateStudentGrades } from '../services/studentFirestoreService';
import { ensureAndSyncStudentReportCard } from '../services/studentReportCardService';
import type {
  AcademicPeriod,
  EducationalMaterial,
  EvaluationContent,
  GradingRecord,
  OnlineExam,
  OnlineExamSubmission,
  StudentCourse,
  StudentGradeEntry,
  StudentRecord,
  UserProfile,
} from '../types';

interface OnlineExamsPanelProps {
  profile: UserProfile;
  evaluations: EducationalMaterial[];
  gradingSession: GradingSessionState;
  teacherCourses: StudentCourse[];
  teacherStudents: StudentRecord[];
  onStudentsUpdated: (updater: (prev: StudentRecord[]) => StudentRecord[]) => void;
  onGradingRecordSaved: (record: GradingRecord) => void;
  onProfileRefresh: () => Promise<void>;
  onSessionExpired: () => void;
  onNavigateToCreateEval: () => void;
  onOpenGradingRecord?: (recordId: string) => void;
}

function getGradeBadgeMeta(gradeScale5: number): { label: string; classes: string } {
  if (gradeScale5 >= 4.5) {
    return {
      label: 'Superior',
      classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (gradeScale5 >= 4.0) {
    return {
      label: 'Alto',
      classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (gradeScale5 >= 3.0) {
    return {
      label: 'Básico · Aprobó',
      classes: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    label: 'Bajo · No aprobó',
    classes: 'bg-red-50 text-red-700 border-red-200',
  };
}

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchStudentByName(label: string, students: StudentRecord[]): StudentRecord | null {
  const target = normalizeName(label);
  if (!target || target.length < 3) return null;
  const active = students.filter((s) => s.status !== 'retirado');
  const exact = active.find((s) => normalizeName(s.fullName) === target);
  if (exact) return exact;
  const partial = active.find((s) => {
    const n = normalizeName(s.fullName);
    return n.includes(target) || target.includes(n);
  });
  if (partial) return partial;
  const tokens = target.split(' ').filter((t) => t.length >= 3);
  if (tokens.length === 0) return null;
  let best: StudentRecord | null = null;
  let bestScore = 0;
  for (const s of active) {
    const sTokens = new Set(normalizeName(s.fullName).split(' '));
    const hits = tokens.filter((t) => sTokens.has(t)).length;
    if (hits > bestScore && hits >= Math.min(2, tokens.length)) {
      bestScore = hits;
      best = s;
    }
  }
  return best;
}

export const OnlineExamsPanel: React.FC<OnlineExamsPanelProps> = ({
  profile,
  evaluations,
  gradingSession,
  teacherCourses,
  teacherStudents,
  onStudentsUpdated,
  onGradingRecordSaved,
  onProfileRefresh,
  onSessionExpired,
  onNavigateToCreateEval,
  onOpenGradingRecord,
}) => {
  const [onlineExams, setOnlineExams] = useState<OnlineExam[]>([]);
  const [submissions, setSubmissions] = useState<OnlineExamSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyEvalId, setBusyEvalId] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [filterEvalId, setFilterEvalId] = useState<string>('all');

  const [gradingSubmissionId, setGradingSubmissionId] = useState<string | null>(null);
  const [batchGrading, setBatchGrading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Inline 1-click gradebook sync state per submission
  const [syncTargetBySub, setSyncTargetBySub] = useState<Record<string, string>>({});
  const [syncPeriod, setSyncPeriod] = useState<AcademicPeriod>('P1');
  const [syncWeight, setSyncWeight] = useState<number>(20);
  const [syncingSubId, setSyncingSubId] = useState<string | null>(null);

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadOnlineData = useCallback(async () => {
    setLoading(true);
    try {
      const [examsList, subsList] = await Promise.all([
        listTeacherOnlineExams(profile.uid),
        listTeacherOnlineSubmissions(profile.uid),
      ]);
      setOnlineExams(examsList);
      setSubmissions(subsList);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudieron cargar los exámenes en línea.',
      });
    } finally {
      setLoading(false);
    }
  }, [profile.uid]);

  useEffect(() => {
    void loadOnlineData();
  }, [loadOnlineData]);

  // Pre-populate auto-matched student dropdowns when submissions or roster change
  useEffect(() => {
    if (teacherStudents.length === 0 || submissions.length === 0) return;
    setSyncTargetBySub((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const sub of submissions) {
        if (sub.syncedToStudentId) {
          if (next[sub.id] !== sub.syncedToStudentId) {
            next[sub.id] = sub.syncedToStudentId;
            changed = true;
          }
          continue;
        }
        if (!next[sub.id]) {
          const matched = matchStudentByName(sub.studentName, teacherStudents);
          if (matched) {
            next[sub.id] = matched.id;
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [submissions, teacherStudents]);

  const examByEvalId = useMemo(() => {
    const map = new Map<string, OnlineExam>();
    for (const ex of onlineExams) {
      if (!map.has(ex.evaluationId)) {
        map.set(ex.evaluationId, ex);
      }
    }
    return map;
  }, [onlineExams]);

  const evalById = useMemo(() => {
    const map = new Map<string, EducationalMaterial>();
    for (const ev of evaluations) {
      map.set(ev.id, ev);
    }
    return map;
  }, [evaluations]);

  const filteredSubmissions = useMemo(() => {
    if (filterEvalId === 'all') return submissions;
    return submissions.filter((s) => s.evaluationId === filterEvalId);
  }, [submissions, filterEvalId]);

  const pendingFiltered = useMemo(
    () => filteredSubmissions.filter((s) => s.status === 'pending'),
    [filteredSubmissions]
  );

  const handlePublishOrSync = async (evaluation: EducationalMaterial) => {
    setNotice(null);
    setBusyEvalId(evaluation.id);
    try {
      const existing = examByEvalId.get(evaluation.id) || null;
      const saved = await publishOrSyncOnlineExam({
        evaluation,
        teacherName: profile.displayName || 'Docente',
        institution: profile.institution || '',
        existingExam: existing,
        active: true,
      });
      setOnlineExams((prev) => {
        const others = prev.filter((e) => e.shareToken !== saved.shareToken);
        return [saved, ...others];
      });
      setNotice({
        type: 'success',
        text: existing
          ? `Enlace actualizado para "${evaluation.title}". Ya está listo y abierto para tus estudiantes.`
          : `¡Enlace en línea activado para "${evaluation.title}"! Ya puedes enviarlo por WhatsApp (sin mostrar respuestas correctas).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo activar el enlace en línea.',
      });
    } finally {
      setBusyEvalId(null);
    }
  };

  const handleToggleExamActive = async (exam: OnlineExam) => {
    setNotice(null);
    setBusyEvalId(exam.evaluationId);
    try {
      const nextActive = !exam.active;
      await setOnlineExamActive(exam.shareToken, nextActive);
      setOnlineExams((prev) =>
        prev.map((e) => (e.shareToken === exam.shareToken ? { ...e, active: nextActive } : e))
      );
      setNotice({
        type: 'success',
        text: nextActive
          ? `Examen "${exam.title}" reabierto: los estudiantes pueden enviar respuestas nuevamente.`
          : `Examen "${exam.title}" cerrado: ya no se aceptarán nuevas entregas desde el enlace.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo cambiar el estado del enlace.',
      });
    } finally {
      setBusyEvalId(null);
    }
  };

  const handleCopyLink = async (shareToken: string) => {
    try {
      await navigator.clipboard.writeText(buildOnlineExamUrl(shareToken));
      setCopiedToken(shareToken);
      setTimeout(() => setCopiedToken((curr) => (curr === shareToken ? null : curr)), 2200);
    } catch {
      setNotice({
        type: 'error',
        text: 'No se pudo copiar automáticamente. Usa el botón de WhatsApp o selecciona el enlace.',
      });
    }
  };

  const gradeSingleSubmission = async (sub: OnlineExamSubmission): Promise<boolean> => {
    const evaluation = evalById.get(sub.evaluationId);
    if (!evaluation) {
      setNotice({
        type: 'error',
        text: `La evaluación original de "${sub.studentName}" ya no existe en tu biblioteca.`,
      });
      return false;
    }
    const content = evaluation.content as EvaluationContent;
    const localGrade = tryGradeObjectiveOnlyLocally(content, sub.responses);

    let gradeResult = localGrade;
    let usedAi = false;

    if (!gradeResult) {
      gradeResult = await apiGradeWithAi(gradingSession.token, {
        evaluationTitle: evaluation.title,
        subject: evaluation.subject,
        level: evaluation.level,
        evaluationContent: content,
        studentLabel: sub.studentName,
        studentResponses: sub.responses,
      });
      usedAi = true;
      await incrementUserUsageAndLog(profile, 'evaluacion', evaluation.subject, evaluation.level);
      await onProfileRefresh();
    }

    const savedRecord = await saveGradingRecord(profile.uid, {
      evaluationId: evaluation.id,
      qrToken: sub.shareToken,
      evaluationTitle: evaluation.title,
      subject: evaluation.subject,
      studentLabel: sub.studentCode ? `${sub.studentName} (${sub.studentCode})` : sub.studentName,
      gradeResult,
    });

    await markSubmissionGraded(sub.id, {
      gradingRecordId: savedRecord.id,
      scoreEarned: savedRecord.scoreEarned,
      totalPoints: savedRecord.totalPoints,
      percentage: savedRecord.percentage,
      gradeScale5: savedRecord.gradeScale5,
    });

    await logQrAuditEvent(
      profile.uid,
      'grading_completed',
      'info',
      sub.shareToken,
      `Examen en línea calificado (${usedAi ? 'IA + clave oficial' : 'automático 0 créditos'}) para "${sub.studentName}": ${savedRecord.gradeScale5.toFixed(1)}/5.0.`
    ).catch(() => {});

    onGradingRecordSaved(savedRecord);
    setSubmissions((prev) =>
      prev.map((item) =>
        item.id === sub.id
          ? {
              ...item,
              status: 'graded',
              gradingRecordId: savedRecord.id,
              scoreEarned: savedRecord.scoreEarned,
              totalPoints: savedRecord.totalPoints,
              percentage: savedRecord.percentage,
              gradeScale5: savedRecord.gradeScale5,
            }
          : item
      )
    );
    return true;
  };

  const handleGradeOne = async (sub: OnlineExamSubmission) => {
    setNotice(null);
    setGradingSubmissionId(sub.id);
    try {
      const ok = await gradeSingleSubmission(sub);
      if (ok) {
        setNotice({
          type: 'success',
          text: `¡Listo! Entrega de "${sub.studentName}" calificada automáticamente y guardada en Calificaciones.`,
        });
      }
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'PIN_REQUIRED' || code === 'PIN_SESSION_INVALID') {
        onSessionExpired();
      }
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo calificar esta entrega.',
      });
    } finally {
      setGradingSubmissionId(null);
    }
  };

  const handleGradeAllPending = async () => {
    if (pendingFiltered.length === 0) return;
    setNotice(null);
    setBatchGrading(true);
    let gradedCount = 0;
    try {
      for (const sub of pendingFiltered) {
        setGradingSubmissionId(sub.id);
        const ok = await gradeSingleSubmission(sub);
        if (ok) gradedCount += 1;
      }
      setNotice({
        type: 'success',
        text: `¡Excelente! Se calificaron automáticamente ${gradedCount} entrega(s) en línea y quedaron guardadas en tu historial.`,
      });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'PIN_REQUIRED' || code === 'PIN_SESSION_INVALID') {
        onSessionExpired();
      }
      setNotice({
        type: 'error',
        text:
          gradedCount > 0
            ? `Se calificaron ${gradedCount} entrega(s), pero ocurrió un error en la siguiente: ${
                err instanceof Error ? err.message : 'Error de calificación'
              }`
            : err instanceof Error
              ? err.message
              : 'No se pudieron calificar las entregas pendientes.',
      });
    } finally {
      setGradingSubmissionId(null);
      setBatchGrading(false);
    }
  };

  const handleSyncToGradebook = async (sub: OnlineExamSubmission) => {
    const targetStudentId = syncTargetBySub[sub.id];
    const targetStudent = teacherStudents.find((s) => s.id === targetStudentId);
    if (!targetStudent) {
      setNotice({
        type: 'error',
        text: 'Selecciona primero el estudiante correspondiente en tu lista de Mis Estudiantes y Notas.',
      });
      return;
    }

    const evaluation = evalById.get(sub.evaluationId);
    const targetCourse = teacherCourses.find((c) => c.id === targetStudent.courseId);

    setSyncingSubId(sub.id);
    setNotice(null);
    try {
      const existingGrades = [...(targetStudent.grades || [])];
      const sourceRef = sub.gradingRecordId || sub.id;
      const existingIdx = existingGrades.findIndex(
        (g) => g.sourceQrRecordId && g.sourceQrRecordId === sourceRef
      );

      const cleanWeight = Math.max(0, Math.min(100, Number(syncWeight) || 0));
      const newEntry: StudentGradeEntry = {
        id: existingIdx >= 0 ? existingGrades[existingIdx].id : generateLocalEntryId('grd'),
        title: (evaluation?.title || 'Evaluación en línea').slice(0, 120),
        category: 'evaluacion',
        period: syncPeriod,
        score: Math.round(Math.max(0, Math.min(5, sub.gradeScale5)) * 100) / 100,
        weight: cleanWeight,
        date: new Date().toISOString().slice(0, 10),
        comment: `Evaluación en línea (${sub.percentage}% · ${sub.scoreEarned}/${sub.totalPoints} pts)`,
        sourceQrRecordId: sourceRef,
      };

      if (existingIdx >= 0) {
        existingGrades[existingIdx] = newEntry;
      } else {
        existingGrades.unshift(newEntry);
      }

      const savedGrades = await updateStudentGrades(targetStudent.id, existingGrades);
      const updatedStudent: StudentRecord = { ...targetStudent, grades: savedGrades };
      onStudentsUpdated((prev) =>
        prev.map((s) => (s.id === targetStudent.id ? updatedStudent : s))
      );

      if (targetCourse) {
        await ensureAndSyncStudentReportCard({
          student: updatedStudent,
          course: targetCourse,
          teacherName: profile.displayName || 'Docente',
          institution: profile.institution || '',
        }).catch(() => {});
      }

      await markSubmissionSyncedToStudent(sub.id, targetStudent.id);
      setSubmissions((prev) =>
        prev.map((item) =>
          item.id === sub.id ? { ...item, syncedToStudentId: targetStudent.id } : item
        )
      );
      setNotice({
        type: 'success',
        text: `Nota ${sub.gradeScale5.toFixed(1)}/5.0 enviada a "${targetStudent.fullName}" en Mis Estudiantes y Notas (${syncPeriod}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo enviar la nota al cuaderno de notas.',
      });
    } finally {
      setSyncingSubId(null);
    }
  };

  const handleDeleteSubmission = async (subId: string) => {
    setDeletingId(subId);
    try {
      await deleteOnlineSubmission(subId);
      setSubmissions((prev) => prev.filter((s) => s.id !== subId));
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la entrega.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const activeStudents = useMemo(
    () => teacherStudents.filter((s) => s.status !== 'retirado'),
    [teacherStudents]
  );

  return (
    <div className="space-y-6">
      {/* Intro Banner */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm font-bold text-emerald-950 flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-700" />
            Sin imprimir hojas: envía el examen por WhatsApp y califica en automático
          </p>
          <p className="text-xs text-emerald-800 leading-relaxed">
            Activa un enlace seguro para cualquiera de tus evaluaciones. Tus estudiantes abren el enlace en su celular o
            computador (sin crear cuenta y sin ver las respuestas correctas), responden y sus entregas llegan aquí listas
            para calificarse con un solo toque.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOnlineData()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-emerald-200 hover:bg-emerald-100/60 text-xs font-semibold text-emerald-900 shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar entregas
        </button>
      </div>

      {notice && (
        <div
          className={`p-4 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* SECTION 1: PUBLISH & SHARE BY WHATSAPP */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#1D63FF]" />
              1. Enlaces de examen en línea para WhatsApp
            </h2>
            <p className="text-xs text-slate-500">
              Cada enlace omite automáticamente las respuestas correctas y puedes cerrarlo cuando termine la clase.
            </p>
          </div>
        </div>

        {evaluations.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-3">
            <p className="text-sm font-semibold text-[#0B1F3A]">
              Aún no tienes evaluaciones creadas en Mi Biblioteca
            </p>
            <p className="text-xs text-slate-500">
              Crea una evaluación primero y luego podrás enviarla por WhatsApp o imprimirla con QR.
            </p>
            <button
              type="button"
              onClick={onNavigateToCreateEval}
              className="px-4 py-2 rounded-xl bg-[#1D63FF] hover:bg-[#1550D6] text-white text-xs font-semibold cursor-pointer"
            >
              Crear mi primera evaluación
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {evaluations.map((ev) => {
              const exam = examByEvalId.get(ev.id);
              const evalSubs = submissions.filter((s) => s.evaluationId === ev.id);
              const pendingCount = evalSubs.filter((s) => s.status === 'pending').length;
              const isBusy = busyEvalId === ev.id;
              const content = ev.content as EvaluationContent;
              const hasOpenQs = (content.openQuestions?.length || 0) > 0;

              return (
                <div
                  key={ev.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-[#0B1F3A]">{ev.title}</h3>
                        {exam && (
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                              exam.active
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-200/80 text-slate-700 border-slate-300'
                            }`}
                          >
                            {exam.active ? 'Abierto' : 'Cerrado'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {ev.subject} · {ev.level} ·{' '}
                        {hasOpenQs
                          ? 'Calificación automática con IA'
                          : 'Calificación instantánea (0 créditos IA)'}
                      </p>
                      {exam && (
                        <p className="text-[11px] font-semibold text-slate-600">
                          {evalSubs.length} respuesta(s) recibida(s)
                          {pendingCount > 0 ? ` · ${pendingCount} pendiente(s) por calificar` : ''}
                        </p>
                      )}
                    </div>

                    {!exam ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePublishOrSync(ev)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1D63FF] hover:bg-[#1550D6] disabled:opacity-60 text-white text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Globe className="w-3.5 h-3.5" />
                        )}
                        Activar enlace en línea
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <a
                          href={buildOnlineExamWhatsAppUrl(exam)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-bold shadow-xs"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Enviar por WhatsApp
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleCopyLink(exam.shareToken)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-[#0B1F3A] cursor-pointer"
                        >
                          {copiedToken === exam.shareToken ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copiar enlace
                            </>
                          )}
                        </button>
                        <a
                          href={buildOnlineExamUrl(exam.shareToken)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Ver como estudiante
                        </a>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleExamActive(exam)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                            exam.active
                              ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : exam.active ? (
                            <Lock className="w-3.5 h-3.5" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5" />
                          )}
                          {exam.active ? 'Cerrar entregas' : 'Reabrir'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePublishOrSync(ev)}
                          title="Sincronizar cambios si editaste esta evaluación"
                          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-600 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2: RECEIVED STUDENT SUBMISSIONS & AUTO-GRADING */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#1D63FF]" />
              2. Respuestas recibidas de tus estudiantes ({filteredSubmissions.length})
            </h2>
            <p className="text-xs text-slate-500">
              Califica cada entrega con un clic o todas juntas; luego envía las notas a Mis Estudiantes y Notas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterEvalId}
              onChange={(e) => setFilterEvalId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A]"
            >
              <option value="all">Todas las evaluaciones ({submissions.length})</option>
              {evaluations.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>

            {pendingFiltered.length > 0 && (
              <button
                type="button"
                disabled={batchGrading || gradingSubmissionId !== null}
                onClick={() => void handleGradeAllPending()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#132f57] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
              >
                {batchGrading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#06B6D4]" />
                    Calificando...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-[#06B6D4]" />
                    Calificar todos los pendientes ({pendingFiltered.length})
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Period & weight defaults for 1-click gradebook sync */}
        {activeStudents.length > 0 && filteredSubmissions.some((s) => s.status === 'graded') && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-[#0B1F3A] flex items-center gap-1.5">
              <ClipboardCheck className="w-3.5 h-3.5 text-[#1D63FF]" />
              Ajuste para enviar a Mis Estudiantes y Notas:
            </span>
            <label className="inline-flex items-center gap-1.5 text-slate-600">
              Periodo:
              <select
                value={syncPeriod}
                onChange={(e) => setSyncPeriod(e.target.value as AcademicPeriod)}
                className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-semibold text-[#0B1F3A]"
              >
                <option value="P1">Periodo 1</option>
                <option value="P2">Periodo 2</option>
                <option value="P3">Periodo 3</option>
                <option value="P4">Periodo 4</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-600">
              Peso %:
              <input
                type="number"
                min={0}
                max={100}
                value={syncWeight}
                onChange={(e) => setSyncWeight(Number(e.target.value) || 0)}
                className="w-16 px-2 py-1 rounded-lg border border-slate-300 bg-white font-semibold text-[#0B1F3A]"
              />
            </label>
          </div>
        )}

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#1D63FF]" />
            Cargando respuestas de estudiantes...
          </div>
        ) : filteredSubmissions.length === 0 ? (
          <div className="p-8 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-2">
            <Send className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-[#0B1F3A]">
              Todavía no han llegado respuestas en línea
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Activa arriba el enlace de una evaluación y compártelo por WhatsApp. Cuando tus estudiantes respondan y
              pulsen «Enviar», aparecerán aquí automáticamente.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredSubmissions.map((sub) => {
              const ev = evalById.get(sub.evaluationId);
              const isGradingThis = gradingSubmissionId === sub.id;
              const isSyncingThis = syncingSubId === sub.id;
              const answeredTotal =
                Object.keys(sub.responses?.multipleChoice || {}).length +
                Object.keys(sub.responses?.trueFalse || {}).length +
                Object.keys(sub.responses?.openQuestions || {}).length;
              const submittedLabel = sub.submittedAt?.toDate
                ? sub.submittedAt.toDate().toLocaleString('es-CO', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Reciente';

              return (
                <div
                  key={sub.id}
                  className="p-4 rounded-xl border border-slate-200 bg-white space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0B1F3A]">{sub.studentName}</span>
                        {sub.studentCode && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                            {sub.studentCode}
                          </span>
                        )}
                        {sub.status === 'graded' ? (() => {
                          const badge = getGradeBadgeMeta(sub.gradeScale5);
                          return (
                            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${badge.classes}`}>
                              Nota: {sub.gradeScale5.toFixed(1)} / 5.0 ({sub.percentage}%) · {badge.label}
                            </span>
                          );
                        })() : (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                            Pendiente de calificar
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {ev?.title || 'Evaluación'} · {answeredTotal} respuesta(s) · Enviado: {submittedLabel}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {sub.status === 'pending' ? (
                        <button
                          type="button"
                          disabled={isGradingThis || batchGrading}
                          onClick={() => void handleGradeOne(sub)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1D63FF] hover:bg-[#1550D6] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                        >
                          {isGradingThis ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Calificando...
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              Calificar automáticamente
                            </>
                          )}
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          {sub.gradingRecordId && onOpenGradingRecord ? (
                            <button
                              type="button"
                              onClick={() => onOpenGradingRecord(sub.gradingRecordId)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0B1F3A] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#1D63FF]" />
                              Ver detalle
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-4 h-4" />
                              Guardado en Calificaciones
                            </span>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={deletingId === sub.id}
                        onClick={() => void handleDeleteSubmission(sub.id)}
                        title="Eliminar esta entrega"
                        className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        {deletingId === sub.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* 1-click Send Grade to "Mis Estudiantes y Notas" once graded */}
                  {sub.status === 'graded' && activeStudents.length > 0 && (
                    <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2">
                      <select
                        value={syncTargetBySub[sub.id] || ''}
                        onChange={(e) =>
                          setSyncTargetBySub((prev) => ({ ...prev, [sub.id]: e.target.value }))
                        }
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs text-[#0B1F3A]"
                      >
                        <option value="">Seleccionar estudiante en Mis Estudiantes y Notas...</option>
                        {activeStudents.map((st) => {
                          const course = teacherCourses.find((c) => c.id === st.courseId);
                          return (
                            <option key={st.id} value={st.id}>
                              {st.fullName}
                              {course ? ` — ${course.name}` : ''}
                            </option>
                          );
                        })}
                      </select>
                      <button
                        type="button"
                        disabled={isSyncingThis || !syncTargetBySub[sub.id]}
                        onClick={() => void handleSyncToGradebook(sub)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 cursor-pointer ${
                          sub.syncedToStudentId
                            ? 'bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-[#0B1F3A] text-white hover:bg-[#132f57] disabled:opacity-50'
                        }`}
                      >
                        {isSyncingThis ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <UserCheck className="w-3.5 h-3.5" />
                        )}
                        {sub.syncedToStudentId ? 'Actualizar en notas' : 'Enviar a notas'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
