import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  getFormatTier,
  getMimeType,
  isAudioExtension,
  isPlaylistExtension,
  isSubtitleExtension,
  isVideoExtension,
  normalizeExtension,
  requiresFfmpegRemux,
  type FormatTier,
} from '../src/shared/mediaFormats';
import { getMediaServerPort, probeMedia, type MediaProbeInfo } from './mediaServer';

export interface ScannedSubtitle {
  name: string;
  path: string;
  ext: string;
  mimeType: string;
}

export interface ScannedMediaFile {
  id: string;
  name: string;
  path: string;
  url: string;
  ext: string;
  kind: 'video' | 'audio';
  tier: FormatTier | null;
  mimeType: string;
  size: number;
  mtimeMs: number;
  folder: string;
  detectedContainer: string | null;
  matchedSubtitles: ScannedSubtitle[];
}

export interface ScannedFolderGroup {
  folder: string;
  folderName: string;
  files: ScannedMediaFile[];
  playlists: string[];
}

export interface CachedMediaMetadata extends MediaProbeInfo {
  detectedContainer: string | null;
  needsTranscode: boolean;
  thumbnailUrl: string | null;
  cachedAt: number;
}

const metadataCache = new Map<string, CachedMediaMetadata>();

/**
 * Inspect file header magic bytes to determine the REAL container format,
 * regardless of file extension (e.g., an .mkv renamed to .mp4).
 */
export async function sniffContainerFormat(filePath: string): Promise<string | null> {
  let fh: fs.promises.FileHandle | null = null;
  try {
    fh = await fs.promises.open(filePath, 'r');
    const buf = Buffer.alloc(64);
    const { bytesRead } = await fh.read(buf, 0, 64, 0);
    if (bytesRead < 4) return null;

    // EBML header -> Matroska (.mkv) or WebM (.webm)
    if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
      const ascii = buf.subarray(0, bytesRead).toString('ascii').toLowerCase();
      return ascii.includes('webm') ? 'webm' : 'mkv';
    }

    // ISO BMFF (ftyp at offset 4) -> MP4 / M4V / MOV / 3GP
    if (bytesRead >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
      const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
      if (brand.startsWith('qt')) return 'mov';
      if (brand.startsWith('3g')) return '3gp';
      if (brand.startsWith('m4v')) return 'm4v';
      return 'mp4';
    }

    // RIFF....AVI
    if (
      bytesRead >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'AVI '
    ) {
      return 'avi';
    }

    // FLV
    if (buf.subarray(0, 3).toString('ascii') === 'FLV') {
      return 'flv';
    }

    // ASF / WMV (GUID 30 26 B2 75 8E 66 CF 11)
    if (
      bytesRead >= 8 &&
      buf[0] === 0x30 && buf[1] === 0x26 && buf[2] === 0xb2 && buf[3] === 0x75 &&
      buf[4] === 0x8e && buf[5] === 0x66 && buf[6] === 0xcf && buf[7] === 0x11
    ) {
      return 'wmv';
    }

    // Ogg / OGV / OGM
    if (buf.subarray(0, 4).toString('ascii') === 'OggS') {
      return 'ogv';
    }

    // MPEG-PS / VOB (00 00 01 BA)
    if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0xba) {
      return 'mpg';
    }

    // RealMedia (.rm / .rmvb)
    if (buf.subarray(0, 4).toString('ascii') === '.RMF') {
      return 'rmvb';
    }

    // MPEG-TS sync byte 0x47 (at 0 and 188, or check first packet)
    if (buf[0] === 0x47) {
      return 'ts';
    }

    // MXF SMPTE universal label
    if (
      bytesRead >= 4 &&
      buf[0] === 0x06 && buf[1] === 0x0e && buf[2] === 0x2b && buf[3] === 0x34
    ) {
      return 'mxf';
    }

    return null;
  } catch {
    return null;
  } finally {
    await fh?.close().catch(() => {});
  }
}

function getCacheKey(filePath: string, size: number, mtimeMs: number): string {
  return `${filePath}:${size}:${Math.floor(mtimeMs)}`;
}

/**
 * Extract and cache full metadata (duration, resolution, codecs, chapters, tracks, thumbnail URL)
 * asynchronously without blocking the UI thread.
 */
export async function extractAndCacheMetadata(filePath: string): Promise<CachedMediaMetadata> {
  const stat = await fs.promises.stat(filePath);
  const key = getCacheKey(filePath, stat.size, stat.mtimeMs);
  const cached = metadataCache.get(key);
  if (cached) return cached;

  const [detectedContainer, probe] = await Promise.all([
    sniffContainerFormat(filePath),
    probeMedia(filePath),
  ]);

  const effectiveExt = detectedContainer ?? normalizeExtension(filePath);
  const needsTranscode = requiresFfmpegRemux(
    effectiveExt,
    probe.videoCodec,
    probe.audioCodec,
    probe.pixFmt
  );
  const port = getMediaServerPort();
  const thumbnailUrl =
    port > 0 && !probe.isAudioOnly
      ? `http://127.0.0.1:${port}/api/thumb?path=${encodeURIComponent(filePath)}&t=5`
      : null;

  const result: CachedMediaMetadata = {
    ...probe,
    detectedContainer,
    needsTranscode,
    thumbnailUrl,
    cachedAt: Date.now(),
  };

  metadataCache.set(key, result);
  if (metadataCache.size > 500) {
    const oldestKey = metadataCache.keys().next().value;
    if (oldestKey) metadataCache.delete(oldestKey);
  }

  return result;
}

export function clearMetadataCache(): void {
  metadataCache.clear();
}

/**
 * Fast local directory scanner that indexes all videos & audio matching MediaFormats,
 * groups them by folder, and auto-matches external subtitles sharing the same basename.
 */
export async function scanDirectoryGrouped(
  rootDir: string,
  options: { includeAudio?: boolean; sniffHeaders?: boolean } = {}
): Promise<ScannedFolderGroup[]> {
  const { includeAudio = true, sniffHeaders = true } = options;
  const groups = new Map<string, ScannedFolderGroup>();

  async function walk(dir: string): Promise<void> {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    const mediaEntries: fs.Dirent[] = [];
    const subtitleMap = new Map<string, ScannedSubtitle[]>();
    const playlists: string[] = [];
    const subDirs: string[] = [];

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        subDirs.push(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;

      const ext = normalizeExtension(entry.name);
      if (isSubtitleExtension(ext)) {
        const base = path.basename(entry.name, path.extname(entry.name)).toLowerCase();
        const prefix = base.split('.')[0];
        const sub: ScannedSubtitle = {
          name: entry.name,
          path: fullPath,
          ext,
          mimeType: getMimeType(ext),
        };
        const existing = subtitleMap.get(prefix) ?? [];
        existing.push(sub);
        subtitleMap.set(prefix, existing);
      } else if (isPlaylistExtension(ext)) {
        playlists.push(fullPath);
      } else if (isVideoExtension(ext) || (includeAudio && isAudioExtension(ext))) {
        mediaEntries.push(entry);
      }
    }

    if (mediaEntries.length > 0 || playlists.length > 0) {
      const files: ScannedMediaFile[] = [];
      for (const entry of mediaEntries) {
        const fullPath = path.join(dir, entry.name);
        let stat: fs.Stats;
        try {
          stat = await fs.promises.stat(fullPath);
        } catch {
          continue;
        }
        const ext = normalizeExtension(entry.name);
        const base = path.basename(entry.name, path.extname(entry.name)).toLowerCase();
        const matchedSubtitles =
          subtitleMap.get(base) ?? subtitleMap.get(base.split('.')[0]) ?? [];
        const detectedContainer = sniffHeaders ? await sniffContainerFormat(fullPath) : null;

        files.push({
          id: `${fullPath}-${Math.floor(stat.mtimeMs)}`,
          name: entry.name,
          path: fullPath,
          url: pathToFileURL(fullPath).toString(),
          ext,
          kind: isAudioExtension(ext) ? 'audio' : 'video',
          tier: getFormatTier(ext),
          mimeType: getMimeType(detectedContainer ?? ext),
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          folder: dir,
          detectedContainer,
          matchedSubtitles,
        });
      }

      groups.set(dir, {
        folder: dir,
        folderName: path.basename(dir) || dir,
        files,
        playlists,
      });
    }

    for (const subDir of subDirs) {
      await walk(subDir);
    }
  }

  await walk(rootDir);
  return Array.from(groups.values());
}
