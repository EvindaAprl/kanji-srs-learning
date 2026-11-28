import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = fs.existsSync(path.join(MODULE_DIR, 'package.json'))
  ? MODULE_DIR
  : process.cwd();
const ASSETS_DIR = path.resolve(ROOT_DIR, 'public', 'assets', 'aistudio');
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const DIST_ASSETS_DIR = path.resolve(DIST_DIR, 'assets', 'aistudio');
const KANJI_FILENAME = 'KanjiTable_570f3cc6.json';
const VOCAB_FILENAME = 'VocabTable_b8855275.json';
const ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_ITEMS = 10000;
const ADMIN_EMAIL = (process.env.VITE_ADMIN_EMAIL || 'evinda241@gmail.com').trim().toLowerCase();

/** @type {import('firebase-admin/auth').Auth | null} */
let cachedAdminAuth = null;

function loadFirebaseProjectId() {
  const candidatePaths = [
    path.resolve(ROOT_DIR, 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];

  for (const configPath of candidatePaths) {
    if (!fs.existsSync(configPath)) continue;
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.projectId === 'string' && parsed.projectId && parsed.projectId !== 'remixed-project-id') {
      return parsed.projectId;
    }
  }

  const envProjectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT ||
    '';

  if (envProjectId && envProjectId !== 'remixed-project-id') {
    return envProjectId;
  }

  throw new Error('Firebase projectId belum dikonfigurasi.');
}

function getAdminAuth() {
  if (cachedAdminAuth) return cachedAdminAuth;
  const projectId = loadFirebaseProjectId();
  const adminApp = getApps().length > 0 ? getApp() : initializeApp({ projectId });
  cachedAdminAuth = getAuth(adminApp);
  return cachedAdminAuth;
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * @param {Record<string, unknown>} record
 * @returns {Record<string, unknown>}
 */
function sanitizeRecord(record) {
  /** @type {Record<string, unknown>} */
  const clean = {};
  for (const [key, val] of Object.entries(record)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    clean[key] = val;
  }
  return clean;
}

/**
 * @param {unknown} val
 * @returns {val is string[]}
 */
function isStringArray(val) {
  return Array.isArray(val) && val.every(item => typeof item === 'string');
}

/**
 * @param {unknown} data
 * @returns {Record<string, unknown>[]}
 */
function validateKanjiArray(data) {
  if (!Array.isArray(data) || data.length === 0 || data.length > MAX_ITEMS) {
    throw new Error('Data Kanji harus berupa array JSON berisi 1 hingga 10.000 item.');
  }

  return data.map((item, idx) => {
    if (!isPlainObject(item)) {
      throw new Error(`Item Kanji indeks ${idx} bukan objek JSON yang valid.`);
    }
    if (typeof item.id !== 'string' || !ID_REGEX.test(item.id)) {
      throw new Error(`Item Kanji indeks ${idx} memiliki id tidak valid.`);
    }
    if (typeof item.kanji !== 'string' || item.kanji.trim().length === 0 || item.kanji.length > 32) {
      throw new Error(`Item Kanji (${item.id}) memiliki field "kanji" tidak valid.`);
    }
    if (!isStringArray(item.meaning) || item.meaning.length === 0) {
      throw new Error(`Item Kanji (${item.id}) wajib memiliki array "meaning".`);
    }
    return sanitizeRecord(item);
  });
}

/**
 * @param {unknown} data
 * @returns {Record<string, unknown>[]}
 */
function validateVocabArray(data) {
  if (!Array.isArray(data) || data.length === 0 || data.length > MAX_ITEMS) {
    throw new Error('Data Kosakata harus berupa array JSON berisi 1 hingga 10.000 item.');
  }

  return data.map((item, idx) => {
    if (!isPlainObject(item)) {
      throw new Error(`Item Kosakata indeks ${idx} bukan objek JSON yang valid.`);
    }
    if (typeof item.vocab_id !== 'string' || !ID_REGEX.test(item.vocab_id)) {
      throw new Error(`Item Kosakata indeks ${idx} memiliki vocab_id tidak valid.`);
    }
    if (typeof item.word !== 'string' || item.word.trim().length === 0 || item.word.length > 64) {
      throw new Error(`Item Kosakata (${item.vocab_id}) memiliki field "word" tidak valid.`);
    }
    if (!isStringArray(item.meaning) || item.meaning.length === 0) {
      throw new Error(`Item Kosakata (${item.vocab_id}) wajib memiliki array "meaning".`);
    }
    return sanitizeRecord(item);
  });
}

/**
 * @param {string} baseDir
 * @param {string} filename
 * @param {Record<string, unknown>[]} payload
 */
async function writeSafeJson(baseDir, filename, payload) {
  const targetPath = path.resolve(baseDir, filename);
  if (!targetPath.startsWith(baseDir + path.sep)) {
    throw new Error('Path file tujuan tidak valid.');
  }
  await fs.promises.mkdir(baseDir, { recursive: true });
  const serialized = JSON.stringify(payload, null, 1) + '\n';
  await fs.promises.writeFile(targetPath, serialized, 'utf8');
}

export async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.post('/api/admin/update-curriculum-json', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Token autentikasi tidak ditemukan.' });
        return;
      }

      const idToken = authHeader.slice(7).trim();
      if (!idToken) {
        res.status(401).json({ error: 'Token autentikasi kosong.' });
        return;
      }

      const adminAuth = getAdminAuth();
      const decoded = await adminAuth.verifyIdToken(idToken);
      const callerEmail = (decoded.email || '').trim().toLowerCase();
      if (!callerEmail || callerEmail !== ADMIN_EMAIL || decoded.email_verified !== true) {
        res.status(403).json({ error: 'Akses ditolak: hanya akun administrator terverifikasi yang diizinkan.' });
        return;
      }

      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Payload permintaan harus berupa objek JSON.' });
        return;
      }

      const { kanjiData, vocabData } = req.body;
      if (kanjiData === undefined && vocabData === undefined) {
        res.status(400).json({ error: 'Minimal salah satu dari kanjiData atau vocabData wajib disertakan.' });
        return;
      }

      let updatedKanji = null;
      let updatedVocab = null;

      if (kanjiData !== undefined) {
        const cleanKanji = validateKanjiArray(kanjiData);
        await writeSafeJson(ASSETS_DIR, KANJI_FILENAME, cleanKanji);
        if (fs.existsSync(DIST_ASSETS_DIR)) {
          await writeSafeJson(DIST_ASSETS_DIR, KANJI_FILENAME, cleanKanji);
        }
        updatedKanji = cleanKanji.length;
      }

      if (vocabData !== undefined) {
        const cleanVocab = validateVocabArray(vocabData);
        await writeSafeJson(ASSETS_DIR, VOCAB_FILENAME, cleanVocab);
        if (fs.existsSync(DIST_ASSETS_DIR)) {
          await writeSafeJson(DIST_ASSETS_DIR, VOCAB_FILENAME, cleanVocab);
        }
        updatedVocab = cleanVocab.length;
      }

      res.json({
        ok: true,
        updatedKanji,
        updatedVocab
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memperbarui file JSON kurikulum.';
      const statusCode =
        message.includes('Firebase ID token') || message.includes('Decoding Firebase ID token')
          ? 401
          : 400;
      res.status(statusCode).json({ error: message });
    }
  });

  const indexHtmlPath = path.join(DIST_DIR, 'index.html');
  const hasDistBuild = fs.existsSync(indexHtmlPath);
  const isNpmDev = process.env.npm_lifecycle_event === 'dev';
  const isTsxRuntime = process.execArgv.some(arg => arg.includes('tsx'));
  const isDevServer =
    process.env.NODE_ENV !== 'production' &&
    (isNpmDev || isTsxRuntime || !hasDistBuild);

  if (isDevServer) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
        return;
      }
      if (!fs.existsSync(indexHtmlPath)) {
        res.status(503).send('Production build belum tersedia.');
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kotoji server listening on http://0.0.0.0:${PORT}`);
  });

  server.on('error', err => {
    console.error('Server listen error:', err);
    process.exit(1);
  });
}
