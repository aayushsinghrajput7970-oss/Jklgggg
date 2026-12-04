import React, { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import { collection, deleteDoc, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Layers, Search, Trash2, Download, ExternalLink, Lock, FileCode2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import type { UserProjectRecord } from '../types/aayush';

export const ProjectsPage: React.FC = () => {
  const { user, setActiveProjectId, navigate, setAuthModalOpen } = useApp();

  const [projects, setProjects] = useState<UserProjectRecord[]>([]);
  const [category, setCategory] = useState<'all' | UserProjectRecord['category']>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!user) {
      setProjects([]);
      return;
    }
    const q = query(collection(db, 'user_projects'), where('userId', '==', user.uid), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserProjectRecord, 'id'>) }));
        list.sort((a, b) => {
          const at = (a.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          const bt = (b.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          return bt - at;
        });
        setProjects(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'user_projects')
    );
    return () => unsub();
  }, [user]);

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return p.title.toLowerCase().includes(q) || p.summary.toLowerCase().includes(q);
      }
      return true;
    });
  }, [projects, category, search]);

  const exportZip = async (proj: UserProjectRecord) => {
    const zip = new JSZip();
    try {
      const parsed = JSON.parse(proj.filesJson) as Record<string, unknown>;
      const fileMap =
        parsed.files && typeof parsed.files === 'object'
          ? (parsed.files as Record<string, unknown>)
          : parsed;
      Object.entries(fileMap).forEach(([fname, content]) => {
        if (typeof content === 'string') {
          zip.file(fname, content);
        }
      });
      if (typeof parsed.markdown === 'string' && parsed.markdown.trim()) {
        zip.file('notes.md', parsed.markdown);
      }
    } catch {
      zip.file('project.txt', proj.filesJson);
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proj.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (id: string) => {
    await deleteDoc(doc(db, 'user_projects', id)).catch(() => {});
  };

  if (!user || !user.emailVerified) {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-8 text-center space-y-3">
        <Lock className="w-9 h-9 mx-auto text-amber-500" />
        <h2 className="text-lg font-bold">Sign In to Access Saved Projects</h2>
        <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
          Save web apps, 2D games, 3D scenes, app blueprints, and creator assets directly from Coding Studio and Creator Studio.
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="min-h-[40px] px-5 rounded-xl bg-violet-600 text-white text-xs font-semibold"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-600/15 text-violet-500 flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">My Projects Gallery</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reopen saved Coding Studio apps, games, 3D scenes, blueprints, or export ZIP bundles.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('coding-studio')}
          className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
        >
          Open Coding Studio
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'web', 'game', 'app-plan', 'creator', '3d'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase border ${
                category === c
                  ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-500'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="relative min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects…"
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-xs"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-10 text-center space-y-2">
          <FileCode2 className="w-8 h-8 mx-auto text-violet-500 opacity-75" />
          <h3 className="text-sm font-bold">No Saved Projects Yet</h3>
          <p className="text-xs text-slate-500">Build something in Coding Studio or Creator Studio and click Save Project.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((proj) => (
            <div
              key={proj.id}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase text-violet-500">{proj.category}</span>
                  <button
                    type="button"
                    onClick={() => void handleDelete(proj.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    aria-label={`Delete ${proj.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <h3 className="text-base font-bold">{proj.title}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{proj.summary}</p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => void exportZip(proj)}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>ZIP</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveProjectId(proj.id);
                    navigate(proj.category === 'creator' ? 'creator-tools' : 'coding-studio');
                  }}
                  className="h-9 px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Studio</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
