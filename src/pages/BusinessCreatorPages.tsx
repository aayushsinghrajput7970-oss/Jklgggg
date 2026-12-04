import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Briefcase,
  Sparkles,
  Loader2,
  AlertCircle,
  Download,
  Save,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Network,
  GitBranch,
  Presentation,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { formatStudioFriendlyError, parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';
import type { SupportedLanguage } from '../types/aayush';

interface MindMapNode {
  label: string;
  children?: MindMapNode[];
}

function tryParseMindMap(raw: string): MindMapNode | null {
  const cleaned = raw.replace(/```json|```/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as MindMapNode;
    return parsed && typeof parsed.label === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function parseFlowchartEdges(raw: string): Array<{ from: string; to: string }> {
  const edges: Array<{ from: string; to: string }> = [];
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/([A-Za-z0-9_]+)(?:\[[^\]]+\])?\s*--+>\s*([A-Za-z0-9_]+)(?:\[[^\]]+\])?/);
    if (match) {
      edges.push({ from: match[1], to: match[2] });
    }
  }
  return edges.slice(0, 12);
}

export const BusinessToolsPage: React.FC = () => {
  const { publicProfile, canMakeFreeAiCall, trackUsage, logAppError } = useApp();

  const [tool, setTool] = useState<'business_plan' | 'marketing' | 'budget' | 'social_email' | 'support_reply' | 'daily_life'>('business_plan');
  const [language, setLanguage] = useState<SupportedLanguage>(publicProfile?.preferredLanguage || 'auto');
  const [prompt, setPrompt] = useState('');
  const [output, setOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tools: Array<{ id: typeof tool; label: string; placeholder: string }> = [
    { id: 'business_plan', label: 'Business Planner', placeholder: 'Describe your startup/product idea, target market, and pricing…' },
    { id: 'marketing', label: 'Marketing & SEO', placeholder: 'Describe your product/brand and target audience for SEO & campaign hooks…' },
    { id: 'budget', label: 'Budget Estimator', placeholder: 'List project scope, monthly revenue goal, or expense categories…' },
    { id: 'social_email', label: 'Social & Email Writer', placeholder: 'Topic, announcement, or cold outreach goal…' },
    { id: 'support_reply', label: 'Support Reply', placeholder: 'Paste customer message and desired resolution…' },
    { id: 'daily_life', label: 'Daily Life & Travel', placeholder: 'Interview role, 3-day trip plan, or recipe ingredients…' },
  ];

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Quota reached.');
      return;
    }

    setBusy(true);
    setError(null);
    const t0 = Date.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/studio-tools'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, prompt, language }),
      });
      const { data } = await parseApiJson<{ text?: string; model?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Generation failed.', resp.status, data?.code));
      }
      setOutput(data.text || '');
      await trackUsage('business_tools', data.model || 'gemini-4-hydrogen', 'success', Date.now() - t0);
    } catch (err) {
      const msg = formatStudioFriendlyError(err);
      setError(msg);
      await logAppError('business_tools', 'GEN_ERROR', msg);
    } finally {
      setBusy(false);
    }
  };

  const downloadMd = () => {
    const blob = new Blob([output], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aayush-${tool}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeSpec = tools.find((t) => t.id === tool)!;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-600/15 text-violet-500 flex items-center justify-center">
            <Briefcase className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">Business, Productivity & Daily Life Tools</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generate business plans, SEO strategies, budget estimates, outreach emails, support replies, and life checklists.
            </p>
          </div>
        </div>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
          className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
        >
          <option value="auto">Auto (EN / HI / BHO)</option>
          <option value="en">English</option>
          <option value="hi">Hindi (हिन्दी)</option>
          <option value="bho">Bhojpuri (भोजपुरी)</option>
        </select>
      </div>

      <div className="flex flex-wrap gap-2">
        {tools.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTool(t.id)}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold ${
              tool === t.id
                ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                : 'border-slate-200 dark:border-white/10 text-slate-500'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tool === 'budget' && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
          Notice: Budget & Expense breakdowns are planning estimates only — not audited financial or tax advice.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={(e) => void handleGenerate(e)}
          className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4"
        >
          <h3 className="text-sm font-bold">{activeSpec.label} Brief</h3>
          <textarea
            required
            rows={7}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={activeSpec.placeholder}
            className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
          />
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-500">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[42px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{busy ? 'Generating…' : `Generate ${activeSpec.label}`}</span>
          </button>
        </form>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Output</h3>
            {output && (
              <button
                type="button"
                onClick={downloadMd}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .MD</span>
              </button>
            )}
          </div>
          {output ? (
            <div className="max-h-[480px] overflow-y-auto pr-1">
              <MarkdownRenderer content={output} />
            </div>
          ) : (
            <div className="py-16 text-center text-xs text-slate-500">
              Enter your brief on the left to generate a structured output.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const CreatorToolsPage: React.FC = () => {
  const { user, publicProfile, canMakeFreeAiCall, trackUsage, logAppError, setAuthModalOpen } = useApp();

  const [tool, setTool] = useState<'mindmap' | 'presentation' | 'diagram' | 'story_script' | 'character'>('mindmap');
  const [language, setLanguage] = useState<SupportedLanguage>(publicProfile?.preferredLanguage || 'auto');
  const [prompt, setPrompt] = useState('');
  const [output, setOutput] = useState('');
  const [slideIdx, setSlideIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mindMap = useMemo(() => (tool === 'mindmap' && output ? tryParseMindMap(output) : null), [tool, output]);
  const slides = useMemo(() => {
    if (tool !== 'presentation' || !output) return [];
    return output
      .split(/\n---\n/g)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [tool, output]);
  const flowEdges = useMemo(() => (tool === 'diagram' && output ? parseFlowchartEdges(output) : []), [tool, output]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Quota reached.');
      return;
    }

    setBusy(true);
    setError(null);
    setSavedMsg(null);
    setSlideIdx(0);
    const t0 = Date.now();
    try {
      const resp = await fetch(apiUrl('/api/ai/studio-tools'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, prompt, language }),
      });
      const { data } = await parseApiJson<{ text?: string; model?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Generation failed.', resp.status, data?.code));
      }
      setOutput(data.text || '');
      await trackUsage('creator_tools', data.model || 'gemini-4-hydrogen', 'success', Date.now() - t0);
    } catch (err) {
      const msg = formatStudioFriendlyError(err);
      setError(msg);
      await logAppError('creator_tools', 'CREATOR_ERR', msg);
    } finally {
      setBusy(false);
    }
  };

  const saveToProjects = async () => {
    if (!output.trim()) return;
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    setSaving(true);
    try {
      const pid = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await setDoc(doc(db, 'user_projects', pid), {
        userId: user.uid,
        title: `${tool.replace('_', ' ').toUpperCase()}: ${prompt.slice(0, 50) || 'Creator Asset'}`,
        category: 'creator',
        summary: `Created in AAYUSH Creator Studio (${tool})`,
        filesJson: JSON.stringify({ [`${tool}.md`]: output }).slice(0, 32000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSavedMsg('Saved to My Projects.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'user_projects');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-600/15 text-violet-500 flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">Creator Studio — Mind Maps, Slides & Diagrams</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generate interactive SVG mind maps, presentation slide decks, flowcharts, scripts, and character sheets.
            </p>
          </div>
        </div>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
          className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
        >
          <option value="auto">Auto (EN / HI / BHO)</option>
          <option value="en">English</option>
          <option value="hi">Hindi (हिन्दी)</option>
          <option value="bho">Bhojpuri (भोजपुरी)</option>
        </select>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'mindmap' as const, label: 'Mind Map', icon: Network },
          { id: 'presentation' as const, label: 'Slide Deck', icon: Presentation },
          { id: 'diagram' as const, label: 'Flowchart / Diagram', icon: GitBranch },
          { id: 'story_script' as const, label: 'Story & Script', icon: Sparkles },
          { id: 'character' as const, label: 'Character Creator', icon: Sparkles },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTool(item.id)}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                tool === item.id
                  ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-500'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={(e) => void handleGenerate(e)}
          className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4"
        >
          <h3 className="text-sm font-bold">Creator Prompt</h3>
          <textarea
            required
            rows={6}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe your topic, startup pitch deck, system flowchart, or character concept…"
            className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
          />
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-500">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[42px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{busy ? 'Creating…' : 'Generate'}</span>
          </button>
        </form>

        <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Visual Preview & Output</h3>
            {output && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveToProjects()}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving…' : 'Save Project'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([output], { type: 'text/markdown;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `aayush-${tool}.md`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="h-8 px-3 rounded-lg bg-violet-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export .MD</span>
                </button>
              </div>
            )}
          </div>

          {savedMsg && (
            <div className="flex items-center gap-1.5 text-xs text-emerald-500">
              <CheckCircle2 className="w-4 h-4" />
              <span>{savedMsg}</span>
            </div>
          )}

          {!output ? (
            <div className="py-16 text-center text-xs text-slate-500">
              Generate a Mind Map, Slide Deck, Flowchart, Story Script, or Character Profile.
            </div>
          ) : tool === 'mindmap' && mindMap ? (
            <svg viewBox="0 0 760 400" className="w-full h-[360px] rounded-xl bg-slate-50 dark:bg-[#141122] border border-slate-200 dark:border-white/10">
              <rect x="20" y="176" width="160" height="48" rx="12" fill="#7c3aed" />
              <text x="100" y="204" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="bold">
                {mindMap.label.slice(0, 22)}
              </text>
              {(mindMap.children || []).slice(0, 5).map((branch, bi, arr) => {
                const by = 45 + (bi * 310) / Math.max(1, arr.length - 1 || 1);
                return (
                  <g key={bi}>
                    <path d={`M 180 200 C 230 200, 230 ${by}, 280 ${by}`} fill="none" stroke="#8b5cf6" strokeWidth="2" />
                    <rect x="280" y={by - 18} width="170" height="36" rx="10" fill="#1e1b4b" stroke="#6366f1" />
                    <text x="365" y={by + 4} textAnchor="middle" fill="#e0e7ff" fontSize="11" fontWeight="600">
                      {branch.label.slice(0, 22)}
                    </text>
                    {(branch.children || []).slice(0, 3).map((leaf, li) => {
                      const ly = by - 22 + li * 22;
                      return (
                        <g key={li}>
                          <line x1="450" y1={by} x2="500" y2={ly} stroke="#a78bfa" strokeWidth="1.5" />
                          <rect x="500" y={ly - 9} width="235" height="18" rx="6" fill="#0f172a" stroke="#475569" />
                          <text x="510" y={ly + 4} fill="#cbd5e1" fontSize="10">
                            {leaf.label.slice(0, 34)}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                );
              })}
            </svg>
          ) : tool === 'presentation' && slides.length > 0 ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-violet-500/30 bg-slate-50 dark:bg-[#141122] p-6 min-h-[260px] flex flex-col justify-between">
                <MarkdownRenderer content={slides[Math.min(slideIdx, slides.length - 1)]} />
              </div>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={slideIdx === 0}
                  onClick={() => setSlideIdx((p) => Math.max(0, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Prev Slide</span>
                </button>
                <span className="font-mono tabular-nums">
                  Slide {Math.min(slideIdx + 1, slides.length)} / {slides.length}
                </span>
                <button
                  type="button"
                  disabled={slideIdx >= slides.length - 1}
                  onClick={() => setSlideIdx((p) => Math.min(slides.length - 1, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <span>Next Slide</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {tool === 'diagram' && flowEdges.length > 0 && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#141122] border border-slate-200 dark:border-white/10 flex flex-wrap items-center gap-2 text-xs">
                  {flowEdges.map((edge, i) => (
                    <div key={i} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-violet-600/10 border border-violet-500/20 font-mono">
                      <span>{edge.from}</span>
                      <span className="text-violet-500">→</span>
                      <span>{edge.to}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="max-h-[420px] overflow-y-auto pr-1">
                <MarkdownRenderer content={output} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
