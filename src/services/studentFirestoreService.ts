import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  AttendanceStatus,
  StudentAttendanceEntry,
  StudentCourse,
  StudentGradeEntry,
  StudentObservationEntry,
  StudentRecord,
} from '../types';
import { generateLocalEntryId } from './studentAnalytics';
import {
  deleteStudentReportCardSafe,
  generateStudentReportToken,
} from './studentReportCardService';

function clampString(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function sanitizeBirthDate(val: string | undefined | null): string {
  const clean = String(val ?? '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : '';
}

function clampPassingGrade(val: number): number {
  const n = Number(val);
  if (Number.isNaN(n)) return 3.0;
  return Math.round(Math.max(1, Math.min(5, n)) * 100) / 100;
}

// ============================================================
// COURSES CRUD (/studentCourses/{courseId})
// ============================================================

export async function listTeacherCourses(uid: string): Promise<StudentCourse[]> {
  try {
    const q = query(
      collection(db, 'studentCourses'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const rows: StudentCourse[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<StudentCourse, 'id'>),
    }));
    return rows.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'studentCourses');
  }
}

export async function createTeacherCourse(
  uid: string,
  input: {
    name: string;
    subject: string;
    level: string;
    academicYear: string;
    passingGrade: number;
  }
): Promise<StudentCourse> {
  const ref = doc(collection(db, 'studentCourses'));
  const payload = {
    ownerId: uid,
    name: clampString(input.name, 80) || 'Curso General',
    subject: clampString(input.subject, 100) || 'General',
    level: clampString(input.level, 80) || 'Secundaria',
    academicYear: clampString(input.academicYear, 20) || String(new Date().getFullYear()),
    passingGrade: clampPassingGrade(input.passingGrade),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return {
      id: ref.id,
      ...payload,
      createdAt: null as Timestamp | null,
      updatedAt: null as Timestamp | null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `studentCourses/${ref.id}`);
  }
}

export async function updateTeacherCourse(
  courseId: string,
  input: {
    name: string;
    subject: string;
    level: string;
    academicYear: string;
    passingGrade: number;
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'studentCourses', courseId), {
      name: clampString(input.name, 80) || 'Curso General',
      subject: clampString(input.subject, 100) || 'General',
      level: clampString(input.level, 80) || 'Secundaria',
      academicYear: clampString(input.academicYear, 20) || String(new Date().getFullYear()),
      passingGrade: clampPassingGrade(input.passingGrade),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `studentCourses/${courseId}`);
  }
}

export async function deleteTeacherCourse(
  courseId: string,
  courseStudentIds: string[],
  reportShareTokens: (string | undefined)[] = []
): Promise<void> {
  try {
    // Clean up associated individual report card snapshots first (best-effort)
    await Promise.all(
      reportShareTokens.filter(Boolean).map((tok) => deleteStudentReportCardSafe(tok))
    );
    // Delete students belonging to this course in batches, then the course itself
    const chunkSize = 400;
    for (let i = 0; i < courseStudentIds.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const sid of courseStudentIds.slice(i, i + chunkSize)) {
        batch.delete(doc(db, 'students', sid));
      }
      await batch.commit();
    }
    await deleteDoc(doc(db, 'studentCourses', courseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `studentCourses/${courseId}`);
  }
}

// ============================================================
// STUDENTS CRUD (/students/{studentId})
// ============================================================

export async function listTeacherStudents(uid: string): Promise<StudentRecord[]> {
  try {
    const q = query(
      collection(db, 'students'),
      where('ownerId', '==', uid),
      limit(500)
    );
    const snap = await getDocs(q);
    const rows: StudentRecord[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<StudentRecord, 'id'>),
    }));
    return rows.sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'students');
  }
}

export interface StudentProfileInput {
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
  status?: 'activo' | 'retirado';
}

export async function createStudentRecord(
  uid: string,
  input: StudentProfileInput
): Promise<StudentRecord> {
  const ref = doc(collection(db, 'students'));
  const payload = {
    ownerId: uid,
    courseId: clampString(input.courseId, 128),
    fullName: clampString(input.fullName, 140),
    documentId: clampString(input.documentId, 40),
    birthDate: sanitizeBirthDate(input.birthDate),
    email: clampString(input.email, 200),
    phone: clampString(input.phone, 40),
    guardianName: clampString(input.guardianName, 140),
    guardianRelation: clampString(input.guardianRelation, 40),
    guardianPhone: clampString(input.guardianPhone, 40),
    guardianEmail: clampString(input.guardianEmail, 200),
    notes: clampString(input.notes, 1500),
    grades: [] as StudentGradeEntry[],
    attendance: [] as StudentAttendanceEntry[],
    observations: [] as StudentObservationEntry[],
    status: (input.status === 'retirado' ? 'retirado' : 'activo') as 'activo' | 'retirado',
    reportShareToken: generateStudentReportToken(),
    reportShareEnabled: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return {
      id: ref.id,
      ...payload,
      createdAt: null as Timestamp | null,
      updatedAt: null as Timestamp | null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `students/${ref.id}`);
  }
}

export async function updateStudentProfile(
  studentId: string,
  input: StudentProfileInput
): Promise<void> {
  try {
    await updateDoc(doc(db, 'students', studentId), {
      courseId: clampString(input.courseId, 128),
      fullName: clampString(input.fullName, 140),
      documentId: clampString(input.documentId, 40),
      birthDate: sanitizeBirthDate(input.birthDate),
      email: clampString(input.email, 200),
      phone: clampString(input.phone, 40),
      guardianName: clampString(input.guardianName, 140),
      guardianRelation: clampString(input.guardianRelation, 40),
      guardianPhone: clampString(input.guardianPhone, 40),
      guardianEmail: clampString(input.guardianEmail, 200),
      notes: clampString(input.notes, 1500),
      status: input.status === 'retirado' ? 'retirado' : 'activo',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}`);
  }
}

export async function updateStudentGrades(
  studentId: string,
  grades: StudentGradeEntry[]
): Promise<StudentGradeEntry[]> {
  const sanitized: StudentGradeEntry[] = grades.slice(0, 120).map((g) => ({
    id: clampString(g.id || generateLocalEntryId('grd'), 60),
    title: clampString(g.title, 120) || 'Actividad evaluada',
    category: g.category,
    period: g.period,
    score: Math.round(Math.max(0, Math.min(5, Number(g.score) || 0)) * 100) / 100,
    weight: Math.round(Math.max(0, Math.min(100, Number(g.weight) || 0)) * 100) / 100,
    date: sanitizeBirthDate(g.date) || new Date().toISOString().slice(0, 10),
    comment: clampString(g.comment, 300),
    ...(g.sourceQrRecordId ? { sourceQrRecordId: clampString(g.sourceQrRecordId, 128) } : {}),
  }));

  try {
    await updateDoc(doc(db, 'students', studentId), {
      grades: sanitized,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}`);
  }
}

export async function updateStudentAttendance(
  studentId: string,
  attendance: StudentAttendanceEntry[]
): Promise<StudentAttendanceEntry[]> {
  const sanitized: StudentAttendanceEntry[] = attendance.slice(0, 250).map((a) => ({
    id: clampString(a.id || generateLocalEntryId('att'), 60),
    date: sanitizeBirthDate(a.date) || new Date().toISOString().slice(0, 10),
    status: a.status,
    note: clampString(a.note, 200),
  }));

  try {
    await updateDoc(doc(db, 'students', studentId), {
      attendance: sanitized,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}`);
  }
}

export async function saveBatchCourseAttendance(
  students: StudentRecord[],
  date: string,
  statusByStudentId: Record<string, { status: AttendanceStatus; note: string }>
): Promise<void> {
  const cleanDate = sanitizeBirthDate(date) || new Date().toISOString().slice(0, 10);
  try {
    const chunkSize = 400;
    for (let i = 0; i < students.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const student of students.slice(i, i + chunkSize)) {
        const entry = statusByStudentId[student.id];
        if (!entry) continue;
        const existingList = [...(student.attendance || [])];
        const idx = existingList.findIndex((a) => a.date === cleanDate);
        const nextItem: StudentAttendanceEntry = {
          id: idx >= 0 ? existingList[idx].id : generateLocalEntryId('att'),
          date: cleanDate,
          status: entry.status,
          note: clampString(entry.note, 200),
        };
        if (idx >= 0) {
          existingList[idx] = nextItem;
        } else {
          existingList.unshift(nextItem);
        }
        batch.update(doc(db, 'students', student.id), {
          attendance: existingList.slice(0, 250),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'students/batch-attendance');
  }
}

export async function updateStudentObservations(
  studentId: string,
  observations: StudentObservationEntry[]
): Promise<StudentObservationEntry[]> {
  const sanitized: StudentObservationEntry[] = observations.slice(0, 100).map((o) => ({
    id: clampString(o.id || generateLocalEntryId('obs'), 60),
    date: sanitizeBirthDate(o.date) || new Date().toISOString().slice(0, 10),
    type: o.type,
    text: clampString(o.text, 600),
  }));

  try {
    await updateDoc(doc(db, 'students', studentId), {
      observations: sanitized,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}`);
  }
}

export async function deleteStudentRecord(
  studentId: string,
  reportShareToken?: string
): Promise<void> {
  try {
    await deleteStudentReportCardSafe(reportShareToken);
    await deleteDoc(doc(db, 'students', studentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `students/${studentId}`);
  }
}
