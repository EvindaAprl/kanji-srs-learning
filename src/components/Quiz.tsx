import { useState, useRef, useEffect, useCallback } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { db, auth } from '../firebase';
import { doc, writeBatch } from 'firebase/firestore';
import toast, { Toaster } from 'react-hot-toast';
import * as wanakana from 'wanakana';
import { verifyMeaning, verifyReading, checkInvertedAnswer, computeNextStreakUpdate, mergeDailyActivity } from '../utils/srs';
import { CurriculumItem, syncAbsenceAndQuotaState } from '../utils/curriculum';
import { toRomajiReading, useRomajiPreference } from '../utils/kana';
import MnemonicDrawer from './MnemonicDrawer';
import { KanaChartModal, KanaTableButton } from './KanaHelpers';

interface QuizTask {
  item: CurriculumItem;
  questionType: 'meaning' | 'reading';
  mistakeCount: number;
}

export default function Quiz() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isShaking, setIsShaking] = useState(false);

  // Initial queue constructed from lesson items
  const [queue, setQueue] = useState<QuizTask[]>(() => {
    const rawItems: CurriculumItem[] = state?.items || [];
    const tasks: QuizTask[] = [];
    rawItems.forEach(item => {
      tasks.push({ item, questionType: 'meaning', mistakeCount: 0 });
      tasks.push({ item, questionType: 'reading', mistakeCount: 0 });
    });
    return tasks;
  });

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [totalQuestions] = useState(() => (state?.items?.length || 0) * 2);

  // Inspection / Evaluation State for wrong answers
  const [evaluationState, setEvaluationState] = useState<'idle' | 'wrong' | 'correct'>('idle');
  const [expectedDisplay, setExpectedDisplay] = useState('');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isKanaModalOpen, setIsKanaModalOpen] = useState(false);
  const [showRomaji] = useRomajiPreference();
  const totalCorrectRef = useRef(0);
  const totalMistakesRef = useRef(0);
  const itemMistakesRef = useRef<Map<string, number>>(new Map());

  // Focus input automatically
  useEffect(() => {
    if (evaluationState === 'idle' && !isCompleted && !isSaving) {
      inputRef.current?.focus();
    }
  }, [currentIndex, queue, evaluationState, isCompleted, isSaving]);

  // Proceed to next question after wrong answer review
  const proceedToNext = useCallback(() => {
    if (evaluationState !== 'wrong') return;

    const currentTask = queue[currentIndex];
    const updatedTask: QuizTask = {
      ...currentTask,
      mistakeCount: currentTask.mistakeCount + 1
    };

    setQueue(prevQueue => [...prevQueue, updatedTask]);
    setAnswer('');
    setEvaluationState('idle');
    setIsDrawerOpen(false);
    setCurrentIndex(prev => prev + 1);
  }, [evaluationState, queue, currentIndex]);

  // Keyboard shortcut listener for F (toggle drawer) and Space/Enter (proceed when wrong)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isKanaModalOpen) return;

      // If user is reviewing a wrong answer:
      if (evaluationState === 'wrong') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          proceedToNext();
          return;
        }
      }

      // F key toggles drawer (when evaluating wrong answer)
      if ((e.key === 'f' || e.key === 'F') && evaluationState === 'wrong') {
        e.preventDefault();
        setIsDrawerOpen(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [evaluationState, proceedToNext, isKanaModalOpen]);

  // Keyboard shortcut listener on completion: Enter goes back to Dashboard
  useEffect(() => {
    if (isCompleted || queue.length === 0 || !queue[currentIndex]) {
      const handleCompleteKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          navigate('/dashboard');
        }
      };
      window.addEventListener('keydown', handleCompleteKeyDown);
      return () => window.removeEventListener('keydown', handleCompleteKeyDown);
    }
  }, [isCompleted, queue, currentIndex, navigate]);

  if (isSaving) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500 mb-4"></div>
        <p className="text-gray-400 text-sm">Menyimpan hasil kuis ke database...</p>
      </div>
    );
  }

  if (isCompleted || queue.length === 0 || !queue[currentIndex]) {
    // If finished or no items in queue
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center p-4 sm:p-6 text-center">
        <div className="bg-gray-900 border border-gray-800 rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-sm sm:max-w-md w-full shadow-2xl">
          <div className="text-5xl sm:text-6xl mb-3 sm:mb-4">🎉</div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2 sm:mb-3 text-white">Kuis Selesai!</h1>
          <p className="text-gray-400 mb-6 text-xs sm:text-sm leading-relaxed">
            Semua item telah dikuasai dan sekarang siap untuk di-review di tab <span className="text-purple-400 font-semibold">Review</span>.
          </p>
          <button
            autoFocus
            onClick={() => navigate('/dashboard')}
            className="w-full py-3 sm:py-3.5 bg-blue-600 hover:bg-blue-500 focus:ring-4 focus:ring-blue-400/50 text-white font-bold rounded-xl sm:rounded-2xl transition-all shadow-lg shadow-blue-900/30 text-sm sm:text-base cursor-pointer outline-none"
          >
            Kembali ke Dashboard
          </button>
        </div>
      </div>
    );
  }

  const currentTask = queue[currentIndex];
  const { item, questionType } = currentTask;
  const isKanji = item.type === 'kanji';
  const displayChar = isKanji ? item.kanji : item.word;

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (evaluationState === 'wrong') return;
    let val = e.target.value;
    if (questionType === 'reading') {
      val = wanakana.toKana(val, { IMEMode: true });
    }
    setAnswer(val);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (evaluationState === 'wrong') {
      proceedToNext();
      return;
    }

    const trimmed = answer.trim();
    if (!trimmed) {
      toast('Silakan ketik jawaban terlebih dahulu', { icon: '⚠️', duration: 800 });
      inputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);

    let isCorrect = false;
    let typoWarning = false;
    let expected = '';

    if (questionType === 'meaning') {
      const res = verifyMeaning(item.meaning, trimmed);
      isCorrect = res.isCorrect;
      typoWarning = res.isTypo;
      expected = item.meaning.slice(0, 2).join(', ');
    } else {
      const res = verifyReading(item, trimmed);
      isCorrect = res.isCorrect;
      expected = res.validReadings.length > 0 
        ? res.validReadings.join(', ')
        : (item.reading?.join(', ') || item.kunyomi?.join(', ') || item.onyomi?.join(', ') || '');
    }

    setExpectedDisplay(expected);

    if (isCorrect) {
      setEvaluationState('correct');
      if (typoWarning) {
        toast('Hampir tepat, jawaban diterima! 👌', {
          icon: '👌',
          duration: 1500,
          style: {
            background: '#1f2937',
            color: '#facc15',
            border: '1px solid #ca8a04',
          }
        });
      } else {
        toast.success('Mantap, jawabanmu benar! 🎉', { duration: 1500 });
      }

      setCompletedCount(prev => prev + 1);
      totalCorrectRef.current += 1;

      // Brief transition
      setTimeout(async () => {
        setAnswer('');
        setEvaluationState('idle');
        setIsDrawerOpen(false);

        if (currentIndex + 1 < queue.length) {
          setCurrentIndex(prev => prev + 1);
          setIsSubmitting(false);
        } else {
          // Entire quiz completed! Atomically commit all items in state.items + user quota counters
          setIsSaving(true);
          try {
            if (auth.currentUser && state?.items && state.items.length > 0) {
              const profile = await syncAbsenceAndQuotaState(auth.currentUser.uid);
              const batch = writeBatch(db);
              const nowIso = new Date().toISOString();
              const batchItems: CurriculumItem[] = state.items;

              batchItems.forEach((curItem: CurriculumItem) => {
                const mistakes = itemMistakesRef.current.get(curItem.id) ?? 0;
                const itemAccuracy = Math.round((2 / (2 + mistakes)) * 100);
                const progressRef = doc(db, 'users', auth.currentUser!.uid, 'progress', curItem.id);
                batch.set(progressRef, {
                  itemId: curItem.id,
                  status: 'learning',
                  stage: 1,
                  paceMultiplier: 1.0,
                  isLeech: false,
                  correctStreak: 1,
                  incorrectStreak: 0,
                  accuracy: itemAccuracy,
                  nextReview: nowIso,
                  lastReviewedAt: nowIso,
                  hasPassedReview: false,
                  reviewCount: 0,
                  mistakeCount: 0,
                  recentMistakes: 0
                }, { merge: true });
              });

              const totalAttempts = totalCorrectRef.current + totalMistakesRef.current;
              const quizAccuracy = totalAttempts > 0
                ? Math.round((totalCorrectRef.current / totalAttempts) * 100)
                : 100;
              const isFirstSession =
                profile.totalLessonBatchesCompleted === 0 && profile.reviewsCountInWindow === 0;
              const nextSessionAccuracy = isFirstSession
                ? quizAccuracy
                : Math.min(100, Math.max(0, Math.round(profile.sessionAccuracy * 0.5 + quizAccuracy * 0.5)));

              const isKanjiBatch = batchItems[0]?.type === 'kanji';
              const nextStreak = computeNextStreakUpdate(
                profile.streakCount,
                profile.lastStudyDate,
                new Date()
              );
              const nextDailyActivity = mergeDailyActivity(
                profile.dailyActivity,
                nextStreak.lastStudyDate,
                batchItems.length
              );
              const userRef = doc(db, 'users', auth.currentUser.uid);
              batch.set(userRef, {
                lastActiveAt: nowIso,
                lastLessonAt: nowIso,
                lessonsCountInWindow: profile.lessonsCountInWindow + batchItems.length,
                lessonBatchesInWindow: profile.lessonBatchesInWindow + 1,
                totalLessonBatchesCompleted: profile.totalLessonBatchesCompleted + 1,
                consecutiveKanjiBatches: isKanjiBatch ? profile.consecutiveKanjiBatches + 1 : 0,
                sessionAccuracy: nextSessionAccuracy,
                streakCount: nextStreak.streakCount,
                lastStudyDate: nextStreak.lastStudyDate,
                dailyActivity: nextDailyActivity
              }, { merge: true });

              await batch.commit();
            }
          } catch (err) {
            console.error('Failed saving quiz batch progress:', err);
            toast.error('Gagal menyimpan progres kuis', { duration: 1500 });
          } finally {
            setIsSaving(false);
            setIsCompleted(true);
            setIsSubmitting(false);
          }
        }
      }, 300);
    } else {
      // Check if user accidentally entered inverted answer (Meaning when Reading requested, or vice-versa)
      const inverted = checkInvertedAnswer(questionType, item, trimmed);
      if (inverted.isInverted) {
        setIsSubmitting(false);
        setIsShaking(true);
        setAnswer('');
        toast(inverted.message, {
          icon: '⚠️',
          duration: 1500
        });
        setTimeout(() => {
          setIsShaking(false);
          inputRef.current?.focus();
        }, 500);
        return;
      }

      // Wrong answer: enter evaluation mode and open Mnemonic Drawer
      totalMistakesRef.current += 1;
      itemMistakesRef.current.set(item.id, (itemMistakesRef.current.get(item.id) ?? 0) + 1);
      setEvaluationState('wrong');
      setIsDrawerOpen(true);
      setIsSubmitting(false);
      toast.error('Sayang sekali, masih kurang tepat! 😢', { duration: 1500 });
    }
  };

  const isMeaning = questionType === 'meaning';

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center py-4 sm:py-6 px-3 sm:px-6 overflow-y-auto">
      <Toaster position="top-center" />

      {/* Progress & Header */}
      <div className="w-full max-w-sm sm:max-w-md lg:max-w-lg flex flex-wrap items-center justify-between gap-2 mb-2.5 sm:mb-4 px-1">
        <Link to="/dashboard" className="text-xs sm:text-sm text-gray-400 hover:text-white transition-colors whitespace-nowrap">
          ✕ Keluar Kuis
        </Link>
        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <KanaTableButton onClick={() => setIsKanaModalOpen(true)} />
          <span className="text-[11px] sm:text-xs text-gray-400 font-mono whitespace-nowrap">
            Progres: {completedCount} / {totalQuestions}
          </span>
          <span className={`text-[10px] sm:text-xs px-2 sm:px-2.5 py-0.5 rounded-full font-bold uppercase ${
            isKanji ? 'bg-indigo-900/60 text-indigo-300' : 'bg-purple-900/60 text-purple-300'
          }`}>
            {isKanji ? 'Kanji' : 'Kosakata'}
          </span>
        </div>
      </div>

      {/* Quiz Card with Thin Border */}
      <div className={`w-full max-w-sm sm:max-w-md lg:max-w-lg bg-gray-900 border transition-all rounded-2xl sm:rounded-3xl p-4 sm:p-5 lg:p-7 shadow-2xl flex flex-col items-center ${
        evaluationState === 'wrong'
          ? 'border-red-600/60 shadow-red-950/40 ring-1 ring-red-600/40'
          : evaluationState === 'correct'
          ? 'border-emerald-500/60 shadow-emerald-950/40'
          : isMeaning
          ? 'border-blue-500/40 shadow-blue-950/20'
          : 'border-emerald-500/40 shadow-emerald-950/20'
      }`}>
        {/* Question Type Banner */}
        <div className={`w-full py-1.5 sm:py-2 px-3 sm:px-4 rounded-xl mb-2.5 sm:mb-4 text-center font-bold tracking-wider uppercase text-xs sm:text-sm border ${
          isMeaning
            ? 'bg-blue-600/20 text-blue-400 border-blue-500/30'
            : 'bg-emerald-600/20 text-emerald-400 border-emerald-500/30'
        }`}>
          {isKanji ? 'Kanji' : 'Kosakata'} · {isMeaning ? 'Arti' : 'Cara Baca'}
        </div>

        {/* Kanji / Word Display */}
        <div className="my-1.5 sm:my-3 lg:my-4">
          <h2 className="text-5xl sm:text-6xl lg:text-8xl font-bold tracking-wider text-white select-none">
            {displayChar}
          </h2>
        </div>

        {/* Answer Form */}
        <form onSubmit={handleSubmit} className="w-full flex flex-col gap-2.5 sm:gap-3.5 mt-1">
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              autoFocus
              value={answer}
              onChange={handleInputChange}
              disabled={isSubmitting || evaluationState === 'wrong'}
              className={`w-full py-2.5 sm:py-3 lg:py-3.5 px-3.5 sm:px-4 rounded-xl sm:rounded-2xl text-lg sm:text-xl lg:text-2xl text-center font-medium placeholder-gray-400 focus:outline-none transition-all shadow-inner ${
                isShaking
                  ? 'ring-2 ring-amber-500 border-2 border-amber-500 bg-amber-950/30 text-amber-200'
                  : evaluationState === 'wrong'
                  ? 'bg-red-950/50 text-red-200 border-2 border-red-500'
                  : evaluationState === 'correct'
                  ? 'bg-emerald-950/50 text-emerald-200 border-2 border-emerald-500'
                  : isMeaning
                  ? 'bg-gray-100 text-gray-900 focus:ring-4 focus:ring-blue-500'
                  : 'bg-gray-100 text-gray-900 focus:ring-4 focus:ring-emerald-500'
              }`}
              placeholder={
                isMeaning
                  ? 'Ketik arti dalam Bahasa Indonesia...'
                  : 'Ketik cara baca dalam romaji...'
              }
            />
            {evaluationState === 'correct' && !isMeaning && showRomaji && answer.trim() && (
              <p className="text-center text-xs font-mono text-sky-300 mt-1.5">
                {toRomajiReading(answer)}
              </p>
            )}
          </div>

          {evaluationState === 'wrong' ? (
            <button
              type="button"
              onClick={proceedToNext}
              className="w-full py-2.5 sm:py-3 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl sm:rounded-2xl transition-all shadow-lg shadow-amber-950/40 flex items-center justify-center gap-2 cursor-pointer text-sm sm:text-base"
            >
              <span>Lanjut ke Soal Berikutnya →</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full py-2.5 sm:py-3 text-white font-bold rounded-xl sm:rounded-2xl transition-all shadow-lg cursor-pointer text-sm sm:text-base ${
                isMeaning
                  ? 'bg-blue-600 hover:bg-blue-500 active:bg-blue-700 shadow-blue-900/40'
                  : 'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 shadow-emerald-900/40'
              }`}
            >
              {isSubmitting ? 'Memeriksa...' : 'Kirim Jawaban ↵'}
            </button>
          )}
          {evaluationState === 'wrong' && (
            <p className="text-[11px] sm:text-xs text-gray-500 text-center">
              Tekan <kbd className="px-1.5 py-0.5 bg-gray-800 rounded border border-gray-700 text-gray-300">Enter ↵</kbd> atau <kbd className="px-1.5 py-0.5 bg-gray-800 rounded border border-gray-700 text-gray-300">Spasi</kbd> untuk lanjut
            </p>
          )}
        </form>

        {/* Quick Mnemonic & Info Drawer */}
        <MnemonicDrawer
          item={item}
          isOpen={isDrawerOpen}
          onToggle={() => setIsDrawerOpen(prev => !prev)}
          expectedAnswer={expectedDisplay}
          isWrongState={evaluationState === 'wrong'}
        />
      </div>

      <KanaChartModal
        isOpen={isKanaModalOpen}
        onClose={() => {
          setIsKanaModalOpen(false);
          if (evaluationState === 'idle') {
            setTimeout(() => inputRef.current?.focus(), 0);
          }
        }}
      />
    </div>
  );
}
