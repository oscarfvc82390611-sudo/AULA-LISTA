import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  AiGradeResponse,
  EducationalMaterial,
  EvaluationContent,
  GradingItemResult,
  OnlineExam,
  OnlineExamMultipleChoiceItem,
  OnlineExamOpenQuestionItem,
  OnlineExamResponses,
  OnlineExamSubmission,
  OnlineExamTrueFalseItem,
} from '../types';

// 32-character unambiguous uppercase alphabet (256 % 32 === 0 -> zero modulo bias)
const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ONLINE_EXAM_TOKEN_REGEX = /^EXM-[A-Z0-9]{24,36}$/;

function clampString(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

export function isValidOnlineExamToken(token: string | undefined | null): token is string {
  return typeof token === 'string' && ONLINE_EXAM_TOKEN_REGEX.test(token.trim());
}

/**
 * Generates an unguessable 140-bit online exam share token (`EXM-` + 28 chars).
 */
export function generateOnlineExamToken(): string {
  const bytes = new Uint8Array(28);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return `EXM-${suffix}`;
}

function generateSubmissionId(): string {
  const bytes = new Uint8Array(8);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `sub_${Date.now().toString(36)}_${hex}`;
}

export function buildOnlineExamUrl(shareToken: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://aulalista.app';
  return `${origin}/?examen=${encodeURIComponent(shareToken)}`;
}

export function buildOnlineExamWhatsAppUrl(exam: Pick<OnlineExam, 'shareToken' | 'title' | 'subject' | 'estimatedDuration'>): string {
  const url = buildOnlineExamUrl(exam.shareToken);
  const message = [
    `📝 *Evaluación en línea — ${exam.title}*`,
    `📚 Asignatura: ${exam.subject}`,
    exam.estimatedDuration ? `⏱️ Duración estimada: ${exam.estimatedDuration}` : '',
    '',
    'Ingresa al siguiente enlace desde tu celular o computador, escribe tu nombre completo, responde y toca *Enviar mis respuestas*:',
    url,
  ]
    .filter(Boolean)
    .join('\n');

  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/**
 * Strips ALL answer keys, justifications, rubrics, and teacher notes so the
 * public student snapshot NEVER leaks correct answers.
 */
function buildAnswerKeyFreeSnapshot(params: {
  evaluation: EducationalMaterial;
  teacherName: string;
  institution: string;
  shareToken: string;
  active: boolean;
}) {
  const { evaluation, teacherName, institution, shareToken, active } = params;
  const content = evaluation.content as EvaluationContent;

  const multipleChoice: OnlineExamMultipleChoiceItem[] = (content.multipleChoice || [])
    .slice(0, 40)
    .map((q, idx) => ({
      number: Number(q.number) || idx + 1,
      question: clampString(q.question, 800) || `Pregunta ${idx + 1}`,
      options: Array.isArray(q.options)
        ? q.options.slice(0, 8).map((opt) => clampString(opt, 400))
        : [],
      points: Math.max(0, Math.min(1000, Number(q.points) || 1)),
    }));

  const trueFalse: OnlineExamTrueFalseItem[] = (content.trueFalse || [])
    .slice(0, 40)
    .map((q, idx) => ({
      number: Number(q.number) || idx + 1,
      statement: clampString(q.statement, 800) || `Afirmación ${idx + 1}`,
      points: Math.max(0, Math.min(1000, Number(q.points) || 1)),
    }));

  const openQuestions: OnlineExamOpenQuestionItem[] = (content.openQuestions || [])
    .slice(0, 25)
    .map((q, idx) => ({
      number: Number(q.number) || idx + 1,
      question: clampString(q.question, 1000) || `Pregunta abierta ${idx + 1}`,
      responseLines: Math.max(2, Math.min(12, Number(q.responseLines) || 4)),
      points: Math.max(0, Math.min(1000, Number(q.points) || 1)),
    }));

  const computedTotal =
    multipleChoice.reduce((sum, q) => sum + q.points, 0) +
    trueFalse.reduce((sum, q) => sum + q.points, 0) +
    openQuestions.reduce((sum, q) => sum + q.points, 0);

  const totalPoints = Math.max(
    1,
    Math.min(10000, Number(content.totalPoints) > 0 ? Number(content.totalPoints) : computedTotal || 100)
  );

  return {
    shareToken,
    evaluationId: evaluation.id,
    ownerId: evaluation.ownerId,
    active: Boolean(active),
    title: clampString(evaluation.title || content.title, 200) || 'Evaluación en línea',
    subject: clampString(evaluation.subject, 100) || 'General',
    level: clampString(evaluation.level, 80) || 'General',
    institution: clampString(institution, 160),
    teacherName: clampString(teacherName, 120),
    instructions: clampString(content.instructions, 1500),
    estimatedDuration: clampString(content.estimatedDuration || evaluation.duration, 60),
    totalPoints,
    multipleChoice,
    trueFalse,
    openQuestions,
  };
}

export async function publishOrSyncOnlineExam(params: {
  evaluation: EducationalMaterial;
  teacherName: string;
  institution: string;
  existingExam?: OnlineExam | null;
  active?: boolean;
}): Promise<OnlineExam> {
  const { evaluation, teacherName, institution, existingExam, active = true } = params;
  const shareToken = existingExam?.shareToken || generateOnlineExamToken();
  const path = `onlineExams/${shareToken}`;
  const snapshot = buildAnswerKeyFreeSnapshot({
    evaluation,
    teacherName,
    institution,
    shareToken,
    active,
  });

  try {
    const ref = doc(db, 'onlineExams', shareToken);
    if (existingExam) {
      await updateDoc(ref, {
        active: snapshot.active,
        title: snapshot.title,
        subject: snapshot.subject,
        level: snapshot.level,
        institution: snapshot.institution,
        teacherName: snapshot.teacherName,
        instructions: snapshot.instructions,
        estimatedDuration: snapshot.estimatedDuration,
        totalPoints: snapshot.totalPoints,
        multipleChoice: snapshot.multipleChoice,
        trueFalse: snapshot.trueFalse,
        openQuestions: snapshot.openQuestions,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...snapshot,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const fresh = await getDoc(ref);
    if (fresh.exists()) {
      return fresh.data() as OnlineExam;
    }
    return {
      ...snapshot,
      createdAt: existingExam?.createdAt ?? null,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, existingExam ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function setOnlineExamActive(shareToken: string, active: boolean): Promise<void> {
  const path = `onlineExams/${shareToken}`;
  try {
    await updateDoc(doc(db, 'onlineExams', shareToken), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listTeacherOnlineExams(uid: string): Promise<OnlineExam[]> {
  const path = 'onlineExams';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as OnlineExam)
      .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPublicOnlineExam(
  shareToken: string
): Promise<{ status: 'ok'; exam: OnlineExam } | { status: 'invalid' } | { status: 'closed' }> {
  const clean = String(shareToken || '').trim();
  if (!isValidOnlineExamToken(clean)) {
    return { status: 'invalid' };
  }
  try {
    const snap = await getDoc(doc(db, 'onlineExams', clean));
    if (!snap.exists()) {
      return { status: 'closed' };
    }
    const exam = snap.data() as OnlineExam;
    if (!exam.active) {
      return { status: 'closed' };
    }
    return { status: 'ok', exam };
  } catch {
    // Firestore denies unauthenticated reads when active === false or doc doesn't exist
    return { status: 'closed' };
  }
}

function sanitizeResponsesMap(
  source: Record<string, string>,
  maxEntries: number,
  maxValueLen: number
): Record<string, string> {
  const result: Record<string, string> = {};
  const entries = Object.entries(source || {}).slice(0, maxEntries);
  for (const [k, v] of entries) {
    const cleanKey = clampString(k, 16);
    const cleanVal = clampString(v, maxValueLen);
    if (cleanKey && cleanVal) {
      result[cleanKey] = cleanVal;
    }
  }
  return result;
}

export async function submitOnlineExamResponses(params: {
  exam: OnlineExam;
  studentName: string;
  studentCode?: string;
  responses: OnlineExamResponses;
}): Promise<string> {
  const { exam, studentName, studentCode = '', responses } = params;
  const cleanName = clampString(studentName, 120);
  if (cleanName.length < 2) {
    throw new Error('Escribe tu nombre completo antes de enviar el examen.');
  }

  const submissionId = generateSubmissionId();
  const safeResponses: OnlineExamResponses = {
    multipleChoice: sanitizeResponsesMap(responses.multipleChoice, 40, 200),
    trueFalse: sanitizeResponsesMap(responses.trueFalse, 40, 20),
    openQuestions: sanitizeResponsesMap(responses.openQuestions, 25, 2500),
  };

  try {
    await setDoc(doc(db, 'onlineExamSubmissions', submissionId), {
      shareToken: exam.shareToken,
      evaluationId: exam.evaluationId,
      ownerId: exam.ownerId,
      studentName: cleanName,
      studentCode: clampString(studentCode, 40),
      responses: safeResponses,
      status: 'pending',
      gradingRecordId: '',
      scoreEarned: 0,
      totalPoints: Number(exam.totalPoints) || 0,
      percentage: 0,
      gradeScale5: 0,
      syncedToStudentId: '',
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return submissionId;
  } catch {
    throw new Error(
      'No se pudieron enviar tus respuestas. Es posible que el profesor ya haya cerrado el examen o haya fallado tu conexión a internet.'
    );
  }
}

export async function listTeacherOnlineSubmissions(uid: string): Promise<OnlineExamSubmission[]> {
  const path = 'onlineExamSubmissions';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OnlineExamSubmission, 'id'>),
      }))
      .sort((a, b) => (b.submittedAt?.toMillis?.() ?? 0) - (a.submittedAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function markSubmissionGraded(
  submissionId: string,
  params: {
    gradingRecordId: string;
    scoreEarned: number;
    totalPoints: number;
    percentage: number;
    gradeScale5: number;
  }
): Promise<void> {
  const path = `onlineExamSubmissions/${submissionId}`;
  try {
    await updateDoc(doc(db, 'onlineExamSubmissions', submissionId), {
      status: 'graded',
      gradingRecordId: clampString(params.gradingRecordId, 128),
      scoreEarned: Math.max(0, Math.min(10000, Number(params.scoreEarned) || 0)),
      totalPoints: Math.max(0, Math.min(10000, Number(params.totalPoints) || 0)),
      percentage: Math.max(0, Math.min(100, Number(params.percentage) || 0)),
      gradeScale5: Math.max(0, Math.min(5, Number(params.gradeScale5) || 0)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markSubmissionSyncedToStudent(
  submissionId: string,
  studentId: string
): Promise<void> {
  const path = `onlineExamSubmissions/${submissionId}`;
  try {
    await updateDoc(doc(db, 'onlineExamSubmissions', submissionId), {
      syncedToStudentId: clampString(studentId, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOnlineSubmission(submissionId: string): Promise<void> {
  const path = `onlineExamSubmissions/${submissionId}`;
  try {
    await deleteDoc(doc(db, 'onlineExamSubmissions', submissionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function normalizeChoiceLetter(val: string): string {
  const trimmed = String(val || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/^([A-Za-z])[\).\-\s:]/);
  if (match) return match[1].toUpperCase();
  if (trimmed.length === 1 && /^[A-Za-z]$/.test(trimmed)) return trimmed.toUpperCase();
  return trimmed.toLowerCase();
}

function normalizeTrueFalseValue(val: string): boolean | null {
  const clean = String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (clean === 'v' || clean === 'verdadero' || clean === 'true' || clean === 'si') return true;
  if (clean === 'f' || clean === 'falso' || clean === 'false' || clean === 'no') return false;
  return null;
}

/**
 * Instant deterministic auto-grader for evaluations without open questions (0 AI credits!).
 * Returns null if the evaluation contains open questions that require AI rubric grading.
 */
export function tryGradeObjectiveOnlyLocally(
  evaluationContent: EvaluationContent,
  responses: OnlineExamResponses
): AiGradeResponse | null {
  const openQs = evaluationContent.openQuestions || [];
  if (openQs.length > 0) {
    return null;
  }

  const itemResults: GradingItemResult[] = [];
  let scoreEarned = 0;
  let totalPoints = 0;

  for (const q of evaluationContent.multipleChoice || []) {
    const maxPts = Math.max(0, Number(q.points) || 1);
    totalPoints += maxPts;
    const studentRaw = responses.multipleChoice?.[String(q.number)] || '';
    const expectedRaw = q.correctOption || '';
    const isCorrect =
      Boolean(studentRaw) &&
      (normalizeChoiceLetter(studentRaw) === normalizeChoiceLetter(expectedRaw) ||
        studentRaw.trim().toLowerCase() === expectedRaw.trim().toLowerCase());
    const earned = isCorrect ? maxPts : 0;
    scoreEarned += earned;
    itemResults.push({
      section: 'multipleChoice',
      number: q.number,
      studentAnswer: studentRaw || 'Sin respuesta',
      expectedAnswer: expectedRaw,
      pointsEarned: earned,
      maxPoints: maxPts,
      isCorrect,
      feedback: isCorrect
        ? 'Respuesta correcta.'
        : q.explanation
          ? `Incorrecta. ${clampString(q.explanation, 220)}`
          : `Respuesta esperada: ${expectedRaw}.`,
    });
  }

  for (const q of evaluationContent.trueFalse || []) {
    const maxPts = Math.max(0, Number(q.points) || 1);
    totalPoints += maxPts;
    const studentRaw = responses.trueFalse?.[String(q.number)] || '';
    const studentBool = normalizeTrueFalseValue(studentRaw);
    const expectedLabel = q.answer ? 'Verdadero' : 'Falso';
    const isCorrect = studentBool !== null && studentBool === Boolean(q.answer);
    const earned = isCorrect ? maxPts : 0;
    scoreEarned += earned;
    itemResults.push({
      section: 'trueFalse',
      number: q.number,
      studentAnswer: studentRaw || 'Sin respuesta',
      expectedAnswer: expectedLabel,
      pointsEarned: earned,
      maxPoints: maxPts,
      isCorrect,
      feedback: isCorrect
        ? 'Respuesta correcta.'
        : q.justification
          ? `Incorrecta. ${clampString(q.justification, 220)}`
          : `La afirmación es ${expectedLabel}.`,
    });
  }

  if (totalPoints <= 0) {
    totalPoints = 1;
  }

  const percentage = Math.round((scoreEarned / totalPoints) * 100);
  const gradeScale5 = Math.round(((scoreEarned / totalPoints) * 5) * 10) / 10;

  let overallFeedback =
    'Calificación automática completada comparando todas las respuestas del estudiante con la clave oficial.';
  if (percentage >= 90) {
    overallFeedback = '¡Excelente desempeño! Demostró dominio sobresaliente de los contenidos evaluados.';
  } else if (percentage >= 75) {
    overallFeedback = 'Muy buen trabajo. Comprende la mayoría de los conceptos clave con algunos puntos por reforzar.';
  } else if (percentage >= 60) {
    overallFeedback = 'Desempeño aceptable. Se recomienda repasar las preguntas marcadas para consolidar el tema.';
  } else {
    overallFeedback = 'Se requiere acompañamiento y refuerzo en los temas principales de la evaluación.';
  }

  return {
    scoreEarned,
    totalPoints,
    percentage,
    gradeScale5,
    overallFeedback,
    itemResults,
  };
}
