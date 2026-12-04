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
import {
  Workflow,
  Plus,
  Play,
  Trash2,
  Bell,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  Lock,
  Loader2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { formatStudioFriendlyError, parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';
import type { WorkflowRecord } from '../types/aayush';

interface WorkflowStep {
  title: string;
  action: 'ai_brief' | 'reminder' | 'checklist';
  prompt: string;
}

const WORKFLOW_TEMPLATES: Array<{
  name: string;
  triggerType: WorkflowRecord['triggerType'];
  steps: WorkflowStep[];
}> = [
  {
    name: 'Morning Executive Briefing',
    triggerType: 'schedule',
    steps: [
      { title: 'Prioritize Top 3 Daily Goals', action: 'ai_brief', prompt: 'Draft a crisp 3-bullet priority framework for a productive engineering & study day.' },
      { title: 'Dispatch Morning Notification', action: 'reminder', prompt: 'Morning briefing ready in AAYUSH AI.' },
    ],
  },
  {
    name: 'Focused Study Sprint (45m)',
    triggerType: 'reminder',
    steps: [
      { title: 'Generate Active Recall Prompts', action: 'ai_brief', prompt: 'List 3 rapid active recall study techniques for mastering technical concepts in 45 minutes.' },
      { title: 'Schedule Break Alert', action: 'reminder', prompt: 'Study sprint checkpoint: take a 10-minute hydration break.' },
    ],
  },
  {
    name: 'Content Pipeline Launcher',
    triggerType: 'manual',
    steps: [
      { title: 'Generate Hook & Outline', action: 'ai_brief', prompt: 'Write 3 punchy social/video hooks for launching a new AI productivity workflow.' },
      { title: 'Review Checklist', action: 'checklist', prompt: 'Verify thumbnail, captions, and schedule.' },
    ],
  },
];

export const WorkflowsPage: React.FC = () => {
  const { user, canMakeFreeAiCall, trackUsage, pushNotification, setAuthModalOpen } = useApp();

  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [name, setName] = useState('');
  const [triggerType, setTriggerType] = useState<WorkflowRecord['triggerType']>('manual');
  const [stepPrompt, setStepPrompt] = useState('');
  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderTime, setReminderTime] = useState(() => {
    const d = new Date(Date.now() + 3600_000);
    return d.toISOString().slice(0, 16);
  });

  const [confirmRun, setConfirmRun] = useState<WorkflowRecord | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    if (!user) {
      setWorkflows([]);
      return;
    }
    const q = query(collection(db, 'workflows'), where('userId', '==', user.uid), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkflowRecord, 'id'>) }));
        list.sort((a, b) => {
          const at = (a.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          const bt = (b.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          return bt - at;
        });
        setWorkflows(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'workflows')
    );
    return () => unsub();
  }, [user]);

  const requestNotifPermission = async () => {
    if (typeof Notification === 'undefined') {
      setNotifPerm('unsupported');
      return;
    }
    const res = await Notification.requestPermission();
    setNotifPerm(res);
  };

  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !stepPrompt.trim()) {
      setError('Enter a workflow name and prompt/action.');
      return;
    }
    const steps: WorkflowStep[] = [
      { title: 'AI Execution Step', action: 'ai_brief', prompt: stepPrompt.trim() },
      { title: 'Workspace Alert', action: 'reminder', prompt: `Workflow "${name.trim()}" completed.` },
    ];
    const id = `wf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (!user || !user.emailVerified) {
      setWorkflows((prev) => [
        {
          id,
          userId: 'guest',
          name: name.trim().slice(0, 100),
          triggerType,
          stepsJson: JSON.stringify(steps),
          status: 'active',
        },
        ...prev,
      ]);
      setName('');
      setStepPrompt('');
      setNotice('Workflow added locally (sign in with verified account for cloud sync).');
      return;
    }

    try {
      await setDoc(doc(db, 'workflows', id), {
        userId: user.uid,
        name: name.trim().slice(0, 100),
        triggerType,
        stepsJson: JSON.stringify(steps).slice(0, 12000),
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setName('');
      setStepPrompt('');
      setNotice('Workflow saved to Firestore.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create workflow.');
      handleFirestoreError(err, OperationType.CREATE, 'workflows');
    }
  };

  const loadTemplate = async (tpl: (typeof WORKFLOW_TEMPLATES)[number]) => {
    const id = `wf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (!user || !user.emailVerified) {
      setWorkflows((prev) => [
        {
          id,
          userId: 'guest',
          name: tpl.name,
          triggerType: tpl.triggerType,
          stepsJson: JSON.stringify(tpl.steps),
          status: 'active',
        },
        ...prev,
      ]);
      return;
    }
    try {
      await setDoc(doc(db, 'workflows', id), {
        userId: user.uid,
        name: tpl.name.slice(0, 100),
        triggerType: tpl.triggerType,
        stepsJson: JSON.stringify(tpl.steps),
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNotice(`Loaded template "${tpl.name}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'workflows');
    }
  };

  const executeWorkflow = async (wf: WorkflowRecord) => {
    setConfirmRun(null);
    setRunningId(wf.id);
    setError(null);
    setNotice(null);
    const t0 = Date.now();

    let steps: WorkflowStep[] = [];
    try {
      steps = JSON.parse(wf.stepsJson) as WorkflowStep[];
    } catch {
      steps = [{ title: 'Run Workflow', action: 'ai_brief', prompt: wf.name }];
    }

    const aiStep = steps.find((s) => s.action === 'ai_brief');
    let summaryText = `Executed ${steps.length} steps successfully.`;

    if (aiStep) {
      const gate = canMakeFreeAiCall();
      if (!gate.allowed) {
        setError(gate.reason || 'Quota reached.');
        setRunningId(null);
        return;
      }
      try {
        const resp = await fetch(apiUrl('/api/ai/studio-tools'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tool: 'daily_life', prompt: aiStep.prompt, language: 'auto' }),
        });
        const { data } = await parseApiJson<{ text?: string; model?: string; error?: string; code?: string }>(resp);
        if (!resp.ok || !data) {
          throw new Error(formatStudioFriendlyError(data?.error || 'Workflow step failed.', resp.status, data?.code));
        }
        summaryText = (data.text || summaryText).slice(0, 950);
        await trackUsage('workflows', data.model || 'gemini-4-hydrogen', 'success', Date.now() - t0);
      } catch (err) {
        setError(formatStudioFriendlyError(err));
        setRunningId(null);
        return;
      }
    }

    const runAt = new Date().toISOString();
    if (user && user.emailVerified && wf.userId === user.uid) {
      await updateDoc(doc(db, 'workflows', wf.id), {
        lastRunAt: runAt,
        lastRunSummary: summaryText.slice(0, 1000),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    } else {
      setWorkflows((prev) =>
        prev.map((item) => (item.id === wf.id ? { ...item, lastRunAt: runAt, lastRunSummary: summaryText } : item))
      );
    }

    await pushNotification({
      title: `Workflow Completed: ${wf.name}`,
      body: summaryText.slice(0, 220),
      category: 'workflow',
      actionRoute: 'workflows',
    });

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(`AAYUSH AI: ${wf.name}`, { body: summaryText.slice(0, 120) });
    }
    setNotice(`Workflow "${wf.name}" finished and logged to Notifications.`);
    setRunningId(null);
  };

  const handleScheduleReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderTitle.trim()) return;
    await pushNotification({
      title: `Reminder Scheduled: ${reminderTitle.trim()}`,
      body: `Scheduled for ${new Date(reminderTime).toLocaleString()}. Download .ICS to add to your calendar app.`,
      category: 'reminder',
      actionRoute: 'notifications',
    });
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification('AAYUSH AI Reminder Set', { body: reminderTitle.trim() });
    }
    setNotice(`Reminder logged in Notifications. You can also export the .ICS calendar file below.`);
    setReminderTitle('');
  };

  const downloadIcs = () => {
    const start = new Date(reminderTime);
    const end = new Date(start.getTime() + 30 * 60_000);
    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//AAYUSH AI//Workflows//EN',
      'BEGIN:VEVENT',
      `UID:aayush-${Date.now()}@aayushai.local`,
      `DTSTAMP:${fmt(new Date())}`,
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${(reminderTitle || 'AAYUSH AI Reminder').replace(/\n/g, ' ')}`,
      'DESCRIPTION:Scheduled via AAYUSH AI Workflows & Tasks',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aayush-reminder.ics';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (wf: WorkflowRecord) => {
    if (!user || wf.userId !== user.uid) {
      setWorkflows((prev) => prev.filter((item) => item.id !== wf.id));
      return;
    }
    await deleteDoc(doc(db, 'workflows', wf.id)).catch(() => {});
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-600/15 text-violet-500 flex items-center justify-center">
            <Workflow className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">AI Automation & Workflows</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Build multi-step AI workflows, set workspace reminders, and export .ICS calendar invites.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void requestNotifPermission()}
          className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Bell className="w-4 h-4 text-violet-500" />
          <span>Browser Alerts: {notifPerm}</span>
        </button>
      </div>

      {(!user || !user.emailVerified) && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-200">
          <span className="flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            Sign in with a verified account to persist workflows across devices.
          </span>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="px-3.5 py-1.5 rounded-lg bg-violet-600 text-white font-semibold"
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
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={(e) => void handleCreateWorkflow(e)}
          className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4"
        >
          <h3 className="text-sm font-bold">Create Custom Workflow</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Workflow name (e.g. Daily Code Audit)"
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />
            <select
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as WorkflowRecord['triggerType'])}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            >
              <option value="manual">Manual Trigger</option>
              <option value="reminder">Reminder Trigger</option>
              <option value="schedule">Scheduled Routine</option>
            </select>
          </div>
          <textarea
            rows={3}
            value={stepPrompt}
            onChange={(e) => setStepPrompt(e.target.value)}
            placeholder="Describe the AI step to run when this workflow launches…"
            className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
          />
          <button
            type="submit"
            className="min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Save Workflow</span>
          </button>
        </form>

        <form
          onSubmit={(e) => void handleScheduleReminder(e)}
          className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Task Reminder & .ICS Calendar Export</h3>
            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
              Google Calendar Sync · Coming Soon
            </span>
          </div>
          <input
            type="text"
            value={reminderTitle}
            onChange={(e) => setReminderTitle(e.target.value)}
            placeholder="Task or reminder title…"
            className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
          />
          <label className="block">
            <span className="text-xs text-slate-500 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> Date & Time
            </span>
            <input
              type="datetime-local"
              value={reminderTime}
              onChange={(e) => setReminderTime(e.target.value)}
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Log Reminder</span>
            </button>
            <button
              type="button"
              onClick={downloadIcs}
              className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-violet-500" />
              <span>Download .ICS Event</span>
            </button>
          </div>
        </form>
      </div>

      {/* Preset Templates */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
        <h3 className="text-sm font-bold">Ready-to-Use Workflow Templates</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {WORKFLOW_TEMPLATES.map((tpl) => (
            <div key={tpl.name} className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] flex flex-col justify-between gap-3">
              <div>
                <div className="text-sm font-bold">{tpl.name}</div>
                <div className="text-[11px] text-slate-500 mt-0.5 capitalize">
                  Trigger: {tpl.triggerType} · {tpl.steps.length} steps
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadTemplate(tpl)}
                className="h-9 px-3 rounded-lg bg-violet-600/15 text-violet-600 dark:text-violet-300 text-xs font-semibold"
              >
                + Add Template
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Saved Workflows */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold">Your Workflows ({workflows.length})</h3>
        {workflows.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-8 text-center text-xs text-slate-500">
            Create a custom workflow or add a template above to automate multi-step tasks.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {workflows.map((wf) => (
              <div key={wf.id} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold">{wf.name}</h4>
                    <div className="text-[11px] text-slate-500 capitalize">
                      {wf.triggerType} · {wf.status}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDelete(wf)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    aria-label={`Delete ${wf.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {wf.lastRunSummary && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300 max-h-28 overflow-y-auto whitespace-pre-wrap">
                    {wf.lastRunSummary}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-500">
                    {wf.lastRunAt ? `Last run: ${new Date(wf.lastRunAt).toLocaleTimeString()}` : 'Never run yet'}
                  </span>
                  <button
                    type="button"
                    disabled={runningId === wf.id}
                    onClick={() => setConfirmRun(wf)}
                    className="h-9 px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {runningId === wf.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    <span>Run Workflow</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {confirmRun && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#110E1C] p-6 space-y-4">
            <div className="flex items-center gap-2 text-amber-500">
              <ShieldAlert className="w-5 h-5" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Confirm Workflow Execution</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Run <strong>{confirmRun.name}</strong> now? This will execute its AI action step using your Free-First daily quota and push a completion alert to Notifications.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRun(null)}
                className="min-h-[38px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeWorkflow(confirmRun)}
                className="min-h-[38px] px-4 rounded-xl bg-violet-600 text-white text-xs font-semibold"
              >
                Confirm & Run
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
