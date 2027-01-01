export interface MediaItem {
  id: string;
  name: string;
  path: string;
  url: string;
  ext: string;
  kind: 'video' | 'audio';
}

export interface RecentMediaItem extends MediaItem {
  currentTime: number;
  duration: number;
  lastPlayedAt: number;
}

export interface SubtitleTrack {
  id: string;
  label: string;
  url: string; // Blob URL pointing to WebVTT data
}

export type ThemeId = 'youtube-dark' | 'oled' | 'light' | 'midnight' | 'amber';

export interface CustomAppearance {
  accentColor: string | null; // optional custom hex override
  wallpaperDataUrl: string | null; // optional custom Home background image
  showContinueWatching: boolean;
  showDropHint: boolean;
}

export interface SubtitleStyle {
  size: 'sm' | 'md' | 'lg' | 'xl';
  bgOpacity: number; // 0 to 1
  color?: string; // e.g. #ffffff, #ffe600, #00e5ff, #76ff03
  font?: 'sans' | 'serif' | 'mono';
  bottomOffset?: number; // px offset (0..120) to raise subtitles above bottom bezels
}

export interface PerVideoSettings {
  aspectRatio?: AspectRatioMode;
  zoom?: number;
  subtitleDelay?: number;
  audioDelayMs?: number;
  activeAudioTrackIndex?: number;
}

export type AspectRatioMode = 'auto' | 'cover' | '16:9' | '21:9' | '4:3' | '1:1';

export interface VideoAdjustments {
  brightness: number; // 0.2 to 1.5
  contrast: number; // 0.5 to 1.8
  saturation: number; // 0 to 2
  aspect: 'contain' | 'cover' | 'fill';
  aspectRatio: AspectRatioMode;
  zoom: number; // 1, 1.15, 1.25, 1.33
  mirror: boolean;
  rotation: number; // 0, 90, 180, 270 degrees
}

export interface EqualizerPreset {
  id: string;
  name: string;
  gains: number[]; // 10 bands (-12 to +12 dB)
}

export interface ABLoop {
  a: number | null;
  b: number | null;
}

export interface SceneBookmark {
  id: string;
  time: number;
  label: string;
  createdAt: number;
}

export interface SeekFeedback {
  id: number;
  direction: 'back' | 'forward';
  seconds: number;
}

export interface ToastMessage {
  id: number;
  text: string;
  icon?: 'play' | 'pause' | 'speed' | 'volume' | 'mute' | 'sub' | 'loop' | 'info' | 'camera' | 'eq';
}

export interface EmbeddedAudioTrack {
  index: number;
  codec: string;
  language: string;
  title: string;
}

export interface EmbeddedSubtitleTrack {
  index: number;
  codec: string;
  language: string;
  title: string;
}

export interface MediaChapter {
  index: number;
  title: string;
  startTime: number;
  endTime: number;
}

export interface MediaProbeInfo {
  duration: number;
  videoCodec: string | null;
  audioCodec: string | null;
  width: number;
  height: number;
  pixFmt: string | null;
  fps?: number | null;
  isHdr?: boolean;
  canCopyVideo: boolean;
  isAudioOnly: boolean;
  audioTracks: EmbeddedAudioTrack[];
  subtitleTracks: EmbeddedSubtitleTrack[];
  chapters: MediaChapter[];
}

export interface OpenPlayWindowAPI {
  openMediaDialog: () => Promise<MediaItem[]>;
  openFolderDialog: () => Promise<MediaItem[]>;
  openSubtitleDialog: () => Promise<{ name: string; ext: string; content: string } | null>;
  findNearbySubtitles: (mediaPath: string) => Promise<Array<{ name: string; ext: string; content: string }>>;
  listSiblingMedia: (mediaPath: string) => Promise<MediaItem[]>;
  listSystemMedia: (
    category: 'videos' | 'music' | 'downloads' | 'screenshots'
  ) => Promise<Array<Omit<MediaItem, 'kind'> & { kind: 'video' | 'audio' | 'image' }>>;
  getMediaServerPort: () => Promise<number>;
  probeMedia: (filePath: string) => Promise<MediaProbeInfo>;
  generateAutoSubtitles: (payload: {
    mediaPath: string;
    language?: string;
  }) => Promise<{
    ok: boolean;
    needsInstall?: boolean;
    name?: string;
    ext?: string;
    content?: string;
    subtitlePath?: string;
    language?: string;
    error?: string;
  }>;
  onAutoSubtitleProgress: (
    callback: (progress: {
      stage: string;
      message: string;
      percent?: number;
    }) => void
  ) => () => void;
  saveClipDialog: (defaultName: string) => Promise<string | null>;
  exportClip: (options: {
    inputPath: string;
    outputPath: string;
    startSeconds: number;
    endSeconds: number;
    mode: 'fast' | 'accurate';
  }) => Promise<{ ok: boolean; error?: string }>;
  showItemInFolder: (filePath: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  logMediaError: (message: string) => void;
  saveScreenshot: (payload: {
    dataUrl: string;
    filename: string;
  }) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  toggleFullscreen: () => Promise<boolean>;
  isFullscreen: () => Promise<boolean>;
  setTitle: (title: string) => Promise<void>;
  setAlwaysOnTop: (enabled: boolean) => Promise<boolean>;
  savePlaylist: (paths: string[]) => Promise<{ ok: boolean; filePath?: string }>;
  parsePlaylist: (playlistPath: string) => Promise<MediaItem[]>;
  onFullscreenChanged: (callback: (isFullscreen: boolean) => void) => () => void;
  onOpenExternalFile: (callback: (item: MediaItem) => void) => () => void;
  onMenuAction: (callback: (action: string) => void) => () => void;
  getPathForFile: (file: File) => string;
  platform: string;
}

declare global {
  interface Window {
    openplay?: OpenPlayWindowAPI;
  }
}
