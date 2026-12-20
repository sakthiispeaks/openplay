import { ChildProcess, execFileSync, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';
import { URL } from 'node:url';

import {
  ALL_MEDIA_EXTENSIONS,
  ALL_VIDEO_EXTENSIONS,
  AUDIO_EXTENSIONS as ALL_AUDIO_EXTENSIONS,
} from '../src/shared/mediaFormats';

export { ALL_AUDIO_EXTENSIONS, ALL_MEDIA_EXTENSIONS, ALL_VIDEO_EXTENSIONS };

export interface MediaChapter {
  index: number;
  title: string;
  startTime: number;
  endTime: number;
}

export interface EmbeddedAudioTrack {
  index: number; // stream index relative to audio streams (0, 1, 2...)
  codec: string;
  language: string;
  title: string;
}

export interface EmbeddedSubtitleTrack {
  index: number; // stream index relative to subtitle streams (0, 1, 2...)
  codec: string;
  language: string;
  title: string;
}

export interface MediaProbeInfo {
  duration: number;
  videoCodec: string | null;
  audioCodec: string | null;
  width: number;
  height: number;
  pixFmt: string | null;
  fps: number | null;
  isHdr: boolean;
  canCopyVideo: boolean;
  isAudioOnly: boolean;
  audioTracks: EmbeddedAudioTrack[];
  subtitleTracks: EmbeddedSubtitleTrack[];
  chapters: MediaChapter[];
}

function killProcessSafe(proc: ChildProcess | null | undefined): void {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32' && proc.pid) {
      spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } else {
      proc.kill('SIGKILL');
    }
  } catch {
    try {
      proc.kill();
    } catch {
      // ignore
    }
  }
}

function resolveUnpackedAsar(binPath: string): string {
  return binPath.includes('app.asar') && !binPath.includes('app.asar.unpacked')
    ? binPath.replace('app.asar', 'app.asar.unpacked')
    : binPath;
}

function isRunnableBinary(candidate: string): boolean {
  if (!candidate || !fs.existsSync(candidate)) return false;
  try {
    execFileSync(candidate, ['-version'], { stdio: 'ignore', timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

function findBinary(name: 'ffmpeg' | 'ffprobe'): string {
  const candidates: string[] = [];

  // 1. Prefer native system binaries first (always matches host CPU arch on Apple Silicon / Linux / Win)
  if (process.platform !== 'win32') {
    for (const dir of ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']) {
      candidates.push(path.join(dir, name));
    }
  }

  try {
    const resolved = execFileSync(process.platform === 'win32' ? 'where' : 'which', [name], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split(/\r?\n/)[0]
      .trim();
    if (resolved) candidates.push(resolved);
  } catch {
    // ignore
  }

  // 2. Check packaged Electron app.asar.unpacked path explicitly
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resourcesPath) {
    const exeName = process.platform === 'win32' ? `${name}.exe` : name;
    if (name === 'ffmpeg') {
      candidates.push(
        path.join(resourcesPath, 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', exeName)
      );
    } else {
      candidates.push(
        path.join(
          resourcesPath,
          'app.asar.unpacked',
          'node_modules',
          'ffprobe-static',
          'bin',
          process.platform,
          process.arch,
          exeName
        )
      );
    }
  }

  // 3. Fallback to require('ffmpeg-static') / require('ffprobe-static')
  try {
    if (name === 'ffmpeg') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ffmpegStatic: string | null = require('ffmpeg-static');
      if (ffmpegStatic) {
        candidates.push(resolveUnpackedAsar(ffmpegStatic), ffmpegStatic);
      }
    } else {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ffprobeStatic: { path?: string } = require('ffprobe-static');
      if (ffprobeStatic?.path) {
        candidates.push(resolveUnpackedAsar(ffprobeStatic.path), ffprobeStatic.path);
      }
    }
  } catch {
    // ignore
  }

  // Pick the first candidate that actually runs on this CPU architecture (prevents macOS EBADARCH -86)
  for (const candidate of candidates) {
    if (isRunnableBinary(candidate)) {
      return candidate;
    }
  }

  return name;
}

let cachedFfmpegPath: string | null = null;
let cachedFfprobePath: string | null = null;
let cachedHwEncoder: string | null = null;

export function getFfmpegPath(): string {
  if (!cachedFfmpegPath) cachedFfmpegPath = findBinary('ffmpeg');
  return cachedFfmpegPath;
}

export function getFfprobePath(): string {
  if (!cachedFfprobePath) cachedFfprobePath = findBinary('ffprobe');
  return cachedFfprobePath;
}

/** Detect best available hardware H.264 encoder for low-CPU playback & fast clip export. */
export function detectHwEncoder(): string {
  if (cachedHwEncoder !== null) return cachedHwEncoder;
  const fallback = 'libx264';
  try {
    const ffmpeg = getFfmpegPath();
    const out = execFileSync(ffmpeg, ['-hide_banner', '-encoders'], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const candidates =
      process.platform === 'darwin'
        ? ['h264_videotoolbox']
        : process.platform === 'win32'
          ? ['h264_nvenc', 'h264_qsv', 'h264_amf']
          : ['h264_nvenc', 'h264_vaapi', 'h264_qsv'];
    for (const c of candidates) {
      if (out.includes(c)) {
        cachedHwEncoder = c;
        return c;
      }
    }
  } catch {
    // ignore
  }
  cachedHwEncoder = fallback;
  return fallback;
}

let cachedZscaleAvailable: boolean | null = null;

function hasZscaleFilter(): boolean {
  if (cachedZscaleAvailable !== null) return cachedZscaleAvailable;
  try {
    const out = execFileSync(getFfmpegPath(), ['-hide_banner', '-filters'], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    cachedZscaleAvailable = out.includes(' zscale ');
  } catch {
    cachedZscaleAvailable = false;
  }
  return cachedZscaleAvailable;
}

function getVideoFilterArgs(isHdr: boolean): string {
  // Always ensure even width/height (prevents odd-dimension crashes in AVI/FLV/3GP/RMVB/screen recordings)
  const evenScale = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
  if (isHdr && hasZscaleFilter()) {
    // Fast Hable HDR10/HLG -> SDR bt709 tone mapping for vibrant colors on standard displays
    return `${evenScale},zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p`;
  }
  return `${evenScale},format=yuv420p`;
}

function getVideoEncodeArgs(
  encoder: string,
  crf: number,
  preset: 'realtime' | 'export',
  isHdr = false
): string[] {
  const vf = getVideoFilterArgs(isHdr);
  if (encoder === 'h264_videotoolbox') {
    return [
      '-vf', vf,
      '-c:v', 'h264_videotoolbox',
      '-profile:v', 'high',
      '-level', '4.1',
      ...(preset === 'realtime' ? ['-realtime', 'true'] : []),
      '-b:v', preset === 'realtime' ? '5000k' : '6500k',
      '-allow_sw', '1',
      '-pix_fmt', 'yuv420p',
      '-tag:v', 'avc1',
    ];
  }
  if (encoder === 'h264_nvenc') {
    return [
      '-vf', vf,
      '-c:v', 'h264_nvenc',
      '-profile:v', 'high',
      '-preset', preset === 'realtime' ? 'p1' : 'p4',
      '-cq', String(crf),
      '-pix_fmt', 'yuv420p',
      '-tag:v', 'avc1',
    ];
  }
  if (encoder === 'h264_qsv') {
    return [
      '-vf', vf,
      '-c:v', 'h264_qsv',
      '-preset', preset === 'realtime' ? 'veryfast' : 'medium',
      '-global_quality', String(crf),
      '-pix_fmt', 'yuv420p',
      '-tag:v', 'avc1',
    ];
  }
  return [
    '-vf', vf,
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-preset', preset === 'realtime' ? 'ultrafast' : 'fast',
    ...(preset === 'realtime' ? ['-tune', 'zerolatency', '-g', '48', '-keyint_min', '48', '-sc_threshold', '0'] : []),
    '-crf', String(crf),
    '-pix_fmt', 'yuv420p',
    '-tag:v', 'avc1',
  ];
}

export function probeMedia(filePath: string): Promise<MediaProbeInfo> {
  return new Promise((resolve) => {
    const ffprobe = getFfprobePath();
    const args = [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      '-show_chapters',
      filePath,
    ];

    let proc: ChildProcess;
    try {
      proc = spawn(ffprobe, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      resolve({
        duration: 0,
        videoCodec: null,
        audioCodec: null,
        width: 0,
        height: 0,
        pixFmt: null,
        fps: null,
        isHdr: false,
        canCopyVideo: false,
        isAudioOnly: false,
        audioTracks: [],
        subtitleTracks: [],
        chapters: [],
      });
      return;
    }
    const chunks: Buffer[] = [];

    proc.stdout?.on('data', (chunk: Buffer) => chunks.push(chunk));
    proc.on('error', () => {
      resolve({
        duration: 0,
        videoCodec: null,
        audioCodec: null,
        width: 0,
        height: 0,
        pixFmt: null,
        fps: null,
        isHdr: false,
        canCopyVideo: false,
        isAudioOnly: false,
        audioTracks: [],
        subtitleTracks: [],
        chapters: [],
      });
    });
    proc.on('close', () => {
      try {
        const json = JSON.parse(Buffer.concat(chunks).toString('utf-8')) as {
          format?: { duration?: string };
          chapters?: Array<{
            start_time?: string;
            end_time?: string;
            tags?: { title?: string };
          }>;
          streams?: Array<{
            codec_type?: string;
            codec_name?: string;
            width?: number;
            height?: number;
            pix_fmt?: string;
            color_transfer?: string;
            color_primaries?: string;
            r_frame_rate?: string;
            avg_frame_rate?: string;
            tags?: { language?: string; title?: string };
            disposition?: { attached_pic?: number };
          }>;
        };
        const chapters: MediaChapter[] = (json.chapters ?? []).map((c, idx) => ({
          index: idx,
          title: c.tags?.title ?? `Chapter ${idx + 1}`,
          startTime: parseFloat(c.start_time ?? '0') || 0,
          endTime: parseFloat(c.end_time ?? '0') || 0,
        }));
        const streams = json.streams ?? [];
        const videoStream = streams.find(
          (s) => s.codec_type === 'video' && !s.disposition?.attached_pic
        );
        const audioStreams = streams.filter((s) => s.codec_type === 'audio');
        const subStreams = streams.filter(
          (s) =>
            s.codec_type === 'subtitle' &&
            !['hdmv_pgs_subtitle', 'dvd_subtitle', 'dvb_subtitle'].includes(
              (s.codec_name ?? '').toLowerCase()
            )
        );
        const firstAudio = audioStreams[0];
        const duration = parseFloat(json.format?.duration ?? '0') || 0;
        const videoCodec = videoStream?.codec_name?.toLowerCase() ?? null;
        const audioCodec = firstAudio?.codec_name?.toLowerCase() ?? null;
        const pixFmt = videoStream?.pix_fmt?.toLowerCase() ?? null;
        const colorTransfer = videoStream?.color_transfer?.toLowerCase() ?? '';
        const colorPrimaries = videoStream?.color_primaries?.toLowerCase() ?? '';
        const isHdr =
          colorTransfer === 'smpte2084' ||
          colorTransfer === 'arib-std-b67' ||
          colorPrimaries === 'bt2020';

        let fps: number | null = null;
        const rateStr = videoStream?.avg_frame_rate && videoStream.avg_frame_rate !== '0/0'
          ? videoStream.avg_frame_rate
          : videoStream?.r_frame_rate;
        if (rateStr && rateStr.includes('/')) {
          const [num, den] = rateStr.split('/').map(Number);
          if (num > 0 && den > 0) {
            const parsed = Math.round((num / den) * 1000) / 1000;
            if (parsed >= 10 && parsed <= 240) fps = parsed;
          }
        }

        // Smart stream-copy: Chromium natively decodes 8-bit yuv420p H.264, VP8, VP9, and AV1.
        // Only transcode when the video codec or pixel format is unsupported by Chromium.
        const copyableCodecs = ['h264', 'vp8', 'vp9', 'av1'];
        const copyable = Boolean(videoCodec && copyableCodecs.includes(videoCodec) && pixFmt === 'yuv420p');

        const audioTracks: EmbeddedAudioTrack[] = audioStreams.map((s, idx) => ({
          index: idx,
          codec: (s.codec_name ?? 'audio').toUpperCase(),
          language: s.tags?.language ?? 'und',
          title: s.tags?.title ?? `Track ${idx + 1}`,
        }));

        const subtitleTracks: EmbeddedSubtitleTrack[] = subStreams.map((s, idx) => ({
          index: idx,
          codec: (s.codec_name ?? 'sub').toUpperCase(),
          language: s.tags?.language ?? 'und',
          title: s.tags?.title ?? `Subtitle ${idx + 1}`,
        }));

        resolve({
          duration,
          videoCodec,
          audioCodec,
          width: videoStream?.width ?? 0,
          height: videoStream?.height ?? 0,
          pixFmt,
          fps,
          isHdr,
          canCopyVideo: copyable,
          isAudioOnly: !videoStream && audioStreams.length > 0,
          audioTracks,
          subtitleTracks,
          chapters,
        });
      } catch {
        resolve({
          duration: 0,
          videoCodec: null,
          audioCodec: null,
          width: 0,
          height: 0,
          pixFmt: null,
          fps: null,
          isHdr: false,
          canCopyVideo: false,
          isAudioOnly: false,
          audioTracks: [],
          subtitleTracks: [],
          chapters: [],
        });
      }
    });
  });
}

let server: http.Server | null = null;
let serverPort = 0;
const activeStreamProcs = new Set<ChildProcess>();

function parseVttTime(t: string): number {
  const parts = t.trim().split(':');
  if (parts.length === 3) {
    return (parseInt(parts[0], 10) || 0) * 3600 + (parseInt(parts[1], 10) || 0) * 60 + (parseFloat(parts[2]) || 0);
  }
  if (parts.length === 2) {
    return (parseInt(parts[0], 10) || 0) * 60 + (parseFloat(parts[1]) || 0);
  }
  return parseFloat(t) || 0;
}

function formatVttTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(Math.min(999, ms)).padStart(3, '0')}`;
}

/** Shift WebVTT cue timestamps by offsetSec (e.g., -streamOffset), drop past cues, and clamp spanning cues to 00:00:00.000. */
function shiftVttContent(rawVtt: string, offsetSec: number): string {
  if (!offsetSec || Math.abs(offsetSec) < 0.01) return rawVtt;
  const blocks = rawVtt.replace(/\r\n/g, '\n').split(/\n\n+/);
  const out: string[] = ['WEBVTT'];
  for (const block of blocks) {
    if (!block.trim() || block.trim().startsWith('WEBVTT')) continue;
    const lines = block.split('\n');
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1) continue;
    const [rawStart, rawEndRest] = lines[timeIdx].split('-->');
    const endMatch = rawEndRest.trim().match(/^([\d:.]+)(.*)$/);
    if (!endMatch) continue;
    const shiftedStart = parseVttTime(rawStart) - offsetSec;
    const shiftedEnd = parseVttTime(endMatch[1]) - offsetSec;
    if (shiftedEnd <= 0) continue;
    const clampedStart = shiftedStart < 0 ? 0 : shiftedStart;
    lines[timeIdx] = `${formatVttTime(clampedStart)} --> ${formatVttTime(shiftedEnd)}${endMatch[2] ? ` ${endMatch[2].trim()}` : ''}`;
    out.push(lines.join('\n'));
  }
  return `${out.join('\n\n')}\n`;
}

const thumbnailCache = new Map<string, Buffer>();
const MAX_THUMB_CACHE = 150;
const subtitleCache = new Map<string, string>();
const MAX_SUB_CACHE = 40;
let activeThumbProc: ChildProcess | null = null;
let activeThumbStartedAt = 0;

export function getMediaServerPort(): number {
  return serverPort;
}

export function stopAllStreams(): void {
  for (const proc of activeStreamProcs) {
    killProcessSafe(proc);
  }
  activeStreamProcs.clear();
}

export function startMediaServer(): Promise<number> {
  if (server && serverPort > 0) return Promise.resolve(serverPort);

  return new Promise((resolve, reject) => {
    server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url ?? '/', `http://127.0.0.1:${serverPort}`);
        res.setHeader('Access-Control-Allow-Origin', '*');

        if (reqUrl.pathname === '/api/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: true,
              ffmpeg: getFfmpegPath(),
              ffprobe: getFfprobePath(),
              hwEncoder: detectHwEncoder(),
            })
          );
          return;
        }

        // Immediate stream termination endpoint (called when closing playback to return Home)
        if (reqUrl.pathname === '/api/stop') {
          stopAllStreams();
          if (activeThumbProc) {
            killProcessSafe(activeThumbProc);
            activeThumbProc = null;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
          return;
        }

        const filePath = reqUrl.searchParams.get('path');
        if (!filePath || !fs.existsSync(filePath)) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'File not found' }));
          return;
        }

        const stat = fs.statSync(filePath);
        if (!stat.isFile()) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Path is not a file' }));
          return;
        }

        if (reqUrl.pathname === '/api/probe') {
          const info = await probeMedia(filePath);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(info));
          return;
        }

        if (reqUrl.pathname === '/api/chapters') {
          const info = await probeMedia(filePath);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ chapters: info.chapters }));
          return;
        }

        // Fast cached thumbnail frame extraction (-map 0:v:0, -vf scale=240:-2,format=yuv420p, image2pipe mjpeg)
        if (reqUrl.pathname === '/api/thumb' || reqUrl.pathname === '/api/thumbnail') {
          const t = Math.max(0, Math.floor(parseFloat(reqUrl.searchParams.get('t') ?? '0') || 0));
          const cacheKey = `${filePath}@${t}`;
          const cachedBuf = thumbnailCache.get(cacheKey);
          if (cachedBuf) {
            res.writeHead(200, {
              'Content-Type': 'image/jpeg',
              'Cache-Control': 'public, max-age=3600',
            });
            res.end(cachedBuf);
            return;
          }

          // Only kill an in-flight thumbnail extraction if it has been running > 400ms
          // so normal 120–200ms MKV keyframe seeks always complete cleanly
          if (activeThumbProc && Date.now() - activeThumbStartedAt > 400) {
            killProcessSafe(activeThumbProc);
            activeThumbProc = null;
          }

          const ffmpeg = getFfmpegPath();
          const args = [
            '-hide_banner',
            '-loglevel', 'error',
            '-ss', String(t),
            '-i', filePath,
            '-map', '0:v:0',
            '-an', '-sn', '-dn',
            '-frames:v', '1',
            '-vf', 'scale=240:-2,format=yuv420p',
            '-q:v', '5',
            '-f', 'image2pipe',
            '-vcodec', 'mjpeg',
            'pipe:1',
          ];
          const proc = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'ignore'] });
          activeThumbProc = proc;
          activeThumbStartedAt = Date.now();
          const chunks: Buffer[] = [];
          proc.stdout.on('data', (c: Buffer) => chunks.push(c));
          proc.on('close', () => {
            if (activeThumbProc === proc) activeThumbProc = null;
            if (res.writableEnded) return;
            const buf = Buffer.concat(chunks);
            if (buf.length > 0) {
              thumbnailCache.set(cacheKey, buf);
              if (thumbnailCache.size > MAX_THUMB_CACHE) {
                const oldest = thumbnailCache.keys().next().value;
                if (oldest) thumbnailCache.delete(oldest);
              }
              res.writeHead(200, {
                'Content-Type': 'image/jpeg',
                'Cache-Control': 'public, max-age=3600',
              });
              res.end(buf);
            } else {
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Empty thumbnail output' }));
            }
          });
          proc.on('error', () => {
            if (activeThumbProc === proc) activeThumbProc = null;
            if (!res.writableEnded) {
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'FFmpeg thumbnail error' }));
            }
          });
          req.on('close', () => {
            if (activeThumbProc === proc) activeThumbProc = null;
            killProcessSafe(proc);
          });
          return;
        }

        // Convert external subtitle (.srt, .ass, .ssa, .vtt, .smi) to WebVTT with in-memory cache + exact timestamp shift
        if (reqUrl.pathname === '/api/subtitle-file') {
          const start = Math.max(0, parseFloat(reqUrl.searchParams.get('start') ?? '0') || 0);
          const subKey = `${filePath}:file`;
          const cachedVtt = subtitleCache.get(subKey);
          if (cachedVtt) {
            const shifted = shiftVttContent(cachedVtt, start);
            res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(shifted);
            return;
          }
          const ffmpeg = getFfmpegPath();
          const args = ['-hide_banner', '-loglevel', 'error', '-i', filePath, '-f', 'webvtt', 'pipe:1'];
          const proc = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'ignore'] });
          const chunks: Buffer[] = [];
          proc.stdout.on('data', (c: Buffer) => chunks.push(c));
          proc.on('close', () => {
            if (res.writableEnded) return;
            const rawVtt = Buffer.concat(chunks).toString('utf-8');
            if (rawVtt.length > 0) {
              subtitleCache.set(subKey, rawVtt);
              if (subtitleCache.size > MAX_SUB_CACHE) {
                const oldest = subtitleCache.keys().next().value;
                if (oldest) subtitleCache.delete(oldest);
              }
            }
            const shifted = shiftVttContent(rawVtt, start);
            res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(shifted);
          });
          proc.on('error', () => {
            if (!res.writableEnded) {
              res.writeHead(500);
              res.end();
            }
          });
          req.on('close', () => killProcessSafe(proc));
          return;
        }

        // Extract embedded .mkv/.mp4 subtitle track once into in-memory cache, then shift in JS (< 5ms on seeks!)
        if (reqUrl.pathname === '/api/subtitle') {
          const index = Math.max(0, parseInt(reqUrl.searchParams.get('index') ?? '0', 10) || 0);
          const start = Math.max(0, parseFloat(reqUrl.searchParams.get('start') ?? '0') || 0);
          const subKey = `${filePath}:s:${index}`;
          const cachedVtt = subtitleCache.get(subKey);
          if (cachedVtt) {
            const shifted = shiftVttContent(cachedVtt, start);
            res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(shifted);
            return;
          }
          const ffmpeg = getFfmpegPath();
          const args = ['-hide_banner', '-loglevel', 'error', '-i', filePath, '-map', `0:s:${index}`, '-f', 'webvtt', 'pipe:1'];
          const proc = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'ignore'] });
          const chunks: Buffer[] = [];
          proc.stdout.on('data', (c: Buffer) => chunks.push(c));
          proc.on('close', () => {
            if (res.writableEnded) return;
            const rawVtt = Buffer.concat(chunks).toString('utf-8');
            if (rawVtt.length > 0) {
              subtitleCache.set(subKey, rawVtt);
              if (subtitleCache.size > MAX_SUB_CACHE) {
                const oldest = subtitleCache.keys().next().value;
                if (oldest) subtitleCache.delete(oldest);
              }
            }
            const shifted = shiftVttContent(rawVtt, start);
            res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(shifted);
          });
          proc.on('error', () => {
            if (!res.writableEnded) {
              res.writeHead(500);
              res.end();
            }
          });
          req.on('close', () => killProcessSafe(proc));
          return;
        }

        if (reqUrl.pathname === '/api/stream') {
          // Single active stream process guard: kill any previous FFmpeg process immediately
          // so rapid hold-rewind ticks or scrubs never stack overlapping CPU spikes.
          stopAllStreams();

          const start = Math.max(0, parseFloat(reqUrl.searchParams.get('start') ?? '0') || 0);
          const audioIdx = Math.max(0, parseInt(reqUrl.searchParams.get('audio') ?? '0', 10) || 0);
          const forceTranscode =
            reqUrl.searchParams.get('mode') === 'transcode' ||
            reqUrl.searchParams.get('forceTranscode') === '1';
          const safeSoftware = reqUrl.searchParams.get('safeSoftware') === '1';
          const ext = path.extname(filePath).slice(1).toLowerCase();
          const probe = await probeMedia(filePath);
          const isAudio = probe.isAudioOnly || ALL_AUDIO_EXTENSIONS.includes(ext);

          const ffmpeg = getFfmpegPath();
          const isCopySafeContainer = ext === 'mp4' || ext === 'm4v' || ext === 'mov';
          const buildStreamArgs = (
            useSafeHdrFallback: boolean,
            forceEnc: boolean,
            useSoftwareOnly: boolean
          ): { args: string[]; isAudioStream: boolean } => {
            const args: string[] = [
              '-hide_banner',
              '-loglevel', 'error',
              '-fflags', '+genpts+discardcorrupt',
            ];

            if (start > 0) {
              args.push('-ss', start.toFixed(3));
            }

            args.push('-i', filePath);

            if (isAudio) {
              args.push(
                '-vn',
                '-map', `0:a:${audioIdx}?`,
                '-c:a', 'aac',
                '-b:a', '192k',
                '-ac', '2',
                '-ar', '48000',
                '-af', 'aresample=async=1000:min_hard_comp=0.100000:first_pts=0',
                '-start_at_zero',
                '-avoid_negative_ts', 'make_zero',
                '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
                '-frag_duration', '500000',
                '-f', 'mp4',
                'pipe:1'
              );
              return { args, isAudioStream: true };
            }

            // Only stream-copy verified 8-bit yuv420p H.264 inside MP4/M4V/MOV;
            // default all other containers (MKV, AVI, TS, VOB, WMV, FLV, RMVB, etc.) to reliable H.264 encode
            const copyVideo = !forceEnc && !useSoftwareOnly && isCopySafeContainer && probe.videoCodec === 'h264' && probe.pixFmt === 'yuv420p';
            args.push('-map', '0:v:0', '-map', `0:a:${audioIdx}?`, '-sn', '-dn');
            if (copyVideo) {
              args.push('-c:v', 'copy', '-fps_mode', 'passthrough');
            } else {
              const useHdr = probe.isHdr && !useSafeHdrFallback && !useSoftwareOnly;
              const encoder = useSoftwareOnly ? 'libx264' : detectHwEncoder();
              args.push(
                ...getVideoEncodeArgs(encoder, 22, 'realtime', useHdr),
                '-fps_mode', 'cfr',
                ...(probe.fps ? ['-r', String(probe.fps)] : [])
              );
            }

            args.push(
              '-c:a', 'aac',
              '-b:a', '192k',
              '-ac', '2',
              '-ar', '48000',
              '-af', 'aresample=async=1000:min_hard_comp=0.100000:first_pts=0',
              '-start_at_zero',
              '-avoid_negative_ts', 'make_zero',
              '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
              '-frag_duration', '500000',
              '-f', 'mp4',
              'pipe:1'
            );
            return { args, isAudioStream: false };
          };

          let headersSent = false;
          const runStream = (useSafeHdrFallback: boolean, forceEnc: boolean, useSoftwareOnly: boolean) => {
            const { args, isAudioStream } = buildStreamArgs(useSafeHdrFallback, forceEnc, useSoftwareOnly);
            const startedAt = Date.now();
            const proc = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'] });
            activeStreamProcs.add(proc);
            let wroteAnyData = false;
            const errLines: string[] = [];

            const cleanup = () => {
              activeStreamProcs.delete(proc);
              killProcessSafe(proc);
            };

            proc.stderr.on('data', (chunk: Buffer) => {
              const text = chunk.toString('utf-8');
              for (const line of text.split(/\r?\n/)) {
                const trimmed = line.trim();
                if (!trimmed) continue;
                errLines.push(trimmed);
              }
            });

            proc.stdout.on('data', (chunk: Buffer) => {
              if (!headersSent) {
                headersSent = true;
                res.writeHead(200, {
                  'Content-Type': isAudioStream ? 'audio/mp4' : 'video/mp4',
                  'Cache-Control': 'no-store',
                  'Transfer-Encoding': 'chunked',
                });
              }
              wroteAnyData = true;
              if (!res.writableEnded) res.write(chunk);
            });

            proc.on('close', (code) => {
              activeStreamProcs.delete(proc);
              const elapsedMs = Date.now() - startedAt;
              if (code && code !== 0 && code !== 255) {
                console.error(`[FFmpeg] Stream exited (${code}) for ${path.basename(filePath)}`);
                console.error(`[FFmpeg] Cmd: ${ffmpeg} ${args.join(' ')}`);
                if (errLines.length > 0) {
                  console.error(`[FFmpeg] Error: ${errLines[0]}`);
                }
                // Automatic safe fallback if HDR zscale failed quickly before outputting video
                if (!wroteAnyData && elapsedMs < 2000 && probe.isHdr && !useSafeHdrFallback && !res.writableEnded) {
                  console.error('[FFmpeg] Retrying HDR stream with safe even-scale yuv420p fallback…');
                  runStream(true, true, useSoftwareOnly);
                  return;
                }
                // Automatic safe fallback to software libx264 if HW encoder / stream-copy failed quickly
                if (!wroteAnyData && elapsedMs < 2000 && !useSoftwareOnly && !res.writableEnded) {
                  console.error('[FFmpeg] Retrying stream with safeSoftware libx264 fallback…');
                  runStream(true, true, true);
                  return;
                }
              }
              if (!res.writableEnded) res.end();
            });

            proc.on('error', (err) => {
              console.error(`[FFmpeg] Spawn error: ${String(err)}`);
              cleanup();
              if (!res.writableEnded) res.end();
            });

            req.once('close', cleanup);
            res.once('close', cleanup);
          };

          runStream(false, forceTranscode, safeSoftware);
          return;
        }

        res.writeHead(404);
        res.end('Not found');
      } catch (err) {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: String(err) }));
        } else if (!res.writableEnded) {
          res.end();
        }
      }
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server?.address();
      if (addr && typeof addr === 'object') {
        serverPort = addr.port;
        resolve(serverPort);
      } else {
        reject(new Error('Failed to bind media server port'));
      }
    });
  });
}

export function stopMediaServer(): void {
  stopAllStreams();
  if (server) {
    server.close();
    server = null;
    serverPort = 0;
  }
}

export interface ClipExportOptions {
  inputPath: string;
  outputPath: string;
  startSeconds: number;
  endSeconds: number;
  mode: 'fast' | 'accurate';
}

export function exportClip(options: ClipExportOptions): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const { inputPath, outputPath, startSeconds, endSeconds, mode } = options;
    const duration = Math.max(0.1, endSeconds - startSeconds);
    const ffmpeg = getFfmpegPath();

    const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error'];

    if (mode === 'fast') {
      args.push(
        '-ss', startSeconds.toFixed(3),
        '-i', inputPath,
        '-t', duration.toFixed(3),
        '-c', 'copy',
        '-avoid_negative_ts', 'make_zero',
        outputPath
      );
    } else {
      args.push(
        '-ss', startSeconds.toFixed(3),
        '-i', inputPath,
        '-t', duration.toFixed(3),
        ...getVideoEncodeArgs(detectHwEncoder(), 20, 'export'),
        '-c:a', 'aac',
        '-b:a', '192k',
        '-movflags', '+faststart',
        outputPath
      );
    }

    const stderrChunks: Buffer[] = [];
    const proc = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    proc.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));
    proc.on('error', (err) => {
      resolve({ ok: false, error: String(err) });
    });
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputPath)) {
        resolve({ ok: true });
      } else {
        const msg = Buffer.concat(stderrChunks).toString('utf-8').trim();
        resolve({ ok: false, error: msg || `FFmpeg exited with code ${code}` });
      }
    });
  });
}
