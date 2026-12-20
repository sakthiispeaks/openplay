export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function srtToVtt(srt: string): string {
  const normalized = srt.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (normalized.startsWith('WEBVTT')) return normalized;
  const converted = normalized.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    '$1.$2 --> $3.$4'
  );
  return `WEBVTT\n\n${converted}\n`;
}

export function createSubtitleBlobUrl(content: string, ext: string): string {
  const vttContent = ext.toLowerCase() === 'srt' ? srtToVtt(content) : content;
  const blob = new Blob([vttContent], { type: 'text/vtt;charset=utf-8' });
  return URL.createObjectURL(blob);
}

export function stripExtension(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '');
}

const AUDIO_EXTS = new Set([
  'mp3', 'wav', 'flac', 'aac', 'm4a', 'oga', 'opus', 'wma', 'ac3',
  'eac3', 'dts', 'dtshd', 'truehd', 'mka', 'ape', 'alac', 'aiff',
  'aif', 'aifc', 'amr', 'awb', 'wv', 'tta', 'mpc', 'spx', 'caf',
  'au', 'snd', 'ra', 'm4b', 'm4r', 'mp2', 'mp1', 'mid', 'midi',
]);
const VIDEO_EXTS = new Set([
  'mp4', 'mkv', 'webm', 'mov', 'm4v', 'avi', 'wmv', 'flv', 'f4v',
  'ogv', 'ogg', 'ts', 'mts', 'm2ts', 'm2t', 'vob', 'mpg', 'mpeg',
  'mpe', 'mpv', 'mp2', '3gp', '3g2', 'asf', 'rm', 'rmvb', 'divx',
  'xvid', 'mxf', 'dv', 'wtv', 'dvr-ms', 'nut', 'roq', 'nsv', 'gxf',
  'y4m', 'h264', 'h265', 'hevc', 'av1', 'vp8', 'vp9', 'bik', 'smk',
]);
const NATIVE_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', 'mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'oga', 'opus']);
const SUB_EXTS = new Set(['vtt', 'srt']);

export function needsTranscodeByExt(ext: string): boolean {
  return !NATIVE_EXTS.has(ext.toLowerCase());
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : '';
}

export function isMediaExtension(ext: string): boolean {
  return AUDIO_EXTS.has(ext) || VIDEO_EXTS.has(ext);
}

export function isAudioExtension(ext: string): boolean {
  return AUDIO_EXTS.has(ext);
}

export function isSubtitleExtension(ext: string): boolean {
  return SUB_EXTS.has(ext);
}

export function pathToFileUrl(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const encoded = normalized
    .split('/')
    .map((seg, i) => (i === 0 && seg.endsWith(':') ? seg : encodeURIComponent(seg)))
    .join('/');
  return normalized.startsWith('/') ? `file://${encoded}` : `file:///${encoded}`;
}
