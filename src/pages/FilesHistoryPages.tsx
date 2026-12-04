import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  FolderOpen,
  History,
  Search,
  Trash2,
  Download,
  ExternalLink,
  MessageSquare,
  Mic,
  Video,
  Lock,
  FileText,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import type { ConversationRecord, UserFileRecord } from '../types/aayush';

export const FilesPage: React.FC = () => {
  const { user, setAuthModalOpen } = useApp();
  const [files, setFiles] = useState<UserFileRecord[]>([]);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<UserFileRecord | null>(null);

  useEffect(() => {
    if (!user || !user.emailVerified) {
      setFiles([]);
      return;
    }
    const q = query(collection(db, 'user_files'), where('userId', '==', user.uid), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserFileRecord, 'id'>) }));
        rows.sort((a, b) => {
          const at = (a.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          const bt = (b.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          return bt - at;
        });
        setFiles(rows);
        if (selected && !rows.find((r) => r.id === selected.id)) {
          setSelected(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'user_files')
    );
    return () => unsub();
  }, [user]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) =>
        f.fileName.toLowerCase().includes(q) ||
        f.toolSource.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q)
    );
  }, [files, filter]);

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'user_files', id));
      if (selected?.id === id) setSelected(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `user_files/${id}`);
    }
  };

  const handleDownload = (file: UserFileRecord) => {
    const content = `# ${file.fileName}\nSource: ${file.toolSource}\n\n${file.summary}${
      file.contentPreview ? `\n\n---\n${file.contentPreview}` : ''
    }`;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${file.fileName.replace(/[^a-z0-9._-]+/gi, '_')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!user || !user.emailVerified) {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-sm text-amber-800 dark:text-amber-200">
          <Lock className="w-5 h-5 shrink-0" />
          <span>Sign in with a verified account to access your saved documents, reports, and studio exports.</span>
        </div>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">My Files & Saved Outputs</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Documents, research reports, image analyses, and generated summaries saved from AAYUSH AI Studios.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search saved files…"
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-8 text-center text-sm text-slate-500">
              <FolderOpen className="w-8 h-8 mx-auto mb-2 text-violet-500 opacity-75" />
              No saved files found.
            </div>
          ) : (
            filtered.map((f) => (
              <div
                key={f.id}
                onClick={() => setSelected(f)}
                className={`cursor-pointer rounded-2xl border p-4 transition-colors ${
                  selected?.id === f.id
                    ? 'border-violet-500 bg-violet-600/10'
                    : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] hover:border-violet-500/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 text-violet-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{f.fileName}</div>
                      <div className="text-[11px] text-slate-500">
                        {f.toolSource} · {f.fileType.toUpperCase()}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(f.id);
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    aria-label={`Delete ${f.fileName}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 min-h-[380px]">
          {selected ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-white/10">
                <div>
                  <h3 className="text-base font-bold">{selected.fileName}</h3>
                  <span className="text-xs text-slate-500">{selected.toolSource}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownload(selected)}
                  className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .MD</span>
                </button>
              </div>
              <MarkdownRenderer content={selected.summary} />
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-slate-500">
              Select a saved file to inspect and download it.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const HistoryPage: React.FC = () => {
  const { user, setActiveConversationId, navigate, setAuthModalOpen } = useApp();
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'all' | 'chat' | 'voice' | 'video'>('all');

  useEffect(() => {
    if (!user || !user.emailVerified) {
      setConversations([]);
      return;
    }
    const q = query(collection(db, 'conversations'), where('userId', '==', user.uid), limit(80));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ConversationRecord, 'id'>) }));
        rows.sort((a, b) => {
          const at = (a.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          const bt = (b.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          return bt - at;
        });
        setConversations(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );
    return () => unsub();
  }, [user]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (channelFilter !== 'all' && c.channel !== channelFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.lastMessagePreview || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, search, channelFilter]);

  const handleDeleteConversation = async (convId: string) => {
    try {
      const msgSnap = await getDocs(collection(db, 'conversations', convId, 'messages'));
      if (!msgSnap.empty) {
        const batch = writeBatch(db);
        msgSnap.docs.forEach((m) => batch.delete(m.ref));
        await batch.commit();
      }
      await deleteDoc(doc(db, 'conversations', convId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `conversations/${convId}`);
    }
  };

  const handleOpen = (c: ConversationRecord) => {
    setActiveConversationId(c.id);
    if (c.channel === 'voice') navigate('voice');
    else if (c.channel === 'video') navigate('video-call');
    else navigate('chat');
  };

  if (!user || !user.emailVerified) {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-sm text-amber-800 dark:text-amber-200">
          <Lock className="w-5 h-5 shrink-0" />
          <span>Sign in with a verified account to view and search your Chat, Voice, and Video Call history.</span>
        </div>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">My Conversation History</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Search, resume, or permanently delete saved chats, voice transcripts, and video call sessions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
            {(['all', 'chat', 'voice', 'video'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                  channelFilter === ch
                    ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search history…"
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-sm"
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-10 text-center text-sm text-slate-500">
          <History className="w-8 h-8 mx-auto mb-2 text-violet-500 opacity-75" />
          No matching conversations found.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((c) => {
            const Icon = c.channel === 'voice' ? Mic : c.channel === 'video' ? Video : MessageSquare;
            return (
              <div
                key={c.id}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-violet-600/15 text-violet-600 dark:text-violet-300 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold truncate">{c.title}</h3>
                      <div className="text-[11px] text-slate-500">
                        {c.channel.toUpperCase()} · {c.model} · <span className="tabular-nums">{c.messageCount}</span> msgs
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteConversation(c.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    aria-label={`Delete conversation ${c.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {c.lastMessagePreview && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                    {c.lastMessagePreview}
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleOpen(c)}
                    className="h-8 px-3 rounded-lg bg-violet-600/15 text-violet-700 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>Open Session</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
