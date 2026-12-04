/**
 * AAYUSH AI — Security Rules Adversarial Verification Suite
 * Covers the Dirty Dozen payloads against firestore.rules.
 */
export interface RuleAuditCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_CASES: RuleAuditCase[] = [
  {
    id: 1,
    name: 'Unverified Admin Email Spoof',
    collectionPath: '/platform_config/features',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'isAdmin() requires request.auth.token.email_verified == true in addition to email match.',
  },
  {
    id: 2,
    name: 'Self-Privilege Escalation on Create',
    collectionPath: '/users_public/userA',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'create enforces incoming().role == "user" and incoming().accountStatus == "active".',
  },
  {
    id: 3,
    name: 'Shadow Field Injection',
    collectionPath: '/conversations/conv1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'isValidConversation() uses hasOnly() and update uses affectedKeys().hasOnly().',
  },
  {
    id: 4,
    name: 'Cross-Tenant Conversation & Project Read',
    collectionPath: '/user_projects/projA',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'existing().userId == request.auth.uid enforced on get and resource.data.userId on list.',
  },
  {
    id: 5,
    name: 'Cross-Tenant Message Injection',
    collectionPath: '/conversations/convA/messages/msg1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'Master Gate checks parent conversation userId == request.auth.uid.',
  },
  {
    id: 6,
    name: 'Quota Tampering',
    collectionPath: '/users_public/userA',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'dailyQuotaLimit must equal existing().dailyQuotaLimit for non-admin owners.',
  },
  {
    id: 7,
    name: 'ID Poisoning',
    collectionPath: '/user_memories/invalid..id',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'isValidId() restricts IDs to ^[a-zA-Z0-9_\\-]+$ with length <= 128.',
  },
  {
    id: 8,
    name: 'Timestamp Backdating',
    collectionPath: '/user_projects/proj1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'createdAt and updatedAt must strictly equal request.time.',
  },
  {
    id: 9,
    name: 'Immutable Owner Mutation',
    collectionPath: '/community_posts/post1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'incoming().authorId == existing().authorId enforced on update.',
  },
  {
    id: 10,
    name: 'PII Blanket Scrape',
    collectionPath: '/users_private',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'users_private list is strictly restricted to isAdmin().',
  },
  {
    id: 11,
    name: 'Admin Moderation & Error Log Exfiltration',
    collectionPath: '/abuse_reports',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'abuse_reports and error_logs lists are restricted strictly to isAdmin().',
  },
  {
    id: 12,
    name: 'Community Like Count Spoof',
    collectionPath: '/community_posts/post1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'create enforces incoming().likesCount == 0 and incoming().status == "published".',
  },
];
