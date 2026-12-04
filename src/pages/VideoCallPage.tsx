import React, { useEffect, useRef, useState } from 'react';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  AlertCircle,
  Save,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl, detectStaticHostWithoutBackend, liveWsUrl } from '../utils/apiConfig';
import { float32ToPcm16Base64, PcmAudioPlayer } from '../utils/audioPcm';
import type { SupportedLanguage, SupportedVoice } from '../types/aayush';

export const VideoCallPage: React.FC = () => {
  const { user, canMakeFreeAiCall, trackUsage, logAppError } = useApp();

  const [callState, setCallState] = useState<'idle' | 'connecting' | 'active' | 'error'>('idle');
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [voice, setVoice] = useState<SupportedVoice>('Zephyr');
  const [language, setLanguage] = useState<SupportedLanguage>('auto');
  const [durationSec, setDurationSec] = useState(0);
  const [captions, setCaptions] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [savedCallNote, setSavedCallNote] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const frameIntervalRef = useRef<number | null>(null);
  const micOnRef = useRef(true);
  const cameraOnRef = useRef(true);

  useEffect(() => {
    micOnRef.current = micOn;
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = micOn;
    });
  }, [micOn]);

  useEffect(() => {
    cameraOnRef.current = cameraOn;
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = cameraOn;
    });
  }, [cameraOn]);

  useEffect(() => {
    if (callState !== 'active') return;
    const id = window.setInterval(() => setDurationSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [callState]);

  const saveCallTranscript = async (entries = captions, secs = durationSec) => {
    if (!user || !user.emailVerified || entries.length === 0) return;
    const convId = `video_${Date.now()}`;
    const preview = entries.map((c) => `${c.role === 'user' ? 'You' : 'AAYUSH AI'}: ${c.text}`).join('\n');
    const savedSlice = entries.slice(0, 20);
    try {
      await setDoc(doc(db, 'conversations', convId), {
        userId: user.uid,
        title: `Video Call (${Math.max(1, secs)}s · ${voice})`,
        channel: 'video',
        language,
        model: 'gemini-3.8-live',
        lastMessagePreview: preview.slice(0, 280),
        messageCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      for (let i = 0; i < savedSlice.length; i++) {
        const c = savedSlice[i];
        await setDoc(doc(db, 'conversations', convId, 'messages', `msg_${i}_${Date.now()}`), {
          userId: user.uid,
          role: c.role,
          text: c.text.slice(0, 16000),
          language,
          model: 'gemini-3.8-live',
          createdAt: serverTimestamp(),
        });
      }
      await updateDoc(doc(db, 'conversations', convId), {
        messageCount: savedSlice.length,
        updatedAt: serverTimestamp(),
      });
      setSavedCallNote('Video call transcript saved to My History.');
    } catch {
      // Non-blocking save
    }
  };

  const endCall = async () => {
    const prevCaptions = [...captions];
    const prevDuration = durationSec;
    if (frameIntervalRef.current) {
      window.clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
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
    if (videoRef.current) videoRef.current.srcObject = null;
    await inputCtxRef.current?.close().catch(() => {});
    inputCtxRef.current = null;
    await playerRef.current?.close();
    playerRef.current = null;
    setCallState('idle');
    setDurationSec(0);
    if (prevCaptions.length > 0 && prevDuration > 0) {
      void saveCallTranscript(prevCaptions, prevDuration);
    }
  };

  useEffect(() => {
    return () => {
      void endCall();
    };
  }, []);

  const formatTimer = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const appendCaption = (role: 'user' | 'assistant', chunk: string) => {
    const clean = chunk.trim();
    if (!clean) return;
    setCaptions((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role) {
        return prev.map((c, idx) => (idx === prev.length - 1 ? { ...c, text: `${c.text} ${clean}` } : c));
      }
      return [...prev.slice(-8), { role, text: clean }];
    });
  };

  const startCall = async (overrideFacing?: 'user' | 'environment') => {
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Free quota limit reached.');
      return;
    }

    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera & Microphone API is unavailable in this browser or non-HTTPS context.');
      setCallState('error');
      return;
    }
    setCallState('connecting');
    const targetFacing = overrideFacing ?? facingMode;
    const t0 = performance.now();

    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: targetFacing, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = media;
      if (videoRef.current) {
        videoRef.current.srcObject = media;
        await videoRef.current.play().catch(() => {});
      }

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
      }>(tokenResp);
      const staticHostMsg = detectStaticHostWithoutBackend(tokenResp, tokenRaw);
      if (staticHostMsg) {
        throw new Error(staticHostMsg);
      }
      if (!tokenResp.ok || !tokenData?.token) {
        throw new Error(
          tokenData?.error || `Could not authenticate video call session (HTTP ${tokenResp.status}).`
        );
      }
      if (!tokenData.apiConfigured) {
        throw new Error('GEMINI_API_KEY is not configured on the backend server.');
      }

      const player = new PcmAudioPlayer();
      playerRef.current = player;

      const wsUrl = liveWsUrl({
        token: tokenData.token,
        voice,
        language,
        mode: 'video',
      });

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      let callOpened = false;
      let wsFailureNotified = false;

      ws.onmessage = (event) => {
        let msg: { type?: string; audio?: string; text?: string; message?: string };
        try {
          msg = JSON.parse(event.data) as {
            type?: string;
            audio?: string;
            text?: string;
            message?: string;
          };
        } catch {
          return;
        }

        if (msg.type === 'session:ready') {
          callOpened = true;
          setCallState('active');
          void trackUsage('video_call', 'gemini-3.8-live', 'success', performance.now() - t0);

          // 16kHz Audio Capture
          const inputCtx = new AudioContext({ sampleRate: 16000 });
          inputCtxRef.current = inputCtx;
          const src = inputCtx.createMediaStreamSource(media);
          const proc = inputCtx.createScriptProcessor(4096, 1, 1);
          src.connect(proc);
          proc.connect(inputCtx.destination);
          proc.onaudioprocess = (e) => {
            if (!micOnRef.current || ws.readyState !== WebSocket.OPEN) return;
            ws.send(
              JSON.stringify({
                type: 'audio:input',
                audio: float32ToPcm16Base64(e.inputBuffer.getChannelData(0)),
              })
            );
          };

          // <= 1 FPS Camera Frame Capture (Live API rule: max 1 frame/sec)
          frameIntervalRef.current = window.setInterval(() => {
            if (!cameraOnRef.current || ws.readyState !== WebSocket.OPEN) return;
            const vid = videoRef.current;
            const cvs = canvasRef.current;
            if (!vid || !cvs || vid.readyState < 2) return;
            const w = 512;
            const h = Math.round((vid.videoHeight / Math.max(1, vid.videoWidth)) * w) || 384;
            cvs.width = w;
            cvs.height = h;
            const ctx = cvs.getContext('2d');
            if (!ctx) return;
            ctx.drawImage(vid, 0, 0, w, h);
            const dataUrl = cvs.toDataURL('image/jpeg', 0.7);
            const base64 = dataUrl.split(',')[1];
            if (base64) {
              ws.send(JSON.stringify({ type: 'video:input', video: base64 }));
            }
          }, 1000);
        } else if (msg.type === 'audio:output' && msg.audio) {
          playerRef.current?.enqueueBase64Pcm(msg.audio);
        } else if (msg.type === 'audio:interrupted') {
          playerRef.current?.interrupt();
        } else if (msg.type === 'transcript:input' && msg.text) {
          appendCaption('user', msg.text);
        } else if (msg.type === 'transcript:output' && msg.text) {
          appendCaption('assistant', msg.text);
        } else if (msg.type === 'error') {
          const m = msg.message || 'Video call error.';
          wsFailureNotified = true;
          setError(m);
          setCallState('error');
          void logAppError('video_call', 'VIDEO_CALL_ERROR', m);
        }
      };

      ws.onerror = () => {
        if (!wsFailureNotified) {
          wsFailureNotified = true;
          setError(
            'Live video call WebSocket failed. Verify the Node.js backend (server.ts) is running and ALLOWED_ORIGINS includes this domain.'
          );
        }
        setCallState('error');
      };

      ws.onclose = (ev) => {
        if (!wsFailureNotified && (!callOpened || (ev.code !== 1000 && ev.code !== 1005))) {
          wsFailureNotified = true;
          setError(
            ev.reason ||
              `Video call WebSocket closed unexpectedly (code ${ev.code}). Verify backend connectivity and Gemini Live API quota.`
          );
          setCallState('error');
          return;
        }
        setCallState((prev) => (prev === 'error' ? 'error' : 'idle'));
      };
    } catch (err) {
      const name = err instanceof DOMException ? err.name : err instanceof Error ? err.name : '';
      const msg =
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Camera or microphone permission was denied. Allow camera & mic permissions in browser settings and retry.'
          : name === 'NotFoundError' || name === 'DevicesNotFoundError'
            ? 'No camera or microphone hardware detected. Check your device and retry.'
            : err instanceof Error
              ? err.message
              : 'Unable to start AI Video Call.';
      await endCall();
      setError(msg);
      setCallState('error');
    }
  };

  const switchCamera = async () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    if (callState === 'active') {
      await endCall();
      await startCall(next);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <section className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-white/10 bg-black overflow-hidden relative min-h-[420px] sm:min-h-[520px] flex flex-col justify-between">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover absolute inset-0 ${!cameraOn || callState === 'idle' ? 'opacity-20' : 'opacity-100'}`}
        />
        <canvas ref={canvasRef} className="hidden" />

        {/* Top Call Bar */}
        <div className="relative z-10 p-4 flex items-center justify-between bg-gradient-to-b from-black/75 to-transparent text-white">
          <div>
            <div className="text-sm font-bold">AAYUSH AI Video Call</div>
            <div className="text-xs text-slate-300 font-mono tabular-nums">
              {callState === 'active'
                ? `Connected · ${formatTimer(durationSec)}`
                : callState === 'connecting'
                ? 'Connecting Camera & Audio…'
                : 'Camera Preview Ready'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void switchCamera()}
            className="min-h-[40px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Flip Camera</span>
          </button>
        </div>

        {/* Bottom Call Controls */}
        <div className="relative z-10 p-4 sm:p-6 bg-gradient-to-t from-black/85 via-black/45 to-transparent space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/80 p-3 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setCameraOn((v) => !v)}
              className={`min-w-[48px] min-h-[48px] px-4 rounded-xl flex items-center gap-2 text-xs font-semibold transition-colors ${
                cameraOn ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-rose-600 text-white'
              }`}
            >
              {cameraOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              <span>{cameraOn ? 'Camera On' : 'Camera Off'}</span>
            </button>

            <button
              type="button"
              onClick={() => setMicOn((v) => !v)}
              className={`min-w-[48px] min-h-[48px] px-4 rounded-xl flex items-center gap-2 text-xs font-semibold transition-colors ${
                micOn ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-rose-600 text-white'
              }`}
            >
              {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              <span>{micOn ? 'Mic On' : 'Mic Off'}</span>
            </button>

            {callState !== 'active' ? (
              <button
                type="button"
                onClick={() => void startCall()}
                disabled={callState === 'connecting'}
                className="min-h-[48px] px-6 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
              >
                <Phone className="w-4 h-4" />
                <span>{callState === 'connecting' ? 'Starting…' : 'Start Video Call'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void endCall()}
                className="min-h-[48px] px-6 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <PhoneOff className="w-4 h-4" />
                <span>End Call</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Call Settings & Live Captions */}
      <section className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-col justify-between space-y-4">
        <div className="space-y-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Call Settings</h3>
          <label className="block">
            <span className="text-xs text-slate-500">Voice Persona</span>
            <select
              disabled={callState === 'active'}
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
          <label className="block">
            <span className="text-xs text-slate-500">Language</span>
            <select
              disabled={callState === 'active'}
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            >
              <option value="auto">Auto (EN · HI · BHO)</option>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="bho">Bhojpuri</option>
            </select>
          </label>
        </div>

        <div className="flex-1 min-h-[220px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3 overflow-y-auto space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Live Call Captions</span>
            {user && captions.length > 0 && (
              <button
                type="button"
                onClick={() => void saveCallTranscript()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-600 dark:text-violet-400 hover:underline"
              >
                <Save className="w-3 h-3" />
                <span>Save History</span>
              </button>
            )}
          </div>
          {savedCallNote && <p className="text-[11px] text-emerald-600 dark:text-emerald-400">{savedCallNote}</p>}
          {captions.length === 0 ? (
            <p className="text-xs text-slate-500 mt-4">
              Point your camera at a document, object, or scene and speak naturally once connected.
            </p>
          ) : (
            captions.map((c, idx) => (
              <div key={idx} className="text-xs">
                <span className="font-semibold text-violet-600 dark:text-violet-400">
                  {c.role === 'user' ? 'You: ' : 'AAYUSH AI: '}
                </span>
                <span className="text-slate-700 dark:text-slate-200">{c.text}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
