import JSZip from 'jszip';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import {
  DEFAULT_SCENE_FX,
  ExportContainerFormat,
  ExportResolutionTier,
  RenderedWebmResult,
  TimelineAudioMix,
  triggerBrowserBlobDownload,
  VideoAspectRatio,
  VideoScene,
} from './localVideoEngine';

export interface CharacterProfile {
  id: string;
  name: string;
  role: string;
  description: string;
  consistencyToken: string;
  styleNotes: string;
  referenceImageUrl?: string;
  referenceImageName?: string;
  createdAt: string;
}

export interface MediaAssetItem {
  id: string;
  kind: 'image' | 'video' | 'audio';
  name: string;
  url: string;
  mimeType: string;
  createdAt: string;
}

export interface ExportHistoryEntry {
  id: string;
  fileName: string;
  aspectRatio: VideoAspectRatio;
  container: ExportContainerFormat;
  width: number;
  height: number;
  durationSec: number;
  sizeBytes: number;
  scenesCount: number;
  exportedAt: string;
}

export interface VideoStudioProject {
  id: string;
  title: string;
  aspectRatio: VideoAspectRatio;
  resolutionTier: ExportResolutionTier;
  customWidth: number;
  customHeight: number;
  showBrandBadge: boolean;
  scenes: VideoScene[];
  characters: CharacterProfile[];
  audioMix: TimelineAudioMix;
  updatedAt: string;
  cloudSyncedAt?: string;
}

export interface SavedSceneTemplate {
  id: string;
  label: string;
  savedAt: string;
  scene: VideoScene;
}

export interface FlowVideoTemplate {
  id: string;
  name: string;
  description: string;
  aspectRatio: VideoAspectRatio;
  scenes: Omit<VideoScene, 'id'>[];
}

const PROJECTS_KEY = 'aayush_flow_video_projects_v1';
const CHARACTERS_KEY = 'aayush_flow_video_characters_v1';
const EXPORTS_KEY = 'aayush_flow_video_exports_v1';
const RECOVERY_KEY = 'aayush_flow_video_recovery_v1';
const AUTOSAVE_KEY = 'aayush_flow_video_autosave_draft_v1';
const SCENE_LIBRARY_KEY = 'aayush_flow_video_scene_library_v1';

export const FLOW_VIDEO_TEMPLATES: FlowVideoTemplate[] = [
  {
    id: 'hindi-tech-reel',
    name: 'Hindi Tech Short (9:16)',
    description: 'Fast 3-scene bilingual vertical reel with dolly push & tracking motion',
    aspectRatio: '9:16',
    scenes: [
      {
        title: 'AI से वीडियो बनाना अब बेहद आसान!',
        subtitle: 'सिर्फ अपने फ़ोटो और आइडिया से प्रोफेशनल Reels बनाएं',
        captionLang: 'hi',
        durationSec: 2.5,
        motion: 'dolly-in',
        transition: 'fade',
        backdrop: 'violet',
        captionPosition: 'bottom',
        accentColor: '#8B5CF6',
        overlayText: 'NEW · FREE AI FLOW',
        overlayPosition: 'top-right',
        cameraIntensity: 1.15,
        playbackSpeed: 1,
        sfxPreset: 'whoosh',
        fx: { ...DEFAULT_SCENE_FX, filterPreset: 'cinematic' },
      },
      {
        title: 'Cinematic Camera + FX',
        subtitle: 'Pan, Dolly, Tilt, Chroma Key और हिंदी-English कैप्शन एक साथ',
        captionLang: 'bilingual',
        durationSec: 2.8,
        motion: 'tracking-left',
        transition: 'slide-left',
        backdrop: 'indigo',
        captionPosition: 'bottom',
        accentColor: '#38BDF8',
        cameraIntensity: 1.1,
        playbackSpeed: 1,
        sfxPreset: 'chime',
        fx: { ...DEFAULT_SCENE_FX, filterPreset: 'cool' },
      },
      {
        title: 'Follow for Daily AI',
        subtitle: 'AAYUSH AI Studio के साथ आज ही शुरुआत करें · Zero Billing',
        captionLang: 'bilingual',
        durationSec: 2.5,
        motion: 'zoom-out',
        transition: 'zoom-dissolve',
        backdrop: 'emerald',
        captionPosition: 'center',
        accentColor: '#10B981',
        cameraIntensity: 1.0,
        playbackSpeed: 1,
        sfxPreset: 'impact',
        fx: { ...DEFAULT_SCENE_FX },
      },
    ],
  },
  {
    id: 'cinematic-product',
    name: 'Cinematic Product Showcase (16:9)',
    description: 'Widescreen landscape launch trailer with slow-mo feel & warm color grade',
    aspectRatio: '16:9',
    scenes: [
      {
        title: 'INTRODUCING NEXT-GEN CRAFT',
        subtitle: 'Precision design engineered for creators & filmmakers.',
        captionLang: 'en',
        durationSec: 3,
        motion: 'dolly-in',
        transition: 'fade',
        backdrop: 'noir',
        captionPosition: 'center',
        accentColor: '#F59E0B',
        overlayText: '4K WORKFLOW',
        overlayPosition: 'top-right',
        cameraIntensity: 1.2,
        playbackSpeed: 0.75,
        sfxPreset: 'impact',
        fx: { ...DEFAULT_SCENE_FX, filterPreset: 'cinematic', contrast: 112 },
      },
      {
        title: 'Built For Every Frame',
        subtitle: 'First-to-last frame transitions, depth lighting & studio sound.',
        captionLang: 'en',
        durationSec: 3,
        motion: 'tilt-up',
        transition: 'wipe-right',
        backdrop: 'sunset',
        captionPosition: 'split',
        accentColor: '#FB923C',
        cameraIntensity: 1.1,
        playbackSpeed: 1,
        sfxPreset: 'whoosh',
        fx: { ...DEFAULT_SCENE_FX, filterPreset: 'warm' },
      },
    ],
  },
  {
    id: 'character-story',
    name: 'Character Story Short (9:16)',
    description: 'Narrative portrait workflow ready for character profiles & Hindi narration',
    aspectRatio: '9:16',
    scenes: [
      {
        title: 'अध्याय 1 · नई शुरुआत',
        subtitle: 'एक छोटे शहर से बड़े सपने की कहानी — हर फ़्रेम में किरदार की पहचान।',
        captionLang: 'hi',
        durationSec: 3,
        motion: 'ken-burns',
        transition: 'fade',
        backdrop: 'crimson',
        captionPosition: 'bottom',
        accentColor: '#F43F5E',
        overlayText: 'STORY CHAPTER 1',
        overlayPosition: 'top-right',
        cameraIntensity: 1.0,
        playbackSpeed: 1,
        sfxPreset: 'ambient',
        fx: { ...DEFAULT_SCENE_FX, filterPreset: 'warm' },
      },
      {
        title: 'अध्याय 2 · सफ़र जारी है',
        subtitle: 'Upload character portraits or generate matching keyframes via AI Storyboard.',
        captionLang: 'bilingual',
        durationSec: 3,
        motion: 'pan-right',
        transition: 'slide-up',
        backdrop: 'violet',
        captionPosition: 'bottom',
        accentColor: '#A855F7',
        cameraIntensity: 1.05,
        playbackSpeed: 1,
        fx: { ...DEFAULT_SCENE_FX, filterPreset: 'cinematic' },
      },
    ],
  },
  {
    id: 'explainer-square',
    name: 'Podcast & Explainer (1:1)',
    description: 'Clean square feed clip optimized for voiceover, captions & audio sync',
    aspectRatio: '1:1',
    scenes: [
      {
        title: '3 AI Habits That Save Hours',
        subtitle: '1) Write a crisp 3-scene hook · 2) Add Hindi + English subtitles · 3) Export WebM.',
        captionLang: 'en',
        durationSec: 3,
        motion: 'zoom-in',
        transition: 'fade',
        backdrop: 'indigo',
        captionPosition: 'center',
        accentColor: '#6366F1',
        cameraIntensity: 0.85,
        playbackSpeed: 1,
        sfxPreset: 'chime',
        fx: { ...DEFAULT_SCENE_FX },
      },
      {
        title: 'AAYUSH AI · Share Now',
        subtitle: 'सबके लिए मुफ़्त AI क्रिएटर टूल्स · Free-First Studio',
        captionLang: 'bilingual',
        durationSec: 2.5,
        motion: 'static',
        transition: 'cut',
        backdrop: 'emerald',
        captionPosition: 'bottom',
        accentColor: '#10B981',
        cameraIntensity: 1.0,
        playbackSpeed: 1,
        fx: { ...DEFAULT_SCENE_FX },
      },
    ],
  },
];

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/**
 * Strip ephemeral blob: URLs when persisting to localStorage while preserving data: URLs if compact
 */
function sanitizeScenesForStorage(scenes: VideoScene[]): VideoScene[] {
  return scenes.map((s) => ({
    ...s,
    imageUrl: s.imageUrl && !s.imageUrl.startsWith('blob:') && s.imageUrl.length < 180_000 ? s.imageUrl : undefined,
    endImageUrl:
      s.endImageUrl && !s.endImageUrl.startsWith('blob:') && s.endImageUrl.length < 180_000
        ? s.endImageUrl
        : undefined,
    videoUrl: undefined, // Never persist large video blobs in localStorage
    voiceAudioUrl:
      s.voiceAudioUrl && !s.voiceAudioUrl.startsWith('blob:') && s.voiceAudioUrl.length < 220_000
        ? s.voiceAudioUrl
        : undefined,
  }));
}

export function loadSavedVideoProjects(): VideoStudioProject[] {
  return safeReadJson<VideoStudioProject[]>(PROJECTS_KEY, []);
}

export function saveVideoProjectLocal(project: VideoStudioProject): { ok: boolean; list: VideoStudioProject[] } {
  const existing = loadSavedVideoProjects();
  const cleaned: VideoStudioProject = {
    ...project,
    scenes: sanitizeScenesForStorage(project.scenes),
    characters: project.characters.map((c) => ({
      ...c,
      referenceImageUrl:
        c.referenceImageUrl && !c.referenceImageUrl.startsWith('blob:') && c.referenceImageUrl.length < 120_000
          ? c.referenceImageUrl
          : undefined,
    })),
    audioMix: {
      ...project.audioMix,
      bgmUrl: undefined,
    },
    updatedAt: new Date().toISOString(),
  };

  const next = [cleaned, ...existing.filter((p) => p.id !== cleaned.id)].slice(0, 15);
  const ok = safeWriteJson(PROJECTS_KEY, next);
  return { ok, list: next };
}

export function deleteVideoProjectLocal(projectId: string): VideoStudioProject[] {
  const next = loadSavedVideoProjects().filter((p) => p.id !== projectId);
  safeWriteJson(PROJECTS_KEY, next);
  return next;
}

export function duplicateVideoProjectLocal(project: VideoStudioProject): {
  copy: VideoStudioProject;
  list: VideoStudioProject[];
} {
  const copy: VideoStudioProject = {
    ...project,
    id: `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    title: `${project.title} (Copy)`.slice(0, 110),
    scenes: project.scenes.map((s) => ({
      ...s,
      id: `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    })),
    updatedAt: new Date().toISOString(),
  };
  const { list } = saveVideoProjectLocal(copy);
  return { copy, list };
}

export function saveProjectAutosaveDraft(project: VideoStudioProject): void {
  const cleaned: VideoStudioProject = {
    ...project,
    scenes: sanitizeScenesForStorage(project.scenes),
    characters: project.characters.map((c) => ({
      ...c,
      referenceImageUrl:
        c.referenceImageUrl && !c.referenceImageUrl.startsWith('blob:') && c.referenceImageUrl.length < 120_000
          ? c.referenceImageUrl
          : undefined,
    })),
    audioMix: {
      ...project.audioMix,
      bgmUrl: undefined,
    },
    updatedAt: new Date().toISOString(),
  };
  safeWriteJson(AUTOSAVE_KEY, cleaned);
}

export function loadProjectAutosaveDraft(): VideoStudioProject | null {
  return safeReadJson<VideoStudioProject | null>(AUTOSAVE_KEY, null);
}

export function clearProjectAutosaveDraft(): void {
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    // Ignore
  }
}

export function loadSavedSceneLibrary(): SavedSceneTemplate[] {
  return safeReadJson<SavedSceneTemplate[]>(SCENE_LIBRARY_KEY, []);
}

export function saveSceneToLibrary(scene: VideoScene, label?: string): SavedSceneTemplate[] {
  const sanitized = sanitizeScenesForStorage([scene])[0];
  const entry: SavedSceneTemplate = {
    id: `libsc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    label: (label || scene.title || 'Saved Flow Scene').trim().slice(0, 80),
    savedAt: new Date().toISOString(),
    scene: sanitized,
  };
  const next = [entry, ...loadSavedSceneLibrary()].slice(0, 25);
  safeWriteJson(SCENE_LIBRARY_KEY, next);
  return next;
}

export function deleteSceneFromLibrary(id: string): SavedSceneTemplate[] {
  const next = loadSavedSceneLibrary().filter((item) => item.id !== id);
  safeWriteJson(SCENE_LIBRARY_KEY, next);
  return next;
}

function sanitizeDocId(rawId: string): string {
  const safe = rawId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  return safe.length >= 3 ? safe : `proj-${Date.now().toString(36)}`;
}

function buildCompactCloudProjectPayload(project: VideoStudioProject): string {
  const compactScenes = project.scenes.map((s) => ({
    ...s,
    imageUrl: undefined,
    endImageUrl: undefined,
    videoUrl: undefined,
    voiceAudioUrl: undefined,
    referenceImages: undefined,
  }));
  const payload = {
    id: sanitizeDocId(project.id),
    title: project.title.slice(0, 120),
    aspectRatio: project.aspectRatio,
    resolutionTier: project.resolutionTier,
    customWidth: project.customWidth,
    customHeight: project.customHeight,
    showBrandBadge: project.showBrandBadge,
    scenes: compactScenes,
    characters: project.characters.map((c) => ({ ...c, referenceImageUrl: undefined })),
    audioMix: { ...project.audioMix, bgmUrl: undefined },
    updatedAt: new Date().toISOString(),
  };
  const json = JSON.stringify(payload);
  if (json.length <= 31_000) return json;
  return JSON.stringify({ ...payload, scenes: compactScenes.slice(0, 12) }).slice(0, 31_500);
}

export async function saveVideoProjectToCloud(project: VideoStudioProject): Promise<{ ok: boolean; error?: string }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return { ok: false, error: 'Sign in with a verified account to sync video projects to Firestore cloud.' };
  }
  const docId = sanitizeDocId(project.id);
  const path = 'user_projects';
  try {
    const docRef = doc(db, path, docId);
    const existing = await getDoc(docRef);
    const title = (project.title.trim() || 'AAYUSH Flow Video Project').slice(0, 120);
    const summary = `${project.scenes.length} scenes · ${project.aspectRatio} · ${project.resolutionTier}`.slice(0, 1000);
    const filesJson = buildCompactCloudProjectPayload(project);

    if (existing.exists()) {
      await updateDoc(docRef, {
        title,
        category: 'creator',
        summary,
        filesJson,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        userId: user.uid,
        title,
        category: 'creator',
        summary,
        filesJson,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { ok: true };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `${path}/${docId}`);
    } catch (wrapped) {
      return { ok: false, error: wrapped instanceof Error ? wrapped.message : 'Cloud sync failed.' };
    }
    return { ok: false, error: 'Cloud sync failed.' };
  }
}

export async function loadVideoProjectsFromCloud(): Promise<VideoStudioProject[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'user_projects';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', user.uid),
      where('category', '==', 'creator')
    );
    const snap = await getDocs(q);
    const loaded: VideoStudioProject[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (typeof data?.filesJson === 'string') {
        try {
          const parsed = JSON.parse(data.filesJson) as VideoStudioProject;
          if (Array.isArray(parsed.scenes)) {
            loaded.push({
              ...parsed,
              id: docSnap.id,
              title: typeof data.title === 'string' ? data.title : parsed.title,
              cloudSyncedAt: new Date().toISOString(),
            });
          }
        } catch {
          // Ignore malformed entry
        }
      }
    });
    return loaded.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch {
      return [];
    }
    return [];
  }
}

export async function deleteVideoProjectFromCloud(projectId: string): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  const docId = sanitizeDocId(projectId);
  const path = 'user_projects';
  try {
    await deleteDoc(doc(db, path, docId));
    return true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.DELETE, `${path}/${docId}`);
    } catch {
      return false;
    }
    return false;
  }
}

export function loadSavedCharacters(): CharacterProfile[] {
  return safeReadJson<CharacterProfile[]>(CHARACTERS_KEY, []);
}

export function saveCharactersLocal(list: CharacterProfile[]): boolean {
  const cleaned = list.slice(0, 20).map((c) => ({
    ...c,
    referenceImageUrl:
      c.referenceImageUrl && !c.referenceImageUrl.startsWith('blob:') && c.referenceImageUrl.length < 140_000
        ? c.referenceImageUrl
        : undefined,
  }));
  return safeWriteJson(CHARACTERS_KEY, cleaned);
}

export function loadExportHistory(): ExportHistoryEntry[] {
  return safeReadJson<ExportHistoryEntry[]>(EXPORTS_KEY, []);
}

export function appendExportHistory(entry: ExportHistoryEntry): ExportHistoryEntry[] {
  const next = [entry, ...loadExportHistory().filter((e) => e.id !== entry.id)].slice(0, 25);
  safeWriteJson(EXPORTS_KEY, next);
  return next;
}

export function saveExportRecoveryDraft(draft: {
  title: string;
  aspectRatio: VideoAspectRatio;
  scenes: VideoScene[];
  interruptedAt: string;
}): void {
  safeWriteJson(RECOVERY_KEY, {
    ...draft,
    scenes: sanitizeScenesForStorage(draft.scenes),
  });
}

export function loadExportRecoveryDraft(): {
  title: string;
  aspectRatio: VideoAspectRatio;
  scenes: VideoScene[];
  interruptedAt: string;
} | null {
  return safeReadJson(RECOVERY_KEY, null);
}

export function clearExportRecoveryDraft(): void {
  try {
    localStorage.removeItem(RECOVERY_KEY);
  } catch {
    // Ignore
  }
}

export function buildSrtFromScenes(scenes: VideoScene[]): string {
  const formatSrtTime = (sec: number) => {
    const ms = Math.max(0, Math.round(sec * 1000));
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const s = Math.floor((ms % 60_000) / 1000);
    const rem = ms % 1000;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(rem).padStart(3, '0')}`;
  };

  let acc = 0;
  return scenes
    .map((sc, idx) => {
      const dur = Math.max(0.8, sc.durationSec);
      const start = formatSrtTime(acc);
      acc += dur;
      const end = formatSrtTime(acc);
      const text = [sc.title.trim(), sc.subtitle.trim()].filter(Boolean).join('\n') || `Scene ${idx + 1}`;
      return `${idx + 1}\n${start} --> ${end}\n${text}\n`;
    })
    .join('\n');
}

export async function exportVideoProjectZip(params: {
  projectTitle: string;
  aspectRatio: VideoAspectRatio;
  resolutionTier: ExportResolutionTier;
  scenes: VideoScene[];
  characters: CharacterProfile[];
  audioMix: TimelineAudioMix;
  exportedVideo?: RenderedWebmResult | null;
}): Promise<{ ok: true; fileName: string; sizeBytes: number } | { ok: false; error: string }> {
  try {
    const zip = new JSZip();
    const safeSlug =
      params.projectTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'aayush-flow-project';

    zip.file(
      'project.json',
      JSON.stringify(
        {
          platform: 'AAYUSH AI Flow Video Studio',
          title: params.projectTitle,
          aspectRatio: params.aspectRatio,
          resolutionTier: params.resolutionTier,
          exportedAt: new Date().toISOString(),
          scenes: params.scenes,
          characters: params.characters,
          audioMix: params.audioMix,
        },
        null,
        2
      )
    );

    const storyboardMd = [
      `# ${params.projectTitle}`,
      '',
      `Aspect Ratio: ${params.aspectRatio} | Resolution: ${params.resolutionTier}`,
      '',
      '## Characters',
      ...(params.characters.length > 0
        ? params.characters.map(
            (c) => `- **${c.name}** (${c.role}): ${c.description} [Token: \`${c.consistencyToken}\`]`
          )
        : ['- No character profiles attached']),
      '',
      '## Scenes',
      ...params.scenes.map(
        (s, idx) =>
          `### Scene ${idx + 1}: ${s.title}\n- Duration: ${s.durationSec}s | Motion: ${s.motion} | Transition: ${s.transition}\n- Subtitle: ${s.subtitle}\n- Camera Direction: ${s.cameraDirection || 'N/A'}\n- Image Prompt: ${s.imagePrompt || 'N/A'}\n`
      ),
    ].join('\n');
    zip.file('storyboard.md', storyboardMd);
    zip.file('captions.srt', buildSrtFromScenes(params.scenes));

    const assetsFolder = zip.folder('assets');
    if (assetsFolder) {
      for (let i = 0; i < params.scenes.length; i += 1) {
        const sc = params.scenes[i];
        if (sc.imageUrl && (sc.imageUrl.startsWith('blob:') || sc.imageUrl.startsWith('data:'))) {
          try {
            const resp = await fetch(sc.imageUrl);
            const blob = await resp.blob();
            const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
            assetsFolder.file(`scene-${i + 1}-start.${ext}`, blob);
          } catch {
            // Skip unreadable blob
          }
        }
        if (sc.endImageUrl && (sc.endImageUrl.startsWith('blob:') || sc.endImageUrl.startsWith('data:'))) {
          try {
            const resp = await fetch(sc.endImageUrl);
            const blob = await resp.blob();
            const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
            assetsFolder.file(`scene-${i + 1}-end.${ext}`, blob);
          } catch {
            // Skip
          }
        }
        if (sc.voiceAudioUrl && (sc.voiceAudioUrl.startsWith('blob:') || sc.voiceAudioUrl.startsWith('data:'))) {
          try {
            const resp = await fetch(sc.voiceAudioUrl);
            const blob = await resp.blob();
            assetsFolder.file(`scene-${i + 1}-voice.wav`, blob);
          } catch {
            // Skip
          }
        }
      }
      if (params.exportedVideo?.blob && params.exportedVideo.blob.size > 0) {
        zip.file(params.exportedVideo.fileName, params.exportedVideo.blob);
      }
    }

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const fileName = `${safeSlug}.zip`;
    const dl = triggerBrowserBlobDownload(zipBlob, fileName);
    if (!dl.ok) return dl;
    return { ok: true, fileName, sizeBytes: zipBlob.size };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to package project ZIP bundle.',
    };
  }
}
