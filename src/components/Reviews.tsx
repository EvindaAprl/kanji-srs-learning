import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db, auth } from '../firebase';
import { doc, getDoc, writeBatch } from 'firebase/firestore';
import toast, { Toaster } from 'react-hot-toast';
import * as wanakana from 'wanakana';
import {
  verifyMeaning,
  verifyReading,
  checkInvertedAnswer,
  calculateNextSrsReview,
  deriveSrsStage,
  computeNextStreakUpdate,
  mergeDailyActivity
} from '../utils/srs';
import {
  getDueReviewsSession,
  syncAbsenceAndQuotaState,
  CurriculumItem,
  UserProgressRecord
} from '../utils/curriculum';
import { toRomajiReading, useRomajiPreference } from '../utils/kana';
import MnemonicDrawer from './MnemonicDrawer';
import { KanaChartModal, KanaTableButton } from './KanaHelpers';

interface ReviewTask {
  item: CurriculumItem;
  questionType: 'meaning' | 'reading';
  consecutiveMistakes: number;
}

interface ItemBatchStats {
  mistakeCount: number;
  recentMistakes: number;
  consecutiveMistakes: number;
  hasStrikePenalty: boolean;
}

export default function Reviews() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isShaking, setIsShaking] = useState(false);

  const [loading, setLoading] = useState(true);
  const [isSavingBatch, setIsSavingBatch] = useState(false);
  const [currentBatchItems, setCurrentBatchItems] = useState<CurriculumItem[]>([]);
  const [batchInitialProgress, setBatchInitialProgress] = useState<Map<string, UserProgressRecord>>(new Map());
  const itemStatsRef = useRef<Map<string, ItemBatchStats>>(new Map());
  const totalCorrectRef = useRef(0);
  const totalMistakesRef = useRef(0);
  const [burnLockedCards, setBurnLockedCards] = useState<string[]>([]);

  const [queue, setQueue] = useState<ReviewTask[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [batchCompleted, setBatchCompleted] = useState(false);
  const [completedInBatch, setCompletedInBatch] = useState(0);

  // Evaluation & Drawer State
  const [evaluationState, setEvaluationState] = useState<'idle' | 'wrong' | 'correct'>('idle');
  const [expectedDisplay, setExpectedDisplay] = useState('');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isKanaModalOpen, setIsKanaModalOpen] = useState(false);
  const [showRomaji] = useRomajiPreference();

  const startBatch = useCallback(async (batch: CurriculumItem[]) => {
    setCurrentBatchItems(batch);
    totalCorrectRef.current = 0;
    totalMistakesRef.current = 0;
    setBurnLockedCards([]);

    // Reset in-memory stats tracker for this batch
    itemStatsRef.current.clear();
    batch.forEach(item => {
      itemStatsRef.current.set(item.id, {
        mistakeCount: 0,
        recentMistakes: 0,
        consecutiveMistakes: 0,
        hasStrikePenalty: false
      });
    });

    // Prefetch baseline progress records for all items in this batch
    if (auth.currentUser) {
      const progMap = new Map<string, UserProgressRecord>();
      await Promise.all(batch.map(async (item) => {
        try {
          const ref = doc(db, 'users', auth.currentUser!.uid, 'progress', item.id);
          const snap = await getDoc(ref);
          if (snap.exists()) {
            progMap.set(item.id, snap.data() as UserProgressRecord);
          }
        } catch (e) {
          console.error('Error prefetching batch item progress:', e);
        }
      }));
      setBatchInitialProgress(progMap);
    }

    const tasks: ReviewTask[] = [];
    batch.forEach(item => {
      tasks.push({ item, questionType: 'meaning', consecutiveMistakes: 0 });
      tasks.push({ item, questionType: 'reading', consecutiveMistakes: 0 });
    });

    setQueue(tasks);
    setCurrentIndex(0);
    setCompletedInBatch(0);
    setBatchCompleted(false);
    setAnswer('');
    setEvaluationState('idle');
    setIsDrawerOpen(false);
  }, []);

  const fetchDueReviews = useCallback(async () => {
    if (!auth.currentUser) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const session = await getDueReviewsSession(auth.currentUser.uid);
      if (session.batchItems.length > 0) {
        await startBatch(session.batchItems);
      } else {
        setQueue([]);
        setCurrentBatchItems([]);
      }
    } catch (err) {
      console.error('Error fetching due reviews:', err);
    } finally {
      setLoading(false);
    }
  }, [startBatch]);

  useEffect(() => {
    fetchDueReviews();
  }, [fetchDueReviews]);

  useEffect(() => {
    if (!batchCompleted && queue.length > 0 && evaluationState === 'idle') {
      inputRef.current?.focus();
    }
  }, [currentIndex, queue, batchCompleted, evaluationState]);

  // Proceed to next review after inspecting wrong answer
  const proceedToNextReview = useCallback(() => {
    if (evaluationState !== 'wrong') return;

    const currentTask = queue[currentIndex];
    const newMistakes = currentTask.consecutiveMistakes + 1;

    const updatedTask: ReviewTask = {
      ...currentTask,
      consecutiveMistakes: newMistakes
    };

    setQueue(prevQueue => [...prevQueue, updatedTask]);
    setAnswer('');
    setEvaluationState('idle');
    setIsDrawerOpen(false);
    setCurrentIndex(prev => prev + 1);
  }, [evaluationState, queue, currentIndex]);

  // Keyboard shortcut listener: Enter/Space to proceed, F to toggle drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isKanaModalOpen) return;

      if (evaluationState === 'wrong') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          proceedToNextReview();
          return;
        }
      }

      if ((e.key === 'f' || e.key === 'F') && evaluationState === 'wrong') {
        e.preventDefault();
        setIsDrawerOpen(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [evaluationState, proceedToNextReview, isKanaModalOpen]);

  // Keyboard shortcut listener on completion: Enter goes back to Dashboard
  useEffect(() => {
    if (batchCompleted || queue.length === 0 || !queue[currentIndex]) {
      const handleCompleteKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          navigate('/dashboard');
        }
      };
      window.addEventListener('keydown', handleCompleteKeyDown);
      return () => window.removeEventListener('keydown', handleCompleteKeyDown);
    }
  }, [batchCompleted, queue, currentIndex, navigate]);

  const commitBatchResults = useCallback(async () => {
    if (!auth.currentUser || currentBatchItems.length === 0) return;
    setIsSavingBatch(true);
    try {
      const profile = await syncAbsenceAndQuotaState(auth.currentUser.uid);
      const batch = writeBatch(db);
      const now = new Date();
      const nowIso = now.toISOString();
      const lockedNames: string[] = [];

      currentBatchItems.forEach(item => {
        const prev = batchInitialProgress.get(item.id);
        const stats = itemStatsRef.current.get(item.id) || {
          mistakeCount: 0,
          recentMistakes: 0,
          consecutiveMistakes: 0,
          hasStrikePenalty: false
        };

        const currentStage = deriveSrsStage(prev);
        const srsOutcome = calculateNextSrsReview({
          currentStage,
          currentPaceMultiplier: prev?.paceMultiplier,
          prevRecentMistakes: prev?.recentMistakes,
          prevIsLeech: prev?.isLeech,
          mistakeCountInSession: stats.mistakeCount,
          recentMistakesAddedInSession: stats.recentMistakes,
          hasStrikePenalty: stats.hasStrikePenalty,
          now
        });

        if (srsOutcome.wasBurnLocked) {
          const label = (item.type === 'kanji' ? item.kanji : item.word) || item.id;
          lockedNames.push(label);
        }

        const itemSessionAccuracy = Math.round((2 / (2 + stats.mistakeCount)) * 100);
        const prevAcc = typeof prev?.accuracy === 'number' ? prev.accuracy : 100;
        const blendedItemAccuracy = Math.min(100, Math.max(0, Math.round((prevAcc + itemSessionAccuracy) / 2)));

        const payload: Record<string, unknown> = {
          itemId: item.id,
          status: srsOutcome.status,
          stage: srsOutcome.stage,
          paceMultiplier: srsOutcome.paceMultiplier,
          isLeech: srsOutcome.isLeech,
          correctStreak: srsOutcome.stage,
          incorrectStreak: stats.mistakeCount > 0 ? (prev?.incorrectStreak ?? 0) + 1 : 0,
          accuracy: blendedItemAccuracy,
          nextReview: srsOutcome.nextReview,
          lastReviewedAt: nowIso,
          hasPassedReview: srsOutcome.stage >= 2,
          reviewCount: (prev?.reviewCount || 0) + 1,
          mistakeCount: (prev?.mistakeCount || 0) + stats.mistakeCount,
          recentMistakes: srsOutcome.recentMistakes
        };

        if (typeof prev?.stage3AtBatch === 'number') {
          payload.stage3AtBatch = prev.stage3AtBatch;
        } else if (currentStage < 3 && srsOutcome.stage >= 3) {
          payload.stage3AtBatch = profile.totalLessonBatchesCompleted ?? 0;
        }

        const progressRef = doc(db, 'users', auth.currentUser!.uid, 'progress', item.id);
        batch.set(progressRef, payload, { merge: true });
      });

      const totalAttempts = totalCorrectRef.current + totalMistakesRef.current;
      const reviewBatchAccuracy = totalAttempts > 0
        ? Math.round((totalCorrectRef.current / totalAttempts) * 100)
        : 100;
      const nextSessionAccuracy = Math.min(
        100,
        Math.max(0, Math.round(profile.sessionAccuracy * 0.5 + reviewBatchAccuracy * 0.5))
      );

      const nextStreak = computeNextStreakUpdate(profile.streakCount, profile.lastStudyDate, now);
      const nextDailyActivity = mergeDailyActivity(
        profile.dailyActivity,
        nextStreak.lastStudyDate,
        currentBatchItems.length
      );
      const userRef = doc(db, 'users', auth.currentUser.uid);
      batch.set(userRef, {
        lastActiveAt: nowIso,
        reviewsCountInWindow: profile.reviewsCountInWindow + currentBatchItems.length,
        reviewBatchesInWindow: profile.reviewBatchesInWindow + 1,
        sessionAccuracy: nextSessionAccuracy,
        streakCount: nextStreak.streakCount,
        lastStudyDate: nextStreak.lastStudyDate,
        dailyActivity: nextDailyActivity
      }, { merge: true });

      await batch.commit();
      setBurnLockedCards(lockedNames);
      setBatchCompleted(true);
    } catch (err) {
      console.error('Error committing review batch:', err);
      toast.error('Gagal menyimpan hasil batch review');
    } finally {
      setIsSavingBatch(false);
    }
  }, [currentBatchItems, batchInitialProgress]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-purple-500 mb-4"></div>
        <p className="text-gray-400">Memuat antrean review...</p>
      </div>
    );
  }

  if (isSavingBatch) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-purple-500 mb-4"></div>
        <p className="text-gray-400 text-sm">Menyimpan hasil batch review ke database...</p>
      </div>
    );
  }

  // Review Completed Screen
  if (batchCompleted) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center p-4 sm:p-6 text-center">
        <div className="bg-gray-900 border border-purple-900/40 rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-sm sm:max-w-md w-full shadow-2xl">
          <div className="text-5xl sm:text-6xl mb-3 sm:mb-4">🎉</div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2 sm:mb-3 text-white">Review Selesai!</h1>
          <p className="text-gray-300 mb-5 text-xs sm:text-sm leading-relaxed">
            Semua kartu pada sesi review ini telah berhasil diuji. Interval Spaced Repetition &amp; Adaptive Pace telah diperbarui secara otomatis.
          </p>

          {burnLockedCards.length > 0 && (
            <div className="mb-5 bg-rose-950/40 border border-rose-800/60 rounded-xl p-3.5 text-left text-xs text-rose-200 leading-relaxed">
              <p className="font-bold text-rose-300 mb-1">🔒 Leech Burn-Lock Aktif</p>
              <p>
                Kartu <span className="font-bold text-white">{burnLockedCards.join(', ')}</span> ditahan di Stage 6 (+7 hari) dan belum lulus menjadi <em>Burned</em> karena masih berada di <strong>Leech Pit</strong>. Selesaikan kartu tersebut di Leech Drill terlebih dahulu!
              </p>
            </div>
          )}

          <button
            autoFocus
            onClick={() => navigate('/dashboard')}
            className="w-full py-3 sm:py-3.5 bg-purple-600 hover:bg-purple-500 focus:ring-4 focus:ring-purple-400/50 text-white font-bold rounded-xl sm:rounded-2xl transition-all shadow-lg shadow-purple-900/40 cursor-pointer text-sm sm:text-base outline-none"
          >
            Kembali ke Dashboard
          </button>
        </div>
      </div>
    );
  }

  // Empty queue
  if (queue.length === 0 || !queue[currentIndex]) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center p-4 sm:p-6 text-center">
        <div className="bg-gray-900 border border-gray-800 rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-sm sm:max-w-md w-full shadow-2xl">
          <div className="text-5xl sm:text-6xl mb-3 sm:mb-4">✨</div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2 sm:mb-3 text-white">Tidak Ada Kartu Review!</h1>
          <p className="text-gray-400 mb-6 text-xs sm:text-sm leading-relaxed">
            Semua kartu telah di-review. Kartu baru akan muncul otomatis begitu interval waktu SRS habis.
          </p>
          <button
            autoFocus
            onClick={() => navigate('/dashboard')}
            className="w-full py-3 sm:py-3.5 bg-purple-600 hover:bg-purple-500 focus:ring-4 focus:ring-purple-400/50 text-white font-bold rounded-xl sm:rounded-2xl transition-all shadow-lg shadow-purple-900/30 text-sm sm:text-base cursor-pointer outline-none"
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
      proceedToNextReview();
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

      setCompletedInBatch(prev => prev + 1);
      totalCorrectRef.current += 1;

      setTimeout(async () => {
        setAnswer('');
        setEvaluationState('idle');
        setIsDrawerOpen(false);

        if (currentIndex + 1 < queue.length) {
          setCurrentIndex(prev => prev + 1);
          setIsSubmitting(false);
        } else {
          // Entire batch completed! Atomically commit all items in this batch to Firestore
          await commitBatchResults();
          setIsSubmitting(false);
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

      // 3-Strike Penalty & Leech Tracking in memory (no immediate Firestore write)
      totalMistakesRef.current += 1;
      const newMistakes = currentTask.consecutiveMistakes + 1;
      toast.error('Sayang sekali, masih kurang tepat! 😢', { duration: 1500 });

      const stats = itemStatsRef.current.get(item.id) || {
        mistakeCount: 0,
        recentMistakes: 0,
        consecutiveMistakes: 0,
        hasStrikePenalty: false
      };
      stats.mistakeCount += 1;
      stats.recentMistakes += 1;
      stats.consecutiveMistakes = newMistakes;

      if (newMistakes >= 3 && !stats.hasStrikePenalty) {
        stats.hasStrikePenalty = true;
        toast('3-Strike Penalty: Turun 1 tingkat stage SRS', { icon: '📉', duration: 2000 });
      }
      itemStatsRef.current.set(item.id, stats);

      setEvaluationState('wrong');
      setIsDrawerOpen(true);
      setIsSubmitting(false);
    }
  };

  const isMeaning = questionType === 'meaning';

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center py-4 sm:py-6 px-3 sm:px-6 overflow-y-auto">
      <Toaster position="top-center" />

      {/* Header Bar */}
      <div className="w-full max-w-sm sm:max-w-md lg:max-w-lg flex flex-wrap items-center justify-between gap-2 mb-2.5 sm:mb-4 px-1">
        <Link to="/dashboard" className="text-xs sm:text-sm text-gray-400 hover:text-white transition-colors whitespace-nowrap">
          ✕ Keluar Review
        </Link>
        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <KanaTableButton onClick={() => setIsKanaModalOpen(true)} />
          <span className="text-[11px] sm:text-xs text-gray-400 font-mono whitespace-nowrap">
            Progres: {completedInBatch} / {currentBatchItems.length * 2}
          </span>
          <span className={`text-[10px] sm:text-xs px-2 sm:px-2.5 py-0.5 rounded-full font-bold uppercase ${
            isKanji ? 'bg-indigo-900/60 text-indigo-300' : 'bg-purple-900/60 text-purple-300'
          }`}>
            {isKanji ? 'Kanji' : 'Kosakata'}
          </span>
        </div>
      </div>

      {/* Review Card with Thin Border */}
      <div className={`w-full max-w-sm sm:max-w-md lg:max-w-lg bg-gray-900 border transition-all rounded-2xl sm:rounded-3xl p-4 sm:p-5 lg:p-7 shadow-2xl flex flex-col items-center ${
        evaluationState === 'wrong'
          ? 'border-red-600/60 shadow-red-950/40 ring-1 ring-red-600/40'
          : evaluationState === 'correct'
          ? 'border-emerald-500/60 shadow-emerald-950/40'
          : isMeaning
          ? 'border-purple-500/40 shadow-purple-950/20'
          : 'border-emerald-500/40 shadow-emerald-950/20'
      }`}>
        {/* Question Type Banner */}
        <div className={`w-full py-1.5 sm:py-2 px-3 sm:px-4 rounded-xl mb-2.5 sm:mb-4 text-center font-bold tracking-wider uppercase text-xs sm:text-sm border ${
          isMeaning
            ? 'bg-purple-600/20 text-purple-400 border border-purple-500/30'
            : 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30'
        }`}>
          {isKanji ? 'Kanji' : 'Kosakata'} · {isMeaning ? 'Arti' : 'Cara Baca'}
        </div>

        {/* Character Display */}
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
                  ? 'bg-gray-100 text-gray-900 focus:ring-4 focus:ring-purple-500'
                  : 'bg-gray-100 text-gray-900 focus:ring-4 focus:ring-emerald-500'
              }`}
              placeholder={
                isMeaning
                  ? 'Ketik arti dalam Bahasa Indonesia...'
                  : 'Ketik cara baca dalam romaji (otomatis kana)...'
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
              onClick={proceedToNextReview}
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
                  ? 'bg-purple-600 hover:bg-purple-500 active:bg-purple-700 shadow-purple-900/40'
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
