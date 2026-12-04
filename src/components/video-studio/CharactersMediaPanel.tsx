import React, { useRef, useState } from 'react';
import {
  Users,
  Plus,
  Trash2,
  Upload,
  CheckCircle2,
  FolderOpen,
  Save,
  Archive,
  Sparkles,
  History,
  Film,
  Image as ImageIcon,
  Volume2,
  Info,
  Copy,
  Cloud,
  RefreshCw,
  Layers,
  AlertCircle,
  Pencil,
} from 'lucide-react';
import {
  CharacterProfile,
  ExportHistoryEntry,
  FLOW_VIDEO_TEMPLATES,
  FlowVideoTemplate,
  MediaAssetItem,
  SavedSceneTemplate,
  VideoStudioProject,
} from '../../utils/videoProjectStorage';
import { VideoScene } from '../../utils/localVideoEngine';

interface CharactersMediaPanelProps {
  projectTitle: string;
  onProjectTitleChange: (title: string) => void;
  characters: CharacterProfile[];
  onSaveCharacter: (char: CharacterProfile) => void;
  onDeleteCharacter: (id: string) => void;
  onApplyCharacterToActiveScene: (char: CharacterProfile) => void;
  mediaLibrary: MediaAssetItem[];
  onAttachMediaToActiveScene: (item: MediaAssetItem) => void;
  savedProjects: VideoStudioProject[];
  cloudProjects: VideoStudioProject[];
  cloudSyncBusy: boolean;
  cloudError: string | null;
  isVerifiedUser: boolean;
  onSaveProject: () => void;
  onLoadProject: (proj: VideoStudioProject) => void;
  onDuplicateProject: (proj: VideoStudioProject) => void;
  onDeleteProject: (id: string) => void;
  onSyncProjectToCloud: () => void;
  onRefreshCloudProjects: () => void;
  onDeleteCloudProject: (id: string) => void;
  savedSceneLibrary: SavedSceneTemplate[];
  onSaveActiveSceneToLibrary: () => void;
  onInsertLibraryScene: (tpl: SavedSceneTemplate) => void;
  onDeleteLibraryScene: (id: string) => void;
  onLoadTemplate: (tpl: FlowVideoTemplate) => void;
  exportHistory: ExportHistoryEntry[];
  onExportZipBundle: () => void;
  activeScene: VideoScene | null;
  zipBusy: boolean;
}

export const CharactersMediaPanel: React.FC<CharactersMediaPanelProps> = ({
  projectTitle,
  onProjectTitleChange,
  characters,
  onSaveCharacter,
  onDeleteCharacter,
  onApplyCharacterToActiveScene,
  mediaLibrary,
  onAttachMediaToActiveScene,
  savedProjects,
  cloudProjects,
  cloudSyncBusy,
  cloudError,
  isVerifiedUser,
  onSaveProject,
  onLoadProject,
  onDuplicateProject,
  onDeleteProject,
  onSyncProjectToCloud,
  onRefreshCloudProjects,
  onDeleteCloudProject,
  savedSceneLibrary,
  onSaveActiveSceneToLibrary,
  onInsertLibraryScene,
  onDeleteLibraryScene,
  onLoadTemplate,
  exportHistory,
  onExportZipBundle,
  activeScene,
  zipBusy,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState('Lead Protagonist');
  const [description, setDescription] = useState('');
  const [styleNotes, setStyleNotes] = useState('Cinematic 35mm lighting, consistent facial features & wardrobe');
  const [refUrl, setRefUrl] = useState<string | undefined>(undefined);
  const [refName, setRefName] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleRefUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRefUrl(String(reader.result || ''));
      setRefName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setName('');
    setRole('Lead Protagonist');
    setDescription('');
    setStyleNotes('Cinematic 35mm lighting, consistent facial features & wardrobe');
    setRefUrl(undefined);
    setRefName(undefined);
  };

  const handleStartEdit = (ch: CharacterProfile) => {
    setEditingId(ch.id);
    setName(ch.name);
    setRole(ch.role);
    setDescription(ch.description);
    setStyleNotes(ch.styleNotes);
    setRefUrl(ch.referenceImageUrl);
    setRefName(ch.referenceImageName);
    setNotice(`Editing character "${ch.name}" (${ch.consistencyToken}).`);
  };

  const handleDuplicateCharacter = (ch: CharacterProfile) => {
    const slug = `${ch.name}-copy`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20) || 'char';
    const copy: CharacterProfile = {
      ...ch,
      id: `char-${Date.now().toString(36)}`,
      name: `${ch.name} (Copy)`,
      consistencyToken: `@${slug}-v1`,
      createdAt: new Date().toISOString(),
    };
    onSaveCharacter(copy);
    setNotice(`Duplicated character as "${copy.name}".`);
  };

  const handleCreateOrUpdateCharacter = () => {
    if (!name.trim()) return;
    const existing = editingId ? characters.find((c) => c.id === editingId) : undefined;
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20) || 'char';
    const profile: CharacterProfile = {
      id: existing ? existing.id : `char-${Date.now().toString(36)}`,
      name: name.trim(),
      role: role.trim() || 'Character',
      description: description.trim() || `${name.trim()}, expressive portrait`,
      consistencyToken: existing?.consistencyToken || `@${slug}-v1`,
      styleNotes: styleNotes.trim(),
      referenceImageUrl: refUrl,
      referenceImageName: refName,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
    onSaveCharacter(profile);
    handleCancelEdit();
    setNotice(
      existing
        ? `Updated character "${profile.name}" (${profile.consistencyToken}).`
        : `Saved character profile "${profile.name}" (${profile.consistencyToken}).`
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Project Bar: Save, ZIP Export, Templates */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Active Flow Project Title
            </label>
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => onProjectTitleChange(e.target.value)}
              className="mt-1 w-full max-w-md min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm font-bold"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onSaveProject}
              className="min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>Save Project</span>
            </button>
            <button
              type="button"
              disabled={zipBusy}
              onClick={onExportZipBundle}
              className="min-h-[42px] px-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Archive className="w-4 h-4" />
              <span>{zipBusy ? 'Packing ZIP…' : 'Export Project .ZIP'}</span>
            </button>
          </div>
        </div>

        {/* Ready-to-Use Flow Video Templates */}
        <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
          <div className="text-xs font-bold flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-violet-500" />
            <span>Flow Video Templates (1-Click Load)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {FLOW_VIDEO_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  onLoadTemplate(tpl);
                  setNotice(`Loaded template: ${tpl.name}`);
                }}
                className="text-left rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] hover:border-violet-500/60 p-3 space-y-1 transition-colors"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold truncate">{tpl.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-300 text-[10px] font-mono">
                    {tpl.aspectRatio}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                  {tpl.description}
                </p>
              </button>
            ))}
          </div>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Module 3: Character Consistency Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-violet-500" />
              <span>Character Consistency Builder</span>
            </h3>
          </div>

          <div className="rounded-xl border border-violet-500/25 bg-violet-500/5 p-3 text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-2">
            <Info className="w-4 h-4 text-violet-500 shrink-0 mt-0.5" />
            <span>
              Define a character reference photo, physical traits, and a consistency token. Reuse it across Flow scenes, AI Storyboards, and keyframe prompts for unified identity.
            </span>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handleRefUpload}
            className="hidden"
          />

          <div className="flex items-center gap-3">
            {refUrl ? (
              <img
                src={refUrl}
                alt={refName || 'Character ref'}
                className="w-16 h-16 rounded-xl object-cover border border-violet-500/40 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl border border-dashed border-slate-300 dark:border-white/20 flex items-center justify-center text-slate-400 shrink-0">
                <Users className="w-6 h-6" />
              </div>
            )}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{refUrl ? 'Change Reference Portrait' : 'Upload Character Portrait'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-xs text-slate-500">Character Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Aarav"
                className="mt-1 w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">Role</span>
              <input
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Host / Hero"
                className="mt-1 w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-xs text-slate-500">Visual Description (Face, Hair, Outfit, Age)</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Young Indian creator in violet bomber jacket, round glasses, warm studio rim lighting…"
              className="mt-1 w-full p-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
            />
          </label>

          <label className="block">
            <span className="text-xs text-slate-500">Consistency Guidance Notes</span>
            <input
              type="text"
              value={styleNotes}
              onChange={(e) => setStyleNotes(e.target.value)}
              className="mt-1 w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
            />
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!name.trim()}
              onClick={handleCreateOrUpdateCharacter}
              className="flex-1 min-h-[42px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {editingId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{editingId ? 'Update Character Profile' : 'Save Character to Library'}</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        {/* Character Cards + Consistency Guide */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">Character Library ({characters.length})</h3>
            <span className="text-[11px] text-slate-500">
              {activeScene ? `Target: "${activeScene.title || 'Active Scene'}"` : 'Select a scene in Flow Editor'}
            </span>
          </div>

          {characters.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 dark:border-white/10 rounded-xl">
              No saved characters yet. Add a character profile on the left to reuse across storyboards and scenes.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {characters.map((ch) => (
                <div
                  key={ch.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {ch.referenceImageUrl ? (
                        <img
                          src={ch.referenceImageUrl}
                          alt={ch.name}
                          className="w-11 h-11 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-violet-600/20 text-violet-500 flex items-center justify-center font-bold text-sm shrink-0">
                          {ch.name[0]?.toUpperCase() || 'C'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{ch.name}</div>
                        <div className="text-[10px] font-mono text-violet-500 truncate">
                          {ch.consistencyToken} · {ch.role}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit ${ch.name}`}
                        title="Edit character"
                        onClick={() => handleStartEdit(ch)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-violet-500"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicate ${ch.name}`}
                        title="Duplicate character"
                        onClick={() => handleDuplicateCharacter(ch)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-500"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${ch.name}`}
                        onClick={() => onDeleteCharacter(ch.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                    {ch.description}
                  </p>
                  <button
                    type="button"
                    disabled={!activeScene}
                    onClick={() => {
                      onApplyCharacterToActiveScene(ch);
                      setNotice(`Applied "${ch.name}" to active timeline scene.`);
                    }}
                    className="w-full min-h-[34px] rounded-lg border border-violet-500/40 text-violet-600 dark:text-violet-300 text-xs font-semibold disabled:opacity-40"
                  >
                    Reuse in Active Scene
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Model Consistency Support Table */}
          <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3.5 space-y-1.5 text-[11px]">
            <div className="font-bold text-xs">Character Consistency Model Guidance</div>
            <p className="text-slate-600 dark:text-slate-300">
              <strong>Local Flow Keyframes:</strong> Uses uploaded character portraits as exact Start/End frames—100% faithful identity.
            </p>
            <p className="text-slate-600 dark:text-slate-300">
              <strong>Gemini Storyboard:</strong> Automatically injects character traits &amp; consistency tags into every shot&apos;s prompt.
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              <strong>Text-to-Image / Cloud Video:</strong> Text-only models (`FLUX.1-schnell`) preserve consistency best via detailed trait tokens; full reference-image conditioning requires paid-gated `Gemini Omni` / `Nano Banana 2.1`.
            </p>
          </div>
        </div>
      </div>

      {/* Saved Projects, Duplicate, Scene Library, Cloud Sync, Media & Exports */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Saved Projects + Duplication */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-violet-500" />
            <span>Saved Projects ({savedProjects.length})</span>
          </h3>
          {savedProjects.length === 0 ? (
            <p className="text-xs text-slate-500">Click Save Project above to store your timeline locally &amp; reopen anytime.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {savedProjects.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{p.title}</div>
                    <div className="text-[10px] text-slate-500">
                      {p.scenes.length} scenes · {p.aspectRatio}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onLoadProject(p);
                        setNotice(`Reopened project "${p.title}".`);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-[11px] font-semibold"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      title="Duplicate project"
                      aria-label={`Duplicate project ${p.title}`}
                      onClick={() => {
                        onDuplicateProject(p);
                        setNotice(`Duplicated project "${p.title}".`);
                      }}
                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete project ${p.title}`}
                      onClick={() => onDeleteProject(p.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Reusable Scene Library */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Layers className="w-4 h-4 text-violet-500" />
              <span>Reusable Scene Library ({savedSceneLibrary.length})</span>
            </h3>
            <button
              type="button"
              disabled={!activeScene}
              onClick={() => {
                onSaveActiveSceneToLibrary();
                setNotice(`Saved "${activeScene?.title || 'Active Scene'}" to Scene Library.`);
              }}
              className="min-h-[32px] px-2.5 rounded-lg bg-violet-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save Active Scene</span>
            </button>
          </div>
          {savedSceneLibrary.length === 0 ? (
            <p className="text-xs text-slate-500">
              Save favorite intro/outro/reel scenes here and insert them into any timeline in one tap.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {savedSceneLibrary.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{item.label}</div>
                    <div className="text-[10px] text-slate-500 truncate">
                      {item.scene.durationSec}s · {item.scene.motion} · {item.scene.backdrop}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onInsertLibraryScene(item);
                        setNotice(`Inserted "${item.label}" into Flow Timeline.`);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-violet-500/40 text-violet-600 dark:text-violet-300 text-[11px] font-semibold"
                    >
                      Insert
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete saved scene ${item.label}`}
                      onClick={() => onDeleteLibraryScene(item.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Firestore Cloud Sync, Media Library & Export History */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Optional Firestore Cloud Sync */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Cloud className="w-4 h-4 text-violet-500" />
              <span>Cloud Sync ({cloudProjects.length})</span>
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={cloudSyncBusy || !isVerifiedUser}
                onClick={onSyncProjectToCloud}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold disabled:opacity-40"
              >
                {cloudSyncBusy ? 'Syncing…' : 'Sync'}
              </button>
              <button
                type="button"
                aria-label="Refresh cloud projects"
                disabled={cloudSyncBusy || !isVerifiedUser}
                onClick={onRefreshCloudProjects}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncBusy ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {cloudError && (
            <div className="flex items-start gap-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 p-2 text-[11px] text-rose-500">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{cloudError}</span>
            </div>
          )}

          {!isVerifiedUser ? (
            <p className="text-xs text-slate-500">
              Sign in with a verified account to sync timelines, storyboards &amp; characters to Firestore cloud storage. Local storage always stays active offline.
            </p>
          ) : cloudProjects.length === 0 ? (
            <p className="text-xs text-slate-500">
              No cloud-synced creator projects yet. Click <strong>Sync</strong> to upload this project safely.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {cloudProjects.map((cp) => (
                <div
                  key={cp.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{cp.title}</div>
                    <div className="text-[10px] text-slate-500">
                      {cp.scenes.length} scenes · {cp.aspectRatio}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoadProject(cp)}
                      className="px-2 py-1 rounded-lg bg-violet-600 text-white text-[11px] font-semibold"
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete cloud project ${cp.title}`}
                      onClick={() => onDeleteCloudProject(cp.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Session Media Library */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-violet-500" />
            <span>Media Library ({mediaLibrary.length})</span>
          </h3>
          {mediaLibrary.length === 0 ? (
            <p className="text-xs text-slate-500">
              Uploaded gallery photos, video clips, TTS voices, and BGM files appear here for 1-tap reuse.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {mediaLibrary.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {m.kind === 'image' ? (
                      <img src={m.url} alt={m.name} className="w-9 h-9 rounded object-cover shrink-0" />
                    ) : m.kind === 'video' ? (
                      <Film className="w-5 h-5 text-violet-500 shrink-0" />
                    ) : (
                      <Volume2 className="w-5 h-5 text-emerald-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{m.name}</div>
                      <div className="text-[10px] uppercase text-slate-500">{m.kind}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!activeScene}
                    onClick={() => {
                      onAttachMediaToActiveScene(m);
                      setNotice(`Attached "${m.name}" to active scene.`);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-violet-500/40 text-violet-600 dark:text-violet-300 text-[11px] font-semibold shrink-0 disabled:opacity-40"
                  >
                    Use
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Export History */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <History className="w-4 h-4 text-violet-500" />
            <span>Export History ({exportHistory.length})</span>
          </h3>
          {exportHistory.length === 0 ? (
            <p className="text-xs text-slate-500">
              Completed WebM/MP4 exports are logged here with resolution, duration, and file size.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {exportHistory.map((ex) => (
                <div
                  key={ex.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-2.5 space-y-0.5"
                >
                  <div className="text-xs font-bold truncate">{ex.fileName}</div>
                  <div className="text-[10px] font-mono text-slate-500">
                    {ex.width}×{ex.height} · {ex.durationSec.toFixed(1)}s · {(ex.sizeBytes / 1024).toFixed(1)} KB
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
