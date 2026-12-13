import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Cake,
  CalendarCheck,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { DEFAULT_SUBJECTS, EDUCATION_LEVELS } from '../constants/education';
import { listTeacherGradingRecords } from '../services/qrSecurityService';
import {
  computeCourseStats,
  formatGrade,
  getTodayIsoDate,
  STANDING_META,
  type PeriodFilter,
} from '../services/studentAnalytics';
import {
  createStudentRecord,
  createTeacherCourse,
  deleteStudentRecord,
  deleteTeacherCourse,
  listTeacherCourses,
  listTeacherStudents,
  saveBatchCourseAttendance,
  updateStudentAttendance,
  updateStudentGrades,
  updateStudentObservations,
  updateStudentProfile,
  updateTeacherCourse,
  type StudentProfileInput,
} from '../services/studentFirestoreService';
import {
  exportCourseReportToExcel,
  exportCourseReportToPdf,
  exportCourseReportToWord,
  exportStudentReportToPdf,
} from '../services/studentReportExporter';
import {
  ensureAndSyncStudentReportCard,
  exportCourseStudentQrCardsPdf,
} from '../services/studentReportCardService';
import type {
  AttendanceStatus,
  GradingRecord,
  StudentAttendanceEntry,
  StudentCourse,
  StudentGradeEntry,
  StudentObservationEntry,
  StudentRecord,
  UserProfile,
} from '../types';
import { StudentDetailDrawer, type StudentDetailTab } from './StudentDetailDrawer';

interface StudentsOrganizerViewProps {
  profile: UserProfile;
}

type OrganizerTab = 'planilla' | 'asistencia' | 'estadisticas' | 'cumpleanos';
type StandingFilter = 'todos' | 'perdiendo' | 'riesgo' | 'aprobando';

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const EMPTY_STUDENT_FORM: StudentProfileInput = {
  courseId: '',
  fullName: '',
  documentId: '',
  birthDate: '',
  email: '',
  phone: '',
  guardianName: '',
  guardianRelation: 'Madre',
  guardianPhone: '',
  guardianEmail: '',
  notes: '',
  status: 'activo',
};

export const StudentsOrganizerView: React.FC<StudentsOrganizerViewProps> = ({ profile }) => {
  const [courses, setCourses] = useState<StudentCourse[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [qrGradingRecords, setQrGradingRecords] = useState<GradingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [selectedStudentTab, setSelectedStudentTab] = useState<StudentDetailTab>('notas');
  const [exportingQrPdf, setExportingQrPdf] = useState(false);
  const [activeTab, setActiveTab] = useState<OrganizerTab>('planilla');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [standingFilter, setStandingFilter] = useState<StandingFilter>('todos');

  // Modals
  const [showCourseModal, setShowCourseModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState<StudentCourse | null>(null);
  const [courseName, setCourseName] = useState('');
  const [courseSubject, setCourseSubject] = useState(DEFAULT_SUBJECTS[0]);
  const [courseLevel, setCourseLevel] = useState(profile.defaultLevel || 'Secundaria');
  const [courseYear, setCourseYear] = useState(String(new Date().getFullYear()));
  const [coursePassingGrade, setCoursePassingGrade] = useState('3.0');
  const [confirmDeleteCourse, setConfirmDeleteCourse] = useState(false);

  const [showStudentModal, setShowStudentModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [studentForm, setStudentForm] = useState<StudentProfileInput>(EMPTY_STUDENT_FORM);

  // Batch attendance state
  const [batchDate, setBatchDate] = useState(getTodayIsoDate());
  const [batchStatuses, setBatchStatuses] = useState<
    Record<string, { status: AttendanceStatus; note: string }>
  >({});

  const selectableSubjects = useMemo(
    () => Array.from(new Set([...DEFAULT_SUBJECTS, ...(profile.customSubjects || [])])),
    [profile.customSubjects]
  );

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [cList, sList, qrList] = await Promise.all([
        listTeacherCourses(profile.uid),
        listTeacherStudents(profile.uid),
        listTeacherGradingRecords(profile.uid).catch(() => [] as GradingRecord[]),
      ]);
      setCourses(cList);
      setStudents(sList);
      setQrGradingRecords(qrList);
      setSelectedCourseId((prev) => {
        if (prev && cList.some((c: StudentCourse) => c.id === prev)) return prev;
        return cList[0]?.id || '';
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No fue posible cargar tus cursos y estudiantes.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.uid]);

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) || null,
    [courses, selectedCourseId]
  );

  const courseStudents = useMemo(
    () => students.filter((s) => s.courseId === selectedCourseId),
    [students, selectedCourseId]
  );

  const courseStats = useMemo(
    () => computeCourseStats(activeCourse, courseStudents, periodFilter),
    [activeCourse, courseStudents, periodFilter]
  );

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) || null,
    [students, selectedStudentId]
  );

  // Hydrate batch attendance controls when switching date or course
  useEffect(() => {
    const next: Record<string, { status: AttendanceStatus; note: string }> = {};
    for (const s of courseStudents) {
      if (s.status !== 'activo') continue;
      const existing = (s.attendance || []).find((a) => a.date === batchDate);
      next[s.id] = {
        status: existing?.status || 'presente',
        note: existing?.note || '',
      };
    }
    setBatchStatuses(next);
  }, [courseStudents, batchDate]);

  const filteredSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courseStats.summaries.filter((item) => {
      if (standingFilter === 'perdiendo' && item.grades.standing !== 'perdiendo') return false;
      if (standingFilter === 'riesgo' && item.grades.standing !== 'riesgo') return false;
      if (
        standingFilter === 'aprobando' &&
        item.grades.standing !== 'aprobado' &&
        item.grades.standing !== 'superior'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.student.fullName.toLowerCase().includes(q) ||
        item.student.documentId.toLowerCase().includes(q) ||
        item.student.guardianName.toLowerCase().includes(q) ||
        item.student.email.toLowerCase().includes(q)
      );
    });
  }, [courseStats.summaries, searchQuery, standingFilter]);

  const birthdaysByMonth = useMemo(() => {
    const map: Record<number, typeof courseStats.summaries> = {};
    for (let m = 1; m <= 12; m++) map[m] = [];
    for (const item of courseStats.summaries) {
      if (item.birthday.hasBirthDate) {
        const monthNum = parseInt(item.student.birthDate.split('-')[1], 10);
        if (monthNum >= 1 && monthNum <= 12) {
          map[monthNum].push(item);
        }
      }
    }
    for (let m = 1; m <= 12; m++) {
      map[m].sort((a, b) => {
        const da = parseInt(a.student.birthDate.split('-')[2], 10);
        const db = parseInt(b.student.birthDate.split('-')[2], 10);
        return da - db;
      });
    }
    return map;
  }, [courseStats.summaries]);

  // Course Modal Handlers
  const openCreateCourse = () => {
    setEditingCourse(null);
    setCourseName('');
    setCourseSubject(selectableSubjects[0] || 'Matemáticas');
    setCourseLevel(profile.defaultLevel || 'Secundaria');
    setCourseYear(String(new Date().getFullYear()));
    setCoursePassingGrade('3.0');
    setConfirmDeleteCourse(false);
    setShowCourseModal(true);
  };

  const openEditCourse = (c: StudentCourse) => {
    setEditingCourse(c);
    setCourseName(c.name);
    setCourseSubject(c.subject);
    setCourseLevel(c.level);
    setCourseYear(c.academicYear);
    setCoursePassingGrade(String(c.passingGrade));
    setConfirmDeleteCourse(false);
    setShowCourseModal(true);
  };

  const handleSubmitCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseName.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        name: courseName.trim(),
        subject: courseSubject.trim() || 'General',
        level: courseLevel,
        academicYear: courseYear.trim() || String(new Date().getFullYear()),
        passingGrade: parseFloat(coursePassingGrade.replace(',', '.')) || 3.0,
      };
      if (editingCourse) {
        await updateTeacherCourse(editingCourse.id, payload);
        setCourses((prev) =>
          prev
            .map((c) => (c.id === editingCourse.id ? { ...c, ...payload } : c))
            .sort((a, b) => a.name.localeCompare(b.name, 'es'))
        );
        setNotice(`Curso "${payload.name}" actualizado.`);
      } else {
        const created = await createTeacherCourse(profile.uid, payload);
        setCourses((prev) =>
          [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'es'))
        );
        setSelectedCourseId(created.id);
        setNotice(`Curso "${created.name}" creado. Ahora puedes registrar a tus estudiantes.`);
      }
      setShowCourseModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible guardar el curso.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCourse = async () => {
    if (!editingCourse) return;
    setSaving(true);
    setError(null);
    try {
      const courseSts = students.filter((s) => s.courseId === editingCourse.id);
      const ids = courseSts.map((s) => s.id);
      const tokens = courseSts.map((s) => s.reportShareToken);
      await deleteTeacherCourse(editingCourse.id, ids, tokens);
      const remainingCourses = courses.filter((c) => c.id !== editingCourse.id);
      setCourses(remainingCourses);
      setStudents((prev) => prev.filter((s) => s.courseId !== editingCourse.id));
      setSelectedCourseId(remainingCourses[0]?.id || '');
      setSelectedStudentId(null);
      setShowCourseModal(false);
      setNotice(`Curso "${editingCourse.name}" eliminado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible eliminar el curso.');
    } finally {
      setSaving(false);
    }
  };

  // Student Modal Handlers
  const openCreateStudent = () => {
    if (!selectedCourseId) {
      openCreateCourse();
      return;
    }
    setEditingStudent(null);
    setStudentForm({ ...EMPTY_STUDENT_FORM, courseId: selectedCourseId });
    setShowStudentModal(true);
  };

  const openEditStudent = (s: StudentRecord) => {
    setEditingStudent(s);
    setStudentForm({
      courseId: s.courseId,
      fullName: s.fullName,
      documentId: s.documentId,
      birthDate: s.birthDate,
      email: s.email,
      phone: s.phone,
      guardianName: s.guardianName,
      guardianRelation: s.guardianRelation,
      guardianPhone: s.guardianPhone,
      guardianEmail: s.guardianEmail,
      notes: s.notes,
      status: s.status,
    });
    setShowStudentModal(true);
  };

  const syncReportCardInBackground = async (
    updatedStudent: StudentRecord,
    courseOverride?: StudentCourse | null
  ) => {
    const targetCourse =
      courseOverride ||
      courses.find((c) => c.id === updatedStudent.courseId) ||
      activeCourse;
    if (!targetCourse) return;
    try {
      const res = await ensureAndSyncStudentReportCard({
        student: updatedStudent,
        course: targetCourse,
        teacherName: profile.displayName,
        institution: profile.institution,
      });
      if (
        res.shareToken !== updatedStudent.reportShareToken ||
        res.active !== (updatedStudent.reportShareEnabled !== false)
      ) {
        setStudents((prev) =>
          prev.map((s) => (s.id === updatedStudent.id ? res.updatedStudent : s))
        );
      }
    } catch {
      // Non-blocking sync; teacher can also re-sync inside the QR tab
    }
  };

  const handleSubmitStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentForm.fullName.trim() || !studentForm.courseId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (editingStudent) {
        await updateStudentProfile(editingStudent.id, studentForm);
        const updatedRecord: StudentRecord = { ...editingStudent, ...studentForm };
        setStudents((prev) =>
          prev
            .map((s) => (s.id === editingStudent.id ? updatedRecord : s))
            .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'))
        );
        void syncReportCardInBackground(updatedRecord);
        setNotice(`Ficha de "${studentForm.fullName.trim()}" actualizada.`);
      } else {
        const created = await createStudentRecord(profile.uid, studentForm);
        setStudents((prev) =>
          [...prev, created].sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'))
        );
        void syncReportCardInBackground(created);
        setSelectedStudentTab('notas');
        setSelectedStudentId(created.id);
        setNotice(
          `Estudiante "${created.fullName}" registrado con su código QR de boletín individual listo.`
        );
      }
      setShowStudentModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible guardar el estudiante.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStudent = async (s: StudentRecord) => {
    setSaving(true);
    setError(null);
    try {
      await deleteStudentRecord(s.id, s.reportShareToken);
      setStudents((prev) => prev.filter((item) => item.id !== s.id));
      setSelectedStudentId(null);
      setNotice(`Registro de "${s.fullName}" eliminado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible eliminar el registro.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStudentGrades = async (studentId: string, nextGrades: StudentGradeEntry[]) => {
    setSaving(true);
    setError(null);
    try {
      const saved = await updateStudentGrades(studentId, nextGrades);
      const target = students.find((s) => s.id === studentId);
      setStudents((prev) => prev.map((s) => (s.id === studentId ? { ...s, grades: saved } : s)));
      if (target) {
        void syncReportCardInBackground({ ...target, grades: saved });
      }
      setNotice('Calificaciones actualizadas y sincronizadas con el QR individual.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar las notas.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStudentAttendance = async (
    studentId: string,
    nextAtt: StudentAttendanceEntry[]
  ) => {
    setSaving(true);
    setError(null);
    try {
      const saved = await updateStudentAttendance(studentId, nextAtt);
      const target = students.find((s) => s.id === studentId);
      setStudents((prev) =>
        prev.map((s) => (s.id === studentId ? { ...s, attendance: saved } : s))
      );
      if (target) {
        void syncReportCardInBackground({ ...target, attendance: saved });
      }
      setNotice('Asistencia actualizada y sincronizada con el QR individual.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la asistencia.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStudentObservations = async (
    studentId: string,
    nextObs: StudentObservationEntry[]
  ) => {
    setSaving(true);
    setError(null);
    try {
      const saved = await updateStudentObservations(studentId, nextObs);
      const target = students.find((s) => s.id === studentId);
      setStudents((prev) =>
        prev.map((s) => (s.id === studentId ? { ...s, observations: saved } : s))
      );
      if (target) {
        void syncReportCardInBackground({ ...target, observations: saved });
      }
      setNotice('Observador actualizado y sincronizado con el QR individual.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la observación.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBatchAttendance = async () => {
    const activeList = courseStudents.filter((s) => s.status === 'activo');
    if (activeList.length === 0) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await saveBatchCourseAttendance(activeList, batchDate, batchStatuses);
      const refreshed = await listTeacherStudents(profile.uid);
      setStudents(refreshed);
      if (activeCourse) {
        const updatedCourseStudents = refreshed.filter((s) => s.courseId === activeCourse.id);
        void Promise.all(
          updatedCourseStudents.map((st) => syncReportCardInBackground(st, activeCourse))
        );
      }
      setNotice(`Asistencia del grupo guardada y sincronizada para el ${batchDate}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible guardar la asistencia grupal.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCourseQrCards = async () => {
    if (!activeCourse || courseStudents.length === 0) return;
    setExportingQrPdf(true);
    setError(null);
    setNotice(null);
    try {
      const res = await exportCourseStudentQrCardsPdf({
        course: activeCourse,
        students: courseStudents,
        teacherName: profile.displayName,
        institution: profile.institution,
      });
      const syncedMap = new Map(res.syncedStudents.map((s) => [s.id, s]));
      setStudents((prev) => prev.map((s) => syncedMap.get(s.id) || s));
      setNotice(
        `Carnets QR individuales generados en PDF (${res.count} estudiante${
          res.count === 1 ? '' : 's'
        }). Cada QR muestra únicamente el boletín de ese estudiante.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No fue posible generar los carnets QR en PDF.'
      );
    } finally {
      setExportingQrPdf(false);
    }
  };

  const handleMarkAllPresent = () => {
    const next: Record<string, { status: AttendanceStatus; note: string }> = {};
    for (const s of courseStudents.filter((st) => st.status === 'activo')) {
      next[s.id] = { status: 'presente', note: batchStatuses[s.id]?.note || '' };
    }
    setBatchStatuses(next);
  };

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="w-7 h-7 animate-spin text-[#1D63FF]" />
        <p className="text-sm font-medium">Cargando tus cursos, estudiantes y planillas...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Feedback Alerts */}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-800 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Individual Student 360 View */}
      {selectedStudent && activeCourse ? (
        <StudentDetailDrawer
          student={selectedStudent}
          course={activeCourse}
          teacherName={profile.displayName}
          institution={profile.institution}
          periodFilter={periodFilter}
          qrGradingRecords={qrGradingRecords}
          saving={saving}
          initialTab={selectedStudentTab}
          onBack={() => {
            setSelectedStudentId(null);
            setSelectedStudentTab('notas');
          }}
          onEditStudent={openEditStudent}
          onDeleteStudent={handleDeleteStudent}
          onSaveGrades={handleSaveStudentGrades}
          onSaveAttendance={handleSaveStudentAttendance}
          onSaveObservations={handleSaveStudentObservations}
          onStudentReportSynced={(updatedStudent) => {
            setStudents((prev) =>
              prev.map((s) => (s.id === updatedStudent.id ? updatedStudent : s))
            );
          }}
        />
      ) : (
        <>
          {/* Header */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <p className="text-xs font-semibold text-[#0891B2] mb-1">
                Control Académico Integral · 0 créditos IA (uso ilimitado)
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
                Mis Estudiantes y Notas
              </h1>
              <p className="text-sm text-slate-600 mt-1 max-w-2xl">
                Un solo registro por estudiante con acudiente, cumpleaños, notas ponderadas, asistencia, alertas de quién va perdiendo y reportes listos para imprimir o exportar a Excel, Word y PDF.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <button
                type="button"
                onClick={openCreateCourse}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nuevo curso</span>
              </button>
              <button
                type="button"
                onClick={openCreateStudent}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Registrar estudiante</span>
              </button>
            </div>
          </div>

          {/* Empty State if no courses yet */}
          {courses.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[#0B1F3A] text-[#DFB75B] flex items-center justify-center mx-auto">
                <Users className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold text-[#0B1F3A]">
                  Crea tu primer curso o grupo
                </h2>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Por ejemplo: <strong>6°A — Matemáticas</strong>, <strong>11°B — Química</strong> o{' '}
                  <strong>Mecánica Nocturna</strong>. Luego podrás registrar a cada estudiante con su acudiente, notas, asistencia y cumpleaños.
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateCourse}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#1D63FF] text-white text-sm font-semibold hover:bg-[#154ED6] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Crear mi primer curso</span>
              </button>
            </div>
          ) : (
            <>
              {/* Course Selector & Course Export Toolbar */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={selectedCourseId}
                    onChange={(e) => setSelectedCourseId(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm font-bold text-[#0B1F3A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
                    aria-label="Seleccionar curso"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.subject} ({c.academicYear})
                      </option>
                    ))}
                  </select>
                  {activeCourse && (
                    <button
                      type="button"
                      onClick={() => openEditCourse(activeCourse)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50 cursor-pointer print:hidden"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Configurar curso (mín. {activeCourse.passingGrade.toFixed(1)})</span>
                    </button>
                  )}
                </div>

                {/* Period Filter + Planilla Exports */}
                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  <div className="flex items-center gap-1 bg-[#F7F9FC] p-1 rounded-xl border border-slate-200">
                    {(['ALL', 'P1', 'P2', 'P3', 'P4'] as PeriodFilter[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPeriodFilter(p)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          periodFilter === p
                            ? 'bg-[#0B1F3A] text-white'
                            : 'text-slate-600 hover:text-[#0B1F3A]'
                        }`}
                      >
                        {p === 'ALL' ? 'Todos' : p}
                      </button>
                    ))}
                  </div>

                  {activeCourse && (
                    <>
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
                          exportCourseReportToPdf({
                            course: activeCourse,
                            students: courseStudents,
                            teacherName: profile.displayName,
                            institution: profile.institution,
                            periodFilter,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[#DFB75B]" />
                        <span>PDF Curso</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void exportCourseReportToWord({
                            course: activeCourse,
                            students: courseStudents,
                            teacherName: profile.displayName,
                            institution: profile.institution,
                            periodFilter,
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
                          void exportCourseReportToExcel({
                            course: activeCourse,
                            students: courseStudents,
                            teacherName: profile.displayName,
                            institution: profile.institution,
                            periodFilter,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Excel</span>
                      </button>
                      <button
                        type="button"
                        disabled={exportingQrPdf || courseStudents.length === 0}
                        onClick={() => void handleExportCourseQrCards()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                        title="Descargar hoja PDF con 1 carnet QR individual por estudiante"
                      >
                        {exportingQrPdf ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <QrCode className="w-3.5 h-3.5 text-amber-700" />
                        )}
                        <span>Carnets QR (PDF)</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Exact Course KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <p className="text-xs font-medium text-slate-500">Estudiantes activos</p>
                  <p className="font-mono tabular-nums text-2xl font-bold text-[#0B1F3A] mt-1">
                    {courseStats.activeStudents}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {courseStats.evaluatedStudents} con notas registradas
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <p className="text-xs font-medium text-slate-500">Promedio del curso</p>
                  <p className="font-mono tabular-nums text-2xl font-bold text-[#1D63FF] mt-1">
                    {formatGrade(courseStats.courseAverage)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Aprobación:{' '}
                    <strong className="text-[#0B1F3A]">
                      {courseStats.passingRatePct !== null ? `${courseStats.passingRatePct}%` : '—'}
                    </strong>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('planilla');
                    setStandingFilter(standingFilter === 'perdiendo' ? 'todos' : 'perdiendo');
                  }}
                  className={`text-left border rounded-2xl p-4 transition-colors cursor-pointer ${
                    courseStats.failingCount > 0
                      ? 'bg-red-50 border-red-200 hover:border-red-400'
                      : 'bg-white border-slate-200 hover:border-emerald-300'
                  }`}
                >
                  <p
                    className={`text-xs font-semibold ${
                      courseStats.failingCount > 0 ? 'text-red-700' : 'text-slate-500'
                    }`}
                  >
                    Van perdiendo
                  </p>
                  <p
                    className={`font-mono tabular-nums text-2xl font-bold mt-1 ${
                      courseStats.failingCount > 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {courseStats.failingCount}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    En riesgo: <strong>{courseStats.atRiskCount}</strong> · Clic para filtrar
                  </p>
                </button>

                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <p className="text-xs font-medium text-slate-500">Asistencia promedio</p>
                  <p className="font-mono tabular-nums text-2xl font-bold text-[#0891B2] mt-1">
                    {courseStats.averageAttendancePct !== null
                      ? `${courseStats.averageAttendancePct}%`
                      : '—'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Fallas acumuladas: <strong>{courseStats.totalAbsences}</strong>
                  </p>
                </div>
              </div>

              {/* Upcoming Birthdays Alert Banner */}
              {courseStats.upcomingBirthdays.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <Cake className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
                    <div className="text-xs text-amber-900">
                      <p className="font-bold">
                        Próximos cumpleaños en {activeCourse?.name}:
                      </p>
                      <p className="mt-0.5 leading-relaxed">
                        {courseStats.upcomingBirthdays.slice(0, 4).map((b, i) => (
                          <span key={b.student.id}>
                            {i > 0 ? ' · ' : ''}
                            <strong>{b.student.fullName}</strong> ({b.birthday.monthDayLabel}
                            {b.birthday.isToday
                              ? ' — ¡HOY!'
                              : ` · en ${b.birthday.daysUntil} d`}
                            )
                          </span>
                        ))}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('cumpleanos')}
                    className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap cursor-pointer print:hidden"
                  >
                    Ver calendario
                  </button>
                </div>
              )}

              {/* Workspace Tabs */}
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 print:hidden">
                {(
                  [
                    { id: 'planilla', label: 'Planilla y Estudiantes', icon: GraduationCap },
                    { id: 'asistencia', label: 'Tomar Asistencia', icon: CalendarCheck },
                    { id: 'estadisticas', label: 'Alertas y Estadísticas', icon: BarChart3 },
                    {
                      id: 'cumpleanos',
                      label: `Cumpleaños y Acudientes (${courseStats.upcomingBirthdays.length})`,
                      icon: Cake,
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
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0B1F3A] text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:text-[#0B1F3A]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: PLANILLA Y ESTUDIANTES */}
              {activeTab === 'planilla' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
                    <div className="relative flex-1 max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Buscar por estudiante, documento, acudiente o correo..."
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'todos', label: 'Todos' },
                          { id: 'perdiendo', label: `Perdiendo (${courseStats.failingCount})` },
                          { id: 'riesgo', label: `En riesgo (${courseStats.atRiskCount})` },
                          { id: 'aprobando', label: 'Aprobando' },
                        ] as { id: StandingFilter; label: string }[]
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setStandingFilter(f.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            standingFilter === f.id
                              ? 'bg-[#1D63FF] text-white'
                              : 'bg-white border border-slate-200 text-slate-600 hover:border-[#1D63FF]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#0B1F3A] text-white">
                            <th className="py-3 px-4 font-semibold">#</th>
                            <th className="py-3 px-3 font-semibold">Estudiante</th>
                            <th className="py-3 px-3 font-semibold">Acudiente y contacto</th>
                            <th className="py-3 px-3 font-semibold">Cumpleaños</th>
                            <th className="py-3 px-2.5 font-semibold text-center">P1</th>
                            <th className="py-3 px-2.5 font-semibold text-center">P2</th>
                            <th className="py-3 px-2.5 font-semibold text-center">P3</th>
                            <th className="py-3 px-2.5 font-semibold text-center">P4</th>
                            <th className="py-3 px-3 font-semibold text-right">Promedio</th>
                            <th className="py-3 px-3 font-semibold text-center">Asist.</th>
                            <th className="py-3 px-3 font-semibold">Estado</th>
                            <th className="py-3 px-4 font-semibold text-right print:hidden">
                              Ficha
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredSummaries.length === 0 ? (
                            <tr>
                              <td colSpan={12} className="py-10 text-center text-slate-500">
                                {courseStudents.length === 0
                                  ? 'Todavía no hay estudiantes en este curso. Haz clic en "Registrar estudiante" arriba.'
                                  : 'Ningún estudiante coincide con el filtro seleccionado.'}
                              </td>
                            </tr>
                          ) : (
                            filteredSummaries.map((item, idx) => {
                              const meta = STANDING_META[item.grades.standing];
                              return (
                                <tr
                                  key={item.student.id}
                                  className="hover:bg-[#F7F9FC] transition-colors"
                                >
                                  <td className="py-3 px-4 font-mono text-slate-400">{idx + 1}</td>
                                  <td className="py-3 px-3">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedStudentId(item.student.id)}
                                      className="text-left group cursor-pointer"
                                    >
                                      <p className="font-bold text-[#0B1F3A] group-hover:text-[#1D63FF] group-hover:underline">
                                        {item.student.fullName}
                                      </p>
                                      <p className="text-[11px] text-slate-500">
                                        {item.student.email || item.student.documentId || 'Clic para abrir expediente completo'}
                                      </p>
                                    </button>
                                  </td>
                                  <td className="py-3 px-3 text-slate-600">
                                    <p className="font-medium text-[#0F172A]">
                                      {item.student.guardianName || '—'}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      {item.student.guardianPhone || item.student.guardianEmail || ''}
                                    </p>
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    {item.birthday.hasBirthDate ? (
                                      <div>
                                        <span className="text-slate-700 font-medium">
                                          {item.birthday.monthDayLabel}
                                        </span>
                                        {item.birthday.isToday && (
                                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                            ¡HOY!
                                          </span>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-2.5 text-center font-mono text-slate-600">
                                    {formatGrade(item.grades.periodAverages.P1)}
                                  </td>
                                  <td className="py-3 px-2.5 text-center font-mono text-slate-600">
                                    {formatGrade(item.grades.periodAverages.P2)}
                                  </td>
                                  <td className="py-3 px-2.5 text-center font-mono text-slate-600">
                                    {formatGrade(item.grades.periodAverages.P3)}
                                  </td>
                                  <td className="py-3 px-2.5 text-center font-mono text-slate-600">
                                    {formatGrade(item.grades.periodAverages.P4)}
                                  </td>
                                  <td className="py-3 px-3 text-right whitespace-nowrap">
                                    <span className={`font-mono font-bold text-sm ${meta.textClass}`}>
                                      {formatGrade(item.grades.average)}
                                    </span>
                                    {item.grades.evaluatedWeight > 0 && (
                                      <p className="text-[10px] font-mono text-slate-400">
                                        {item.grades.evaluatedWeight}%
                                      </p>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 text-center whitespace-nowrap font-mono">
                                    {item.attendance.attendancePct !== null ? (
                                      <div>
                                        <span className="font-semibold text-[#0B1F3A]">
                                          {item.attendance.attendancePct}%
                                        </span>
                                        <p className="text-[10px] text-slate-400">
                                          {item.attendance.absent} fallas
                                        </p>
                                      </div>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <span
                                      className={`inline-flex px-2 py-0.5 rounded-lg text-[11px] font-bold border ${meta.badgeClass}`}
                                    >
                                      {meta.shortLabel}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4 text-right whitespace-nowrap print:hidden">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedStudentTab('notas');
                                          setSelectedStudentId(item.student.id);
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-semibold hover:bg-[#1D63FF] cursor-pointer"
                                      >
                                        Abrir ficha
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedStudentTab('qr');
                                          setSelectedStudentId(item.student.id);
                                        }}
                                        className="p-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer"
                                        title="Ver y compartir QR del boletín individual"
                                      >
                                        <QrCode className="w-3.5 h-3.5" />
                                      </button>
                                      {activeCourse && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            exportStudentReportToPdf({
                                              student: item.student,
                                              course: activeCourse,
                                              teacherName: profile.displayName,
                                              institution: profile.institution,
                                              periodFilter,
                                            })
                                          }
                                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-100 cursor-pointer"
                                          title="Descargar informe PDF individual"
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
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

              {/* TAB 2: TOMAR ASISTENCIA DEL CURSO */}
              {activeTab === 'asistencia' && (
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                    <div className="flex flex-wrap items-center gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Fecha de clase
                        </label>
                        <input
                          type="date"
                          value={batchDate}
                          onChange={(e) => setBatchDate(e.target.value)}
                          className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs font-semibold text-[#0B1F3A]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleMarkAllPresent}
                        className="mt-4 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                      >
                        Marcar todos presentes
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={saving || courseStudents.filter((s) => s.status === 'activo').length === 0}
                      onClick={() => void handleSaveBatchAttendance()}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] disabled:opacity-50 cursor-pointer"
                    >
                      <CalendarCheck className="w-4 h-4" />
                      <span>{saving ? 'Guardando...' : 'Guardar asistencia del grupo'}</span>
                    </button>
                  </div>

                  {courseStudents.filter((s) => s.status === 'activo').length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      Registra estudiantes activos en este curso para tomar asistencia.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {courseStudents
                        .filter((s) => s.status === 'activo')
                        .map((s, idx) => {
                          const current = batchStatuses[s.id] || { status: 'presente', note: '' };
                          return (
                            <div
                              key={s.id}
                              className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#0B1F3A]">
                                  {idx + 1}. {s.fullName}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {(
                                  [
                                    { id: 'presente', label: 'Presente', active: 'bg-emerald-600 text-white border-emerald-600' },
                                    { id: 'ausente', label: 'Falla', active: 'bg-red-600 text-white border-red-600' },
                                    { id: 'tardanza', label: 'Tardanza', active: 'bg-amber-500 text-white border-amber-500' },
                                    { id: 'excusa', label: 'Excusa', active: 'bg-[#1D63FF] text-white border-[#1D63FF]' },
                                  ] as { id: AttendanceStatus; label: string; active: string }[]
                                ).map((btn) => (
                                  <button
                                    key={btn.id}
                                    type="button"
                                    onClick={() =>
                                      setBatchStatuses((prev) => ({
                                        ...prev,
                                        [s.id]: { ...current, status: btn.id },
                                      }))
                                    }
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                      current.status === btn.id
                                        ? btn.active
                                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'
                                    }`}
                                  >
                                    {btn.label}
                                  </button>
                                ))}
                                <input
                                  type="text"
                                  maxLength={200}
                                  value={current.note}
                                  onChange={(e) =>
                                    setBatchStatuses((prev) => ({
                                      ...prev,
                                      [s.id]: { ...current, note: e.target.value },
                                    }))
                                  }
                                  placeholder="Observación..."
                                  className="px-3 py-1.5 rounded-lg bg-[#F7F9FC] border border-slate-200 text-xs w-44"
                                />
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: ALERTAS Y ESTADÍSTICAS EXACTAS */}
              {activeTab === 'estadisticas' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* Failing & At Risk Alert Panel */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5 text-red-600" />
                      <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                        Estudiantes que van perdiendo ({courseStats.failingStudents.length})
                      </h3>
                    </div>
                    {courseStats.failingStudents.length === 0 ? (
                      <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                        ¡Excelente! Ningún estudiante va perdiendo en este momento en{' '}
                        <strong>{activeCourse?.name}</strong>.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {courseStats.failingStudents.map((item) => {
                          const waDigits = item.student.guardianPhone.replace(/[^0-9]/g, '');
                          const waNum = waDigits.length === 10 ? `57${waDigits}` : waDigits;
                          return (
                            <div
                              key={item.student.id}
                              className="p-3.5 rounded-xl bg-red-50/70 border border-red-200 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-red-900 truncate">
                                  {item.student.fullName}
                                </p>
                                <p className="text-xs text-red-800 mt-0.5">
                                  Promedio:{' '}
                                  <strong className="font-mono">
                                    {formatGrade(item.grades.average)}
                                  </strong>{' '}
                                  · Fallas: <strong>{item.attendance.absent}</strong>
                                  {item.grades.neededToPass !== null &&
                                    item.grades.evaluatedWeight < 100 && (
                                      <>
                                        {' '}
                                        · Necesita:{' '}
                                        <strong>
                                          {item.grades.neededToPass > 5
                                            ? 'Recuperación'
                                            : item.grades.neededToPass.toFixed(2)}
                                        </strong>
                                      </>
                                    )}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {waNum && (
                                  <a
                                    href={`https://wa.me/${waNum}?text=${encodeURIComponent(
                                      `Hola ${item.student.guardianName || ''}, le escribo como docente de ${activeCourse?.subject} sobre el rendimiento de ${item.student.fullName}.`
                                    )}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                                    title="Contactar acudiente por WhatsApp"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedStudentId(item.student.id)}
                                  className="px-3 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800 cursor-pointer"
                                >
                                  Ver ficha
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Exact Distribution Breakdown */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                      Distribución exacta del curso
                    </h3>
                    <div className="space-y-3">
                      {[
                        {
                          label: 'Desempeño Superior (4.5 – 5.0)',
                          count: courseStats.superiorCount,
                          barColor: 'bg-emerald-600',
                        },
                        {
                          label: `Aprobado (${((activeCourse?.passingGrade ?? 3) + 0.5).toFixed(1)} – 4.49)`,
                          count: Math.max(0, courseStats.passingCount - courseStats.superiorCount - courseStats.atRiskCount),
                          barColor: 'bg-[#1D63FF]',
                        },
                        {
                          label: `En Riesgo (${(activeCourse?.passingGrade ?? 3).toFixed(1)} – ${((activeCourse?.passingGrade ?? 3) + 0.49).toFixed(2)})`,
                          count: courseStats.atRiskCount,
                          barColor: 'bg-amber-500',
                        },
                        {
                          label: `Va Perdiendo (< ${(activeCourse?.passingGrade ?? 3).toFixed(1)})`,
                          count: courseStats.failingCount,
                          barColor: 'bg-red-600',
                        },
                        {
                          label: 'Sin notas registradas',
                          count: courseStats.noGradesCount,
                          barColor: 'bg-slate-400',
                        },
                      ].map((row) => {
                        const pct =
                          courseStats.activeStudents > 0
                            ? Math.round((row.count / courseStats.activeStudents) * 100)
                            : 0;
                        return (
                          <div key={row.label} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-slate-700">{row.label}</span>
                              <span className="font-mono font-bold text-[#0B1F3A]">
                                {row.count} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${row.barColor}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: CUMPLEAÑOS Y DIRECTORIO */}
              {activeTab === 'cumpleanos' && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {MONTH_NAMES.map((mName, index) => {
                    const monthItems = birthdaysByMonth[index + 1] || [];
                    const isCurrentMonth = new Date().getMonth() === index;
                    return (
                      <div
                        key={mName}
                        className={`bg-white border rounded-2xl p-4 space-y-2.5 ${
                          isCurrentMonth ? 'border-[#C89B3C] ring-1 ring-[#C89B3C]/30' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                          <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                            {mName}
                            {isCurrentMonth && (
                              <span className="ml-2 text-[10px] font-semibold text-[#0891B2]">
                                Mes actual
                              </span>
                            )}
                          </h3>
                          <span className="font-mono text-xs text-slate-400">
                            {monthItems.length}
                          </span>
                        </div>
                        {monthItems.length === 0 ? (
                          <p className="text-xs text-slate-400 italic py-2">
                            Sin cumpleaños registrados
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {monthItems.map((item) => (
                              <button
                                key={item.student.id}
                                type="button"
                                onClick={() => setSelectedStudentId(item.student.id)}
                                className="w-full text-left p-2.5 rounded-xl bg-[#F7F9FC] hover:bg-blue-50/70 transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-[#0B1F3A] truncate">
                                    {item.student.fullName}
                                  </span>
                                  <span className="text-[11px] font-mono font-semibold text-[#0891B2] shrink-0">
                                    Día {parseInt(item.student.birthDate.split('-')[2], 10)}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                                  {item.birthday.age !== null ? `${item.birthday.age} años` : ''}
                                  {item.student.guardianName
                                    ? ` · Acudiente: ${item.student.guardianName}`
                                    : ''}
                                </p>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* MODAL: CREATE / EDIT COURSE */}
      {showCourseModal && (
        <div className="fixed inset-0 z-50 bg-[#061325]/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="bg-[#0B1F3A] text-white px-5 py-4 flex items-center justify-between border-b-2 border-[#C89B3C]">
              <h2 className="font-display text-base font-bold">
                {editingCourse ? 'Configurar curso' : 'Crear nuevo curso / grupo'}
              </h2>
              <button
                type="button"
                onClick={() => setShowCourseModal(false)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSubmitCourse(e)} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                  Nombre del curso o grupo *
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  placeholder="Ej: 6°A, 11°B, Mecánica Nocturna, Grupo SENA 01..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                  Asignatura o especialidad *
                </label>
                <input
                  type="text"
                  required
                  list="course-subjects-list"
                  maxLength={100}
                  value={courseSubject}
                  onChange={(e) => setCourseSubject(e.target.value)}
                  placeholder="Selecciona o escribe cualquier materia..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                />
                <datalist id="course-subjects-list">
                  {selectableSubjects.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Nivel educativo
                  </label>
                  <select
                    value={courseLevel}
                    onChange={(e) => setCourseLevel(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                  >
                    {EDUCATION_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Año lectivo
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    value={courseYear}
                    onChange={(e) => setCourseYear(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                  Nota mínima aprobatoria (escala 1.0 a 5.0)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="1"
                  max="5"
                  required
                  value={coursePassingGrade}
                  onChange={(e) => setCoursePassingGrade(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm font-mono"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                {editingCourse ? (
                  !confirmDeleteCourse ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCourse(true)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar curso</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDeleteCourse()}
                      className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Confirmar borrar curso y alumnos
                    </button>
                  )
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCourseModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !courseName.trim()}
                    className="px-4 py-2 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? 'Guardando...' : 'Guardar curso'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT STUDENT (UN SOLO REGISTRO COMPLETO) */}
      {showStudentModal && (
        <div className="fixed inset-0 z-50 bg-[#061325]/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl my-6">
            <div className="bg-[#0B1F3A] text-white px-5 py-4 flex items-center justify-between border-b-2 border-[#C89B3C]">
              <h2 className="font-display text-base font-bold">
                {editingStudent
                  ? `Editar ficha: ${editingStudent.fullName}`
                  : 'Registrar nuevo estudiante (ficha completa)'}
              </h2>
              <button
                type="button"
                onClick={() => setShowStudentModal(false)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleSubmitStudent(e)}
              className="p-5 space-y-5 max-h-[82vh] overflow-y-auto"
            >
              {/* Section 1: Student info */}
              <div className="space-y-3">
                <p className="text-xs font-bold text-[#0891B2] uppercase tracking-wide">
                  1. Datos del Estudiante y Cumpleaños
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Nombre completo *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={studentForm.fullName}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, fullName: e.target.value }))
                      }
                      placeholder="Ej: Juan Andrés Sánchez"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Curso / Grupo *
                    </label>
                    <select
                      required
                      value={studentForm.courseId}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, courseId: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · {c.subject}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Documento / Código (opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={studentForm.documentId}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, documentId: e.target.value }))
                      }
                      placeholder="Ej: TI 1025448899"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Fecha de nacimiento (Cumpleaños)
                    </label>
                    <input
                      type="date"
                      value={studentForm.birthDate}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, birthDate: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Estado de matrícula
                    </label>
                    <select
                      value={studentForm.status || 'activo'}
                      onChange={(e) =>
                        setStudentForm((p) => ({
                          ...p,
                          status: e.target.value as 'activo' | 'retirado',
                        }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                    >
                      <option value="activo">Activo</option>
                      <option value="retirado">Retirado</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Correo del estudiante
                    </label>
                    <input
                      type="email"
                      maxLength={200}
                      value={studentForm.email}
                      onChange={(e) => setStudentForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder="estudiante@correo.com"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Teléfono del estudiante
                    </label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={studentForm.phone}
                      onChange={(e) => setStudentForm((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="300 000 0000"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Guardian info */}
              <div className="space-y-3 pt-3 border-t border-slate-200">
                <p className="text-xs font-bold text-[#0891B2] uppercase tracking-wide">
                  2. Datos del Acudiente / Contacto de Emergencia
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Nombre del acudiente
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={studentForm.guardianName}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, guardianName: e.target.value }))
                      }
                      placeholder="Ej: María Fernanda López"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Parentesco
                    </label>
                    <select
                      value={studentForm.guardianRelation}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, guardianRelation: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                    >
                      <option value="Madre">Madre</option>
                      <option value="Padre">Padre</option>
                      <option value="Abuelo/a">Abuelo/a</option>
                      <option value="Tío/a">Tío/a</option>
                      <option value="Hermano/a">Hermano/a</option>
                      <option value="Acudiente / Tutor">Acudiente / Tutor</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Teléfono / WhatsApp del acudiente
                    </label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={studentForm.guardianPhone}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, guardianPhone: e.target.value }))
                      }
                      placeholder="310 000 0000"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                      Correo electrónico del acudiente
                    </label>
                    <input
                      type="email"
                      maxLength={200}
                      value={studentForm.guardianEmail}
                      onChange={(e) =>
                        setStudentForm((p) => ({ ...p, guardianEmail: e.target.value }))
                      }
                      placeholder="acudiente@correo.com"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: General notes */}
              <div className="space-y-1.5 pt-3 border-t border-slate-200">
                <label className="block text-xs font-semibold text-[#0B1F3A]">
                  Observación general / alerta médica o pedagógica (opcional)
                </label>
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={studentForm.notes}
                  onChange={(e) => setStudentForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Ej: Requiere ubicación en primera fila, alergias, plan de apoyo o talento destacado..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowStudentModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || !studentForm.fullName.trim()}
                  className="px-5 py-2.5 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] disabled:opacity-50 cursor-pointer"
                >
                  {saving
                    ? 'Guardando...'
                    : editingStudent
                    ? 'Guardar cambios'
                    : 'Registrar estudiante'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
