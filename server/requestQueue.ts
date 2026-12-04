import crypto from 'node:crypto';
import { gatewayPolicy, recordQueueRejected } from './gatewayPolicy.ts';

export type QueueLane = 'chat' | 'voice' | 'image' | 'video' | 'audio';

export class QueueOverloadError extends Error {
  status = 429;
  code = 'QUEUE_FULL';
  retryAfterSec: number;

  constructor(lane: QueueLane, retryAfterSec = 4) {
    super(`High traffic on ${lane} queue — please retry in ${retryAfterSec}s.`);
    this.retryAfterSec = retryAfterSec;
  }
}

interface Waiter {
  resolve: (info: { waitedMs: number; queuePosition: number }) => void;
  reject: (err: Error) => void;
  enqueuedAt: number;
  positionAtEnqueue: number;
  timer: NodeJS.Timeout;
}

interface LaneRuntime {
  active: number;
  waiters: Waiter[];
  completedTotal: number;
  totalWaitMs: number;
}

const LANE_MAX_QUEUE: Record<QueueLane, number> = {
  chat: 40,
  voice: 20,
  image: 24,
  video: 16,
  audio: 24,
};

const LANE_WAIT_TIMEOUT_MS: Record<QueueLane, number> = {
  chat: 20_000,
  voice: 15_000,
  image: 25_000,
  video: 30_000,
  audio: 20_000,
};

const lanes: Record<QueueLane, LaneRuntime> = {
  chat: { active: 0, waiters: [], completedTotal: 0, totalWaitMs: 0 },
  voice: { active: 0, waiters: [], completedTotal: 0, totalWaitMs: 0 },
  image: { active: 0, waiters: [], completedTotal: 0, totalWaitMs: 0 },
  video: { active: 0, waiters: [], completedTotal: 0, totalWaitMs: 0 },
  audio: { active: 0, waiters: [], completedTotal: 0, totalWaitMs: 0 },
};

function getConcurrencyCap(lane: QueueLane): number {
  return gatewayPolicy.laneConcurrency[lane] ?? 8;
}

export async function runWithQueue<T>(
  lane: QueueLane,
  fn: (queueMeta: { waitedMs: number; queuePosition: number }) => Promise<T>
): Promise<{ result: T; waitedMs: number; queuePosition: number }> {
  const runtime = lanes[lane];
  const cap = getConcurrencyCap(lane);

  let queueMeta = { waitedMs: 0, queuePosition: 0 };

  if (runtime.active >= cap) {
    const maxDepth = LANE_MAX_QUEUE[lane];
    if (runtime.waiters.length >= maxDepth) {
      recordQueueRejected();
      throw new QueueOverloadError(lane, 5);
    }

    const pos = runtime.waiters.length + 1;
    queueMeta = await new Promise<{ waitedMs: number; queuePosition: number }>((resolve, reject) => {
      const enqueuedAt = Date.now();
      const timer = setTimeout(() => {
        const idx = runtime.waiters.findIndex((w) => w.resolve === resolve);
        if (idx >= 0) runtime.waiters.splice(idx, 1);
        recordQueueRejected();
        reject(new QueueOverloadError(lane, 6));
      }, LANE_WAIT_TIMEOUT_MS[lane]);

      runtime.waiters.push({
        resolve,
        reject,
        enqueuedAt,
        positionAtEnqueue: pos,
        timer,
      });
    });
  }

  runtime.active += 1;
  runtime.totalWaitMs += queueMeta.waitedMs;

  try {
    const result = await fn(queueMeta);
    runtime.completedTotal += 1;
    return { result, ...queueMeta };
  } finally {
    runtime.active = Math.max(0, runtime.active - 1);
    while (runtime.active < getConcurrencyCap(lane) && runtime.waiters.length > 0) {
      const nextWaiter = runtime.waiters.shift();
      if (nextWaiter) {
        clearTimeout(nextWaiter.timer);
        nextWaiter.resolve({
          waitedMs: Date.now() - nextWaiter.enqueuedAt,
          queuePosition: nextWaiter.positionAtEnqueue,
        });
        break;
      }
    }
  }
}

export function getQueueStatsSnapshot() {
  return (Object.keys(lanes) as QueueLane[]).map((lane) => {
    const r = lanes[lane];
    return {
      lane,
      active: r.active,
      maxConcurrency: getConcurrencyCap(lane),
      queued: r.waiters.length,
      maxQueueDepth: LANE_MAX_QUEUE[lane],
      completedTotal: r.completedTotal,
      avgWaitMs: r.completedTotal > 0 ? Math.round(r.totalWaitMs / r.completedTotal) : 0,
    };
  });
}

// ---------------------------------------------------------------------------
// Async Media Generation Job Queue (Image, Video, Audio Jobs)
// ---------------------------------------------------------------------------
export type MediaJobType =
  | 'image-generate'
  | 'image-edit'
  | 'video-text-to-video'
  | 'video-image-to-video'
  | 'video-storyboard'
  | 'audio-tts'
  | 'audio-music';

export type MediaJobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';

export interface MediaJobRecord {
  id: string;
  ownerKey: string;
  type: MediaJobType;
  lane: QueueLane;
  provider: string;
  model: string;
  promptPreview: string;
  status: MediaJobStatus;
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

class MediaJobQueueStore {
  private readonly jobs = new Map<string, MediaJobRecord>();
  private readonly maxJobs = 120;

  createJob(input: {
    ownerKey: string;
    type: MediaJobType;
    lane: QueueLane;
    provider: string;
    model: string;
    promptPreview: string;
    estimatedCostUsd: number;
  }): MediaJobRecord {
    if (this.jobs.size >= this.maxJobs) {
      const oldestKey = this.jobs.keys().next().value;
      if (oldestKey) this.jobs.delete(oldestKey);
    }
    const now = new Date().toISOString();
    const job: MediaJobRecord = {
      id: `job_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      ownerKey: input.ownerKey,
      type: input.type,
      lane: input.lane,
      provider: input.provider,
      model: input.model,
      promptPreview: input.promptPreview.slice(0, 140),
      status: 'queued',
      progressPct: 10,
      createdAt: now,
      updatedAt: now,
      estimatedCostUsd: input.estimatedCostUsd,
    };
    this.jobs.set(job.id, job);
    return job;
  }

  enqueueAndRun(
    job: MediaJobRecord,
    runner: (job: MediaJobRecord) => Promise<MediaJobRecord['result']>,
    mapError?: (err: unknown) => { code: string; message: string }
  ): void {
    const started = Date.now();
    void runWithQueue(job.lane, async () => {
      if (job.status === 'cancelled') return;
      job.status = 'processing';
      job.progressPct = 45;
      job.updatedAt = new Date().toISOString();

      const result = await runner(job);
      if ((job.status as MediaJobStatus) === 'cancelled') return;
      job.status = 'completed';
      job.progressPct = 100;
      job.result = result;
      job.latencyMs = Date.now() - started;
      job.completedAt = new Date().toISOString();
      job.updatedAt = job.completedAt;
    }).catch((err: unknown) => {
      if ((job.status as MediaJobStatus) === 'cancelled') return;
      job.status = 'failed';
      job.progressPct = 100;
      job.latencyMs = Date.now() - started;
      job.updatedAt = new Date().toISOString();
      if (mapError) {
        job.error = mapError(err);
        return;
      }
      const obj = (err && typeof err === 'object' ? err : {}) as { code?: string; message?: string };
      const rawMsg = obj.message || (err instanceof Error ? err.message : 'Job execution failed.');
      job.error = {
        code: obj.code || 'JOB_FAILED',
        message: rawMsg.trim().startsWith('{')
          ? 'The AI model is temporarily busy or unavailable. Please retry in a few seconds.'
          : rawMsg,
      };
    });
  }

  getJob(id: string): MediaJobRecord | undefined {
    return this.jobs.get(id);
  }

  listJobsForOwner(ownerKey: string, includeAll = false, laneFilter?: QueueLane): MediaJobRecord[] {
    const list = Array.from(this.jobs.values()).filter((j) => {
      if (!includeAll && j.ownerKey !== ownerKey) return false;
      if (laneFilter && j.lane !== laneFilter) return false;
      return true;
    });
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return list.slice(0, 40).map((j) => ({ ...j }));
  }

  cancelJob(id: string, ownerKey: string, isAdmin = false): boolean {
    const job = this.jobs.get(id);
    if (!job) return false;
    if (!isAdmin && job.ownerKey !== ownerKey) return false;
    if (job.status === 'completed' || job.status === 'failed') return false;
    job.status = 'cancelled';
    job.updatedAt = new Date().toISOString();
    return true;
  }

  getSummary() {
    const all = Array.from(this.jobs.values());
    return {
      total: all.length,
      queued: all.filter((j) => j.status === 'queued').length,
      processing: all.filter((j) => j.status === 'processing').length,
      completed: all.filter((j) => j.status === 'completed').length,
      failed: all.filter((j) => j.status === 'failed').length,
    };
  }
}

export const mediaJobStore = new MediaJobQueueStore();
