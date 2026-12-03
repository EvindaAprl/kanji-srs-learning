import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { User } from 'firebase/auth';
import { Toaster } from 'react-hot-toast';
import AuthModal from './AuthModal';

interface LandingPageProps {
  user: User | null;
  authReady: boolean;
}

interface Specimen {
  id: string;
  kanji: string;
  meaning: string;
  onyomi: string;
  kunyomi: string;
  mnemonic: string;
  vocabWord: string;
  vocabReading: string;
  vocabMeaning: string;
  sentenceJp: string;
  sentenceId: string;
}

const SPECIMENS: Specimen[] = [
  {
    id: 'rest',
    kanji: '休',
    meaning: 'Istirahat',
    onyomi: 'キュウ',
    kunyomi: 'やす.む',
    mnemonic:
      'Bayangkan seseorang yang kelelahan akhirnya berhenti sejenak dan bersandar di bawah pohon yang rindang untuk beristirahat.',
    vocabWord: '休み',
    vocabReading: 'やすみ',
    vocabMeaning: 'Hari libur, Istirahat',
    sentenceJp: '明日は学校の休みです。',
    sentenceId: 'Besok adalah hari libur sekolah.'
  },
  {
    id: 'sun',
    kanji: '日',
    meaning: 'Matahari, Hari',
    onyomi: 'ニチ · ジツ',
    kunyomi: 'ひ · か',
    mnemonic:
      'Bentuk bingkai jendela empat persegi ini memancarkan cahaya matahari pagi yang menandai dimulainya hari baru.',
    vocabWord: '日本',
    vocabReading: 'にほん',
    vocabMeaning: 'Jepang',
    sentenceJp: '来年、日本へ行く予定です。',
    sentenceId: 'Tahun depan saya berencana pergi ke Jepang.'
  },
  {
    id: 'tree',
    kanji: '木',
    meaning: 'Pohon, Kayu',
    onyomi: 'モク · ボク',
    kunyomi: 'き · こ',
    mnemonic:
      'Garis tegak adalah batang pohon yang kokoh, garis mendatar adalah dahan-dahan lebar, dan dua garis miring di bawahnya adalah akar yang mencengkeram tanah.',
    vocabWord: '木曜日',
    vocabReading: 'もくようび',
    vocabMeaning: 'Hari Kamis',
    sentenceJp: '毎週木曜日に日本語を勉強します。',
    sentenceId: 'Setiap hari Kamis saya belajar bahasa Jepang.'
  }
];

export default function LandingPage({ user, authReady }: LandingPageProps) {
  const navigate = useNavigate();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');
  const [activeSpecimenId, setActiveSpecimenId] = useState<string>(SPECIMENS[0].id);

  const activeSpecimen = SPECIMENS.find(s => s.id === activeSpecimenId) || SPECIMENS[0];
  const isLoggedIn = Boolean(authReady && user);

  const openAuth = (mode: 'login' | 'signup') => {
    setAuthMode(mode);
    setAuthModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#0B0E17] text-slate-100 font-sans tracking-[0.005em] overflow-x-hidden">
      <Toaster position="top-center" />

      {/* Header / Navigasi (3-Zone, Hemat & Bersih) */}
      <header className="sticky top-0 z-40 h-16 bg-[#0B0E17]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          {/* Kiri: Logo Kotoji */}
          <Link
            to="/"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="text-lg sm:text-xl font-bold tracking-tight bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent whitespace-nowrap shrink-0"
          >
            Kotoji
          </Link>

          {/* Tengah: Maksimal 3 tautan */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#CBD5E1]">
            <a
              href="#konsep"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4"
            >
              Konsep
            </a>
            <a
              href="#simulasi"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4"
            >
              Simulasi
            </a>
            <a
              href="#cara-kerja"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4"
            >
              Cara Kerja
            </a>
          </nav>

          {/* Kanan: Tombol Masuk & Daftar, atau Kembali ke Dashboard jika sudah login */}
          <div className="flex items-center gap-2.5 shrink-0">
            {isLoggedIn ? (
              <Link
                to="/dashboard"
                className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors inline-flex items-center whitespace-nowrap shrink-0"
              >
                Kembali ke Dashboard →
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openAuth('login')}
                  className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white bg-transparent hover:bg-white/5 border border-white/15 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Masuk
                </button>
                <button
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Daftar
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 lg:pt-16 pb-12 sm:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Sisi Kiri: Headline & CTA */}
            <div className="lg:col-span-6 flex flex-col justify-center pt-1 lg:pt-4">
              <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-blue-300 bg-blue-500/10 border border-blue-500/20 rounded-lg px-3.5 py-1.5 w-fit mb-5">
                <span>✨ Belajar Aksara Jepang untuk Penutur Bahasa Indonesia</span>
              </div>

              <h1
                className="font-bold tracking-tight text-white text-balance leading-[1.15] mb-5"
                style={{ fontSize: 'clamp(2.125rem, 3.8vw, 3.25rem)' }}
              >
                Taklukkan Kanji dan Kosakata Jepang Lewat Cerita Mnemonik.
              </h1>

              <p className="text-[15px] sm:text-base text-[#CBD5E1] leading-[1.65] max-w-[60ch] mb-8">
                Kotoji membantu Anda menguasai huruf Kanji dan Kosakata bahasa Jepang secara terstruktur. Mulai dari cerita imajinatif berbahasa Indonesia hingga jadwal pengulangan adaptif agar hafalan melekat kuat tanpa menumpuk.
              </p>

              <div className="flex flex-wrap items-center gap-3.5">
                {isLoggedIn ? (
                  <Link
                    to="/dashboard"
                    className="min-h-[44px] px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white text-[15px] sm:text-base font-semibold rounded-xl transition-colors inline-flex items-center whitespace-nowrap shrink-0"
                  >
                    Kembali ke Dashboard →
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => openAuth('signup')}
                    className="min-h-[44px] px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white text-[15px] sm:text-base font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Mulai Belajar Sekarang
                  </button>
                )}
                <a
                  href="#cara-kerja"
                  className="min-h-[44px] px-4 py-3 text-[15px] sm:text-base font-medium text-[#CBD5E1] hover:text-white transition-colors inline-flex items-center whitespace-nowrap shrink-0"
                >
                  Lihat Cara Kerja →
                </a>
              </div>

              <p className="mt-5 text-[13px] sm:text-sm text-[#94A3B8] leading-[1.6] max-w-[56ch] border-l-2 border-blue-500/40 pl-3.5">
                Belum hafal seluruh Hiragana dan Katakana? Pemula tetap bisa langsung belajar berkat panduan baca <span className="text-slate-200 font-medium">Romaji</span>, contekan <span className="text-slate-200 font-medium">Tabel Kana</span> bawaan, serta konversi ketikan huruf Latin ke Kana secara otomatis.
              </p>
            </div>

            {/* Sisi Kanan: Simulasi Struktur Kartu Interaktif */}
            <div id="simulasi" className="lg:col-span-6 scroll-mt-24">
              <div className="bg-[#111624] border border-white/10 rounded-2xl p-5 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10 mb-5">
                  <div>
                    <h2 className="text-base sm:text-lg font-semibold text-white">
                      Simulasi Struktur Kartu
                    </h2>
                    <p className="text-[13px] text-[#94A3B8] mt-0.5">
                      Pilih karakter untuk melihat mnemonik dan kosakata terkait
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-[#0B0E17] border border-white/10 rounded-lg">
                    {SPECIMENS.map(sp => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => setActiveSpecimenId(sp.id)}
                        className={`font-jp min-h-[36px] px-3.5 py-1 text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          activeSpecimenId === sp.id
                            ? 'bg-blue-600 text-white'
                            : 'text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {sp.kanji}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Karakter & Arti Utama */}
                <div className="flex items-center gap-5 mb-5">
                  <div className="font-jp w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-[#0B0E17] border border-white/10 flex items-center justify-center text-4xl sm:text-5xl font-bold text-white shrink-0">
                    {activeSpecimen.kanji}
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#94A3B8] mb-1">Arti Utama Kanji</p>
                    <p className="text-xl sm:text-2xl font-bold text-white">{activeSpecimen.meaning}</p>
                    <p className="text-[13px] text-[#94A3B8] mt-1">
                      Kartu Kanji Dasar
                    </p>
                  </div>
                </div>

                {/* Bacaan On'yomi & Kun'yomi */}
                <div className="grid grid-cols-2 gap-4 py-4 border-y border-white/10 mb-5">
                  <div>
                    <p className="text-xs font-medium text-[#94A3B8] mb-1">On&apos;yomi</p>
                    <p className="font-jp text-[15px] sm:text-base font-medium text-slate-100">
                      {activeSpecimen.onyomi}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#94A3B8] mb-1">Kun&apos;yomi</p>
                    <p className="font-jp text-[15px] sm:text-base font-medium text-slate-100">
                      {activeSpecimen.kunyomi}
                    </p>
                  </div>
                </div>

                {/* Cerita Mnemonik Bahasa Indonesia */}
                <div className="mb-5">
                  <p className="text-xs font-medium text-[#94A3B8] mb-1.5">
                    Cerita Mnemonik Bahasa Indonesia
                  </p>
                  <p className="text-[15px] text-[#CBD5E1] leading-[1.65]">
                    &ldquo;{activeSpecimen.mnemonic}&rdquo;
                  </p>
                </div>

                {/* Kosakata Terkait */}
                <div className="pt-4 border-t border-white/10">
                  <div className="flex items-center justify-between text-xs text-[#94A3B8] mb-2">
                    <span>Kosakata Terkait</span>
                    <span className="font-jp text-[#CBD5E1]">{activeSpecimen.vocabReading}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 mb-2.5">
                    <span className="font-jp text-xl font-bold text-white">
                      {activeSpecimen.vocabWord}
                    </span>
                    <span className="text-[15px] font-semibold text-blue-400">
                      {activeSpecimen.vocabMeaning}
                    </span>
                  </div>
                  <p className="font-jp text-[15px] text-slate-200 leading-[1.65]">
                    {activeSpecimen.sentenceJp}
                  </p>
                  <p className="text-[14px] text-[#94A3B8] leading-[1.6] mt-0.5">
                    {activeSpecimen.sentenceId}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Ringkasan Kuantitatif Sistem */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 border border-white/10 rounded-2xl bg-[#111624] divide-y lg:divide-y-0 lg:divide-x divide-white/10">
            <div className="p-5 sm:p-6">
              <p className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">300+</p>
              <p className="text-[14px] text-[#94A3B8] mt-1 leading-snug">Kanji terkurasi bertahap</p>
            </div>
            <div className="p-5 sm:p-6">
              <p className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">180+</p>
              <p className="text-[14px] text-[#94A3B8] mt-1 leading-snug">Kosakata &amp; kalimat konteks</p>
            </div>
            <div className="p-5 sm:p-6">
              <p className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">6 Tahap</p>
              <p className="text-[14px] text-[#94A3B8] mt-1 leading-snug">Interval pengulangan adaptif</p>
            </div>
            <div className="p-5 sm:p-6">
              <p className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">100%</p>
              <p className="text-[14px] text-[#94A3B8] mt-1 leading-snug">Progres tersimpan di cloud</p>
            </div>
          </div>
        </section>

        {/* Bagian Konsep: Memahami Peran Kanji dan Kosakata */}
        <section id="konsep" className="border-t border-white/10 bg-[#0D111C] py-16 sm:py-20 scroll-mt-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="max-w-2xl mb-10 sm:mb-12">
              <p className="text-sm font-medium text-blue-400 mb-2">
                Konsep Belajar Kotoji
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
                Memahami Peran Kanji dan Kosakata
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
              {/* 2 Penjelasan Konsep Inti */}
              <div className="lg:col-span-6 space-y-6">
                <div className="pb-6 border-b border-white/10">
                  <h3 className="text-lg font-semibold text-white mb-2">
                    Apa itu Kanji?
                  </h3>
                  <p className="text-[15px] sm:text-base text-[#CBD5E1] leading-[1.65]">
                    Kanji adalah karakter pembawa makna dasar sekaligus penentu cara baca dalam bahasa Jepang. Setiap Kanji umumnya memiliki bacaan asli Jepang (<span className="text-white font-medium">Kun&apos;yomi</span>) dan bacaan serapan Tionghoa (<span className="text-white font-medium">On&apos;yomi</span>) yang dikaitkan lewat cerita mnemonik agar mudah diingat.
                  </p>
                </div>

                <div>
                  <h3 className="text-lg font-semibold text-white mb-2">
                    Apa itu Kosakata?
                  </h3>
                  <p className="text-[15px] sm:text-base text-[#CBD5E1] leading-[1.65]">
                    Kosakata adalah kata utuh yang digunakan dalam percakapan dan bacaan sehari-hari—terbentuk dari gabungan Kanji maupun Kanji dengan Hiragana. Di Kotoji, kosakata terbuka otomatis setelah seluruh Kanji penyusunnya lulus sesi <span className="text-white font-medium">Review</span>.
                  </p>
                </div>
              </div>

              {/* Diagram Alur Visual Berbasis UI/CSS */}
              <div className="lg:col-span-6">
                <div className="bg-[#111624] border border-white/10 rounded-2xl p-6 sm:p-7">
                  <p className="text-sm font-semibold text-white mb-1">
                    Alur Progres Materi Otomatis
                  </p>
                  <p className="text-[14px] text-[#94A3B8] leading-[1.6] mb-6">
                    Kuasai huruf Kanji penyusunnya terlebih dahulu sebelum mempelajari kata gabungannya.
                  </p>

                  {/* Visual Equation: [ 日 : Matahari ] + [ 本 : Asal ] ➔ [ 日本 (Nihon) : Jepang ] */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-2.5 py-4">
                    <div className="flex-1 bg-[#0B0E17] border border-white/10 rounded-xl px-4 py-3.5 text-center">
                      <span className="font-jp block text-3xl font-bold text-white mb-1">日</span>
                      <span className="text-[13px] font-medium text-[#CBD5E1]">Matahari</span>
                    </div>

                    <span className="text-lg font-semibold text-[#94A3B8] text-center shrink-0 px-1">
                      +
                    </span>

                    <div className="flex-1 bg-[#0B0E17] border border-white/10 rounded-xl px-4 py-3.5 text-center">
                      <span className="font-jp block text-3xl font-bold text-white mb-1">本</span>
                      <span className="text-[13px] font-medium text-[#CBD5E1]">Asal</span>
                    </div>

                    <span className="text-lg font-semibold text-blue-400 text-center shrink-0 px-1">
                      ➔
                    </span>

                    <div className="flex-[1.35] bg-blue-950/35 border border-blue-500/35 rounded-xl px-4 py-3.5 text-center">
                      <span className="font-jp block text-3xl font-bold text-white mb-1">日本</span>
                      <span className="block text-[13px] font-medium text-blue-300">
                        Nihon · Jepang
                      </span>
                    </div>
                  </div>

                  {/* Keterangan Alur Lulus Review Kanji -> Buka Kosakata */}
                  <div className="mt-5 pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[14px]">
                    <div className="bg-[#0B0E17]/80 border border-white/10 rounded-xl px-4 py-3">
                      <p className="text-xs font-semibold text-blue-400 mb-0.5">Tahap 1</p>
                      <p className="text-[#CBD5E1] font-medium">Lulus Review Kanji</p>
                    </div>
                    <div className="bg-[#0B0E17]/80 border border-white/10 rounded-xl px-4 py-3">
                      <p className="text-xs font-semibold text-emerald-400 mb-0.5">Tahap 2</p>
                      <p className="text-[#CBD5E1] font-medium">Buka Kosakata Terkait</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bagian Cara Kerja & Keunggulan Sistem (4 Kartu Grid) */}
        <section id="cara-kerja" className="border-t border-white/10 py-16 sm:py-20 scroll-mt-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="max-w-2xl mb-10 sm:mb-12">
              <p className="text-sm font-medium text-blue-400 mb-2">
                Cara Kerja Kotoji
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
                Dirancang agar pemula konsisten belajar tanpa kewalahan antrean.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-[#111624] border border-white/10 rounded-2xl p-6 sm:p-7">
                <p className="text-xs font-mono font-medium text-blue-400 mb-2.5">01. Mnemonik</p>
                <h3 className="text-lg font-semibold text-white mb-2.5">
                  Cerita Mnemonik Bahasa Indonesia
                </h3>
                <p className="text-[15px] sm:text-base text-[#CBD5E1] leading-[1.65]">
                  Menghubungkan bentuk visual Kanji dengan imajinasi konkret tanpa hafalan buta, sehingga arti dan cara baca lebih cepat melekat sejak sesi pertama.
                </p>
              </div>

              <div className="bg-[#111624] border border-white/10 rounded-2xl p-6 sm:p-7">
                <p className="text-xs font-mono font-medium text-blue-400 mb-2.5">02. Lessons &amp; Quiz</p>
                <h3 className="text-lg font-semibold text-white mb-2.5">
                  Sesi Kecil &amp; Ramah Pemula (Lessons &amp; Quiz)
                </h3>
                <p className="text-[15px] sm:text-base text-[#CBD5E1] leading-[1.65]">
                  Paket belajar 4–7 kartu per sesi dengan panduan Romaji yang bisa disembunyikan, contekan Tabel Kana bawaan, konversi ketikan huruf Latin ke Hiragana otomatis, dan toleransi salah ketik (<span className="italic">typo</span>) agar yang belum hafal semua Kana tetap bisa langsung belajar.
                </p>
              </div>

              <div className="bg-[#111624] border border-white/10 rounded-2xl p-6 sm:p-7">
                <p className="text-xs font-mono font-medium text-blue-400 mb-2.5">03. Smart SRS</p>
                <h3 className="text-lg font-semibold text-white mb-2.5">
                  Smart SRS Anti-Menumpuk
                </h3>
                <p className="text-[15px] sm:text-base text-[#CBD5E1] leading-[1.65]">
                  Interval adaptif (dari hitungan jam ke hari) yang otomatis menggeser jadwal jika pengguna libur beberapa hari, sehingga antrean tidak pernah meledak.
                </p>
              </div>

              <div className="bg-[#111624] border border-white/10 rounded-2xl p-6 sm:p-7">
                <p className="text-xs font-mono font-medium text-blue-400 mb-2.5">04. Leech Pit</p>
                <h3 className="text-lg font-semibold text-white mb-2.5">
                  Leech Pit (Klinik Kartu Rawan Lupa)
                </h3>
                <p className="text-[15px] sm:text-base text-[#CBD5E1] leading-[1.65]">
                  Kartu yang salah ≥ 3 kali dilatih terpisah secara intensif tanpa merusak jadwal SRS utamanya hingga siap mencapai status <span className="italic">Burned</span>.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bagian Penutup (CTA) */}
        <section className="border-t border-white/10 bg-[#0D111C] py-16 sm:py-20">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance mb-4">
              Siap memulai perjalanan membaca bahasa Jepang Anda?
            </h2>
            <p className="text-[15px] sm:text-base text-[#CBD5E1] max-w-xl mx-auto mb-8 leading-[1.65]">
              {isLoggedIn
                ? 'Akun Anda sudah aktif dan seluruh progres tersinkronisasi di cloud. Lanjutkan sesi belajar Anda langsung dari Dashboard.'
                : 'Buat akun dalam hitungan detik menggunakan Google atau alamat email pilihan Anda. Seluruh progres hafalan akan tersinkronisasi otomatis ke cloud.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3.5">
              {isLoggedIn ? (
                <Link
                  to="/dashboard"
                  className="min-h-[44px] px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white text-[15px] sm:text-base font-semibold rounded-xl transition-colors inline-flex items-center whitespace-nowrap shrink-0"
                >
                  Kembali ke Dashboard →
                </Link>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openAuth('signup')}
                    className="min-h-[44px] px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white text-[15px] sm:text-base font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Daftar Akun Gratis
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuth('login')}
                    className="min-h-[44px] px-6 py-3 bg-[#111624] hover:bg-[#192033] text-slate-200 border border-white/15 text-[15px] sm:text-base font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Sudah Punya Akun? Masuk
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Footer 1 Baris Bersih */}
      <footer className="border-t border-white/10 py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 text-sm text-[#94A3B8]">
          <div className="flex items-center gap-3">
            <span className="font-bold text-white">Kotoji</span>
            <span aria-hidden="true">·</span>
            <span>Belajar Kanji &amp; Kosakata Jepang Berbasis Mnemonik &amp; SRS</span>
          </div>
        </div>
      </footer>

      <AuthModal
        isOpen={authModalOpen}
        initialMode={authMode}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={() => navigate('/dashboard')}
      />
    </div>
  );
}
