import React, { useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { Brain, Plus, Trash2, Shield, Lock, ToggleLeft, ToggleRight, AlertCircle } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import type { UserMemoryItem } from '../types/aayush';

export const MemoryPage: React.FC = () => {
  const { user, privateProfile, memories, updateUserSettings, setAuthModalOpen } = useApp();

  const [label, setLabel] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<UserMemoryItem['category']>('preference');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const memoryEnabled = privateProfile?.memoryEnabled ?? true;

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    if (!label.trim() || !content.trim()) {
      setError('Provide both a memory label and fact/preference.');
      return;
    }

    setBusy(true);
    setError(null);
    const id = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, 'user_memories', id), {
        userId: user.uid,
        label: label.trim().slice(0, 80),
        content: content.trim().slice(0, 500),
        category,
        enabled: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setLabel('');
      setContent('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save memory.');
      handleFirestoreError(err, OperationType.CREATE, `user_memories/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const toggleItem = async (item: UserMemoryItem) => {
    try {
      await updateDoc(doc(db, 'user_memories', item.id), {
        enabled: !item.enabled,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `user_memories/${item.id}`);
    }
  };

  const deleteItem = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'user_memories', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `user_memories/${id}`);
    }
  };

  const clearAllMemory = async () => {
    if (memories.length === 0) return;
    setBusy(true);
    try {
      const batch = writeBatch(db);
      memories.forEach((m) => batch.delete(doc(db, 'user_memories', m.id)));
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'user_memories');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2">
            <Brain className="w-5 h-5 text-violet-500" />
            <h2 className="text-lg font-bold">User-Controlled Chat Memory</h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Save personal preferences, language habits, or project goals so AAYUSH AI stays helpful across conversations. You can pause, edit, or wipe memory anytime.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {user && user.emailVerified && (
            <button
              type="button"
              onClick={() => void updateUserSettings({ memoryEnabled: !memoryEnabled })}
              className={`min-h-[42px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                memoryEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
              }`}
            >
              {memoryEnabled ? <ToggleRight className="w-5 h-5" /> : <ToggleLeft className="w-5 h-5" />}
              <span>{memoryEnabled ? 'Memory Active' : 'Memory Paused'}</span>
            </button>
          )}
          {memories.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void clearAllMemory()}
              className="min-h-[42px] px-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All</span>
            </button>
          )}
        </div>
      </div>

      {(!user || !user.emailVerified) ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-amber-800 dark:text-amber-200">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Sign in with a verified account to manage persistent Chat Memory.</span>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold"
          >
            Sign In
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={(e) => void handleAddMemory(e)}
            className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4 h-fit"
          >
            <h3 className="text-base font-bold">Add Memory Entry</h3>

            <label className="block">
              <span className="text-xs font-medium text-slate-500">Label</span>
              <input
                type="text"
                maxLength={80}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Coding Stack, Exam Goal, Tone"
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-500">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as UserMemoryItem['category'])}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              >
                <option value="preference">Preference</option>
                <option value="goal">Learning / Work Goal</option>
                <option value="context">Project Context</option>
                <option value="language">Language Style</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-500">Memory Detail</span>
              <textarea
                maxLength={500}
                rows={3}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="e.g. Prefer TypeScript examples and concise Hindi explanations when asked."
                className="mt-1 w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            </label>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[42px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Save Memory</span>
            </button>

            <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              <Shield className="w-3.5 h-3.5 shrink-0 mt-0.5 text-violet-500" />
              <span>Private to your verified UID via strict Firestore security rules. Never shared across users.</span>
            </div>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {memories.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-8 text-center text-sm text-slate-500">
                No memories saved yet. Add preferences or context on the left to personalize your AI responses.
              </div>
            ) : (
              memories.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 flex items-start justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">{m.label}</span>
                      <span className="text-[11px] font-medium text-violet-600 dark:text-violet-400 capitalize">
                        · {m.category}
                      </span>
                    </div>
                    <p className={`text-xs sm:text-sm ${m.enabled ? 'text-slate-600 dark:text-slate-300' : 'text-slate-400 line-through'}`}>
                      {m.content}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void toggleItem(m)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium"
                    >
                      {m.enabled ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteItem(m.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-500"
                      aria-label={`Delete memory ${m.label}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
