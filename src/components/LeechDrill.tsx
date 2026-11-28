import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db, auth } from '../firebase';
import { doc, getDoc, writeBatch } from 'firebase/firestore';
import toast, { Toaster } from 'react-hot-toast';
import * as wanakana from 'wanakana';
import { verifyMeaning, verifyReading, checkInvertedAnswer, computeNextStreakUpdate, mergeDailyActivity } from '../utils/srs';
import { getLeechItems, syncAbsenceAndQuotaState, CurriculumItem } from '../utils/curriculum';
import MnemonicDrawer from './MnemonicDrawer';

interface DrillTask {
  item: CurriculumItem;
  questionType: 'meaning' | 'reading';
  initialMistakes: number;
}

interface LeechItemDrillState {
  cleanRounds: number;
  pendingInRound: number;
  hadMistakeInRound: boolean;
  cured: boolean;
  initialMistakes: number;
}

export default function LeechDrill() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isShaking, setIsShaking] = useState(false);

  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const uniqueLeechItemIds = useRef<string[]>([]);
  const drillStateRef = useRef<Map<string, LeechItemDrillState>>(new Map());
  const [queue, setQueue] = useState<DrillTask[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [curedCount, setCuredCount] = useState(0);
  const [totalCards, setTotalCards] = useState(0);

  // Evaluation & Drawer State
  const [evaluationState, setEvaluationState] = useState<'idle' | 'wrong' | 'correct'>('idle');
  const [expectedDisplay, setExpectedDisplay] = useState('');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  useEffect(() => {
    async function loadLeeches() {
      if (!auth.currentUser) {
        setLoading(false);
        return;
      }
      try {
        const leeches = await getLeechItems(auth.currentUser.uid);
        uniqueLeechItemIds.current = leeches.map(l => l.item.id);
        drillStateRef.current.clear();
        const tasks: DrillTask[] = [];
        leeches.forEach(({ item, mistakes }) => {
          drillStateRef.current.set(item.id, {
            cleanRounds: 0,
            pendingInRound: 2,
            hadMistakeInRound: false,
            cured: false,
            initialMistakes: mistakes
          });
          tasks.push({ item, questionType: 'meaning', initialMistakes: mistakes });
          tasks.push({ item, questionType: 'reading', initialMistakes: mistakes });
        });
        setQueue(tasks);
        setTotalCards(leeches.length);
      } catch (err) {
        console.error('Error loading leeches:', err);
      } finally {
        setLoading(false);
      }
    }

    loadLeeches();
  }, []);

  useEffect(() => {
    if (evaluationState === 'idle' && queue.length > 0) {
      inputRef.current?.focus();
    }
  }, [currentIndex, queue, evaluationState]);

  const proceedToNext = useCallback(() => {
    if (evaluationState !== 'wrong') return;

    const currentTask = queue[currentIndex];
    // Put at end of queue for repetition
    setQueue(prev => [...prev, currentTask]);
    setAnswer('');
    setEvaluationState('idle');
    setIsDrawerOpen(false);
    setCurrentIndex(prev => prev + 1);
  }, [evaluationState, queue, currentIndex]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (evaluationState === 'wrong') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          proceedToNext();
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
  }, [evaluationState, proceedToNext]);

  // Keyboard shortcut listener on completion: Enter goes back to Dashboard
  useEffect(() => {
    if (queue.length === 0 || !queue[currentIndex]) {
      const handleCompleteKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          navigate('/dashboard');
        }
      };
      window.addEventListener('keydown', handleCompleteKeyDown);
      return () => window.removeEventListener('keydown', handleCompleteKeyDown);
    }
  }, [queue, currentIndex, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-rose-500 mb-4"></div>
        <p className="text-gray-400">Menyiapkan kartu Leech Pit...</p>
      </div>
    );
  }

  if (isSaving) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-rose-500 mb-4"></div>
        <p className="text-gray-400 text-sm">Menyimpan hasil Leech Drill ke database...</p>
      </div>
    );
  }

  // Finished or Empty Leech Pit
  if (queue.length === 0 || !queue[currentIndex]) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center p-4 sm:p-6 text-center">
        <div className="bg-gray-900 border border-gray-800 rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-sm sm:max-w-md w-full shadow-2xl">
          <div className="text-5xl sm:text-6xl mb-3 sm:mb-4">🏆</div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2 sm:mb-3 text-white">Leech Drill Selesai!</h1>
          <p className="text-gray-400 mb-6 text-xs sm:text-sm leading-relaxed">
            {totalCards > 0
              ? 'Hebat! Semua kartu rawan lupa telah lulus 2x putaran bersih berturut-turut dan keluar dari Leech Pit tanpa mengubah jadwal SRS maupun stage aslinya.'
              : 'Tidak ada kartu di Leech Pit saat ini. Akurasi review Anda sangat baik!'}
          </p>
          <button
            autoFocus
            onClick={() => navigate('/dashboard')}
            className="w-full py-3 sm:py-3.5 bg-rose-600 hover:bg-rose-500 focus:ring-4 focus:ring-rose-400/50 text-white font-bold rounded-xl sm:rounded-2xl transition-all shadow-lg shadow-rose-900/30 text-sm sm:text-base cursor-pointer outline-none"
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

      const itemState = drillStateRef.current.get(item.id) || {
        cleanRounds: 0,
        pendingInRound: 2,
        hadMistakeInRound: false,
        cured: false,
        initialMistakes: currentTask.initialMistakes
      };
      itemState.pendingInRound -= 1;

      const newTasks: DrillTask[] = [];
      if (itemState.pendingInRound <= 0) {
        if (itemState.hadMistakeInRound) {
          // Reset round because user made a mistake during this round
          itemState.cleanRounds = 0;
          itemState.hadMistakeInRound = false;
          itemState.pendingInRound = 2;
          newTasks.push({ item, questionType: 'meaning', initialMistakes: itemState.initialMistakes });
          newTasks.push({ item, questionType: 'reading', initialMistakes: itemState.initialMistakes });
          toast('Putaran diulang (0/2) agar hafalan benar-benar kuat.', { icon: '🔄', duration: 1500 });
        } else {
          itemState.cleanRounds += 1;
          if (itemState.cleanRounds >= 2) {
            itemState.cured = true;
            setCuredCount(prev => prev + 1);
            toast.success('2/2 putaran bersih! Kartu sembuh dari Leech Pit 🎉', { duration: 1500 });
          } else {
            itemState.pendingInRound = 2;
            itemState.hadMistakeInRound = false;
            newTasks.push({ item, questionType: 'meaning', initialMistakes: itemState.initialMistakes });
            newTasks.push({ item, questionType: 'reading', initialMistakes: itemState.initialMistakes });
            toast('1/2 putaran bersih! Jawab 1 putaran lagi berturut-turut.', { icon: '✨', duration: 1500 });
          }
        }
      }
      drillStateRef.current.set(item.id, itemState);

      if (newTasks.length > 0) {
        setQueue(prev => [...prev, ...newTasks]);
      }
      const hasMoreTasks = currentIndex + 1 < queue.length || newTasks.length > 0;

      setTimeout(async () => {
        setAnswer('');
        setEvaluationState('idle');
        setIsDrawerOpen(false);

        if (hasMoreTasks) {
          setCurrentIndex(prev => prev + 1);
          setIsSubmitting(false);
        } else {
          // Drill complete! Atomically cure all drilled items (recentMistakes = 1, isLeech = false)
          // STRICTLY preserve nextReview, stage, status, and paceMultiplier
          setIsSaving(true);
          try {
            if (auth.currentUser && uniqueLeechItemIds.current.length > 0) {
              const profile = await syncAbsenceAndQuotaState(auth.currentUser.uid);
              const now = new Date();
              const nowIso = now.toISOString();
              const nextStreak = computeNextStreakUpdate(profile.streakCount, profile.lastStudyDate, now);
              const nextDailyActivity = mergeDailyActivity(
                profile.dailyActivity,
                nextStreak.lastStudyDate,
                uniqueLeechItemIds.current.length
              );
              const batch = writeBatch(db);
              await Promise.all(uniqueLeechItemIds.current.map(async (itemId) => {
                const progressRef = doc(db, 'users', auth.currentUser!.uid, 'progress', itemId);
                const snap = await getDoc(progressRef);
                if (snap.exists()) {
                  batch.set(progressRef, {
                    recentMistakes: 1,
                    isLeech: false
                  }, { merge: true });
                }
              }));
              const userRef = doc(db, 'users', auth.currentUser.uid);
              batch.set(userRef, {
                lastActiveAt: nowIso,
                streakCount: nextStreak.streakCount,
                lastStudyDate: nextStreak.lastStudyDate,
                dailyActivity: nextDailyActivity
              }, { merge: true });
              await batch.commit();
            }
          } catch (err) {
            console.error('Error committing leech drill:', err);
            toast.error('Gagal menyimpan hasil leech drill', { duration: 1500 });
          } finally {
            setIsSaving(false);
            setQueue([]);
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

      // Wrong answer in Leech Drill: reset consecutive clean rounds to 0
      const itemState = drillStateRef.current.get(item.id);
      if (itemState) {
        itemState.cleanRounds = 0;
        itemState.hadMistakeInRound = true;
        drillStateRef.current.set(item.id, itemState);
      }

      setEvaluationState('wrong');
      setIsDrawerOpen(true);
      setIsSubmitting(false);
      toast.error('Salah! Putaran bersih kartu ini direset ke 0/2.', { duration: 1500 });
    }
  };

  const isMeaning = questionType === 'meaning';

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center py-4 sm:py-6 px-3 sm:px-6 overflow-y-auto">
      <Toaster position="top-center" />

      {/* Header Bar */}
      <div className="w-full max-w-sm sm:max-w-md lg:max-w-lg flex items-center justify-between mb-2.5 sm:mb-4 px-1">
        <Link to="/dashboard" className="text-xs sm:text-sm text-gray-400 hover:text-white transition-colors">
          ✕ Keluar Drill
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="text-[10px] sm:text-xs px-2 sm:px-2.5 py-0.5 sm:py-1 bg-rose-950/60 border border-rose-800/60 text-rose-300 rounded-full font-bold flex items-center gap-1">
            <span>🩸 Sembuh</span>
            <span className="text-rose-400 font-mono">({curedCount} / {totalCards})</span>
          </span>
          <span className={`text-[10px] sm:text-xs px-2 sm:px-2.5 py-0.5 rounded-full font-bold uppercase ${
            isKanji ? 'bg-indigo-900/60 text-indigo-300' : 'bg-purple-900/60 text-purple-300'
          }`}>
            {isKanji ? 'Kanji' : 'Kosakata'}
          </span>
        </div>
      </div>

      {/* Leech Drill Card with Thin Border */}
      <div className={`w-full max-w-sm sm:max-w-md lg:max-w-lg bg-gray-900 border transition-all rounded-2xl sm:rounded-3xl p-4 sm:p-5 lg:p-7 shadow-2xl flex flex-col items-center ${
        evaluationState === 'wrong'
          ? 'border-red-600/60 shadow-red-950/40 ring-1 ring-red-600/40'
          : evaluationState === 'correct'
          ? 'border-emerald-500/60 shadow-emerald-950/40'
          : isMeaning
          ? 'border-rose-500/40 shadow-rose-950/20'
          : 'border-emerald-500/40 shadow-emerald-950/20'
      }`}>
        <div className="w-full flex items-center justify-between mb-2 sm:mb-3">
          <span className="text-[10px] sm:text-[11px] uppercase tracking-wider font-semibold text-rose-400 bg-rose-500/10 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full border border-rose-500/20">
            Putaran Bersih: {drillStateRef.current.get(item.id)?.cleanRounds ?? 0} / 2
          </span>
          <span className="text-xs text-gray-400 font-mono">
            {currentTask.initialMistakes}x salah
          </span>
        </div>

        {/* Question Type Banner */}
        <div className={`w-full py-1.5 sm:py-2 px-3 sm:px-4 rounded-xl mb-2.5 sm:mb-4 text-center font-bold tracking-wider uppercase text-xs sm:text-sm border ${
          isMeaning
            ? 'bg-rose-600/20 text-rose-300 border border-rose-500/30'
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
                  ? 'bg-gray-100 text-gray-900 focus:ring-4 focus:ring-rose-500'
                  : 'bg-gray-100 text-gray-900 focus:ring-4 focus:ring-emerald-500'
              }`}
              placeholder={
                isMeaning
                  ? 'Ketik arti dalam Bahasa Indonesia...'
                  : 'Ketik cara baca dalam romaji...'
              }
            />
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
                  ? 'bg-rose-600 hover:bg-rose-500 active:bg-rose-700 shadow-rose-900/40'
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
    </div>
  );
}
