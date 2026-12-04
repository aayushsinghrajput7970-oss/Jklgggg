import React, { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Mic, MicOff, PhoneOff, Volume2, Send, Save, AlertCircle, Download, MessageSquareText } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { parseApiJson, formatStudioFriendlyError } from '../utils/chatDiagnostics';
import { apiUrl, detectStaticHostWithoutBackend, liveWsUrl } from '../utils/apiConfig';
import { calculateRmsLevel, float32ToPcm16Base64, PcmAudioPlayer } from '../utils/audioPcm';
import type { SupportedLanguage, SupportedVoice } from '../types/aayush';

interface TranscriptEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export const LiveVoicePage: React.FC = () => {
  const { user, canMakeFreeAiCall, trackUsage, logAppError, queues, navigate } = useApp();
  const voiceQueue = queues.find((q) => q.lane === 'voice');

  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [voice, setVoice] = useState<SupportedVoice>('Zephyr');
  const [language, setLanguage] = useState<SupportedLanguage>('auto');
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [level, setLevel] = useState(0);
  const [quickPrompt, setQuickPrompt] = useState('');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [browserDictating, setBrowserDictating] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const mutedRef = useRef(false);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    playerRef.current?.setVolume(volume);
  }, [volume]);

  const stopSession = async () => {
    try {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'session:stop' }));
        wsRef.current.close(1000, 'Ended');
      }
    } catch {
      // Ignore
    }
    wsRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    await inputCtxRef.current?.close().catch(() => {});
    inputCtxRef.current = null;
    await playerRef.current?.close();
    playerRef.current = null;
    setLevel(0);
    setStatus('idle');
  };

  useEffect(() => {
    return () => {
      void stopSession();
    };
  }, []);

  const appendTranscript = (role: 'user' | 'assistant', chunkText: string) => {
    const clean = chunkText.trim();
    if (!clean) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role) {
        return prev.map((item, idx) =>
          idx === prev.length - 1 ? { ...item, text: `${item.text} ${clean}`.trim() } : item
        );
      }
      return [
        ...prev,
        {
          id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: clean,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ];
    });
  };

  const startSession = async () => {
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Daily free quota reached.');
      return;
    }

    setError(null);
    setSavedNote(null);
    setStatus('connecting');
    startTimeRef.current = performance.now();

    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => undefined) : undefined;
      const tokenResp = await fetch(apiUrl('/api/auth/session'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
      });
      const { data: tokenData, rawText: tokenRaw } = await parseApiJson<{
        token?: string;
        error?: string;
        apiConfigured?: boolean;
        code?: string;
      }>(tokenResp);
      const staticHostMsg = detectStaticHostWithoutBackend(tokenResp, tokenRaw);
      if (staticHostMsg) {
        throw new Error(staticHostMsg);
      }
      if (!tokenResp.ok || !tokenData?.token) {
        throw new Error(
          tokenData?.error || `Could not initialize voice session (HTTP ${tokenResp.status}).`
        );
      }
      if (!tokenData.apiConfigured) {
        throw new Error('GEMINI_API_KEY is not configured on the backend server.');
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone capture is not supported in this browser context.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const player = new PcmAudioPlayer();
      player.setVolume(volume);
      playerRef.current = player;

      const wsUrl = liveWsUrl({
        token: tokenData.token,
        voice,
        language,
        mode: 'voice',
      });

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      let sessionOpened = false;
      let wsFailureNotified = false;

      ws.onmessage = (event) => {
        let msg: { type?: string; audio?: string; text?: string; message?: string };
        try {
          msg = JSON.parse(event.data) as { type?: string; audio?: string; text?: string; message?: string };
        } catch {
          return;
        }
        if (msg.type === 'session:ready') {
          sessionOpened = true;
          setStatus('live');
          void trackUsage('voice', 'gemini-3.8-live', 'success', performance.now() - startTimeRef.current);

          const inputCtx = new AudioContext({ sampleRate: 16000 });
          inputCtxRef.current = inputCtx;
          const src = inputCtx.createMediaStreamSource(stream);
          const proc = inputCtx.createScriptProcessor(4096, 1, 1);
          src.connect(proc);
          proc.connect(inputCtx.destination);
          proc.onaudioprocess = (e) => {
            if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;
            const channel = e.inputBuffer.getChannelData(0);
            setLevel(calculateRmsLevel(channel));
            ws.send(JSON.stringify({ type: 'audio:input', audio: float32ToPcm16Base64(channel) }));
          };
        } else if (msg.type === 'audio:output' && msg.audio) {
          const outLvl = playerRef.current?.enqueueBase64Pcm(msg.audio) ?? 0;
          setLevel(outLvl);
        } else if (msg.type === 'audio:interrupted') {
          playerRef.current?.interrupt();
        } else if (msg.type === 'transcript:input' && msg.text) {
          appendTranscript('user', msg.text);
        } else if (msg.type === 'transcript:output' && msg.text) {
          appendTranscript('assistant', msg.text);
        } else if (msg.type === 'error') {
          const errMsg = msg.message || 'Voice connection error.';
          wsFailureNotified = true;
          setError(errMsg);
          setStatus('error');
          void logAppError('voice', 'LIVE_VOICE_ERROR', errMsg);
        }
      };

      ws.onerror = () => {
        if (!wsFailureNotified) {
          wsFailureNotified = true;
          setError(
            'WebSocket connection to /ws/live failed. Ensure the Node.js backend (server.ts) is running, WebSockets are enabled, and ALLOWED_ORIGINS includes this site.'
          );
        }
        setStatus('error');
      };

      ws.onclose = (ev) => {
        if (!wsFailureNotified && (!sessionOpened || (ev.code !== 1000 && ev.code !== 1005))) {
          wsFailureNotified = true;
          setError(
            ev.reason ||
              `Live voice WebSocket closed unexpectedly (code ${ev.code}). Verify backend connectivity and Gemini Live API quota.`
          );
          setStatus('error');
          return;
        }
        setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      };
    } catch (err) {
      let msg: string;
      if (err instanceof Error && err.name === 'NotAllowedError') {
        msg =
          'Microphone permission was denied. Please allow microphone access in your browser settings and try again. / माइक्रोफ़ोन अनुमति अस्वीकार कर दी गई है।';
      } else if (err instanceof Error && err.name === 'NotFoundError') {
        msg = 'No microphone hardware was detected on this device. / कोई माइक्रोफ़ोन नहीं मिला।';
      } else {
        msg = formatStudioFriendlyError(err);
      }
      await stopSession();
      setError(msg);
      setStatus('error');
    }
  };

  const sendTextToVoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPrompt.trim() || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'text:input', text: quickPrompt.trim() }));
    appendTranscript('user', quickPrompt.trim());
    setQuickPrompt('');
  };

  const saveTranscriptToHistory = async () => {
    if (!user || !user.emailVerified || transcripts.length === 0) return;
    const convId = `voice_${Date.now()}`;
    const summaryText = transcripts.map((t) => `${t.role === 'user' ? 'You' : 'AAYUSH AI'}: ${t.text}`).join('\n');
    const savedSlice = transcripts.slice(0, 25);
    try {
      await setDoc(doc(db, 'conversations', convId), {
        userId: user.uid,
        title: `Voice Session (${voice})`,
        channel: 'voice',
        language,
        model: 'gemini-3.8-live',
        lastMessagePreview: summaryText.slice(0, 280),
        messageCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      for (let i = 0; i < savedSlice.length; i++) {
        const t = savedSlice[i];
        await setDoc(doc(db, 'conversations', convId, 'messages', `msg_${i}_${Date.now()}`), {
          userId: user.uid,
          role: t.role,
          text: t.text.slice(0, 16000),
          language,
          model: 'gemini-3.8-live',
          createdAt: serverTimestamp(),
        });
      }
      await updateDoc(doc(db, 'conversations', convId), {
        messageCount: savedSlice.length,
        updatedAt: serverTimestamp(),
      });
      setSavedNote('Transcript saved to My History.');
    } catch (err) {
      setError(formatStudioFriendlyError(err));
      handleFirestoreError(err, OperationType.CREATE, `conversations/${convId}`);
    }
  };

  const downloadTranscript = () => {
    if (transcripts.length === 0) return;
    const body = transcripts
      .map((t) => `[${t.timestamp}] ${t.role === 'user' ? 'You' : 'AAYUSH AI'}: ${t.text}`)
      .join('\n\n');
    const blob = new Blob([`# AAYUSH AI Voice Transcript\n\n${body}`], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aayush-voice-transcript-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleBrowserDictation = () => {
    if (browserDictating) {
      speechRecRef.current?.stop();
      setBrowserDictating(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setError('Browser Speech Recognition is not supported in this browser.');
      return;
    }
    const recognition = new Rec();
    recognition.lang = language === 'hi' ? 'hi-IN' : 'en-US';
    recognition.interimResults = false;
    recognition.onresult = (ev) => {
      const text = ev.results?.[0]?.[0]?.transcript;
      if (text) {
        setQuickPrompt((prev) => `${prev} ${text}`.trim());
      }
    };
    recognition.onerror = () => setBrowserDictating(false);
    recognition.onend = () => setBrowserDictating(false);
    speechRecRef.current = recognition;
    recognition.start();
    setBrowserDictating(true);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Voice Control & Acoustic Core Stage */}
      <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 flex flex-col justify-between">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Real-Time AI Voice</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Gemini Live API · 16kHz Mic Input · 24kHz Neural Audio Output
            </p>
          </div>
          <span
            className={`text-xs font-semibold px-3 py-1 rounded-lg ${
              status === 'live'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : status === 'connecting'
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400'
            }`}
          >
            {status === 'live' ? 'Live Connected' : status === 'connecting' ? 'Connecting…' : 'Ready'}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="px-2 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
            Primary: Gemini 3.8 Live
          </span>
          <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-600 dark:text-slate-300">
            Fallback: Web Speech STT + Neural TTS
          </span>
          {voiceQueue && (
            <span className="px-2 py-0.5 rounded-md bg-violet-600/10 text-violet-700 dark:text-violet-300 font-mono tabular-nums">
              Queue: {voiceQueue.active}/{voiceQueue.maxConcurrency}
            </span>
          )}
        </div>

        {/* Visual Acoustic Core */}
        <div className="my-6 flex flex-col items-center justify-center">
          <div className="relative w-52 h-52 flex items-center justify-center">
            <div
              className="absolute inset-0 rounded-full bg-violet-600/20 transition-transform duration-150"
              style={{ transform: `scale(${1 + level * 0.35})` }}
            />
            <div className="relative w-44 h-44 rounded-full overflow-hidden border border-violet-500/40 bg-black">
              <img
                src="/src/assets/images/aayush_voice_core_1795711119579.jpg"
                alt="AAYUSH AI Acoustic Core"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="mt-5 flex items-center gap-1.5 h-8" aria-hidden="true">
            {Array.from({ length: 12 }).map((_, i) => {
              const barScale = status === 'live' ? Math.max(0.2, Math.min(1, level * (0.6 + (i % 4) * 0.2))) : 0.18;
              return (
                <div
                  key={i}
                  className="w-1.5 rounded-full bg-violet-500 transition-transform duration-100"
                  style={{ height: '28px', transform: `scaleY(${barScale})` }}
                />
              );
            })}
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300 space-y-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            <div className="flex flex-wrap gap-2 pl-6">
              <button
                type="button"
                onClick={toggleBrowserDictation}
                className="px-2.5 py-1 rounded-lg bg-violet-600 text-white font-semibold"
              >
                Use Browser Voice Dictation
              </button>
              <button
                type="button"
                onClick={() => navigate('audio-studio')}
                className="px-2.5 py-1 rounded-lg border border-rose-500/30 font-semibold"
              >
                Open Neural TTS &amp; STT Studio
              </button>
            </div>
          </div>
        )}

        {/* Voice & Language Controls */}
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">AI Voice</span>
              <select
                disabled={status === 'live' || status === 'connecting'}
                value={voice}
                onChange={(e) => setVoice(e.target.value as SupportedVoice)}
                className="mt-1 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              >
                <option value="Zephyr">Zephyr (Bright · Clear)</option>
                <option value="Kore">Kore (Calm · Poised)</option>
                <option value="Puck">Puck (Energetic)</option>
                <option value="Charon">Charon (Deep · Analytical)</option>
                <option value="Fenrir">Fenrir (Bold · Rich)</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Language</span>
              <select
                disabled={status === 'live' || status === 'connecting'}
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="mt-1 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              >
                <option value="auto">Auto Detect (EN · HI · BHO)</option>
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="bho">Bhojpuri (भोजपुरी)</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2">
              {status !== 'live' ? (
                <button
                  type="button"
                  onClick={() => void startSession()}
                  disabled={status === 'connecting'}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                >
                  <Mic className="w-4 h-4" />
                  <span>{status === 'connecting' ? 'Connecting…' : 'Start Conversation'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                      muted
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                        : 'border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5'
                    }`}
                  >
                    {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    <span>{muted ? 'Unmute' : 'Mute Mic'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void stopSession()}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <PhoneOff className="w-4 h-4" />
                    <span>Stop</span>
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 min-w-[160px]">
              <Volume2 className="w-4 h-4 text-slate-500" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Output volume"
                className="w-full accent-violet-600"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Live Conversation Transcripts */}
      <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-col h-[520px]">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/10">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Conversation Transcript</h3>
          <div className="flex items-center gap-3">
            {transcripts.length > 0 && (
              <button
                type="button"
                onClick={downloadTranscript}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.MD</span>
              </button>
            )}
            {user && transcripts.length > 0 && (
              <button
                type="button"
                onClick={() => void saveTranscriptToHistory()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            )}
          </div>
        </div>

        {savedNote && (
          <div className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">{savedNote}</div>
        )}

        <div className="flex-1 overflow-y-auto py-4 space-y-3">
          {transcripts.length === 0 ? (
            <div className="h-full flex items-center justify-center text-center text-sm text-slate-500 dark:text-slate-400 px-4">
              Start a voice conversation to see real-time Hindi, Bhojpuri, or English transcripts here.
            </div>
          ) : (
            transcripts.map((t) => (
              <div
                key={t.id}
                className={`p-3 rounded-xl text-sm ${
                  t.role === 'user'
                    ? 'bg-violet-600/10 text-slate-900 dark:text-white ml-6'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-800 dark:text-slate-200 mr-6'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                  <span className="font-semibold">{t.role === 'user' ? 'You' : 'AAYUSH AI'}</span>
                  <span className="font-mono tabular-nums">{t.timestamp}</span>
                </div>
                <p className="leading-relaxed">{t.text}</p>
              </div>
            ))
          )}
        </div>

        <form onSubmit={sendTextToVoice} className="pt-3 border-t border-slate-200 dark:border-white/10 flex gap-2">
          <button
            type="button"
            onClick={toggleBrowserDictation}
            title="Web Speech API Dictation Helper"
            className={`min-w-[42px] min-h-[42px] rounded-xl border flex items-center justify-center ${
              browserDictating
                ? 'border-rose-500 bg-rose-500/15 text-rose-500'
                : 'border-slate-200 dark:border-white/10 text-slate-500'
            }`}
          >
            <MessageSquareText className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={quickPrompt}
            onChange={(e) => setQuickPrompt(e.target.value)}
            disabled={status !== 'live'}
            placeholder={status === 'live' ? 'Type a prompt into live voice…' : 'Start voice session to type…'}
            className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
          />
          <button
            type="submit"
            disabled={status !== 'live' || !quickPrompt.trim()}
            className="min-w-[42px] min-h-[42px] rounded-xl bg-violet-600 text-white flex items-center justify-center disabled:opacity-40"
            aria-label="Send text prompt"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>
    </div>
  );
};
