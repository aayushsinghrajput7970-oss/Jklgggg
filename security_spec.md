# AAYUSH AI — Security & Firestore Rules Specification

## 1. Data Invariants
1. **Strict Ownership**: Every conversation, message, memory entry, custom assistant, custom personality, project, workflow, notification, installed plugin, blocked user record, support ticket, and file record belongs to exactly one `userId` (`request.auth.uid`) and cannot be read, listed, updated, or deleted by any other non-admin user.
2. **PII Isolation**: Email addresses and private settings live strictly in `users_private/{uid}` (never readable by other users) and require `request.auth.token.email_verified == true` for writes.
3. **Admin Privilege Separation**: Non-admin users cannot elevate `role` to `'admin'`, cannot modify `dailyQuotaLimit` or `accountStatus`, cannot read `error_logs` or `abuse_reports` lists, and cannot modify `platform_config` or `admins`.
4. **Master Gate on Subcollections**: `conversations/{convId}/messages/{msgId}` verifies parent ownership via `get(/databases/$(database)/documents/conversations/$(convId)).data.userId == request.auth.uid`. Community comments verify published parent status.
5. **No Client-Trusted Timestamps**: All `createdAt` and `updatedAt` fields must equal `request.time` on creation/update, and `createdAt` / `userId` / `authorId` / `uid` are immutable after creation.
6. **Path & Payload Hardening**: All document IDs match `^[a-zA-Z0-9_\\-]+$` (`<= 128` chars), and every string and map is strictly bounded in size and key set (`hasAll` + `hasOnly` + `affectedKeys().hasOnly`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: User with `email == 'aayushsinghrajput7970@gmail.com'` and `email_verified: false` attempts to write `platform_config/features`.
2. **Self-Privilege Escalation on Create**: New user creates `users_public/{uid}` with `role: 'admin'` or `accountStatus: 'suspended'`.
3. **Shadow Field Injection**: Authenticated user updates `conversations/{convId}` including unexpected field `isAdminApproved: true`.
4. **Cross-Tenant Conversation & Project Read**: User B attempts `get` or `list` on `conversations`, `user_projects`, `workflows`, or `notifications` where `userId == User A`.
5. **Cross-Tenant Message Injection**: User B attempts to create `conversations/{convA}/messages/{msgId}` with `userId: User B`.
6. **Quota Tampering**: User A updates `users_public/{uid}` to increase `dailyQuotaLimit` from `40` to `999999`.
7. **ID Poisoning**: Attacker attempts to create `user_memories/../../admins/evil` or a 1,500-char document ID.
8. **Timestamp Backdating**: User creates `user_files/{fileId}` or `user_projects/{projectId}` with `createdAt` set to a past client timestamp instead of `serverTimestamp()`.
9. **Immutable Owner Mutation**: User A updates `custom_assistants/{id}` or `community_posts/{id}` attempting to reassign `userId` / `authorId` to User B.
10. **PII Blanket Scrape**: User B attempts `list` on `users_private` or `get` on `users_private/{userA}`.
11. **Admin Error & Abuse Log Exfiltration**: Ordinary user attempts `list` on `error_logs` or `abuse_reports`.
12. **Type/Size Poisoning & Status Hijack**: User creates `community_posts/{id}` with `likesCount: 9999` or updates `abuse_reports/{id}` status to `'resolved'`.
