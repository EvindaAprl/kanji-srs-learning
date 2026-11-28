import { useState, useEffect, useCallback } from 'react';
import * as wanakana from 'wanakana';

const ROMAJI_PREF_KEY = 'kotoji_show_romaji';
const ROMAJI_EVENT_NAME = 'kotoji:romaji-pref-change';

export interface KanaCell {
  kana: string;
  romaji: string;
}

export interface KanaRow {
  label: string;
  cells: Array<KanaCell | null>;
}

export const HIRAGANA_BASIC_ROWS: KanaRow[] = [
  { label: 'Vokal', cells: [{ kana: 'あ', romaji: 'a' }, { kana: 'い', romaji: 'i' }, { kana: 'う', romaji: 'u' }, { kana: 'え', romaji: 'e' }, { kana: 'お', romaji: 'o' }] },
  { label: 'K', cells: [{ kana: 'か', romaji: 'ka' }, { kana: 'き', romaji: 'ki' }, { kana: 'く', romaji: 'ku' }, { kana: 'け', romaji: 'ke' }, { kana: 'こ', romaji: 'ko' }] },
  { label: 'S', cells: [{ kana: 'さ', romaji: 'sa' }, { kana: 'し', romaji: 'shi' }, { kana: 'す', romaji: 'su' }, { kana: 'せ', romaji: 'se' }, { kana: 'そ', romaji: 'so' }] },
  { label: 'T', cells: [{ kana: 'た', romaji: 'ta' }, { kana: 'ち', romaji: 'chi' }, { kana: 'つ', romaji: 'tsu' }, { kana: 'て', romaji: 'te' }, { kana: 'と', romaji: 'to' }] },
  { label: 'N', cells: [{ kana: 'な', romaji: 'na' }, { kana: 'に', romaji: 'ni' }, { kana: 'ぬ', romaji: 'nu' }, { kana: 'ね', romaji: 'ne' }, { kana: 'の', romaji: 'no' }] },
  { label: 'H', cells: [{ kana: 'は', romaji: 'ha' }, { kana: 'ひ', romaji: 'hi' }, { kana: 'ふ', romaji: 'fu' }, { kana: 'へ', romaji: 'he' }, { kana: 'ほ', romaji: 'ho' }] },
  { label: 'M', cells: [{ kana: 'ま', romaji: 'ma' }, { kana: 'み', romaji: 'mi' }, { kana: 'む', romaji: 'mu' }, { kana: 'め', romaji: 'me' }, { kana: 'も', romaji: 'mo' }] },
  { label: 'Y', cells: [{ kana: 'や', romaji: 'ya' }, null, { kana: 'ゆ', romaji: 'yu' }, null, { kana: 'よ', romaji: 'yo' }] },
  { label: 'R', cells: [{ kana: 'ら', romaji: 'ra' }, { kana: 'り', romaji: 'ri' }, { kana: 'る', romaji: 'ru' }, { kana: 'れ', romaji: 're' }, { kana: 'ろ', romaji: 'ro' }] },
  { label: 'W/N', cells: [{ kana: 'わ', romaji: 'wa' }, null, { kana: 'を', romaji: 'wo' }, null, { kana: 'ん', romaji: 'n' }] }
];

export const HIRAGANA_DAKUTEN_ROWS: KanaRow[] = [
  { label: 'G', cells: [{ kana: 'が', romaji: 'ga' }, { kana: 'ぎ', romaji: 'gi' }, { kana: 'ぐ', romaji: 'gu' }, { kana: 'げ', romaji: 'ge' }, { kana: 'ご', romaji: 'go' }] },
  { label: 'Z', cells: [{ kana: 'ざ', romaji: 'za' }, { kana: 'じ', romaji: 'ji' }, { kana: 'ず', romaji: 'zu' }, { kana: 'ぜ', romaji: 'ze' }, { kana: 'ぞ', romaji: 'zo' }] },
  { label: 'D', cells: [{ kana: 'だ', romaji: 'da' }, { kana: 'ぢ', romaji: 'ji' }, { kana: 'づ', romaji: 'zu' }, { kana: 'で', romaji: 'de' }, { kana: 'ど', romaji: 'do' }] },
  { label: 'B', cells: [{ kana: 'ば', romaji: 'ba' }, { kana: 'び', romaji: 'bi' }, { kana: 'ぶ', romaji: 'bu' }, { kana: 'べ', romaji: 'be' }, { kana: 'ぼ', romaji: 'bo' }] },
  { label: 'P', cells: [{ kana: 'ぱ', romaji: 'pa' }, { kana: 'ぴ', romaji: 'pi' }, { kana: 'ぷ', romaji: 'pu' }, { kana: 'ぺ', romaji: 'pe' }, { kana: 'ぽ', romaji: 'po' }] }
];

export const KATAKANA_BASIC_ROWS: KanaRow[] = [
  { label: 'Vokal', cells: [{ kana: 'ア', romaji: 'a' }, { kana: 'イ', romaji: 'i' }, { kana: 'ウ', romaji: 'u' }, { kana: 'エ', romaji: 'e' }, { kana: 'オ', romaji: 'o' }] },
  { label: 'K', cells: [{ kana: 'カ', romaji: 'ka' }, { kana: 'キ', romaji: 'ki' }, { kana: 'ク', romaji: 'ku' }, { kana: 'ケ', romaji: 'ke' }, { kana: 'コ', romaji: 'ko' }] },
  { label: 'S', cells: [{ kana: 'サ', romaji: 'sa' }, { kana: 'シ', romaji: 'shi' }, { kana: 'ス', romaji: 'su' }, { kana: 'セ', romaji: 'se' }, { kana: 'ソ', romaji: 'so' }] },
  { label: 'T', cells: [{ kana: 'タ', romaji: 'ta' }, { kana: 'チ', romaji: 'chi' }, { kana: 'ツ', romaji: 'tsu' }, { kana: 'テ', romaji: 'te' }, { kana: 'ト', romaji: 'to' }] },
  { label: 'N', cells: [{ kana: 'ナ', romaji: 'na' }, { kana: 'ニ', romaji: 'ni' }, { kana: 'ヌ', romaji: 'nu' }, { kana: 'ネ', romaji: 'ne' }, { kana: 'ノ', romaji: 'no' }] },
  { label: 'H', cells: [{ kana: 'ハ', romaji: 'ha' }, { kana: 'ヒ', romaji: 'hi' }, { kana: 'フ', romaji: 'fu' }, { kana: 'ヘ', romaji: 'he' }, { kana: 'ホ', romaji: 'ho' }] },
  { label: 'M', cells: [{ kana: 'マ', romaji: 'ma' }, { kana: 'ミ', romaji: 'mi' }, { kana: 'ム', romaji: 'mu' }, { kana: 'メ', romaji: 'me' }, { kana: 'モ', romaji: 'mo' }] },
  { label: 'Y', cells: [{ kana: 'ヤ', romaji: 'ya' }, null, { kana: 'ユ', romaji: 'yu' }, null, { kana: 'ヨ', romaji: 'yo' }] },
  { label: 'R', cells: [{ kana: 'ラ', romaji: 'ra' }, { kana: 'リ', romaji: 'ri' }, { kana: 'ル', romaji: 'ru' }, { kana: 'レ', romaji: 're' }, { kana: 'ロ', romaji: 'ro' }] },
  { label: 'W/N', cells: [{ kana: 'ワ', romaji: 'wa' }, null, { kana: 'ヲ', romaji: 'wo' }, null, { kana: 'ン', romaji: 'n' }] }
];

export const KATAKANA_DAKUTEN_ROWS: KanaRow[] = [
  { label: 'G', cells: [{ kana: 'ガ', romaji: 'ga' }, { kana: 'ギ', romaji: 'gi' }, { kana: 'グ', romaji: 'gu' }, { kana: 'ゲ', romaji: 'ge' }, { kana: 'ゴ', romaji: 'go' }] },
  { label: 'Z', cells: [{ kana: 'ザ', romaji: 'za' }, { kana: 'ジ', romaji: 'ji' }, { kana: 'ズ', romaji: 'zu' }, { kana: 'ゼ', romaji: 'ze' }, { kana: 'ゾ', romaji: 'zo' }] },
  { label: 'D', cells: [{ kana: 'ダ', romaji: 'da' }, { kana: 'ヂ', romaji: 'ji' }, { kana: 'ヅ', romaji: 'zu' }, { kana: 'デ', romaji: 'de' }, { kana: 'ド', romaji: 'do' }] },
  { label: 'B', cells: [{ kana: 'バ', romaji: 'ba' }, { kana: 'ビ', romaji: 'bi' }, { kana: 'ブ', romaji: 'bu' }, { kana: 'ベ', romaji: 'be' }, { kana: 'ボ', romaji: 'bo' }] },
  { label: 'P', cells: [{ kana: 'パ', romaji: 'pa' }, { kana: 'ピ', romaji: 'pi' }, { kana: 'プ', romaji: 'pu' }, { kana: 'ペ', romaji: 'pe' }, { kana: 'ポ', romaji: 'po' }] }
];

export function hasJapaneseKana(text: string): boolean {
  return /[\u3040-\u309F\u30A0-\u30FF]/.test(text);
}

/**
 * Mengonversi tulisan Hiragana/Katakana ke Romaji menggunakan wanakana.toRomaji.
 */
export function toRomajiReading(kana: string): string {
  if (!kana) return '';
  return wanakana.toRomaji(kana.trim());
}

/**
 * Membaca preferensi tampilan Romaji dari localStorage (default aktif/true).
 */
function readRomajiPreference(): boolean {
  try {
    const stored = window.localStorage.getItem(ROMAJI_PREF_KEY);
    if (stored === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function useRomajiPreference(): [boolean, () => void] {
  const [showRomaji, setShowRomaji] = useState<boolean>(() => readRomajiPreference());

  useEffect(() => {
    const handleSync = () => {
      setShowRomaji(readRomajiPreference());
    };
    window.addEventListener(ROMAJI_EVENT_NAME, handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener(ROMAJI_EVENT_NAME, handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const toggleRomaji = useCallback(() => {
    setShowRomaji(prev => {
      const next = !prev;
      try {
        window.localStorage.setItem(ROMAJI_PREF_KEY, String(next));
      } catch {
        // Abaikan jika penyimpanan lokal dibatasi
      }
      window.dispatchEvent(new Event(ROMAJI_EVENT_NAME));
      return next;
    });
  }, []);

  return [showRomaji, toggleRomaji];
}

/**
 * Mendeteksi apakah browser/perangkat memiliki dukungan suara bahasa Jepang (ja-JP).
 */
function findJapaneseVoice(): SpeechSynthesisVoice | null {
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    return null;
  }

  try {
    const voices = window.speechSynthesis.getVoices();
    if (!Array.isArray(voices) || voices.length === 0) return null;
    return (
      voices.find(v => v.lang.toLowerCase() === 'ja-jp') ||
      voices.find(v => v.lang.toLowerCase().startsWith('ja')) ||
      null
    );
  } catch {
    return null;
  }
}

export function useJapaneseSpeech() {
  const [japaneseVoice, setJapaneseVoice] = useState<SpeechSynthesisVoice | null>(() =>
    findJapaneseVoice()
  );

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return;
    }

    const updateVoices = () => {
      setJapaneseVoice(findJapaneseVoice());
    };

    updateVoices();
    const synth = window.speechSynthesis;
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', updateVoices);
      return () => {
        synth.removeEventListener('voiceschanged', updateVoices);
      };
    }
    return undefined;
  }, []);

  const speak = useCallback(
    (rawText: string) => {
      if (!japaneseVoice || !rawText) return;
      const cleanText = rawText.replace(/[.\-]/g, '').trim();
      if (!cleanText) return;

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.lang = 'ja-JP';
        utterance.voice = japaneseVoice;
        utterance.rate = 0.9;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Abaikan kegagalan pemutaran audio agar sesi tetap lancar
      }
    },
    [japaneseVoice]
  );

  return {
    isSupported: Boolean(japaneseVoice),
    speak
  };
}
