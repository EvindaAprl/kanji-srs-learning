import { collection, doc, getCountFromServer, getDoc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import {
  ABSENCE_GRACE_HOURS,
  BASE_LESSON_QUOTA,
  LEECH_MISTAKE_THRESHOLD,
  LESSON_BATCH_COOLDOWN_MINUTES,
  MAX_REENTRY_DUE_CARDS,
  MAX_VOCAB_LAG_BATCHES,
  QUOTA_WINDOW_HOURS,
  REENTRY_WAVE_INTERVAL_HOURS,
  REENTRY_WAVE_SIZE,
  UNSTABLE_POOL_CAP,
  calculateDynamicLessonsBatchSize,
  calculateDynamicReviewsBatchSize,
  deriveSrsStage
} from './srs';

// Global lookup map: k_1 -> 日, k_2 -> 一, etc. (populated dynamically from Firestore)
const kanjiCharMap: Record<string, string> = {};

/**
 * Returns the Kanji character (e.g., '日', '一') for a given kanji ID (e.g., 'k_1', 'k_2').
 * Falls back to the raw ID if not found.
 */
export function getKanjiCharacter(kId: string): string {
  return kanjiCharMap[kId] || kId;
}

export interface ContextSentence {
  japanese: string;
  indonesian: string;
}

export interface CurriculumItem {
  id: string;
  type: 'kanji' | 'vocab';
  kanji?: string; // used for kanji
  word?: string;  // used for vocab
  meaning: string[];
  reading?: string[];
  kunyomi?: string[];
  onyomi?: string[];
  radicals_breakdown?: string;
  unified_mnemonic?: string;
  kanji_dependencies?: string[];
  jlpt_tag?: string;
  context_sentences?: ContextSentence[];
}

export interface UserProgressRecord {
  itemId: string;
  status: 'learning' | 'learned' | 'burned';
  stage?: number;
  paceMultiplier?: number;
  isLeech?: boolean;
  stage3AtBatch?: number;
  accuracy?: number;
  correctStreak?: number;
  incorrectStreak?: number;
  nextReview?: string;
  lastReviewedAt?: string;
  hasPassedReview?: boolean;
  reviewCount?: number;
  mistakeCount?: number;
  recentMistakes?: number;
}

export interface UserProfileMeta {
  lastActiveAt: string;
  lastLessonAt?: string;
  quotaResetAt: string;
  lessonsCountInWindow: number;
  reviewsCountInWindow: number;
  lessonBatchesInWindow: number;
  reviewBatchesInWindow: number;
  totalLessonBatchesCompleted: number;
  sessionAccuracy: number;
  consecutiveKanjiBatches: number;
  streakCount: number;
  lastStudyDate?: string;
  dailyActivity?: Record<string, number>;
}

export interface LessonAvailability {
  items: CurriculumItem[];
  isLocked: boolean;
  lockReason: 'none' | 'unstable_cap' | 'batch_cooldown' | 'quota_exhausted' | 'no_material';
  lockMessage: string;
  quotaResetAt: string;
  cooldownUntil?: string;
  effectiveQuotaLimit: number;
  lessonsCountInWindow: number;
  remainingQuota: number;
  unstableCount: number;
  batchTargetSize: number;
}

export interface ReviewSessionPreview {
  batchItems: CurriculumItem[];
  totalHiddenDueCount: number;
}

async function commitOperationsInChunks(
  operations: Array<(batch: ReturnType<typeof writeBatch>) => void>
) {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = operations.slice(i, i + CHUNK_SIZE);
    slice.forEach(op => op(batch));
    await batch.commit();
  }
}

/**
 * Helper to parse numeric part of an ID (e.g. "k_1" -> 1, "k_14" -> 14, "v_1" -> 1)
 */
export function parseNumericId(id: string): number {
  const match = id.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

/**
 * Natural numeric sorter for curriculum items
 */
export function sortItemsByNumericId(items: CurriculumItem[]): CurriculumItem[] {
  return [...items].sort((a, b) => {
    const numA = parseNumericId(a.id);
    const numB = parseNumericId(b.id);
    return numA !== numB ? numA - numB : a.id.localeCompare(b.id);
  });
}

/**
 * Zero-Avalanche & Multi-Month Absence Protection + 12-Hour Quota Window Sync.
 * Runs whenever the user opens Dashboard or loads Reviews:
 * 1. Checks inactivity gap (grace period 24h). If exceeded:
 *    - Auto Time-Shift: Shifts nextReview of all active cards by +idleOffset without changing stage/status/paceMultiplier.
 *    - Staggered Re-Entry: Caps immediate due cards at 12 and spreads overflow in waves of 7 cards every +6h.
 * 2. Checks 12-hour quota window and resets counters when quotaResetAt expires.
 * 3. Updates lastActiveAt = now.
 */
export async function syncAbsenceAndQuotaState(userId: string): Promise<UserProfileMeta> {
  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const userRef = doc(db, 'users', userId);

  let rawProfile: Partial<UserProfileMeta> = {};
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      rawProfile = snap.data() as Partial<UserProfileMeta>;
    }
  } catch (err) {
    console.error('Error reading user profile:', err);
  }

  // 1. Check Multi-Month Absence Protection
  if (rawProfile.lastActiveAt) {
    const lastActiveMs = new Date(rawProfile.lastActiveAt).getTime();
    const graceMs = ABSENCE_GRACE_HOURS * 60 * 60 * 1000;
    const elapsedMs = nowMs - lastActiveMs;

    if (!Number.isNaN(lastActiveMs) && elapsedMs > graceMs) {
      const idleOffsetMs = elapsedMs - graceMs;
      try {
        const progressSnap = await getDocs(collection(db, 'users', userId, 'progress'));
        const shiftedRecords: Array<{
          ref: (typeof progressSnap.docs)[number]['ref'];
          itemId: string;
          stage: number;
          shiftedNextReviewMs: number;
        }> = [];

        const batchOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

        progressSnap.docs.forEach(docSnap => {
          const data = docSnap.data() as UserProgressRecord;
          if (data.status === 'learning' || data.status === 'learned') {
            const currentNextMs = data.nextReview ? new Date(data.nextReview).getTime() : nowMs;
            const shiftedNextMs = (Number.isNaN(currentNextMs) ? nowMs : currentNextMs) + idleOffsetMs;
            const itemId = data.itemId || docSnap.id;
            const stage = deriveSrsStage(data);

            shiftedRecords.push({
              ref: docSnap.ref,
              itemId,
              stage,
              shiftedNextReviewMs: shiftedNextMs
            });
          }
        });

        // Staggered Re-Entry check for cards that are still due after time-shift
        const dueAfterShift = shiftedRecords
          .filter(r => r.shiftedNextReviewMs <= nowMs)
          .sort((a, b) => {
            if (a.stage !== b.stage) return a.stage - b.stage;
            const numA = parseNumericId(a.itemId);
            const numB = parseNumericId(b.itemId);
            return numA !== numB ? numA - numB : a.itemId.localeCompare(b.itemId);
          });

        const staggeredMap = new Map<string, number>();
        if (dueAfterShift.length > MAX_REENTRY_DUE_CARDS) {
          const overflow = dueAfterShift.slice(MAX_REENTRY_DUE_CARDS);
          overflow.forEach((rec, idx) => {
            const waveIndex = Math.floor(idx / REENTRY_WAVE_SIZE) + 1;
            const waveTimeMs = nowMs + waveIndex * REENTRY_WAVE_INTERVAL_HOURS * 60 * 60 * 1000;
            staggeredMap.set(rec.itemId, waveTimeMs);
          });
        }

        shiftedRecords.forEach(rec => {
          const finalNextMs = staggeredMap.get(rec.itemId) ?? rec.shiftedNextReviewMs;
          const finalNextIso = new Date(finalNextMs).toISOString();
          batchOps.push((batch) => {
            batch.set(rec.ref, { nextReview: finalNextIso }, { merge: true });
          });
        });

        if (batchOps.length > 0) {
          await commitOperationsInChunks(batchOps);
        }
      } catch (err) {
        console.error('Error applying absence time-shift:', err);
      }
    }
  }

  // 2. Check 12-Hour Quota Window
  const windowMs = QUOTA_WINDOW_HOURS * 60 * 60 * 1000;
  const resetAtMs = rawProfile.quotaResetAt ? new Date(rawProfile.quotaResetAt).getTime() : 0;
  const isWindowExpired = !rawProfile.quotaResetAt || Number.isNaN(resetAtMs) || nowMs >= resetAtMs;

  const normalizedProfile: UserProfileMeta = {
    lastActiveAt: nowIso,
    ...(typeof rawProfile.lastLessonAt === 'string' && rawProfile.lastLessonAt.length > 0
      ? { lastLessonAt: rawProfile.lastLessonAt }
      : {}),
    quotaResetAt: isWindowExpired ? new Date(nowMs + windowMs).toISOString() : rawProfile.quotaResetAt!,
    lessonsCountInWindow: isWindowExpired ? 0 : (rawProfile.lessonsCountInWindow ?? 0),
    reviewsCountInWindow: isWindowExpired ? 0 : (rawProfile.reviewsCountInWindow ?? 0),
    lessonBatchesInWindow: isWindowExpired ? 0 : (rawProfile.lessonBatchesInWindow ?? 0),
    reviewBatchesInWindow: isWindowExpired ? 0 : (rawProfile.reviewBatchesInWindow ?? 0),
    totalLessonBatchesCompleted: rawProfile.totalLessonBatchesCompleted ?? 0,
    sessionAccuracy: typeof rawProfile.sessionAccuracy === 'number' ? rawProfile.sessionAccuracy : 100,
    consecutiveKanjiBatches: rawProfile.consecutiveKanjiBatches ?? 0,
    streakCount: typeof rawProfile.streakCount === 'number' && rawProfile.streakCount >= 0
      ? Math.floor(rawProfile.streakCount)
      : 0,
    ...(typeof rawProfile.lastStudyDate === 'string' && rawProfile.lastStudyDate.length > 0
      ? { lastStudyDate: rawProfile.lastStudyDate }
      : {}),
    ...(rawProfile.dailyActivity && typeof rawProfile.dailyActivity === 'object'
      ? { dailyActivity: rawProfile.dailyActivity }
      : {})
  };

  try {
    await setDoc(userRef, normalizedProfile, { merge: true });
  } catch (err) {
    console.error('Error updating user profile state:', err);
  }

  return normalizedProfile;
}

/**
 * Loads user progress from Firestore:
 * Returns:
 * - progressMap: all items user has started (learning, learned, burned)
 * - reviewedKanjiIds: Set of kanji IDs that have reached at least Stage 3 (lulus 2x Reviews)
 * - unstableCount: number of active cards currently in Stage 1-2
 * - dueReviewsCount: number of active cards currently due for review
 */
export async function getUserProgress(userId: string): Promise<{
  progressMap: Map<string, UserProgressRecord>;
  reviewedKanjiIds: Set<string>;
  unstableCount: number;
  dueReviewsCount: number;
}> {
  const progressMap = new Map<string, UserProgressRecord>();
  const reviewedKanjiIds = new Set<string>();
  let unstableCount = 0;
  let dueReviewsCount = 0;
  const nowMs = Date.now();

  try {
    const snap = await getDocs(collection(db, 'users', userId, 'progress'));
    snap.docs.forEach(docSnap => {
      const data = docSnap.data() as UserProgressRecord;
      const itemId = data.itemId || docSnap.id;
      const stage = deriveSrsStage(data);
      const normalizedRecord: UserProgressRecord = {
        ...data,
        itemId,
        stage
      };
      progressMap.set(itemId, normalizedRecord);

      // Kanji unlocks dependent Vocab only once it reaches Stage 3+ (passed 2x Reviews)
      if (itemId.startsWith('k_') && stage >= 3) {
        reviewedKanjiIds.add(itemId);
      }

      if (data.status !== 'burned' && stage > 0 && stage <= 2) {
        unstableCount++;
      }

      if (data.status === 'learning' || data.status === 'learned') {
        const nextMs = data.nextReview ? new Date(data.nextReview).getTime() : 0;
        if (!data.nextReview || Number.isNaN(nextMs) || nextMs <= nowMs) {
          dueReviewsCount++;
        }
      }
    });
  } catch (error) {
    console.error('Error fetching user progress:', error);
  }

  return { progressMap, reviewedKanjiIds, unstableCount, dueReviewsCount };
}

/**
 * Computes Lesson availability independently from Reviews queue:
 * 1. Unstable Pool Cap: Stage 1-2 cards < 15
 * 2. 12-Hour Quota: max 18 cards per 12h cycle
 * 3. Batch Cooldown: 30-minute cooldown after completing Lesson Quiz
 * Plus dynamic batch sizing (4-7 cards or 1-3 closing batch), Kanji-first prioritization, & Vocab Max-Lag = 2.
 */
export async function getLessonAvailability(
  userId: string,
  preloadedProfile?: UserProfileMeta
): Promise<LessonAvailability> {
  const profile = preloadedProfile ?? await syncAbsenceAndQuotaState(userId);
  const { progressMap, reviewedKanjiIds, unstableCount, dueReviewsCount } = await getUserProgress(userId);

  const lessonsCountInWindow = profile.lessonsCountInWindow ?? 0;
  const sessionAccuracy = profile.sessionAccuracy ?? 100;
  const effectiveQuotaLimit = BASE_LESSON_QUOTA;
  const remainingQuota = Math.max(0, effectiveQuotaLimit - lessonsCountInWindow);
  const nowMs = Date.now();

  // Check 1: Unstable Pool Cap (Stage 1-2 >= 15)
  if (unstableCount >= UNSTABLE_POOL_CAP) {
    return {
      items: [],
      isLocked: true,
      lockReason: 'unstable_cap',
      lockMessage: 'Perkuat dulu kartu yang masih baru di Reviews sebelum menambah Kanji baru.',
      quotaResetAt: profile.quotaResetAt,
      effectiveQuotaLimit,
      lessonsCountInWindow,
      remainingQuota,
      unstableCount,
      batchTargetSize: 0
    };
  }

  // Check 2: 12-Hour Quota Exhausted (max 18 cards)
  if (remainingQuota <= 0) {
    return {
      items: [],
      isLocked: true,
      lockReason: 'quota_exhausted',
      lockMessage: 'Kuota Lessons siklus ini sudah habis. Istirahatkan otakmu, batch baru terbuka 12 jam lagi!',
      quotaResetAt: profile.quotaResetAt,
      effectiveQuotaLimit,
      lessonsCountInWindow,
      remainingQuota: 0,
      unstableCount,
      batchTargetSize: 0
    };
  }

  // Check 3: 30-Minute Batch Cooldown after completing Lesson Quiz
  if (profile.lastLessonAt) {
    const lastLessonMs = new Date(profile.lastLessonAt).getTime();
    const cooldownMs = LESSON_BATCH_COOLDOWN_MINUTES * 60 * 1000;
    const cooldownEndMs = lastLessonMs + cooldownMs;
    if (!Number.isNaN(lastLessonMs) && nowMs < cooldownEndMs) {
      const remainingMinutes = Math.max(1, Math.ceil((cooldownEndMs - nowMs) / 60000));
      return {
        items: [],
        isLocked: true,
        lockReason: 'batch_cooldown',
        lockMessage: `Jeda batch aktif. Batch Lessons berikutnya terbuka dalam ${remainingMinutes} menit lagi.`,
        quotaResetAt: profile.quotaResetAt,
        cooldownUntil: new Date(cooldownEndMs).toISOString(),
        effectiveQuotaLimit,
        lessonsCountInWindow,
        remainingQuota,
        unstableCount,
        batchTargetSize: 0
      };
    }
  }

  // Calculate dynamic batch size (4-7 cards, or 1-3 closing batch)
  const batchTargetSize = calculateDynamicLessonsBatchSize({
    unstableCount,
    sessionAccuracy,
    dueReviewsCount,
    remainingQuota
  });

  if (batchTargetSize <= 0) {
    return {
      items: [],
      isLocked: true,
      lockReason: 'quota_exhausted',
      lockMessage: 'Kuota Lessons siklus ini sudah habis. Istirahatkan otakmu, batch baru terbuka 12 jam lagi!',
      quotaResetAt: profile.quotaResetAt,
      effectiveQuotaLimit,
      lessonsCountInWindow,
      remainingQuota: 0,
      unstableCount,
      batchTargetSize: 0
    };
  }

  // Fetch curriculum items from Firestore
  const [kanjiSnap, vocabSnap] = await Promise.all([
    getDocs(collection(db, 'kanji')),
    getDocs(collection(db, 'vocab'))
  ]);

  const allKanji: CurriculumItem[] = kanjiSnap.docs.map(docSnap => {
    const data = docSnap.data();
    if (docSnap.id && data.kanji) {
      kanjiCharMap[docSnap.id] = data.kanji;
    }
    return {
      id: docSnap.id,
      type: 'kanji',
      kanji: data.kanji,
      meaning: data.meaning || [],
      kunyomi: data.kunyomi || [],
      onyomi: data.onyomi || [],
      radicals_breakdown: data.radicals_breakdown || '',
      unified_mnemonic: data.unified_mnemonic || '',
      jlpt_tag: data.jlpt_tag || ''
    };
  });

  const allVocab: CurriculumItem[] = vocabSnap.docs.map(docSnap => {
    const data = docSnap.data();
    return {
      id: docSnap.id,
      type: 'vocab',
      word: data.word,
      meaning: data.meaning || [],
      reading: data.reading || [],
      kanji_dependencies: data.kanji_dependencies || [],
      jlpt_tag: data.jlpt_tag || '',
      context_sentences: data.context_sentences || []
    };
  });

  const unstudiedKanji = sortItemsByNumericId(allKanji.filter(k => !progressMap.has(k.id)));
  const unlockedVocab = sortItemsByNumericId(
    allVocab.filter(v => {
      if (progressMap.has(v.id)) return false;
      const deps = v.kanji_dependencies;
      if (!deps || !Array.isArray(deps) || deps.length === 0) return false;
      return deps.every(depId => reviewedKanjiIds.has(depId));
    })
  );

  if (unstudiedKanji.length === 0 && unlockedVocab.length === 0) {
    return {
      items: [],
      isLocked: true,
      lockReason: 'no_material',
      lockMessage: 'Tidak ada materi untuk dipelajari saat ini.',
      quotaResetAt: profile.quotaResetAt,
      effectiveQuotaLimit,
      lessonsCountInWindow,
      remainingQuota,
      unstableCount,
      batchTargetSize: 0
    };
  }

  // Kanji-first prioritization & Max-Lag = 2 Lesson Batches enforcement for Vocab
  const totalCompletedBatches = profile.totalLessonBatchesCompleted ?? 0;
  const consecutiveKanjiBatches = profile.consecutiveKanjiBatches ?? 0;

  let maxVocabLag = 0;
  if (unlockedVocab.length > 0) {
    unlockedVocab.forEach(v => {
      const deps = v.kanji_dependencies || [];
      const unlockedAtBatch = deps.reduce((maxB, depId) => {
        const depProg = progressMap.get(depId);
        return Math.max(maxB, depProg?.stage3AtBatch ?? 0);
      }, 0);
      const lag = totalCompletedBatches - unlockedAtBatch;
      if (lag > maxVocabLag) {
        maxVocabLag = lag;
      }
    });
  }

  const shouldPickVocab =
    unstudiedKanji.length === 0 ||
    (unlockedVocab.length > 0 &&
      (maxVocabLag >= MAX_VOCAB_LAG_BATCHES || consecutiveKanjiBatches >= 2));

  const selectedPool = shouldPickVocab ? unlockedVocab : unstudiedKanji;
  const currentBatch = selectedPool.slice(0, batchTargetSize);

  return {
    items: currentBatch,
    isLocked: false,
    lockReason: 'none',
    lockMessage: '',
    quotaResetAt: profile.quotaResetAt,
    effectiveQuotaLimit,
    lessonsCountInWindow,
    remainingQuota,
    unstableCount,
    batchTargetSize: currentBatch.length
  };
}

/**
 * Backward-compatible wrapper returning available lesson items
 */
export async function getAvailableLessons(userId: string): Promise<CurriculumItem[]> {
  const availability = await getLessonAvailability(userId);
  return availability.isLocked ? [] : availability.items;
}

/**
 * Fetches dynamic review batch (6-12 cards) after applying Zero-Avalanche Absence Protection.
 * Note: totalHiddenDueCount is strictly internal and must NEVER be displayed as a backlog count.
 */
export async function getDueReviewsSession(
  userId: string,
  skipSync: boolean = false
): Promise<ReviewSessionPreview> {
  if (!skipSync) {
    await syncAbsenceAndQuotaState(userId);
  }

  const { progressMap } = await getUserProgress(userId);
  const now = new Date();

  const dueEntries: Array<{ itemId: string; stage: number }> = [];
  progressMap.forEach((record, itemId) => {
    if (record.status === 'learning' || record.status === 'learned') {
      if (!record.nextReview || new Date(record.nextReview) <= now) {
        dueEntries.push({
          itemId,
          stage: deriveSrsStage(record)
        });
      }
    }
  });

  if (dueEntries.length === 0) {
    return { batchItems: [], totalHiddenDueCount: 0 };
  }

  const dueIdSet = new Set(dueEntries.map(e => e.itemId));
  const [kanjiSnap, vocabSnap] = await Promise.all([
    getDocs(collection(db, 'kanji')),
    getDocs(collection(db, 'vocab'))
  ]);

  const dueItems: Array<{ item: CurriculumItem; stage: number }> = [];

  kanjiSnap.docs.forEach(docSnap => {
    const data = docSnap.data();
    if (docSnap.id && data.kanji) {
      kanjiCharMap[docSnap.id] = data.kanji;
    }
    if (dueIdSet.has(docSnap.id)) {
      const stage = progressMap.get(docSnap.id)?.stage ?? 1;
      dueItems.push({
        item: {
          id: docSnap.id,
          type: 'kanji',
          kanji: data.kanji,
          meaning: data.meaning || [],
          kunyomi: data.kunyomi || [],
          onyomi: data.onyomi || [],
          radicals_breakdown: data.radicals_breakdown || '',
          unified_mnemonic: data.unified_mnemonic || '',
          jlpt_tag: data.jlpt_tag || ''
        },
        stage
      });
    }
  });

  vocabSnap.docs.forEach(docSnap => {
    if (dueIdSet.has(docSnap.id)) {
      const data = docSnap.data();
      const stage = progressMap.get(docSnap.id)?.stage ?? 1;
      dueItems.push({
        item: {
          id: docSnap.id,
          type: 'vocab',
          word: data.word,
          meaning: data.meaning || [],
          reading: data.reading || [],
          kanji_dependencies: data.kanji_dependencies || [],
          jlpt_tag: data.jlpt_tag || '',
          context_sentences: data.context_sentences || []
        },
        stage
      });
    }
  });

  // Sort: Kanji first, then Vocab, ordered by numeric ID
  dueItems.sort((a, b) => {
    if (a.item.type !== b.item.type) {
      return a.item.type === 'kanji' ? -1 : 1;
    }
    const numA = parseNumericId(a.item.id);
    const numB = parseNumericId(b.item.id);
    return numA !== numB ? numA - numB : a.item.id.localeCompare(b.item.id);
  });

  const dynamicBatchSize = calculateDynamicReviewsBatchSize(dueItems);
  const batchItems = dueItems.slice(0, dynamicBatchSize).map(entry => entry.item);

  return {
    batchItems,
    totalHiddenDueCount: dueItems.length
  };
}

/**
 * Backward-compatible wrapper returning the current active review batch
 */
export async function getDueReviews(userId: string): Promise<CurriculumItem[]> {
  const session = await getDueReviewsSession(userId);
  return session.batchItems;
}

/**
 * Fetches items marked for "Leech Pit" (kartu rawan lupa):
 * Strict threshold: isLeech === true OR recentMistakes >= 3.
 * Cards with only 1-2 mistakes MUST NOT enter Leech Pit.
 */
export async function getLeechItems(userId: string): Promise<{ item: CurriculumItem; mistakes: number }[]> {
  const { progressMap } = await getUserProgress(userId);
  const leechMap = new Map<string, number>();

  progressMap.forEach((record, itemId) => {
    if (record.status === 'burned') return;
    const recent = record.recentMistakes ?? 0;
    if (record.isLeech === true || recent >= LEECH_MISTAKE_THRESHOLD) {
      leechMap.set(itemId, Math.max(LEECH_MISTAKE_THRESHOLD, recent));
    }
  });

  if (leechMap.size === 0) return [];

  const results: { item: CurriculumItem; mistakes: number }[] = [];

  const [kanjiSnap, vocabSnap] = await Promise.all([
    getDocs(collection(db, 'kanji')),
    getDocs(collection(db, 'vocab'))
  ]);

  kanjiSnap.docs.forEach(docSnap => {
    const data = docSnap.data();
    if (docSnap.id && data.kanji) {
      kanjiCharMap[docSnap.id] = data.kanji;
    }
    if (leechMap.has(docSnap.id)) {
      results.push({
        item: {
          id: docSnap.id,
          type: 'kanji',
          kanji: data.kanji,
          meaning: data.meaning || [],
          kunyomi: data.kunyomi || [],
          onyomi: data.onyomi || [],
          radicals_breakdown: data.radicals_breakdown || '',
          unified_mnemonic: data.unified_mnemonic || '',
          jlpt_tag: data.jlpt_tag || ''
        },
        mistakes: leechMap.get(docSnap.id) || LEECH_MISTAKE_THRESHOLD
      });
    }
  });

  vocabSnap.docs.forEach(docSnap => {
    if (leechMap.has(docSnap.id)) {
      const data = docSnap.data();
      results.push({
        item: {
          id: docSnap.id,
          type: 'vocab',
          word: data.word,
          meaning: data.meaning || [],
          reading: data.reading || [],
          kanji_dependencies: data.kanji_dependencies || [],
          jlpt_tag: data.jlpt_tag || '',
          context_sentences: data.context_sentences || []
        },
        mistakes: leechMap.get(docSnap.id) || LEECH_MISTAKE_THRESHOLD
      });
    }
  });

  results.sort((a, b) => b.mistakes - a.mistakes);
  return results;
}

/**
 * Resets all user learning progress and quota/profile state in Firestore
 */
export async function resetAllUserProgress(userId: string): Promise<void> {
  const snap = await getDocs(collection(db, 'users', userId, 'progress'));
  if (!snap.empty) {
    const ops = snap.docs.map(docSnap => (batch: ReturnType<typeof writeBatch>) => {
      batch.delete(docSnap.ref);
    });
    await commitOperationsInChunks(ops);
  }

  const now = new Date();
  const resetWindowEnd = new Date(now.getTime() + QUOTA_WINDOW_HOURS * 60 * 60 * 1000);
  await setDoc(
    doc(db, 'users', userId),
    {
      lastActiveAt: now.toISOString(),
      lastLessonAt: '',
      quotaResetAt: resetWindowEnd.toISOString(),
      lessonsCountInWindow: 0,
      reviewsCountInWindow: 0,
      lessonBatchesInWindow: 0,
      reviewBatchesInWindow: 0,
      totalLessonBatchesCompleted: 0,
      sessionAccuracy: 100,
      consecutiveKanjiBatches: 0,
      streakCount: 0,
      lastStudyDate: '',
      dailyActivity: {}
    },
    { merge: true }
  );
}

/**
 * Fetches total number of curriculum items (Kanji + Vocab) in Firestore efficiently.
 */
export async function getTotalCurriculumCount(): Promise<number> {
  try {
    const [kanjiCountSnap, vocabCountSnap] = await Promise.all([
      getCountFromServer(collection(db, 'kanji')),
      getCountFromServer(collection(db, 'vocab'))
    ]);
    return kanjiCountSnap.data().count + vocabCountSnap.data().count;
  } catch (err) {
    console.error('Count aggregation fallback to getDocs:', err);
    const [kSnap, vSnap] = await Promise.all([
      getDocs(collection(db, 'kanji')),
      getDocs(collection(db, 'vocab'))
    ]);
    return kSnap.size + vSnap.size;
  }
}

export interface CurriculumItemWithProgress extends CurriculumItem {
  progress?: UserProgressRecord;
  learningStatus: 'burned' | 'learned' | 'learning' | 'unlocked' | 'locked' | 'unstudied';
  isUnlockedVocab?: boolean;
}

/**
 * Fetches the entire curriculum (all Kanji & all Vocab) combined with the user's progress.
 * Used by the Curriculum Library / Directory page to inspect upcoming & learned materials.
 */
export async function getAllCurriculumWithUserProgress(userId?: string): Promise<{
  kanjiList: CurriculumItemWithProgress[];
  vocabList: CurriculumItemWithProgress[];
  reviewedKanjiIds: Set<string>;
  totalKanji: number;
  totalVocab: number;
  learnedKanjiCount: number;
  learnedVocabCount: number;
}> {
  let progressMap = new Map<string, UserProgressRecord>();
  let reviewedKanjiIds = new Set<string>();

  if (userId) {
    const res = await getUserProgress(userId);
    progressMap = res.progressMap;
    reviewedKanjiIds = res.reviewedKanjiIds;
  }

  const [kanjiSnap, vocabSnap] = await Promise.all([
    getDocs(collection(db, 'kanji')),
    getDocs(collection(db, 'vocab'))
  ]);

  const allKanji: CurriculumItem[] = kanjiSnap.docs.map(docSnap => {
    const data = docSnap.data();
    if (docSnap.id && data.kanji) {
      kanjiCharMap[docSnap.id] = data.kanji;
    }
    return {
      id: docSnap.id,
      type: 'kanji',
      kanji: data.kanji,
      meaning: data.meaning || [],
      kunyomi: data.kunyomi || [],
      onyomi: data.onyomi || [],
      radicals_breakdown: data.radicals_breakdown || '',
      unified_mnemonic: data.unified_mnemonic || '',
      jlpt_tag: data.jlpt_tag || ''
    };
  });

  const allVocab: CurriculumItem[] = vocabSnap.docs.map(docSnap => {
    const data = docSnap.data();
    return {
      id: docSnap.id,
      type: 'vocab',
      word: data.word,
      meaning: data.meaning || [],
      reading: data.reading || [],
      kanji_dependencies: data.kanji_dependencies || [],
      jlpt_tag: data.jlpt_tag || '',
      context_sentences: data.context_sentences || []
    };
  });

  const sortedKanji = sortItemsByNumericId(allKanji);
  const sortedVocab = sortItemsByNumericId(allVocab);

  let learnedKanjiCount = 0;
  let learnedVocabCount = 0;

  const kanjiList: CurriculumItemWithProgress[] = sortedKanji.map(item => {
    const prog = progressMap.get(item.id);
    let learningStatus: CurriculumItemWithProgress['learningStatus'] = 'unstudied';
    if (prog) {
      learningStatus = prog.status;
      if (prog.status === 'learned' || prog.status === 'burned') {
        learnedKanjiCount++;
      }
    }
    return {
      ...item,
      progress: prog,
      learningStatus
    };
  });

  const vocabList: CurriculumItemWithProgress[] = sortedVocab.map(item => {
    const prog = progressMap.get(item.id);
    const deps = item.kanji_dependencies || [];
    const isUnlocked = deps.length > 0 && deps.every(depId => reviewedKanjiIds.has(depId));

    let learningStatus: CurriculumItemWithProgress['learningStatus'] = 'locked';
    if (prog) {
      learningStatus = prog.status;
      if (prog.status === 'learned' || prog.status === 'burned') {
        learnedVocabCount++;
      }
    } else if (isUnlocked) {
      learningStatus = 'unlocked';
    } else {
      learningStatus = 'locked';
    }

    return {
      ...item,
      progress: prog,
      learningStatus,
      isUnlockedVocab: isUnlocked
    };
  });

  return {
    kanjiList,
    vocabList,
    reviewedKanjiIds,
    totalKanji: kanjiList.length,
    totalVocab: vocabList.length,
    learnedKanjiCount,
    learnedVocabCount
  };
}
