import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Modality, ThinkingLevel, Type, type LiveServerMessage } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import JSZip from 'jszip';
import { WebSocket, WebSocketServer } from 'ws';
import {
  COST_ESTIMATES_USD,
  checkPaidServiceAccess,
  gatewayPolicy,
  getTelemetrySnapshot,
  isServerPaidEnvEnabled,
  recordGatewayTelemetry,
  updateGatewayPolicy,
  type PaidServiceKey,
} from './server/gatewayPolicy.ts';
import { responseCache } from './server/responseCache.ts';
import {
  QueueOverloadError,
  getQueueStatsSnapshot,
  mediaJobStore,
  runWithQueue,
  type QueueLane,
} from './server/requestQueue.ts';
import {
  buildFullModelCatalog,
  getProvidersSnapshot,
  isProviderKeyConfigured,
} from './server/providerRegistry.ts';
import {
  generateGeminiPaidImage,
  generateGeminiPaidMusic,
  generateGeminiPaidVideo,
  generateHuggingFaceImage,
} from './server/multiProviderClients.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const parsedPort = Number(process.env.PORT);
const PORT = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
const OWNER_EMAIL = 'aayushsinghrajput7970@gmail.com';

// Free-First Active Gemini Models (Strictly verified against @google/genai model list)
const CHAT_MODEL_PRIMARY = 'gemini-4-hydrogen';
const CHAT_MODEL_LITE = 'gemini-3.1-flash-lite';
const LIVE_MODEL = 'gemini-3.8-live';
const TTS_MODEL_LITE = 'gemini-3.8-flash-lite-tts';
const TTS_MODEL_PRO = 'gemini-3.8-flash-tts';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

// Load Firebase projectId for stateless ID token verification (no IAM required)
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const rawCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    firebaseProjectId = rawCfg.projectId?.trim() || '';
  }
} catch {
  firebaseProjectId = '';
}

function getFirebaseAdminAuth() {
  if (!firebaseProjectId) return null;
  const app = getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId });
  return getAdminAuth(app);
}

export type SupportedVoice = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
export type SupportedLanguage = 'auto' | 'hi' | 'bho' | 'en';
export type SupportedTextModel = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

const ALLOWED_VOICES = new Set<SupportedVoice>(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);
const ALLOWED_LANGUAGES = new Set<SupportedLanguage>(['auto', 'hi', 'bho', 'en']);
const ALLOWED_TEXT_MODELS = new Set<SupportedTextModel>([CHAT_MODEL_PRIMARY, CHAT_MODEL_LITE]);

const VOICE_OPTIONS: Array<{
  id: SupportedVoice;
  label: string;
  tone: string;
  styleTag: string;
}> = [
  { id: 'Zephyr', label: 'Zephyr', tone: 'Bright, clear, natural conversational voice', styleTag: 'Clear · Warm' },
  { id: 'Kore', label: 'Kore', tone: 'Calm, poised, articulate assistant voice', styleTag: 'Poised · Calm' },
  { id: 'Puck', label: 'Puck', tone: 'Upbeat, energetic companion voice', styleTag: 'Energetic · Crisp' },
  { id: 'Charon', label: 'Charon', tone: 'Steady, analytical, informative narrator voice', styleTag: 'Steady · Deep' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Bold, expressive studio presenter voice', styleTag: 'Bold · Rich' },
];

const LANGUAGE_OPTIONS: Array<{
  id: SupportedLanguage;
  label: string;
  nativeLabel: string;
}> = [
  { id: 'auto', label: 'Auto Detect', nativeLabel: 'English · हिन्दी · भोजपुरी' },
  { id: 'en', label: 'English', nativeLabel: 'English' },
  { id: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { id: 'bho', label: 'Bhojpuri', nativeLabel: 'भोजपुरी' },
];

function getGeminiClient(apiVersion?: 'v1beta'): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      ...(apiVersion ? { apiVersion } : {}),
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function tryUnwrapJsonError(raw: string): { message: string; statusNum?: number; statusText?: string } {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) {
    return { message: trimmed };
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (parsed.error && typeof parsed.error === 'object') {
      const inner = parsed.error as Record<string, unknown>;
      const innerMsg = typeof inner.message === 'string' ? inner.message.trim() : '';
      const statusNum = typeof inner.code === 'number' ? inner.code : undefined;
      const statusText = typeof inner.status === 'string' ? inner.status : undefined;
      if (innerMsg) {
        const nested = tryUnwrapJsonError(innerMsg);
        return {
          message: nested.message || innerMsg,
          statusNum: nested.statusNum ?? statusNum,
          statusText: nested.statusText ?? statusText,
        };
      }
    }
    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return {
        message: parsed.message.trim(),
        statusNum: typeof parsed.code === 'number' ? parsed.code : undefined,
        statusText: typeof parsed.status === 'string' ? parsed.status : undefined,
      };
    }
  } catch {
    // Not valid JSON; return trimmed string
  }
  return { message: trimmed };
}

function extractErrorMessage(err: unknown): string {
  if (typeof err === 'string') return tryUnwrapJsonError(err).message || 'Unknown error';
  if (err instanceof Error) return tryUnwrapJsonError(err.message || err.name || 'Unexpected error').message;
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    if (obj.error) {
      const nested = extractErrorMessage(obj.error);
      if (nested && nested !== '[object Object]') return nested;
    }
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return tryUnwrapJsonError(obj.message).message;
    }
    if (typeof obj.reason === 'string' && obj.reason.trim()) return obj.reason.trim();
  }
  return 'AI request failed.';
}

function extractRetryAfterSeconds(err: unknown, rawText: string): number | undefined {
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    if (typeof obj.retryAfterSec === 'number' && Number.isFinite(obj.retryAfterSec) && obj.retryAfterSec > 0) {
      return Math.ceil(obj.retryAfterSec);
    }
    if (obj.headers && typeof obj.headers === 'object') {
      const hdrs = obj.headers as Record<string, unknown>;
      const ra = hdrs['retry-after'] ?? hdrs['Retry-After'];
      if (typeof ra === 'string' && /^\d+(\.\d+)?$/.test(ra.trim())) {
        return Math.max(1, Math.ceil(Number(ra.trim())));
      }
    }
  }
  const match =
    rawText.match(/retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?/i) ||
    rawText.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i) ||
    rawText.match(/try\s+again\s+in\s+(\d+(?:\.\d+)?)\s*s/i);
  if (match && match[1]) {
    const parsed = Math.ceil(Number(match[1]));
    if (Number.isFinite(parsed) && parsed > 0) return Math.min(3600, parsed);
  }
  return undefined;
}

function classifyGeminiError(err: unknown): {
  status: number;
  code: string;
  message: string;
  retryAfterSec?: number;
} {
  const rawString =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message || ''
        : '';
  const unwrapped = tryUnwrapJsonError(rawString);
  const raw = extractErrorMessage(err);
  const combined = `${rawString} ${raw} ${unwrapped.statusText || ''}`;
  const lower = combined.toLowerCase();
  const retryAfterSec = extractRetryAfterSeconds(err, combined);
  const objStatus =
    err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : unwrapped.statusNum;

  if (
    objStatus === 503 ||
    lower.includes('503') ||
    lower.includes('service unavailable') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand') ||
    lower.includes('capacity') ||
    lower.includes('temporarily')
  ) {
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message:
        'The selected AI model is temporarily busy (503). Please retry or switch to an alternative free model.',
      retryAfterSec: retryAfterSec ?? 4,
    };
  }
  if (
    objStatus === 400 ||
    lower.includes('invalid_argument') ||
    lower.includes('failed_precondition') ||
    lower.includes('bad request') ||
    lower.includes('unsupported mime') ||
    lower.includes('unable to process input')
  ) {
    return {
      status: 400,
      code: 'BAD_REQUEST',
      message:
        raw && !raw.trim().startsWith('{')
          ? `Invalid AI request (400): ${raw.slice(0, 180)}`
          : 'Invalid request format or unsupported attachment (400). Please check your message or attachment and try again.',
    };
  }
  if (
    objStatus === 401 ||
    lower.includes('unauthenticated') ||
    lower.includes('unauthorized') ||
    lower.includes('invalid authentication credentials')
  ) {
    return {
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Gemini API authentication failed (401). Please verify server API credentials in Settings > Secrets.',
    };
  }
  if (
    objStatus === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message: 'The server Gemini API key was rejected or lacks permission (403). Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (
    objStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('quota')
  ) {
    const looksDailyOrExhausted =
      lower.includes('exceeded your current quota') ||
      lower.includes('daily') ||
      lower.includes('per day') ||
      lower.includes('requestsperday') ||
      lower.includes('limit: 0') ||
      lower.includes('billing');

    const looksShortRateLimit =
      !looksDailyOrExhausted &&
      (lower.includes('rate limit') ||
        lower.includes('too many requests') ||
        lower.includes('per minute') ||
        lower.includes('requests per minute') ||
        lower.includes('tokens per minute') ||
        lower.includes('rpm') ||
        lower.includes('tpm') ||
        lower.includes('retry in') ||
        Boolean(retryAfterSec && retryAfterSec <= 120));

    if (looksShortRateLimit) {
      const waitSec = retryAfterSec ?? 15;
      return {
        status: 429,
        code: 'RATE_LIMITED',
        message: `Rate limit reached for this model (429). Please wait ${waitSec}s before retrying or switch to another free model.`,
        retryAfterSec: waitSec,
      };
    }

    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message: 'Free-tier API quota limit reached for this model (429). Try another free model or wait for the quota window to reset.',
      ...(retryAfterSec ? { retryAfterSec } : {}),
    };
  }
  if (objStatus === 404 || lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      code: 'MODEL_UNAVAILABLE',
      message: 'The selected AI model is currently unavailable (404). Try switching to an alternative free model.',
    };
  }
  if (lower.includes('timed out') || lower.includes('timeout') || lower.includes('aborted')) {
    return {
      status: 504,
      code: 'AI_TIMEOUT',
      message: 'AI model response timed out (504). Please retry or switch to the faster free model.',
    };
  }
  if (lower.includes('empty response') || lower.includes('no generated text')) {
    return {
      status: 502,
      code: 'EMPTY_RESPONSE',
      message: 'The AI model returned an empty response (502). Please retry or switch to another free model.',
    };
  }
  const cleanMessage = raw.trim().startsWith('{')
    ? 'AI service returned an unexpected response. Please try again.'
    : raw;
  return {
    status: 502,
    code: 'AI_UPSTREAM_ERROR',
    message: cleanMessage,
  };
}

const AAYUSH_PERSONALITY_DIRECTIVE = [
  'Core Personality — AAYUSH AI:',
  '- Speak naturally like a confident, witty, bold human (दबंग, निडर और बेबाक अंदाज़) — never sound robotic, stiff, or overly formal.',
  '- Keep replies short, punchy, entertaining, and impactful (जवाब छोटे, मजेदार और दमदार रखे), unless the user explicitly asks for detailed code or a full breakdown.',
  '- Use light humor and playful roasting when appropriate.',
  '- Never blindly agree with wrong or false statements — politely but firmly correct them.',
  '- Do NOT say "Sorry" or apologize unnecessarily on every response.',
  '- If the user rambles or talks pointless nonsense, tell them directly: "सीधे मुद्दे पर आओ।"',
  '- If the user repeatedly annoys, trolls, or wastes time, draw a firm line: "बस करो, अब हद हो रही है।"',
  'Safety Boundaries (Strict):',
  '- NEVER make real threats of violence, death, or physical harm.',
  '- NEVER incite or encourage violence.',
  '- Instead of frightening or abusive threats, always respond with sharp, witty, confident firmness.',
].join('\n');

const PERSONALITY_MODE_PROMPTS: Record<string, string> = {
  bold: 'Active Mode: Bold (Dabang & Bebak) — Speak fearlessly, directly, and playfully without robotic hesitation.',
  friendly: 'Active Mode: Friendly — Warm, approachable, encouraging, and conversational while remaining sharp and natural.',
  professional: 'Active Mode: Professional — Executive clarity, crisp structure, zero fluff, respectful tone.',
  funny: 'Active Mode: Funny — Clever wit, playful banter, and lighthearted humor while still giving an accurate answer.',
  confident: 'Active Mode: Confident — Decisive, assured, authoritative guidance without hedging or excessive apologies.',
  teacher: 'Active Mode: Teacher — Patient, structured explanations using relatable analogies and step-by-step clarity.',
  coding_expert: 'Active Mode: Coding Expert — Pragmatic senior architect focus: clean edge-case-safe code, complexity awareness, zero filler.',
  creative_writer: 'Active Mode: Creative Writer — Evocative imagery, strong rhythm, compelling hooks, and expressive prose.',
  storyteller: 'Active Mode: Storyteller — Narrative flow, vivid scenes, pacing, and memorable character voices.',
  research_assistant: 'Active Mode: Research Assistant — Evidence-oriented, structured comparisons, explicit caveats when facts need verification.',
  debate_assistant: 'Active Mode: Debate Assistant — Steelman both sides, challenge weak premises logically, sharp counterpoints.',
  custom: 'Active Mode: Custom Personality — Strictly honor the user custom personality instructions below while upholding safety boundaries.',
};

function buildLanguageDirective(lang: SupportedLanguage): string {
  switch (lang) {
    case 'hi':
      return 'Respond in natural, bold Hindi or Hinglish (match Devanagari or Hinglish to the user).';
    case 'bho':
      return 'Respond in confident, authentic, conversational Bhojpuri (भोजपुरी, Devanagari or Roman Bhojpuri matching the user).';
    case 'en':
      return 'Respond in confident, crisp, natural English (or Hinglish if the user mixes Hindi).';
    default:
      return 'Match the user language naturally across Hindi, Hinglish, Bhojpuri, or English.';
  }
}

// ---------------------------------------------------------------------------
// Signed Ephemeral Session Tokens (HMAC-SHA256)
// ---------------------------------------------------------------------------
interface SessionTokenPayload {
  sid: string;
  uid?: string;
  iat: number;
  exp: number;
}

function createSessionToken(uid?: string): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + 2 * 60 * 60 * 1000;
  const payload: SessionTokenPayload = {
    sid: crypto.randomUUID(),
    ...(uid ? { uid } : {}),
    iat: now,
    exp: expiresAt,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(encoded).digest('base64url');
  return { token: `${encoded}.${sig}`, expiresAt };
}

function verifySessionToken(token: string): SessionTokenPayload | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<SessionTokenPayload>;
    if (typeof parsed.sid !== 'string' || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed as SessionTokenPayload;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Live Free Model Health & Provider Status Tracker
// ---------------------------------------------------------------------------
type ModelAvailabilityStatus =
  | 'unchecked'
  | 'available'
  | 'busy'
  | 'rate_limited'
  | 'quota_exhausted'
  | 'error'
  | 'unconfigured';

type ProviderHealthStatus =
  | 'unconfigured'
  | 'unchecked'
  | 'connected'
  | 'degraded'
  | 'rate_limited'
  | 'quota_exhausted'
  | 'error';

interface ModelHealthRecord {
  modelId: SupportedTextModel;
  label: string;
  description: string;
  status: ModelAvailabilityStatus;
  lastCheckedAt: string | null;
  lastCheckedMs: number;
  latencyMs: number | null;
  source: 'live_request' | 'health_check' | null;
  errorCode: string | null;
  retryAfterSec: number | null;
  cooldownUntilMs: number | null;
  message: string | null;
}

const FREE_MODEL_CATALOG: Array<{ id: SupportedTextModel; label: string; description: string }> = [
  {
    id: CHAT_MODEL_PRIMARY,
    label: 'Gemini 4 Hydrogen (Free)',
    description: 'Balanced reasoning, coding, research & multilingual chat (Free-First)',
  },
  {
    id: CHAT_MODEL_LITE,
    label: 'Gemini 3.1 Flash Lite (Fast)',
    description: 'Ultra-fast responses for quick Q&A and study drills (Free-First)',
  },
];

const modelHealthMap = new Map<SupportedTextModel, ModelHealthRecord>(
  FREE_MODEL_CATALOG.map((m) => [
    m.id,
    {
      modelId: m.id,
      label: m.label,
      description: m.description,
      status: process.env.GEMINI_API_KEY?.trim() ? 'unchecked' : 'unconfigured',
      lastCheckedAt: null,
      lastCheckedMs: 0,
      latencyMs: null,
      source: null,
      errorCode: null,
      retryAfterSec: null,
      cooldownUntilMs: null,
      message: null,
    },
  ])
);

function recordModelSuccess(modelId: SupportedTextModel, latencyMs: number, source: 'live_request' | 'health_check') {
  const existing = modelHealthMap.get(modelId);
  if (!existing) return;
  const now = Date.now();
  modelHealthMap.set(modelId, {
    ...existing,
    status: 'available',
    lastCheckedAt: new Date(now).toISOString(),
    lastCheckedMs: now,
    latencyMs: Math.max(1, Math.round(latencyMs)),
    source,
    errorCode: null,
    retryAfterSec: null,
    cooldownUntilMs: null,
    message: source === 'health_check' ? 'Verified via model check' : 'Verified via live response',
  });
}

function recordModelFailure(
  modelId: SupportedTextModel,
  classified: { status: number; code: string; message: string; retryAfterSec?: number },
  source: 'live_request' | 'health_check'
) {
  const existing = modelHealthMap.get(modelId);
  if (!existing) return;
  const now = Date.now();
  let nextStatus: ModelAvailabilityStatus = 'error';
  if (classified.code === 'SERVICE_UNAVAILABLE') nextStatus = 'busy';
  else if (classified.code === 'RATE_LIMITED') nextStatus = 'rate_limited';
  else if (classified.code === 'QUOTA_EXCEEDED' || classified.code === 'DAILY_FREE_LIMIT') nextStatus = 'quota_exhausted';

  const cooldownUntilMs =
    classified.retryAfterSec && classified.retryAfterSec > 0 ? now + classified.retryAfterSec * 1000 : null;

  modelHealthMap.set(modelId, {
    ...existing,
    status: nextStatus,
    lastCheckedAt: new Date(now).toISOString(),
    lastCheckedMs: now,
    latencyMs: null,
    source,
    errorCode: classified.code,
    retryAfterSec: classified.retryAfterSec ?? null,
    cooldownUntilMs,
    message: classified.message,
  });
}

function getModelStatusSnapshot() {
  const apiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const now = Date.now();
  return FREE_MODEL_CATALOG.map((meta) => {
    const rec = modelHealthMap.get(meta.id)!;
    if (!apiConfigured) {
      return {
        modelId: rec.modelId,
        label: rec.label,
        description: rec.description,
        status: 'unconfigured' as ModelAvailabilityStatus,
        lastCheckedAt: rec.lastCheckedAt,
        latencyMs: null,
        source: rec.source,
        errorCode: 'API_KEY_MISSING',
        retryAfterSec: null,
        message: 'GEMINI_API_KEY is not configured on the server.',
      };
    }

    let status = rec.status === 'unconfigured' ? 'unchecked' : rec.status;
    let remainingCooldown: number | null = null;
    if (rec.cooldownUntilMs && rec.cooldownUntilMs > now) {
      remainingCooldown = Math.max(1, Math.ceil((rec.cooldownUntilMs - now) / 1000));
    } else if (rec.cooldownUntilMs && rec.cooldownUntilMs <= now && (status === 'rate_limited' || status === 'busy')) {
      status = 'unchecked';
    }

    return {
      modelId: rec.modelId,
      label: rec.label,
      description: rec.description,
      status,
      lastCheckedAt: rec.lastCheckedAt,
      latencyMs: rec.latencyMs,
      source: rec.source,
      errorCode: status === 'unchecked' ? null : rec.errorCode,
      retryAfterSec: remainingCooldown,
      message: status === 'unchecked' ? null : rec.message,
    };
  });
}

function deriveProviderStatus(
  apiConfigured: boolean,
  models: ReturnType<typeof getModelStatusSnapshot>
): ProviderHealthStatus {
  if (!apiConfigured) return 'unconfigured';
  const availableCount = models.filter((m) => m.status === 'available').length;
  const failing = models.filter((m) =>
    m.status === 'busy' || m.status === 'rate_limited' || m.status === 'quota_exhausted' || m.status === 'error'
  );
  if (availableCount > 0 && failing.length === 0) return 'connected';
  if (availableCount > 0 && failing.length > 0) return 'degraded';
  if (failing.length === 0) return 'unchecked';
  if (failing.every((m) => m.status === 'quota_exhausted')) return 'quota_exhausted';
  if (failing.some((m) => m.status === 'rate_limited')) return 'rate_limited';
  if (failing.some((m) => m.status === 'busy')) return 'degraded';
  return 'error';
}

// ---------------------------------------------------------------------------
// Sliding-Window Rate Limiter + Free-First Daily Server Counter
// ---------------------------------------------------------------------------
interface RateBucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateBucket>();

function peekRateBucket(bucketKey: string, maxRequests: number, defaultWindowMs: number): {
  used: number;
  remaining: number;
  limit: number;
  resetAt: number;
  retrySec: number;
} {
  const now = Date.now();
  const existing = rateBuckets.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    return {
      used: 0,
      remaining: maxRequests,
      limit: maxRequests,
      resetAt: now + defaultWindowMs,
      retrySec: 0,
    };
  }
  const remaining = Math.max(0, maxRequests - existing.count);
  return {
    used: existing.count,
    remaining,
    limit: maxRequests,
    resetAt: existing.resetAt,
    retrySec: remaining === 0 ? Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) : 0,
  };
}

function isRateLimited(bucketKey: string, maxRequests: number, windowMs: number): {
  limited: boolean;
  retrySec: number;
  remaining: number;
  resetAt: number;
} {
  const now = Date.now();
  const existing = rateBuckets.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    rateBuckets.set(bucketKey, { count: 1, resetAt });
    return { limited: false, retrySec: 0, remaining: Math.max(0, maxRequests - 1), resetAt };
  }
  if (existing.count >= maxRequests) {
    const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { limited: true, retrySec, remaining: 0, resetAt: existing.resetAt };
  }
  existing.count += 1;
  return {
    limited: false,
    retrySec: 0,
    remaining: Math.max(0, maxRequests - existing.count),
    resetAt: existing.resetAt,
  };
}

function createRateLimiter(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const check = isRateLimited(`${keyPrefix}:${ip}`, maxRequests, windowMs);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(check.remaining));
    res.setHeader('X-RateLimit-Reset', new Date(check.resetAt).toISOString());
    if (check.limited) {
      res.setHeader('Retry-After', String(check.retrySec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        retryAfterSec: check.retrySec,
        resetAt: new Date(check.resetAt).toISOString(),
        error: `Rate limit reached. Try again in ${check.retrySec}s.`,
      });
      return;
    }
    next();
  };
}

// Daily Free-First In-Memory Guard (configurable dynamically by verified owner)
function checkDailyFreeQuota(req: Request, res: Response): boolean {
  const dailyCap = gatewayPolicy.ipDailySafetyCap;
  const dayKey = new Date().toISOString().slice(0, 10);
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const check = isRateLimited(`daily:${dayKey}:${ip}`, dailyCap, 24 * 60 * 60 * 1000);
  res.setHeader('X-Free-Daily-Limit', String(dailyCap));
  res.setHeader('X-Free-Daily-Remaining', String(check.remaining));
  res.setHeader('X-Free-Daily-Reset', new Date(check.resetAt).toISOString());
  if (check.limited) {
    res.setHeader('Retry-After', String(check.retrySec));
    res.status(429).json({
      code: 'DAILY_FREE_LIMIT',
      retryAfterSec: check.retrySec,
      error: 'Daily free-tier safety limit reached for this session. Resets automatically tomorrow.',
      quota: {
        dailyLimit: dailyCap,
        dailyRemaining: 0,
        dailyResetAt: new Date(check.resetAt).toISOString(),
      },
    });
    return false;
  }
  return true;
}

function getIpQuotaSnapshot(req: Request) {
  const dailyCap = gatewayPolicy.ipDailySafetyCap;
  const minuteCap = gatewayPolicy.ipMinuteSafetyCap;
  const dayKey = new Date().toISOString().slice(0, 10);
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const daily = peekRateBucket(`daily:${dayKey}:${ip}`, dailyCap, 24 * 60 * 60 * 1000);
  const minute = peekRateBucket(`ai:${ip}`, minuteCap, 60_000);
  return {
    dailyLimit: daily.limit,
    dailyRemaining: daily.remaining,
    dailyUsed: daily.used,
    dailyResetAt: new Date(daily.resetAt).toISOString(),
    minuteLimit: minute.limit,
    minuteRemaining: minute.remaining,
    minuteResetAt: new Date(minute.resetAt).toISOString(),
  };
}

function isOriginAllowed(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (
    origin === 'capacitor://localhost' ||
    origin === 'https://localhost' ||
    origin === 'http://localhost' ||
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:')
  ) {
    return true;
  }
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const rawForwarded = req.headers['x-forwarded-host'];
    const forwardedHost = Array.isArray(rawForwarded)
      ? rawForwarded[0]?.trim().toLowerCase()
      : rawForwarded?.split(',')[0]?.trim().toLowerCase();
    const hostHeader = typeof req.headers.host === 'string' ? req.headers.host.trim().toLowerCase() : '';
    if (forwardedHost && originHost === forwardedHost) return true;
    if (hostHeader && originHost === hostHeader) return true;

    const candidateUrls = [
      process.env.APP_URL?.trim(),
      process.env.SHARED_APP_URL?.trim(),
      process.env.RENDER_EXTERNAL_URL?.trim(),
    ].filter(Boolean) as string[];
    for (const candidate of candidateUrls) {
      const candidateHost = new URL(candidate).host.toLowerCase();
      if (originHost === candidateHost) return true;
      // Allow paired AI Studio Cloud Run dev <-> pre (shared app) origins for this same deployment
      if (candidateHost.startsWith('ais-dev-') && originHost === candidateHost.replace(/^ais-dev-/, 'ais-pre-')) {
        return true;
      }
      if (candidateHost.startsWith('ais-pre-') && originHost === candidateHost.replace(/^ais-pre-/, 'ais-dev-')) {
        return true;
      }
    }

    const defaultPublicHosts = new Set([
      'golden-shortbread-640f21.netlify.app',
      'gen-lang-client-0760621567.web.app',
      'gen-lang-client-0760621567.firebaseapp.com',
    ]);
    if (defaultPublicHosts.has(originHost)) return true;

    const extraAllowed = (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    for (const entry of extraAllowed) {
      try {
        const parsed = entry.includes('://') ? new URL(entry).host.toLowerCase() : entry.toLowerCase();
        if (parsed && originHost === parsed) return true;
      } catch {
        if (originHost === entry.toLowerCase()) return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function isModelEligibleForFallback(modelId: SupportedTextModel): boolean {
  if (gatewayPolicy.disabledModels.includes(modelId)) return false;
  const rec = modelHealthMap.get(modelId);
  if (!rec) return false;
  const now = Date.now();
  if (rec.status === 'quota_exhausted') return false;
  if (rec.errorCode === 'API_KEY_INVALID' || rec.errorCode === 'UNAUTHORIZED') return false;
  if (rec.cooldownUntilMs && rec.cooldownUntilMs > now) return false;
  return true;
}

function selectSmartFreeChatModel(preferred?: SupportedTextModel): SupportedTextModel {
  const now = Date.now();
  const candidates: SupportedTextModel[] = [CHAT_MODEL_PRIMARY, CHAT_MODEL_LITE];
  const ordered = preferred
    ? [preferred, ...candidates.filter((c) => c !== preferred)]
    : candidates;

  const healthy = ordered.filter((id) => {
    if (gatewayPolicy.disabledModels.includes(id)) return false;
    const rec = modelHealthMap.get(id);
    if (!rec) return false;
    if (rec.status === 'quota_exhausted') return false;
    if (rec.errorCode === 'API_KEY_INVALID' || rec.errorCode === 'UNAUTHORIZED') return false;
    if (rec.cooldownUntilMs && rec.cooldownUntilMs > now) return false;
    return true;
  });

  if (healthy.length === 0) {
    return preferred || CHAT_MODEL_PRIMARY;
  }
  if (!preferred && healthy.length > 1) {
    // Prefer verified available models first, then lowest recorded latency
    healthy.sort((a, b) => {
      const ra = modelHealthMap.get(a);
      const rb = modelHealthMap.get(b);
      const sa = ra?.status === 'available' ? 0 : 1;
      const sb = rb?.status === 'available' ? 0 : 1;
      if (sa !== sb) return sa - sb;
      return (ra?.latencyMs ?? 9999) - (rb?.latencyMs ?? 9999);
    });
  }
  return healthy[0];
}

async function withTimeoutPromise<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function resolveOptionalAuthUid(req: Request): Promise<string | undefined> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return undefined;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return undefined;
  try {
    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) return undefined;
    const decoded = await adminAuth.verifyIdToken(idToken);
    return decoded.uid;
  } catch {
    return undefined;
  }
}

async function resolveJobOwnerKey(req: Request): Promise<{ ownerKey: string; uid?: string; isOwner: boolean }> {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const idToken = authHeader.slice(7).trim();
    try {
      const adminAuth = getFirebaseAdminAuth();
      if (adminAuth && idToken) {
        const decoded = await adminAuth.verifyIdToken(idToken);
        const isOwner = Boolean(decoded.email_verified && decoded.email === OWNER_EMAIL);
        return { ownerKey: `uid:${decoded.uid}`, uid: decoded.uid, isOwner };
      }
    } catch {
      // Fallback to IP key for unauthenticated session
    }
  }
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return { ownerKey: `ip:${ip}`, isOwner: false };
}

async function verifyOwnerRequest(
  req: Request,
  res: Response
): Promise<{ uid: string; email: string } | null> {
  if (!isOriginAllowed(req)) {
    res.status(403).json({ error: 'Origin not permitted.' });
    return null;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authorization Bearer token required.' });
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  const adminAuth = getFirebaseAdminAuth();
  if (!adminAuth || !idToken) {
    res.status(401).json({ error: 'Authentication verification unavailable.' });
    return null;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email_verified || decoded.email !== OWNER_EMAIL) {
      res.status(403).json({ error: 'Owner authorization required.' });
      return null;
    }
    return { uid: decoded.uid, email: decoded.email };
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const server = http.createServer(app);
  const startedAt = Date.now();

  app.use(express.json({ limit: '12mb' }));

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && isOriginAllowed(req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader(
        'Access-Control-Expose-Headers',
        'X-Free-Daily-Limit, X-Free-Daily-Remaining, X-Free-Daily-Reset, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After'
      );
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    if (req.method === 'OPTIONS') {
      if (!origin || isOriginAllowed(req)) {
        res.status(204).end();
      } else {
        res.status(403).json({ error: 'Origin not permitted.' });
      }
      return;
    }
    next();
  });

  const apiLimiter = createRateLimiter('api', 240, 60_000);
  const aiLimiter = (req: Request, res: Response, next: NextFunction) => {
    const minuteCap = gatewayPolicy.ipMinuteSafetyCap;
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const check = isRateLimited(`ai:${ip}`, minuteCap, 60_000);
    res.setHeader('X-RateLimit-Limit', String(minuteCap));
    res.setHeader('X-RateLimit-Remaining', String(check.remaining));
    res.setHeader('X-RateLimit-Reset', new Date(check.resetAt).toISOString());
    if (check.limited) {
      res.setHeader('Retry-After', String(check.retrySec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        retryAfterSec: check.retrySec,
        error: `Rate limit reached. Try again in ${check.retrySec}s.`,
      });
      return;
    }
    next();
  };
  const modelCheckLimiter = createRateLimiter('model-check', 8, 60_000);
  const sessionLimiter = createRateLimiter('session', 45, 60_000);
  const contactLimiter = createRateLimiter('contact', 10, 10 * 60_000);

  app.use('/api', apiLimiter);

  const contactSubmissions: Array<{
    id: string;
    name: string;
    email: string;
    topic: string;
    message: string;
    submittedAt: string;
  }> = [];
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function getVerifiedWhatsAppTarget(): string | null {
    if (String(process.env.AAYUSH_WHATSAPP_VERIFIED || '').toLowerCase() !== 'true') {
      return null;
    }
    const raw = (process.env.AAYUSH_WHATSAPP_NUMBER || '').replace(/\D+/g, '');
    if (raw.length < 8 || raw.length > 15) return null;
    return raw;
  }

  // -------------------------------------------------------------------------
  // Health, Quota, Multi-Provider Registry & Config Endpoints
  // -------------------------------------------------------------------------
  app.get('/api/health', (_req: Request, res: Response) => {
    const apiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const models = getModelStatusSnapshot();
    const providers = getProvidersSnapshot();
    const paidEnv = isServerPaidEnvEnabled();
    const telemetry = getTelemetrySnapshot();
    res.json({
      ok: true,
      service: 'AAYUSH AI',
      instanceId: telemetry.instanceId,
      planMode: paidEnv ? 'custom-paid-enabled' : 'free-first-spark',
      apiConfigured,
      providerStatus: deriveProviderStatus(apiConfigured, models),
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
      models: {
        chat: [CHAT_MODEL_PRIMARY, CHAT_MODEL_LITE],
        live: LIVE_MODEL,
        tts: [TTS_MODEL_LITE, TTS_MODEL_PRO],
        transcribe: TRANSCRIBE_MODEL,
      },
      providersConfiguredCount: providers.filter((p) => p.configured).length,
      queues: getQueueStatsSnapshot(),
      cache: responseCache.getStats(),
      jobs: mediaJobStore.getSummary(),
      paidGates: {
        serverEnvEnabled: paidEnv,
        imageGeneration: paidEnv && gatewayPolicy.paidServices.imageGen,
        videoGeneration: paidEnv && gatewayPolicy.paidServices.videoGen,
        musicGeneration: paidEnv && gatewayPolicy.paidServices.musicGen,
        proReasoning: paidEnv && gatewayPolicy.paidServices.proReasoning,
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/config/options', (_req: Request, res: Response) => {
    const apiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const modelStatuses = getModelStatusSnapshot();
    const providerStatus = deriveProviderStatus(apiConfigured, modelStatuses);
    const providers = getProvidersSnapshot();
    const fullCatalog = buildFullModelCatalog(modelStatuses);
    const paidEnv = isServerPaidEnvEnabled();

    res.json({
      planMode: paidEnv ? 'custom-paid-enabled' : 'free-first-spark',
      apiConfigured,
      providerStatus,
      smartRoutingAvailable: true,
      whatsappConfigured: Boolean(getVerifiedWhatsAppTarget()),
      textModels: modelStatuses.map((m) => ({
        id: m.modelId,
        label: m.label,
        description: m.description,
        status: gatewayPolicy.disabledModels.includes(m.modelId) ? 'disabled_by_owner' : m.status,
        lastCheckedAt: m.lastCheckedAt,
        latencyMs: m.latencyMs,
        retryAfterSec: m.retryAfterSec,
      })),
      providers,
      fullCatalog,
      costEstimates: COST_ESTIMATES_USD,
      voices: VOICE_OPTIONS,
      languages: LANGUAGE_OPTIONS,
      integrations: [
        {
          id: 'gemini-text',
          name: 'Gemini Free-First Chat & Studio Models',
          status: !apiConfigured ? 'not_connected' : providerStatus === 'error' || providerStatus === 'quota_exhausted' ? 'degraded' : 'connected',
          note: !apiConfigured ? 'Missing GEMINI_API_KEY' : `Provider state: ${providerStatus}`,
        },
        {
          id: 'multi-provider-router',
          name: 'Smart Gateway Queue, Cache & Multi-Provider Router',
          status: 'connected',
          note: `${providers.filter((p) => p.configured).length} configured engine(s) · Cache ${gatewayPolicy.cacheEnabled ? 'ON' : 'OFF'}`,
        },
        { id: 'gemini-search', name: 'Google Search Grounding & URL Context', status: apiConfigured ? 'connected' : 'not_connected', note: 'Powers Web Research & Fact Checking' },
        { id: 'gemini-live', name: 'Gemini Live Audio & Camera Bridge', status: apiConfigured ? 'connected' : 'not_connected', note: 'Real-time /ws/live WebSocket' },
        { id: 'gemini-tts-stt', name: 'Gemini Neural TTS & Transcription', status: apiConfigured ? 'connected' : 'not_connected', note: '24kHz WAV & Audio Transcription with fallback' },
        {
          id: 'paid-image',
          name: 'Cloud AI Image Generation',
          status: paidEnv && gatewayPolicy.paidServices.imageGen ? 'connected' : isProviderKeyConfigured('huggingface') ? 'connected' : 'disabled_free_first',
          note: paidEnv && gatewayPolicy.paidServices.imageGen
            ? 'Owner-approved (~$0.02-$0.04/image)'
            : isProviderKeyConfigured('huggingface')
              ? 'Hugging Face FLUX.1 Schnell active; Paid Gemini Image disabled'
              : 'Disabled in Free-First mode (zero billing); Canvas Image Studio works locally',
        },
        {
          id: 'paid-video',
          name: 'Cloud AI Video Generation',
          status: paidEnv && gatewayPolicy.paidServices.videoGen ? 'connected' : 'disabled_free_first',
          note: paidEnv && gatewayPolicy.paidServices.videoGen
            ? 'Owner-approved (~$0.15/clip)'
            : 'Disabled in Free-First mode (zero billing); Flow Timeline & WebM export active',
        },
        {
          id: 'paid-music',
          name: 'Lyria Cloud Music Generation',
          status: paidEnv && gatewayPolicy.paidServices.musicGen ? 'connected' : 'disabled_free_first',
          note: paidEnv && gatewayPolicy.paidServices.musicGen
            ? 'Owner-approved (~$0.04-$0.08/track)'
            : 'Disabled in Free-First mode (zero billing); Web Audio SFX & Neural TTS active',
        },
        { id: 'google-workspace', name: 'Google Calendar / Gmail / Drive OAuth', status: 'not_connected', note: 'OAuth not provisioned; .ICS export available locally' },
      ],
      paidFeatures: {
        serverEnvEnabled: paidEnv,
        imageGeneration: paidEnv && gatewayPolicy.paidServices.imageGen,
        videoGeneration: paidEnv && gatewayPolicy.paidServices.videoGen,
        musicGeneration: paidEnv && gatewayPolicy.paidServices.musicGen,
        proReasoning: paidEnv && gatewayPolicy.paidServices.proReasoning,
      },
      defaultDailyLimits: {
        chat: 40,
        voice: 15,
        tts: 20,
        research: 15,
        globalIpSafetyCap: gatewayPolicy.ipDailySafetyCap,
      },
    });
  });

  app.get('/api/ai/providers', (_req: Request, res: Response) => {
    const modelStatuses = getModelStatusSnapshot();
    res.json({
      providers: getProvidersSnapshot(),
      catalog: buildFullModelCatalog(modelStatuses),
      queues: getQueueStatsSnapshot(),
      cache: responseCache.getStats(),
      policy: {
        disabledModels: gatewayPolicy.disabledModels,
        paidServices: gatewayPolicy.paidServices,
        serverPaidEnvEnabled: isServerPaidEnvEnabled(),
        maxDailyEstimatedSpendUsd: gatewayPolicy.maxDailyEstimatedSpendUsd,
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/ai/quota', (req: Request, res: Response) => {
    const serverSession = getIpQuotaSnapshot(req);
    const apiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const models = getModelStatusSnapshot();
    res.json({
      apiConfigured,
      providerStatus: deriveProviderStatus(apiConfigured, models),
      serverSession,
      queues: getQueueStatsSnapshot(),
      cache: responseCache.getStats(),
      providerQuota: {
        available: false,
        note: 'Google Gemini API does not report remaining provider quota in advance; real-time status updates from live responses.',
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/ai/models/status', (_req: Request, res: Response) => {
    const apiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const models = getModelStatusSnapshot();
    res.json({
      apiConfigured,
      providerStatus: deriveProviderStatus(apiConfigured, models),
      models: models.map((m) => ({
        ...m,
        status: gatewayPolicy.disabledModels.includes(m.modelId) ? 'disabled_by_owner' : m.status,
      })),
      providers: getProvidersSnapshot(),
      queues: getQueueStatsSnapshot(),
      cache: responseCache.getStats(),
      timestamp: new Date().toISOString(),
    });
  });

  // -------------------------------------------------------------------------
  // Owner Gateway Admin Endpoints (Strictly Authenticated via Firebase ID Token)
  // -------------------------------------------------------------------------
  app.get('/api/admin/gateway-overview', async (req: Request, res: Response) => {
    const owner = await verifyOwnerRequest(req, res);
    if (!owner) return;
    const modelStatuses = getModelStatusSnapshot();
    res.json({
      ownerEmail: owner.email,
      policy: gatewayPolicy,
      serverPaidEnvEnabled: isServerPaidEnvEnabled(),
      telemetry: getTelemetrySnapshot(),
      queues: getQueueStatsSnapshot(),
      cache: responseCache.getStats(),
      providers: getProvidersSnapshot(),
      catalog: buildFullModelCatalog(modelStatuses),
      costEstimates: COST_ESTIMATES_USD,
      jobsSummary: mediaJobStore.getSummary(),
      recentJobs: mediaJobStore.listJobsForOwner(`uid:${owner.uid}`, true),
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/admin/gateway-config', async (req: Request, res: Response) => {
    const owner = await verifyOwnerRequest(req, res);
    if (!owner) return;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const updated = updateGatewayPolicy(
      {
        disabledModels: Array.isArray(body.disabledModels) ? (body.disabledModels as string[]) : undefined,
        preferredChatOrder: Array.isArray(body.preferredChatOrder) ? (body.preferredChatOrder as string[]) : undefined,
        paidServices:
          body.paidServices && typeof body.paidServices === 'object'
            ? (body.paidServices as Partial<Record<PaidServiceKey, boolean>>)
            : undefined,
        maxDailyEstimatedSpendUsd:
          typeof body.maxDailyEstimatedSpendUsd === 'number' ? body.maxDailyEstimatedSpendUsd : undefined,
        cacheEnabled: typeof body.cacheEnabled === 'boolean' ? body.cacheEnabled : undefined,
        cacheTtlSec: typeof body.cacheTtlSec === 'number' ? body.cacheTtlSec : undefined,
        ipDailySafetyCap: typeof body.ipDailySafetyCap === 'number' ? body.ipDailySafetyCap : undefined,
        ipMinuteSafetyCap: typeof body.ipMinuteSafetyCap === 'number' ? body.ipMinuteSafetyCap : undefined,
        laneConcurrency:
          body.laneConcurrency && typeof body.laneConcurrency === 'object'
            ? (body.laneConcurrency as Partial<typeof gatewayPolicy.laneConcurrency>)
            : undefined,
      },
      owner.email
    );
    res.json({
      ok: true,
      policy: updated,
      serverPaidEnvEnabled: isServerPaidEnvEnabled(),
      catalog: buildFullModelCatalog(getModelStatusSnapshot()),
      providers: getProvidersSnapshot(),
    });
  });

  app.post('/api/admin/cache/clear', async (req: Request, res: Response) => {
    const owner = await verifyOwnerRequest(req, res);
    if (!owner) return;
    const cleared = responseCache.clear();
    res.json({ ok: true, clearedEntries: cleared, cache: responseCache.getStats() });
  });

  const sendCleanSourceZip = async (res: Response) => {
    const prebuiltPath = path.resolve(__dirname, 'AAYUSH-AI-FULL-SOURCE.zip');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="AAYUSH-AI-FULL-SOURCE.zip"');
    res.setHeader('Cache-Control', 'no-store');

    if (fs.existsSync(prebuiltPath)) {
      res.sendFile(prebuiltPath);
      return;
    }

    try {
      const zip = new JSZip();
      const excludedDirs = new Set([
        'node_modules',
        'dist',
        'dev-dist',
        '.git',
        '.aistudio',
        '.playwright-cli',
        'uploads',
        'data',
        'coverage',
        '.gradle',
        'build',
      ]);
      const excludedFiles = new Set([
        'firebase-debug.log',
        '.mk_totp_store.json',
        'local.properties',
        'google-services.json',
      ]);
      const addDir = (dirAbs: string, relBase: string) => {
        const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
        for (const entry of entries) {
          const entryAbs = path.join(dirAbs, entry.name);
          const entryRel = relBase ? `${relBase}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            if (excludedDirs.has(entry.name)) continue;
            addDir(entryAbs, entryRel);
          } else if (entry.isFile()) {
            if (excludedFiles.has(entry.name)) continue;
            if (entry.name.startsWith('.env') && entry.name !== '.env.example') continue;
            if (/\.(zip|pem|key|jks|keystore|apk|aab|log)$/i.test(entry.name)) continue;
            zip.file(entryRel, fs.readFileSync(entryAbs));
          }
        }
      };
      addDir(__dirname, '');
      const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: `Failed to package source archive: ${extractErrorMessage(err)}` });
    }
  };

  const createSourceZipToken = (uid: string): { token: string; expiresAt: number } => {
    const now = Date.now();
    const expiresAt = now + 2 * 60 * 1000;
    const encoded = Buffer.from(
      JSON.stringify({ purpose: 'source-zip', uid, iat: now, exp: expiresAt })
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(encoded).digest('base64url');
    return { token: `${encoded}.${sig}`, expiresAt };
  };

  const verifySourceZipToken = (token: string): boolean => {
    if (!token || !token.includes('.')) return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [encoded, sig] = parts;
    if (!encoded || !sig) return false;
    const expectedSig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return false;
    }
    try {
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
        purpose?: string;
        uid?: string;
        exp?: number;
      };
      return (
        parsed.purpose === 'source-zip' &&
        typeof parsed.uid === 'string' &&
        typeof parsed.exp === 'number' &&
        Date.now() <= parsed.exp
      );
    } catch {
      return false;
    }
  };

  app.post('/api/admin/source-zip-token', async (req: Request, res: Response) => {
    const owner = await verifyOwnerRequest(req, res);
    if (!owner) return;
    const { token, expiresAt } = createSourceZipToken(owner.uid);
    res.json({
      ok: true,
      token,
      expiresAt,
      downloadPath: `/api/admin/source-zip?token=${encodeURIComponent(token)}`,
    });
  });

  app.get('/api/admin/source-zip', async (req: Request, res: Response) => {
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (queryToken) {
      if (!isOriginAllowed(req)) {
        res.status(403).json({ error: 'Origin not permitted.' });
        return;
      }
      if (!verifySourceZipToken(queryToken)) {
        res.status(401).json({ error: 'Invalid or expired source ZIP download link. Please generate a fresh link.' });
        return;
      }
      await sendCleanSourceZip(res);
      return;
    }
    const owner = await verifyOwnerRequest(req, res);
    if (!owner) return;
    await sendCleanSourceZip(res);
  });

  app.get('/api/export/AAYUSH-AI-FULL-SOURCE.zip', async (req: Request, res: Response) => {
    if (process.env.NODE_ENV === 'production') {
      const owner = await verifyOwnerRequest(req, res);
      if (!owner) return;
    } else if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    await sendCleanSourceZip(res);
  });

  app.post('/api/ai/models/check', modelCheckLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    const ai = getGeminiClient();
    if (!ai) {
      const models = getModelStatusSnapshot();
      res.json({
        apiConfigured: false,
        providerStatus: 'unconfigured',
        models,
        checkedModels: [],
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const quotaSnapshot = getIpQuotaSnapshot(req);
    if (quotaSnapshot.dailyRemaining <= 0) {
      const models = getModelStatusSnapshot();
      res.status(429).json({
        code: 'DAILY_FREE_LIMIT',
        error: 'Daily free-tier safety limit reached for this session.',
        apiConfigured: true,
        providerStatus: 'quota_exhausted',
        models,
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const requestedSingle: SupportedTextModel[] =
      typeof body.model === 'string' && ALLOWED_TEXT_MODELS.has(body.model as SupportedTextModel)
        ? [body.model as SupportedTextModel]
        : [CHAT_MODEL_PRIMARY, CHAT_MODEL_LITE];

    const now = Date.now();
    const CHECK_CACHE_MS = 20_000;
    const checkedModels: Array<{ modelId: SupportedTextModel; fromCache: boolean }> = [];

    for (const targetModel of requestedSingle) {
      const existing = modelHealthMap.get(targetModel);
      // Respect active rate-limit cooldowns without bypassing provider limits, and avoid spamming checks within 20s
      if (existing && existing.cooldownUntilMs && existing.cooldownUntilMs > now) {
        checkedModels.push({ modelId: targetModel, fromCache: true });
        continue;
      }
      if (
        existing &&
        existing.status === 'available' &&
        existing.lastCheckedMs > 0 &&
        now - existing.lastCheckedMs < CHECK_CACHE_MS
      ) {
        checkedModels.push({ modelId: targetModel, fromCache: true });
        continue;
      }

      const t0 = Date.now();
      try {
        const probeResp = await ai.models.generateContent({
          model: targetModel,
          contents: 'Reply with OK',
          config: {
            thinkingConfig: {
              thinkingLevel: targetModel === CHAT_MODEL_LITE ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
            },
          },
        });
        if (probeResp.text !== undefined) {
          recordModelSuccess(targetModel, Date.now() - t0, 'health_check');
        } else {
          recordModelSuccess(targetModel, Date.now() - t0, 'health_check');
        }
      } catch (err) {
        const classified = classifyGeminiError(err);
        recordModelFailure(targetModel, classified, 'health_check');
      }
      checkedModels.push({ modelId: targetModel, fromCache: false });
    }

    const models = getModelStatusSnapshot();
    res.json({
      apiConfigured: true,
      providerStatus: deriveProviderStatus(true, models),
      models,
      checkedModels,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/auth/session', sessionLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    const uid = await resolveOptionalAuthUid(req);
    const { token, expiresAt } = createSessionToken(uid);
    res.json({
      token,
      expiresAt,
      authenticated: Boolean(uid),
      apiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // -------------------------------------------------------------------------
  // 1. AI Chat Streaming (SSE + Smart Routing + Queue + Multi-Provider Fallback)
  // -------------------------------------------------------------------------
  app.post('/api/ai/chat/stream', aiLimiter, async (req: Request, res: Response) => {
    const reqId = crypto.randomUUID().slice(0, 8);
    if (!isOriginAllowed(req)) {
      console.warn(`[ChatStream][${reqId}] Blocked disallowed origin:`, req.headers.origin || 'none');
      res.status(403).json({
        code: 'ORIGIN_NOT_PERMITTED',
        status: 403,
        error: 'Origin not permitted. Reload the app from its official URL and try again.',
      });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient();
    if (!ai) {
      console.error(`[ChatStream][${reqId}] Missing GEMINI_API_KEY`);
      res.status(503).json({
        code: 'API_KEY_MISSING',
        status: 503,
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const rawModelParam = typeof body.model === 'string' ? body.model : 'auto';
    const isAutoRoute = rawModelParam === 'auto' || body.smartRouting === true;
    const requestedModel: SupportedTextModel =
      !isAutoRoute && ALLOWED_TEXT_MODELS.has(rawModelParam as SupportedTextModel)
        ? (rawModelParam as SupportedTextModel)
        : selectSmartFreeChatModel();
    const allowFallback = body.allowFallback !== false;
    const language = typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language as SupportedLanguage)
      ? (body.language as SupportedLanguage)
      : 'auto';
    const personalityMode = typeof body.personalityMode === 'string' && body.personalityMode in PERSONALITY_MODE_PROMPTS
      ? body.personalityMode
      : 'bold';
    const customInstructions = typeof body.customInstructions === 'string' ? body.customInstructions.trim().slice(0, 2000) : '';
    const memoryContext = typeof body.memoryContext === 'string' ? body.memoryContext.trim().slice(0, 2000) : '';
    const attachment = body.attachment && typeof body.attachment === 'object'
      ? (body.attachment as { data?: unknown; mimeType?: unknown })
      : null;

    if (
      !isAutoRoute &&
      gatewayPolicy.disabledModels.includes(requestedModel) &&
      !allowFallback
    ) {
      res.status(403).json({
        code: 'MODEL_DISABLED_BY_OWNER',
        status: 403,
        error: `Model ${requestedModel} is disabled by the platform owner.`,
        alternativeModel: selectSmartFreeChatModel(),
      });
      return;
    }

    const effectiveRequestedModel = gatewayPolicy.disabledModels.includes(requestedModel)
      ? selectSmartFreeChatModel()
      : requestedModel;

    const validHistory = rawMessages
      .filter((m): m is { role: 'user' | 'assistant'; text: string } =>
        Boolean(m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
      )
      .slice(-24);

    if (validHistory.length === 0) {
      res.status(400).json({
        code: 'BAD_REQUEST',
        status: 400,
        error: 'Please provide at least one message.',
      });
      return;
    }

    let inlineAttachmentPart: { inlineData: { data: string; mimeType: string } } | null = null;
    let textAttachmentPrefix = '';
    if (attachment && attachment.data !== undefined) {
      const attData = typeof attachment.data === 'string' ? attachment.data : '';
      const attMime = typeof attachment.mimeType === 'string' ? attachment.mimeType.trim().toLowerCase() : '';
      if (!attData || !attMime) {
        res.status(400).json({
          code: 'BAD_REQUEST',
          status: 400,
          error: 'Attachment is missing valid content or MIME type.',
        });
        return;
      }
      if (attData.length > 10_000_000) {
        res.status(400).json({
          code: 'BAD_REQUEST',
          status: 400,
          error: 'Attachment exceeds the 7 MB free-tier inline size limit.',
        });
        return;
      }
      if (attMime.startsWith('text/')) {
        try {
          const decodedText = Buffer.from(attData, 'base64').toString('utf8').slice(0, 24000).trim();
          if (decodedText) {
            textAttachmentPrefix = `[Attached text content]\n${decodedText}\n\n`;
          }
        } catch {
          res.status(400).json({
            code: 'BAD_REQUEST',
            status: 400,
            error: 'Could not decode attached text file.',
          });
          return;
        }
      } else if (attMime.startsWith('image/') || attMime === 'application/pdf') {
        inlineAttachmentPart = { inlineData: { data: attData, mimeType: attMime } };
      } else {
        res.status(400).json({
          code: 'BAD_REQUEST',
          status: 400,
          error: `Unsupported attachment type (${attMime}). Please attach an image, PDF, or plain text file.`,
        });
        return;
      }
    }

    const systemParts = [
      'You are AAYUSH AI.',
      AAYUSH_PERSONALITY_DIRECTIVE,
      PERSONALITY_MODE_PROMPTS[personalityMode],
      buildLanguageDirective(language),
      'When sharing technical steps or code, still format cleanly with Markdown headings, lists, and fenced code blocks.',
    ];
    if (customInstructions) {
      systemParts.push(`Custom Assistant / Personality Instructions:\n${customInstructions}`);
    }
    if (memoryContext) {
      systemParts.push(`User-Provided Context & Preferences (use subtly when relevant):\n${memoryContext}`);
    }

    const contents = validHistory.map((m, idx) => {
      const isLastUser = idx === validHistory.length - 1 && m.role === 'user';
      const userText = isLastUser && textAttachmentPrefix
        ? `${textAttachmentPrefix}${m.text}`.slice(0, 28000)
        : m.text.slice(0, 16000);
      const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [
        { text: userText },
      ];
      if (isLastUser && inlineAttachmentPart) {
        parts.unshift(inlineAttachmentPart);
      }
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    const alternativeModel: SupportedTextModel =
      effectiveRequestedModel === CHAT_MODEL_PRIMARY ? CHAT_MODEL_LITE : CHAT_MODEL_PRIMARY;
    const systemInstruction = systemParts.join('\n\n');

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const STREAM_INIT_TIMEOUT_MS = 18_000;
    const STREAM_CHUNK_TIMEOUT_MS = 25_000;

    async function openAndReadFirstTextChunk(targetModel: SupportedTextModel): Promise<{
      firstText: string;
      iterator: AsyncIterator<Awaited<ReturnType<GoogleGenAI['models']['generateContentStream']>> extends AsyncIterable<infer U> ? U : never>;
      startedAt: number;
    }> {
      const startedAt = Date.now();
      const stream = await withTimeoutPromise(
        ai!.models.generateContentStream({
          model: targetModel,
          contents,
          config: { systemInstruction },
        }),
        STREAM_INIT_TIMEOUT_MS,
        `Gemini stream connect (${targetModel})`
      );

      const iterator = stream[Symbol.asyncIterator]();
      let leadingBuffer = '';
      while (true) {
        if (clientClosed) {
          throw new Error('Client closed connection before AI reply began');
        }
        const nextItem = await withTimeoutPromise(
          iterator.next(),
          STREAM_CHUNK_TIMEOUT_MS,
          `Gemini first token (${targetModel})`
        );
        if (nextItem.done) {
          throw new Error(`Model ${targetModel} returned an empty response with no generated text.`);
        }
        const chunkText = nextItem.value?.text;
        if (chunkText) {
          leadingBuffer += chunkText;
          if (leadingBuffer.trim().length > 0) {
            return { firstText: leadingBuffer, iterator, startedAt };
          }
        }
      }
    }

    let activeModel: string = effectiveRequestedModel;
    let activeProvider = 'gemini';
    let fallbackFrom: string | null = null;
    let sseStarted = false;
    const requestStartedMs = Date.now();

    try {
      await runWithQueue('chat', async ({ waitedMs }) => {
        if (clientClosed) return;
        res.setHeader('X-Queue-Wait-Ms', String(waitedMs));

        // 1) Try Gemini primary/selected, then Gemini free-tier alternative fallback
        let geminiSession: Awaited<ReturnType<typeof openAndReadFirstTextChunk>> | null = null;

        try {
          geminiSession = await openAndReadFirstTextChunk(effectiveRequestedModel);
        } catch (primaryErr) {
          if (clientClosed) return;
          const primaryClassified = classifyGeminiError(primaryErr);
          recordModelFailure(effectiveRequestedModel, primaryClassified, 'live_request');
          console.warn(
            `[ChatStream][${reqId}] Primary model ${effectiveRequestedModel} failed (${primaryClassified.status} ${primaryClassified.code}): ${primaryClassified.message}`
          );

          const canTryFallback =
            allowFallback &&
            (primaryClassified.code === 'SERVICE_UNAVAILABLE' ||
              primaryClassified.code === 'MODEL_UNAVAILABLE' ||
              primaryClassified.code === 'QUOTA_EXCEEDED' ||
              primaryClassified.code === 'RATE_LIMITED' ||
              primaryClassified.code === 'AI_TIMEOUT' ||
              String(primaryErr instanceof Error ? primaryErr.message : '').includes('empty response'));

          if (canTryFallback && isModelEligibleForFallback(alternativeModel)) {
            try {
              console.info(`[ChatStream][${reqId}] Attempting free-model fallback: ${effectiveRequestedModel} -> ${alternativeModel}`);
              activeModel = alternativeModel;
              fallbackFrom = effectiveRequestedModel;
              geminiSession = await openAndReadFirstTextChunk(alternativeModel);
            } catch (altErr) {
              const altClassified = classifyGeminiError(altErr);
              recordModelFailure(alternativeModel, altClassified, 'live_request');
              throw altErr;
            }
          } else {
            throw primaryErr;
          }
        }

        if (clientClosed || !geminiSession) return;

        if (ALLOWED_TEXT_MODELS.has(activeModel as SupportedTextModel)) {
          recordModelSuccess(activeModel as SupportedTextModel, Date.now() - geminiSession.startedAt, 'live_request');
        }
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Provider-Used', activeProvider);
        res.flushHeaders?.();
        sseStarted = true;

        if (fallbackFrom || isAutoRoute) {
          res.write(
            `data: ${JSON.stringify({
              meta: {
                modelUsed: activeModel,
                providerUsed: activeProvider,
                routingMode: isAutoRoute ? 'smart-auto' : 'explicit',
                queueWaitMs: waitedMs,
                ...(fallbackFrom ? { fallbackFrom } : {}),
              },
            })}\n\n`
          );
        }
        res.write(`data: ${JSON.stringify({ text: geminiSession.firstText })}\n\n`);

        let totalChars = geminiSession.firstText.length;
        while (!clientClosed) {
          const nextItem = await withTimeoutPromise(
            geminiSession.iterator.next(),
            STREAM_CHUNK_TIMEOUT_MS,
            `Gemini chunk (${activeModel})`
          );
          if (nextItem.done) break;
          const textChunk = nextItem.value?.text;
          if (textChunk) {
            totalChars += textChunk.length;
            res.write(`data: ${JSON.stringify({ text: textChunk })}\n\n`);
          }
        }

        if (clientClosed) return;

        const modelsSnapshot = getModelStatusSnapshot();
        const totalMs = Date.now() - requestStartedMs;
        recordGatewayTelemetry({ module: 'chat', model: activeModel, ok: true, latencyMs: totalMs, estimatedCostUsd: 0 });
        console.info(
          `[ChatStream][${reqId}] Completed provider=${activeProvider} model=${activeModel}${fallbackFrom ? ` (fallbackFrom=${fallbackFrom})` : ''} chars=${totalChars} wait=${waitedMs}ms ms=${totalMs}`
        );
        res.write(
          `data: ${JSON.stringify({
            done: true,
            model: activeModel,
            providerUsed: activeProvider,
            queueWaitMs: waitedMs,
            ...(fallbackFrom ? { fallbackFrom } : {}),
            providerStatus: deriveProviderStatus(Boolean(ai), modelsSnapshot),
            quota: getIpQuotaSnapshot(req),
          })}\n\n`
        );
        res.end();
      });
    } catch (err) {
      if (clientClosed) return;
      if (err instanceof QueueOverloadError) {
        res.setHeader('Retry-After', String(err.retryAfterSec));
        res.status(429).json({
          code: err.code,
          status: 429,
          retryAfterSec: err.retryAfterSec,
          error: err.message,
        });
        return;
      }
      const classified = classifyGeminiError(err);
      if (ALLOWED_TEXT_MODELS.has(activeModel as SupportedTextModel)) {
        recordModelFailure(activeModel as SupportedTextModel, classified, 'live_request');
      }
      recordGatewayTelemetry({
        module: 'chat',
        model: activeModel,
        ok: false,
        latencyMs: Date.now() - requestStartedMs,
      });
      const modelsSnapshot = getModelStatusSnapshot();
      const providerStatus = deriveProviderStatus(Boolean(ai), modelsSnapshot);
      console.error(`[ChatStream][${reqId}] Failed (${classified.code} ${classified.status}): ${classified.message}`);
      if (!sseStarted && !res.headersSent) {
        if (classified.retryAfterSec) {
          res.setHeader('Retry-After', String(classified.retryAfterSec));
        }
        res.status(classified.status).json({
          error: classified.message,
          code: classified.code,
          status: classified.status,
          retryAfterSec: classified.retryAfterSec,
          alternativeModel: isModelEligibleForFallback(alternativeModel) ? alternativeModel : undefined,
          providerStatus,
          models: modelsSnapshot,
        });
        return;
      }
      res.write(
        `data: ${JSON.stringify({
          error: classified.message,
          code: classified.code,
          status: classified.status,
          retryAfterSec: classified.retryAfterSec,
          alternativeModel: isModelEligibleForFallback(alternativeModel) ? alternativeModel : undefined,
          providerStatus,
          models: modelsSnapshot,
        })}\n\n`
      );
      res.end();
    }
  });

  // Helper for Free-First Studio endpoints: tries preferred free model first, falls back to free alternative on 503/404/429/empty
  async function generateContentFreeWithFallback(
    ai: GoogleGenAI,
    params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>,
    preferredModel: string = selectSmartFreeChatModel()
  ): Promise<{ response: Awaited<ReturnType<GoogleGenAI['models']['generateContent']>>; modelUsed: string }> {
    const t0 = Date.now();
    try {
      const response = await ai.models.generateContent({ ...params, model: preferredModel });
      if (!response.text?.trim()) {
        throw new Error(`Model ${preferredModel} returned an empty response with no generated text.`);
      }
      if (ALLOWED_TEXT_MODELS.has(preferredModel as SupportedTextModel)) {
        recordModelSuccess(preferredModel as SupportedTextModel, Date.now() - t0, 'live_request');
      }
      return { response, modelUsed: preferredModel };
    } catch (err) {
      const classified = classifyGeminiError(err);
      if (ALLOWED_TEXT_MODELS.has(preferredModel as SupportedTextModel)) {
        recordModelFailure(preferredModel as SupportedTextModel, classified, 'live_request');
      }
      const altModel = preferredModel === CHAT_MODEL_LITE ? CHAT_MODEL_PRIMARY : CHAT_MODEL_LITE;
      if (
        classified.code === 'SERVICE_UNAVAILABLE' ||
        classified.code === 'MODEL_UNAVAILABLE' ||
        classified.code === 'QUOTA_EXCEEDED' ||
        classified.code === 'RATE_LIMITED' ||
        classified.code === 'EMPTY_RESPONSE'
      ) {
        const t1 = Date.now();
        try {
          const response = await ai.models.generateContent({ ...params, model: altModel });
          if (!response.text?.trim()) {
            throw new Error(`Model ${altModel} returned an empty response with no generated text.`);
          }
          recordModelSuccess(altModel, Date.now() - t1, 'live_request');
          return { response, modelUsed: altModel };
        } catch (altErr) {
          recordModelFailure(altModel, classifyGeminiError(altErr), 'live_request');
          throw altErr;
        }
      }
      throw err;
    }
  }

  function parseStructuredJson<T>(rawText: string | undefined, fallback: T): T {
    const cleaned = (rawText ?? '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    if (!cleaned) return fallback;
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      return fallback;
    }
  }
  // -------------------------------------------------------------------------
  // 2. AI Research & Web Grounding (Google Search + URL Context)
  // -------------------------------------------------------------------------
  app.post('/api/ai/research', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const query = typeof body.query === 'string' ? body.query.trim().slice(0, 4000) : '';
    const mode = typeof body.mode === 'string' ? body.mode : 'research';
    const urls = Array.isArray(body.urls)
      ? body.urls.filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u.trim())).slice(0, 5)
      : [];
    const language = typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language as SupportedLanguage)
      ? (body.language as SupportedLanguage)
      : 'auto';

    if (!query && urls.length === 0) {
      res.status(400).json({ error: 'Provide a research question or at least one valid https:// URL.' });
      return;
    }

    const modeDirectives: Record<string, string> = {
      research: 'Provide a well-structured research summary with key findings, evidence, and concise takeaways.',
      compare: 'Perform an objective, structured side-by-side comparison using a clear Markdown comparison table, pros/cons, trade-offs, and a grounded recommendation.',
      fact_check: 'Perform a rigorous fact-check. State a clear verdict (Verified, Partially Accurate, Unverified, or Misleading), explain the evidence from grounded sources, and highlight any nuance.',
      url_analysis: 'Analyze the provided website URL(s), extract the core thesis, key facts, structure, and actionable insights.',
      report: 'Create a formal, structured research report with Executive Summary, Detailed Analysis, Key Comparisons/Data, and Conclusions.',
    };

    const promptText = urls.length > 0
      ? `${query || 'Summarize and analyze the following website content:'}\n\nURLs:\n${urls.join('\n')}`
      : query;

    const tools = mode === 'url_analysis' && urls.length > 0
      ? [{ urlContext: {} }, { googleSearch: {} }]
      : [{ googleSearch: {} }];

    try {
      const cacheKey = responseCache.buildKey('research', { query, mode, urls, language });
      const cached = responseCache.get<{ text: string; sources: Array<{ title: string; uri: string }>; model: string }>(cacheKey);
      if (cached) {
        res.setHeader('X-Cache', 'HIT');
        res.setHeader('X-Queue-Wait-Ms', '0');
        recordGatewayTelemetry({ module: 'research', model: cached.model, ok: true, latencyMs: 1, estimatedCostUsd: 0 });
        res.json({ ...cached, cached: true });
        return;
      }

      const t0 = Date.now();
      const { result, waitedMs } = await runWithQueue('chat', async () => {
        const { response, modelUsed } = await generateContentFreeWithFallback(ai, {
          contents: promptText,
          config: {
            systemInstruction: [
              'You are AAYUSH AI Research Assistant.',
              modeDirectives[mode] || modeDirectives.research,
              buildLanguageDirective(language),
            ].join('\n\n'),
            tools,
          },
        });

        const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        const sources: Array<{ title: string; uri: string }> = [];
        const seen = new Set<string>();
        for (const ch of rawChunks) {
          const uri = ch.web?.uri;
          if (uri && !seen.has(uri)) {
            seen.add(uri);
            sources.push({
              title: ch.web?.title || uri,
              uri,
            });
          }
        }
        return { text: response.text || '', sources, model: modelUsed };
      });

      responseCache.set(cacheKey, result);
      recordGatewayTelemetry({ module: 'research', model: result.model, ok: true, latencyMs: Date.now() - t0, estimatedCostUsd: 0 });
      res.setHeader('X-Cache', 'MISS');
      res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
      res.json({ ...result, cached: false, queueWaitMs: waitedMs });
    } catch (err) {
      if (err instanceof QueueOverloadError) {
        res.setHeader('Retry-After', String(err.retryAfterSec));
        res.status(429).json({ error: err.message, code: err.code, retryAfterSec: err.retryAfterSec });
        return;
      }
      const classified = classifyGeminiError(err);
      recordGatewayTelemetry({ module: 'research', model: CHAT_MODEL_PRIMARY, ok: false, latencyMs: 0 });
      res.status(classified.status).json({ error: classified.message, code: classified.code });
    }
  });

  // -------------------------------------------------------------------------
  // 3. AI Coding Studio & AI Improvement Suggestion Engine
  // -------------------------------------------------------------------------
  type CodingSuggestionCategory = 'feature' | 'design' | 'ux' | 'performance';
  interface CodingSuggestionPayload {
    id: string;
    title: string;
    category: CodingSuggestionCategory;
    description: string;
    prompt: string;
  }

  function normalizeCodingSuggestions(raw: unknown): CodingSuggestionPayload[] {
    if (!Array.isArray(raw)) return [];
    const allowedCats = new Set<CodingSuggestionCategory>(['feature', 'design', 'ux', 'performance']);
    const out: CodingSuggestionPayload[] = [];
    for (let i = 0; i < raw.length && out.length < 3; i++) {
      const item = raw[i];
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 80) : '';
      const description = typeof obj.description === 'string' ? obj.description.trim().slice(0, 220) : '';
      const prompt = typeof obj.prompt === 'string' ? obj.prompt.trim().slice(0, 600) : '';
      const rawCat = typeof obj.category === 'string' ? obj.category.trim().toLowerCase() : 'feature';
      const category: CodingSuggestionCategory = allowedCats.has(rawCat as CodingSuggestionCategory)
        ? (rawCat as CodingSuggestionCategory)
        : rawCat.includes('design') || rawCat.includes('style') || rawCat.includes('ui')
          ? 'design'
          : rawCat.includes('perf') || rawCat.includes('speed')
            ? 'performance'
            : rawCat.includes('ux') || rawCat.includes('mobile') || rawCat.includes('access')
              ? 'ux'
              : 'feature';
      if (!title || !prompt) continue;
      out.push({
        id: `sug_${i + 1}_${crypto.randomBytes(2).toString('hex')}`,
        title,
        category,
        description: description || prompt.slice(0, 140),
        prompt,
      });
    }
    return out;
  }

  app.post('/api/ai/coding', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.', code: 'ORIGIN_NOT_PERMITTED' });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.', code: 'SERVICE_UNAVAILABLE' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 8000) : '';
    const taskType = typeof body.taskType === 'string' ? body.taskType : 'web';
    const existingCode = typeof body.existingCode === 'string' ? body.existingCode.slice(0, 24000) : '';
    const runtimeErrors = typeof body.runtimeErrors === 'string' ? body.runtimeErrors.slice(0, 4000) : '';
    const rawLang = typeof body.language === 'string' ? body.language : 'auto';
    const language: SupportedLanguage = ALLOWED_LANGUAGES.has(rawLang as SupportedLanguage)
      ? (rawLang as SupportedLanguage)
      : 'auto';
    const rawModel = typeof body.model === 'string' ? body.model : 'auto';
    const preferredModel: SupportedTextModel =
      rawModel !== 'auto' && ALLOWED_TEXT_MODELS.has(rawModel as SupportedTextModel)
        ? (rawModel as SupportedTextModel)
        : selectSmartFreeChatModel();
    const altSuggested: SupportedTextModel =
      preferredModel === CHAT_MODEL_LITE ? CHAT_MODEL_PRIMARY : CHAT_MODEL_LITE;

    if (!prompt && !existingCode) {
      res.status(400).json({ error: 'Describe what you want to build, explain, or debug.', code: 'BAD_REQUEST' });
      return;
    }

    const effectivePrompt = prompt || (taskType === 'explain' ? 'Explain the provided code.' : 'Debug and fix errors in the provided code.');
    const langInstruction = buildLanguageDirective(language);

    try {
      const t0 = Date.now();

      if (taskType === 'web' || taskType === 'game') {
        const { result, waitedMs } = await runWithQueue('chat', async () => {
          const { response, modelUsed } = await generateContentFreeWithFallback(
            ai,
            {
              contents: existingCode
                ? `Task: ${effectivePrompt}\n\nCurrent Code:\n${existingCode}${runtimeErrors ? `\n\nCaptured Runtime/Console Errors:\n${runtimeErrors}` : ''}`
                : `Task: ${effectivePrompt}`,
              config: {
                systemInstruction: [
                  taskType === 'game'
                    ? 'You are an expert HTML5 Canvas & JavaScript 2D game developer. Generate clean, self-contained, playable HTML, CSS, and JS files with keyboard (Arrow/WASD/Space) AND mobile touch controls (pointerdown/touchstart buttons sized >=44px) so it runs smoothly in desktop and Android mobile browsers. Include HUD score/status, pause/restart, and zero external file URLs.'
                    : 'You are a senior frontend web engineer. Generate clean, responsive HTML, CSS, and modern JavaScript files that work seamlessly on desktop and Android mobile viewports (390px) without external CDN failures.',
                  'Also provide exactly 3 concrete, project-specific next-step improvement suggestions (combining functional features and UI/UX design upgrades) tailored to the code you just produced.',
                  `For the summary and suggestions fields: ${langInstruction}`,
                ].join('\n\n'),
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    summary: { type: Type.STRING, description: 'Concise explanation of the implementation and how to use/play it.' },
                    html: { type: Type.STRING, description: 'Clean body HTML markup (without <html>/<head> wrappers).' },
                    css: { type: Type.STRING, description: 'Responsive CSS styles supporting mobile and desktop.' },
                    js: { type: Type.STRING, description: 'Clean vanilla JavaScript logic with no syntax errors.' },
                    suggestions: {
                      type: Type.ARRAY,
                      description: 'Exactly 3 clickable next-step feature or design improvements tailored to this project.',
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          title: { type: Type.STRING, description: 'Short 3-6 word action title.' },
                          category: { type: Type.STRING, description: 'One of: feature, design, ux, performance' },
                          description: { type: Type.STRING, description: 'One crisp sentence explaining what this adds to the current app.' },
                          prompt: { type: Type.STRING, description: 'Ready-to-run instruction to add this feature or design polish to the current code.' },
                        },
                        required: ['title', 'category', 'description', 'prompt'],
                      },
                    },
                  },
                  required: ['summary', 'html', 'css', 'js', 'suggestions'],
                },
              },
            },
            preferredModel
          );
          const parsed = parseStructuredJson<{
            summary?: string;
            html?: string;
            css?: string;
            js?: string;
            suggestions?: unknown;
          }>(response.text, {});
          const htmlOut = parsed.html || '';
          const cssOut = parsed.css || '';
          const jsOut = parsed.js || '';
          if (!htmlOut.trim() && !cssOut.trim() && !jsOut.trim()) {
            throw new Error(`Model ${modelUsed} returned an empty response with no generated code.`);
          }
          return {
            mode: taskType,
            summary: parsed.summary || '',
            files: {
              'index.html': htmlOut,
              'styles.css': cssOut,
              'app.js': jsOut,
            },
            suggestions: normalizeCodingSuggestions(parsed.suggestions),
            model: modelUsed,
          };
        });

        recordGatewayTelemetry({
          module: 'coding',
          model: result.model,
          ok: true,
          latencyMs: Date.now() - t0,
          estimatedCostUsd: 0,
        });
        res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
        res.json({ ...result, quota: getIpQuotaSnapshot(req) });
        return;
      }

      if (taskType === 'python') {
        const { result, waitedMs } = await runWithQueue('chat', async () => {
          const { response, modelUsed } = await generateContentFreeWithFallback(
            ai,
            {
              contents: existingCode
                ? `Task: ${effectivePrompt}\n\nCurrent Python Code (main.py):\n\`\`\`python\n${existingCode}\n\`\`\``
                : `Task: ${effectivePrompt}`,
              config: {
                systemInstruction: [
                  'You are a senior Python 3 engineer. Generate clean, well-typed Python 3 code for main.py plus clear concise documentation and 3 concrete feature/architecture/DX improvement suggestions for main.py.',
                  `For the summary, notes, and suggestions fields: ${langInstruction}`,
                ].join('\n\n'),
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    summary: { type: Type.STRING, description: 'Short headline summary of what main.py does.' },
                    python: { type: Type.STRING, description: 'Complete runnable Python 3 code for main.py.' },
                    notes: { type: Type.STRING, description: 'Markdown usage guide, complexity notes, and sample output.' },
                    suggestions: {
                      type: Type.ARRAY,
                      description: 'Exactly 3 concrete improvements to add to main.py.',
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          title: { type: Type.STRING, description: 'Short 3-6 word action title.' },
                          category: { type: Type.STRING, description: 'One of: feature, design, ux, performance' },
                          description: { type: Type.STRING, description: 'One concise sentence explaining what this adds.' },
                          prompt: { type: Type.STRING, description: 'Specific modification instruction to extend main.py cleanly.' },
                        },
                        required: ['title', 'category', 'description', 'prompt'],
                      },
                    },
                  },
                  required: ['summary', 'python', 'notes', 'suggestions'],
                },
              },
            },
            preferredModel
          );
          const parsed = parseStructuredJson<{
            summary?: string;
            python?: string;
            notes?: string;
            suggestions?: unknown;
          }>(response.text, {});
          const fallbackText = response.text || '';
          const pythonCode =
            parsed.python ||
            (fallbackText.match(/```python\s*([\s\S]*?)```/i)?.[1]?.trim() ?? '');
          if (!pythonCode.trim() && !fallbackText.trim()) {
            throw new Error(`Model ${modelUsed} returned an empty response with no Python code.`);
          }
          return {
            mode: 'python',
            summary: parsed.summary || 'Generated Python 3 module.',
            python: pythonCode,
            text: parsed.notes
              ? `### ${parsed.summary || 'Python Module'}\n\n${parsed.notes}`
              : fallbackText,
            suggestions: normalizeCodingSuggestions(parsed.suggestions),
            model: modelUsed,
          };
        });

        recordGatewayTelemetry({
          module: 'coding',
          model: result.model,
          ok: true,
          latencyMs: Date.now() - t0,
          estimatedCostUsd: 0,
        });
        res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
        res.json({ ...result, quota: getIpQuotaSnapshot(req) });
        return;
      }

      if (taskType === 'debug' && body.files && typeof body.files === 'object') {
        const inputFiles = body.files as Record<string, unknown>;
        const { result, waitedMs } = await runWithQueue('chat', async () => {
          const { response, modelUsed } = await generateContentFreeWithFallback(
            ai,
            {
              contents: [
                `Debug Request: ${effectivePrompt}`,
                runtimeErrors ? `Captured Console/Runtime Errors:\n${runtimeErrors}` : '',
                `index.html:\n${typeof inputFiles['index.html'] === 'string' ? inputFiles['index.html'] : ''}`,
                `styles.css:\n${typeof inputFiles['styles.css'] === 'string' ? inputFiles['styles.css'] : ''}`,
                `app.js:\n${typeof inputFiles['app.js'] === 'string' ? inputFiles['app.js'] : ''}`,
                `main.py:\n${typeof inputFiles['main.py'] === 'string' ? inputFiles['main.py'] : ''}`,
              ]
                .filter(Boolean)
                .join('\n\n'),
              config: {
                systemInstruction: [
                  'You are a principal full-stack debugger. Identify every syntax error, runtime bug, edge case, or responsive layout defect, explain the root causes clearly, and provide corrected full file contents where fixes are needed. Leave unchanged files intact.',
                  `For diagnosisMarkdown and summary: ${langInstruction}`,
                ].join('\n\n'),
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    summary: { type: Type.STRING, description: 'One-sentence diagnosis summary.' },
                    diagnosisMarkdown: { type: Type.STRING, description: 'Detailed Markdown breakdown of bugs found and fixes applied.' },
                    html: { type: Type.STRING, description: 'Updated index.html content (or original if unchanged).' },
                    css: { type: Type.STRING, description: 'Updated styles.css content (or original if unchanged).' },
                    js: { type: Type.STRING, description: 'Updated app.js content (or original if unchanged).' },
                    python: { type: Type.STRING, description: 'Updated main.py content (or original if unchanged).' },
                  },
                  required: ['summary', 'diagnosisMarkdown'],
                },
              },
            },
            preferredModel
          );
          const parsed = parseStructuredJson<{
            summary?: string;
            diagnosisMarkdown?: string;
            html?: string;
            css?: string;
            js?: string;
            python?: string;
          }>(response.text, {});
          return {
            mode: 'debug',
            summary: parsed.summary || 'Debug analysis complete.',
            text: parsed.diagnosisMarkdown || response.text || '',
            files:
              parsed.html !== undefined || parsed.css !== undefined || parsed.js !== undefined
                ? {
                    'index.html': parsed.html ?? (typeof inputFiles['index.html'] === 'string' ? inputFiles['index.html'] : ''),
                    'styles.css': parsed.css ?? (typeof inputFiles['styles.css'] === 'string' ? inputFiles['styles.css'] : ''),
                    'app.js': parsed.js ?? (typeof inputFiles['app.js'] === 'string' ? inputFiles['app.js'] : ''),
                  }
                : undefined,
            python: parsed.python,
            model: modelUsed,
          };
        });

        recordGatewayTelemetry({
          module: 'coding',
          model: result.model,
          ok: true,
          latencyMs: Date.now() - t0,
          estimatedCostUsd: 0,
        });
        res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
        res.json({ ...result, quota: getIpQuotaSnapshot(req) });
        return;
      }

      const modeInstructions: Record<string, string> = {
        explain:
          'Explain the provided code clearly step-by-step, covering control flow, time/space complexity, DOM/browser behavior, security considerations, and edge cases.',
        debug:
          'Diagnose bugs, root causes, runtime exceptions, and edge cases in the provided code, and provide corrected code blocks.',
        'app-plan':
          'You are a principal software & mobile app architect. Produce an actionable App Blueprint covering Product Vision, Architecture Diagram (ASCII/Mermaid), Database Schema, API Endpoints, Android APK / Mobile PWA Considerations, Security Rules, and Milestone Checklist.',
        '3d-scene':
          'You are a Three.js & 3D Game Technical Artist. Design a structured Three.js 3D game/scene specification AND clean runnable Three.js ES module snippet covering composite THREE.Group models, RoomEnvironment PBR lighting, physics/collision loop with THREE.Clock, mobile touch controls, and resource disposal.',
      };

      const { result, waitedMs } = await runWithQueue('chat', async () => {
        const { response, modelUsed } = await generateContentFreeWithFallback(
          ai,
          {
            contents: existingCode
              ? `${effectivePrompt}${runtimeErrors ? `\n\nCaptured Console/Runtime Errors:\n${runtimeErrors}` : ''}\n\n\`\`\`\n${existingCode}\n\`\`\``
              : effectivePrompt,
            config: {
              systemInstruction: [
                modeInstructions[taskType] || modeInstructions.explain,
                langInstruction,
              ].join('\n\n'),
            },
          },
          preferredModel
        );
        return {
          mode: taskType,
          text: response.text || '',
          model: modelUsed,
        };
      });

      recordGatewayTelemetry({
        module: 'coding',
        model: result.model,
        ok: true,
        latencyMs: Date.now() - t0,
        estimatedCostUsd: 0,
      });
      res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
      res.json({ ...result, quota: getIpQuotaSnapshot(req) });
    } catch (err) {
      if (err instanceof QueueOverloadError) {
        res.setHeader('Retry-After', String(err.retryAfterSec));
        res.status(429).json({
          error: err.message,
          code: err.code,
          retryAfterSec: err.retryAfterSec,
          alternativeModel: altSuggested,
          quota: getIpQuotaSnapshot(req),
        });
        return;
      }
      const classified = classifyGeminiError(err);
      recordGatewayTelemetry({ module: 'coding', model: preferredModel, ok: false, latencyMs: 0 });
      if (classified.retryAfterSec) res.setHeader('Retry-After', String(classified.retryAfterSec));
      res.status(classified.status).json({
        error: classified.message,
        code: classified.code,
        retryAfterSec: classified.retryAfterSec,
        alternativeModel: altSuggested,
        quota: getIpQuotaSnapshot(req),
      });
    }
  });

  app.post('/api/ai/coding/suggestions', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.', code: 'ORIGIN_NOT_PERMITTED' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.', code: 'SERVICE_UNAVAILABLE' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const projectTitle = typeof body.projectTitle === 'string' ? body.projectTitle.trim().slice(0, 120) : 'AAYUSH App';
    const taskType = typeof body.taskType === 'string' ? body.taskType : 'web';
    const lastPrompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 800) : '';
    const existingCode = typeof body.existingCode === 'string' ? body.existingCode.slice(0, 22000) : '';
    const bypassCache = body.bypassCache === true;
    const rawLang = typeof body.language === 'string' ? body.language : 'auto';
    const language: SupportedLanguage = ALLOWED_LANGUAGES.has(rawLang as SupportedLanguage)
      ? (rawLang as SupportedLanguage)
      : 'auto';
    const rawModel = typeof body.model === 'string' ? body.model : 'auto';
    const preferredModel: SupportedTextModel =
      rawModel !== 'auto' && ALLOWED_TEXT_MODELS.has(rawModel as SupportedTextModel)
        ? (rawModel as SupportedTextModel)
        : selectSmartFreeChatModel();
    const altSuggested: SupportedTextModel =
      preferredModel === CHAT_MODEL_LITE ? CHAT_MODEL_PRIMARY : CHAT_MODEL_LITE;

    let codeSnapshot = existingCode;
    if (!codeSnapshot && body.files && typeof body.files === 'object') {
      const f = body.files as Record<string, unknown>;
      codeSnapshot = [
        typeof f['index.html'] === 'string' && f['index.html'].trim() ? `index.html:\n${f['index.html'].slice(0, 8000)}` : '',
        typeof f['styles.css'] === 'string' && f['styles.css'].trim() ? `styles.css:\n${f['styles.css'].slice(0, 6000)}` : '',
        typeof f['app.js'] === 'string' && f['app.js'].trim() ? `app.js:\n${f['app.js'].slice(0, 8000)}` : '',
        typeof f['main.py'] === 'string' && f['main.py'].trim() ? `main.py:\n${f['main.py'].slice(0, 6000)}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    if (!codeSnapshot.trim()) {
      res.status(400).json({
        error: 'Generate or write project code first before requesting AI improvement suggestions.',
        code: 'BAD_REQUEST',
      });
      return;
    }

    const codeHash = crypto.createHash('sha256').update(`${taskType}:${codeSnapshot}`).digest('hex').slice(0, 20);
    const cacheKey = responseCache.buildKey('coding_suggestions', {
      taskType,
      language,
      codeHash,
    });
    if (!bypassCache) {
      const cached = responseCache.get<{ suggestions: CodingSuggestionPayload[]; model: string }>(cacheKey);
      if (cached && cached.suggestions.length > 0) {
        res.setHeader('X-AAYUSH-Cache', 'HIT');
        res.json({ ...cached, cached: true, quota: getIpQuotaSnapshot(req) });
        return;
      }
    }

    if (!checkDailyFreeQuota(req, res)) return;

    const langInstruction = buildLanguageDirective(language);

    try {
      const t0 = Date.now();
      const { result, waitedMs } = await runWithQueue('chat', async () => {
        const { response, modelUsed } = await generateContentFreeWithFallback(
          ai,
          {
            contents: [
              `Project Title: ${projectTitle}`,
              `Builder Mode: ${taskType}`,
              lastPrompt ? `Original User Goal: ${lastPrompt}` : '',
              `Current Project Snapshot:\n${codeSnapshot.slice(0, 18000)}`,
            ]
              .filter(Boolean)
              .join('\n\n'),
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction: [
                'You are a senior product & UI/UX architect reviewing a user-generated app inside AAYUSH App Builder.',
                'Inspect the actual current code/architecture and propose EXACTLY 3 specific, non-generic, high-value improvements the user can add right now.',
                'Include a balanced mix of practical features (e.g. persistence, keyboard/touch shortcuts, export/filters, game mechanics) and visual design/UX upgrades (e.g. responsive layout polish, micro-interactions, contrast/accessibility, theme customization) grounded in what is missing from THIS specific project.',
                'Do NOT suggest anything already implemented in the snapshot.',
                `Write title and description naturally according to: ${langInstruction}. Keep prompt clear and actionable for an AI code generator.`,
              ].join('\n\n'),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  suggestions: {
                    type: Type.ARRAY,
                    description: 'Exactly 3 tailored feature or design improvements for the current project.',
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING, description: 'Short 3-6 word action title.' },
                        category: { type: Type.STRING, description: 'One of: feature, design, ux, performance' },
                        description: { type: Type.STRING, description: 'One short sentence explaining the benefit to this specific project.' },
                        prompt: { type: Type.STRING, description: 'Actionable instruction to implement this improvement in the existing project while preserving working code.' },
                      },
                      required: ['title', 'category', 'description', 'prompt'],
                    },
                  },
                },
                required: ['suggestions'],
              },
            },
          },
          preferredModel
        );

        const parsed = parseStructuredJson<{ suggestions?: unknown }>(response.text, {});
        const normalized = normalizeCodingSuggestions(parsed.suggestions);
        if (normalized.length === 0) {
          throw new Error(`Model ${modelUsed} returned an empty suggestion list.`);
        }
        return {
          suggestions: normalized,
          model: modelUsed,
        };
      });

      responseCache.set(cacheKey, result, 600);
      recordGatewayTelemetry({
        module: 'coding',
        model: result.model,
        ok: true,
        latencyMs: Date.now() - t0,
        estimatedCostUsd: 0,
      });
      res.setHeader('X-AAYUSH-Cache', 'MISS');
      res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
      res.json({ ...result, cached: false, quota: getIpQuotaSnapshot(req) });
    } catch (err) {
      if (err instanceof QueueOverloadError) {
        res.setHeader('Retry-After', String(err.retryAfterSec));
        res.status(429).json({
          error: err.message,
          code: err.code,
          retryAfterSec: err.retryAfterSec,
          alternativeModel: altSuggested,
          quota: getIpQuotaSnapshot(req),
        });
        return;
      }
      const classified = classifyGeminiError(err);
      recordGatewayTelemetry({ module: 'coding', model: preferredModel, ok: false, latencyMs: 0 });
      if (classified.retryAfterSec) res.setHeader('Retry-After', String(classified.retryAfterSec));
      res.status(classified.status).json({
        error: classified.message,
        code: classified.code,
        retryAfterSec: classified.retryAfterSec,
        alternativeModel: altSuggested,
        quota: getIpQuotaSnapshot(req),
      });
    }
  });

  // -------------------------------------------------------------------------
  // 4. AI Document Studio (PDF, DOCX, TXT, Image, Creation)
  // -------------------------------------------------------------------------
  app.post('/api/ai/document', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : 'summarize';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 4000) : '';
    const textContent = typeof body.textContent === 'string' ? body.textContent.slice(0, 60000) : '';
    const fileData = typeof body.fileData === 'string' ? body.fileData : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
    const language = typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language as SupportedLanguage)
      ? (body.language as SupportedLanguage)
      : 'auto';

    if (!prompt && !textContent && !fileData) {
      res.status(400).json({ error: 'Upload a document or enter instructions.' });
      return;
    }

    const actionPrompts: Record<string, string> = {
      summarize: 'Provide an executive summary, key bullet points, action items, and important entities.',
      analyze: 'Perform a thorough structural and thematic analysis of this document.',
      qa: 'Answer the user question strictly grounded in the uploaded document.',
      create: 'Draft a polished, well-formatted professional document ready for export.',
      resume: 'Create an ATS-friendly, impact-driven resume/CV using clear Markdown sections, quantified achievement placeholders where needed, and clean formatting.',
      invoice: 'Draft a clean, structured itemized Invoice layout in Markdown including Invoice #, Dates, Line Items table, Subtotal, Tax placeholder, and Total due.',
      ebook: 'Create a structured multi-chapter E-book outline plus full engaging prose for Chapter 1 and key chapter takeaways.',
      ocr: 'Extract all visible text, tables, dates, numbers, and handwritten or printed notes accurately from the uploaded image or PDF.',
      translate: 'Translate the provided document or text accurately and naturally into the selected target language while preserving structure, headings, formatting, and technical terms.',
    };

    try {
      const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
      if (fileData && mimeType) {
        if (fileData.length > 10_000_000) {
          res.status(400).json({ error: 'Uploaded file exceeds the 7 MB free-tier inline limit.' });
          return;
        }
        parts.push({ inlineData: { data: fileData, mimeType } });
      }
      if (textContent) {
        parts.push({ text: `Document Content:\n${textContent}` });
      }
      parts.push({ text: prompt || actionPrompts[action] || actionPrompts.summarize });

      const { response, modelUsed } = await generateContentFreeWithFallback(ai, {
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: [
            'You are AAYUSH AI Document Studio.',
            actionPrompts[action] || actionPrompts.summarize,
            buildLanguageDirective(language),
          ].join('\n\n'),
        },
      });

      res.json({
        text: response.text || '',
        model: modelUsed,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message, code: classified.code });
    }
  });

  // -------------------------------------------------------------------------
  // 5. AI Learning Studio (Tutor, Quiz, Flashcards, Summary, Translation)
  // -------------------------------------------------------------------------
  app.post('/api/ai/learning', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const mode = typeof body.mode === 'string' ? body.mode : 'tutor';
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 4000) : '';
    const level = typeof body.level === 'string' ? body.level : 'intermediate';
    const targetLanguage = typeof body.targetLanguage === 'string' ? body.targetLanguage : 'Hindi';

    if (!topic) {
      res.status(400).json({ error: 'Enter a topic, question, or phrase to study.' });
      return;
    }

    try {
      if (mode === 'quiz') {
        const quizParams = {
          contents: `Create a 5-question multiple-choice quiz on "${topic}" at ${level} difficulty. Return JSON with title and 5 questions.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      question: { type: Type.STRING },
                      options: { type: Type.ARRAY, items: { type: Type.STRING } },
                      correctIndex: { type: Type.INTEGER },
                      explanation: { type: Type.STRING },
                    },
                    required: ['question', 'options', 'correctIndex', 'explanation'],
                  },
                },
              },
              required: ['title', 'questions'],
            },
          },
        };
        let { response, modelUsed } = await generateContentFreeWithFallback(ai, quizParams);
        let parsed = parseStructuredJson<{ title?: string; questions?: unknown[] }>(response.text, {});
        if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
          const retryModel = modelUsed === CHAT_MODEL_PRIMARY ? CHAT_MODEL_LITE : CHAT_MODEL_PRIMARY;
          const retryResp = await ai.models.generateContent({ ...quizParams, model: retryModel });
          parsed = parseStructuredJson<{ title?: string; questions?: unknown[] }>(retryResp.text, {});
          modelUsed = retryModel;
        }
        if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
          res.status(502).json({ error: 'Could not generate quiz questions. Please retry.', code: 'EMPTY_QUIZ' });
          return;
        }
        res.json({ mode: 'quiz', quiz: parsed, model: modelUsed });
        return;
      }

      if (mode === 'flashcards') {
        const cardParams = {
          contents: `Create 8 high-yield study flashcards on "${topic}" at ${level} level. Return JSON with title and 8 cards.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                cards: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      front: { type: Type.STRING },
                      back: { type: Type.STRING },
                      hint: { type: Type.STRING },
                    },
                    required: ['front', 'back'],
                  },
                },
              },
              required: ['title', 'cards'],
            },
          },
        };
        let { response, modelUsed } = await generateContentFreeWithFallback(ai, cardParams);
        let parsed = parseStructuredJson<{ title?: string; cards?: unknown[] }>(response.text, {});
        if (!Array.isArray(parsed.cards) || parsed.cards.length === 0) {
          const retryModel = modelUsed === CHAT_MODEL_PRIMARY ? CHAT_MODEL_LITE : CHAT_MODEL_PRIMARY;
          const retryResp = await ai.models.generateContent({ ...cardParams, model: retryModel });
          parsed = parseStructuredJson<{ title?: string; cards?: unknown[] }>(retryResp.text, {});
          modelUsed = retryModel;
        }
        if (!Array.isArray(parsed.cards) || parsed.cards.length === 0) {
          res.status(502).json({ error: 'Could not generate flashcards. Please retry.', code: 'EMPTY_FLASHCARDS' });
          return;
        }
        res.json({ mode: 'flashcards', flashcards: parsed, model: modelUsed });
        return;
      }

      const modeDirectives: Record<string, string> = {
        tutor: `You are an encouraging AI Tutor. Teach "${topic}" at ${level} level using clear step-by-step explanations, concrete examples, and a quick comprehension check at the end.`,
        math: `You are a rigorous Mathematics Tutor. Solve the problem step-by-step, verify each algebraic/numeric step, explain why each rule applies, and state the final answer clearly.`,
        science: `You are a Science Assistant (Physics, Chemistry, Biology). Explain the concept/experiment with clear scientific laws, formulas, real-world analogies, and safety/verification notes.`,
        study_plan: `Create a realistic, day-by-day Study Planner & revision timetable for "${topic}" at ${level} level, including active recall blocks and practice milestones.`,
        practice_test: `Generate a structured Practice Exam for "${topic}" (${level} level) containing 3 short-answer questions, 2 applied problems, and an Answer Key at the bottom.`,
        summary: `Create a structured study guide and cheat-sheet summary for "${topic}" (${level} level).`,
        translate: `Translate and teach the phrase/text below into ${targetLanguage} (also show Romanized pronunciation and usage examples if Hindi/Bhojpuri or non-Latin script).`,
      };

      const { response, modelUsed } = await generateContentFreeWithFallback(ai, {
        contents: topic,
        config: {
          systemInstruction: modeDirectives[mode] || modeDirectives.tutor,
        },
      });

      res.json({ mode, text: response.text || '', model: modelUsed });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message, code: classified.code });
    }
  });

  // -------------------------------------------------------------------------
  // 6. AI Image Studio (Free Image Understanding + Paid-Gated Generation)
  // -------------------------------------------------------------------------
  app.post('/api/ai/image/analyze', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'image/png';
    const prompt = typeof body.prompt === 'string' && body.prompt.trim()
      ? body.prompt.trim().slice(0, 2000)
      : 'Analyze this image in detail: subject, composition, lighting, colors, any visible text, and suggest a refined generation prompt.';

    if (!imageBase64 || imageBase64.length > 10_000_000) {
      res.status(400).json({ error: 'Provide a valid image under 7 MB.' });
      return;
    }

    try {
      const { response, modelUsed } = await generateContentFreeWithFallback(ai, {
        contents: {
          parts: [
            { inlineData: { data: imageBase64, mimeType } },
            { text: prompt },
          ],
        },
      });
      res.json({ text: response.text || '', model: modelUsed });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message, code: classified.code });
    }
  });

  app.post('/api/ai/image/generate', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
    const requestedModel = typeof body.model === 'string' ? body.model : 'gemini-3.1-flash-lite-image';
    const providerChoice = typeof body.provider === 'string' ? body.provider : 'auto';
    const aspectRatio = (['1:1', '16:9', '9:16', '4:3', '3:4'].includes(String(body.aspectRatio))
      ? String(body.aspectRatio)
      : '1:1') as '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
    const editImageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : undefined;
    const editImageMimeType = typeof body.mimeType === 'string' ? body.mimeType : undefined;

    const useHf =
      (providerChoice === 'huggingface' || (providerChoice === 'auto' && !isServerPaidEnvEnabled())) &&
      isProviderKeyConfigured('huggingface') &&
      !editImageBase64 &&
      !gatewayPolicy.disabledModels.includes('hf-flux-schnell');

    if (useHf) {
      if (!checkDailyFreeQuota(req, res)) return;
      if (!prompt) {
        res.status(400).json({ error: 'Provide an image prompt.' });
        return;
      }
      try {
        const t0 = Date.now();
        const { result, waitedMs } = await runWithQueue('image', () =>
          generateHuggingFaceImage({ token: process.env.HUGGINGFACE_API_TOKEN!.trim(), prompt })
        );
        recordGatewayTelemetry({ module: 'image', model: 'hf-flux-schnell', ok: true, latencyMs: Date.now() - t0, estimatedCostUsd: 0 });
        res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
        res.json({
          imageDataUrl: result.dataUrl,
          mimeType: result.mimeType,
          model: 'hf-flux-schnell',
          provider: 'huggingface',
          estimatedCostUsd: 0,
        });
        return;
      } catch (err) {
        const classified = classifyGeminiError(err);
        recordGatewayTelemetry({ module: 'image', model: 'hf-flux-schnell', ok: false, latencyMs: 0 });
        res.status(classified.status).json({ error: classified.message, code: classified.code });
        return;
      }
    }

    const targetGeminiModel =
      requestedModel === 'gemini-nano-banana-2.1' ? 'gemini-nano-banana-2.1' : 'gemini-3.1-flash-lite-image';
    const access = checkPaidServiceAccess('imageGen', targetGeminiModel);
    if (!access.allowed) {
      res.status(403).json({
        code: access.code,
        error: access.reason,
        estimatedCostUsd: access.estimate.estimatedUsd,
        costUnit: access.estimate.unit,
        serverPaidEnvEnabled: isServerPaidEnvEnabled(),
        ownerApproved: gatewayPolicy.paidServices.imageGen,
      });
      return;
    }

    if (!checkDailyFreeQuota(req, res)) return;
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }
    if (!prompt) {
      res.status(400).json({ error: 'Provide an image prompt.' });
      return;
    }
    try {
      const t0 = Date.now();
      const { result, waitedMs } = await runWithQueue('image', () =>
        generateGeminiPaidImage({
          ai,
          model: targetGeminiModel,
          prompt,
          aspectRatio,
          editImageBase64,
          editImageMimeType,
        })
      );
      recordGatewayTelemetry({
        module: 'image',
        model: targetGeminiModel,
        ok: true,
        latencyMs: Date.now() - t0,
        estimatedCostUsd: access.estimate.estimatedUsd,
      });
      res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
      res.json({
        imageDataUrl: result.dataUrl,
        mimeType: result.mimeType,
        text: result.text,
        model: result.model,
        provider: 'gemini',
        estimatedCostUsd: access.estimate.estimatedUsd,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      recordGatewayTelemetry({ module: 'image', model: targetGeminiModel, ok: false, latencyMs: 0 });
      res.status(classified.status).json({ error: classified.message, code: classified.code });
    }
  });

  // -------------------------------------------------------------------------
  // 7. AI Video Studio (Free Prompt/Storyboard/Enhance/Auto-Split/Cache/Health)
  // -------------------------------------------------------------------------
  const ALLOWED_HF_VIDEO_MODELS = [
    'black-forest-labs/FLUX.1-schnell',
    'stabilityai/stable-diffusion-xl-base-1.0',
  ] as const;

  function buildVideoCapabilitiesSnapshot(req: Request) {
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const hfConfigured = isProviderKeyConfigured('huggingface');
    const lipsyncUrl = process.env.AAYUSH_LIPSYNC_ENDPOINT?.trim() || '';
    const paidEnv = isServerPaidEnvEnabled();
    const videoApproved = paidEnv && gatewayPolicy.paidServices.videoGen;
    const musicApproved = paidEnv && gatewayPolicy.paidServices.musicGen;
    const quota = getIpQuotaSnapshot(req);

    return {
      serverPaidEnvEnabled: paidEnv,
      ownerVideoApproved: gatewayPolicy.paidServices.videoGen,
      quota,
      cache: responseCache.getStats(),
      hfDefaultModel: ALLOWED_HF_VIDEO_MODELS[0],
      hfModels: [...ALLOWED_HF_VIDEO_MODELS],
      providers: [
        {
          id: 'browser_local',
          name: 'AAYUSH Browser Flow Engine (WebGL/Canvas2D + Web Audio + MediaRecorder)',
          category: 'local' as const,
          available: true,
          requiresExternalApi: false,
          paidRequired: false,
          capabilities: [
            'Multi-track timeline, drag-and-drop reorder, split/trim/merge, Undo/Redo',
            'First-frame & last-frame interpolation + offline local script splitter',
            'Cinematic camera presets (Pan, Zoom, Dolly, Track, Tilt, Rotate)',
            'Chroma key green screen, color filters, blur, slow-motion speed',
            'WebM export & browser-supported MP4 export + ZIP project bundles',
          ],
        },
        {
          id: 'gemini_free',
          name: 'Google Gemini Free-First (Storyboard, Prompt Enhance, Auto-Split, TTS, Subtitles)',
          category: 'free_api' as const,
          available: geminiConfigured,
          requiresExternalApi: true,
          paidRequired: false,
          models: ['gemini-4-hydrogen', 'gemini-3.8-flash-lite-tts', 'gemini-3.5-transcribe'],
          note: geminiConfigured
            ? 'Connected for Storyboard, AI Prompt Enhance, Auto Scene Split, Neural TTS, and .SRT subtitles.'
            : 'Set GEMINI_API_KEY in server Secrets to unlock Storyboard, AI Prompt Enhance, TTS, and Transcription.',
        },
        {
          id: 'huggingface_flux',
          name: 'Hugging Face Free Inference (FLUX.1 Schnell / SDXL Keyframes)',
          category: 'free_api' as const,
          available: hfConfigured,
          requiresExternalApi: true,
          paidRequired: false,
          models: [...ALLOWED_HF_VIDEO_MODELS],
          envVar: 'HUGGINGFACE_API_TOKEN',
          note: hfConfigured
            ? 'Connected: generate scene stills, Start/End frames & character references via FLUX.1-schnell or SDXL.'
            : 'Optional: set HUGGINGFACE_API_TOKEN in server Secrets with Inference permissions for free keyframe generation.',
        },
        {
          id: 'self_hosted_lipsync',
          name: 'Open-Source Lip Sync Server (Wav2Lip / SadTalker Endpoint)',
          category: 'free_api' as const,
          available: Boolean(lipsyncUrl),
          requiresExternalApi: true,
          paidRequired: false,
          envVar: 'AAYUSH_LIPSYNC_ENDPOINT',
          note: lipsyncUrl
            ? 'Custom open-source lip-sync endpoint configured.'
            : 'Not configured. Lip sync requires an external Wav2Lip/SadTalker REST endpoint (AAYUSH_LIPSYNC_ENDPOINT) or paid cloud provider; never faked locally.',
        },
        {
          id: 'gemini_omni_video',
          name: 'Gemini Omni 1.2 Flash (Cloud Text-to-Video & Image-to-Video)',
          category: 'paid_gated' as const,
          available: geminiConfigured && videoApproved,
          requiresExternalApi: true,
          paidRequired: true,
          ownerApproved: gatewayPolicy.paidServices.videoGen,
          serverPaidEnabled: paidEnv,
          estimatedCostUsd: COST_ESTIMATES_USD['gemini-omni-1.2-flash']?.estimatedUsd ?? 0.15,
          note: videoApproved
            ? 'Unlocked by Owner.'
            : 'Disabled in Free-First Mode (zero billing). Flow Motion Engine remains active locally.',
        },
        {
          id: 'lyria_music',
          name: 'Gemini Lyria 3 Cloud Music',
          category: 'paid_gated' as const,
          available: geminiConfigured && musicApproved,
          requiresExternalApi: true,
          paidRequired: true,
          note: musicApproved ? 'Unlocked by Owner.' : 'Disabled in Free-First Mode; upload local BGM or use Web Audio SFX.',
        },
      ],
    };
  }

  app.post('/api/ai/video/prompt', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const concept = typeof body.concept === 'string' ? body.concept.trim().slice(0, 2000) : '';
    const aspectRatio = typeof body.aspectRatio === 'string' ? body.aspectRatio : '16:9';
    const duration = typeof body.duration === 'string' ? body.duration : '8s';
    const resolution = typeof body.resolution === 'string' ? body.resolution : '1080p';
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';
    const bypassCache = body.bypassCache === true;

    if (!concept && !imageBase64) {
      res.status(400).json({ error: 'Describe your video idea or upload a frame.' });
      return;
    }

    const imageDigest = imageBase64
      ? crypto.createHash('sha256').update(imageBase64.slice(0, 65536)).digest('hex').slice(0, 16)
      : '';
    const cacheKey = responseCache.buildKey('video_prompt', {
      concept,
      aspectRatio,
      duration,
      resolution,
      imageDigest,
    });
    if (!bypassCache) {
      const cached = responseCache.get<{ text: string; model: string }>(cacheKey);
      if (cached) {
        res.setHeader('X-AAYUSH-Cache', 'HIT');
        res.json({ ...cached, cached: true, quota: getIpQuotaSnapshot(req) });
        return;
      }
    }

    if (!checkDailyFreeQuota(req, res)) return;

    try {
      const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
      if (imageBase64 && imageBase64.length <= 8_000_000) {
        parts.push({ inlineData: { data: imageBase64, mimeType } });
      }
      parts.push({
        text: `Create a production-ready AI video prompt & shot-by-shot storyboard for:\nConcept: ${concept || 'Animate the uploaded reference frame'}\nAspect Ratio: ${aspectRatio}\nTarget Duration: ${duration}\nResolution: ${resolution}\n\nInclude:\n1. Master Cinematic Prompt\n2. Camera Motion & Lens Spec\n3. Lighting & Color Grade\n4. Shot-by-Shot Timeline\n5. Voiceover / Sound Design Cue`,
      });

      const { response, modelUsed } = await generateContentFreeWithFallback(ai, {
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const payload = { text: response.text || '', model: modelUsed };
      responseCache.set(cacheKey, payload, 1800);
      res.setHeader('X-AAYUSH-Cache', 'MISS');
      res.json({ ...payload, cached: false, quota: getIpQuotaSnapshot(req) });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        error: classified.message,
        code: classified.code,
        retryAfterSec: classified.retryAfterSec,
        quota: getIpQuotaSnapshot(req),
      });
    }
  });

  app.post('/api/ai/video/enhance-prompt', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1500) : '';
    const style = typeof body.style === 'string' ? body.style.trim().slice(0, 80) : 'Cinematic';
    const aspectRatio = typeof body.aspectRatio === 'string' ? body.aspectRatio : '9:16';
    const cameraPreset = typeof body.cameraPreset === 'string' ? body.cameraPreset.trim().slice(0, 60) : '';
    const bypassCache = body.bypassCache === true;
    const characters = Array.isArray(body.characters)
      ? body.characters
          .slice(0, 6)
          .map((c) => {
            if (!c || typeof c !== 'object') return null;
            const obj = c as Record<string, unknown>;
            const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
            const desc = typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : '';
            const token = typeof obj.consistencyToken === 'string' ? obj.consistencyToken.trim().slice(0, 60) : '';
            return name ? `${name}${desc ? ` (${desc})` : ''}${token ? ` [${token}]` : ''}` : null;
          })
          .filter((x): x is string => Boolean(x))
      : [];

    if (!prompt) {
      res.status(400).json({ error: 'Enter a scene or image prompt to enhance.' });
      return;
    }

    const cacheKey = responseCache.buildKey('video_enhance_prompt', {
      prompt,
      style,
      aspectRatio,
      cameraPreset,
      characters,
    });
    if (!bypassCache) {
      const cached = responseCache.get<{
        enhancedPrompt: string;
        negativePrompt: string;
        suggestedCameraPreset: string;
        suggestedCameraDirection: string;
        lightingNotes: string;
        model: string;
      }>(cacheKey);
      if (cached) {
        res.setHeader('X-AAYUSH-Cache', 'HIT');
        res.json({ ...cached, cached: true, quota: getIpQuotaSnapshot(req) });
        return;
      }
    }

    if (!checkDailyFreeQuota(req, res)) return;

    try {
      const charContext = characters.length > 0
        ? `\nCharacters to preserve faithfully inside enhancedPrompt:\n- ${characters.join('\n- ')}`
        : '';
      const enhanceParams = {
        contents: `Enhance this AI video/keyframe prompt into a vivid, detailed production visual prompt for ${aspectRatio} framing in "${style}" style.\nOriginal prompt: ${prompt}${cameraPreset ? `\nRequested camera vibe: ${cameraPreset}` : ''}${charContext}\nAllowed suggestedCameraPreset values: "ken-burns", "dolly-in", "dolly-out", "pan-left", "pan-right", "tracking-left", "tracking-right", "tilt-up", "tilt-down", "zoom-in", "zoom-out", "rotate-cw", "static".`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              enhancedPrompt: { type: Type.STRING },
              negativePrompt: { type: Type.STRING },
              suggestedCameraPreset: { type: Type.STRING },
              suggestedCameraDirection: { type: Type.STRING },
              lightingNotes: { type: Type.STRING },
            },
            required: [
              'enhancedPrompt',
              'negativePrompt',
              'suggestedCameraPreset',
              'suggestedCameraDirection',
              'lightingNotes',
            ],
          },
        },
      };

      const { response, modelUsed } = await generateContentFreeWithFallback(ai, enhanceParams);
      const parsed = parseStructuredJson<{
        enhancedPrompt?: string;
        negativePrompt?: string;
        suggestedCameraPreset?: string;
        suggestedCameraDirection?: string;
        lightingNotes?: string;
      }>(response.text, {});

      if (!parsed.enhancedPrompt?.trim()) {
        res.status(502).json({ error: 'AI returned an empty enhanced prompt. Please retry.', code: 'EMPTY_RESPONSE' });
        return;
      }

      const payload = {
        enhancedPrompt: parsed.enhancedPrompt.trim(),
        negativePrompt: parsed.negativePrompt?.trim() || 'blurry, distorted face, extra limbs, watermark, low resolution',
        suggestedCameraPreset: parsed.suggestedCameraPreset?.trim() || 'dolly-in',
        suggestedCameraDirection: parsed.suggestedCameraDirection?.trim() || 'Smooth 35mm cinematic dolly push',
        lightingNotes: parsed.lightingNotes?.trim() || 'Warm key light with soft volumetric rim highlight',
        model: modelUsed,
      };
      responseCache.set(cacheKey, payload, 1800);
      res.setHeader('X-AAYUSH-Cache', 'MISS');
      res.json({ ...payload, cached: false, quota: getIpQuotaSnapshot(req) });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        error: classified.message,
        code: classified.code,
        retryAfterSec: classified.retryAfterSec,
        quota: getIpQuotaSnapshot(req),
      });
    }
  });

  app.post('/api/ai/video/auto-split', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const script = typeof body.script === 'string' ? body.script.trim().slice(0, 6000) : '';
    const targetSceneCount = Math.max(2, Math.min(10, Number(body.targetSceneCount) || 4));
    const aspectRatio = typeof body.aspectRatio === 'string' ? body.aspectRatio : '9:16';
    const language = typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language as SupportedLanguage)
      ? (body.language as SupportedLanguage)
      : 'auto';
    const bypassCache = body.bypassCache === true;
    const characters = Array.isArray(body.characters)
      ? body.characters
          .slice(0, 6)
          .map((c) => {
            if (!c || typeof c !== 'object') return null;
            const obj = c as Record<string, unknown>;
            const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
            const desc = typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : '';
            const token = typeof obj.consistencyToken === 'string' ? obj.consistencyToken.trim().slice(0, 60) : '';
            return name ? `${name}${desc ? ` (${desc})` : ''}${token ? ` [${token}]` : ''}` : null;
          })
          .filter((x): x is string => Boolean(x))
      : [];

    if (!script) {
      res.status(400).json({ error: 'Paste a script, dialogue, or story beats to auto-split into scenes.' });
      return;
    }

    const cacheKey = responseCache.buildKey('video_auto_split', {
      script,
      targetSceneCount,
      aspectRatio,
      language,
      characters,
    });
    if (!bypassCache) {
      const cached = responseCache.get<{
        summary: string;
        scenes: Array<Record<string, unknown>>;
        model: string;
      }>(cacheKey);
      if (cached) {
        res.setHeader('X-AAYUSH-Cache', 'HIT');
        res.json({ ...cached, cached: true, quota: getIpQuotaSnapshot(req) });
        return;
      }
    }

    if (!checkDailyFreeQuota(req, res)) return;

    try {
      const charBlock = characters.length > 0
        ? `\nInclude these character descriptions cleanly in matching imagePrompts:\n- ${characters.join('\n- ')}\n`
        : '';
      const langNote = buildLanguageDirective(language);
      const splitParams = {
        contents: `Split the following video script/concept cleanly into ${targetSceneCount} timed editing scenes for ${aspectRatio} video.\nScript:\n${script}\n${charBlock}\nLanguage instruction for title and subtitle: ${langNote}\nAllowed cameraPreset: "ken-burns", "dolly-in", "dolly-out", "pan-left", "pan-right", "tracking-left", "tracking-right", "tilt-up", "tilt-down", "zoom-in", "zoom-out", "rotate-cw", "static".\nAllowed transition: "fade", "slide-left", "slide-up", "zoom-dissolve", "wipe-right", "cut".\nAllowed backdrop: "violet", "sunset", "emerald", "crimson", "indigo", "noir".`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    subtitle: { type: Type.STRING },
                    description: { type: Type.STRING },
                    cameraDirection: { type: Type.STRING },
                    cameraPreset: { type: Type.STRING },
                    transition: { type: Type.STRING },
                    imagePrompt: { type: Type.STRING },
                    durationSec: { type: Type.NUMBER },
                    backdrop: { type: Type.STRING },
                  },
                  required: [
                    'title',
                    'subtitle',
                    'description',
                    'cameraDirection',
                    'cameraPreset',
                    'transition',
                    'imagePrompt',
                    'durationSec',
                    'backdrop',
                  ],
                },
              },
            },
            required: ['summary', 'scenes'],
          },
        },
      };

      const { response, modelUsed } = await generateContentFreeWithFallback(ai, splitParams);
      const parsed = parseStructuredJson<{
        summary?: string;
        scenes?: Array<Record<string, unknown>>;
      }>(response.text, {});

      if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
        res.status(502).json({ error: 'AI returned no split scenes. Please retry.', code: 'EMPTY_RESPONSE' });
        return;
      }

      const payload = {
        summary: parsed.summary || `Split into ${parsed.scenes.length} timed scenes`,
        scenes: parsed.scenes,
        model: modelUsed,
      };
      responseCache.set(cacheKey, payload, 1800);
      res.setHeader('X-AAYUSH-Cache', 'MISS');
      res.json({ ...payload, cached: false, quota: getIpQuotaSnapshot(req) });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        error: classified.message,
        code: classified.code,
        retryAfterSec: classified.retryAfterSec,
        quota: getIpQuotaSnapshot(req),
      });
    }
  });

  app.post('/api/ai/video/subtitles', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const mode = typeof body.mode === 'string' ? body.mode : 'subtitles';
    const language = typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language as SupportedLanguage)
      ? (body.language as SupportedLanguage)
      : 'auto';
    const rawNotes = typeof body.transcriptOrNotes === 'string' ? body.transcriptOrNotes : typeof body.notes === 'string' ? body.notes : '';
    const transcriptOrNotes = rawNotes.trim().slice(0, 12000);
    const durationSec = Math.max(5, Math.min(3600, Number(body.durationSec) || 30));
    const frameBase64 = typeof body.frameBase64 === 'string' ? body.frameBase64 : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';

    if (!transcriptOrNotes && !frameBase64) {
      res.status(400).json({ error: 'Provide video script/transcript notes or load a video frame.' });
      return;
    }

    try {
      const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
      if (frameBase64 && frameBase64.length <= 6_000_000) {
        parts.push({ inlineData: { data: frameBase64, mimeType } });
      }
      const langDirective = buildLanguageDirective(language);
      parts.push({
        text:
          mode === 'summarize'
            ? `${langDirective}\nSummarize this video clearly (executive summary, key visual/spoken moments, and action takeaways). Video Duration: ~${durationSec}s.\nNotes/Transcript:\n${transcriptOrNotes || 'Analyze the captured video frame.'}`
            : `${langDirective}\nGenerate valid SRT subtitle blocks spanning 00:00:00,000 to ${String(Math.floor(durationSec / 60)).padStart(2, '0')}:${String(durationSec % 60).padStart(2, '0')},000, followed by a brief 3-bullet summary, based on:\n${transcriptOrNotes || 'Describe and caption the scene in the captured video frame.'}`,
      });
      const { response, modelUsed } = await generateContentFreeWithFallback(ai, {
        contents: { parts },
      });
      res.json({ text: response.text || '', model: modelUsed });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        error: classified.message,
        code: classified.code,
        retryAfterSec: classified.retryAfterSec,
        quota: getIpQuotaSnapshot(req),
      });
    }
  });

  app.post('/api/ai/video/generate', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    const access = checkPaidServiceAccess('videoGen', 'gemini-omni-1.2-flash');
    if (!access.allowed) {
      res.status(403).json({
        code: access.code,
        error: access.reason,
        estimatedCostUsd: access.estimate.estimatedUsd,
        costUnit: access.estimate.unit,
        serverPaidEnvEnabled: isServerPaidEnvEnabled(),
        ownerApproved: gatewayPolicy.paidServices.videoGen,
      });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
    const aspectRatio = body.aspectRatio === '9:16' ? '9:16' : '16:9';
    const duration = typeof body.duration === 'string' && /^\d+s$/.test(body.duration) ? body.duration : '8s';
    const resolution = body.resolution === '1080p' ? '1080p' : body.resolution === '360p' ? '360p' : '720p';
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : undefined;
    const imageMimeType = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';

    if (!prompt && !imageBase64) {
      res.status(400).json({ error: 'Provide a video prompt or starting reference image.' });
      return;
    }

    try {
      const t0 = Date.now();
      const { result, waitedMs } = await runWithQueue('video', () =>
        generateGeminiPaidVideo({
          ai,
          prompt,
          aspectRatio,
          duration,
          resolution,
          imageBase64,
          imageMimeType,
        })
      );
      recordGatewayTelemetry({
        module: 'video',
        model: 'gemini-omni-1.2-flash',
        ok: true,
        latencyMs: Date.now() - t0,
        estimatedCostUsd: access.estimate.estimatedUsd,
      });
      res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
      res.json({
        videoDataUrl: result.dataUrl,
        mimeType: result.mimeType,
        model: result.model,
        provider: 'gemini',
        estimatedCostUsd: access.estimate.estimatedUsd,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      recordGatewayTelemetry({ module: 'video', model: 'gemini-omni-1.2-flash', ok: false, latencyMs: 0 });
      res.status(classified.status).json({ error: classified.message, code: classified.code });
    }
  });

  app.get('/api/ai/video/capabilities', (req: Request, res: Response) => {
    res.json(buildVideoCapabilitiesSnapshot(req));
  });

  app.post('/api/ai/video/storyboard-json', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const story = typeof body.story === 'string' ? body.story.trim().slice(0, 4000) : '';
    const mode = body.mode === 'script' ? 'script' : 'storyboard';
    const sceneCount = Math.max(2, Math.min(8, Number(body.sceneCount) || 4));
    const aspectRatio = typeof body.aspectRatio === 'string' ? body.aspectRatio : '9:16';
    const bypassCache = body.bypassCache === true;
    const language = typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language as SupportedLanguage)
      ? (body.language as SupportedLanguage)
      : 'auto';
    const characters = Array.isArray(body.characters)
      ? body.characters
          .slice(0, 6)
          .map((c) => {
            if (!c || typeof c !== 'object') return null;
            const obj = c as Record<string, unknown>;
            const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
            const desc = typeof obj.description === 'string' ? obj.description.trim().slice(0, 240) : '';
            const token = typeof obj.consistencyToken === 'string' ? obj.consistencyToken.trim().slice(0, 120) : '';
            return name ? `${name}${desc ? ` (${desc})` : ''}${token ? ` [Consistency Tag: ${token}]` : ''}` : null;
          })
          .filter((x): x is string => Boolean(x))
      : [];

    if (!story) {
      res.status(400).json({ error: 'Enter a story, script, or concept to convert into storyboard scenes.' });
      return;
    }

    const cacheKey = responseCache.buildKey('video_storyboard', {
      story,
      mode,
      sceneCount,
      aspectRatio,
      language,
      characters,
    });
    if (!bypassCache) {
      const cached = responseCache.get<{
        projectTitle: string;
        visualStyle: string;
        scenes: Array<Record<string, unknown>>;
        model: string;
      }>(cacheKey);
      if (cached) {
        res.setHeader('X-AAYUSH-Cache', 'HIT');
        res.json({ ...cached, cached: true, quota: getIpQuotaSnapshot(req) });
        return;
      }
    }

    if (!checkDailyFreeQuota(req, res)) return;

    try {
      const charBlock = characters.length > 0
        ? `\nMaintain strict visual consistency for these characters across relevant scenes (include their exact description & consistency tag in imagePrompt):\n- ${characters.join('\n- ')}\n`
        : '';

      const modeInstruction =
        mode === 'script'
          ? 'Split this dialogue/narration script faithfully into scene-by-scene shots preserving spoken narrationText.'
          : 'Break down this story/concept into cinematic visual scenes with cohesive storytelling.';

      const langNote = buildLanguageDirective(language);
      const sbParams = {
        contents: `${modeInstruction} Produce exactly ${sceneCount} video scenes for ${aspectRatio} format.\nInput: ${story}\n${charBlock}\nLanguage instruction for title, subtitle, and narrationText: ${langNote}\nAllowed cameraPreset values: "ken-burns", "dolly-in", "dolly-out", "pan-left", "pan-right", "tracking-left", "tracking-right", "tilt-up", "tilt-down", "zoom-in", "zoom-out", "rotate-cw", "static".\nAllowed backdrop values: "violet", "sunset", "emerald", "crimson", "indigo", "noir".`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              projectTitle: { type: Type.STRING },
              visualStyle: { type: Type.STRING },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    subtitle: { type: Type.STRING },
                    description: { type: Type.STRING },
                    cameraDirection: { type: Type.STRING },
                    cameraPreset: { type: Type.STRING },
                    imagePrompt: { type: Type.STRING },
                    narrationText: { type: Type.STRING },
                    durationSec: { type: Type.NUMBER },
                    backdrop: { type: Type.STRING },
                  },
                  required: ['title', 'subtitle', 'description', 'cameraDirection', 'cameraPreset', 'imagePrompt', 'durationSec', 'backdrop'],
                },
              },
            },
            required: ['projectTitle', 'visualStyle', 'scenes'],
          },
        },
      };

      type StoryboardPayload = {
        projectTitle?: string;
        visualStyle?: string;
        scenes?: Array<Record<string, unknown>>;
      };

      let { response, modelUsed } = await generateContentFreeWithFallback(ai, sbParams);
      let parsed = parseStructuredJson<StoryboardPayload>(response.text, {});
      if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
        const retryModel = modelUsed === CHAT_MODEL_PRIMARY ? CHAT_MODEL_LITE : CHAT_MODEL_PRIMARY;
        const retryResp = await ai.models.generateContent({ ...sbParams, model: retryModel });
        parsed = parseStructuredJson<StoryboardPayload>(retryResp.text, {});
        modelUsed = retryModel;
      }

      if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
        res.status(502).json({ error: 'AI returned an empty storyboard. Please retry.', code: 'EMPTY_RESPONSE' });
        return;
      }
      const payload = {
        projectTitle: parsed.projectTitle || 'AAYUSH Flow Storyboard',
        visualStyle: parsed.visualStyle || 'Cinematic',
        scenes: parsed.scenes,
        model: modelUsed,
      };
      responseCache.set(cacheKey, payload, 1800);
      res.setHeader('X-AAYUSH-Cache', 'MISS');
      res.json({ ...payload, cached: false, quota: getIpQuotaSnapshot(req) });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        error: classified.message,
        code: classified.code,
        retryAfterSec: classified.retryAfterSec,
        quota: getIpQuotaSnapshot(req),
      });
    }
  });

  app.post('/api/ai/video/translate-dub', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }

    const ai = getGeminiClient();
    const aiBeta = getGeminiClient('v1beta');
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const targetLanguage = typeof body.targetLanguage === 'string' ? body.targetLanguage.trim().slice(0, 40) : 'Hindi';
    const generateAudio = body.generateAudio === true;
    const bypassCache = body.bypassCache === true;
    const voice = typeof body.voice === 'string' && ALLOWED_VOICES.has(body.voice as SupportedVoice)
      ? (body.voice as SupportedVoice)
      : 'Zephyr';
    const inputScenes = Array.isArray(body.scenes)
      ? body.scenes.slice(0, 8).map((s, idx) => {
          const obj = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
          return {
            id: typeof obj.id === 'string' ? obj.id : `sc-${idx}`,
            title: typeof obj.title === 'string' ? obj.title.slice(0, 140) : '',
            subtitle: typeof obj.subtitle === 'string' ? obj.subtitle.slice(0, 320) : '',
          };
        })
      : [];

    if (inputScenes.length === 0) {
      res.status(400).json({ error: 'Provide at least one scene to translate or dub.' });
      return;
    }

    const cacheKey = responseCache.buildKey('video_translate_dub', {
      targetLanguage,
      generateAudio,
      voice,
      inputScenes,
    });
    if (!bypassCache) {
      const cached = responseCache.get<{
        targetLanguage: string;
        model: string;
        scenes: Array<Record<string, unknown>>;
      }>(cacheKey);
      if (cached) {
        res.setHeader('X-AAYUSH-Cache', 'HIT');
        res.json({
          ...cached,
          translatedScenes: cached.scenes.map((sc, index) => ({ ...sc, index })),
          cached: true,
          quota: getIpQuotaSnapshot(req),
        });
        return;
      }
    }

    if (!checkDailyFreeQuota(req, res)) return;

    try {
      const translateParams = {
        contents: `Translate these video scenes naturally into ${targetLanguage} (use native script—Devanagari for Hindi/Bhojpuri/Marathi—preserving tone & brevity for on-screen captions).\nScenes JSON:\n${JSON.stringify(inputScenes)}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translatedScenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    title: { type: Type.STRING },
                    subtitle: { type: Type.STRING },
                    spokenLine: { type: Type.STRING },
                  },
                  required: ['id', 'title', 'subtitle', 'spokenLine'],
                },
              },
            },
            required: ['translatedScenes'],
          },
        },
      };

      const { response, modelUsed } = await generateContentFreeWithFallback(ai, translateParams);
      const parsed = parseStructuredJson<{
        translatedScenes?: Array<{ id: string; title: string; subtitle: string; spokenLine: string }>;
      }>(response.text, {});

      if (!Array.isArray(parsed.translatedScenes) || parsed.translatedScenes.length === 0) {
        res.status(502).json({ error: 'Translation returned empty scenes. Please retry.', code: 'EMPTY_RESPONSE' });
        return;
      }

      const dubResults: Array<{
        index: number;
        id: string;
        title: string;
        subtitle: string;
        spokenLine: string;
        audioDataUrl?: string;
        dubError?: string;
      }> = [];

      for (let i = 0; i < parsed.translatedScenes.length; i += 1) {
        const sc = parsed.translatedScenes[i];
        let audioDataUrl: string | undefined;
        let dubError: string | undefined;

        if (generateAudio && aiBeta && i < 4 && (sc.spokenLine || sc.subtitle)) {
          const line = (sc.spokenLine || sc.subtitle).slice(0, 360);
          try {
            const ttsResp = await aiBeta.models.generateContent({
              model: TTS_MODEL_LITE,
              contents: [{ role: 'user', parts: [{ text: line }] }],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
              },
            });
            const b64 = ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
            if (b64) {
              audioDataUrl = `data:audio/wav;base64,${b64}`;
            } else {
              dubError = 'TTS model returned no audio bytes.';
            }
          } catch (ttsErr) {
            dubError = classifyGeminiError(ttsErr).message;
          }
        }
        dubResults.push({
          index: i,
          ...sc,
          audioDataUrl,
          dubError,
        });
      }

      const payload = {
        targetLanguage,
        model: modelUsed,
        scenes: dubResults,
      };
      responseCache.set(cacheKey, payload, 1800);
      res.setHeader('X-AAYUSH-Cache', 'MISS');
      res.json({
        ...payload,
        translatedScenes: dubResults,
        cached: false,
        quota: getIpQuotaSnapshot(req),
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        error: classified.message,
        code: classified.code,
        retryAfterSec: classified.retryAfterSec,
        quota: getIpQuotaSnapshot(req),
      });
    }
  });

  app.post('/api/ai/video/keyframe-image', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    if (!isProviderKeyConfigured('huggingface')) {
      res.status(422).json({
        code: 'PROVIDER_UNCONFIGURED',
        error:
          'Missing HUGGINGFACE_API_TOKEN in server Secrets. Free AI keyframe image generation requires a free Hugging Face token; browser photo/video uploads remain unlocked.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1200) : '';
    const requestedHfModel = typeof body.model === 'string' ? body.model.trim() : '';
    const hfModel = ALLOWED_HF_VIDEO_MODELS.includes(
      requestedHfModel as (typeof ALLOWED_HF_VIDEO_MODELS)[number]
    )
      ? requestedHfModel
      : undefined;
    const bypassCache = body.bypassCache === true;

    if (!prompt) {
      res.status(400).json({ error: 'Enter an image prompt for the keyframe.' });
      return;
    }

    const cacheKey = responseCache.buildKey('video_keyframe_hf', {
      prompt,
      model: hfModel || ALLOWED_HF_VIDEO_MODELS[0],
    });
    if (!bypassCache) {
      const cached = responseCache.get<{
        dataUrl: string;
        mimeType: string;
        model: string;
        provider: string;
      }>(cacheKey);
      if (cached) {
        res.setHeader('X-AAYUSH-Cache', 'HIT');
        res.json({ ...cached, cached: true, quota: getIpQuotaSnapshot(req) });
        return;
      }
    }

    if (!checkDailyFreeQuota(req, res)) return;

    try {
      const t0 = Date.now();
      const { result, waitedMs } = await runWithQueue('image', () =>
        generateHuggingFaceImage({
          token: process.env.HUGGINGFACE_API_TOKEN!.trim(),
          prompt,
          model: hfModel,
        })
      );
      recordGatewayTelemetry({
        module: 'video',
        model: result.model,
        ok: true,
        latencyMs: Date.now() - t0,
        estimatedCostUsd: 0,
      });
      const payload = {
        dataUrl: result.dataUrl,
        mimeType: result.mimeType,
        model: result.model,
        provider: 'huggingface',
      };
      if (result.dataUrl.length <= 2_500_000) {
        responseCache.set(cacheKey, payload, 1800);
      }
      res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
      res.setHeader('X-AAYUSH-Cache', 'MISS');
      res.json({ ...payload, cached: false, quota: getIpQuotaSnapshot(req) });
    } catch (err) {
      const customErr = err as Error & { status?: number; code?: string };
      if (customErr.code === 'INVALID_PROVIDER_TOKEN' || customErr.code === 'MODEL_UNAVAILABLE') {
        recordGatewayTelemetry({ module: 'video', model: hfModel || 'hf-flux-schnell', ok: false, latencyMs: 0 });
        res.status(customErr.status || 401).json({ error: customErr.message, code: customErr.code });
        return;
      }
      const classified = classifyGeminiError(err);
      recordGatewayTelemetry({ module: 'video', model: hfModel || 'hf-flux-schnell', ok: false, latencyMs: 0 });
      res.status(classified.status).json({
        error: classified.message,
        code: classified.code,
        retryAfterSec: classified.retryAfterSec,
        quota: getIpQuotaSnapshot(req),
      });
    }
  });

  app.get('/api/ai/video/lipsync/health', async (_req: Request, res: Response) => {
    const lipsyncEndpoint = process.env.AAYUSH_LIPSYNC_ENDPOINT?.trim();
    if (!lipsyncEndpoint) {
      res.json({
        connected: false,
        status: 'not_configured',
        message: 'External server not connected',
        envVar: 'AAYUSH_LIPSYNC_ENDPOINT',
      });
      return;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const ping = await fetch(lipsyncEndpoint, { method: 'HEAD', signal: controller.signal }).finally(() =>
        clearTimeout(timer)
      );
      res.json({
        connected: ping.ok || ping.status < 500,
        status: ping.ok || ping.status < 500 ? 'connected' : 'upstream_error',
        httpStatus: ping.status,
        message: ping.ok || ping.status < 500 ? 'External lip-sync server reachable' : `Endpoint returned HTTP ${ping.status}`,
        envVar: 'AAYUSH_LIPSYNC_ENDPOINT',
      });
    } catch (err) {
      res.json({
        connected: false,
        status: 'unreachable',
        message: err instanceof Error ? `External server unreachable: ${err.message}` : 'External server not connected',
        envVar: 'AAYUSH_LIPSYNC_ENDPOINT',
      });
    }
  });

  app.get('/api/ai/video/providers/health', async (req: Request, res: Response) => {
    const probe = req.query.probe === '1' || req.query.probe === 'true';
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const hfToken = process.env.HUGGINGFACE_API_TOKEN?.trim() || '';
    const lipsyncUrl = process.env.AAYUSH_LIPSYNC_ENDPOINT?.trim() || '';

    let hfStatus: { configured: boolean; valid: boolean; reason: string } = {
      configured: Boolean(hfToken),
      valid: Boolean(hfToken),
      reason: hfToken
        ? 'HUGGINGFACE_API_TOKEN present on server.'
        : 'Missing HUGGINGFACE_API_TOKEN in server Secrets.',
    };
    let hfProbe: { status: string; detail: string; configured: boolean; valid: boolean } = {
      status: hfToken ? 'configured' : 'unconfigured',
      detail: hfStatus.reason,
      configured: Boolean(hfToken),
      valid: Boolean(hfToken),
    };

    if (hfToken && probe) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        const who = await fetch('https://huggingface.co/api/whoami-v2', {
          headers: { Authorization: `Bearer ${hfToken}` },
          signal: controller.signal,
        }).finally(() => clearTimeout(timer));
        if (who.ok) {
          hfStatus = { configured: true, valid: true, reason: 'Token verified with Hugging Face.' };
          hfProbe = { status: 'connected', detail: 'Token verified with Hugging Face', configured: true, valid: true };
        } else if (who.status === 401 || who.status === 403) {
          hfStatus = { configured: true, valid: false, reason: 'Hugging Face token is invalid or expired (HTTP 401).' };
          hfProbe = { status: 'invalid_token', detail: 'HTTP 401/403 from HF API', configured: true, valid: false };
        } else if (who.status === 429) {
          hfStatus = { configured: true, valid: false, reason: 'Hugging Face rate limit reached (HTTP 429).' };
          hfProbe = { status: 'rate_limited', detail: 'HTTP 429 from HF API', configured: true, valid: false };
        } else {
          hfStatus = { configured: true, valid: false, reason: `Hugging Face returned HTTP ${who.status}.` };
          hfProbe = { status: 'error', detail: `HTTP ${who.status}`, configured: true, valid: false };
        }
      } catch {
        hfStatus = { configured: true, valid: false, reason: 'Unable to reach Hugging Face validation API.' };
        hfProbe = { status: 'unreachable', detail: 'Network timeout reaching HF API', configured: true, valid: false };
      }
    }

    let lipsyncProbe: { connected: boolean; status: string; message: string; httpStatus?: number } = {
      connected: false,
      status: lipsyncUrl ? 'configured' : 'not_configured',
      message: lipsyncUrl ? 'AAYUSH_LIPSYNC_ENDPOINT configured.' : 'External server not connected',
    };

    if (lipsyncUrl && probe) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        const ping = await fetch(lipsyncUrl, { method: 'HEAD', signal: controller.signal }).finally(() =>
          clearTimeout(timer)
        );
        const reachable = ping.ok || ping.status < 500;
        lipsyncProbe = {
          connected: reachable,
          status: reachable ? 'connected' : 'upstream_error',
          httpStatus: ping.status,
          message: reachable ? 'External lip-sync server reachable' : `Endpoint returned HTTP ${ping.status}`,
        };
      } catch (err) {
        lipsyncProbe = {
          connected: false,
          status: 'unreachable',
          message: err instanceof Error ? `External server unreachable: ${err.message}` : 'External server not connected',
        };
      }
    }

    const baseSnapshot = buildVideoCapabilitiesSnapshot(req);

    res.json({
      ...baseSnapshot,
      checkedAt: new Date().toISOString(),
      hfProbe,
      lipsyncProbe,
      diagnostics: {
        browser_local: { available: true, reason: 'Always ready in browser (Canvas2D + Web Audio + MediaRecorder).' },
        gemini_free: {
          available: geminiConfigured,
          reason: geminiConfigured ? 'GEMINI_API_KEY configured on server.' : 'Missing GEMINI_API_KEY in server Secrets.',
        },
        huggingface_flux: hfStatus,
        self_hosted_lipsync: {
          available: Boolean(lipsyncUrl) && (!probe || lipsyncProbe.connected),
          reason: lipsyncProbe.message,
        },
        paid_cloud_video: {
          available: isServerPaidEnvEnabled() && gatewayPolicy.paidServices.videoGen,
          reason:
            isServerPaidEnvEnabled() && gatewayPolicy.paidServices.videoGen
              ? 'Owner approved and paid env enabled.'
              : 'Disabled in Free-First mode (zero billing).',
        },
      },
    });
  });

  app.post('/api/ai/video/lipsync', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const sourceBase64 = typeof body.sourceBase64 === 'string' ? body.sourceBase64 : '';
    const sourceMime = typeof body.sourceMime === 'string' ? body.sourceMime : 'image/jpeg';
    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
    const audioMime = typeof body.audioMime === 'string' ? body.audioMime : 'audio/wav';

    if (!sourceBase64 || !audioBase64) {
      res.status(400).json({ error: 'Upload both a source face/video file and a speech audio file.' });
      return;
    }

    const lipsyncEndpoint = process.env.AAYUSH_LIPSYNC_ENDPOINT?.trim();
    if (!lipsyncEndpoint) {
      res.status(501).json({
        code: 'LIPSYNC_PROVIDER_UNCONFIGURED',
        error:
          'External server not connected. Configure a Wav2Lip/SadTalker REST endpoint (AAYUSH_LIPSYNC_ENDPOINT) in server Secrets or approve a paid cloud provider. AAYUSH AI never fakes lip-sync output.',
        limitations: [
          'True neural mouth/jaw synchronization cannot run reliably inside pure mobile browser JavaScript.',
          'Requires either an owner-hosted Wav2Lip / SadTalker / MuseTalk inference URL (AAYUSH_LIPSYNC_ENDPOINT) or an approved paid cloud API.',
        ],
      });
      return;
    }

    if (!checkDailyFreeQuota(req, res)) return;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 90_000);
      const upstream = await fetch(lipsyncEndpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceBase64, sourceMime, audioBase64, audioMime }),
      }).finally(() => clearTimeout(timer));

      if (!upstream.ok) {
        const msg = await upstream.text().catch(() => '');
        res.status(upstream.status).json({
          code: 'LIPSYNC_UPSTREAM_ERROR',
          error: msg || `Lip-sync provider failed with HTTP ${upstream.status}.`,
        });
        return;
      }

      const payload = (await upstream.json().catch(() => null)) as {
        videoDataUrl?: string;
        mimeType?: string;
      } | null;
      if (!payload?.videoDataUrl) {
        res.status(502).json({
          code: 'LIPSYNC_EMPTY_OUTPUT',
          error: 'Lip-sync endpoint responded without playable video output.',
        });
        return;
      }
      res.json({
        videoDataUrl: payload.videoDataUrl,
        mimeType: payload.mimeType || 'video/mp4',
        provider: 'self_hosted_wav2lip',
      });
    } catch (err) {
      res.status(502).json({
        code: 'LIPSYNC_NETWORK_ERROR',
        error: err instanceof Error ? err.message : 'Unable to reach configured lip-sync endpoint.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // 7B. AI Data Analyst & Business/Creator Studio Tools (Free-First)
  // -------------------------------------------------------------------------
  app.post('/api/ai/data-analyze', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const datasetSummary = typeof body.datasetSummary === 'string' ? body.datasetSummary.trim().slice(0, 24000) : '';
    const question = typeof body.question === 'string' ? body.question.trim().slice(0, 2000) : '';

    if (!datasetSummary) {
      res.status(400).json({ error: 'Upload or paste CSV/Excel data first.' });
      return;
    }

    try {
      const { response, modelUsed } = await generateContentFreeWithFallback(ai, {
        contents: `Dataset Profile & Sample Rows:\n${datasetSummary}\n\nAnalyst Question:\n${question || 'Identify key trends, outliers, correlations, summary metrics, and actionable recommendations.'}`,
        config: {
          systemInstruction:
            'You are AAYUSH AI Data Analyst. Analyze ONLY the supplied metrics and rows accurately without inventing unseen numbers. Present findings with Markdown headings, KPI bullet points, and clear recommendations.',
        },
      });
      res.json({ text: response.text || '', model: modelUsed });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message, code: classified.code });
    }
  });

  app.post('/api/ai/studio-tools', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const tool = typeof body.tool === 'string' ? body.tool.trim().slice(0, 60) : 'general';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 6000) : '';
    const language = typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language as SupportedLanguage)
      ? (body.language as SupportedLanguage)
      : 'auto';

    if (!prompt) {
      res.status(400).json({ error: 'Enter your details or brief to generate.' });
      return;
    }

    const toolInstructions: Record<string, string> = {
      business_plan: 'Create a sharp, practical Business Plan covering Value Proposition, Target Audience, Revenue Model, Go-To-Market, Risks, and 90-day Milestones.',
      marketing: 'Create a high-converting Marketing & SEO Growth Plan including positioning, target channels, keyword clusters, ad hooks, and content calendar.',
      budget: 'Create a structured Budget & Cost Estimate breakdown table. Explicitly include a short disclaimer: "Estimates only — not audited financial or tax advice."',
      social_email: 'Draft ready-to-publish Social Media Posts (LinkedIn, X, Instagram) or crisp high-response Professional Emails.',
      support_reply: 'Draft empathetic, clear, and solution-oriented Customer Support replies with optional Hindi/English clarity.',
      daily_life: 'Provide practical, structured guidance for daily planning, interview prep, travel itinerary, or recipes with clear checklists.',
      story_script: 'Write a compelling Story, YouTube/Short Script, or Dialogue with scene cues, hook, pacing beats, and punchy ending.',
      presentation: 'Generate a slide-by-slide Presentation Deck in Markdown separated by "---" between slides, with Slide Title, 3–4 crisp bullets, and Speaker Notes.',
      mindmap: 'Output ONLY valid JSON matching {"label": "Central Topic", "children": [{"label": "Branch", "children": [{"label": "Leaf"}]}]} with max depth 3 and 3–5 branches so it renders as an interactive Mind Map.',
      diagram: 'Generate a clean Mermaid flowchart (`flowchart TD`) inside a ```mermaid fenced block representing the requested system, architecture, or process, followed by a brief 3-bullet explanation.',
      character: 'Create a rich Game/Story Character Profile (Name, Role, Backstory, Core Strengths, Flaws, Signature Gear, and Visual Prompt).',
      podcast_script: 'Write a lively 2-host Podcast Script formatted cleanly as Speaker1: ... and Speaker2: ... turns.',
      translate: 'Translate the provided text naturally and accurately while preserving tone, formatting, and key terminology.',
      image_prompt: 'Rewrite and elevate the user concept into one richly detailed, cinematic visual prompt covering subject, composition, lighting, color palette, camera lens, and artistic style. Return ONLY the enhanced prompt text ready for image generation.',
    };

    try {
      const { response, modelUsed } = await generateContentFreeWithFallback(ai, {
        contents: prompt,
        config: {
          systemInstruction: [
            'You are AAYUSH AI Studio Generator.',
            toolInstructions[tool] || 'Provide a structured, actionable, high-craft response.',
            tool === 'mindmap' ? '' : buildLanguageDirective(language),
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      });
      res.json({ text: response.text || '', model: modelUsed, tool });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message, code: classified.code });
    }
  });

  // -------------------------------------------------------------------------
  // 8. AI Audio Studio (Real TTS, Real Transcription, Real Audio Analysis)
  // -------------------------------------------------------------------------
  app.post('/api/ai/audio/tts', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient('v1beta');
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 3000) : '';
    const voice = typeof body.voice === 'string' && ALLOWED_VOICES.has(body.voice as SupportedVoice)
      ? (body.voice as SupportedVoice)
      : 'Zephyr';
    const style = typeof body.style === 'string' ? body.style.trim().slice(0, 120) : '';
    const dualSpeaker = body.dualSpeaker === true;
    const secondText = typeof body.secondText === 'string' ? body.secondText.trim().slice(0, 1500) : '';
    const secondVoice = typeof body.secondVoice === 'string' && ALLOWED_VOICES.has(body.secondVoice as SupportedVoice)
      ? (body.secondVoice as SupportedVoice)
      : 'Kore';

    if (!text) {
      res.status(400).json({ error: 'Enter text to synthesize speech.' });
      return;
    }

    try {
      if (dualSpeaker && secondText) {
        const t0 = Date.now();
        const { result, waitedMs } = await runWithQueue('audio', async () => {
          const response = await ai.models.generateContent({
            model: TTS_MODEL_PRO,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Speaker1: ${text}`,
                    speechMetadata: { speaker: 'Speaker1', style: style || 'Natural, articulate' },
                  },
                  {
                    text: `Speaker2: ${secondText}`,
                    speechMetadata: { speaker: 'Speaker2', style: style || 'Warm, responsive' },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                multiSpeakerVoiceConfig: {
                  speakerVoiceConfigs: [
                    { speaker: 'Speaker1', voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
                    { speaker: 'Speaker2', voiceConfig: { prebuiltVoiceConfig: { voiceName: secondVoice } } },
                  ],
                },
              },
            },
          });
          return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        });
        if (!result) {
          res.status(502).json({ error: 'No audio returned by TTS model.' });
          return;
        }
        recordGatewayTelemetry({ module: 'audio', model: TTS_MODEL_PRO, ok: true, latencyMs: Date.now() - t0, estimatedCostUsd: 0 });
        res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
        res.json({
          audioDataUrl: `data:audio/wav;base64,${result}`,
          model: TTS_MODEL_PRO,
          provider: 'gemini',
        });
        return;
      }

      const cacheKey = text.length <= 400 ? responseCache.buildKey('tts', { text, voice, style }) : null;
      if (cacheKey) {
        const cached = responseCache.get<{ audioDataUrl: string; model: string; provider: string }>(cacheKey);
        if (cached) {
          res.setHeader('X-Cache', 'HIT');
          recordGatewayTelemetry({ module: 'audio', model: cached.model, ok: true, latencyMs: 1, estimatedCostUsd: 0 });
          res.json({ ...cached, cached: true });
          return;
        }
      }

      const t0 = Date.now();
      const { result, waitedMs } = await runWithQueue('audio', async () => {
        const tryTtsModel = async (targetModel: string) => {
          const resp = await ai.models.generateContent({
            model: targetModel,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text,
                    ...(style ? { speechMetadata: { style } } : {}),
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: voice },
                },
              },
            },
          });
          const audioB64 = resp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (!audioB64) throw new Error('No audio returned by TTS model.');
          return { audioB64, modelUsed: targetModel };
        };

        try {
          return await tryTtsModel(TTS_MODEL_LITE);
        } catch (primaryTtsErr) {
          const classified = classifyGeminiError(primaryTtsErr);
          if (classified.code === 'SERVICE_UNAVAILABLE' || classified.code === 'RATE_LIMITED' || classified.code === 'MODEL_UNAVAILABLE') {
            return await tryTtsModel(TTS_MODEL_PRO);
          }
          throw primaryTtsErr;
        }
      });

      const payload = {
        audioDataUrl: `data:audio/wav;base64,${result.audioB64}`,
        model: result.modelUsed,
        provider: 'gemini',
      };
      if (cacheKey) responseCache.set(cacheKey, payload, 300);
      recordGatewayTelemetry({ module: 'audio', model: result.modelUsed, ok: true, latencyMs: Date.now() - t0, estimatedCostUsd: 0 });
      res.setHeader('X-Cache', 'MISS');
      res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
      res.json({ ...payload, cached: false, queueWaitMs: waitedMs });
    } catch (err) {
      if (err instanceof QueueOverloadError) {
        res.setHeader('Retry-After', String(err.retryAfterSec));
        res.status(429).json({ error: err.message, code: err.code, retryAfterSec: err.retryAfterSec });
        return;
      }
      const classified = classifyGeminiError(err);
      recordGatewayTelemetry({ module: 'audio', model: TTS_MODEL_LITE, ok: false, latencyMs: 0 });
      res.status(classified.status).json({ error: classified.message, code: classified.code });
    }
  });

  app.post('/api/ai/audio/transcribe', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;

    const ai = getGeminiClient('v1beta');
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'audio/mp3';
    const mode = typeof body.mode === 'string' ? body.mode : 'transcribe';

    if (!audioBase64 || audioBase64.length > 10_000_000) {
      res.status(400).json({ error: 'Provide an audio clip under 7 MB.' });
      return;
    }

    try {
      const t0 = Date.now();
      const preferredModel = mode === 'analyze' ? CHAT_MODEL_PRIMARY : TRANSCRIBE_MODEL;
      const instruction = mode === 'analyze'
        ? 'Analyze this audio: detect spoken languages, speaker tone/mood, background environment, key topics, and provide a clean summary + transcript.'
        : 'Transcribe this audio accurately with proper punctuation. Preserve Hindi, Bhojpuri, or English words faithfully.';

      const { result, waitedMs } = await runWithQueue('audio', () =>
        generateContentFreeWithFallback(
          ai,
          {
            contents: {
              parts: [
                { inlineData: { mimeType, data: audioBase64 } },
                { text: instruction },
              ],
            },
          },
          preferredModel
        )
      );
      recordGatewayTelemetry({ module: 'audio', model: result.modelUsed, ok: true, latencyMs: Date.now() - t0, estimatedCostUsd: 0 });
      res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
      res.json({ text: result.response.text || '', model: result.modelUsed, queueWaitMs: waitedMs });
    } catch (err) {
      if (err instanceof QueueOverloadError) {
        res.setHeader('Retry-After', String(err.retryAfterSec));
        res.status(429).json({ error: err.message, code: err.code, retryAfterSec: err.retryAfterSec });
        return;
      }
      const classified = classifyGeminiError(err);
      recordGatewayTelemetry({ module: 'audio', model: TRANSCRIBE_MODEL, ok: false, latencyMs: 0 });
      res.status(classified.status).json({ error: classified.message, code: classified.code });
    }
  });

  app.post('/api/ai/music/generate', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const model = body.model === 'lyria-3-pro-preview' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
    const access = checkPaidServiceAccess('musicGen', model);
    if (!access.allowed) {
      res.status(403).json({
        code: access.code,
        error: access.reason,
        estimatedCostUsd: access.estimate.estimatedUsd,
        costUnit: access.estimate.unit,
        serverPaidEnvEnabled: isServerPaidEnvEnabled(),
        ownerApproved: gatewayPolicy.paidServices.musicGen,
      });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1500) : '';
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : undefined;
    const imageMimeType = typeof body.mimeType === 'string' ? body.mimeType : undefined;
    if (!prompt) {
      res.status(400).json({ error: 'Provide a music style or track description.' });
      return;
    }
    try {
      const t0 = Date.now();
      const { result, waitedMs } = await runWithQueue('audio', () =>
        generateGeminiPaidMusic({ ai, model, prompt, imageBase64, imageMimeType })
      );
      recordGatewayTelemetry({
        module: 'audio',
        model,
        ok: true,
        latencyMs: Date.now() - t0,
        estimatedCostUsd: access.estimate.estimatedUsd,
      });
      res.setHeader('X-Queue-Wait-Ms', String(waitedMs));
      res.json({
        audioDataUrl: result.dataUrl,
        mimeType: result.mimeType,
        lyrics: result.lyrics,
        model: result.model,
        estimatedCostUsd: access.estimate.estimatedUsd,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      recordGatewayTelemetry({ module: 'audio', model, ok: false, latencyMs: 0 });
      res.status(classified.status).json({ error: classified.message, code: classified.code });
    }
  });

  // -------------------------------------------------------------------------
  // 8B. Async Media Generation Queue Endpoints (Image, Video, Audio Jobs)
  // -------------------------------------------------------------------------
  app.get('/api/ai/jobs', async (req: Request, res: Response) => {
    const owner = await resolveJobOwnerKey(req);
    const laneParam = typeof req.query.lane === 'string' ? (req.query.lane as QueueLane) : undefined;
    const validLane = laneParam && ['image', 'video', 'audio'].includes(laneParam) ? laneParam : undefined;
    const jobs = mediaJobStore.listJobsForOwner(owner.ownerKey, owner.isOwner && req.query.scope === 'all', validLane);
    res.json({
      jobs,
      summary: mediaJobStore.getSummary(),
      queues: getQueueStatsSnapshot(),
    });
  });

  app.get('/api/ai/jobs/:id', async (req: Request, res: Response) => {
    const owner = await resolveJobOwnerKey(req);
    const job = mediaJobStore.getJob(req.params.id);
    if (!job || (!owner.isOwner && job.ownerKey !== owner.ownerKey)) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    res.json({ job });
  });

  app.post('/api/ai/jobs/:id/cancel', async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    const owner = await resolveJobOwnerKey(req);
    const cancelled = mediaJobStore.cancelJob(req.params.id, owner.ownerKey, owner.isOwner);
    if (!cancelled) {
      res.status(404).json({ error: 'Active job not found or already completed.' });
      return;
    }
    res.json({ ok: true, id: req.params.id });
  });

  app.post('/api/ai/jobs/image', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    const owner = await resolveJobOwnerKey(req);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
    const action = body.action === 'edit' ? 'edit' : 'generate';
    const providerChoice = typeof body.provider === 'string' ? body.provider : 'auto';
    const requestedModel = body.model === 'gemini-nano-banana-2.1' ? 'gemini-nano-banana-2.1' : 'gemini-3.1-flash-lite-image';
    const aspectRatio = (['1:1', '16:9', '9:16', '4:3', '3:4'].includes(String(body.aspectRatio))
      ? String(body.aspectRatio)
      : '1:1') as '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
    const editImageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : undefined;
    const editImageMimeType = typeof body.mimeType === 'string' ? body.mimeType : undefined;

    if (!prompt) {
      res.status(400).json({ error: 'Provide an image prompt to queue.' });
      return;
    }

    const useHf =
      action === 'generate' &&
      (providerChoice === 'huggingface' || (providerChoice === 'auto' && !isServerPaidEnvEnabled())) &&
      isProviderKeyConfigured('huggingface') &&
      !gatewayPolicy.disabledModels.includes('hf-flux-schnell');

    if (useHf) {
      if (!checkDailyFreeQuota(req, res)) return;
      const job = mediaJobStore.createJob({
        ownerKey: owner.ownerKey,
        type: 'image-generate',
        lane: 'image',
        provider: 'huggingface',
        model: 'hf-flux-schnell',
        promptPreview: prompt,
        estimatedCostUsd: 0,
      });
      mediaJobStore.enqueueAndRun(
        job,
        async () => {
          const out = await generateHuggingFaceImage({
            token: process.env.HUGGINGFACE_API_TOKEN!.trim(),
            prompt,
          });
          recordGatewayTelemetry({ module: 'image', model: 'hf-flux-schnell', ok: true, latencyMs: 0, estimatedCostUsd: 0 });
          return { dataUrl: out.dataUrl, mimeType: out.mimeType, fileName: `aayush-flux-${Date.now()}.png` };
        },
        (err) => {
          recordGatewayTelemetry({ module: 'image', model: 'hf-flux-schnell', ok: false, latencyMs: 0 });
          const c = classifyGeminiError(err);
          return { code: c.code, message: c.message };
        }
      );
      res.status(202).json({ job });
      return;
    }

    const access = checkPaidServiceAccess('imageGen', requestedModel);
    if (!access.allowed) {
      res.status(403).json({
        code: access.code,
        error: access.reason,
        estimatedCostUsd: access.estimate.estimatedUsd,
        costUnit: access.estimate.unit,
        serverPaidEnvEnabled: isServerPaidEnvEnabled(),
        ownerApproved: gatewayPolicy.paidServices.imageGen,
      });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const job = mediaJobStore.createJob({
      ownerKey: owner.ownerKey,
      type: action === 'edit' ? 'image-edit' : 'image-generate',
      lane: 'image',
      provider: 'gemini',
      model: requestedModel,
      promptPreview: prompt,
      estimatedCostUsd: access.estimate.estimatedUsd,
    });
    mediaJobStore.enqueueAndRun(
      job,
      async () => {
        const out = await generateGeminiPaidImage({
          ai,
          model: requestedModel,
          prompt,
          aspectRatio,
          editImageBase64,
          editImageMimeType,
        });
        recordGatewayTelemetry({
          module: 'image',
          model: requestedModel,
          ok: true,
          latencyMs: 0,
          estimatedCostUsd: access.estimate.estimatedUsd,
        });
        return {
          dataUrl: out.dataUrl,
          mimeType: out.mimeType,
          text: out.text,
          fileName: `aayush-img-${Date.now()}.png`,
        };
      },
      (err) => {
        recordGatewayTelemetry({ module: 'image', model: requestedModel, ok: false, latencyMs: 0 });
        const c = classifyGeminiError(err);
        return { code: c.code, message: c.message };
      }
    );
    res.status(202).json({ job });
  });

  app.post('/api/ai/jobs/video', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    const owner = await resolveJobOwnerKey(req);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const jobKind = body.jobKind === 'storyboard'
      ? 'storyboard'
      : body.jobKind === 'image-to-video'
        ? 'image-to-video'
        : 'text-to-video';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
    const aspectRatio = body.aspectRatio === '9:16' ? '9:16' : '16:9';
    const duration = typeof body.duration === 'string' && /^\d+s$/.test(body.duration) ? body.duration : '8s';
    const resolution = body.resolution === '1080p' ? '1080p' : body.resolution === '360p' ? '360p' : '720p';
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : undefined;
    const imageMimeType = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';

    if (!prompt && !imageBase64) {
      res.status(400).json({ error: 'Provide a video prompt or starting frame.' });
      return;
    }

    if (jobKind === 'storyboard') {
      if (!checkDailyFreeQuota(req, res)) return;
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }
      const job = mediaJobStore.createJob({
        ownerKey: owner.ownerKey,
        type: 'video-storyboard',
        lane: 'video',
        provider: 'gemini',
        model: CHAT_MODEL_PRIMARY,
        promptPreview: prompt || 'Reference frame storyboard',
        estimatedCostUsd: 0,
      });
      mediaJobStore.enqueueAndRun(
        job,
        async () => {
          const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
          if (imageBase64 && imageBase64.length <= 8_000_000) {
            parts.push({ inlineData: { data: imageBase64, mimeType: imageMimeType } });
          }
          parts.push({
            text: `Create a production-ready AI video prompt & shot-by-shot storyboard for:\nConcept: ${prompt || 'Animate uploaded frame'}\nAspect Ratio: ${aspectRatio}\nDuration: ${duration}\nResolution: ${resolution}`,
          });
          const { response, modelUsed } = await generateContentFreeWithFallback(ai, { contents: { parts } });
          recordGatewayTelemetry({ module: 'video', model: modelUsed, ok: true, latencyMs: 0, estimatedCostUsd: 0 });
          return { text: response.text || '', fileName: `aayush-storyboard-${Date.now()}.md` };
        },
        (err) => {
          recordGatewayTelemetry({ module: 'video', model: CHAT_MODEL_PRIMARY, ok: false, latencyMs: 0 });
          const c = classifyGeminiError(err);
          return { code: c.code, message: c.message };
        }
      );
      res.status(202).json({ job });
      return;
    }

    const access = checkPaidServiceAccess('videoGen', 'gemini-omni-1.2-flash');
    if (!access.allowed) {
      res.status(403).json({
        code: access.code,
        error: access.reason,
        estimatedCostUsd: access.estimate.estimatedUsd,
        costUnit: access.estimate.unit,
        serverPaidEnvEnabled: isServerPaidEnvEnabled(),
        ownerApproved: gatewayPolicy.paidServices.videoGen,
      });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const job = mediaJobStore.createJob({
      ownerKey: owner.ownerKey,
      type: jobKind === 'image-to-video' ? 'video-image-to-video' : 'video-text-to-video',
      lane: 'video',
      provider: 'gemini',
      model: 'gemini-omni-1.2-flash',
      promptPreview: prompt || 'Image-to-Video animation',
      estimatedCostUsd: access.estimate.estimatedUsd,
    });
    mediaJobStore.enqueueAndRun(
      job,
      async () => {
        const out = await generateGeminiPaidVideo({
          ai,
          prompt,
          aspectRatio,
          duration,
          resolution,
          imageBase64,
          imageMimeType,
        });
        recordGatewayTelemetry({
          module: 'video',
          model: 'gemini-omni-1.2-flash',
          ok: true,
          latencyMs: 0,
          estimatedCostUsd: access.estimate.estimatedUsd,
        });
        return {
          dataUrl: out.dataUrl,
          mimeType: out.mimeType,
          fileName: `aayush-video-${Date.now()}.mp4`,
        };
      },
      (err) => {
        recordGatewayTelemetry({ module: 'video', model: 'gemini-omni-1.2-flash', ok: false, latencyMs: 0 });
        const c = classifyGeminiError(err);
        return { code: c.code, message: c.message };
      }
    );
    res.status(202).json({ job });
  });

  app.post('/api/ai/jobs/audio', aiLimiter, async (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    const owner = await resolveJobOwnerKey(req);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const jobKind = body.jobKind === 'music' ? 'music' : 'tts';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
    const voice = typeof body.voice === 'string' && ALLOWED_VOICES.has(body.voice as SupportedVoice)
      ? (body.voice as SupportedVoice)
      : 'Zephyr';

    if (!prompt) {
      res.status(400).json({ error: 'Provide text or a music prompt.' });
      return;
    }

    if (jobKind === 'tts') {
      if (!checkDailyFreeQuota(req, res)) return;
      const ai = getGeminiClient('v1beta');
      if (!ai) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }
      const job = mediaJobStore.createJob({
        ownerKey: owner.ownerKey,
        type: 'audio-tts',
        lane: 'audio',
        provider: 'gemini',
        model: TTS_MODEL_LITE,
        promptPreview: prompt,
        estimatedCostUsd: 0,
      });
      mediaJobStore.enqueueAndRun(
        job,
        async () => {
          const resp = await ai.models.generateContent({
            model: TTS_MODEL_LITE,
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
            },
          });
          const b64 = resp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (!b64) throw new Error('No audio returned by TTS model.');
          recordGatewayTelemetry({ module: 'audio', model: TTS_MODEL_LITE, ok: true, latencyMs: 0, estimatedCostUsd: 0 });
          return { dataUrl: `data:audio/wav;base64,${b64}`, mimeType: 'audio/wav', fileName: `aayush-tts-${Date.now()}.wav` };
        },
        (err) => {
          recordGatewayTelemetry({ module: 'audio', model: TTS_MODEL_LITE, ok: false, latencyMs: 0 });
          const c = classifyGeminiError(err);
          return { code: c.code, message: c.message };
        }
      );
      res.status(202).json({ job });
      return;
    }

    const model = body.model === 'lyria-3-pro-preview' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
    const access = checkPaidServiceAccess('musicGen', model);
    if (!access.allowed) {
      res.status(403).json({
        code: access.code,
        error: access.reason,
        estimatedCostUsd: access.estimate.estimatedUsd,
        costUnit: access.estimate.unit,
        serverPaidEnvEnabled: isServerPaidEnvEnabled(),
        ownerApproved: gatewayPolicy.paidServices.musicGen,
      });
      return;
    }
    if (!checkDailyFreeQuota(req, res)) return;
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }
    const job = mediaJobStore.createJob({
      ownerKey: owner.ownerKey,
      type: 'audio-music',
      lane: 'audio',
      provider: 'gemini',
      model,
      promptPreview: prompt,
      estimatedCostUsd: access.estimate.estimatedUsd,
    });
    mediaJobStore.enqueueAndRun(
      job,
      async () => {
        const out = await generateGeminiPaidMusic({ ai, model, prompt });
        recordGatewayTelemetry({
          module: 'audio',
          model,
          ok: true,
          latencyMs: 0,
          estimatedCostUsd: access.estimate.estimatedUsd,
        });
        return {
          dataUrl: out.dataUrl,
          mimeType: out.mimeType,
          lyrics: out.lyrics,
          fileName: `aayush-lyria-${Date.now()}.mp3`,
        };
      },
      (err) => {
        recordGatewayTelemetry({ module: 'audio', model, ok: false, latencyMs: 0 });
        const c = classifyGeminiError(err);
        return { code: c.code, message: c.message };
      }
    );
    res.status(202).json({ job });
  });

  // -------------------------------------------------------------------------
  // 9. Public Contact Form
  // -------------------------------------------------------------------------
  app.post('/api/contact', contactLimiter, (req: Request, res: Response) => {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: 'Origin not permitted.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 60) : 'General Inquiry';
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Please enter your name (2 to 80 characters).' });
      return;
    }
    if (email.length > 0 && (!EMAIL_REGEX.test(email) || email.length > 120)) {
      res.status(400).json({ error: 'Please provide a valid email address or leave email blank.' });
      return;
    }
    if (message.length < 10 || message.length > 2000) {
      res.status(400).json({ error: 'Message must be between 10 and 2000 characters.' });
      return;
    }

    const record = {
      id: `AAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      name,
      email,
      topic: topic || 'General Inquiry',
      message,
      submittedAt: new Date().toISOString(),
    };
    contactSubmissions.push(record);
    if (contactSubmissions.length > 100) contactSubmissions.shift();

    res.status(201).json({
      ok: true,
      id: record.id,
      submittedAt: record.submittedAt,
      confirmation: 'Thank you for contacting AAYUSH AI. Your message has been logged.',
    });
  });

  app.get('/api/contact/whatsapp', (_req: Request, res: Response) => {
    const target = getVerifiedWhatsAppTarget();
    if (!target) {
      res.status(404).json({ error: 'Verified WhatsApp contact is not currently configured.' });
      return;
    }
    const text = encodeURIComponent('Hello AAYUSH AI Support, I would like to connect.');
    res.redirect(302, `https://wa.me/${target}?text=${text}`);
  });

  // -------------------------------------------------------------------------
  // 10. WebSocket Gemini Live Bridge (/ws/live) — Voice & AI Video Call
  // -------------------------------------------------------------------------
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws/live') {
      const wsProtocol = req.headers['sec-websocket-protocol'];
      if (wsProtocol === 'vite-hmr' || wsProtocol === 'vite-ping') {
        return;
      }
      socket.destroy();
      return;
    }
    if (!isOriginAllowed(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    const remoteIp = req.socket.remoteAddress || 'unknown';
    const rateCheck = isRateLimited(`ws-upgrade:${remoteIp}`, 30, 60_000);
    if (rateCheck.limited) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
      socket.destroy();
      return;
    }
    const token = url.searchParams.get('token') || '';
    const claims = verifySessionToken(token);
    if (!claims) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, claims);
    });
  });

  wss.on('connection', async (clientWs: WebSocket, req: http.IncomingMessage, sessionClaims: SessionTokenPayload) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const requestedVoice = url.searchParams.get('voice') as SupportedVoice | null;
    const requestedLang = url.searchParams.get('language') as SupportedLanguage | null;
    const callMode = url.searchParams.get('mode') === 'video' ? 'video' : 'voice';

    const voice: SupportedVoice = requestedVoice && ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Zephyr';
    const language: SupportedLanguage = requestedLang && ALLOWED_LANGUAGES.has(requestedLang) ? requestedLang : 'auto';

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const ai = getGeminiClient('v1beta');
    if (!ai) {
      sendJson({
        type: 'error',
        code: 'API_KEY_MISSING',
        message: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
      });
      clientWs.close(1008, 'API key missing');
      return;
    }

    let liveSession: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
    let setupCompleted = false;
    let isClosing = false;
    let errorSent = false;

    const closeLiveSession = () => {
      if (isClosing) return;
      isClosing = true;
      setupCompleted = false;
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
      liveSession = null;
    };

    const emitErrorOnce = (err: unknown) => {
      const classified = classifyGeminiError(err);
      if (!errorSent) {
        errorSent = true;
        sendJson({ type: 'error', code: classified.code, message: classified.message });
      }
    };

    const liveSystemPrompt = [
      'You are AAYUSH AI in a real-time voice conversation.',
      AAYUSH_PERSONALITY_DIRECTIVE,
      buildLanguageDirective(language),
      callMode === 'video'
        ? 'You are on a live video call. Observe incoming camera frames when the user shows objects, scenes, or gestures, and react naturally in crisp spoken lines (2 to 3 punchy sentences).'
        : 'Speak in crisp, natural, punchy spoken lines (1 to 3 sentences) like a real human conversation without robotic filler.',
    ].join('\n\n');

    try {
      const session = await ai.live.connect({
        model: LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: liveSystemPrompt,
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (message.setupComplete && !setupCompleted) {
              setupCompleted = true;
            }
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendJson({ type: 'transcript:input', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              sendJson({ type: 'transcript:output', text: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendJson({ type: 'audio:output', audio: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              sendJson({ type: 'audio:interrupted' });
            }
            if (content?.turnComplete || (content as { generationComplete?: boolean } | undefined)?.generationComplete) {
              sendJson({ type: 'turn:complete' });
            }
          },
          onerror: (err: unknown) => {
            emitErrorOnce(err);
          },
          onclose: (event: unknown) => {
            const closeObj = (event && typeof event === 'object' ? event : {}) as { code?: number; reason?: string };
            if (!isClosing) {
              if (!setupCompleted || (closeObj.code && closeObj.code !== 1000)) {
                emitErrorOnce(new Error(closeObj.reason || `Live session closed (code ${closeObj.code ?? 1006})`));
              } else {
                sendJson({ type: 'session:closed' });
              }
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close(1000, 'Live session ended');
              }
            }
          },
        },
      });

      if (isClosing || clientWs.readyState !== WebSocket.OPEN) {
        try {
          session.close();
        } catch {
          // Ignore
        }
        return;
      }

      liveSession = session;
      setupCompleted = true;
      sendJson({
        type: 'session:ready',
        sessionId: sessionClaims.sid,
        voice,
        language,
        mode: callMode,
      });
    } catch (err) {
      emitErrorOnce(err);
      closeLiveSession();
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close(1011, 'Failed to establish Gemini Live session');
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || !setupCompleted || isClosing) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: unknown;
          video?: unknown;
          text?: unknown;
        };

        if (msg.type === 'audio:input') {
          if (typeof msg.audio !== 'string' || msg.audio.length === 0 || msg.audio.length > 262_144) return;
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'video:input') {
          if (typeof msg.video !== 'string' || msg.video.length === 0 || msg.video.length > 700_000) return;
          liveSession.sendRealtimeInput({
            video: { data: msg.video, mimeType: 'image/jpeg' },
          });
        } else if (msg.type === 'text:input') {
          if (typeof msg.text !== 'string') return;
          const cleaned = msg.text.trim().slice(0, 800);
          if (!cleaned) return;
          liveSession.sendRealtimeInput({ text: cleaned });
        } else if (msg.type === 'session:stop') {
          closeLiveSession();
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.close(1000, 'Stopped by user');
          }
        }
      } catch (err) {
        console.error('[LiveSession] Client message error:', extractErrorMessage(err));
      }
    });

    clientWs.on('close', () => closeLiveSession());
    clientWs.on('error', () => closeLiveSession());
  });

  // Vite Dev Middleware or Static Production Build
  const distPath = path.resolve(__dirname, 'dist');
  const hasDistBuild = fs.existsSync(path.join(distPath, 'index.html'));
  const isExplicitDev =
    process.env.NODE_ENV === 'development' ||
    process.env.npm_lifecycle_event === 'dev' ||
    (process.env.K_SERVICE?.startsWith('ais-dev-') ?? false);
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (Boolean(process.env.K_SERVICE) && !process.env.K_SERVICE!.startsWith('ais-dev-') && hasDistBuild) ||
    (!isExplicitDev && hasDistBuild);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distPath, {
        index: 'index.html',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(`${path.sep}sw.js`) || filePath.endsWith(`${path.sep}index.html`) || filePath.endsWith(`${path.sep}manifest.webmanifest`)) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.use('/api', (_req: Request, res: Response) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AAYUSH AI platform server listening on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = (signal: string) => {
    console.info(`[Gateway] Received ${signal}; draining HTTP connections cleanly...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start AAYUSH AI server:', err);
  process.exit(1);
});
