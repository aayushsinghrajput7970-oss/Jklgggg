import {
  BackdropTheme,
  CAMERA_PRESETS,
  DEFAULT_SCENE_FX,
  MotionEffect,
  SceneTransition,
  VideoAspectRatio,
  VideoScene,
} from './localVideoEngine';
import type { CharacterProfile } from './videoProjectStorage';

export type VideoAiTaskType =
  | 'storyboard'
  | 'enhance-prompt'
  | 'auto-split'
  | 'keyframe-image'
  | 'translate-dub';

export type VideoAiTaskStatus =
  | 'waiting_reset'
  | 'ready'
  | 'running'
  | 'completed'
  | 'failed';

export interface VideoAiQueuedTask {
  id: string;
  type: VideoAiTaskType;
  label: string;
  targetSceneId?: string;
  payload: Record<string, unknown>;
  status: VideoAiTaskStatus;
  createdAt: string;
  resetAtIso?: string;
  errorReason?: string;
  resultSummary?: string;
  resultData?: Record<string, unknown>;
}

export interface VideoProviderPrefs {
  hfModel:
    | 'black-forest-labs/FLUX.1-schnell'
    | 'stabilityai/stable-diffusion-xl-base-1.0';
  bypassCache: boolean;
}

const QUEUE_STORAGE_KEY = 'aayush_flow_video_ai_queue_v1';
const PREFS_STORAGE_KEY = 'aayush_flow_video_provider_prefs_v1';
export const VIDEO_AI_QUEUE_EVENT = 'aayush-video-ai-queue-updated';

const DEFAULT_PREFS: VideoProviderPrefs = {
  hfModel: 'black-forest-labs/FLUX.1-schnell',
  bypassCache: false,
};

function notifyQueueUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(VIDEO_AI_QUEUE_EVENT));
  }
}

export function loadVideoProviderPrefs(): VideoProviderPrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<VideoProviderPrefs>;
    return {
      hfModel:
        parsed.hfModel === 'stabilityai/stable-diffusion-xl-base-1.0'
          ? 'stabilityai/stable-diffusion-xl-base-1.0'
          : 'black-forest-labs/FLUX.1-schnell',
      bypassCache: Boolean(parsed.bypassCache),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveVideoProviderPrefs(prefs: VideoProviderPrefs): VideoProviderPrefs {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota failures
  }
  return prefs;
}

export function loadVideoAiQueue(): VideoAiQueuedTask[] {
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VideoAiQueuedTask[]) : [];
  } catch {
    return [];
  }
}

export function saveVideoAiQueue(items: VideoAiQueuedTask[]): VideoAiQueuedTask[] {
  const capped = items.slice(0, 40);
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(capped));
  } catch {
    // Ignore storage overflow
  }
  notifyQueueUpdated();
  return capped;
}

export function enqueueVideoAiTask(input: {
  type: VideoAiTaskType;
  label: string;
  targetSceneId?: string;
  payload: Record<string, unknown>;
  resetAtIso?: string;
  errorReason?: string;
}): VideoAiQueuedTask {
  const existing = loadVideoAiQueue();
  const isDue = !input.resetAtIso || Date.parse(input.resetAtIso) <= Date.now();
  const task: VideoAiQueuedTask = {
    id: `aiq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    type: input.type,
    label: input.label.slice(0, 120),
    targetSceneId: input.targetSceneId,
    payload: input.payload,
    status: isDue ? 'ready' : 'waiting_reset',
    createdAt: new Date().toISOString(),
    resetAtIso: input.resetAtIso,
    errorReason: input.errorReason,
  };
  saveVideoAiQueue([task, ...existing]);
  return task;
}

export function updateVideoAiTask(
  id: string,
  patch: Partial<VideoAiQueuedTask>
): VideoAiQueuedTask[] {
  const next = loadVideoAiQueue().map((item) =>
    item.id === id ? { ...item, ...patch } : item
  );
  return saveVideoAiQueue(next);
}

export function removeVideoAiTask(id: string): VideoAiQueuedTask[] {
  const next = loadVideoAiQueue().filter((item) => item.id !== id);
  return saveVideoAiQueue(next);
}

export function clearCompletedVideoAiTasks(): VideoAiQueuedTask[] {
  const next = loadVideoAiQueue().filter((item) => item.status !== 'completed');
  return saveVideoAiQueue(next);
}

export function isQueueTaskDue(task: VideoAiQueuedTask, nowMs = Date.now()): boolean {
  if (task.status === 'completed' || task.status === 'running') return false;
  if (!task.resetAtIso) return true;
  const parsed = Date.parse(task.resetAtIso);
  if (Number.isNaN(parsed)) return true;
  return nowMs >= parsed;
}

export function formatExactResetTime(
  resetAtIso?: string,
  retryAfterSec?: number
): {
  exactTimeLabel: string;
  countdownLabel: string;
  resolvedIso: string | null;
  isDue: boolean;
} {
  let targetMs: number | null = null;
  if (resetAtIso) {
    const parsed = Date.parse(resetAtIso);
    if (!Number.isNaN(parsed)) targetMs = parsed;
  }
  if (targetMs === null && typeof retryAfterSec === 'number' && retryAfterSec > 0) {
    targetMs = Date.now() + retryAfterSec * 1000;
  }
  if (targetMs === null) {
    return {
      exactTimeLabel: 'Unknown (check server quota status)',
      countdownLabel: 'Check quota',
      resolvedIso: null,
      isDue: false,
    };
  }

  const diffMs = targetMs - Date.now();
  const resolvedIso = new Date(targetMs).toISOString();
  const exactTimeLabel = new Date(targetMs).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  if (diffMs <= 0) {
    return {
      exactTimeLabel,
      countdownLabel: 'Reset reached — Ready',
      resolvedIso,
      isDue: true,
    };
  }

  const totalSec = Math.ceil(diffMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const countdownLabel =
    hours > 0
      ? `${hours}h ${mins}m ${secs}s`
      : mins > 0
        ? `${mins}m ${secs}s`
        : `${secs}s`;

  return {
    exactTimeLabel,
    countdownLabel,
    resolvedIso,
    isDue: false,
  };
}

export interface QuotaFailureDetails {
  isQuotaOrRateLimit: boolean;
  code?: string;
  resetAtIso?: string;
  retryAfterSec?: number;
}

export function extractQuotaFailureDetails(
  status: number,
  data: Record<string, unknown> | null | undefined
): QuotaFailureDetails {
  const code = typeof data?.code === 'string' ? data.code : undefined;
  const isQuotaOrRateLimit =
    status === 429 ||
    code === 'DAILY_FREE_LIMIT' ||
    code === 'QUOTA_EXCEEDED' ||
    code === 'RATE_LIMITED';

  if (!isQuotaOrRateLimit) {
    return { isQuotaOrRateLimit: false, code };
  }

  const retryAfterSec =
    typeof data?.retryAfterSec === 'number' && data.retryAfterSec > 0
      ? data.retryAfterSec
      : undefined;

  const quotaObj =
    data?.quota && typeof data.quota === 'object'
      ? (data.quota as Record<string, unknown>)
      : null;

  let resetAtIso: string | undefined;
  if (code === 'DAILY_FREE_LIMIT' && typeof quotaObj?.dailyResetAt === 'string') {
    resetAtIso = quotaObj.dailyResetAt;
  } else if (typeof quotaObj?.minuteResetAt === 'string' && code === 'RATE_LIMITED') {
    resetAtIso = quotaObj.minuteResetAt;
  } else if (typeof data?.resetAt === 'string') {
    resetAtIso = data.resetAt;
  } else if (typeof quotaObj?.dailyResetAt === 'string') {
    resetAtIso = quotaObj.dailyResetAt;
  } else if (retryAfterSec) {
    resetAtIso = new Date(Date.now() + retryAfterSec * 1000).toISOString();
  }

  return {
    isQuotaOrRateLimit: true,
    code,
    resetAtIso,
    retryAfterSec,
  };
}

const BACKDROPS: BackdropTheme[] = [
  'violet',
  'indigo',
  'sunset',
  'emerald',
  'crimson',
  'noir',
];

const MOTIONS: MotionEffect[] = [
  'dolly-in',
  'tracking-left',
  'ken-burns',
  'tilt-up',
  'zoom-out',
  'pan-right',
];

const TRANSITIONS: SceneTransition[] = [
  'fade',
  'slide-left',
  'zoom-dissolve',
  'slide-up',
  'wipe-right',
];

/**
 * 100% Free Offline Script / Idea -> Multi-Scene Timeline Splitter.
 * Runs locally inside the browser with zero AI API calls.
 */
export function splitTextIntoLocalScenes(params: {
  text: string;
  targetSceneCount?: number;
  aspectRatio?: VideoAspectRatio;
  characters?: CharacterProfile[];
}): VideoScene[] {
  const { text, targetSceneCount = 4, aspectRatio = '9:16', characters = [] } = params;
  const cleaned = text.trim();
  if (!cleaned) return [];

  // Split by newlines/bullets first; if single block, split by sentence boundaries
  let chunks = cleaned
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)]|scene\s*\d+\s*[:.-]?)\s*/i, '').trim())
    .filter(Boolean);

  if (chunks.length === 1) {
    const sentences = chunks[0]
      .split(/(?<=[.!?।])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length > 1) {
      chunks = sentences;
    }
  }

  // If still 1 long paragraph, slice proportionally into targetSceneCount chunks
  if (chunks.length === 1 && chunks[0].split(/\s+/).length > 8) {
    const words = chunks[0].split(/\s+/);
    const count = Math.max(2, Math.min(8, targetSceneCount));
    const perChunk = Math.max(3, Math.ceil(words.length / count));
    chunks = [];
    for (let i = 0; i < words.length; i += perChunk) {
      chunks.push(words.slice(i, i + perChunk).join(' '));
    }
  }

  const limitedChunks = chunks.slice(0, 12);
  const hasDevanagari = /[\u0900-\u097F]/.test(cleaned);
  const charTokens = characters
    .slice(0, 2)
    .map((c) => `${c.name} (${c.consistencyToken}: ${c.description})`)
    .join(', ');

  return limitedChunks.map((segment, idx) => {
    const words = segment.split(/\s+/);
    const shortTitle =
      words.slice(0, 4).join(' ').slice(0, 38) || `Scene ${idx + 1}`;
    const wordDuration = Math.min(6, Math.max(2, Math.round((words.length / 3.2) * 2) / 2));
    const preset = CAMERA_PRESETS[idx % CAMERA_PRESETS.length];
    const hasLatin = /[A-Za-z]/.test(segment);
    const captionLang: 'en' | 'hi' | 'bilingual' =
      hasDevanagari && hasLatin ? 'bilingual' : hasDevanagari ? 'hi' : 'en';

    return {
      id: `sc-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      title: shortTitle,
      subtitle: segment.slice(0, 220),
      captionLang,
      durationSec: wordDuration,
      motion: preset?.motion || MOTIONS[idx % MOTIONS.length],
      transition: idx === 0 ? 'fade' : TRANSITIONS[idx % TRANSITIONS.length],
      backdrop: BACKDROPS[idx % BACKDROPS.length],
      captionPosition: 'bottom',
      accentColor: idx % 2 === 0 ? '#8B5CF6' : '#10B981',
      cameraIntensity: preset?.cameraIntensity ?? 1.0,
      playbackSpeed: 1,
      cameraDirection: `${preset?.label || 'Cinematic framing'} for ${aspectRatio} shot`,
      imagePrompt: [
        `Cinematic ${aspectRatio} still frame illustrating: ${segment}`,
        charTokens ? `Featuring ${charTokens}` : '',
        'photorealistic, 35mm film lighting, rich contrast',
      ]
        .filter(Boolean)
        .join('. '),
      description: segment,
      characterIds: characters.length > 0 ? [characters[0].id] : undefined,
      imageUrl: characters[0]?.referenceImageUrl,
      imageName: characters[0]?.referenceImageName,
      fx: { ...DEFAULT_SCENE_FX, filterPreset: 'cinematic' },
    };
  });
}
