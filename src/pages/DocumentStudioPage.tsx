import React, { useState } from 'react';
import JSZip from 'jszip';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  FileText,
  Upload,
  Sparkles,
  Download,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  FilePlus2,
  Image as ImageIcon,
  ArrowRightLeft,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { formatStudioFriendlyError, parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';
import type { SupportedLanguage, UserFileRecord } from '../types/aayush';

type DocAction = 'summarize' | 'analyze' | 'qa' | 'translate' | 'create' | 'resume' | 'invoice' | 'ebook' | 'ocr';

export async function extractXlsxAsCsv(file: File): Promise<string> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const parser = new DOMParser();

  // Shared strings table
  const sharedStrings: string[] = [];
  const sstFile = zip.file('xl/sharedStrings.xml');
  if (sstFile) {
    const sstXml = await sstFile.async('string');
    const sstDoc = parser.parseFromString(sstXml, 'application/xml');
    Array.from(sstDoc.getElementsByTagName('si')).forEach((si) => {
      const texts = Array.from(si.getElementsByTagName('t')).map((t) => t.textContent || '');
      sharedStrings.push(texts.join(''));
    });
  }

  const sheetFile = zip.file('xl/worksheets/sheet1.xml');
  if (!sheetFile) throw new Error('Could not locate xl/worksheets/sheet1.xml in this XLSX workbook.');

  const sheetXml = await sheetFile.async('string');
  const sheetDoc = parser.parseFromString(sheetXml, 'application/xml');
  const rows = Array.from(sheetDoc.getElementsByTagName('row'));
  const lines: string[] = [];

  for (const row of rows.slice(0, 500)) {
    const cells = Array.from(row.getElementsByTagName('c'));
    const values = cells.map((cell) => {
      const tAttr = cell.getAttribute('t');
      const vNode = cell.getElementsByTagName('v')[0];
      const raw = vNode?.textContent ?? '';
      let val = raw;
      if (tAttr === 's') {
        const idx = Number(raw);
        val = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : raw;
      } else if (tAttr === 'inlineStr') {
        val = cell.getElementsByTagName('t')[0]?.textContent ?? '';
      }
      const escaped = val.replace(/"/g, '""');
      return escaped.includes(',') || escaped.includes('\n') ? `"${escaped}"` : escaped;
    });
    if (values.some((v) => v.length > 0)) lines.push(values.join(','));
  }

  return lines.join('\n') || 'Empty spreadsheet.';
}

export const DocumentStudioPage: React.FC = () => {
  const { user, publicProfile, canMakeFreeAiCall, trackUsage, logAppError, setAuthModalOpen } = useApp();

  const [action, setAction] = useState<DocAction>('summarize');
  const [language, setLanguage] = useState<SupportedLanguage>(publicProfile?.preferredLanguage || 'auto');
  const [prompt, setPrompt] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState<UserFileRecord['fileType']>('txt');
  const [textContent, setTextContent] = useState('');
  const [inlineData, setInlineData] = useState<{ base64: string; mimeType: string } | null>(null);

  const [output, setOutput] = useState('');
  const [convertFormat, setConvertFormat] = useState<'html' | 'txt' | 'json' | 'csv'>('html');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const extractDocxText = async (file: File): Promise<string> => {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const docXmlFile = zip.file('word/document.xml');
    if (!docXmlFile) {
      throw new Error('Could not locate word/document.xml inside this DOCX file.');
    }
    const xmlText = await docXmlFile.async('string');
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
    const paragraphs = Array.from(xmlDoc.getElementsByTagName('w:p'));
    const extracted = paragraphs
      .map((p) => {
        const runs = Array.from(p.getElementsByTagName('w:t'));
        return runs.map((t) => t.textContent || '').join('');
      })
      .filter((line) => line.trim().length > 0)
      .join('\n\n');
    return extracted || 'No readable text found in DOCX.';
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setSavedMsg(null);

    if (file.size > 7 * 1024 * 1024) {
      setError('Uploaded file must be under 7 MB for Free-First inline processing.');
      return;
    }

    const lower = file.name.toLowerCase();
    setFileName(file.name);

    try {
      if (lower.endsWith('.docx')) {
        const extracted = await extractDocxText(file);
        setFileType('docx');
        setTextContent(extracted.slice(0, 60000));
        setInlineData(null);
        return;
      }

      if (lower.endsWith('.xlsx')) {
        const csvText = await extractXlsxAsCsv(file);
        setFileType('txt');
        setTextContent(csvText.slice(0, 60000));
        setInlineData(null);
        return;
      }

      if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv') || lower.endsWith('.json')) {
        const rawText = await file.text();
        setFileType('txt');
        setTextContent(rawText.slice(0, 60000));
        setInlineData(null);
        return;
      }

      if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result || '');
          const base64 = res.includes(',') ? res.split(',')[1] : res;
          setFileType('pdf');
          setInlineData({ base64, mimeType: 'application/pdf' });
          setTextContent('');
        };
        reader.readAsDataURL(file);
        return;
      }

      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result || '');
          const base64 = res.includes(',') ? res.split(',')[1] : res;
          setFileType('image');
          setInlineData({ base64, mimeType: file.type });
          setTextContent('');
        };
        reader.readAsDataURL(file);
        return;
      }

      setError('Supported formats: PDF, DOCX, XLSX, TXT, MD, CSV, JSON, PNG, JPG, or WEBP.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse document.');
    }
  };

  const handleRun = async () => {
    const templateMode = action === 'create' || action === 'resume' || action === 'invoice' || action === 'ebook';
    if (!templateMode && !textContent.trim() && !inlineData && !prompt.trim()) {
      setError('Upload a PDF, DOCX, XLSX, TXT, or image, or enter text/instructions.');
      return;
    }
    if (templateMode && !prompt.trim() && !textContent.trim()) {
      setError('Describe the details for the document you want AAYUSH AI to create.');
      return;
    }

    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Free quota reached.');
      return;
    }

    setBusy(true);
    setError(null);
    setSavedMsg(null);
    const t0 = performance.now();

    try {
      const resp = await fetch(apiUrl('/api/ai/document'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          prompt,
          textContent,
          fileData: inlineData?.base64 || '',
          mimeType: inlineData?.mimeType || '',
          language,
        }),
      });
      const { data } = await parseApiJson<{ text?: string; model?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data) {
        throw new Error(
          formatStudioFriendlyError(data?.error || 'Document processing failed.', resp.status, data?.code)
        );
      }

      setOutput(data.text || '');
      await trackUsage('document', data.model || 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      const msg = formatStudioFriendlyError(err);
      setError(msg);
      await trackUsage('document', 'gemini-4-hydrogen', 'error', performance.now() - t0);
      await logAppError('document', 'DOCUMENT_ERROR', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = (ext: 'md' | 'txt' | 'doc') => {
    if (!output) return;
    const baseName = (fileName ? fileName.replace(/\.[^/.]+$/, '') : 'aayush-document') + `-output.${ext}`;
    const mime =
      ext === 'doc'
        ? 'application/msword;charset=utf-8'
        : ext === 'md'
          ? 'text/markdown;charset=utf-8'
          : 'text/plain;charset=utf-8';
    const blob = new Blob([output], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = baseName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConvertAndDownload = () => {
    const source = output || textContent;
    if (!source.trim()) {
      setError('Upload a file or generate output first to convert formats.');
      return;
    }
    let converted = source;
    let mime = 'text/plain;charset=utf-8';
    if (convertFormat === 'html') {
      const escaped = source.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      converted = `<!doctype html><html><head><meta charset="utf-8"><title>${fileName || 'AAYUSH Document'}</title><style>body{font-family:system-ui,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;line-height:1.65;white-space:pre-wrap;}</style></head><body>${escaped}</body></html>`;
      mime = 'text/html;charset=utf-8';
    } else if (convertFormat === 'json') {
      const lines = source.split(/\r?\n/).filter((l) => l.trim().length > 0);
      converted = JSON.stringify({ fileName: fileName || 'document', lines, raw: source }, null, 2);
      mime = 'application/json;charset=utf-8';
    } else if (convertFormat === 'csv') {
      const lines = source.split(/\r?\n/);
      converted = ['line_number,text', ...lines.map((l, idx) => `${idx + 1},"${l.replace(/"/g, '""')}"`)].join('\n');
      mime = 'text/csv;charset=utf-8';
    }
    const blob = new Blob([converted], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aayush-converted-${Date.now()}.${convertFormat}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveToFiles = async () => {
    if (!output) return;
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    setSaving(true);
    setError(null);
    const fileId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, 'user_files', fileId), {
        userId: user.uid,
        fileName: (fileName || `${action}-${new Date().toLocaleDateString()}`).slice(0, 140),
        fileType: ['create', 'resume', 'invoice', 'ebook'].includes(action) ? 'txt' : fileType,
        toolSource: 'Document Studio',
        summary: output.slice(0, 3900),
        contentPreview: (textContent || prompt || output).slice(0, 7800),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSavedMsg('Saved to My Files.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `user_files/${fileId}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Document & File Suite</h2>
            <span className="text-[11px] text-slate-500">PDF · DOCX · XLSX · OCR</span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'summarize' as DocAction, label: 'Summarize' },
              { id: 'analyze' as DocAction, label: 'Analyze' },
              { id: 'qa' as DocAction, label: 'Ask Q&A' },
              { id: 'translate' as DocAction, label: 'Translate' },
              { id: 'ocr' as DocAction, label: 'OCR Scan' },
              { id: 'resume' as DocAction, label: 'Resume' },
              { id: 'invoice' as DocAction, label: 'Invoice' },
              { id: 'ebook' as DocAction, label: 'E-book' },
              { id: 'create' as DocAction, label: 'Draft New' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setAction(item.id)}
                className={`min-h-[36px] px-2 rounded-xl border text-xs font-semibold transition-colors ${
                  action === item.id
                    ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                    : 'border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <label className="w-full min-h-[52px] px-4 rounded-xl border border-dashed border-violet-500/40 bg-violet-600/5 hover:bg-violet-600/10 flex items-center justify-center gap-2 text-xs font-semibold text-violet-700 dark:text-violet-300 cursor-pointer transition-colors">
            <Upload className="w-4 h-4" />
            <span>{fileName ? `Loaded: ${fileName}` : 'Upload PDF, DOCX, XLSX, TXT, CSV, or Image'}</span>
            <input
              type="file"
              accept=".pdf,.docx,.xlsx,.txt,.md,.csv,.json,image/*"
              className="hidden"
              onChange={(e) => void handleFileUpload(e)}
            />
          </label>

          {inlineData && (
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-100 dark:bg-white/5 text-xs">
              <span className="inline-flex items-center gap-2 truncate">
                {fileType === 'image' ? <ImageIcon className="w-4 h-4 text-violet-500" /> : <FileText className="w-4 h-4 text-violet-500" />}
                <span className="truncate font-medium">{fileName}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setInlineData(null);
                  setFileName('');
                }}
                className="text-rose-500 hover:underline shrink-0 ml-2"
              >
                Remove
              </button>
            </div>
          )}

          {!['create', 'resume', 'invoice', 'ebook'].includes(action) && (
            <label className="block">
              <span className="text-xs font-medium text-slate-500">Or Paste Document / Spreadsheet Text</span>
              <textarea
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                rows={4}
                placeholder="Extracted DOCX/XLSX/TXT text appears here, or paste text directly…"
                className="mt-1 w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-mono"
              />
            </label>
          )}

          <label className="block">
            <span className="text-xs font-medium text-slate-500">
              {action === 'resume'
                ? 'Name, Role, Skills & Experience'
                : action === 'invoice'
                  ? 'Client, Line Items, Prices & Currency'
                  : action === 'ebook'
                    ? 'E-book Topic, Chapters & Audience'
                    : action === 'create'
                      ? 'Document Brief & Outline'
                      : action === 'translate'
                        ? 'Target Language & Tone Notes (uses selected language)'
                        : action === 'ocr'
                          ? 'OCR Extraction Focus (Optional)'
                          : action === 'qa'
                            ? 'Question About This File'
                            : 'Custom Instructions (Optional)'}
            </span>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder={
                action === 'resume'
                  ? 'e.g., Full-Stack React & Node developer, 3 yrs experience, B.Tech CSE…'
                  : action === 'invoice'
                    ? 'e.g., Web Design ₹25,000 + Hosting ₹3,000 for Sharma Traders…'
                    : action === 'ebook'
                      ? 'e.g., Beginner Guide to AI Productivity in 5 short chapters…'
                      : 'Enter instructions or questions…'
              }
              className="mt-1 w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-500">Output Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            >
              <option value="auto">Auto Detect (EN / HI / BHO)</option>
              <option value="en">English</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="bho">Bhojpuri (भोजपुरी)</option>
            </select>
          </label>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRun()}
            className="w-full min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : action === 'create' ? (
              <FilePlus2 className="w-4 h-4" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{busy ? 'Processing…' : 'Run Document AI'}</span>
          </button>

          {/* Local File Format Converter */}
          <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <ArrowRightLeft className="w-3.5 h-3.5 text-violet-500" />
              <span>Instant Local Format Converter</span>
            </div>
            <div className="flex gap-2">
              <select
                value={convertFormat}
                onChange={(e) => setConvertFormat(e.target.value as 'html' | 'txt' | 'json' | 'csv')}
                className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
              >
                <option value="html">Convert to HTML</option>
                <option value="txt">Convert to Plain TXT</option>
                <option value="json">Convert to JSON</option>
                <option value="csv">Convert to CSV</option>
              </select>
              <button
                type="button"
                onClick={handleConvertAndDownload}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-white/5"
              >
                Convert & Download
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 flex flex-col min-h-[480px]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-white/10">
            <h2 className="text-base font-bold">Document Output & Export</h2>
            <div className="flex flex-wrap items-center gap-2">
              {output && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveToFiles()}
                    className="h-8 px-3 rounded-lg border border-violet-500/30 bg-violet-600/10 text-violet-700 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? 'Saving…' : 'Save'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload('md')}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.MD</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload('txt')}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.TXT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload('doc')}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.DOC</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {savedMsg && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedMsg}</span>
            </div>
          )}

          <div className="flex-1 pt-4 overflow-y-auto">
            {busy ? (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Processing with Gemini…</span>
              </div>
            ) : output ? (
              <MarkdownRenderer content={output} />
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Upload PDF, DOCX, XLSX, TXT, or scanned images — or generate resumes, invoices, e-books, and OCR text extractions.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
