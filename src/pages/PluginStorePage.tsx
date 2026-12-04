import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Plug, CheckCircle2, Lock, AlertCircle, RefreshCw, ArrowUpRight } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';
import type { InstalledPluginRecord, PageRoute } from '../types/aayush';

interface ServerIntegration {
  id: string;
  name: string;
  status: string;
  note: string;
}

const CATALOG_PLUGINS: Array<{
  pluginId: string;
  name: string;
  description: string;
  permissions: string[];
  route: PageRoute;
}> = [
  {
    pluginId: 'web_research_grounding',
    name: 'Web Search & URL Grounding',
    description: 'Connects Gemini 4 Hydrogen with live Google Search citations and URL inspection.',
    permissions: ['web.search', 'url.read'],
    route: 'research',
  },
  {
    pluginId: 'data_chart_engine',
    name: 'CSV / XLSX Data & Charting Engine',
    description: 'Parses spreadsheets client-side, calculates KPIs, and renders SVG bar/line/pie charts.',
    permissions: ['files.read', 'charts.render'],
    route: 'data-analyst',
  },
  {
    pluginId: 'threejs_3d_inspector',
    name: 'Three.js WebGL 3D Inspector',
    description: 'Interactive PBR 3D viewport with orbit controls and procedural studio lighting.',
    permissions: ['webgl.render'],
    route: 'coding-studio',
  },
  {
    pluginId: 'canvas_image_editor',
    name: 'Canvas Studio & Chroma Remover',
    description: 'Sharpen filters, chroma-key background removal, logo maker, and WebP/JPEG compression.',
    permissions: ['canvas.edit', 'files.export'],
    route: 'image-studio',
  },
  {
    pluginId: 'mindmap_slide_studio',
    name: 'Mind Map, Flowchart & Slide Deck',
    description: 'Interactive SVG mind map trees, Mermaid flowcharts, and multi-slide deck exports.',
    permissions: ['creator.generate'],
    route: 'creator-tools',
  },
  {
    pluginId: 'ics_calendar_bridge',
    name: 'Local .ICS Calendar Exporter',
    description: 'Exports reminders and workflow blocks as standard RFC-5545 .ics calendar invites.',
    permissions: ['notifications.write', 'calendar.export'],
    route: 'workflows',
  },
];

export const PluginStorePage: React.FC = () => {
  const { user, setAuthModalOpen, navigate } = useApp();
  const [integrations, setIntegrations] = useState<ServerIntegration[]>([]);
  const [installed, setInstalled] = useState<InstalledPluginRecord[]>([]);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadServerIntegrations = async () => {
    setLoadingStatus(true);
    try {
      const resp = await fetch(apiUrl('/api/config/options'));
      if (resp.ok) {
        const { data } = await parseApiJson<{ integrations?: ServerIntegration[] }>(resp);
        setIntegrations(Array.isArray(data?.integrations) ? data.integrations : []);
      }
    } catch {
      // Keep previous list on network failure
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void loadServerIntegrations();
  }, []);

  useEffect(() => {
    if (!user) {
      setInstalled([]);
      return;
    }
    const q = query(collection(db, 'installed_plugins'), where('userId', '==', user.uid), limit(30));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setInstalled(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InstalledPluginRecord, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'installed_plugins')
    );
    return () => unsub();
  }, [user]);

  const toggleInstall = async (item: (typeof CATALOG_PLUGINS)[number]) => {
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    setBusyId(item.pluginId);
    const existing = installed.find((p) => p.pluginId === item.pluginId);
    try {
      if (existing) {
        await updateDoc(doc(db, 'installed_plugins', existing.id), {
          enabled: !existing.enabled,
          permissions: item.permissions,
          updatedAt: serverTimestamp(),
        });
      } else {
        const docId = `plug_${user.uid.slice(0, 12)}_${item.pluginId}`;
        await setDoc(doc(db, 'installed_plugins', docId), {
          userId: user.uid,
          pluginId: item.pluginId,
          name: item.name.slice(0, 80),
          enabled: true,
          permissions: item.permissions,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'installed_plugins');
    } finally {
      setBusyId(null);
    }
  };

  const uninstallPlugin = async (recId: string) => {
    await deleteDoc(doc(db, 'installed_plugins', recId)).catch(() => {});
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-600/15 text-violet-500 flex items-center justify-center">
            <Plug className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">Plugin Store & Live Integrations</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage workspace capabilities and inspect honest server API & OAuth connection states.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadServerIntegrations()}
          className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
          <span>Refresh Live Status</span>
        </button>
      </div>

      {/* Server Integration Status Matrix */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
        <h3 className="text-sm font-bold">Platform API & External Service Status</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {integrations.map((intg) => (
            <div
              key={intg.id}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] flex items-center justify-between gap-3"
            >
              <div>
                <div className="font-semibold text-sm">{intg.name}</div>
                <div className="text-slate-500 mt-0.5">{intg.note}</div>
              </div>
              <div className="shrink-0 inline-flex items-center gap-1.5 font-semibold">
                {intg.status === 'connected' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400">Connected</span>
                  </>
                ) : intg.status === 'disabled_free_first' ? (
                  <>
                    <Lock className="w-4 h-4 text-amber-500" />
                    <span className="text-amber-600 dark:text-amber-400">Coming Soon (Paid Tier)</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-slate-400" />
                    <span className="text-slate-500">Coming Soon (OAuth)</span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Workspace Plugins */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold">Workspace Capability Modules</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {CATALOG_PLUGINS.map((item) => {
            const rec = installed.find((p) => p.pluginId === item.pluginId);
            const active = rec ? rec.enabled : true;
            return (
              <div
                key={item.pluginId}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold">{item.name}</h4>
                    <span className={`text-[11px] font-semibold ${active ? 'text-emerald-500' : 'text-slate-400'}`}>
                      {rec ? (rec.enabled ? 'Enabled' : 'Paused') : 'Built-in'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{item.description}</p>
                  <div className="text-[11px] font-mono text-slate-500">
                    Scopes: {item.permissions.join(', ')}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => navigate(item.route)}
                    className="text-xs font-semibold text-violet-600 dark:text-violet-400 inline-flex items-center gap-1 hover:underline"
                  >
                    <span>Open Studio</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <div className="flex items-center gap-1.5">
                    {rec && (
                      <button
                        type="button"
                        onClick={() => void uninstallPlugin(rec.id)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] text-slate-500 hover:text-rose-500"
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === item.pluginId}
                      onClick={() => void toggleInstall(item)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        rec?.enabled
                          ? 'bg-slate-200 dark:bg-white/10'
                          : 'bg-violet-600 text-white'
                      }`}
                    >
                      {rec ? (rec.enabled ? 'Pause' : 'Enable') : 'Pin to Profile'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
