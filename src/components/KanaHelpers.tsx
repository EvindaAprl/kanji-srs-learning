import { useState, useEffect } from 'react';
import { BookA, Volume2, X } from 'lucide-react';
import {
  HIRAGANA_BASIC_ROWS,
  HIRAGANA_DAKUTEN_ROWS,
  KATAKANA_BASIC_ROWS,
  KATAKANA_DAKUTEN_ROWS,
  KanaRow,
  useJapaneseSpeech
} from '../utils/kana';

interface RomajiToggleButtonProps {
  showRomaji: boolean;
  onToggle: () => void;
  className?: string;
}

export function RomajiToggleButton({
  showRomaji,
  onToggle,
  className = ''
}: RomajiToggleButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={showRomaji}
      title={showRomaji ? 'Sembunyikan panduan baca Romaji' : 'Tampilkan panduan baca Romaji'}
      className={`text-[11px] sm:text-xs px-2 sm:px-2.5 py-1 rounded-lg border font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
        showRomaji
          ? 'bg-sky-950/70 text-sky-300 border-sky-700/60 hover:bg-sky-900/60'
          : 'bg-gray-900 text-gray-400 border-gray-700 hover:text-white'
      } ${className}`}
    >
      <span className="font-mono text-[10px] font-bold">Aa</span>
      <span>Romaji: {showRomaji ? 'Aktif' : 'Nonaktif'}</span>
    </button>
  );
}

interface SpeakButtonProps {
  text: string;
  label?: string;
  className?: string;
}

export function SpeakButton({ text, label, className = '' }: SpeakButtonProps) {
  const { isSupported, speak } = useJapaneseSpeech();

  if (!isSupported || !text.trim()) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={e => {
        e.stopPropagation();
        speak(text);
      }}
      title={`Dengarkan pelafalan: ${text.replace(/[.\-]/g, '')}`}
      aria-label={label || `Dengarkan pelafalan ${text.replace(/[.\-]/g, '')}`}
      className={`inline-flex items-center justify-center w-6 h-6 rounded-md bg-gray-900/90 hover:bg-blue-950/80 text-gray-400 hover:text-blue-300 border border-gray-700/80 hover:border-blue-700/60 transition-colors cursor-pointer shrink-0 ${className}`}
    >
      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  );
}

interface KanaTableButtonProps {
  onClick: () => void;
  className?: string;
}

export function KanaTableButton({ onClick, className = '' }: KanaTableButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Buka contekan tabel Hiragana & Katakana"
      className={`text-[11px] sm:text-xs px-2 sm:px-2.5 py-1 rounded-lg bg-gray-900 hover:bg-gray-800 text-indigo-300 hover:text-white border border-indigo-800/60 font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${className}`}
    >
      <BookA className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Tabel Kana</span>
    </button>
  );
}

interface KanaChartModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function KanaSectionGrid({
  title,
  rows,
  canSpeak,
  onSpeak
}: {
  title: string;
  rows: KanaRow[];
  canSpeak: boolean;
  onSpeak: (text: string) => void;
}) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-2">
        {title}
      </p>
      <div className="space-y-1.5">
        <div className="grid grid-cols-5 gap-1.5 text-center text-[10px] font-mono text-gray-500 pb-0.5">
          <span>a</span>
          <span>i</span>
          <span>u</span>
          <span>e</span>
          <span>o</span>
        </div>
        {rows.map(row => (
          <div key={row.label} className="grid grid-cols-5 gap-1.5">
            {row.cells.map((cell, idx) =>
              cell ? (
                <button
                  key={cell.kana}
                  type="button"
                  onClick={() => canSpeak && onSpeak(cell.kana)}
                  className={`rounded-lg bg-gray-950 border border-gray-800 py-1.5 px-1 flex flex-col items-center justify-center transition-colors ${
                    canSpeak
                      ? 'hover:border-blue-600/60 hover:bg-blue-950/30 cursor-pointer'
                      : 'cursor-default'
                  }`}
                  title={
                    canSpeak
                      ? `${cell.kana} (${cell.romaji}) — klik untuk dengar`
                      : `${cell.kana} (${cell.romaji})`
                  }
                >
                  <span className="font-jp text-base sm:text-lg font-bold text-white leading-tight">
                    {cell.kana}
                  </span>
                  <span className="text-[10px] font-mono text-sky-300/90 mt-0.5 leading-none">
                    {cell.romaji}
                  </span>
                </button>
              ) : (
                <div
                  key={`${row.label}-empty-${idx}`}
                  className="rounded-lg bg-gray-950/30 border border-gray-900/60"
                  aria-hidden="true"
                />
              )
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function KanaChartModal({ isOpen, onClose }: KanaChartModalProps) {
  const [activeScript, setActiveScript] = useState<'hiragana' | 'katakana'>('hiragana');
  const { isSupported, speak } = useJapaneseSpeech();

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc, true);
    return () => window.removeEventListener('keydown', handleEsc, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const basicRows = activeScript === 'hiragana' ? HIRAGANA_BASIC_ROWS : KATAKANA_BASIC_ROWS;
  const dakutenRows = activeScript === 'hiragana' ? HIRAGANA_DAKUTEN_ROWS : KATAKANA_DAKUTEN_ROWS;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tabel Referensi Hiragana dan Katakana"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-gray-900 border border-gray-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl max-h-[88vh] flex flex-col text-left"
        onClick={e => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-gray-800 mb-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <BookA className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>Tabel Kana</span>
            </h2>
            <p className="text-[11px] text-gray-400 mt-0.5">
              {isSupported
                ? 'Klik huruf Kana untuk mendengar pelafalannya. Sesi Anda tetap aman.'
                : 'Contekan cepat Hiragana & Katakana tanpa memutus sesi belajar.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Tabel Kana"
            className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Switcher Hiragana / Katakana */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-gray-950 border border-gray-800 rounded-xl mb-3.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveScript('hiragana')}
            className={`py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              activeScript === 'hiragana'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Hiragana (あいう)
          </button>
          <button
            type="button"
            onClick={() => setActiveScript('katakana')}
            className={`py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              activeScript === 'katakana'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            Katakana (アイウ)
          </button>
        </div>

        {/* Scrollable Kana Grid */}
        <div className="overflow-y-auto pr-1 space-y-5">
          <KanaSectionGrid
            title={activeScript === 'hiragana' ? 'Hiragana Dasar' : 'Katakana Dasar'}
            rows={basicRows}
            canSpeak={isSupported}
            onSpeak={speak}
          />

          <KanaSectionGrid
            title="Bunyi Tambahan (Dakuten & Handakuten)"
            rows={dakutenRows}
            canSpeak={isSupported}
            onSpeak={speak}
          />

          {/* Catatan Kombinasi Ringkas */}
          <div className="bg-gray-950 border border-gray-800 rounded-xl p-3 text-[11px] text-gray-300 space-y-1">
            <p className="font-bold text-gray-200">Catatan Bunyi Gabungan:</p>
            <p>
              • Huruf kecil <span className="font-jp text-white font-semibold">{activeScript === 'hiragana' ? 'ゃ ゅ ょ' : 'ャ ュ ョ'}</span> digabung dengan kolom <em>i</em> (mis.{' '}
              <span className="font-jp text-sky-300">{activeScript === 'hiragana' ? 'きゃ = kya, しゃ = sha, ちゃ = cha' : 'キャ = kya, シャ = sha, チャ = cha'}</span>).
            </p>
            <p>
              • Huruf kecil <span className="font-jp text-white font-semibold">{activeScript === 'hiragana' ? 'っ' : 'ッ'}</span> menggandakan konsonan berikutnya (mis.{' '}
              <span className="font-jp text-sky-300">{activeScript === 'hiragana' ? 'みっか = mikka' : 'カップ = kappu'}</span>).
            </p>
            {activeScript === 'katakana' && (
              <p>
                • Tanda <span className="font-jp text-white font-semibold">ー</span> memanjangkan bunyi vokal sebelumnya (mis. <span className="font-jp text-sky-300">カー = kaa</span>).
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
