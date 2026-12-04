import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  GraduationCap,
  HelpCircle,
  Layers,
  BookOpen,
  Languages,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Volume2,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Calculator,
  Atom,
  CalendarDays,
  ClipboardCheck,
  Save,
} from 'lucide-react';
import { db } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import { formatStudioFriendlyError, parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';

type LearnMode =
  | 'tutor'
  | 'math'
  | 'science'
  | 'study_plan'
  | 'practice_test'
  | 'quiz'
  | 'flashcards'
  | 'summary'
  | 'translate';

interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface FlashcardItem {
  front: string;
  back: string;
  hint?: string;
}

export const LearningPage: React.FC = () => {
  const { user, canMakeFreeAiCall, trackUsage, logAppError } = useApp();

  const [mode, setMode] = useState<LearnMode>('tutor');
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [targetLanguage, setTargetLanguage] = useState('Hindi');

  const [textResult, setTextResult] = useState('');
  const [quizTitle, setQuizTitle] = useState('');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const [deckTitle, setDeckTitle] = useState('');
  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    if (!topic.trim()) {
      setError('Enter a subject, equation, question, or phrase to study.');
      return;
    }
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Free quota reached.');
      return;
    }

    setBusy(true);
    setError(null);
    setSavedNotice(null);
    setAudioUrl(null);
    const t0 = performance.now();

    try {
      const resp = await fetch(apiUrl('/api/ai/learning'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, topic, level, targetLanguage }),
      });
      const { data } = await parseApiJson<{
        mode?: string;
        text?: string;
        quiz?: { title?: string; questions?: QuizQuestion[] };
        flashcards?: { title?: string; cards?: FlashcardItem[] };
        model?: string;
        error?: string;
        code?: string;
      }>(resp);
      if (!resp.ok || !data) {
        throw new Error(
          formatStudioFriendlyError(data?.error || 'Learning request failed.', resp.status, data?.code)
        );
      }

      if (mode === 'quiz' && data.quiz) {
        setQuizTitle(data.quiz.title || topic);
        setQuestions(data.quiz.questions || []);
        setSelectedAnswers({});
        setQuizSubmitted(false);
      } else if (mode === 'flashcards' && data.flashcards) {
        setDeckTitle(data.flashcards.title || topic);
        setCards(data.flashcards.cards || []);
        setCardIndex(0);
        setFlipped(false);
      } else {
        setTextResult(data.text || '');
      }

      await trackUsage('learning', data.model || 'gemini-4-hydrogen', 'success', performance.now() - t0);
    } catch (err) {
      const msg = formatStudioFriendlyError(err);
      setError(msg);
      await trackUsage('learning', 'gemini-4-hydrogen', 'error', performance.now() - t0);
      await logAppError('learning', 'LEARNING_ERROR', msg);
    } finally {
      setBusy(false);
    }
  };

  const handlePronounce = async () => {
    const speakSource = textResult || topic;
    if (!speakSource.trim()) return;
    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      setError(gate.reason || 'Free quota reached.');
      return;
    }

    setSpeaking(true);
    setError(null);
    try {
      const resp = await fetch(apiUrl('/api/ai/audio/tts'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: speakSource.slice(0, 600),
          voice: 'Kore',
          style: 'Clear language teacher pronunciation',
        }),
      });
      const { data } = await parseApiJson<{ audioDataUrl?: string; error?: string; code?: string }>(resp);
      if (!resp.ok || !data?.audioDataUrl) {
        throw new Error(formatStudioFriendlyError(data?.error || 'Speech synthesis failed.', resp.status, data?.code));
      }
      setAudioUrl(data.audioDataUrl);
    } catch (err) {
      setError(formatStudioFriendlyError(err));
    } finally {
      setSpeaking(false);
    }
  };

  const saveStudyProgress = async () => {
    if (!user || !user.emailVerified) return;
    const summaryText =
      mode === 'quiz'
        ? `Quiz "${quizTitle}" Score: ${quizScore}/${questions.length}`
        : mode === 'flashcards'
          ? `Flashcard Deck "${deckTitle}" (${cards.length} cards)`
          : textResult;
    if (!summaryText.trim()) return;
    const fileId = `study_${Date.now()}`;
    await setDoc(doc(db, 'user_files', fileId), {
      userId: user.uid,
      fileName: `Study-${mode}-${topic.slice(0, 30) || 'Notes'}.md`,
      fileType: 'txt',
      toolSource: 'AI Learning',
      summary: summaryText.slice(0, 3800),
      contentPreview: summaryText.slice(0, 7500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setSavedNotice('Study session saved to My Files.');
  };

  const quizScore = questions.reduce(
    (sum, q, idx) => (selectedAnswers[idx] === q.correctIndex ? sum + 1 : sum),
    0
  );

  const isTextMode = !['quiz', 'flashcards'].includes(mode);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'tutor' as LearnMode, label: 'AI Tutor', icon: GraduationCap },
          { id: 'math' as LearnMode, label: 'Math Solver', icon: Calculator },
          { id: 'science' as LearnMode, label: 'Science Lab', icon: Atom },
          { id: 'study_plan' as LearnMode, label: 'Study Planner', icon: CalendarDays },
          { id: 'practice_test' as LearnMode, label: 'Practice Test', icon: ClipboardCheck },
          { id: 'quiz' as LearnMode, label: 'Interactive Quiz', icon: HelpCircle },
          { id: 'flashcards' as LearnMode, label: 'Flashcards', icon: Layers },
          { id: 'summary' as LearnMode, label: 'Study Summary', icon: BookOpen },
          { id: 'translate' as LearnMode, label: 'Language & Translation', icon: Languages },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                mode === item.id
                  ? 'border-violet-500 bg-violet-600 text-white'
                  : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] hover:bg-slate-50 dark:hover:bg-white/5'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleGenerate();
            }}
            placeholder={
              mode === 'math'
                ? 'Enter equation or word problem (e.g., Integrate x^2 * e^x dx)…'
                : mode === 'science'
                  ? 'Physics, Chemistry, or Biology question or experiment…'
                  : mode === 'study_plan'
                    ? 'Exam or skill goal + timeframe (e.g., 14-day Data Structures prep)…'
                    : mode === 'translate'
                      ? 'Enter a sentence or phrase to translate and learn…'
                      : 'Topic or question (e.g., Photosynthesis, Python recursion, UPSC Polity)…'
            }
            className="md:col-span-6 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
          />

          {mode === 'translate' ? (
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="md:col-span-3 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            >
              <option value="Hindi">To Hindi (हिन्दी)</option>
              <option value="Bhojpuri">To Bhojpuri (भोजपुरी)</option>
              <option value="English">To English</option>
              <option value="Spanish">To Spanish</option>
              <option value="French">To French</option>
              <option value="Japanese">To Japanese</option>
            </select>
          ) : (
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as 'beginner' | 'intermediate' | 'advanced')}
              className="md:col-span-3 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            >
              <option value="beginner">Beginner Level</option>
              <option value="intermediate">Intermediate Level</option>
              <option value="advanced">Advanced / Exam Prep</option>
            </select>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGenerate()}
            className="md:col-span-3 min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GraduationCap className="w-4 h-4" />}
            <span>{busy ? 'Generating…' : 'Start Learning'}</span>
          </button>
        </div>

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            {topic.trim() && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerate()}
                className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold"
              >
                Retry
              </button>
            )}
          </div>
        )}
      </div>

      {/* Quiz View */}
      {mode === 'quiz' && questions.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold">{quizTitle}</h3>
            <div className="flex items-center gap-2">
              {quizSubmitted && (
                <span className="px-3 py-1 rounded-lg bg-violet-600/15 text-violet-700 dark:text-violet-300 text-xs font-bold tabular-nums">
                  Score: {quizScore} / {questions.length}
                </span>
              )}
              {user && quizSubmitted && (
                <button
                  type="button"
                  onClick={() => void saveStudyProgress()}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Score</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-4">
            {questions.map((q, qIdx) => {
              const picked = selectedAnswers[qIdx];
              return (
                <div
                  key={qIdx}
                  className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#141122] space-y-2.5"
                >
                  <div className="text-sm font-semibold">
                    {qIdx + 1}. {q.question}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt, oIdx) => {
                      const isSelected = picked === oIdx;
                      const isCorrect = q.correctIndex === oIdx;
                      let stateCls = 'border-slate-200 dark:border-white/10 hover:border-violet-500/40';
                      if (quizSubmitted) {
                        if (isCorrect)
                          stateCls = 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
                        else if (isSelected)
                          stateCls = 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300';
                      } else if (isSelected) {
                        stateCls = 'border-violet-500 bg-violet-600/15 text-violet-700 dark:text-violet-300';
                      }
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          disabled={quizSubmitted}
                          onClick={() => setSelectedAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                          className={`text-left px-3 py-2.5 rounded-xl border text-xs font-medium transition-colors ${stateCls}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {quizSubmitted && (
                    <div className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                      <strong>Explanation:</strong> {q.explanation}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {!quizSubmitted && (
            <button
              type="button"
              onClick={() => setQuizSubmitted(true)}
              className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Check Answers</span>
            </button>
          )}
        </div>
      )}

      {/* Flashcards View */}
      {mode === 'flashcards' && cards.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">{deckTitle}</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Card {cardIndex + 1} of {cards.length}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="w-full min-h-[220px] p-6 rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-600/10 to-indigo-600/5 flex flex-col items-center justify-center text-center space-y-3 transition-colors hover:border-violet-500/60"
          >
            <span className="text-[11px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
              {flipped ? 'Answer' : 'Prompt — Tap to Flip'}
            </span>
            <p className="text-base sm:text-lg font-semibold max-w-xl">
              {flipped ? cards[cardIndex]?.back : cards[cardIndex]?.front}
            </p>
            {!flipped && cards[cardIndex]?.hint && (
              <span className="text-xs text-slate-500">Hint: {cards[cardIndex].hint}</span>
            )}
          </button>

          <div className="flex items-center justify-between">
            <button
              type="button"
              disabled={cardIndex === 0}
              onClick={() => {
                setCardIndex((i) => Math.max(0, i - 1));
                setFlipped(false);
              }}
              className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="min-h-[40px] px-4 rounded-xl bg-violet-600/15 text-violet-700 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Flip Card</span>
            </button>

            <button
              type="button"
              disabled={cardIndex >= cards.length - 1}
              onClick={() => {
                setCardIndex((i) => Math.min(cards.length - 1, i + 1));
                setFlipped(false);
              }}
              className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Text Output Modes */}
      {isTextMode && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 min-h-[260px] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-white/10">
            <h3 className="text-base font-bold">
              {mode === 'math'
                ? 'Step-by-Step Math Solver'
                : mode === 'science'
                  ? 'Science Assistant & Lab Explainer'
                  : mode === 'study_plan'
                    ? 'Personalized Study Planner'
                    : mode === 'practice_test'
                      ? 'Timed Practice Test & Answer Key'
                      : mode === 'summary'
                        ? 'Structured Study Guide'
                        : mode === 'translate'
                          ? 'Language Learning & Translation'
                          : 'Step-by-Step Tutor Lesson'}
            </h3>
            <div className="flex items-center gap-2">
              {user && textResult && (
                <button
                  type="button"
                  onClick={() => void saveStudyProgress()}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Progress</span>
                </button>
              )}
              {mode === 'translate' && textResult && (
                <button
                  type="button"
                  disabled={speaking}
                  onClick={() => void handlePronounce()}
                  className="h-8 px-3 rounded-lg bg-violet-600/15 text-violet-700 dark:text-violet-300 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {speaking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{speaking ? 'Synthesizing…' : 'Listen Pronunciation'}</span>
                </button>
              )}
            </div>
          </div>

          {savedNotice && <p className="text-xs text-emerald-500">{savedNotice}</p>}
          {audioUrl && <audio controls src={audioUrl} className="w-full" />}

          {busy ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Preparing personalized learning content…</span>
            </div>
          ) : textResult ? (
            <MarkdownRenderer content={textResult} />
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Pick a study mode above — Tutor, Math Solver, Science Lab, Study Planner, Practice Test, Quiz, or Flashcards.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
