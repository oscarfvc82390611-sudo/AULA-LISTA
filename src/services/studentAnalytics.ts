import type {
  AcademicPeriod,
  AcademicStanding,
  AttendanceStatus,
  GradeCategory,
  ObservationType,
  StudentCourse,
  StudentGradeEntry,
  StudentRecord,
} from '../types';

export type PeriodFilter = 'ALL' | AcademicPeriod;

export const GRADE_CATEGORY_LABELS: Record<GradeCategory, string> = {
  examen: 'Examen',
  evaluacion: 'Evaluación',
  tarea: 'Tarea',
  taller: 'Taller',
  quiz: 'Quiz',
  participacion: 'Participación',
  proyecto: 'Proyecto',
};

export const ACADEMIC_PERIODS: { id: AcademicPeriod; label: string; short: string }[] = [
  { id: 'P1', label: 'Período 1', short: 'P1' },
  { id: 'P2', label: 'Período 2', short: 'P2' },
  { id: 'P3', label: 'Período 3', short: 'P3' },
  { id: 'P4', label: 'Período 4', short: 'P4' },
];

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  presente: 'Presente',
  ausente: 'Ausente (Falla)',
  tardanza: 'Tardanza',
  excusa: 'Excusa médica / justificada',
};

export const OBSERVATION_TYPE_LABELS: Record<ObservationType, string> = {
  academica: 'Académica',
  convivencia: 'Convivencia',
  positiva: 'Reconocimiento positivo',
  acudiente: 'Contacto con acudiente',
};

export const STANDING_META: Record<
  AcademicStanding,
  { label: string; shortLabel: string; badgeClass: string; textClass: string }
> = {
  superior: {
    label: 'Desempeño Superior',
    shortLabel: 'Superior',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    textClass: 'text-emerald-700',
  },
  aprobado: {
    label: 'Aprobando',
    shortLabel: 'Aprobando',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    textClass: 'text-[#1D63FF]',
  },
  riesgo: {
    label: 'En Riesgo',
    shortLabel: 'En riesgo',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    textClass: 'text-amber-700',
  },
  perdiendo: {
    label: 'Va Perdiendo',
    shortLabel: 'Perdiendo',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
    textClass: 'text-red-700',
  },
  sin_notas: {
    label: 'Sin notas',
    shortLabel: 'Sin notas',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    textClass: 'text-slate-500',
  },
};

const SPANISH_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export interface BirthdayInfo {
  hasBirthDate: boolean;
  age: number | null;
  formattedDate: string;
  monthDayLabel: string;
  daysUntil: number | null;
  isToday: boolean;
  isWithin15Days: boolean;
  isThisMonth: boolean;
}

export interface StudentGradeStats {
  gradeCount: number;
  average: number | null;
  evaluatedWeight: number;
  weightedContribution: number;
  highestScore: number | null;
  lowestScore: number | null;
  standing: AcademicStanding;
  neededToPass: number | null;
  periodAverages: Record<AcademicPeriod, number | null>;
  categoryAverages: Partial<Record<GradeCategory, number>>;
}

export interface StudentAttendanceStats {
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attendancePct: number | null;
  absencePct: number | null;
}

export interface StudentComputedSummary {
  student: StudentRecord;
  grades: StudentGradeStats;
  attendance: StudentAttendanceStats;
  birthday: BirthdayInfo;
}

export interface CourseComputedStats {
  totalStudents: number;
  activeStudents: number;
  retiredStudents: number;
  evaluatedStudents: number;
  courseAverage: number | null;
  passingCount: number;
  superiorCount: number;
  atRiskCount: number;
  failingCount: number;
  noGradesCount: number;
  passingRatePct: number | null;
  averageAttendancePct: number | null;
  totalAbsences: number;
  upcomingBirthdays: StudentComputedSummary[];
  failingStudents: StudentComputedSummary[];
  summaries: StudentComputedSummary[];
}

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function formatGrade(val: number | null): string {
  if (val === null || Number.isNaN(val)) return '—';
  return val.toFixed(2);
}

export function computeWeightedAverage(entries: StudentGradeEntry[]): {
  average: number | null;
  evaluatedWeight: number;
  weightedContribution: number;
} {
  if (entries.length === 0) {
    return { average: null, evaluatedWeight: 0, weightedContribution: 0 };
  }
  const positiveWeights = entries.filter((g) => g.weight > 0);
  const totalWeight = positiveWeights.reduce((acc, g) => acc + g.weight, 0);

  if (totalWeight > 0) {
    const weightedSum = positiveWeights.reduce((acc, g) => acc + g.score * g.weight, 0);
    const average = round2(weightedSum / totalWeight);
    const weightedContribution = round2(weightedSum / 100);
    return {
      average,
      evaluatedWeight: round2(totalWeight),
      weightedContribution,
    };
  }

  const simpleSum = entries.reduce((acc, g) => acc + g.score, 0);
  return {
    average: round2(simpleSum / entries.length),
    evaluatedWeight: 0,
    weightedContribution: 0,
  };
}

export function classifyStanding(average: number | null, passingGrade: number): AcademicStanding {
  if (average === null) return 'sin_notas';
  if (average < passingGrade) return 'perdiendo';
  if (average < Math.min(5, passingGrade + 0.5)) return 'riesgo';
  if (average >= 4.5) return 'superior';
  return 'aprobado';
}

export function computeStudentGradeStats(
  grades: StudentGradeEntry[],
  passingGrade = 3.0,
  periodFilter: PeriodFilter = 'ALL'
): StudentGradeStats {
  const filtered =
    periodFilter === 'ALL' ? grades : grades.filter((g) => g.period === periodFilter);

  const { average, evaluatedWeight, weightedContribution } = computeWeightedAverage(filtered);

  const periodAverages: Record<AcademicPeriod, number | null> = {
    P1: computeWeightedAverage(grades.filter((g) => g.period === 'P1')).average,
    P2: computeWeightedAverage(grades.filter((g) => g.period === 'P2')).average,
    P3: computeWeightedAverage(grades.filter((g) => g.period === 'P3')).average,
    P4: computeWeightedAverage(grades.filter((g) => g.period === 'P4')).average,
  };

  const categoryBuckets: Partial<Record<GradeCategory, StudentGradeEntry[]>> = {};
  for (const g of filtered) {
    if (!categoryBuckets[g.category]) categoryBuckets[g.category] = [];
    categoryBuckets[g.category]!.push(g);
  }
  const categoryAverages: Partial<Record<GradeCategory, number>> = {};
  (Object.keys(categoryBuckets) as GradeCategory[]).forEach((cat) => {
    const avg = computeWeightedAverage(categoryBuckets[cat] || []).average;
    if (avg !== null) categoryAverages[cat] = avg;
  });

  let highestScore: number | null = null;
  let lowestScore: number | null = null;
  if (filtered.length > 0) {
    highestScore = round2(Math.max(...filtered.map((g) => g.score)));
    lowestScore = round2(Math.min(...filtered.map((g) => g.score)));
  }

  // Exact grade needed in remaining percentage (when evaluatedWeight < 100 and > 0)
  let neededToPass: number | null = null;
  if (evaluatedWeight > 0 && evaluatedWeight < 100) {
    const remainingWeight = 100 - evaluatedWeight;
    const needed = ((passingGrade * 100) - weightedContribution * 100) / remainingWeight;
    neededToPass = round2(Math.max(0, needed));
  }

  return {
    gradeCount: filtered.length,
    average,
    evaluatedWeight,
    weightedContribution,
    highestScore,
    lowestScore,
    standing: classifyStanding(average, passingGrade),
    neededToPass,
    periodAverages,
    categoryAverages,
  };
}

export function computeStudentAttendanceStats(student: StudentRecord): StudentAttendanceStats {
  const list = student.attendance || [];
  const total = list.length;
  let present = 0;
  let absent = 0;
  let late = 0;
  let excused = 0;

  for (const entry of list) {
    if (entry.status === 'presente') present += 1;
    else if (entry.status === 'ausente') absent += 1;
    else if (entry.status === 'tardanza') late += 1;
    else if (entry.status === 'excusa') excused += 1;
  }

  if (total === 0) {
    return { total: 0, present: 0, absent: 0, late: 0, excused: 0, attendancePct: null, absencePct: null };
  }

  // Attended = presente + tardanza (excused is tracked separately; unexcused absence lowers attendance)
  const effectiveAttended = present + late;
  const attendancePct = round2((effectiveAttended / total) * 100);
  const absencePct = round2((absent / total) * 100);

  return {
    total,
    present,
    absent,
    late,
    excused,
    attendancePct,
    absencePct,
  };
}

export function computeBirthdayInfo(birthDate: string, now: Date = new Date()): BirthdayInfo {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
    return {
      hasBirthDate: false,
      age: null,
      formattedDate: 'Sin registrar',
      monthDayLabel: 'Sin fecha',
      daysUntil: null,
      isToday: false,
      isWithin15Days: false,
      isThisMonth: false,
    };
  }

  const [yStr, mStr, dStr] = birthDate.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10); // 1-12
  const day = parseInt(dStr, 10);

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let age = todayStart.getFullYear() - year;
  if (
    todayStart.getMonth() + 1 < month ||
    (todayStart.getMonth() + 1 === month && todayStart.getDate() < day)
  ) {
    age -= 1;
  }
  if (age < 0 || age > 120) age = 0;

  let nextBirthday = new Date(todayStart.getFullYear(), month - 1, day);
  if (nextBirthday.getTime() < todayStart.getTime()) {
    nextBirthday = new Date(todayStart.getFullYear() + 1, month - 1, day);
  }
  const diffMs = nextBirthday.getTime() - todayStart.getTime();
  const daysUntil = Math.round(diffMs / (1000 * 60 * 60 * 24));
  const monthName = SPANISH_MONTHS[month - 1] || '';

  return {
    hasBirthDate: true,
    age,
    formattedDate: `${day} de ${monthName} de ${year}`,
    monthDayLabel: `${day} de ${monthName}`,
    daysUntil,
    isToday: daysUntil === 0,
    isWithin15Days: daysUntil >= 0 && daysUntil <= 15,
    isThisMonth: month === todayStart.getMonth() + 1,
  };
}

export function computeStudentSummary(
  student: StudentRecord,
  passingGrade = 3.0,
  periodFilter: PeriodFilter = 'ALL',
  now: Date = new Date()
): StudentComputedSummary {
  return {
    student,
    grades: computeStudentGradeStats(student.grades || [], passingGrade, periodFilter),
    attendance: computeStudentAttendanceStats(student),
    birthday: computeBirthdayInfo(student.birthDate, now),
  };
}

export function computeCourseStats(
  course: StudentCourse | null,
  students: StudentRecord[],
  periodFilter: PeriodFilter = 'ALL',
  now: Date = new Date()
): CourseComputedStats {
  const passingGrade = course?.passingGrade ?? 3.0;
  const summaries = students.map((s) => computeStudentSummary(s, passingGrade, periodFilter, now));

  const activeSummaries = summaries.filter((s) => s.student.status === 'activo');
  const retiredStudents = summaries.length - activeSummaries.length;

  const evaluated = activeSummaries.filter((s) => s.grades.average !== null);
  const courseAverage =
    evaluated.length > 0
      ? round2(evaluated.reduce((acc, s) => acc + (s.grades.average ?? 0), 0) / evaluated.length)
      : null;

  const superiorCount = activeSummaries.filter((s) => s.grades.standing === 'superior').length;
  const atRiskCount = activeSummaries.filter((s) => s.grades.standing === 'riesgo').length;
  const failingStudents = activeSummaries.filter((s) => s.grades.standing === 'perdiendo');
  const failingCount = failingStudents.length;
  const passingCount = evaluated.filter((s) => (s.grades.average ?? 0) >= passingGrade).length;
  const noGradesCount = activeSummaries.filter((s) => s.grades.standing === 'sin_notas').length;

  const passingRatePct =
    evaluated.length > 0 ? round2((passingCount / evaluated.length) * 100) : null;

  const withAttendance = activeSummaries.filter((s) => s.attendance.attendancePct !== null);
  const averageAttendancePct =
    withAttendance.length > 0
      ? round2(
          withAttendance.reduce((acc, s) => acc + (s.attendance.attendancePct ?? 0), 0) /
            withAttendance.length
        )
      : null;

  const totalAbsences = activeSummaries.reduce((acc, s) => acc + s.attendance.absent, 0);

  const upcomingBirthdays = activeSummaries
    .filter((s) => s.birthday.hasBirthDate && s.birthday.daysUntil !== null && s.birthday.daysUntil <= 30)
    .sort((a, b) => (a.birthday.daysUntil ?? 999) - (b.birthday.daysUntil ?? 999));

  return {
    totalStudents: summaries.length,
    activeStudents: activeSummaries.length,
    retiredStudents,
    evaluatedStudents: evaluated.length,
    courseAverage,
    passingCount,
    superiorCount,
    atRiskCount,
    failingCount,
    noGradesCount,
    passingRatePct,
    averageAttendancePct,
    totalAbsences,
    upcomingBirthdays,
    failingStudents,
    summaries,
  };
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateLocalEntryId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
