import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Users,
  Plus,
  Heart,
  MessageCircle,
  Flag,
  Ban,
  Copy,
  Check,
  Search,
  X,
  Send,
  ArrowUpRight,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import type { BlockedUserRecord, CommunityComment, CommunityPost } from '../types/aayush';

export const CommunityPage: React.FC = () => {
  const { user, publicProfile, setAuthModalOpen, navigate, pushNotification } = useApp();

  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [blocked, setBlocked] = useState<BlockedUserRecord[]>([]);
  const [category, setCategory] = useState<'all' | CommunityPost['category']>('all');
  const [search, setSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<CommunityPost['category']>('prompt');
  const [newDesc, setNewDesc] = useState('');
  const [newPayload, setNewPayload] = useState('');

  const [activeCommentsPost, setActiveCommentsPost] = useState<CommunityPost | null>(null);
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [commentText, setCommentText] = useState('');

  const [reportTarget, setReportTarget] = useState<CommunityPost | null>(null);
  const [reportReason, setReportReason] = useState('');

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'community_posts'), where('status', '==', 'published'), limit(80));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPost, 'id'>) }));
        list.sort((a, b) => {
          const at = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
          const bt = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
          return bt - at;
        });
        setPosts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'community_posts')
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) {
      setBlocked([]);
      return;
    }
    const q = query(collection(db, 'blocked_users'), where('userId', '==', user.uid), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => setBlocked(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BlockedUserRecord, 'id'>) }))),
      () => {}
    );
    return () => unsub();
  }, [user]);

  useEffect(() => {
    if (!activeCommentsPost) {
      setComments([]);
      return;
    }
    const q = query(
      collection(db, 'community_posts', activeCommentsPost.id, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => setComments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityComment, 'id'>) }))),
      () => {}
    );
    return () => unsub();
  }, [activeCommentsPost]);

  const blockedUids = useMemo(() => new Set(blocked.map((b) => b.blockedUid)), [blocked]);

  const filteredPosts = useMemo(() => {
    return posts.filter((p) => {
      if (blockedUids.has(p.authorId)) return false;
      if (category !== 'all' && p.category !== category) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.authorName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [posts, blockedUids, category, search]);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    if (!newTitle.trim() || !newDesc.trim() || !newPayload.trim()) return;
    try {
      const postId = `post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await setDoc(doc(db, 'community_posts', postId), {
        authorId: user.uid,
        authorName: (publicProfile?.displayName || user.displayName || 'AAYUSH Member').slice(0, 80),
        title: newTitle.trim().slice(0, 120),
        category: newCategory,
        description: newDesc.trim().slice(0, 500),
        payload: newPayload.trim().slice(0, 6000),
        status: 'published',
        likesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCreateOpen(false);
      setNewTitle('');
      setNewDesc('');
      setNewPayload('');
      setNotice('Published to Community Hub.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'community_posts');
    }
  };

  const handleToggleLike = async (post: CommunityPost) => {
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    const likeRef = doc(db, 'community_posts', post.id, 'likes', user.uid);
    const postRef = doc(db, 'community_posts', post.id);
    const likeSnap = await getDoc(likeRef);
    const batch = writeBatch(db);

    if (likeSnap.exists()) {
      batch.delete(likeRef);
      batch.update(postRef, {
        likesCount: Math.max(0, (post.likesCount || 0) - 1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(likeRef, { userId: user.uid, createdAt: serverTimestamp() });
      batch.update(postRef, {
        likesCount: (post.likesCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCommentsPost) return;
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    if (!commentText.trim()) return;
    const cid = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await setDoc(doc(db, 'community_posts', activeCommentsPost.id, 'comments', cid), {
      userId: user.uid,
      authorName: (publicProfile?.displayName || user.displayName || 'User').slice(0, 80),
      text: commentText.trim().slice(0, 600),
      createdAt: serverTimestamp(),
    });
    setCommentText('');
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    if (reportReason.trim().length < 3) return;
    const rid = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await setDoc(doc(db, 'abuse_reports', rid), {
      reporterId: user.uid,
      targetType: 'community_post',
      targetId: reportTarget.id,
      reason: reportReason.trim().slice(0, 500),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setReportTarget(null);
    setReportReason('');
    setNotice('Report submitted to platform moderators.');
  };

  const handleBlockAuthor = async (post: CommunityPost) => {
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    if (post.authorId === user.uid) return;
    const bid = `blk_${user.uid.slice(0, 10)}_${post.authorId.slice(0, 10)}`;
    await setDoc(doc(db, 'blocked_users', bid), {
      userId: user.uid,
      blockedUid: post.authorId,
      blockedName: post.authorName.slice(0, 80),
      createdAt: serverTimestamp(),
    });
    await pushNotification({
      title: 'Author Blocked',
      body: `Posts from ${post.authorName} are now hidden from your feed.`,
      category: 'community',
    });
    setNotice(`Blocked ${post.authorName}.`);
  };

  const copyPayload = async (post: CommunityPost) => {
    await navigator.clipboard.writeText(post.payload);
    setCopiedId(post.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-600/15 text-violet-500 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold">AI Community & Template Hub</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Share prompts, AI agents, workflows, and templates with likes, comments, and moderation controls.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!user || !user.emailVerified) setAuthModalOpen(true);
            else setCreateOpen(true);
          }}
          className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>Publish Template</span>
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Search & Categories */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'prompt', 'agent', 'workflow', 'template'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border ${
                category === c
                  ? 'border-violet-500 bg-violet-600/15 text-violet-600 dark:text-violet-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-500'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="relative min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search community posts…"
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] text-xs"
          />
        </div>
      </div>

      {createOpen && (
        <form
          onSubmit={(e) => void handleCreatePost(e)}
          className="rounded-2xl border border-violet-500/30 bg-white dark:bg-[#0E0C16] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Publish to Community</h3>
            <button type="button" onClick={() => setCreateOpen(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              maxLength={120}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Template or prompt title"
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as CommunityPost['category'])}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            >
              <option value="prompt">Prompt</option>
              <option value="agent">AI Agent</option>
              <option value="workflow">Workflow</option>
              <option value="template">Studio Template</option>
            </select>
          </div>
          <input
            type="text"
            required
            maxLength={500}
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Short description of what this achieves…"
            className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
          />
          <textarea
            required
            rows={4}
            maxLength={6000}
            value={newPayload}
            onChange={(e) => setNewPayload(e.target.value)}
            placeholder="Paste the prompt, system instructions, or template text…"
            className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
          />
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-xl bg-violet-600 text-white text-xs font-semibold"
          >
            Publish Now
          </button>
        </form>
      )}

      {filteredPosts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-10 text-center text-xs text-slate-500">
          No community templates match your filter yet. Publish the first prompt or agent above!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPosts.map((post) => (
            <div
              key={post.id}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="uppercase font-semibold text-violet-500">{post.category}</span>
                  <span>by {post.authorName}</span>
                </div>
                <h3 className="text-base font-bold">{post.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">{post.description}</p>
                <pre className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 text-[11px] font-mono line-clamp-4 whitespace-pre-wrap">
                  {post.payload}
                </pre>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleLike(post)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs inline-flex items-center gap-1 hover:text-rose-500 tabular-nums"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    <span>{post.likesCount || 0}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveCommentsPost(post)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs inline-flex items-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Discuss</span>
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void copyPayload(post)}
                    title="Copy prompt/payload"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-violet-500"
                  >
                    {copiedId === post.id ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void copyPayload(post);
                      navigate('chat');
                    }}
                    title="Copy & open Chat"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-violet-500"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportTarget(post)}
                    title="Report post"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500"
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                  {user && post.authorId !== user.uid && (
                    <button
                      type="button"
                      onClick={() => void handleBlockAuthor(post)}
                      title="Block author"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    >
                      <Ban className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Comments Drawer */}
      {activeCommentsPost && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#110E1C] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold truncate">Comments · {activeCommentsPost.title}</h3>
              <button type="button" onClick={() => setActiveCommentsPost(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {comments.length === 0 ? (
                <p className="text-xs text-slate-500">No comments yet. Start the discussion!</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] text-xs">
                    <div className="font-bold">{c.authorName}</div>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5">{c.text}</p>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={(e) => void handleAddComment(e)} className="flex gap-2">
              <input
                type="text"
                maxLength={600}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a helpful comment…"
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
              <button
                type="submit"
                className="px-4 rounded-xl bg-violet-600 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Post</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleReport(e)}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#110E1C] p-6 space-y-4"
          >
            <h3 className="text-base font-bold">Report Community Content</h3>
            <p className="text-xs text-slate-500">Reporting &ldquo;{reportTarget.title}&rdquo;</p>
            <textarea
              required
              minLength={3}
              maxLength={500}
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Explain why this violates community safety or spam rules…"
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="min-h-[38px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold"
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
