import React, { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Upload,
  Download,
  RotateCw,
  FlipHorizontal2,
  ScanEye,
  Lock,
  Loader2,
  AlertCircle,
  Wand2,
  Save,
  Sparkles,
  Eraser,
  CheckCircle2,
  Layers,
} from 'lucide-react';
import { auth, db } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { MediaJobQueuePanel } from '../components/MediaJobQueuePanel';
import { formatStudioFriendlyError, parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';

type AspectOption = 'original' | '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
type ExportFormat = 'image/png' | 'image/webp' | 'image/jpeg';
type TemplateKind = 'thumbnail' | 'logo' | 'poster';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const ImageStudioPage: React.FC = () => {
  const { user, canMakeFreeAiCall, trackUsage, logAppError, providers, paidGates, refreshGatewayStatus } = useApp();

  const [tab, setTab] = useState<'understand' | 'editor' | 'templates' | 'generate'>('understand');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState('image/png');
  const [prompt, setPrompt] = useState('');
  const [analysis, setAnalysis] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Canvas Editor controls
  const [aspect, setAspect] = useState<AspectOption>('original');
  const [rotation, setRotation] = useState(0);
  const [flipX, setFlipX] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [sharpen, setSharpen] = useState(false);
  const [bgRemoveEnabled, setBgRemoveEnabled] = useState(false);
  const [bgKeyHex, setBgKeyHex] = useState('#ffffff');
  const [bgTolerance, setBgTolerance] = useState(38);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('image/png');
  const [exportQuality, setExportQuality] = useState(0.9);
  const [estimatedKb, setEstimatedKb] = useState<number | null>(null);
  const [editHistory, setEditHistory] = useState<string[]>([]);

  // Design Templates & Character Prompt Lab
  const [templateKind, setTemplateKind] = useState<TemplateKind>('thumbnail');
  const [tplTitle, setTplTitle] = useState('AAYUSH AI STUDIO');
  const [tplSubtitle, setTplSubtitle] = useState('Next-Gen Intelligence · Hindi, Bhojpuri & English');
  const [tplAccent, setTplAccent] = useState('#7C3AED');
  const [charIdea, setCharIdea] = useState('');
  const [charResult, setCharResult] = useState('');

  // Multi-provider & Paid-gated generation queue state
  const [genPrompt, setGenPrompt] = useState('');
  const [genAspect, setGenAspect] = useState<'1:1' | '16:9' | '9:16' | '4:3' | '3:4'>('1:1');
  const [genProvider, setGenProvider] = useState<'auto' | 'huggingface' | 'gemini'>('auto');
  const [genModel, setGenModel] = useState<'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-2.1'>('gemini-3.1-flash-lite-image');
  const [queueBusy, setQueueBusy] = useState(false);
  const [enhanceBusy, setEnhanceBusy] = useState(false);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);
  const [queueRefresh, setQueueRefresh] = useState(0);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tplCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 7 * 1024 * 1024) {
      setError('Image must be under 7 MB.');
      return;
    }
    setError(null);
    setMimeType(file.type || 'image/png');
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      setImageDataUrl(url);
      setEditHistory((prev) => [url, ...prev.slice(0, 4)]);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Render Canvas Editor preview + optional Sharpen + optional Chroma/Background Removal + real encoded size readout
  useEffect(() => {
    if (tab !== 'editor' || !imageDataUrl || !canvasRef.current) return;
    const img = new Image();
    img.onload = () => {
      const cvs = canvasRef.current;
      if (!cvs) return;
      const ctx = cvs.getContext('2d');
      if (!ctx) return;

      const rotated = rotation % 180 !== 0;
      const baseW = rotated ? img.height : img.width;
      const baseH = rotated ? img.width : img.height;

      let outW = baseW;
      let outH = baseH;
      if (aspect !== 'original') {
        const [aw, ah] = aspect.split(':').map(Number);
        const targetRatio = aw / ah;
        if (baseW / baseH > targetRatio) {
          outW = Math.round(baseH * targetRatio);
        } else {
          outH = Math.round(baseW / targetRatio);
        }
      }

      cvs.width = outW;
      cvs.height = outH;
      ctx.clearRect(0, 0, outW, outH);
      ctx.save();
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(flipX ? -1 : 1, 1);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
      ctx.filter = 'none';

      if (sharpen || bgRemoveEnabled) {
        const imgData = ctx.getImageData(0, 0, outW, outH);
        const data = imgData.data;

        if (sharpen) {
          const copy = new Uint8ClampedArray(data);
          for (let y = 1; y < outH - 1; y++) {
            for (let x = 1; x < outW - 1; x++) {
              const i = (y * outW + x) * 4;
              for (let c = 0; c < 3; c++) {
                const center = copy[i + c] * 5;
                const neighbors =
                  copy[((y - 1) * outW + x) * 4 + c] +
                  copy[((y + 1) * outW + x) * 4 + c] +
                  copy[(y * outW + (x - 1)) * 4 + c] +
                  copy[(y * outW + (x + 1)) * 4 + c];
                data[i + c] = Math.max(0, Math.min(255, center - neighbors));
              }
            }
          }
        }

        if (bgRemoveEnabled) {
          const [kr, kg, kb] = hexToRgb(bgKeyHex);
          const tolSq = bgTolerance * bgTolerance * 3;
          for (let i = 0; i < data.length; i += 4) {
            const dr = data[i] - kr;
            const dg = data[i + 1] - kg;
            const dbv = data[i + 2] - kb;
            const distSq = dr * dr + dg * dg + dbv * dbv;
            if (distSq <= tolSq) {
              data[i + 3] = 0;
            }
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }

      cvs.toBlob(
        (blob) => {
          if (blob) setEstimatedKb(Math.round(blob.size / 1024));
        },
        exportFormat,
        exportQuality
      );
    };
    img.src = imageDataUrl;
  }, [
    tab,
    imageDataUrl,
    aspect,
    rotation,
    flipX,
    brightness,
    contrast,
    saturation,
    sharpen,
    bgRemoveEnabled,
    bgKeyHex,
    bgTolerance,
    exportFormat,
    exportQuality,
  ]);

  // Render Templates Canvas (Thumbnail / Logo / Poster)
  useEffect(() => {
    if (tab !== 'templates' || !tplCanvasRef.current) return;
    const cvs = tplCanvasRef.current;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    const dims: Record<TemplateKind, [number, number]> = {
      thumbnail: [1280, 720],
      logo: [720, 720],
      poster: [810, 1080],
    };
    const [w, h] = dims[templateKind];
    cvs.width = w;
    cvs.height = h;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#07050F');
    grad.addColorStop(0.55, '#17102E');
    grad.addColorStop(1, tplAccent);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Clean geometric accent border
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 28, w - 56, h - 56);

    if (templateKind === 'logo') {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2 - 40, 145, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.strokeStyle = tplAccent;
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.font = 'bold 96px system-ui, sans-serif';
      const initials = (tplTitle.trim().slice(0, 2) || 'AA').toUpperCase();
      ctx.fillText(initials, w / 2, h / 2 - 10);

      ctx.font = 'bold 42px system-ui, sans-serif';
      ctx.fillText(tplTitle.slice(0, 24), w / 2, h - 135);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '24px system-ui, sans-serif';
      ctx.fillText(tplSubtitle.slice(0, 42), w / 2, h - 90);
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.font = `bold ${templateKind === 'thumbnail' ? 68 : 60}px system-ui, sans-serif`;
      const words = tplTitle.split(' ');
      let line = '';
      let y = templateKind === 'thumbnail' ? 270 : 380;
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > w - 140) {
          ctx.fillText(line, 72, y);
          line = word;
          y += 76;
        } else {
          line = test;
        }
      }
      if (line) ctx.fillText(line, 72, y);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '30px system-ui, sans-serif';
      ctx.fillText(tplSubtitle.slice(0, 64), 72, y + 70);

      ctx.fillStyle = tplAccent;
      ctx.fillRect(72, h - 120, 220, 48);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText('AAYUSH AI STUDIO', 92, h - 89);
    }
  }, [tab, templateKind, tplTitle, tplSubtitle, tplAccent]);

  const sampleTopLeftBg = () => {
    if (!canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const px = ctx.getImageData(2, 2, 1, 1).data;
    const toHex = (n: number) => n.toString(16).padStart(2, '0');
    setBgKeyHex(`#${toHex(px[0])}${toHex(px[1])}${toHex(px[2])}`);
    setBgRemoveEnabled(true);
  };

  const handleAnalyzeImage = async () => {
    if (!imageDataUrl) {
      setError('Upload an image first.');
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
      const base64 = imageDataUrl.includes(',') ? imageDataUrl.split(',')[1] : imageDataUrl;
      const resp = await fetch(apiUrl('/api/ai/image/analyze'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          prompt: prompt.trim() || undefined,
        }),
      });
      const { data } = await parseApiJson<{ text?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Image analysis failed.', resp.status, data?.code));
      }
      setAnalysis(data.text || '');
      await trackUsage('image', 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      const msg = formatStudioFriendlyError(err);
      setError(msg);
      await trackUsage('image', 'gemini-4-hydrogen', 'error', performance.now() - t0);
      await logAppError('image', 'ANALYZE_ERROR', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleCharacterProfile = async () => {
    if (!charIdea.trim()) return;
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
        body: JSON.stringify({ tool: 'character', prompt: charIdea.trim() }),
      });
      const { data } = await parseApiJson<{ text?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data) {
        throw new Error(
          formatStudioFriendlyError(data?.error || 'Character profile generation failed.', resp.status, data?.code)
        );
      }
      setCharResult(data.text || '');
      await trackUsage('image', 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      setError(formatStudioFriendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadEdited = () => {
    if (!canvasRef.current) return;
    const ext = exportFormat === 'image/webp' ? 'webp' : exportFormat === 'image/jpeg' ? 'jpg' : 'png';
    const link = document.createElement('a');
    link.download = `aayush-ai-edited-${Date.now()}.${ext}`;
    link.href = canvasRef.current.toDataURL(exportFormat, exportQuality);
    link.click();
  };

  const handleSaveAnalysisToFiles = async () => {
    if (!user || !user.emailVerified || !analysis.trim()) return;
    const fileId = `img_file_${Date.now()}`;
    await setDoc(doc(db, 'user_files', fileId), {
      userId: user.uid,
      fileName: `image-analysis-${Date.now()}.md`,
      fileType: 'image',
      toolSource: 'Image Studio',
      summary: analysis.slice(0, 3800),
      contentPreview: analysis.slice(0, 7500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setSavedNotice('Analysis saved to My Files.');
  };

  const hfConfigured = Boolean(providers.find((p) => p.id === 'huggingface')?.configured);
  const canGenerateImage = hfConfigured || paidGates.imageGeneration;

  const handleQueueImageJob = async () => {
    if (!genPrompt.trim()) {
      setError('Describe the image you want to queue.');
      return;
    }
    setQueueBusy(true);
    setError(null);
    setQueueNotice(null);
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => undefined) : undefined;
      const resp = await fetch(apiUrl('/api/ai/jobs/image'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          provider: genProvider,
          model: genModel,
          prompt: genPrompt.trim(),
          aspectRatio: genAspect,
          action: 'generate',
        }),
      });
      const { data } = await parseApiJson<{ job?: { id: string; model: string }; error?: string; code?: string }>(resp);
      if (!resp.ok || !data?.job) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Unable to queue image job.', resp.status, data?.code));
      }
      setQueueNotice(`Image job queued on ${data.job.model} (${data.job.id}).`);
      setGenPrompt('');
      setQueueRefresh((n) => n + 1);
      void refreshGatewayStatus();
    } catch (err) {
      setError(formatStudioFriendlyError(err));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleEnhanceGenPrompt = async () => {
    if (!genPrompt.trim()) {
      setError('Enter a short image idea first to enhance.');
      return;
    }
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Free quota reached.');
      return;
    }
    setEnhanceBusy(true);
    setError(null);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/studio-tools'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool: 'image_prompt', prompt: genPrompt.trim() }),
      });
      const { data } = await parseApiJson<{ text?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data?.text) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Prompt enhancement failed.', resp.status, data?.code));
      }
      setGenPrompt(data.text.trim());
      setQueueNotice('Prompt enhanced with cinematic lighting & composition details.');
      await trackUsage('image', 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      setError(formatStudioFriendlyError(err));
    } finally {
      setEnhanceBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
          {[
            { id: 'understand' as const, label: 'Image Understanding' },
            { id: 'editor' as const, label: 'Canvas Editor & BG Remove' },
            { id: 'templates' as const, label: 'Logo & Thumbnail Maker' },
            { id: 'generate' as const, label: 'AI Image Gen & Queue' },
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

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleUpload}
        />
        {(tab === 'understand' || tab === 'editor') && (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Image</span>
          </button>
        )}
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          {(tab === 'understand' && imageDataUrl) || (tab === 'templates' && charIdea.trim()) ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void (tab === 'understand' ? handleAnalyzeImage() : handleCharacterProfile())}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold"
            >
              Retry
            </button>
          ) : null}
        </div>
      )}

      {tab === 'understand' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
            <div className="aspect-square rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#141122] flex items-center justify-center overflow-hidden">
              {imageDataUrl ? (
                <img src={imageDataUrl} alt="Uploaded preview" className="w-full h-full object-contain" />
              ) : (
                <div className="text-center p-6 text-xs text-slate-500">
                  Upload any image (PNG, JPG, WebP) to extract text, inspect details, or generate creative prompts.
                </div>
              )}
            </div>

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder="Optional question (e.g., Extract all text, describe style, or write an AI prompt for this image)…"
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />

            <button
              type="button"
              disabled={busy || !imageDataUrl}
              onClick={() => void handleAnalyzeImage()}
              className="w-full min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanEye className="w-4 h-4" />}
              <span>{busy ? 'Analyzing…' : 'Analyze Image'}</span>
            </button>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 min-h-[380px]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold">AI Image Analysis</h3>
              {user && analysis && (
                <button
                  type="button"
                  onClick={() => void handleSaveAnalysisToFiles()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save to My Files</span>
                </button>
              )}
            </div>
            {savedNotice && <p className="text-xs text-emerald-500 mb-2">{savedNotice}</p>}
            {analysis ? (
              <MarkdownRenderer content={analysis} />
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Upload an image and click Analyze Image to view structured Gemini vision insights here.
              </p>
            )}
          </div>
        </div>
      )}

      {tab === 'editor' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex items-center justify-center min-h-[420px]">
              {imageDataUrl ? (
                <canvas
                  ref={canvasRef}
                  className="max-w-full max-h-[460px] rounded-xl border border-slate-200 dark:border-white/10"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-5 py-3 rounded-xl border border-dashed border-slate-300 dark:border-white/20 text-sm text-slate-500 hover:text-violet-500"
                >
                  Click to upload an image to edit, crop, sharpen & remove background
                </button>
              )}
            </div>

            {editHistory.length > 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-3 flex items-center gap-3 overflow-x-auto">
                <span className="text-xs font-semibold text-slate-500 shrink-0">Recent Uploads:</span>
                {editHistory.map((url, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setImageDataUrl(url)}
                    className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 shrink-0"
                  >
                    <img src={url} alt={`Upload ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
            <h3 className="text-base font-bold">Canvas Studio Controls</h3>

            <div>
              <span className="text-xs text-slate-500">Aspect Ratio Crop</span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {(['original', '1:1', '16:9', '9:16', '4:3', '3:4'] as AspectOption[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setAspect(r)}
                    className={`py-2 rounded-lg text-xs font-medium border ${
                      aspect === r
                        ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="flex-1 min-h-[38px] rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Rotate 90°</span>
              </button>
              <button
                type="button"
                onClick={() => setFlipX((f) => !f)}
                className="flex-1 min-h-[38px] rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                <span>Flip</span>
              </button>
            </div>

            {[
              { label: 'Brightness', value: brightness, set: setBrightness },
              { label: 'Contrast', value: contrast, set: setContrast },
              { label: 'Saturation', value: saturation, set: setSaturation },
            ].map((ctrl) => (
              <label key={ctrl.label} className="block">
                <div className="flex justify-between text-xs mb-1">
                  <span>{ctrl.label}</span>
                  <span className="font-mono tabular-nums">{ctrl.value}%</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={180}
                  value={ctrl.value}
                  onChange={(e) => ctrl.set(Number(e.target.value))}
                  className="w-full accent-violet-600"
                />
              </label>
            ))}

            <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2.5">
              <label className="flex items-center justify-between text-xs font-medium cursor-pointer">
                <span>Sharpen / Enhance Detail</span>
                <input
                  type="checkbox"
                  checked={sharpen}
                  onChange={(e) => setSharpen(e.target.checked)}
                  className="accent-violet-600"
                />
              </label>

              <label className="flex items-center justify-between text-xs font-medium cursor-pointer">
                <span className="inline-flex items-center gap-1.5">
                  <Eraser className="w-3.5 h-3.5 text-violet-500" />
                  <span>Chroma BG Removal</span>
                </span>
                <input
                  type="checkbox"
                  checked={bgRemoveEnabled}
                  onChange={(e) => setBgRemoveEnabled(e.target.checked)}
                  className="accent-violet-600"
                />
              </label>

              {bgRemoveEnabled && (
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <input
                      type="color"
                      value={bgKeyHex}
                      onChange={(e) => setBgKeyHex(e.target.value)}
                      className="h-7 w-12 rounded border-0 bg-transparent cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={sampleTopLeftBg}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-medium"
                    >
                      Sample Corner Pixel
                    </button>
                  </div>
                  <label className="block text-[11px]">
                    <span>Tolerance: {bgTolerance}</span>
                    <input
                      type="range"
                      min={8}
                      max={100}
                      value={bgTolerance}
                      onChange={(e) => setBgTolerance(Number(e.target.value))}
                      className="w-full accent-violet-600"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
                  className="h-9 px-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                >
                  <option value="image/png">PNG (Lossless)</option>
                  <option value="image/webp">WebP (Compressed)</option>
                  <option value="image/jpeg">JPEG (Compact)</option>
                </select>
                <div className="flex items-center justify-end text-xs font-mono tabular-nums text-slate-500">
                  {estimatedKb !== null ? `~${estimatedKb} KB` : '—'}
                </div>
              </div>

              {exportFormat !== 'image/png' && (
                <label className="block text-xs">
                  <div className="flex justify-between">
                    <span>Compression Quality</span>
                    <span className="font-mono tabular-nums">{Math.round(exportQuality * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={exportQuality}
                    onChange={(e) => setExportQuality(Number(e.target.value))}
                    className="w-full accent-violet-600"
                  />
                </label>
              )}
            </div>

            <button
              type="button"
              disabled={!imageDataUrl}
              onClick={handleDownloadEdited}
              className="w-full min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Export Edited Image</span>
            </button>
          </div>
        </div>
      )}

      {tab === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold">Logo, Thumbnail & Poster Canvas Maker</h3>
              <div className="flex gap-1.5">
                {(['thumbnail', 'logo', 'poster'] as TemplateKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTemplateKind(k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border ${
                      templateKind === k
                        ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>

            <canvas
              ref={tplCanvasRef}
              className="w-full max-h-[360px] object-contain rounded-xl border border-slate-200 dark:border-white/10 bg-black"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
                placeholder="Headline / Brand"
                className="sm:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
              />
              <input
                type="color"
                value={tplAccent}
                onChange={(e) => setTplAccent(e.target.value)}
                className="w-full h-[40px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-1 cursor-pointer"
              />
            </div>

            <input
              type="text"
              value={tplSubtitle}
              onChange={(e) => setTplSubtitle(e.target.value)}
              placeholder="Subtitle / Tagline"
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
            />

            <button
              type="button"
              onClick={() => {
                if (!tplCanvasRef.current) return;
                const a = document.createElement('a');
                a.download = `aayush-${templateKind}-${Date.now()}.png`;
                a.href = tplCanvasRef.current.toDataURL('image/png');
                a.click();
              }}
              className="min-h-[42px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Download {templateKind.toUpperCase()} PNG</span>
            </button>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
            <h3 className="text-base font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-500" />
              <span>AI Character & Prompt Designer</span>
            </h3>
            <textarea
              value={charIdea}
              onChange={(e) => setCharIdea(e.target.value)}
              rows={3}
              placeholder="Describe a character, mascot, or product visual concept…"
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />
            <button
              type="button"
              disabled={busy || !charIdea.trim()}
              onClick={() => void handleCharacterProfile()}
              className="w-full min-h-[42px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              <span>Generate Character & Prompt Sheet</span>
            </button>
            {charResult && (
              <div className="max-h-[300px] overflow-y-auto pt-2 border-t border-slate-200 dark:border-white/10">
                <MarkdownRenderer content={charResult} />
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'generate' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-5">
            <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200">
              {canGenerateImage ? (
                <Sparkles className="w-5 h-5 shrink-0 mt-0.5 text-emerald-500" />
              ) : (
                <Lock className="w-5 h-5 shrink-0 mt-0.5" />
              )}
              <div className="text-sm space-y-2 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">Multi-Provider AI Image Generation & Queue</span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-[11px] font-semibold uppercase tracking-wide">
                    {canGenerateImage ? 'Engine Ready' : 'Gated · Coming Soon'}
                  </span>
                </div>
                <p className="text-xs opacity-90">
                  Supports Hugging Face FLUX.1 Schnell (free inference when <code>HUGGINGFACE_API_TOKEN</code> is set) and
                  paid-gated Gemini Image models (<code>gemini-3.1-flash-lite-image</code> ~$0.02/img ·{' '}
                  <code>gemini-nano-banana-2.1</code> ~$0.04/img). Paid models never run without explicit server env and
                  Owner approval.
                </p>
                <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                  <span
                    className={`px-2 py-0.5 rounded-md border ${
                      hfConfigured
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-300 dark:border-white/15 opacity-80'
                    }`}
                  >
                    HF FLUX.1 Schnell: {hfConfigured ? 'Configured' : 'Unset'}
                  </span>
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
                      paidGates.imageGeneration
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-amber-500/40 bg-amber-500/10'
                    }`}
                  >
                    Owner Image Approval: {paidGates.imageGeneration ? 'APPROVED' : 'LOCKED'}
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-slate-500">Provider Routing</span>
                <select
                  value={genProvider}
                  onChange={(e) => setGenProvider(e.target.value as 'auto' | 'huggingface' | 'gemini')}
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
                >
                  <option value="auto">Auto (Free Hugging Face First)</option>
                  <option value="huggingface">Hugging Face FLUX.1 Schnell</option>
                  <option value="gemini">Gemini Cloud Image (Owner-Gated)</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-slate-500">Gemini Paid Model Target</span>
                <select
                  value={genModel}
                  onChange={(e) =>
                    setGenModel(e.target.value as 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-2.1')
                  }
                  className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
                >
                  <option value="gemini-3.1-flash-lite-image">Gemini Image Lite (~$0.02/img)</option>
                  <option value="gemini-nano-banana-2.1">Gemini Nano Banana 2.1 (~$0.04/img)</option>
                </select>
              </label>
            </div>

            <textarea
              value={genPrompt}
              onChange={(e) => setGenPrompt(e.target.value)}
              rows={3}
              placeholder="Describe the image you want to queue (style, lighting, composition)…"
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(['1:1', '16:9', '9:16', '4:3', '3:4'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setGenAspect(r)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                      genAspect === r
                        ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                        : 'border-slate-300 dark:border-white/10'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={enhanceBusy || !genPrompt.trim()}
                  onClick={() => void handleEnhanceGenPrompt()}
                  className="min-h-[44px] px-4 rounded-xl border border-violet-500/35 bg-violet-600/10 hover:bg-violet-600/20 text-violet-700 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
                >
                  {enhanceBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                  <span>{enhanceBusy ? 'Enhancing…' : 'Enhance Prompt'}</span>
                </button>

                <button
                  type="button"
                  disabled={!canGenerateImage || queueBusy || !genPrompt.trim()}
                  onClick={() => void handleQueueImageJob()}
                  className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
                >
                  {queueBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
                  <span>
                    {!canGenerateImage
                      ? 'Locked in Free-First Mode'
                      : queueBusy
                        ? 'Queuing Job…'
                        : 'Queue Image Generation'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <MediaJobQueuePanel
            lane="image"
            title="Image Generation Queue & History"
            refreshSignal={queueRefresh}
          />
        </div>
      )}
    </div>
  );
};
