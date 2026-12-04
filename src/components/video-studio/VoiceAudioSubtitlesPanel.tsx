import React, { useRef, useState } from 'react';
import {
  Volume2,
  Upload,
  Music2,
  Subtitles,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Download,
  Mic,
  Scissors,
  Sparkles,
  Play,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { formatStudioFriendlyError, parseApiJson } from '../../utils/chatDiagnostics';
import { apiUrl } from '../../utils/apiConfig';
import type { SupportedVoice } from '../../types/aayush';
import {
  SfxPreset,
  TimelineAudioMix,
  triggerBrowserBlobDownload,
  VideoScene,
} from '../../utils/localVideoEngine';
import { buildSrtFromScenes } from '../../utils/videoProjectStorage';

interface VoiceAudioSubtitlesPanelProps {
  viewMode?: 'audio' | 'captions' | 'all';
  activeScene: VideoScene | null;
  activeSceneIndex: number;
  scenes: VideoScene[];
  audioMix: TimelineAudioMix;
  onUpdateAudioMix: (patch: Partial<TimelineAudioMix>) => void;
  onAttachVoiceToActiveScene: (url: string, name: string) => void;
  onSetActiveSceneSfx: (sfx: SfxPreset) => void;
  onApplySubtitleToActiveScene: (text: string) => void;
  onUpdateActiveScene?: (patch: Partial<VideoScene>) => void;
  onAddAudioAsset: (url: string, name: string, mimeType: string) => void;
}

const VOICES: SupportedVoice[] = ['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'];
const SFX_LIST: { id: SfxPreset; label: string }[] = [
  { id: 'none', label: 'No SFX' },
  { id: 'whoosh', label: 'Transition Whoosh' },
  { id: 'chime', label: 'UI Sparkle Chime' },
  { id: 'impact', label: 'Cinematic Bass Hit' },
  { id: 'ambient', label: 'Warm Ambient Pad' },
];

export const VoiceAudioSubtitlesPanel: React.FC<VoiceAudioSubtitlesPanelProps> = ({
  viewMode = 'all',
  activeScene,
  activeSceneIndex,
  scenes,
  audioMix,
  onUpdateAudioMix,
  onAttachVoiceToActiveScene,
  onSetActiveSceneSfx,
  onApplySubtitleToActiveScene,
  onUpdateActiveScene,
  onAddAudioAsset,
}) => {
  const { canMakeFreeAiCall, trackUsage, logAppError } = useApp();

  // Hindi & English TTS
  const [ttsText, setTtsText] = useState(
    () => activeScene?.subtitle || 'नमस्ते! AAYUSH AI Video Studio में आपका स्वागत है।'
  );
  const [voice, setVoice] = useState<SupportedVoice>('Zephyr');
  const [ttsStyle, setTtsStyle] = useState('Warm, clear creator narration');
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);
  const [ttsBusy, setTtsBusy] = useState(false);

  // Live Microphone Voice-Over Recording
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [micSec, setMicSec] = useState(0);
  const [recordedMicUrl, setRecordedMicUrl] = useState<string | null>(null);
  const [recordedMicName, setRecordedMicName] = useState('');
  const micRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micTimerRef = useRef<number | null>(null);

  // User Voice Upload & Speech Transcription
  const [uploadedAudioUrl, setUploadedAudioUrl] = useState<string | null>(null);
  const [uploadedAudioName, setUploadedAudioName] = useState('');
  const [transcriptOutput, setTranscriptOutput] = useState('');
  const [transcribeBusy, setTranscribeBusy] = useState(false);

  // BGM Duration for Trimmer
  const [bgmDurationSec, setBgmDurationSec] = useState(0);

  // AI Subtitles (.SRT)
  const [subNotes, setSubNotes] = useState('');
  const [subLanguage, setSubLanguage] = useState<'auto' | 'en' | 'hi' | 'bho'>('auto');
  const [subOutput, setSubOutput] = useState('');
  const [subBusy, setSubBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const voiceFileRef = useRef<HTMLInputElement | null>(null);
  const bgmFileRef = useRef<HTMLInputElement | null>(null);

  const stopMicStream = () => {
    if (micTimerRef.current) {
      window.clearInterval(micTimerRef.current);
      micTimerRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
  };

  const handleToggleMicRecord = async () => {
    if (isRecordingMic) {
      try {
        micRecorderRef.current?.stop();
      } catch {
        stopMicStream();
      }
      setIsRecordingMic(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is not supported in this browser.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        stopMicStream();
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          const name = `mic-voiceover-${Date.now().toString(36)}.webm`;
          setRecordedMicUrl(url);
          setRecordedMicName(name);
          onAddAudioAsset(url, name, blob.type || 'audio/webm');
          setNotice(`Recorded voice-over (${micSec}s). Preview below or attach directly to Scene #${activeSceneIndex + 1}.`);
        } else {
          setError('Microphone recording was empty. Speak closer to the mic and try again.');
        }
        setIsRecordingMic(false);
      };
      micRecorderRef.current = recorder;
      setMicSec(0);
      recorder.start(250);
      setIsRecordingMic(true);
      micTimerRef.current = window.setInterval(() => {
        setMicSec((s) => s + 1);
      }, 1000);
    } catch (err) {
      stopMicStream();
      setIsRecordingMic(false);
      setError(
        err instanceof Error
          ? `Microphone permission or capture error: ${err.message}`
          : 'Unable to access microphone. Allow microphone permissions and try again.'
      );
    }
  };

  const handleGenerateTts = async () => {
    if (!ttsText.trim()) {
      setError('Enter Hindi or English narration text first.');
      return;
    }
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Free daily quota reached.');
      return;
    }
    setTtsBusy(true);
    setError(null);
    setNotice(null);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/audio/tts'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: ttsText.trim(),
          voice,
          style: ttsStyle.trim(),
        }),
      });
      const { data } = await parseApiJson<{ audioDataUrl?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data?.audioDataUrl) {
        throw new Error(formatStudioFriendlyError(data?.error || 'TTS failed.', resp.status, data?.code));
      }
      setTtsAudioUrl(data.audioDataUrl);
      onAddAudioAsset(data.audioDataUrl, `tts-${voice.toLowerCase()}.wav`, 'audio/wav');
      setNotice(`Generated ${voice} narration audio. Click "Attach to Scene #${activeSceneIndex + 1}" to sync with video export.`);
      await trackUsage('audio', 'gemini-3.8-flash-lite-tts', 'success', performance.now() - t0);
    } catch (err) {
      const msg = formatStudioFriendlyError(err);
      setError(msg);
      await logAppError('video', 'VIDEO_TTS_ERR', msg);
    } finally {
      setTtsBusy(false);
    }
  };

  const handleBrowserSpeechPreview = () => {
    if (!ttsText.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setError('Web Speech API preview is not supported in this browser.');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(ttsText.trim());
    utter.lang = /[\u0900-\u097F]/.test(ttsText) ? 'hi-IN' : 'en-US';
    window.speechSynthesis.speak(utter);
    setNotice('Playing instant browser Web Speech preview (offline-capable).');
  };

  const handleVoiceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 7 * 1024 * 1024) {
      setError('Uploaded audio must be under 7 MB for transcription.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setUploadedAudioUrl(dataUrl);
      setUploadedAudioName(file.name);
      onAddAudioAsset(dataUrl, file.name, file.type || 'audio/mpeg');
      setNotice(`Loaded audio "${file.name}". You can attach it to a scene or transcribe it.`);
    };
    reader.readAsDataURL(file);
  };

  const handleTranscribeUploaded = async () => {
    if (!uploadedAudioUrl) {
      setError('Upload a voice or audio clip first.');
      return;
    }
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Free quota reached.');
      return;
    }
    setTranscribeBusy(true);
    setError(null);
    const t0 = performance.now();
    try {
      const [header, b64] = uploadedAudioUrl.split(',');
      const mimeMatch = header.match(/data:([^;]+)/);
      const resp = await fetch(apiUrl('/api/ai/audio/transcribe'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: b64,
          mimeType: mimeMatch?.[1] || 'audio/mpeg',
          mode: 'transcribe',
        }),
      });
      const { data } = await parseApiJson<{ text?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data?.text) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Transcription failed.', resp.status, data?.code));
      }
      setTranscriptOutput(data.text);
      setSubNotes(data.text);
      setNotice('Audio transcribed! Sent transcript to Subtitle Generator.');
      await trackUsage('audio', 'gemini-3.5-transcribe', 'success', performance.now() - t0);
    } catch (err) {
      setError(formatStudioFriendlyError(err));
    } finally {
      setTranscribeBusy(false);
    }
  };

  const handleBgmUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    onUpdateAudioMix({
      bgmUrl: url,
      bgmName: file.name,
      bgmTrimStartSec: 0,
      bgmTrimEndSec: 0,
    });
    onAddAudioAsset(url, file.name, file.type || 'audio/mpeg');
    setNotice(`Background music "${file.name}" attached to Flow Timeline audio track.`);
  };

  const playSfxPreview = (preset: SfxPreset) => {
    if (preset === 'none') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    if (preset === 'chime') {
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0.001, now + i * 0.08);
        g.gain.exponentialRampToValueAtTime(0.2, now + i * 0.08 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.45);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.5);
      });
    } else if (preset === 'impact') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.4);
      g.gain.setValueAtTime(0.35, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.5);
    } else {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.3);
      g.gain.setValueAtTime(0.01, now);
      g.gain.exponentialRampToValueAtTime(0.18, now + 0.15);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.5);
    }
    window.setTimeout(() => void ctx.close().catch(() => {}), 900);
  };

  const handleGenerateSubtitles = async () => {
    const sourceText = subNotes.trim() || scenes.map((s, i) => `${i + 1}. ${s.title}: ${s.subtitle}`).join('\n');
    if (!sourceText) {
      setError('Enter dialogue/notes first.');
      return;
    }
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Free quota reached.');
      return;
    }
    setSubBusy(true);
    setError(null);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/video/subtitles'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcriptOrNotes: sourceText,
          language: subLanguage,
          durationSec: Math.round(scenes.reduce((a, s) => a + s.durationSec, 0)) || 20,
        }),
      });
      const { data } = await parseApiJson<{ text?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data?.text) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Subtitle generation failed.', resp.status, data?.code));
      }
      setSubOutput(data.text);
      await trackUsage('video', 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      setError(formatStudioFriendlyError(err));
    } finally {
      setSubBusy(false);
    }
  };

  const downloadSrtFromTimeline = () => {
    const srt = buildSrtFromScenes(scenes);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const res = triggerBrowserBlobDownload(blob, 'aayush-flow-captions.srt');
    if (!res.ok) setError(res.error);
    else setNotice('Downloaded aayush-flow-captions.srt directly from your Flow Timeline.');
  };

  const downloadAiSrt = () => {
    if (!subOutput.trim()) return;
    const match = subOutput.match(/```(?:srt)?\n([\s\S]*?)```/i);
    const content = match ? match[1].trim() : subOutput;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const res = triggerBrowserBlobDownload(blob, 'aayush-subtitles.srt');
    if (!res.ok) setError(res.error);
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {viewMode !== 'captions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Hindi & English Neural TTS + Live Mic Voice-Over + Scene SFX Sync */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-violet-500" />
                <span>Hindi &amp; English AI Voiceover (TTS)</span>
              </h3>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                FREE GEMINI TTS
              </span>
            </div>

            <textarea
              rows={3}
              value={ttsText}
              onChange={(e) => setTtsText(e.target.value)}
              placeholder="Write Hindi (हिन्दी) or English voiceover script…"
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-slate-500">Voice Persona</span>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value as SupportedVoice)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
                >
                  {VOICES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-slate-500">Delivery Style</span>
                <input
                  type="text"
                  value={ttsStyle}
                  onChange={(e) => setTtsStyle(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={ttsBusy}
                onClick={() => void handleGenerateTts()}
                className="flex-1 min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {ttsBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>{ttsBusy ? 'Synthesizing Speech…' : 'Generate Neural Voice'}</span>
              </button>
              <button
                type="button"
                onClick={handleBrowserSpeechPreview}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Browser Speech</span>
              </button>
            </div>

            {ttsAudioUrl && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2.5">
                <audio controls src={ttsAudioUrl} className="w-full" />
                <button
                  type="button"
                  disabled={!activeScene}
                  onClick={() => {
                    onAttachVoiceToActiveScene(ttsAudioUrl, `TTS (${voice})`);
                    setNotice(`Synced TTS Voiceover to Scene #${activeSceneIndex + 1}! It will mix automatically into WebM export.`);
                  }}
                  className="w-full min-h-[38px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-40"
                >
                  Attach Voiceover to Active Scene (#{activeSceneIndex + 1})
                </button>
              </div>
            )}

            {/* Live Microphone Voice-Over Recording */}
            <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <Mic className={`w-4 h-4 ${isRecordingMic ? 'text-rose-500 animate-pulse' : 'text-violet-500'}`} />
                  <span>Record Live Mic Voice-Over</span>
                </span>
                {isRecordingMic && (
                  <span className="text-[11px] font-mono text-rose-500 font-bold">REC {micSec}s</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => void handleToggleMicRecord()}
                className={`w-full min-h-[40px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 ${
                  isRecordingMic
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'border border-violet-500/40 text-violet-600 dark:text-violet-300 hover:bg-violet-500/10'
                }`}
              >
                <Mic className="w-4 h-4" />
                <span>{isRecordingMic ? `Stop Mic Recording (${micSec}s)` : 'Start Voice-Over Recording'}</span>
              </button>
              {recordedMicUrl && (
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3 space-y-2">
                  <audio controls src={recordedMicUrl} className="w-full" />
                  <button
                    type="button"
                    disabled={!activeScene}
                    onClick={() => {
                      onAttachVoiceToActiveScene(recordedMicUrl, recordedMicName || 'Mic Voiceover');
                      setNotice(`Attached mic recording to Scene #${activeSceneIndex + 1}.`);
                    }}
                    className="w-full min-h-[36px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-40"
                  >
                    Attach Mic Recording to Scene #{activeSceneIndex + 1}
                  </button>
                </div>
              )}
            </div>

            {/* Scene SFX Sync */}
            <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Scene #{activeSceneIndex + 1} Sound Effect (Web Audio SFX)</span>
                <span className="font-mono text-violet-500">{activeScene?.sfxPreset || 'none'}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SFX_LIST.map((sfx) => (
                  <button
                    key={sfx.id}
                    type="button"
                    disabled={!activeScene}
                    onClick={() => {
                      onSetActiveSceneSfx(sfx.id);
                      playSfxPreview(sfx.id);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold ${
                      (activeScene?.sfxPreset || 'none') === sfx.id
                        ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    {sfx.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Background Music Upload + Trimmer & User Audio Upload + Transcription */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-5">
            {/* Background Music Track & Trimming */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Music2 className="w-4 h-4 text-violet-500" />
                  <span>Background Music &amp; Trimming</span>
                </h3>
                <input
                  ref={bgmFileRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleBgmUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => bgmFileRef.current?.click()}
                  className="min-h-[36px] px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload BGM</span>
                </button>
              </div>

              {audioMix.bgmUrl ? (
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold truncate">{audioMix.bgmName || 'Background Track'}</span>
                    <button
                      type="button"
                      onClick={() => onUpdateAudioMix({ bgmUrl: undefined, bgmName: undefined })}
                      className="text-rose-500 text-[11px] font-semibold"
                    >
                      Remove
                    </button>
                  </div>
                  <audio
                    controls
                    src={audioMix.bgmUrl}
                    onLoadedMetadata={(e) => {
                      const dur = e.currentTarget.duration || 0;
                      setBgmDurationSec(dur);
                      if (!audioMix.bgmTrimEndSec) {
                        onUpdateAudioMix({ bgmTrimEndSec: Math.round(dur * 10) / 10 });
                      }
                    }}
                    className="w-full"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                    <label className="block">
                      <span className="text-slate-500">BGM Volume ({Math.round(audioMix.bgmVolume * 100)}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={audioMix.bgmVolume}
                        onChange={(e) => onUpdateAudioMix({ bgmVolume: Number(e.target.value) })}
                        className="w-full accent-violet-600"
                      />
                    </label>
                    <label className="block">
                      <span className="text-slate-500 flex items-center gap-1">
                        <Scissors className="w-3 h-3" /> Trim Start ({audioMix.bgmTrimStartSec.toFixed(1)}s)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, bgmDurationSec)}
                        step={0.5}
                        value={audioMix.bgmTrimStartSec}
                        onChange={(e) => onUpdateAudioMix({ bgmTrimStartSec: Number(e.target.value) })}
                        className="w-full accent-violet-600"
                      />
                    </label>
                    <label className="block">
                      <span className="text-slate-500 flex items-center gap-1">
                        <Scissors className="w-3 h-3" /> Trim End ({(audioMix.bgmTrimEndSec || bgmDurationSec).toFixed(1)}s)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, bgmDurationSec)}
                        step={0.5}
                        value={audioMix.bgmTrimEndSec || bgmDurationSec}
                        onChange={(e) => onUpdateAudioMix({ bgmTrimEndSec: Number(e.target.value) })}
                        className="w-full accent-violet-600"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 rounded-xl border border-dashed border-slate-200 dark:border-white/10 p-4">
                  Upload an MP3/WAV/AAC background track from your device. Trim start/end points &amp; mix volume right into your exported video.
                </p>
              )}
            </div>

            {/* User Audio Upload + Gemini Speech Transcription */}
            <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Mic className="w-4 h-4 text-violet-500" />
                  <span>Upload Audio &amp; Transcribe (HI / EN / BHO)</span>
                </h3>
                <input
                  ref={voiceFileRef}
                  type="file"
                  accept="audio/*"
                  onChange={(e) => void handleVoiceUpload(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => voiceFileRef.current?.click()}
                  className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Speech Audio</span>
                </button>
              </div>

              {uploadedAudioUrl && (
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3 space-y-2">
                  <div className="text-xs font-semibold truncate">{uploadedAudioName}</div>
                  <audio controls src={uploadedAudioUrl} className="w-full" />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={transcribeBusy}
                      onClick={() => void handleTranscribeUploaded()}
                      className="min-h-[36px] px-3 rounded-lg bg-violet-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {transcribeBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mic className="w-3.5 h-3.5" />}
                      <span>Transcribe Speech</span>
                    </button>
                    <button
                      type="button"
                      disabled={!activeScene}
                      onClick={() => {
                        onAttachVoiceToActiveScene(uploadedAudioUrl, uploadedAudioName);
                        setNotice(`Attached "${uploadedAudioName}" to Scene #${activeSceneIndex + 1}.`);
                      }}
                      className="min-h-[36px] px-3 rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
                    >
                      Attach to Scene #{activeSceneIndex + 1}
                    </button>
                  </div>
                </div>
              )}

              {transcriptOutput && (
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3 space-y-2 text-xs">
                  <div className="font-bold">Transcript:</div>
                  <p className="text-slate-600 dark:text-slate-300">{transcriptOutput}</p>
                  <button
                    type="button"
                    disabled={!activeScene}
                    onClick={() => {
                      onApplySubtitleToActiveScene(transcriptOutput.slice(0, 180));
                      setNotice(`Applied transcript as caption on Scene #${activeSceneIndex + 1}.`);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-[11px] font-semibold"
                  >
                    Apply to Active Scene Caption
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {viewMode !== 'audio' && (
        <div className="space-y-5">
          {viewMode === 'captions' && activeScene && onUpdateActiveScene && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold">
                  Active Scene #{activeSceneIndex + 1} Caption &amp; Language Style
                </h3>
                <span className="text-[11px] text-slate-500">Live edits render in video export</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="sm:col-span-2 block">
                  <span className="text-xs text-slate-500">Title Overlay (Hindi / English)</span>
                  <input
                    type="text"
                    value={activeScene.title}
                    onChange={(e) => onUpdateActiveScene({ title: e.target.value })}
                    className="mt-1 w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-slate-500">Caption Layout</span>
                  <select
                    value={activeScene.captionPosition}
                    onChange={(e) =>
                      onUpdateActiveScene({
                        captionPosition: e.target.value as 'bottom' | 'center' | 'split',
                      })
                    }
                    className="mt-1 w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                  >
                    <option value="bottom">Bottom Pill</option>
                    <option value="center">Center Card</option>
                    <option value="split">Split Title/Subtitle</option>
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="text-xs text-slate-500">Subtitle Line (Devanagari &amp; Latin Supported)</span>
                <textarea
                  rows={2}
                  value={activeScene.subtitle}
                  onChange={(e) => onUpdateActiveScene({ subtitle: e.target.value })}
                  className="mt-1 w-full p-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
                />
              </label>
            </div>
          )}

          {/* Preserved & Upgraded AI Subtitles (.SRT) Section */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Subtitles className="w-4 h-4 text-violet-500" />
                <span>AI Subtitle Generator &amp; Timeline .SRT</span>
              </h3>
              <textarea
                value={subNotes}
                onChange={(e) => setSubNotes(e.target.value)}
                rows={4}
                placeholder="Paste dialogue/narration or leave blank to auto-use your Flow Timeline scene captions…"
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
              <select
                value={subLanguage}
                onChange={(e) => setSubLanguage(e.target.value as 'auto' | 'en' | 'hi' | 'bho')}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
              >
                <option value="auto">Auto (EN / HI / BHO)</option>
                <option value="en">English Subtitles</option>
                <option value="hi">Hindi Subtitles</option>
                <option value="bho">Bhojpuri Subtitles</option>
              </select>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={subBusy}
                  onClick={() => void handleGenerateSubtitles()}
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  {subBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Subtitles className="w-4 h-4" />}
                  <span>Generate AI .SRT</span>
                </button>
                <button
                  type="button"
                  onClick={downloadSrtFromTimeline}
                  className="min-h-[42px] px-3 rounded-xl border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Timeline .SRT</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 min-h-[280px]">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold">Generated .SRT Subtitles</h3>
                {subOutput && (
                  <button
                    type="button"
                    onClick={downloadAiSrt}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .SRT</span>
                  </button>
                )}
              </div>
              {subOutput ? (
                <MarkdownRenderer content={subOutput} />
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Generate AI-timed .SRT subtitles from dialogue notes or click <strong>Export Timeline .SRT</strong> to export captions directly from your current Flow scenes.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
