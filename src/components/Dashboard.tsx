import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { auth } from '../firebase';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  syncAbsenceAndQuotaState,
  getLessonAvailability,
  getDueReviewsSession,
  getUserProgress,
  getLeechItems,
  getTotalCurriculumCount,
  resetAllUserProgress,
  CurriculumItem,
  LessonAvailability
} from '../utils/curriculum';
import {
  computeEffectiveStreak,
  deriveSrsStage,
  formatStaticWaitEstimate,
  getLocalDateKey,
  getWeekDaysSunToSat
} from '../utils/srs';
import Login from './Login';
import toast, { Toaster } from 'react-hot-toast';
import { BarChart3, BookOpen, Check, Flame, LogOut, Minus, X } from 'lucide-react';

const RESET_PHRASE = 'RESET SEMUA PROGRES SAYA';

interface SrsDistribution {
  labil: number;  // Stage 1-2
  matang: number; // Stage 3-5 (+ pre-burn Stage 6)
  burned: number; // Burned (Stage 6+ / burned status)
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState(auth.currentUser);
  const [lessonAvail, setLessonAvail] = useState<LessonAvailability | null>(null);
  const [reviewSessionItems, setReviewSessionItems] = useState<CurriculumItem[]>([]);
  const [leeches, setLeeches] = useState<{ item: CurriculumItem; mistakes: number }[]>([]);
  const [learnedCount, setLearnedCount] = useState(0);
  const [totalCurriculumCount, setTotalCurriculumCount] = useState(0);
  const [srsDistribution, setSrsDistribution] = useState<SrsDistribution>({
    labil: 0,
    matang: 0,
    burned: 0
  });
  const [streakCount, setStreakCount] = useState(0);
  const [isStudiedToday, setIsStudiedToday] = useState(false);
  const [dailyActivity, setDailyActivity] = useState<Record<string, number>>({});
  const [nextReviewEstimate, setNextReviewEstimate] = useState('');
  const [nextLessonEstimate, setNextLessonEstimate] = useState('');
  const [loading, setLoading] = useState(true);

  // Mobile navigation & streak popover state
  const [mobileTab, setMobileTab] = useState<'belajar' | 'statistik'>('belajar');
  const [isStreakPopoverOpen, setIsStreakPopoverOpen] = useState(false);

  // Reset Modal state
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetInput, setResetInput] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  const loadData = useCallback(async (uid: string) => {
    setLoading(true);
    try {
      const profile = await syncAbsenceAndQuotaState(uid);
      const streakInfo = computeEffectiveStreak(profile.streakCount, profile.lastStudyDate);
      setStreakCount(streakInfo.effectiveStreak);
      setIsStudiedToday(streakInfo.isStudiedToday);
      setDailyActivity(profile.dailyActivity || {});

      const [avail, reviewSession, progressResult, leechList, curriculumTotal] = await Promise.all([
        getLessonAvailability(uid, profile),
        getDueReviewsSession(uid, true),
        getUserProgress(uid),
        getLeechItems(uid),
        getTotalCurriculumCount()
      ]);

      const { progressMap, dueReviewsCount } = progressResult;

      setLessonAvail(avail);
      setReviewSessionItems(reviewSession.batchItems);
      setLeeches(leechList);
      setTotalCurriculumCount(curriculumTotal);

      const nowMs = Date.now();
      let learned = 0;
      let burned = 0;
      let labil = 0;
      let matang = 0;
      let earliestUpcomingReviewMs: number | null = null;
      let earliestUnstableReviewMs: number | null = null;

      progressMap.forEach(record => {
        const stage = deriveSrsStage(record);
        // LEARNED counts every card that has passed Lesson Quiz (learning, learned, or burned)
        if (
          record.status === 'learning' ||
          record.status === 'learned' ||
          record.status === 'burned'
        ) {
          learned++;
        }

        if (record.status === 'burned') {
          burned++;
        } else if (stage > 0 && stage <= 2) {
          labil++;
        } else if (stage >= 3) {
          matang++;
        }

        if (record.status === 'learning' || record.status === 'learned') {
          if (record.nextReview) {
            const nextMs = new Date(record.nextReview).getTime();
            if (!Number.isNaN(nextMs) && nextMs > nowMs) {
              if (earliestUpcomingReviewMs === null || nextMs < earliestUpcomingReviewMs) {
                earliestUpcomingReviewMs = nextMs;
              }
              if (stage > 0 && stage <= 2) {
                if (earliestUnstableReviewMs === null || nextMs < earliestUnstableReviewMs) {
                  earliestUnstableReviewMs = nextMs;
                }
              }
            }
          }
        }
      });

      setLearnedCount(learned);
      setSrsDistribution({ labil, matang, burned });

      // Compute static next-session estimate for Reviews when due queue is 0
      if (reviewSession.batchItems.length === 0) {
        if (earliestUpcomingReviewMs !== null) {
          setNextReviewEstimate(formatStaticWaitEstimate(earliestUpcomingReviewMs - nowMs));
        } else if (progressMap.size === 0) {
          setNextReviewEstimate('Mulai Lessons untuk membuka jadwal review');
        } else if (burned === progressMap.size) {
          setNextReviewEstimate('Semua kartu saat ini telah Burned');
        } else {
          setNextReviewEstimate('');
        }
      } else {
        setNextReviewEstimate('');
      }

      // Compute static next-session estimate for Lessons when lesson queue is 0
      if (avail.isLocked || avail.items.length === 0) {
        if (avail.lockReason === 'batch_cooldown' && avail.cooldownUntil) {
          const diff = new Date(avail.cooldownUntil).getTime() - nowMs;
          setNextLessonEstimate(formatStaticWaitEstimate(diff));
        } else if (avail.lockReason === 'quota_exhausted' && avail.quotaResetAt) {
          const diff = new Date(avail.quotaResetAt).getTime() - nowMs;
          setNextLessonEstimate(formatStaticWaitEstimate(diff));
        } else if (avail.lockReason === 'unstable_cap') {
          if (dueReviewsCount > 0) {
            setNextLessonEstimate('Selesaikan Reviews untuk membuka batch baru');
          } else if (earliestUnstableReviewMs !== null) {
            setNextLessonEstimate(formatStaticWaitEstimate(earliestUnstableReviewMs - nowMs));
          } else {
            setNextLessonEstimate('Perkuat kartu Stage 1–2 di Reviews');
          }
        } else if (avail.lockReason === 'no_material') {
          if (curriculumTotal > 0 && progressMap.size < curriculumTotal) {
            setNextLessonEstimate('Terbuka setelah Kanji penyusun mencapai Stage 3');
          } else {
            setNextLessonEstimate('Semua materi saat ini telah dipelajari');
          }
        } else {
          setNextLessonEstimate('');
        }
      } else {
        setNextLessonEstimate('');
      }
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, currentUser => {
      setUser(currentUser);
      if (currentUser) {
        loadData(currentUser.uid);
      } else {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [loadData]);

  // Weekly 7-day checklist & chart (Min -> Sab), bound directly to dailyActivity local YYYY-MM-DD logs
  const todayKey = getLocalDateKey();
  const sunToSatDays = useMemo(() => getWeekDaysSunToSat(new Date()), [todayKey]);

  const activeDateKeys = useMemo(() => {
    const keys = new Set<string>();
    Object.entries(dailyActivity).forEach(([key, count]) => {
      if (typeof count === 'number' && count > 0) {
        keys.add(key);
      }
    });
    return keys;
  }, [dailyActivity]);

  if (!user) {
    return <Login />;
  }

  const handleLogout = async () => {
    await signOut(auth);
    navigate('/');
  };

  const handleConfirmReset = async () => {
    if (resetInput !== RESET_PHRASE) return;
    setIsResetting(true);
    try {
      await resetAllUserProgress(user.uid);
      toast.success('Progres belajar berhasil direset ke awal!');
      setIsResetModalOpen(false);
      setResetInput('');
      await loadData(user.uid);
    } catch (err) {
      console.error('Failed to reset progress:', err);
      toast.error('Gagal mereset progres');
    } finally {
      setIsResetting(false);
    }
  };

  const lessons = lessonAvail && !lessonAvail.isLocked ? lessonAvail.items : [];
  const ADMIN_EMAIL = import.meta.env.VITE_ADMIN_EMAIL || 'evinda241@gmail.com';

  // Mastery percentage math synced directly with LEARNED (all cards that passed Lessons)
  const masteryPercentage =
    totalCurriculumCount > 0
      ? Math.min(100, Math.round((learnedCount / totalCurriculumCount) * 100))
      : 0;

  // SRS Distribution math
  const totalTrackedSrs = srsDistribution.labil + srsDistribution.matang + srsDistribution.burned;
  const labilPct = totalTrackedSrs > 0 ? (srsDistribution.labil / totalTrackedSrs) * 100 : 0;
  const matangPct = totalTrackedSrs > 0 ? (srsDistribution.matang / totalTrackedSrs) * 100 : 0;
  const burnedSrsPct = totalTrackedSrs > 0 ? (srsDistribution.burned / totalTrackedSrs) * 100 : 0;

  // Weekly activity bars (Min -> Sab)
  const weeklyBarData = sunToSatDays.map(slot => ({
    ...slot,
    count: dailyActivity[slot.dateKey] ?? 0
  }));
  const weeklyTotalCards = weeklyBarData.reduce((sum, item) => sum + item.count, 0);
  const maxDailyCards = Math.max(1, ...weeklyBarData.map(item => item.count));

  const renderStreakChecklistCircles = () => (
    <div className="grid grid-cols-7 gap-1 sm:gap-2.5">
      {sunToSatDays.map(slot => {
        const isActive = activeDateKeys.has(slot.dateKey);
        const isAbsent = slot.isPast && !isActive;
        const isTodayPending = slot.isToday && !isActive;

        return (
          <div
            key={slot.dateKey}
            className="flex flex-col items-center justify-center py-1 px-0.5 sm:px-1"
            title={
              isActive
                ? `${slot.label} (${slot.dateKey}): Aktif belajar`
                : isTodayPending
                ? `${slot.label} (${slot.dateKey}): Hari ini (belum ada aktivitas)`
                : isAbsent
                ? `${slot.label} (${slot.dateKey}): Tidak ada aktivitas`
                : `${slot.label} (${slot.dateKey}): Mendatang`
            }
          >
            <span
              className={`text-[11px] sm:text-xs font-semibold mb-1.5 sm:mb-2 ${
                isActive
                  ? 'text-orange-300'
                  : isTodayPending
                  ? 'text-slate-200'
                  : 'text-[#94A3B8]'
              }`}
            >
              {slot.label}
            </span>
            <div
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all ${
                isActive
                  ? 'bg-orange-500 border border-orange-400 text-white shadow-[0_0_12px_rgba(249,115,22,0.45)]'
                  : isAbsent
                  ? 'bg-[#0B0E17] border border-[#232A3D] text-slate-500'
                  : isTodayPending
                  ? 'bg-[#0B0E17] border-2 border-slate-400/80'
                  : 'bg-[#0B0E17]/50 border border-[#232A3D]'
              }`}
            >
              {isActive ? (
                <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.75]" aria-hidden="true" />
              ) : isAbsent ? (
                <Minus className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0B0E17] text-white flex flex-col items-center pt-3 sm:pt-5 md:py-6 lg:py-8 pb-24 md:pb-8 px-3 sm:px-6 lg:px-8 overflow-x-hidden overflow-y-auto">
      <Toaster position="top-center" />

      {/* Header Profile Bar + Mobile Streak Popover Anchor */}
      <div className="relative w-full max-w-5xl mb-3 md:mb-5 lg:mb-6">
        <div className="flex items-center justify-between gap-2 sm:gap-4 pb-3 md:pb-4 lg:pb-5 border-b border-[#232A3D]">
          <Link
            to="/"
            title="Kembali ke Beranda Kotoji"
            className="shrink-0 min-w-0 group"
          >
            <h1 className="text-lg sm:text-2xl font-bold bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent group-hover:opacity-90 transition-opacity">
              Kotoji
            </h1>
            <p className="text-[10px] sm:text-xs text-[#94A3B8] mt-0.5 truncate">Kanji &amp; Kosakata SRS</p>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 md:gap-4 lg:gap-5 shrink-0">
            <span className="text-xs text-[#94A3B8] hidden lg:inline truncate max-w-[200px]">
              {user.displayName || user.email}
            </span>

            {/* Mobile-only Interactive Streak Badge */}
            <button
              type="button"
              onClick={() => setIsStreakPopoverOpen(prev => !prev)}
              aria-expanded={isStreakPopoverOpen}
              aria-label={`Streak ${streakCount} hari`}
              className={`md:hidden h-9 px-2.5 rounded-lg border flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0 text-xs font-semibold tabular-nums transition-colors ${
                isStudiedToday
                  ? 'bg-orange-500/15 border-orange-400/50 text-orange-300'
                  : 'bg-[#141926] border-[#232A3D] text-slate-200 hover:border-orange-500/40'
              }`}
            >
              <span aria-hidden="true">🔥</span>
              <span>{loading ? '—' : streakCount}</span>
            </button>

            {Boolean(user?.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) && (
              <Link
                to="/admin-seed"
                className="text-xs md:text-sm w-9 h-9 md:w-auto md:h-auto md:px-0 md:py-0 bg-emerald-950/40 hover:bg-emerald-900/60 md:bg-transparent md:hover:bg-transparent text-emerald-300 md:text-emerald-400 md:hover:text-emerald-300 rounded-lg md:rounded-none transition-colors border border-emerald-800/60 md:border-0 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 md:font-medium md:hover:underline md:underline-offset-4"
                title="Kelola & Sinkronisasi Database"
                aria-label="Kelola Database"
              >
                <span className="md:hidden">⚡</span>
                <span className="hidden md:inline">Kelola DB</span>
              </Link>
            )}

            <Link
              to="/curriculum"
              className="text-xs md:text-sm w-9 h-9 md:w-auto md:h-auto md:px-0 md:py-0 bg-indigo-950/40 hover:bg-indigo-900/60 md:bg-transparent md:hover:bg-transparent text-indigo-300 md:text-indigo-300 md:hover:text-white rounded-lg md:rounded-none transition-colors border border-indigo-800/60 md:border-0 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 md:font-medium md:hover:underline md:underline-offset-4"
              title="Lihat Semua Kanji & Kosakata"
              aria-label="Katalog Materi"
            >
              <span className="md:hidden">📚</span>
              <span className="hidden md:inline">Katalog Materi</span>
            </Link>

            <button
              onClick={() => {
                setIsStreakPopoverOpen(false);
                setIsResetModalOpen(true);
              }}
              className="text-xs w-9 h-9 md:w-auto md:h-auto md:px-2 md:py-1.5 bg-red-950/40 hover:bg-red-900/60 text-red-300 rounded-lg transition-colors border border-red-800/60 flex items-center justify-center cursor-pointer shrink-0"
              title="Reset Progres Belajar"
              aria-label="Reset Progres Belajar"
            >
              <span>⚠️</span>
            </button>

            <button
              onClick={handleLogout}
              title="Keluar Akun"
              aria-label="Keluar Akun"
              className="text-xs md:text-sm w-9 h-9 md:w-auto md:h-auto md:px-3 md:py-1.5 bg-[#141926] hover:bg-[#1C2335] text-slate-200 rounded-lg transition-colors border border-[#232A3D] flex items-center justify-center cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4 md:hidden" aria-hidden="true" />
              <span className="hidden md:inline">Keluar</span>
            </button>
          </div>
        </div>

        {/* Lightweight Streak Popover (Mobile < md only) */}
        {isStreakPopoverOpen && (
          <>
            <div
              className="md:hidden fixed inset-0 z-30 bg-black/40"
              onClick={() => setIsStreakPopoverOpen(false)}
              aria-hidden="true"
            />
            <div className="md:hidden absolute left-0 right-0 top-full mt-2 z-40 bg-[#141926] border border-[#232A3D] rounded-2xl p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
                      isStudiedToday
                        ? 'bg-orange-500/15 border-orange-400/50 text-orange-400'
                        : streakCount > 0
                        ? 'bg-amber-500/10 border-amber-400/40 text-amber-300'
                        : 'bg-[#0B0E17] border-[#232A3D] text-slate-500'
                    }`}
                  >
                    <Flame className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-base font-bold text-white tabular-nums leading-tight">
                      {loading ? '—' : `${streakCount} Hari Streak`}
                    </p>
                    <p className={`text-[11px] mt-0.5 ${isStudiedToday ? 'text-orange-300' : 'text-[#94A3B8]'}`}>
                      {loading
                        ? 'Memuat status belajar...'
                        : isStudiedToday
                        ? 'Aktivitas belajar hari ini tercatat'
                        : 'Selesaikan sesi hari ini untuk menjaga streak'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsStreakPopoverOpen(false)}
                  aria-label="Tutup rincian streak"
                  className="w-9 h-9 rounded-lg bg-[#0B0E17] border border-[#232A3D] text-slate-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {renderStreakChecklistCircles()}
            </div>
          </>
        )}
      </div>

      {/* Baris 1 (Hanya Desktop >= md; di Mobile sudah diwakili ikon Streak di header atas): Banner Streak & Checklist 7 Hari */}
      <div className="hidden md:block w-full max-w-5xl bg-[#141926] border border-[#232A3D] rounded-2xl sm:rounded-3xl p-4 sm:p-5 lg:p-6 shadow-xl mb-3 md:mb-5 lg:mb-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 md:gap-8">
          <div className="flex items-center gap-3.5">
            <div
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center border shrink-0 ${
                isStudiedToday
                  ? 'bg-orange-500/15 border-orange-400/50 text-orange-400'
                  : streakCount > 0
                  ? 'bg-amber-500/10 border-amber-400/40 text-amber-300'
                  : 'bg-[#0B0E17] border-[#232A3D] text-slate-500'
              }`}
            >
              <Flame className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold text-white tabular-nums leading-tight">
                {loading ? '—' : `${streakCount} Hari Streak`}
              </p>
              <p className={`text-xs mt-0.5 ${isStudiedToday ? 'text-orange-300' : 'text-[#94A3B8]'}`}>
                {loading
                  ? 'Memuat status belajar...'
                  : isStudiedToday
                  ? 'Aktivitas belajar hari ini tercatat'
                  : 'Selesaikan sesi hari ini untuk menjaga streak'}
              </p>
            </div>
          </div>

          <div className="w-full md:w-auto md:min-w-[340px] lg:min-w-[400px]">
            {renderStreakChecklistCircles()}
          </div>
        </div>
      </div>

      {/* Baris 2: Action Cards 2 Kolom Sejajar (Lessons & Reviews) — Desktop >= md & Tab Belajar Mobile */}
      <div
        className={`w-full max-w-5xl grid-cols-1 md:grid-cols-2 gap-3 md:gap-5 lg:gap-6 mb-3 md:mb-5 lg:mb-6 ${
          mobileTab === 'belajar' ? 'grid' : 'hidden md:grid'
        }`}
      >
        {/* Materi Hari Ini (Lessons) Card */}
        <div className="bg-[#141926] border border-[#232A3D] hover:border-blue-500/40 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 lg:p-6 shadow-xl flex flex-col justify-between transition-all">
          <div>
            <div className="flex items-center justify-between gap-3 mb-2.5 md:mb-4">
              <h2 className="text-base sm:text-xl lg:text-2xl font-bold text-white">Materi Hari Ini</h2>
              <span className="text-xs text-[#94A3B8] font-mono tabular-nums whitespace-nowrap">
                {loading ? '—' : `${lessons.length} tersedia`}
              </span>
            </div>

            {/* Uniform Queue Box (Hanya Daftar Kartu atau Teks Kosong) */}
            <div className="bg-[#0B0E17] border border-[#232A3D] rounded-xl sm:rounded-2xl p-2.5 sm:p-4 mb-2.5 md:mb-4">
              {lessons.length > 0 ? (
                <div className="flex items-center gap-2 overflow-x-auto py-1">
                  {lessons.map((l, idx) => {
                    const text = (l.type === 'kanji' ? l.kanji : l.word) || '';
                    const len = text.length;
                    const fontClass =
                      len <= 1
                        ? 'text-sm sm:text-base lg:text-lg'
                        : len === 2
                        ? 'text-xs sm:text-sm lg:text-base'
                        : len === 3
                        ? 'text-xs lg:text-sm tracking-tight'
                        : 'text-[11px] lg:text-xs tracking-tight';

                    return (
                      <div
                        key={idx}
                        title={`${text} (${l.meaning?.[0] || ''})`}
                        className={`font-jp inline-flex items-center justify-center bg-[#141926] border border-[#232A3D] rounded-lg sm:rounded-xl min-w-9 sm:min-w-10 lg:min-w-11 h-9 sm:h-10 lg:h-11 px-2 sm:px-2.5 font-bold text-white shadow-sm shrink-0 whitespace-nowrap transition-transform hover:scale-105 select-none ${fontClass}`}
                      >
                        {text}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#94A3B8] italic">
                  Tidak ada kartu untuk dipelajari saat ini.
                </p>
              )}
            </div>
          </div>

          <div>
            {!loading && lessons.length === 0 && nextLessonEstimate && (
              <p className="text-xs text-[#94A3B8] mb-2.5 flex items-center gap-1.5">
                <span aria-hidden="true">⏳</span>
                <span>{nextLessonEstimate}</span>
              </p>
            )}
            <Link
              to="/lessons"
              className={`w-full py-2.5 sm:py-3 lg:py-3.5 text-center font-bold rounded-xl sm:rounded-2xl transition-all shadow-lg text-xs sm:text-sm lg:text-base flex items-center justify-center gap-2 ${
                lessons.length > 0
                  ? 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-900/30 cursor-pointer'
                  : 'bg-[#1B2234] text-slate-500 cursor-not-allowed opacity-70 pointer-events-none border border-[#232A3D]'
              }`}
            >
              {lessons.length > 0 ? `Mulai Belajar →` : 'Belum Ada Materi'}
            </Link>
          </div>
        </div>

        {/* Review Hari Ini (Reviews) Card */}
        <div className="bg-[#141926] border border-[#232A3D] hover:border-purple-500/40 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 lg:p-6 shadow-xl flex flex-col justify-between transition-all">
          <div>
            <div className="flex items-center justify-between gap-3 mb-2.5 md:mb-4">
              <h2 className="text-base sm:text-xl lg:text-2xl font-bold text-white">Review Hari Ini</h2>
              <span className="text-xs text-[#94A3B8] font-mono tabular-nums whitespace-nowrap">
                {loading ? '—' : `${reviewSessionItems.length} siap`}
              </span>
            </div>

            {/* Uniform Queue Box (Hanya Daftar Kartu atau Teks Kosong) */}
            <div className="bg-[#0B0E17] border border-[#232A3D] rounded-xl sm:rounded-2xl p-2.5 sm:p-4 mb-2.5 md:mb-4">
              {reviewSessionItems.length > 0 ? (
                <div className="flex items-center gap-2 overflow-x-auto py-1">
                  {reviewSessionItems.map((r, idx) => {
                    const text = (r.type === 'kanji' ? r.kanji : r.word) || '';
                    const len = text.length;
                    const fontClass =
                      len <= 1
                        ? 'text-sm sm:text-base lg:text-lg'
                        : len === 2
                        ? 'text-xs sm:text-sm lg:text-base'
                        : len === 3
                        ? 'text-xs lg:text-sm tracking-tight'
                        : 'text-[11px] lg:text-xs tracking-tight';

                    return (
                      <div
                        key={idx}
                        title={`${text} (${r.meaning?.[0] || ''})`}
                        className={`font-jp inline-flex items-center justify-center bg-[#141926] border border-purple-800/50 rounded-lg sm:rounded-xl min-w-9 sm:min-w-10 lg:min-w-11 h-9 sm:h-10 lg:h-11 px-2 sm:px-2.5 font-bold text-purple-200 shadow-sm shrink-0 whitespace-nowrap transition-transform hover:scale-105 select-none ${fontClass}`}
                      >
                        {text}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#94A3B8] italic">
                  Tidak ada kartu untuk di-review saat ini.
                </p>
              )}
            </div>
          </div>

          <div>
            {!loading && reviewSessionItems.length === 0 && nextReviewEstimate && (
              <p className="text-xs text-[#94A3B8] mb-2 flex items-center gap-1.5">
                <span aria-hidden="true">⏳</span>
                <span>{nextReviewEstimate}</span>
              </p>
            )}
            <Link
              to="/reviews"
              className={`w-full py-2.5 sm:py-3 lg:py-3.5 text-center font-bold rounded-xl sm:rounded-2xl transition-all shadow-lg text-xs sm:text-sm lg:text-base flex items-center justify-center gap-2 ${
                reviewSessionItems.length > 0
                  ? 'bg-purple-600 hover:bg-purple-500 text-white shadow-purple-900/30 cursor-pointer'
                  : 'bg-[#1B2234] text-slate-500 cursor-not-allowed opacity-70 pointer-events-none border border-[#232A3D]'
              }`}
            >
              {reviewSessionItems.length > 0
                ? `Mulai Review →`
                : 'Belum Ada Review'}
            </Link>
          </div>
        </div>
      </div>

      {/* Baris 3 & 4 Desktop (>= md) | Terbagi ke Tab Belajar (Leech Pit) & Tab Statistik (Distribusi + Aktivitas) di Mobile (< md) */}
      <div className="w-full max-w-5xl grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-5 lg:gap-6 mb-4 md:mb-8 items-stretch">
        {/* Baris 3 - Kolom Kiri: Leech Pit */}
        <div
          className={`bg-[#141926] border border-[#232A3D] hover:border-rose-900/50 rounded-2xl sm:rounded-3xl shadow-xl flex-col justify-between transition-all h-full ${
            leeches.length === 0 ? 'px-3.5 py-3 md:p-5 lg:p-6' : 'p-3.5 sm:p-5 lg:p-6'
          } ${mobileTab === 'belajar' ? 'flex' : 'hidden md:flex'}`}
        >
          {leeches.length === 0 ? (
            <>
              {/* Compact 1-Line Empty State for Mobile (< md) */}
              <div className="flex md:hidden items-center justify-between gap-2 w-full">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base shrink-0" aria-hidden="true">🩸</span>
                  <h3 className="text-sm font-bold text-white whitespace-nowrap">Leech Pit</h3>
                </div>
                <span className="text-xs text-[#94A3B8] truncate">
                  {loading ? '—' : '0 kartu · Aman'}
                </span>
              </div>

              {/* Balanced Card Empty State for Desktop (>= md) */}
              <div className="hidden md:block">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3">
                    <span className="p-2 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-lg shrink-0">
                      🩸
                    </span>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-xl font-bold text-white">Leech Pit</h3>
                      <span className="text-xs font-mono text-[#94A3B8] tabular-nums">
                        {loading ? '—' : '0 kartu'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="bg-[#0B0E17] border border-[#232A3D] rounded-2xl p-4 text-[#94A3B8] text-xs italic">
                  Tidak ada kartu rawan lupa saat ini.
                </div>
              </div>
            </>
          ) : (
            <div>
              <div className="flex items-center justify-between gap-2.5 mb-3 md:mb-4">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <span className="p-1.5 sm:p-2 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-base sm:text-lg shrink-0">
                    🩸
                  </span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base sm:text-xl font-bold text-white">Leech Pit</h3>
                    <span className="text-xs font-mono text-[#94A3B8] tabular-nums">
                      {loading ? '—' : `${leeches.length} kartu`}
                    </span>
                  </div>
                </div>

                <Link
                  to="/leech-drill"
                  className="py-1.5 px-3 sm:py-2 sm:px-4 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white font-bold rounded-xl text-xs sm:text-sm transition-all shadow-lg shadow-rose-950/50 inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <span className="md:hidden">Latih →</span>
                  <span className="hidden md:inline">⚡ Mulai Leech Drill →</span>
                </Link>
              </div>

              <div className="bg-[#0B0E17] border border-[#232A3D] rounded-xl sm:rounded-2xl p-2.5 sm:p-4">
                <div className="flex flex-wrap items-center gap-2">
                  {leeches.map(({ item, mistakes }, idx) => (
                    <div
                      key={idx}
                      className="inline-flex items-center gap-2 bg-[#141926] border border-rose-900/40 rounded-lg sm:rounded-xl px-2.5 sm:px-3 py-1.5 text-white shadow-sm shrink-0"
                    >
                      <span className="font-jp text-sm sm:text-lg font-bold whitespace-nowrap">
                        {item.type === 'kanji' ? item.kanji : item.word}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 bg-rose-950/80 text-rose-300 rounded border border-rose-800/40 font-semibold tabular-nums">
                        {mistakes}x salah
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Baris 3 - Kolom Kanan: Distribusi Tahap SRS (Memuat Total Learned/Total di Pojok Kanan Atas) */}
        <div
          className={`bg-[#141926] border border-[#232A3D] rounded-2xl sm:rounded-3xl p-4 sm:p-5 lg:p-6 shadow-xl flex-col justify-between h-full ${
            mobileTab === 'statistik' ? 'flex' : 'hidden md:flex'
          }`}
        >
          <div className="flex items-center justify-between gap-3 mb-4">
            <h3 className="text-base sm:text-xl font-bold text-white">Distribusi Tahap SRS</h3>
            <span
              className="text-xs sm:text-sm font-mono font-semibold text-[#CBD5E1] tabular-nums whitespace-nowrap"
              title="Total materi yang telah dipelajari dari seluruh kurikulum"
            >
              {loading ? '—' : `${learnedCount}/${totalCurriculumCount} (${masteryPercentage}%)`}
            </span>
          </div>

          <div className="space-y-4">
            {/* Horizontal Segmented Bar */}
            <div className="h-3.5 w-full bg-[#0B0E17] border border-[#232A3D] rounded-full overflow-hidden flex">
              {totalTrackedSrs > 0 && !loading ? (
                <>
                  {labilPct > 0 && (
                    <div
                      className="h-full bg-amber-400 transition-all duration-300"
                      style={{ width: `${labilPct}%` }}
                      title={`Labil (Stage 1–2): ${srsDistribution.labil}`}
                    />
                  )}
                  {matangPct > 0 && (
                    <div
                      className="h-full bg-blue-500 transition-all duration-300"
                      style={{ width: `${matangPct}%` }}
                      title={`Matang (Stage 3–5): ${srsDistribution.matang}`}
                    />
                  )}
                  {burnedSrsPct > 0 && (
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${burnedSrsPct}%` }}
                      title={`Burned (Stage 6): ${srsDistribution.burned}`}
                    />
                  )}
                </>
              ) : null}
            </div>

            {/* Clean Legend & Counts */}
            <div className="grid grid-cols-3 divide-x divide-[#232A3D] pt-1">
              <div className="pr-2 sm:pr-3">
                <div className="flex items-center gap-1.5 text-xs text-[#94A3B8] mb-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0" />
                  <span className="truncate">Labil</span>
                </div>
                <p className="font-mono text-base sm:text-lg font-bold text-white tabular-nums">
                  {loading ? '—' : srsDistribution.labil}
                  <span className="text-[11px] font-normal text-[#94A3B8] ml-1.5">S1–2</span>
                </p>
              </div>
              <div className="px-2 sm:px-3">
                <div className="flex items-center gap-1.5 text-xs text-[#94A3B8] mb-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shrink-0" />
                  <span className="truncate">Matang</span>
                </div>
                <p className="font-mono text-base sm:text-lg font-bold text-white tabular-nums">
                  {loading ? '—' : srsDistribution.matang}
                  <span className="text-[11px] font-normal text-[#94A3B8] ml-1.5">S3–5</span>
                </p>
              </div>
              <div className="pl-2 sm:pl-3">
                <div className="flex items-center gap-1.5 text-xs text-[#94A3B8] mb-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                  <span className="truncate">Burned</span>
                </div>
                <p className="font-mono text-base sm:text-lg font-bold text-white tabular-nums">
                  {loading ? '—' : srsDistribution.burned}
                  <span className="text-[11px] font-normal text-[#94A3B8] ml-1.5">S6</span>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Baris 4 - Full-Width (col-span-2): Aktivitas 7 Hari Terakhir (Min - Sab) */}
        <div
          className={`md:col-span-2 bg-[#141926] border border-[#232A3D] rounded-2xl sm:rounded-3xl p-4 sm:p-5 lg:p-6 shadow-xl ${
            mobileTab === 'statistik' ? 'block' : 'hidden md:block'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-lg sm:text-xl font-bold text-white">Aktivitas 7 Hari Terakhir</h3>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Total kartu selesai per hari (Min–Sab)
              </p>
            </div>
            <span className="text-xs sm:text-sm font-mono text-blue-300 tabular-nums whitespace-nowrap">
              {loading ? '—' : `Minggu ini: ${weeklyTotalCards} kartu selesai`}
            </span>
          </div>

          <div className="relative bg-[#0B0E17] border border-[#232A3D] rounded-xl sm:rounded-2xl px-3 sm:px-6 lg:px-8 pt-4 pb-3">
            {/* Subtle Horizontal Guide Lines */}
            <div
              className="pointer-events-none absolute inset-x-3 sm:inset-x-6 lg:inset-x-8 top-10 bottom-9 flex flex-col justify-between"
              aria-hidden="true"
            >
              <div className="border-t border-dashed border-[#232A3D]/60 w-full" />
              <div className="border-t border-dashed border-[#232A3D]/60 w-full" />
              <div className="border-t border-[#232A3D]/80 w-full" />
            </div>

            <div className="relative z-10 grid grid-cols-7 gap-2 sm:gap-4 lg:gap-6 items-end">
              {weeklyBarData.map(bar => {
                const fillPct =
                  bar.count > 0 ? Math.max(14, Math.round((bar.count / maxDailyCards) * 100)) : 0;

                return (
                  <div
                    key={bar.dateKey}
                    className="flex flex-col items-center gap-2"
                    title={`${bar.label} (${bar.dateKey}): ${bar.count} kartu selesai`}
                  >
                    <span
                      className={`text-xs font-mono tabular-nums h-4 leading-none ${
                        bar.count > 0
                          ? bar.isToday
                            ? 'text-blue-300 font-semibold'
                            : 'text-slate-200 font-medium'
                          : 'text-slate-600'
                      }`}
                    >
                      {bar.count}
                    </span>

                    <div className="w-full max-w-[28px] sm:max-w-[36px] lg:max-w-[44px] h-24 sm:h-28 lg:h-32 bg-[#141926]/80 border border-[#232A3D] rounded-full p-1 flex items-end justify-center overflow-hidden">
                      {bar.count > 0 ? (
                        <div
                          className={`w-full rounded-full transition-all duration-300 ${
                            bar.isToday
                              ? 'bg-gradient-to-t from-blue-600 to-indigo-400 shadow-[0_0_16px_rgba(96,165,250,0.35)]'
                              : 'bg-blue-500/85'
                          }`}
                          style={{ height: `${fillPct}%` }}
                        />
                      ) : (
                        <div className="w-full h-1.5 rounded-full bg-[#232A3D]/80" />
                      )}
                    </div>

                    <span
                      className={`text-xs sm:text-sm font-medium ${
                        bar.isToday ? 'text-blue-300 font-semibold' : 'text-[#94A3B8]'
                      }`}
                    >
                      {bar.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* GitHub-Style Strict Reset Modal */}
      {isResetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-[#141926] border border-red-900/60 rounded-2xl sm:rounded-3xl p-5 sm:p-7 max-w-md sm:max-w-lg w-full shadow-2xl relative text-left">
            <div className="flex items-center justify-between pb-3 sm:pb-4 border-b border-[#232A3D] mb-4 sm:mb-5">
              <div className="flex items-center gap-2 text-red-400 font-bold text-base sm:text-lg">
                <span>⚠️</span>
                <span>Konfirmasi Reset Progres</span>
              </div>
              <button
                onClick={() => {
                  setIsResetModalOpen(false);
                  setResetInput('');
                }}
                disabled={isResetting}
                className="text-gray-500 hover:text-white transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 sm:space-y-4 text-xs sm:text-sm text-gray-300 leading-relaxed mb-5 sm:mb-6">
              <p>
                Tindakan ini <strong className="text-red-400">TIDAK DAPAT DIBATALKAN</strong>. Seluruh riwayat pembelajaran Anda, status kartu (Learned/Burned), interval SRS, serta streak hafalan akan dihapus permanen dari database.
              </p>
              <div className="bg-red-950/30 border border-red-900/50 rounded-xl p-3 text-xs text-red-300 font-mono">
                Semua Kanji dan Kosakata akan kembali berstatus belum dipelajari.
              </div>
              <p>
                Untuk melanjutkan, silakan ketik kalimat berikut di bawah ini:
              </p>
              <p className="font-mono font-bold select-all bg-[#0B0E17] border border-[#232A3D] px-3 py-2 rounded-lg text-center text-amber-300 tracking-wider text-xs sm:text-sm">
                {RESET_PHRASE}
              </p>
            </div>

            <input
              type="text"
              autoFocus
              value={resetInput}
              onChange={e => setResetInput(e.target.value)}
              disabled={isResetting}
              placeholder="Ketik kalimat konfirmasi persis..."
              className="w-full py-2.5 sm:py-3.5 px-3 sm:px-4 rounded-xl bg-[#0B0E17] border border-[#232A3D] text-white font-mono text-xs sm:text-sm mb-5 sm:mb-6 focus:outline-none focus:ring-2 focus:ring-red-500"
            />

            <div className="flex gap-2.5 sm:gap-3">
              <button
                onClick={() => {
                  setIsResetModalOpen(false);
                  setResetInput('');
                }}
                disabled={isResetting}
                className="w-1/2 py-2.5 sm:py-3 bg-[#0B0E17] hover:bg-[#1B2234] text-gray-300 rounded-xl font-semibold transition-all border border-[#232A3D] cursor-pointer text-xs sm:text-sm"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmReset}
                disabled={resetInput !== RESET_PHRASE || isResetting}
                className="w-1/2 py-2.5 sm:py-3 bg-red-600 hover:bg-red-500 disabled:bg-gray-800 disabled:text-gray-500 disabled:border-transparent text-white rounded-xl font-bold transition-all shadow-lg shadow-red-950/50 flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed border border-red-500 text-xs sm:text-sm"
              >
                {isResetting ? 'Mereset...' : 'Hapus & Reset Permanen'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Fixed Bottom Navigation Bar (Mobile < md only) */}
      <nav
        aria-label="Navigasi Dashboard Mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0B0E17]/95 backdrop-blur-md border-t border-[#232A3D] px-4 py-2"
      >
        <div className="max-w-md mx-auto grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setMobileTab('belajar');
              setIsStreakPopoverOpen(false);
            }}
            className={`min-h-[44px] rounded-xl flex items-center justify-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
              mobileTab === 'belajar'
                ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                : 'text-[#94A3B8] hover:text-white border border-transparent'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Belajar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileTab('statistik');
              setIsStreakPopoverOpen(false);
            }}
            className={`min-h-[44px] rounded-xl flex items-center justify-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
              mobileTab === 'statistik'
                ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                : 'text-[#94A3B8] hover:text-white border border-transparent'
            }`}
          >
            <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Statistik</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
