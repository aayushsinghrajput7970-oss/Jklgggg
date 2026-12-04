import React, { useState } from 'react';
import {
  Sparkles,
  Loader2,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  Download,
  Send,
  Camera,
  Clock,
  Eye,
  Wand2,
  CheckCircle2,
  ImagePlus,
  Zap,
  Scissors,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { MediaJobQueuePanel } from '../MediaJobQueuePanel';
import { formatStudioFriendlyError, parseApiJson } from '../../utils/chatDiagnostics';
import { apiUrl } from '../../utils/apiConfig';
import {
  BackdropTheme,
  DEFAULT_SCENE_FX,
  MotionEffect,
  triggerBrowserBlobDownload,
  VideoAspectRatio,
  VideoScene,
} from '../../utils/localVideoEngine';
import { CharacterProfile } from '../../utils/videoProjectStorage';
import {
  enqueueVideoAiTask,
  extractQuotaFailureDetails,
  formatExactResetTime,
  loadVideoProviderPrefs,
  splitTextIntoLocalScenes,
} from '../../utils/videoAiQueue';

export interface GeneratedStoryboardScene {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  cameraDirection: string;
  cameraPreset: MotionEffect;
  imagePrompt: string;
  narrationText: string;
  durationSec: number;
  backdrop: BackdropTheme;
  generatedImageUrl?: string;
}

interface StoryboardPanelProps {
  aspectRatio: VideoAspectRatio;
  characters: CharacterProfile[];
  onImportToTimeline: (scenes: VideoScene[], projectTitle?: string) => void;
  onAttachStoryboardDoc: (fileName: string) => void;
}

const VALID_MOTIONS = new Set<MotionEffect>([
  'ken-burns',
  'zoom-in',
  'zoom-out',
  'pan-left',
  'pan-right',
  'dolly-in',
  'dolly-out',
  'tracking-left',
  'tracking-right',
  'tilt-up',
  'tilt-down',
  'rotate-cw',
  'rotate-ccw',
  'static',
]);

const VALID_BACKDROPS = new Set<BackdropTheme>([
  'violet',
  'sunset',
  'emerald',
  'crimson',
  'indigo',
  'noir',
]);

export const StoryboardPanel: React.FC<StoryboardPanelProps> = ({
  aspectRatio,
  characters,
  onImportToTimeline,
}) => {
  const { canMakeFreeAiCall, trackUsage, logAppError, serverQuota } = useApp();

  const [story, setStory] = useState('');
  const [generationMode, setGenerationMode] = useState<'storyboard' | 'script'>('storyboard');
  const [sceneCount, setSceneCount] = useState(4);
  const [language, setLanguage] = useState<'auto' | 'en' | 'hi' | 'bho'>('auto');
  const [includeChars, setIncludeChars] = useState(true);
  const [projectTitle, setProjectTitle] = useState('AAYUSH Flow Storyboard');
  const [visualStyle, setVisualStyle] = useState('');
  const [storyboardScenes, setStoryboardScenes] = useState<GeneratedStoryboardScene[]>([]);
  const [rawPromptMarkdown, setRawPromptMarkdown] = useState('');
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [enhanceBusy, setEnhanceBusy] = useState(false);
  const [batchStillsBusy, setBatchStillsBusy] = useState(false);
  const [keyframeBusyId, setKeyframeBusyId] = useState<string | null>(null);
  const [lastCachedHit, setLastCachedHit] = useState(false);
  const [quotaLockInfo, setQuotaLockInfo] = useState<{
    resetAtIso?: string;
    retryAfterSec?: number;
    pendingAction?: 'storyboard' | 'enhance-prompt' | 'keyframe-image';
    pendingPayload?: Record<string, unknown>;
    pendingLabel?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const buildCharacterPayload = () =>
    includeChars
      ? characters.map((c) => ({
          name: c.name,
          description: c.description,
          consistencyToken: c.consistencyToken,
        }))
      : [];

  const handleEnhanceConceptPrompt = async () => {
    if (!story.trim()) {
      setError('Write a concept or short idea first before enhancing.');
      return;
    }
    const prefs = loadVideoProviderPrefs();
    const payload = {
      prompt: story.trim(),
      style: visualStyle || 'Cinematic',
      aspectRatio: aspectRatio === 'custom' ? '9:16' : aspectRatio,
      characters: buildCharacterPayload(),
      bypassCache: prefs.bypassCache,
    };
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setQuotaLockInfo({
        resetAtIso: serverQuota?.dailyResetAt,
        pendingAction: 'enhance-prompt',
        pendingPayload: payload,
        pendingLabel: `Enhance prompt: ${story.trim().slice(0, 40)}`,
      });
      setError(gate.reason || 'Free daily AI quota reached.');
      return;
    }

    setEnhanceBusy(true);
    setError(null);
    setNotice(null);
    setQuotaLockInfo(null);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/video/enhance-prompt'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const { data } = await parseApiJson<{
        enhancedPrompt?: string;
        suggestedCameraPreset?: string;
        suggestedCameraDirection?: string;
        lightingNotes?: string;
        cached?: boolean;
        model?: string;
        error?: string;
        code?: string;
      }>(resp);

      if (!resp.ok || !data?.enhancedPrompt) {
        const qInfo = extractQuotaFailureDetails(resp.status, data as Record<string, unknown> | null);
        if (qInfo.isQuotaOrRateLimit) {
          setQuotaLockInfo({
            resetAtIso: qInfo.resetAtIso || serverQuota?.dailyResetAt,
            retryAfterSec: qInfo.retryAfterSec,
            pendingAction: 'enhance-prompt',
            pendingPayload: payload,
            pendingLabel: `Enhance prompt: ${story.trim().slice(0, 40)}`,
          });
        }
        throw new Error(formatStudioFriendlyError(data?.error || 'Prompt enhancement failed.', resp.status, data?.code));
      }

      setStory(data.enhancedPrompt);
      setLastCachedHit(Boolean(data.cached));
      setNotice(
        `${data.cached ? 'Cached (0 quota used) · ' : ''}Enhanced prompt! Suggested camera: ${data.suggestedCameraPreset || 'dolly-in'} (${data.lightingNotes || 'cinematic lighting'}).`
      );
      await trackUsage('video', data.model || 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      setError(formatStudioFriendlyError(err));
    } finally {
      setEnhanceBusy(false);
    }
  };

  const handleOfflineLocalSplit = () => {
    if (!story.trim()) {
      setError('Enter or paste script lines/beats to split locally without AI.');
      return;
    }
    setError(null);
    setQuotaLockInfo(null);
    const localScenes = splitTextIntoLocalScenes({
      text: story.trim(),
      targetSceneCount: sceneCount,
      aspectRatio,
      characters: includeChars ? characters : [],
    });
    if (localScenes.length === 0) {
      setError('Unable to extract scenes from text. Separate beats onto new lines or sentences.');
      return;
    }
    const mapped: GeneratedStoryboardScene[] = localScenes.map((s) => ({
      id: s.id,
      title: s.title,
      subtitle: s.subtitle,
      description: s.description || s.subtitle,
      cameraDirection: s.cameraDirection || 'Smooth cinematic framing',
      cameraPreset: s.motion,
      imagePrompt: s.imagePrompt || '',
      narrationText: s.subtitle,
      durationSec: s.durationSec,
      backdrop: s.backdrop,
      generatedImageUrl: s.imageUrl,
    }));
    setProjectTitle('AAYUSH Local Script Breakdown');
    setVisualStyle('Local Offline Engine');
    setStoryboardScenes(mapped);
    setLastCachedHit(false);
    setNotice(`Split into ${mapped.length} storyboard scenes locally (Zero AI calls used).`);
  };

  const handleGenerateStructuredStoryboard = async () => {
    if (!story.trim()) {
      setError('Enter your story idea, script, or concept first.');
      return;
    }
    const prefs = loadVideoProviderPrefs();
    const requestBody = {
      story: story.trim(),
      mode: generationMode,
      sceneCount,
      aspectRatio: aspectRatio === 'custom' ? '9:16' : aspectRatio,
      language,
      characters: buildCharacterPayload(),
      bypassCache: prefs.bypassCache,
    };
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setQuotaLockInfo({
        resetAtIso: serverQuota?.dailyResetAt,
        pendingAction: 'storyboard',
        pendingPayload: requestBody,
        pendingLabel: `Storyboard (${sceneCount} scenes): ${story.trim().slice(0, 38)}`,
      });
      setError(gate.reason || 'Free daily AI quota reached.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    setQuotaLockInfo(null);
    const t0 = performance.now();

    try {
      const resp = await fetch(apiUrl('/api/ai/video/storyboard-json'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });
      const { data } = await parseApiJson<{
        projectTitle?: string;
        visualStyle?: string;
        scenes?: Array<Record<string, unknown>>;
        model?: string;
        cached?: boolean;
        error?: string;
        code?: string;
      }>(resp);

      if (!resp.ok || !data?.scenes) {
        const qInfo = extractQuotaFailureDetails(resp.status, data as Record<string, unknown> | null);
        if (qInfo.isQuotaOrRateLimit) {
          setQuotaLockInfo({
            resetAtIso: qInfo.resetAtIso || serverQuota?.dailyResetAt,
            retryAfterSec: qInfo.retryAfterSec,
            pendingAction: 'storyboard',
            pendingPayload: requestBody,
            pendingLabel: `Storyboard (${sceneCount} scenes): ${story.trim().slice(0, 38)}`,
          });
        }
        throw new Error(
          formatStudioFriendlyError(data?.error || 'Storyboard generation failed.', resp.status, data?.code)
        );
      }

      const mapped: GeneratedStoryboardScene[] = data.scenes.map((raw, idx) => {
        const rawMotion = String(raw.cameraPreset || 'ken-burns') as MotionEffect;
        const rawBackdrop = String(raw.backdrop || 'violet') as BackdropTheme;
        const dur = Math.max(1.5, Math.min(8, Number(raw.durationSec) || 3));
        return {
          id: `sb-${Date.now().toString(36)}-${idx}`,
          title: String(raw.title || `Scene ${idx + 1}`).slice(0, 80),
          subtitle: String(raw.subtitle || raw.narrationText || '').slice(0, 220),
          description: String(raw.description || ''),
          cameraDirection: String(raw.cameraDirection || 'Smooth cinematic framing'),
          cameraPreset: VALID_MOTIONS.has(rawMotion) ? rawMotion : 'ken-burns',
          imagePrompt: String(raw.imagePrompt || ''),
          narrationText: String(raw.narrationText || ''),
          durationSec: dur,
          backdrop: VALID_BACKDROPS.has(rawBackdrop) ? rawBackdrop : 'violet',
        };
      });

      setProjectTitle(data.projectTitle || 'AAYUSH Flow Storyboard');
      setVisualStyle(data.visualStyle || 'Cinematic');
      setStoryboardScenes(mapped);
      setLastCachedHit(Boolean(data.cached));
      setNotice(
        `${data.cached ? 'Cached (0 quota used) · ' : ''}Generated ${mapped.length} structured scenes via ${data.model || 'Gemini'}.`
      );
      await trackUsage('video', data.model || 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      const msg = formatStudioFriendlyError(err);
      setError(msg);
      await trackUsage('video', 'gemini-4-hydrogen', 'error', performance.now() - t0);
      await logAppError('video', 'STORYBOARD_JSON_ERR', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateLegacyMasterSpec = async () => {
    if (!story.trim()) {
      setError('Enter your story idea first.');
      return;
    }
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Free quota reached.');
      return;
    }
    setBusy(true);
    setError(null);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/video/prompt'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concept: story.trim(),
          aspectRatio: aspectRatio === 'custom' ? '9:16' : aspectRatio,
          duration: `${sceneCount * 3}s`,
          resolution: '1080p',
        }),
      });
      const { data } = await parseApiJson<{ text?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data?.text) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Prompt generation failed.', resp.status, data?.code));
      }
      setRawPromptMarkdown(data.text);
      await trackUsage('video', 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      setError(formatStudioFriendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateKeyframeForScene = async (sc: GeneratedStoryboardScene): Promise<boolean> => {
    if (!sc.imagePrompt.trim()) {
      setError('Add an image prompt on this scene first.');
      return false;
    }
    const prefs = loadVideoProviderPrefs();
    setKeyframeBusyId(sc.id);
    setError(null);
    setQuotaLockInfo(null);
    try {
      const resp = await fetch(apiUrl('/api/ai/video/keyframe-image'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: sc.imagePrompt,
          model: prefs.hfModel,
          bypassCache: prefs.bypassCache,
        }),
      });
      const { data } = await parseApiJson<{ dataUrl?: string; cached?: boolean; error?: string; code?: string }>(resp);
      if (!resp.ok || !data?.dataUrl) {
        const qInfo = extractQuotaFailureDetails(resp.status, data as Record<string, unknown> | null);
        if (qInfo.isQuotaOrRateLimit) {
          setQuotaLockInfo({
            resetAtIso: qInfo.resetAtIso || serverQuota?.dailyResetAt,
            retryAfterSec: qInfo.retryAfterSec,
            pendingAction: 'keyframe-image',
            pendingPayload: { prompt: sc.imagePrompt, model: prefs.hfModel },
            pendingLabel: `HF Still: ${sc.title}`,
          });
        }
        throw new Error(data?.error || 'Free Hugging Face keyframe generation failed.');
      }
      setStoryboardScenes((prev) =>
        prev.map((item) => (item.id === sc.id ? { ...item, generatedImageUrl: data.dataUrl } : item))
      );
      setLastCachedHit(Boolean(data.cached));
      setNotice(`${data.cached ? 'Cached · ' : ''}Generated start keyframe for "${sc.title}".`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate keyframe image.');
      return false;
    } finally {
      setKeyframeBusyId(null);
    }
  };

  const handleGenerateAllStills = async () => {
    const targets = storyboardScenes.filter((s) => !s.generatedImageUrl && s.imagePrompt.trim());
    if (targets.length === 0) {
      setNotice('All storyboard scenes already have stills (or need image prompts).');
      return;
    }
    setBatchStillsBusy(true);
    let generated = 0;
    for (const sc of targets) {
      const ok = await handleGenerateKeyframeForScene(sc);
      if (!ok) break;
      generated += 1;
    }
    setBatchStillsBusy(false);
    if (generated > 0) {
      setNotice(`Generated ${generated} scene still${generated > 1 ? 's' : ''}.`);
    }
  };

  const moveScene = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= storyboardScenes.length) return;
    setStoryboardScenes((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const updateScene = (id: string, patch: Partial<GeneratedStoryboardScene>) => {
    setStoryboardScenes((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const exportStoryboardMarkdown = () => {
    if (storyboardScenes.length === 0) return;
    const md = [
      `# ${projectTitle}`,
      `Visual Style: ${visualStyle || 'Cinematic'} | Aspect: ${aspectRatio}`,
      '',
      ...storyboardScenes.map(
        (s, i) =>
          `## Scene ${i + 1}: ${s.title} (${s.durationSec}s)\n` +
          `**Subtitle / Narration:** ${s.subtitle}\n\n` +
          `**Visual Description:** ${s.description}\n\n` +
          `**Camera Direction:** ${s.cameraDirection} (\`${s.cameraPreset}\`)\n\n` +
          `**Image Prompt:** \`${s.imagePrompt}\`\n`
      ),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const res = triggerBrowserBlobDownload(blob, 'aayush-storyboard.md');
    if (!res.ok) setError(res.error);
    else setNotice('Exported aayush-storyboard.md');
  };

  const exportStoryboardJson = () => {
    if (storyboardScenes.length === 0) return;
    const blob = new Blob(
      [JSON.stringify({ projectTitle, visualStyle, aspectRatio, scenes: storyboardScenes }, null, 2)],
      { type: 'application/json;charset=utf-8' }
    );
    const res = triggerBrowserBlobDownload(blob, 'aayush-storyboard.json');
    if (!res.ok) setError(res.error);
    else setNotice('Exported aayush-storyboard.json');
  };

  const sendToFlowTimeline = () => {
    if (storyboardScenes.length === 0) return;
    const converted: VideoScene[] = storyboardScenes.map((s, idx) => ({
      id: `sc-${Date.now().toString(36)}-${idx}`,
      title: s.title,
      subtitle: s.subtitle || s.narrationText,
      captionLang: language === 'hi' ? 'hi' : language === 'en' ? 'en' : 'bilingual',
      durationSec: s.durationSec,
      motion: s.cameraPreset,
      transition: idx === 0 ? 'fade' : idx % 2 === 0 ? 'zoom-dissolve' : 'slide-left',
      backdrop: s.backdrop,
      captionPosition: 'bottom',
      accentColor: '#8B5CF6',
      cameraDirection: s.cameraDirection,
      imagePrompt: s.imagePrompt,
      description: s.description,
      imageUrl: s.generatedImageUrl,
      imageName: s.generatedImageUrl ? `keyframe-${idx + 1}.png` : undefined,
      fx: { ...DEFAULT_SCENE_FX, filterPreset: 'cinematic' },
    }));
    onImportToTimeline(converted, projectTitle);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Story Input Controls */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-500" />
              <span>AI Storyboard &amp; Script-to-Scenes</span>
            </h3>
            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold uppercase">
              Free Gemini
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setGenerationMode('storyboard')}
              className={`min-h-[36px] rounded-xl border text-xs font-semibold transition-colors ${
                generationMode === 'storyboard'
                  ? 'border-violet-500 bg-violet-600/15 text-violet-700 dark:text-violet-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
              }`}
            >
              Story → Storyboard
            </button>
            <button
              type="button"
              onClick={() => setGenerationMode('script')}
              className={`min-h-[36px] rounded-xl border text-xs font-semibold transition-colors ${
                generationMode === 'script'
                  ? 'border-violet-500 bg-violet-600/15 text-violet-700 dark:text-violet-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
              }`}
            >
              Script → Timeline Scenes
            </button>
          </div>

          <textarea
            value={story}
            onChange={(e) => setStory(e.target.value)}
            rows={4}
            placeholder={
              generationMode === 'script'
                ? 'Paste dialogue, voiceover script, or reel beats to split automatically into timed scenes…'
                : 'Write a story, reel idea, or product concept in English, Hindi, or Hinglish…'
            }
            className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
          />

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-slate-500">Scene Count</span>
              <select
                value={String(sceneCount)}
                onChange={(e) => setSceneCount(Number(e.target.value))}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
              >
                {[2, 3, 4, 5, 6, 8].map((n) => (
                  <option key={n} value={String(n)}>
                    {n} Scenes
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">Language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'auto' | 'en' | 'hi' | 'bho')}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
              >
                <option value="auto">Auto (EN / HI / BHO)</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="en">English</option>
                <option value="bho">Bhojpuri (भोजपुरी)</option>
              </select>
            </label>
          </div>

          <label className="flex items-center justify-between gap-2 text-xs font-medium cursor-pointer rounded-xl bg-slate-50 dark:bg-[#141122] p-3 border border-slate-200 dark:border-white/10">
            <span>Inject Character Profiles ({characters.length}) for consistency</span>
            <input
              type="checkbox"
              checked={includeChars}
              onChange={(e) => setIncludeChars(e.target.checked)}
              className="w-4 h-4 accent-violet-600"
            />
          </label>

          {error && (
            <div className="space-y-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {quotaLockInfo && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-500/20">
                  <span className="text-[11px] font-mono">
                    Next Reset: {formatExactResetTime(quotaLockInfo.resetAtIso, quotaLockInfo.retryAfterSec).exactTimeLabel}{' '}
                    ({formatExactResetTime(quotaLockInfo.resetAtIso, quotaLockInfo.retryAfterSec).countdownLabel})
                  </span>
                  {quotaLockInfo.pendingAction && quotaLockInfo.pendingPayload && (
                    <button
                      type="button"
                      onClick={() => {
                        enqueueVideoAiTask({
                          type: quotaLockInfo.pendingAction!,
                          label: quotaLockInfo.pendingLabel || 'Queued AI Storyboard Task',
                          payload: quotaLockInfo.pendingPayload!,
                          resetAtIso: formatExactResetTime(quotaLockInfo.resetAtIso, quotaLockInfo.retryAfterSec).resolvedIso || undefined,
                          errorReason: error,
                        });
                        setQuotaLockInfo(null);
                        setNotice('Task saved to AI Reset Queue (visible in AI Tools → Providers & Queue).');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold"
                    >
                      Queue Task for Quota Reset
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {notice && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{notice}</span>
              </div>
              {lastCachedHit && (
                <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold uppercase shrink-0">
                  Cached
                </span>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerateStructuredStoryboard()}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                <span>{busy ? 'Breaking Down Story…' : 'Generate Multi-Scene Storyboard'}</span>
              </button>
              <button
                type="button"
                disabled={enhanceBusy}
                onClick={() => void handleEnhanceConceptPrompt()}
                className="min-h-[44px] px-3 rounded-xl border border-violet-500/40 text-violet-600 dark:text-violet-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                title="Expand short idea into cinematic visual prompt"
              >
                {enhanceBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                <span>Enhance Prompt</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleOfflineLocalSplit}
                className="flex-1 min-h-[38px] px-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                title="Splits lines/sentences locally with zero AI quota"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Offline Local Split (Zero AI)</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerateLegacyMasterSpec()}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                Master Spec
              </button>
            </div>
          </div>
        </div>

        {/* Structured Storyboard Cards */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-white/10">
            <div>
              <h3 className="text-base font-bold">{projectTitle}</h3>
              <p className="text-xs text-slate-500">
                {storyboardScenes.length > 0
                  ? `${storyboardScenes.length} scenes · Total ${storyboardScenes.reduce((a, s) => a + s.durationSec, 0).toFixed(1)}s`
                  : 'Convert any story into editable scenes, camera directions, and AI image prompts.'}
              </p>
            </div>
            {storyboardScenes.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={batchStillsBusy}
                  onClick={() => void handleGenerateAllStills()}
                  className="min-h-[36px] px-2.5 rounded-lg border border-violet-500/40 text-violet-600 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                >
                  {batchStillsBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                  <span>Generate All Stills (HF)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPreviewModal((p) => !p)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{showPreviewModal ? 'Edit View' : 'Preview'}</span>
                </button>
                <button
                  type="button"
                  onClick={exportStoryboardMarkdown}
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.MD</span>
                </button>
                <button
                  type="button"
                  onClick={exportStoryboardJson}
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.JSON</span>
                </button>
                <button
                  type="button"
                  onClick={sendToFlowTimeline}
                  className="min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Load into Flow Editor</span>
                </button>
              </div>
            )}
          </div>

          {storyboardScenes.length === 0 ? (
            rawPromptMarkdown ? (
              <MarkdownRenderer content={rawPromptMarkdown} />
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/10 p-8 text-center text-xs text-slate-500">
                Enter your story on the left and click <strong>Generate Multi-Scene Storyboard</strong> to create shot descriptions, camera directions, image prompts, and durations.
              </div>
            )
          ) : showPreviewModal ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {storyboardScenes.map((sc, idx) => (
                <div
                  key={sc.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>
                      Shot #{idx + 1}: {sc.title}
                    </span>
                    <span className="font-mono text-violet-500">{sc.durationSec}s</span>
                  </div>
                  {sc.generatedImageUrl && (
                    <img
                      src={sc.generatedImageUrl}
                      alt={sc.title}
                      className="w-full h-32 object-cover rounded-lg"
                    />
                  )}
                  <p className="text-xs text-slate-600 dark:text-slate-300">{sc.description}</p>
                  <div className="text-[11px] text-violet-600 dark:text-violet-300 font-medium">
                    Camera: {sc.cameraDirection} ({sc.cameraPreset})
                  </div>
                  <div className="text-[11px] italic text-slate-500">“{sc.subtitle}”</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {storyboardScenes.map((sc, idx) => (
                <div
                  key={sc.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="px-2 py-0.5 rounded bg-violet-600 text-white text-[10px] font-bold">
                        #{idx + 1}
                      </span>
                      <input
                        type="text"
                        value={sc.title}
                        onChange={(e) => updateScene(sc.id, { title: e.target.value })}
                        className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-xs font-bold"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Move storyboard scene ${idx + 1} up`}
                        disabled={idx === 0}
                        onClick={() => moveScene(idx, -1)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move storyboard scene ${idx + 1} down`}
                        disabled={idx === storyboardScenes.length - 1}
                        onClick={() => moveScene(idx, 1)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-[11px] text-slate-500">Scene Description</span>
                      <textarea
                        rows={2}
                        value={sc.description}
                        onChange={(e) => updateScene(sc.id, { description: e.target.value })}
                        className="mt-1 w-full p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] text-slate-500">Image Generation Prompt</span>
                      <textarea
                        rows={2}
                        value={sc.imagePrompt}
                        onChange={(e) => updateScene(sc.id, { imagePrompt: e.target.value })}
                        className="mt-1 w-full p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-xs"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                    <label className="block">
                      <span className="text-[11px] text-slate-500 flex items-center gap-1">
                        <Camera className="w-3 h-3" /> Camera Direction
                      </span>
                      <input
                        type="text"
                        value={sc.cameraDirection}
                        onChange={(e) => updateScene(sc.id, { cameraDirection: e.target.value })}
                        className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] text-slate-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Duration (sec)
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        step={0.5}
                        value={sc.durationSec}
                        onChange={(e) => updateScene(sc.id, { durationSec: Math.max(1, Number(e.target.value) || 3) })}
                        className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-xs"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={keyframeBusyId === sc.id}
                      onClick={() => void handleGenerateKeyframeForScene(sc)}
                      className="min-h-[34px] px-2.5 rounded-lg border border-violet-500/40 text-violet-600 dark:text-violet-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      {keyframeBusyId === sc.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5" />
                      )}
                      <span>{sc.generatedImageUrl ? 'Regenerate Still' : 'AI Start Still (HF)'}</span>
                    </button>
                  </div>

                  {sc.generatedImageUrl && (
                    <img
                      src={sc.generatedImageUrl}
                      alt={sc.title}
                      className="max-h-32 rounded-lg border border-slate-200 dark:border-white/10 object-cover"
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <MediaJobQueuePanel lane="video" title="Background Video Storyboard & Job Queue" />
    </div>
  );
};
