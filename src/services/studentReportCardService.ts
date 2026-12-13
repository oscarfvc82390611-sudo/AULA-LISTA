import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  StudentCourse,
  StudentRecord,
  StudentReportCard,
  StudentReportCardAttendance,
  StudentReportCardGrade,
  StudentReportCardObservation,
} from '../types';
import { computeStudentSummary } from './studentAnalytics';

// 32-character unambiguous uppercase alphabet (256 % 32 === 0 -> zero modulo bias)
const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const REPORT_SHARE_TOKEN_REGEX = /^REP-[A-Z0-9]{24,36}$/;

function clampString(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

export function isValidReportShareToken(token: string | undefined | null): token is string {
  return typeof token === 'string' && REPORT_SHARE_TOKEN_REGEX.test(token.trim());
}

/**
 * Generates an unguessable 140-bit student report token (`REP-` + 28 chars).
 */
export function generateStudentReportToken(): string {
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
  return `REP-${suffix}`;
}

export function buildStudentReportUrl(shareToken: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://aulalista.app';
  return `${origin}/?boletin=${encodeURIComponent(shareToken)}`;
}

export async function renderStudentQrDataUrl(
  shareToken: string,
  width = 320
): Promise<string> {
  const url = buildStudentReportUrl(shareToken);
  return QRCode.toDataURL(url, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0B1F3A',
      light: '#FFFFFF',
    },
  });
}

/**
 * Builds a strictly PII-free individual report card snapshot for ONE student.
 * NEVER includes guardianPhone, guardianEmail, email, phone, birthDate, documentId, or private notes.
 */
export function buildStudentReportCardSnapshot(params: {
  student: StudentRecord;
  course: StudentCourse;
  teacherName: string;
  institution: string;
  shareToken: string;
  active: boolean;
}) {
  const { student, course, teacherName, institution, shareToken, active } = params;
  const passingGrade = Math.round(Math.max(1, Math.min(5, Number(course.passingGrade) || 3)) * 100) / 100;
  const summary = computeStudentSummary(student, passingGrade, 'ALL');

  const grades: StudentReportCardGrade[] = (student.grades || []).slice(0, 120).map((g) => ({
    title: clampString(g.title, 120) || 'Actividad evaluada',
    category: g.category,
    period: g.period,
    score: Math.round(Math.max(0, Math.min(5, Number(g.score) || 0)) * 100) / 100,
    weight: Math.round(Math.max(0, Math.min(100, Number(g.weight) || 0)) * 100) / 100,
    date: clampString(g.date, 10),
    comment: clampString(g.comment, 300),
  }));

  const recentAttendance: StudentReportCardAttendance[] = [...(student.attendance || [])]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 60)
    .map((a) => ({
      date: clampString(a.date, 10),
      status: a.status,
    }));

  const observations: StudentReportCardObservation[] = [...(student.observations || [])]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 60)
    .map((o) => ({
      date: clampString(o.date, 10),
      type: o.type,
      text: clampString(o.text, 600),
    }));

  const rawYear = clampString(course.academicYear, 20);
  const academicYear = rawYear.length >= 4 ? rawYear : String(new Date().getFullYear());

  return {
    shareToken,
    studentId: student.id,
    ownerId: student.ownerId,
    active: Boolean(active),
    studentName: clampString(student.fullName, 140) || 'Estudiante',
    courseName: clampString(course.name, 80) || 'Curso',
    subject: clampString(course.subject, 100) || 'General',
    level: clampString(course.level, 80) || 'General',
    academicYear,
    institution: clampString(institution, 160),
    teacherName: clampString(teacherName, 120),
    passingGrade,
    hasAverage: summary.grades.average !== null,
    average:
      summary.grades.average !== null
        ? Math.round(Math.max(0, Math.min(5, summary.grades.average)) * 100) / 100
        : 0,
    standing: summary.grades.standing,
    evaluatedWeight: Math.min(1000, Math.max(0, Number(summary.grades.evaluatedWeight) || 0)),
    periodAverages: {
      P1: summary.grades.periodAverages.P1 ?? -1,
      P2: summary.grades.periodAverages.P2 ?? -1,
      P3: summary.grades.periodAverages.P3 ?? -1,
      P4: summary.grades.periodAverages.P4 ?? -1,
    },
    grades,
    attendanceSummary: {
      total: Math.min(500, Math.max(0, Math.round(summary.attendance.total))),
      present: Math.min(500, Math.max(0, Math.round(summary.attendance.present))),
      absent: Math.min(500, Math.max(0, Math.round(summary.attendance.absent))),
      late: Math.min(500, Math.max(0, Math.round(summary.attendance.late))),
      excused: Math.min(500, Math.max(0, Math.round(summary.attendance.excused))),
      attendancePct: summary.attendance.attendancePct ?? -1,
    },
    recentAttendance,
    observations,
  };
}

/**
 * Ensures the student has an individual QR token and syncs their PII-free
 * report card snapshot to `/studentReportCards/{shareToken}`.
 */
export async function ensureAndSyncStudentReportCard(params: {
  student: StudentRecord;
  course: StudentCourse;
  teacherName: string;
  institution: string;
  forceActive?: boolean;
}): Promise<{
  shareToken: string;
  active: boolean;
  updatedStudent: StudentRecord;
}> {
  const { student, course, teacherName, institution, forceActive } = params;
  const hadValidToken = isValidReportShareToken(student.reportShareToken);
  const shareToken = hadValidToken ? student.reportShareToken! : generateStudentReportToken();
  const active =
    typeof forceActive === 'boolean'
      ? forceActive
      : student.reportShareEnabled !== false;

  // Persist token / enabled flag on /students/{studentId} if missing or changed
  if (
    !hadValidToken ||
    student.reportShareEnabled !== active
  ) {
    try {
      await updateDoc(doc(db, 'students', student.id), {
        reportShareToken: shareToken,
        reportShareEnabled: active,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${student.id}`);
    }
  }

  const snapshot = buildStudentReportCardSnapshot({
    student,
    course,
    teacherName,
    institution,
    shareToken,
    active,
  });

  const cardRef = doc(db, 'studentReportCards', shareToken);
  let existsAlready = false;
  try {
    const existingSnap = await getDoc(cardRef);
    existsAlready = existingSnap.exists();
  } catch {
    // If card doesn't exist yet or wasn't readable, fall through to create
    existsAlready = false;
  }

  if (existsAlready) {
    try {
      await updateDoc(cardRef, {
        active: snapshot.active,
        studentName: snapshot.studentName,
        courseName: snapshot.courseName,
        subject: snapshot.subject,
        level: snapshot.level,
        academicYear: snapshot.academicYear,
        institution: snapshot.institution,
        teacherName: snapshot.teacherName,
        passingGrade: snapshot.passingGrade,
        hasAverage: snapshot.hasAverage,
        average: snapshot.average,
        standing: snapshot.standing,
        evaluatedWeight: snapshot.evaluatedWeight,
        periodAverages: snapshot.periodAverages,
        grades: snapshot.grades,
        attendanceSummary: snapshot.attendanceSummary,
        recentAttendance: snapshot.recentAttendance,
        observations: snapshot.observations,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `studentReportCards/${shareToken}`);
    }
  } else {
    try {
      await setDoc(cardRef, {
        ...snapshot,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `studentReportCards/${shareToken}`);
    }
  }

  const updatedStudent: StudentRecord = {
    ...student,
    reportShareToken: shareToken,
    reportShareEnabled: active,
  };

  return { shareToken, active, updatedStudent };
}

/**
 * Toggles whether the student's individual QR report card is active or paused.
 */
export async function toggleStudentReportCardAccess(params: {
  student: StudentRecord;
  course: StudentCourse;
  teacherName: string;
  institution: string;
  active: boolean;
}) {
  return ensureAndSyncStudentReportCard({
    ...params,
    forceActive: params.active,
  });
}

/**
 * Rotates the student's QR token, immediately deleting/invalidating the previous QR code.
 */
export async function regenerateStudentReportCardToken(params: {
  student: StudentRecord;
  course: StudentCourse;
  teacherName: string;
  institution: string;
}): Promise<{
  shareToken: string;
  active: boolean;
  updatedStudent: StudentRecord;
}> {
  const { student, course, teacherName, institution } = params;
  const oldToken = student.reportShareToken;

  if (isValidReportShareToken(oldToken)) {
    try {
      await deleteDoc(doc(db, 'studentReportCards', oldToken));
    } catch {
      // Old card may not exist yet — safe to continue
    }
  }

  const newToken = generateStudentReportToken();
  try {
    await updateDoc(doc(db, 'students', student.id), {
      reportShareToken: newToken,
      reportShareEnabled: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${student.id}`);
  }

  const snapshot = buildStudentReportCardSnapshot({
    student: {
      ...student,
      reportShareToken: newToken,
      reportShareEnabled: true,
    },
    course,
    teacherName,
    institution,
    shareToken: newToken,
    active: true,
  });

  try {
    await setDoc(doc(db, 'studentReportCards', newToken), {
      ...snapshot,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `studentReportCards/${newToken}`);
  }

  return {
    shareToken: newToken,
    active: true,
    updatedStudent: {
      ...student,
      reportShareToken: newToken,
      reportShareEnabled: true,
    },
  };
}

/**
 * Best-effort cleanup of a student's report card document when deleting a student or course.
 */
export async function deleteStudentReportCardSafe(shareToken?: string): Promise<void> {
  if (!isValidReportShareToken(shareToken)) return;
  try {
    await deleteDoc(doc(db, 'studentReportCards', shareToken));
  } catch {
    // Ignore if already absent
  }
}

export type PublicReportFetchResult =
  | { status: 'ok'; card: StudentReportCard }
  | { status: 'invalid' }
  | { status: 'unavailable' };

/**
 * Public single-document fetch for scanning a student's QR (`/?boletin=REP-...`).
 * Strictly fetches ONLY that single document by token — never queries or lists students.
 */
export async function fetchPublicStudentReportCard(
  shareToken: string
): Promise<PublicReportFetchResult> {
  const cleanToken = String(shareToken || '').trim();
  if (!isValidReportShareToken(cleanToken)) {
    return { status: 'invalid' };
  }

  try {
    const snap = await getDoc(doc(db, 'studentReportCards', cleanToken));
    if (!snap.exists()) {
      return { status: 'unavailable' };
    }
    const card = snap.data() as StudentReportCard;
    if (!card.active) {
      return { status: 'unavailable' };
    }
    return { status: 'ok', card };
  } catch {
    // Firestore returns permission-denied if inactive or missing for unauthenticated viewers
    return { status: 'unavailable' };
  }
}

/**
 * Builds a WhatsApp share link (`https://wa.me/...`) pre-filled with a polite
 * Spanish message containing ONLY that single student's individual report link.
 */
export function buildWhatsAppShareUrl(params: {
  studentName: string;
  courseName: string;
  subject: string;
  shareToken: string;
  institution?: string;
  recipientPhone?: string;
}): string {
  const url = buildStudentReportUrl(params.shareToken);
  const instLine = params.institution?.trim() ? ` (${params.institution.trim()})` : '';
  const text =
    `Hola, comparto el informe académico individual de *${params.studentName}* ` +
    `del curso *${params.courseName} — ${params.subject}*${instLine}.\n\n` +
    `Este enlace es privado y muestra únicamente las notas, asistencia y observaciones de ${params.studentName}:\n` +
    `${url}`;

  const digits = String(params.recipientPhone || '').replace(/\D/g, '');
  let phonePrefix = '';
  if (digits.length === 10 && digits.startsWith('3')) {
    phonePrefix = `57${digits}`;
  } else if (digits.length >= 7 && digits.length <= 15) {
    phonePrefix = digits;
  }

  return phonePrefix
    ? `https://wa.me/${phonePrefix}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Generates a print-ready A4 PDF sheet with individual cut-out QR cards
 * (2 columns × 4 rows = 8 cards per page) for every student in the course.
 */
export async function exportCourseStudentQrCardsPdf(params: {
  course: StudentCourse;
  students: StudentRecord[];
  teacherName: string;
  institution: string;
}): Promise<{ syncedStudents: StudentRecord[]; count: number }> {
  const { course, students, teacherName, institution } = params;
  const activeStudents = students.filter((s) => s.status === 'activo');
  const targets = activeStudents.length > 0 ? activeStudents : students;

  // Ensure every student has a live synced QR token before generating the PDF
  const syncedList: StudentRecord[] = [];
  for (const st of targets) {
    const res = await ensureAndSyncStudentReportCard({
      student: st,
      course,
      teacherName,
      institution,
    });
    syncedList.push(res.updatedStudent);
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const marginX = 12;
  const marginY = 14;
  const gapX = 6;
  const gapY = 5;
  const cols = 2;
  const rows = 4;
  const cardW = (pageW - marginX * 2 - gapX) / cols; // 90 mm
  const cardH = 62; // 4 * 62 + 3 * 5 = 263 mm -> fits cleanly inside A4 (297 mm)

  for (let i = 0; i < syncedList.length; i += 1) {
    const student = syncedList[i];
    const slot = i % (cols * rows);
    if (i > 0 && slot === 0) {
      pdf.addPage();
    }

    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    // Outer cut-out border
    pdf.setDrawColor(180, 194, 214);
    pdf.setLineWidth(0.35);
    pdf.roundedRect(x, y, cardW, cardH, 3, 3, 'S');

    // Navy institutional top bar
    pdf.setFillColor(11, 31, 58);
    pdf.roundedRect(x, y, cardW, 11, 3, 3, 'F');
    pdf.rect(x, y + 6, cardW, 5, 'F');

    // Gold accent stripe
    pdf.setFillColor(217, 155, 38);
    pdf.rect(x, y + 11, cardW, 0.9, 'F');

    // Header text
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.text('AULALISTA', x + 4, y + 6.8);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(214, 226, 245);
    pdf.text('BOLETÍN INDIVIDUAL QR', x + cardW - 4, y + 6.8, { align: 'right' });

    // QR Code on left side of card
    const qrSize = 35;
    const qrX = x + 3.5;
    const qrY = y + 14.5;
    const qrDataUrl = await renderStudentQrDataUrl(student.reportShareToken!, 260);
    pdf.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

    // Student details on right side of card
    const textX = qrX + qrSize + 3;
    const textMaxW = cardW - (qrSize + 9);

    pdf.setTextColor(11, 31, 58);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    const nameLines = pdf.splitTextToSize(student.fullName, textMaxW).slice(0, 2);
    pdf.text(nameLines, textX, y + 19);

    const afterNameY = y + 19 + nameLines.length * 4.2 + 1;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(29, 99, 255);
    const courseLines = pdf.splitTextToSize(`${course.name} · ${course.subject}`, textMaxW).slice(0, 2);
    pdf.text(courseLines, textX, afterNameY);

    const afterCourseY = afterNameY + courseLines.length * 3.5 + 1.5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.6);
    pdf.setTextColor(71, 85, 105);
    const infoLine = [institution.trim(), `Año ${course.academicYear}`].filter(Boolean).join(' · ');
    const infoLines = pdf.splitTextToSize(infoLine, textMaxW).slice(0, 2);
    pdf.text(infoLines, textX, afterCourseY);

    // Privacy instruction inside card
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.1);
    pdf.setTextColor(100, 116, 139);
    const tipLines = pdf.splitTextToSize(
      'Escanea este QR con la cámara del celular para consultar el informe individual de notas y asistencia.',
      textMaxW
    ).slice(0, 3);
    pdf.text(tipLines, textX, y + 42.5);

    // Bottom confidentiality bar
    pdf.setFillColor(244, 247, 252);
    pdf.rect(x + 0.4, y + cardH - 7.5, cardW - 0.8, 7.1, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(5.9);
    pdf.setTextColor(51, 65, 85);
    pdf.text(
      `Confidencial · Uso exclusivo para este estudiante / acudiente${teacherName ? ` · Doc. ${teacherName.slice(0, 22)}` : ''}`,
      x + cardW / 2,
      y + cardH - 3,
      { align: 'center' }
    );
  }

  const safeCourse = course.name
    .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'Curso';
  pdf.save(`AULALISTA_Carnets_QR_${safeCourse}.pdf`);

  return { syncedStudents: syncedList, count: syncedList.length };
}
