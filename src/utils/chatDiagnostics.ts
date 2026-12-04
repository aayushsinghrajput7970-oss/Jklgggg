import type { SupportedTextModel } from '../types/aayush';

export type ModelAvailabilityStatus =
  | 'unchecked'
  | 'available'
  | 'busy'
  | 'rate_limited'
  | 'quota_exhausted'
  | 'error'
  | 'unconfigured';

export type ProviderHealthStatus =
  | 'unconfigured'
  | 'unchecked'
  | 'connected'
  | 'degraded'
  | 'rate_limited'
  | 'quota_exhausted'
  | 'error';

export interface TextModelOption {
  id: SupportedTextModel;
  label: string;
  description?: string;
  status?: ModelAvailabilityStatus;
  lastCheckedAt?: string | null;
  latencyMs?: number | null;
  retryAfterSec?: number | null;
  message?: string | null;
}

export interface ServerQuotaSnapshot {
  dailyLimit: number;
  dailyRemaining: number;
  dailyUsed: number;
  dailyResetAt: string;
  minuteLimit: number;
  minuteRemaining: number;
  minuteResetAt: string;
}

export const FREE_TEXT_MODELS_FALLBACK: TextModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Free)',
    description: 'Balanced reasoning, coding, research & multilingual chat (Free-First)',
    status: 'unchecked',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite (Fast)',
    description: 'Ultra-fast responses for quick Q&A and study drills (Free-First)',
    status: 'unchecked',
  },
];

export const ALLOWED_FREE_MODELS = new Set<SupportedTextModel>([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

export const MAX_CHAT_AUTO_RETRIES = 2;
export const CHAT_RETRY_DELAYS_MS = [1500, 3000];
export const MIN_SEND_INTERVAL_MS = 1500;

export interface ChatApiErrorInfo {
  status?: number;
  code?: string;
  englishMessage: string;
  hindiMessage: string;
  isServiceUnavailable: boolean;
  isRetryable: boolean;
  shouldAutoRetry: boolean;
  retryAfterSec?: number;
  alternativeModel: TextModelOption | null;
}

export function looksLikeJsonOrTechnicalDump(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return true;
  if (trimmed.includes('{"error"') || trimmed.includes('"code":') || trimmed.includes('"status":')) {
    return true;
  }
  return false;
}

export function sanitizeRawErrorText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: string | { message?: string };
        message?: string;
      };
      if (typeof parsed.error === 'string' && !looksLikeJsonOrTechnicalDump(parsed.error)) {
        return parsed.error.trim();
      }
      if (
        parsed.error &&
        typeof parsed.error === 'object' &&
        typeof parsed.error.message === 'string' &&
        !looksLikeJsonOrTechnicalDump(parsed.error.message)
      ) {
        return parsed.error.message.trim();
      }
      if (typeof parsed.message === 'string' && !looksLikeJsonOrTechnicalDump(parsed.message)) {
        return parsed.message.trim();
      }
    } catch {
      return '';
    }
    return '';
  }
  if (looksLikeJsonOrTechnicalDump(trimmed)) {
    return '';
  }
  return trimmed;
}

export function parseRetryAfterSeconds(rawText = '', explicitSec?: unknown): number | undefined {
  if (typeof explicitSec === 'number' && Number.isFinite(explicitSec) && explicitSec > 0) {
    return Math.min(3600, Math.ceil(explicitSec));
  }
  if (typeof explicitSec === 'string' && /^\d+(\.\d+)?$/.test(explicitSec.trim())) {
    const val = Math.ceil(Number(explicitSec.trim()));
    if (val > 0) return Math.min(3600, val);
  }
  const match =
    rawText.match(/retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?/i) ||
    rawText.match(/try\s+again\s+in\s+(\d+(?:\.\d+)?)\s*s/i) ||
    rawText.match(/wait\s+(\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?/i);
  if (match && match[1]) {
    const parsed = Math.ceil(Number(match[1]));
    if (Number.isFinite(parsed) && parsed > 0) return Math.min(3600, parsed);
  }
  return undefined;
}

export function getAlternativeFreeModel(
  currentModel: SupportedTextModel,
  availableModels: TextModelOption[],
  serverSuggestedId?: string
): TextModelOption | null {
  const safePool = availableModels.filter((m) => ALLOWED_FREE_MODELS.has(m.id));
  const pool = safePool.length > 0 ? safePool : FREE_TEXT_MODELS_FALLBACK;

  if (
    serverSuggestedId &&
    serverSuggestedId !== currentModel &&
    ALLOWED_FREE_MODELS.has(serverSuggestedId as SupportedTextModel)
  ) {
    const matched = pool.find((m) => m.id === serverSuggestedId);
    if (matched && matched.status !== 'quota_exhausted') return matched;
  }

  const healthyAlt = pool.find(
    (m) =>
      m.id !== currentModel &&
      m.status !== 'quota_exhausted' &&
      m.status !== 'error' &&
      m.status !== 'unconfigured'
  );
  if (healthyAlt) return healthyAlt;

  return pool.find((m) => m.id !== currentModel && m.status !== 'unconfigured') ?? null;
}

export function formatFriendlyChatError(params: {
  status?: number;
  code?: string;
  rawMessage?: string;
  retryAfterSec?: number;
  currentModel: SupportedTextModel;
  availableModels: TextModelOption[];
  serverAlternativeModel?: string;
}): ChatApiErrorInfo {
  const {
    status,
    code,
    rawMessage = '',
    retryAfterSec: explicitRetryAfterSec,
    currentModel,
    availableModels,
    serverAlternativeModel,
  } = params;

  const lower = `${rawMessage} ${code || ''}`.toLowerCase();
  const parsedRetrySec = parseRetryAfterSeconds(rawMessage, explicitRetryAfterSec);

  const is503 =
    status === 503 ||
    code === 'SERVICE_UNAVAILABLE' ||
    lower.includes('503') ||
    lower.includes('service unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand');

  const alternativeModel = getAlternativeFreeModel(
    currentModel,
    availableModels,
    serverAlternativeModel
  );

  if (is503) {
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      englishMessage:
        'The selected AI model is temporarily busy (503). Please try again in a few seconds or switch to the other free model.',
      hindiMessage:
        'चयनित AI मॉडल अभी अस्थायी रूप से व्यस्त है (503)। कृपया कुछ सेकंड बाद पुनः प्रयास करें या दूसरा फ्री मॉडल चुनें।',
      isServiceUnavailable: true,
      isRetryable: true,
      shouldAutoRetry: true,
      retryAfterSec: parsedRetrySec ?? 3,
      alternativeModel,
    };
  }

  if (code === 'DAILY_FREE_LIMIT') {
    return {
      status: 429,
      code: 'DAILY_FREE_LIMIT',
      englishMessage:
        'Today’s free usage cap for your workspace or session has been reached. It resets automatically tomorrow.',
      hindiMessage:
        'आज के लिए आपकी फ्री उपयोग सीमा पूरी हो गई है। यह सीमा कल स्वतः रीसेट हो जाएगी।',
      isServiceUnavailable: false,
      isRetryable: false,
      shouldAutoRetry: false,
      alternativeModel: null,
    };
  }

  const isRateLimited =
    code === 'RATE_LIMITED' ||
    ((status === 429 || lower.includes('429') || lower.includes('resource_exhausted')) &&
      !lower.includes('exceeded your current quota') &&
      !lower.includes('daily') &&
      !lower.includes('per day') &&
      (lower.includes('rate limit') ||
        lower.includes('too many requests') ||
        lower.includes('try again in') ||
        lower.includes('retry in') ||
        lower.includes('per minute') ||
        lower.includes('rpm') ||
        lower.includes('tpm') ||
        Boolean(parsedRetrySec && parsedRetrySec <= 120)));

  if (isRateLimited) {
    const waitSec = parsedRetrySec ?? 15;
    return {
      status: 429,
      code: 'RATE_LIMITED',
      englishMessage: `Too many rapid requests (Rate Limit). Please wait ${waitSec}s before retrying, or switch to the other free model.`,
      hindiMessage: `बहुत तेज़ या अधिक अनुरोध (Rate Limit)। कृपया ${waitSec} सेकंड प्रतीक्षा करें, या दूसरा फ्री मॉडल चुनें।`,
      isServiceUnavailable: false,
      isRetryable: true,
      shouldAutoRetry: false,
      retryAfterSec: waitSec,
      alternativeModel,
    };
  }

  if (
    status === 429 ||
    code === 'QUOTA_EXCEEDED' ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      englishMessage:
        'Free-tier provider quota for this model is currently exhausted. Try switching to another configured free model or wait for the provider quota to reset.',
      hindiMessage:
        'इस मॉडल का फ्री-टियर प्रोवाइडर कोटा अभी समाप्त हो गया है। कृपया दूसरा फ्री मॉडल चुनें या कोटा रीसेट होने की प्रतीक्षा करें।',
      isServiceUnavailable: false,
      isRetryable: Boolean(parsedRetrySec && parsedRetrySec <= 180),
      shouldAutoRetry: false,
      retryAfterSec: parsedRetrySec,
      alternativeModel,
    };
  }

  if (status === 400 || code === 'BAD_REQUEST' || lower.includes('invalid_argument') || lower.includes('unsupported attachment')) {
    const clean400 = sanitizeRawErrorText(rawMessage);
    return {
      status: 400,
      code: code || 'BAD_REQUEST',
      englishMessage:
        clean400 || 'Invalid request or unsupported attachment (400). Please edit your message or file and try again.',
      hindiMessage:
        'अनुरोध या अटैचमेंट अमान्य है (400)। कृपया संदेश या फ़ाइल जांचकर पुनः प्रयास करें।',
      isServiceUnavailable: false,
      isRetryable: false,
      shouldAutoRetry: false,
      alternativeModel: null,
    };
  }

  if (status === 401 || code === 'UNAUTHORIZED' || lower.includes('unauthenticated')) {
    return {
      status: 401,
      code: code || 'UNAUTHORIZED',
      englishMessage:
        'Authentication with the AI service failed (401). Please verify server API configuration.',
      hindiMessage:
        'AI सेवा के साथ प्रमाणीकरण विफल रहा (401)। कृपया सर्वर API कॉन्फ़िगरेशन जांचें।',
      isServiceUnavailable: false,
      isRetryable: false,
      shouldAutoRetry: false,
      alternativeModel: null,
    };
  }

  if (code === 'ORIGIN_NOT_PERMITTED') {
    return {
      status: 403,
      code: 'ORIGIN_NOT_PERMITTED',
      englishMessage:
        'This request origin was blocked by the server (403). Reload the app page and try again.',
      hindiMessage:
        'सर्वर द्वारा इस पेज का अनुरोध ब्लॉक किया गया (403)। कृपया पेज रीलोड करके पुनः प्रयास करें।',
      isServiceUnavailable: false,
      isRetryable: true,
      shouldAutoRetry: false,
      alternativeModel: null,
    };
  }

  if (status === 403 || code === 'API_KEY_INVALID') {
    return {
      status: 403,
      code: code || 'API_KEY_INVALID',
      englishMessage:
        'AI access was denied by the provider or server configuration (403). Verify GEMINI_API_KEY permissions.',
      hindiMessage:
        'AI सेवा द्वारा अनुमति अस्वीकार की गई (403)। कृपया सर्वर GEMINI_API_KEY जांचें।',
      isServiceUnavailable: false,
      isRetryable: false,
      shouldAutoRetry: false,
      alternativeModel: null,
    };
  }

  if (
    status === 404 ||
    code === 'MODEL_UNAVAILABLE' ||
    (lower.includes('model') && lower.includes('unavailable'))
  ) {
    return {
      status: 404,
      code: 'MODEL_UNAVAILABLE',
      englishMessage:
        'This AI model is currently unavailable (404). Please switch to an alternative free model or retry.',
      hindiMessage:
        'यह AI मॉडल अभी उपलब्ध नहीं है (404)। कृपया दूसरा फ्री मॉडल चुनें या पुनः प्रयास करें।',
      isServiceUnavailable: true,
      isRetryable: true,
      shouldAutoRetry: false,
      alternativeModel,
    };
  }

  if (
    status === 504 ||
    code === 'AI_TIMEOUT' ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return {
      status: 504,
      code: 'AI_TIMEOUT',
      englishMessage:
        'The AI model took too long to respond (504 Timeout). Please retry or switch to the faster free model.',
      hindiMessage:
        'AI मॉडल से उत्तर आने में बहुत समय लगा (504 Timeout)। कृपया पुनः प्रयास करें या तेज़ फ्री मॉडल चुनें।',
      isServiceUnavailable: true,
      isRetryable: true,
      shouldAutoRetry: true,
      alternativeModel,
    };
  }

  if (code === 'EMPTY_RESPONSE' || lower.includes('empty response')) {
    return {
      status: 502,
      code: 'EMPTY_RESPONSE',
      englishMessage:
        'The AI model returned an empty reply. Please retry or switch to the other free model.',
      hindiMessage:
        'AI मॉडल से कोई उत्तर नहीं मिला। कृपया पुनः प्रयास करें या दूसरा फ्री मॉडल चुनें।',
      isServiceUnavailable: false,
      isRetryable: true,
      shouldAutoRetry: false,
      alternativeModel,
    };
  }

  const sanitized = sanitizeRawErrorText(rawMessage);
  const isNetworkOrTransient =
    status === 502 ||
    lower.includes('failed to fetch') ||
    lower.includes('network');

  return {
    status: status || 502,
    code: code || 'CHAT_ERROR',
    englishMessage:
      sanitized && !isNetworkOrTransient
        ? sanitized
        : 'Temporary connection issue with the AI service. Please try again.',
    hindiMessage:
      'AI सेवा से जुड़ने में अस्थायी समस्या आई। कृपया पुनः प्रयास करें।',
    isServiceUnavailable: false,
    isRetryable: isNetworkOrTransient || status === 502 || !status,
    shouldAutoRetry: isNetworkOrTransient || status === 502,
    alternativeModel: isNetworkOrTransient ? alternativeModel : null,
  };
}

export async function parseApiJson<T extends Record<string, unknown>>(
  resp: Response
): Promise<{ data: (T & { error?: string; code?: string; retryAfterSec?: number }) | null; rawText: string }> {
  const rawText = await resp.text().catch(() => '');
  if (!rawText.trim()) return { data: null, rawText: '' };
  try {
    return {
      data: JSON.parse(rawText) as T & { error?: string; code?: string; retryAfterSec?: number },
      rawText,
    };
  } catch {
    return { data: null, rawText };
  }
}

export function formatStudioFriendlyError(
  err: unknown,
  status?: number,
  code?: string
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const info = formatFriendlyChatError({
    status,
    code,
    rawMessage: raw,
    currentModel: 'gemini-4-hydrogen',
    availableModels: FREE_TEXT_MODELS_FALLBACK,
  });
  if (
    info.isServiceUnavailable ||
    info.code === 'RATE_LIMITED' ||
    info.code === 'QUOTA_EXCEEDED' ||
    info.code === 'DAILY_FREE_LIMIT'
  ) {
    return `${info.englishMessage} / ${info.hindiMessage}`;
  }
  const clean = sanitizeRawErrorText(raw);
  if (clean) return clean;
  return `${info.englishMessage} / ${info.hindiMessage}`;
}
