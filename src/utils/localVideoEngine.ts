export type VideoAspectRatio = '9:16' | '16:9' | '1:1' | 'custom';
export type ExportResolutionTier = '720p' | '1080p' | 'custom';
export type ExportContainerFormat = 'webm' | 'mp4';

export type MotionEffect =
  | 'ken-burns'
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'dolly-in'
  | 'dolly-out'
  | 'tracking-left'
  | 'tracking-right'
  | 'tilt-up'
  | 'tilt-down'
  | 'rotate-cw'
  | 'rotate-ccw'
  | 'static';

export type SceneTransition = 'fade' | 'slide-left' | 'slide-up' | 'zoom-dissolve' | 'wipe-right' | 'cut';
export type BackdropTheme = 'violet' | 'sunset' | 'emerald' | 'crimson' | 'indigo' | 'noir';
export type CaptionPosition = 'bottom' | 'center' | 'split';
export type VisualFilterPreset = 'none' | 'cinematic' | 'noir' | 'warm' | 'cool' | 'cyber' | 'vintage';
export type SfxPreset = 'none' | 'whoosh' | 'chime' | 'impact' | 'ambient';

export interface SceneVisualEffects {
  filterPreset: VisualFilterPreset;
  brightness: number;
  contrast: number;
  saturation: number;
  blurPx: number;
  sharpenEnhance?: boolean;
  chromaKeyEnabled: boolean;
  chromaKeyColor: string;
  chromaTolerance: number;
}

export const DEFAULT_SCENE_FX: SceneVisualEffects = {
  filterPreset: 'none',
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blurPx: 0,
  sharpenEnhance: false,
  chromaKeyEnabled: false,
  chromaKeyColor: '#00ff00',
  chromaTolerance: 42,
};

export interface VideoScene {
  id: string;
  title: string;
  subtitle: string;
  captionLang: 'en' | 'hi' | 'bilingual';
  durationSec: number;
  motion: MotionEffect;
  transition: SceneTransition;
  backdrop: BackdropTheme;
  captionPosition: CaptionPosition;
  accentColor: string;
  mediaType?: 'image' | 'video';
  imageUrl?: string;
  imageName?: string;
  endImageUrl?: string;
  endImageName?: string;
  referenceImages?: string[];
  videoUrl?: string;
  videoName?: string;
  videoTrimStartSec?: number;
  videoTrimEndSec?: number;
  cropScale?: number;
  cropOffsetX?: number;
  cropOffsetY?: number;
  rotationDeg?: number;
  resizeMode?: 'cover' | 'contain' | 'fill';
  overlayText?: string;
  overlayPosition?: 'top-left' | 'top-right' | 'top-center';
  cameraIntensity?: number;
  playbackSpeed?: number;
  cameraDirection?: string;
  imagePrompt?: string;
  description?: string;
  characterIds?: string[];
  voiceAudioUrl?: string;
  voiceAudioName?: string;
  voiceVolume?: number;
  sfxPreset?: SfxPreset;
  fx?: SceneVisualEffects;
}

export interface TimelineAudioMix {
  bgmUrl?: string;
  bgmName?: string;
  bgmVolume: number;
  bgmTrimStartSec: number;
  bgmTrimEndSec: number;
  masterVoiceVolume: number;
}

export interface CameraPreset {
  id: string;
  label: string;
  description: string;
  motion: MotionEffect;
  cameraIntensity: number;
  transition: SceneTransition;
  playbackSpeed: number;
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'cinematic-dolly',
    label: 'Cinematic Dolly Push',
    description: 'Slow forward lens push with crossfade',
    motion: 'dolly-in',
    cameraIntensity: 1.15,
    transition: 'fade',
    playbackSpeed: 1,
  },
  {
    id: 'action-track',
    label: 'Action Tracking Shot',
    description: 'Lateral follow pan with slide transition',
    motion: 'tracking-left',
    cameraIntensity: 1.25,
    transition: 'slide-left',
    playbackSpeed: 1,
  },
  {
    id: 'drone-tilt',
    label: 'Drone Reveal Tilt Up',
    description: 'Vertical tilt reveal for landscapes & titles',
    motion: 'tilt-up',
    cameraIntensity: 1.1,
    transition: 'slide-up',
    playbackSpeed: 1,
  },
  {
    id: 'orbital-spin',
    label: 'Orbital Lens Twist',
    description: 'Subtle rotation + zoom dissolve',
    motion: 'rotate-cw',
    cameraIntensity: 1.0,
    transition: 'zoom-dissolve',
    playbackSpeed: 1,
  },
  {
    id: 'portrait-breathe',
    label: 'Portrait Ken Burns',
    description: 'Gentle zoom & pan ideal for people/stories',
    motion: 'ken-burns',
    cameraIntensity: 0.9,
    transition: 'fade',
    playbackSpeed: 1,
  },
  {
    id: 'docu-static',
    label: 'Locked Tripod Cut',
    description: 'Zero camera shake with clean hard cut',
    motion: 'static',
    cameraIntensity: 1.0,
    transition: 'cut',
    playbackSpeed: 1,
  },
];

export interface VideoFormatSpec {
  id: VideoAspectRatio;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
}

export const VIDEO_FORMATS: Record<VideoAspectRatio, VideoFormatSpec> = {
  '9:16': {
    id: '9:16',
    label: '9:16 Shorts / Reels (720×1280)',
    shortLabel: '9:16 Shorts',
    width: 720,
    height: 1280,
  },
  '16:9': {
    id: '16:9',
    label: '16:9 Landscape HD (1280×720)',
    shortLabel: '16:9 Landscape',
    width: 1280,
    height: 720,
  },
  '1:1': {
    id: '1:1',
    label: '1:1 Square Feed (960×960)',
    shortLabel: '1:1 Square',
    width: 960,
    height: 960,
  },
  custom: {
    id: 'custom',
    label: 'Custom Dimensions',
    shortLabel: 'Custom',
    width: 720,
    height: 1280,
  },
};

export function resolveExportDimensions(params: {
  aspectRatio: VideoAspectRatio;
  resolutionTier: ExportResolutionTier;
  customWidth?: number;
  customHeight?: number;
  lowMemoryMode?: boolean;
}): { width: number; height: number } {
  const { aspectRatio, resolutionTier, customWidth = 720, customHeight = 1280, lowMemoryMode = false } = params;
  const clampEven = (n: number, min: number, max: number) => {
    const c = Math.max(min, Math.min(max, Math.round(n)));
    return c % 2 === 0 ? c : c - 1;
  };

  if (aspectRatio === 'custom' || resolutionTier === 'custom') {
    const maxDim = lowMemoryMode ? 1080 : 1920;
    return {
      width: clampEven(customWidth, 320, maxDim),
      height: clampEven(customHeight, 320, maxDim),
    };
  }

  const use1080 = resolutionTier === '1080p' && !lowMemoryMode;
  if (aspectRatio === '16:9') {
    return use1080 ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
  }
  if (aspectRatio === '1:1') {
    return use1080 ? { width: 1080, height: 1080 } : { width: 960, height: 960 };
  }
  return use1080 ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
}

export const BACKDROP_PALETTES: Record<BackdropTheme, [string, string, string]> = {
  violet: ['#090714', '#2E1065', '#6D28D9'],
  sunset: ['#14080E', '#7C2D12', '#EA580C'],
  emerald: ['#041511', '#065F46', '#10B981'],
  crimson: ['#18060B', '#881337', '#E11D48'],
  indigo: ['#070B1E', '#1E3A8A', '#4F46E5'],
  noir: ['#050507', '#18181B', '#3F3F46'],
};

export interface WebmCapabilityReport {
  supported: boolean;
  selectedMimeType: string | null;
  supportedMimeTypes: string[];
  mp4Supported: boolean;
  selectedMp4MimeType: string | null;
  supportedMp4MimeTypes: string[];
  hasMediaRecorder: boolean;
  hasCaptureStream: boolean;
  hasWebAudio: boolean;
  recommendedLowMemory: boolean;
  reasonEn?: string;
  reasonHi?: string;
}

const WEBM_MIME_CANDIDATES = [
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp8',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=h264',
  'video/webm',
];

const MP4_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=h264',
  'video/mp4',
];

export function detectAndroidLowMemoryDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const isAndroid = /Android/i.test(nav.userAgent || '');
  const lowRam = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4;
  return isAndroid || lowRam;
}

export function checkWebmExportSupport(): WebmCapabilityReport {
  const hasMediaRecorder = typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined';
  const hasCaptureStream =
    typeof document !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype;
  const hasWebAudio =
    typeof window !== 'undefined' &&
    (typeof AudioContext !== 'undefined' ||
      typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !== 'undefined');
  const recommendedLowMemory = detectAndroidLowMemoryDevice();

  if (!hasMediaRecorder || !hasCaptureStream) {
    return {
      supported: false,
      selectedMimeType: null,
      supportedMimeTypes: [],
      mp4Supported: false,
      selectedMp4MimeType: null,
      supportedMp4MimeTypes: [],
      hasMediaRecorder,
      hasCaptureStream,
      hasWebAudio,
      recommendedLowMemory,
      reasonEn:
        'This browser does not support MediaRecorder canvas video export. You can still edit and preview scenes here; for WebM download, open AAYUSH AI in Android Chrome, Desktop Chrome, Edge, or Firefox.',
      reasonHi:
        'यह ब्राउज़र Canvas WebM वीडियो एक्सपोर्ट सपोर्ट नहीं करता। आप यहाँ प्रीव्यू देख सकते हैं; WebM डाउनलोड के लिए Android Chrome, Desktop Chrome, Edge या Firefox का उपयोग करें।',
    };
  }

  const supportedMimeTypes = WEBM_MIME_CANDIDATES.filter((mime) => {
    try {
      return typeof MediaRecorder.isTypeSupported === 'function' ? MediaRecorder.isTypeSupported(mime) : mime === 'video/webm';
    } catch {
      return false;
    }
  });

  const supportedMp4MimeTypes = MP4_MIME_CANDIDATES.filter((mime) => {
    try {
      return typeof MediaRecorder.isTypeSupported === 'function' ? MediaRecorder.isTypeSupported(mime) : false;
    } catch {
      return false;
    }
  });

  if (supportedMimeTypes.length === 0 && supportedMp4MimeTypes.length === 0) {
    return {
      supported: false,
      selectedMimeType: null,
      supportedMimeTypes: [],
      mp4Supported: false,
      selectedMp4MimeType: null,
      supportedMp4MimeTypes: [],
      hasMediaRecorder,
      hasCaptureStream,
      hasWebAudio,
      recommendedLowMemory,
      reasonEn:
        'No WebM or MP4 video codec is supported by MediaRecorder on this browser/device. Try Android Chrome or Desktop Chrome/Edge.',
      reasonHi:
        'इस डिवाइस/ब्राउज़र में WebM या MP4 वीडियो कोडेक उपलब्ध नहीं है। कृपया Android Chrome या Desktop Chrome/Edge आज़माएँ।',
    };
  }

  return {
    supported: supportedMimeTypes.length > 0,
    selectedMimeType: supportedMimeTypes[0] || null,
    supportedMimeTypes,
    mp4Supported: supportedMp4MimeTypes.length > 0,
    selectedMp4MimeType: supportedMp4MimeTypes[0] || null,
    supportedMp4MimeTypes,
    hasMediaRecorder,
    hasCaptureStream,
    hasWebAudio,
    recommendedLowMemory,
  };
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode scene image.'));
    img.src = src;
  });
}

export function loadVideoElement(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    const onReady = () => {
      cleanup();
      resolve(vid);
    };
    const onErr = () => {
      cleanup();
      reject(new Error('Failed to load video clip.'));
    };
    const cleanup = () => {
      vid.removeEventListener('loadeddata', onReady);
      vid.removeEventListener('error', onErr);
    };
    vid.addEventListener('loadeddata', onReady);
    vid.addEventListener('error', onErr);
    vid.src = src;
    vid.load();
  });
}

export async function preloadSceneImages(
  scenes: VideoScene[]
): Promise<Map<string, HTMLImageElement>> {
  const cache = new Map<string, HTMLImageElement>();
  const urls = new Set<string>();
  for (const s of scenes) {
    if (s.imageUrl) urls.add(s.imageUrl);
    if (s.endImageUrl) urls.add(s.endImageUrl);
  }
  await Promise.all(
    Array.from(urls).map(async (url) => {
      try {
        const img = await loadImageElement(url);
        cache.set(url, img);
      } catch {
        // Keep rendering with backdrop if one image fails to decode
      }
    })
  );
  return cache;
}

export async function preloadSceneVideos(
  scenes: VideoScene[]
): Promise<Map<string, HTMLVideoElement>> {
  const cache = new Map<string, HTMLVideoElement>();
  const urls = Array.from(
    new Set(
      scenes
        .filter((s) => s.mediaType === 'video' && Boolean(s.videoUrl))
        .map((s) => s.videoUrl as string)
    )
  );
  await Promise.all(
    urls.map(async (url) => {
      try {
        const v = await loadVideoElement(url);
        cache.set(url, v);
      } catch {
        // Fallback to backdrop if video fails
      }
    })
  );
  return cache;
}

export function getTotalTimelineDuration(scenes: VideoScene[]): number {
  return scenes.reduce((sum, s) => sum + Math.max(0.8, s.durationSec), 0);
}

function easeInOutSine(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * clamped);
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full || '00ff00', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function buildFilterCss(fx?: SceneVisualEffects): string {
  if (!fx) return 'none';
  const parts: string[] = [];
  if (fx.brightness !== 100) parts.push(`brightness(${fx.brightness}%)`);
  if (fx.contrast !== 100) parts.push(`contrast(${fx.contrast}%)`);
  if (fx.saturation !== 100) parts.push(`saturate(${fx.saturation}%)`);
  if (fx.blurPx > 0) parts.push(`blur(${fx.blurPx}px)`);
  if (fx.sharpenEnhance) {
    parts.push('contrast(114%) saturate(110%) brightness(103%)');
  }

  switch (fx.filterPreset) {
    case 'cinematic':
      parts.push('contrast(108%) saturate(112%)');
      break;
    case 'noir':
      parts.push('grayscale(100%) contrast(120%)');
      break;
    case 'warm':
      parts.push('sepia(24%) saturate(118%)');
      break;
    case 'cool':
      parts.push('hue-rotate(12deg) saturate(108%)');
      break;
    case 'cyber':
      parts.push('contrast(118%) saturate(135%) hue-rotate(-10deg)');
      break;
    case 'vintage':
      parts.push('sepia(42%) contrast(94%)');
      break;
    case 'none':
    default:
      break;
  }

  return parts.length > 0 ? parts.join(' ') : 'none';
}

export async function sampleCornerColorFromMedia(src: string): Promise<string> {
  try {
    const img = await loadImageElement(src);
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return '#00ff00';
    ctx.drawImage(img, 0, 0, 32, 32);
    const p = ctx.getImageData(2, 2, 1, 1).data;
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    return `#${hex(p[0])}${hex(p[1])}${hex(p[2])}`;
  } catch {
    return '#00ff00';
  }
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of Array.from(word)) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function applyChromaKeyToCanvas(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  chromaCanvas: HTMLCanvasElement,
  keyHex: string,
  tolerance: number
): HTMLCanvasElement {
  const maxSide = 560;
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH, 1));
  const w = Math.max(2, Math.round(srcW * scale));
  const h = Math.max(2, Math.round(srcH * scale));
  if (chromaCanvas.width !== w || chromaCanvas.height !== h) {
    chromaCanvas.width = w;
    chromaCanvas.height = h;
  }
  const cctx = chromaCanvas.getContext('2d', { willReadFrequently: true });
  if (!cctx) return chromaCanvas;

  cctx.clearRect(0, 0, w, h);
  cctx.drawImage(source, 0, 0, w, h);
  const imgData = cctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const [kr, kg, kb] = hexToRgbTuple(keyHex);
  const tolSq = tolerance * tolerance * 3;
  const featherSq = (tolerance + 14) * (tolerance + 14) * 3;

  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i] - kr;
    const dg = data[i + 1] - kg;
    const db = data[i + 2] - kb;
    const distSq = dr * dr + dg * dg + db * db;
    if (distSq <= tolSq) {
      data[i + 3] = 0;
    } else if (distSq < featherSq) {
      const ratio = (distSq - tolSq) / Math.max(1, featherSq - tolSq);
      data[i + 3] = Math.round(data[i + 3] * ratio);
    }
  }
  cctx.putImageData(imgData, 0, 0);
  return chromaCanvas;
}

function computeCameraTransform(
  motion: MotionEffect,
  eased: number,
  width: number,
  height: number,
  intensity: number
): { scale: number; tx: number; ty: number; rotRad: number } {
  const k = Math.max(0.3, Math.min(1.8, intensity));
  let scale = 1;
  let tx = 0;
  let ty = 0;
  let rotRad = 0;

  switch (motion) {
    case 'zoom-in':
      scale = 1 + 0.16 * k * eased;
      break;
    case 'zoom-out':
      scale = 1 + 0.16 * k * (1 - eased);
      break;
    case 'dolly-in':
      scale = 1 + 0.24 * k * eased;
      ty = height * 0.015 * k * eased;
      break;
    case 'dolly-out':
      scale = 1 + 0.24 * k * (1 - eased);
      ty = height * 0.015 * k * (1 - eased);
      break;
    case 'pan-left':
      scale = 1 + 0.14 * k;
      tx = width * 0.055 * k * (1 - 2 * eased);
      break;
    case 'pan-right':
      scale = 1 + 0.14 * k;
      tx = width * 0.055 * k * (2 * eased - 1);
      break;
    case 'tracking-left':
      scale = 1 + 0.18 * k;
      tx = width * 0.08 * k * (1 - 2 * eased);
      break;
    case 'tracking-right':
      scale = 1 + 0.18 * k;
      tx = width * 0.08 * k * (2 * eased - 1);
      break;
    case 'tilt-up':
      scale = 1 + 0.16 * k;
      ty = height * 0.06 * k * (1 - 2 * eased);
      break;
    case 'tilt-down':
      scale = 1 + 0.16 * k;
      ty = height * 0.06 * k * (2 * eased - 1);
      break;
    case 'rotate-cw':
      scale = 1 + 0.16 * k;
      rotRad = ((4.5 * k * (eased - 0.5)) * Math.PI) / 180;
      break;
    case 'rotate-ccw':
      scale = 1 + 0.16 * k;
      rotRad = ((-4.5 * k * (eased - 0.5)) * Math.PI) / 180;
      break;
    case 'ken-burns':
      scale = 1.04 + 0.14 * k * eased;
      tx = width * 0.03 * k * (2 * eased - 1);
      ty = height * 0.02 * k * (1 - 2 * eased);
      break;
    case 'static':
    default:
      scale = 1;
      break;
  }

  return { scale, tx, ty, rotRad };
}

interface SpatialAdjustments {
  cropScale?: number;
  cropOffsetX?: number;
  cropOffsetY?: number;
  rotationDeg?: number;
  resizeMode?: 'cover' | 'contain' | 'fill';
}

function drawVisualSourceCover(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  width: number,
  height: number,
  transform: { scale: number; tx: number; ty: number; rotRad: number },
  filterCss: string,
  alpha = 1,
  spatial?: SpatialAdjustments
) {
  const cropScale = Math.max(1, Math.min(2.5, spatial?.cropScale ?? 1));
  const cropOffsetX = Math.max(-0.5, Math.min(0.5, spatial?.cropOffsetX ?? 0));
  const cropOffsetY = Math.max(-0.5, Math.min(0.5, spatial?.cropOffsetY ?? 0));
  const staticRotRad = ((spatial?.rotationDeg ?? 0) * Math.PI) / 180;
  const mode = spatial?.resizeMode ?? 'cover';

  ctx.save();
  ctx.globalAlpha = alpha;
  if ('filter' in ctx) {
    ctx.filter = filterCss;
  }
  ctx.translate(
    width / 2 + transform.tx + cropOffsetX * width,
    height / 2 + transform.ty + cropOffsetY * height
  );
  if (transform.rotRad + staticRotRad !== 0) ctx.rotate(transform.rotRad + staticRotRad);
  ctx.scale(transform.scale * cropScale, transform.scale * cropScale);

  let drawW = width;
  let drawH = height;
  if (mode === 'cover') {
    const coverRatio = Math.max(width / Math.max(1, srcW), height / Math.max(1, srcH));
    drawW = srcW * coverRatio;
    drawH = srcH * coverRatio;
  } else if (mode === 'contain') {
    const containRatio = Math.min(width / Math.max(1, srcW), height / Math.max(1, srcH));
    drawW = srcW * containRatio;
    drawH = srcH * containRatio;
  }
  ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
  if ('filter' in ctx) {
    ctx.filter = 'none';
  }
  ctx.restore();
}

export function drawSceneFrame(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  width: number,
  height: number,
  progress: number,
  imageCache: Map<string, HTMLImageElement>,
  options: {
    showBrandBadge?: boolean;
    globalProgress?: number;
    sceneIndex?: number;
    sceneCount?: number;
    videoCache?: Map<string, HTMLVideoElement>;
    chromaCanvas?: HTMLCanvasElement;
  } = {}
) {
  const speed = Math.max(0.25, Math.min(2, scene.playbackSpeed ?? 1));
  const p = Math.max(0, Math.min(1, progress * (speed >= 1 ? 1 : 0.75 + speed * 0.25)));
  const eased = easeInOutSine(p);

  // 1. Base gradient backdrop
  const [c0, c1, c2] = BACKDROP_PALETTES[scene.backdrop] || BACKDROP_PALETTES.violet;
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, c0);
  grad.addColorStop(0.52, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const transform = computeCameraTransform(
    scene.motion,
    eased,
    width,
    height,
    scene.cameraIntensity ?? 1
  );
  const spatial: SpatialAdjustments = {
    cropScale: scene.cropScale,
    cropOffsetX: scene.cropOffsetX,
    cropOffsetY: scene.cropOffsetY,
    rotationDeg: scene.rotationDeg,
    resizeMode: scene.resizeMode,
  };
  const fx = scene.fx;
  const filterCss = buildFilterCss(fx);

  // 2. Render Video Clip Layer OR Start/End Keyframe Images OR Animated Aura Orbs
  const vid =
    scene.mediaType === 'video' && scene.videoUrl
      ? options.videoCache?.get(scene.videoUrl)
      : undefined;
  const startImg = scene.imageUrl ? imageCache.get(scene.imageUrl) : undefined;
  const endImg = scene.endImageUrl ? imageCache.get(scene.endImageUrl) : undefined;

  if (vid && vid.videoWidth > 0 && vid.videoHeight > 0 && vid.readyState >= 2) {
    let drawSource: CanvasImageSource = vid;
    let srcW = vid.videoWidth;
    let srcH = vid.videoHeight;
    if (fx?.chromaKeyEnabled && options.chromaCanvas) {
      const keyed = applyChromaKeyToCanvas(
        vid,
        srcW,
        srcH,
        options.chromaCanvas,
        fx.chromaKeyColor,
        fx.chromaTolerance
      );
      drawSource = keyed;
      srcW = keyed.width;
      srcH = keyed.height;
    }
    drawVisualSourceCover(ctx, drawSource, srcW, srcH, width, height, transform, filterCss, 1, spatial);
  } else if (startImg && startImg.naturalWidth > 0 && startImg.naturalHeight > 0) {
    let startSrc: CanvasImageSource = startImg;
    let sW = startImg.naturalWidth;
    let sH = startImg.naturalHeight;
    if (fx?.chromaKeyEnabled && options.chromaCanvas) {
      const keyed = applyChromaKeyToCanvas(
        startImg,
        sW,
        sH,
        options.chromaCanvas,
        fx.chromaKeyColor,
        fx.chromaTolerance
      );
      startSrc = keyed;
      sW = keyed.width;
      sH = keyed.height;
    }

    if (endImg && endImg.naturalWidth > 0 && endImg.naturalHeight > 0) {
      // First-frame to last-frame cross-keyframe morph blend
      drawVisualSourceCover(ctx, startSrc, sW, sH, width, height, transform, filterCss, 1 - eased, spatial);
      drawVisualSourceCover(
        ctx,
        endImg,
        endImg.naturalWidth,
        endImg.naturalHeight,
        width,
        height,
        transform,
        filterCss,
        eased,
        spatial
      );
    } else {
      drawVisualSourceCover(ctx, startSrc, sW, sH, width, height, transform, filterCss, 1, spatial);
    }
  } else if (endImg && endImg.naturalWidth > 0 && endImg.naturalHeight > 0) {
    drawVisualSourceCover(
      ctx,
      endImg,
      endImg.naturalWidth,
      endImg.naturalHeight,
      width,
      height,
      transform,
      filterCss,
      1,
      spatial
    );
  } else {
    ctx.save();
    ctx.translate(width / 2 + transform.tx, height / 2 + transform.ty);
    if (transform.rotRad !== 0) ctx.rotate(transform.rotRad);
    ctx.scale(transform.scale, transform.scale);
    const orb1 = ctx.createRadialGradient(-width * 0.2, -height * 0.18, 10, -width * 0.2, -height * 0.18, width * 0.55);
    orb1.addColorStop(0, `${scene.accentColor || '#8B5CF6'}55`);
    orb1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = orb1;
    ctx.fillRect(-width * 0.7, -height * 0.7, width * 1.4, height * 1.4);

    const orb2 = ctx.createRadialGradient(width * 0.25, height * 0.22, 10, width * 0.25, height * 0.22, width * 0.45);
    orb2.addColorStop(0, 'rgba(236, 72, 153, 0.28)');
    orb2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = orb2;
    ctx.fillRect(-width * 0.7, -height * 0.7, width * 1.4, height * 1.4);
    ctx.restore();
  }

  // 3. Cinematic legibility vignette
  const vignette = ctx.createLinearGradient(0, 0, 0, height);
  vignette.addColorStop(0, 'rgba(6, 5, 10, 0.35)');
  vignette.addColorStop(0.45, 'rgba(6, 5, 10, 0.12)');
  vignette.addColorStop(1, 'rgba(6, 5, 10, 0.78)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  const minSide = Math.min(width, height);
  const padX = Math.round(width * 0.065);
  const maxTextWidth = width - padX * 2;
  const textAlpha = Math.min(1, p * 4.5);

  // 4. Optional Brand Badge
  if (options.showBrandBadge !== false) {
    ctx.save();
    const badgeFontSize = Math.max(15, Math.round(minSide * 0.022));
    ctx.font = `700 ${badgeFontSize}px "Noto Sans Devanagari", "Inter", system-ui, sans-serif`;
    const brandText = 'AAYUSH AI STUDIO';
    const textW = ctx.measureText(brandText).width;
    const bx = padX;
    const by = Math.round(height * 0.04);
    const bw = textW + 26;
    const bh = badgeFontSize + 16;
    ctx.fillStyle = 'rgba(10, 8, 20, 0.65)';
    drawRoundedRect(ctx, bx, by, bw, bh, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(139, 92, 246, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#E9D5FF';
    ctx.textBaseline = 'middle';
    ctx.fillText(brandText, bx + 13, by + bh / 2);
    ctx.restore();
  }

  // 4B. Optional Floating Text Overlay Track
  const overlayText = scene.overlayText?.trim();
  if (overlayText) {
    ctx.save();
    ctx.globalAlpha = textAlpha;
    const ovFontSize = Math.max(15, Math.round(minSide * 0.024));
    ctx.font = `700 ${ovFontSize}px "Noto Sans Devanagari", "Inter", system-ui, sans-serif`;
    const ovW = Math.min(maxTextWidth * 0.72, ctx.measureText(overlayText).width + 24);
    const ovH = ovFontSize + 16;
    const oy = Math.round(height * 0.042);
    const ox =
      scene.overlayPosition === 'top-left'
        ? padX
        : scene.overlayPosition === 'top-center'
          ? (width - ovW) / 2
          : width - padX - ovW;
    ctx.fillStyle = `${scene.accentColor || '#8B5CF6'}CC`;
    drawRoundedRect(ctx, ox, oy, ovW, ovH, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(overlayText.slice(0, 32), ox + ovW / 2, oy + ovH / 2);
    ctx.restore();
  }

  // 5. Title + Hindi/English Subtitle Overlay
  const titleText = scene.title.trim();
  const subText = scene.subtitle.trim();

  if (titleText || subText) {
    ctx.save();
    ctx.globalAlpha = textAlpha;
    const titleFontSize = Math.max(24, Math.round(minSide * 0.054));
    const subFontSize = Math.max(18, Math.round(minSide * 0.035));
    const fontFamily = '"Noto Sans Devanagari", "Kohinoor Devanagari", "Mangal", "Inter", system-ui, sans-serif';

    ctx.font = `800 ${titleFontSize}px ${fontFamily}`;
    const titleLines = titleText ? wrapCanvasText(ctx, titleText, maxTextWidth * 0.92).slice(0, 3) : [];
    const titleLineH = Math.round(titleFontSize * 1.24);

    ctx.font = `600 ${subFontSize}px ${fontFamily}`;
    const subLines = subText ? wrapCanvasText(ctx, subText, maxTextWidth * 0.9).slice(0, 4) : [];
    const subLineH = Math.round(subFontSize * 1.32);

    const drawCenteredTextBlock = (lines: string[], startY: number, lineH: number, font: string, fill: string, withCard: boolean) => {
      if (lines.length === 0) return;
      ctx.font = font;
      ctx.textBaseline = 'top';
      let maxMeasured = 0;
      for (const line of lines) {
        maxMeasured = Math.max(maxMeasured, ctx.measureText(line).width);
      }
      const totalH = lines.length * lineH;
      if (withCard) {
        const cardPadX = 24;
        const cardPadY = 14;
        const cardW = Math.min(maxTextWidth, maxMeasured + cardPadX * 2);
        const cardH = totalH + cardPadY * 2;
        const cardX = (width - cardW) / 2;
        const cardY = startY - cardPadY;
        ctx.fillStyle = 'rgba(8, 6, 18, 0.72)';
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 16);
        ctx.fill();
        ctx.strokeStyle = `${scene.accentColor || '#8B5CF6'}66`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      lines.forEach((line, i) => {
        ctx.fillText(line, width / 2 + 2, startY + i * lineH + 2);
      });
      ctx.fillStyle = fill;
      lines.forEach((line, i) => {
        ctx.fillText(line, width / 2, startY + i * lineH);
      });
    };

    const yOffsetSlide = (1 - Math.min(1, p * 4)) * 18;

    if (scene.captionPosition === 'center') {
      const totalBlockH =
        titleLines.length * titleLineH +
        (titleLines.length && subLines.length ? 18 : 0) +
        subLines.length * subLineH;
      let cursorY = (height - totalBlockH) / 2 + yOffsetSlide;
      if (titleLines.length > 0) {
        drawCenteredTextBlock(titleLines, cursorY, titleLineH, `800 ${titleFontSize}px ${fontFamily}`, '#FFFFFF', false);
        cursorY += titleLines.length * titleLineH + 18;
      }
      if (subLines.length > 0) {
        drawCenteredTextBlock(subLines, cursorY, subLineH, `600 ${subFontSize}px ${fontFamily}`, '#F8FAFC', true);
      }
    } else if (scene.captionPosition === 'split') {
      if (titleLines.length > 0) {
        drawCenteredTextBlock(
          titleLines,
          Math.round(height * 0.14) + yOffsetSlide,
          titleLineH,
          `800 ${titleFontSize}px ${fontFamily}`,
          '#FFFFFF',
          false
        );
      }
      if (subLines.length > 0) {
        const subH = subLines.length * subLineH;
        drawCenteredTextBlock(
          subLines,
          height - Math.round(height * 0.11) - subH + yOffsetSlide,
          subLineH,
          `600 ${subFontSize}px ${fontFamily}`,
          '#F8FAFC',
          true
        );
      }
    } else {
      const subH = subLines.length * subLineH;
      const gap = titleLines.length && subLines.length ? 16 : 0;
      const totalH = titleLines.length * titleLineH + gap + subH;
      let cursorY = height - Math.round(height * 0.085) - totalH + yOffsetSlide;
      if (titleLines.length > 0) {
        drawCenteredTextBlock(titleLines, cursorY, titleLineH, `800 ${titleFontSize}px ${fontFamily}`, '#FFFFFF', false);
        cursorY += titleLines.length * titleLineH + gap;
      }
      if (subLines.length > 0) {
        drawCenteredTextBlock(subLines, cursorY, subLineH, `600 ${subFontSize}px ${fontFamily}`, '#F8FAFC', true);
      }
    }
    ctx.restore();
  }

  // 6. Subtle bottom timeline progress bar
  const barProgress = options.globalProgress ?? p;
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(0, height - 6, width, 6);
  ctx.fillStyle = scene.accentColor || '#8B5CF6';
  ctx.fillRect(0, height - 6, width * Math.max(0, Math.min(1, barProgress)), 6);
}

export interface CompositorScratch {
  canvasA: HTMLCanvasElement;
  canvasB: HTMLCanvasElement;
  chromaCanvas: HTMLCanvasElement;
}

export function createCompositorScratch(width: number, height: number): CompositorScratch {
  const canvasA = document.createElement('canvas');
  canvasA.width = width;
  canvasA.height = height;
  const canvasB = document.createElement('canvas');
  canvasB.width = width;
  canvasB.height = height;
  const chromaCanvas = document.createElement('canvas');
  chromaCanvas.width = Math.min(560, width);
  chromaCanvas.height = Math.min(560, height);
  return { canvasA, canvasB, chromaCanvas };
}

export function renderTimelineAtTime(
  ctx: CanvasRenderingContext2D,
  scenes: VideoScene[],
  elapsedSec: number,
  width: number,
  height: number,
  imageCache: Map<string, HTMLImageElement>,
  scratch: CompositorScratch,
  options: { showBrandBadge?: boolean; videoCache?: Map<string, HTMLVideoElement> } = {}
): { sceneIndex: number } {
  if (scenes.length === 0) {
    ctx.fillStyle = '#090714';
    ctx.fillRect(0, 0, width, height);
    return { sceneIndex: 0 };
  }

  const totalDur = getTotalTimelineDuration(scenes);
  const t = Math.max(0, Math.min(totalDur, elapsedSec));
  const globalProgress = totalDur > 0 ? t / totalDur : 0;

  let acc = 0;
  let sceneIndex = scenes.length - 1;
  let sceneStart = 0;
  for (let i = 0; i < scenes.length; i += 1) {
    const dur = Math.max(0.8, scenes[i].durationSec);
    if (t <= acc + dur || i === scenes.length - 1) {
      sceneIndex = i;
      sceneStart = acc;
      break;
    }
    acc += dur;
  }

  const currScene = scenes[sceneIndex];
  const currDur = Math.max(0.8, currScene.durationSec);
  const localT = Math.max(0, t - sceneStart);
  const currProgress = Math.min(1, localT / currDur);

  // Sync video element currentTime if active scene is a video clip
  if (currScene.mediaType === 'video' && currScene.videoUrl && options.videoCache) {
    const vid = options.videoCache.get(currScene.videoUrl);
    if (vid && Number.isFinite(vid.duration) && vid.duration > 0) {
      const trimStart = Math.max(0, Math.min(vid.duration - 0.2, currScene.videoTrimStartSec || 0));
      const trimEnd =
        currScene.videoTrimEndSec && currScene.videoTrimEndSec > trimStart
          ? Math.min(vid.duration, currScene.videoTrimEndSec)
          : vid.duration;
      const trimSpan = Math.max(0.25, trimEnd - trimStart);
      const speed = Math.max(0.25, Math.min(2, currScene.playbackSpeed ?? 1));
      const targetTime = trimStart + ((localT * speed) % trimSpan);
      if (Math.abs(vid.currentTime - targetTime) > 0.08 && !vid.seeking) {
        try {
          vid.currentTime = targetTime;
        } catch {
          // Ignore seek errors while loading
        }
      }
    }
  }

  const transitionDur =
    sceneIndex > 0 && currScene.transition !== 'cut'
      ? Math.min(0.45, currDur * 0.35)
      : 0;

  if (transitionDur > 0 && localT < transitionDur) {
    const prevScene = scenes[sceneIndex - 1];
    const tp = easeInOutSine(localT / transitionDur);

    if (scratch.canvasA.width !== width || scratch.canvasA.height !== height) {
      scratch.canvasA.width = width;
      scratch.canvasA.height = height;
      scratch.canvasB.width = width;
      scratch.canvasB.height = height;
    }
    const ctxA = scratch.canvasA.getContext('2d');
    const ctxB = scratch.canvasB.getContext('2d');
    if (ctxA && ctxB) {
      drawSceneFrame(ctxA, prevScene, width, height, 1, imageCache, {
        showBrandBadge: options.showBrandBadge,
        globalProgress,
        videoCache: options.videoCache,
        chromaCanvas: scratch.chromaCanvas,
      });
      drawSceneFrame(ctxB, currScene, width, height, currProgress, imageCache, {
        showBrandBadge: options.showBrandBadge,
        globalProgress,
        videoCache: options.videoCache,
        chromaCanvas: scratch.chromaCanvas,
      });

      ctx.clearRect(0, 0, width, height);
      switch (currScene.transition) {
        case 'slide-left': {
          const offset = Math.round(width * tp);
          ctx.drawImage(scratch.canvasA, -offset, 0);
          ctx.drawImage(scratch.canvasB, width - offset, 0);
          break;
        }
        case 'slide-up': {
          const offset = Math.round(height * tp);
          ctx.drawImage(scratch.canvasA, 0, -offset);
          ctx.drawImage(scratch.canvasB, 0, height - offset);
          break;
        }
        case 'wipe-right': {
          ctx.drawImage(scratch.canvasA, 0, 0);
          const wipeW = Math.max(1, Math.round(width * tp));
          ctx.drawImage(scratch.canvasB, 0, 0, wipeW, height, 0, 0, wipeW, height);
          break;
        }
        case 'zoom-dissolve': {
          ctx.save();
          ctx.globalAlpha = 1 - tp;
          const outScale = 1 + 0.12 * tp;
          ctx.translate(width / 2, height / 2);
          ctx.scale(outScale, outScale);
          ctx.drawImage(scratch.canvasA, -width / 2, -height / 2);
          ctx.restore();

          ctx.save();
          ctx.globalAlpha = tp;
          const inScale = 1.08 - 0.08 * tp;
          ctx.translate(width / 2, height / 2);
          ctx.scale(inScale, inScale);
          ctx.drawImage(scratch.canvasB, -width / 2, -height / 2);
          ctx.restore();
          break;
        }
        case 'fade':
        default: {
          ctx.drawImage(scratch.canvasA, 0, 0);
          ctx.save();
          ctx.globalAlpha = tp;
          ctx.drawImage(scratch.canvasB, 0, 0);
          ctx.restore();
          break;
        }
      }
      return { sceneIndex };
    }
  }

  drawSceneFrame(ctx, currScene, width, height, currProgress, imageCache, {
    showBrandBadge: options.showBrandBadge,
    globalProgress,
    sceneIndex,
    sceneCount: scenes.length,
    videoCache: options.videoCache,
    chromaCanvas: scratch.chromaCanvas,
  });
  return { sceneIndex };
}

export interface RenderProgressInfo {
  percent: number;
  elapsedSec: number;
  totalDurationSec: number;
  sceneIndex: number;
  sceneCount: number;
}

export interface RenderedWebmResult {
  blob: Blob;
  url: string;
  fileName: string;
  aspectRatio: VideoAspectRatio;
  container: ExportContainerFormat;
  width: number;
  height: number;
  mimeType: string;
  durationSec: number;
  sizeBytes: number;
}

export function buildWebmFileName(
  aspectRatio: VideoAspectRatio,
  container: ExportContainerFormat = 'webm',
  resolutionLabel?: string
): string {
  const ratioTag = aspectRatio.replace(':', 'x');
  const resTag = resolutionLabel ? `-${resolutionLabel}` : '';
  return `aayush-video-${ratioTag}${resTag}.${container}`;
}

export function triggerBrowserBlobDownload(
  blob: Blob,
  fileName: string,
  options?: { trackUrl?: (url: string) => void; untrackUrl?: (url: string) => void; revokeDelayMs?: number }
): { ok: true } | { ok: false; error: string } {
  try {
    if (!(blob instanceof Blob) || blob.size === 0) {
      return {
        ok: false,
        error: 'Exported video is empty or missing. Please export the video again.',
      };
    }
    const downloadUrl = URL.createObjectURL(blob);
    options?.trackUrl?.(downloadUrl);

    const anchor = document.createElement('a');
    anchor.href = downloadUrl;
    anchor.download = fileName;
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();

    window.setTimeout(() => {
      try {
        anchor.remove();
      } catch {
        // Ignore DOM cleanup errors
      }
    }, 150);

    const revokeDelay = Math.max(5000, options?.revokeDelayMs ?? 60_000);
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(downloadUrl);
        options?.untrackUrl?.(downloadUrl);
      } catch {
        // Ignore
      }
    }, revokeDelay);

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Browser failed to start the video file download.',
    };
  }
}

async function setupExportAudioMix(params: {
  scenes: VideoScene[];
  totalDurationSec: number;
  audioMix?: TimelineAudioMix;
}): Promise<{ audioCtx: AudioContext; destination: MediaStreamAudioDestinationNode } | null> {
  const { scenes, totalDurationSec, audioMix } = params;
  const hasAnyVoice = scenes.some((s) => Boolean(s.voiceAudioUrl));
  const hasAnySfx = scenes.some((s) => s.sfxPreset && s.sfxPreset !== 'none');
  const hasBgm = Boolean(audioMix?.bgmUrl);
  if (!hasAnyVoice && !hasAnySfx && !hasBgm) return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const audioCtx = new AudioCtx();
  const destination = audioCtx.createMediaStreamDestination();
  const now = audioCtx.currentTime + 0.05;

  const decodeUrl = async (url: string): Promise<AudioBuffer | null> => {
    try {
      const resp = await fetch(url);
      const arr = await resp.arrayBuffer();
      return await audioCtx.decodeAudioData(arr);
    } catch {
      return null;
    }
  };

  if (audioMix?.bgmUrl) {
    const bgmBuf = await decodeUrl(audioMix.bgmUrl);
    if (bgmBuf) {
      const src = audioCtx.createBufferSource();
      src.buffer = bgmBuf;
      src.loop = true;
      const gain = audioCtx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, audioMix.bgmVolume ?? 0.35));
      src.connect(gain);
      gain.connect(destination);
      const trimStart = Math.max(0, Math.min(bgmBuf.duration - 0.2, audioMix.bgmTrimStartSec || 0));
      const trimEnd =
        audioMix.bgmTrimEndSec > trimStart
          ? Math.min(bgmBuf.duration, audioMix.bgmTrimEndSec)
          : bgmBuf.duration;
      const clipDur = Math.max(0.2, Math.min(totalDurationSec, trimEnd - trimStart));
      src.start(now, trimStart, Math.min(totalDurationSec, clipDur + 0.1));
      src.stop(now + totalDurationSec + 0.2);
    }
  }

  let accSec = 0;
  for (const sc of scenes) {
    const scDur = Math.max(0.8, sc.durationSec);
    const scStartAt = now + accSec;

    if (sc.voiceAudioUrl) {
      const vBuf = await decodeUrl(sc.voiceAudioUrl);
      if (vBuf) {
        const src = audioCtx.createBufferSource();
        src.buffer = vBuf;
        const gain = audioCtx.createGain();
        const vol = (sc.voiceVolume ?? 1) * (audioMix?.masterVoiceVolume ?? 1);
        gain.gain.value = Math.max(0, Math.min(1.5, vol));
        src.connect(gain);
        gain.connect(destination);
        src.start(scStartAt, 0, Math.min(vBuf.duration, scDur));
      }
    }

    if (sc.sfxPreset && sc.sfxPreset !== 'none') {
      scheduleProceduralSfx(audioCtx, destination, sc.sfxPreset, scStartAt);
    }

    accSec += scDur;
  }

  return { audioCtx, destination };
}

function scheduleProceduralSfx(
  ctx: AudioContext,
  dest: AudioNode,
  preset: SfxPreset,
  startTime: number
) {
  if (preset === 'chime') {
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = startTime + i * 0.08;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  } else if (preset === 'impact') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, startTime);
    osc.frequency.exponentialRampToValueAtTime(38, startTime + 0.45);
    gain.gain.setValueAtTime(0.32, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.5);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + 0.55);
  } else if (preset === 'ambient') {
    [220, 277.18].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.08, startTime + 0.4);
      gain.gain.linearRampToValueAtTime(0.001, startTime + 1.6);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(startTime);
      osc.stop(startTime + 1.65);
    });
  } else if (preset === 'whoosh') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, startTime);
    osc.frequency.exponentialRampToValueAtTime(620, startTime + 0.25);
    osc.frequency.exponentialRampToValueAtTime(140, startTime + 0.55);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(0.12, startTime + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.6);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + 0.65);
  }
}

export async function exportScenesToWebm(params: {
  scenes: VideoScene[];
  aspectRatio: VideoAspectRatio;
  resolutionTier?: ExportResolutionTier;
  customWidth?: number;
  customHeight?: number;
  container?: ExportContainerFormat;
  lowMemoryMode?: boolean;
  audioMix?: TimelineAudioMix;
  showBrandBadge?: boolean;
  fps?: number;
  onProgress?: (info: RenderProgressInfo) => void;
  signal?: AbortSignal;
}): Promise<RenderedWebmResult> {
  const {
    scenes,
    aspectRatio,
    resolutionTier = '720p',
    customWidth,
    customHeight,
    container = 'webm',
    lowMemoryMode = false,
    audioMix,
    showBrandBadge = true,
    fps: requestedFps = 20,
    onProgress,
    signal,
  } = params;
  if (scenes.length === 0) {
    throw new Error('Add at least one scene before exporting video.');
  }

  const cap = checkWebmExportSupport();
  const desiredMime =
    container === 'mp4'
      ? cap.mp4Supported
        ? cap.selectedMp4MimeType
        : null
      : cap.supported
        ? cap.selectedMimeType
        : null;

  if (!desiredMime) {
    if (container === 'mp4') {
      throw new Error(
        'MP4 hardware encoding via MediaRecorder is unavailable in this browser. Switch export format to WebM.'
      );
    }
    throw new Error(cap.reasonEn || 'WebM recording is not supported in this browser.');
  }

  const dims = resolveExportDimensions({
    aspectRatio,
    resolutionTier,
    customWidth,
    customHeight,
    lowMemoryMode,
  });
  const fps = lowMemoryMode ? Math.min(18, requestedFps) : requestedFps;

  const [imageCache, videoCache] = await Promise.all([
    preloadSceneImages(scenes),
    preloadSceneVideos(scenes),
  ]);
  if (signal?.aborted) {
    throw new Error('Export cancelled.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  canvas.style.cssText =
    'position:fixed;left:0;top:0;width:2px;height:2px;pointer-events:none;z-index:99999;';
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    throw new Error('Could not initialize 2D canvas rendering context.');
  }

  const scratch = createCompositorScratch(dims.width, dims.height);
  const totalDurationSec = getTotalTimelineDuration(scenes);

  renderTimelineAtTime(ctx, scenes, 0, dims.width, dims.height, imageCache, scratch, {
    showBrandBadge,
    videoCache,
  });

  let canvasStream: MediaStream;
  try {
    canvasStream = canvas.captureStream(fps);
  } catch {
    canvas.remove();
    throw new Error('Browser could not capture video frames from canvas.');
  }
  const videoTracks = canvasStream.getVideoTracks();
  if (videoTracks.length === 0) {
    canvasStream.getTracks().forEach((t) => t.stop());
    canvas.remove();
    throw new Error('No video track available from canvas captureStream.');
  }
  const videoTrack = videoTracks[0] as MediaStreamTrack & { requestFrame?: () => void };

  // Optional audio mixing (Voiceover + BGM + SFX)
  let audioResources: { audioCtx: AudioContext; destination: MediaStreamAudioDestinationNode } | null = null;
  try {
    audioResources = await setupExportAudioMix({ scenes, totalDurationSec, audioMix });
  } catch {
    audioResources = null;
  }

  const combinedStream = new MediaStream([...videoTracks]);
  if (audioResources) {
    audioResources.destination.stream.getAudioTracks().forEach((at) => combinedStream.addTrack(at));
  }

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType: desiredMime,
    });
  } catch {
    try {
      recorder = new MediaRecorder(canvasStream, { mimeType: desiredMime });
    } catch {
      recorder = new MediaRecorder(canvasStream);
    }
  }

  const chunks: Blob[] = [];
  let finished = false;

  return new Promise<RenderedWebmResult>((resolve, reject) => {
    let frameTimer = 0;
    let stopTimer = 0;
    let settleTimer = 0;
    let lastProgressAt = 0;

    const cleanup = () => {
      if (frameTimer) window.clearTimeout(frameTimer);
      if (stopTimer) window.clearTimeout(stopTimer);
      if (settleTimer) window.clearTimeout(settleTimer);
      combinedStream.getTracks().forEach((track) => track.stop());
      canvasStream.getTracks().forEach((track) => track.stop());
      if (audioResources) {
        void audioResources.audioCtx.close().catch(() => {});
      }
      canvas.remove();
    };

    const onAbort = () => {
      if (finished) return;
      finished = true;
      cleanup();
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Ignore
      }
      reject(new Error('Video rendering was cancelled.'));
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      signal?.removeEventListener('abort', onAbort);
      reject(new Error(`Browser video encoder encountered an error while recording ${container.toUpperCase()}.`));
    };

    recorder.onstop = () => {
      if (finished) return;
      settleTimer = window.setTimeout(() => {
        if (finished) return;
        finished = true;
        cleanup();
        signal?.removeEventListener('abort', onAbort);

        const actualMimeType = (recorder.mimeType && recorder.mimeType.trim()) || desiredMime;
        const blob = new Blob(chunks, { type: actualMimeType });
        if (chunks.length === 0 || blob.size === 0) {
          reject(new Error('Rendered video output was empty (0 bytes). Try Chrome on Android or Desktop.'));
          return;
        }

        const finalize = async () => {
          if (container === 'webm' && actualMimeType.toLowerCase().includes('webm')) {
            try {
              const header = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
              const hasEbmlHeader =
                header.length >= 4 &&
                header[0] === 0x1a &&
                header[1] === 0x45 &&
                header[2] === 0xdf &&
                header[3] === 0xa3;
              if (!hasEbmlHeader) {
                reject(new Error('Browser produced an invalid WebM container header. Please try again in Chrome.'));
                return;
              }
            } catch {
              // Allow non-empty blob if slice check fails unexpectedly
            }
          }

          const url = URL.createObjectURL(blob);
          const resLabel =
            aspectRatio === 'custom'
              ? `${dims.width}x${dims.height}`
              : resolutionTier === '1080p' && !lowMemoryMode
                ? '1080p'
                : undefined;

          resolve({
            blob,
            url,
            fileName: buildWebmFileName(aspectRatio, container, resLabel),
            aspectRatio,
            container,
            width: dims.width,
            height: dims.height,
            mimeType: actualMimeType,
            durationSec: totalDurationSec,
            sizeBytes: blob.size,
          });
        };

        void finalize();
      }, 60);
    };

    let startMs = 0;
    let startedClock = false;
    const frameIntervalMs = Math.max(40, Math.round(1000 / fps));

    const beginTimeline = () => {
      if (startedClock || finished || signal?.aborted) return;
      startedClock = true;
      startMs = performance.now();
      frameTimer = window.setTimeout(step, 40);
    };

    recorder.onstart = () => {
      beginTimeline();
    };

    const step = () => {
      if (finished || signal?.aborted) return;
      const frameStartMs = performance.now();
      const elapsedSec = (frameStartMs - startMs) / 1000;
      const clampedSec = Math.min(totalDurationSec, elapsedSec);

      const { sceneIndex } = renderTimelineAtTime(
        ctx,
        scenes,
        clampedSec,
        dims.width,
        dims.height,
        imageCache,
        scratch,
        { showBrandBadge, videoCache }
      );

      if (videoTrack && typeof videoTrack.requestFrame === 'function') {
        videoTrack.requestFrame();
      }

      if (frameStartMs - lastProgressAt >= 200 || lastProgressAt === 0) {
        lastProgressAt = frameStartMs;
        onProgress?.({
          percent: Math.min(99, Math.round((clampedSec / Math.max(0.1, totalDurationSec)) * 100)),
          elapsedSec: clampedSec,
          totalDurationSec,
          sceneIndex,
          sceneCount: scenes.length,
        });
      }

      if (elapsedSec >= totalDurationSec) {
        onProgress?.({
          percent: 100,
          elapsedSec: totalDurationSec,
          totalDurationSec,
          sceneIndex: scenes.length - 1,
          sceneCount: scenes.length,
        });
        stopTimer = window.setTimeout(() => {
          try {
            if (recorder.state !== 'inactive') recorder.stop();
          } catch {
            // Handled via onstop/onerror
          }
        }, 300);
        return;
      }

      const drawElapsedMs = performance.now() - frameStartMs;
      const nextDelayMs = Math.max(25, frameIntervalMs - drawElapsedMs);
      frameTimer = window.setTimeout(step, nextDelayMs);
    };

    try {
      recorder.start(250);
    } catch (err) {
      finished = true;
      cleanup();
      signal?.removeEventListener('abort', onAbort);
      reject(
        new Error(
          err instanceof Error
            ? `Failed to start ${container.toUpperCase()} recording: ${err.message}`
            : `Failed to start ${container.toUpperCase()} recording in this browser.`
        )
      );
      return;
    }

    let warmupCount = 0;
    const warmupPulse = () => {
      if (startedClock || finished || signal?.aborted) return;
      renderTimelineAtTime(ctx, scenes, 0, dims.width, dims.height, imageCache, scratch, {
        showBrandBadge,
        videoCache,
      });
      if (videoTrack && typeof videoTrack.requestFrame === 'function') {
        videoTrack.requestFrame();
      }
      warmupCount += 1;
      if (warmupCount >= 18) {
        beginTimeline();
        return;
      }
      frameTimer = window.setTimeout(warmupPulse, 65);
    };
    warmupPulse();
  });
}
