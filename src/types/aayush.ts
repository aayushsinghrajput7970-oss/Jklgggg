export type SupportedLanguage = 'auto' | 'en' | 'hi' | 'bho';
export type SupportedVoice = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
export type SupportedTextModel = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
export type ThemeMode = 'dark' | 'light';

export type PersonalityModeId =
  | 'bold'
  | 'friendly'
  | 'professional'
  | 'funny'
  | 'confident'
  | 'teacher'
  | 'coding_expert'
  | 'creative_writer'
  | 'storyteller'
  | 'research_assistant'
  | 'debate_assistant'
  | 'custom';

export type PageRoute =
  | 'home'
  | 'dashboard'
  | 'chat'
  | 'voice'
  | 'video-call'
  | 'image-studio'
  | 'video-studio'
  | 'audio-studio'
  | 'research'
  | 'coding-studio'
  | 'document-studio'
  | 'learning'
  | 'data-analyst'
  | 'assistants'
  | 'workflows'
  | 'plugins'
  | 'community'
  | 'business-tools'
  | 'creator-tools'
  | 'memory'
  | 'files'
  | 'history'
  | 'projects'
  | 'notifications'
  | 'profile'
  | 'settings'
  | 'admin'
  | 'about'
  | 'creator'
  | 'contact'
  | 'privacy'
  | 'terms';

export interface UserPublicProfile {
  uid: string;
  displayName: string;
  photoUrl?: string;
  preferredLanguage: SupportedLanguage;
  accountStatus: 'active' | 'suspended';
  role: 'user' | 'admin';
  dailyQuotaLimit: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateProfile {
  uid: string;
  email: string;
  theme: ThemeMode;
  memoryEnabled: boolean;
  defaultModel: SupportedTextModel;
  dailyUsageCount: number;
  usageDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformConfig {
  freeDailyChatLimit: number;
  freeDailyVoiceLimit: number;
  freeDailyTtsLimit: number;
  freeDailyResearchLimit: number;
  paidImageGenEnabled: boolean;
  paidVideoGenEnabled: boolean;
  paidMusicGenEnabled: boolean;
  maintenanceMode: boolean;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  title: string;
  channel: 'chat' | 'voice' | 'video';
  language: SupportedLanguage;
  model: string;
  assistantId?: string;
  lastMessagePreview?: string;
  messageCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ConversationMessage {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  text: string;
  language?: SupportedLanguage;
  model?: string;
  attachmentName?: string;
  sources?: Array<{ title: string; uri: string }>;
  createdAt?: unknown;
}

export interface UserMemoryItem {
  id: string;
  userId: string;
  label: string;
  content: string;
  category: 'preference' | 'goal' | 'context' | 'language';
  enabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomAssistant {
  id: string;
  userId: string;
  name: string;
  description?: string;
  instructions: string;
  model: SupportedTextModel;
  language: SupportedLanguage;
  accentColor: 'violet' | 'indigo' | 'fuchsia' | 'slate';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomPersonality {
  id: string;
  userId: string;
  name: string;
  tone: string;
  instructions: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserFileRecord {
  id: string;
  userId: string;
  fileName: string;
  fileType: 'pdf' | 'docx' | 'txt' | 'image' | 'audio' | 'video' | 'code' | 'report';
  toolSource: string;
  summary: string;
  contentPreview?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProjectRecord {
  id: string;
  userId: string;
  title: string;
  category: 'web' | 'game' | 'app-plan' | 'creator' | '3d';
  summary: string;
  filesJson: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkflowRecord {
  id: string;
  userId: string;
  name: string;
  triggerType: 'manual' | 'reminder' | 'schedule';
  stepsJson: string;
  status: 'active' | 'paused';
  lastRunAt?: string;
  lastRunSummary?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: 'reminder' | 'workflow' | 'system' | 'community';
  read: boolean;
  actionRoute?: string;
  createdAt?: unknown;
}

export interface InstalledPluginRecord {
  id: string;
  userId: string;
  pluginId: string;
  name: string;
  enabled: boolean;
  permissions: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommunityPost {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  category: 'prompt' | 'agent' | 'workflow' | 'template';
  description: string;
  payload: string;
  status: 'published' | 'flagged' | 'hidden';
  likesCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommunityComment {
  id: string;
  userId: string;
  authorName: string;
  text: string;
  createdAt?: unknown;
}

export interface AbuseReportRecord {
  id: string;
  reporterId: string;
  targetType: 'community_post' | 'comment' | 'user';
  targetId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BlockedUserRecord {
  id: string;
  userId: string;
  blockedUid: string;
  blockedName: string;
  createdAt?: unknown;
}

export interface SupportTicketRecord {
  id: string;
  userId: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  status: 'open' | 'reviewed';
  createdAt?: unknown;
}

export interface UsageLogRecord {
  id: string;
  userId: string;
  module:
    | 'chat'
    | 'voice'
    | 'video_call'
    | 'image'
    | 'video'
    | 'audio'
    | 'research'
    | 'coding'
    | 'document'
    | 'learning'
    | 'data_analyst'
    | 'workflows'
    | 'business_tools'
    | 'creator_tools';
  model: string;
  status: 'success' | 'error' | 'blocked';
  latencyMs: number;
  createdAt?: unknown;
}

export interface ErrorLogRecord {
  id: string;
  userId: string;
  module: string;
  errorCode: string;
  message: string;
  createdAt?: unknown;
}

export interface ProviderDescriptor {
  id: 'gemini' | 'groq' | 'openrouter' | 'huggingface' | 'openai' | 'elevenlabs' | 'replicate' | 'browser_local';
  name: string;
  modalities: Array<'chat' | 'voice' | 'image' | 'video' | 'audio' | 'research'>;
  configured: boolean;
  tier: 'free-first' | 'optional-free-or-paid' | 'paid-gated' | 'local';
  envVarHint: string;
  note: string;
}

export interface GatewayModelCatalogEntry {
  id: string;
  provider: string;
  label: string;
  modality: 'chat' | 'voice' | 'image' | 'video' | 'audio';
  billingClass: 'free-first' | 'paid-gated' | 'optional-provider';
  paidServiceKey?: 'imageGen' | 'videoGen' | 'musicGen' | 'proReasoning';
  estimatedCostUsd: number;
  costUnit: string;
  configured: boolean;
  enabledByOwner: boolean;
  paidApproved: boolean;
  readyToRun: boolean;
  status: string;
  latencyMs?: number | null;
}

export interface QueueLaneStats {
  lane: 'chat' | 'voice' | 'image' | 'video' | 'audio';
  active: number;
  maxConcurrency: number;
  queued: number;
  maxQueueDepth: number;
  completedTotal: number;
  avgWaitMs: number;
}

export interface CacheStats {
  enabled: boolean;
  ttlSec: number;
  entries: number;
  maxEntries: number;
  hits: number;
  misses: number;
  hitRatePct: number;
}

export interface GatewayPaidGates {
  serverEnvEnabled: boolean;
  imageGeneration: boolean;
  videoGeneration: boolean;
  musicGeneration: boolean;
  proReasoning: boolean;
}

export interface MediaJobRecord {
  id: string;
  ownerKey: string;
  type:
    | 'image-generate'
    | 'image-edit'
    | 'video-text-to-video'
    | 'video-image-to-video'
    | 'video-storyboard'
    | 'audio-tts'
    | 'audio-music';
  lane: 'chat' | 'voice' | 'image' | 'video' | 'audio';
  provider: string;
  model: string;
  promptPreview: string;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  progressPct: number;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  latencyMs?: number;
  estimatedCostUsd: number;
  result?: {
    mimeType?: string;
    dataUrl?: string;
    text?: string;
    lyrics?: string;
    fileName?: string;
  };
  error?: {
    code: string;
    message: string;
  };
}

export type CodingSuggestionCategory = 'feature' | 'design' | 'ux' | 'performance';

export interface CodingSuggestion {
  id: string;
  title: string;
  category: CodingSuggestionCategory;
  description: string;
  prompt: string;
}


