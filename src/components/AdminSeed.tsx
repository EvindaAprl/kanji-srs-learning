import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { db, auth } from '../firebase';
import {
  setDoc,
  doc,
  collection,
  getDocs,
  writeBatch
} from 'firebase/firestore';
import Login from './Login';
import toast, { Toaster } from 'react-hot-toast';
import {
  Download,
  Upload,
  RefreshCw,
  Trash2,
  FileJson,
  CheckCircle2,
  X,
  Wrench,
  CalendarClock,
  AlertTriangle,
  Power
} from 'lucide-react';
import { parseNumericId } from '../utils/curriculum';
import {
  DEFAULT_MAINTENANCE_CONFIG,
  MAINTENANCE_LIMITS,
  MaintenanceConfig,
  MaintenanceMode,
  dateTimeLocalInputToIso,
  isoToDateTimeLocalInput,
  saveMaintenanceConfig,
  subscribeMaintenanceConfig
} from '../utils/maintenance';

interface KanjiRecord {
  id: string;
  kanji: string;
  meaning: string[];
  [key: string]: any;
}

interface VocabRecord {
  vocab_id: string;
  word: string;
  meaning: string[];
  [key: string]: any;
}

const KANJI_FILENAME = 'KanjiTable_570f3cc6.json';
const VOCAB_FILENAME = 'VocabTable_b8855275.json';
const KANJI_JSON_URL = `/assets/aistudio/${KANJI_FILENAME}`;
const VOCAB_JSON_URL = `/assets/aistudio/${VOCAB_FILENAME}`;
const ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

async function commitInChunks(operations: Array<(batch: ReturnType<typeof writeBatch>) => void>) {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = operations.slice(i, i + CHUNK_SIZE);
    slice.forEach(op => op(batch));
    await batch.commit();
  }
}

function validateKanjiData(parsed: unknown): KanjiRecord[] {
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('File JSON Kanji harus berupa array yang tidak kosong.');
  }
  const valid = parsed.every(
    item =>
      item &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      ID_REGEX.test(item.id) &&
      typeof item.kanji === 'string' &&
      item.kanji.trim().length > 0 &&
      Array.isArray(item.meaning) &&
      item.meaning.length > 0 &&
      item.meaning.every((m: unknown) => typeof m === 'string')
  );
  if (!valid) {
    throw new Error('Struktur JSON Kanji tidak valid. Pastikan setiap item memiliki id, kanji, dan array meaning.');
  }
  return [...(parsed as KanjiRecord[])].sort((a, b) => parseNumericId(a.id) - parseNumericId(b.id));
}

function validateVocabData(parsed: unknown): VocabRecord[] {
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('File JSON Kosakata harus berupa array yang tidak kosong.');
  }
  const valid = parsed.every(
    item =>
      item &&
      typeof item === 'object' &&
      typeof item.vocab_id === 'string' &&
      ID_REGEX.test(item.vocab_id) &&
      typeof item.word === 'string' &&
      item.word.trim().length > 0 &&
      Array.isArray(item.meaning) &&
      item.meaning.length > 0 &&
      item.meaning.every((m: unknown) => typeof m === 'string')
  );
  if (!valid) {
    throw new Error('Struktur JSON Kosakata tidak valid. Pastikan setiap item memiliki vocab_id, word, dan array meaning.');
  }
  return [...(parsed as VocabRecord[])].sort((a, b) => parseNumericId(a.vocab_id) - parseNumericId(b.vocab_id));
}

async function fetchJsonTables(): Promise<{ kanjiData: KanjiRecord[]; vocabData: VocabRecord[] }> {
  const [kanjiRes, vocabRes] = await Promise.all([
    fetch(`${KANJI_JSON_URL}?t=${Date.now()}`, { cache: 'no-store' }),
    fetch(`${VOCAB_JSON_URL}?t=${Date.now()}`, { cache: 'no-store' })
  ]);

  if (!kanjiRes.ok) {
    throw new Error(`Gagal memuat ${KANJI_FILENAME} (HTTP ${kanjiRes.status})`);
  }
  if (!vocabRes.ok) {
    throw new Error(`Gagal memuat ${VOCAB_FILENAME} (HTTP ${vocabRes.status})`);
  }

  const kanjiParsed = await kanjiRes.json();
  const vocabParsed = await vocabRes.json();

  return {
    kanjiData: validateKanjiData(kanjiParsed),
    vocabData: validateVocabData(vocabParsed)
  };
}

function triggerJsonDownload(filename: string, data: unknown) {
  const serialized = JSON.stringify(data, null, 1) + '\n';
  const blob = new Blob([serialized], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export default function AdminSeed() {
  const [user, setUser] = useState(auth.currentUser);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<'kanji' | 'vocab' | 'all' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [dbKanjiCount, setDbKanjiCount] = useState<number | null>(null);
  const [dbVocabCount, setDbVocabCount] = useState<number | null>(null);
  const [localKanjiCount, setLocalKanjiCount] = useState<number | null>(null);
  const [localVocabCount, setLocalVocabCount] = useState<number | null>(null);

  // Imported file states
  const [importedKanji, setImportedKanji] = useState<{ name: string; data: KanjiRecord[] } | null>(null);
  const [importedVocab, setImportedVocab] = useState<{ name: string; data: VocabRecord[] } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Confirmation modal state ('local-clean' | 'import-clean' | null)
  const [confirmCleanMode, setConfirmCleanMode] = useState<'local-clean' | 'import-clean' | null>(null);

  // Maintenance control states
  const [maintenanceConfig, setMaintenanceConfig] = useState<MaintenanceConfig>(
    DEFAULT_MAINTENANCE_CONFIG
  );
  const [mTitle, setMTitle] = useState(DEFAULT_MAINTENANCE_CONFIG.title);
  const [mMessage, setMMessage] = useState(DEFAULT_MAINTENANCE_CONFIG.message);
  const [mStartLocal, setMStartLocal] = useState('');
  const [mEndLocal, setMEndLocal] = useState('');
  const [savingMaintenance, setSavingMaintenance] = useState(false);
  const [confirmActivateMaintenance, setConfirmActivateMaintenance] = useState(false);
  const maintenanceFormInitializedRef = useRef(false);

  const ADMIN_EMAIL = import.meta.env.VITE_ADMIN_EMAIL || 'evinda241@gmail.com';

  const fetchCounts = useCallback(async () => {
    try {
      const [kanjiSnap, vocabSnap, localTables] = await Promise.all([
        getDocs(collection(db, 'kanji')),
        getDocs(collection(db, 'vocab')),
        fetchJsonTables().catch(() => null)
      ]);
      setDbKanjiCount(kanjiSnap.size);
      setDbVocabCount(vocabSnap.size);
      if (localTables) {
        setLocalKanjiCount(localTables.kanjiData.length);
        setLocalVocabCount(localTables.vocabData.length);
      }
    } catch (e) {
      console.error('Gagal mengambil jumlah data koleksi:', e);
    }
  }, []);

  useEffect(() => {
    return auth.onAuthStateChanged(currentUser => {
      setUser(currentUser);
      if (currentUser && currentUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
        fetchCounts();
      }
    });
  }, [ADMIN_EMAIL, fetchCounts]);

  const isAuthorizedAdmin = Boolean(
    user && user.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  useEffect(() => {
    if (!isAuthorizedAdmin) return;
    return subscribeMaintenanceConfig(config => {
      setMaintenanceConfig(config);
      if (!maintenanceFormInitializedRef.current) {
        maintenanceFormInitializedRef.current = true;
        setMTitle(config.title);
        setMMessage(config.message);
        setMStartLocal(isoToDateTimeLocalInput(config.scheduledStart));
        setMEndLocal(isoToDateTimeLocalInput(config.scheduledEnd));
      }
    });
  }, [isAuthorizedAdmin]);

  const handleSaveMaintenance = async (targetMode: MaintenanceMode) => {
    if (!isAuthorizedAdmin || !user) {
      toast.error('Akses ditolak: hak administrator diperlukan.');
      return;
    }

    const startIso = dateTimeLocalInputToIso(mStartLocal);
    const endIso = dateTimeLocalInputToIso(mEndLocal);

    if (targetMode === 'scheduled' && !startIso) {
      toast.error('Isi Waktu Mulai pemeliharaan terlebih dahulu untuk menjadwalkan alert.');
      return;
    }

    if (startIso && endIso && Date.parse(endIso) <= Date.parse(startIso)) {
      toast.error('Perkiraan Waktu Selesai harus lebih lambat daripada Waktu Mulai.');
      return;
    }

    setConfirmActivateMaintenance(false);
    setSavingMaintenance(true);
    try {
      const saved = await saveMaintenanceConfig({
        mode: targetMode,
        title: mTitle,
        message: mMessage,
        scheduledStart: startIso,
        scheduledEnd: endIso
      });
      setMaintenanceConfig(saved);
      if (targetMode === 'scheduled') {
        toast.success('Alert jadwal maintenance berhasil dipublikasikan ke seluruh pengguna.');
      } else if (targetMode === 'active') {
        toast.success('Mode maintenance AKTIF. Pengunjung publik kini melihat layar maintenance.');
      } else {
        toast.success('Mode maintenance diakhiri. Aplikasi kembali normal untuk publik.');
      }
    } catch (err: any) {
      console.error('Gagal menyimpan status maintenance:', err);
      toast.error('Gagal memperbarui status maintenance. Pastikan email admin terverifikasi.');
    } finally {
      setSavingMaintenance(false);
    }
  };

  /**
   * Memperbarui file *.json lokal melalui endpoint backend terautentikasi.
   * Mengembalikan status apakah server lokal berhasil menulis file ke disk.
   */
  const persistJsonFilesToDisk = async (payload: {
    kanjiData?: KanjiRecord[];
    vocabData?: VocabRecord[];
  }): Promise<{ savedToDisk: boolean; note?: string }> => {
    if (!user) return { savedToDisk: false, note: 'Pengguna belum masuk.' };

    try {
      const idToken = await user.getIdToken();
      const response = await fetch('/api/admin/update-curriculum-json', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify(payload)
      });

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          savedToDisk: false,
          note: 'Server Node tidak aktif pada hosting statis; hanya Firestore yang diperbarui.'
        };
      }

      const result = await response.json();
      if (!response.ok || !result?.ok) {
        return {
          savedToDisk: false,
          note: result?.error || `HTTP ${response.status}`
        };
      }

      return { savedToDisk: true };
    } catch {
      return {
        savedToDisk: false,
        note: 'Endpoint server tidak tersedia; hanya Firestore yang diperbarui.'
      };
    }
  };

  /**
   * Ekspor data live dari Firestore ke file JSON (Kanji, Kosakata, atau keduanya).
   */
  const handleExport = async (target: 'kanji' | 'vocab' | 'all') => {
    if (!isAuthorizedAdmin) {
      toast.error('Akses ditolak: hak administrator diperlukan.');
      return;
    }

    setExporting(target);
    try {
      let exportedParts: string[] = [];

      if (target === 'kanji' || target === 'all') {
        const kanjiSnap = await getDocs(collection(db, 'kanji'));
        const kanjiList = kanjiSnap.docs
          .map(d => {
            const raw = d.data();
            return { ...raw, id: raw.id || d.id } as KanjiRecord;
          })
          .sort((a, b) => parseNumericId(a.id) - parseNumericId(b.id));

        if (kanjiList.length === 0) {
          throw new Error('Koleksi Kanji di Firestore masih kosong.');
        }
        triggerJsonDownload(KANJI_FILENAME, kanjiList);
        exportedParts.push(`${kanjiList.length} Kanji`);
      }

      if (target === 'vocab' || target === 'all') {
        const vocabSnap = await getDocs(collection(db, 'vocab'));
        const vocabList = vocabSnap.docs
          .map(d => {
            const raw = d.data();
            return { ...raw, vocab_id: raw.vocab_id || d.id } as VocabRecord;
          })
          .sort((a, b) => parseNumericId(a.vocab_id) - parseNumericId(b.vocab_id));

        if (vocabList.length === 0) {
          throw new Error('Koleksi Kosakata di Firestore masih kosong.');
        }
        triggerJsonDownload(VOCAB_FILENAME, vocabList);
        exportedParts.push(`${vocabList.length} Kosakata`);
      }

      toast.success(`Berhasil mengekspor ${exportedParts.join(' dan ')} ke file JSON.`);
      setStatusMessage(`Ekspor selesai: ${exportedParts.join(' & ')} diunduh.`);
    } catch (err: any) {
      console.error('Gagal mengekspor data:', err);
      toast.error(err?.message || 'Gagal mengekspor data dari database.');
    } finally {
      setExporting(null);
    }
  };

  /**
   * Membaca file JSON yang dipilih pengguna dan mendeteksi otomatis tipe Kanji atau Kosakata.
   */
  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    let detectedKanji: { name: string; data: KanjiRecord[] } | null = null;
    let detectedVocab: { name: string; data: VocabRecord[] } | null = null;

    try {
      for (const file of Array.from(files)) {
        const text = await file.text();
        const parsed = JSON.parse(text);

        if (!Array.isArray(parsed) || parsed.length === 0 || typeof parsed[0] !== 'object' || parsed[0] === null) {
          throw new Error(`File "${file.name}" tidak berisi array JSON yang valid.`);
        }

        const sample = parsed[0] as Record<string, unknown>;
        if ('kanji' in sample && 'id' in sample) {
          const validated = validateKanjiData(parsed);
          detectedKanji = { name: file.name, data: validated };
        } else if ('word' in sample && 'vocab_id' in sample) {
          const validated = validateVocabData(parsed);
          detectedVocab = { name: file.name, data: validated };
        } else {
          throw new Error(
            `Format file "${file.name}" tidak dikenali. Gunakan struktur file Kanji (id, kanji, meaning) atau Kosakata (vocab_id, word, meaning).`
          );
        }
      }

      if (detectedKanji) setImportedKanji(detectedKanji);
      if (detectedVocab) setImportedVocab(detectedVocab);

      const loadedSummary = [
        detectedKanji ? `${detectedKanji.data.length} Kanji` : null,
        detectedVocab ? `${detectedVocab.data.length} Kosakata` : null
      ]
        .filter(Boolean)
        .join(' dan ');

      toast.success(`File siap diimpor: ${loadedSummary}.`);
      setStatusMessage(`File dimuat (${loadedSummary}). Pilih tombol proses impor di bawah untuk menyimpan perubahan.`);
    } catch (err: any) {
      console.error('Gagal membaca file JSON:', err);
      toast.error(err?.message || 'Gagal membaca file JSON.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  /**
   * Menerapkan file JSON yang diimpor ke Firestore dan memperbarui file *.json lokal di server.
   */
  const executeImportSync = async (cleanOrphans: boolean) => {
    if (!isAuthorizedAdmin || !user) {
      toast.error('Akses ditolak: hak administrator diperlukan.');
      return;
    }
    if (!importedKanji && !importedVocab) {
      toast.error('Pilih minimal satu file JSON terlebih dahulu.');
      return;
    }

    setConfirmCleanMode(null);
    setLoading(true);
    setStatusMessage('Memvalidasi dan menyinkronkan data impor ke Firestore...');

    try {
      await setDoc(doc(db, 'admins', user.uid), { email: user.email });

      let removedCount = 0;
      const operations: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

      if (importedKanji) {
        if (cleanOrphans) {
          const kanjiSnap = await getDocs(collection(db, 'kanji'));
          const activeIds = new Set(importedKanji.data.map(k => k.id));
          kanjiSnap.docs.forEach(d => {
            if (!activeIds.has(d.id)) {
              removedCount++;
              operations.push(batch => batch.delete(d.ref));
            }
          });
        }
        importedKanji.data.forEach(item => {
          operations.push(batch => batch.set(doc(db, 'kanji', item.id), item));
        });
      }

      if (importedVocab) {
        if (cleanOrphans) {
          const vocabSnap = await getDocs(collection(db, 'vocab'));
          const activeIds = new Set(importedVocab.data.map(v => v.vocab_id));
          vocabSnap.docs.forEach(d => {
            if (!activeIds.has(d.id)) {
              removedCount++;
              operations.push(batch => batch.delete(d.ref));
            }
          });
        }
        importedVocab.data.forEach(item => {
          operations.push(batch => batch.set(doc(db, 'vocab', item.vocab_id), item));
        });
      }

      await commitInChunks(operations);

      setStatusMessage('Memperbarui file *.json lokal di server...');
      const diskResult = await persistJsonFilesToDisk({
        ...(importedKanji ? { kanjiData: importedKanji.data } : {}),
        ...(importedVocab ? { vocabData: importedVocab.data } : {})
      });

      const summaryParts = [
        importedKanji ? `${importedKanji.data.length} Kanji` : null,
        importedVocab ? `${importedVocab.data.length} Kosakata` : null
      ]
        .filter(Boolean)
        .join(' & ');

      const orphanInfo = cleanOrphans ? ` (${removedCount} item lama dihapus)` : '';
      if (diskResult.savedToDisk) {
        toast.success(`Impor berhasil! ${summaryParts} disimpan ke Firestore dan file *.json lokal${orphanInfo}.`);
        setStatusMessage(`Impor selesai: ${summaryParts} tersinkron ke Firestore dan file *.json lokal${orphanInfo}.`);
      } else {
        toast.success(`Firestore diperbarui (${summaryParts}${orphanInfo}).`);
        setStatusMessage(
          `Firestore selesai diperbarui (${summaryParts}${orphanInfo}). Catatan: ${diskResult.note || 'File *.json lokal tidak berubah.'}`
        );
      }

      setImportedKanji(null);
      setImportedVocab(null);
      await fetchCounts();
    } catch (err: any) {
      console.error('Gagal mengimpor data:', err);
      toast.error(`Gagal: ${err?.message || 'Terjadi kesalahan saat mengimpor data.'}`);
      setStatusMessage(`Gagal impor: ${err?.message}`);
    } finally {
      setLoading(false);
    }
  };

  /**
   * Sinkronisasi & Perbarui dari file JSON lokal di public/assets/aistudio/
   */
  const handleSyncUpsert = async () => {
    if (!isAuthorizedAdmin || !user) {
      toast.error('Akses ditolak: hak administrator diperlukan.');
      return;
    }

    setLoading(true);
    setStatusMessage('Memuat file JSON lokal terbaru dari public/assets/aistudio/...');

    try {
      const { kanjiData, vocabData } = await fetchJsonTables();
      setLocalKanjiCount(kanjiData.length);
      setLocalVocabCount(vocabData.length);

      await setDoc(doc(db, 'admins', user.uid), { email: user.email });

      setStatusMessage(`Menyinkronkan ${kanjiData.length} Kanji ke Firestore...`);
      const kanjiOps = kanjiData.map(item => (batch: ReturnType<typeof writeBatch>) => {
        batch.set(doc(db, 'kanji', item.id), item);
      });
      await commitInChunks(kanjiOps);

      setStatusMessage(`${kanjiData.length} Kanji selesai! Memperbarui ${vocabData.length} Kosakata...`);
      const vocabOps = vocabData.map(item => (batch: ReturnType<typeof writeBatch>) => {
        batch.set(doc(db, 'vocab', item.vocab_id), item);
      });
      await commitInChunks(vocabOps);

      toast.success(`Berhasil! ${kanjiData.length} Kanji & ${vocabData.length} Kosakata telah disinkronkan.`);
      setStatusMessage(`Sinkronisasi selesai: ${kanjiData.length} Kanji dan ${vocabData.length} Kosakata aktif.`);
      await fetchCounts();
    } catch (err: any) {
      console.error('Kesalahan sinkronisasi:', err);
      toast.error(`Gagal: ${err.message || 'Sinkronisasi database gagal.'}`);
      setStatusMessage(`Gagal: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  /**
   * Bersihkan & Sinkronkan Ulang dari file JSON lokal
   */
  const executeCleanAndReseed = async () => {
    if (!isAuthorizedAdmin || !user) {
      toast.error('Akses ditolak: hak administrator diperlukan.');
      return;
    }

    setConfirmCleanMode(null);
    setLoading(true);
    setStatusMessage('Memeriksa dan membersihkan item lama yang sudah tidak ada di JSON...');

    try {
      const { kanjiData, vocabData } = await fetchJsonTables();
      setLocalKanjiCount(kanjiData.length);
      setLocalVocabCount(vocabData.length);

      await setDoc(doc(db, 'admins', user.uid), { email: user.email });

      const [kanjiSnap, vocabSnap] = await Promise.all([
        getDocs(collection(db, 'kanji')),
        getDocs(collection(db, 'vocab'))
      ]);

      const activeKanjiIds = new Set(kanjiData.map(k => k.id));
      const deleteKanjiOps = kanjiSnap.docs
        .filter(d => !activeKanjiIds.has(d.id))
        .map(d => (batch: ReturnType<typeof writeBatch>) => batch.delete(d.ref));

      const activeVocabIds = new Set(vocabData.map(v => v.vocab_id));
      const deleteVocabOps = vocabSnap.docs
        .filter(d => !activeVocabIds.has(d.id))
        .map(d => (batch: ReturnType<typeof writeBatch>) => batch.delete(d.ref));

      await commitInChunks([...deleteKanjiOps, ...deleteVocabOps]);

      const upsertKanjiOps = kanjiData.map(item => (batch: ReturnType<typeof writeBatch>) => {
        batch.set(doc(db, 'kanji', item.id), item);
      });
      const upsertVocabOps = vocabData.map(item => (batch: ReturnType<typeof writeBatch>) => {
        batch.set(doc(db, 'vocab', item.vocab_id), item);
      });

      await commitInChunks([...upsertKanjiOps, ...upsertVocabOps]);

      const totalRemoved = deleteKanjiOps.length + deleteVocabOps.length;
      toast.success(
        `Berhasil! ${totalRemoved} item lama terhapus, ${kanjiData.length} Kanji & ${vocabData.length} Kosakata aktif.`
      );
      setStatusMessage(`Pembersihan & sinkronisasi ulang selesai. ${totalRemoved} item lama dihapus dari database.`);
      await fetchCounts();
    } catch (err: any) {
      console.error('Kesalahan pembersihan database:', err);
      toast.error(`Gagal: ${err.message || 'Gagal membersihkan dan menyinkronkan ulang.'}`);
      setStatusMessage(`Gagal: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  if (!user) return <Login />;

  if (!isAuthorizedAdmin) {
    return (
      <div className="min-h-screen bg-[#0B0E17] text-white flex flex-col items-center justify-center p-4 text-center">
        <div className="bg-[#141926] border border-red-900/60 rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-sm w-full shadow-2xl">
          <div className="text-4xl sm:text-5xl mb-3">⛔</div>
          <h2 className="text-xl sm:text-2xl font-bold text-red-400 mb-2">Akses Ditolak</h2>
          <p className="text-xs sm:text-sm text-gray-400 mb-6 leading-relaxed">
            Halaman ini khusus untuk administrator database. Akun Anda tidak memiliki izin untuk mengakses panel ini.
          </p>
          <Link
            to="/dashboard"
            className="block w-full py-2.5 sm:py-3 bg-gray-800 hover:bg-gray-700 text-white font-bold rounded-xl transition-all text-xs sm:text-sm cursor-pointer"
          >
            ← Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0E17] text-white flex flex-col items-center py-6 sm:py-10 px-3 sm:px-6 overflow-y-auto">
      <Toaster position="top-center" />

      <div className="w-full max-w-xl lg:max-w-2xl bg-[#141926] border border-[#232A3D] rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-7 shadow-2xl flex flex-col">
        <Link to="/dashboard" className="self-start text-xs sm:text-sm text-gray-400 hover:text-white transition-colors mb-4 flex items-center gap-1">
          ← Kembali ke Dashboard
        </Link>

        <div className="text-center mb-5 sm:mb-6">
          <div className="text-4xl sm:text-5xl mb-2">⚡</div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2">Kelola &amp; Sinkronisasi Database</h1>
          <p className="text-gray-400 text-xs sm:text-sm leading-relaxed max-w-lg mx-auto">
            Ekspor materi dari Firestore ke file JSON, impor file hasil suntingan untuk memperbarui Firestore dan berkas <code className="text-gray-300">*.json</code> lokal, atau sinkronkan langsung dari berkas lokal.
          </p>
        </div>

        {/* Perbandingan Jumlah Data */}
        <div className="w-full grid grid-cols-2 gap-3 sm:gap-4 mb-5">
          <div className="bg-[#0B0E17] border border-[#232A3D] rounded-xl sm:rounded-2xl p-3.5 sm:p-4">
            <p className="text-[10px] sm:text-xs text-gray-400 font-bold uppercase tracking-wider mb-1.5">Berkas JSON Lokal</p>
            <p className="text-xs sm:text-sm text-gray-300 font-semibold">
              Kanji: <span className="text-blue-400 font-bold tabular-nums">{localKanjiCount ?? '...'}</span>
            </p>
            <p className="text-xs sm:text-sm text-gray-300 font-semibold">
              Kosakata: <span className="text-purple-400 font-bold tabular-nums">{localVocabCount ?? '...'}</span>
            </p>
          </div>

          <div className="bg-[#0B0E17] border border-[#232A3D] rounded-xl sm:rounded-2xl p-3.5 sm:p-4">
            <p className="text-[10px] sm:text-xs text-gray-400 font-bold uppercase tracking-wider mb-1.5">Database Firestore</p>
            <p className="text-xs sm:text-sm text-gray-300 font-semibold">
              Kanji: <span className="text-blue-400 font-bold tabular-nums">{dbKanjiCount ?? '...'}</span>
            </p>
            <p className="text-xs sm:text-sm text-gray-300 font-semibold">
              Kosakata: <span className="text-purple-400 font-bold tabular-nums">{dbVocabCount ?? '...'}</span>
            </p>
          </div>
        </div>

        {/* Pesan Status */}
        {statusMessage && (
          <div className="w-full bg-blue-950/30 border border-blue-900/50 rounded-xl p-3 text-xs text-blue-300 font-mono mb-5 leading-relaxed">
            {statusMessage}
          </div>
        )}

        {/* Bagian 0: Pengumuman & Mode Maintenance */}
        <div className="bg-[#0B0E17] border border-[#232A3D] rounded-2xl p-4 sm:p-5 mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-white">Pengumuman &amp; Mode Maintenance</h2>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                maintenanceConfig.mode === 'active'
                  ? 'bg-red-950/80 text-red-300 border-red-800/70'
                  : maintenanceConfig.mode === 'scheduled'
                  ? 'bg-amber-950/80 text-amber-300 border-amber-800/70'
                  : 'bg-emerald-950/80 text-emerald-300 border-emerald-800/70'
              }`}
            >
              {maintenanceConfig.mode === 'active'
                ? 'Maintenance Aktif (Web Terkunci)'
                : maintenanceConfig.mode === 'scheduled'
                ? 'Alert Terjadwal'
                : 'Normal (Aktif)'}
            </span>
          </div>
          <p className="text-xs text-gray-400 mb-4 leading-relaxed">
            Berikan alert jadwal maintenance terlebih dahulu kepada pengguna, lalu aktifkan penguncian penuh saat update berlangsung. Admin terverifikasi tetap memiliki akses bypass.
          </p>

          <div className="space-y-3 mb-4">
            <div>
              <label htmlFor="maintenance-title" className="block text-[11px] font-semibold text-gray-300 mb-1">
                Judul Pengumuman
              </label>
              <input
                id="maintenance-title"
                type="text"
                maxLength={MAINTENANCE_LIMITS.TITLE_MAX}
                value={mTitle}
                onChange={e => setMTitle(e.target.value)}
                placeholder="Pemeliharaan Sistem Terjadwal"
                className="w-full px-3 py-2 bg-[#141926] border border-[#232A3D] focus:border-amber-500 rounded-xl text-xs sm:text-sm text-white placeholder:text-gray-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="maintenance-message" className="block text-[11px] font-semibold text-gray-300 mb-1">
                Pesan untuk Pengguna
              </label>
              <textarea
                id="maintenance-message"
                rows={2}
                maxLength={MAINTENANCE_LIMITS.MESSAGE_MAX}
                value={mMessage}
                onChange={e => setMMessage(e.target.value)}
                placeholder="Jelaskan pembaruan yang akan dilakukan dan anjurkan user menyelesaikan sesi belajar."
                className="w-full px-3 py-2 bg-[#141926] border border-[#232A3D] focus:border-amber-500 rounded-xl text-xs sm:text-sm text-white placeholder:text-gray-600 focus:outline-none resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="maintenance-start" className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Waktu Mulai (Waktu Lokal Anda)
                </label>
                <input
                  id="maintenance-start"
                  type="datetime-local"
                  value={mStartLocal}
                  onChange={e => setMStartLocal(e.target.value)}
                  className="w-full px-3 py-2 bg-[#141926] border border-[#232A3D] focus:border-amber-500 rounded-xl text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="maintenance-end" className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Perkiraan Selesai (Opsional)
                </label>
                <input
                  id="maintenance-end"
                  type="datetime-local"
                  value={mEndLocal}
                  onChange={e => setMEndLocal(e.target.value)}
                  className="w-full px-3 py-2 bg-[#141926] border border-[#232A3D] focus:border-amber-500 rounded-xl text-xs text-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => handleSaveMaintenance('scheduled')}
              disabled={savingMaintenance}
              className="py-2.5 px-3 bg-amber-600/20 hover:bg-amber-600/30 disabled:opacity-50 text-amber-300 border border-amber-700/60 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <CalendarClock className="w-3.5 h-3.5 shrink-0" />
              <span>Jadwalkan Alert</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmActivateMaintenance(true)}
              disabled={savingMaintenance}
              className="py-2.5 px-3 bg-red-600/20 hover:bg-red-600/30 disabled:opacity-50 text-red-300 border border-red-800/70 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Aktifkan Maintenance</span>
            </button>
            <button
              type="button"
              onClick={() => handleSaveMaintenance('normal')}
              disabled={savingMaintenance}
              className="py-2.5 px-3 bg-emerald-600/20 hover:bg-emerald-600/30 disabled:opacity-50 text-emerald-300 border border-emerald-700/60 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Power className="w-3.5 h-3.5 shrink-0" />
              <span>Buka Web (Normal)</span>
            </button>
          </div>
        </div>

        {/* Bagian 1: Ekspor JSON dari Firestore */}
        <div className="bg-[#0B0E17] border border-[#232A3D] rounded-2xl p-4 sm:p-5 mb-4">
          <div className="flex items-center gap-2 mb-1.5">
            <Download className="w-4 h-4 text-sky-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-white">Ekspor Database (Firestore → JSON)</h2>
          </div>
          <p className="text-xs text-gray-400 mb-3.5 leading-relaxed">
            Unduh seluruh data Kanji dan Kosakata yang aktif di Firestore saat ini ke file JSON agar mudah disunting ulang.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => handleExport('kanji')}
              disabled={loading || exporting !== null}
              className="py-2.5 px-3 bg-[#141926] hover:bg-[#1B2234] disabled:opacity-50 text-blue-300 border border-blue-900/50 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting === 'kanji' ? 'Mengunduh...' : 'Ekspor Kanji'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('vocab')}
              disabled={loading || exporting !== null}
              className="py-2.5 px-3 bg-[#141926] hover:bg-[#1B2234] disabled:opacity-50 text-purple-300 border border-purple-900/50 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting === 'vocab' ? 'Mengunduh...' : 'Ekspor Kosakata'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('all')}
              disabled={loading || exporting !== null}
              className="py-2.5 px-3 bg-sky-600/20 hover:bg-sky-600/30 disabled:opacity-50 text-sky-300 border border-sky-700/60 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting === 'all' ? 'Mengunduh...' : 'Ekspor Semua'}</span>
            </button>
          </div>
        </div>

        {/* Bagian 2: Impor File JSON (Update Firestore & File *.json Lokal) */}
        <div className="bg-[#0B0E17] border border-[#232A3D] rounded-2xl p-4 sm:p-5 mb-4">
          <div className="flex items-center gap-2 mb-1.5">
            <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-white">Impor File JSON (Perbarui Firestore &amp; Berkas Lokal)</h2>
          </div>
          <p className="text-xs text-gray-400 mb-3.5 leading-relaxed">
            Unggah file <code className="text-gray-300">KanjiTable_*.json</code> dan/atau <code className="text-gray-300">VocabTable_*.json</code> (bisa pilih keduanya sekaligus). Sistem akan mendeteksi otomatis lalu memperbarui Firestore sekaligus menulis ulang berkas <code className="text-gray-300">*.json</code> lokal.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            multiple
            onChange={handleImportFileChange}
            className="hidden"
            id="json-import-input"
          />

          <label
            htmlFor="json-import-input"
            className="w-full py-3 px-4 bg-[#141926] hover:bg-[#1B2234] border border-dashed border-emerald-700/70 rounded-xl text-xs sm:text-sm font-semibold text-emerald-300 flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <FileJson className="w-4 h-4 shrink-0" />
            <span>Pilih File JSON untuk Diimpor (Kanji / Kosakata)</span>
          </label>

          {/* Pratinjau File Siap Impor */}
          {(importedKanji || importedVocab) && (
            <div className="mt-3.5 space-y-2.5">
              <div className="bg-[#141926] border border-[#232A3D] rounded-xl p-3 space-y-2 text-xs">
                {importedKanji && (
                  <div className="flex items-center justify-between gap-2 text-blue-300">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-blue-400" />
                      <span className="truncate font-mono">{importedKanji.name}</span>
                      <span className="px-2 py-0.5 rounded bg-blue-950/80 border border-blue-800/50 font-bold shrink-0">
                        {importedKanji.data.length} Kanji
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setImportedKanji(null)}
                      aria-label="Hapus file Kanji terpilih"
                      className="text-gray-400 hover:text-white p-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {importedVocab && (
                  <div className="flex items-center justify-between gap-2 text-purple-300">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-purple-400" />
                      <span className="truncate font-mono">{importedVocab.name}</span>
                      <span className="px-2 py-0.5 rounded bg-purple-950/80 border border-purple-800/50 font-bold shrink-0">
                        {importedVocab.data.length} Kosakata
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setImportedVocab(null)}
                      aria-label="Hapus file Kosakata terpilih"
                      className="text-gray-400 hover:text-white p-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => executeImportSync(false)}
                  disabled={loading}
                  className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 disabled:bg-gray-800 disabled:text-gray-500 text-white font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{loading ? 'Memproses...' : 'Impor & Perbarui Data'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCleanMode('import-clean')}
                  disabled={loading}
                  className="py-2.5 px-3 bg-amber-600/20 hover:bg-amber-600/30 disabled:opacity-50 text-amber-300 border border-amber-700/60 font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Impor &amp; Ganti Penuh</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bagian 3: Sinkronisasi dari Berkas JSON Lokal */}
        <div className="bg-[#0B0E17] border border-[#232A3D] rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-1.5">
            <RefreshCw className="w-4 h-4 text-indigo-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-white">Sinkronisasi dari Berkas JSON Lokal</h2>
          </div>
          <p className="text-xs text-gray-400 mb-3.5 leading-relaxed">
            Gunakan jika Anda baru saja menyunting langsung berkas di folder <code className="text-gray-300">public/assets/aistudio/</code>.
          </p>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleSyncUpsert}
              disabled={loading}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:bg-gray-800 disabled:text-gray-500 text-white font-bold rounded-xl transition-all shadow-lg shadow-indigo-950/40 flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm"
            >
              {loading ? (
                <>
                  <span className="animate-spin">⏳</span>
                  <span>Sedang Menyinkronkan...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>Sinkronkan &amp; Perbarui Database dari JSON Lokal</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setConfirmCleanMode('local-clean')}
              disabled={loading}
              className="w-full py-2.5 bg-[#141926] hover:bg-[#1B2234] text-gray-300 hover:text-white rounded-xl text-xs font-semibold transition-all border border-[#232A3D] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Bersihkan &amp; Sinkronkan Ulang (Hapus Item Lama)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Modal Konfirmasi Hapus Item Lama */}
      {confirmCleanMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-[#141926] border border-amber-900/60 rounded-2xl sm:rounded-3xl p-5 sm:p-7 max-w-sm sm:max-w-md w-full shadow-2xl relative text-left">
            <div className="flex items-center gap-2 text-amber-400 font-bold text-base sm:text-lg mb-2.5 sm:mb-3">
              <span>🧹</span>
              <span>Konfirmasi Bersihkan &amp; Sinkronkan Ulang</span>
            </div>
            <p className="text-xs sm:text-sm text-gray-300 leading-relaxed mb-3.5 sm:mb-4">
              {confirmCleanMode === 'import-clean'
                ? 'Dokumen di Firestore yang tidak ada di dalam file JSON unggahan Anda akan dihapus agar isinya 100% sesuai dengan file yang baru diimpor.'
                : 'Fitur ini akan memeriksa seluruh dokumen di Firestore. Dokumen yang sudah tidak ada di file JSON lokal akan dihapus agar jumlahnya 100% cocok.'}
            </p>
            <div className="bg-amber-950/20 border border-amber-900/40 rounded-xl p-2.5 sm:p-3 text-[11px] sm:text-xs text-amber-200/90 font-mono mb-5 sm:mb-6">
              {confirmCleanMode === 'import-clean'
                ? `Data siap impor: ${importedKanji ? `${importedKanji.data.length} Kanji` : 'Kanji tidak diubah'}, ${importedVocab ? `${importedVocab.data.length} Kosakata` : 'Kosakata tidak diubah'}.`
                : `Berkas JSON lokal saat ini: ${localKanjiCount ?? '...'} Kanji & ${localVocabCount ?? '...'} Kosakata.`}
            </div>

            <div className="flex gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setConfirmCleanMode(null)}
                className="w-1/2 py-2.5 sm:py-3 bg-[#0B0E17] hover:bg-[#1B2234] text-gray-300 rounded-xl font-semibold transition-all border border-[#232A3D] cursor-pointer text-xs sm:text-sm"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() =>
                  confirmCleanMode === 'import-clean'
                    ? executeImportSync(true)
                    : executeCleanAndReseed()
                }
                className="w-1/2 py-2.5 sm:py-3 bg-amber-600 hover:bg-amber-500 text-white rounded-xl font-bold transition-all shadow-lg shadow-amber-950/50 flex items-center justify-center gap-1.5 cursor-pointer text-xs sm:text-sm"
              >
                <span>Ya, Bersihkan &amp; Sinkron</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Aktifkan Maintenance Penuh */}
      {confirmActivateMaintenance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-[#141926] border border-red-900/60 rounded-2xl sm:rounded-3xl p-5 sm:p-7 max-w-sm sm:max-w-md w-full shadow-2xl relative text-left">
            <div className="flex items-center gap-2 text-red-400 font-bold text-base sm:text-lg mb-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>Aktifkan Penguncian Maintenance?</span>
            </div>
            <p className="text-xs sm:text-sm text-gray-300 leading-relaxed mb-4">
              Seluruh pengunjung publik dan pengguna biasa akan langsung dialihkan ke layar <strong>Server Sedang Maintenance</strong> serta tidak dapat menulis data baru ke database hingga Anda klik <em>Buka Web (Normal)</em>.
            </p>
            <p className="text-xs text-emerald-300/90 bg-emerald-950/30 border border-emerald-900/50 rounded-xl p-3 mb-5">
              Akun admin Anda ({ADMIN_EMAIL}) tetap memiliki akses bypass untuk mengelola dan memverifikasi pembaruan.
            </p>
            <div className="flex gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setConfirmActivateMaintenance(false)}
                className="w-1/2 py-2.5 sm:py-3 bg-[#0B0E17] hover:bg-[#1B2234] text-gray-300 rounded-xl font-semibold transition-all border border-[#232A3D] cursor-pointer text-xs sm:text-sm"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => handleSaveMaintenance('active')}
                disabled={savingMaintenance}
                className="w-1/2 py-2.5 sm:py-3 bg-red-600 hover:bg-red-500 text-white rounded-xl font-bold transition-all shadow-lg shadow-red-950/50 cursor-pointer text-xs sm:text-sm"
              >
                {savingMaintenance ? 'Mengaktifkan...' : 'Ya, Kunci Web'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
