import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Play,
  Download,
  Loader2,
  AlertCircle,
  Sparkles,
  Save,
  Box,
  FolderOpen,
  Terminal,
  Smartphone,
  Tablet,
  Monitor,
  HelpCircle,
  Copy,
  Check,
  Bug,
  BookOpen,
  Trash2,
  FilePlus2,
  RefreshCw,
  X,
  ShieldCheck,
  Layers,
  Minimize2,
  Wand2,
  ArrowRight,
  Palette,
  Zap,
  SlidersHorizontal,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { CodeSyntaxEditor } from '../components/CodeSyntaxEditor';

const ThreeGameWorkspace = lazy(() =>
  import('../components/ThreeGameWorkspace').then((m) => ({ default: m.ThreeGameWorkspace }))
);
import {
  analyzePythonSyntax,
  CODING_GUIDE,
  CODING_TEMPLATES,
  type CodingTask,
  type EditorFileKey,
  type WorkspaceFiles,
} from '../components/codingTemplates';
import {
  formatFriendlyChatError,
  FREE_TEXT_MODELS_FALLBACK,
  parseApiJson,
  type ChatApiErrorInfo,
  type ServerQuotaSnapshot,
} from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';
import type { CodingSuggestion, SupportedLanguage, SupportedTextModel, UserProjectRecord } from '../types/aayush';

type PreviewViewport = 'desktop' | 'tablet' | 'mobile';

interface ConsoleEntry {
  id: string;
  level: 'log' | 'warn' | 'error' | 'info';
  text: string;
  time: string;
}

const LOCAL_DRAFT_KEY = 'aayush_coding_studio_draft_v1';

function serializeProjectFiles(payload: {
  files: WorkspaceFiles;
  markdown?: string;
  taskType: CodingTask;
  templateId: string;
}): string {
  const full = JSON.stringify(payload);
  if (full.length <= 31500) return full;

  const trimmedMarkdown = (payload.markdown || '').slice(0, 6000);
  const compact = JSON.stringify({ ...payload, markdown: trimmedMarkdown });
  if (compact.length <= 31500) return compact;

  return JSON.stringify({
    files: {
      'index.html': payload.files['index.html'].slice(0, 9000),
      'styles.css': payload.files['styles.css'].slice(0, 7000),
      'app.js': payload.files['app.js'].slice(0, 9000),
      'main.py': payload.files['main.py'].slice(0, 4000),
    },
    markdown: trimmedMarkdown.slice(0, 1500),
    taskType: payload.taskType,
    templateId: payload.templateId,
  });
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const CodingStudioPage: React.FC = () => {
  const {
    user,
    publicProfile,
    privateProfile,
    activeProjectId,
    setActiveProjectId,
    canMakeFreeAiCall,
    trackUsage,
    logAppError,
    setAuthModalOpen,
    serverQuota,
    setServerQuota,
  } = useApp();

  const defaultTemplate = CODING_TEMPLATES[0];

  const [taskType, setTaskType] = useState<CodingTask>('web');
  const [templateId, setTemplateId] = useState<string>(defaultTemplate.id);
  const [projectTitle, setProjectTitle] = useState('AAYUSH AI Sandbox');
  const [prompt, setPrompt] = useState('');
  const [files, setFiles] = useState<WorkspaceFiles>(defaultTemplate.files);
  const [activeFile, setActiveFile] = useState<EditorFileKey>('index.html');
  const [textResponse, setTextResponse] = useState('');
  const [aiLanguage, setAiLanguage] = useState<SupportedLanguage>(publicProfile?.preferredLanguage || 'auto');
  const [selectedModel, setSelectedModel] = useState<'auto' | SupportedTextModel>('auto');
  const [guideLang, setGuideLang] = useState<'en' | 'hi'>(
    publicProfile?.preferredLanguage === 'hi' ? 'hi' : 'en'
  );
  const [showGuide, setShowGuide] = useState(false);

  // Preview & Sandbox State
  const [viewport, setViewport] = useState<PreviewViewport>('desktop');
  const [autoRun, setAutoRun] = useState(true);
  const [runNonce, setRunNonce] = useState(1);
  const [committedFiles, setCommittedFiles] = useState<WorkspaceFiles>(defaultTemplate.files);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showConsole, setShowConsole] = useState(true);
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);

  // AI & Save State
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [pendingDebugFix, setPendingDebugFix] = useState<{
    files?: { 'index.html': string; 'styles.css': string; 'app.js': string };
    python?: string;
  } | null>(null);
  const [suggestions, setSuggestions] = useState<CodingSuggestion[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState<ChatApiErrorInfo | null>(null);
  const [applyingSuggestionId, setApplyingSuggestionId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [copiedAiOut, setCopiedAiOut] = useState(false);
  const [apiError, setApiError] = useState<ChatApiErrorInfo | null>(null);

  // Saved Projects Drawer
  const [projectsDrawerOpen, setProjectsDrawerOpen] = useState(false);
  const [savedProjects, setSavedProjects] = useState<UserProjectRecord[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastAiParamsRef = useRef<{ overrideTask?: CodingTask; overridePrompt?: string; overrideModel?: 'auto' | SupportedTextModel } | null>(null);

  // Restore local draft on initial mount if no activeProjectId
  useEffect(() => {
    if (activeProjectId) return;
    try {
      const raw = localStorage.getItem(LOCAL_DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        projectTitle?: string;
        taskType?: CodingTask;
        templateId?: string;
        files?: Partial<WorkspaceFiles>;
        textResponse?: string;
        suggestions?: CodingSuggestion[];
      };
      if (parsed.files && typeof parsed.files['index.html'] === 'string') {
        const merged: WorkspaceFiles = {
          'index.html': parsed.files['index.html'] ?? defaultTemplate.files['index.html'],
          'styles.css': parsed.files['styles.css'] ?? defaultTemplate.files['styles.css'],
          'app.js': parsed.files['app.js'] ?? defaultTemplate.files['app.js'],
          'main.py': parsed.files['main.py'] ?? defaultTemplate.files['main.py'],
        };
        setFiles(merged);
        setCommittedFiles(merged);
      }
      if (parsed.projectTitle) setProjectTitle(parsed.projectTitle);
      if (parsed.taskType) setTaskType(parsed.taskType);
      if (parsed.templateId) setTemplateId(parsed.templateId);
      if (parsed.textResponse) setTextResponse(parsed.textResponse);
      if (Array.isArray(parsed.suggestions)) setSuggestions(parsed.suggestions.slice(0, 3));
    } catch {
      // Ignore corrupt local draft
    }
  }, [activeProjectId, defaultTemplate.files]);

  // Autosave draft locally
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        localStorage.setItem(
          LOCAL_DRAFT_KEY,
          JSON.stringify({ projectTitle, taskType, templateId, files, textResponse, suggestions })
        );
      } catch {
        // Ignore storage quota errors
      }
    }, 500);
    return () => window.clearTimeout(id);
  }, [projectTitle, taskType, templateId, files, textResponse, suggestions]);

  // Auto-run debounce into committedFiles
  useEffect(() => {
    if (!autoRun) return;
    const t = window.setTimeout(() => {
      setCommittedFiles(files);
    }, 350);
    return () => window.clearTimeout(t);
  }, [files, autoRun]);

  // Esc key exits fullscreen editor
  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  // Subscribe to saved projects for the inline reopen drawer
  useEffect(() => {
    if (!user || !user.emailVerified) {
      setSavedProjects([]);
      return;
    }
    setProjectsLoading(true);
    const q = query(collection(db, 'user_projects'), where('userId', '==', user.uid), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserProjectRecord, 'id'>) }));
        list.sort((a, b) => {
          const at = (a.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          const bt = (b.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          return bt - at;
        });
        setSavedProjects(list);
        setProjectsLoading(false);
      },
      (err) => {
        setProjectsLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'user_projects');
      }
    );
    return () => unsub();
  }, [user]);

  const loadProjectDataIntoStudio = useCallback(
    (data: { title?: string; category?: string; summary?: string; filesJson?: string }, id?: string) => {
      if (id) setActiveProjectId(id);
      if (data.title) setProjectTitle(data.title);
      if (data.category === 'game') setTaskType('game');
      else if (data.category === '3d') setTaskType('3d-scene');
      else if (data.category === 'app-plan') setTaskType('app-plan');
      else setTaskType('web');

      if (data.filesJson) {
        try {
          const parsed = JSON.parse(data.filesJson) as {
            files?: Partial<WorkspaceFiles>;
            'index.html'?: string;
            'styles.css'?: string;
            'app.js'?: string;
            'main.py'?: string;
            markdown?: string;
            taskType?: CodingTask;
            templateId?: string;
          };
          const fObj = parsed.files || parsed;
          if (
            typeof fObj['index.html'] === 'string' ||
            typeof fObj['styles.css'] === 'string' ||
            typeof fObj['app.js'] === 'string' ||
            typeof fObj['main.py'] === 'string'
          ) {
            const loadedFiles: WorkspaceFiles = {
              'index.html': fObj['index.html'] ?? '',
              'styles.css': fObj['styles.css'] ?? '',
              'app.js': fObj['app.js'] ?? '',
              'main.py': fObj['main.py'] ?? '',
            };
            setFiles(loadedFiles);
            setCommittedFiles(loadedFiles);
          }
          if (parsed.taskType) setTaskType(parsed.taskType);
          if (parsed.templateId) setTemplateId(parsed.templateId);
          if (parsed.markdown) setTextResponse(parsed.markdown);
          else if (data.summary) setTextResponse(data.summary);
        } catch {
          if (data.summary) setTextResponse(data.summary);
        }
      }
      setSavedNotice(
        guideLang === 'hi'
          ? `प्रोजेक्ट "${data.title || 'Project'}" खोला गया।`
          : `Opened "${data.title || 'Project'}" in Coding Studio.`
      );
    },
    [guideLang, setActiveProjectId]
  );

  // Load project from My Projects when activeProjectId changes
  useEffect(() => {
    if (!activeProjectId || !user) return;
    getDoc(doc(db, 'user_projects', activeProjectId))
      .then((snap) => {
        if (!snap.exists()) return;
        loadProjectDataIntoStudio(
          snap.data() as { title?: string; category?: string; summary?: string; filesJson?: string },
          snap.id
        );
      })
      .catch(() => {});
  }, [activeProjectId, user, loadProjectDataIntoStudio]);

  // Listen for sandboxed iframe console/error messages
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const payload = event.data as { source?: string; level?: string; text?: string } | null;
      if (!payload || payload.source !== 'aayush-sandbox' || typeof payload.text !== 'string') return;
      const msgText = payload.text;
      const lvl: ConsoleEntry['level'] =
        payload.level === 'error' || payload.level === 'warn' || payload.level === 'info'
          ? payload.level
          : 'log';
      setConsoleEntries((prev) => [
        ...prev.slice(-79),
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          level: lvl,
          text: msgText.slice(0, 600),
          time: new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        },
      ]);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const previewDoc = useMemo(() => {
    const safeCss = committedFiles['styles.css'].replace(/<\/style/gi, '<\\/style');
    const safeJs = committedFiles['app.js'].replace(/<\/script/gi, '<\\/script');
    const bridgeScript = `
(function(){
  function send(level, args) {
    try {
      var msg = Array.prototype.slice.call(args).map(function(a) {
        if (a instanceof Error) return a.name + ': ' + a.message;
        if (typeof a === 'object' && a !== null) {
          try { return JSON.stringify(a); } catch(_) { return String(a); }
        }
        return String(a);
      }).join(' ');
      window.parent.postMessage({ source: 'aayush-sandbox', level: level, text: msg }, '*');
    } catch (_) {}
  }
  var oLog = console.log, oWarn = console.warn, oErr = console.error;
  console.log = function(){ send('log', arguments); oLog && oLog.apply(console, arguments); };
  console.warn = function(){ send('warn', arguments); oWarn && oWarn.apply(console, arguments); };
  console.error = function(){ send('error', arguments); oErr && oErr.apply(console, arguments); };
  window.addEventListener('error', function(e){
    send('error', [e.message + (e.lineno ? ' (line ' + e.lineno + ')' : '')]);
  });
  window.addEventListener('unhandledrejection', function(e){
    var reason = e && e.reason ? (e.reason.message || String(e.reason)) : 'Unhandled Promise Rejection';
    send('error', [reason]);
  });
})();`;

    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none';" />
  <style>${safeCss}</style>
</head>
<body>
${committedFiles['index.html']}
<script>${bridgeScript}<\/script>
<script>try { ${safeJs}\n } catch (err) { console.error(err && err.message ? err.message : String(err)); }<\/script>
</body>
</html>`;
  }, [committedFiles]);

  const pythonIssues = useMemo(() => analyzePythonSyntax(files['main.py']), [files]);

  const handleRunManual = () => {
    setConsoleEntries([]);
    setCommittedFiles(files);
    setRunNonce((n) => n + 1);
  };

  const applyTemplate = (tplId: string) => {
    const tpl = CODING_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setTemplateId(tpl.id);
    setTaskType(tpl.taskType);
    setFiles({ ...tpl.files });
    setCommittedFiles({ ...tpl.files });
    setActiveFile(tpl.defaultFile);
    setProjectTitle(tpl.title);
    setConsoleEntries([]);
    setPendingDebugFix(null);
    setSuggestions([]);
    setSuggestionsError(null);
    setApplyingSuggestionId(null);
    setSavedNotice(null);
    setRunNonce((n) => n + 1);
  };

  const handleResetToTemplate = () => {
    const tpl = CODING_TEMPLATES.find((t) => t.id === templateId) || defaultTemplate;
    setFiles({ ...tpl.files });
    setCommittedFiles({ ...tpl.files });
    setConsoleEntries([]);
    setSuggestions([]);
    setSuggestionsError(null);
    setRunNonce((n) => n + 1);
  };

  const handleClearActiveFile = () => {
    const next = { ...files, [activeFile]: '' };
    setFiles(next);
    setCommittedFiles(next);
  };

  const handleDownloadSingleFile = (fname: EditorFileKey) => {
    if (fname === 'index.html') {
      const fullHtml = `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width,initial-scale=1" />\n  <title>${projectTitle || 'AAYUSH AI Project'}</title>\n  <link rel="stylesheet" href="styles.css" />\n</head>\n<body>\n${files['index.html']}\n<script src="app.js"></script>\n</body>\n</html>`;
      downloadTextFile('index.html', fullHtml, 'text/html;charset=utf-8');
      return;
    }
    const mime =
      fname === 'styles.css'
        ? 'text/css;charset=utf-8'
        : fname === 'main.py'
          ? 'text/x-python;charset=utf-8'
          : 'application/javascript;charset=utf-8';
    downloadTextFile(fname, files[fname], mime);
  };

  const handleExportZip = async () => {
    const zip = new JSZip();
    const safeSlug = (projectTitle || 'aayush-coding-project')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'aayush-project';

    zip.file(
      'README.md',
      `# ${projectTitle || 'AAYUSH AI Project'}\n\nExported from AAYUSH AI Coding Studio.\n\n## Files\n- index.html\n- styles.css\n- app.js\n- main.py\n${textResponse ? '- notes-or-blueprint.md\n' : ''}`
    );
    zip.file(
      'index.html',
      `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width,initial-scale=1" />\n  <title>${projectTitle || 'AAYUSH AI Project'}</title>\n  <link rel="stylesheet" href="styles.css" />\n</head>\n<body>\n${files['index.html']}\n<script src="app.js"></script>\n</body>\n</html>`
    );
    zip.file('styles.css', files['styles.css']);
    zip.file('app.js', files['app.js']);
    zip.file('main.py', files['main.py']);
    if (textResponse.trim()) {
      zip.file(taskType === 'app-plan' ? 'blueprint.md' : 'ai-notes.md', textResponse);
    }

    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeSlug}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fetchCodingSuggestions = async (opts?: {
    overrideTask?: CodingTask;
    overrideFiles?: WorkspaceFiles;
    overrideSnapshot?: string;
    overridePrompt?: string;
    overrideModel?: 'auto' | SupportedTextModel;
    bypassCache?: boolean;
  }) => {
    const effectiveTask = opts?.overrideTask || taskType;
    const effectiveFiles = opts?.overrideFiles || files;
    const effectiveModel = opts?.overrideModel ?? selectedModel;

    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setSuggestionsError({
        status: 429,
        code: 'DAILY_FREE_LIMIT',
        englishMessage: gate.reason || 'Daily free quota limit reached.',
        hindiMessage: 'आज के लिए आपकी फ्री उपयोग सीमा पूरी हो गई है।',
        isServiceUnavailable: false,
        isRetryable: false,
        shouldAutoRetry: false,
        alternativeModel: null,
      });
      return;
    }

    const fallbackSnapshot =
      effectiveTask === 'app-plan' || effectiveTask === '3d-scene'
        ? (opts?.overrideSnapshot ?? textResponse).trim()
        : effectiveTask === 'python' || activeFile === 'main.py'
          ? effectiveFiles['main.py']
          : `HTML:\n${effectiveFiles['index.html']}\n\nCSS:\n${effectiveFiles['styles.css']}\n\nJS:\n${effectiveFiles['app.js']}`;

    if (!fallbackSnapshot.trim()) return;

    setSuggestionsLoading(true);
    setSuggestionsError(null);
    const t0 = performance.now();

    try {
      const resp = await fetch(apiUrl('/api/ai/coding/suggestions'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectTitle,
          taskType: effectiveTask,
          prompt: (opts?.overridePrompt ?? prompt).trim(),
          existingCode: fallbackSnapshot,
          files: effectiveTask === 'web' || effectiveTask === 'game' ? effectiveFiles : undefined,
          language: aiLanguage,
          model: effectiveModel,
          bypassCache: opts?.bypassCache === true,
        }),
      });

      const { data, rawText } = await parseApiJson<{
        suggestions?: CodingSuggestion[];
        model?: string;
        quota?: ServerQuotaSnapshot;
        alternativeModel?: string;
        retryAfterSec?: number;
        error?: string;
        code?: string;
      }>(resp);

      if (data?.quota) setServerQuota(data.quota);

      if (!resp.ok || !data || !Array.isArray(data.suggestions) || data.suggestions.length === 0) {
        const currentFreeModel: SupportedTextModel =
          effectiveModel === 'auto'
            ? privateProfile?.defaultModel || 'gemini-4-hydrogen'
            : effectiveModel;
        const friendly = formatFriendlyChatError({
          status: resp.status,
          code: data?.code,
          rawMessage: data?.error || rawText || 'Unable to generate improvement suggestions.',
          retryAfterSec: data?.retryAfterSec,
          currentModel: currentFreeModel,
          availableModels: FREE_TEXT_MODELS_FALLBACK,
          serverAlternativeModel: data?.alternativeModel,
        });
        setSuggestionsError(friendly);
        await trackUsage('coding', currentFreeModel, 'error', performance.now() - t0);
        return;
      }

      setSuggestions(data.suggestions.slice(0, 3));
      await trackUsage(
        'coding',
        (data.model as SupportedTextModel) || 'gemini-4-hydrogen',
        'success',
        performance.now() - t0
      );
    } catch (err) {
      const currentFreeModel: SupportedTextModel =
        effectiveModel === 'auto'
          ? privateProfile?.defaultModel || 'gemini-4-hydrogen'
          : effectiveModel;
      setSuggestionsError(
        formatFriendlyChatError({
          rawMessage: err instanceof Error ? err.message : 'Network error',
          currentModel: currentFreeModel,
          availableModels: FREE_TEXT_MODELS_FALLBACK,
        })
      );
    } finally {
      setSuggestionsLoading(false);
    }
  };

  const runCodingAi = async (opts?: {
    overrideTask?: CodingTask;
    overridePrompt?: string;
    overrideModel?: 'auto' | SupportedTextModel;
    suggestionId?: string;
  }) => {
    const effectiveTask = opts?.overrideTask || taskType;
    const effectivePrompt = (opts?.overridePrompt ?? prompt).trim();
    const effectiveModel = opts?.overrideModel ?? selectedModel;
    lastAiParamsRef.current = opts || null;

    const needsPrompt =
      effectiveTask === 'web' ||
      effectiveTask === 'game' ||
      effectiveTask === 'app-plan' ||
      effectiveTask === '3d-scene' ||
      effectiveTask === 'python';

    if (needsPrompt && !effectivePrompt) {
      setApiError({
        englishMessage: 'Describe what you want Coding AI to generate or build.',
        hindiMessage: 'कृपया लिखें कि आप Coding AI से क्या बनवाना या जनरेट करना चाहते हैं।',
        isServiceUnavailable: false,
        isRetryable: false,
        shouldAutoRetry: false,
        alternativeModel: null,
      });
      return;
    }

    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setApiError({
        status: 429,
        code: 'DAILY_FREE_LIMIT',
        englishMessage: gate.reason || 'Daily free quota limit reached.',
        hindiMessage: 'आज के लिए आपकी फ्री उपयोग सीमा पूरी हो गई है।',
        isServiceUnavailable: false,
        isRetryable: false,
        shouldAutoRetry: false,
        alternativeModel: null,
      });
      return;
    }

    setBusyAction(effectiveTask);
    if (opts?.suggestionId) setApplyingSuggestionId(opts.suggestionId);
    setApiError(null);
    setSavedNotice(null);
    setPendingDebugFix(null);
    setSuggestionsError(null);
    const t0 = performance.now();

    const capturedRuntimeErrors = consoleEntries
      .filter((c) => c.level === 'error' || c.level === 'warn')
      .map((c) => `[${c.level.toUpperCase()}] ${c.text}`)
      .join('\n');

    const pyStaticWarnings =
      activeFile === 'main.py' || effectiveTask === 'python'
        ? pythonIssues
            .filter((i) => i.severity !== 'info')
            .map((i) => `Line ${i.line}: ${i.messageEn}`)
            .join('\n')
        : '';

    const combinedErrors = [capturedRuntimeErrors, pyStaticWarnings].filter(Boolean).join('\n');

    const activeCodeSnapshot =
      effectiveTask === 'app-plan' || effectiveTask === '3d-scene'
        ? textResponse.trim().slice(0, 18000)
        : activeFile === 'main.py' || effectiveTask === 'python'
          ? files['main.py']
          : `HTML:\n${files['index.html']}\n\nCSS:\n${files['styles.css']}\n\nJS:\n${files['app.js']}`;

    try {
      const resp = await fetch(apiUrl('/api/ai/coding'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt:
            effectivePrompt ||
            (effectiveTask === 'explain'
              ? `Explain ${activeFile} and how the workspace works.`
              : `Debug ${activeFile} and fix any errors.`),
          taskType: effectiveTask,
          existingCode: activeCodeSnapshot,
          files: effectiveTask === 'debug' ? files : undefined,
          runtimeErrors: combinedErrors || undefined,
          language: aiLanguage,
          model: effectiveModel,
        }),
      });

      const { data, rawText } = await parseApiJson<{
        summary?: string;
        files?: { 'index.html': string; 'styles.css': string; 'app.js': string };
        python?: string;
        text?: string;
        suggestions?: CodingSuggestion[];
        model?: string;
        quota?: ServerQuotaSnapshot;
        alternativeModel?: string;
        retryAfterSec?: number;
        error?: string;
        code?: string;
      }>(resp);

      if (data?.quota) setServerQuota(data.quota);

      if (!resp.ok || !data) {
        const currentFreeModel: SupportedTextModel =
          effectiveModel === 'auto'
            ? privateProfile?.defaultModel || 'gemini-4-hydrogen'
            : effectiveModel;
        const friendly = formatFriendlyChatError({
          status: resp.status,
          code: data?.code,
          rawMessage: data?.error || rawText || 'Coding request failed.',
          retryAfterSec: data?.retryAfterSec,
          currentModel: currentFreeModel,
          availableModels: FREE_TEXT_MODELS_FALLBACK,
          serverAlternativeModel: data?.alternativeModel,
        });
        setApiError(friendly);
        await trackUsage('coding', currentFreeModel, 'error', performance.now() - t0);
        await logAppError('coding', friendly.code || 'CODING_ERROR', friendly.englishMessage);
        return;
      }

      if (effectiveTask === 'debug' && (data.files || data.python)) {
        setPendingDebugFix({
          files: data.files,
          python: data.python,
        });
        setTextResponse(data.text || data.summary || 'Debug report ready.');
      } else if (data.files && (effectiveTask === 'web' || effectiveTask === 'game')) {
        const nextHtml = data.files['index.html'] || '';
        const nextCss = data.files['styles.css'] || '';
        const nextJs = data.files['app.js'] || '';
        if (!nextHtml.trim() && !nextCss.trim() && !nextJs.trim()) {
          const currentFreeModel: SupportedTextModel =
            effectiveModel === 'auto'
              ? privateProfile?.defaultModel || 'gemini-4-hydrogen'
              : effectiveModel;
          const emptyErr = formatFriendlyChatError({
            status: 502,
            code: 'EMPTY_RESPONSE',
            rawMessage: 'AI returned empty code files without HTML, CSS, or JavaScript. Your existing code was preserved.',
            currentModel: currentFreeModel,
            availableModels: FREE_TEXT_MODELS_FALLBACK,
            serverAlternativeModel: data.alternativeModel,
          });
          setApiError(emptyErr);
          await trackUsage('coding', currentFreeModel, 'error', performance.now() - t0);
          return;
        }
        const updated: WorkspaceFiles = {
          ...files,
          'index.html': nextHtml,
          'styles.css': nextCss,
          'app.js': nextJs,
        };
        setFiles(updated);
        setCommittedFiles(updated);
        setConsoleEntries([]);
        setRunNonce((n) => n + 1);
        setTextResponse(data.summary || 'Generated project files.');

        if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
          setSuggestions(data.suggestions.slice(0, 3));
        } else {
          void fetchCodingSuggestions({
            overrideTask: effectiveTask,
            overrideFiles: updated,
            overridePrompt: effectivePrompt,
            overrideModel: effectiveModel,
          });
        }
      } else if (effectiveTask === 'python') {
        const nextPy = data.python && data.python.trim() ? data.python : files['main.py'];
        const updatedFiles: WorkspaceFiles = { ...files, 'main.py': nextPy };
        if (data.python && data.python.trim()) {
          setFiles(updatedFiles);
          setActiveFile('main.py');
        }
        setTextResponse(data.text || data.summary || '');

        if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
          setSuggestions(data.suggestions.slice(0, 3));
        } else {
          void fetchCodingSuggestions({
            overrideTask: 'python',
            overrideFiles: updatedFiles,
            overridePrompt: effectivePrompt,
            overrideModel: effectiveModel,
          });
        }
      } else {
        const outText = data.text || data.summary || '';
        setTextResponse(outText);
        if ((effectiveTask === 'app-plan' || effectiveTask === '3d-scene') && outText.trim()) {
          void fetchCodingSuggestions({
            overrideTask: effectiveTask,
            overrideSnapshot: outText,
            overridePrompt: effectivePrompt,
            overrideModel: effectiveModel,
          });
        }
      }

      if (effectivePrompt && (!projectTitle || projectTitle === 'AAYUSH AI Sandbox')) {
        setProjectTitle(effectivePrompt.slice(0, 60));
      }
      await trackUsage(
        'coding',
        (data.model as SupportedTextModel) || 'gemini-4-hydrogen',
        'success',
        performance.now() - t0
      );
    } catch (err) {
      const currentFreeModel: SupportedTextModel =
        effectiveModel === 'auto'
          ? privateProfile?.defaultModel || 'gemini-4-hydrogen'
          : effectiveModel;
      const friendly = formatFriendlyChatError({
        rawMessage: err instanceof Error ? err.message : 'Network error',
        currentModel: currentFreeModel,
        availableModels: FREE_TEXT_MODELS_FALLBACK,
      });
      setApiError(friendly);
      await trackUsage('coding', currentFreeModel, 'error', performance.now() - t0);
      await logAppError('coding', 'CODING_NETWORK_ERROR', friendly.englishMessage);
    } finally {
      setBusyAction(null);
      setApplyingSuggestionId(null);
    }
  };

  const handleApplySuggestion = (suggestion: CodingSuggestion) => {
    setPrompt(suggestion.prompt);
    void runCodingAi({
      overrideTask: taskType,
      overridePrompt: suggestion.prompt,
      suggestionId: suggestion.id,
    });
  };

  const applyDebugFixToEditor = () => {
    if (!pendingDebugFix) return;
    const next: WorkspaceFiles = {
      'index.html': pendingDebugFix.files?.['index.html'] ?? files['index.html'],
      'styles.css': pendingDebugFix.files?.['styles.css'] ?? files['styles.css'],
      'app.js': pendingDebugFix.files?.['app.js'] ?? files['app.js'],
      'main.py': pendingDebugFix.python ?? files['main.py'],
    };
    setFiles(next);
    setCommittedFiles(next);
    setConsoleEntries([]);
    setRunNonce((n) => n + 1);
    setPendingDebugFix(null);
    setSavedNotice(
      guideLang === 'hi'
        ? 'AI द्वारा सुधारा गया कोड एडिटर में लागू हो गया।'
        : 'AI fix applied to editor and preview refreshed.'
    );
  };

  const handleSaveProject = async (saveAsNew = false) => {
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    setSaving(true);
    setApiError(null);
    const isExisting = Boolean(activeProjectId) && !saveAsNew;
    const projId = isExisting
      ? activeProjectId!
      : `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const category: UserProjectRecord['category'] =
      taskType === 'game'
        ? 'game'
        : taskType === '3d-scene'
          ? '3d'
          : taskType === 'app-plan'
            ? 'app-plan'
            : 'web';

    const cleanTitle = (projectTitle.trim() || 'Untitled Project').slice(0, 120);
    const cleanSummary = (
      (textResponse || prompt || `${taskType.toUpperCase()} project saved from Coding Studio`).trim() ||
      'Saved from Coding Studio'
    ).slice(0, 950);
    const filesJson = serializeProjectFiles({
      files,
      markdown: textResponse || undefined,
      taskType,
      templateId,
    });

    try {
      if (isExisting) {
        await updateDoc(doc(db, 'user_projects', projId), {
          title: cleanTitle,
          category,
          summary: cleanSummary,
          filesJson,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'user_projects', projId), {
          userId: user.uid,
          title: cleanTitle,
          category,
          summary: cleanSummary,
          filesJson,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setActiveProjectId(projId);
      setSavedNotice(
        guideLang === 'hi'
          ? 'प्रोजेक्ट सफलतापूर्वक My Projects में सेव हो गया।'
          : isExisting
            ? 'Project updated in My Projects.'
            : 'Saved as a new project in My Projects.'
      );
    } catch (err) {
      handleFirestoreError(err, isExisting ? OperationType.UPDATE : OperationType.CREATE, `user_projects/${projId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSavedProject = async (id: string) => {
    await deleteDoc(doc(db, 'user_projects', id)).catch(() => {});
    if (activeProjectId === id) setActiveProjectId(null);
  };

  const handleCopyAiOutput = async () => {
    if (!textResponse.trim()) return;
    try {
      await navigator.clipboard.writeText(textResponse);
      setCopiedAiOut(true);
      window.setTimeout(() => setCopiedAiOut(false), 1800);
    } catch {
      setCopiedAiOut(false);
    }
  };

  const previewFrameWidthClass =
    viewport === 'mobile'
      ? 'w-[390px] max-w-full border-x border-violet-500/40 shadow-xl'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full border-x border-violet-500/30 shadow-lg'
        : 'w-full';

  const activeGuide = CODING_GUIDE[guideLang];
  const errorCount = consoleEntries.filter((e) => e.level === 'error').length;

  const editorAndPreviewGrid = (
    <div
      className={`grid grid-cols-1 lg:grid-cols-12 gap-4 ${
        isFullscreen ? 'flex-1 min-h-0' : ''
      }`}
    >
      {/* Left: Professional Code Editor */}
      <div className={`lg:col-span-6 flex flex-col ${isFullscreen ? 'h-full min-h-[300px]' : 'h-[500px] sm:h-[540px]'}`}>
        <CodeSyntaxEditor
          files={files}
          activeFile={activeFile}
          onSelectFile={setActiveFile}
          onChangeFile={(fname, next) => setFiles((prev) => ({ ...prev, [fname]: next }))}
          onDownloadFile={handleDownloadSingleFile}
          onResetToTemplate={handleResetToTemplate}
          onClearActiveFile={handleClearActiveFile}
          isFullscreen={isFullscreen}
          onToggleFullscreen={() => setIsFullscreen((v) => !v)}
          guideLang={guideLang}
        />
      </div>

      {/* Right: Secure Live Sandbox Preview + Console */}
      <div
        className={`lg:col-span-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] overflow-hidden flex flex-col ${
          isFullscreen ? 'h-full min-h-[300px]' : 'h-[500px] sm:h-[540px]'
        }`}
      >
        {/* Preview Header Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131022]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRunManual}
              className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run</span>
            </button>
            <button
              type="button"
              onClick={() => setAutoRun((a) => !a)}
              className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold border ${
                autoRun
                  ? 'border-violet-500/40 bg-violet-600/15 text-violet-700 dark:text-violet-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-500'
              }`}
            >
              {autoRun ? 'Auto-Run On' : 'Auto-Run Off'}
            </button>
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { id: 'desktop', icon: Monitor, label: 'Desktop' },
                { id: 'tablet', icon: Tablet, label: 'Tablet 768px' },
                { id: 'mobile', icon: Smartphone, label: 'Android 390px' },
              ] as const
            ).map((vp) => {
              const Icon = vp.icon;
              return (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => setViewport(vp.id)}
                  title={vp.label}
                  aria-label={`Preview ${vp.label}`}
                  className={`min-h-[34px] min-w-[34px] px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 ${
                    viewport === vp.id
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">{vp.id === 'mobile' ? '390px' : vp.id === 'tablet' ? '768px' : 'Full'}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setShowConsole((c) => !c)}
              className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${
                errorCount > 0
                  ? 'bg-rose-600/20 text-rose-500 border border-rose-500/40'
                  : showConsole
                    ? 'bg-slate-200 dark:bg-white/10 text-slate-800 dark:text-white'
                    : 'text-slate-500 hover:bg-slate-200/60 dark:hover:bg-white/5'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Console{errorCount > 0 ? ` (${errorCount})` : ''}</span>
            </button>
          </div>
        </div>

        {/* Sandboxed Iframe Container */}
        <div className="flex-1 min-h-0 bg-slate-950/90 flex justify-center overflow-auto">
          <iframe
            key={runNonce}
            ref={iframeRef}
            title="AAYUSH AI Secure Sandbox Preview"
            sandbox="allow-scripts"
            srcDoc={previewDoc}
            className={`h-full bg-white transition-all ${previewFrameWidthClass}`}
          />
        </div>

        {/* Console & Error Panel (plus Python Static Checker) */}
        {showConsole && (
          <div className="h-[155px] border-t border-slate-200 dark:border-white/10 bg-[#090712] text-slate-100 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-white/10 bg-[#120E20] text-[11px]">
              <span className="font-semibold text-slate-300 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {activeFile === 'main.py'
                    ? guideLang === 'hi'
                      ? 'Python स्टैटिक जांच और सैंडबॉक्स कंसोल'
                      : 'Python Static Inspector & Sandbox Console'
                    : guideLang === 'hi'
                      ? 'सैंडबॉक्स कंसोल और त्रुटि लॉग'
                      : 'Sandbox Console & Error Log'}
                </span>
              </span>
              <div className="flex items-center gap-1.5">
                {(errorCount > 0 || pythonIssues.some((i) => i.severity !== 'info')) && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() =>
                      void runCodingAi({
                        overrideTask: 'debug',
                        overridePrompt: `Fix the reported ${activeFile === 'main.py' ? 'Python issues' : 'sandbox runtime errors'} and broken behavior.`,
                      })
                    }
                    className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1"
                  >
                    <Bug className="w-3 h-3" />
                    <span>Debug with AI</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConsoleEntries([])}
                  className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-300"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 font-mono text-[11.5px] space-y-1">
              {activeFile === 'main.py' &&
                pythonIssues.map((issue, i) => (
                  <div
                    key={`py-${i}`}
                    className={
                      issue.severity === 'error'
                        ? 'text-rose-400'
                        : issue.severity === 'warning'
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                    }
                  >
                    [Python L{issue.line}] {guideLang === 'hi' ? issue.messageHi : issue.messageEn}
                  </div>
                ))}

              {consoleEntries.length === 0 && activeFile !== 'main.py' && (
                <div className="text-slate-500">
                  {guideLang === 'hi'
                    ? 'कोई त्रुटि नहीं। console.log / त्रुटियां यहां दिखाई देंगी।'
                    : 'Sandbox ready. console.log output and runtime errors appear here.'}
                </div>
              )}

              {consoleEntries.map((entry) => (
                <div
                  key={entry.id}
                  className={
                    entry.level === 'error'
                      ? 'text-rose-400'
                      : entry.level === 'warn'
                        ? 'text-amber-300'
                        : 'text-slate-200'
                  }
                >
                  <span className="text-slate-500 mr-1.5">{entry.time}</span>
                  <span className="uppercase font-bold mr-1.5">[{entry.level}]</span>
                  <span>{entry.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-4 pb-24 lg:pb-8">
      {/* Fullscreen Overlay Mode */}
      {isFullscreen && (
        <div className="fixed inset-0 z-50 bg-slate-50 dark:bg-[#07060D] p-3 sm:p-4 flex flex-col gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm">{projectTitle || 'AAYUSH AI Editor'}</span>
              <span className="text-xs text-slate-500">Full-Screen Workspace (Esc to exit)</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveProject(false)}
                className="min-h-[36px] px-3 rounded-xl bg-violet-600 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Exit Full-Screen</span>
              </button>
            </div>
          </div>
          {editorAndPreviewGrid}
        </div>
      )}

      {/* Top Studio Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 max-w-full">
          {(
            [
              { id: 'web', label: 'Web IDE' },
              { id: 'game', label: '2D Game Dev' },
              { id: '3d-scene', label: '3D Game Studio' },
              { id: 'python', label: 'Python Lab' },
              { id: 'app-plan', label: 'App Blueprint' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setTaskType(m.id);
                if (m.id === 'python') setActiveFile('main.py');
              }}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                taskType === m.id
                  ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGuide((g) => !g)}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
              showGuide
                ? 'border-violet-500 bg-violet-600/15 text-violet-700 dark:text-violet-300'
                : 'border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{guideLang === 'hi' ? 'गाइड (हिंदी / EN)' : 'Guide (EN / हिंदी)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setProjectsDrawerOpen((o) => !o)}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <FolderOpen className="w-3.5 h-3.5 text-violet-500" />
            <span>Saved Projects ({savedProjects.length})</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveProject(false)}
            className="min-h-[38px] px-3.5 rounded-xl border border-violet-500/40 bg-violet-600/10 text-violet-700 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving…' : activeProjectId ? 'Update Project' : 'Save Project'}</span>
          </button>

          {activeProjectId && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveProject(true)}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Save Copy</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleExportZip()}
            className="min-h-[38px] px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export ZIP</span>
          </button>
        </div>
      </div>

      {/* Bilingual EN / Hindi Help Instructions */}
      {showGuide && (
        <div className="rounded-2xl border border-violet-500/30 bg-white dark:bg-[#110E1C] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">{activeGuide.title}</h3>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/10 p-0.5">
              <button
                type="button"
                onClick={() => setGuideLang('en')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                  guideLang === 'en' ? 'bg-violet-600 text-white' : 'text-slate-500'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setGuideLang('hi')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                  guideLang === 'hi' ? 'bg-violet-600 text-white' : 'text-slate-500'
                }`}
              >
                हिंदी
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeGuide.steps.map((st) => (
              <div
                key={st.head}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171326] p-3"
              >
                <div className="text-xs font-bold text-violet-600 dark:text-violet-300 mb-1">{st.head}</div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{st.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Saved Projects Reopen Drawer */}
      {projectsDrawerOpen && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-violet-500" />
              <h3 className="text-sm font-bold">
                {guideLang === 'hi' ? 'सेव किए गए प्रोजेक्ट दोबारा खोलें' : 'Reopen Saved Projects'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setProjectsDrawerOpen(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10"
              aria-label="Close Saved Projects drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!user || !user.emailVerified ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
              <span>
                {guideLang === 'hi'
                  ? 'क्लाउड में प्रोजेक्ट सेव और दोबारा खोलने के लिए साइन इन करें (लोकल ड्राफ्ट ब्राउज़र में स्वतः सेव रहते हैं)।'
                  : 'Sign in to save & reopen cloud projects across devices (your active draft is auto-saved locally).'}
              </span>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-violet-600 text-white font-semibold"
              >
                Sign In
              </button>
            </div>
          ) : projectsLoading ? (
            <p className="text-xs text-slate-500">Loading saved projects…</p>
          ) : savedProjects.length === 0 ? (
            <p className="text-xs text-slate-500">
              {guideLang === 'hi'
                ? 'अभी कोई सेव किया गया प्रोजेक्ट नहीं है। Save Project पर क्लिक करें।'
                : 'No saved projects yet. Click Save Project to store your current workspace.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[260px] overflow-y-auto">
              {savedProjects.map((proj) => (
                <div
                  key={proj.id}
                  className={`rounded-xl border p-3 flex flex-col justify-between gap-2 ${
                    activeProjectId === proj.id
                      ? 'border-violet-500 bg-violet-600/10'
                      : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase text-violet-500">{proj.category}</span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSavedProject(proj.id)}
                        aria-label={`Delete ${proj.title}`}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-xs font-bold truncate">{proj.title}</div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">{proj.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      loadProjectDataIntoStudio(proj, proj.id);
                      setProjectsDrawerOpen(false);
                    }}
                    className="min-h-[34px] w-full rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                  >
                    Open Project
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Starter Templates Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <span className="text-xs font-semibold text-slate-500 shrink-0">
          {guideLang === 'hi' ? 'टेम्पलेट्स:' : 'Templates:'}
        </span>
        {CODING_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => applyTemplate(tpl.id)}
            className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              templateId === tpl.id
                ? 'border-violet-500 bg-violet-600/15 text-violet-700 dark:text-violet-300'
                : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-slate-600 dark:text-slate-300 hover:border-violet-500/40'
            }`}
          >
            {guideLang === 'hi' ? tpl.titleHi : tpl.title} · {tpl.categoryLabel}
          </button>
        ))}
      </div>

      {/* AI Assistant Prompt & Action Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={projectTitle}
            onChange={(e) => setProjectTitle(e.target.value)}
            placeholder="Project Name…"
            aria-label="Project Name"
            className="md:col-span-3 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-semibold"
          />

          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !busyAction) void runCodingAi();
            }}
            placeholder={
              taskType === 'game'
                ? 'e.g., Build a neon space shooter or platformer with Android touch controls…'
                : taskType === '3d-scene'
                  ? 'e.g., Write a Three.js cyber rover track game with obstacles & PBR lighting…'
                  : taskType === 'app-plan'
                    ? 'e.g., Full-stack architecture, Firestore schema & Android APK roadmap for…'
                    : taskType === 'python'
                      ? 'e.g., Build a Python CSV expense analyzer with validation…'
                      : guideLang === 'hi'
                        ? 'लिखें क्या बनाना, समझना या डीबग करना है…'
                        : 'Describe what to generate, explain, or debug…'
            }
            aria-label="AI Coding Prompt"
            className="md:col-span-5 min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
          />

          <select
            value={aiLanguage}
            onChange={(e) => setAiLanguage(e.target.value as SupportedLanguage)}
            aria-label="AI Response Language"
            className="md:col-span-2 min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-semibold"
          >
            <option value="auto">Lang: Auto</option>
            <option value="en">English</option>
            <option value="hi">हिंदी / Hinglish</option>
            <option value="bho">भोजपुरी</option>
          </select>

          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value as 'auto' | SupportedTextModel)}
            aria-label="Free AI Model"
            className="md:col-span-2 min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-semibold"
          >
            <option value="auto">Model: Smart Free</option>
            <option value="gemini-4-hydrogen">Gemini 4 Hydrogen</option>
            <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite</option>
          </select>
        </div>

        {/* Dedicated AI Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => void runCodingAi({ overrideTask: taskType })}
              className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {busyAction === taskType ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>
                {taskType === 'app-plan'
                  ? 'Generate Blueprint'
                  : taskType === 'python'
                    ? 'Generate Python'
                    : taskType === '3d-scene'
                      ? 'Generate 3D Code'
                      : taskType === 'game'
                        ? 'Generate 2D Game'
                        : 'Generate Code'}
              </span>
            </button>

            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => void runCodingAi({ overrideTask: 'explain' })}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {busyAction === 'explain' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5 text-violet-500" />}
              <span>Explain Code</span>
            </button>

            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => void runCodingAi({ overrideTask: 'debug' })}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {busyAction === 'debug' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bug className="w-3.5 h-3.5 text-rose-500" />}
              <span>Debug & Detect Errors</span>
            </button>

            <button
              type="button"
              disabled={Boolean(busyAction) || suggestionsLoading}
              onClick={() => void fetchCodingSuggestions({ bypassCache: true })}
              className="min-h-[40px] px-3.5 rounded-xl border border-violet-500/35 bg-violet-600/10 hover:bg-violet-600/20 text-violet-700 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {suggestionsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              <span>{guideLang === 'hi' ? '3 AI सुझाव पाएं' : 'Suggest 3 Ideas'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            {serverQuota && (
              <span>
                Free quota left: <strong>{serverQuota.dailyRemaining}</strong> / {serverQuota.dailyLimit}
              </span>
            )}
            {savedNotice && <span className="text-emerald-500 font-semibold">{savedNotice}</span>}
          </div>
        </div>
      </div>

      {/* Bilingual Quota / 503 Error Recovery Banner */}
      {apiError && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 space-y-2 text-xs text-rose-700 dark:text-rose-200">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">{apiError.englishMessage}</p>
              <p className="opacity-90">{apiError.hindiMessage}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-6">
            {apiError.isRetryable && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void runCodingAi(lastAiParamsRef.current || undefined)}
                className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
            {apiError.alternativeModel && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => {
                  const altId = apiError.alternativeModel!.id;
                  setSelectedModel(altId);
                  void runCodingAi({ ...(lastAiParamsRef.current || {}), overrideModel: altId });
                }}
                className="min-h-[34px] px-3 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold"
              >
                Switch to {apiError.alternativeModel.label}
              </button>
            )}
          </div>
        </div>
      )}

      {/* AI-Powered 3 Clickable Project Improvement Suggestions */}
      {(suggestions.length > 0 || suggestionsLoading || suggestionsError) && (
        <section
          aria-label="AI Project Improvement Suggestions"
          className="rounded-2xl border border-violet-500/30 bg-white dark:bg-[#0E0C16] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-violet-600/15 text-violet-500 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  {guideLang === 'hi'
                    ? 'आपके प्रोजेक्ट के लिए 3 AI सुधार सुझाव'
                    : 'AI Suggestion Engine · 3 Next Improvements'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {guideLang === 'hi'
                    ? 'किसी भी सुझाव पर क्लिक करें — AI उसे सीधे आपके मौजूदा कोड में जोड़ देगा।'
                    : 'Click any suggestion to add that feature or design upgrade directly to your current project.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={suggestionsLoading || Boolean(busyAction)}
                onClick={() => void fetchCodingSuggestions({ bypassCache: true })}
                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${suggestionsLoading ? 'animate-spin' : ''}`} />
                <span>{guideLang === 'hi' ? 'नए सुझाव' : 'Refresh Ideas'}</span>
              </button>
              <button
                type="button"
                aria-label="Dismiss AI suggestions"
                onClick={() => {
                  setSuggestions([]);
                  setSuggestionsError(null);
                }}
                className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center justify-center text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {suggestionsError && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{guideLang === 'hi' ? suggestionsError.hindiMessage : suggestionsError.englishMessage}</span>
              </div>
              {suggestionsError.isRetryable && (
                <button
                  type="button"
                  disabled={suggestionsLoading}
                  onClick={() => void fetchCodingSuggestions({ bypassCache: true })}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {suggestionsLoading && suggestions.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] p-3.5 space-y-2 animate-pulse"
                >
                  <div className="h-4 w-20 rounded bg-slate-200 dark:bg-white/10" />
                  <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-white/10" />
                  <div className="h-8 w-full rounded bg-slate-200 dark:bg-white/10" />
                </div>
              ))}
            </div>
          ) : (
            suggestions.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {suggestions.map((sug) => {
                  const isApplying = applyingSuggestionId === sug.id;
                  const catBadge =
                    sug.category === 'design'
                      ? {
                          label: 'Design',
                          cls: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/30',
                          Icon: Palette,
                        }
                      : sug.category === 'ux'
                        ? {
                            label: 'UX',
                            cls: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
                            Icon: SlidersHorizontal,
                          }
                        : sug.category === 'performance'
                          ? {
                              label: 'Speed',
                              cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
                              Icon: Zap,
                            }
                          : {
                              label: 'Feature',
                              cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
                              Icon: Sparkles,
                            };
                  const CatIcon = catBadge.Icon;
                  return (
                    <div
                      key={sug.id}
                      onClick={() => {
                        if (!busyAction && !suggestionsLoading) handleApplySuggestion(sug);
                      }}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !busyAction && !suggestionsLoading) {
                          e.preventDefault();
                          handleApplySuggestion(sug);
                        }
                      }}
                      role="button"
                      tabIndex={busyAction ? -1 : 0}
                      aria-disabled={Boolean(busyAction)}
                      className={`group rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 text-left transition-all ${
                        isApplying
                          ? 'border-violet-500 bg-violet-600/15 ring-1 ring-violet-500/40'
                          : 'border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-[#141122] hover:border-violet-500/60 hover:bg-violet-600/5 cursor-pointer'
                      } ${busyAction && !isApplying ? 'opacity-60 pointer-events-none' : ''}`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${catBadge.cls}`}
                          >
                            <CatIcon className="w-3 h-3" />
                            <span>{catBadge.label}</span>
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPrompt(sug.prompt);
                            }}
                            className="text-[11px] font-semibold text-slate-400 hover:text-violet-500 px-1.5 py-0.5 rounded"
                          >
                            {guideLang === 'hi' ? 'एडिट' : 'Use text'}
                          </button>
                        </div>

                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                          {sug.title}
                        </div>
                        <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {sug.description}
                        </p>
                      </div>

                      <div className="pt-1 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between text-[11.5px] font-semibold text-violet-600 dark:text-violet-300">
                        <span>
                          {isApplying
                            ? guideLang === 'hi'
                              ? 'लागू किया जा रहा है…'
                              : 'Adding to project…'
                            : guideLang === 'hi'
                              ? 'प्रोजेक्ट में जोड़ें'
                              : 'Add to project'}
                        </span>
                        {isApplying ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </section>
      )}

      {/* Main Workspace Area */}
      {taskType === '3d-scene' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-2">
            <Suspense
              fallback={
                <div className="h-[470px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-950/60 flex items-center justify-center text-xs text-slate-300">
                  Loading 3D Three.js Workspace…
                </div>
              }
            >
              <ThreeGameWorkspace />
            </Suspense>
          </div>
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 h-[470px] flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Box className="w-4 h-4 text-violet-500" />
                <span>3D Game Code & Architecture</span>
              </h3>
              {textResponse && (
                <button
                  type="button"
                  onClick={() => void handleCopyAiOutput()}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 text-xs font-semibold inline-flex items-center gap-1"
                >
                  {copiedAiOut ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedAiOut ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto">
              {textResponse ? (
                <MarkdownRenderer content={textResponse} />
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {guideLang === 'hi'
                    ? 'बाएं पैनल में लाइव Three.js 3D Cyber Arena गेम खेलें (Arrow/WASD या नीचे के टच बटन से), या "3D Models" पर क्लिक करके 3D मॉडल देखें। नया 3D गेम कोड बनाने के लिए ऊपर प्रॉम्प्ट लिखें।'
                    : 'Play the live Three.js 3D Cyber Rover Arena on the left (use A/D + Space or Android touch controls), switch to 3D Models to inspect assets, or prompt Coding AI above to generate custom Three.js game code.'}
                </p>
              )}
            </div>
          </div>
        </div>
      ) : taskType === 'app-plan' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 flex flex-col gap-3">
            <h3 className="text-sm font-bold">
              {guideLang === 'hi' ? 'ऐप ब्लूप्रिंट स्टार्टर आइडियाज़' : 'Blueprint Starter Prompts'}
            </h3>
            <div className="space-y-2">
              {[
                'Multi-vendor Android & Web Marketplace with Firebase Auth, Firestore orders, and notifications',
                'EdTech Quiz & Study Tracker PWA with offline sync, flashcards, and teacher dashboard',
                'Clinic Appointment & Telehealth Booking App with role-based doctor/patient views',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setPrompt(sample)}
                  className="w-full text-left p-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-violet-500/40 bg-slate-50 dark:bg-[#141122] text-xs leading-relaxed"
                >
                  {sample}
                </button>
              ))}
            </div>
            <div className="mt-auto pt-2 flex items-center gap-2">
              <button
                type="button"
                disabled={!textResponse.trim()}
                onClick={() => downloadTextFile('blueprint.md', textResponse, 'text/markdown;charset=utf-8')}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download blueprint.md</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 min-h-[440px] max-h-[560px] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold">Generated App Blueprint</h3>
              {textResponse && (
                <button
                  type="button"
                  onClick={() => void handleCopyAiOutput()}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 text-xs font-semibold inline-flex items-center gap-1"
                >
                  {copiedAiOut ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedAiOut ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>
            {textResponse ? (
              <MarkdownRenderer content={textResponse} />
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {guideLang === 'hi'
                  ? 'ऊपर अपना ऐप आइडिया लिखें और "Generate Blueprint" दबाएं — आपको पूरा आर्किटेक्चर, डेटाबेस स्कीमा, API और Android रोडमैप मिलेगा।'
                  : 'Enter your app idea above and click Generate Blueprint for full architecture, database schema, API routes, and Android/PWA rollout milestones.'}
              </p>
            )}
          </div>
        </div>
      ) : (
        <>
          {!isFullscreen && editorAndPreviewGrid}

          {/* AI Notes / Explanation / Debug Diagnosis Panel */}
          {(textResponse || pendingDebugFix) && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-500" />
                  <span>AI Code Assistant Output</span>
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {pendingDebugFix && (
                    <button
                      type="button"
                      onClick={applyDebugFixToEditor}
                      className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                    >
                      Apply AI Fix to Editor
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopyAiOutput()}
                    className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-white/10 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    {copiedAiOut ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedAiOut ? 'Copied' : 'Copy Output'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTextResponse('');
                      setPendingDebugFix(null);
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
              <div className="max-h-[360px] overflow-y-auto">
                <MarkdownRenderer content={textResponse} />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
