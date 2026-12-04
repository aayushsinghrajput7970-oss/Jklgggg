import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  Download,
  RefreshCw,
  Ban,
  Layers,
} from 'lucide-react';
import { auth } from '../firebase/firebaseClient';
import { MarkdownRenderer } from './MarkdownRenderer';
import { apiUrl } from '../utils/apiConfig';
import type { MediaJobRecord, QueueLaneStats } from '../types/aayush';

interface MediaJobQueuePanelProps {
  lane: 'image' | 'video' | 'audio';
  title: string;
  refreshSignal?: number;
}

export const MediaJobQueuePanel: React.FC<MediaJobQueuePanelProps> = ({
  lane,
  title,
  refreshSignal = 0,
}) => {
  const [jobs, setJobs] = useState<MediaJobRecord[]>([]);
  const [laneStat, setLaneStat] = useState<QueueLaneStats | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchJobs = useCallback(async () => {
    try {
      setLoading(true);
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => undefined) : undefined;
      const resp = await fetch(apiUrl(`/api/ai/jobs?lane=${encodeURIComponent(lane)}`), {
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
      });
      if (!resp.ok) return;
      const data = (await resp.json().catch(() => null)) as {
        jobs?: MediaJobRecord[];
        queues?: QueueLaneStats[];
      } | null;
      if (Array.isArray(data?.jobs)) setJobs(data.jobs);
      if (Array.isArray(data?.queues)) {
        setLaneStat(data.queues.find((q) => q.lane === lane) || null);
      }
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }, [lane]);

  useEffect(() => {
    void fetchJobs();
  }, [fetchJobs, refreshSignal]);

  const hasActiveJobs = jobs.some((j) => j.status === 'queued' || j.status === 'processing');

  useEffect(() => {
    if (!hasActiveJobs) return;
    const id = setInterval(() => {
      void fetchJobs();
    }, 2000);
    return () => clearInterval(id);
  }, [hasActiveJobs, fetchJobs]);

  const handleCancel = async (jobId: string) => {
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => undefined) : undefined;
      await fetch(apiUrl(`/api/ai/jobs/${encodeURIComponent(jobId)}/cancel`), {
        method: 'POST',
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : undefined,
      });
      await fetchJobs();
    } catch {
      // Ignore cancel error
    }
  };

  const downloadTextResult = (text: string, fileName: string) => {
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-violet-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
          {laneStat && (
            <span className="px-2 py-0.5 rounded-md bg-violet-600/10 text-violet-700 dark:text-violet-300 text-[11px] font-mono tabular-nums">
              {laneStat.active}/{laneStat.maxConcurrency} running · {laneStat.queued} queued
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void fetchJobs()}
          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {jobs.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          No queued jobs yet in this lane. Queue a task to track live progress, cancel runs, and download outputs here.
        </p>
      ) : (
        <div className="space-y-3">
          {jobs.slice(0, 8).map((job) => (
            <div
              key={job.id}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                    {job.status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : job.status === 'failed' || job.status === 'cancelled' ? (
                      <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    ) : job.status === 'processing' ? (
                      <Loader2 className="w-4 h-4 text-violet-500 animate-spin shrink-0" />
                    ) : (
                      <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                    <span className="truncate">{job.promptPreview}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono text-slate-500 flex flex-wrap gap-2">
                    <span>{job.provider}</span>
                    <span>·</span>
                    <span>{job.model}</span>
                    <span>·</span>
                    <span className="uppercase">{job.status}</span>
                    {job.latencyMs ? <span>· {(job.latencyMs / 1000).toFixed(1)}s</span> : null}
                    {job.estimatedCostUsd > 0 && <span>· ~${job.estimatedCostUsd.toFixed(2)}</span>}
                  </div>
                </div>

                {(job.status === 'queued' || job.status === 'processing') && (
                  <button
                    type="button"
                    onClick={() => void handleCancel(job.id)}
                    className="px-2.5 py-1 rounded-lg border border-rose-500/30 text-rose-500 text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Ban className="w-3 h-3" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>

              {(job.status === 'queued' || job.status === 'processing') && (
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-violet-600 transition-all duration-300"
                    style={{ width: `${job.progressPct}%` }}
                  />
                </div>
              )}

              {job.status === 'failed' && job.error && (
                <p className="text-xs text-rose-600 dark:text-rose-300">{job.error.message}</p>
              )}

              {job.status === 'completed' && job.result && (
                <div className="space-y-2 pt-1">
                  {job.result.dataUrl && job.result.mimeType?.startsWith('image/') && (
                    <div className="space-y-2">
                      <img
                        src={job.result.dataUrl}
                        alt={job.promptPreview}
                        className="max-h-60 rounded-lg border border-slate-200 dark:border-white/10 object-contain"
                      />
                      <a
                        href={job.result.dataUrl}
                        download={job.result.fileName || `aayush-image-${job.id}.png`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Image</span>
                      </a>
                    </div>
                  )}

                  {job.result.dataUrl && job.result.mimeType?.startsWith('audio/') && (
                    <div className="flex flex-wrap items-center gap-3">
                      <audio controls src={job.result.dataUrl} className="flex-1 min-w-[200px]" />
                      <a
                        href={job.result.dataUrl}
                        download={job.result.fileName || `aayush-audio-${job.id}.wav`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Audio</span>
                      </a>
                    </div>
                  )}

                  {job.result.dataUrl && job.result.mimeType?.startsWith('video/') && (
                    <div className="space-y-2">
                      <video controls src={job.result.dataUrl} className="w-full max-h-64 rounded-lg bg-black" />
                      <a
                        href={job.result.dataUrl}
                        download={job.result.fileName || `aayush-video-${job.id}.mp4`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Video</span>
                      </a>
                    </div>
                  )}

                  {job.result.text && (
                    <div className="space-y-2">
                      <div className="max-h-48 overflow-y-auto p-3 rounded-lg bg-white dark:bg-[#0E0C16] border border-slate-200 dark:border-white/10 text-xs">
                        <MarkdownRenderer content={job.result.text} />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextResult(job.result!.text!, job.result?.fileName || `aayush-output-${job.id}.md`)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Output</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
