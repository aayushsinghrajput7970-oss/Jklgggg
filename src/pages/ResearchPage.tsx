import React, { useState } from 'react';
import { Globe, Search, ExternalLink, Download, Loader2, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { formatStudioFriendlyError, parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';
import type { SupportedLanguage } from '../types/aayush';

type ResearchMode = 'research' | 'fact_check' | 'url_analysis' | 'report' | 'compare' | 'summary';

export const ResearchPage: React.FC = () => {
  const { canMakeFreeAiCall, trackUsage, logAppError } = useApp();

  const [mode, setMode] = useState<ResearchMode>('research');
  const [query, setQuery] = useState('');
  const [urlsText, setUrlsText] = useState('');
  const [language, setLanguage] = useState<SupportedLanguage>('auto');
  const [resultText, setResultText] = useState('');
  const [sources, setSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const executeResearch = async () => {
    const urls = urlsText
      .split(/\s+/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u))
      .slice(0, 5);

    if (!query.trim() && urls.length === 0) {
      setError('Enter a research topic or at least one https:// URL.');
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
      const apiMode = mode === 'summary' ? 'url_analysis' : mode;
      const effectiveQuery =
        mode === 'summary'
          ? `Provide a clear executive article summary with key takeaways: ${query}`.trim()
          : query;

      const resp = await fetch(apiUrl('/api/ai/research'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: effectiveQuery, mode: apiMode, urls, language }),
      });
      const { data } = await parseApiJson<{
        text?: string;
        sources?: Array<{ title: string; uri: string }>;
        error?: string;
        code?: string;
      }>(resp);
      if (!resp.ok || !data) {
        throw new Error(
          formatStudioFriendlyError(data?.error || 'Research request failed.', resp.status, data?.code)
        );
      }
      setResultText(data.text || '');
      setSources(data.sources || []);
      await trackUsage('research', 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      const msg = formatStudioFriendlyError(err);
      setError(msg);
      await trackUsage('research', 'gemini-4-hydrogen', 'error', performance.now() - t0);
      await logAppError('research', 'RESEARCH_ERROR', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleRunResearch = (e: React.FormEvent) => {
    e.preventDefault();
    void executeResearch();
  };

  const downloadReport = () => {
    const sourceSection =
      sources.length > 0
        ? `\n\n## Verified Sources\n${sources.map((s) => `- [${s.title}](${s.uri})`).join('\n')}`
        : '';
    const blob = new Blob([`${resultText}${sourceSection}`], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aayush-ai-research-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleRunResearch}
        className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4 h-fit"
      >
        <div className="flex items-center gap-2">
          <Globe className="w-5 h-5 text-violet-500" />
          <h2 className="text-base font-bold">Web Research, Compare & Fact Checking</h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {[
            { id: 'research' as const, label: 'Web Research' },
            { id: 'fact_check' as const, label: 'Fact Check' },
            { id: 'compare' as const, label: 'Compare' },
            { id: 'summary' as const, label: 'Article Summary' },
            { id: 'url_analysis' as const, label: 'Website Analysis' },
            { id: 'report' as const, label: 'Create Report' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`py-2 px-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                mode === m.id
                  ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                  : 'border-slate-200 dark:border-white/10'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <textarea
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          rows={4}
          placeholder={
            mode === 'fact_check'
              ? 'Paste a claim to verify with live web sources…'
              : mode === 'compare'
              ? 'Compare two or more items (e.g., React vs SvelteKit vs Next.js in 2026)…'
              : mode === 'summary'
              ? 'Paste an article URL below or topic to summarize cleanly…'
              : mode === 'url_analysis'
              ? 'What would you like to extract from the URL(s) below?'
              : 'Enter your research question or report topic…'
          }
          className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
        />

        <label className="block">
          <span className="text-xs text-slate-500">Website URLs (optional, space or newline separated)</span>
          <textarea
            value={urlsText}
            onChange={(e) => setUrlsText(e.target.value)}
            rows={2}
            placeholder="https://example.com/article"
            className="mt-1 w-full p-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-mono"
          />
        </label>

        <label className="block">
          <span className="text-xs text-slate-500">Output Language</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
            className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
          >
            <option value="auto">Auto</option>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="bho">Bhojpuri</option>
          </select>
        </label>

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void executeResearch()}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          <span>{busy ? 'Searching Web…' : 'Run Grounded Research'}</span>
        </button>
      </form>

      <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-5 min-h-[460px]">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
          <h3 className="text-base font-bold">Research Findings</h3>
          {resultText && (
            <button
              type="button"
              onClick={downloadReport}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Markdown Report</span>
            </button>
          )}
        </div>

        {resultText ? (
          <MarkdownRenderer content={resultText} />
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Grounded summaries, side-by-side comparisons, fact-checks, and cited source links from Google Search & URL Context will appear here.
          </p>
        )}

        {sources.length > 0 && (
          <div className="pt-4 border-t border-slate-200 dark:border-white/10">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Source Citations ({sources.length})
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {sources.map((src, i) => (
                <a
                  key={i}
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-violet-500/40 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="truncate font-medium">{src.title}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 text-violet-500" />
                </a>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
