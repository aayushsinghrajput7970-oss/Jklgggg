import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Upload,
  Sparkles,
  Download,
  AlertCircle,
  Loader2,
  ArrowUpDown,
  Table2,
  FileSpreadsheet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { extractXlsxAsCsv } from './DocumentStudioPage';
import { formatStudioFriendlyError, parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';

const SAMPLE_CSV = `Month,Revenue_USD,Expenses_USD,New_Customers,Support_Tickets
Jan,42000,26500,145,38
Feb,48500,27800,168,34
Mar,53200,29400,192,41
Apr,51000,28900,175,29
May,61800,31500,228,36
Jun,69400,33900,264,31`;

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

const CHART_COLORS = ['#7c3aed', '#6366f1', '#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#8b5cf6'];

export const DataAnalystPage: React.FC = () => {
  const { canMakeFreeAiCall, trackUsage, logAppError } = useApp();

  const [datasetName, setDatasetName] = useState('sample_revenue_metrics.csv');
  const [rawCsv, setRawCsv] = useState(SAMPLE_CSV);
  const [question, setQuestion] = useState('');
  const [chartType, setChartType] = useState<'bar' | 'line' | 'pie'>('bar');
  const [labelColIdx, setLabelColIdx] = useState(0);
  const [valueColIdx, setValueColIdx] = useState(1);
  const [sortColIdx, setSortColIdx] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const [aiAnalysis, setAiAnalysis] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => {
    const allRows = parseCsvRows(rawCsv);
    if (allRows.length === 0) return { headers: [] as string[], rows: [] as string[][] };
    const headers = allRows[0];
    const body = allRows.slice(1).map((r) => headers.map((_, idx) => r[idx] ?? ''));
    return { headers, rows: body };
  }, [rawCsv]);

  const numericColumns = useMemo(() => {
    if (parsed.headers.length === 0 || parsed.rows.length === 0) return [] as number[];
    return parsed.headers
      .map((_, colIdx) => {
        const nums = parsed.rows
          .map((r) => Number((r[colIdx] || '').replace(/[$,%\s]/g, '')))
          .filter((n) => Number.isFinite(n) && rNotEmpty(parsed.rows, colIdx));
        return nums.length >= Math.max(1, Math.floor(parsed.rows.length * 0.5)) ? colIdx : -1;
      })
      .filter((idx) => idx >= 0);
  }, [parsed]);

  function rNotEmpty(rows: string[][], colIdx: number) {
    return rows.some((r) => (r[colIdx] || '').trim() !== '');
  }

  const effectiveValueCol = numericColumns.includes(valueColIdx)
    ? valueColIdx
    : (numericColumns[0] ?? 1);
  const effectiveLabelCol = labelColIdx < parsed.headers.length ? labelColIdx : 0;

  const columnStats = useMemo(() => {
    return numericColumns.map((colIdx) => {
      const vals = parsed.rows
        .map((r) => Number((r[colIdx] || '').replace(/[$,%\s]/g, '')))
        .filter((n) => Number.isFinite(n));
      const sum = vals.reduce((a, b) => a + b, 0);
      const min = vals.length ? Math.min(...vals) : 0;
      const max = vals.length ? Math.max(...vals) : 0;
      const avg = vals.length ? sum / vals.length : 0;
      return {
        colIdx,
        name: parsed.headers[colIdx] || `Col ${colIdx + 1}`,
        count: vals.length,
        min,
        max,
        avg,
        sum,
      };
    });
  }, [numericColumns, parsed]);

  const sortedRows = useMemo(() => {
    if (sortColIdx === null) return parsed.rows;
    return [...parsed.rows].sort((a, b) => {
      const av = a[sortColIdx] ?? '';
      const bv = b[sortColIdx] ?? '';
      const an = Number(av.replace(/[$,%\s]/g, ''));
      const bn = Number(bv.replace(/[$,%\s]/g, ''));
      if (Number.isFinite(an) && Number.isFinite(bn) && av !== '' && bv !== '') {
        return sortAsc ? an - bn : bn - an;
      }
      return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
    });
  }, [parsed.rows, sortColIdx, sortAsc]);

  const chartSeries = useMemo(() => {
    return parsed.rows.slice(0, 12).map((r, i) => {
      const label = (r[effectiveLabelCol] || `Row ${i + 1}`).slice(0, 14);
      const rawVal = (r[effectiveValueCol] || '0').replace(/[$,%\s]/g, '');
      const val = Number(rawVal);
      return { label, value: Number.isFinite(val) ? val : 0 };
    });
  }, [parsed.rows, effectiveLabelCol, effectiveValueCol]);

  const handleFileUpload = async (file: File) => {
    setError(null);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xlsx')) {
        const csvText = await extractXlsxAsCsv(file);
        setRawCsv(csvText);
      } else {
        const txt = await file.text();
        setRawCsv(txt);
      }
      setDatasetName(file.name);
      setSortColIdx(null);
      setAiAnalysis('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse uploaded spreadsheet.');
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      setError('Upload a valid CSV/XLSX dataset or load the sample dataset first.');
      return;
    }
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Quota reached.');
      return;
    }

    setBusy(true);
    setError(null);
    const t0 = Date.now();

    const statsBlock = columnStats
      .map(
        (s) =>
          `- ${s.name}: count=${s.count}, min=${s.min.toFixed(2)}, max=${s.max.toFixed(2)}, avg=${s.avg.toFixed(2)}, sum=${s.sum.toFixed(2)}`
      )
      .join('\n');
    const sampleRows = [parsed.headers.join(','), ...parsed.rows.slice(0, 35).map((r) => r.join(','))].join('\n');
    const datasetSummary = `File: ${datasetName}\nTotal Rows: ${parsed.rows.length}\nColumns: ${parsed.headers.join(', ')}\n\nNumeric Column Stats:\n${statsBlock || 'No purely numeric columns detected.'}\n\nSample Rows:\n${sampleRows}`;

    try {
      const resp = await fetch(apiUrl('/api/ai/data-analyze'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ datasetSummary, question }),
      });
      const { data } = await parseApiJson<{ text?: string; model?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Data analysis failed.', resp.status, data?.code));
      }
      setAiAnalysis(data.text || '');
      await trackUsage('data_analyst', data.model || 'gemini-4-hydrogen', 'success', Date.now() - t0);
    } catch (err) {
      const msg = formatStudioFriendlyError(err);
      setError(msg);
      await logAppError('data_analyst', 'ANALYZE_ERROR', msg);
    } finally {
      setBusy(false);
    }
  };

  const downloadReport = () => {
    const statsLines = columnStats
      .map((s) => `- **${s.name}**: Min ${s.min}, Max ${s.max}, Avg ${s.avg.toFixed(2)}, Sum ${s.sum}`)
      .join('\n');
    const md = `# AAYUSH AI Data Analysis Report\nDataset: ${datasetName} (${parsed.rows.length} rows)\n\n## Numeric Summary\n${statsLines}\n\n## AI Insights\n${aiAnalysis || 'Run AI Insights to populate executive takeaways.'}\n`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${datasetName.replace(/\.[^.]+$/, '')}-report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxChartVal = Math.max(1, ...chartSeries.map((d) => Math.abs(d.value)));
  const totalPieVal = Math.max(
    1,
    chartSeries.reduce((acc, d) => acc + Math.max(0, d.value), 0)
  );

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-600/15 text-violet-500 flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">AI Data Analyst</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Upload CSV or Excel (.xlsx), inspect live summary stats & SVG charts, and ask Gemini for grounded insights.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5">
            <Upload className="w-4 h-4 text-violet-500" />
            <span>Upload CSV / XLSX</span>
            <input
              type="file"
              accept=".csv,.xlsx,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileUpload(f);
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setRawCsv(SAMPLE_CSV);
              setDatasetName('sample_revenue_metrics.csv');
              setSortColIdx(null);
            }}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4 text-violet-500" />
            <span>Load Sample CSV</span>
          </button>
          <button
            type="button"
            onClick={downloadReport}
            className="min-h-[40px] px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>Export .MD</span>
          </button>
        </div>
      </div>

      {columnStats.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {columnStats.slice(0, 4).map((s) => (
            <div
              key={s.colIdx}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4"
            >
              <div className="text-xs text-slate-500 truncate">{s.name}</div>
              <div className="mt-1 text-xl font-bold tabular-nums">{s.sum.toLocaleString()}</div>
              <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                Avg {s.avg.toFixed(1)} · Min {s.min} · Max {s.max}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Interactive SVG Chart */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Interactive SVG Visualization</h3>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={effectiveLabelCol}
                onChange={(e) => setLabelColIdx(Number(e.target.value))}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
              >
                {parsed.headers.map((h, i) => (
                  <option key={i} value={i}>
                    Label: {h}
                  </option>
                ))}
              </select>
              <select
                value={effectiveValueCol}
                onChange={(e) => setValueColIdx(Number(e.target.value))}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
              >
                {numericColumns.map((idx) => (
                  <option key={idx} value={idx}>
                    Metric: {parsed.headers[idx]}
                  </option>
                ))}
              </select>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/10 p-0.5">
                {(['bar', 'line', 'pie'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setChartType(t)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize ${
                      chartType === t ? 'bg-violet-600 text-white' : 'text-slate-500'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {chartSeries.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-xs text-slate-500">
              No numeric rows available to plot.
            </div>
          ) : chartType === 'bar' ? (
            <svg viewBox="0 0 600 260" className="w-full h-[250px]" role="img" aria-label="Bar chart">
              <line x1="40" y1="220" x2="585" y2="220" stroke="currentColor" strokeOpacity="0.18" />
              {chartSeries.map((d, i) => {
                const bw = Math.max(16, Math.floor(510 / Math.max(1, chartSeries.length)) - 10);
                const x = 48 + i * (520 / Math.max(1, chartSeries.length));
                const h = Math.max(4, Math.round((Math.abs(d.value) / maxChartVal) * 180));
                const y = 220 - h;
                return (
                  <g key={i}>
                    <rect x={x} y={y} width={bw} height={h} rx="6" fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    <text x={x + bw / 2} y={y - 6} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.8">
                      {d.value.toLocaleString()}
                    </text>
                    <text x={x + bw / 2} y={238} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.65">
                      {d.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          ) : chartType === 'line' ? (
            <svg viewBox="0 0 600 260" className="w-full h-[250px]" role="img" aria-label="Line chart">
              <line x1="40" y1="220" x2="585" y2="220" stroke="currentColor" strokeOpacity="0.18" />
              {(() => {
                const pts = chartSeries.map((d, i) => {
                  const x =
                    chartSeries.length === 1
                      ? 300
                      : 55 + (i / (chartSeries.length - 1)) * 500;
                  const y = 215 - (Math.abs(d.value) / maxChartVal) * 175;
                  return { ...d, x, y };
                });
                const poly = pts.map((p) => `${p.x},${p.y}`).join(' ');
                return (
                  <>
                    <polyline fill="none" stroke="#8b5cf6" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={poly} />
                    {pts.map((p, i) => (
                      <g key={i}>
                        <circle cx={p.x} cy={p.y} r="5" fill="#7c3aed" stroke="#ffffff" strokeWidth="1.5" />
                        <text x={p.x} y={p.y - 10} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.8">
                          {p.value.toLocaleString()}
                        </text>
                        <text x={p.x} y={238} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.65">
                          {p.label}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
              <svg viewBox="0 0 220 220" className="w-48 h-48 shrink-0" role="img" aria-label="Pie chart">
                {(() => {
                  let accAngle = -Math.PI / 2;
                  return chartSeries.map((d, i) => {
                    const slice = (Math.max(0, d.value) / totalPieVal) * Math.PI * 2;
                    const x1 = 110 + 90 * Math.cos(accAngle);
                    const y1 = 110 + 90 * Math.sin(accAngle);
                    const endAngle = accAngle + slice;
                    const x2 = 110 + 90 * Math.cos(endAngle);
                    const y2 = 110 + 90 * Math.sin(endAngle);
                    const largeArc = slice > Math.PI ? 1 : 0;
                    const pathData = `M 110 110 L ${x1} ${y1} A 90 90 0 ${largeArc} 1 ${x2} ${y2} Z`;
                    accAngle = endAngle;
                    return <path key={i} d={pathData} fill={CHART_COLORS[i % CHART_COLORS.length]} stroke="#0E0C16" strokeWidth="1.5" />;
                  });
                })()}
              </svg>
              <div className="grid grid-cols-2 gap-2 text-xs flex-1 w-full">
                {chartSeries.map((d, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-white/[0.03]">
                    <span className="truncate font-medium" style={{ color: CHART_COLORS[i % CHART_COLORS.length] }}>
                      ■ {d.label}
                    </span>
                    <span className="font-mono tabular-nums">{d.value.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* AI Insights Form */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
          <h3 className="text-sm font-bold">Ask AAYUSH AI About This Dataset</h3>
          <form onSubmit={(e) => void handleAnalyze(e)} className="space-y-3">
            <textarea
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. Highlight top growth months, profit margin trends, and anomalies…"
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
              <span>{busy ? 'Analyzing Dataset…' : 'Generate Grounded AI Insights'}</span>
            </button>
          </form>

          {aiAnalysis && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#141122] border border-slate-200 dark:border-white/10 max-h-[260px] overflow-y-auto">
              <MarkdownRenderer content={aiAnalysis} />
            </div>
          )}
        </div>
      </div>

      {/* Interactive Sortable Table + Raw CSV Editor */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Table2 className="w-4 h-4 text-violet-500" />
            <h3 className="text-sm font-bold">
              {datasetName} ({parsed.rows.length} rows)
            </h3>
          </div>
          <span className="text-xs text-slate-500">Click any column header to sort</span>
        </div>

        <div className="overflow-x-auto max-h-[320px] border border-slate-200 dark:border-white/10 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-white/[0.04] border-b border-slate-200 dark:border-white/10">
              <tr>
                {parsed.headers.map((h, i) => (
                  <th key={i} className="p-3 font-semibold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        if (sortColIdx === i) setSortAsc((p) => !p);
                        else {
                          setSortColIdx(i);
                          setSortAsc(true);
                        }
                      }}
                      className="inline-flex items-center gap-1 hover:text-violet-500"
                    >
                      <span>{h}</span>
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {sortedRows.slice(0, 100).map((r, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                  {r.map((cell, cIdx) => (
                    <td key={cIdx} className="p-3 font-mono tabular-nums whitespace-nowrap">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
