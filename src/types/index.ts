import type { Timestamp } from 'firebase/firestore';

export type ModuleType = 'clase' | 'taller' | 'evaluacion' | 'presentacion' | 'guia';

export type DifficultyLevel = 'Básica' | 'Intermedia' | 'Avanzada';

export type LicenseStatus = 'trial' | 'lifetime' | 'revoked';

export type LicenseType = 'lifetime' | 'pack';

export type PaymentMethod =
  | 'Nequi'
  | 'Daviplata'
  | 'Bancolombia'
  | 'Efectivo'
  | 'Transferencia'
  | 'Otro';

export type SalePaymentStatus = 'paid' | 'pending' | 'refunded';

export type AppSection =
  | 'inicio'
  | 'clase'
  | 'taller'
  | 'evaluacion'
  | 'presentacion'
  | 'guia'
  | 'calificador'
  | 'estudiantes'
  | 'asistente'
  | 'biblioteca'
  | 'perfil'
  | 'soporte'
  | 'admin';

export interface ActivityConfig {
  subject: string;
  topic: string;
  level: string;
  studentAge: string;
  studentCount: number;
  duration: string;
  difficulty: DifficultyLevel;
  learningObjective: string;
  extraInstructions: string;
}

export interface DiagramNode {
  label: string;
  detail: string;
}

export interface EducationalDiagram {
  title: string;
  subtitle: string;
  nodes: DiagramNode[];
}

export interface ClassContent {
  title: string;
  summary: string;
  estimatedDuration: string;
  objectives: string[];
  introduction: string;
  explanations: {
    heading: string;
    explanation: string;
    keyPoints: string[];
  }[];
  examples: {
    title: string;
    scenario: string;
    walkthrough: string;
  }[];
  activities: {
    name: string;
    duration: string;
    modality: string;
    instructions: string;
  }[];
  materialsNeeded: string[];
  conclusion: string;
  diagram: EducationalDiagram;
}

export interface WorkshopContent {
  title: string;
  introduction: string;
  generalInstructions: string[];
  estimatedDuration: string;
  exercises: {
    number: number;
    category: string;
    prompt: string;
    responseLines: number;
    points: number;
  }[];
  rubric: {
    criterion: string;
    excellent: string;
    good: string;
    needsWork: string;
  }[];
  answerKey: {
    exerciseNumber: number;
    solution: string;
    teacherTip: string;
  }[];
  diagram: EducationalDiagram;
}

export interface EvaluationContent {
  title: string;
  instructions: string;
  totalPoints: number;
  estimatedDuration: string;
  multipleChoice: {
    number: number;
    question: string;
    options: string[];
    correctOption: string;
    explanation: string;
    points: number;
  }[];
  trueFalse: {
    number: number;
    statement: string;
    answer: boolean;
    justification: string;
    points: number;
  }[];
  openQuestions: {
    number: number;
    question: string;
    expectedAnswer: string;
    gradingCriteria: string;
    responseLines: number;
    points: number;
  }[];
  diagram: EducationalDiagram;
}

export interface PresentationContent {
  title: string;
  subtitle: string;
  estimatedDuration: string;
  slides: {
    slideNumber: number;
    title: string;
    layout: 'portada' | 'objetivos' | 'contenido' | 'ejemplo' | 'actividad' | 'cierre';
    bullets: string[];
    visualSuggestion: string;
    speakerNotes: string;
  }[];
  diagram: EducationalDiagram;
}

export interface LearningGuideContent {
  title: string;
  subtitle: string;
  estimatedDuration: string;
  introduction: string;
  learningGoals: string[];
  conceptualSections: {
    title: string;
    body: string;
    summaryTable?: {
      headers: string[];
      rows: string[][];
    };
  }[];
  guidedPractice: {
    number: number;
    prompt: string;
    responseLines: number;
  }[];
  selfAssessment: string[];
  recommendedResources: string[];
  diagram: EducationalDiagram;
}

export type MaterialContent =
  | ClassContent
  | WorkshopContent
  | EvaluationContent
  | PresentationContent
  | LearningGuideContent;

export interface EducationalMaterial {
  id: string;
  ownerId: string;
  type: ModuleType;
  title: string;
  subject: string;
  topic: string;
  level: string;
  studentAge: string;
  studentCount: number;
  duration: string;
  difficulty: DifficultyLevel;
  learningObjective: string;
  extraInstructions: string;
  content: MaterialContent;
  favorite: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  institution: string;
  defaultLevel: string;
  phone?: string;
  customSubjects: string[];
  role: 'teacher' | 'admin';
  licenseStatus: LicenseStatus;
  licenseCode: string;
  lastPackCode: string;
  aiMonthlyLimit: number;
  aiBonusCredits: number;
  aiUsedCount: number;
  usageCycleKey?: string;
  preferredTheme?: string;
  activeDeviceId?: string;
  activeDeviceLabel?: string;
  deviceSwitchCount?: number;
  trialUnlocked?: boolean;
  trialTokenUsed?: string;
  licenseActivatedAt?: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ServerTimeInfo {
  serverNowMs: number;
  serverNowIso: string;
  currentCycleKey: string;
  nextRenewalIso: string;
  nextRenewalLabel: string;
  timezone: 'UTC';
}

export interface CommercialLicense {
  code: string;
  type: LicenseType;
  status: 'available' | 'active' | 'revoked';
  monthlyLimit: number;
  bonusCredits: number;
  priceCop: number;
  notes: string;
  reservedEmail?: string;
  buyerName?: string;
  buyerPhone?: string;
  paymentMethod?: PaymentMethod;
  paymentStatus?: SalePaymentStatus;
  assignedToUid: string;
  assignedToEmail: string;
  createdByUid: string;
  activatedAt?: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface AdminClientRecord {
  id: string;
  linkedUid: string;
  fullName: string;
  email: string;
  phone: string;
  institution: string;
  active: boolean;
  monthlyFeeCop: number;
  paymentMethod: PaymentMethod;
  paidMonths: string[];
  notes: string;
  createdByUid: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface AssistantMessage {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  text: string;
  subject: string;
  createdAt: Timestamp | null;
}

export interface UsageLog {
  id: string;
  ownerId: string;
  moduleType: ModuleType | 'asistente';
  subject: string;
  level: string;
  createdAt: Timestamp | null;
}

export interface SystemConfig {
  trialLimit: number;
  lifetimeMonthlyLimit: number;
  defaultPackCredits: number;
  lifetimePriceCop: number;
  packPriceCop: number;
  requireLicenseToUse?: boolean;
  trialLinkEnabled?: boolean;
  trialLinkToken?: string;
  updatedAt?: Timestamp | null;
}

export interface AdminSecurityConfig {
  uid: string;
  passHash: string;
  passSalt: string;
  passVersion: number;
  failedAttempts: number;
  lockedUntilMs: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type QrSecretMode = 'pin' | 'password';

export interface QrSecurityConfig {
  uid: string;
  pinHash: string;
  pinSalt: string;
  secretMode: QrSecretMode;
  pinVersion: number;
  maxAttempts: number;
  lockoutMinutes: number;
  failedAttempts: number;
  lockedUntilMs: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface EvaluationQr {
  qrToken: string;
  evaluationId: string;
  ownerId: string;
  evaluationTitle: string;
  subject: string;
  level: string;
  status: 'active' | 'revoked';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface GradingItemResult {
  section: 'multipleChoice' | 'trueFalse' | 'openQuestion';
  number: number;
  studentAnswer: string;
  expectedAnswer: string;
  pointsEarned: number;
  maxPoints: number;
  isCorrect: boolean;
  feedback: string;
}

export interface GradingRecord {
  id: string;
  ownerId: string;
  evaluationId: string;
  qrToken: string;
  evaluationTitle: string;
  subject: string;
  studentLabel: string;
  scoreEarned: number;
  totalPoints: number;
  percentage: number;
  gradeScale5: number;
  overallFeedback: string;
  itemResults: GradingItemResult[];
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type QrAuditEventType =
  | 'pin_configured'
  | 'pin_changed'
  | 'pin_reset_reauth'
  | 'pin_verify_success'
  | 'pin_verify_failed'
  | 'lockout_triggered'
  | 'qr_generated'
  | 'qr_revoked'
  | 'qr_scanned_valid'
  | 'qr_scan_denied'
  | 'grading_completed';

export interface QrAuditLog {
  id: string;
  ownerId: string;
  eventType: QrAuditEventType;
  severity: 'info' | 'warning' | 'alert';
  qrToken: string;
  details: string;
  createdAt: Timestamp | null;
}

export interface AiGradeResponse {
  detectedStudentName?: string;
  scoreEarned: number;
  totalPoints: number;
  percentage: number;
  gradeScale5: number;
  overallFeedback: string;
  itemResults: GradingItemResult[];
}

// ============================================================
// STUDENT ORGANIZER, GRADEBOOK, ATTENDANCE & BIRTHDAYS
// ============================================================

export type GradeCategory =
  | 'examen'
  | 'evaluacion'
  | 'tarea'
  | 'taller'
  | 'quiz'
  | 'participacion'
  | 'proyecto';

export type AcademicPeriod = 'P1' | 'P2' | 'P3' | 'P4';

export type AttendanceStatus = 'presente' | 'ausente' | 'tardanza' | 'excusa';

export type ObservationType = 'academica' | 'convivencia' | 'positiva' | 'acudiente';

export type AcademicStanding = 'superior' | 'aprobado' | 'riesgo' | 'perdiendo' | 'sin_notas';

export interface StudentCourse {
  id: string;
  ownerId: string;
  name: string;
  subject: string;
  level: string;
  academicYear: string;
  passingGrade: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StudentGradeEntry {
  id: string;
  title: string;
  category: GradeCategory;
  period: AcademicPeriod;
  score: number;
  weight: number;
  date: string;
  comment: string;
  sourceQrRecordId?: string;
}

export interface StudentAttendanceEntry {
  id: string;
  date: string;
  status: AttendanceStatus;
  note: string;
}

export interface StudentObservationEntry {
  id: string;
  date: string;
  type: ObservationType;
  text: string;
}

export interface StudentRecord {
  id: string;
  ownerId: string;
  courseId: string;
  fullName: string;
  documentId: string;
  birthDate: string;
  email: string;
  phone: string;
  guardianName: string;
  guardianRelation: string;
  guardianPhone: string;
  guardianEmail: string;
  notes: string;
  grades: StudentGradeEntry[];
  attendance: StudentAttendanceEntry[];
  observations: StudentObservationEntry[];
  status: 'activo' | 'retirado';
  reportShareToken?: string;
  reportShareEnabled?: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StudentReportCardGrade {
  title: string;
  category: GradeCategory;
  period: AcademicPeriod;
  score: number;
  weight: number;
  date: string;
  comment: string;
}

export interface StudentReportCardAttendance {
  date: string;
  status: AttendanceStatus;
}

export interface StudentReportCardObservation {
  date: string;
  type: ObservationType;
  text: string;
}

export interface StudentReportCard {
  shareToken: string;
  studentId: string;
  ownerId: string;
  active: boolean;
  studentName: string;
  courseName: string;
  subject: string;
  level: string;
  academicYear: string;
  institution: string;
  teacherName: string;
  passingGrade: number;
  hasAverage: boolean;
  average: number;
  standing: AcademicStanding;
  evaluatedWeight: number;
  periodAverages: {
    P1: number;
    P2: number;
    P3: number;
    P4: number;
  };
  grades: StudentReportCardGrade[];
  attendanceSummary: {
    total: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    attendancePct: number;
  };
  recentAttendance: StudentReportCardAttendance[];
  observations: StudentReportCardObservation[];
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface OnlineExamMultipleChoiceItem {
  number: number;
  question: string;
  options: string[];
  points: number;
}

export interface OnlineExamTrueFalseItem {
  number: number;
  statement: string;
  points: number;
}

export interface OnlineExamOpenQuestionItem {
  number: number;
  question: string;
  responseLines: number;
  points: number;
}

export interface OnlineExam {
  shareToken: string;
  evaluationId: string;
  ownerId: string;
  active: boolean;
  title: string;
  subject: string;
  level: string;
  institution: string;
  teacherName: string;
  instructions: string;
  estimatedDuration: string;
  totalPoints: number;
  multipleChoice: OnlineExamMultipleChoiceItem[];
  trueFalse: OnlineExamTrueFalseItem[];
  openQuestions: OnlineExamOpenQuestionItem[];
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface OnlineExamResponses {
  multipleChoice: Record<string, string>;
  trueFalse: Record<string, string>;
  openQuestions: Record<string, string>;
}

export interface OnlineExamSubmission {
  id: string;
  shareToken: string;
  evaluationId: string;
  ownerId: string;
  studentName: string;
  studentCode: string;
  responses: OnlineExamResponses;
  status: 'pending' | 'graded';
  gradingRecordId: string;
  scoreEarned: number;
  totalPoints: number;
  percentage: number;
  gradeScale5: number;
  syncedToStudentId: string;
  submittedAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

