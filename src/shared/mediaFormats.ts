/**
 * Centralized MediaFormats registry for OpenPlay.
 * Shared by both Electron main process and React renderer.
 */

export type FormatTier = 'tier1' | 'tier2' | 'tier3';

export type MediaCategory = 'video' | 'audio' | 'subtitle' | 'playlist' | 'unknown';

export const VIDEO_EXTENSIONS_BY_TIER = {
  /** Tier 1 — Core & Modern */
  tier1: ['mp4', 'm4v', 'mp4v', 'mkv', 'mk3d', 'mov', 'qt', 'webm', 'avi', 'divx'] as const,
  /** Tier 2 — Broadcast, Disc & Camera */
  tier2: [
    'ts', 'mts', 'm2ts', 'tp', 'tts', 'mpg', 'mpeg', 'mpe', 'mpv',
    'm1v', 'm2v', 'ps', 'vob', 'vro', 'iso', 'ifo', 'mxf', 'dv', 'dif',
  ] as const,
  /** Tier 3 — Legacy, Mobile & Niche */
  tier3: [
    'wmv', 'asf', 'wtv', 'dvr-ms', 'flv', 'f4v', '3gp', '3g2', '3gpp',
    'ogv', 'ogg', 'ogm', 'ogx', 'rm', 'rmvb', 'amv', 'bik', 'gxf',
    'nsv', 'nuv', 'rec', 'tod', 'yuv',
  ] as const,
} as const;

export const ALL_VIDEO_EXTENSIONS: readonly string[] = [
  ...VIDEO_EXTENSIONS_BY_TIER.tier1,
  ...VIDEO_EXTENSIONS_BY_TIER.tier2,
  ...VIDEO_EXTENSIONS_BY_TIER.tier3,
];

export const AUDIO_EXTENSIONS: readonly string[] = [
  'mp3', 'wav', 'flac', 'aac', 'm4a', 'oga', 'opus', 'wma', 'ac3',
  'eac3', 'dts', 'dtshd', 'truehd', 'mka', 'ape', 'alac', 'aiff',
  'aif', 'aifc', 'amr', 'awb', 'wv', 'tta', 'mpc', 'spx', 'caf',
  'au', 'snd', 'ra', 'm4b', 'm4r', 'mp2', 'mp1', 'mid', 'midi',
];

export const SUBTITLE_EXTENSIONS: readonly string[] = [
  'srt', 'ass', 'ssa', 'vtt', 'sub', 'idx', 'smi',
];

export const PLAYLIST_EXTENSIONS: readonly string[] = [
  'm3u', 'm3u8', 'pls', 'xspf', 'cue',
];

export const ALL_MEDIA_EXTENSIONS: readonly string[] = Array.from(
  new Set([...ALL_VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS])
);

/** Supported codec catalog for FFmpeg/libVLC/mpv engines */
export const SUPPORTED_VIDEO_CODECS = [
  'h264', 'avc', 'h265', 'hevc', 'av1', 'vp8', 'vp9',
  'mpeg1video', 'mpeg2video', 'mpeg4', 'msmpeg4v3', 'xvid', 'divx',
  'vc1', 'wmv3', 'wmv2', 'wmv1', 'prores', 'theora', 'flv1',
] as const;

export const SUPPORTED_AUDIO_CODECS = [
  'aac', 'mp3', 'ac3', 'eac3', 'dts', 'dca', 'truehd',
  'flac', 'opus', 'vorbis', 'pcm_s16le', 'pcm_s24le', 'pcm_s32le',
  'pcm_f32le', 'alac', 'wmav2', 'wmapro', 'amr_nb', 'amr_wb',
] as const;

/** Chromium natively-decodable subset (used for HW fast-path checks) */
export const CHROMIUM_NATIVE_VIDEO_CONTAINERS = new Set(['mp4', 'm4v', 'mp4v', 'mov', 'webm']);
export const CHROMIUM_NATIVE_VIDEO_CODECS = new Set(['h264', 'vp8', 'vp9', 'av1']);
export const CHROMIUM_NATIVE_AUDIO_CODECS = new Set([
  'aac', 'mp3', 'opus', 'vorbis', 'flac', 'pcm_s16le',
]);

const VIDEO_SET = new Set<string>(ALL_VIDEO_EXTENSIONS);
const AUDIO_SET = new Set<string>(AUDIO_EXTENSIONS);
const SUBTITLE_SET = new Set<string>(SUBTITLE_EXTENSIONS);
const PLAYLIST_SET = new Set<string>(PLAYLIST_EXTENSIONS);
const TIER1_SET = new Set<string>(VIDEO_EXTENSIONS_BY_TIER.tier1);
const TIER2_SET = new Set<string>(VIDEO_EXTENSIONS_BY_TIER.tier2);
const TIER3_SET = new Set<string>(VIDEO_EXTENSIONS_BY_TIER.tier3);

export const MIME_TYPES: Record<string, string> = {
  // Tier 1
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mp4v: 'video/mp4',
  mkv: 'video/x-matroska',
  mk3d: 'video/x-matroska',
  mov: 'video/quicktime',
  qt: 'video/quicktime',
  webm: 'video/webm',
  avi: 'video/x-msvideo',
  divx: 'video/x-msvideo',
  // Tier 2
  ts: 'video/mp2t',
  mts: 'video/mp2t',
  m2ts: 'video/mp2t',
  tp: 'video/mp2t',
  tts: 'video/mp2t',
  mpg: 'video/mpeg',
  mpeg: 'video/mpeg',
  mpe: 'video/mpeg',
  mpv: 'video/mpeg',
  m1v: 'video/mpeg',
  m2v: 'video/mpeg',
  ps: 'video/mpeg',
  vob: 'video/dvd',
  vro: 'video/dvd',
  iso: 'application/x-iso9660-image',
  ifo: 'application/octet-stream',
  mxf: 'application/mxf',
  dv: 'video/x-dv',
  dif: 'video/x-dv',
  // Tier 3
  wmv: 'video/x-ms-wmv',
  asf: 'video/x-ms-asf',
  wtv: 'video/x-wtv',
  'dvr-ms': 'video/x-ms-dvr',
  flv: 'video/x-flv',
  f4v: 'video/mp4',
  '3gp': 'video/3gpp',
  '3g2': 'video/3gpp2',
  '3gpp': 'video/3gpp',
  ogv: 'video/ogg',
  ogg: 'video/ogg',
  ogm: 'video/ogg',
  ogx: 'application/ogg',
  rm: 'application/vnd.rn-realmedia',
  rmvb: 'application/vnd.rn-realmedia-vbr',
  amv: 'video/x-amv',
  bik: 'video/x-bink',
  gxf: 'application/gxf',
  nsv: 'video/x-nsv',
  nuv: 'video/x-nuv',
  rec: 'video/mp2t',
  tod: 'video/mp2t',
  yuv: 'video/x-raw-yuv',
  // Audio
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  aac: 'audio/aac',
  m4a: 'audio/mp4',
  oga: 'audio/ogg',
  opus: 'audio/opus',
  wma: 'audio/x-ms-wma',
  ac3: 'audio/ac3',
  eac3: 'audio/eac3',
  dts: 'audio/vnd.dts',
  // Subtitles
  srt: 'application/x-subrip',
  ass: 'text/x-ssa',
  ssa: 'text/x-ssa',
  vtt: 'text/vtt',
  sub: 'text/plain',
  idx: 'text/plain',
  smi: 'application/smil+xml',
  // Playlists
  m3u: 'audio/x-mpegurl',
  m3u8: 'application/vnd.apple.mpegurl',
  pls: 'audio/x-scpls',
  xspf: 'application/xspf+xml',
  cue: 'application/x-cue',
};

/** Normalize an extension string (strips leading dot, lowercases). */
export function normalizeExtension(extOrFilename: string): string {
  const cleaned = extOrFilename.trim().toLowerCase();
  if (!cleaned) return '';
  const lastDot = cleaned.lastIndexOf('.');
  if (lastDot >= 0) return cleaned.slice(lastDot + 1);
  return cleaned;
}

export function isVideoExtension(extOrFilename: string): boolean {
  return VIDEO_SET.has(normalizeExtension(extOrFilename));
}

export function isAudioExtension(extOrFilename: string): boolean {
  return AUDIO_SET.has(normalizeExtension(extOrFilename));
}

export function isSubtitleExtension(extOrFilename: string): boolean {
  return SUBTITLE_SET.has(normalizeExtension(extOrFilename));
}

export function isPlaylistExtension(extOrFilename: string): boolean {
  return PLAYLIST_SET.has(normalizeExtension(extOrFilename));
}

export function isSupportedMediaExtension(extOrFilename: string): boolean {
  const ext = normalizeExtension(extOrFilename);
  return VIDEO_SET.has(ext) || AUDIO_SET.has(ext);
}

export function getMediaCategory(extOrFilename: string): MediaCategory {
  const ext = normalizeExtension(extOrFilename);
  if (VIDEO_SET.has(ext)) return 'video';
  if (AUDIO_SET.has(ext)) return 'audio';
  if (SUBTITLE_SET.has(ext)) return 'subtitle';
  if (PLAYLIST_SET.has(ext)) return 'playlist';
  return 'unknown';
}

export function getFormatTier(extOrFilename: string): FormatTier | null {
  const ext = normalizeExtension(extOrFilename);
  if (TIER1_SET.has(ext)) return 'tier1';
  if (TIER2_SET.has(ext)) return 'tier2';
  if (TIER3_SET.has(ext)) return 'tier3';
  return null;
}

export function getMimeType(extOrFilename: string): string {
  const ext = normalizeExtension(extOrFilename);
  return MIME_TYPES[ext] ?? 'application/octet-stream';
}

export function requiresFfmpegRemux(
  extOrContainer: string,
  videoCodec?: string | null,
  audioCodec?: string | null,
  pixFmt?: string | null
): boolean {
  const ext = normalizeExtension(extOrContainer);
  if (!CHROMIUM_NATIVE_VIDEO_CONTAINERS.has(ext) && !AUDIO_SET.has(ext)) {
    return true;
  }
  if (videoCodec && !CHROMIUM_NATIVE_VIDEO_CODECS.has(videoCodec.toLowerCase())) {
    return true;
  }
  if (pixFmt && pixFmt.toLowerCase() !== 'yuv420p') {
    return true;
  }
  if (audioCodec && !CHROMIUM_NATIVE_AUDIO_CODECS.has(audioCodec.toLowerCase())) {
    return true;
  }
  return false;
}
