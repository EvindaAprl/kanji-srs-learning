import { useEffect, useState, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { auth } from '../firebase';
import {
  getLessonAvailability,
  LessonAvailability,
  CurriculumItem,
  getKanjiCharacter
} from '../utils/curriculum';
import { toRomajiReading, useRomajiPreference } from '../utils/kana';
import { KanaChartModal, KanaTableButton, RomajiToggleButton, SpeakButton } from './KanaHelpers';

export default function Lessons() {
  const [items, setItems] = useState<CurriculumItem[]>([]);
  const [availability, setAvailability] = useState<LessonAvailability | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isKanaModalOpen, setIsKanaModalOpen] = useState(false);
  const [showRomaji, toggleRomaji] = useRomajiPreference();
  const navigate = useNavigate();

  useEffect(() => {
    let isMounted = true;
    const fetchLessons = async () => {
      if (!auth.currentUser) {
        setLoading(false);
        return;
      }
      try {
        const res = await getLessonAvailability(auth.currentUser.uid);
        if (isMounted) {
          setAvailability(res);
          setItems(res.isLocked ? [] : res.items);
        }
      } catch (error) {
        console.error('Error fetching lessons:', error);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchLessons();
    return () => { isMounted = false; };
  }, []);

  const nextItem = useCallback(() => {
    if (currentIndex < items.length - 1) {
      setCurrentIndex(prev => prev + 1);
    } else if (items.length > 0) {
      navigate('/quiz', { state: { items } });
    }
  }, [currentIndex, items, navigate]);

  const prevItem = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex(prev => prev - 1);
    }
  }, [currentIndex]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isKanaModalOpen) return;

      if (items.length === 0) {
        if (e.key === 'Enter') {
          e.preventDefault();
          navigate('/dashboard');
        }
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        nextItem();
      } else if (e.key === 'ArrowLeft') {
        prevItem();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [items.length, nextItem, prevItem, navigate, isKanaModalOpen]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh]">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500 mb-4"></div>
        <p className="text-gray-400">Memuat materi belajar...</p>
      </div>
    );
  }

  if (items.length === 0) {
    const lockReason = availability?.lockReason || 'no_material';
    const lockIcon =
      lockReason === 'quota_exhausted' || lockReason === 'batch_cooldown'
        ? '⏳'
        : lockReason === 'unstable_cap'
        ? '🛡️'
        : '🎉';
    const lockTitle =
      lockReason === 'quota_exhausted'
        ? 'Kuota Siklus 12-Jam Habis'
        : lockReason === 'batch_cooldown'
        ? 'Jeda Antar Batch (30 Menit)'
        : lockReason === 'unstable_cap'
        ? 'Batas Kartu Labil Tercapai'
        : 'Tidak Ada Pelajaran Baru!';
    const lockDesc =
      availability?.lockMessage ||
      'Tidak ada materi untuk dipelajari saat ini.';
    const resetTimeFormatted = availability?.quotaResetAt
      ? new Date(availability.quotaResetAt).toLocaleString('id-ID', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit'
        })
      : '';
    const cooldownTimeFormatted = availability?.cooldownUntil
      ? new Date(availability.cooldownUntil).toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit'
        })
      : '';

    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] text-center p-4 sm:p-6">
        <div className="bg-gray-900 border border-gray-800 rounded-2xl sm:rounded-3xl p-5 sm:p-7 max-w-sm sm:max-w-md lg:max-w-lg w-full shadow-2xl">
          <div className="text-4xl sm:text-5xl mb-3 sm:mb-4">{lockIcon}</div>
          <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold mb-2 sm:mb-3 text-white">{lockTitle}</h2>
          <p className="text-gray-300 mb-4 text-xs sm:text-sm leading-relaxed">
            {lockDesc}
          </p>
          {lockReason === 'quota_exhausted' && resetTimeFormatted && (
            <div className="mb-6 bg-gray-950 border border-gray-800 rounded-xl px-3 py-2 text-xs text-blue-300 font-mono">
              Siklus baru terbuka: {resetTimeFormatted}
            </div>
          )}
          {lockReason === 'batch_cooldown' && cooldownTimeFormatted && (
            <div className="mb-6 bg-gray-950 border border-gray-800 rounded-xl px-3 py-2 text-xs text-blue-300 font-mono">
              Batch berikutnya siap pukul {cooldownTimeFormatted}
            </div>
          )}
          {lockReason !== 'quota_exhausted' && lockReason !== 'batch_cooldown' && <div className="mb-2" />}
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

  const item = items[currentIndex];
  const isKanji = item.type === 'kanji';
  const displayChar = isKanji ? item.kanji : item.word;

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center py-4 sm:py-6 px-3 sm:px-6 overflow-y-auto">
      {/* Header bar */}
      <div className="w-full max-w-lg sm:max-w-xl lg:max-w-3xl flex flex-wrap items-center justify-between gap-2 mb-2.5 sm:mb-4 px-1">
        <Link to="/dashboard" className="text-xs sm:text-sm text-gray-400 hover:text-white flex items-center gap-1 transition-colors whitespace-nowrap">
          ← Dashboard
        </Link>
        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          <RomajiToggleButton showRomaji={showRomaji} onToggle={toggleRomaji} />
          <KanaTableButton onClick={() => setIsKanaModalOpen(true)} />
          <span className="text-[11px] sm:text-xs bg-gray-800 text-gray-300 px-2.5 py-0.5 sm:py-1 rounded-full font-mono">
            {currentIndex + 1} / {items.length}
          </span>
          <span className={`text-[10px] sm:text-xs px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full font-bold uppercase tracking-wider ${
            isKanji ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/30' : 'bg-purple-600/30 text-purple-300 border border-purple-500/30'
          }`}>
            {isKanji ? 'Kanji' : 'Kosakata'}
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full max-w-lg sm:max-w-xl lg:max-w-3xl bg-gray-800 h-1 sm:h-1.5 rounded-full overflow-hidden mb-3 sm:mb-5">
        <div
          className="bg-blue-500 h-full transition-all duration-300 ease-out"
          style={{ width: `${((currentIndex + 1) / items.length) * 100}%` }}
        />
      </div>

      {/* Card Presentation */}
      <div className="w-full max-w-lg sm:max-w-xl lg:max-w-3xl bg-gray-900 border border-gray-800 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 lg:p-7 shadow-2xl flex flex-col gap-3 sm:gap-4 lg:gap-5">
        {/* Big Character Display */}
        <div className="text-center py-2.5 sm:py-4 lg:py-5 bg-gradient-to-b from-gray-800/60 to-gray-800/20 border border-gray-700/50 rounded-xl sm:rounded-2xl relative overflow-hidden">
          <h1 className="text-5xl sm:text-6xl lg:text-8xl font-bold tracking-wider text-white select-none">
            {displayChar}
          </h1>
          {item.jlpt_tag && (
            <span className="absolute top-2.5 sm:top-3 right-2.5 sm:right-3 text-[10px] sm:text-xs font-bold text-gray-400 bg-gray-900/80 px-2 py-0.5 rounded border border-gray-700">
              {item.jlpt_tag}
            </span>
          )}
        </div>

        {/* 1. Arti */}
        <div className="bg-gray-800/60 border border-gray-700/40 rounded-xl p-3 sm:p-4">
          <p className="text-[10px] sm:text-xs uppercase tracking-wider text-gray-400 font-bold mb-0.5 sm:mb-1">Arti Utama</p>
          <p className="text-xl sm:text-2xl font-bold text-blue-400 capitalize">
            {item.meaning.slice(0, 2).join(', ')}
          </p>
        </div>

        {/* 2. Cara Baca */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
          {isKanji ? (
            <>
              <div className="bg-gray-800/60 border border-gray-700/40 rounded-xl p-3 sm:p-4">
                <p className="text-[10px] sm:text-xs uppercase tracking-wider text-gray-400 font-bold mb-1.5">On'yomi (Katakana)</p>
                {item.onyomi && item.onyomi.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {item.onyomi.map((o, idx) => (
                      <div key={idx} className="inline-flex items-center gap-1.5 bg-gray-900/60 px-2 py-1 rounded-lg border border-gray-700/60">
                        <div className="flex flex-col">
                          <span className="font-jp text-sm sm:text-base font-medium text-emerald-400 leading-tight">{o}</span>
                          {showRomaji && (
                            <span className="text-[11px] font-mono text-sky-300/85 mt-0.5 leading-none">
                              {toRomajiReading(o)}
                            </span>
                          )}
                        </div>
                        <SpeakButton text={o} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-base sm:text-lg font-medium text-emerald-400">—</p>
                )}
              </div>
              <div className="bg-gray-800/60 border border-gray-700/40 rounded-xl p-3 sm:p-4">
                <p className="text-[10px] sm:text-xs uppercase tracking-wider text-gray-400 font-bold mb-1.5">Kun'yomi (Hiragana &amp; Okurigana)</p>
                <div className="text-base sm:text-lg font-medium text-emerald-400 flex flex-wrap gap-2">
                  {item.kunyomi && item.kunyomi.length > 0 ? (
                    item.kunyomi.map((k, idx) => (
                      <div key={idx} className="inline-flex items-center gap-1.5 bg-gray-900/60 px-2 py-1 rounded-lg border border-gray-700/60">
                        <div className="flex flex-col">
                          <span className="font-jp text-xs sm:text-sm leading-tight">
                            {k.includes('.') ? (
                              <>
                                <span className="text-emerald-300 font-bold">{k.split('.')[0]}</span>
                                <span className="text-emerald-500/70">.{k.split('.')[1]}</span>
                              </>
                            ) : (
                              <span>{k}</span>
                            )}
                          </span>
                          {showRomaji && (
                            <span className="text-[11px] font-mono text-sky-300/85 mt-0.5 leading-none">
                              {toRomajiReading(k)}
                            </span>
                          )}
                        </div>
                        <SpeakButton text={k} />
                      </div>
                    ))
                  ) : '—'}
                </div>
              </div>
            </>
          ) : (
            <div className="md:col-span-2 bg-gray-800/60 border border-gray-700/40 rounded-xl p-3 sm:p-4">
              <p className="text-[10px] sm:text-xs uppercase tracking-wider text-gray-400 font-bold mb-1.5">Cara Baca</p>
              {item.reading && item.reading.length > 0 ? (
                <div className="flex flex-wrap gap-2.5">
                  {item.reading.map((r, idx) => (
                    <div key={idx} className="inline-flex items-center gap-2 bg-gray-900/60 px-2.5 py-1.5 rounded-lg border border-gray-700/60">
                      <div className="flex flex-col">
                        <span className="font-jp text-lg sm:text-xl font-bold text-emerald-400 leading-tight">{r}</span>
                        {showRomaji && (
                          <span className="text-xs font-mono text-sky-300/85 mt-0.5 leading-none">
                            {toRomajiReading(r)}
                          </span>
                        )}
                      </div>
                      <SpeakButton text={r} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xl sm:text-2xl font-bold text-emerald-400">—</p>
              )}
            </div>
          )}
        </div>

        {/* 3. Struktur Radikal (Kanji) */}
        {isKanji && item.radicals_breakdown && (
          <div className="bg-gray-800/60 border border-gray-700/40 rounded-xl p-3 sm:p-4">
            <p className="text-[10px] sm:text-xs uppercase tracking-wider text-gray-400 font-bold mb-0.5 sm:mb-1">Struktur Radikal</p>
            <p className="text-xs sm:text-sm text-gray-200">
              {item.radicals_breakdown}
            </p>
          </div>
        )}

        {/* Kanji Penyusun (Vocab) */}
        {!isKanji && item.kanji_dependencies && item.kanji_dependencies.length > 0 && (
          <div className="bg-gray-800/60 border border-gray-700/40 rounded-xl p-3 sm:p-4">
            <p className="text-[10px] sm:text-xs uppercase tracking-wider text-gray-400 font-bold mb-1.5 sm:mb-2">
              Kanji Penyusun
            </p>
            <div className="flex flex-wrap gap-2">
              {item.kanji_dependencies.map(kId => (
                <div
                  key={kId}
                  className="flex items-center gap-1 px-3 py-1 bg-indigo-950/60 border border-indigo-800/60 rounded-xl"
                  title={kId}
                >
                  <span className="text-xl sm:text-2xl font-bold text-indigo-300">
                    {getKanjiCharacter(kId)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. Unified Mnemonic Story */}
        {item.unified_mnemonic && (
          <div className="bg-yellow-950/20 border border-yellow-700/30 rounded-xl p-3 sm:p-4">
            <p className="text-[10px] sm:text-xs uppercase tracking-wider text-yellow-500 font-bold mb-1.5 flex items-center gap-1.5">
              💡 Cerita Mnemonik
            </p>
            <p className="text-xs sm:text-sm text-yellow-100/90 leading-relaxed italic">
              {item.unified_mnemonic}
            </p>
          </div>
        )}

        {/* 5. Context Sentences (Reibun) for Vocab */}
        {!isKanji && item.context_sentences && item.context_sentences.length > 0 && (
          <div className="bg-purple-950/20 border border-purple-800/30 rounded-xl p-3 sm:p-4 space-y-2.5">
            <p className="text-[10px] sm:text-xs uppercase tracking-wider text-purple-400 font-bold flex items-center gap-1.5">
              💬 Contoh Kalimat (例文)
            </p>
            <div className="space-y-2">
              {item.context_sentences.map((sent, idx) => (
                <div key={idx} className="bg-gray-900/80 border border-gray-800 rounded-xl p-2.5 sm:p-3 flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="font-jp text-sm sm:text-base font-medium text-white tracking-wide">
                      {sent.japanese}
                    </p>
                    <p className="text-[11px] sm:text-xs text-gray-400 mt-0.5 sm:mt-1">
                      {sent.indonesian}
                    </p>
                  </div>
                  <SpeakButton text={sent.japanese} className="mt-0.5" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Navigation buttons */}
        <div className="flex items-center justify-between pt-1 sm:pt-2">
          <button
            onClick={prevItem}
            disabled={currentIndex === 0}
            className={`px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              currentIndex === 0
                ? 'opacity-30 cursor-not-allowed bg-gray-800 text-gray-500'
                : 'bg-gray-800 hover:bg-gray-700 text-white'
            }`}
          >
            ← Kembali
          </button>

          <button
            onClick={nextItem}
            className="px-4 sm:px-5 py-2 sm:py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold rounded-xl transition-all shadow-lg shadow-blue-900/30 flex items-center gap-1.5 cursor-pointer"
          >
            <span>{currentIndex < items.length - 1 ? 'Lanjut →' : 'Mulai Kuis →'}</span>
            <kbd className="px-1 py-0.5 bg-blue-800/60 rounded text-[10px] font-mono">↵</kbd>
          </button>
        </div>
      </div>

      <KanaChartModal isOpen={isKanaModalOpen} onClose={() => setIsKanaModalOpen(false)} />
    </div>
  );
}
