/**
 * Phase 0 / Phase 5 Security Specification Reference Suite for AULALISTA IA
 * Documents the 12 adversarial payloads ("Dirty Dozen") verified against firestore.rules.
 */

export interface AdversarialPayloadCase {
  id: number;
  name: string;
  collection: string;
  actorRole: 'teacher' | 'unverified' | 'otherTeacher';
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_SECURITY_CASES: AdversarialPayloadCase[] = [
  {
    id: 1,
    name: 'Self-Admin Registration',
    collection: 'users/teacher_1',
    actorRole: 'teacher',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'teacher_1', role: 'admin', licenseStatus: 'lifetime', aiMonthlyLimit: 9999 },
  },
  {
    id: 2,
    name: 'Self-Lifetime License Spoofing without Atomic Batch',
    collection: 'users/teacher_1',
    actorRole: 'teacher',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { licenseStatus: 'lifetime', aiMonthlyLimit: 500 },
  },
  {
    id: 3,
    name: 'Shadow Ghost Field Injection',
    collection: 'users/teacher_1',
    actorRole: 'teacher',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { displayName: 'Profe', isSuperAdminGhost: true },
  },
  {
    id: 4,
    name: 'Cross-Teacher Material Read/Theft',
    collection: 'materials/mat_teacher_2',
    actorRole: 'otherTeacher',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 5,
    name: 'Unfiltered Material Collection Scraping',
    collection: 'materials',
    actorRole: 'teacher',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    payload: { query: 'no ownerId filter' },
  },
  {
    id: 6,
    name: 'Commercial License Code Enumeration',
    collection: 'licenses',
    actorRole: 'teacher',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 7,
    name: 'Double Redemption of Already Active Code',
    collection: 'licenses/AULA-ABCD-EFGH-1234',
    actorRole: 'otherTeacher',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'active', assignedToUid: 'other_teacher' },
  },
  {
    id: 8,
    name: 'Regular Teacher Forging License Code',
    collection: 'licenses/AULA-FREE-9999-0000',
    actorRole: 'teacher',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { code: 'AULA-FREE-9999-0000', type: 'lifetime', status: 'available' },
  },
  {
    id: 9,
    name: 'AI Usage Quota Rollback',
    collection: 'users/teacher_1',
    actorRole: 'teacher',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { aiUsedCount: 0 },
  },
  {
    id: 10,
    name: 'Immutable Ownership Hijack on Material',
    collection: 'materials/mat_1',
    actorRole: 'teacher',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'attacker_uid' },
  },
  {
    id: 11,
    name: 'Oversized Document ID Poisoning',
    collection: 'materials/' + 'A'.repeat(200),
    actorRole: 'teacher',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'teacher_1', title: 'Test' },
  },
  {
    id: 12,
    name: 'Unverified Email Admin Spoof Attempt',
    collection: 'admins/spoof_uid',
    actorRole: 'unverified',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: { emailVerified: false },
  },
  {
    id: 13,
    name: 'Student / Unauthenticated Scan Reading Evaluation QR Record',
    collection: 'evaluationQrs/QR-ABCDEF1234567890',
    actorRole: 'unverified',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 14,
    name: 'Cross-Teacher QR Token Hijack or Revocation',
    collection: 'evaluationQrs/QR-ABCDEF1234567890',
    actorRole: 'otherTeacher',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'revoked' },
  },
  {
    id: 15,
    name: 'Cross-Teacher Private QR Security Hash Theft',
    collection: 'qrSecurity/teacher_1',
    actorRole: 'otherTeacher',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 16,
    name: 'Cross-Teacher Student Grading Record Read',
    collection: 'gradingRecords/grd_teacher_1',
    actorRole: 'otherTeacher',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 17,
    name: 'QR Security Audit Log Erasure Attempt',
    collection: 'qrAuditLogs/aud_1',
    actorRole: 'teacher',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 18,
    name: 'PIN Version Downgrade on qrSecurity Update',
    collection: 'qrSecurity/teacher_1',
    actorRole: 'teacher',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { pinVersion: 1, pinHash: 'a'.repeat(128), pinSalt: 'b'.repeat(32) },
  },
];
