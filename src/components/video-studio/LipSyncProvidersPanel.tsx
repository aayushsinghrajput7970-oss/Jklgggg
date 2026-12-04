import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  ImagePlus,
  Info,
  Layers,
  Loader2,
  Lock,
  Mic,
  RefreshCw,
  Sparkles,
  Upload,
  Video,
  Clock,
  Server,
  Trash2,
  Play,
  Database,
  BookOpen,
} from 'lucide-react';
import { auth } from '../../firebase/firebaseClient';
import { useApp } from '../../context/AppContext';
import { MediaJobQueuePanel } from '../MediaJobQueuePanel';
import { formatStudioFriendlyError, parseApiJson } from '../../utils/chatDiagnostics';
import { apiUrl } from '../../utils/apiConfig';
import type { VideoScene } from '../../utils/localVideoEngine';
import {
  clearCompletedVideoAiTasks,
  enqueueVideoAiTask,
  extractQuotaFailureDetails,
  formatExactResetTime,
  isQueueTaskDue,
  loadVideoAiQueue,
  loadVideoProviderPrefs,
  removeVideoAiTask,
  saveVideoProviderPrefs,
  updateVideoAiTask,
  VIDEO_AI_QUEUE_EVENT,
  VideoAiQueuedTask,
  VideoProviderPrefs,
} from '../../utils/videoAiQueue';

interface ProviderCapabilityItem {
  id: string;
  name: string;
  category: 'local' | 'free_api' | 'paid_gated';
  available: boolean;
  requiresExternalApi: boolean;
  paidRequired: boolean;
  models?: string[];
  envVar?: string;
  ownerApproved?: boolean;
  serverPaidEnabled?: boolean;
  estimatedCostUsd?: number;
  capabilities?: string[];
  note?: string;
}

interface CacheStatsSnapshot {
  enabled: boolean;
  ttlSec: number;
  activeEntries: number;
  hits: number;
  misses: number;
  hitRatePct: number;
}

interface VideoCapabilitiesResponse {
  serverPaidEnvEnabled: boolean;
  ownerVideoApproved: boolean;
  hfModels?: string[];
  cache?: CacheStatsSnapshot;
  hfProbe?: { status?: string; detail?: string; configured?: boolean; valid?: boolean };
  lipsyncProbe?: { connected?: boolean; status?: string; message?: string; httpStatus?: number };
  quota?: {
    dailyUsed?: number;
    dailyLimit?: number;
    dailyRemaining?: number;
    dailyResetAt?: string;
    minuteRemaining?: number;
    minuteLimit?: number;
    minuteResetAt?: string;
  };
  providers: ProviderCapabilityItem[];
  [key: string]: unknown;
}

interface LipSyncProvidersPanelProps {
  scenes: VideoScene[];
  activeScene: VideoScene | null;
  activeSceneIndex: number;
  onAttachKeyframeToActiveScene: (dataUrl: string, target: 'start' | 'end', name: string) => void;
  onAttachMediaAsset?: (kind: 'image' | 'video' | 'audio', url: string, name: string, mimeType: string) => void;
  onApplyTranslatedScenes?: (
    translated: Array<{ index: number; title: string; subtitle: string; audioDataUrl?: string; langLabel: string }>
  ) => void;
  onApplyQueuedScenes?: (rawScenes: Array<Record<string, unknown>>, summaryTitle?: string) => void;
  onApplyQueuedEnhancedPrompt?: (targetSceneId: string | undefined, enhancedPrompt: string) => void;
}

function readFileAsBase64(file: File): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      resolve({
        dataUrl,
        base64,
        mimeType: file.type || 'application/octet-stream',
      });
    };
    reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export const LipSyncProvidersPanel: React.FC<LipSyncProvidersPanelProps> = ({
  scenes,
  activeScene,
  activeSceneIndex,
  onAttachKeyframeToActiveScene,
  onAttachMediaAsset,
  onApplyTranslatedScenes,
  onApplyQueuedScenes,
  onApplyQueuedEnhancedPrompt,
}) => {
  const { paidGates, refreshGatewayStatus, canMakeFreeAiCall, trackUsage, serverQuota } = useApp();

  // Provider Capabilities, Connection Prefs, Cache Stats & Live Probe State
  const [capabilities, setCapabilities] = useState<VideoCapabilitiesResponse | null>(null);
  const [capLoading, setCapLoading] = useState(false);
  const [capError, setCapError] = useState<string | null>(null);
  const [probeSummary, setProbeSummary] = useState<string | null>(null);
  const [providerPrefs, setProviderPrefs] = useState<VideoProviderPrefs>(() => loadVideoProviderPrefs());
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  // Deferred AI Reset Queue State
  const [aiQueue, setAiQueue] = useState<VideoAiQueuedTask[]>(() => loadVideoAiQueue());
  const [queueExecBusyId, setQueueExecBusyId] = useState<string | null>(null);
  const [queueExecNotice, setQueueExecNotice] = useState<string | null>(null);
  const [, setClockTick] = useState(0);

  // AI Translation & Dubbing State
  const [targetDubLang, setTargetDubLang] = useState('Hindi (हिन्दी)');
  const [includeTtsDub, setIncludeTtsDub] = useState(false);
  const [dubBusy, setDubBusy] = useState(false);
  const [dubCachedHit, setDubCachedHit] = useState(false);
  const [dubQuotaReset, setDubQuotaReset] = useState<{ resetAtIso?: string; retryAfterSec?: number } | null>(null);
  const [dubError, setDubError] = useState<string | null>(null);
  const [dubResult, setDubResult] = useState<
    Array<{ index: number; title: string; subtitle: string; audioDataUrl?: string }>
  >([]);

  // Lip Sync Health Status
  const [lipHealthMsg, setLipHealthMsg] = useState<string>('Checking connection…');
  const [lipHealthConnected, setLipHealthConnected] = useState(false);

  // Free AI Keyframe Stills (M1: Start/End Frame via HF FLUX.1 Schnell / SDXL)
  const [keyframePrompt, setKeyframePrompt] = useState('');
  const [keyframeTarget, setKeyframeTarget] = useState<'start' | 'end'>('start');
  const [keyframeBusy, setKeyframeBusy] = useState(false);
  const [keyframeCachedHit, setKeyframeCachedHit] = useState(false);
  const [keyframeQuotaReset, setKeyframeQuotaReset] = useState<{ resetAtIso?: string; retryAfterSec?: number } | null>(null);
  const [keyframePreviewUrl, setKeyframePreviewUrl] = useState<string | null>(null);
  const [keyframeError, setKeyframeError] = useState<string | null>(null);
  const [keyframeNotice, setKeyframeNotice] = useState<string | null>(null);

  // Lip Sync State (M6)
  const [lipSourceDataUrl, setLipSourceDataUrl] = useState<string | null>(null);
  const [lipSourceBase64, setLipSourceBase64] = useState<string | null>(null);
  const [lipSourceMime, setLipSourceMime] = useState('image/jpeg');
  const [lipSourceName, setLipSourceName] = useState('');
  const [lipAudioDataUrl, setLipAudioDataUrl] = useState<string | null>(null);
  const [lipAudioBase64, setLipAudioBase64] = useState<string | null>(null);
  const [lipAudioMime, setLipAudioMime] = useState('audio/wav');
  const [lipAudioName, setLipAudioName] = useState('');
  const [lipBusy, setLipBusy] = useState(false);
  const [lipResultUrl, setLipResultUrl] = useState<string | null>(null);
  const [lipError, setLipError] = useState<string | null>(null);
  const [lipLimitations, setLipLimitations] = useState<string[]>([]);

  // Paid-Gated Cloud Video State (Strictly Locked unless Owner Approved + Env Enabled)
  const [videoJobKind, setVideoJobKind] = useState<'text-to-video' | 'image-to-video'>('text-to-video');
  const [genPrompt, setGenPrompt] = useState('');
  const [genAspectRatio, setGenAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [genDuration, setGenDuration] = useState<'5s' | '8s' | '12s'>('8s');
  const [genResolution, setGenResolution] = useState<'720p' | '1080p'>('720p');
  const [refImageBase64, setRefImageBase64] = useState<string | null>(null);
  const [refMime, setRefMime] = useState('image/jpeg');
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [queueRefresh, setQueueRefresh] = useState(0);

  const lipSourceInputRef = useRef<HTMLInputElement | null>(null);
  const lipAudioInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const syncQueue = () => setAiQueue(loadVideoAiQueue());
    window.addEventListener(VIDEO_AI_QUEUE_EVENT, syncQueue);
    const ticker = window.setInterval(() => setClockTick((n) => n + 1), 1000);
    return () => {
      window.removeEventListener(VIDEO_AI_QUEUE_EVENT, syncQueue);
      window.clearInterval(ticker);
    };
  }, []);

  const updateProviderPref = (patch: Partial<VideoProviderPrefs>) => {
    setProviderPrefs((prev) => saveVideoProviderPrefs({ ...prev, ...patch }));
  };

  const fetchLipSyncHealth = useCallback(async () => {
    try {
      const resp = await fetch(apiUrl('/api/ai/video/lipsync/health'));
      const { data } = await parseApiJson<{ connected?: boolean; message?: string }>(resp);
      setLipHealthConnected(Boolean(data?.connected));
      setLipHealthMsg(data?.message || 'External server not connected');
    } catch {
      setLipHealthConnected(false);
      setLipHealthMsg('External server not connected');
    }
  }, []);

  const fetchCapabilities = useCallback(async (probe = false) => {
    setCapLoading(true);
    setCapError(null);
    if (probe) setProbeSummary(null);
    try {
      const endpoint = probe ? '/api/ai/video/providers/health?probe=1' : '/api/ai/video/capabilities';
      const resp = await fetch(apiUrl(endpoint));
      const { data } = await parseApiJson<VideoCapabilitiesResponse & { error?: string }>(resp);
      if (!resp.ok || !data?.providers) {
        throw new Error(data?.error || 'Unable to inspect server video provider status.');
      }
      setCapabilities(data);
      if (probe) {
        const hfPart = data.hfProbe
          ? `HF: ${data.hfProbe.status} (${data.hfProbe.detail || 'checked'})`
          : 'HF: checked';
        const lipPart = data.lipsyncProbe
          ? `Lip-Sync: ${data.lipsyncProbe.status} (${data.lipsyncProbe.message || 'checked'})`
          : '';
        setProbeSummary([hfPart, lipPart].filter(Boolean).join(' · '));
        if (data.lipsyncProbe) {
          setLipHealthConnected(Boolean(data.lipsyncProbe.connected));
          if (data.lipsyncProbe.message) setLipHealthMsg(data.lipsyncProbe.message);
        }
      }
    } catch (err) {
      setCapError(err instanceof Error ? err.message : 'Failed to load provider capabilities.');
    } finally {
      setCapLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCapabilities(false);
    void fetchLipSyncHealth();
  }, [fetchCapabilities, fetchLipSyncHealth]);

  const lipsyncProvider = capabilities?.providers.find((p) => p.id === 'self_hosted_lipsync');
  const hfProvider = capabilities?.providers.find((p) => p.id === 'huggingface_flux');
  const geminiProvider = capabilities?.providers.find((p) => p.id === 'gemini_free');
  const effectiveDailyResetIso = capabilities?.quota?.dailyResetAt || serverQuota?.dailyResetAt;
  const dailyResetInfo = formatExactResetTime(effectiveDailyResetIso);

  const handleRunQueuedTask = async (task: VideoAiQueuedTask) => {
    setQueueExecBusyId(task.id);
    setQueueExecNotice(null);
    updateVideoAiTask(task.id, { status: 'running', errorReason: undefined });

    try {
      const endpointMap: Record<VideoAiQueuedTask['type'], string> = {
        storyboard: '/api/ai/video/storyboard-json',
        'enhance-prompt': '/api/ai/video/enhance-prompt',
        'auto-split': '/api/ai/video/auto-split',
        'keyframe-image': '/api/ai/video/keyframe-image',
        'translate-dub': '/api/ai/video/translate-dub',
      };
      const resp = await fetch(apiUrl(endpointMap[task.type]), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(task.payload),
      });
      const { data } = await parseApiJson<Record<string, unknown>>(resp);
      if (!resp.ok || !data) {
        const qInfo = extractQuotaFailureDetails(resp.status, data);
        updateVideoAiTask(task.id, {
          status: qInfo.isQuotaOrRateLimit ? 'waiting_reset' : 'failed',
          resetAtIso: qInfo.resetAtIso || task.resetAtIso,
          errorReason: String(data?.error || `HTTP ${resp.status}`),
        });
        return;
      }

      if (task.type === 'keyframe-image' && typeof data.dataUrl === 'string') {
        setKeyframePreviewUrl(data.dataUrl);
        onAttachKeyframeToActiveScene(data.dataUrl, 'start', `queued-hf-still.png`);
        updateVideoAiTask(task.id, {
          status: 'completed',
          resultSummary: 'Generated and attached to active scene.',
        });
        setQueueExecNotice(`Completed queued HF image: ${task.label}`);
      } else if ((task.type === 'storyboard' || task.type === 'auto-split') && Array.isArray(data.scenes)) {
        onApplyQueuedScenes?.(
          data.scenes as Array<Record<string, unknown>>,
          typeof data.projectTitle === 'string' ? data.projectTitle : typeof data.summary === 'string' ? data.summary : undefined
        );
        updateVideoAiTask(task.id, {
          status: 'completed',
          resultSummary: `Loaded ${(data.scenes as unknown[]).length} scenes into timeline.`,
        });
        setQueueExecNotice(`Completed queued ${task.type}: ${task.label}`);
      } else if (task.type === 'enhance-prompt' && typeof data.enhancedPrompt === 'string') {
        onApplyQueuedEnhancedPrompt?.(task.targetSceneId, data.enhancedPrompt);
        updateVideoAiTask(task.id, {
          status: 'completed',
          resultSummary: `Enhanced prompt applied: ${data.enhancedPrompt.slice(0, 60)}…`,
        });
        setQueueExecNotice(`Completed queued prompt enhancement.`);
      } else if (task.type === 'translate-dub' && Array.isArray(data.translatedScenes)) {
        setDubResult(
          data.translatedScenes as Array<{ index: number; title: string; subtitle: string; audioDataUrl?: string }>
        );
        updateVideoAiTask(task.id, {
          status: 'completed',
          resultSummary: `Translated ${(data.translatedScenes as unknown[]).length} scenes.`,
        });
        setQueueExecNotice(`Completed queued translation.`);
      } else {
        updateVideoAiTask(task.id, { status: 'completed', resultSummary: 'Completed cleanly.' });
      }
      void fetchCapabilities(false);
    } catch (err) {
      updateVideoAiTask(task.id, {
        status: 'failed',
        errorReason: err instanceof Error ? err.message : 'Request failed.',
      });
    } finally {
      setQueueExecBusyId(null);
    }
  };

  const handleRunDueTasks = async () => {
    const dueTasks = aiQueue.filter((t) => isQueueTaskDue(t));
    if (dueTasks.length === 0) {
      setQueueExecNotice('No queued tasks have reached their quota reset time yet.');
      return;
    }
    for (const task of dueTasks) {
      await handleRunQueuedTask(task);
    }
  };

  const handleGenerateKeyframe = async () => {
    if (!keyframePrompt.trim()) {
      setKeyframeError('Enter a detailed visual prompt for your Start or End keyframe.');
      return;
    }
    setKeyframeQuotaReset(null);
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setKeyframeQuotaReset({ resetAtIso: effectiveDailyResetIso });
      setKeyframeError(gate.reason || 'Free daily AI quota reached.');
      return;
    }
    setKeyframeBusy(true);
    setKeyframeError(null);
    setKeyframeNotice(null);
    setKeyframeCachedHit(false);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/video/keyframe-image'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: keyframePrompt.trim(),
          model: providerPrefs.hfModel,
          bypassCache: providerPrefs.bypassCache,
        }),
      });
      const { data } = await parseApiJson<{
        dataUrl?: string;
        model?: string;
        cached?: boolean;
        error?: string;
        code?: string;
      }>(resp);
      if (!resp.ok || !data?.dataUrl) {
        const qInfo = extractQuotaFailureDetails(resp.status, data as Record<string, unknown> | null);
        if (qInfo.isQuotaOrRateLimit) {
          setKeyframeQuotaReset({
            resetAtIso: qInfo.resetAtIso || effectiveDailyResetIso,
            retryAfterSec: qInfo.retryAfterSec,
          });
        }
        throw new Error(data?.error || 'Free keyframe generation is currently unavailable.');
      }
      setKeyframePreviewUrl(data.dataUrl);
      setKeyframeCachedHit(Boolean(data.cached));
      onAttachMediaAsset?.('image', data.dataUrl, `keyframe-${keyframeTarget}.png`, 'image/png');
      setKeyframeNotice(
        `${data.cached ? 'Cached (0 quota used) · ' : ''}Generated ${keyframeTarget === 'start' ? 'Start' : 'Last'} Frame via ${data.model || providerPrefs.hfModel}.`
      );
      await trackUsage('image', data.model || 'hf-flux-schnell', 'success', performance.now() - t0);
      void fetchCapabilities(false);
    } catch (err) {
      setKeyframeError(err instanceof Error ? err.message : 'Unable to generate keyframe.');
    } finally {
      setKeyframeBusy(false);
    }
  };

  const handleLipSourceSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setLipError('Source portrait or video clip must be under 12 MB.');
      return;
    }
    setLipError(null);
    try {
      const parsed = await readFileAsBase64(file);
      setLipSourceDataUrl(parsed.dataUrl);
      setLipSourceBase64(parsed.base64);
      setLipSourceMime(parsed.mimeType);
      setLipSourceName(file.name);
    } catch (err) {
      setLipError(err instanceof Error ? err.message : 'Failed to load portrait/video.');
    }
  };

  const handleLipAudioSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setLipError('Speech audio clip must be under 8 MB.');
      return;
    }
    setLipError(null);
    try {
      const parsed = await readFileAsBase64(file);
      setLipAudioDataUrl(parsed.dataUrl);
      setLipAudioBase64(parsed.base64);
      setLipAudioMime(parsed.mimeType);
      setLipAudioName(file.name);
    } catch (err) {
      setLipError(err instanceof Error ? err.message : 'Failed to load speech audio.');
    }
  };

  const handleRunLipSync = async () => {
    if (!lipSourceBase64 || !lipAudioBase64) {
      setLipError('Upload both a source face photo/video clip and a speech audio file first.');
      return;
    }
    setLipBusy(true);
    setLipError(null);
    setLipLimitations([]);
    setLipResultUrl(null);
    try {
      const resp = await fetch(apiUrl('/api/ai/video/lipsync'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceBase64: lipSourceBase64,
          sourceMime: lipSourceMime,
          audioBase64: lipAudioBase64,
          audioMime: lipAudioMime,
        }),
      });
      const { data } = await parseApiJson<{
        videoDataUrl?: string;
        error?: string;
        code?: string;
        limitations?: string[];
      }>(resp);

      if (!resp.ok || !data?.videoDataUrl) {
        if (Array.isArray(data?.limitations)) {
          setLipLimitations(data.limitations);
        }
        throw new Error(data?.error || `Lip-sync provider returned HTTP ${resp.status}.`);
      }
      setLipResultUrl(data.videoDataUrl);
      onAttachMediaAsset?.('video', data.videoDataUrl, `lipsync-${Date.now()}.mp4`, 'video/mp4');
    } catch (err) {
      setLipError(err instanceof Error ? err.message : 'Unable to process lip sync.');
    } finally {
      setLipBusy(false);
    }
  };

  const handleQueueVideoJob = async (kind: 'text-to-video' | 'image-to-video') => {
    if (!genPrompt.trim() && !refImageBase64) {
      setQueueError('Enter a video prompt or attach a reference frame.');
      return;
    }
    setQueueBusy(true);
    setQueueError(null);
    setQueueNotice(null);
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => undefined) : undefined;
      const resp = await fetch(apiUrl('/api/ai/jobs/video'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          jobKind: kind,
          prompt: genPrompt.trim(),
          aspectRatio: genAspectRatio,
          duration: genDuration,
          resolution: genResolution,
          imageBase64: refImageBase64 || undefined,
          mimeType: refMime,
        }),
      });
      const { data } = await parseApiJson<{ job?: { id: string }; error?: string; code?: string }>(resp);
      if (!resp.ok || !data?.job) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Unable to queue video job.', resp.status, data?.code));
      }
      setQueueNotice(`Video job queued (${data.job.id}).`);
      setGenPrompt('');
      setQueueRefresh((n) => n + 1);
      void refreshGatewayStatus();
    } catch (err) {
      setQueueError(formatStudioFriendlyError(err));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleTranslateDub = async () => {
    if (scenes.length === 0) {
      setDubError('Add at least one scene to translate.');
      return;
    }
    setDubQuotaReset(null);
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setDubQuotaReset({ resetAtIso: effectiveDailyResetIso });
      setDubError(gate.reason || 'Free daily quota reached.');
      return;
    }
    setDubBusy(true);
    setDubError(null);
    setDubResult([]);
    setDubCachedHit(false);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/video/translate-dub'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenes: scenes.slice(0, 12).map((s) => ({ title: s.title, subtitle: s.subtitle })),
          targetLanguage: targetDubLang,
          generateAudio: includeTtsDub,
          voice: 'Zephyr',
          bypassCache: providerPrefs.bypassCache,
        }),
      });
      const { data } = await parseApiJson<{
        translatedScenes?: Array<{ index: number; title: string; subtitle: string; audioDataUrl?: string }>;
        cached?: boolean;
        error?: string;
        code?: string;
      }>(resp);
      if (!resp.ok || !data?.translatedScenes) {
        const qInfo = extractQuotaFailureDetails(resp.status, data as Record<string, unknown> | null);
        if (qInfo.isQuotaOrRateLimit) {
          setDubQuotaReset({
            resetAtIso: qInfo.resetAtIso || effectiveDailyResetIso,
            retryAfterSec: qInfo.retryAfterSec,
          });
        }
        throw new Error(formatStudioFriendlyError(data?.error || 'Translation & dubbing failed.', resp.status, data?.code));
      }
      setDubResult(data.translatedScenes);
      setDubCachedHit(Boolean(data.cached));
      await trackUsage('video', 'gemini-4-hydrogen', 'success', performance.now() - t0);
      void fetchCapabilities(false);
    } catch (err) {
      setDubError(formatStudioFriendlyError(err));
    } finally {
      setDubBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ================================================================= */}
      {/* MODULE 11: PROVIDER CONNECTION SETTINGS, CACHE, HEALTH & SETUP    */}
      {/* ================================================================= */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <Activity className="w-4 h-4 text-violet-500" />
              <span>AI Video Providers, Cache &amp; Connection Health</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Server-managed connections, response cache telemetry, and daily quota reset window. Secrets remain server-side only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {typeof capabilities?.quota?.dailyRemaining === 'number' &&
              typeof capabilities?.quota?.dailyLimit === 'number' && (
                <span className="px-2.5 py-1 rounded-lg bg-violet-500/10 border border-violet-500/30 text-[11px] font-mono text-violet-700 dark:text-violet-300">
                  Server Quota: {capabilities.quota.dailyRemaining}/{capabilities.quota.dailyLimit} left
                </span>
              )}
            <button
              type="button"
              onClick={() => setShowSetupGuide((s) => !s)}
              className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <BookOpen className="w-3.5 h-3.5 text-violet-500" />
              <span>{showSetupGuide ? 'Hide Setup Guide' : 'Token & Server Setup Guide'}</span>
            </button>
            <button
              type="button"
              disabled={capLoading}
              onClick={() => void fetchCapabilities(true)}
              className="min-h-[36px] px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${capLoading ? 'animate-spin' : ''}`} />
              <span>Verify Tokens &amp; Health</span>
            </button>
          </div>
        </div>

        {/* Non-Secret Provider Connection Settings + Cache & Quota Reset Bar */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3.5 text-xs">
          <label className="block">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide flex items-center gap-1">
              <Server className="w-3 h-3 text-violet-500" />
              Hugging Face Keyframe Model
            </span>
            <select
              value={providerPrefs.hfModel}
              onChange={(e) =>
                updateProviderPref({
                  hfModel: e.target.value as VideoProviderPrefs['hfModel'],
                })
              }
              className="mt-1.5 w-full min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-xs font-medium"
            >
              <option value="black-forest-labs/FLUX.1-schnell">FLUX.1-schnell (Fastest Free)</option>
              <option value="stabilityai/stable-diffusion-xl-base-1.0">SDXL Base 1.0 (Photoreal)</option>
            </select>
          </label>

          <div className="space-y-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide flex items-center gap-1">
              <Database className="w-3 h-3 text-emerald-500" />
              Server Response Cache
            </span>
            <div className="text-xs font-mono text-slate-700 dark:text-slate-200">
              {capabilities?.cache
                ? `${capabilities.cache.hits} hits · ${capabilities.cache.misses} misses (${capabilities.cache.hitRatePct}% saved)`
                : 'Active · Zero duplicate quota drain'}
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={providerPrefs.bypassCache}
                onChange={(e) => updateProviderPref({ bypassCache: e.target.checked })}
                className="w-3.5 h-3.5 accent-violet-600"
              />
              <span>Bypass cache (force fresh AI call)</span>
            </label>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide flex items-center gap-1">
              <Clock className="w-3 h-3 text-amber-500" />
              Daily Quota Reset Window
            </span>
            <div className="text-xs font-mono text-slate-700 dark:text-slate-200">
              {dailyResetInfo.resolvedIso ? dailyResetInfo.exactTimeLabel : 'Active'}
            </div>
            <div className="text-[11px] text-slate-500">
              {dailyResetInfo.resolvedIso ? `Countdown: ${dailyResetInfo.countdownLabel}` : 'Click Verify Health to sync'}
            </div>
          </div>
        </div>

        {/* Missing Token & External Lip-Sync Setup Instructions */}
        {(showSetupGuide || !hfProvider?.available || !geminiProvider?.available || !lipHealthConnected) && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-2.5 text-xs">
            <div className="font-bold flex items-center gap-1.5 text-amber-800 dark:text-amber-200">
              <Info className="w-4 h-4 shrink-0" />
              <span>Setup Instructions for Missing Tokens &amp; External Servers (Server Secrets Only)</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] text-slate-700 dark:text-slate-300">
              <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-3 space-y-1">
                <div className="font-bold flex items-center justify-between">
                  <span>1. Gemini Free AI</span>
                  <span className={geminiProvider?.available ? 'text-emerald-500' : 'text-amber-500'}>
                    {geminiProvider?.available ? 'Configured' : 'Missing'}
                  </span>
                </div>
                <p>
                  Set <code>GEMINI_API_KEY</code> in server <strong>Secrets / .env</strong> to enable Storyboards, AI Prompt Enhance, Auto-Split, Neural TTS, and Subtitles.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-3 space-y-1">
                <div className="font-bold flex items-center justify-between">
                  <span>2. Hugging Face Keyframes</span>
                  <span className={hfProvider?.available ? 'text-emerald-500' : 'text-amber-500'}>
                    {hfProvider?.available ? 'Configured' : 'Missing'}
                  </span>
                </div>
                <p>
                  Create a free HF token with <strong>Make calls to Inference Providers</strong> permission and add <code>HUGGINGFACE_API_TOKEN</code> to server Secrets.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-3 space-y-1">
                <div className="font-bold flex items-center justify-between">
                  <span>3. External Lip-Sync Server</span>
                  <span className={lipHealthConnected ? 'text-emerald-500' : 'text-amber-500'}>
                    {lipHealthConnected ? 'Reachable' : 'Not Connected'}
                  </span>
                </div>
                <p>
                  Deploy Wav2Lip/SadTalker REST API accepting <code>POST JSON &#123;sourceBase64, sourceMime, audioBase64, audioMime&#125;</code> returning <code>&#123;videoDataUrl&#125;</code>, and set <code>AAYUSH_LIPSYNC_ENDPOINT</code>.
                </p>
              </div>
            </div>
          </div>
        )}

        {probeSummary && (
          <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs text-violet-700 dark:text-violet-300 font-mono">
            {probeSummary}
          </div>
        )}

        {capError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{capError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {(capabilities?.providers || []).map((p) => {
            const categoryLabel =
              p.category === 'local'
                ? 'Local Browser Engine'
                : p.category === 'free_api'
                  ? 'Free External API'
                  : 'Paid-Gated Cloud';
            return (
              <div
                key={p.id}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold leading-snug">{p.name}</span>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      p.available
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : p.paidRequired
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {p.available ? 'Available' : p.paidRequired ? 'Locked' : 'Unconfigured'}
                  </span>
                </div>
                <div className="text-[10px] font-mono text-violet-500">{categoryLabel}</div>
                {p.note && <p className="text-[11px] text-slate-600 dark:text-slate-300">{p.note}</p>}
                {p.capabilities && p.capabilities.length > 0 && (
                  <ul className="text-[10px] text-slate-500 dark:text-slate-400 space-y-0.5 list-disc pl-4">
                    {p.capabilities.slice(0, 3).map((capItem) => (
                      <li key={capItem}>{capItem}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* QUOTA-EXHAUSTED AI TASK QUEUE & EXACT RESET COUNTDOWN             */}
      {/* ================================================================= */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" />
              <span>AI Task Queue (Free Quota Reset Scheduler · {aiQueue.length})</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              When daily free limits are reached, AI tasks queue here with their exact reset timestamp—never bypassing limits or generating fake results.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={aiQueue.filter((t) => isQueueTaskDue(t)).length === 0 || queueExecBusyId !== null}
              onClick={() => void handleRunDueTasks()}
              className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run Due Tasks</span>
            </button>
            {aiQueue.some((t) => t.status === 'completed') && (
              <button
                type="button"
                onClick={() => clearCompletedVideoAiTasks()}
                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                Clear Completed
              </button>
            )}
          </div>
        </div>

        {queueExecNotice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{queueExecNotice}</span>
          </div>
        )}

        {aiQueue.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/10 p-4 text-xs text-slate-500">
            No queued AI tasks right now. If daily quota runs out while enhancing prompts, splitting scripts, generating storyboards, or creating stills, click <strong>Queue Task for Quota Reset</strong> to hold it here until reset.
          </div>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {aiQueue.map((task) => {
              const resetMeta = formatExactResetTime(task.resetAtIso);
              const due = isQueueTaskDue(task);
              return (
                <div
                  key={task.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-300 text-[10px] font-bold uppercase">
                        {task.type}
                      </span>
                      <span className="font-bold truncate">{task.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          task.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-600'
                            : task.status === 'failed'
                              ? 'bg-rose-500/15 text-rose-500'
                              : due
                                ? 'bg-emerald-500/15 text-emerald-600'
                                : 'bg-amber-500/15 text-amber-600'
                        }`}
                      >
                        {task.status === 'completed' ? 'Completed' : due ? 'Ready' : task.status}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      Reset: {resetMeta.exactTimeLabel} ({resetMeta.countdownLabel})
                    </div>
                    {task.resultSummary && (
                      <div className="text-[11px] text-emerald-600 dark:text-emerald-300">{task.resultSummary}</div>
                    )}
                    {task.errorReason && task.status !== 'completed' && (
                      <div className="text-[11px] text-rose-500 truncate">{task.errorReason}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {task.status !== 'completed' && (
                      <button
                        type="button"
                        disabled={queueExecBusyId === task.id}
                        onClick={() => void handleRunQueuedTask(task)}
                        className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        {queueExecBusyId === task.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                        <span>Run Now</span>
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Remove queued task"
                      onClick={() => removeVideoAiTask(task.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* AI TRANSLATION & VOICE DUBBING                                    */}
      {/* ================================================================= */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-500" />
              <span>AI Scene Translation &amp; Voice Dubbing</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Translate all timeline scene titles &amp; captions into Hindi, English, Bhojpuri, Marathi, Tamil, or Spanish—with optional dubbed Gemini TTS audio.
            </p>
          </div>
          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
            FREE GEMINI TRANSLATE + TTS
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <label className="block">
            <span className="text-xs text-slate-500">Target Language</span>
            <select
              value={targetDubLang}
              onChange={(e) => setTargetDubLang(e.target.value)}
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
            >
              <option value="Hindi (हिन्दी)">Hindi (हिन्दी)</option>
              <option value="English">English</option>
              <option value="Bhojpuri (भोजपुरी)">Bhojpuri (भोजपुरी)</option>
              <option value="Marathi (मराठी)">Marathi (मराठी)</option>
              <option value="Tamil (தமிழ்)">Tamil (தமிழ்)</option>
              <option value="Spanish (Español)">Spanish (Español)</option>
              <option value="French (Français)">French (Français)</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium cursor-pointer">
            <span>Include AI Voice Dub (.WAV)</span>
            <input
              type="checkbox"
              checked={includeTtsDub}
              onChange={(e) => setIncludeTtsDub(e.target.checked)}
              className="w-4 h-4 accent-violet-600"
            />
          </label>
          <button
            type="button"
            disabled={dubBusy || scenes.length === 0}
            onClick={() => void handleTranslateDub()}
            className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {dubBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{dubBusy ? 'Translating Timeline…' : `Translate ${scenes.length} Scenes`}</span>
          </button>
        </div>

        {dubError && (
          <div className="space-y-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{dubError}</span>
            </div>
            {dubQuotaReset && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-rose-500/20">
                <span className="text-[11px] font-mono">
                  Next Reset: {formatExactResetTime(dubQuotaReset.resetAtIso, dubQuotaReset.retryAfterSec).exactTimeLabel}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    enqueueVideoAiTask({
                      type: 'translate-dub',
                      label: `Translate ${scenes.length} scenes → ${targetDubLang}`,
                      payload: {
                        scenes: scenes.slice(0, 12).map((s) => ({ title: s.title, subtitle: s.subtitle })),
                        targetLanguage: targetDubLang,
                        generateAudio: includeTtsDub,
                        voice: 'Zephyr',
                      },
                      resetAtIso: formatExactResetTime(dubQuotaReset.resetAtIso, dubQuotaReset.retryAfterSec).resolvedIso || undefined,
                      errorReason: dubError,
                    });
                    setDubQuotaReset(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold"
                >
                  Queue Task for Quota Reset
                </button>
              </div>
            )}
          </div>
        )}

        {dubResult.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-300 flex items-center gap-2">
                <span>Translated {dubResult.length} scenes to {targetDubLang}</span>
                {dubCachedHit && (
                  <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold uppercase">
                    Cached
                  </span>
                )}
              </span>
              {onApplyTranslatedScenes && (
                <button
                  type="button"
                  onClick={() =>
                    onApplyTranslatedScenes(
                      dubResult.map((d) => ({ ...d, langLabel: targetDubLang }))
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                >
                  Apply Translation to Flow Timeline
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto">
              {dubResult.map((item) => (
                <div
                  key={item.index}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3 space-y-1 text-xs"
                >
                  <div className="font-bold">
                    #{item.index + 1}: {item.title}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{item.subtitle}</div>
                  {item.audioDataUrl && <audio controls src={item.audioDataUrl} className="w-full mt-1" />}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* MODULE 1 + MODULE 6: FREE KEYFRAME GEN & LIP SYNC INTERFACE       */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Free Hugging Face Start/End Frame Generator */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold flex items-center gap-2">
              <ImagePlus className="w-4 h-4 text-violet-500" />
              <span>AI Start / Last Keyframe Still</span>
            </h3>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                hfProvider?.available
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              {hfProvider?.available ? 'HF FLUX Ready' : 'Requires HF Token'}
            </span>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Generate matching Start or Last keyframes via free Hugging Face <code>FLUX.1-schnell</code> when{' '}
            <code>HUGGINGFACE_API_TOKEN</code> is set, then attach directly to Scene #{activeSceneIndex + 1}.
          </p>

          <textarea
            rows={3}
            value={keyframePrompt}
            onChange={(e) => setKeyframePrompt(e.target.value)}
            placeholder="Describe cinematic shot lighting, subject, and character consistency token…"
            className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setKeyframeTarget('start')}
              className={`min-h-[36px] rounded-xl border text-xs font-semibold ${
                keyframeTarget === 'start'
                  ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                  : 'border-slate-200 dark:border-white/10'
              }`}
            >
              Target: Start Frame
            </button>
            <button
              type="button"
              onClick={() => setKeyframeTarget('end')}
              className={`min-h-[36px] rounded-xl border text-xs font-semibold ${
                keyframeTarget === 'end'
                  ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                  : 'border-slate-200 dark:border-white/10'
              }`}
            >
              Target: Last Frame
            </button>
          </div>

          {keyframeError && (
            <div className="space-y-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{keyframeError}</span>
              </div>
              {keyframeQuotaReset && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-amber-500/20">
                  <span className="text-[11px] font-mono">
                    Reset: {formatExactResetTime(keyframeQuotaReset.resetAtIso, keyframeQuotaReset.retryAfterSec).exactTimeLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      enqueueVideoAiTask({
                        type: 'keyframe-image',
                        label: `HF ${keyframeTarget} keyframe: ${keyframePrompt.slice(0, 36)}`,
                        targetSceneId: activeScene?.id,
                        payload: { prompt: keyframePrompt.trim(), model: providerPrefs.hfModel },
                        resetAtIso: formatExactResetTime(keyframeQuotaReset.resetAtIso, keyframeQuotaReset.retryAfterSec).resolvedIso || undefined,
                        errorReason: keyframeError,
                      });
                      setKeyframeQuotaReset(null);
                      setKeyframeNotice('Queued HF keyframe generation for next quota reset.');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold"
                  >
                    Queue Task for Quota Reset
                  </button>
                </div>
              )}
            </div>
          )}

          {keyframeNotice && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{keyframeNotice}</span>
              </div>
              {keyframeCachedHit && (
                <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold uppercase shrink-0">
                  Cached
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={keyframeBusy}
            onClick={() => void handleGenerateKeyframe()}
            className="w-full min-h-[42px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {keyframeBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{keyframeBusy ? 'Generating Keyframe…' : 'Generate Free AI Keyframe'}</span>
          </button>

          {keyframePreviewUrl && (
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <img
                src={keyframePreviewUrl}
                alt="Generated AI keyframe"
                className="w-full max-h-48 object-cover rounded-xl border border-slate-200 dark:border-white/10"
              />
              <button
                type="button"
                disabled={!activeScene}
                onClick={() => {
                  onAttachKeyframeToActiveScene(
                    keyframePreviewUrl,
                    keyframeTarget,
                    `ai-${keyframeTarget}-frame.png`
                  );
                  setKeyframeNotice(
                    `Attached AI still as ${keyframeTarget === 'start' ? 'Start' : 'Last'} Frame on Scene #${activeSceneIndex + 1}.`
                  );
                }}
                className="w-full min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-40"
              >
                Attach to Scene #{activeSceneIndex + 1} ({keyframeTarget === 'start' ? 'Start' : 'Last'} Frame)
              </button>
            </div>
          )}
        </div>

        {/* Module 6: Honest Lip Sync Pipeline Interface */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold flex items-center gap-2">
              <Cpu className="w-4 h-4 text-violet-500" />
              <span>AI Lip Sync Interface (Wav2Lip / SadTalker Compatible)</span>
            </h3>
            <div className="flex items-center gap-1.5">
              <span
                className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                  lipHealthConnected || lipsyncProvider?.available
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                }`}
              >
                {lipHealthMsg}
              </span>
              <button
                type="button"
                aria-label="Check lip sync server"
                onClick={() => void fetchLipSyncHealth()}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
            <Info className="w-4 h-4 text-violet-500 shrink-0 mt-0.5" />
            <span>
              Upload a portrait photo or talking-head video plus speech audio. If an open-source{' '}
              <code>AAYUSH_LIPSYNC_ENDPOINT</code> (Wav2Lip/SadTalker/MuseTalk) is configured, the backend submits your files and returns real synced video. If unconfigured, AAYUSH AI reports <strong>External server not connected</strong> and never fakes lip-sync output.
            </span>
          </div>

          <input
            ref={lipSourceInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={(e) => void handleLipSourceSelect(e)}
            className="hidden"
          />
          <input
            ref={lipAudioInputRef}
            type="file"
            accept="audio/*"
            onChange={(e) => void handleLipAudioSelect(e)}
            className="hidden"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-2">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-violet-500" />
                <span>1. Source Portrait / Video</span>
              </div>
              <button
                type="button"
                onClick={() => lipSourceInputRef.current?.click()}
                className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{lipSourceName || 'Choose Face Image / Video'}</span>
              </button>
              {lipSourceDataUrl && (
                lipSourceMime.startsWith('video/') ? (
                  <video src={lipSourceDataUrl} controls playsInline className="w-full max-h-28 rounded-lg bg-black" />
                ) : (
                  <img src={lipSourceDataUrl} alt="Lip sync source" className="w-full max-h-28 object-cover rounded-lg" />
                )
              )}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-2">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Mic className="w-3.5 h-3.5 text-violet-500" />
                <span>2. Speech Audio Track</span>
              </div>
              <button
                type="button"
                onClick={() => lipAudioInputRef.current?.click()}
                className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{lipAudioName || 'Choose WAV / MP3 Speech'}</span>
              </button>
              {lipAudioDataUrl && <audio src={lipAudioDataUrl} controls className="w-full" />}
            </div>
          </div>

          {lipError && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 space-y-1.5">
              <div className="flex items-start gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{lipError}</span>
              </div>
              {lipLimitations.length > 0 && (
                <ul className="list-disc pl-6 space-y-0.5 text-[11px] opacity-90">
                  {lipLimitations.map((lim) => (
                    <li key={lim}>{lim}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={lipBusy}
            onClick={() => void handleRunLipSync()}
            className="w-full min-h-[42px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {lipBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cpu className="w-4 h-4" />}
            <span>{lipBusy ? 'Submitting to Lip-Sync Provider…' : 'Submit Lip Sync Request'}</span>
          </button>

          {lipResultUrl && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">Lip Sync Output Ready</div>
              <video src={lipResultUrl} controls playsInline className="w-full max-h-56 rounded-xl bg-black" />
            </div>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* PRESERVED STRICTLY LOCKED CLOUD VIDEO GENERATOR                   */}
      {/* ================================================================= */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-5">
        <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200">
          {paidGates.videoGeneration ? (
            <Sparkles className="w-5 h-5 shrink-0 mt-0.5 text-emerald-500" />
          ) : (
            <Lock className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <div className="text-sm space-y-2 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">Cloud Text-to-Video &amp; Image-to-Video (Gemini Omni)</span>
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-[11px] font-semibold uppercase tracking-wide">
                {paidGates.videoGeneration ? 'Owner Approved' : 'Paid-Gated · Coming Soon'}
              </span>
            </div>
            <p className="text-xs opacity-90">
              Cloud video rendering (<code>gemini-omni-1.2-flash</code>, ~$0.15/clip) requires both server billing
              enablement and verified Owner approval. The local <strong>Free Video Creator</strong>, AI Storyboard,
              and Audio tools remain unlocked at zero cost.
            </p>
            <div className="flex flex-wrap gap-2 text-[11px] font-mono">
              <span
                className={`px-2 py-0.5 rounded-md border ${
                  paidGates.serverEnvEnabled
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/10'
                }`}
              >
                Server Paid Env: {paidGates.serverEnvEnabled ? 'ON' : 'OFF'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border ${
                  paidGates.videoGeneration
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/10'
                }`}
              >
                Owner Video Approval: {paidGates.videoGeneration ? 'APPROVED' : 'LOCKED'}
              </span>
            </div>
          </div>
        </div>

        {queueError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{queueError}</span>
          </div>
        )}

        {queueNotice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{queueNotice}</span>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="block">
            <span className="text-xs text-slate-500">Generation Mode</span>
            <select
              value={videoJobKind}
              onChange={(e) => setVideoJobKind(e.target.value as 'text-to-video' | 'image-to-video')}
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
            >
              <option value="text-to-video">Text-to-Video</option>
              <option value="image-to-video">Image-to-Video</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Aspect Ratio</span>
            <select
              value={genAspectRatio}
              onChange={(e) => setGenAspectRatio(e.target.value as '16:9' | '9:16')}
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
            >
              <option value="16:9">16:9 Landscape</option>
              <option value="9:16">9:16 Portrait</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Clip Duration</span>
            <select
              value={genDuration}
              onChange={(e) => setGenDuration(e.target.value as '5s' | '8s' | '12s')}
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
            >
              <option value="5s">5 seconds</option>
              <option value="8s">8 seconds</option>
              <option value="12s">12 seconds</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-500">Resolution</span>
            <select
              value={genResolution}
              onChange={(e) => setGenResolution(e.target.value as '720p' | '1080p')}
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
            >
              <option value="720p">720p HD</option>
              <option value="1080p">1080p Full HD</option>
            </select>
          </label>
        </div>

        <textarea
          value={genPrompt}
          onChange={(e) => setGenPrompt(e.target.value)}
          rows={3}
          placeholder="Describe camera movement, subject action, lighting, and atmosphere…"
          className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
        />

        {videoJobKind === 'image-to-video' && (
          <label className="block">
            <span className="text-xs text-slate-500">Starting Reference Frame (Image-to-Video)</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void readFileAsBase64(file).then((parsed) => {
                  setRefImageBase64(parsed.base64);
                  setRefMime(parsed.mimeType);
                });
              }}
              className="mt-1 block w-full text-xs text-slate-500"
            />
          </label>
        )}

        <button
          type="button"
          disabled={!paidGates.videoGeneration || queueBusy || (!genPrompt.trim() && !refImageBase64)}
          onClick={() => void handleQueueVideoJob(videoJobKind)}
          className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
        >
          {queueBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
          <span>
            {!paidGates.videoGeneration
              ? 'Locked in Free-First Mode'
              : queueBusy
                ? 'Queuing Video Job…'
                : `Queue ${videoJobKind === 'image-to-video' ? 'Image-to-Video' : 'Text-to-Video'} Job`}
          </span>
        </button>
      </div>

      <MediaJobQueuePanel
        lane="video"
        title="Video Generation Queue & Job History"
        refreshSignal={queueRefresh}
      />
    </div>
  );
};
