import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { auth } from '../firebase';
import {
  getAllCurriculumWithUserProgress,
  CurriculumItemWithProgress,
  getKanjiCharacter
} from '../utils/curriculum';
import { deriveSrsStage } from '../utils/srs';
import { toRomajiReading, useRomajiPreference } from '../utils/kana';
import { RomajiToggleButton, SpeakButton } from './KanaHelpers';
import { Search, BookOpen, Flame, ArrowLeft, X } from 'lucide-react';

export default function CurriculumLibrary() {
  const [loading, setLoading] = useState(true);
  const [kanjiList, setKanjiList] = useState<CurriculumItemWithProgress[]>([]);
  const [vocabList, setVocabList] = useState<CurriculumItemWithProgress[]>([]);
  const [reviewedKanjiIds, setReviewedKanjiIds] = useState<Set<string>>(new Set());

  // Search & Filter state (Filter by Tipe removed as requested since grouping handles it)
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'studied' | 'unstudied' | 'burned'>('all');
  const [showRomaji, toggleRomaji] = useRomajiPreference();

  // Detail Modal inspection
  const [selectedItem, setSelectedItem] = useState<CurriculumItemWithProgress | null>(null);

  useEffect(() => {
    let isMounted = true;
    const loadCurriculum = async () => {
      try {
        const uid = auth.currentUser?.uid;
        const res = await getAllCurriculumWithUserProgress(uid);
        if (isMounted) {
          setKanjiList(res.kanjiList);
          setVocabList(res.vocabList);
          setReviewedKanjiIds(res.reviewedKanjiIds);
        }
      } catch (err) {
        console.error('Failed loading curriculum library:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadCurriculum();
    return () => { isMounted = false; };
  }, []);

  // Filtered items based on Status and Search Query
  const filteredItems = useMemo(() => {
    let items = [...kanjiList, ...vocabList];

    // Filter by status (Sudah Dipelajari vs Terkunci vs Burned)
    if (selectedStatus === 'studied') {
      items = items.filter(it => it.learningStatus === 'learned' || it.learningStatus === 'burned' || it.learningStatus === 'learning');
    } else if (selectedStatus === 'unstudied') {
      items = items.filter(it => it.learningStatus === 'unstudied' || it.learningStatus === 'locked' || it.learningStatus === 'unlocked');
    } else if (selectedStatus === 'burned') {
      items = items.filter(it => it.learningStatus === 'burned');
    }

    // Filter by search query
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      items = items.filter(it => {
        const charOrWord = (it.type === 'kanji' ? it.kanji : it.word) || '';
        const meanings = it.meaning || [];
        const readings = [
          ...(it.reading || []),
          ...(it.onyomi || []),
          ...(it.kunyomi || [])
        ];

        if (charOrWord.toLowerCase().includes(q)) return true;
        if (meanings.some(m => m.toLowerCase().includes(q))) return true;
        if (readings.some(r => r.toLowerCase().includes(q))) return true;
        if (it.id.toLowerCase().includes(q)) return true;
        return false;
      });
    }

    return items;
  }, [kanjiList, vocabList, selectedStatus, searchQuery]);

  // Overall metric counts
  const totalKanji = kanjiList.length;
  const totalVocab = vocabList.length;
  const studiedKanjiCount = kanjiList.filter(k => k.learningStatus === 'learned' || k.learningStatus === 'burned' || k.learningStatus === 'learning').length;
  const studiedVocabCount = vocabList.filter(v => v.learningStatus === 'learned' || v.learningStatus === 'burned' || v.learningStatus === 'learning').length;
  const totalStudied = studiedKanjiCount + studiedVocabCount;
  const burnedCount = [...kanjiList, ...vocabList].filter(i => i.learningStatus === 'burned').length;

  // Grouping strictly by Kanji and Kosakata
  const groupedSections = useMemo(() => {
    const kanjiItems = filteredItems.filter(item => item.type === 'kanji');
    const vocabItems = filteredItems.filter(item => item.type === 'vocab');

    const sections: {
      id: 'kanji' | 'vocab';
      title: string;
      icon: string;
      items: CurriculumItemWithProgress[];
      color: string;
    }[] = [];

    if (kanjiItems.length > 0) {
      sections.push({
        id: 'kanji',
        title: 'Kanji',
        icon: '🈸',
        items: kanjiItems,
        color: 'text-indigo-400 border-indigo-900/40 bg-indigo-950/20'
      });
    }

    if (vocabItems.length > 0) {
      sections.push({
        id: 'vocab',
        title: 'Kosakata',
        icon: '📖',
        items: vocabItems,
        color: 'text-purple-400 border-purple-900/40 bg-purple-950/20'
      });
    }

    return sections;
  }, [filteredItems]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh]">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500 mb-4"></div>
        <p className="text-gray-400 text-sm">Memuat direktori kurikulum...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center py-4 sm:py-6 lg:py-8 px-3 sm:px-6 lg:px-8 overflow-x-hidden overflow-y-auto">
      {/* Top Header Navigation */}
      <div className="w-full max-w-6xl flex items-center justify-start pb-3.5 sm:pb-4 lg:pb-5 border-b border-gray-800 mb-4 sm:mb-5 lg:mb-6">
        <Link
          to="/dashboard"
          className="text-xs sm:text-sm text-gray-400 hover:text-white inline-flex items-center gap-1.5 py-1 transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Kembali ke Dashboard</span>
        </Link>
      </div>

      {/* Main Title & Metric Stats */}
      <div className="w-full max-w-6xl mb-5 sm:mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-xl sm:text-3xl font-bold bg-gradient-to-r from-blue-400 via-indigo-300 to-purple-400 bg-clip-text text-transparent flex items-center gap-2">
              <BookOpen className="w-6 h-6 text-indigo-400 inline" />
              <span>Direktori Kanji & Kosakata</span>
            </h1>
            <p className="text-xs sm:text-sm text-gray-400 mt-1">
              Jelajahi seluruh materi Kanji dan Kosakata, periksa yang sudah dipelajari, serta intip materi yang masih terkunci.
            </p>
          </div>
        </div>

        {/* Stats Summary Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="bg-gray-900/90 border border-gray-800 rounded-xl p-3 text-center">
            <span className="text-[10px] uppercase font-bold text-gray-500 block mb-0.5">Kanji Terbuka</span>
            <div className="text-lg sm:text-xl font-bold text-indigo-300">
              {studiedKanjiCount} <span className="text-xs text-gray-500 font-normal">/ {totalKanji}</span>
            </div>
            <div className="w-full bg-gray-800 h-1 rounded-full mt-2 overflow-hidden">
              <div
                className="bg-indigo-500 h-full transition-all"
                style={{ width: `${totalKanji > 0 ? (studiedKanjiCount / totalKanji) * 100 : 0}%` }}
              />
            </div>
          </div>

          <div className="bg-gray-900/90 border border-gray-800 rounded-xl p-3 text-center">
            <span className="text-[10px] uppercase font-bold text-gray-500 block mb-0.5">Kosakata Terbuka</span>
            <div className="text-lg sm:text-xl font-bold text-purple-300">
              {studiedVocabCount} <span className="text-xs text-gray-500 font-normal">/ {totalVocab}</span>
            </div>
            <div className="w-full bg-gray-800 h-1 rounded-full mt-2 overflow-hidden">
              <div
                className="bg-purple-500 h-full transition-all"
                style={{ width: `${totalVocab > 0 ? (studiedVocabCount / totalVocab) * 100 : 0}%` }}
              />
            </div>
          </div>

          <div className="bg-gray-900/90 border border-gray-800 rounded-xl p-3 text-center">
            <span className="text-[10px] uppercase font-bold text-gray-500 block mb-0.5">Dikuasai (Burned)</span>
            <div className="text-lg sm:text-xl font-bold text-amber-400 flex items-center justify-center gap-1">
              <Flame className="w-4 h-4 text-amber-400" />
              <span>{burnedCount}</span>
            </div>
            <p className="text-[10px] text-gray-500 mt-1">Lulus interval SRS penuh</p>
          </div>

          <div className="bg-gray-900/90 border border-gray-800 rounded-xl p-3 text-center">
            <span className="text-[10px] uppercase font-bold text-gray-500 block mb-0.5">Total Kurikulum</span>
            <div className="text-lg sm:text-xl font-bold text-white">
              {totalKanji + totalVocab} <span className="text-xs text-gray-500 font-normal">kartu</span>
            </div>
            <p className="text-[10px] text-gray-500 mt-1">Materi Inti JLPT N5</p>
          </div>
        </div>
      </div>

      {/* Simplified Search & Status Filter Toolbar */}
      <div className="w-full max-w-6xl bg-gray-900/80 border border-gray-800 rounded-2xl p-3.5 sm:p-4 mb-5 sm:mb-6 space-y-3 shadow-lg">
        {/* Search Input */}
        <div className="relative w-full">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Cari kanji, kosakata, arti (mis. istirahat, satu), atau cara baca..."
            className="w-full pl-9 pr-8 py-2 bg-gray-950 border border-gray-800 rounded-xl text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>

        {/* Status Filter Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-800/60">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-gray-500 font-semibold mr-1">Status:</span>
            <button
              onClick={() => setSelectedStatus('all')}
              className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors cursor-pointer border ${
                selectedStatus === 'all'
                  ? 'bg-gray-800 text-white border-gray-600'
                  : 'bg-gray-950 text-gray-400 border-gray-800 hover:text-white'
              }`}
            >
              Semua ({totalKanji + totalVocab})
            </button>
            <button
              onClick={() => setSelectedStatus('studied')}
              className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors cursor-pointer border ${
                selectedStatus === 'studied'
                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700'
                  : 'bg-gray-950 text-gray-400 border-gray-800 hover:text-white'
              }`}
            >
              Sudah Dipelajari ({totalStudied})
            </button>
            <button
              onClick={() => setSelectedStatus('unstudied')}
              className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors cursor-pointer border ${
                selectedStatus === 'unstudied'
                  ? 'bg-gray-800 text-gray-200 border-gray-600'
                  : 'bg-gray-950 text-gray-400 border-gray-800 hover:text-white'
              }`}
            >
              Terkunci / Belum Dipelajari ({totalKanji + totalVocab - totalStudied})
            </button>
            <button
              onClick={() => setSelectedStatus('burned')}
              className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors cursor-pointer border ${
                selectedStatus === 'burned'
                  ? 'bg-amber-950/80 text-amber-300 border-amber-700'
                  : 'bg-gray-950 text-gray-400 border-gray-800 hover:text-white'
              }`}
            >
              🔥 Burned ({burnedCount})
            </button>
          </div>

          <RomajiToggleButton showRomaji={showRomaji} onToggle={toggleRomaji} />
        </div>
      </div>

      {/* Items Section List - Grouped by Kanji & Kosakata */}
      <div className="w-full max-w-6xl space-y-7 sm:space-y-8">
        {groupedSections.length === 0 || (groupedSections.every(s => s.items.length === 0)) ? (
          <div className="text-center py-12 bg-gray-900/60 border border-gray-800 rounded-2xl p-6">
            <p className="text-gray-400 text-sm">Tidak ada kartu yang cocok dengan filter atau kata kunci pencarian.</p>
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedStatus('all');
              }}
              className="mt-3 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-xs font-semibold rounded-xl text-white transition-colors cursor-pointer"
            >
              Atur Ulang Pencarian
            </button>
          </div>
        ) : (
          groupedSections.map(section => {
            if (section.items.length === 0) return null;

            return (
              <div key={section.id} className="space-y-3.5">
                {/* Clean Group Header (Kanji vs Kosakata) */}
                <div className="flex items-center justify-between border-b border-gray-800/80 pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl">{section.icon}</span>
                    <h2 className="text-base sm:text-lg font-bold text-white tracking-wide">
                      {section.title}
                    </h2>
                    <span className={`text-[11px] font-mono px-2.5 py-0.5 rounded-full border ${
                      section.id === 'kanji'
                        ? 'bg-indigo-950/80 text-indigo-300 border-indigo-800/50'
                        : 'bg-purple-950/80 text-purple-300 border-purple-800/50'
                    } font-semibold`}>
                      {section.items.length} kartu
                    </span>
                  </div>
                </div>

                {/* Cards Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3">
                  {section.items.map(item => {
                    const isKanji = item.type === 'kanji';
                    const displayChar = isKanji ? item.kanji : item.word;
                    const isBurned = item.learningStatus === 'burned';
                    const isStudied = item.learningStatus === 'learned' || item.learningStatus === 'burned' || item.learningStatus === 'learning';
                    const isLocked = !isStudied;
                    const jlptTag = item.jlpt_tag || 'N5';

                    return (
                      <div
                        key={item.id}
                        onClick={() => setSelectedItem(item)}
                        className={`group relative rounded-xl p-2.5 sm:p-3 transition-all cursor-pointer shadow-sm hover:shadow-md hover:-translate-y-0.5 flex flex-col justify-between overflow-hidden ${
                          isBurned
                            ? 'bg-gray-900/90 border border-amber-900/40 hover:border-amber-600/60'
                            : isStudied
                            ? 'bg-gray-900/90 border border-emerald-900/40 hover:border-emerald-600/60'
                            : 'bg-gray-950/95 border border-gray-800/60 hover:border-gray-700'
                        }`}
                      >
                        {/* Dark low-opacity overlay for Locked Cards */}
                        {isLocked && (
                          <div className="absolute inset-0 bg-black/55 backdrop-blur-[0.5px] pointer-events-none z-10 transition-opacity group-hover:bg-black/40" />
                        )}

                        <div className="relative z-20 flex flex-col h-full justify-between">
                          {/* Top Bar: Kanji/Vocab on left, JLPT Level on right */}
                          <div className="flex items-center justify-between mb-1.5">
                            <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                              isKanji
                                ? 'bg-indigo-950/60 text-indigo-300 border border-indigo-900/40'
                                : 'bg-purple-950/60 text-purple-300 border border-purple-900/40'
                            }`}>
                              {isKanji ? 'Kanji' : 'Kosakata'}
                            </span>

                            {/* JLPT Level on Right Top */}
                            {isBurned ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded font-mono uppercase bg-amber-950/80 text-amber-300 border border-amber-800/60 flex items-center gap-1 shadow-sm">
                                🔥 {jlptTag}
                              </span>
                            ) : isStudied ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded font-mono uppercase bg-emerald-950/80 text-emerald-300 border border-emerald-800/60 flex items-center gap-1 shadow-sm">
                                ✓ {jlptTag}
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded font-mono uppercase bg-gray-900/90 text-gray-500 border border-gray-800 flex items-center gap-1">
                                🔒 {jlptTag}
                              </span>
                            )}
                          </div>

                          {/* Character Display */}
                          <div className="text-center my-1.5">
                            <h3 className={`text-2xl sm:text-3xl font-bold tracking-wider select-none transition-transform group-hover:scale-105 ${
                              isStudied ? 'text-white' : 'text-gray-400 group-hover:text-gray-200'
                            }`}>
                              {displayChar}
                            </h3>
                            {/* Reading snippet */}
                            {(() => {
                              const rawSnippet = isKanji
                                ? (item.onyomi?.[0] || item.kunyomi?.[0] || '')
                                : (item.reading?.[0] || '');
                              const displaySnippet = isKanji
                                ? rawSnippet.replace('.', '')
                                : rawSnippet;

                              return (
                                <>
                                  <p className={`font-jp text-[11px] font-medium mt-1 truncate ${
                                    isStudied ? 'text-emerald-400' : 'text-gray-500'
                                  }`}>
                                    {displaySnippet || '—'}
                                  </p>
                                  {showRomaji && rawSnippet && (
                                    <p className={`text-[10px] font-mono truncate mt-0.5 ${
                                      isStudied ? 'text-sky-300/80' : 'text-gray-500/80'
                                    }`}>
                                      {toRomajiReading(rawSnippet)}
                                    </p>
                                  )}
                                </>
                              );
                            })()}
                          </div>

                          {/* Meaning Footer (Top 2 meanings) */}
                          <div className="mt-1 pt-1.5 border-t border-gray-800/70 text-center">
                            <p className={`text-[11px] font-medium capitalize truncate ${
                              isStudied ? 'text-gray-300' : 'text-gray-500'
                            }`} title={item.meaning.join(', ')}>
                              {item.meaning.slice(0, 2).join(', ')}
                            </p>

                            {/* Vocab Dependencies Preview */}
                            {!isKanji && item.kanji_dependencies && item.kanji_dependencies.length > 0 && (
                              <div className="flex items-center justify-center gap-1 mt-1.5">
                                <span className="text-[9px] text-gray-500 font-mono">Kanji:</span>
                                {item.kanji_dependencies.map(kId => {
                                  const isDepReviewed = reviewedKanjiIds.has(kId);
                                  return (
                                    <span
                                      key={kId}
                                      className={`text-[10px] font-bold px-1 rounded ${
                                        isDepReviewed
                                          ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-900/50'
                                          : 'bg-gray-900 text-gray-600 border border-gray-800'
                                      }`}
                                      title={`${kId} (${isDepReviewed ? 'Stage 3+ Terbuka' : 'Menunggu Stage 3'})`}
                                    >
                                      {getKanjiCharacter(kId)}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Comprehensive Item Detail Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl sm:rounded-3xl p-5 sm:p-7 max-w-lg w-full shadow-2xl relative text-left max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 sm:pb-4 border-b border-gray-800 mb-4 sm:mb-5">
              <div className="flex items-center gap-2">
                <span className={`text-[10px] sm:text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                  selectedItem.type === 'kanji'
                    ? 'bg-indigo-950/60 text-indigo-300 border-indigo-800/60'
                    : 'bg-purple-950/60 text-purple-300 border-purple-800/60'
                }`}>
                  {selectedItem.type === 'kanji' ? 'Kanji' : 'Kosakata'}
                </span>
                <span className="text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full bg-gray-800 text-gray-300 border border-gray-700 font-mono">
                  JLPT {selectedItem.jlpt_tag || 'N5'}
                </span>
                {selectedItem.learningStatus === 'burned' && (
                  <span className="text-[10px] px-2 py-0.5 rounded font-bold uppercase bg-amber-950/70 text-amber-300 border border-amber-800/60">
                    🔥 Burned
                  </span>
                )}
                {(selectedItem.learningStatus === 'learned' || selectedItem.learningStatus === 'learning') && (
                  <span className="text-[10px] px-2 py-0.5 rounded font-bold uppercase bg-emerald-950/70 text-emerald-300 border border-emerald-800/60">
                    ✓ Sudah Dipelajari
                  </span>
                )}
                {(selectedItem.learningStatus === 'unstudied' || selectedItem.learningStatus === 'locked' || selectedItem.learningStatus === 'unlocked') && (
                  <span className="text-[10px] px-2 py-0.5 rounded font-bold uppercase bg-gray-800 text-gray-400 border border-gray-700">
                    🔒 Terkunci / Belum Dipelajari
                  </span>
                )}
              </div>
              <button
                onClick={() => setSelectedItem(null)}
                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-gray-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Main Character Header */}
            <div className="text-center py-4 bg-gradient-to-b from-gray-800/50 to-gray-800/20 border border-gray-700/40 rounded-2xl relative mb-4">
              <h2 className="text-5xl sm:text-6xl font-bold text-white tracking-widest select-none">
                {selectedItem.type === 'kanji' ? selectedItem.kanji : selectedItem.word}
              </h2>
              {selectedItem.jlpt_tag && (
                <span className="absolute top-2.5 right-3 text-[10px] font-bold text-gray-400 bg-gray-900/90 px-2 py-0.5 rounded border border-gray-700">
                  {selectedItem.jlpt_tag}
                </span>
              )}
            </div>

            {/* Details Content */}
            <div className="space-y-3.5">
              {/* 1. Arti */}
              <div className="bg-gray-800/50 border border-gray-700/40 rounded-xl p-3 sm:p-4">
                <span className="text-[10px] uppercase font-bold text-gray-400 block mb-1">Arti</span>
                <p className="text-base sm:text-lg font-bold text-blue-400 capitalize mb-1">
                  {selectedItem.meaning.slice(0, 2).join(', ')}
                </p>
                {selectedItem.meaning.length > 2 && (
                  <p className="text-xs text-gray-400">
                    <span className="text-gray-500">Alternatif lain yang diterima:</span>{' '}
                    {selectedItem.meaning.slice(2).join(', ')}
                  </p>
                )}
              </div>

              {/* 2. Cara Baca */}
              <div className="bg-gray-800/50 border border-gray-700/40 rounded-xl p-3 sm:p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] uppercase font-bold text-gray-400">Cara Baca</span>
                  <RomajiToggleButton showRomaji={showRomaji} onToggle={toggleRomaji} />
                </div>
                {selectedItem.type === 'kanji' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-gray-500 font-semibold block mb-1">On'yomi (Katakana):</span>
                      {selectedItem.onyomi && selectedItem.onyomi.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {selectedItem.onyomi.map((on, idx) => (
                            <div key={idx} className="inline-flex items-center gap-1.5 bg-gray-900/70 border border-gray-800 rounded-lg px-2 py-1">
                              <div className="flex flex-col">
                                <span className="font-jp text-emerald-400 font-medium text-sm leading-tight">{on}</span>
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
                      ) : (
                        <span className="text-emerald-400 font-medium text-sm">—</span>
                      )}
                    </div>
                    <div>
                      <span className="text-gray-500 font-semibold block mb-1">Kun'yomi (Hiragana):</span>
                      {selectedItem.kunyomi && selectedItem.kunyomi.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {selectedItem.kunyomi.map((kun, idx) => (
                            <div key={idx} className="inline-flex items-center gap-1.5 bg-gray-900/70 border border-gray-800 rounded-lg px-2 py-1">
                              <div className="flex flex-col">
                                <span className="font-jp text-emerald-400 font-medium text-sm leading-tight">{kun}</span>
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
                      ) : (
                        <span className="text-emerald-400 font-medium text-sm">—</span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    {selectedItem.reading && selectedItem.reading.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {selectedItem.reading.map((r, idx) => (
                          <div key={idx} className="inline-flex items-center gap-2 bg-gray-900/70 border border-gray-800 rounded-lg px-2.5 py-1.5">
                            <div className="flex flex-col">
                              <span className="font-jp text-emerald-400 font-medium text-base sm:text-lg leading-tight">{r}</span>
                              {showRomaji && (
                                <span className="text-[11px] font-mono text-sky-300/85 mt-0.5 leading-none">
                                  {toRomajiReading(r)}
                                </span>
                              )}
                            </div>
                            <SpeakButton text={r} />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-emerald-400 font-medium text-base sm:text-lg">—</span>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Radicals / Kanji Dependencies */}
              {selectedItem.type === 'kanji' && selectedItem.radicals_breakdown && (
                <div className="bg-gray-800/50 border border-gray-700/40 rounded-xl p-3 sm:p-4">
                  <span className="text-[10px] uppercase font-bold text-gray-400 block mb-1">Struktur Radikal</span>
                  <p className="text-xs sm:text-sm text-gray-200">
                    {selectedItem.radicals_breakdown}
                  </p>
                </div>
              )}

              {selectedItem.type === 'vocab' && selectedItem.kanji_dependencies && selectedItem.kanji_dependencies.length > 0 && (
                <div className="bg-gray-800/50 border border-gray-700/40 rounded-xl p-3 sm:p-4">
                  <span className="text-[10px] uppercase font-bold text-gray-400 block mb-1.5">Kanji Penyusun</span>
                  <div className="flex flex-wrap gap-2">
                    {selectedItem.kanji_dependencies.map(kId => {
                      const isReviewed = reviewedKanjiIds.has(kId);
                      return (
                        <div
                          key={kId}
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs ${
                            isReviewed
                              ? 'bg-emerald-950/60 border-emerald-800/60 text-emerald-300'
                              : 'bg-gray-950 border-gray-800 text-gray-400'
                          }`}
                        >
                          <span className="text-lg font-bold">
                            {getKanjiCharacter(kId)}
                          </span>
                          <span className="text-[10px] font-mono">
                            {isReviewed ? '✓ Stage 3+' : '⏳ < Stage 3'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4. Mnemonic Story */}
              {selectedItem.unified_mnemonic && (
                <div className="bg-yellow-950/20 border border-yellow-800/30 rounded-xl p-3 sm:p-4">
                  <span className="text-[10px] uppercase font-bold text-yellow-500 block mb-1">💡 Cerita Mnemonik</span>
                  <p className="text-xs sm:text-sm text-yellow-100/90 leading-relaxed italic">
                    {selectedItem.unified_mnemonic}
                  </p>
                </div>
              )}

              {/* 5. Context Sentences (Vocab) */}
              {selectedItem.type === 'vocab' && selectedItem.context_sentences && selectedItem.context_sentences.length > 0 && (
                <div className="bg-purple-950/20 border border-purple-800/30 rounded-xl p-3 sm:p-4 space-y-2">
                  <span className="text-[10px] uppercase font-bold text-purple-400 block">💬 Contoh Kalimat (例文)</span>
                  {selectedItem.context_sentences.map((sent, idx) => (
                    <div key={idx} className="bg-gray-950/70 border border-gray-800/80 rounded-xl p-2.5 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-jp text-xs sm:text-sm text-white font-medium">{sent.japanese}</p>
                        <p className="text-[11px] text-gray-400 mt-0.5">{sent.indonesian}</p>
                      </div>
                      <SpeakButton text={sent.japanese} className="mt-0.5" />
                    </div>
                  ))}
                </div>
              )}

              {/* 6. SRS Progress Info */}
              <div className="bg-gray-950 border border-gray-800 rounded-xl p-3 sm:p-4">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] uppercase font-bold text-gray-500">Status Progres Belajar</span>
                  {selectedItem.progress?.isLeech && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-rose-950/70 text-rose-300 border border-rose-800/60">
                      🩸 Leech Pit
                    </span>
                  )}
                </div>
                {selectedItem.progress ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                    <div className="bg-gray-900 p-2 rounded-lg border border-gray-800">
                      <span className="text-[10px] text-gray-500 block">Status &amp; Stage</span>
                      <span className="font-bold capitalize text-white">
                        {selectedItem.progress.status} (S{deriveSrsStage(selectedItem.progress)}/7)
                      </span>
                    </div>
                    <div className="bg-gray-900 p-2 rounded-lg border border-gray-800">
                      <span className="text-[10px] text-gray-500 block">Akurasi</span>
                      <span className="font-bold text-emerald-400">{Math.round(selectedItem.progress.accuracy ?? 100)}%</span>
                    </div>
                    <div className="bg-gray-900 p-2 rounded-lg border border-gray-800">
                      <span className="text-[10px] text-gray-500 block">Total Review</span>
                      <span className="font-bold text-blue-400">{selectedItem.progress.reviewCount ?? 0}</span>
                    </div>
                    <div className="bg-gray-900 p-2 rounded-lg border border-gray-800">
                      <span className="text-[10px] text-gray-500 block">Review Berikutnya</span>
                      <span className="font-mono text-[11px] text-purple-300">
                        {selectedItem.progress.nextReview ? new Date(selectedItem.progress.nextReview).toLocaleDateString('id-ID') : '—'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-gray-400">
                    Kartu ini belum dipelajari. {selectedItem.type === 'vocab' && selectedItem.learningStatus === 'locked'
                      ? 'Kosakata ini akan terbuka otomatis di antrean Lessons saat seluruh Kanji penyusunnya mencapai Stage 3 (lulus 2x sesi Reviews).'
                      : 'Kartu ini akan muncul di antrean Lessons berikutnya sesuai giliran kurikulum.'}
                  </p>
                )}
              </div>
            </div>

            {/* Close Button */}
            <div className="mt-5 pt-3 border-t border-gray-800 flex justify-end">
              <button
                onClick={() => setSelectedItem(null)}
                className="px-5 py-2 bg-gray-800 hover:bg-gray-700 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
