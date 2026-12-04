import React, { useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Bot,
  Plus,
  Edit3,
  Trash2,
  MessageSquare,
  Save,
  X,
  AlertCircle,
  Lock,
  Share2,
  Play,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import type { CustomAssistant, SupportedLanguage, SupportedTextModel } from '../types/aayush';

const AVAILABLE_AGENT_TOOLS = [
  'Web Research',
  'Code Generation',
  'Memory Access',
  'Workflow Drafts',
] as const;

function parseAgentTools(instructions: string): string[] {
  const match = instructions.match(/\[Agent Tools:\s*([^\]]+)\]/i);
  if (!match) return [];
  return match[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function stripAgentToolsTag(instructions: string): string {
  return instructions.replace(/\n?\[Agent Tools:\s*[^\]]+\]/gi, '').trim();
}

export const AssistantsPage: React.FC = () => {
  const {
    user,
    publicProfile,
    assistants,
    setSelectedAssistantId,
    setActiveConversationId,
    navigate,
    setAuthModalOpen,
    pushNotification,
  } = useApp();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [selectedTools, setSelectedTools] = useState<string[]>(['Web Research', 'Memory Access']);
  const [model, setModel] = useState<SupportedTextModel>('gemini-4-hydrogen');
  const [language, setLanguage] = useState<SupportedLanguage>('auto');
  const [accentColor, setAccentColor] = useState<CustomAssistant['accentColor']>('violet');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmRunAgent, setConfirmRunAgent] = useState<CustomAssistant | null>(null);

  const openCreate = () => {
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    setEditingId(null);
    setName('');
    setDescription('');
    setInstructions('');
    setSelectedTools(['Web Research', 'Memory Access']);
    setModel('gemini-4-hydrogen');
    setLanguage('auto');
    setAccentColor('violet');
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (a: CustomAssistant) => {
    setEditingId(a.id);
    setName(a.name);
    setDescription(a.description || '');
    setInstructions(stripAgentToolsTag(a.instructions));
    const parsedTools = parseAgentTools(a.instructions);
    setSelectedTools(parsedTools.length > 0 ? parsedTools : ['Web Research']);
    setModel(a.model);
    setLanguage(a.language);
    setAccentColor(a.accentColor || 'violet');
    setError(null);
    setFormOpen(true);
  };

  const toggleTool = (tool: string) => {
    setSelectedTools((prev) =>
      prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    if (!name.trim() || !instructions.trim()) {
      setError('Agent name and system instructions are required.');
      return;
    }

    const toolsSuffix =
      selectedTools.length > 0 ? `\n[Agent Tools: ${selectedTools.join(', ')}]` : '';
    const finalInstructions = `${stripAgentToolsTag(instructions)}${toolsSuffix}`.slice(0, 2000);

    setBusy(true);
    setError(null);
    try {
      if (editingId) {
        await updateDoc(doc(db, 'custom_assistants', editingId), {
          name: name.trim().slice(0, 60),
          description: description.trim().slice(0, 240),
          instructions: finalInstructions,
          model,
          language,
          accentColor,
          updatedAt: serverTimestamp(),
        });
      } else {
        const id = `asst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await setDoc(doc(db, 'custom_assistants', id), {
          userId: user.uid,
          name: name.trim().slice(0, 60),
          description: description.trim().slice(0, 240),
          instructions: finalInstructions,
          model,
          language,
          accentColor,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setFormOpen(false);
      setNotice('AI Agent saved to your workspace.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save agent.';
      setError(msg);
      handleFirestoreError(err, editingId ? OperationType.UPDATE : OperationType.CREATE, 'custom_assistants');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'custom_assistants', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `custom_assistants/${id}`);
    }
  };

  const handleLaunchChat = (assistantId: string) => {
    setSelectedAssistantId(assistantId);
    setActiveConversationId(null);
    setConfirmRunAgent(null);
    navigate('chat');
  };

  const handlePublishToCommunity = async (a: CustomAssistant) => {
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const postId = `post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await setDoc(doc(db, 'community_posts', postId), {
        authorId: user.uid,
        authorName: (publicProfile?.displayName || user.displayName || 'AAYUSH Member').slice(0, 80),
        title: a.name.slice(0, 120),
        category: 'agent',
        description: (a.description || `Custom AI Agent (${a.model}) shared from AAYUSH AI Agents Studio.`).slice(0, 500),
        payload: a.instructions.slice(0, 6000),
        status: 'published',
        likesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await pushNotification({
        title: 'Agent Published to Community',
        body: `"${a.name}" is now live in the AAYUSH AI Community Hub.`,
        category: 'community',
        actionRoute: 'community',
      });
      setNotice(`Published "${a.name}" to the Community Hub.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish agent.');
      handleFirestoreError(err, OperationType.CREATE, 'community_posts');
    } finally {
      setBusy(false);
    }
  };

  const accentMap: Record<CustomAssistant['accentColor'], string> = {
    violet: 'bg-violet-600/15 text-violet-600 dark:text-violet-300',
    indigo: 'bg-indigo-600/15 text-indigo-600 dark:text-indigo-300',
    fuchsia: 'bg-fuchsia-600/15 text-fuchsia-600 dark:text-fuchsia-300',
    slate: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">AI Agents & Custom Assistants</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Build goal-driven AI agents with tool permissions, custom instructions, safety confirmation, and community sharing.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          <span>New AI Agent</span>
        </button>
      </div>

      {(!user || !user.emailVerified) && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-amber-800 dark:text-amber-200">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Sign in with a verified account to save, sync, and publish custom AI agents.</span>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold"
          >
            Sign In
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="rounded-2xl border border-violet-500/30 bg-white dark:bg-[#0E0C16] p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">{editingId ? 'Edit AI Agent' : 'Create AI Agent'}</h3>
            <button type="button" onClick={() => setFormOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-500">Agent Name</span>
              <input
                type="text"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. UPSC Mentor, Python Architect, Bhojpuri Writer"
                className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-500">Short Goal / Description</span>
              <input
                type="text"
                maxLength={240}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Helps structure tasks, research topics, or write code…"
                className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            </label>
          </div>

          <div>
            <span className="text-xs font-medium text-slate-500">Permitted Agent Capabilities</span>
            <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
              {AVAILABLE_AGENT_TOOLS.map((tool) => {
                const active = selectedTools.includes(tool);
                return (
                  <button
                    key={tool}
                    type="button"
                    onClick={() => toggleTool(tool)}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold text-left transition-colors ${
                      active
                        ? 'border-violet-500 bg-violet-600/15 text-violet-700 dark:text-violet-300'
                        : 'border-slate-200 dark:border-white/10 text-slate-500'
                    }`}
                  >
                    {active ? '✓ ' : '+ '}
                    {tool}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-slate-500">System Instructions & Guardrails</span>
            <textarea
              required
              maxLength={1900}
              rows={4}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Define tone, expertise, workflow steps, and constraints…"
              className="mt-1 w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-500">Supported Free-First Model</span>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value as SupportedTextModel)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              >
                <option value="gemini-4-hydrogen">Gemini 4 Hydrogen</option>
                <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-500">Default Language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              >
                <option value="auto">Auto Detect</option>
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="bho">Bhojpuri (भोजपुरी)</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-500">Accent Theme</span>
              <select
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value as CustomAssistant['accentColor'])}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              >
                <option value="violet">Violet</option>
                <option value="indigo">Indigo</option>
                <option value="fuchsia">Fuchsia</option>
                <option value="slate">Slate</option>
              </select>
            </label>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{busy ? 'Saving…' : 'Save Agent'}</span>
            </button>
          </div>
        </form>
      )}

      {assistants.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-10 text-center space-y-3">
          <Bot className="w-9 h-9 mx-auto text-violet-500 opacity-80" />
          <h3 className="text-base font-bold">No Custom AI Agents Yet</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Build tailored AI agents for coding reviews, exam preparation, business writing, or regional Hindi/Bhojpuri tutoring.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {assistants.map((a) => {
            const tools = parseAgentTools(a.instructions);
            return (
              <div
                key={a.id}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${accentMap[a.accentColor || 'violet']}`}>
                      <Bot className="w-5 h-5" />
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePublishToCommunity(a)}
                        title="Publish to Community Hub"
                        className="p-2 rounded-lg text-slate-500 hover:text-violet-500"
                        aria-label={`Publish ${a.name}`}
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(a)}
                        className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
                        aria-label={`Edit ${a.name}`}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(a.id)}
                        className="p-2 rounded-lg text-slate-500 hover:text-rose-500"
                        aria-label={`Delete ${a.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <h3 className="text-base font-bold">{a.name}</h3>
                  {a.description && <p className="text-xs text-slate-500 dark:text-slate-400">{a.description}</p>}
                  {tools.length > 0 && (
                    <div className="text-[11px] font-medium text-violet-600 dark:text-violet-300">
                      Tools: {tools.join(' · ')}
                    </div>
                  )}
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3 bg-slate-50 dark:bg-white/[0.03] p-2.5 rounded-xl border border-slate-200/70 dark:border-white/5">
                    {stripAgentToolsTag(a.instructions)}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-white/10">
                  <span className="text-[11px] font-mono text-slate-500">{a.model}</span>
                  <button
                    type="button"
                    onClick={() => setConfirmRunAgent(a)}
                    className="h-9 px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Launch Agent</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {confirmRunAgent && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#110E1C] p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-500">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Confirm Agent Activation
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              You are about to start a live chat session with <strong>{confirmRunAgent.name}</strong> ({confirmRunAgent.model}).
              {parseAgentTools(confirmRunAgent.instructions).length > 0 &&
                ` Permitted capabilities: ${parseAgentTools(confirmRunAgent.instructions).join(', ')}.`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRunAgent(null)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleLaunchChat(confirmRunAgent.id)}
                className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Confirm & Open Chat</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
