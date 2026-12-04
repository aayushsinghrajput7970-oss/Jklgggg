export type ServiceModality = 'chat' | 'voice' | 'image' | 'video' | 'audio' | 'research' | 'studio';

export type PaidServiceKey = 'imageGen' | 'videoGen' | 'musicGen' | 'proReasoning';

export interface CostEstimateSpec {
  id: string;
  label: string;
  unit: string;
  estimatedUsd: number;
  tier: 'free' | 'paid';
  notes: string;
}

export const COST_ESTIMATES_USD: Record<string, CostEstimateSpec> = {
  'gemini-4-hydrogen': {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    unit: 'per request',
    estimatedUsd: 0,
    tier: 'free',
    notes: 'Free-First Gemini tier (rate-limited)',
  },
  'gemini-3.1-flash-lite': {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    unit: 'per request',
    estimatedUsd: 0,
    tier: 'free',
    notes: 'Free-First low-latency Gemini tier',
  },
  'gemini-3.8-live': {
    id: 'gemini-3.8-live',
    label: 'Gemini 3.8 Live',
    unit: 'per voice session',
    estimatedUsd: 0,
    tier: 'free',
    notes: 'Real-time bidirectional voice/video',
  },
  'gemini-3.8-flash-lite-tts': {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash Lite TTS',
    unit: 'per WAV clip',
    estimatedUsd: 0,
    tier: 'free',
    notes: 'Free-First neural speech synthesis',
  },
  'gemini-3.8-flash-tts': {
    id: 'gemini-3.8-flash-tts',
    label: 'Gemini 3.8 Flash TTS',
    unit: 'per dialogue clip',
    estimatedUsd: 0,
    tier: 'free',
    notes: 'Dual-speaker neural speech synthesis',
  },
  'gemini-3.5-transcribe': {
    id: 'gemini-3.5-transcribe',
    label: 'Gemini 3.5 Transcribe',
    unit: 'per audio file',
    estimatedUsd: 0,
    tier: 'free',
    notes: 'Free-First audio transcription',
  },
  'gemini-3.1-flash-lite-image': {
    id: 'gemini-3.1-flash-lite-image',
    label: 'Gemini Image Lite',
    unit: 'per generated image',
    estimatedUsd: 0.02,
    tier: 'paid',
    notes: 'Paid Gemini API key + owner approval required',
  },
  'gemini-nano-banana-2.1': {
    id: 'gemini-nano-banana-2.1',
    label: 'Gemini Nano Banana 2.1',
    unit: 'per 1K-4K image',
    estimatedUsd: 0.04,
    tier: 'paid',
    notes: 'Paid Gemini API key + owner approval required',
  },
  'gemini-omni-1.2-flash': {
    id: 'gemini-omni-1.2-flash',
    label: 'Gemini Omni 1.2 Flash Video',
    unit: 'per video clip',
    estimatedUsd: 0.15,
    tier: 'paid',
    notes: 'Paid Gemini API key + owner approval required',
  },
  'lyria-3-clip-preview': {
    id: 'lyria-3-clip-preview',
    label: 'Lyria 3 Clip (30s)',
    unit: 'per 30s track',
    estimatedUsd: 0.04,
    tier: 'paid',
    notes: 'Paid Gemini API key + owner approval required',
  },
  'lyria-3-pro-preview': {
    id: 'lyria-3-pro-preview',
    label: 'Lyria 3 Pro',
    unit: 'per full track',
    estimatedUsd: 0.08,
    tier: 'paid',
    notes: 'Paid Gemini API key + owner approval required',
  },
  'gemini-4-neon': {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    unit: 'per request',
    estimatedUsd: 0.005,
    tier: 'paid',
    notes: 'Paid reasoning model + owner approval required',
  },
  'gemini-4-carbon': {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    unit: 'per request',
    estimatedUsd: 0.01,
    tier: 'paid',
    notes: 'Deep reasoning paid model + owner approval required',
  },
  'hf-flux-schnell': {
    id: 'hf-flux-schnell',
    label: 'Hugging Face FLUX.1 Schnell',
    unit: 'per image',
    estimatedUsd: 0,
    tier: 'free',
    notes: 'Optional free inference quota if HUGGINGFACE_API_TOKEN is set',
  },
};

export interface GatewayPolicyState {
  disabledModels: string[];
  preferredChatOrder: string[];
  paidServices: Record<PaidServiceKey, boolean>;
  maxDailyEstimatedSpendUsd: number;
  cacheEnabled: boolean;
  cacheTtlSec: number;
  ipDailySafetyCap: number;
  ipMinuteSafetyCap: number;
  laneConcurrency: {
    chat: number;
    voice: number;
    image: number;
    video: number;
    audio: number;
  };
  updatedBy: string;
  updatedAt: string;
}

const DEFAULT_DAILY_IP_CAP = Math.max(20, Math.min(2000, Number(process.env.AAYUSH_DAILY_FREE_LIMIT_IP || 120)));
const DEFAULT_CHAT_CONCURRENCY = Math.max(2, Math.min(64, Number(process.env.AAYUSH_CHAT_CONCURRENCY || 12)));
const DEFAULT_STUDIO_CONCURRENCY = Math.max(2, Math.min(32, Number(process.env.AAYUSH_STUDIO_CONCURRENCY || 8)));

export const gatewayPolicy: GatewayPolicyState = {
  disabledModels: [],
  preferredChatOrder: [
    'gemini-4-hydrogen',
    'gemini-3.1-flash-lite',
  ],
  paidServices: {
    imageGen: false,
    videoGen: false,
    musicGen: false,
    proReasoning: false,
  },
  maxDailyEstimatedSpendUsd: 0,
  cacheEnabled: true,
  cacheTtlSec: 180,
  ipDailySafetyCap: DEFAULT_DAILY_IP_CAP,
  ipMinuteSafetyCap: 40,
  laneConcurrency: {
    chat: DEFAULT_CHAT_CONCURRENCY,
    voice: DEFAULT_STUDIO_CONCURRENCY,
    image: DEFAULT_STUDIO_CONCURRENCY,
    video: 4,
    audio: DEFAULT_STUDIO_CONCURRENCY,
  },
  updatedBy: 'system',
  updatedAt: new Date().toISOString(),
};

export interface GatewayTelemetrySnapshot {
  instanceId: string;
  totalRequests: number;
  successCount: number;
  errorCount: number;
  blockedPaidCount: number;
  queueRejectedCount: number;
  estimatedSpendUsdToday: number;
  spendDate: string;
  byModule: Record<string, { total: number; success: number; error: number; avgLatencyMs: number }>;
  byModel: Record<string, { total: number; success: number; error: number }>;
}

const INSTANCE_ID =
  process.env.AAYUSH_INSTANCE_ID?.trim() ||
  process.env.K_REVISION?.trim() ||
  `aayush-gw-${Math.random().toString(36).slice(2, 7)}`;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const telemetryState: {
  totalRequests: number;
  successCount: number;
  errorCount: number;
  blockedPaidCount: number;
  queueRejectedCount: number;
  estimatedSpendUsdToday: number;
  spendDate: string;
  byModule: Record<string, { total: number; success: number; error: number; latencySum: number }>;
  byModel: Record<string, { total: number; success: number; error: number }>;
} = {
  totalRequests: 0,
  successCount: 0,
  errorCount: 0,
  blockedPaidCount: 0,
  queueRejectedCount: 0,
  estimatedSpendUsdToday: 0,
  spendDate: todayIso(),
  byModule: {},
  byModel: {},
};

function rolloverSpendIfNewDay() {
  const today = todayIso();
  if (telemetryState.spendDate !== today) {
    telemetryState.spendDate = today;
    telemetryState.estimatedSpendUsdToday = 0;
  }
}

export function recordGatewayTelemetry(input: {
  module: string;
  model: string;
  ok: boolean;
  latencyMs: number;
  estimatedCostUsd?: number;
}) {
  rolloverSpendIfNewDay();
  telemetryState.totalRequests += 1;
  if (input.ok) telemetryState.successCount += 1;
  else telemetryState.errorCount += 1;

  if (input.ok && input.estimatedCostUsd && input.estimatedCostUsd > 0) {
    telemetryState.estimatedSpendUsdToday = Number(
      (telemetryState.estimatedSpendUsdToday + input.estimatedCostUsd).toFixed(4)
    );
  }

  const mod = telemetryState.byModule[input.module] ?? { total: 0, success: 0, error: 0, latencySum: 0 };
  mod.total += 1;
  if (input.ok) mod.success += 1;
  else mod.error += 1;
  mod.latencySum += Math.max(0, Math.round(input.latencyMs));
  telemetryState.byModule[input.module] = mod;

  const m = telemetryState.byModel[input.model] ?? { total: 0, success: 0, error: 0 };
  m.total += 1;
  if (input.ok) m.success += 1;
  else m.error += 1;
  telemetryState.byModel[input.model] = m;
}

export function recordBlockedPaidAttempt() {
  telemetryState.blockedPaidCount += 1;
}

export function recordQueueRejected() {
  telemetryState.queueRejectedCount += 1;
}

export function getTelemetrySnapshot(): GatewayTelemetrySnapshot {
  rolloverSpendIfNewDay();
  const byModule: GatewayTelemetrySnapshot['byModule'] = {};
  for (const [k, v] of Object.entries(telemetryState.byModule)) {
    byModule[k] = {
      total: v.total,
      success: v.success,
      error: v.error,
      avgLatencyMs: v.total > 0 ? Math.round(v.latencySum / v.total) : 0,
    };
  }
  return {
    instanceId: INSTANCE_ID,
    totalRequests: telemetryState.totalRequests,
    successCount: telemetryState.successCount,
    errorCount: telemetryState.errorCount,
    blockedPaidCount: telemetryState.blockedPaidCount,
    queueRejectedCount: telemetryState.queueRejectedCount,
    estimatedSpendUsdToday: telemetryState.estimatedSpendUsdToday,
    spendDate: telemetryState.spendDate,
    byModule,
    byModel: { ...telemetryState.byModel },
  };
}

export function isServerPaidEnvEnabled(): boolean {
  return process.env.AAYUSH_ENABLE_PAID_MODELS === 'true';
}

export function checkPaidServiceAccess(
  service: PaidServiceKey,
  modelId: string
): {
  allowed: boolean;
  reason?: string;
  code?: 'PAID_FEATURE_DISABLED' | 'OWNER_APPROVAL_REQUIRED' | 'DAILY_BUDGET_CAP_REACHED';
  estimate: CostEstimateSpec;
} {
  rolloverSpendIfNewDay();
  const estimate = COST_ESTIMATES_USD[modelId] ?? {
    id: modelId,
    label: modelId,
    unit: 'per request',
    estimatedUsd: 0.05,
    tier: 'paid',
    notes: 'Paid external/cloud model',
  };

  if (!isServerPaidEnvEnabled()) {
    recordBlockedPaidAttempt();
    return {
      allowed: false,
      code: 'PAID_FEATURE_DISABLED',
      reason: `Billing Protection active: server env AAYUSH_ENABLE_PAID_MODELS is disabled. Estimated cost for ${estimate.label} is ~$${estimate.estimatedUsd.toFixed(3)} ${estimate.unit}.`,
      estimate,
    };
  }

  if (!gatewayPolicy.paidServices[service]) {
    recordBlockedPaidAttempt();
    return {
      allowed: false,
      code: 'OWNER_APPROVAL_REQUIRED',
      reason: `Owner approval required in Owner Dashboard before running ${estimate.label} (~$${estimate.estimatedUsd.toFixed(3)} ${estimate.unit}).`,
      estimate,
    };
  }

  if (
    gatewayPolicy.maxDailyEstimatedSpendUsd > 0 &&
    telemetryState.estimatedSpendUsdToday + estimate.estimatedUsd > gatewayPolicy.maxDailyEstimatedSpendUsd
  ) {
    recordBlockedPaidAttempt();
    return {
      allowed: false,
      code: 'DAILY_BUDGET_CAP_REACHED',
      reason: `Daily estimated spend cap ($${gatewayPolicy.maxDailyEstimatedSpendUsd.toFixed(2)}) reached ($${telemetryState.estimatedSpendUsdToday.toFixed(2)} used today).`,
      estimate,
    };
  }

  return { allowed: true, estimate };
}

export function updateGatewayPolicy(
  partial: Partial<{
    disabledModels: string[];
    preferredChatOrder: string[];
    paidServices: Partial<Record<PaidServiceKey, boolean>>;
    maxDailyEstimatedSpendUsd: number;
    cacheEnabled: boolean;
    cacheTtlSec: number;
    ipDailySafetyCap: number;
    ipMinuteSafetyCap: number;
    laneConcurrency: Partial<GatewayPolicyState['laneConcurrency']>;
  }>,
  updatedBy: string
): GatewayPolicyState {
  if (Array.isArray(partial.disabledModels)) {
    gatewayPolicy.disabledModels = partial.disabledModels
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .slice(0, 40);
  }
  if (Array.isArray(partial.preferredChatOrder) && partial.preferredChatOrder.length > 0) {
    gatewayPolicy.preferredChatOrder = partial.preferredChatOrder
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .slice(0, 12);
  }
  if (partial.paidServices && typeof partial.paidServices === 'object') {
    for (const key of ['imageGen', 'videoGen', 'musicGen', 'proReasoning'] as PaidServiceKey[]) {
      if (typeof partial.paidServices[key] === 'boolean') {
        gatewayPolicy.paidServices[key] = partial.paidServices[key]!;
      }
    }
  }
  if (typeof partial.maxDailyEstimatedSpendUsd === 'number' && Number.isFinite(partial.maxDailyEstimatedSpendUsd)) {
    gatewayPolicy.maxDailyEstimatedSpendUsd = Math.max(0, Math.min(500, partial.maxDailyEstimatedSpendUsd));
  }
  if (typeof partial.cacheEnabled === 'boolean') {
    gatewayPolicy.cacheEnabled = partial.cacheEnabled;
  }
  if (typeof partial.cacheTtlSec === 'number' && Number.isFinite(partial.cacheTtlSec)) {
    gatewayPolicy.cacheTtlSec = Math.max(10, Math.min(3600, Math.round(partial.cacheTtlSec)));
  }
  if (typeof partial.ipDailySafetyCap === 'number' && Number.isFinite(partial.ipDailySafetyCap)) {
    gatewayPolicy.ipDailySafetyCap = Math.max(10, Math.min(5000, Math.round(partial.ipDailySafetyCap)));
  }
  if (typeof partial.ipMinuteSafetyCap === 'number' && Number.isFinite(partial.ipMinuteSafetyCap)) {
    gatewayPolicy.ipMinuteSafetyCap = Math.max(5, Math.min(500, Math.round(partial.ipMinuteSafetyCap)));
  }
  if (partial.laneConcurrency && typeof partial.laneConcurrency === 'object') {
    const lc = partial.laneConcurrency;
    if (typeof lc.chat === 'number') gatewayPolicy.laneConcurrency.chat = Math.max(1, Math.min(64, Math.round(lc.chat)));
    if (typeof lc.voice === 'number') gatewayPolicy.laneConcurrency.voice = Math.max(1, Math.min(32, Math.round(lc.voice)));
    if (typeof lc.image === 'number') gatewayPolicy.laneConcurrency.image = Math.max(1, Math.min(32, Math.round(lc.image)));
    if (typeof lc.video === 'number') gatewayPolicy.laneConcurrency.video = Math.max(1, Math.min(16, Math.round(lc.video)));
    if (typeof lc.audio === 'number') gatewayPolicy.laneConcurrency.audio = Math.max(1, Math.min(32, Math.round(lc.audio)));
  }
  gatewayPolicy.updatedBy = updatedBy;
  gatewayPolicy.updatedAt = new Date().toISOString();
  return gatewayPolicy;
}
