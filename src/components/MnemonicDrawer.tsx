import { CurriculumItem, getKanjiCharacter } from '../utils/curriculum';
import { hasJapaneseKana, toRomajiReading, useRomajiPreference } from '../utils/kana';
import { RomajiToggleButton, SpeakButton } from './KanaHelpers';

interface MnemonicDrawerProps {
  item: CurriculumItem;
  isOpen: boolean;
  onToggle: () => void;
  expectedAnswer?: string;
  isWrongState?: boolean;
}

export default function MnemonicDrawer({
  item,
  isOpen,
  onToggle,
  expectedAnswer,
  isWrongState = false
}: MnemonicDrawerProps) {
  const [showRomaji, toggleRomaji] = useRomajiPreference();

  // Prevent peeking/cheating: Info drawer is completely inaccessible until wrong answer is submitted
  if (!isWrongState) {
    return null;
  }

  const isKanji = item.type === 'kanji';
  const expectedHasKana = Boolean(expectedAnswer && hasJapaneseKana(expectedAnswer));
  const expectedReadingParts = expectedHasKana && expectedAnswer
    ? expectedAnswer.split(',').map(s => s.trim()).filter(Boolean)
    : [];

  return (
    <div className="w-full mt-3 sm:mt-4 transition-all duration-300">
      {/* Toggle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggle}
          className="px-3 py-1.5 rounded-lg sm:rounded-xl text-xs font-semibold bg-red-950/60 text-red-300 border border-red-800/80 hover:bg-red-900/60 transition-all cursor-pointer flex items-center gap-1.5"
        >
          <span>{isOpen ? '📖 Tutup Detail' : '📖 Buka Detail & Mnemonic'}</span>
          <kbd className="px-1.5 py-0.5 bg-black/40 rounded border border-white/20 text-[10px] font-mono text-gray-300">
            F
          </kbd>
        </button>

        <RomajiToggleButton showRomaji={showRomaji} onToggle={toggleRomaji} />
      </div>

      {/* Expanded Content Panel */}
      {isOpen && (
        <div className="mt-2.5 sm:mt-3 p-3.5 sm:p-5 bg-gray-950/90 border border-gray-800 rounded-xl sm:rounded-2xl text-left space-y-3 sm:space-y-4 animate-fade-in shadow-xl max-h-[45vh] overflow-y-auto">
          {/* Expected Answer */}
          {expectedAnswer && (
            <div className="p-2.5 sm:p-3 bg-red-950/40 border border-red-900/60 rounded-lg sm:rounded-xl text-xs text-red-200">
              <span className="font-bold text-red-400 uppercase tracking-wider block mb-1">Jawaban Benar:</span>
              {expectedHasKana ? (
                <div className="flex flex-wrap gap-2">
                  {expectedReadingParts.map((part, idx) => (
                    <div key={idx} className="inline-flex items-center gap-1.5 bg-black/35 border border-red-900/60 rounded-lg px-2 py-1">
                      <div className="flex flex-col">
                        <span className="font-jp font-semibold text-white text-xs sm:text-sm leading-tight">
                          {part}
                        </span>
                        {showRomaji && (
                          <span className="text-[10px] font-mono text-sky-300/90 mt-0.5 leading-none">
                            {toRomajiReading(part)}
                          </span>
                        )}
                      </div>
                      <SpeakButton text={part} />
                    </div>
                  ))}
                </div>
              ) : (
                <span className="font-semibold text-white text-xs sm:text-sm font-mono">{expectedAnswer}</span>
              )}
            </div>
          )}

          {/* Meaning Grid */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">
              Arti
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {item.meaning.slice(0, 2).map((m, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 bg-blue-950/50 border border-blue-900/50 text-blue-300 text-xs rounded-lg font-medium"
                >
                  {m}
                </span>
              ))}
            </div>
          </div>

          {/* Readings */}
          {isKanji ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {item.onyomi && item.onyomi.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">
                    On'yomi (Katakana)
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {item.onyomi.map((on, idx) => (
                      <div key={idx} className="inline-flex items-center gap-1.5 px-2 py-1 bg-indigo-950/40 border border-indigo-900/50 rounded-lg">
                        <div className="flex flex-col">
                          <span className="font-jp text-indigo-300 text-xs leading-tight">{on}</span>
                          {showRomaji && (
                            <span className="text-[10px] font-mono text-sky-300/85 mt-0.5 leading-none">
                              {toRomajiReading(on)}
                            </span>
                          )}
                        </div>
                        <SpeakButton text={on} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {item.kunyomi && item.kunyomi.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">
                    Kun'yomi (Hiragana)
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {item.kunyomi.map((kun, idx) => (
                      <div key={idx} className="inline-flex items-center gap-1.5 px-2 py-1 bg-emerald-950/40 border border-emerald-900/50 rounded-lg">
                        <div className="flex flex-col">
                          <span className="font-jp text-emerald-300 text-xs leading-tight">{kun}</span>
                          {showRomaji && (
                            <span className="text-[10px] font-mono text-sky-300/85 mt-0.5 leading-none">
                              {toRomajiReading(kun)}
                            </span>
                          )}
                        </div>
                        <SpeakButton text={kun} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            item.reading && item.reading.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">
                  Cara Baca
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {item.reading.map((r, idx) => (
                    <div key={idx} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-purple-950/50 border border-purple-900/50 rounded-lg">
                      <div className="flex flex-col">
                        <span className="font-jp text-purple-300 text-xs sm:text-sm leading-tight">{r}</span>
                        {showRomaji && (
                          <span className="text-[10px] font-mono text-sky-300/85 mt-0.5 leading-none">
                            {toRomajiReading(r)}
                          </span>
                        )}
                      </div>
                      <SpeakButton text={r} />
                    </div>
                  ))}
                </div>
              </div>
            )
          )}

          {/* Radicals Breakdown (Kanji) or Dependencies (Vocab) */}
          {isKanji && item.radicals_breakdown && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">
                Struktur Radikal
              </h4>
              <p className="text-xs text-amber-200/90 font-mono bg-amber-950/20 border border-amber-900/30 p-2.5 rounded-xl">
                {item.radicals_breakdown}
              </p>
            </div>
          )}

          {!isKanji && item.kanji_dependencies && item.kanji_dependencies.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">
                Kanji Penyusun
              </h4>
              <div className="flex flex-wrap gap-2">
                {item.kanji_dependencies.map(kId => (
                  <span
                    key={kId}
                    className="px-2.5 py-1 bg-indigo-950/60 border border-indigo-800/60 text-base font-bold text-indigo-300 rounded-lg shadow-sm"
                    title={kId}
                  >
                    {getKanjiCharacter(kId)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Unified Mnemonic Story */}
          {item.unified_mnemonic && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-1 flex items-center gap-1.5">
                <span>🧠</span>
                <span>Cerita Mnemonik</span>
              </h4>
              <p className="text-xs text-gray-300 leading-relaxed bg-gray-900/70 border border-gray-800/80 p-3 rounded-xl italic">
                "{item.unified_mnemonic}"
              </p>
            </div>
          )}

          {/* Reibun / Context Sentences (Vocab) */}
          {!isKanji && item.context_sentences && item.context_sentences.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-purple-400 mb-2 flex items-center gap-1.5">
                <span>💬</span>
                <span>Contoh Kalimat (例文)</span>
              </h4>
              <div className="space-y-2">
                {item.context_sentences.map((sent, idx) => (
                  <div key={idx} className="bg-gray-900/80 border border-purple-900/30 rounded-xl p-3 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-jp text-sm font-medium text-white tracking-wide">
                        {sent.japanese}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        {sent.indonesian}
                      </p>
                    </div>
                    <SpeakButton text={sent.japanese} className="mt-0.5" />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
