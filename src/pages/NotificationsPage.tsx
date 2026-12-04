import React, { useMemo, useState } from 'react';
import { deleteDoc, doc } from 'firebase/firestore';
import { Bell, CheckCheck, Trash2, ArrowUpRight, Sparkles } from 'lucide-react';
import { db } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import type { PageRoute } from '../types/aayush';

export const NotificationsPage: React.FC = () => {
  const {
    user,
    notifications,
    unreadNotificationsCount,
    markNotificationRead,
    pushNotification,
    navigate,
  } = useApp();

  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const visible = useMemo(
    () => (filter === 'unread' ? notifications.filter((n) => !n.read) : notifications),
    [notifications, filter]
  );

  const markAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => markNotificationRead(n.id)));
  };

  const deleteNotification = async (id: string) => {
    if (!user || !user.emailVerified) return;
    await deleteDoc(doc(db, 'notifications', id)).catch(() => {});
  };

  const sendTestNotification = async () => {
    await pushNotification({
      title: 'AAYUSH AI Notification Ready',
      body: 'Real-time workspace alerts, workflow completions, and scheduled reminders appear here.',
      category: 'system',
      actionRoute: 'dashboard',
    });
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification('AAYUSH AI', { body: 'Test workspace notification active.' });
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-600/15 text-violet-500 flex items-center justify-center">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">Notifications Center</h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {unreadNotificationsCount} unread · {notifications.length} total
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void sendTestNotification()}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-500" />
            <span>Test Alert</span>
          </button>
          {unreadNotificationsCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="min-h-[38px] px-3.5 rounded-xl bg-violet-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Mark All Read</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2">
        {(['all', 'unread'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold capitalize ${
              filter === tab
                ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                : 'border-slate-200 dark:border-white/10 text-slate-500'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-10 text-center space-y-2">
          <Bell className="w-8 h-8 mx-auto text-violet-500 opacity-70" />
          <h3 className="text-sm font-bold">All Caught Up</h3>
          <p className="text-xs text-slate-500">
            Workflow completions, scheduled reminders, and community events will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((n) => (
            <div
              key={n.id}
              className={`rounded-2xl border p-4 flex flex-wrap items-start justify-between gap-3 ${
                n.read
                  ? 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16]'
                  : 'border-violet-500/40 bg-violet-600/5'
              }`}
            >
              <div className="space-y-1 max-w-xl">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase text-violet-500">{n.category}</span>
                  {!n.read && <span className="text-[10px] font-bold text-amber-500">NEW</span>}
                </div>
                <h3 className="text-sm font-bold">{n.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{n.body}</p>
              </div>

              <div className="flex items-center gap-1.5">
                {n.actionRoute && (
                  <button
                    type="button"
                    onClick={() => navigate(n.actionRoute as PageRoute)}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <span>Open</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(n.id)}
                    className="h-8 px-2.5 rounded-lg bg-violet-600/15 text-violet-600 dark:text-violet-300 text-xs font-semibold"
                  >
                    Mark Read
                  </button>
                )}
                {user && user.emailVerified && (
                  <button
                    type="button"
                    onClick={() => void deleteNotification(n.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    aria-label="Delete notification"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
