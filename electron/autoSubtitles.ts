import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as https from 'node:https';
import * as os from 'node:os';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { getFfmpegPath } from './mediaServer';

export interface AutoSubtitleOptions {
  mediaPath: string;
  language?: string; // 'auto' | 'en' | 'ta' | 'hi' | 'ml' | 'te' | 'kn' | ...
  userDataDir: string;
  onProgress?: (progress: AutoSubtitleProgress) => void;
}

export interface AutoSubtitleProgress {
  stage: 'preparing' | 'downloading' | 'extracting' | 'detecting' | 'transcribing' | 'saving';
  message: string;
  percent?: number;
}

export interface AutoSubtitleResult {
  ok: boolean;
  needsInstall?: boolean;
  name?: string;
  ext?: string;
  content?: string;
  subtitlePath?: string;
  language?: string;
  error?: string;
}

interface ModelCatalogEntry {
  languages: string[];
  model: string;
  version: number;
}

interface WordToken {
  text: string;
  start: number;
  end: number;
  join?: boolean;
}

interface TinyAsrWasmExports {
  memory: WebAssembly.Memory;
  tinyasr_version: () => number;
  tinyasr_alloc: (len: number) => number;
  tinyasr_dealloc: (ptr: number, len: number) => void;
  tinyasr_load: (
    modelPtr: number,
    modelLen: number,
    vadPtr: number,
    vadLen: number,
    errPtr: number,
    errLen: number
  ) => number;
  tinyasr_free: (model: number) => void;
  tinyasr_set_para: (
    model: number,
    paraPtr: number,
    paraLen: number,
    errPtr: number,
    errLen: number
  ) => number;
  tinyasr_file_new: (
    model: number,
    langPtr: number,
    beam: number,
    errPtr: number,
    errLen: number
  ) => number;
  tinyasr_file_push: (handle: number, pcmPtr: number, len: number) => void;
  tinyasr_file_next: (handle: number) => number;
  tinyasr_file_finish: (handle: number) => void;
  tinyasr_file_free: (handle: number) => void;
  tinyasr_file_position: (handle: number) => number;
  tinyasr_file_lang: (handle: number) => number;
  tinylid_alloc: (len: number) => number;
  tinylid_dealloc: (ptr: number, len: number) => void;
  tinylid_load: (modelPtr: number, modelLen: number) => number;
  tinylid_num_languages: (handle: number) => number;
  tinylid_language: (handle: number, idx: number) => number;
  tinylid_predict: (
    handle: number,
    pcmPtr: number,
    len: number,
    sampleRate: number,
    flags: number,
    outPtr: number
  ) => number;
  tinylid_free?: (handle: number) => void;
}

const MODELS_CATALOG_URL = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models.json';
const TINYASR_WASM_URL =
  'https://raw.githubusercontent.com/dkaraush/tinyasr/main/web/tinyasr.wasm';
const SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 80000; // 5 seconds per push
const BEAM_WIDTH = 1; // fast greedy full-context second pass (matches tinyasr web demo)

const AUTO_DETECT_CANDIDATES = [
  'en',
  'ta',
  'hi',
  'ml',
  'te',
  'kn',
  'es',
  'fr',
  'de',
  'pt',
  'it',
  'ru',
  'ja',
  'ko',
  'zh',
  'ar',
  'tr',
  'id',
  'vi',
];

const FALLBACK_CATALOG: ModelCatalogEntry[] = [
  {
    languages: ['tinylid'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/tinylid.bin.gz',
    version: 10,
  },
  {
    languages: ['tinypar'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/tinypar.tpar.gz',
    version: 10,
  },
  {
    languages: ['silero-vad'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/silero_vad.onnx.gz',
    version: 10,
  },
  {
    languages: ['en', 'ru', 'uk'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/en-ru-uk.tzf.gz',
    version: 10,
  },
  {
    languages: ['es', 'it', 'pt'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/en-es-it-pt.tzf.gz',
    version: 10,
  },
  {
    languages: ['fr', 'de'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/fr-de.tzf.gz',
    version: 10,
  },
  {
    languages: ['hi', 'hi-Deva', 'mr', 'mr-Deva', 'ur'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/hi-mr-ur.tzf.gz',
    version: 10,
  },
  {
    languages: ['ta', 'te', 'kn', 'ml'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/ta-te-kn-ml.tzf.gz',
    version: 10,
  },
  {
    languages: ['ja', 'ja-Hira', 'ja-Kana'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/ja.tzf.gz',
    version: 10,
  },
  {
    languages: ['ko'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/ko.tzf.gz',
    version: 10,
  },
  {
    languages: ['zh-Hans', 'zh-Hant'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/zh.tzf.gz',
    version: 10,
  },
  {
    languages: ['ar'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/ar.tzf.gz',
    version: 10,
  },
  {
    languages: ['tr', 'az'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/tr-az.tzf.gz',
    version: 10,
  },
  {
    languages: ['id', 'ms'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/id-ms.tzf.gz',
    version: 10,
  },
  {
    languages: ['vi'],
    model: 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/vi.tzf.gz',
    version: 10,
  },
];

let cachedWasmModule: WebAssembly.Module | null = null;
let cachedWasmPath: string | null = null;

function findTinyAsrWasm(userDataDir: string): string | null {
  const candidates = [
    path.join(process.resourcesPath ?? '', 'app.asar.unpacked', 'assets', 'tinyasr', 'tinyasr.wasm'),
    path.join(process.resourcesPath ?? '', 'assets', 'tinyasr', 'tinyasr.wasm'),
    path.join(__dirname, '..', '..', 'assets', 'tinyasr', 'tinyasr.wasm'),
    path.join(process.cwd(), 'assets', 'tinyasr', 'tinyasr.wasm'),
    path.join(userDataDir, 'tinyasr', 'tinyasr.wasm'),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

function createWasmInstance(wasmPath: string): TinyAsrWasmExports {
  if (!cachedWasmModule || cachedWasmPath !== wasmPath) {
    const wasmBytes = fs.readFileSync(wasmPath);
    cachedWasmModule = new WebAssembly.Module(wasmBytes);
    cachedWasmPath = wasmPath;
  }
  const instance = new WebAssembly.Instance(cachedWasmModule, {
    env: {
      now: () => performance.now() / 1000,
    },
  });
  return instance.exports as unknown as TinyAsrWasmExports;
}

function readCString(ex: TinyAsrWasmExports, ptr: number): string {
  if (!ptr) return '';
  const mem = new Uint8Array(ex.memory.buffer);
  let end = ptr;
  while (end < mem.length && mem[end] !== 0) end++;
  return Buffer.from(mem.buffer, mem.byteOffset + ptr, end - ptr).toString('utf-8');
}

function putBytes(
  ex: TinyAsrWasmExports,
  bytes: Uint8Array,
  alloc = ex.tinyasr_alloc
): [number, number] {
  const ptr = alloc(bytes.length);
  new Uint8Array(ex.memory.buffer).set(bytes, ptr);
  return [ptr, bytes.length];
}

function putCString(ex: TinyAsrWasmExports, text: string): [number, number] {
  const encoded = Buffer.from(text + '\0', 'utf-8');
  return putBytes(ex, encoded, ex.tinyasr_alloc);
}

function normalizeCode(code: string): string {
  return code.trim().toLowerCase().replace(/_/g, '-');
}

function resolveCatalog(
  entries: ModelCatalogEntry[],
  libVersion: number
): Map<string, ModelCatalogEntry> {
  const best = new Map<string, ModelCatalogEntry>();
  for (const entry of entries) {
    if (typeof entry.version !== 'number' || entry.version > libVersion) continue;
    for (const rawCode of entry.languages) {
      const code = normalizeCode(rawCode);
      const prev = best.get(code);
      if (!prev || entry.version > prev.version) {
        best.set(code, entry);
      }
    }
  }
  return best;
}

function httpGetBuffer(
  url: string,
  redirectsLeft = 6,
  onBytes?: (received: number, total: number) => void
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https:') ? https : http;
    const req = client.get(
      url,
      {
        headers: { 'User-Agent': 'OpenPlay-Desktop/1.1 tinyasr-wasm' },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          httpGetBuffer(nextUrl, redirectsLeft - 1, onBytes).then(resolve, reject);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`HTTP ${status} downloading ${url}`));
          return;
        }
        const total = Number(res.headers['content-length'] ?? 0);
        const chunks: Buffer[] = [];
        let received = 0;
        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
          received += chunk.length;
          onBytes?.(received, total);
        });
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      }
    );
    req.setTimeout(120000, () => {
      req.destroy(new Error(`Timeout downloading ${url}`));
    });
    req.on('error', reject);
  });
}

async function loadModelCatalog(
  modelsDir: string,
  libVersion: number
): Promise<Map<string, ModelCatalogEntry>> {
  const cachePath = path.join(modelsDir, 'models.json');
  await fs.promises.mkdir(modelsDir, { recursive: true });

  let useCache = false;
  try {
    const stat = await fs.promises.stat(cachePath);
    const ageMs = Date.now() - stat.mtimeMs;
    if (ageMs < 24 * 60 * 60 * 1000) useCache = true;
  } catch {
    useCache = false;
  }

  if (useCache) {
    try {
      const cached = JSON.parse(await fs.promises.readFile(cachePath, 'utf-8')) as ModelCatalogEntry[];
      return resolveCatalog(cached, libVersion);
    } catch {
      // fall through and refetch
    }
  }

  try {
    const raw = await httpGetBuffer(MODELS_CATALOG_URL);
    const parsed = JSON.parse(raw.toString('utf-8')) as ModelCatalogEntry[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      await fs.promises.writeFile(cachePath, JSON.stringify(parsed, null, 2), 'utf-8');
      return resolveCatalog(parsed, libVersion);
    }
  } catch {
    // offline fallback: try stale cache first, then built-in fallback
    try {
      const cached = JSON.parse(await fs.promises.readFile(cachePath, 'utf-8')) as ModelCatalogEntry[];
      return resolveCatalog(cached, libVersion);
    } catch {
      // ignore
    }
  }
  return resolveCatalog(FALLBACK_CATALOG, libVersion);
}

function getUnpackedFilename(entry: ModelCatalogEntry): string {
  const base = path.basename(new URL(entry.model).pathname);
  return base.endsWith('.gz') ? base.slice(0, -3) : base;
}

async function ensureModelFile(
  modelsDir: string,
  entry: ModelCatalogEntry,
  label: string,
  onProgress?: (progress: AutoSubtitleProgress) => void
): Promise<Buffer> {
  await fs.promises.mkdir(modelsDir, { recursive: true });
  const unpackedName = getUnpackedFilename(entry);
  const filePath = path.join(modelsDir, unpackedName);
  const metaPath = `${filePath}.meta.json`;

  if (fs.existsSync(filePath)) {
    try {
      const meta = JSON.parse(await fs.promises.readFile(metaPath, 'utf-8')) as {
        model?: string;
        version?: number;
      };
      if (meta.model === entry.model && meta.version === entry.version) {
        return await fs.promises.readFile(filePath);
      }
    } catch {
      // File exists without matching metadata — reuse if non-empty
      const stat = await fs.promises.stat(filePath);
      if (stat.size > 0) return await fs.promises.readFile(filePath);
    }
  }

  let lastReported = -1;
  onProgress?.({
    stage: 'downloading',
    message: `Downloading ${label}…`,
    percent: 0,
  });

  const downloaded = await httpGetBuffer(entry.model, 6, (received, total) => {
    if (total > 0) {
      const pct = Math.min(99, Math.round((received / total) * 100));
      if (pct >= lastReported + 5 || (pct === 99 && lastReported < 99)) {
        lastReported = pct;
        const mb = (received / 1048576).toFixed(1);
        const totalMb = (total / 1048576).toFixed(1);
        onProgress?.({
          stage: 'downloading',
          message: `Downloading ${label} (${mb} / ${totalMb} MB)…`,
          percent: pct,
        });
      }
    }
  });

  const unpacked = entry.model.endsWith('.gz')
    ? await new Promise<Buffer>((resolve, reject) => {
        zlib.gunzip(downloaded, (err, res) => (err ? reject(err) : resolve(res)));
      })
    : downloaded;

  const tmpPath = `${filePath}.${Date.now()}.tmp`;
  await fs.promises.writeFile(tmpPath, unpacked);
  await fs.promises.rename(tmpPath, filePath);
  await fs.promises.writeFile(
    metaPath,
    JSON.stringify({ model: entry.model, version: entry.version }),
    'utf-8'
  );
  return unpacked;
}

function extract16kFloatPcm(inputPath: string, outputPcmPath: string): Promise<void> {
  const ffmpeg = getFfmpegPath();
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      inputPath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      String(SAMPLE_RATE),
      '-f',
      'f32le',
      outputPcmPath,
    ]);
    let stderr = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputPcmPath)) resolve();
      else reject(new Error(stderr.trim() || `FFmpeg exited with code ${code}`));
    });
    proc.on('error', reject);
  });
}

function detectLanguageWithTinylid(
  wasmPath: string,
  lidBytes: Buffer,
  pcm: Float32Array,
  candidates: Set<string>
): { language: string; probability: number } | null {
  if (pcm.length < SAMPLE_RATE) return null;
  const ex = createWasmInstance(wasmPath);
  const [lidPtr, lidLen] = putBytes(ex, lidBytes, ex.tinylid_alloc);
  const handle = ex.tinylid_load(lidPtr, lidLen);
  ex.tinylid_dealloc(lidPtr, lidLen);
  if (!handle) return null;

  try {
    const numLangs = ex.tinylid_num_languages(handle);
    if (numLangs <= 0) return null;

    // Sample up to 20s of audio (skipping first 2s if the file is > 25s to avoid silent/music intros)
    const maxLen = SAMPLE_RATE * 20;
    const startOffset = pcm.length > SAMPLE_RATE * 25 ? SAMPLE_RATE * 2 : 0;
    const sampleLen = Math.min(maxLen, pcm.length - startOffset);
    const clip = pcm.subarray(startOffset, startOffset + sampleLen);

    const pcmPtr = ex.tinylid_alloc(clip.length * 4);
    const outPtr = ex.tinylid_alloc(numLangs * 4);
    new Float32Array(ex.memory.buffer, pcmPtr, clip.length).set(clip);

    const rc = ex.tinylid_predict(handle, pcmPtr, clip.length, SAMPLE_RATE, 0, outPtr);
    const probs = new Float32Array(ex.memory.buffer, outPtr, numLangs).slice();
    ex.tinylid_dealloc(pcmPtr, clip.length * 4);
    ex.tinylid_dealloc(outPtr, numLangs * 4);

    if (rc !== 0) return null;

    let bestLang = 'en';
    let bestProb = -1;
    for (let i = 0; i < numLangs; i++) {
      const code = normalizeCode(readCString(ex, ex.tinylid_language(handle, i)));
      if (!candidates.has(code)) continue;
      if (probs[i] > bestProb) {
        bestProb = probs[i];
        bestLang = code;
      }
    }
    if (bestProb < 0.35) {
      return { language: 'en', probability: bestProb };
    }
    return { language: bestLang, probability: bestProb };
  } finally {
    ex.tinylid_free?.(handle);
  }
}

function resolveLangCode(rawLang: string, catalog: Map<string, ModelCatalogEntry>): string {
  const norm = normalizeCode(rawLang);
  if (catalog.has(norm)) return norm;
  if (norm === 'zh' && catalog.has('zh-hans')) return 'zh-hans';
  const base = norm.split('-')[0];
  if (catalog.has(base)) return base;
  return 'en';
}

function formatSrtTime(totalSeconds: number): string {
  const ms = Math.max(0, Math.round(totalSeconds * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(r).padStart(3, '0')}`;
}

function wrapSubtitleText(text: string, maxLineLen = 42): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLineLen) return clean;
  const mid = Math.floor(clean.length / 2);
  let splitIdx = -1;
  for (let delta = 0; delta <= mid; delta++) {
    if (clean[mid + delta] === ' ') {
      splitIdx = mid + delta;
      break;
    }
    if (clean[mid - delta] === ' ') {
      splitIdx = mid - delta;
      break;
    }
  }
  if (splitIdx <= 0 || splitIdx >= clean.length - 1) return clean;
  return `${clean.slice(0, splitIdx).trim()}\n${clean.slice(splitIdx + 1).trim()}`;
}

function wordsToSrt(words: WordToken[]): string {
  const valid = words.filter((w) => typeof w.text === 'string' && w.text.length > 0);
  if (valid.length === 0) return '';

  const cues: Array<{ start: number; end: number; text: string }> = [];
  let buf: WordToken[] = [];
  let bufText = '';

  const flush = () => {
    if (buf.length === 0) return;
    const text = wrapSubtitleText(bufText);
    if (text) {
      const start = Math.max(0, buf[0].start);
      const end = Math.max(start + 0.6, buf[buf.length - 1].end);
      cues.push({ start, end, text });
    }
    buf = [];
    bufText = '';
  };

  for (let i = 0; i < valid.length; i++) {
    const w = valid[i];
    const prev = buf[buf.length - 1];
    if (prev && w.start - prev.end >= 0.7) {
      flush();
    }

    const tokenText = w.text.trim();
    if (!tokenText) continue;
    const needsSpace = bufText.length > 0 && !w.join && !/^[,.;:!?。，！？)]/.test(tokenText);
    const nextText = needsSpace ? `${bufText} ${tokenText}` : `${bufText}${tokenText}`;

    const duration = buf.length > 0 ? w.end - buf[0].start : 0;
    if (buf.length > 0 && (nextText.length > 78 || duration > 5.2 || buf.length >= 13)) {
      flush();
    }

    buf.push(w);
    bufText = buf.length === 1 ? tokenText : needsSpace ? `${bufText} ${tokenText}` : `${bufText}${tokenText}`;

    if (/[.?!।。？！]$/.test(tokenText) && (buf.length >= 3 || bufText.length >= 24)) {
      flush();
    }
  }
  flush();

  // Prevent tiny timestamp overlaps between adjacent cues
  for (let i = 0; i < cues.length - 1; i++) {
    if (cues[i].end > cues[i + 1].start - 0.04) {
      cues[i].end = Math.max(cues[i].start + 0.3, cues[i + 1].start - 0.04);
    }
  }

  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTime(cue.start)} --> ${formatSrtTime(cue.end)}\n${cue.text}`
    )
    .join('\n\n');
}

export async function generateAutoSubtitles(
  options: AutoSubtitleOptions
): Promise<AutoSubtitleResult> {
  const { mediaPath, language = 'auto', userDataDir, onProgress } = options;
  if (!mediaPath || !fs.existsSync(mediaPath)) {
    return { ok: false, error: 'Media file not found on disk.' };
  }

  let wasmPath = findTinyAsrWasm(userDataDir);
  if (!wasmPath) {
    try {
      const targetDir = path.join(userDataDir, 'tinyasr');
      await fs.promises.mkdir(targetDir, { recursive: true });
      const targetPath = path.join(targetDir, 'tinyasr.wasm');
      onProgress?.({ stage: 'downloading', message: 'Downloading tinyasr.wasm engine (0.9 MB)…', percent: 0 });
      const wasmBytes = await httpGetBuffer(TINYASR_WASM_URL);
      const tmpWasm = `${targetPath}.${Date.now()}.tmp`;
      await fs.promises.writeFile(tmpWasm, wasmBytes);
      await fs.promises.rename(tmpWasm, targetPath);
      wasmPath = targetPath;
    } catch {
      return {
        ok: false,
        needsInstall: true,
        error: 'Could not find or download tinyasr.wasm engine.',
      };
    }
  }

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'openplay-asr-'));
  const pcmPath = path.join(tmpDir, 'audio16k.f32');
  const modelsDir = path.join(userDataDir, 'tinyasr', 'models');

  try {
    onProgress?.({ stage: 'preparing', message: 'Initializing tinyasr offline engine…' });
    const bootEx = createWasmInstance(wasmPath);
    const libVersion = bootEx.tinyasr_version();
    const catalog = await loadModelCatalog(modelsDir, libVersion);

    const vadEntry = catalog.get('silero-vad');
    if (!vadEntry) {
      return { ok: false, error: 'tinyasr model catalog is missing silero-vad.' };
    }
    const vadBytes = await ensureModelFile(modelsDir, vadEntry, 'Silero VAD (2 MB)', onProgress);

    onProgress?.({ stage: 'extracting', message: 'Extracting audio track (16 kHz mono)…' });
    await extract16kFloatPcm(mediaPath, pcmPath);

    const rawPcmBuf = await fs.promises.readFile(pcmPath);
    const alignedLen = rawPcmBuf.byteLength - (rawPcmBuf.byteLength % 4);
    if (alignedLen < SAMPLE_RATE * 0.4 * 4) {
      return { ok: false, error: 'Audio track is too short or silent.' };
    }
    const pcm = new Float32Array(
      rawPcmBuf.buffer.slice(rawPcmBuf.byteOffset, rawPcmBuf.byteOffset + alignedLen)
    );
    const totalSeconds = pcm.length / SAMPLE_RATE;

    let resolvedLang = 'en';
    if (!language || language === 'auto') {
      const lidEntry = catalog.get('tinylid');
      if (lidEntry) {
        try {
          const lidBytes = await ensureModelFile(
            modelsDir,
            lidEntry,
            'language detector (4 MB)',
            onProgress
          );
          onProgress?.({ stage: 'detecting', message: 'Auto-detecting spoken language…' });
          const candidateSet = new Set(
            AUTO_DETECT_CANDIDATES.filter((c) => catalog.has(resolveLangCode(c, catalog)))
          );
          const detected = detectLanguageWithTinylid(wasmPath, lidBytes, pcm, candidateSet);
          if (detected) {
            resolvedLang = resolveLangCode(detected.language, catalog);
          }
        } catch {
          resolvedLang = 'en';
        }
      }
    } else {
      resolvedLang = resolveLangCode(language, catalog);
    }

    const modelEntry = catalog.get(resolvedLang) ?? catalog.get('en');
    if (!modelEntry) {
      return { ok: false, error: `No tinyasr model available for language "${resolvedLang}".` };
    }

    // Use the exact canonical code casing listed inside the catalog entry
    const canonicalLang =
      modelEntry.languages.find((l) => normalizeCode(l) === resolvedLang) ??
      modelEntry.languages[0];

    const modelBytes = await ensureModelFile(
      modelsDir,
      modelEntry,
      `${canonicalLang.toUpperCase()} speech model (~35 MB)`,
      onProgress
    );

    let paraBytes: Buffer | null = null;
    const paraEntry = catalog.get('tinypar');
    if (paraEntry) {
      try {
        paraBytes = await ensureModelFile(modelsDir, paraEntry, 'punctuation helper (0.7 MB)', onProgress);
      } catch {
        paraBytes = null;
      }
    }

    onProgress?.({
      stage: 'transcribing',
      message: `Transcribing (${canonicalLang.toUpperCase()})… 0%`,
      percent: 0,
    });

    const ex = createWasmInstance(wasmPath);
    const [modelPtr, modelLen] = putBytes(ex, modelBytes);
    const [vadPtr, vadLen] = putBytes(ex, vadBytes);
    const errPtr = ex.tinyasr_alloc(512);
    new Uint8Array(ex.memory.buffer)[errPtr] = 0;

    const modelHandle = ex.tinyasr_load(modelPtr, modelLen, vadPtr, vadLen, errPtr, 512);
    ex.tinyasr_dealloc(modelPtr, modelLen);
    ex.tinyasr_dealloc(vadPtr, vadLen);
    const loadErr = readCString(ex, errPtr);
    ex.tinyasr_dealloc(errPtr, 512);

    if (!modelHandle) {
      return { ok: false, error: loadErr || 'Failed to load tinyasr model in WebAssembly.' };
    }

    const allWords: WordToken[] = [];
    let fileHandle = 0;
    try {
      if (paraBytes) {
        const [pPtr, pLen] = putBytes(ex, paraBytes);
        const pErr = ex.tinyasr_alloc(256);
        ex.tinyasr_set_para(modelHandle, pPtr, pLen, pErr, 256);
        ex.tinyasr_dealloc(pPtr, pLen);
        ex.tinyasr_dealloc(pErr, 256);
      }

      const [langPtr, langLen] = putCString(ex, canonicalLang);
      const sErr = ex.tinyasr_alloc(512);
      new Uint8Array(ex.memory.buffer)[sErr] = 0;
      fileHandle = ex.tinyasr_file_new(modelHandle, langPtr, BEAM_WIDTH, sErr, 512);
      ex.tinyasr_dealloc(langPtr, langLen);
      const startErr = readCString(ex, sErr);
      ex.tinyasr_dealloc(sErr, 512);

      if (!fileHandle) {
        return { ok: false, error: startErr || `Failed to start tinyasr for "${canonicalLang}".` };
      }

      const drain = () => {
        for (;;) {
          const resPtr = ex.tinyasr_file_next(fileHandle);
          if (!resPtr) break;
          const jsonStr = readCString(ex, resPtr);
          if (!jsonStr) continue;
          try {
            const parsed = JSON.parse(jsonStr) as WordToken[];
            if (Array.isArray(parsed)) {
              for (const w of parsed) allWords.push(w);
            }
          } catch {
            // skip malformed chunk
          }
        }
      };

      let lastPct = -1;
      for (let off = 0; off < pcm.length; off += CHUNK_SAMPLES) {
        const chunk = pcm.subarray(off, Math.min(off + CHUNK_SAMPLES, pcm.length));
        const pcmPtr = ex.tinyasr_alloc(chunk.length * 4);
        new Float32Array(ex.memory.buffer, pcmPtr, chunk.length).set(chunk);
        try {
          ex.tinyasr_file_push(fileHandle, pcmPtr, chunk.length);
        } finally {
          ex.tinyasr_dealloc(pcmPtr, chunk.length * 4);
        }
        drain();

        const pos = Math.min(totalSeconds, ex.tinyasr_file_position(fileHandle));
        const pct = totalSeconds > 0 ? Math.min(99, Math.round((pos / totalSeconds) * 100)) : 99;
        if (pct >= lastPct + 5) {
          lastPct = pct;
          onProgress?.({
            stage: 'transcribing',
            message: `Transcribing (${canonicalLang.toUpperCase()})… ${pct}%`,
            percent: pct,
          });
        }
      }

      ex.tinyasr_file_finish(fileHandle);
      drain();
    } finally {
      if (fileHandle) ex.tinyasr_file_free(fileHandle);
      ex.tinyasr_free(modelHandle);
    }

    const srtContent = wordsToSrt(allWords);
    if (!srtContent) {
      return { ok: false, error: 'No speech detected in this media file.' };
    }

    onProgress?.({ stage: 'saving', message: 'Saving .srt subtitle file…', percent: 100 });
    const base = path.basename(mediaPath, path.extname(mediaPath));
    const srtName = `${base}.${canonicalLang}.auto.srt`;
    let srtPath = path.join(path.dirname(mediaPath), srtName);
    try {
      await fs.promises.writeFile(srtPath, srtContent, 'utf-8');
    } catch {
      const fallbackDir = path.join(userDataDir, 'subtitles');
      await fs.promises.mkdir(fallbackDir, { recursive: true });
      srtPath = path.join(fallbackDir, srtName);
      await fs.promises.writeFile(srtPath, srtContent, 'utf-8');
    }

    return {
      ok: true,
      name: srtName,
      ext: 'srt',
      content: srtContent,
      subtitlePath: srtPath,
      language: canonicalLang,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
