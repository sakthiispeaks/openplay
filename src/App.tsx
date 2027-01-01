import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FolderOpen, Keyboard, ListMusic, Lock, Moon, Scissors, Sliders, Unlock, Upload, X } from 'lucide-react';
import { ClipDrawer } from './components/ClipDrawer';
import { ControlsBar } from './components/ControlsBar';
import { EmptyState } from './components/EmptyState';
import { OpenPlayLogo } from './components/OpenPlayLogo';
import { PlaylistDrawer } from './components/PlaylistDrawer';
import { ShortcutsModal } from './components/ShortcutsModal';
import { StudioPanel } from './components/StudioPanel';
import { ToastOverlay } from './components/ToastOverlay';
import { VideoStage } from './components/VideoStage';
import { AmbientLightingOverlay } from './ui/ambient/AmbientLightingOverlay';
import { useAudioEngine } from './hooks/useAudioEngine';
import { useThumbnailPreview } from './hooks/useThumbnailPreview';
import {
  ABLoop,
  AspectRatioMode,
  CustomAppearance,
  EmbeddedAudioTrack,
  MediaChapter,
  MediaItem,
  MediaProbeInfo,
  RecentMediaItem,
  SceneBookmark,
  SeekFeedback,
  SubtitleStyle,
  SubtitleTrack,
  ThemeId,
  ToastMessage,
  VideoAdjustments,
} from './types';
import {
  createSubtitleBlobUrl,
  formatTime,
  getExtension,
  isAudioExtension,
  isMediaExtension,
  isSubtitleExtension,
  needsTranscodeByExt,
  pathToFileUrl,
  stripExtension,
} from './utils/format';
import {
  DEFAULT_APPEARANCE,
  EQ_PRESETS,
  loadAllBookmarks,
  loadFavorites,
  loadPerVideoSettings,
  loadRecentMedia,
  loadSettings,
  saveAllBookmarks,
  saveFavorites,
  savePerVideoSettings,
  saveRecentMedia,
  saveSettings,
  upsertRecentMedia,
} from './utils/storage';

const ASPECT_RATIO_CYCLE: AspectRatioMode[] = ['auto', 'cover', '16:9', '21:9', '4:3', '1:1'];
const ZOOM_CYCLE = [1, 1.15, 1.25, 1.33];

const DEFAULT_VIDEO_ADJUSTMENTS: VideoAdjustments = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
  aspect: 'contain',
  aspectRatio: 'auto',
  zoom: 1,
  mirror: false,
  rotation: 0,
};

const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  size: 'md',
  bgOpacity: 0.72,
};

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const seekFeedbackTimerRef = useRef<number | null>(null);
  const lastSavedRef = useRef<number>(0);
  const pendingResumeTimeRef = useRef<number | null>(null);
  const shouldPlayOnSourceChangeRef = useRef<boolean>(true);
  const seekAccumRef = useRef<{ direction: 'back' | 'forward'; seconds: number }>({
    direction: 'forward',
    seconds: 0,
  });

  const [savedPrefs] = useState(() => loadSettings());

  const [playlist, setPlaylist] = useState<MediaItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [recentItems, setRecentItems] = useState<RecentMediaItem[]>(() => loadRecentMedia());
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites());
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(savedPrefs.volume ?? 1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(savedPrefs.playbackRate ?? 1);
  const [isBoosted2x, setIsBoosted2x] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showPlaylist, setShowPlaylist] = useState(false);
  const [showStudio, setShowStudio] = useState(false);
  const [showClip, setShowClip] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showUrlModal, setShowUrlModal] = useState(false);
  const [streamUrlInput, setStreamUrlInput] = useState('');
  const [isGeneratingSubs, setIsGeneratingSubs] = useState(false);
  const [autoSubStatus, setAutoSubStatus] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [isHoveringControls, setIsHoveringControls] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  // MX Player features: Screen Lock & Sleep Timer
  const [isLocked, setIsLocked] = useState(false);
  const [sleepTimerMode, setSleepTimerMode] = useState<number | 'end' | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [bookmarksMap, setBookmarksMap] = useState<Record<string, SceneBookmark[]>>(() => loadAllBookmarks());
  const preFadeVolumeRef = useRef<number | null>(null);

  // Clip Cutter range
  const [clipStart, setClipStart] = useState(0);
  const [clipEnd, setClipEnd] = useState(0);

  // Subtitles & styling
  const [subtitles, setSubtitles] = useState<SubtitleTrack[]>([]);
  const [activeSubtitleId, setActiveSubtitleId] = useState<string | null>(null);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(true);
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>(
    savedPrefs.subtitleStyle ?? DEFAULT_SUBTITLE_STYLE
  );
  const [subtitleDelay, setSubtitleDelay] = useState(0);

  // Embedded multi-language audio tracks & chapters
  const [audioTracks, setAudioTracks] = useState<EmbeddedAudioTrack[]>([]);
  const [activeAudioTrackIndex, setActiveAudioTrackIndex] = useState(0);
  const [chapters, setChapters] = useState<MediaChapter[]>([]);
  const [mediaFps, setMediaFps] = useState<number>(30);
  const [mediaProbe, setMediaProbe] = useState<MediaProbeInfo | null>(null);
  const [showMediaInfo, setShowMediaInfo] = useState(false);
  const [isAlwaysOnTop, setIsAlwaysOnTop] = useState(false);
  const [upNextCountdown, setUpNextCountdown] = useState<number | null>(null);

  // Next-phase Studio state
  const [eqEnabled, setEqEnabled] = useState(savedPrefs.eqEnabled ?? false);
  const [eqPresetId, setEqPresetId] = useState(savedPrefs.eqPresetId ?? 'flat');
  const [eqGains, setEqGains] = useState<number[]>(savedPrefs.eqGains ?? EQ_PRESETS[0].gains);
  const [audioBoost, setAudioBoost] = useState(savedPrefs.audioBoost ?? 1);
  const [ambientMode, setAmbientMode] = useState(savedPrefs.ambientMode ?? true);
  const [stableVolume, setStableVolume] = useState(savedPrefs.stableVolume ?? false);
  const [naturalScroll, setNaturalScroll] = useState(savedPrefs.naturalScroll ?? false);
  const [audioDelayMs, setAudioDelayMs] = useState(0);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [theme, setTheme] = useState<ThemeId>(savedPrefs.theme ?? 'youtube-dark');
  const [appearance, setAppearance] = useState<CustomAppearance>(
    savedPrefs.appearance ?? DEFAULT_APPEARANCE
  );
  const [studioInitialTab, setStudioInitialTab] = useState<'audio' | 'video' | 'subs'>('audio');
  const [videoAdjustments, setVideoAdjustments] = useState<VideoAdjustments>(DEFAULT_VIDEO_ADJUSTMENTS);
  const [abLoop, setAbLoop] = useState<ABLoop>({ a: null, b: null });

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [seekFeedback, setSeekFeedback] = useState<SeekFeedback | null>(null);
  const [verticalHud, setVerticalHud] = useState<{ kind: 'brightness' | 'volume'; value: number } | null>(null);
  const sideHudTimerRef = useRef<number | null>(null);

  const triggerSideHud = useCallback((kind: 'brightness' | 'volume', value: number) => {
    setVerticalHud({ kind, value });
    if (sideHudTimerRef.current !== null) window.clearTimeout(sideHudTimerRef.current);
    sideHudTimerRef.current = window.setTimeout(() => {
      sideHudTimerRef.current = null;
      setVerticalHud(null);
    }, 900);
  }, []);

  // Universal FFmpeg streaming state (handles MKV, AVI, WMV, FLV, HEVC, AC3, DTS, etc.)
  const [mediaServerPort, setMediaServerPort] = useState<number>(0);
  const [useTranscode, setUseTranscode] = useState(false);
  const [forceTranscodeMode, setForceTranscodeMode] = useState(false);
  const [streamOffset, setStreamOffset] = useState(0);
  const [streamKey, setStreamKey] = useState(0);

  const currentMedia = currentIndex >= 0 && currentIndex < playlist.length ? playlist[currentIndex] : null;
  const mediaBookmarkKey = currentMedia ? (currentMedia.path || currentMedia.name) : '';
  const currentBookmarks = mediaBookmarkKey ? (bookmarksMap[mediaBookmarkKey] ?? []) : [];
  const rawActiveSubtitle = subtitles.find((t) => t.id === activeSubtitleId) ?? null;
  // Keep embedded FFmpeg subtitles 100% synced with streamOffset when seeking or switching audio tracks
  const activeSubtitle: SubtitleTrack | null = rawActiveSubtitle
    ? useTranscode &&
      rawActiveSubtitle.url.includes('/api/subtitle') &&
      streamOffset > 0
      ? {
          ...rawActiveSubtitle,
          id: `${rawActiveSubtitle.id}@${Math.round(streamOffset)}`,
          url: `${rawActiveSubtitle.url}&start=${streamOffset.toFixed(3)}`,
        }
      : rawActiveSubtitle
    : null;

  const activeSourceUrl = currentMedia
    ? useTranscode && currentMedia.path && mediaServerPort > 0
      ? `http://127.0.0.1:${mediaServerPort}/api/stream?path=${encodeURIComponent(
          currentMedia.path
        )}&start=${streamOffset.toFixed(3)}&audio=${activeAudioTrackIndex}${
          forceTranscodeMode ? '&forceTranscode=1&safeSoftware=1' : ''
        }&k=${streamKey}`
      : currentMedia.url
    : null;

  // Web Audio 10-band EQ, Stable Volume, Bluetooth DelayNode & up-to-200% preamp boost
  const { ensureInitialized: ensureAudioEngine } = useAudioEngine(
    videoRef,
    eqEnabled,
    eqGains,
    audioBoost,
    stableVolume,
    audioDelayMs
  );

  // YouTube-style live timeline thumbnail preview (native canvas for MP4/WebM + FFmpeg /api/thumb for MKV/AVI/WMV)
  const { thumbDataUrl, requestThumbnail, clearThumbnail } = useThumbnailPreview(
    currentMedia?.url ?? null,
    currentMedia?.kind === 'video',
    useTranscode && currentMedia?.path && mediaServerPort > 0
      ? { port: mediaServerPort, path: currentMedia.path }
      : null
  );

  // Apply active theme + optional custom accent color to root element and persist user settings
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (appearance.accentColor) {
      root.style.setProperty('--accent', appearance.accentColor);
      root.style.setProperty('--accent-hover', appearance.accentColor);
      root.style.setProperty('--brand-grad', appearance.accentColor);
    } else {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-hover');
      root.style.removeProperty('--brand-grad');
    }
  }, [theme, appearance.accentColor]);

  useEffect(() => {
    saveSettings({
      volume,
      playbackRate,
      eqEnabled,
      eqPresetId,
      eqGains,
      audioBoost,
      subtitleStyle,
      theme,
      appearance,
      ambientMode,
      stableVolume,
      naturalScroll,
    });
  }, [volume, playbackRate, eqEnabled, eqPresetId, eqGains, audioBoost, subtitleStyle, theme, appearance, ambientMode, stableVolume, naturalScroll]);

  const pushToast = useCallback((text: string, icon?: ToastMessage['icon']) => {
    setToast((prev) => ({
      // Preserve key/node identity when updating an already-visible HUD pill so rapid ArrowUp/ArrowDown ticks never blink
      id: prev ? prev.id : Date.now(),
      text,
      icon,
    }));
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 900);
  }, []);

  // Sleep Timer countdown with smooth 5-second audio fade-out before pausing
  useEffect(() => {
    if (sleepTimerMode === null || sleepTimerMode === 'end') {
      setSleepRemainingSec(null);
      if (preFadeVolumeRef.current !== null && videoRef.current) {
        videoRef.current.volume = preFadeVolumeRef.current;
        preFadeVolumeRef.current = null;
      }
      return;
    }
    setSleepRemainingSec(sleepTimerMode * 60);
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        const v = videoRef.current;
        if (prev <= 5 && prev > 1 && v) {
          if (preFadeVolumeRef.current === null) {
            preFadeVolumeRef.current = v.volume;
          }
          const factor = Math.max(0, (prev - 1) / 5);
          v.volume = preFadeVolumeRef.current * factor;
        }
        if (prev <= 1) {
          window.clearInterval(id);
          if (v && !v.paused) v.pause();
          if (v && preFadeVolumeRef.current !== null) {
            v.volume = preFadeVolumeRef.current;
            preFadeVolumeRef.current = null;
          }
          setSleepTimerMode(null);
          pushToast('Sleep Timer: Playback Paused', 'info');
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      window.clearInterval(id);
      if (preFadeVolumeRef.current !== null && videoRef.current) {
        videoRef.current.volume = preFadeVolumeRef.current;
        preFadeVolumeRef.current = null;
      }
    };
  }, [sleepTimerMode, pushToast]);

  const revealControls = useCallback(() => {
    setShowControls(true);
    if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    if (isPlaying && !showStudio && !isHoveringControls && !contextMenu) {
      idleTimerRef.current = window.setTimeout(() => {
        setShowControls(false);
      }, 2500);
    }
  }, [isPlaying, showStudio, isHoveringControls, contextMenu]);

  useEffect(() => {
    if (!isPlaying || showStudio) {
      setShowControls(true);
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    } else {
      revealControls();
    }
  }, [isPlaying, showStudio, revealControls]);

  // Discover local FFmpeg streaming server port on startup
  useEffect(() => {
    window.openplay?.getMediaServerPort().then((port) => {
      if (port > 0) setMediaServerPort(port);
    });
  }, []);

  // Keep window fullscreen state in sync with Electron
  useEffect(() => {
    if (window.openplay) {
      window.openplay.isFullscreen().then(setIsFullscreen);
      return window.openplay.onFullscreenChanged(setIsFullscreen);
    }
    const handler = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  // Listen for files opened via OS file associations (macOS Finder, Windows Explorer, Linux CLI)
  useEffect(() => {
    if (!window.openplay?.onOpenExternalFile) return;
    return window.openplay.onOpenExternalFile((item) => {
      setPlaylist((prev) => {
        const existingIdx = prev.findIndex((p) => p.path && p.path === item.path);
        if (existingIdx >= 0) {
          setCurrentIndex(existingIdx);
          return prev;
        }
        setCurrentIndex(prev.length);
        return [...prev, item];
      });
    });
  }, []);

  // Update window title
  useEffect(() => {
    const title = currentMedia ? `${currentMedia.name} — OpenPlay` : 'OpenPlay';
    document.title = title;
    window.openplay?.setTitle(title);
  }, [currentMedia]);

  // Persist recent media progress helper
  const recordProgress = useCallback(
    (item: MediaItem, time: number, dur: number, force = false) => {
      if (!item.path || dur <= 0) return;
      const now = Date.now();
      if (!force && now - lastSavedRef.current < 3000) return;
      lastSavedRef.current = now;
      setRecentItems((prev) =>
        upsertRecentMedia(prev, {
          ...item,
          currentTime: time,
          duration: dur,
          lastPlayedAt: now,
        })
      );
    },
    []
  );

  // Auto-load nearby subtitles, probe non-native formats, & reset A-B loop when currentMedia changes
  useEffect(() => {
    let cancelled = false;
    shouldPlayOnSourceChangeRef.current = true;
    setAbLoop({ a: null, b: null });
    setVideoAdjustments((prev) => ({ ...prev, aspectRatio: 'auto', zoom: 1 }));
    setStreamOffset(0);
    setForceTranscodeMode(false);
    setSubtitleDelay(0);
    setAudioDelayMs(0);
    setAudioTracks([]);
    setActiveAudioTrackIndex(0);
    setChapters([]);
    setUpNextCountdown(null);
    setMediaFps(30);
    setMediaProbe(null);

    const needsFf = Boolean(
      currentMedia?.path && mediaServerPort > 0 && needsTranscodeByExt(currentMedia.ext)
    );
    setUseTranscode(needsFf);

    if (currentMedia?.path && window.openplay && mediaServerPort > 0) {
      window.openplay.probeMedia(currentMedia.path).then((info) => {
        if (cancelled) return;
        setMediaProbe(info);
        if (info.duration > 0) {
          setDuration(info.duration);
          setClipStart(0);
          setClipEnd(Math.min(info.duration, 30));
        }
        if (info.audioTracks?.length) {
          setAudioTracks(info.audioTracks);
        }
        if (info.chapters?.length) {
          setChapters(info.chapters);
        }
        if (info.fps && info.fps >= 10) {
          setMediaFps(info.fps);
        }
        if (info.subtitleTracks?.length) {
          const embedded: SubtitleTrack[] = info.subtitleTracks.map((s) => ({
            id: `embedded-${currentMedia.id}-${s.index}`,
            label: `${s.language !== 'und' ? `${s.language.toUpperCase()} · ` : ''}${s.title} (Embedded)`,
            url: `http://127.0.0.1:${mediaServerPort}/api/subtitle?path=${encodeURIComponent(
              currentMedia.path
            )}&index=${s.index}`,
          }));
          setSubtitles((prev) => [...prev, ...embedded]);
          setActiveSubtitleId((cur) => cur ?? embedded[0].id);
        }

        // Proactively switch ANY format (MP4, MOV, MKV, AVI, WMV, etc.) to FFmpeg if codec or pixel format is unsupported by Chromium
        const unsupportedVideoCodec =
          Boolean(info.videoCodec) && !['h264', 'vp8', 'vp9', 'av1'].includes(info.videoCodec!);
        const unsupportedPixFmt = Boolean(info.pixFmt) && info.pixFmt !== 'yuv420p';
        const unsupportedAudioCodec =
          Boolean(info.audioCodec) && !['aac', 'mp3', 'opus', 'vorbis', 'flac', 'pcm_s16le'].includes(info.audioCodec!);

        if (!needsFf && (unsupportedVideoCodec || unsupportedPixFmt || unsupportedAudioCodec)) {
          setUseTranscode(true);
          setForceTranscodeMode(unsupportedVideoCodec || unsupportedPixFmt);
          setStreamKey((k) => k + 1);
          pushToast(`Using FFmpeg for ${currentMedia.ext.toUpperCase()} (${info.videoCodec ?? info.audioCodec ?? 'codec'})`, 'info');
        } else if (needsFf) {
          pushToast(`Playing ${currentMedia.ext.toUpperCase()} via FFmpeg`, 'info');
        }
      });
    }

    setSubtitles((prev) => {
      prev.forEach((t) => URL.revokeObjectURL(t.url));
      return [];
    });
    setActiveSubtitleId(null);

    if (currentMedia?.path && window.openplay) {
      window.openplay.findNearbySubtitles(currentMedia.path).then((found) => {
        if (cancelled || found.length === 0) return;
        const tracks: SubtitleTrack[] = found.map((f, i) => ({
          id: `nearby-${Date.now()}-${i}`,
          label: stripExtension(f.name),
          url: createSubtitleBlobUrl(f.content, f.ext),
        }));
        setSubtitles(tracks);
        setActiveSubtitleId(tracks[0].id);
        setSubtitlesEnabled(true);
        pushToast(`Loaded ${tracks.length} subtitle${tracks.length > 1 ? 's' : ''}`, 'sub');
      });
    }
    return () => {
      cancelled = true;
    };
  }, [currentMedia?.id, currentMedia?.path, currentMedia?.ext, mediaServerPort, pushToast]);

  // Auto-populate natural-sorted sibling folder queue when a single file is opened
  useEffect(() => {
    if (!currentMedia?.path || playlist.length > 1 || !window.openplay?.listSiblingMedia) return;
    let cancelled = false;
    window.openplay.listSiblingMedia(currentMedia.path).then((siblings) => {
      if (cancelled || siblings.length <= 1) return;
      const idx = siblings.findIndex((s) => s.path === currentMedia.path);
      if (idx < 0) return;
      // Preserve exact identity of the currently-playing item so it doesn't reload
      const merged = siblings.map((s, i) => (i === idx ? currentMedia : s));
      setPlaylist(merged);
      setCurrentIndex(idx);
    });
    return () => {
      cancelled = true;
    };
  }, [currentMedia?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  // YouTube-style "Up Next in 5s" autoplay countdown
  useEffect(() => {
    if (upNextCountdown === null) return;
    if (upNextCountdown <= 0) {
      setUpNextCountdown(null);
      if (currentIndex >= 0 && currentIndex < playlist.length - 1) {
        setCurrentIndex(currentIndex + 1);
      }
      return;
    }
    const id = window.setTimeout(() => {
      setUpNextCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [upNextCountdown, currentIndex, playlist.length]);

  const handleOpenFiles = useCallback(async () => {
    if (window.openplay) {
      const items = await window.openplay.openMediaDialog();
      if (items.length > 0) {
        setPlaylist((prev) => {
          const start = prev.length;
          setCurrentIndex(start);
          return [...prev, ...items];
        });
      }
    }
  }, []);

  const handleOpenFolder = useCallback(async () => {
    if (window.openplay) {
      const items = await window.openplay.openFolderDialog();
      if (items.length > 0) {
        setPlaylist(items);
        setCurrentIndex(0);
        pushToast(`Added ${items.length} media files`, 'info');
      }
    }
  }, [pushToast]);

  const handlePlayRecent = useCallback(
    (item: RecentMediaItem) => {
      pendingResumeTimeRef.current =
        item.currentTime > 3 && item.currentTime < item.duration - 5 ? item.currentTime : null;
      const mediaItem: MediaItem = {
        id: `${item.path}-${Date.now()}`,
        name: item.name,
        path: item.path,
        url: item.url,
        ext: item.ext,
        kind: item.kind,
      };
      setPlaylist((prev) => {
        const existingIdx = prev.findIndex((x) => x.path && x.path === item.path);
        if (existingIdx >= 0) {
          setCurrentIndex(existingIdx);
          return prev;
        }
        setCurrentIndex(prev.length);
        return [...prev, mediaItem];
      });
    },
    []
  );

  const handleClearRecent = useCallback(() => {
    setRecentItems([]);
    saveRecentMedia([]);
    pushToast('History cleared', 'info');
  }, [pushToast]);

  const handleLoadSubtitleFile = useCallback(async () => {
    if (!window.openplay) return;
    const sub = await window.openplay.openSubtitleDialog();
    if (!sub) return;
    const track: SubtitleTrack = {
      id: `sub-${Date.now()}`,
      label: stripExtension(sub.name),
      url: createSubtitleBlobUrl(sub.content, sub.ext),
    };
    setSubtitles((prev) => [...prev, track]);
    setActiveSubtitleId(track.id);
    setSubtitlesEnabled(true);
    pushToast(`Subtitle: ${track.label}`, 'sub');
  }, [pushToast]);

  const handleTogglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v || !currentMedia) return;
    if (v.paused) {
      if (eqEnabled || Math.abs(audioBoost - 1) > 0.01) {
        ensureAudioEngine();
      }
      v.play().catch(() => {});
    } else {
      v.pause();
      recordProgress(currentMedia, v.currentTime, v.duration, true);
    }
  }, [currentMedia, eqEnabled, audioBoost, ensureAudioEngine, recordProgress]);

  const handleSeek = useCallback((time: number) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(time)) return;
    const maxDur = duration || v.duration || time;
    const clamped = Math.max(0, Math.min(maxDur, time));
    if (useTranscode && currentMedia?.path && mediaServerPort > 0) {
      shouldPlayOnSourceChangeRef.current = !v.paused;
      setStreamOffset(clamped);
      setStreamKey((k) => k + 1);
      setCurrentTime(clamped);
      return;
    }
    v.currentTime = clamped;
    setCurrentTime(clamped);
  }, [duration, useTranscode, currentMedia?.path, mediaServerPort]);

  const handleSeekRelative = useCallback(
    (delta: number) => {
      const v = videoRef.current;
      if (!v || !currentMedia) return;
      const baseTime = useTranscode ? streamOffset + v.currentTime : v.currentTime;
      const maxDur = duration || v.duration || Infinity;
      const next = Math.max(0, Math.min(maxDur, baseTime + delta));
      if (useTranscode && currentMedia.path && mediaServerPort > 0) {
        shouldPlayOnSourceChangeRef.current = !v.paused;
        setStreamOffset(next);
        setStreamKey((k) => k + 1);
        setCurrentTime(next);
      } else {
        v.currentTime = next;
        setCurrentTime(next);
      }

      const direction = delta < 0 ? 'back' : 'forward';
      const abs = Math.abs(Math.round(delta));
      if (seekAccumRef.current.direction === direction && seekFeedbackTimerRef.current !== null) {
        seekAccumRef.current.seconds += abs;
      } else {
        seekAccumRef.current = { direction, seconds: abs };
      }
      setSeekFeedback({
        id: Date.now() + Math.random(),
        direction,
        seconds: seekAccumRef.current.seconds,
      });
      if (seekFeedbackTimerRef.current !== null) window.clearTimeout(seekFeedbackTimerRef.current);
      seekFeedbackTimerRef.current = window.setTimeout(() => {
        seekFeedbackTimerRef.current = null;
        seekAccumRef.current.seconds = 0;
        setSeekFeedback(null);
      }, 650);
    },
    [currentMedia, useTranscode, streamOffset, duration, mediaServerPort]
  );

  const handleVolumeChange = useCallback(
    (nextVol: number) => {
      const v = videoRef.current;
      const clamped = Math.max(0, Math.min(2, Math.round(nextVol * 100) / 100));
      if (clamped <= 1) {
        setVolume(clamped);
        setAudioBoost(1);
        if (v) {
          v.volume = clamped;
          v.muted = clamped === 0;
        }
        setIsMuted(clamped === 0);
      } else {
        // VLC-style 101%–200% software amplification via Web Audio GainNode
        setVolume(1);
        setAudioBoost(clamped);
        ensureAudioEngine();
        if (v) {
          v.volume = 1;
          v.muted = false;
        }
        setIsMuted(false);
      }
    },
    [ensureAudioEngine]
  );

  const handleToggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const next = !v.muted;
    v.muted = next;
    setIsMuted(next);
    pushToast(next ? 'Muted' : `Volume ${Math.round((v.volume || volume) * 100)}%`, next ? 'mute' : 'volume');
  }, [volume, pushToast]);

  const handleSpeedChange = useCallback(
    (rate: number) => {
      const clamped = Math.max(0.25, Math.min(3, Math.round(rate * 100) / 100));
      setPlaybackRate(clamped);
      pushToast(`Speed ${clamped === 1 ? 'Normal (1×)' : `${clamped}×`}`, 'speed');
    },
    [pushToast]
  );

  const handleToggleFullscreen = useCallback(async () => {
    if (window.openplay) {
      await window.openplay.toggleFullscreen();
      return;
    }
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  }, []);

  const handleTogglePiP = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !currentMedia) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return;
      } else if (document.pictureInPictureEnabled && currentMedia.kind === 'video') {
        await v.requestPictureInPicture();
        return;
      }
    } catch {
      // Fall through to Always-on-Top mini-window mode
    }
    if (window.openplay?.setAlwaysOnTop) {
      const next = !isAlwaysOnTop;
      await window.openplay.setAlwaysOnTop(next);
      setIsAlwaysOnTop(next);
      pushToast(next ? 'Always on Top: On' : 'Always on Top: Off', 'info');
    } else {
      pushToast('Picture-in-Picture unavailable', 'info');
    }
  }, [currentMedia, isAlwaysOnTop, pushToast]);

  const handleSnapshot = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !currentMedia || currentMedia.kind !== 'video' || !v.videoWidth) {
      pushToast('Snapshot unavailable', 'info');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    const sec = Math.floor(useTranscode ? streamOffset + v.currentTime : v.currentTime);
    const hh = String(Math.floor(sec / 3600)).padStart(2, '0');
    const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    const base = stripExtension(currentMedia.name).replace(/[^\w.-]+/g, '_');
    const filename = `OpenPlay_${base}_${hh}-${mm}-${ss}.png`;

    // Crisp 150ms shutter flash feedback
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 150);

    if (window.openplay?.saveScreenshot) {
      const res = await window.openplay.saveScreenshot({ dataUrl, filename });
      if (res.ok) {
        pushToast('Screenshot saved to Pictures/OpenPlay', 'camera');
      } else {
        pushToast(res.error || 'Failed to save screenshot', 'info');
      }
      return;
    }

    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    a.click();
    pushToast('Snapshot saved (PNG)', 'camera');
  }, [currentMedia, useTranscode, streamOffset, pushToast]);

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) setCurrentIndex(currentIndex - 1);
  }, [currentIndex]);

  const handleNext = useCallback(() => {
    if (currentIndex >= 0 && currentIndex < playlist.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }
  }, [currentIndex, playlist.length]);

  const handleRemoveItem = useCallback((index: number) => {
    setPlaylist((prev) => {
      const next = prev.filter((_, i) => i !== index);
      setCurrentIndex((cur) => {
        if (next.length === 0) return -1;
        if (index < cur) return cur - 1;
        if (index === cur) return Math.min(cur, next.length - 1);
        return cur;
      });
      return next;
    });
  }, []);

  const handleSelectSubtitle = useCallback(
    (id: string | null) => {
      if (id === null) {
        setSubtitlesEnabled(false);
        pushToast('Subtitles Off', 'sub');
      } else {
        setActiveSubtitleId(id);
        setSubtitlesEnabled(true);
        const track = subtitles.find((t) => t.id === id);
        pushToast(track ? `Subtitle: ${track.label}` : 'Subtitles On', 'sub');
      }
    },
    [subtitles, pushToast]
  );

  const handleToggleSubtitles = useCallback(() => {
    if (subtitles.length === 0) {
      handleLoadSubtitleFile();
      return;
    }
    const next = !subtitlesEnabled;
    setSubtitlesEnabled(next);
    if (next && !activeSubtitleId) setActiveSubtitleId(subtitles[0].id);
    pushToast(next ? 'Subtitles On' : 'Subtitles Off', 'sub');
  }, [subtitles, subtitlesEnabled, activeSubtitleId, handleLoadSubtitleFile, pushToast]);

  const handleGoHome = useCallback(() => {
    const v = videoRef.current;
    if (v && currentMedia) {
      v.pause();
      const realTime = useTranscode ? streamOffset + v.currentTime : v.currentTime;
      const realDur = useTranscode ? duration : (v.duration || duration);
      recordProgress(currentMedia, realTime, realDur, true);
      // Cleanly unload media element so audio/buffers stop immediately
      v.removeAttribute('src');
      v.load();
    }
    // Terminate any active FFmpeg stream process immediately
    if (mediaServerPort > 0) {
      fetch(`http://127.0.0.1:${mediaServerPort}/api/stop`, { method: 'POST' }).catch(() => {});
    }
    setUseTranscode(false);
    setForceTranscodeMode(false);
    setStreamOffset(0);
    setAudioTracks([]);
    setChapters([]);
    setSubtitles((prev) => {
      prev.forEach((t) => URL.revokeObjectURL(t.url));
      return [];
    });
    setActiveSubtitleId(null);
    setShowClip(false);
    setShowStudio(false);
    setShowPlaylist(false);
    setIsLocked(false);
    setCurrentIndex(-1);
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
  }, [currentMedia, useTranscode, streamOffset, duration, mediaServerPort, recordProgress]);

  const handleSelectAudioTrack = useCallback(
    (index: number) => {
      const v = videoRef.current;
      const resumeAt = v ? (useTranscode ? streamOffset + v.currentTime : v.currentTime) : currentTime;
      shouldPlayOnSourceChangeRef.current = v ? !v.paused : true;
      setActiveAudioTrackIndex(index);
      setUseTranscode(true);
      setStreamOffset(resumeAt);
      setStreamKey((k) => k + 1);
      const track = audioTracks.find((t) => t.index === index);
      pushToast(
        track
          ? `Audio: ${track.language !== 'und' ? track.language.toUpperCase() : track.title}`
          : `Audio Track ${index + 1}`,
        'volume'
      );
    },
    [useTranscode, streamOffset, currentTime, audioTracks, pushToast]
  );

  const handleToggleStudio = useCallback(() => {
    setShowStudio((prev) => {
      const next = !prev;
      if (next) {
        setShowPlaylist(false);
        setShowClip(false);
      }
      return next;
    });
  }, []);

  const handleTogglePlaylist = useCallback(() => {
    setShowPlaylist((prev) => {
      const next = !prev;
      if (next) {
        setShowStudio(false);
        setShowClip(false);
      }
      return next;
    });
  }, []);

  const handleToggleClip = useCallback(() => {
    setShowClip((prev) => {
      const next = !prev;
      if (next) {
        setShowStudio(false);
        setShowPlaylist(false);
        if (duration > 0 && clipEnd <= clipStart) {
          setClipStart(Math.max(0, currentTime));
          setClipEnd(Math.min(duration, currentTime + Math.min(30, duration)));
        }
      }
      return next;
    });
  }, [duration, clipStart, clipEnd, currentTime]);

  // Autoplay when activeSourceUrl changes for a NEW file, but preserve paused state when seeking!
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !currentMedia || !activeSourceUrl) return;
    v.playbackRate = isBoosted2x ? 2.0 : playbackRate;
    v.loop = isLooping && !useTranscode;
    if (shouldPlayOnSourceChangeRef.current) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }

    // 3.5s watchdog: if an FFmpeg-streamed file stalls before loadeddata/canplay,
    // automatically retry once with &forceTranscode=1 so MKV/AVI/TS never hangs on black screen
    if (!useTranscode || forceTranscodeMode) return;
    let ready = false;
    const markReady = () => {
      ready = true;
    };
    v.addEventListener('loadeddata', markReady, { once: true });
    v.addEventListener('canplay', markReady, { once: true });
    const watchdog = window.setTimeout(() => {
      if (!ready && v.readyState < 2 && currentMedia.path && mediaServerPort > 0) {
        window.openplay?.logMediaError(
          `Watchdog timeout (3.5s) on ${currentMedia.name} — retrying with forceTranscode=1`
        );
        setForceTranscodeMode(true);
        setStreamKey((k) => k + 1);
      }
    }, 3500);
    return () => {
      window.clearTimeout(watchdog);
      v.removeEventListener('loadeddata', markReady);
      v.removeEventListener('canplay', markReady);
    };
  }, [activeSourceUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const v = videoRef.current;
    if (v) v.loop = isLooping;
  }, [isLooping]);

  // Keyboard shortcuts (YouTube-style + Studio/Snapshot)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      // Allow Alt+P for Picture-in-Picture / Always-on-Top before blocking modifier combos
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handleTogglePiP();
        return;
      }

      // Never intercept system shortcuts like Cmd+Q (Quit), Cmd+W, Cmd+C, Ctrl+S, etc.
      if (e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShowShortcuts((s) => !s);
        return;
      }
      if (e.key === 'Escape') {
        if (showShortcuts) {
          setShowShortcuts(false);
        } else if (showStudio) {
          setShowStudio(false);
        } else if (showClip) {
          setShowClip(false);
        } else if (showPlaylist) {
          setShowPlaylist(false);
        } else if (isFullscreen) {
          handleToggleFullscreen();
        } else if (currentMedia) {
          handleGoHome();
        }
        return;
      }

      switch (e.key.toLowerCase()) {
        case ' ':
          e.preventDefault();
          handleTogglePlay();
          break;
        case 'j':
          e.preventDefault();
          setAudioDelayMs((prev) => {
            const next = Math.max(-2000, prev - 50);
            ensureAudioEngine();
            pushToast(`Audio delay: ${next > 0 ? `+${next}` : next}ms`, 'volume');
            return next;
          });
          break;
        case 'k':
          e.preventDefault();
          setAudioDelayMs((prev) => {
            const next = Math.min(2000, prev + 50);
            ensureAudioEngine();
            pushToast(`Audio delay: ${next > 0 ? `+${next}` : next}ms`, 'volume');
            return next;
          });
          break;
        case 'l':
          e.preventDefault();
          handleSeekRelative(10);
          break;
        case 'arrowleft':
          e.preventDefault();
          handleSeekRelative(e.shiftKey ? -5 : -10);
          break;
        case 'arrowright':
          e.preventDefault();
          handleSeekRelative(e.shiftKey ? 5 : 10);
          break;
        case 'arrowup':
          e.preventDefault();
          if (e.shiftKey) {
            const currentBright = Math.round(videoAdjustments.brightness * 100);
            const nextBright = Math.round(Math.min(150, Math.max(20, currentBright + 5)));
            const next = nextBright / 100;
            if (nextBright !== currentBright) {
              setVideoAdjustments((prev) => ({ ...prev, brightness: next }));
            }
            triggerSideHud('brightness', next);
          } else {
            const currentVol = Math.round((isMuted ? 0 : volume * audioBoost) * 100);
            const nextVol = Math.round(Math.min(200, Math.max(0, currentVol + 5)));
            const next = nextVol / 100;
            if (nextVol !== currentVol) handleVolumeChange(next);
            triggerSideHud('volume', next);
          }
          break;
        case 'arrowdown':
          e.preventDefault();
          if (e.shiftKey) {
            const currentBright = Math.round(videoAdjustments.brightness * 100);
            const nextBright = Math.round(Math.min(150, Math.max(20, currentBright - 5)));
            const next = nextBright / 100;
            if (nextBright !== currentBright) {
              setVideoAdjustments((prev) => ({ ...prev, brightness: next }));
            }
            triggerSideHud('brightness', next);
          } else {
            const currentVol = Math.round((isMuted ? 0 : volume * audioBoost) * 100);
            const nextVol = Math.round(Math.min(200, Math.max(0, currentVol - 5)));
            const next = nextVol / 100;
            if (nextVol !== currentVol) handleVolumeChange(next);
            triggerSideHud('volume', next);
          }
          break;
        case 'm':
          e.preventDefault();
          handleToggleMute();
          break;
        case 'f':
          e.preventDefault();
          handleToggleFullscreen();
          break;
        case 'v':
          e.preventDefault();
          handleToggleSubtitles();
          break;
        case 'a':
          e.preventDefault();
          setVideoAdjustments((prev) => {
            const idx = ASPECT_RATIO_CYCLE.indexOf(prev.aspectRatio);
            const nextRatio = ASPECT_RATIO_CYCLE[(idx + 1) % ASPECT_RATIO_CYCLE.length];
            const label =
              nextRatio === 'auto' ? 'Default (Auto)' : nextRatio === 'cover' ? 'Fill (Cover)' : nextRatio;
            pushToast(`Aspect Ratio: ${label}`, 'info');
            return { ...prev, aspectRatio: nextRatio };
          });
          break;
        case 'c':
          e.preventDefault();
          setVideoAdjustments((prev) => {
            const idx = ZOOM_CYCLE.indexOf(prev.zoom);
            const nextZoom = ZOOM_CYCLE[(idx + 1) % ZOOM_CYCLE.length];
            pushToast(`Crop / Zoom: ${Math.round(nextZoom * 100)}%`, 'info');
            return { ...prev, zoom: nextZoom };
          });
          break;
        case '[':
          e.preventDefault();
          if (currentMedia) {
            if (abLoop.a !== null && abLoop.b !== null) {
              setAbLoop({ a: null, b: null });
              pushToast('A-B Loop Cleared', 'loop');
            } else {
              const pt = currentTime;
              setAbLoop({ a: pt, b: null });
              pushToast(`Loop A: ${formatTime(pt)}`, 'loop');
            }
          }
          break;
        case ']':
          e.preventDefault();
          if (currentMedia && abLoop.a !== null) {
            if (currentTime > abLoop.a + 0.5) {
              setAbLoop({ a: abLoop.a, b: currentTime });
              pushToast(`Loop B: ${formatTime(currentTime)}`, 'loop');
            } else {
              pushToast('Point B must be > Point A + 0.5s', 'info');
            }
          }
          break;
        case '\\':
          e.preventDefault();
          setAbLoop({ a: null, b: null });
          pushToast('A-B Loop Cleared', 'loop');
          break;
        case 'b':
          e.preventDefault();
          if (currentMedia && mediaBookmarkKey) {
            const bmTime = currentTime;
            setBookmarksMap((prev) => {
              const list = prev[mediaBookmarkKey] ?? [];
              const nextItem: SceneBookmark = {
                id: `bm-${Date.now()}`,
                time: bmTime,
                label: `Bookmark ${list.length + 1}`,
                createdAt: Date.now(),
              };
              const updatedList = [...list, nextItem].sort((a, b) => a.time - b.time);
              const nextMap = { ...prev, [mediaBookmarkKey]: updatedList };
              saveAllBookmarks(nextMap);
              return nextMap;
            });
            pushToast(`Bookmarked at ${formatTime(bmTime)}`, 'info');
          }
          break;
        case 'i':
          e.preventDefault();
          if (currentMedia) {
            setShowMediaInfo((s) => !s);
          }
          break;
        case 's':
          e.preventDefault();
          handleSnapshot();
          break;
        case 'e':
          e.preventDefault();
          handleToggleStudio();
          break;
        case 'x':
          e.preventDefault();
          handleToggleClip();
          break;
        case 'r':
          e.preventDefault();
          setVideoAdjustments((prev) => {
            const nextRot = (prev.rotation + 90) % 360;
            pushToast(`Rotated ${nextRot}°`, 'info');
            return { ...prev, rotation: nextRot };
          });
          break;
        case 'g':
          e.preventDefault();
          setSubtitleDelay((prev) => {
            const next = Math.round((prev - 0.05) * 1000) / 1000;
            const ms = Math.round(next * 1000);
            pushToast(`Subtitle delay: ${ms > 0 ? `+${ms}` : ms}ms`, 'sub');
            return next;
          });
          break;
        case 'h':
          e.preventDefault();
          setSubtitleDelay((prev) => {
            const next = Math.round((prev + 0.05) * 1000) / 1000;
            const ms = Math.round(next * 1000);
            pushToast(`Subtitle delay: ${ms > 0 ? `+${ms}` : ms}ms`, 'sub');
            return next;
          });
          break;
        case '.':
          e.preventDefault();
          {
            const v = videoRef.current;
            if (v && currentMedia) {
              if (!v.paused) v.pause();
              const step = 1 / (mediaFps || 30);
              const next = Math.min(duration || v.duration || Infinity, (useTranscode ? streamOffset + v.currentTime : v.currentTime) + step);
              handleSeek(next);
              pushToast('Frame +1', 'info');
            }
          }
          break;
        case ',':
          e.preventDefault();
          {
            const v = videoRef.current;
            if (v && currentMedia) {
              if (!v.paused) v.pause();
              const step = 1 / (mediaFps || 30);
              const next = Math.max(0, (useTranscode ? streamOffset + v.currentTime : v.currentTime) - step);
              handleSeek(next);
              pushToast('Frame −1', 'info');
            }
          }
          break;
        case 'n':
          e.preventDefault();
          handleNext();
          break;
        case 'p':
          e.preventDefault();
          handlePrev();
          break;
        case 'q':
          e.preventDefault();
          handleTogglePlaylist();
          break;
        case '>':
          e.preventDefault();
          handleSpeedChange(playbackRate + 0.25);
          break;
        case '<':
          e.preventDefault();
          handleSpeedChange(playbackRate - 0.25);
          break;
        case '=':
          e.preventDefault();
          handleSpeedChange(1);
          break;
        default:
          if (/^[0-9]$/.test(e.key) && duration > 0) {
            e.preventDefault();
            handleSeek((parseInt(e.key, 10) / 10) * duration);
          }
          break;
      }
      revealControls();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showShortcuts,
    showStudio,
    showClip,
    showPlaylist,
    currentMedia,
    handleGoHome,
    isFullscreen,
    isMuted,
    audioBoost,
    handleToggleFullscreen,
    handleTogglePlay,
    handleSeekRelative,
    handleVolumeChange,
    handleToggleMute,
    handleToggleSubtitles,
    handleSnapshot,
    handleToggleStudio,
    handleToggleClip,
    handleTogglePlaylist,
    handleNext,
    handlePrev,
    handleSpeedChange,
    handleSeek,
    volume,
    videoAdjustments.brightness,
    abLoop,
    currentTime,
    mediaBookmarkKey,
    mediaFps,
    useTranscode,
    streamOffset,
    playbackRate,
    duration,
    ensureAudioEngine,
    triggerSideHud,
    revealControls,
  ]);

  // Native macOS Top Menu Bar (VLC-style) actions
  useEffect(() => {
    const off = window.openplay?.onMenuAction?.((action: string) => {
      switch (action) {
        case 'file:open-media':
          void handleOpenFiles();
          break;
        case 'file:open-folder':
          void handleOpenFolder();
          break;
        case 'file:open-url':
          setShowUrlModal(true);
          break;
        case 'file:save-playlist': {
          const paths = playlist.map((item) => item.path).filter(Boolean);
          if (paths.length === 0) {
            pushToast('Playlist is empty', 'info');
          } else {
            window.openplay?.savePlaylist(paths).then((res) => {
              if (res?.ok) pushToast('Playlist saved (.m3u8)', 'info');
            });
          }
          break;
        }
        case 'view:playlist':
          handleTogglePlaylist();
          break;
        case 'view:studio':
          handleToggleStudio();
          break;
        case 'view:clip':
          handleToggleClip();
          break;
        case 'view:media-info':
          if (currentMedia) setShowMediaInfo((s) => !s);
          break;
        case 'view:pip':
          void handleTogglePiP();
          break;
        case 'playback:toggle-play':
          handleTogglePlay();
          break;
        case 'playback:stop':
          handleGoHome();
          break;
        case 'playback:prev':
          handlePrev();
          break;
        case 'playback:next':
          handleNext();
          break;
        case 'playback:seek-forward':
          handleSeekRelative(10);
          break;
        case 'playback:seek-backward':
          handleSeekRelative(-10);
          break;
        case 'playback:speed-reset':
          handleSpeedChange(1);
          break;
        case 'playback:toggle-loop':
          setIsLooping((l) => {
            pushToast(!l ? 'Loop On' : 'Loop Off', 'loop');
            return !l;
          });
          break;
        case 'audio:vol-up': {
          const total = Math.min(2, Math.round((volume * audioBoost + 0.1) * 100) / 100);
          handleVolumeChange(total);
          triggerSideHud('volume', Math.round(total * 100));
          break;
        }
        case 'audio:vol-down': {
          const total = Math.max(0, Math.round((volume * audioBoost - 0.1) * 100) / 100);
          handleVolumeChange(total);
          triggerSideHud('volume', Math.round(total * 100));
          break;
        }
        case 'audio:mute':
          handleToggleMute();
          break;
        case 'audio:delay-up':
          setAudioDelayMs((prev) => {
            const next = Math.min(2000, prev + 50);
            pushToast(`Audio delay: ${next > 0 ? `+${next}` : next}ms`, 'info');
            return next;
          });
          break;
        case 'audio:delay-down':
          setAudioDelayMs((prev) => {
            const next = Math.max(-2000, prev - 50);
            pushToast(`Audio delay: ${next > 0 ? `+${next}` : next}ms`, 'info');
            return next;
          });
          break;
        case 'audio:delay-reset':
          setAudioDelayMs(0);
          pushToast('Audio delay: 0ms', 'info');
          break;
        case 'video:aspect':
          setVideoAdjustments((prev) => {
            const idx = ASPECT_RATIO_CYCLE.indexOf(prev.aspectRatio);
            const nextRatio = ASPECT_RATIO_CYCLE[(idx + 1) % ASPECT_RATIO_CYCLE.length];
            const label =
              nextRatio === 'auto' ? 'Default (Auto)' : nextRatio === 'cover' ? 'Fill (Cover)' : nextRatio;
            pushToast(`Aspect Ratio: ${label}`, 'info');
            return { ...prev, aspectRatio: nextRatio, aspect: nextRatio === 'cover' ? 'cover' : 'contain' };
          });
          break;
        case 'video:zoom':
          setVideoAdjustments((prev) => {
            const idx = ZOOM_CYCLE.findIndex((z) => Math.abs(z - prev.zoom) < 0.01);
            const nextZoom = ZOOM_CYCLE[(idx + 1) % ZOOM_CYCLE.length];
            pushToast(`Crop / Zoom: ${Math.round(nextZoom * 100)}%`, 'info');
            return { ...prev, zoom: nextZoom };
          });
          break;
        case 'video:rotate':
          setVideoAdjustments((prev) => {
            const nextRot = (prev.rotation + 90) % 360;
            pushToast(`Rotation: ${nextRot}°`, 'info');
            return { ...prev, rotation: nextRot };
          });
          break;
        case 'video:mirror':
          setVideoAdjustments((prev) => {
            const next = !prev.mirror;
            pushToast(next ? 'Mirror Flip: On' : 'Mirror Flip: Off', 'info');
            return { ...prev, mirror: next };
          });
          break;
        case 'video:screenshot':
          handleSnapshot();
          break;
        case 'sub:toggle':
          handleToggleSubtitles();
          break;
        case 'sub:load':
          void handleLoadSubtitleFile();
          break;
        case 'sub:search-online':
          handleSearchOnlineSubtitles();
          break;
        case 'sub:auto-generate':
          void handleGenerateAutoSubtitles();
          break;
        case 'sub:delay-up':
          setSubtitleDelay((prev) => {
            const next = Math.round((prev + 0.05) * 1000) / 1000;
            const ms = Math.round(next * 1000);
            pushToast(`Subtitle delay: ${ms > 0 ? `+${ms}` : ms}ms`, 'sub');
            return next;
          });
          break;
        case 'sub:delay-down':
          setSubtitleDelay((prev) => {
            const next = Math.round((prev - 0.05) * 1000) / 1000;
            const ms = Math.round(next * 1000);
            pushToast(`Subtitle delay: ${ms > 0 ? `+${ms}` : ms}ms`, 'sub');
            return next;
          });
          break;
        case 'sub:delay-reset':
          setSubtitleDelay(0);
          pushToast('Subtitle delay: 0ms', 'sub');
          break;
        case 'help:shortcuts':
          setShowShortcuts(true);
          break;
        default:
          break;
      }
    });
    return () => off?.();
  }, [
    playlist,
    currentMedia,
    volume,
    audioBoost,
    handleOpenFiles,
    handleOpenFolder,
    handleTogglePlaylist,
    handleToggleStudio,
    handleToggleClip,
    handleTogglePiP,
    handleTogglePlay,
    handleGoHome,
    handlePrev,
    handleNext,
    handleSeekRelative,
    handleSpeedChange,
    handleVolumeChange,
    handleToggleMute,
    handleSnapshot,
    handleToggleSubtitles,
    handleLoadSubtitleFile,
    triggerSideHud,
    pushToast,
  ]);

  const handleOpenNetworkUrl = useCallback(() => {
    const raw = streamUrlInput.trim();
    if (!raw) return;
    if (!/^https?:\/\//i.test(raw)) {
      pushToast('Enter a valid http:// or https:// stream URL', 'info');
      return;
    }
    let displayName = raw;
    try {
      const parsed = new URL(raw);
      const last = parsed.pathname.split('/').filter(Boolean).pop();
      displayName = last || parsed.hostname;
    } catch {
      // keep raw
    }
    const ext = getExtension(displayName) || 'stream';
    const item: MediaItem = {
      id: `url-${Date.now()}`,
      name: displayName,
      path: '',
      url: raw,
      ext,
      kind: isAudioExtension(ext) ? 'audio' : 'video',
    };
    setPlaylist([item]);
    setCurrentIndex(0);
    setShowUrlModal(false);
    setStreamUrlInput('');
    pushToast(`Opening stream: ${displayName}`, 'info');
  }, [streamUrlInput, pushToast]);

  const handleSearchOnlineSubtitles = useCallback(() => {
    const rawTitle = currentMedia?.name ?? '';
    const cleaned = stripExtension(rawTitle)
      .replace(/[@._-]+/g, ' ')
      .replace(/\b(2160p|1080p|720p|480p|bluray|webrip|web-dl|x264|x265|hevc|aac|dts|hdr|10bit|esub)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const query = encodeURIComponent(cleaned || rawTitle || 'movie');
    const url = `https://www.opensubtitles.org/en/search2/sublanguageid-all/moviename-${query}`;
    window.openplay?.openExternal(url);
    pushToast('Opening OpenSubtitles in browser', 'sub');
  }, [currentMedia, pushToast]);

  useEffect(() => {
    const off = window.openplay?.onAutoSubtitleProgress?.((progress) => {
      if (progress?.message) {
        setAutoSubStatus(progress.message);
      }
    });
    return () => {
      off?.();
    };
  }, []);

  const handleGenerateAutoSubtitles = useCallback(async (language = 'auto') => {
    if (!currentMedia?.path) {
      pushToast('Open a local media file first', 'info');
      return;
    }
    if (isGeneratingSubs) return;
    setIsGeneratingSubs(true);
    setAutoSubStatus('Starting tinyasr AI…');
    pushToast('Running built-in tinyasr offline AI…', 'sub');
    try {
      const res = await window.openplay?.generateAutoSubtitles({
        mediaPath: currentMedia.path,
        language,
      });
      if (res?.ok && res.content) {
        const langLabel = res.language ? res.language.toUpperCase() : 'AI';
        const track: SubtitleTrack = {
          id: `tinyasr-${Date.now()}`,
          label: `${res.name ?? 'Auto Subtitles'} (${langLabel})`,
          url: createSubtitleBlobUrl(res.content, res.ext ?? 'srt'),
        };
        setSubtitles((prev) => [...prev, track]);
        setActiveSubtitleId(track.id);
        setSubtitlesEnabled(true);
        pushToast(`Auto-subtitles ready (${langLabel})!`, 'sub');
      } else {
        pushToast(res?.error || 'Auto-subtitle generation failed', 'info');
      }
    } catch {
      pushToast('Auto-subtitle generation failed', 'info');
    } finally {
      setIsGeneratingSubs(false);
      setAutoSubStatus('');
    }
  }, [currentMedia, isGeneratingSubs, pushToast]);

  // Restore remembered per-video settings when switching files
  useEffect(() => {
    if (!currentMedia?.path) return;
    const saved = loadPerVideoSettings(currentMedia.path);
    if (!saved) return;
    if (saved.aspectRatio || saved.zoom) {
      setVideoAdjustments((prev) => ({
        ...prev,
        ...(saved.aspectRatio ? { aspectRatio: saved.aspectRatio, aspect: saved.aspectRatio === 'cover' ? 'cover' : 'contain' } : {}),
        ...(saved.zoom ? { zoom: saved.zoom } : {}),
      }));
    }
    if (typeof saved.subtitleDelay === 'number') setSubtitleDelay(saved.subtitleDelay);
    if (typeof saved.audioDelayMs === 'number') setAudioDelayMs(saved.audioDelayMs);
    if (typeof saved.activeAudioTrackIndex === 'number') setActiveAudioTrackIndex(saved.activeAudioTrackIndex);
  }, [currentMedia?.path]);

  // Save per-video settings automatically on changes
  useEffect(() => {
    if (!currentMedia?.path) return;
    savePerVideoSettings(currentMedia.path, {
      aspectRatio: videoAdjustments.aspectRatio,
      zoom: videoAdjustments.zoom,
      subtitleDelay,
      audioDelayMs,
      activeAudioTrackIndex,
    });
  }, [
    currentMedia?.path,
    videoAdjustments.aspectRatio,
    videoAdjustments.zoom,
    subtitleDelay,
    audioDelayMs,
    activeAudioTrackIndex,
  ]);

  // Drag & drop files (media + subtitles)
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    const newMedia: MediaItem[] = [];
    for (const file of files) {
      const ext = getExtension(file.name);
      if (['m3u', 'm3u8', 'xspf'].includes(ext)) {
        const filePath = window.openplay?.getPathForFile(file) ?? '';
        if (filePath && window.openplay?.parsePlaylist) {
          const parsed = await window.openplay.parsePlaylist(filePath);
          if (parsed.length > 0) {
            setPlaylist(parsed);
            setCurrentIndex(0);
            pushToast(`Loaded playlist (${parsed.length} items)`, 'info');
          }
        }
      } else if (isSubtitleExtension(ext)) {
        const text = await file.text();
        const track: SubtitleTrack = {
          id: `drop-sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label: stripExtension(file.name),
          url: createSubtitleBlobUrl(text, ext),
        };
        setSubtitles((prev) => [...prev, track]);
        setActiveSubtitleId(track.id);
        setSubtitlesEnabled(true);
        pushToast(`Subtitle: ${track.label}`, 'sub');
      } else if (isMediaExtension(ext) || file.type.startsWith('video/') || file.type.startsWith('audio/')) {
        const filePath = window.openplay?.getPathForFile(file) ?? '';
        const url = filePath ? pathToFileUrl(filePath) : URL.createObjectURL(file);
        newMedia.push({
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          path: filePath,
          url,
          ext: ext || 'media',
          kind: isAudioExtension(ext) || file.type.startsWith('audio/') ? 'audio' : 'video',
        });
      }
    }

    if (newMedia.length > 0) {
      setPlaylist((prev) => {
        const start = prev.length;
        setCurrentIndex(start);
        return [...prev, ...newMedia];
      });
      pushToast(`Added ${newMedia.length} file${newMedia.length > 1 ? 's' : ''}`, 'info');
    }
  };

  return (
    <div
      className={`app-shell ${!showControls && isPlaying && currentMedia && !showStudio && !showClip ? 'cursor-hidden' : ''} ${isFullscreen ? 'is-fullscreen' : ''}`}
      onMouseMove={revealControls}
      onMouseDown={() => {
        if (contextMenu) setContextMenu(null);
        revealControls();
      }}
      onWheel={revealControls}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Slim YouTube-style top toolbar (logo left, title center, icon-only tools right) */}
      <header className={`yt-topbar ${!isLocked && (showControls || !currentMedia || showStudio || showClip || showPlaylist) ? 'is-visible' : ''}`}>
        <div className="yt-topbar-left">
          <button
            className="yt-home-btn"
            onClick={handleGoHome}
            title="Home / Continue Watching"
            aria-label="Go to Home"
          >
            <OpenPlayLogo size={26} showWordmark />
          </button>
        </div>

        <div className="yt-topbar-center">
          {currentMedia && (
            <>
              <span className="top-title" title={currentMedia.name}>{currentMedia.name}</span>
              <button
                className={`hw-sw-badge ${useTranscode ? 'is-sw' : 'is-hw'}`}
                onClick={() => {
                  if (!currentMedia.path || mediaServerPort <= 0) return;
                  const v = videoRef.current;
                  const resumeAt = v ? (useTranscode ? streamOffset + v.currentTime : v.currentTime) : currentTime;
                  const nextSw = !useTranscode;
                  setUseTranscode(nextSw);
                  setForceTranscodeMode(nextSw);
                  setStreamOffset(resumeAt);
                  setStreamKey((k) => k + 1);
                  pushToast(nextSw ? 'Decoder: SW (FFmpeg)' : 'Decoder: HW (Native)', 'info');
                }}
                title="Click to switch HW (Native) / SW (FFmpeg) decoder"
              >
                {useTranscode ? 'SW' : 'HW'}
              </button>
              {sleepRemainingSec !== null && (
                <span className="sleep-badge" title="Sleep timer active">
                  <Moon size={11} />
                  Sleep in {formatTime(sleepRemainingSec)}
                </span>
              )}
            </>
          )}
        </div>

        <div className="yt-topbar-right">
          {currentMedia && (
            <button
              className={`yt-icon-btn ${isLocked ? 'is-active' : ''}`}
              onClick={() => {
                setIsLocked(true);
                pushToast('Screen locked', 'info');
              }}
              title="Lock Controls (MX mode)"
              aria-label="Lock screen controls"
            >
              <Lock size={16} />
            </button>
          )}
          <button className="yt-icon-btn" onClick={handleOpenFiles} title="Open Media" aria-label="Open Media">
            <Upload size={17} />
          </button>
          <button className="yt-icon-btn" onClick={handleOpenFolder} title="Open Folder" aria-label="Open Folder">
            <FolderOpen size={17} />
          </button>
          <span className="yt-topbar-sep" />
          <button
            className={`yt-icon-btn ${showClip ? 'is-active' : ''}`}
            onClick={handleToggleClip}
            title="Clip Cutter (X)"
            aria-label="Clip Cutter"
          >
            <Scissors size={17} />
          </button>
          <button
            className={`yt-icon-btn ${showStudio ? 'is-active' : ''}`}
            onClick={handleToggleStudio}
            title="Studio EQ & Video (E)"
            aria-label="Studio"
          >
            <Sliders size={17} />
          </button>
          <button
            className={`yt-icon-btn ${showPlaylist ? 'is-active' : ''}`}
            onClick={handleTogglePlaylist}
            title="Playlist (Q)"
            aria-label="Playlist"
          >
            <ListMusic size={17} />
          </button>
          <button
            className="yt-icon-btn"
            onClick={() => setShowShortcuts(true)}
            title="Shortcuts & Gestures (?)"
            aria-label="Shortcuts"
          >
            <Keyboard size={17} />
          </button>
          {currentMedia && (
            <>
              <span className="yt-topbar-sep" />
              <button
                className="yt-icon-btn"
                onClick={handleGoHome}
                title="Close playback & return to Home"
                aria-label="Close playback"
              >
                <X size={18} />
              </button>
            </>
          )}
        </div>
      </header>

      <div className="main-area">
        <div className="stage-container">
          <AmbientLightingOverlay
            videoRef={videoRef}
            enabled={ambientMode && Boolean(currentMedia)}
            isPlaying={isPlaying}
            isVideo={currentMedia?.kind === 'video'}
            isFullscreen={isFullscreen}
          />
          <VideoStage
            videoRef={videoRef}
            currentMedia={currentMedia}
            sourceUrl={activeSourceUrl}
            activeSubtitle={activeSubtitle}
            subtitlesEnabled={subtitlesEnabled}
            subtitleStyle={subtitleStyle}
            subtitleDelay={subtitleDelay}
            videoAdjustments={videoAdjustments}
            isPlaying={isPlaying}
            isLocked={isLocked}
            playbackRate={playbackRate}
            isBoosted2x={isBoosted2x}
            volume={volume * audioBoost}
            isMuted={isMuted}
            naturalScroll={naturalScroll}
            verticalHud={verticalHud}
            onShowSideHud={triggerSideHud}
            onAdjustVolume={handleVolumeChange}
            onAdjustBrightness={(nextB) =>
              setVideoAdjustments((prev) => ({ ...prev, brightness: nextB }))
            }
            onBoostStart={() => setIsBoosted2x(true)}
            onBoostEnd={() => setIsBoosted2x(false)}
            onContextMenuAction={(x, y) => {
              const clampedX = Math.min(window.innerWidth - 220, Math.max(8, x));
              const clampedY = Math.min(window.innerHeight - 310, Math.max(8, y));
              setContextMenu({ x: clampedX, y: clampedY });
            }}
            onTogglePlay={handleTogglePlay}
            onSeekRelative={handleSeekRelative}
            onToggleFullscreen={handleToggleFullscreen}
            onTimeUpdate={() => {
              const v = videoRef.current;
              if (!v || !currentMedia) return;
              const realTime = useTranscode ? streamOffset + v.currentTime : v.currentTime;
              const realDur = useTranscode ? duration : (v.duration || duration);
              // Enforce A–B loop
              if (abLoop.a !== null && abLoop.b !== null && abLoop.b > abLoop.a && realTime >= abLoop.b) {
                handleSeek(abLoop.a);
                return;
              }
              setCurrentTime(realTime);
              if (v.buffered.length > 0) {
                setBuffered(
                  useTranscode
                    ? streamOffset + v.buffered.end(v.buffered.length - 1)
                    : v.buffered.end(v.buffered.length - 1)
                );
              }
              recordProgress(currentMedia, realTime, realDur);
            }}
            onLoadedMetadata={() => {
              const v = videoRef.current;
              if (!v || !currentMedia) return;
              if (!useTranscode && Number.isFinite(v.duration) && v.duration > 0) {
                setDuration(v.duration);
                setClipStart(0);
                setClipEnd(Math.min(v.duration, 30));
              }
              v.volume = volume;
              v.muted = isMuted;
              const targetDur = useTranscode ? duration : (v.duration || 0);
              if (pendingResumeTimeRef.current !== null && (targetDur === 0 || pendingResumeTimeRef.current < targetDur)) {
                const resumeAt = pendingResumeTimeRef.current;
                pendingResumeTimeRef.current = null;
                handleSeek(resumeAt);
                pushToast(`Resumed at ${formatTime(resumeAt)}`, 'info');
              }
            }}
            onEnded={() => {
              if (currentMedia) {
                recordProgress(currentMedia, 0, duration, true);
              }
              if (sleepTimerMode === 'end') {
                setSleepTimerMode(null);
                pushToast('Sleep timer ended — paused', 'info');
                return;
              }
              if (isLooping) {
                handleSeek(0);
              } else if (currentIndex < playlist.length - 1) {
                setUpNextCountdown(5);
              } else {
                handleGoHome();
              }
            }}
            onPlayStateChange={setIsPlaying}
            onVolumeChange={() => {
              const v = videoRef.current;
              if (!v) return;
              setVolume(v.volume);
              setIsMuted(v.muted);
            }}
            onError={(msg) => {
              const vErr = videoRef.current?.error;
              window.openplay?.logMediaError(
                `${currentMedia?.name ?? 'unknown'} | code=${vErr?.code ?? 'n/a'} | msg=${vErr?.message || msg}`
              );
              // Automatically fall back to FFmpeg universal engine with &forceTranscode=1
              if (currentMedia?.path && mediaServerPort > 0 && !forceTranscodeMode) {
                setUseTranscode(true);
                setForceTranscodeMode(true);
                setStreamKey((k) => k + 1);
                window.openplay?.probeMedia(currentMedia.path).then((info) => {
                  if (info.duration > 0) setDuration(info.duration);
                });
                pushToast('Switched to FFmpeg compatibility mode', 'info');
                return;
              }
              pushToast(msg, 'info');
            }}
            seekFeedback={seekFeedback}
          />

          {!currentMedia && (
            <EmptyState
              isDragging={isDragging}
              recentItems={recentItems}
              playlist={playlist}
              appearance={appearance}
              mediaServerPort={mediaServerPort}
              favorites={favorites}
              onToggleFavorite={(key) => {
                setFavorites((prev) => {
                  const next = prev.includes(key)
                    ? prev.filter((x) => x !== key)
                    : [...prev, key];
                  saveFavorites(next);
                  return next;
                });
              }}
              onOpenFiles={handleOpenFiles}
              onOpenFolder={handleOpenFolder}
              onPlayRecent={handlePlayRecent}
              onPlayPlaylistIndex={(idx) => setCurrentIndex(idx)}
              onPlaySystemMedia={(items, idx) => {
                setPlaylist(items);
                setCurrentIndex(idx);
              }}
              onClearRecent={handleClearRecent}
              onOpenCustomise={() => {
                setStudioInitialTab('subs');
                setShowPlaylist(false);
                setShowClip(false);
                setShowStudio(true);
              }}
              onOpenNetworkStream={() => setShowUrlModal(true)}
            />
          )}

          <ToastOverlay toast={toast} />

          {/* Live Media & Codec Inspector Overlay (I Key — Stats for Nerds) */}
          {showMediaInfo && currentMedia && (
            <div className="media-info-hud" role="status">
              <div className="media-info-title">
                <span>Media Info</span>
                <button
                  className="icon-btn"
                  style={{ width: 20, height: 20 }}
                  onClick={() => setShowMediaInfo(false)}
                  aria-label="Close Media Info"
                >
                  <X size={13} />
                </button>
              </div>
              <div className="media-info-row">
                <span>File</span>
                <span title={currentMedia.name}>{currentMedia.name}</span>
              </div>
              <div className="media-info-row">
                <span>Container</span>
                <span>{currentMedia.ext.toUpperCase()}</span>
              </div>
              <div className="media-info-row">
                <span>Resolution</span>
                <span>
                  {mediaProbe?.width && mediaProbe?.height
                    ? `${mediaProbe.width} × ${mediaProbe.height}`
                    : '—'}
                </span>
              </div>
              <div className="media-info-row">
                <span>Video</span>
                <span>
                  {mediaProbe?.videoCodec?.toUpperCase() ?? '—'}
                  {mediaProbe?.fps ? ` · ${mediaProbe.fps} fps` : ''}
                  {mediaProbe?.isHdr ? ' · HDR→SDR' : ' · SDR'}
                </span>
              </div>
              <div className="media-info-row">
                <span>Pixel Fmt</span>
                <span>{mediaProbe?.pixFmt ?? '—'}</span>
              </div>
              <div className="media-info-row">
                <span>Audio</span>
                <span>{mediaProbe?.audioCodec?.toUpperCase() ?? '—'}</span>
              </div>
              <div className="media-info-row">
                <span>Mode</span>
                <span>
                  {!useTranscode
                    ? 'Native Direct'
                    : forceTranscodeMode || !mediaProbe?.canCopyVideo
                      ? 'Hardware Transcode'
                      : 'Stream-Copy (FFmpeg)'}
                </span>
              </div>
              <div className="media-info-row">
                <span>Speed / Sync</span>
                <span>
                  {playbackRate}× · A {audioDelayMs > 0 ? `+${audioDelayMs}` : audioDelayMs}ms · S{' '}
                  {Math.round(subtitleDelay * 1000) > 0
                    ? `+${Math.round(subtitleDelay * 1000)}`
                    : Math.round(subtitleDelay * 1000)}ms
                </span>
              </div>
            </div>
          )}

      {shutterFlash && <div className="shutter-flash" aria-hidden="true" />}

      {currentMedia && !isLocked && currentMedia.kind === 'video' && showControls && (
        <button
          className="skip-intro-pill"
          onClick={() => {
            handleSeekRelative(85);
            pushToast('Skipped Intro (+85s)', 'info');
          }}
          title="Skip Intro / Outro (+85s)"
        >
          Skip Intro +85s
        </button>
      )}

      {/* YouTube-style Up Next 5s End-Screen Countdown */}
      {upNextCountdown !== null && currentIndex >= 0 && currentIndex < playlist.length - 1 && (
        <div
          className="upnext-card"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="upnext-head">Up Next in {upNextCountdown}s</div>
          <div className="upnext-body">
            {mediaServerPort > 0 && playlist[currentIndex + 1]?.path && (
              <img
                className="upnext-thumb"
                src={`http://127.0.0.1:${mediaServerPort}/api/thumbnail?path=${encodeURIComponent(
                  playlist[currentIndex + 1].path
                )}&t=5`}
                alt=""
              />
            )}
            <div className="upnext-title" title={playlist[currentIndex + 1]?.name}>
              {playlist[currentIndex + 1]?.name}
            </div>
          </div>
          <div className="upnext-actions">
            <button
              className="btn-primary"
              style={{ height: 30, padding: '0 14px', fontSize: 12 }}
              onClick={() => {
                setUpNextCountdown(null);
                setCurrentIndex(currentIndex + 1);
              }}
            >
              Play Now
            </button>
            <button
              className="btn-secondary"
              style={{ height: 30, padding: '0 14px', fontSize: 12 }}
              onClick={() => setUpNextCountdown(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

          {currentMedia && isLocked && (
            <button
              className="mx-unlock-pill"
              onClick={() => {
                setIsLocked(false);
                pushToast('Screen unlocked', 'info');
              }}
              aria-label="Unlock controls"
            >
              <Unlock size={15} />
              <span>Unlock</span>
            </button>
          )}

          {currentMedia && !isLocked && (
            <ControlsBar
              visible={showControls || showStudio}
              hasMedia={Boolean(currentMedia)}
              isVideo={currentMedia.kind === 'video'}
              isPlaying={isPlaying}
              currentTime={currentTime}
              duration={duration}
              buffered={buffered}
              volume={volume}
              isMuted={isMuted}
              audioBoost={audioBoost}
              naturalScroll={naturalScroll}
              playbackRate={playbackRate}
              isLooping={isLooping}
              isFullscreen={isFullscreen}
              showPlaylist={showPlaylist}
              showStudio={showStudio}
              hasPrev={currentIndex > 0}
              hasNext={currentIndex >= 0 && currentIndex < playlist.length - 1}
              prevTitle={currentIndex > 0 ? playlist[currentIndex - 1]?.name : undefined}
              nextTitle={currentIndex >= 0 && currentIndex < playlist.length - 1 ? playlist[currentIndex + 1]?.name : undefined}
              subtitles={subtitles}
              activeSubtitleId={activeSubtitleId}
              subtitlesEnabled={subtitlesEnabled}
              audioTracks={audioTracks}
              activeAudioTrackIndex={activeAudioTrackIndex}
              onSelectAudioTrack={handleSelectAudioTrack}
              chapters={chapters}
              bookmarks={currentBookmarks}
              abLoop={abLoop}
              thumbDataUrl={thumbDataUrl}
              onRequestThumb={requestThumbnail}
              onClearThumb={clearThumbnail}
              onTogglePlay={handleTogglePlay}
              onPrev={handlePrev}
              onNext={handleNext}
              onSeek={handleSeek}
              onSeekRelative={handleSeekRelative}
              onVolumeChange={handleVolumeChange}
              onToggleMute={handleToggleMute}
              onSpeedChange={handleSpeedChange}
              onToggleLoop={() => {
                setIsLooping((l) => {
                  pushToast(!l ? 'Loop On' : 'Loop Off', 'loop');
                  return !l;
                });
              }}
              onTogglePiP={handleTogglePiP}
              onSnapshot={handleSnapshot}
              onToggleStudio={handleToggleStudio}
              onTogglePlaylist={handleTogglePlaylist}
              onToggleFullscreen={handleToggleFullscreen}
              onSelectSubtitle={handleSelectSubtitle}
              onPointerEnter={() => setIsHoveringControls(true)}
              onPointerLeave={() => setIsHoveringControls(false)}
              onLoadSubtitleFile={handleLoadSubtitleFile}
            />
          )}
        </div>

        <StudioPanel
          open={showStudio}
          onClose={() => setShowStudio(false)}
          eqEnabled={eqEnabled}
          eqPresetId={eqPresetId}
          eqGains={eqGains}
          audioBoost={audioBoost}
          onToggleEq={(enabled) => {
            setEqEnabled(enabled);
            ensureAudioEngine();
            pushToast(enabled ? 'Equalizer On' : 'Equalizer Off', 'eq');
          }}
          onSelectEqPreset={(presetId) => {
            const preset = EQ_PRESETS.find((p) => p.id === presetId);
            if (!preset) return;
            setEqPresetId(preset.id);
            setEqGains([...preset.gains]);
            ensureAudioEngine();
            pushToast(`EQ: ${preset.name}`, 'eq');
          }}
          onChangeEqBand={(idx, gain) => {
            setEqEnabled(true);
            setEqPresetId('custom');
            setEqGains((prev) => {
              const next = [...prev];
              next[idx] = gain;
              return next;
            });
            ensureAudioEngine();
          }}
          onChangeAudioBoost={(boost) => {
            setAudioBoost(boost);
            ensureAudioEngine();
          }}
          videoAdjustments={videoAdjustments}
          onChangeVideoAdjustments={setVideoAdjustments}
          onResetVideoAdjustments={() => {
            setVideoAdjustments(DEFAULT_VIDEO_ADJUSTMENTS);
            pushToast('Video adjustments reset', 'info');
          }}
          audioTracks={audioTracks}
          activeAudioTrackIndex={activeAudioTrackIndex}
          onSelectAudioTrack={handleSelectAudioTrack}
          ambientMode={ambientMode}
          onToggleAmbientMode={(enabled) => {
            setAmbientMode(enabled);
            pushToast(enabled ? 'Ambient mode On' : 'Ambient mode Off', 'info');
          }}
          stableVolume={stableVolume}
          onToggleStableVolume={(enabled) => {
            setStableVolume(enabled);
            ensureAudioEngine();
            pushToast(enabled ? 'Stable Volume On' : 'Stable Volume Off', 'volume');
          }}
          naturalScroll={naturalScroll}
          onToggleNaturalScroll={(enabled) => {
            setNaturalScroll(enabled);
            pushToast(enabled ? 'Natural Scroll On' : 'Standard Scroll On', 'info');
          }}
          audioDelayMs={audioDelayMs}
          onChangeAudioDelayMs={(ms) => {
            const clamped = Math.max(-2000, Math.min(2000, ms));
            setAudioDelayMs(clamped);
            ensureAudioEngine();
            pushToast(`Audio delay: ${clamped > 0 ? `+${clamped}` : clamped}ms`, 'volume');
          }}
          theme={theme}
          onChangeTheme={(nextTheme) => {
            setTheme(nextTheme);
            setAppearance((prev) => ({ ...prev, accentColor: null }));
            pushToast(`Theme: ${nextTheme === 'youtube-dark' ? 'Dark Red' : nextTheme === 'oled' ? 'OLED Black' : nextTheme.charAt(0).toUpperCase() + nextTheme.slice(1)}`, 'info');
          }}
          appearance={appearance}
          onChangeAppearance={setAppearance}
          onResetAppearance={() => {
            setTheme('youtube-dark');
            setAppearance(DEFAULT_APPEARANCE);
            pushToast('Appearance reset to default', 'info');
          }}
          initialTab={studioInitialTab}
          subtitleStyle={subtitleStyle}
          onChangeSubtitleStyle={setSubtitleStyle}
          subtitleDelay={subtitleDelay}
          onChangeSubtitleDelay={setSubtitleDelay}
          onSearchOnlineSubtitles={handleSearchOnlineSubtitles}
          onGenerateAutoSubtitles={(lang) => void handleGenerateAutoSubtitles(lang)}
          isGeneratingSubs={isGeneratingSubs}
          autoSubStatus={autoSubStatus}
          abLoop={abLoop}
          currentTime={currentTime}
          hasMedia={Boolean(currentMedia)}
          onSetPointA={() => {
            setAbLoop({ a: currentTime, b: null });
            pushToast(`Loop A: ${formatTime(currentTime)}`, 'loop');
          }}
          onSetPointB={() => {
            if (abLoop.a !== null && currentTime > abLoop.a) {
              setAbLoop({ ...abLoop, b: currentTime });
              pushToast(`A–B Loop: ${formatTime(abLoop.a)} → ${formatTime(currentTime)}`, 'loop');
            } else {
              pushToast('Set Point B after Point A', 'info');
            }
          }}
          onClearABLoop={() => {
            setAbLoop({ a: null, b: null });
            pushToast('A–B Loop cleared', 'loop');
          }}
          sleepTimerMode={sleepTimerMode}
          sleepRemainingSec={sleepRemainingSec}
          onSetSleepTimer={(mode) => {
            setSleepTimerMode(mode);
            pushToast(
              mode === null
                ? 'Sleep timer off'
                : mode === 'end'
                  ? 'Sleep after video ends'
                  : `Sleep timer: ${mode}m`,
              'info'
            );
          }}
        />

          <ClipDrawer
            open={showClip}
            onClose={() => setShowClip(false)}
            currentMedia={currentMedia}
            currentTime={currentTime}
            duration={duration}
            clipStart={clipStart}
            clipEnd={clipEnd}
            onChangeStart={setClipStart}
            onChangeEnd={setClipEnd}
            onSeekTo={handleSeek}
            onNotify={(msg) => pushToast(msg, 'info')}
          />

          <PlaylistDrawer
            open={showPlaylist}
            items={playlist}
            currentIndex={currentIndex}
            bookmarks={currentBookmarks}
            onJumpBookmark={(time) => handleSeek(time)}
            onRemoveBookmark={(id) => {
              if (!mediaBookmarkKey) return;
              setBookmarksMap((prev) => {
                const updated = (prev[mediaBookmarkKey] ?? []).filter((b) => b.id !== id);
                const nextMap = { ...prev, [mediaBookmarkKey]: updated };
                saveAllBookmarks(nextMap);
                return nextMap;
              });
            }}
            onClose={() => setShowPlaylist(false)}
            onSelect={(idx) => setCurrentIndex(idx)}
            onRemove={handleRemoveItem}
            onClear={() => {
              setPlaylist([]);
              setCurrentIndex(-1);
            }}
            onAddFiles={handleOpenFiles}
            onAddFolder={handleOpenFolder}
            onSavePlaylist={async () => {
              const paths = playlist.map((item) => item.path).filter(Boolean);
              if (paths.length === 0 || !window.openplay?.savePlaylist) return;
              const res = await window.openplay.savePlaylist(paths);
              if (res.ok) {
                pushToast('Playlist saved (.m3u8)', 'info');
              }
            }}
          />
        </div>

      {isDragging && currentMedia && (
        <div className="drop-overlay">
          <div className="drop-overlay-box">Drop media or subtitles to play</div>
        </div>
      )}

      <ShortcutsModal open={showShortcuts} onClose={() => setShowShortcuts(false)} />

      {/* Right-click desktop context quick menu */}
      {contextMenu && currentMedia && (
        <div
          className="stage-context-menu"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="popover-item"
            onClick={() => {
              handleTogglePlay();
              setContextMenu(null);
            }}
          >
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            className="popover-item"
            onClick={() => {
              handleToggleMute();
              setContextMenu(null);
            }}
          >
            {isMuted ? 'Unmute' : 'Mute'}
          </button>
          <div className="popover-divider" />
          <button
            className="popover-item"
            onClick={() => {
              setStudioInitialTab('audio');
              setShowStudio(true);
              setShowPlaylist(false);
              setShowClip(false);
              setContextMenu(null);
            }}
          >
            Audio Track &amp; EQ…
          </button>
          <button
            className="popover-item"
            onClick={() => {
              handleToggleSubtitles();
              setContextMenu(null);
            }}
          >
            {subtitlesEnabled ? 'Disable Subtitles' : 'Enable Subtitles'}
          </button>
          <button
            className="popover-item"
            onClick={() => {
              handleSpeedChange(playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1);
              setContextMenu(null);
            }}
          >
            Speed: {playbackRate}× (cycle)
          </button>
          <button
            className="popover-item"
            onClick={() => {
              setAmbientMode((a) => !a);
              setContextMenu(null);
            }}
          >
            Ambient Mode: {ambientMode ? 'On' : 'Off'}
          </button>
          <button
            className="popover-item"
            onClick={() => {
              const nextMode =
                sleepTimerMode === null
                  ? 15
                  : sleepTimerMode === 15
                    ? 30
                    : sleepTimerMode === 30
                      ? 60
                      : sleepTimerMode === 60
                        ? 'end'
                        : null;
              setSleepTimerMode(nextMode);
              pushToast(
                nextMode === null
                  ? 'Sleep Timer: Off'
                  : nextMode === 'end'
                    ? 'Sleep Timer: End of Video'
                    : `Sleep Timer: ${nextMode}m`,
                'info'
              );
              setContextMenu(null);
            }}
          >
            Sleep Timer: {sleepTimerMode === null ? 'Off' : sleepTimerMode === 'end' ? 'End' : `${sleepTimerMode}m`}
          </button>
          <div className="popover-divider" />
          {currentMedia.kind === 'video' && (
            <button
              className="popover-item"
              onClick={() => {
                handleTogglePiP();
                setContextMenu(null);
              }}
            >
              Picture in Picture
            </button>
          )}
          <button
            className="popover-item"
            onClick={() => {
              setShowMediaInfo((s) => !s);
              setContextMenu(null);
            }}
          >
            Media Info (I)
          </button>
          {currentMedia.kind === 'video' && (
            <button
              className="popover-item"
              onClick={() => {
                handleSnapshot();
                setContextMenu(null);
              }}
            >
              Screenshot Frame (PNG)
            </button>
          )}
          <button
            className="popover-item"
            onClick={() => {
              setContextMenu(null);
              handleGoHome();
            }}
          >
            Close to Homepage
          </button>
        </div>
      )}

      {showUrlModal && (
        <div
          className="url-modal-backdrop"
          onClick={() => setShowUrlModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Open Network Stream"
        >
          <div className="url-modal" onClick={(e) => e.stopPropagation()}>
            <div className="url-modal-head">
              <span>Open Network Stream</span>
              <button
                className="icon-btn"
                style={{ width: 24, height: 24 }}
                onClick={() => setShowUrlModal(false)}
                aria-label="Close"
              >
                <X size={14} />
              </button>
            </div>
            <p className="url-modal-hint">
              Paste a direct HTTP/HTTPS video, audio, or stream URL (<code>.mp4</code>, <code>.webm</code>, <code>.m3u8</code>, <code>.mp3</code>).
            </p>
            <input
              type="url"
              className="url-modal-input"
              placeholder="https://example.com/video.mp4"
              value={streamUrlInput}
              onChange={(e) => setStreamUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleOpenNetworkUrl();
                if (e.key === 'Escape') setShowUrlModal(false);
              }}
              autoFocus
            />
            <div className="url-modal-actions">
              <button className="btn-secondary" onClick={() => setShowUrlModal(false)}>
                Cancel
              </button>
              <button className="btn-primary" onClick={handleOpenNetworkUrl}>
                Play Stream
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
