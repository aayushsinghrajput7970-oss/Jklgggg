import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Film,
  Upload,
  Wand2,
  Scissors,
  Camera,
  Loader2,
  AlertCircle,
  Download,
  Video,
  Layers,
  CheckCircle2,
  Play,
  Pause,
  Plus,
  Copy,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  SkipBack,
  SkipForward,
  Unlock,
  Languages,
  Sliders,
  X,
  Undo2,
  Redo2,
  GitMerge,
  SplitSquareHorizontal,
  ArrowRightCircle,
  Sparkles,
  Volume2,
  Archive,
  Save,
  RotateCcw,
  Crop,
  Pipette,
  Lock,
  GripVertical,
  Zap,
  Clock,
  Users,
  BookmarkPlus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatStudioFriendlyError, parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';
import {
  enqueueVideoAiTask,
  extractQuotaFailureDetails,
  formatExactResetTime,
  loadVideoAiQueue,
  loadVideoProviderPrefs,
  splitTextIntoLocalScenes,
  VIDEO_AI_QUEUE_EVENT,
} from '../utils/videoAiQueue';
import { StoryboardPanel } from '../components/video-studio/StoryboardPanel';
import { CharactersMediaPanel } from '../components/video-studio/CharactersMediaPanel';
import { VoiceAudioSubtitlesPanel } from '../components/video-studio/VoiceAudioSubtitlesPanel';
import { LipSyncProvidersPanel } from '../components/video-studio/LipSyncProvidersPanel';
import {
  BACKDROP_PALETTES,
  BackdropTheme,
  CAMERA_PRESETS,
  CaptionPosition,
  checkWebmExportSupport,
  createCompositorScratch,
  DEFAULT_SCENE_FX,
  detectAndroidLowMemoryDevice,
  ExportContainerFormat,
  ExportResolutionTier,
  exportScenesToWebm,
  getTotalTimelineDuration,
  loadImageElement,
  loadVideoElement,
  MotionEffect,
  preloadSceneImages,
  preloadSceneVideos,
  RenderedWebmResult,
  RenderProgressInfo,
  renderTimelineAtTime,
  resolveExportDimensions,
  sampleCornerColorFromMedia,
  SceneTransition,
  SceneVisualEffects,
  SfxPreset,
  TimelineAudioMix,
  triggerBrowserBlobDownload,
  VIDEO_FORMATS,
  VideoAspectRatio,
  VideoScene,
  VisualFilterPreset,
} from '../utils/localVideoEngine';
import {
  appendExportHistory,
  CharacterProfile,
  clearExportRecoveryDraft,
  clearProjectAutosaveDraft,
  deleteSceneFromLibrary,
  deleteVideoProjectFromCloud,
  deleteVideoProjectLocal,
  duplicateVideoProjectLocal,
  ExportHistoryEntry,
  exportVideoProjectZip,
  FlowVideoTemplate,
  loadExportHistory,
  loadExportRecoveryDraft,
  loadProjectAutosaveDraft,
  loadSavedCharacters,
  loadSavedSceneLibrary,
  loadSavedVideoProjects,
  loadVideoProjectsFromCloud,
  MediaAssetItem,
  SavedSceneTemplate,
  saveCharactersLocal,
  saveExportRecoveryDraft,
  saveProjectAutosaveDraft,
  saveSceneToLibrary,
  saveVideoProjectLocal,
  saveVideoProjectToCloud,
  VideoStudioProject,
} from '../utils/videoProjectStorage';

type StudioTab = 'create' | 'edit' | 'audio' | 'captions' | 'ai-tools' | 'projects';
type InspectorSubTab = 'scene' | 'crop' | 'camera' | 'fx' | 'audio' | 'trimmer';

const MOTION_OPTIONS: { id: MotionEffect; label: string }[] = [
  { id: 'ken-burns', label: 'Ken Burns (Zoom + Pan)' },
  { id: 'dolly-in', label: 'Cinematic Dolly In' },
  { id: 'dolly-out', label: 'Cinematic Dolly Out' },
  { id: 'pan-left', label: 'Pan Left' },
  { id: 'pan-right', label: 'Pan Right' },
  { id: 'tracking-left', label: 'Tracking Left' },
  { id: 'tracking-right', label: 'Tracking Right' },
  { id: 'tilt-up', label: 'Tilt Up' },
  { id: 'tilt-down', label: 'Tilt Down' },
  { id: 'zoom-in', label: 'Smooth Zoom In' },
  { id: 'zoom-out', label: 'Smooth Zoom Out' },
  { id: 'rotate-cw', label: 'Rotate Clockwise' },
  { id: 'rotate-ccw', label: 'Rotate Counter-CW' },
  { id: 'static', label: 'Static (Locked Tripod)' },
];

const TRANSITION_OPTIONS: { id: SceneTransition; label: string }[] = [
  { id: 'fade', label: 'Crossfade' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'zoom-dissolve', label: 'Zoom Dissolve' },
  { id: 'wipe-right', label: 'Wipe Right' },
  { id: 'cut', label: 'Hard Cut' },
];

const BACKDROP_OPTIONS: { id: BackdropTheme; label: string }[] = [
  { id: 'violet', label: 'Violet Nebula' },
  { id: 'indigo', label: 'Deep Indigo' },
  { id: 'sunset', label: 'Warm Sunset' },
  { id: 'emerald', label: 'Emerald Mint' },
  { id: 'crimson', label: 'Crimson Pulse' },
  { id: 'noir', label: 'Obsidian Noir' },
];

const FILTER_PRESETS: { id: VisualFilterPreset; label: string }[] = [
  { id: 'none', label: 'Natural' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'warm', label: 'Warm Gold' },
  { id: 'cool', label: 'Cool Teal' },
  { id: 'noir', label: 'Noir B&W' },
  { id: 'cyber', label: 'Cyber Neon' },
  { id: 'vintage', label: 'Vintage Film' },
];

const CAPTION_PRESETS: {
  id: string;
  label: string;
  lang: 'en' | 'hi' | 'bilingual';
  title: string;
  subtitle: string;
}[] = [
  {
    id: 'hi-tech',
    label: 'Hindi · Tech Update',
    lang: 'hi',
    title: 'नया दिन, नई शुरुआत',
    subtitle: 'AAYUSH AI Flow Studio के साथ अपने आइडिया को शानदार वीडियो में बदलें!',
  },
  {
    id: 'hi-motivation',
    label: 'Hindi · Motivation',
    lang: 'hi',
    title: 'मेहनत से हर मंज़िल आसान है',
    subtitle: 'छोटे कदम ही एक दिन बड़ी कामयाबी बनते हैं।',
  },
  {
    id: 'en-shorts',
    label: 'English · Creator Hook',
    lang: 'en',
    title: 'Watch Until The End',
    subtitle: 'Create cinematic multi-scene Reels free right inside your browser.',
  },
  {
    id: 'bilingual-cta',
    label: 'Hinglish · Follow / Share',
    lang: 'bilingual',
    title: 'Like, Share & Subscribe',
    subtitle: 'ऐसी ही और AI टिप्स के लिए अभी जुड़ें · Built with AAYUSH AI',
  },
];

function createSceneId(): string {
  return `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function createInitialScenes(): VideoScene[] {
  return [
    {
      id: createSceneId(),
      title: 'AAYUSH AI · Flow Studio',
      subtitle: 'बिना किसी पेड बिलिंग के ब्राउज़र में सिनेमाई वीडियो बनाएं',
      captionLang: 'bilingual',
      durationSec: 2.5,
      motion: 'dolly-in',
      transition: 'fade',
      backdrop: 'violet',
      captionPosition: 'bottom',
      accentColor: '#8B5CF6',
      overlayText: 'FREE FLOW ENGINE',
      overlayPosition: 'top-right',
      cameraIntensity: 1.05,
      playbackSpeed: 1,
      sfxPreset: 'none',
      fx: { ...DEFAULT_SCENE_FX },
    },
    {
      id: createSceneId(),
      title: 'Hindi & English Captions',
      subtitle: 'फ़र्स्ट/लास्ट फ़्रेम, कैमरा पैन-डॉली, क्रोमा की और AI स्टोरीबोर्ड।',
      captionLang: 'hi',
      durationSec: 2.5,
      motion: 'tracking-left',
      transition: 'slide-left',
      backdrop: 'indigo',
      captionPosition: 'bottom',
      accentColor: '#38BDF8',
      cameraIntensity: 1.0,
      playbackSpeed: 1,
      sfxPreset: 'none',
      fx: { ...DEFAULT_SCENE_FX },
    },
    {
      id: createSceneId(),
      title: 'Export Real .WebM Video',
      subtitle: 'Ready for Shorts (9:16), Landscape (16:9), Square (1:1), or 1080p.',
      captionLang: 'en',
      durationSec: 2.5,
      motion: 'zoom-out',
      transition: 'zoom-dissolve',
      backdrop: 'emerald',
      captionPosition: 'center',
      accentColor: '#10B981',
      cameraIntensity: 1.0,
      playbackSpeed: 1,
      sfxPreset: 'none',
      fx: { ...DEFAULT_SCENE_FX },
    },
  ];
}

function formatSeconds(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const VideoStudioPage: React.FC = () => {
  const { user, paidGates, logAppError, canMakeFreeAiCall, trackUsage, serverQuota } = useApp();

  const [tab, setTab] = useState<StudioTab>('create');
  const [inspectorTab, setInspectorTab] = useState<InspectorSubTab>('scene');
  const [aiToolView, setAiToolView] = useState<'all' | 'storyboard' | 'providers'>('all');

  // --- Drag-and-Drop, Multi-Track Timeline, Quick Auto-Split, Per-Scene AI ---
  const [draggedSceneIdx, setDraggedSceneIdx] = useState<number | null>(null);
  const [dragOverSceneIdx, setDragOverSceneIdx] = useState<number | null>(null);
  const [showQuickSplitDrawer, setShowQuickSplitDrawer] = useState(false);
  const [showQuickSceneLib, setShowQuickSceneLib] = useState(false);
  const [quickSplitScript, setQuickSplitScript] = useState('');
  const [quickSplitBusy, setQuickSplitBusy] = useState(false);
  const [sceneEnhanceBusy, setSceneEnhanceBusy] = useState(false);
  const [sceneStillBusy, setSceneStillBusy] = useState(false);
  const [sceneAiCachedHit, setSceneAiCachedHit] = useState(false);
  const [timelineQuotaQueueOffer, setTimelineQuotaQueueOffer] = useState<{
    type: 'enhance-prompt' | 'auto-split' | 'keyframe-image';
    label: string;
    targetSceneId?: string;
    payload: Record<string, unknown>;
    resetAtIso?: string;
    retryAfterSec?: number;
    message: string;
  } | null>(null);
  const [queuedAiCount, setQueuedAiCount] = useState(() =>
    loadVideoAiQueue().filter((t) => t.status !== 'completed').length
  );

  // --- Project, Undo/Redo, Characters, Scene Library, Cloud Sync & Media (M3, M7, M10) ---
  const [projectId, setProjectId] = useState(() => `proj-${Date.now().toString(36)}`);
  const [projectTitle, setProjectTitle] = useState('AAYUSH Flow Video Project');
  const [scenes, setScenes] = useState<VideoScene[]>(() => createInitialScenes());
  const [historyPast, setHistoryPast] = useState<VideoScene[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<VideoScene[][]>([]);

  const [characters, setCharacters] = useState<CharacterProfile[]>(() => loadSavedCharacters());
  const [savedProjects, setSavedProjects] = useState<VideoStudioProject[]>(() => loadSavedVideoProjects());
  const [savedSceneLibrary, setSavedSceneLibrary] = useState<SavedSceneTemplate[]>(() => loadSavedSceneLibrary());
  const [cloudProjects, setCloudProjects] = useState<VideoStudioProject[]>([]);
  const [cloudSyncBusy, setCloudSyncBusy] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [exportHistory, setExportHistory] = useState<ExportHistoryEntry[]>(() => loadExportHistory());
  const [mediaLibrary, setMediaLibrary] = useState<MediaAssetItem[]>([]);
  const [recoveryDraft, setRecoveryDraft] = useState(() => loadExportRecoveryDraft());
  const [autosaveDraft, setAutosaveDraft] = useState(() => loadProjectAutosaveDraft());
  const [lastAutosavedAt, setLastAutosavedAt] = useState<string | null>(null);
  const [sampleBgBusy, setSampleBgBusy] = useState(false);

  // --- Format, Resolution, Audio Mix, Android Low-Memory (M5, M9, M12) ---
  const [selectedSceneId, setSelectedSceneId] = useState<string>('');
  const [creatorAspectRatio, setCreatorAspectRatio] = useState<VideoAspectRatio>('9:16');
  const [resolutionTier, setResolutionTier] = useState<ExportResolutionTier>('720p');
  const [customWidth, setCustomWidth] = useState(720);
  const [customHeight, setCustomHeight] = useState(1280);
  const [exportContainer, setExportContainer] = useState<ExportContainerFormat>('webm');
  const [lowMemoryMode, setLowMemoryMode] = useState<boolean>(() => detectAndroidLowMemoryDevice());
  const [showBrandBadge, setShowBrandBadge] = useState(true);
  const [audioMix, setAudioMix] = useState<TimelineAudioMix>({
    bgmVolume: 0.35,
    bgmTrimStartSec: 0,
    bgmTrimEndSec: 0,
    masterVoiceVolume: 1,
  });

  // --- Playback & Export State ---
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewTimeSec, setPreviewTimeSec] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [renderProgress, setRenderProgress] = useState<RenderProgressInfo | null>(null);
  const [exportedResult, setExportedResult] = useState<RenderedWebmResult | null>(null);
  const [creatorNotice, setCreatorNotice] = useState<string | null>(null);
  const [creatorError, setCreatorError] = useState<string | null>(null);
  const [mediaCacheVersion, setMediaCacheVersion] = useState(0);

  // --- Preserved Standalone Video Trimmer & Snapshot Extractor ---
  const [trimmerVideoUrl, setTrimmerVideoUrl] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [trimmerDuration, setTrimmerDuration] = useState(0);

  const webmSupport = useMemo(() => checkWebmExportSupport(), []);
  const activeScene = useMemo(
    () => scenes.find((s) => s.id === selectedSceneId) || scenes[0] || null,
    [scenes, selectedSceneId]
  );
  const activeSceneIndex = useMemo(
    () => (activeScene ? scenes.findIndex((s) => s.id === activeScene.id) : 0),
    [scenes, activeScene]
  );
  const totalDurationSec = useMemo(() => getTotalTimelineDuration(scenes), [scenes]);

  const exportDims = useMemo(
    () =>
      resolveExportDimensions({
        aspectRatio: creatorAspectRatio,
        resolutionTier,
        customWidth,
        customHeight,
        lowMemoryMode,
      }),
    [creatorAspectRatio, resolutionTier, customWidth, customHeight, lowMemoryMode]
  );

  // Preview canvas runs cleanly at standard aspect dimensions for smooth 60fps UI responsiveness
  const previewDims = useMemo(() => {
    if (creatorAspectRatio === 'custom') {
      return resolveExportDimensions({
        aspectRatio: 'custom',
        resolutionTier: 'custom',
        customWidth,
        customHeight,
        lowMemoryMode: true,
      });
    }
    return {
      width: VIDEO_FORMATS[creatorAspectRatio].width,
      height: VIDEO_FORMATS[creatorAspectRatio].height,
    };
  }, [creatorAspectRatio, customWidth, customHeight]);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const trimmerVideoRef = useRef<HTMLVideoElement | null>(null);
  const trimmerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const videoCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const scratchRef = useRef(createCompositorScratch(previewDims.width, previewDims.height));
  const playRafRef = useRef<number>(0);
  const previewTimeRef = useRef<number>(0);
  const exportAbortRef = useRef<AbortController | null>(null);
  const createdObjectUrlsRef = useRef<Set<string>>(new Set());

  const batchUploadInputRef = useRef<HTMLInputElement | null>(null);
  const singleSceneUploadInputRef = useRef<HTMLInputElement | null>(null);
  const endFrameUploadInputRef = useRef<HTMLInputElement | null>(null);
  const refImagesUploadInputRef = useRef<HTMLInputElement | null>(null);
  const timelineVideoClipInputRef = useRef<HTMLInputElement | null>(null);

  // Undo/Redo commit helper
  const commitScenesChange = useCallback(
    (updater: VideoScene[] | ((prev: VideoScene[]) => VideoScene[]), recordHistory = true) => {
      setScenes((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (recordHistory) {
          setHistoryPast((past) => [...past.slice(-24), prev]);
          setHistoryFuture([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setIsPlaying(false);
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setScenes((curr) => {
        setHistoryFuture((fut) => [curr, ...fut.slice(0, 24)]);
        return previous;
      });
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setIsPlaying(false);
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const [nextState, ...rest] = fut;
      setScenes((curr) => {
        setHistoryPast((past) => [...past.slice(-24), curr]);
        return nextState;
      });
      return rest;
    });
  }, []);

  const addMediaAsset = useCallback(
    (kind: 'image' | 'video' | 'audio', url: string, name: string, mimeType: string) => {
      setMediaLibrary((prev) => {
        if (prev.some((m) => m.url === url)) return prev;
        return [
          {
            id: `asset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            kind,
            name,
            url,
            mimeType,
            createdAt: new Date().toISOString(),
          },
          ...prev.slice(0, 39),
        ];
      });
    },
    []
  );

  // Keep selectedSceneId valid
  useEffect(() => {
    if (scenes.length > 0 && !scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(scenes[0].id);
    }
  }, [scenes, selectedSceneId]);

  // Preload start/end images & video clips whenever scenes mutate
  useEffect(() => {
    let cancelled = false;
    void Promise.all([preloadSceneImages(scenes), preloadSceneVideos(scenes)]).then(([imgs, vids]) => {
      if (cancelled) return;
      imageCacheRef.current = imgs;
      videoCacheRef.current = vids;
      setMediaCacheVersion((v) => v + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [scenes]);

  // Sync queued AI tasks badge count
  useEffect(() => {
    const syncCount = () =>
      setQueuedAiCount(loadVideoAiQueue().filter((t) => t.status !== 'completed').length);
    window.addEventListener(VIDEO_AI_QUEUE_EVENT, syncCount);
    return () => window.removeEventListener(VIDEO_AI_QUEUE_EVENT, syncCount);
  }, []);

  // Cleanup tracked ObjectURLs on unmount
  useEffect(() => {
    const urlSet = createdObjectUrlsRef.current;
    return () => {
      exportAbortRef.current?.abort();
      urlSet.forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // Ignore
        }
      });
      urlSet.clear();
    };
  }, []);

  const drawFrameAt = useCallback(
    (timeSec: number) => {
      const cvs = previewCanvasRef.current;
      if (!cvs) return;
      if (cvs.width !== previewDims.width || cvs.height !== previewDims.height) {
        cvs.width = previewDims.width;
        cvs.height = previewDims.height;
      }
      const ctx = cvs.getContext('2d');
      if (!ctx) return;
      renderTimelineAtTime(
        ctx,
        scenes,
        timeSec,
        previewDims.width,
        previewDims.height,
        imageCacheRef.current,
        scratchRef.current,
        { showBrandBadge, videoCache: videoCacheRef.current }
      );
    },
    [scenes, previewDims.width, previewDims.height, showBrandBadge]
  );

  // Sync static canvas while paused
  useEffect(() => {
    previewTimeRef.current = Math.min(previewTimeSec, totalDurationSec);
    if (!isPlaying) {
      drawFrameAt(previewTimeRef.current);
    }
  }, [previewTimeSec, totalDurationSec, isPlaying, drawFrameAt, mediaCacheVersion]);

  // Real-time preview loop
  useEffect(() => {
    if (!isPlaying) return;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const nextTime = previewTimeRef.current + dt;
      if (nextTime >= totalDurationSec) {
        previewTimeRef.current = 0;
        setPreviewTimeSec(0);
        drawFrameAt(0);
        setIsPlaying(false);
        return;
      }
      previewTimeRef.current = nextTime;
      setPreviewTimeSec(nextTime);
      drawFrameAt(nextTime);
      playRafRef.current = requestAnimationFrame(tick);
    };
    playRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (playRafRef.current) cancelAnimationFrame(playRafRef.current);
    };
  }, [isPlaying, totalDurationSec, drawFrameAt]);

  const getSceneStartTime = useCallback(
    (targetIndex: number) => {
      let acc = 0;
      for (let i = 0; i < targetIndex && i < scenes.length; i += 1) {
        acc += Math.max(0.8, scenes[i].durationSec);
      }
      return acc;
    },
    [scenes]
  );

  const jumpToScene = (index: number) => {
    const safeIdx = Math.max(0, Math.min(scenes.length - 1, index));
    const target = scenes[safeIdx];
    if (!target) return;
    setSelectedSceneId(target.id);
    const startSec = getSceneStartTime(safeIdx);
    const previewOffset = Math.min(startSec + 0.55, startSec + target.durationSec * 0.6);
    setPreviewTimeSec(previewOffset);
  };

  const updateActiveScene = (patch: Partial<VideoScene>, recordHistory = false) => {
    if (!activeScene) return;
    commitScenesChange(
      (prev) => prev.map((s) => (s.id === activeScene.id ? { ...s, ...patch } : s)),
      recordHistory
    );
  };

  const updateActiveSceneFx = (fxPatch: Partial<SceneVisualEffects>) => {
    if (!activeScene) return;
    const nextFx: SceneVisualEffects = {
      ...(activeScene.fx || DEFAULT_SCENE_FX),
      ...fxPatch,
    };
    updateActiveScene({ fx: nextFx });
  };

  // --- Media Uploads (Gallery Images, Last Frame, Video Clips) ---
  const handleBatchGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = '';

    setCreatorError(null);
    setCreatorNotice(null);

    const addedScenes: VideoScene[] = [];
    const failedFiles: string[] = [];

    for (const file of files) {
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)) {
        failedFiles.push(file.name);
        continue;
      }
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await loadImageElement(objectUrl);
        imageCacheRef.current.set(objectUrl, img);
        createdObjectUrlsRef.current.add(objectUrl);
        addMediaAsset('image', objectUrl, file.name, file.type || 'image/jpeg');
        const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 32);
        addedScenes.push({
          id: createSceneId(),
          title: cleanTitle || `Scene ${scenes.length + addedScenes.length + 1}`,
          subtitle: 'गैलरी फ़ोटो से बनाया गया · Custom Photo Scene',
          captionLang: 'bilingual',
          durationSec: 3,
          motion: addedScenes.length % 2 === 0 ? 'ken-burns' : 'dolly-in',
          transition: addedScenes.length % 2 === 0 ? 'slide-left' : 'fade',
          backdrop: 'violet',
          captionPosition: 'bottom',
          accentColor: '#8B5CF6',
          fx: { ...DEFAULT_SCENE_FX },
          imageUrl: objectUrl,
          imageName: file.name,
        });
      } catch {
        URL.revokeObjectURL(objectUrl);
        failedFiles.push(file.name);
      }
    }

    if (addedScenes.length > 0) {
      setIsPlaying(false);
      const startSec = getTotalTimelineDuration(scenes);
      commitScenesChange((prev) => [...prev, ...addedScenes], true);
      setSelectedSceneId(addedScenes[0].id);
      setPreviewTimeSec(startSec + 0.55);
      setMediaCacheVersion((v) => v + 1);
      setCreatorNotice(
        `Added ${addedScenes.length} gallery photo scene${addedScenes.length > 1 ? 's' : ''}.`
      );
    }

    if (failedFiles.length > 0) {
      setCreatorError(
        `Could not load ${failedFiles.join(', ')}. Choose valid JPG, PNG, or WebP images.`
      );
    }
  };

  const handleReplaceFrameImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'start' | 'end'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeScene) return;

    setCreatorError(null);
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadImageElement(objectUrl);
      imageCacheRef.current.set(objectUrl, img);
      createdObjectUrlsRef.current.add(objectUrl);
      addMediaAsset('image', objectUrl, file.name, file.type || 'image/jpeg');

      commitScenesChange(
        (prev) =>
          prev.map((s) =>
            s.id === activeScene.id
              ? target === 'start'
                ? { ...s, mediaType: 'image', imageUrl: objectUrl, imageName: file.name }
                : { ...s, endImageUrl: objectUrl, endImageName: file.name }
              : s
          ),
        true
      );
      setMediaCacheVersion((v) => v + 1);
      setCreatorNotice(
        `Attached "${file.name}" as ${target === 'start' ? 'Start Frame' : 'Last Frame'} on Scene #${activeSceneIndex + 1}.`
      );
    } catch {
      URL.revokeObjectURL(objectUrl);
      setCreatorError(`Unable to decode "${file.name}". Try another photo.`);
    }
  };

  const handleTimelineVideoClipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCreatorError(null);
    const objectUrl = URL.createObjectURL(file);
    try {
      const vid = await loadVideoElement(objectUrl);
      videoCacheRef.current.set(objectUrl, vid);
      createdObjectUrlsRef.current.add(objectUrl);
      addMediaAsset('video', objectUrl, file.name, file.type || 'video/mp4');

      const clipDur = Math.max(1.5, Math.min(8, Math.round((vid.duration || 4) * 2) / 2));
      const newScene: VideoScene = {
        id: createSceneId(),
        mediaType: 'video',
        videoUrl: objectUrl,
        videoName: file.name,
        videoTrimStartSec: 0,
        title: file.name.replace(/\.[^.]+$/, '').slice(0, 32) || `Video Clip ${scenes.length + 1}`,
        subtitle: 'Video Layer Clip · Trim & FX Enabled',
        captionLang: 'en',
        durationSec: clipDur,
        motion: 'static',
        transition: 'fade',
        backdrop: 'noir',
        captionPosition: 'bottom',
        accentColor: '#8B5CF6',
        playbackSpeed: 1,
        fx: { ...DEFAULT_SCENE_FX },
      };

      const startSec = totalDurationSec;
      commitScenesChange((prev) => [...prev, newScene], true);
      setSelectedSceneId(newScene.id);
      setPreviewTimeSec(startSec + 0.4);
      setMediaCacheVersion((v) => v + 1);
      setCreatorNotice(`Added video clip "${file.name}" (${clipDur}s) to Flow Timeline.`);
    } catch {
      URL.revokeObjectURL(objectUrl);
      setCreatorError(`Could not decode video "${file.name}". Try an MP4 or WebM clip.`);
    }
  };

  // --- Timeline Clip Editing Operations (M1 & M7) ---
  const handleAddBlankScene = () => {
    const newScene: VideoScene = {
      id: createSceneId(),
      title: `Scene ${scenes.length + 1}`,
      subtitle: 'यहाँ हिंदी या English कैप्शन लिखें',
      captionLang: 'bilingual',
      durationSec: 2.5,
      motion: 'zoom-in',
      transition: 'fade',
      backdrop: BACKDROP_OPTIONS[scenes.length % BACKDROP_OPTIONS.length].id,
      captionPosition: 'bottom',
      accentColor: '#8B5CF6',
      cameraIntensity: 1,
      playbackSpeed: 1,
      fx: { ...DEFAULT_SCENE_FX },
    };
    const nextStart = totalDurationSec;
    setIsPlaying(false);
    commitScenesChange((prev) => [...prev, newScene], true);
    setSelectedSceneId(newScene.id);
    setPreviewTimeSec(nextStart + 0.5);
  };

  const handleExtendActiveScene = () => {
    if (!activeScene) return;
    const continuation: VideoScene = {
      ...activeScene,
      id: createSceneId(),
      title: `${activeScene.title || 'Scene'} · Continuation`,
      subtitle: 'Extended seamless flow continuation shot',
      imageUrl: activeScene.endImageUrl || activeScene.imageUrl,
      imageName: activeScene.endImageName || activeScene.imageName,
      endImageUrl: undefined,
      endImageName: undefined,
      motion: activeScene.motion === 'dolly-in' ? 'pan-right' : 'dolly-in',
      transition: 'fade',
    };
    setIsPlaying(false);
    commitScenesChange((prev) => {
      const idx = prev.findIndex((s) => s.id === activeScene.id);
      const next = [...prev];
      next.splice(idx + 1, 0, continuation);
      return next;
    }, true);
    setSelectedSceneId(continuation.id);
    setCreatorNotice(`Extended Scene #${activeSceneIndex + 1} with a seamless continuation scene.`);
  };

  const handleSplitActiveScene = () => {
    if (!activeScene || activeScene.durationSec < 1.6) {
      setCreatorError('Scene must be at least 1.6s long to split cleanly into two scenes.');
      return;
    }
    const halfDur = Math.max(0.8, Math.round((activeScene.durationSec / 2) * 10) / 10);
    const partA: VideoScene = {
      ...activeScene,
      durationSec: halfDur,
      title: `${activeScene.title} (Part 1)`,
    };
    const partB: VideoScene = {
      ...activeScene,
      id: createSceneId(),
      durationSec: halfDur,
      title: `${activeScene.title} (Part 2)`,
      transition: 'cut',
      videoTrimStartSec:
        activeScene.mediaType === 'video' ? (activeScene.videoTrimStartSec || 0) + halfDur : undefined,
    };
    setIsPlaying(false);
    commitScenesChange((prev) => {
      const idx = prev.findIndex((s) => s.id === activeScene.id);
      const next = [...prev];
      next.splice(idx, 1, partA, partB);
      return next;
    }, true);
    setSelectedSceneId(partB.id);
    setCreatorNotice(`Split scene into two ${halfDur}s clips.`);
  };

  const handleMergeWithNextScene = () => {
    if (!activeScene || activeSceneIndex < 0 || activeSceneIndex >= scenes.length - 1) return;
    const nextScene = scenes[activeSceneIndex + 1];
    const merged: VideoScene = {
      ...activeScene,
      durationSec: Math.min(12, Math.round((activeScene.durationSec + nextScene.durationSec) * 10) / 10),
      subtitle: [activeScene.subtitle, nextScene.subtitle].filter(Boolean).join(' · ').slice(0, 220),
      endImageUrl: activeScene.endImageUrl || nextScene.imageUrl || nextScene.endImageUrl,
      endImageName: activeScene.endImageName || nextScene.imageName || nextScene.endImageName,
    };
    setIsPlaying(false);
    commitScenesChange((prev) => {
      const next = [...prev];
      next.splice(activeSceneIndex, 2, merged);
      return next;
    }, true);
    setSelectedSceneId(merged.id);
    setCreatorNotice(`Merged Scene #${activeSceneIndex + 1} and Scene #${activeSceneIndex + 2}.`);
  };

  const handleDuplicateActiveScene = () => {
    if (!activeScene) return;
    const copy: VideoScene = {
      ...activeScene,
      id: createSceneId(),
      title: activeScene.title ? `${activeScene.title} (Copy)` : `Scene ${scenes.length + 1}`,
    };
    setIsPlaying(false);
    commitScenesChange((prev) => {
      const idx = prev.findIndex((s) => s.id === activeScene.id);
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    }, true);
    setSelectedSceneId(copy.id);
  };

  const handleMoveScene = (delta: -1 | 1) => {
    if (!activeScene) return;
    const idx = scenes.findIndex((s) => s.id === activeScene.id);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= scenes.length) return;
    handleReorderScene(idx, targetIdx);
  };

  const handleReorderScene = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= scenes.length ||
      toIndex >= scenes.length
    ) {
      return;
    }
    setIsPlaying(false);
    commitScenesChange((prev) => {
      const next = [...prev];
      const [item] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, item);
      return next;
    }, true);
    setCreatorNotice(`Moved scene #${fromIndex + 1} to position #${toIndex + 1}.`);
  };

  const handleDeleteActiveScene = () => {
    if (!activeScene || scenes.length <= 1) return;
    setIsPlaying(false);
    commitScenesChange((prev) => {
      const idx = prev.findIndex((s) => s.id === activeScene.id);
      const next = prev.filter((s) => s.id !== activeScene.id);
      const nextActive = next[Math.min(idx, next.length - 1)];
      if (nextActive) setSelectedSceneId(nextActive.id);
      return next;
    }, true);
    setPreviewTimeSec(0);
  };

  const applyRawAutoSplitScenes = (rawScenes: Array<Record<string, unknown>>, summaryTitle?: string) => {
    const validMotions = new Set(MOTION_OPTIONS.map((m) => m.id));
    const validBackdrops = new Set(BACKDROP_OPTIONS.map((b) => b.id));
    const validTransitions = new Set(TRANSITION_OPTIONS.map((t) => t.id));
    const mapped: VideoScene[] = rawScenes.map((raw, idx) => {
      const motionCandidate = String(raw.cameraPreset || 'dolly-in') as MotionEffect;
      const backdropCandidate = String(raw.backdrop || 'violet') as BackdropTheme;
      const transCandidate = String(raw.transition || 'fade') as SceneTransition;
      return {
        id: createSceneId(),
        title: String(raw.title || `Scene ${idx + 1}`).slice(0, 64),
        subtitle: String(raw.subtitle || raw.narrationText || raw.description || '').slice(0, 220),
        captionLang: 'bilingual',
        durationSec: Math.max(1.5, Math.min(8, Number(raw.durationSec) || 3)),
        motion: validMotions.has(motionCandidate) ? motionCandidate : 'dolly-in',
        transition: validTransitions.has(transCandidate) ? transCandidate : 'fade',
        backdrop: validBackdrops.has(backdropCandidate) ? backdropCandidate : 'violet',
        captionPosition: 'bottom',
        accentColor: '#8B5CF6',
        cameraDirection: String(raw.cameraDirection || 'Smooth cinematic framing'),
        imagePrompt: String(raw.imagePrompt || ''),
        description: String(raw.description || ''),
        fx: { ...DEFAULT_SCENE_FX, filterPreset: 'cinematic' },
      };
    });
    if (mapped.length === 0) return;
    setIsPlaying(false);
    if (summaryTitle) setProjectTitle(summaryTitle.slice(0, 64));
    commitScenesChange(mapped, true);
    setSelectedSceneId(mapped[0].id);
    setPreviewTimeSec(0);
  };

  const handleQuickLocalSplit = () => {
    if (!quickSplitScript.trim()) {
      setCreatorError('Paste script lines or scene beats to split locally.');
      return;
    }
    setCreatorError(null);
    setTimelineQuotaQueueOffer(null);
    const localScenes = splitTextIntoLocalScenes({
      text: quickSplitScript,
      aspectRatio: creatorAspectRatio,
      characters,
    });
    if (localScenes.length === 0) {
      setCreatorError('No scenes could be split from this text.');
      return;
    }
    setIsPlaying(false);
    commitScenesChange(localScenes, true);
    setSelectedSceneId(localScenes[0].id);
    setPreviewTimeSec(0);
    setShowQuickSplitDrawer(false);
    setCreatorNotice(`Split into ${localScenes.length} Flow scenes locally (0 AI quota used).`);
  };

  const handleQuickAiAutoSplit = async () => {
    if (!quickSplitScript.trim()) {
      setCreatorError('Paste script lines or story beats first.');
      return;
    }
    const prefs = loadVideoProviderPrefs();
    const requestPayload = {
      script: quickSplitScript.trim(),
      targetSceneCount: 4,
      aspectRatio: creatorAspectRatio === 'custom' ? '9:16' : creatorAspectRatio,
      language: 'auto',
      characters: characters.map((c) => ({
        name: c.name,
        description: c.description,
        consistencyToken: c.consistencyToken,
      })),
      bypassCache: prefs.bypassCache,
    };
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      const msg = gate.reason || 'Free daily AI quota reached.';
      setCreatorError(msg);
      setTimelineQuotaQueueOffer({
        type: 'auto-split',
        label: `Auto-Split: ${quickSplitScript.trim().slice(0, 36)}`,
        payload: requestPayload,
        resetAtIso: serverQuota?.dailyResetAt,
        message: msg,
      });
      return;
    }

    setQuickSplitBusy(true);
    setCreatorError(null);
    setTimelineQuotaQueueOffer(null);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/video/auto-split'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
      });
      const { data } = await parseApiJson<{
        summary?: string;
        scenes?: Array<Record<string, unknown>>;
        cached?: boolean;
        model?: string;
        error?: string;
        code?: string;
      }>(resp);
      if (!resp.ok || !data?.scenes) {
        const qInfo = extractQuotaFailureDetails(resp.status, data as Record<string, unknown> | null);
        const friendly = formatStudioFriendlyError(
          data?.error || 'AI scene splitting failed.',
          resp.status,
          data?.code
        );
        if (qInfo.isQuotaOrRateLimit) {
          setTimelineQuotaQueueOffer({
            type: 'auto-split',
            label: `Auto-Split: ${quickSplitScript.trim().slice(0, 36)}`,
            payload: requestPayload,
            resetAtIso: qInfo.resetAtIso || serverQuota?.dailyResetAt,
            retryAfterSec: qInfo.retryAfterSec,
            message: friendly,
          });
        }
        throw new Error(friendly);
      }
      applyRawAutoSplitScenes(data.scenes);
      setShowQuickSplitDrawer(false);
      setCreatorNotice(
        `${data.cached ? 'Cached (0 quota used) · ' : ''}AI Auto-Split created ${data.scenes.length} timed scenes.`
      );
      await trackUsage('video', data.model || 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      setCreatorError(err instanceof Error ? err.message : 'Unable to split script with AI.');
    } finally {
      setQuickSplitBusy(false);
    }
  };

  const handleEnhanceActiveScenePrompt = async () => {
    if (!activeScene) return;
    const rawPrompt = (activeScene.imagePrompt || activeScene.subtitle || activeScene.title || '').trim();
    if (!rawPrompt) {
      setCreatorError('Add a title, caption, or visual prompt on this scene first.');
      return;
    }
    const prefs = loadVideoProviderPrefs();
    const assignedChars = characters.filter((c) => (activeScene.characterIds || []).includes(c.id));
    const requestPayload = {
      prompt: rawPrompt,
      style: activeScene.fx?.filterPreset && activeScene.fx.filterPreset !== 'none'
        ? activeScene.fx.filterPreset
        : 'Cinematic',
      aspectRatio: creatorAspectRatio === 'custom' ? '9:16' : creatorAspectRatio,
      cameraPreset: activeScene.motion,
      characters: assignedChars.map((c) => ({
        name: c.name,
        description: c.description,
        consistencyToken: c.consistencyToken,
      })),
      bypassCache: prefs.bypassCache,
    };

    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      const msg = gate.reason || 'Free daily AI quota reached.';
      setCreatorError(msg);
      setTimelineQuotaQueueOffer({
        type: 'enhance-prompt',
        label: `Enhance Scene #${activeSceneIndex + 1}: ${rawPrompt.slice(0, 30)}`,
        targetSceneId: activeScene.id,
        payload: requestPayload,
        resetAtIso: serverQuota?.dailyResetAt,
        message: msg,
      });
      return;
    }

    setSceneEnhanceBusy(true);
    setCreatorError(null);
    setTimelineQuotaQueueOffer(null);
    setSceneAiCachedHit(false);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/video/enhance-prompt'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
      });
      const { data } = await parseApiJson<{
        enhancedPrompt?: string;
        suggestedCameraPreset?: string;
        suggestedCameraDirection?: string;
        cached?: boolean;
        model?: string;
        error?: string;
        code?: string;
      }>(resp);
      if (!resp.ok || !data?.enhancedPrompt) {
        const qInfo = extractQuotaFailureDetails(resp.status, data as Record<string, unknown> | null);
        const friendly = formatStudioFriendlyError(
          data?.error || 'Prompt enhancement failed.',
          resp.status,
          data?.code
        );
        if (qInfo.isQuotaOrRateLimit) {
          setTimelineQuotaQueueOffer({
            type: 'enhance-prompt',
            label: `Enhance Scene #${activeSceneIndex + 1}: ${rawPrompt.slice(0, 30)}`,
            targetSceneId: activeScene.id,
            payload: requestPayload,
            resetAtIso: qInfo.resetAtIso || serverQuota?.dailyResetAt,
            retryAfterSec: qInfo.retryAfterSec,
            message: friendly,
          });
        }
        throw new Error(friendly);
      }

      const suggestedMotion = data.suggestedCameraPreset as MotionEffect | undefined;
      const validMotion = suggestedMotion && MOTION_OPTIONS.some((m) => m.id === suggestedMotion);
      updateActiveScene(
        {
          imagePrompt: data.enhancedPrompt,
          cameraDirection: data.suggestedCameraDirection || activeScene.cameraDirection,
          ...(validMotion ? { motion: suggestedMotion } : {}),
        },
        true
      );
      setSceneAiCachedHit(Boolean(data.cached));
      setCreatorNotice(
        `${data.cached ? 'Cached (0 quota used) · ' : ''}Enhanced Scene #${activeSceneIndex + 1} visual prompt & camera direction.`
      );
      await trackUsage('video', data.model || 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      setCreatorError(err instanceof Error ? err.message : 'Unable to enhance scene prompt.');
    } finally {
      setSceneEnhanceBusy(false);
    }
  };

  const handleGenerateStillForActiveScene = async () => {
    if (!activeScene) return;
    const assignedChars = characters.filter((c) => (activeScene.characterIds || []).includes(c.id));
    const charSuffix = assignedChars
      .map((c) => `${c.name} (${c.description}, ${c.consistencyToken})`)
      .join(', ');
    const basePrompt = (activeScene.imagePrompt || `${activeScene.title}. ${activeScene.subtitle}`).trim();
    const prompt = [basePrompt, charSuffix ? `Character consistency: ${charSuffix}` : '']
      .filter(Boolean)
      .join('. ');
    if (!prompt) {
      setCreatorError('Write an image prompt or title before generating a scene still.');
      return;
    }

    const prefs = loadVideoProviderPrefs();
    const requestPayload = {
      prompt,
      model: prefs.hfModel,
      bypassCache: prefs.bypassCache,
    };
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      const msg = gate.reason || 'Free daily AI quota reached.';
      setCreatorError(msg);
      setTimelineQuotaQueueOffer({
        type: 'keyframe-image',
        label: `HF Still Scene #${activeSceneIndex + 1}`,
        targetSceneId: activeScene.id,
        payload: requestPayload,
        resetAtIso: serverQuota?.dailyResetAt,
        message: msg,
      });
      return;
    }

    setSceneStillBusy(true);
    setCreatorError(null);
    setTimelineQuotaQueueOffer(null);
    setSceneAiCachedHit(false);
    const t0 = performance.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/video/keyframe-image'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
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
        const friendly = formatStudioFriendlyError(
          data?.error || 'Free Hugging Face scene generation failed.',
          resp.status,
          data?.code
        );
        if (qInfo.isQuotaOrRateLimit) {
          setTimelineQuotaQueueOffer({
            type: 'keyframe-image',
            label: `HF Still Scene #${activeSceneIndex + 1}`,
            targetSceneId: activeScene.id,
            payload: requestPayload,
            resetAtIso: qInfo.resetAtIso || serverQuota?.dailyResetAt,
            retryAfterSec: qInfo.retryAfterSec,
            message: friendly,
          });
        }
        throw new Error(friendly);
      }

      updateActiveScene(
        {
          mediaType: 'image',
          imageUrl: data.dataUrl,
          imageName: `ai-scene-${activeSceneIndex + 1}.png`,
          imagePrompt: basePrompt,
        },
        true
      );
      addMediaAsset('image', data.dataUrl, `ai-scene-${activeSceneIndex + 1}.png`, 'image/png');
      setSceneAiCachedHit(Boolean(data.cached));
      setCreatorNotice(
        `${data.cached ? 'Cached (0 quota used) · ' : ''}Generated & attached AI still to Scene #${activeSceneIndex + 1} (${data.model || prefs.hfModel}).`
      );
      await trackUsage('image', data.model || 'hf-flux-schnell', 'success', performance.now() - t0);
    } catch (err) {
      setCreatorError(err instanceof Error ? err.message : 'Unable to generate still for active scene.');
    } finally {
      setSceneStillBusy(false);
    }
  };

  const handleToggleCharacterOnActiveScene = (char: CharacterProfile) => {
    if (!activeScene) return;
    const current = activeScene.characterIds || [];
    const exists = current.includes(char.id);
    const nextIds = exists ? current.filter((id) => id !== char.id) : [...current, char.id];
    let nextPrompt = activeScene.imagePrompt || '';
    if (!exists && !nextPrompt.includes(char.consistencyToken)) {
      const tokenSnippet = `${char.name} (${char.description}) [${char.consistencyToken}]`;
      nextPrompt = nextPrompt ? `${nextPrompt}. ${tokenSnippet}` : tokenSnippet;
    }
    updateActiveScene(
      {
        characterIds: nextIds,
        imagePrompt: nextPrompt,
        ...(!exists && !activeScene.imageUrl && char.referenceImageUrl
          ? { imageUrl: char.referenceImageUrl, imageName: char.referenceImageName }
          : {}),
      },
      true
    );
  };

  // --- Video Export (WebM & Supported MP4 + Recovery Draft + History) ---
  const handleDownloadExportedWebm = useCallback(
    (target: RenderedWebmResult | null = exportedResult) => {
      if (!target || !(target.blob instanceof Blob) || target.blob.size === 0) {
        setCreatorError('No valid exported video is available. Please export your video first.');
        return;
      }
      setCreatorError(null);
      const res = triggerBrowserBlobDownload(target.blob, target.fileName, {
        trackUrl: (u) => createdObjectUrlsRef.current.add(u),
        untrackUrl: (u) => createdObjectUrlsRef.current.delete(u),
      });
      if (!res.ok) {
        setCreatorError(res.error);
        return;
      }
      setCreatorNotice(
        `Downloading ${target.fileName} (${formatBytes(target.sizeBytes)}, ${target.durationSec.toFixed(1)}s).`
      );
    },
    [exportedResult]
  );

  const handleExportVideo = async () => {
    if (exportContainer === 'webm' && !webmSupport.supported) {
      setCreatorError(
        `${webmSupport.reasonEn || 'WebM export is unsupported in this browser.'} ${webmSupport.reasonHi || ''}`.trim()
      );
      return;
    }
    if (exportContainer === 'mp4' && !webmSupport.mp4Supported) {
      setCreatorError('MP4 MediaRecorder is unavailable on this browser. Switch Export Format to WebM.');
      return;
    }
    if (scenes.length === 0) {
      setCreatorError('Add at least one scene before exporting video.');
      return;
    }

    setIsPlaying(false);
    setCreatorError(null);
    setCreatorNotice(null);
    setIsExporting(true);
    setRenderProgress({
      percent: 0,
      elapsedSec: 0,
      totalDurationSec,
      sceneIndex: 0,
      sceneCount: scenes.length,
    });

    // Save recovery draft prior to encoding (M12)
    saveExportRecoveryDraft({
      title: projectTitle,
      aspectRatio: creatorAspectRatio,
      scenes,
      interruptedAt: new Date().toISOString(),
    });

    if (exportedResult?.url) {
      URL.revokeObjectURL(exportedResult.url);
      createdObjectUrlsRef.current.delete(exportedResult.url);
      setExportedResult(null);
    }

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportScenesToWebm({
        scenes,
        aspectRatio: creatorAspectRatio,
        resolutionTier,
        customWidth,
        customHeight,
        container: exportContainer,
        lowMemoryMode,
        audioMix,
        showBrandBadge,
        fps: lowMemoryMode ? 18 : 20,
        signal: controller.signal,
        onProgress: (info) => setRenderProgress(info),
      });
      createdObjectUrlsRef.current.add(result.url);
      setExportedResult(result);
      clearExportRecoveryDraft();
      setRecoveryDraft(null);

      setExportHistory(
        appendExportHistory({
          id: `exp-${Date.now().toString(36)}`,
          fileName: result.fileName,
          aspectRatio: result.aspectRatio,
          container: result.container,
          width: result.width,
          height: result.height,
          durationSec: result.durationSec,
          sizeBytes: result.sizeBytes,
          scenesCount: scenes.length,
          exportedAt: new Date().toISOString(),
        })
      );

      const dl = triggerBrowserBlobDownload(result.blob, result.fileName, {
        trackUrl: (u) => createdObjectUrlsRef.current.add(u),
        untrackUrl: (u) => createdObjectUrlsRef.current.delete(u),
      });
      if (!dl.ok) {
        setCreatorError(dl.error);
      } else {
        setCreatorNotice(
          `Playable .${result.container.toUpperCase()} ready (${result.width}×${result.height}) and downloading as ${result.fileName} (${formatBytes(result.sizeBytes)}).`
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to export video.';
      setCreatorError(message);
      await logAppError('video', 'EXPORT_ERR', message);
    } finally {
      exportAbortRef.current = null;
      setIsExporting(false);
    }
  };

  // Debounced 2s Autosave Draft + Verified Cloud Projects Refresh
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveProjectAutosaveDraft({
        id: projectId,
        title: projectTitle,
        aspectRatio: creatorAspectRatio,
        resolutionTier,
        customWidth,
        customHeight,
        showBrandBadge,
        scenes,
        characters,
        audioMix,
        updatedAt: new Date().toISOString(),
      });
      setLastAutosavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [projectId, projectTitle, creatorAspectRatio, resolutionTier, customWidth, customHeight, showBrandBadge, scenes, characters, audioMix]);

  const handleRefreshCloudProjects = useCallback(async () => {
    if (!user?.emailVerified) return;
    setCloudSyncBusy(true);
    setCloudError(null);
    try {
      const list = await loadVideoProjectsFromCloud();
      setCloudProjects(list);
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Unable to refresh cloud projects.');
    } finally {
      setCloudSyncBusy(false);
    }
  }, [user]);

  useEffect(() => {
    if (user?.emailVerified) {
      void handleRefreshCloudProjects();
    } else {
      setCloudProjects([]);
    }
  }, [user, handleRefreshCloudProjects]);

  const handleSyncProjectToCloud = async () => {
    setCloudSyncBusy(true);
    setCloudError(null);
    const res = await saveVideoProjectToCloud({
      id: projectId,
      title: projectTitle.trim() || 'AAYUSH Flow Video Project',
      aspectRatio: creatorAspectRatio,
      resolutionTier,
      customWidth,
      customHeight,
      showBrandBadge,
      scenes,
      characters,
      audioMix,
      updatedAt: new Date().toISOString(),
    });
    setCloudSyncBusy(false);
    if (!res.ok) {
      setCloudError(res.error || 'Unable to sync to Firestore cloud.');
    } else {
      setCreatorNotice(`Synced "${projectTitle}" to Firestore Cloud.`);
      void handleRefreshCloudProjects();
    }
  };

  const handleDeleteCloudProject = async (id: string) => {
    const ok = await deleteVideoProjectFromCloud(id);
    if (ok) {
      setCloudProjects((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const handleReferenceImagesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0 || !activeScene) return;

    const addedUrls: string[] = [];
    for (const file of files.slice(0, 4)) {
      if (!file.type.startsWith('image/')) continue;
      const url = URL.createObjectURL(file);
      try {
        await loadImageElement(url);
        createdObjectUrlsRef.current.add(url);
        addMediaAsset('image', url, file.name, file.type || 'image/jpeg');
        addedUrls.push(url);
      } catch {
        URL.revokeObjectURL(url);
      }
    }
    if (addedUrls.length > 0) {
      const merged = [...(activeScene.referenceImages || []), ...addedUrls].slice(0, 4);
      updateActiveScene({ referenceImages: merged }, true);
      setCreatorNotice(`Added ${addedUrls.length} style/character reference image(s) to Scene #${activeSceneIndex + 1}.`);
    }
  };

  const handleAutoSampleChromaColor = async () => {
    if (!activeScene?.imageUrl) {
      setCreatorError('Attach a photo or frame image to this scene before auto-sampling background color.');
      return;
    }
    setSampleBgBusy(true);
    const sampled = await sampleCornerColorFromMedia(activeScene.imageUrl);
    setSampleBgBusy(false);
    updateActiveSceneFx({ chromaKeyEnabled: true, chromaKeyColor: sampled });
    setCreatorNotice(`Sampled corner background color ${sampled} and enabled Chroma Key.`);
  };

  // --- Project Management Handlers (M10) ---
  const handleSaveProject = () => {
    const res = saveVideoProjectLocal({
      id: projectId,
      title: projectTitle.trim() || 'AAYUSH Flow Project',
      aspectRatio: creatorAspectRatio,
      resolutionTier,
      customWidth,
      customHeight,
      showBrandBadge,
      scenes,
      characters,
      audioMix,
      updatedAt: new Date().toISOString(),
    });
    setSavedProjects(res.list);
    setCreatorNotice(
      res.ok
        ? `Saved project "${projectTitle}" locally.`
        : 'Saved project metadata (large blob media omitted from browser storage).'
    );
  };

  const handleLoadProject = (proj: VideoStudioProject) => {
    setIsPlaying(false);
    setProjectId(proj.id);
    setProjectTitle(proj.title);
    setCreatorAspectRatio(proj.aspectRatio);
    setResolutionTier(proj.resolutionTier || '720p');
    setCustomWidth(proj.customWidth || 720);
    setCustomHeight(proj.customHeight || 1280);
    setShowBrandBadge(proj.showBrandBadge ?? true);
    setAudioMix(proj.audioMix || { bgmVolume: 0.35, bgmTrimStartSec: 0, bgmTrimEndSec: 0, masterVoiceVolume: 1 });
    commitScenesChange(proj.scenes.length > 0 ? proj.scenes : createInitialScenes(), true);
    if (proj.scenes[0]) setSelectedSceneId(proj.scenes[0].id);
    setPreviewTimeSec(0);
    setTab('create');
    setCreatorNotice(`Reopened project "${proj.title}".`);
  };

  const handleDuplicateProject = (proj: VideoStudioProject) => {
    const { list, copy } = duplicateVideoProjectLocal(proj);
    setSavedProjects(list);
    setCreatorNotice(`Duplicated "${proj.title}" as "${copy.title}".`);
  };

  const handleLoadTemplate = (tpl: FlowVideoTemplate) => {
    setIsPlaying(false);
    setProjectTitle(tpl.name);
    setCreatorAspectRatio(tpl.aspectRatio);
    const instanced: VideoScene[] = tpl.scenes.map((s) => ({
      ...s,
      id: createSceneId(),
    }));
    commitScenesChange(instanced, true);
    if (instanced[0]) setSelectedSceneId(instanced[0].id);
    setPreviewTimeSec(0);
    setTab('create');
    setCreatorNotice(`Loaded template "${tpl.name}".`);
  };

  const handleExportZip = async () => {
    setZipBusy(true);
    setCreatorError(null);
    const res = await exportVideoProjectZip({
      projectTitle,
      aspectRatio: creatorAspectRatio,
      resolutionTier,
      scenes,
      characters,
      audioMix,
      exportedVideo: exportedResult,
    });
    setZipBusy(false);
    if (!res.ok) {
      setCreatorError(res.error);
    } else {
      setCreatorNotice(`Exported project bundle ${res.fileName} (${formatBytes(res.sizeBytes)}).`);
    }
  };

  // --- Standalone Video Trimmer Helpers (Preserved) ---
  const handleTrimmerVideoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (trimmerVideoUrl) {
      URL.revokeObjectURL(trimmerVideoUrl);
      createdObjectUrlsRef.current.delete(trimmerVideoUrl);
    }
    const url = URL.createObjectURL(file);
    createdObjectUrlsRef.current.add(url);
    setTrimmerVideoUrl(url);
    setTrimStart(0);
  };

  const captureFrameSnapshot = () => {
    const vid = trimmerVideoRef.current;
    const cvs = trimmerCanvasRef.current;
    if (!vid || !cvs) return;
    cvs.width = vid.videoWidth || 1280;
    cvs.height = vid.videoHeight || 720;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, cvs.width, cvs.height);
    const link = document.createElement('a');
    link.download = `aayush-frame-${Math.round(vid.currentTime)}s.png`;
    link.href = cvs.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="space-y-5 max-w-full overflow-x-hidden">
      {/* Primary 6-Tab Flow Studio Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 max-w-full">
          {[
            { id: 'create' as const, label: 'Create' },
            { id: 'edit' as const, label: 'Edit' },
            { id: 'audio' as const, label: 'Audio' },
            { id: 'captions' as const, label: 'Captions' },
            { id: 'ai-tools' as const, label: 'AI Tools' },
            { id: 'projects' as const, label: 'Projects' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {lastAutosavedAt && (
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Autosaved {lastAutosavedAt}
          </span>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TABS 1 & 2: CREATE & EDIT WORKSPACE (FREE FLOW ENGINE)                */}
      {/* ===================================================================== */}
      {(tab === 'create' || tab === 'edit') && (
        <div className="space-y-5">
          {/* Recovery Draft Banner (M12) */}
          {recoveryDraft && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  Found interrupted export draft: <strong>{recoveryDraft.title}</strong> ({recoveryDraft.scenes.length} scenes).
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (recoveryDraft.scenes.length > 0) {
                      setProjectTitle(recoveryDraft.title);
                      setCreatorAspectRatio(recoveryDraft.aspectRatio);
                      commitScenesChange(recoveryDraft.scenes, true);
                      setSelectedSceneId(recoveryDraft.scenes[0].id);
                      setCreatorNotice('Restored interrupted export draft.');
                    }
                    clearExportRecoveryDraft();
                    setRecoveryDraft(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold"
                >
                  Recover Draft
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearExportRecoveryDraft();
                    setRecoveryDraft(null);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-amber-500/30 font-semibold"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Unlocked Workspace Banner + Browser Capabilities */}
          <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 via-violet-500/10 to-fuchsia-500/10 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-500 shrink-0">
                <Unlock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold">
                    {tab === 'edit' ? 'Flow Multi-Track Timeline Editor' : 'Free Browser Video Creator'}
                  </h2>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold uppercase tracking-wide">
                    Unlocked · Zero Billing
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-[10px] font-semibold">
                    Client-Side Browser Renderer · Not AI Cloud Video
                  </span>
                  {lowMemoryMode && (
                    <span className="px-2 py-0.5 rounded-md bg-violet-500/20 text-violet-700 dark:text-violet-300 text-[10px] font-bold">
                      Android Low-Mem Active
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Flow multi-track editor with gallery photos &amp; video clips, First/Last frames, multi-image references, Crop/Rotate/Resize, Dolly/Tracking/Tilt camera controls, Chroma Key BG removal, Voice/BGM sync &amp; real WebM export.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setTab('ai-tools')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 inline-flex items-center gap-1"
              >
                <Lock className="w-3 h-3" />
                <span>
                  {paidGates.videoGeneration ? 'Cloud Video: Approved' : 'Cloud Video: Locked (Free-First)'}
                </span>
              </button>
              <span
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                  webmSupport.supported
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                }`}
              >
                {webmSupport.supported
                  ? `WebM Ready (${webmSupport.selectedMimeType})`
                  : 'WebM Export Unsupported'}
              </span>
              {webmSupport.mp4Supported && (
                <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                  MP4 Ready
                </span>
              )}
            </div>
          </div>

          {!webmSupport.supported && (
            <div
              role="alert"
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1"
            >
              <div className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Browser Video Export Notice / ब्राउज़र वीडियो एक्सपोर्ट सूचना</span>
              </div>
              <p>{webmSupport.reasonEn}</p>
              <p className="opacity-90">{webmSupport.reasonHi}</p>
            </div>
          )}

          {creatorError && (
            <div
              role="alert"
              className="space-y-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{creatorError}</span>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss error"
                  onClick={() => {
                    setCreatorError(null);
                    setTimelineQuotaQueueOffer(null);
                  }}
                  className="p-1 rounded hover:bg-rose-500/20"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {timelineQuotaQueueOffer && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-500/20">
                  <span className="text-[11px] font-mono">
                    Exact Quota Reset:{' '}
                    {
                      formatExactResetTime(
                        timelineQuotaQueueOffer.resetAtIso,
                        timelineQuotaQueueOffer.retryAfterSec
                      ).exactTimeLabel
                    }{' '}
                    (
                    {
                      formatExactResetTime(
                        timelineQuotaQueueOffer.resetAtIso,
                        timelineQuotaQueueOffer.retryAfterSec
                      ).countdownLabel
                    }
                    )
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const resetMeta = formatExactResetTime(
                        timelineQuotaQueueOffer.resetAtIso,
                        timelineQuotaQueueOffer.retryAfterSec
                      );
                      enqueueVideoAiTask({
                        type: timelineQuotaQueueOffer.type,
                        label: timelineQuotaQueueOffer.label,
                        targetSceneId: timelineQuotaQueueOffer.targetSceneId,
                        payload: timelineQuotaQueueOffer.payload,
                        resetAtIso: resetMeta.resolvedIso || undefined,
                        errorReason: timelineQuotaQueueOffer.message,
                      });
                      setTimelineQuotaQueueOffer(null);
                      setCreatorError(null);
                      setCreatorNotice('Task saved to AI Reset Queue (open AI Tools → Providers & Queue).');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold"
                  >
                    Queue Task for Quota Reset
                  </button>
                </div>
              )}
            </div>
          )}

          {creatorNotice && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{creatorNotice}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {sceneAiCachedHit && (
                  <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold uppercase">
                    Cached
                  </span>
                )}
                <button
                  type="button"
                  aria-label="Dismiss notice"
                  onClick={() => {
                    setCreatorNotice(null);
                    setSceneAiCachedHit(false);
                  }}
                  className="p-1 rounded hover:bg-emerald-500/20"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Hidden File Pickers */}
          <input
            ref={batchUploadInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => void handleBatchGalleryUpload(e)}
            className="hidden"
          />
          <input
            ref={singleSceneUploadInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleReplaceFrameImage(e, 'start')}
            className="hidden"
          />
          <input
            ref={endFrameUploadInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleReplaceFrameImage(e, 'end')}
            className="hidden"
          />
          <input
            ref={refImagesUploadInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => void handleReferenceImagesUpload(e)}
            className="hidden"
          />
          <input
            ref={timelineVideoClipInputRef}
            type="file"
            accept="video/*"
            onChange={(e) => void handleTimelineVideoClipUpload(e)}
            className="hidden"
          />

          {/* Main Workspace Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN: Format, Resolution, Live Canvas Preview, Export */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 sm:p-5 space-y-4">
              {/* Format & Resolution Picker (M9) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Format &amp; Resolution
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    Export: {exportDims.width}×{exportDims.height}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['9:16', '16:9', '1:1', 'custom'] as VideoAspectRatio[]).map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setCreatorAspectRatio(ar);
                        if (ar === 'custom') setResolutionTier('custom');
                        else if (resolutionTier === 'custom') setResolutionTier('720p');
                      }}
                      className={`min-h-[38px] px-1.5 py-1 rounded-xl border text-[11px] font-semibold transition-colors ${
                        creatorAspectRatio === ar
                          ? 'border-violet-500 bg-violet-600/15 text-violet-700 dark:text-violet-300'
                          : 'border-slate-200 dark:border-white/10 hover:border-violet-400/50'
                      }`}
                    >
                      {VIDEO_FORMATS[ar].shortLabel}
                    </button>
                  ))}
                </div>

                {/* Quality Tier + Container Format */}
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Export Resolution"
                    value={resolutionTier}
                    onChange={(e) => setResolutionTier(e.target.value as ExportResolutionTier)}
                    className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
                  >
                    <option value="720p">720p HD (Fast)</option>
                    <option value="1080p" disabled={lowMemoryMode}>
                      1080p Full HD {lowMemoryMode ? '(Disabled in Low-Mem)' : ''}
                    </option>
                    <option value="custom">Custom Dimensions</option>
                  </select>
                  <select
                    aria-label="Export Container Format"
                    value={exportContainer}
                    onChange={(e) => setExportContainer(e.target.value as ExportContainerFormat)}
                    className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
                  >
                    <option value="webm">WebM (Recommended)</option>
                    <option value="mp4" disabled={!webmSupport.mp4Supported}>
                      {webmSupport.mp4Supported ? 'MP4 (Hardware)' : 'MP4 (Unsupported on Browser)'}
                    </option>
                  </select>
                </div>

                {(creatorAspectRatio === 'custom' || resolutionTier === 'custom') && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-[10px] text-slate-500">Custom Width (px)</span>
                      <input
                        type="number"
                        min={320}
                        max={1920}
                        step={2}
                        value={customWidth}
                        onChange={(e) => setCustomWidth(Number(e.target.value) || 720)}
                        className="mt-0.5 w-full min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">Custom Height (px)</span>
                      <input
                        type="number"
                        min={320}
                        max={1920}
                        step={2}
                        value={customHeight}
                        onChange={(e) => setCustomHeight(Number(e.target.value) || 1280)}
                        className="mt-0.5 w-full min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Aspect-Locked Live Preview Stage */}
              <div className="rounded-2xl bg-[#06050B] border border-white/10 p-2 flex items-center justify-center overflow-hidden">
                <canvas
                  ref={previewCanvasRef}
                  width={previewDims.width}
                  height={previewDims.height}
                  className="rounded-xl max-w-full max-h-[360px] w-auto h-auto shadow-lg"
                  style={{
                    aspectRatio: `${previewDims.width} / ${previewDims.height}`,
                  }}
                />
              </div>

              {/* Playback Transport + Scrubber */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Previous scene"
                      onClick={() => jumpToScene(activeSceneIndex - 1)}
                      disabled={activeSceneIndex <= 0}
                      className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-white/10 inline-flex items-center justify-center disabled:opacity-40"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPlaying((p) => !p)}
                      className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      <span>{isPlaying ? 'Pause' : 'Play Preview'}</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Next scene"
                      onClick={() => jumpToScene(activeSceneIndex + 1)}
                      disabled={activeSceneIndex >= scenes.length - 1}
                      className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-white/10 inline-flex items-center justify-center disabled:opacity-40"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {formatSeconds(previewTimeSec)} / {formatSeconds(totalDurationSec)}
                  </span>
                </div>

                <input
                  type="range"
                  aria-label="Preview timeline scrubber"
                  min={0}
                  max={Math.max(0.1, totalDurationSec)}
                  step={0.05}
                  value={Math.min(previewTimeSec, totalDurationSec)}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setPreviewTimeSec(Number(e.target.value));
                  }}
                  className="w-full accent-violet-600"
                />
              </div>

              {/* Brand Badge, Android Low-Memory Toggle & Export Action (M9 & M12) */}
              <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                <label className="flex items-center justify-between gap-2 text-xs font-medium cursor-pointer">
                  <span>Show AAYUSH AI STUDIO watermark badge</span>
                  <input
                    type="checkbox"
                    checked={showBrandBadge}
                    onChange={(e) => setShowBrandBadge(e.target.checked)}
                    className="w-4 h-4 accent-violet-600 rounded"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 text-xs font-medium cursor-pointer">
                  <span>Android Low-Memory Mode (720p / 18fps safe)</span>
                  <input
                    type="checkbox"
                    checked={lowMemoryMode}
                    onChange={(e) => setLowMemoryMode(e.target.checked)}
                    className="w-4 h-4 accent-violet-600 rounded"
                  />
                </label>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <button
                    type="button"
                    disabled={
                      isExporting ||
                      scenes.length === 0 ||
                      (exportContainer === 'webm' ? !webmSupport.supported : !webmSupport.mp4Supported)
                    }
                    onClick={() => void handleExportVideo()}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
                    <span>
                      {isExporting
                        ? `Rendering .${exportContainer.toUpperCase()} Video…`
                        : `Export Playable .${exportContainer === 'mp4' ? 'MP4' : 'WebM'} Video`}
                    </span>
                  </button>
                  {isExporting && (
                    <button
                      type="button"
                      onClick={() => exportAbortRef.current?.abort()}
                      className="min-h-[44px] px-4 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-300 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                {/* Rendering Progress Bar */}
                {isExporting && renderProgress && (
                  <div className="space-y-1.5 rounded-xl bg-slate-50 dark:bg-[#141122] p-3 border border-slate-200 dark:border-white/10">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span>
                        Rendering Scene {renderProgress.sceneIndex + 1} of {renderProgress.sceneCount}
                      </span>
                      <span className="font-mono tabular-nums text-violet-500">
                        {renderProgress.percent}% ({renderProgress.elapsedSec.toFixed(1)}s /{' '}
                        {renderProgress.totalDurationSec.toFixed(1)}s)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all duration-150"
                        style={{ width: `${renderProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Exported Playable Video & Download Card */}
                {exportedResult && (
                  <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Export Complete ({formatBytes(exportedResult.sizeBytes)})</span>
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {exportedResult.durationSec.toFixed(1)}s · {exportedResult.width}×{exportedResult.height}
                      </span>
                    </div>
                    <video
                      key={exportedResult.url}
                      src={exportedResult.url}
                      controls
                      playsInline
                      preload="metadata"
                      onError={() =>
                        setCreatorError(
                          'Unable to preview the exported video in this player. Try downloading the file or using Chrome.'
                        )
                      }
                      className="w-full max-h-[260px] rounded-xl bg-black"
                    />
                    <button
                      type="button"
                      onClick={() => handleDownloadExportedWebm(exportedResult)}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        Download {exportedResult.fileName} ({formatBytes(exportedResult.sizeBytes)})
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Multi-Track Timeline + Modular Scene Inspector */}
            <div className="lg:col-span-7 space-y-5 min-w-0">
              {/* Multi-Track Flow Timeline Strip (M7) */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold flex items-center gap-2">
                      <Layers className="w-4 h-4 text-violet-500" />
                      <span>Multi-Track Timeline ({scenes.length} Scenes)</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Total: {totalDurationSec.toFixed(1)}s · Undo ({historyPast.length}) / Redo ({historyFuture.length})
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {queuedAiCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAiToolView('providers');
                          setTab('ai-tools');
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Queue ({queuedAiCount})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Undo timeline edit"
                      disabled={historyPast.length === 0}
                      onClick={handleUndo}
                      className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Redo timeline edit"
                      disabled={historyFuture.length === 0}
                      onClick={handleRedo}
                      className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      <Redo2 className="w-3.5 h-3.5" />
                      <span>Redo</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveProject}
                      className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      disabled={zipBusy}
                      onClick={() => void handleExportZip()}
                      className="min-h-[36px] px-2.5 rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>.ZIP</span>
                    </button>
                  </div>
                </div>

                {/* Add Media, Auto-Split & Scene Library Row */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => batchUploadInputRef.current?.click()}
                    className="min-h-[38px] px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>Upload Gallery Photos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => timelineVideoClipInputRef.current?.click()}
                    className="min-h-[38px] px-3 rounded-xl border border-violet-500/40 text-violet-600 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Video className="w-4 h-4" />
                    <span>Add Video Clip</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddBlankScene}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-violet-500/50 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Text Scene</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickSplitDrawer((s) => !s);
                      setShowQuickSceneLib(false);
                    }}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                      showQuickSplitDrawer
                        ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <Scissors className="w-4 h-4 text-violet-500" />
                    <span>Script → Scenes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickSceneLib((s) => !s);
                      setShowQuickSplitDrawer(false);
                    }}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                      showQuickSceneLib
                        ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <BookmarkPlus className="w-4 h-4 text-emerald-500" />
                    <span>Scene Library ({savedSceneLibrary.length})</span>
                  </button>
                </div>

                {/* Inline Script -> Scenes Drawer (AI Auto-Split + Zero-API Local Split) */}
                {showQuickSplitDrawer && (
                  <div className="rounded-xl border border-violet-500/35 bg-slate-50 dark:bg-[#141122] p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">Auto-Split Script or Story Beats into Flow Scenes</span>
                      <button
                        type="button"
                        onClick={() => setShowQuickSplitDrawer(false)}
                        className="text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={quickSplitScript}
                      onChange={(e) => setQuickSplitScript(e.target.value)}
                      placeholder="Paste Hindi, Hinglish, or English lines (one beat per line or paragraph)…"
                      className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={quickSplitBusy}
                        onClick={() => void handleQuickAiAutoSplit()}
                        className="min-h-[36px] px-3 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {quickSplitBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                        <span>AI Auto-Split (Gemini)</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleQuickLocalSplit}
                        className="min-h-[36px] px-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Scissors className="w-3.5 h-3.5" />
                        <span>Offline Local Split (Zero AI)</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Reusable Scene Library Drawer */}
                {showQuickSceneLib && (
                  <div className="rounded-xl border border-emerald-500/35 bg-slate-50 dark:bg-[#141122] p-3.5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">Reusable Scene Library ({savedSceneLibrary.length})</span>
                      <button
                        type="button"
                        disabled={!activeScene}
                        onClick={() => {
                          if (!activeScene) return;
                          setSavedSceneLibrary(saveSceneToLibrary(activeScene));
                          setCreatorNotice(`Saved "${activeScene.title || 'Scene'}" to Reusable Scene Library.`);
                        }}
                        className="min-h-[32px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Save Active Scene</span>
                      </button>
                    </div>
                    {savedSceneLibrary.length === 0 ? (
                      <p className="text-[11px] text-slate-500">
                        Save your favorite intro, CTA, or styled scenes here to insert them into any project in 1 tap.
                      </p>
                    ) : (
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {savedSceneLibrary.map((tpl) => (
                          <div
                            key={tpl.id}
                            className="shrink-0 w-44 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-2 space-y-1.5"
                          >
                            <div className="font-bold text-[11px] truncate">{tpl.label}</div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {tpl.scene.durationSec}s · {tpl.scene.motion}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const inserted: VideoScene = { ...tpl.scene, id: createSceneId() };
                                  commitScenesChange((prev) => [...prev, inserted], true);
                                  setSelectedSceneId(inserted.id);
                                  setCreatorNotice(`Inserted "${tpl.label}" into timeline.`);
                                }}
                                className="flex-1 py-1 rounded bg-violet-600 text-white text-[10px] font-bold"
                              >
                                Insert
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${tpl.label}`}
                                onClick={() => setSavedSceneLibrary(deleteSceneFromLibrary(tpl.id))}
                                className="p-1 rounded text-slate-400 hover:text-rose-500"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Draggable Scene Strip (Drag-and-Drop + Tap Select) */}
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span>Drag &amp; drop scene cards to reorder (or use ◀ ▶ controls)</span>
                  <span className="font-mono">{scenes.length} clips</span>
                </div>
                <div className="flex gap-2.5 overflow-x-auto pb-2 snap-x">
                  {scenes.map((sc, idx) => {
                    const isSelected = activeScene?.id === sc.id;
                    const isDragTarget = dragOverSceneIdx === idx && draggedSceneIdx !== idx;
                    const palette = BACKDROP_PALETTES[sc.backdrop] || BACKDROP_PALETTES.violet;
                    return (
                      <div
                        key={sc.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggedSceneIdx(idx);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', String(idx));
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragOverSceneIdx !== idx) setDragOverSceneIdx(idx);
                        }}
                        onDragLeave={() => {
                          if (dragOverSceneIdx === idx) setDragOverSceneIdx(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const fromStr = e.dataTransfer.getData('text/plain');
                          const fromIdx = draggedSceneIdx ?? (fromStr ? Number(fromStr) : -1);
                          if (fromIdx >= 0) handleReorderScene(fromIdx, idx);
                          setDraggedSceneIdx(null);
                          setDragOverSceneIdx(null);
                        }}
                        onDragEnd={() => {
                          setDraggedSceneIdx(null);
                          setDragOverSceneIdx(null);
                        }}
                        onClick={() => jumpToScene(idx)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            jumpToScene(idx);
                          }
                        }}
                        className={`snap-start shrink-0 w-[154px] text-left rounded-xl border p-2 transition-all space-y-1.5 cursor-grab active:cursor-grabbing ${
                          isDragTarget
                            ? 'border-emerald-500 ring-2 ring-emerald-500/40 bg-emerald-500/10'
                            : isSelected
                              ? 'border-violet-500 ring-2 ring-violet-500/30 bg-violet-500/10'
                              : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] hover:border-violet-400/50'
                        } ${draggedSceneIdx === idx ? 'opacity-60' : ''}`}
                      >
                        <div
                          className="relative h-14 w-full rounded-lg overflow-hidden flex items-center justify-center"
                          style={{
                            background: `linear-gradient(135deg, ${palette[0]}, ${palette[1]}, ${palette[2]})`,
                          }}
                        >
                          {sc.imageUrl ? (
                            <img
                              src={sc.imageUrl}
                              alt={sc.title || `Scene ${idx + 1}`}
                              className="w-full h-full object-cover pointer-events-none"
                            />
                          ) : sc.mediaType === 'video' ? (
                            <Video className="w-5 h-5 text-white/80" />
                          ) : (
                            <Film className="w-5 h-5 text-white/60" />
                          )}
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-bold inline-flex items-center gap-0.5">
                            <GripVertical className="w-2.5 h-2.5 opacity-80" />
                            <span>#{idx + 1}</span>
                          </span>
                          {sc.endImageUrl && (
                            <span className="absolute top-1 right-1 px-1 py-0.5 rounded bg-violet-600/90 text-white text-[9px] font-bold">
                              1→2
                            </span>
                          )}
                          {sc.mediaType === 'video' && (
                            <span className="absolute top-1 right-1 px-1 py-0.5 rounded bg-emerald-600/90 text-white text-[9px] font-bold">
                              VID
                            </span>
                          )}
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-mono">
                            {sc.durationSec}s
                          </span>
                        </div>
                        <div className="text-[11px] font-bold truncate">{sc.title || `Scene ${idx + 1}`}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {sc.motion} · {sc.transition}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Flow Multi-Track Visual Swimlanes (Visual / FX / Captions / Audio) */}
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-2.5 space-y-1.5 text-[10px]">
                  {[
                    { key: 'visual', label: 'Visual', color: 'bg-violet-600/80', targetTab: 'scene' as const },
                    { key: 'fx', label: 'FX / Cam', color: 'bg-fuchsia-600/75', targetTab: 'fx' as const },
                    { key: 'sub', label: 'Subtitles', color: 'bg-sky-600/80', targetTab: 'scene' as const },
                    { key: 'audio', label: 'Audio', color: 'bg-emerald-600/80', targetTab: 'audio' as const },
                  ].map((lane) => (
                    <div key={lane.key} className="flex items-center gap-2">
                      <span className="w-12 shrink-0 font-bold text-slate-500 uppercase tracking-tight">
                        {lane.label}
                      </span>
                      <div className="flex-1 flex gap-1 overflow-hidden">
                        {scenes.map((sc, sIdx) => {
                          const widthPct = totalDurationSec > 0 ? Math.max(8, (sc.durationSec / totalDurationSec) * 100) : 20;
                          const isSelected = activeScene?.id === sc.id;
                          const hasContent =
                            lane.key === 'visual'
                              ? true
                              : lane.key === 'fx'
                                ? sc.transition !== 'cut' || (sc.fx?.filterPreset && sc.fx.filterPreset !== 'none')
                                : lane.key === 'sub'
                                  ? Boolean(sc.subtitle?.trim() || sc.overlayText?.trim())
                                  : Boolean(
                                      sc.voiceAudioUrl ||
                                        (sc.sfxPreset && sc.sfxPreset !== 'none') ||
                                        audioMix.bgmUrl
                                    );
                          const badge =
                            lane.key === 'visual'
                              ? `#${sIdx + 1} (${sc.durationSec}s)`
                              : lane.key === 'fx'
                                ? `${sc.transition}`
                                : lane.key === 'sub'
                                  ? sc.subtitle ? sc.subtitle.slice(0, 12) : '—'
                                  : sc.voiceAudioUrl ? 'Voice' : sc.sfxPreset && sc.sfxPreset !== 'none' ? sc.sfxPreset : audioMix.bgmUrl ? 'BGM' : '—';
                          return (
                            <button
                              key={`${lane.key}-${sc.id}`}
                              type="button"
                              onClick={() => {
                                jumpToScene(sIdx);
                                setInspectorTab(lane.targetTab);
                              }}
                              style={{ width: `${widthPct}%` }}
                              className={`h-5 px-1.5 rounded text-left truncate font-mono transition-all ${
                                hasContent
                                  ? `${lane.color} text-white`
                                  : 'bg-slate-200 dark:bg-white/10 text-slate-500'
                              } ${isSelected ? 'ring-1 ring-white' : 'opacity-85 hover:opacity-100'}`}
                              title={`${lane.label} · Scene #${sIdx + 1}`}
                            >
                              {badge}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Active Scene Inspector with Clean Modular Sub-Tabs */}
              {activeScene && (
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 sm:p-5 space-y-4">
                  {/* Header + Clip Actions (Move, Extend, Split, Merge, Duplicate, Delete) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-white/10">
                    <div className="flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-violet-500" />
                      <h3 className="text-sm sm:text-base font-bold">Edit Scene #{activeSceneIndex + 1}</h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        aria-label="Move scene earlier"
                        disabled={activeSceneIndex <= 0}
                        onClick={() => handleMoveScene(-1)}
                        className="min-h-[34px] min-w-[34px] rounded-lg border border-slate-200 dark:border-white/10 inline-flex items-center justify-center disabled:opacity-40"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move scene later"
                        disabled={activeSceneIndex >= scenes.length - 1}
                        onClick={() => handleMoveScene(1)}
                        className="min-h-[34px] min-w-[34px] rounded-lg border border-slate-200 dark:border-white/10 inline-flex items-center justify-center disabled:opacity-40"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleExtendActiveScene}
                        className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold inline-flex items-center gap-1"
                        title="Extend into continuation shot"
                      >
                        <ArrowRightCircle className="w-3.5 h-3.5 text-violet-500" />
                        <span>Extend</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSplitActiveScene}
                        className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold inline-flex items-center gap-1"
                        title="Split scene duration into 2 scenes"
                      >
                        <SplitSquareHorizontal className="w-3.5 h-3.5" />
                        <span>Split</span>
                      </button>
                      <button
                        type="button"
                        disabled={activeSceneIndex >= scenes.length - 1}
                        onClick={handleMergeWithNextScene}
                        className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                        title="Merge with next scene"
                      >
                        <GitMerge className="w-3.5 h-3.5" />
                        <span>Merge</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDuplicateActiveScene}
                        className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Duplicate</span>
                      </button>
                      <button
                        type="button"
                        disabled={scenes.length <= 1}
                        onClick={handleDeleteActiveScene}
                        className="min-h-[34px] px-2 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {/* Inspector Sub-Tabs */}
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'scene' as const, label: 'Scene & Frames' },
                      { id: 'crop' as const, label: 'Crop, Rotate & Resize' },
                      { id: 'camera' as const, label: 'Camera Controls' },
                      { id: 'fx' as const, label: 'FX, BG Removal & Enhance' },
                      { id: 'audio' as const, label: 'Overlays & Audio' },
                      { id: 'trimmer' as const, label: 'Video Trimmer & PNG' },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setInspectorTab(st.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          inspectorTab === st.id
                            ? 'border-violet-500 bg-violet-600/15 text-violet-700 dark:text-violet-300'
                            : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  {/* SUBTAB 1: SCENE, FIRST/LAST FRAMES, MULTI-IMAGE REFS, CAPTIONS */}
                  {inspectorTab === 'scene' && (
                    <div className="space-y-4">
                      {/* Start Frame + Optional Last Frame Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="rounded-xl bg-slate-50 dark:bg-[#141122] p-3 border border-slate-200 dark:border-white/10 space-y-2">
                          <div className="text-xs font-semibold">Start Frame / Photo</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {activeScene.mediaType === 'video'
                              ? `Video: ${activeScene.videoName}`
                              : activeScene.imageName || 'Using animated gradient backdrop'}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => singleSceneUploadInputRef.current?.click()}
                              className="min-h-[34px] px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>{activeScene.imageUrl ? 'Replace' : 'Choose Photo'}</span>
                            </button>
                            {activeScene.imageUrl && (
                              <button
                                type="button"
                                onClick={() => updateActiveScene({ imageUrl: undefined, imageName: undefined }, true)}
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="rounded-xl bg-slate-50 dark:bg-[#141122] p-3 border border-slate-200 dark:border-white/10 space-y-2">
                          <div className="text-xs font-semibold">Last Frame (First→Last Morph)</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {activeScene.endImageName || 'Optional end keyframe for smooth blend'}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => endFrameUploadInputRef.current?.click()}
                              className="min-h-[34px] px-2.5 rounded-lg border border-violet-500/40 text-violet-600 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <ImagePlus className="w-3.5 h-3.5" />
                              <span>{activeScene.endImageUrl ? 'Replace End' : 'Add Last Frame'}</span>
                            </button>
                            {activeScene.endImageUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateActiveScene({ endImageUrl: undefined, endImageName: undefined }, true)
                                }
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Per-Scene AI Visual Prompt + Enhance + HF Still Generation + Character Consistency */}
                      <div className="rounded-xl border border-violet-500/25 bg-slate-50 dark:bg-[#141122] p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-violet-500" />
                            <span>Scene AI Prompt, Still Generator &amp; Characters</span>
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={sceneEnhanceBusy}
                              onClick={() => void handleEnhanceActiveScenePrompt()}
                              className="min-h-[32px] px-2.5 rounded-lg border border-violet-500/40 text-violet-600 dark:text-violet-300 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40"
                            >
                              {sceneEnhanceBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Zap className="w-3 h-3" />
                              )}
                              <span>AI Enhance Prompt</span>
                            </button>
                            <button
                              type="button"
                              disabled={sceneStillBusy}
                              onClick={() => void handleGenerateStillForActiveScene()}
                              className="min-h-[32px] px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40"
                            >
                              {sceneStillBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <ImagePlus className="w-3 h-3" />
                              )}
                              <span>AI Scene Still (HF)</span>
                            </button>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={activeScene.imagePrompt || ''}
                          onChange={(e) => updateActiveScene({ imagePrompt: e.target.value })}
                          placeholder="Visual image generation prompt for this scene (or click AI Enhance Prompt)…"
                          className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-xs"
                        />

                        {characters.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                              <Users className="w-3 h-3 text-violet-500" />
                              <span>Character Consistency Tags (Tap to toggle in scene):</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {characters.map((ch) => {
                                const selected = (activeScene.characterIds || []).includes(ch.id);
                                return (
                                  <button
                                    key={ch.id}
                                    type="button"
                                    onClick={() => handleToggleCharacterOnActiveScene(ch)}
                                    className={`px-2 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                                      selected
                                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    <span>{ch.name}</span>
                                    <span className="font-mono text-[10px] opacity-75">{ch.consistencyToken}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Multi-Image Consistency Reference Strip */}
                      <div className="rounded-xl bg-slate-50 dark:bg-[#141122] p-3 border border-slate-200 dark:border-white/10 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold">
                              Multi-Image References ({(activeScene.referenceImages || []).length}/4)
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Attach extra character, wardrobe, or mood reference stills for scene consistency.
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => refImagesUploadInputRef.current?.click()}
                            className="min-h-[32px] px-2.5 rounded-lg border border-violet-500/40 text-violet-600 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>Add Reference Images</span>
                          </button>
                        </div>
                        {activeScene.referenceImages && activeScene.referenceImages.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {activeScene.referenceImages.map((refUrl, rIdx) => (
                              <div key={`${refUrl}-${rIdx}`} className="relative w-14 h-14 rounded-lg overflow-hidden border border-white/15">
                                <img src={refUrl} alt={`Reference ${rIdx + 1}`} className="w-full h-full object-cover" />
                                <button
                                  type="button"
                                  aria-label={`Remove reference ${rIdx + 1}`}
                                  onClick={() =>
                                    updateActiveScene(
                                      {
                                        referenceImages: activeScene.referenceImages?.filter((_, i) => i !== rIdx),
                                      },
                                      true
                                    )
                                  }
                                  className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {activeScene.mediaType === 'video' && (
                        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2.5">
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span>
                              Video Clip Trim Range ({(activeScene.videoTrimStartSec || 0).toFixed(1)}s →{' '}
                              {activeScene.videoTrimEndSec ? `${activeScene.videoTrimEndSec.toFixed(1)}s` : 'End'})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateActiveScene({ mediaType: 'image', videoUrl: undefined, videoName: undefined }, true)
                              }
                              className="text-rose-500 text-[11px]"
                            >
                              Remove Video Layer
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <label className="block">
                              <span className="text-[11px] text-slate-500">
                                Trim Start ({(activeScene.videoTrimStartSec || 0).toFixed(1)}s)
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={30}
                                step={0.2}
                                value={activeScene.videoTrimStartSec || 0}
                                onChange={(e) => updateActiveScene({ videoTrimStartSec: Number(e.target.value) })}
                                className="w-full accent-emerald-500"
                              />
                            </label>
                            <label className="block">
                              <span className="text-[11px] text-slate-500">
                                Trim End ({activeScene.videoTrimEndSec ? `${activeScene.videoTrimEndSec.toFixed(1)}s` : 'Auto'})
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={60}
                                step={0.2}
                                value={activeScene.videoTrimEndSec || 0}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  updateActiveScene({ videoTrimEndSec: val > 0 ? val : undefined });
                                }}
                                className="w-full accent-emerald-500"
                              />
                            </label>
                          </div>
                        </div>
                      )}

                      {/* Title & Captions */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <label className="sm:col-span-2 block">
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                            Scene Title / Headline (EN / हिन्दी)
                          </span>
                          <input
                            type="text"
                            value={activeScene.title}
                            onChange={(e) => updateActiveScene({ title: e.target.value })}
                            placeholder="Title or Hindi headline…"
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                            <Languages className="w-3.5 h-3.5 text-violet-500" />
                            <span>Language</span>
                          </span>
                          <select
                            value={activeScene.captionLang}
                            onChange={(e) =>
                              updateActiveScene({ captionLang: e.target.value as 'en' | 'hi' | 'bilingual' })
                            }
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
                          >
                            <option value="bilingual">Hindi + English</option>
                            <option value="hi">Hindi (हिन्दी)</option>
                            <option value="en">English</option>
                          </select>
                        </label>
                      </div>

                      <label className="block">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Subtitle / Caption Text (Hindi Devanagari &amp; English)
                        </span>
                        <textarea
                          value={activeScene.subtitle}
                          onChange={(e) => updateActiveScene({ subtitle: e.target.value })}
                          rows={2}
                          placeholder="यहाँ हिंदी या English कैप्शन लिखें…"
                          className="mt-1 w-full p-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
                        />
                      </label>

                      <div className="flex flex-wrap gap-1.5">
                        {CAPTION_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              updateActiveScene(
                                { title: preset.title, subtitle: preset.subtitle, captionLang: preset.lang },
                                true
                              )
                            }
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] hover:border-violet-500/60 text-[11px] font-medium"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <label className="block">
                          <span className="text-xs text-slate-500">Duration</span>
                          <select
                            value={String(activeScene.durationSec)}
                            onChange={(e) => updateActiveScene({ durationSec: Number(e.target.value) }, true)}
                            className="mt-1 w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                          >
                            {[1.5, 2, 2.5, 3, 4, 5, 6, 8].map((sec) => (
                              <option key={sec} value={String(sec)}>
                                {sec}s
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-xs text-slate-500">Caption Layout</span>
                          <select
                            value={activeScene.captionPosition}
                            onChange={(e) =>
                              updateActiveScene({ captionPosition: e.target.value as CaptionPosition })
                            }
                            className="mt-1 w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                          >
                            <option value="bottom">Bottom</option>
                            <option value="center">Center</option>
                            <option value="split">Split Top/Bot</option>
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-xs text-slate-500">Backdrop</span>
                          <select
                            value={activeScene.backdrop}
                            onChange={(e) => updateActiveScene({ backdrop: e.target.value as BackdropTheme })}
                            className="mt-1 w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                          >
                            {BACKDROP_OPTIONS.map((bp) => (
                              <option key={bp.id} value={bp.id}>
                                {bp.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-xs text-slate-500">Accent</span>
                          <div className="mt-1 flex items-center gap-2 min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122]">
                            <input
                              type="color"
                              value={activeScene.accentColor}
                              onChange={(e) => updateActiveScene({ accentColor: e.target.value })}
                              className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                            />
                            <span className="text-[11px] font-mono truncate">{activeScene.accentColor}</span>
                          </div>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* SUBTAB 2: CROP, ROTATE & RESIZE */}
                  {inspectorTab === 'crop' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold flex items-center gap-1.5">
                          <Crop className="w-3.5 h-3.5 text-violet-500" />
                          <span>Crop, Pan, Rotate &amp; Fit Mode</span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveScene(
                              { cropScale: 1, cropOffsetX: 0, cropOffsetY: 0, rotationDeg: 0, resizeMode: 'cover' },
                              true
                            )
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset Transform</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'cover', label: 'Cover (Fill)' },
                            { id: 'contain', label: 'Contain (Letterbox)' },
                            { id: 'fill', label: 'Stretch Fill' },
                          ] as const
                        ).map((rm) => (
                          <button
                            key={rm.id}
                            type="button"
                            onClick={() => updateActiveScene({ resizeMode: rm.id }, true)}
                            className={`min-h-[36px] rounded-xl border text-xs font-semibold ${
                              (activeScene.resizeMode || 'cover') === rm.id
                                ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                                : 'border-slate-200 dark:border-white/10'
                            }`}
                          >
                            {rm.label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <label className="block">
                          <span className="text-slate-500">
                            Crop Zoom Scale ({(activeScene.cropScale ?? 1).toFixed(2)}x)
                          </span>
                          <input
                            type="range"
                            min={1}
                            max={2.5}
                            step={0.05}
                            value={activeScene.cropScale ?? 1}
                            onChange={(e) => updateActiveScene({ cropScale: Number(e.target.value) })}
                            className="w-full mt-1 accent-violet-600"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-500">Rotation ({activeScene.rotationDeg ?? 0}°)</span>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            step={1}
                            value={activeScene.rotationDeg ?? 0}
                            onChange={(e) => updateActiveScene({ rotationDeg: Number(e.target.value) })}
                            className="w-full mt-1 accent-violet-600"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-500">
                            Pan Horizontal ({Math.round((activeScene.cropOffsetX ?? 0) * 100)}%)
                          </span>
                          <input
                            type="range"
                            min={-0.5}
                            max={0.5}
                            step={0.02}
                            value={activeScene.cropOffsetX ?? 0}
                            onChange={(e) => updateActiveScene({ cropOffsetX: Number(e.target.value) })}
                            className="w-full mt-1 accent-violet-600"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-500">
                            Pan Vertical ({Math.round((activeScene.cropOffsetY ?? 0) * 100)}%)
                          </span>
                          <input
                            type="range"
                            min={-0.5}
                            max={0.5}
                            step={0.02}
                            value={activeScene.cropOffsetY ?? 0}
                            onChange={(e) => updateActiveScene({ cropOffsetY: Number(e.target.value) })}
                            className="w-full mt-1 accent-violet-600"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {[-90, 0, 90, 180].map((deg) => (
                          <button
                            key={deg}
                            type="button"
                            onClick={() => updateActiveScene({ rotationDeg: deg }, true)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold"
                          >
                            {deg > 0 ? `+${deg}°` : `${deg}°`}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* SUBTAB 3: CINEMATIC CAMERA CONTROLS (M4) */}
                  {inspectorTab === 'camera' && (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <span className="text-xs font-bold flex items-center gap-1.5">
                          <Camera className="w-3.5 h-3.5 text-violet-500" />
                          <span>1-Click Cinematic Camera Presets</span>
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {CAMERA_PRESETS.map((cp) => (
                            <button
                              key={cp.id}
                              type="button"
                              onClick={() =>
                                updateActiveScene(
                                  {
                                    motion: cp.motion,
                                    cameraIntensity: cp.cameraIntensity,
                                    transition: cp.transition,
                                    playbackSpeed: cp.playbackSpeed,
                                  },
                                  true
                                )
                              }
                              className={`text-left rounded-xl border p-2.5 transition-colors ${
                                activeScene.motion === cp.motion
                                  ? 'border-violet-500 bg-violet-600/15'
                                  : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122]'
                              }`}
                            >
                              <div className="text-xs font-bold">{cp.label}</div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400">{cp.description}</div>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <label className="block">
                          <span className="text-xs text-slate-500">Camera Motion</span>
                          <select
                            value={activeScene.motion}
                            onChange={(e) => updateActiveScene({ motion: e.target.value as MotionEffect }, true)}
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
                          >
                            {MOTION_OPTIONS.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-xs text-slate-500">Scene Transition</span>
                          <select
                            value={activeScene.transition}
                            onChange={(e) =>
                              updateActiveScene({ transition: e.target.value as SceneTransition }, true)
                            }
                            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
                          >
                            {TRANSITION_OPTIONS.map((tr) => (
                              <option key={tr.id} value={tr.id}>
                                {tr.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-xs text-slate-500">
                            Camera Intensity ({(activeScene.cameraIntensity ?? 1).toFixed(2)}x)
                          </span>
                          <input
                            type="range"
                            min={0.4}
                            max={1.6}
                            step={0.05}
                            value={activeScene.cameraIntensity ?? 1}
                            onChange={(e) => updateActiveScene({ cameraIntensity: Number(e.target.value) })}
                            className="w-full mt-2 accent-violet-600"
                          />
                        </label>
                      </div>

                      <label className="block">
                        <span className="text-xs text-slate-500">Director Camera Notes (Saved with Storyboard)</span>
                        <input
                          type="text"
                          value={activeScene.cameraDirection || ''}
                          onChange={(e) => updateActiveScene({ cameraDirection: e.target.value })}
                          placeholder="e.g., Slow 35mm push-in at eye level with warm rim backlight"
                          className="mt-1 w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                        />
                      </label>
                    </div>
                  )}

                  {/* SUBTAB 3: VISUAL FX & CHROMA KEY (M8) */}
                  {inspectorTab === 'fx' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-violet-500" />
                          <span>Color Grade &amp; Filter Presets</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => updateActiveScene({ fx: { ...DEFAULT_SCENE_FX }, playbackSpeed: 1 }, true)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset FX</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {FILTER_PRESETS.map((fp) => {
                          const current = activeScene.fx?.filterPreset || 'none';
                          return (
                            <button
                              key={fp.id}
                              type="button"
                              onClick={() => updateActiveSceneFx({ filterPreset: fp.id })}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                                current === fp.id
                                  ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                                  : 'border-slate-200 dark:border-white/10'
                              }`}
                            >
                              {fp.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                        <label className="block">
                          <span className="text-slate-500">
                            Brightness ({activeScene.fx?.brightness ?? 100}%)
                          </span>
                          <input
                            type="range"
                            min={50}
                            max={150}
                            step={5}
                            value={activeScene.fx?.brightness ?? 100}
                            onChange={(e) => updateActiveSceneFx({ brightness: Number(e.target.value) })}
                            className="w-full accent-violet-600"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-500">
                            Contrast ({activeScene.fx?.contrast ?? 100}%)
                          </span>
                          <input
                            type="range"
                            min={50}
                            max={150}
                            step={5}
                            value={activeScene.fx?.contrast ?? 100}
                            onChange={(e) => updateActiveSceneFx({ contrast: Number(e.target.value) })}
                            className="w-full accent-violet-600"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-500">
                            Saturation ({activeScene.fx?.saturation ?? 100}%)
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={180}
                            step={5}
                            value={activeScene.fx?.saturation ?? 100}
                            onChange={(e) => updateActiveSceneFx({ saturation: Number(e.target.value) })}
                            className="w-full accent-violet-600"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-500">Background Blur ({activeScene.fx?.blurPx ?? 0}px)</span>
                          <input
                            type="range"
                            min={0}
                            max={8}
                            step={1}
                            value={activeScene.fx?.blurPx ?? 0}
                            onChange={(e) => updateActiveSceneFx({ blurPx: Number(e.target.value) })}
                            className="w-full accent-violet-600"
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="text-slate-500">
                            Motion / Video Speed ({(activeScene.playbackSpeed ?? 1).toFixed(2)}x{' '}
                            {(activeScene.playbackSpeed ?? 1) < 1 ? '· Slow-Mo' : ''})
                          </span>
                          <input
                            type="range"
                            min={0.25}
                            max={2}
                            step={0.25}
                            value={activeScene.playbackSpeed ?? 1}
                            onChange={(e) => updateActiveScene({ playbackSpeed: Number(e.target.value) })}
                            className="w-full accent-violet-600"
                          />
                        </label>
                      </div>

                      {/* Browser Canvas2D Enhance + Chroma Key BG Removal */}
                      <div className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-3">
                        <label className="flex items-center justify-between gap-2 text-xs font-bold cursor-pointer">
                          <span>Video Quality Enhance (Clarity &amp; Micro-Contrast Boost)</span>
                          <input
                            type="checkbox"
                            checked={Boolean(activeScene.fx?.sharpenEnhance)}
                            onChange={(e) => updateActiveSceneFx({ sharpenEnhance: e.target.checked })}
                            className="w-4 h-4 accent-violet-600"
                          />
                        </label>
                      </div>

                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-3">
                        <label className="flex items-center justify-between gap-2 text-xs font-bold cursor-pointer">
                          <span>Background Removal / Chroma Key (Composite over Scene Backdrop)</span>
                          <input
                            type="checkbox"
                            checked={Boolean(activeScene.fx?.chromaKeyEnabled)}
                            onChange={(e) => updateActiveSceneFx({ chromaKeyEnabled: e.target.checked })}
                            className="w-4 h-4 accent-emerald-600"
                          />
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-slate-500">Key:</span>
                            <input
                              type="color"
                              value={activeScene.fx?.chromaKeyColor || '#00ff00'}
                              onChange={(e) => updateActiveSceneFx({ chromaKeyColor: e.target.value })}
                              className="w-7 h-7 rounded border-0 bg-transparent cursor-pointer"
                            />
                            <button
                              type="button"
                              onClick={() => updateActiveSceneFx({ chromaKeyColor: '#00ff00' })}
                              className="px-2 py-0.5 rounded border border-slate-200 dark:border-white/10 text-[10px]"
                            >
                              Green
                            </button>
                            <button
                              type="button"
                              onClick={() => updateActiveSceneFx({ chromaKeyColor: '#0047ff' })}
                              className="px-2 py-0.5 rounded border border-slate-200 dark:border-white/10 text-[10px]"
                            >
                              Blue
                            </button>
                            <button
                              type="button"
                              disabled={sampleBgBusy || !activeScene.imageUrl}
                              onClick={() => void handleAutoSampleChromaColor()}
                              className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                            >
                              <Pipette className="w-3 h-3" />
                              <span>{sampleBgBusy ? 'Sampling…' : 'Auto-Sample BG'}</span>
                            </button>
                          </div>
                          <label className="block">
                            <span className="text-slate-500">
                              Tolerance ({activeScene.fx?.chromaTolerance ?? 42})
                            </span>
                            <input
                              type="range"
                              min={15}
                              max={110}
                              step={1}
                              value={activeScene.fx?.chromaTolerance ?? 42}
                              onChange={(e) => updateActiveSceneFx({ chromaTolerance: Number(e.target.value) })}
                              className="w-full accent-emerald-600"
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SUBTAB 4: FLOATING OVERLAYS, CHARACTERS & SCENE AUDIO */}
                  {inspectorTab === 'audio' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <label className="sm:col-span-2 block">
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                            Floating Top Overlay Badge Text
                          </span>
                          <input
                            type="text"
                            value={activeScene.overlayText || ''}
                            onChange={(e) => updateActiveScene({ overlayText: e.target.value })}
                            placeholder="e.g., EPISODE 01 · FREE AI"
                            className="mt-1 w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                            Overlay Position
                          </span>
                          <select
                            value={activeScene.overlayPosition || 'top-right'}
                            onChange={(e) =>
                              updateActiveScene({
                                overlayPosition: e.target.value as 'top-left' | 'top-center' | 'top-right',
                              })
                            }
                            className="mt-1 w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                          >
                            <option value="top-left">Top Left</option>
                            <option value="top-center">Top Center</option>
                            <option value="top-right">Top Right</option>
                          </select>
                        </label>
                      </div>

                      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold flex items-center gap-1.5">
                            <Volume2 className="w-4 h-4 text-violet-500" />
                            <span>Scene Voiceover &amp; Sound Effect</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setTab('audio')}
                            className="text-violet-600 dark:text-violet-300 font-semibold underline"
                          >
                            Open Full Audio &amp; Mic Mixer
                          </button>
                        </div>

                        <div className="text-[11px] text-slate-500">
                          Voice Track:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {activeScene.voiceAudioName || 'None attached (record mic or generate TTS in Audio tab)'}
                          </strong>
                          {activeScene.voiceAudioUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                updateActiveScene({ voiceAudioUrl: undefined, voiceAudioName: undefined })
                              }
                              className="ml-2 text-rose-500 font-semibold"
                            >
                              Remove
                            </button>
                          )}
                        </div>

                        <label className="block">
                          <span className="text-[11px] text-slate-500">Scene SFX Preset</span>
                          <select
                            value={activeScene.sfxPreset || 'none'}
                            onChange={(e) => updateActiveScene({ sfxPreset: e.target.value as SfxPreset })}
                            className="mt-1 w-full min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-xs"
                          >
                            <option value="none">No SFX</option>
                            <option value="whoosh">Transition Whoosh</option>
                            <option value="chime">UI Sparkle Chime</option>
                            <option value="impact">Cinematic Bass Hit</option>
                            <option value="ambient">Warm Ambient Pad</option>
                          </select>
                        </label>
                      </div>

                      {characters.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-xs font-semibold text-slate-500">
                            Quick Attach Saved Character Reference:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {characters.map((ch) => (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() => {
                                  updateActiveScene(
                                    {
                                      imageUrl: ch.referenceImageUrl || activeScene.imageUrl,
                                      imageName: ch.referenceImageName || activeScene.imageName,
                                      characterIds: [ch.id],
                                      overlayText: ch.consistencyToken,
                                    },
                                    true
                                  );
                                  setCreatorNotice(`Applied character "${ch.name}" to Scene #${activeSceneIndex + 1}.`);
                                }}
                                className="px-2.5 py-1 rounded-lg border border-violet-500/35 text-xs font-semibold"
                              >
                                {ch.name} ({ch.consistencyToken})
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* SUBTAB 5: PRESERVED LOCAL VIDEO TRIMMER & PNG SNAPSHOT EXPORTER */}
                  {inspectorTab === 'trimmer' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold flex items-center gap-1.5">
                          <Scissors className="w-4 h-4 text-violet-500" />
                          <span>Standalone Video Trimmer &amp; Frame Extractor</span>
                        </span>
                        <label className="min-h-[36px] px-3 rounded-xl bg-violet-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Load Local Video</span>
                          <input
                            type="file"
                            accept="video/*"
                            className="hidden"
                            onChange={handleTrimmerVideoUpload}
                          />
                        </label>
                      </div>

                      <div className="rounded-xl bg-black aspect-video flex items-center justify-center overflow-hidden">
                        {trimmerVideoUrl ? (
                          <video
                            ref={trimmerVideoRef}
                            src={trimmerVideoUrl}
                            controls
                            playsInline
                            onLoadedMetadata={(e) => {
                              const dur = e.currentTarget.duration || 0;
                              setTrimmerDuration(dur);
                              setTrimEnd(dur);
                            }}
                            onTimeUpdate={(e) => {
                              if (trimEnd > 0 && e.currentTarget.currentTime >= trimEnd) {
                                e.currentTarget.currentTime = trimStart;
                              }
                            }}
                            className="max-h-[260px] w-full"
                          />
                        ) : (
                          <div className="text-xs text-slate-400 flex flex-col items-center gap-2 p-6 text-center">
                            <Video className="w-7 h-7 opacity-60" />
                            <span>Load any MP4 or WebM video to preview, loop trim range, and export PNG frames.</span>
                          </div>
                        )}
                      </div>
                      <canvas ref={trimmerCanvasRef} className="hidden" />

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <label className="block">
                          <span className="text-slate-500">Speed ({playbackRate}x)</span>
                          <input
                            type="range"
                            min={0.5}
                            max={2}
                            step={0.25}
                            value={playbackRate}
                            onChange={(e) => {
                              const rate = Number(e.target.value);
                              setPlaybackRate(rate);
                              if (trimmerVideoRef.current) trimmerVideoRef.current.playbackRate = rate;
                            }}
                            className="w-full mt-1 accent-violet-600"
                          />
                        </label>
                        {trimmerDuration > 0 && (
                          <>
                            <label className="block">
                              <span className="text-slate-500 font-mono">Loop Start: {trimStart.toFixed(1)}s</span>
                              <input
                                type="range"
                                min={0}
                                max={trimmerDuration}
                                step={0.1}
                                value={trimStart}
                                onChange={(e) => setTrimStart(Math.min(Number(e.target.value), trimEnd))}
                                className="w-full mt-1 accent-violet-600"
                              />
                            </label>
                            <label className="block">
                              <span className="text-slate-500 font-mono">Loop End: {trimEnd.toFixed(1)}s</span>
                              <input
                                type="range"
                                min={0}
                                max={trimmerDuration}
                                step={0.1}
                                value={trimEnd}
                                onChange={(e) => setTrimEnd(Math.max(Number(e.target.value), trimStart))}
                                className="w-full mt-1 accent-violet-600"
                              />
                            </label>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!trimmerVideoUrl}
                        onClick={captureFrameSnapshot}
                        className="w-full min-h-[40px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        <Camera className="w-4 h-4" />
                        <span>Export Current Frame (PNG)</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: AUDIO (TTS, MIC VOICEOVER, BGM TRIM & TRANSCRIPTION)           */}
      {/* ===================================================================== */}
      {tab === 'audio' && (
        <VoiceAudioSubtitlesPanel
          viewMode="audio"
          activeScene={activeScene}
          activeSceneIndex={activeSceneIndex}
          scenes={scenes}
          audioMix={audioMix}
          onUpdateAudioMix={(patch) => setAudioMix((prev) => ({ ...prev, ...patch }))}
          onAttachVoiceToActiveScene={(url, name) => {
            updateActiveScene({ voiceAudioUrl: url, voiceAudioName: name }, true);
          }}
          onSetActiveSceneSfx={(sfx) => {
            updateActiveScene({ sfxPreset: sfx }, true);
          }}
          onApplySubtitleToActiveScene={(text) => {
            updateActiveScene({ subtitle: text }, true);
          }}
          onUpdateActiveScene={(patch) => updateActiveScene(patch, true)}
          onAddAudioAsset={(url, name, mimeType) => addMediaAsset('audio', url, name, mimeType)}
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 4: CAPTIONS & .SRT SUBTITLES                                      */}
      {/* ===================================================================== */}
      {tab === 'captions' && (
        <VoiceAudioSubtitlesPanel
          viewMode="captions"
          activeScene={activeScene}
          activeSceneIndex={activeSceneIndex}
          scenes={scenes}
          audioMix={audioMix}
          onUpdateAudioMix={(patch) => setAudioMix((prev) => ({ ...prev, ...patch }))}
          onAttachVoiceToActiveScene={(url, name) => {
            updateActiveScene({ voiceAudioUrl: url, voiceAudioName: name }, true);
          }}
          onSetActiveSceneSfx={(sfx) => {
            updateActiveScene({ sfxPreset: sfx }, true);
          }}
          onApplySubtitleToActiveScene={(text) => {
            updateActiveScene({ subtitle: text }, true);
          }}
          onUpdateActiveScene={(patch) => updateActiveScene(patch, true)}
          onAddAudioAsset={(url, name, mimeType) => addMediaAsset('audio', url, name, mimeType)}
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 5: AI TOOLS (STORYBOARD, SCRIPT, TRANSLATE, LIP SYNC, PROVIDERS)  */}
      {/* ===================================================================== */}
      {tab === 'ai-tools' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all' as const, label: 'All AI Tools' },
              { id: 'storyboard' as const, label: 'Storyboard & Script' },
              { id: 'providers' as const, label: 'Translate, Lip Sync & Providers' },
            ].map((sv) => (
              <button
                key={sv.id}
                type="button"
                onClick={() => setAiToolView(sv.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  aiToolView === sv.id
                    ? 'border-violet-500 bg-violet-600/15 text-violet-700 dark:text-violet-300'
                    : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                }`}
              >
                {sv.label}
              </button>
            ))}
          </div>

          {aiToolView !== 'providers' && (
            <StoryboardPanel
              aspectRatio={creatorAspectRatio}
              characters={characters}
              onImportToTimeline={(importedScenes, title) => {
                setIsPlaying(false);
                if (title) setProjectTitle(title);
                commitScenesChange(importedScenes, true);
                if (importedScenes[0]) setSelectedSceneId(importedScenes[0].id);
                setPreviewTimeSec(0);
                setTab('edit');
                setCreatorNotice(`Loaded ${importedScenes.length} AI Storyboard scenes into Flow Timeline.`);
              }}
              onAttachStoryboardDoc={(name) => setCreatorNotice(`Exported ${name}`)}
            />
          )}

          {aiToolView !== 'storyboard' && (
            <LipSyncProvidersPanel
              scenes={scenes}
              activeScene={activeScene}
              activeSceneIndex={activeSceneIndex}
              onAttachKeyframeToActiveScene={(dataUrl, target, name) => {
                if (!activeScene) return;
                updateActiveScene(
                  target === 'start'
                    ? { mediaType: 'image', imageUrl: dataUrl, imageName: name }
                    : { endImageUrl: dataUrl, endImageName: name },
                  true
                );
                setTab('edit');
                setCreatorNotice(`Attached AI ${target === 'start' ? 'Start' : 'Last'} Frame to Scene #${activeSceneIndex + 1}.`);
              }}
              onAttachMediaAsset={addMediaAsset}
              onApplyQueuedScenes={(rawScenes, summaryTitle) => {
                applyRawAutoSplitScenes(rawScenes, summaryTitle);
                setTab('edit');
                setCreatorNotice(`Loaded ${rawScenes.length} queued AI scenes into Flow Timeline.`);
              }}
              onApplyQueuedEnhancedPrompt={(targetSceneId, enhancedPrompt) => {
                commitScenesChange(
                  (prev) =>
                    prev.map((s) =>
                      targetSceneId ? (s.id === targetSceneId ? { ...s, imagePrompt: enhancedPrompt } : s) : s
                    ),
                  true
                );
                setTab('edit');
                setCreatorNotice('Applied queued enhanced prompt to scene.');
              }}
              onApplyTranslatedScenes={(translated) => {
                commitScenesChange(
                  (prev) =>
                    prev.map((sc, i) => {
                      const tr = translated.find((item) => item.index === i);
                      if (!tr) return sc;
                      return {
                        ...sc,
                        title: tr.title || sc.title,
                        subtitle: tr.subtitle || sc.subtitle,
                        voiceAudioUrl: tr.audioDataUrl || sc.voiceAudioUrl,
                        voiceAudioName: tr.audioDataUrl ? `Dub (${tr.langLabel})` : sc.voiceAudioName,
                      };
                    }),
                  true
                );
                setTab('edit');
                setCreatorNotice(`Applied ${translated[0]?.langLabel || 'translated'} captions & audio to Flow Timeline.`);
              }}
            />
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 6: PROJECTS (SAVED PROJECTS, AUTOSAVE, SCENE LIB, CLOUD, .ZIP)    */}
      {/* ===================================================================== */}
      {tab === 'projects' && (
        <div className="space-y-5">
          {autosaveDraft && (
            <div className="rounded-2xl border border-violet-500/30 bg-violet-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span>
                Autosaved local draft available: <strong>{autosaveDraft.title}</strong> ({autosaveDraft.scenes.length} scenes)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleLoadProject(autosaveDraft);
                    setAutosaveDraft(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 text-white font-semibold"
                >
                  Restore Autosave
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearProjectAutosaveDraft();
                    setAutosaveDraft(null);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-violet-500/30 font-semibold"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          <CharactersMediaPanel
            projectTitle={projectTitle}
            onProjectTitleChange={setProjectTitle}
            characters={characters}
            onSaveCharacter={(char) => {
              setCharacters((prev) => {
                const next = [char, ...prev.filter((c) => c.id !== char.id)];
                saveCharactersLocal(next);
                return next;
              });
            }}
            onDeleteCharacter={(id) => {
              setCharacters((prev) => {
                const next = prev.filter((c) => c.id !== id);
                saveCharactersLocal(next);
                return next;
              });
            }}
            onApplyCharacterToActiveScene={(ch) => {
              if (!activeScene) return;
              updateActiveScene(
                {
                  imageUrl: ch.referenceImageUrl || activeScene.imageUrl,
                  imageName: ch.referenceImageName || activeScene.imageName,
                  characterIds: [ch.id],
                  overlayText: ch.consistencyToken,
                },
                true
              );
              setTab('edit');
              setCreatorNotice(`Applied character "${ch.name}" to Scene #${activeSceneIndex + 1}.`);
            }}
            mediaLibrary={mediaLibrary}
            onAttachMediaToActiveScene={(item) => {
              if (!activeScene) return;
              if (item.kind === 'image') {
                updateActiveScene({ mediaType: 'image', imageUrl: item.url, imageName: item.name }, true);
              } else if (item.kind === 'video') {
                updateActiveScene({ mediaType: 'video', videoUrl: item.url, videoName: item.name }, true);
              } else {
                updateActiveScene({ voiceAudioUrl: item.url, voiceAudioName: item.name }, true);
              }
              setTab('edit');
              setCreatorNotice(`Attached "${item.name}" to Scene #${activeSceneIndex + 1}.`);
            }}
            savedProjects={savedProjects}
            cloudProjects={cloudProjects}
            cloudSyncBusy={cloudSyncBusy}
            cloudError={cloudError}
            isVerifiedUser={Boolean(user?.emailVerified)}
            onSaveProject={handleSaveProject}
            onLoadProject={handleLoadProject}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={(id) => setSavedProjects(deleteVideoProjectLocal(id))}
            onSyncProjectToCloud={() => void handleSyncProjectToCloud()}
            onRefreshCloudProjects={() => void handleRefreshCloudProjects()}
            onDeleteCloudProject={(id) => void handleDeleteCloudProject(id)}
            savedSceneLibrary={savedSceneLibrary}
            onSaveActiveSceneToLibrary={() => {
              if (!activeScene) return;
              setSavedSceneLibrary(saveSceneToLibrary(activeScene));
            }}
            onInsertLibraryScene={(tpl) => {
              const inserted: VideoScene = {
                ...tpl.scene,
                id: createSceneId(),
              };
              commitScenesChange((prev) => [...prev, inserted], true);
              setSelectedSceneId(inserted.id);
              setTab('edit');
              setCreatorNotice(`Inserted saved scene "${tpl.label}" into timeline.`);
            }}
            onDeleteLibraryScene={(id) => setSavedSceneLibrary(deleteSceneFromLibrary(id))}
            onLoadTemplate={handleLoadTemplate}
            exportHistory={exportHistory}
            onExportZipBundle={() => void handleExportZip()}
            activeScene={activeScene}
            zipBusy={zipBusy}
          />
        </div>
      )}
    </div>
  );
};
