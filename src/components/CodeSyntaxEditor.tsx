import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Check,
  Download,
  RotateCcw,
  Trash2,
  Maximize2,
  Minimize2,
  FileCode2,
} from 'lucide-react';
import type { EditorFileKey, WorkspaceFiles } from './codingTemplates';

interface CodeSyntaxEditorProps {
  files: WorkspaceFiles;
  activeFile: EditorFileKey;
  onSelectFile: (file: EditorFileKey) => void;
  onChangeFile: (file: EditorFileKey, next: string) => void;
  onDownloadFile: (file: EditorFileKey) => void;
  onResetToTemplate: () => void;
  onClearActiveFile: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  guideLang: 'en' | 'hi';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function highlightCode(code: string, file: EditorFileKey): string {
  const safe = escapeHtml(code);
  if (!safe) return ' ';

  if (file === 'index.html') {
    const tokenRegex =
      /(&lt;!--[\s\S]*?--&gt;|&lt;\/?[a-zA-Z0-9-]+|\/?&gt;|\s[a-zA-Z-:]+(?==)|&quot;[^&]*?&quot;|"[^"]*"|'[^']*')/g;
    return safe.replace(tokenRegex, (match) => {
      if (match.startsWith('&lt;!--')) return `<span class="text-slate-500 italic">${match}</span>`;
      if (match.startsWith('&lt;') || match.endsWith('&gt;')) {
        return `<span class="text-fuchsia-400 font-semibold">${match}</span>`;
      }
      if (match.startsWith('"') || match.startsWith("'") || match.startsWith('&quot;')) {
        return `<span class="text-emerald-300">${match}</span>`;
      }
      return `<span class="text-amber-300">${match}</span>`;
    });
  }

  if (file === 'styles.css') {
    const cssRegex =
      /(\/\*[\s\S]*?\*\/|@[a-zA-Z-]+|#[0-9a-fA-F]{3,8}\b|"[^"]*"|'[^']*'|\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|s|ms|deg|fr)?\b|[a-zA-Z-]+(?=\s*:))/g;
    return safe.replace(cssRegex, (match) => {
      if (match.startsWith('/*')) return `<span class="text-slate-500 italic">${match}</span>`;
      if (match.startsWith('@')) return `<span class="text-fuchsia-400 font-semibold">${match}</span>`;
      if (match.startsWith('#')) return `<span class="text-amber-300">${match}</span>`;
      if (match.startsWith('"') || match.startsWith("'")) return `<span class="text-emerald-300">${match}</span>`;
      if (/^\d/.test(match)) return `<span class="text-cyan-300">${match}</span>`;
      return `<span class="text-violet-300">${match}</span>`;
    });
  }

  if (file === 'main.py') {
    const pyRegex =
      /(#.*$|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|\b(?:def|class|return|import|from|as|if|elif|else|for|while|break|continue|in|is|not|and|or|try|except|finally|raise|with|yield|lambda|async|await|pass|None|True|False)\b|\b(?:print|len|range|int|float|str|list|dict|set|round|sum|min|max|mean|enumerate|zip|isinstance)\b|\b\d+(?:\.\d+)?\b)/gm;
    return safe.replace(pyRegex, (match) => {
      if (match.startsWith('#')) return `<span class="text-slate-500 italic">${match}</span>`;
      if (match.startsWith('"') || match.startsWith("'")) return `<span class="text-emerald-300">${match}</span>`;
      if (/^(print|len|range|int|float|str|list|dict|set|round|sum|min|max|mean|enumerate|zip|isinstance)$/.test(match)) {
        return `<span class="text-cyan-300">${match}</span>`;
      }
      if (/^\d/.test(match)) return `<span class="text-amber-300">${match}</span>`;
      return `<span class="text-violet-400 font-semibold">${match}</span>`;
    });
  }

  // JavaScript
  const jsRegex =
    /(\/\/.*$|\/\*[\s\S]*?\*\/|`(?:\\.|[^`])*`|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|\b(?:const|let|var|function|return|if|else|for|while|switch|case|break|continue|new|class|extends|import|export|default|async|await|try|catch|throw|typeof|null|undefined|true|false)\b|\b(?:document|window|console|Math|requestAnimationFrame|Array|Object|JSON)\b|\b\d+(?:\.\d+)?\b)/gm;
  return safe.replace(jsRegex, (match) => {
    if (match.startsWith('//') || match.startsWith('/*')) {
      return `<span class="text-slate-500 italic">${match}</span>`;
    }
    if (match.startsWith('`') || match.startsWith('"') || match.startsWith("'")) {
      return `<span class="text-emerald-300">${match}</span>`;
    }
    if (/^(document|window|console|Math|requestAnimationFrame|Array|Object|JSON)$/.test(match)) {
      return `<span class="text-cyan-300">${match}</span>`;
    }
    if (/^\d/.test(match)) return `<span class="text-amber-300">${match}</span>`;
    return `<span class="text-violet-400 font-semibold">${match}</span>`;
  });
}

const FILE_META: Record<EditorFileKey, { label: string; langTag: string }> = {
  'index.html': { label: 'index.html', langTag: 'HTML5' },
  'styles.css': { label: 'styles.css', langTag: 'CSS3' },
  'app.js': { label: 'app.js', langTag: 'JS' },
  'main.py': { label: 'main.py', langTag: 'Python 3' },
};

export const CodeSyntaxEditor: React.FC<CodeSyntaxEditorProps> = ({
  files,
  activeFile,
  onSelectFile,
  onChangeFile,
  onDownloadFile,
  onResetToTemplate,
  onClearActiveFile,
  isFullscreen,
  onToggleFullscreen,
  guideLang,
}) => {
  const [copied, setCopied] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const code = files[activeFile] ?? '';

  const lineCount = useMemo(() => Math.max(1, code.split('\n').length), [code]);
  const highlightedHtml = useMemo(() => highlightCode(code, activeFile), [code, activeFile]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const nextValue = code.slice(0, start) + '  ' + code.slice(end);
      onChangeFile(activeFile, nextValue);
      window.requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 2;
      });
    }
  };

  return (
    <div className="flex flex-col h-full rounded-2xl border border-slate-200 dark:border-white/10 bg-[#0B0914] text-slate-100 overflow-hidden">
      {/* File Tabs & Quick Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 border-b border-white/10 bg-[#120E20]">
        <div className="flex items-center gap-1 overflow-x-auto max-w-full">
          {(Object.keys(FILE_META) as EditorFileKey[]).map((fname) => (
            <button
              key={fname}
              type="button"
              onClick={() => onSelectFile(fname)}
              className={`min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-mono font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                activeFile === fname
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>{fname}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleCopy()}
            title={guideLang === 'hi' ? 'कोड कॉपी करें' : 'Copy code'}
            className="min-h-[36px] px-2.5 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1 text-slate-200"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={() => onDownloadFile(activeFile)}
            title={guideLang === 'hi' ? `${activeFile} डाउनलोड करें` : `Download ${activeFile}`}
            className="min-h-[36px] px-2.5 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1 text-slate-200"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">File</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmResetOpen((v) => !v)}
            title={guideLang === 'hi' ? 'एडिटर साफ़ या रीसेट करें' : 'Clear or reset editor'}
            className="min-h-[36px] px-2.5 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1 text-slate-200"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Editor'}
            className="min-h-[36px] px-2.5 rounded-lg bg-violet-600/25 hover:bg-violet-600/40 text-violet-200 text-xs font-medium inline-flex items-center gap-1"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{isFullscreen ? 'Exit' : 'Full'}</span>
          </button>
        </div>
      </div>

      {/* Inline Clear / Reset Confirmation Bar (zero window.confirm) */}
      {confirmResetOpen && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-amber-500/15 border-b border-amber-500/30 text-xs text-amber-200">
          <span>
            {guideLang === 'hi'
              ? `क्या करना है: वर्तमान फ़ाइल (${activeFile}) खाली करें या टेम्पलेट रीसेट करें?`
              : `Choose action for ${activeFile} or workspace:`}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClearActiveFile();
                setConfirmResetOpen(false);
              }}
              className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear {activeFile}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onResetToTemplate();
                setConfirmResetOpen(false);
              }}
              className="min-h-[32px] px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold"
            >
              Restore Template
            </button>
            <button
              type="button"
              onClick={() => setConfirmResetOpen(false)}
              className="min-h-[32px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Line-Numbered Syntax Editor Area */}
      <div className="relative flex flex-1 min-h-[280px] overflow-hidden bg-[#090712]">
        {/* Gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-11 sm:w-12 shrink-0 py-3.5 pr-2 text-right font-mono text-[12px] leading-[1.6] text-slate-500 bg-[#0E0B1A] border-r border-white/10 select-none overflow-hidden tabular-nums"
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>

        {/* Synchronized Highlight Overlay + Transparent Textarea */}
        <div className="relative flex-1 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 m-0 p-3.5 font-mono text-[12.5px] leading-[1.6] whitespace-pre overflow-hidden text-slate-100"
            dangerouslySetInnerHTML={{ __html: highlightedHtml + '\n' }}
          />
          <textarea
            ref={textareaRef}
            value={code}
            onChange={(e) => onChangeFile(activeFile, e.target.value)}
            onScroll={syncScroll}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap="off"
            aria-label={`${activeFile} source code editor`}
            className="relative z-10 w-full h-full p-3.5 m-0 bg-transparent text-transparent caret-violet-300 selection:bg-violet-500/35 font-mono text-[12.5px] leading-[1.6] resize-none focus:outline-none overflow-auto whitespace-pre"
          />
        </div>
      </div>

      {/* Editor Footer */}
      <div className="flex items-center justify-between px-3 py-1.5 border-t border-white/10 bg-[#120E20] text-[11px] text-slate-400">
        <span>
          {FILE_META[activeFile].langTag} · {lineCount} lines · {code.length} chars
        </span>
        <span className="hidden sm:inline">
          {guideLang === 'hi' ? 'Tab = 2 Space इंडेंट' : 'Tab inserts 2 spaces'}
        </span>
      </div>
    </div>
  );
};
