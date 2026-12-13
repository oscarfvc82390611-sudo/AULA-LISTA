import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Cake,
  CalendarCheck,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type {
  AcademicPeriod,
  AttendanceStatus,
  GradeCategory,
  GradingRecord,
  ObservationType,
  StudentAttendanceEntry,
  StudentCourse,
  StudentGradeEntry,
  StudentObservationEntry,
  StudentRecord,
} from '../types';
import {
  ACADEMIC_PERIODS,
  ATTENDANCE_STATUS_LABELS,
  computeStudentSummary,
  formatGrade,
  generateLocalEntryId,
  getTodayIsoDate,
  GRADE_CATEGORY_LABELS,
  OBSERVATION_TYPE_LABELS,
  STANDING_META,
  type PeriodFilter,
} from '../services/studentAnalytics';
import {
  exportStudentReportToExcel,
  exportStudentReportToPdf,
  exportStudentReportToWord,
} from '../services/studentReportExporter';
import {
  buildStudentReportUrl,
  buildWhatsAppShareUrl,
  ensureAndSyncStudentReportCard,
  isValidReportShareToken,
  regenerateStudentReportCardToken,
  renderStudentQrDataUrl,
  toggleStudentReportCardAccess,
} from '../services/studentReportCardService';

export type StudentDetailTab = 'notas' | 'asistencia' | 'observador' | 'qr';

interface StudentDetailDrawerProps {
  student: StudentRecord;
  course: StudentCourse;
  teacherName: string;
  institution: string;
  periodFilter: PeriodFilter;
  qrGradingRecords: GradingRecord[];
  saving: boolean;
  initialTab?: StudentDetailTab;
  onBack: () => void;
  onEditStudent: (student: StudentRecord) => void;
  onDeleteStudent: (student: StudentRecord) => Promise<void>;
  onSaveGrades: (studentId: string, grades: StudentGradeEntry[]) => Promise<void>;
  onSaveAttendance: (studentId: string, attendance: StudentAttendanceEntry[]) => Promise<void>;
  onSaveObservations: (studentId: string, observations: StudentObservationEntry[]) => Promise<void>;
  onStudentReportSynced: (updatedStudent: StudentRecord) => void;
}

type DetailTab = StudentDetailTab;

export const StudentDetailDrawer: React.FC<StudentDetailDrawerProps> = ({
  student,
  course,
  teacherName,
  institution,
  periodFilter,
  qrGradingRecords,
  saving,
  initialTab = 'notas',
  onBack,
  onEditStudent,
  onDeleteStudent,
  onSaveGrades,
  onSaveAttendance,
  onSaveObservations,
  onStudentReportSynced,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>(initialTab);
  const [localPeriod, setLocalPeriod] = useState<PeriodFilter>(periodFilter);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showQrImport, setShowQrImport] = useState(false);

  // Individual Student QR Report State
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrSyncing, setQrSyncing] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrCopied, setQrCopied] = useState(false);
  const [confirmRegenQr, setConfirmRegenQr] = useState(false);
  const [qrStatusMsg, setQrStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, student.id]);

  const syncAndRenderQr = useCallback(async () => {
    setQrSyncing(true);
    setQrError(null);
    try {
      const res = await ensureAndSyncStudentReportCard({
        student,
        course,
        teacherName,
        institution,
      });
      if (
        res.shareToken !== student.reportShareToken ||
        res.active !== (student.reportShareEnabled !== false)
      ) {
        onStudentReportSynced(res.updatedStudent);
      }
      const dataUrl = await renderStudentQrDataUrl(res.shareToken, 360);
      setQrDataUrl(dataUrl);
    } catch (err) {
      setQrError(
        err instanceof Error
          ? err.message
          : 'No fue posible sincronizar el código QR individual del estudiante.'
      );
    } finally {
      setQrSyncing(false);
    }
  }, [student, course, teacherName, institution, onStudentReportSynced]);

  useEffect(() => {
    if (activeTab === 'qr') {
      void syncAndRenderQr();
    }
  }, [activeTab, syncAndRenderQr]);

  const activeShareToken = isValidReportShareToken(student.reportShareToken)
    ? student.reportShareToken
    : null;
  const isQrActive = student.reportShareEnabled !== false;
  const studentReportUrl = activeShareToken ? buildStudentReportUrl(activeShareToken) : '';

  const handleCopyReportLink = async () => {
    if (!studentReportUrl) return;
    try {
      await navigator.clipboard.writeText(studentReportUrl);
      setQrCopied(true);
      setTimeout(() => setQrCopied(false), 2400);
    } catch {
      setQrError('No fue posible copiar el enlace automáticamente. Selecciónalo manualmente.');
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const safeName =
      student.fullName
        .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || 'Estudiante';
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `AULALISTA_QR_${safeName}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleToggleQrAccess = async () => {
    setQrSyncing(true);
    setQrError(null);
    setQrStatusMsg(null);
    try {
      const nextActive = !isQrActive;
      const res = await toggleStudentReportCardAccess({
        student,
        course,
        teacherName,
        institution,
        active: nextActive,
      });
      onStudentReportSynced(res.updatedStudent);
      const dataUrl = await renderStudentQrDataUrl(res.shareToken, 360);
      setQrDataUrl(dataUrl);
      setQrStatusMsg(
        nextActive
          ? 'QR activado: el acudiente, estudiante o rectoría ya puede consultar este informe individual.'
          : 'QR pausado temporalmente: nadie podrá ver este informe hasta que lo reactives.'
      );
    } catch (err) {
      setQrError(err instanceof Error ? err.message : 'No fue posible cambiar el estado del QR.');
    } finally {
      setQrSyncing(false);
    }
  };

  const handleRegenerateQr = async () => {
    setQrSyncing(true);
    setQrError(null);
    setQrStatusMsg(null);
    try {
      const res = await regenerateStudentReportCardToken({
        student,
        course,
        teacherName,
        institution,
      });
      onStudentReportSynced(res.updatedStudent);
      const dataUrl = await renderStudentQrDataUrl(res.shareToken, 360);
      setQrDataUrl(dataUrl);
      setConfirmRegenQr(false);
      setQrStatusMsg(
        'Nuevo código QR generado. El QR anterior quedó desactivado de inmediato por seguridad.'
      );
    } catch (err) {
      setQrError(err instanceof Error ? err.message : 'No fue posible regenerar el código QR.');
    } finally {
      setQrSyncing(false);
    }
  };

  // Add grade form state
  const [gradeTitle, setGradeTitle] = useState('');
  const [gradeCategory, setGradeCategory] = useState<GradeCategory>('examen');
  const [gradePeriod, setGradePeriod] = useState<AcademicPeriod>(
    periodFilter === 'ALL' ? 'P1' : periodFilter
  );
  const [gradeScore, setGradeScore] = useState('4.0');
  const [gradeWeight, setGradeWeight] = useState('20');
  const [gradeDate, setGradeDate] = useState(getTodayIsoDate());
  const [gradeComment, setGradeComment] = useState('');

  // Add single attendance state
  const [attDate, setAttDate] = useState(getTodayIsoDate());
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('presente');
  const [attNote, setAttNote] = useState('');

  // Add observation state
  const [obsDate, setObsDate] = useState(getTodayIsoDate());
  const [obsType, setObsType] = useState<ObservationType>('academica');
  const [obsText, setObsText] = useState('');

  const summary = useMemo(
    () => computeStudentSummary(student, course.passingGrade, localPeriod),
    [student, course.passingGrade, localPeriod]
  );

  const visibleGrades = useMemo(() => {
    const list = student.grades || [];
    const filtered = localPeriod === 'ALL' ? list : list.filter((g) => g.period === localPeriod);
    return [...filtered].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [student.grades, localPeriod]);

  const sortedAttendance = useMemo(
    () => [...(student.attendance || [])].sort((a, b) => b.date.localeCompare(a.date)),
    [student.attendance]
  );

  const sortedObservations = useMemo(
    () => [...(student.observations || [])].sort((a, b) => b.date.localeCompare(a.date)),
    [student.observations]
  );

  const standingMeta = STANDING_META[summary.grades.standing];

  const cleanPhoneForWhatsApp = (phone: string) => {
    const digits = phone.replace(/[^0-9]/g, '');
    if (!digits) return '';
    return digits.length === 10 ? `57${digits}` : digits;
  };

  const guardianWaUrl = useMemo(() => {
    const digits = cleanPhoneForWhatsApp(student.guardianPhone);
    if (!digits) return null;
    const msg = encodeURIComponent(
      `Hola ${student.guardianName || ''}, le escribe ${teacherName} (${course.name} - ${course.subject}) respecto al seguimiento académico de ${student.fullName}.`
    );
    return `https://wa.me/${digits}?text=${msg}`;
  }, [student.guardianPhone, student.guardianName, student.fullName, teacherName, course.name, course.subject]);

  const handleAddGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradeTitle.trim()) return;
    const numericScore = Math.max(0, Math.min(5, parseFloat(gradeScore.replace(',', '.')) || 0));
    const numericWeight = Math.max(0, Math.min(100, parseFloat(gradeWeight.replace(',', '.')) || 0));

    const entry: StudentGradeEntry = {
      id: generateLocalEntryId('grd'),
      title: gradeTitle.trim(),
      category: gradeCategory,
      period: gradePeriod,
      score: Math.round(numericScore * 100) / 100,
      weight: Math.round(numericWeight * 100) / 100,
      date: gradeDate || getTodayIsoDate(),
      comment: gradeComment.trim(),
    };

    await onSaveGrades(student.id, [entry, ...(student.grades || [])]);
    setGradeTitle('');
    setGradeComment('');
  };

  const handleImportQrRecord = async (rec: GradingRecord) => {
    const alreadyImported = (student.grades || []).some((g) => g.sourceQrRecordId === rec.id);
    if (alreadyImported) return;
    const entry: StudentGradeEntry = {
      id: generateLocalEntryId('grd'),
      title: rec.evaluationTitle || 'Evaluación Calificador QR',
      category: 'evaluacion',
      period: localPeriod === 'ALL' ? 'P1' : localPeriod,
      score: Math.round(Math.max(0, Math.min(5, rec.gradeScale5)) * 100) / 100,
      weight: 25,
      date: getTodayIsoDate(),
      comment: `Importado desde Calificador QR (${rec.scoreEarned}/${rec.totalPoints} pts · ${rec.percentage}%)`,
      sourceQrRecordId: rec.id,
    };
    await onSaveGrades(student.id, [entry, ...(student.grades || [])]);
    setShowQrImport(false);
  };

  const handleDeleteGrade = async (gradeId: string) => {
    await onSaveGrades(
      student.id,
      (student.grades || []).filter((g) => g.id !== gradeId)
    );
  };

  const handleAddAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetDate = attDate || getTodayIsoDate();
    const existing = [...(student.attendance || [])];
    const idx = existing.findIndex((a) => a.date === targetDate);
    const nextEntry: StudentAttendanceEntry = {
      id: idx >= 0 ? existing[idx].id : generateLocalEntryId('att'),
      date: targetDate,
      status: attStatus,
      note: attNote.trim(),
    };
    if (idx >= 0) existing[idx] = nextEntry;
    else existing.unshift(nextEntry);

    await onSaveAttendance(student.id, existing);
    setAttNote('');
  };

  const handleDeleteAttendance = async (attId: string) => {
    await onSaveAttendance(
      student.id,
      (student.attendance || []).filter((a) => a.id !== attId)
    );
  };

  const handleAddObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!obsText.trim()) return;
    const nextObs: StudentObservationEntry = {
      id: generateLocalEntryId('obs'),
      date: obsDate || getTodayIsoDate(),
      type: obsType,
      text: obsText.trim(),
    };
    await onSaveObservations(student.id, [nextObs, ...(student.observations || [])]);
    setObsText('');
  };

  const handleDeleteObservation = async (obsId: string) => {
    await onSaveObservations(
      student.id,
      (student.observations || []).filter((o) => o.id !== obsId)
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Bar: Back + Export Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#0B1F3A] hover:text-[#1D63FF] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a la planilla del curso ({course.name})</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportStudentReportToPdf({
                student,
                course,
                teacherName,
                institution,
                periodFilter: localPeriod,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#DFB75B]" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void exportStudentReportToWord({
                student,
                course,
                teacherName,
                institution,
                periodFilter: localPeriod,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Word</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void exportStudentReportToExcel({
                student,
                course,
                teacherName,
                institution,
                periodFilter: localPeriod,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* Executive Student Dossier Banner */}
      <section className="bg-[#0B1F3A] text-white rounded-2xl p-6 border-b-2 border-[#C89B3C]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#DFB75B] font-semibold">
              <span>
                {course.name} · {course.subject}
              </span>
              {student.documentId && (
                <>
                  <span>·</span>
                  <span>Doc: {student.documentId}</span>
                </>
              )}
              {student.status === 'retirado' && (
                <span className="px-2 py-0.5 rounded bg-red-500/25 text-red-200 border border-red-400/30">
                  Retirado
                </span>
              )}
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold mt-1">
              {student.fullName}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-blue-100">
              <span className="inline-flex items-center gap-1.5">
                <Cake className="w-3.5 h-3.5 text-[#DFB75B]" />
                <span>
                  {summary.birthday.formattedDate}
                  {summary.birthday.age !== null ? ` (${summary.birthday.age} años)` : ''}
                </span>
                {summary.birthday.isToday && (
                  <strong className="ml-1 text-[#F2D27A]">¡Cumpleaños hoy!</strong>
                )}
                {!summary.birthday.isToday && summary.birthday.isWithin15Days && (
                  <strong className="ml-1 text-[#06B6D4]">
                    En {summary.birthday.daysUntil} días
                  </strong>
                )}
              </span>
              {student.email && (
                <a
                  href={`mailto:${student.email}`}
                  className="inline-flex items-center gap-1 hover:text-white underline-offset-2 hover:underline"
                >
                  <Mail className="w-3.5 h-3.5 text-blue-300" />
                  <span>{student.email}</span>
                </a>
              )}
              {student.phone && (
                <a
                  href={`tel:${student.phone}`}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  <Phone className="w-3.5 h-3.5 text-blue-300" />
                  <span>{student.phone}</span>
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => onEditStudent(student)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Editar ficha</span>
            </button>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-100 text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-red-900/60 border border-red-400/40 px-2.5 py-1.5 rounded-xl">
                <span className="text-[11px] text-red-100">¿Borrar?</span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void onDeleteStudent(student)}
                  className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  Sí
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2 py-1 rounded bg-white/15 text-white text-[11px] cursor-pointer"
                >
                  No
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Alert if failing */}
      {summary.grades.standing === 'perdiendo' && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-bold text-red-900">
                Alerta académica: {student.fullName} va perdiendo ({formatGrade(summary.grades.average)} / 5.00)
              </p>
              <p className="text-xs text-red-800 mt-0.5">
                Nota mínima aprobatoria: {course.passingGrade.toFixed(1)}.
                {summary.grades.neededToPass !== null && summary.grades.evaluatedWeight < 100
                  ? ` Con el ${summary.grades.evaluatedWeight}% evaluado, necesita promediar ${
                      summary.grades.neededToPass > 5
                        ? 'más de 5.00 (requiere plan de recuperación)'
                        : `${summary.grades.neededToPass.toFixed(2)}`
                    } en el ${100 - summary.grades.evaluatedWeight}% restante.`
                  : ' Se recomienda plan de mejoramiento y citación al acudiente.'}
              </p>
            </div>
          </div>
          {guardianWaUrl && (
            <a
              href={guardianWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800 whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Avisar al acudiente</span>
            </a>
          )}
        </div>
      )}

      {/* Exact KPI Strip + Guardian Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Academic Stats Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Rendimiento Académico</span>
            <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${standingMeta.badgeClass}`}>
              {standingMeta.label}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className={`font-mono tabular-nums text-3xl font-bold ${standingMeta.textClass}`}>
              {formatGrade(summary.grades.average)}
            </span>
            <span className="text-xs text-slate-500">/ 5.00</span>
            <span className="ml-auto text-xs font-mono text-slate-600">
              {summary.grades.evaluatedWeight > 0
                ? `${summary.grades.evaluatedWeight}% evaluado`
                : `${summary.grades.gradeCount} notas`}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100 text-center">
            {ACADEMIC_PERIODS.map((p) => (
              <div key={p.id} className="bg-[#F7F9FC] rounded-lg py-1.5 px-1">
                <p className="text-[10px] font-semibold text-slate-500">{p.short}</p>
                <p className="font-mono text-xs font-bold text-[#0B1F3A]">
                  {formatGrade(summary.grades.periodAverages[p.id])}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Attendance Stats Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Asistencia Exacta</span>
            <span className="text-xs font-mono text-slate-500">
              {summary.attendance.total} sesiones
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-3xl font-bold text-[#0B1F3A]">
              {summary.attendance.attendancePct !== null
                ? `${summary.attendance.attendancePct}%`
                : '—'}
            </span>
            <span className="text-xs text-slate-500">asistencia efectiva</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100 text-center text-[11px]">
            <div className="bg-emerald-50 rounded-lg py-1.5">
              <p className="text-[10px] text-emerald-700">Pres.</p>
              <p className="font-mono font-bold text-emerald-900">{summary.attendance.present}</p>
            </div>
            <div className="bg-red-50 rounded-lg py-1.5">
              <p className="text-[10px] text-red-700">Fallas</p>
              <p className="font-mono font-bold text-red-900">{summary.attendance.absent}</p>
            </div>
            <div className="bg-amber-50 rounded-lg py-1.5">
              <p className="text-[10px] text-amber-700">Tard.</p>
              <p className="font-mono font-bold text-amber-900">{summary.attendance.late}</p>
            </div>
            <div className="bg-blue-50 rounded-lg py-1.5">
              <p className="text-[10px] text-blue-700">Excusa</p>
              <p className="font-mono font-bold text-blue-900">{summary.attendance.excused}</p>
            </div>
          </div>
        </div>

        {/* Guardian Contact Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Acudiente Responsable</span>
            {student.guardianRelation && (
              <span className="text-[11px] font-semibold text-[#0891B2]">
                {student.guardianRelation}
              </span>
            )}
          </div>
          <p className="font-display text-base font-bold text-[#0B1F3A] truncate">
            {student.guardianName || 'Sin acudiente registrado'}
          </p>
          <div className="space-y-1 text-xs text-slate-600">
            <p className="flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{student.guardianPhone || 'Teléfono no registrado'}</span>
            </p>
            <p className="flex items-center gap-1.5 truncate">
              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{student.guardianEmail || 'Correo no registrado'}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1 print:hidden">
            {guardianWaUrl && (
              <a
                href={guardianWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <MessageCircle className="w-3 h-3" />
                <span>WhatsApp</span>
              </a>
            )}
            {student.guardianEmail && (
              <a
                href={`mailto:${student.guardianEmail}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-semibold text-[#0B1F3A] hover:bg-slate-100"
              >
                <Mail className="w-3 h-3" />
                <span>Enviar correo</span>
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Period Filter + Sub-tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-3 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'notas', label: `Notas (${student.grades?.length || 0})`, icon: GraduationCap },
              {
                id: 'asistencia',
                label: `Asistencia (${student.attendance?.length || 0})`,
                icon: CalendarCheck,
              },
              {
                id: 'observador',
                label: `Observador (${student.observations?.length || 0})`,
                icon: ClipboardList,
              },
              {
                id: 'qr',
                label: 'QR Boletín Individual',
                icon: QrCode,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0B1F3A] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-500">Período:</span>
          {(['ALL', 'P1', 'P2', 'P3', 'P4'] as PeriodFilter[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setLocalPeriod(p)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                localPeriod === p
                  ? 'bg-[#1D63FF] text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:border-[#1D63FF]'
              }`}
            >
              {p === 'ALL' ? 'Todos' : p}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: GRADES */}
      {activeTab === 'notas' && (
        <div className="space-y-5">
          {/* Quick Add Grade Form */}
          <form
            onSubmit={(e) => void handleAddGrade(e)}
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 print:hidden"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                Registrar nueva calificación (examen, evaluación, tarea o taller)
              </h3>
              {qrGradingRecords.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowQrImport((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-50 border border-cyan-200 text-xs font-semibold text-[#0891B2] hover:bg-cyan-100 cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Importar del Calificador QR ({qrGradingRecords.length})</span>
                </button>
              )}
            </div>

            {showQrImport && qrGradingRecords.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[#F7F9FC] border border-cyan-200 space-y-2">
                <p className="text-xs font-semibold text-[#0B1F3A]">
                  Selecciona una nota calificada con QR para agregarla a {student.fullName}:
                </p>
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-200">
                  {qrGradingRecords.slice(0, 20).map((rec) => {
                    const imported = (student.grades || []).some(
                      (g) => g.sourceQrRecordId === rec.id
                    );
                    return (
                      <div
                        key={rec.id}
                        className="py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#0B1F3A] truncate">
                            {rec.studentLabel} · {rec.evaluationTitle}
                          </p>
                          <p className="text-slate-500">
                            {rec.subject} · Nota: <strong>{rec.gradeScale5.toFixed(2)}</strong> (
                            {rec.percentage}%)
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={imported || saving}
                          onClick={() => void handleImportQrRecord(rec)}
                          className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white font-semibold disabled:opacity-40 whitespace-nowrap cursor-pointer"
                        >
                          {imported ? 'Ya agregada' : 'Importar'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">
                  Nombre de la actividad *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={gradeTitle}
                  onChange={(e) => setGradeTitle(e.target.value)}
                  placeholder="Ej: Examen parcial 1, Taller #2..."
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">Tipo</label>
                <select
                  value={gradeCategory}
                  onChange={(e) => setGradeCategory(e.target.value as GradeCategory)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs focus:bg-white"
                >
                  {(Object.keys(GRADE_CATEGORY_LABELS) as GradeCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {GRADE_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">
                  Período
                </label>
                <select
                  value={gradePeriod}
                  onChange={(e) => setGradePeriod(e.target.value as AcademicPeriod)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs focus:bg-white"
                >
                  {ACADEMIC_PERIODS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">
                  Nota (0.0 – 5.0) *
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="5"
                  required
                  value={gradeScore}
                  onChange={(e) => setGradeScore(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs font-mono focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">
                  Porcentaje (%)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={gradeWeight}
                  onChange={(e) => setGradeWeight(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs font-mono focus:bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">Fecha</label>
                <input
                  type="date"
                  value={gradeDate}
                  onChange={(e) => setGradeDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs focus:bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">
                  Comentario (opcional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={gradeComment}
                  onChange={(e) => setGradeComment(e.target.value)}
                  placeholder="Ej: Excelente procedimiento, reforzar signos..."
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs focus:bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={saving || !gradeTitle.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Guardar nota</span>
              </button>
            </div>
          </form>

          {/* Grades Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F9FC] border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-semibold">Fecha</th>
                    <th className="py-3 px-3 font-semibold">Per.</th>
                    <th className="py-3 px-3 font-semibold">Tipo</th>
                    <th className="py-3 px-3 font-semibold">Actividad</th>
                    <th className="py-3 px-3 font-semibold text-right">Peso</th>
                    <th className="py-3 px-3 font-semibold text-right">Nota</th>
                    <th className="py-3 px-4 font-semibold">Observación</th>
                    <th className="py-3 px-3 text-right print:hidden">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleGrades.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        Aún no hay notas registradas en este período. Agrega la primera arriba.
                      </td>
                    </tr>
                  ) : (
                    visibleGrades.map((g) => {
                      const failing = g.score < course.passingGrade;
                      return (
                        <tr key={g.id} className="hover:bg-[#F7F9FC]/70">
                          <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                            {g.date}
                          </td>
                          <td className="py-3 px-3 font-mono font-semibold text-[#0B1F3A]">
                            {g.period}
                          </td>
                          <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                            {GRADE_CATEGORY_LABELS[g.category]}
                          </td>
                          <td className="py-3 px-3 font-semibold text-[#0B1F3A]">{g.title}</td>
                          <td className="py-3 px-3 text-right font-mono text-slate-600">
                            {g.weight > 0 ? `${g.weight}%` : 'Libre'}
                          </td>
                          <td
                            className={`py-3 px-3 text-right font-mono font-bold ${
                              failing ? 'text-red-600' : 'text-emerald-700'
                            }`}
                          >
                            {g.score.toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                            {g.comment || '—'}
                          </td>
                          <td className="py-3 px-3 text-right print:hidden">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleDeleteGrade(g.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              aria-label="Eliminar nota"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ATTENDANCE */}
      {activeTab === 'asistencia' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void handleAddAttendance(e)}
            className="bg-white border border-slate-200 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end print:hidden"
          >
            <div>
              <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">Fecha</label>
              <input
                type="date"
                required
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">Estado</label>
              <select
                value={attStatus}
                onChange={(e) => setAttStatus(e.target.value as AttendanceStatus)}
                className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
              >
                {(Object.keys(ATTENDANCE_STATUS_LABELS) as AttendanceStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {ATTENDANCE_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">
                Observación (opcional)
              </label>
              <input
                type="text"
                maxLength={200}
                value={attNote}
                onChange={(e) => setAttNote(e.target.value)}
                placeholder="Ej: Llegó 15 min tarde, trajo excusa..."
                className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] disabled:opacity-50 cursor-pointer"
            >
              <UserCheck className="w-4 h-4" />
              <span>Registrar asistencia</span>
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F9FC] border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Fecha</th>
                  <th className="py-3 px-4 font-semibold">Estado</th>
                  <th className="py-3 px-4 font-semibold">Observación</th>
                  <th className="py-3 px-4 text-right print:hidden">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedAttendance.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      Sin registros de asistencia aún. También puedes tomar asistencia grupal desde la pestaña principal.
                    </td>
                  </tr>
                ) : (
                  sortedAttendance.map((a) => (
                    <tr key={a.id} className="hover:bg-[#F7F9FC]/70">
                      <td className="py-3 px-4 font-mono text-slate-600">{a.date}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md font-semibold ${
                            a.status === 'presente'
                              ? 'bg-emerald-50 text-emerald-800'
                              : a.status === 'ausente'
                              ? 'bg-red-50 text-red-700'
                              : a.status === 'tardanza'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {ATTENDANCE_STATUS_LABELS[a.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{a.note || '—'}</td>
                      <td className="py-3 px-4 text-right print:hidden">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDeleteAttendance(a.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          aria-label="Eliminar registro"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: OBSERVATIONS */}
      {activeTab === 'observador' && (
        <div className="space-y-5">
          {student.notes && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
              <p className="text-xs font-bold text-amber-900">Nota general de la ficha:</p>
              <p className="text-xs text-amber-800 mt-1 whitespace-pre-wrap">{student.notes}</p>
            </div>
          )}

          <form
            onSubmit={(e) => void handleAddObservation(e)}
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 print:hidden"
          >
            <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
              Agregar anotación al observador
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">Fecha</label>
                <input
                  type="date"
                  required
                  value={obsDate}
                  onChange={(e) => setObsDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#0B1F3A] mb-1">
                  Tipo de anotación
                </label>
                <select
                  value={obsType}
                  onChange={(e) => setObsType(e.target.value as ObservationType)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                >
                  {(Object.keys(OBSERVATION_TYPE_LABELS) as ObservationType[]).map((t) => (
                    <option key={t} value={t}>
                      {OBSERVATION_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <textarea
              rows={3}
              required
              maxLength={600}
              value={obsText}
              onChange={(e) => setObsText(e.target.value)}
              placeholder="Escribe aquí el seguimiento académico, compromiso con acudiente, felicitación o novedad..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving || !obsText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Guardar anotación</span>
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {sortedObservations.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
                No hay anotaciones en el observador de {student.fullName} todavía.
              </div>
            ) : (
              sortedObservations.map((o) => (
                <div
                  key={o.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-slate-500">{o.date}</span>
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          o.type === 'positiva'
                            ? 'bg-emerald-50 text-emerald-700'
                            : o.type === 'convivencia'
                            ? 'bg-amber-50 text-amber-800'
                            : o.type === 'acudiente'
                            ? 'bg-cyan-50 text-[#0891B2]'
                            : 'bg-blue-50 text-[#1D63FF]'
                        }`}
                      >
                        {OBSERVATION_TYPE_LABELS[o.type]}
                      </span>
                    </div>
                    <p className="text-sm text-[#0F172A] mt-1.5 whitespace-pre-wrap">{o.text}</p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDeleteObservation(o.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0 cursor-pointer print:hidden"
                    aria-label="Eliminar anotación"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: INDIVIDUAL STUDENT QR REPORT CARD */}
      {activeTab === 'qr' && (
        <div className="space-y-5">
          {qrError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {qrError}
            </div>
          )}
          {qrStatusMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{qrStatusMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Crisp QR Card Preview */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs flex flex-col">
              <div className="bg-[#0B1F3A] px-5 py-3.5 flex items-center justify-between border-b-2 border-[#C89B3C]">
                <div>
                  <p className="text-[10px] font-bold tracking-[0.18em] text-[#DFB75B] uppercase">
                    AULALISTA · Boletín QR
                  </p>
                  <p className="text-sm font-bold text-white truncate max-w-[200px]">
                    {student.fullName}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                    isQrActive
                      ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30'
                      : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                  }`}
                >
                  {isQrActive ? 'Activo' : 'Pausado'}
                </span>
              </div>

              <div className="p-6 flex-1 flex flex-col items-center justify-center text-center space-y-4">
                {qrSyncing && !qrDataUrl ? (
                  <div className="w-56 h-56 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center justify-center gap-2 text-slate-500">
                    <Loader2 className="w-6 h-6 animate-spin text-[#1D63FF]" />
                    <span className="text-xs">Generando QR individual...</span>
                  </div>
                ) : qrDataUrl ? (
                  <div className="relative p-3 rounded-2xl bg-white border-2 border-slate-200 shadow-xs">
                    <img
                      src={qrDataUrl}
                      alt={`Código QR individual de ${student.fullName}`}
                      className={`w-52 h-52 object-contain transition ${
                        !isQrActive ? 'opacity-35 grayscale' : ''
                      }`}
                    />
                    {!isQrActive && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold shadow">
                          Acceso pausado
                        </span>
                      </div>
                    )}
                  </div>
                ) : null}

                <div className="space-y-1">
                  <p className="text-xs font-bold text-[#0B1F3A]">
                    {course.name} · {course.subject}
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-xs">
                    Se actualiza automáticamente cada vez que registras notas, asistencia u
                    observaciones.
                  </p>
                </div>

                <div className="w-full flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!qrDataUrl || qrSyncing}
                    onClick={handleDownloadQrPng}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#132E54] disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#DFB75B]" />
                    <span>Descargar QR (PNG)</span>
                  </button>
                  <button
                    type="button"
                    disabled={qrSyncing}
                    onClick={() => void syncAndRenderQr()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
                    title="Sincronizar boletín ahora"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${qrSyncing ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Zero-Leak Privacy Controls & Share Channels */}
            <div className="lg:col-span-7 space-y-4">
              {/* Zero-Leak Guarantee Card */}
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-950 space-y-1">
                  <p className="font-bold">Privacidad garantizada: 100% individual</p>
                  <p className="leading-relaxed text-emerald-900">
                    Al escanear este QR, el acudiente, el estudiante o la rectoría ven{' '}
                    <strong>únicamente el informe académico de {student.fullName}</strong> (notas,
                    promedios por período, asistencia y observaciones). Nunca aparece la planilla
                    del curso, ni notas de otros estudiantes, ni teléfonos privados.
                  </p>
                </div>
              </div>

              {/* Direct Share Actions */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                  Compartir informe individual de {student.fullName}
                </h3>

                {/* Link Copy Box */}
                {studentReportUrl && (
                  <div className="flex items-center gap-2 bg-[#F7F9FC] border border-slate-200 rounded-xl p-2">
                    <input
                      type="text"
                      readOnly
                      value={studentReportUrl}
                      className="flex-1 bg-transparent text-[11px] font-mono text-slate-600 px-2 focus:outline-none truncate"
                      aria-label="Enlace individual del boletín"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyReportLink()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] cursor-pointer shrink-0"
                    >
                      {qrCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar enlace</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeShareToken && (
                    <a
                      href={buildWhatsAppShareUrl({
                        studentName: student.fullName,
                        courseName: course.name,
                        subject: course.subject,
                        shareToken: activeShareToken,
                        institution,
                        recipientPhone: student.guardianPhone,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>
                        {student.guardianPhone
                          ? 'Enviar al Acudiente (WhatsApp)'
                          : 'Enviar por WhatsApp'}
                      </span>
                    </a>
                  )}

                  {activeShareToken && (
                    <a
                      href={buildWhatsAppShareUrl({
                        studentName: student.fullName,
                        courseName: course.name,
                        subject: course.subject,
                        shareToken: activeShareToken,
                        institution,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-[#0B1F3A] text-xs font-semibold hover:bg-slate-50 transition"
                    >
                      <MessageCircle className="w-4 h-4 text-emerald-600" />
                      <span>Enviar a Rectoría / Secretaría</span>
                    </a>
                  )}

                  {studentReportUrl && (
                    <a
                      href={studentReportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="sm:col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-[#1D63FF] text-xs font-semibold hover:bg-blue-100 transition"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Abrir vista previa del boletín individual</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Teacher Access Controls (Pause / Rotate) */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#0B1F3A]" />
                  <h4 className="font-display text-xs font-bold uppercase tracking-wide text-[#0B1F3A]">
                    Control de privacidad del docente
                  </h4>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={qrSyncing}
                    onClick={() => void handleToggleQrAccess()}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                      isQrActive
                        ? 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-900 hover:bg-emerald-100'
                    }`}
                  >
                    {isQrActive ? (
                      <>
                        <PauseCircle className="w-4 h-4" />
                        <span>Pausar acceso QR</span>
                      </>
                    ) : (
                      <>
                        <PlayCircle className="w-4 h-4" />
                        <span>Reactivar acceso QR</span>
                      </>
                    )}
                  </button>

                  {!confirmRegenQr ? (
                    <button
                      type="button"
                      disabled={qrSyncing}
                      onClick={() => setConfirmRegenQr(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Regenerar código QR</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 bg-red-50 border border-red-200 px-3 py-1.5 rounded-xl text-xs">
                      <span className="text-red-800 font-medium">
                        ¿Invalidar QR anterior y crear uno nuevo?
                      </span>
                      <button
                        type="button"
                        disabled={qrSyncing}
                        onClick={() => void handleRegenerateQr()}
                        className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-bold cursor-pointer"
                      >
                        Sí, cambiar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRegenQr(false)}
                        className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-slate-600 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
