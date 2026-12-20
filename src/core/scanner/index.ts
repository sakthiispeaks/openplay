/**
 * core/scanner — Async local folder scanner, magic-byte header prober & metadata cache client.
 */
import type { MediaProbeInfo } from '../../types';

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
  tier: 'tier1' | 'tier2' | 'tier3' | null;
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

export async function scanFolder(rootDir: string): Promise<ScannedFolderGroup[]> {
  const api = window.openplay as unknown as {
    scanDirectory?: (dir: string) => Promise<ScannedFolderGroup[]>;
  };
  if (!api?.scanDirectory) return [];
  return api.scanDirectory(rootDir);
}

export async function getCachedMetadata(filePath: string): Promise<CachedMediaMetadata | null> {
  const api = window.openplay as unknown as {
    extractMetadata?: (p: string) => Promise<CachedMediaMetadata>;
  };
  if (!api?.extractMetadata) return null;
  return api.extractMetadata(filePath);
}

export async function sniffFileContainer(filePath: string): Promise<string | null> {
  const api = window.openplay as unknown as {
    sniffHeader?: (p: string) => Promise<string | null>;
  };
  if (!api?.sniffHeader) return null;
  return api.sniffHeader(filePath);
}
