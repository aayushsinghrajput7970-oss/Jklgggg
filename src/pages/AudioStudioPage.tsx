import React, { useRef, useState } from 'react';
import {
  Volume2,
  Mic,
  Square,
  Upload,
  Download,
  Lock,
  Loader2,
  AlertCircle,
  Podcast,
  Waves,
  Layers,
  CheckCircle2,
  Music2,
} from 'lucide-react';
import { auth } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { MediaJobQueuePanel } from '../components/MediaJobQueuePanel';
import { formatStudioFriendlyError, parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';
import type { SupportedVoice } from '../types/aayush';

type SfxPreset = 'chime' | 'whoosh' | 'retro' | 'ambient';

function audioBufferToWavDataUrl(buffer: AudioBuffer): string {
  const numChannels = 1;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const byteLength = samples.length * 2;
  const wav = new ArrayBuffer(44 + byteLength);
  const view = new DataView(wav);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + byteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, byteLength, true);

  let pos = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(pos, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    pos += 2;
  }

  let bin = '';
  const bytes = new Uint8Array(wav);
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(bin)}`;
}

export const AudioStudioPage: React.FC = () => {
  const { canMakeFreeAiCall, trackUsage, logAppError, paidGates, refreshGatewayStatus } = useApp();

  const [tab, setTab] = useState<'tts' | 'podcast' | 'stt' | 'music'>('tts');
  const [ttsText, setTtsText] = useState('');
  const [secondText, setSecondText] = useState('');
  const [dualSpeaker, setDualSpeaker] = useState(false);
  const [voice, setVoice] = useState<SupportedVoice>('Zephyr');
  const [secondVoice, setSecondVoice] = useState<SupportedVoice>('Kore');
  const [style, setStyle] = useState('');
  const [voiceConsent, setVoiceConsent] = useState(true);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);

  // Podcast generator
  const [podcastTopic, setPodcastTopic] = useState('');
  const [podcastScript, setPodcastScript] = useState('');

  // STT
  const [sttMode, setSttMode] = useState<'transcribe' | 'analyze'>('transcribe');
  const [sttResult, setSttResult] = useState('');
  const [recording, setRecording] = useState(false);

  // Local Procedural SFX Synthesizer & Cloud Music Queue
  const [sfxUrl, setSfxUrl] = useState<string | null>(null);
  const [musicPrompt, setMusicPrompt] = useState('');
  const [musicModel, setMusicModel] = useState<'lyria-3-clip-preview' | 'lyria-3-pro-preview'>('lyria-3-clip-preview');
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);
  const [queueRefresh, setQueueRefresh] = useState(0);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const handleSynthesize = async () => {
    if (!ttsText.trim()) {
      setError('Enter text to generate speech.');
      return;
    }
    if (style.trim() && !voiceConsent) {
      setError('Confirm authorized voice style usage before synthesizing custom delivery.');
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
    const usedModel = dualSpeaker ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';

    try {
      const resp = await fetch(apiUrl('/api/ai/audio/tts'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: ttsText,
          voice,
          style,
          dualSpeaker,
          secondText,
          secondVoice,
        }),
      });
      const { data } = await parseApiJson<{ audioDataUrl?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data?.audioDataUrl) {
        throw new Error(formatStudioFriendlyError(data?.error || 'TTS synthesis failed.', resp.status, data?.code));
      }
      setAudioDataUrl(data.audioDataUrl);
      await trackUsage('audio', usedModel, 'success', performance.now() - t0);
    } catch (err) {
      const msg = formatStudioFriendlyError(err);
      setError(msg);
      await trackUsage('audio', usedModel, 'error', performance.now() - t0);
      await logAppError('audio', 'TTS_ERROR', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleGeneratePodcastScript = async () => {
    if (!podcastTopic.trim()) return;
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Free quota reached.');
      return;
    }
    setBusy(true);
    setError(null);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/studio-tools'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool: 'podcast_script', prompt: podcastTopic.trim() }),
      });
      const { data } = await parseApiJson<{ text?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data) {
        throw new Error(
          formatStudioFriendlyError(data?.error || 'Podcast script generation failed.', resp.status, data?.code)
        );
      }
      setPodcastScript(data.text || '');
      await trackUsage('audio', 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      setError(formatStudioFriendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const sendPodcastToTts = () => {
    if (!podcastScript.trim()) return;
    const lines = podcastScript
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    const hostLines = lines.filter((l) => /^Host\s*1/i.test(l)).slice(0, 3).join(' ');
    const guestLines = lines.filter((l) => /^Host\s*2/i.test(l)).slice(0, 3).join(' ');
    setDualSpeaker(true);
    setTtsText(hostLines || podcastScript.slice(0, 450));
    setSecondText(guestLines || 'Great insight! Tell our listeners more about how this works.');
    setTab('tts');
  };

  const generateLocalSfx = async (preset: SfxPreset) => {
    const sampleRate = 24000;
    const durationSec = preset === 'ambient' ? 2.5 : 0.9;
    const offline = new OfflineAudioContext(1, Math.floor(sampleRate * durationSec), sampleRate);

    if (preset === 'chime') {
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = offline.createOscillator();
        const gain = offline.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = i * 0.09;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.25, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
        osc.connect(gain);
        gain.connect(offline.destination);
        osc.start(start);
        osc.stop(start + 0.7);
      });
    } else if (preset === 'retro') {
      const osc = offline.createOscillator();
      const gain = offline.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(440, 0);
      osc.frequency.exponentialRampToValueAtTime(880, 0.2);
      gain.gain.setValueAtTime(0.18, 0);
      gain.gain.exponentialRampToValueAtTime(0.001, 0.4);
      osc.connect(gain);
      gain.connect(offline.destination);
      osc.start(0);
      osc.stop(0.42);
    } else if (preset === 'whoosh') {
      const bufferSize = sampleRate * 0.9;
      const noiseBuf = offline.createBuffer(1, bufferSize, sampleRate);
      const out = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) out[i] = Math.random() * 2 - 1;
      const src = offline.createBufferSource();
      src.buffer = noiseBuf;
      const filter = offline.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(220, 0);
      filter.frequency.exponentialRampToValueAtTime(2200, 0.45);
      filter.frequency.exponentialRampToValueAtTime(300, 0.9);
      const gain = offline.createGain();
      gain.gain.setValueAtTime(0.01, 0);
      gain.gain.linearRampToValueAtTime(0.35, 0.45);
      gain.gain.linearRampToValueAtTime(0.001, 0.9);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(offline.destination);
      src.start();
    } else {
      [220, 277.18, 329.63].forEach((freq) => {
        const osc = offline.createOscillator();
        const gain = offline.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.01, 0);
        gain.gain.linearRampToValueAtTime(0.12, 0.6);
        gain.gain.linearRampToValueAtTime(0.001, 2.5);
        osc.connect(gain);
        gain.connect(offline.destination);
        osc.start(0);
        osc.stop(2.5);
      });
    }

    const rendered = await offline.startRendering();
    setSfxUrl(audioBufferToWavDataUrl(rendered));
  };

  const submitAudioForStt = async (base64: string, mimeType: string) => {
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Free quota reached.');
      return;
    }
    setBusy(true);
    setError(null);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/audio/transcribe'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64: base64, mimeType, mode: sttMode }),
      });
      const { data } = await parseApiJson<{ text?: string; model?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data) {
        throw new Error(
          formatStudioFriendlyError(data?.error || 'Audio processing failed.', resp.status, data?.code)
        );
      }
      setSttResult(data.text || '');
      await trackUsage('audio', data.model || 'gemini-3.5-transcribe', 'success', performance.now() - t0);
    } catch (err) {
      const msg = formatStudioFriendlyError(err);
      setError(msg);
      await trackUsage('audio', 'gemini-3.5-transcribe', 'error', performance.now() - t0);
      await logAppError('audio', 'STT_ERROR', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 7 * 1024 * 1024) {
      setError('Audio file must be under 7 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const base64 = res.includes(',') ? res.split(',')[1] : res;
      void submitAudioForStt(base64, file.type || 'audio/mp3');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const toggleRecording = async () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result || '');
          const base64 = res.includes(',') ? res.split(',')[1] : res;
          void submitAudioForStt(base64, blob.type || 'audio/webm');
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setError('Microphone permission denied or unavailable.');
    }
  };

  const handleQueueAudioJob = async (kind: 'tts' | 'music') => {
    const promptToSend = kind === 'tts' ? ttsText.trim() : musicPrompt.trim();
    if (!promptToSend) {
      setError(kind === 'tts' ? 'Enter text to queue for speech synthesis.' : 'Enter a music prompt to queue.');
      return;
    }
    setQueueBusy(true);
    setError(null);
    setQueueNotice(null);
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => undefined) : undefined;
      const resp = await fetch(apiUrl('/api/ai/jobs/audio'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          jobKind: kind,
          prompt: promptToSend,
          voice,
          model: musicModel,
        }),
      });
      const { data } = await parseApiJson<{ job?: { id: string; model: string }; error?: string; code?: string }>(resp);
      if (!resp.ok || !data?.job) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Unable to queue audio job.', resp.status, data?.code));
      }
      setQueueNotice(`Audio job queued on ${data.job.model} (${data.job.id}).`);
      if (kind === 'music') setMusicPrompt('');
      setQueueRefresh((n) => n + 1);
      void refreshGatewayStatus();
    } catch (err) {
      setError(formatStudioFriendlyError(err));
    } finally {
      setQueueBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
        {[
          { id: 'tts' as const, label: 'Text-to-Speech (WAV)' },
          { id: 'podcast' as const, label: 'Podcast Script Maker' },
          { id: 'stt' as const, label: 'Speech-to-Text & Analysis' },
          { id: 'music' as const, label: 'SFX Synth, Music & Queue' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          {(tab === 'tts' || tab === 'podcast') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void (tab === 'tts' ? handleSynthesize() : handleGeneratePodcastScript())}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {tab === 'tts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Neural Speech Synthesis</h3>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={dualSpeaker}
                  onChange={(e) => setDualSpeaker(e.target.checked)}
                  className="accent-violet-600"
                />
                <span>Dual-Speaker Dialogue</span>
              </label>
            </div>

            <textarea
              value={ttsText}
              onChange={(e) => setTtsText(e.target.value)}
              rows={4}
              placeholder={
                dualSpeaker
                  ? 'Speaker 1 lines (Hindi, Bhojpuri, or English)…'
                  : 'Enter text in English, Hindi, or Bhojpuri to synthesize into natural WAV speech…'
              }
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />

            {dualSpeaker && (
              <textarea
                value={secondText}
                onChange={(e) => setSecondText(e.target.value)}
                rows={3}
                placeholder="Speaker 2 reply lines…"
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="text-xs text-slate-500">Primary Voice</span>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value as SupportedVoice)}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
                >
                  <option value="Zephyr">Zephyr</option>
                  <option value="Kore">Kore</option>
                  <option value="Puck">Puck</option>
                  <option value="Charon">Charon</option>
                  <option value="Fenrir">Fenrir</option>
                </select>
              </label>

              {dualSpeaker && (
                <label className="block">
                  <span className="text-xs text-slate-500">Second Voice</span>
                  <select
                    value={secondVoice}
                    onChange={(e) => setSecondVoice(e.target.value as SupportedVoice)}
                    className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
                  >
                    <option value="Kore">Kore</option>
                    <option value="Zephyr">Zephyr</option>
                    <option value="Puck">Puck</option>
                    <option value="Charon">Charon</option>
                    <option value="Fenrir">Fenrir</option>
                  </select>
                </label>
              )}

              <label className="block sm:col-span-1">
                <span className="text-xs text-slate-500">Delivery Style (Optional)</span>
                <input
                  type="text"
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  placeholder="Warm narrator, energetic…"
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={voiceConsent}
                onChange={(e) => setVoiceConsent(e.target.checked)}
                className="accent-violet-600"
              />
              <span>I confirm synthetic voice usage is original/authorized and not impersonation.</span>
            </label>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSynthesize()}
                className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
                <span>{busy ? 'Synthesizing WAV…' : 'Generate AI Voice'}</span>
              </button>

              <button
                type="button"
                disabled={queueBusy || !ttsText.trim()}
                onClick={() => void handleQueueAudioJob('tts')}
                className="min-h-[44px] px-4 rounded-xl border border-violet-500/40 text-violet-600 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                {queueBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
                <span>Queue TTS Job</span>
              </button>
            </div>

            {queueNotice && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{queueNotice}</span>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 flex flex-col justify-center space-y-4">
            <h3 className="text-base font-bold">Generated Audio Output</h3>
            {audioDataUrl ? (
              <>
                <audio controls src={audioDataUrl} className="w-full" />
                <a
                  href={audioDataUrl}
                  download={`aayush-ai-speech-${Date.now()}.wav`}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-white/15 inline-flex items-center justify-center gap-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <Download className="w-4 h-4" />
                  <span>Download WAV Audio</span>
                </a>
              </>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Real 24kHz WAV audio generated by Gemini TTS will play and download here.
              </p>
            )}
          </div>

          <div className="lg:col-span-12">
            <MediaJobQueuePanel
              lane="audio"
              title="Audio & Music Queue & Downloads"
              refreshSignal={queueRefresh}
            />
          </div>
        </div>
      )}

      {tab === 'podcast' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
            <h3 className="text-base font-bold flex items-center gap-2">
              <Podcast className="w-4 h-4 text-violet-500" />
              <span>AI Podcast Script Builder</span>
            </h3>
            <textarea
              value={podcastTopic}
              onChange={(e) => setPodcastTopic(e.target.value)}
              rows={4}
              placeholder="Podcast topic (e.g., How AI is transforming Indian startups in Hindi & English)…"
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />
            <button
              type="button"
              disabled={busy || !podcastTopic.trim()}
              onClick={() => void handleGeneratePodcastScript()}
              className="w-full min-h-[42px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Podcast className="w-4 h-4" />}
              <span>Generate Two-Host Podcast Script</span>
            </button>
          </div>
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Episode Script</h3>
              {podcastScript && (
                <button
                  type="button"
                  onClick={sendPodcastToTts}
                  className="px-3.5 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold"
                >
                  Send to Dual-Speaker TTS
                </button>
              )}
            </div>
            {podcastScript ? (
              <MarkdownRenderer content={podcastScript} />
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Generate a structured Host 1 / Host 2 episode script and convert it straight to dual-speaker audio.
              </p>
            )}
          </div>
        </div>
      )}

      {tab === 'stt' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
            <h3 className="text-base font-bold">Transcribe or Analyze Audio</h3>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSttMode('transcribe')}
                className={`py-2 rounded-xl border text-xs font-semibold ${
                  sttMode === 'transcribe'
                    ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                    : 'border-slate-200 dark:border-white/10'
                }`}
              >
                Speech-to-Text
              </button>
              <button
                type="button"
                onClick={() => setSttMode('analyze')}
                className={`py-2 rounded-xl border text-xs font-semibold ${
                  sttMode === 'analyze'
                    ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                    : 'border-slate-200 dark:border-white/10'
                }`}
              >
                Audio Analysis
              </button>
            </div>

            <button
              type="button"
              onClick={() => void toggleRecording()}
              className={`w-full min-h-[44px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 ${
                recording ? 'bg-rose-600 text-white' : 'bg-violet-600 hover:bg-violet-500 text-white'
              }`}
            >
              {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{recording ? 'Stop & Process Recording' : 'Record from Microphone'}</span>
            </button>

            <label className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-white/15 inline-flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5">
              <Upload className="w-4 h-4" />
              <span>Upload MP3 / WAV / WebM</span>
              <input type="file" accept="audio/*" className="hidden" onChange={handleAudioUpload} />
            </label>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 min-h-[320px]">
            <h3 className="text-base font-bold mb-3">Transcript & Analysis</h3>
            {busy ? (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Processing audio…</span>
              </div>
            ) : sttResult ? (
              <MarkdownRenderer content={sttResult} />
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Record your voice or upload an audio file to transcribe or analyze speech.
              </p>
            )}
          </div>
        </div>
      )}

      {tab === 'music' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Waves className="w-4 h-4 text-violet-500" />
                <span>Local Procedural Browser SFX Synthesizer</span>
              </h3>
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                100% Client-Side Web Audio API · Zero Cloud Billing
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  { id: 'chime', label: 'Notification Chime' },
                  { id: 'whoosh', label: 'Futuristic Whoosh' },
                  { id: 'retro', label: 'Retro UI Beep' },
                  { id: 'ambient', label: 'Ambient Chord Pad' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void generateLocalSfx(p.id)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-violet-500/40 text-xs font-semibold"
                >
                  {p.label}
                </button>
              ))}
            </div>
            {sfxUrl && (
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <audio controls src={sfxUrl} className="flex-1 min-w-[220px]" />
                <a
                  href={sfxUrl}
                  download={`aayush-sfx-${Date.now()}.wav`}
                  className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Download WAV</span>
                </a>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4">
            <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200">
              {paidGates.musicGeneration ? (
                <Music2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-500" />
              ) : (
                <Lock className="w-5 h-5 shrink-0 mt-0.5" />
              )}
              <div className="text-sm space-y-2 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">Cloud AI Music Generation (Lyria)</span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-[11px] font-semibold uppercase tracking-wide">
                    {paidGates.musicGeneration ? 'Owner Approved' : 'Paid-Gated · Coming Soon'}
                  </span>
                </div>
                <p className="text-xs opacity-90">
                  Lyria cloud music generation (<code>lyria-3-clip-preview</code> ~$0.04/clip ·{' '}
                  <code>lyria-3-pro-preview</code> ~$0.08/track) requires server env enablement and Owner approval.
                  Neural TTS, Podcast Script Studio, Speech-to-Text, and Procedural Web Audio SFX run free.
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
                      paidGates.musicGeneration
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-amber-500/40 bg-amber-500/10'
                    }`}
                  >
                    Owner Music Approval: {paidGates.musicGeneration ? 'APPROVED' : 'LOCKED'}
                  </span>
                </div>
              </div>
            </div>

            {queueNotice && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{queueNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <label className="block sm:col-span-2">
                <span className="text-xs text-slate-500">Track / Mood Prompt</span>
                <input
                  type="text"
                  value={musicPrompt}
                  onChange={(e) => setMusicPrompt(e.target.value)}
                  placeholder="Lo-fi tabla & ambient synth beat, 95 BPM…"
                  className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs text-slate-500">Lyria Model</span>
                <select
                  value={musicModel}
                  onChange={(e) => setMusicModel(e.target.value as 'lyria-3-clip-preview' | 'lyria-3-pro-preview')}
                  className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
                >
                  <option value="lyria-3-clip-preview">Lyria 3 Clip 30s (~$0.04)</option>
                  <option value="lyria-3-pro-preview">Lyria 3 Pro Track (~$0.08)</option>
                </select>
              </label>
            </div>

            <button
              type="button"
              disabled={!paidGates.musicGeneration || queueBusy || !musicPrompt.trim()}
              onClick={() => void handleQueueAudioJob('music')}
              className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              {queueBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
              <span>
                {!paidGates.musicGeneration
                  ? 'Locked in Free-First Mode'
                  : queueBusy
                    ? 'Queuing Music Track…'
                    : 'Queue Cloud Music Generation'}
              </span>
            </button>
          </div>

          <MediaJobQueuePanel
            lane="audio"
            title="Audio & Music Queue & Downloads"
            refreshSignal={queueRefresh}
          />
        </div>
      )}
    </div>
  );
};
