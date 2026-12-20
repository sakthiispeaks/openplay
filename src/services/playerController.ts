import {
  requiresFfmpegRemux,
  normalizeExtension,
} from '../shared/mediaFormats';
import type {
  EmbeddedAudioTrack,
  EmbeddedSubtitleTrack,
  MediaChapter,
  MediaItem,
  MediaProbeInfo,
} from '../types';

export type DecoderMode = 'hw' | 'sw';

export interface PlayerControllerSnapshot {
  media: MediaItem | null;
  decoderMode: DecoderMode;
  streamOffset: number;
  duration: number;
  playbackRate: number;
  audioTrackIndex: number;
  subtitleTrackId: string | null;
  audioTracks: EmbeddedAudioTrack[];
  subtitleTracks: EmbeddedSubtitleTrack[];
  chapters: MediaChapter[];
  sourceUrl: string | null;
  subtitleUrl: string | null;
}

export type PlayerStateListener = (snapshot: PlayerControllerSnapshot) => void;

/**
 * Clean playback engine controller encapsulating:
 * - HW / SW decoder mode with automatic fallback
 * - Magic-byte container / codec verification via probe
 * - Multi-track audio switching & synced embedded/external subtitle routing
 * - Chapter navigation (MKV / MP4)
 * - Speed control, temporary 2× boost, and seeking
 */
export class PlayerController {
  private serverPort = 0;
  private listeners = new Set<PlayerStateListener>();
  private state: PlayerControllerSnapshot = {
    media: null,
    decoderMode: 'hw',
    streamOffset: 0,
    duration: 0,
    playbackRate: 1,
    audioTrackIndex: 0,
    subtitleTrackId: null,
    audioTracks: [],
    subtitleTracks: [],
    chapters: [],
    sourceUrl: null,
    subtitleUrl: null,
  };
  private streamKey = 0;
  private rateBeforeBoost: number | null = null;
  private forceTranscode = false;

  setServerPort(port: number): void {
    this.serverPort = port;
    this.recomputeUrls();
  }

  getSnapshot(): PlayerControllerSnapshot {
    return { ...this.state };
  }

  subscribe(listener: PlayerStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((l) => l(snap));
  }

  private recomputeUrls(): void {
    const { media, decoderMode, streamOffset, audioTrackIndex, subtitleTrackId, subtitleTracks } =
      this.state;
    if (!media) {
      this.state.sourceUrl = null;
      this.state.subtitleUrl = null;
      this.emit();
      return;
    }

    if (decoderMode === 'sw' && media.path && this.serverPort > 0) {
      this.state.sourceUrl = `http://127.0.0.1:${this.serverPort}/api/stream?path=${encodeURIComponent(
        media.path
      )}&start=${streamOffset.toFixed(3)}&audio=${audioTrackIndex}${
        this.forceTranscode ? '&mode=transcode' : ''
      }&k=${this.streamKey}`;
    } else {
      this.state.sourceUrl = media.url;
    }

    if (subtitleTrackId && media.path && this.serverPort > 0) {
      if (subtitleTrackId.startsWith('embedded:')) {
        const idx = parseInt(subtitleTrackId.split(':')[1] ?? '0', 10) || 0;
        const exists = subtitleTracks.some((s) => s.index === idx);
        if (exists) {
          const startParam = decoderMode === 'sw' && streamOffset > 0 ? `&start=${streamOffset.toFixed(3)}` : '';
          this.state.subtitleUrl = `http://127.0.0.1:${this.serverPort}/api/subtitle?path=${encodeURIComponent(
            media.path
          )}&index=${idx}${startParam}`;
        } else {
          this.state.subtitleUrl = null;
        }
      } else if (subtitleTrackId.startsWith('external:')) {
        const filePath = subtitleTrackId.slice('external:'.length);
        const startParam = decoderMode === 'sw' && streamOffset > 0 ? `&start=${streamOffset.toFixed(3)}` : '';
        this.state.subtitleUrl = `http://127.0.0.1:${this.serverPort}/api/subtitle-file?path=${encodeURIComponent(
          filePath
        )}${startParam}`;
      }
    } else {
      this.state.subtitleUrl = null;
    }

    this.emit();
  }

  /** Load media and automatically choose HW vs SW decoder using real container/codec metadata. */
  async loadMedia(media: MediaItem, probe?: MediaProbeInfo & { detectedContainer?: string | null }): Promise<void> {
    this.streamKey += 1;
    this.forceTranscode = false;

    const ext = probe?.detectedContainer ?? normalizeExtension(media.ext || media.name);
    const needsSw = probe
      ? requiresFfmpegRemux(ext, probe.videoCodec, probe.audioCodec, probe.pixFmt)
      : requiresFfmpegRemux(ext);

    this.forceTranscode = Boolean(
      probe &&
        ((probe.videoCodec && !['h264', 'vp8', 'vp9', 'av1'].includes(probe.videoCodec)) ||
          (probe.pixFmt && probe.pixFmt !== 'yuv420p'))
    );

    this.state = {
      ...this.state,
      media,
      decoderMode: needsSw && this.serverPort > 0 ? 'sw' : 'hw',
      streamOffset: 0,
      duration: probe?.duration ?? 0,
      audioTrackIndex: 0,
      subtitleTrackId: null,
      audioTracks: probe?.audioTracks ?? [],
      subtitleTracks: probe?.subtitleTracks ?? [],
      chapters: probe?.chapters ?? [],
    };
    this.recomputeUrls();
  }

  /** Automatic HW -> SW decoder fallback when Chromium fails to decode a file. */
  fallbackToSoftwareDecoder(currentTime = 0): boolean {
    if (!this.state.media?.path || this.serverPort <= 0 || this.forceTranscode) {
      return false;
    }
    this.state.decoderMode = 'sw';
    this.forceTranscode = true;
    this.state.streamOffset = Math.max(0, currentTime);
    this.streamKey += 1;
    this.recomputeUrls();
    return true;
  }

  setDecoderMode(mode: DecoderMode, currentTime = 0): void {
    if (mode === 'sw' && (!this.state.media?.path || this.serverPort <= 0)) return;
    this.state.decoderMode = mode;
    this.forceTranscode = mode === 'sw';
    this.state.streamOffset = mode === 'sw' ? Math.max(0, currentTime) : 0;
    this.streamKey += 1;
    this.recomputeUrls();
  }

  selectAudioTrack(index: number, currentTime = 0): void {
    this.state.audioTrackIndex = Math.max(0, index);
    if (this.state.media?.path && this.serverPort > 0) {
      this.state.decoderMode = 'sw';
      this.state.streamOffset = Math.max(0, currentTime);
      this.streamKey += 1;
    }
    this.recomputeUrls();
  }

  selectSubtitleTrack(trackId: string | null): void {
    this.state.subtitleTrackId = trackId;
    this.recomputeUrls();
  }

  seekTo(seconds: number): number {
    const clamped = Math.max(0, this.state.duration > 0 ? Math.min(this.state.duration, seconds) : seconds);
    if (this.state.decoderMode === 'sw' && this.state.media?.path && this.serverPort > 0) {
      this.state.streamOffset = clamped;
      this.streamKey += 1;
      this.recomputeUrls();
    }
    return clamped;
  }

  seekRelative(currentTime: number, delta: number): number {
    return this.seekTo(currentTime + delta);
  }

  setSpeed(rate: number): number {
    const clamped = Math.max(0.25, Math.min(3, Math.round(rate * 100) / 100));
    this.state.playbackRate = clamped;
    this.emit();
    return clamped;
  }

  beginBoost2x(): number {
    if (this.rateBeforeBoost === null) {
      this.rateBeforeBoost = this.state.playbackRate;
    }
    this.state.playbackRate = 2;
    this.emit();
    return 2;
  }

  endBoost2x(): number {
    const restored = this.rateBeforeBoost ?? 1;
    this.rateBeforeBoost = null;
    this.state.playbackRate = restored;
    this.emit();
    return restored;
  }

  getCurrentChapter(currentTime: number): MediaChapter | null {
    const { chapters } = this.state;
    if (!chapters.length) return null;
    for (let i = chapters.length - 1; i >= 0; i--) {
      if (currentTime >= chapters[i].startTime) return chapters[i];
    }
    return chapters[0];
  }

  nextChapter(currentTime: number): MediaChapter | null {
    const { chapters } = this.state;
    const next = chapters.find((c) => c.startTime > currentTime + 1);
    if (!next) return null;
    this.seekTo(next.startTime);
    return next;
  }

  prevChapter(currentTime: number): MediaChapter | null {
    const { chapters } = this.state;
    if (!chapters.length) return null;
    const current = this.getCurrentChapter(currentTime);
    if (!current) return null;
    // If more than 3s into current chapter, restart it; otherwise jump to previous
    if (currentTime - current.startTime > 3 || current.index === 0) {
      this.seekTo(current.startTime);
      return current;
    }
    const prev = chapters[current.index - 1];
    this.seekTo(prev.startTime);
    return prev;
  }
}
