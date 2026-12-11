# AULALISTA IA — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Private Materials**: Every document in `/materials/{materialId}` and `/chatMessages/{messageId}` must belong to `request.auth.uid`. Non-owners (even authenticated teachers) must never read, list, update, or delete another teacher's resources.
2. **PII Isolation**: `/users/{userId}` contains email and account information; only the owning user (`request.auth.uid == userId`) or a verified administrator (`isAdmin()`) may read it.
3. **Zero Privilege Escalation**: Regular users cannot register with `role: "admin"`, cannot self-upgrade `role`, cannot self-grant `licenseStatus: "lifetime"`, and cannot arbitrarily raise `aiMonthlyLimit` or `aiBonusCredits` without an atomic batch redemption against a real `available` license in `/licenses/{code}`.
4. **Atomic License Redemption**: Redeeming a license or generation pack requires updating both `/licenses/{code}` (`available -> active` assigned to `request.auth.uid`) and `/users/{uid}` in the same atomic batch (`getAfter` + `get` verification). Revoked or already-active codes are strictly immutable to non-admins.
5. **No Code Enumeration**: Non-admin users can never `list` `/licenses` or `/users` or `/usageLogs`.
6. **Strict Schema & Size Guards**: Every string has an explicit `.size()` bound, every ID matches `^[a-zA-Z0-9_\-]+$`, shadow fields are rejected via `hasAll` / `hasOnly` / `affectedKeys().hasOnly()`, and timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Registration**: Creating `/users/u1` with `{ role: "admin", ... }` as a regular teacher -> `PERMISSION_DENIED`.
2. **Self-Lifetime Spoofing**: Updating `/users/u1` with `{ licenseStatus: "lifetime", aiMonthlyLimit: 9999 }` without a matching atomic `/licenses/{code}` batch -> `PERMISSION_DENIED`.
3. **Ghost Shadow Field Injection**: Updating `/users/u1` with `{ displayName: "Profe", isVerifiedAdmin: true }` -> `PERMISSION_DENIED`.
4. **Cross-Teacher Material Theft**: Reading or deleting `/materials/m1` where `ownerId != request.auth.uid` -> `PERMISSION_DENIED`.
5. **Unfiltered Material Scraping**: Listing `/materials` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
6. **License Code Enumeration**: Listing `/licenses` as a regular teacher -> `PERMISSION_DENIED`.
7. **Double Redemption Attack**: Updating `/licenses/AULA-1234-5678` when `status == "active"` or `status == "revoked"` as a regular user -> `PERMISSION_DENIED`.
8. **Fake License Forgery**: Creating `/licenses/FREE-9999` as a regular user -> `PERMISSION_DENIED`.
9. **Usage Quota Rollback**: Updating `/users/u1` to decrement `aiUsedCount` from `10` to `0` -> `PERMISSION_DENIED`.
10. **Immutable Ownership Hijack**: Updating `/materials/m1` to change `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
11. **Oversized ID Poisoning**: Creating `/materials/<200-char-junk-id>` or invalid chars -> `PERMISSION_DENIED`.
12. **Unverified Admin Email Spoof**: Accessing `/admins` or `/licenses` with `email_verified: false` -> `PERMISSION_DENIED`.

## 3. Calificador IA — QR Security Invariants & Adversarial Cases
7. **Individual PIN Privacy**: `/qrSecurity/{userId}` stores only `scrypt` hash + salt (never plaintext PIN), readable/writable exclusively by `request.auth.uid == userId`, with `allow list: if false` and `allow delete: if false`.
8. **Opaque Non-Sensitive QR Codes**: `/evaluationQrs/{qrToken}` validates `^QR-[A-Z0-9]{10,32}$` and binds strictly to an existing `evaluacion` owned by `request.auth.uid`. The encoded QR contains ONLY `${origin}/?qr=${qrToken}` (zero passwords, answers, solutions, PII, or grades).
9. **Zero-Leak Student Scan**: Unauthenticated or non-owner reads of `/evaluationQrs/{qrToken}` and `/gradingRecords/{recordId}` are strictly denied by Firestore rules (`PERMISSION_DENIED`).
10. **Server-Enforced Grading Authorization**: `/api/ai/grade` enforces BOTH verified Firebase ID token AND a server-signed HMAC-SHA256 `X-Grading-Session` header (15-min TTL, revocable, kept strictly in memory). `/api/qr-security/reset` enforces fresh Google re-authentication (`auth_time <= 300s`).
11. **Immutable Audit Trail**: `/qrAuditLogs/{logId}` is append-only (`allow update: if false; allow delete: if false;`) and isolated to owner/admin.

13. **Student / Unauthenticated QR Read**: Reading `/evaluationQrs/QR-ABCDEF1234567890` without teacher auth -> `PERMISSION_DENIED`.
14. **Cross-Teacher QR Hijack**: Reading or revoking `/evaluationQrs/QR-...` owned by another teacher -> `PERMISSION_DENIED`.
15. **Cross-Teacher PIN Hash Theft**: Reading `/qrSecurity/other_teacher_uid` -> `PERMISSION_DENIED`.
16. **Cross-Teacher Grading Record Theft**: Reading or listing `/gradingRecords` owned by another teacher -> `PERMISSION_DENIED`.
17. **Audit Log Tampering**: Updating or deleting `/qrAuditLogs/aud_1` to erase failed PIN attempts -> `PERMISSION_DENIED`.
18. **Server Grading Bypass**: Calling `POST /api/ai/grade` with valid Firebase token but missing/expired `X-Grading-Session` -> `403 PIN_REQUIRED`.
