import * as wanakana from 'wanakana';

// ============================================================================
// 1. SRS ENGINE CONSTANTS & TYPES
// ============================================================================

export const UNSTABLE_POOL_CAP = 15;
export const BASE_LESSON_QUOTA = 18;
export const LESSON_BATCH_COOLDOWN_MINUTES = 30;
export const QUOTA_WINDOW_HOURS = 12;
export const ABSENCE_GRACE_HOURS = 24;
export const MAX_REENTRY_DUE_CARDS = 12;
export const REENTRY_WAVE_SIZE = 7;
export const REENTRY_WAVE_INTERVAL_HOURS = 6;
export const LEECH_MISTAKE_THRESHOLD = 3;
export const MAX_VOCAB_LAG_BATCHES = 2;

export const STAGE_BASE_HOURS: Record<number, number> = {
  1: 0,
  2: 4,       // 4 jam
  3: 12,      // 12 jam (triggers Vocab unlock)
  4: 2 * 24,  // 2 hari
  5: 6 * 24,  // 6 hari
  6: 16 * 24, // 16 hari
  7: 0        // Burned
};

/**
 * Formats a Date into local calendar YYYY-MM-DD so daily streaks align with user's local day.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getPreviousLocalDateKey(date: Date = new Date()): string {
  const prev = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  return getLocalDateKey(prev);
}

/**
 * Returns the user's current live streak count without mutating or incrementing on login.
 * A streak remains active if the user studied today or yesterday; otherwise it resets to 0.
 */
export function computeEffectiveStreak(
  streakCount?: number,
  lastStudyDate?: string,
  now: Date = new Date()
): { effectiveStreak: number; isStudiedToday: boolean } {
  const saved = typeof streakCount === 'number' && streakCount > 0 ? Math.floor(streakCount) : 0;
  if (!lastStudyDate || saved === 0) {
    return { effectiveStreak: 0, isStudiedToday: false };
  }

  const todayKey = getLocalDateKey(now);
  if (lastStudyDate === todayKey) {
    return { effectiveStreak: saved, isStudiedToday: true };
  }

  const yesterdayKey = getPreviousLocalDateKey(now);
  if (lastStudyDate === yesterdayKey) {
    return { effectiveStreak: saved, isStudiedToday: false };
  }

  return { effectiveStreak: 0, isStudiedToday: false };
}

/**
 * Computes the next streak values ONLY when the user completes an active study session
 * (Lesson Quiz, Review batch, or Leech Drill). Never called on login or dashboard load.
 */
export function computeNextStreakUpdate(
  streakCount?: number,
  lastStudyDate?: string,
  now: Date = new Date()
): { streakCount: number; lastStudyDate: string } {
  const todayKey = getLocalDateKey(now);
  const yesterdayKey = getPreviousLocalDateKey(now);
  const saved = typeof streakCount === 'number' && streakCount > 0 ? Math.floor(streakCount) : 0;

  if (lastStudyDate === todayKey) {
    return { streakCount: Math.max(1, saved), lastStudyDate: todayKey };
  }

  if (lastStudyDate === yesterdayKey && saved > 0) {
    return { streakCount: saved + 1, lastStudyDate: todayKey };
  }

  return { streakCount: 1, lastStudyDate: todayKey };
}

/**
 * Merges newly completed Lessons, Reviews, or Leech Drill card count into dailyActivity map (capped to latest 30 days).
 */
export function mergeDailyActivity(
  existing: Record<string, number> | undefined,
  dateKey: string,
  addedCards: number
): Record<string, number> {
  const cleanMap: Record<string, number> = {};
  if (existing && typeof existing === 'object') {
    Object.entries(existing).forEach(([key, val]) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(key) && typeof val === 'number' && !Number.isNaN(val) && val >= 0) {
        cleanMap[key] = Math.floor(val);
      }
    });
  }

  const increment = Math.max(0, Math.floor(addedCards));
  cleanMap[dateKey] = (cleanMap[dateKey] ?? 0) + increment;

  // Keep only latest 30 entries to respect Firestore map bounds
  const sortedKeys = Object.keys(cleanMap).sort();
  const recentKeys = sortedKeys.slice(-30);
  const pruned: Record<string, number> = {};
  recentKeys.forEach(k => {
    pruned[k] = cleanMap[k];
  });
  return pruned;
}

export interface WeekDaySlot {
  label: string;
  dateKey: string;
  isToday: boolean;
  isFuture: boolean;
  isPast: boolean;
}

const SUN_TO_SAT_LABELS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MON_TO_SUN_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

/**
 * Returns the 7 days of the current week (Min -> Sab) in local time.
 */
export function getWeekDaysSunToSat(now: Date = new Date()): WeekDaySlot[] {
  const todayKey = getLocalDateKey(now);
  const dayOfWeek = now.getDay(); // 0 = Sun ... 6 = Sat
  const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);

  return SUN_TO_SAT_LABELS.map((label, idx) => {
    const d = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + idx);
    const dateKey = getLocalDateKey(d);
    return {
      label,
      dateKey,
      isToday: dateKey === todayKey,
      isFuture: idx > dayOfWeek,
      isPast: idx < dayOfWeek
    };
  });
}

/**
 * Returns the 7 days of the current week (Sen -> Min) in local time.
 */
export function getWeekDaysMonToSun(now: Date = new Date()): WeekDaySlot[] {
  const todayKey = getLocalDateKey(now);
  const monOffset = (now.getDay() + 6) % 7; // 0 = Mon ... 6 = Sun
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - monOffset);

  return MON_TO_SUN_LABELS.map((label, idx) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
    const dateKey = getLocalDateKey(d);
    return {
      label,
      dateKey,
      isToday: dateKey === todayKey,
      isFuture: idx > monOffset,
      isPast: idx < monOffset
    };
  });
}

/**
 * Formats a future wait duration into calm static Indonesian estimate text (no ticking seconds).
 */
export function formatStaticWaitEstimate(diffMs: number): string {
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return 'Segera tersedia';
  }
  const totalMinutes = Math.max(1, Math.round(diffMs / 60000));
  if (totalMinutes < 60) {
    return `Tersedia kembali dalam ±${totalMinutes} menit`;
  }
  const totalHours = Math.max(1, Math.round(diffMs / (60 * 60 * 1000)));
  if (totalHours < 24) {
    return `Tersedia kembali dalam ±${totalHours} jam`;
  }
  const totalDays = Math.max(1, Math.round(diffMs / (24 * 60 * 60 * 1000)));
  return `Tersedia kembali dalam ±${totalDays} hari`;
}

export function clampPaceMultiplier(val?: number): number {
  if (typeof val !== 'number' || Number.isNaN(val)) return 1.0;
  return Math.min(1.3, Math.max(0.8, Number(val.toFixed(2))));
}

export function deriveSrsStage(record?: {
  stage?: number;
  status?: string;
  correctStreak?: number;
}): number {
  if (!record) return 0;
  if (typeof record.stage === 'number' && record.stage >= 1 && record.stage <= 7) {
    return Math.round(record.stage);
  }
  if (record.status === 'burned') return 7;
  if (typeof record.correctStreak === 'number' && record.correctStreak >= 1) {
    return Math.min(6, Math.max(1, Math.round(record.correctStreak)));
  }
  if (record.status === 'learned') return 4;
  if (record.status === 'learning') return 1;
  return 0;
}

export function getStatusForStage(stage: number): 'learning' | 'learned' | 'burned' {
  if (stage >= 7) return 'burned';
  if (stage >= 4) return 'learned';
  return 'learning';
}

export interface SrsOutcomeInput {
  currentStage: number;
  currentPaceMultiplier?: number;
  prevRecentMistakes?: number;
  prevIsLeech?: boolean;
  mistakeCountInSession: number;
  recentMistakesAddedInSession: number;
  hasStrikePenalty: boolean;
  now?: Date;
}

export interface SrsOutcomeResult {
  stage: number;
  status: 'learning' | 'learned' | 'burned';
  paceMultiplier: number;
  nextReview: string;
  isLeech: boolean;
  recentMistakes: number;
  wasBurnLocked: boolean;
}

export function calculateNextSrsReview(input: SrsOutcomeInput): SrsOutcomeResult {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const baseStage = Math.min(6, Math.max(1, input.currentStage || 1));
  const currentPace = clampPaceMultiplier(input.currentPaceMultiplier);
  const prevRecent = input.prevRecentMistakes ?? 0;
  const prevIsLeech = Boolean(input.prevIsLeech || prevRecent >= LEECH_MISTAKE_THRESHOLD);

  // Case A: Clean pass (0 mistakes in this review session)
  if (input.mistakeCountInSession === 0 && !input.hasStrikePenalty) {
    const newPace = clampPaceMultiplier(currentPace + 0.05);
    const targetStage = baseStage + 1;
    const finalRecentMistakes = Math.max(0, prevRecent - 1);

    // Leech Burn-Lock: Block graduation to Stage 7 Burned if card is still a Leech
    if (targetStage >= 7 && prevIsLeech) {
      const lockMs = 7 * 24 * 60 * 60 * 1000;
      return {
        stage: 6,
        status: 'learned',
        paceMultiplier: newPace,
        nextReview: new Date(nowMs + lockMs).toISOString(),
        isLeech: true,
        recentMistakes: finalRecentMistakes,
        wasBurnLocked: true
      };
    }

    if (targetStage >= 7) {
      return {
        stage: 7,
        status: 'burned',
        paceMultiplier: newPace,
        nextReview: new Date(nowMs + 120 * 24 * 60 * 60 * 1000).toISOString(),
        isLeech: false,
        recentMistakes: finalRecentMistakes,
        wasBurnLocked: false
      };
    }

    const baseHours = STAGE_BASE_HOURS[targetStage] ?? 4;
    const intervalMs = Math.round(baseHours * 60 * 60 * 1000 * newPace);
    return {
      stage: targetStage,
      status: getStatusForStage(targetStage),
      paceMultiplier: newPace,
      nextReview: new Date(nowMs + intervalMs).toISOString(),
      isLeech: prevIsLeech,
      recentMistakes: finalRecentMistakes,
      wasBurnLocked: false
    };
  }

  // Case B: Mistakes in session (1-2 mistakes or 3-Strike Penalty)
  const newPace = clampPaceMultiplier(currentPace - 0.1);
  const finalRecentMistakes = prevRecent + Math.max(1, input.recentMistakesAddedInSession);
  const newIsLeech = prevIsLeech || finalRecentMistakes >= LEECH_MISTAKE_THRESHOLD;

  const newStage = input.hasStrikePenalty
    ? Math.max(1, baseStage - 1)
    : Math.max(1, baseStage);

  // Repeat interval: +4 hours for Stage 1-3, +1 day (24 hours) for Stage 4-6
  const repeatHours = newStage <= 3 ? 4 : 24;
  const repeatMs = repeatHours * 60 * 60 * 1000;

  return {
    stage: newStage,
    status: getStatusForStage(newStage),
    paceMultiplier: newPace,
    nextReview: new Date(nowMs + repeatMs).toISOString(),
    isLeech: newIsLeech,
    recentMistakes: finalRecentMistakes,
    wasBurnLocked: false
  };
}

export function calculateDynamicLessonsBatchSize(params: {
  unstableCount: number;
  sessionAccuracy: number;
  dueReviewsCount: number;
  remainingQuota: number;
}): number {
  const { unstableCount, sessionAccuracy, dueReviewsCount, remainingQuota } = params;
  if (remainingQuota <= 0) return 0;
  // Closing batch rule: allow 1-3 remaining cards to finish the quota cleanly
  if (remainingQuota <= 3) return remainingQuota;

  let targetSize = 5;
  if (unstableCount >= 11 || sessionAccuracy < 80) {
    targetSize = 4;
  } else if (dueReviewsCount === 0 && sessionAccuracy >= 90) {
    targetSize = 7;
  } else if (unstableCount <= 5 && sessionAccuracy >= 85) {
    targetSize = 6;
  }

  return Math.min(targetSize, remainingQuota);
}

export function calculateDynamicReviewsBatchSize(
  dueItemsWithStage: Array<{ stage: number }>
): number {
  const total = dueItemsWithStage.length;
  if (total <= 0) return 0;

  const earlyCount = dueItemsWithStage.filter(item => item.stage <= 2).length;
  const matureCount = dueItemsWithStage.filter(item => item.stage >= 4).length;

  const earlyRatio = earlyCount / total;
  const matureRatio = matureCount / total;

  let targetSize = 10;
  if (earlyRatio >= 0.5) {
    targetSize = 6;
  } else if (earlyRatio >= 0.25) {
    targetSize = 8;
  } else if (matureRatio >= 0.6) {
    targetSize = 12;
  }

  return Math.min(total, targetSize);
}

// ============================================================================
// 2. ANSWER VERIFICATION & INPUT NORMALIZATION
// ============================================================================

/**
 * Calculates Levenshtein distance between two strings
 */
export function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];
  const aLen = a.length;
  const bLen = b.length;

  if (aLen === 0) return bLen;
  if (bLen === 0) return aLen;

  for (let i = 0; i <= bLen; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= aLen; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= bLen; i++) {
    for (let j = 1; j <= aLen; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }

  return matrix[bLen][aLen];
}

/**
 * Normalizes Japanese reading string:
 * - strips okurigana dots '.', hyphens '-', and whitespace
 * - converts katakana to hiragana for uniform comparison
 */
export function normalizeKana(str: string): string {
  if (!str) return '';
  const clean = str.replace(/[.\-\s]/g, '');
  return wanakana.toHiragana(clean);
}

const NUMBER_WORD_MAP: [string, string][] = [
  // Multi-word numbers first
  ['sepuluh ribu', '10000'],
  ['ten thousand', '10000'],
  ['sembilan ribu', '9000'],
  ['delapan ribu', '8000'],
  ['tujuh ribu', '7000'],
  ['enam ribu', '6000'],
  ['lima ribu', '5000'],
  ['empat ribu', '4000'],
  ['tiga ribu', '3000'],
  ['dua ribu', '2000'],
  ['seribu', '1000'],
  ['one thousand', '1000'],
  ['a thousand', '1000'],
  ['thousand', '1000'],
  ['sembilan ratus', '900'],
  ['delapan ratus', '800'],
  ['tujuh ratus', '700'],
  ['enam ratus', '600'],
  ['lima ratus', '500'],
  ['empat ratus', '400'],
  ['tiga ratus', '300'],
  ['dua ratus', '200'],
  ['seratus', '100'],
  ['one hundred', '100'],
  ['a hundred', '100'],
  ['hundred', '100'],
  ['sembilan puluh', '90'],
  ['delapan puluh', '80'],
  ['tujuh puluh', '70'],
  ['enam puluh', '60'],
  ['lima puluh', '50'],
  ['empat puluh', '40'],
  ['tiga puluh', '30'],
  ['dua puluh', '20'],
  ['sembilan belas', '19'],
  ['delapan belas', '18'],
  ['tujuh belas', '17'],
  ['enam belas', '16'],
  ['lima belas', '15'],
  ['empat belas', '14'],
  ['tiga belas', '13'],
  ['dua belas', '12'],
  ['sebelas', '11'],
  ['sepuluh', '10'],
  ['ten', '10'],
  ['sembilan', '9'],
  ['nine', '9'],
  ['delapan', '8'],
  ['eight', '8'],
  ['tujuh', '7'],
  ['seven', '7'],
  ['enam', '6'],
  ['six', '6'],
  ['lima', '5'],
  ['five', '5'],
  ['empat', '4'],
  ['four', '4'],
  ['tiga', '3'],
  ['three', '3'],
  ['dua', '2'],
  ['two', '2'],
  ['satu', '1'],
  ['one', '1'],
  ['nol', '0'],
  ['zero', '0'],
];

/**
 * Normalizes number phrases in a string so that number words ("seratus", "hundred") 
 * and numeric digits ("100") match seamlessly.
 */
export function normalizeNumberWords(str: string): string {
  if (!str) return '';
  let normalized = str.toLowerCase().trim();

  for (const [word, digit] of NUMBER_WORD_MAP) {
    const regex = new RegExp(`(^|\\b)${word}(\\b|$)`, 'gi');
    normalized = normalized.replace(regex, `$1${digit}$2`);
  }

  return normalized.replace(/\s+/g, ' ').trim();
}

/**
 * Checks meaning with exact match, number-word normalization (e.g. '100' <-> 'seratus'),
 * and Levenshtein typo forgiveness (distance <= 2 for words > 4 chars, distance <= 1 for words <= 4 chars)
 */
export function verifyMeaning(expectedList: string[], userInput: string): { isCorrect: boolean; isTypo: boolean; matchedAnswer?: string } {
  const input = userInput.trim().toLowerCase();
  if (!input) return { isCorrect: false, isTypo: false };
  const inputNormalizedNum = normalizeNumberWords(input);

  // 1. Exact match check (raw & number-word normalized)
  for (const exp of expectedList) {
    const cleanExp = exp.toLowerCase().trim();
    if (cleanExp === input) {
      return { isCorrect: true, isTypo: false, matchedAnswer: exp };
    }
    const expNormalizedNum = normalizeNumberWords(cleanExp);
    if (expNormalizedNum === inputNormalizedNum) {
      return { isCorrect: true, isTypo: false, matchedAnswer: exp };
    }
  }

  // 2. Levenshtein typo check
  for (const exp of expectedList) {
    const cleanExp = exp.toLowerCase().trim();
    const dist = levenshteinDistance(cleanExp, input);
    const maxAllowedDist = cleanExp.length > 4 ? 2 : (cleanExp.length >= 3 ? 1 : 0);

    if (dist > 0 && dist <= maxAllowedDist) {
      return { isCorrect: true, isTypo: true, matchedAnswer: exp };
    }

    // Typo check on number-normalized form if transformed
    const expNormalizedNum = normalizeNumberWords(cleanExp);
    if (expNormalizedNum !== cleanExp || inputNormalizedNum !== input) {
      const distNum = levenshteinDistance(expNormalizedNum, inputNormalizedNum);
      const maxDistNum = expNormalizedNum.length > 4 ? 2 : (expNormalizedNum.length >= 3 ? 1 : 0);
      if (distNum > 0 && distNum <= maxDistNum) {
        return { isCorrect: true, isTypo: true, matchedAnswer: exp };
      }
    }
  }

  return { isCorrect: false, isTypo: false };
}

/**
 * Extracts and normalizes all valid readings for Kanji or Vocab.
 * Handles:
 * - Vocab: `reading` array
 * - Kanji: `kunyomi` (with okurigana dot stripping) and `onyomi` (katakana converted to hiragana)
 * Also includes root forms (e.g., "ひと.つ" allows both "ひとつ" and "ひと")
 */
export function getAllValidReadings(item: any): string[] {
  const readings = new Set<string>();

  // Vocab reading
  if (Array.isArray(item.reading)) {
    for (const r of item.reading) {
      if (r) {
        readings.add(normalizeKana(r));
      }
    }
  }

  // Kanji Kunyomi (e.g. "ひと.つ", "やす.む", "-び")
  if (Array.isArray(item.kunyomi)) {
    for (const k of item.kunyomi) {
      if (!k) continue;
      // Full kana without dots/hyphens (e.g., "ひとつ")
      readings.add(normalizeKana(k));

      // Root without okurigana (e.g., "ひと" from "ひと.つ")
      if (k.includes('.')) {
        const root = k.split('.')[0];
        if (root) readings.add(normalizeKana(root));
      }
    }
  }

  // Kanji Onyomi (e.g. "ニチ", "イチ")
  if (Array.isArray(item.onyomi)) {
    for (const o of item.onyomi) {
      if (o) {
        readings.add(normalizeKana(o));
      }
    }
  }

  return Array.from(readings);
}

/**
 * Checks reading answer against all valid readings
 */
export function verifyReading(item: any, userInput: string): { isCorrect: boolean; validReadings: string[] } {
  const validReadings = getAllValidReadings(item);
  const inputKana = normalizeKana(wanakana.toKana(userInput.trim()));

  const isCorrect = validReadings.some(expected => expected === inputKana);
  return { isCorrect, validReadings };
}

/**
 * Detects if the user answered the opposite question type
 * (e.g., entered Meaning when question asked for Reading, or entered Reading when asked for Meaning)
 */
export function checkInvertedAnswer(
  questionType: 'meaning' | 'reading',
  item: any,
  userInput: string
): { isInverted: boolean; message: string } {
  const trimmed = userInput.trim();
  if (!trimmed) return { isInverted: false, message: '' };

  const expectedType = questionType === 'reading' ? 'Cara Baca' : 'Arti';
  const standardizedMessage = `Jawaban terbalik! Masukkan ${expectedType}.`;

  if (questionType === 'reading') {
    // Question is READING, check if user inputted the MEANING instead
    const romajiConverted = wanakana.toRomaji(trimmed).trim();
    const directMeaningCheck = verifyMeaning(item.meaning || [], trimmed);
    const convertedMeaningCheck = verifyMeaning(item.meaning || [], romajiConverted);

    if (directMeaningCheck.isCorrect || convertedMeaningCheck.isCorrect) {
      return {
        isInverted: true,
        message: standardizedMessage
      };
    }
  } else if (questionType === 'meaning') {
    // Question is MEANING, check if user inputted the READING instead
    const readingCheck = verifyReading(item, trimmed);
    if (readingCheck.isCorrect) {
      return {
        isInverted: true,
        message: standardizedMessage
      };
    }
  }

  return { isInverted: false, message: '' };
}
