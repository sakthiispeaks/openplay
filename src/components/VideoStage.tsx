import React, { useEffect, useRef, useState } from 'react';
import { FastForward, Music, Rewind, Sun, Volume2, VolumeX } from 'lucide-react';
import { MediaItem, SeekFeedback, SubtitleStyle, SubtitleTrack, VideoAdjustments } from '../types';

interface VideoStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  currentMedia: MediaItem | null;
  sourceUrl: string | null;
  activeSubtitle: SubtitleTrack | null;
  subtitlesEnabled: boolean;
  subtitleStyle: SubtitleStyle;
  subtitleDelay: number;
  videoAdjustments: VideoAdjustments;
  isPlaying: boolean;
  isLocked: boolean;
  playbackRate: number;
  isBoosted2x: boolean;
  volume: number;
  isMuted: boolean;
  naturalScroll?: boolean;
  verticalHud: { kind: 'brightness' | 'volume'; value: number } | null;
  onShowSideHud: (kind: 'brightness' | 'volume', value: number) => void;
  onAdjustVolume: (next: number) => void;
  onAdjustBrightness: (next: number) => void;
  onBoostStart: () => void;
  onBoostEnd: () => void;
  onContextMenuAction?: (x: number, y: number) => void;
  onTogglePlay: () => void;
  onSeekRelative: (delta: number) => void;
  onToggleFullscreen: () => void;
  onTimeUpdate: () => void;
  onLoadedMetadata: () => void;
  onEnded: () => void;
  onPlayStateChange: (playing: boolean) => void;
  onVolumeChange: () => void;
  onError: (msg: string) => void;
  seekFeedback: SeekFeedback | null;
}

const DOUBLE_CLICK_MS = 320;
const HOLD_FOR_2X_MS = 250;

export const VideoStage: React.FC<VideoStageProps> = ({
  videoRef,
  currentMedia,
  sourceUrl,
  activeSubtitle,
  subtitlesEnabled,
  subtitleStyle,
  subtitleDelay,
  videoAdjustments,
  isPlaying,
  isLocked,
  playbackRate,
  isBoosted2x,
  volume,
  isMuted,
  naturalScroll = false,
  verticalHud,
  onShowSideHud,
  onAdjustVolume,
  onAdjustBrightness,
  onBoostStart,
  onBoostEnd,
  onContextMenuAction,
  onTogglePlay,
  onSeekRelative,
  onToggleFullscreen,
  onTimeUpdate,
  onLoadedMetadata,
  onEnded,
  onPlayStateChange,
  onVolumeChange,
  onError,
  seekFeedback,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const holdTimerRef = useRef<number | null>(null);
  const singleClickTimerRef = useRef<number | null>(null);
  const isHolding2xRef = useRef(false);
  const wasPlayingBeforeHoldRef = useRef(false);
  const wasMutedBeforeHoldRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const wheelAccumRef = useRef(0);
  const lastHorizontalSeekRef = useRef(0);
  const lastClickRef = useRef<{ time: number; zone: 'left' | 'center' | 'right' }>({
    time: 0,
    zone: 'center',
  });
  const [hoverZone, setHoverZone] = useState<'left' | 'center' | 'right' | null>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = isBoosted2x ? 2.0 : playbackRate;
  }, [playbackRate, isBoosted2x, videoRef]);

  const appliedDelayRef = useRef<number>(0);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    for (let i = 0; i < v.textTracks.length; i++) {
      v.textTracks[i].mode = subtitlesEnabled && activeSubtitle ? 'showing' : 'disabled';
    }
  }, [subtitlesEnabled, activeSubtitle, currentMedia, videoRef]);

  // Apply live subtitle timing sync offset (±0.5s) to active cues
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !activeSubtitle) return;
    const delta = subtitleDelay - appliedDelayRef.current;
    if (Math.abs(delta) < 0.001) return;

    const track = v.textTracks[0];
    if (track?.cues) {
      for (let i = 0; i < track.cues.length; i++) {
        const cue = track.cues[i];
        cue.startTime = Math.max(0, cue.startTime + delta);
        cue.endTime = Math.max(0, cue.endTime + delta);
      }
      appliedDelayRef.current = subtitleDelay;
    }
  }, [subtitleDelay, activeSubtitle, videoRef]);

  // Live subtitle vertical position offset (nudge cues higher to avoid bottom bezels/hardcoded text)
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !activeSubtitle) return;
    const track = v.textTracks[0];
    if (!track?.cues) return;
    const offsetPx = subtitleStyle.bottomOffset ?? 0;
    const linePct = Math.max(15, 92 - Math.round((offsetPx / 120) * 32));
    for (let i = 0; i < track.cues.length; i++) {
      const cue = track.cues[i] as VTTCue;
      if ('line' in cue) {
        cue.snapToLines = false;
        cue.line = offsetPx > 0 ? linePct : 'auto';
      }
    }
  }, [subtitleStyle.bottomOffset, activeSubtitle, videoRef]);

  useEffect(() => {
    appliedDelayRef.current = 0;
  }, [activeSubtitle?.id]);

  const stopAllHolds = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    const v = videoRef.current;
    if (isHolding2xRef.current) {
      isHolding2xRef.current = false;
      suppressNextClickRef.current = true;
      onBoostEnd();
      if (v && !wasPlayingBeforeHoldRef.current) {
        v.pause();
        v.muted = wasMutedBeforeHoldRef.current;
      }
    }
  };

  useEffect(() => {
    const handleGlobalUp = () => stopAllHolds();
    window.addEventListener('pointerup', handleGlobalUp);
    window.addEventListener('pointercancel', handleGlobalUp);
    window.addEventListener('blur', handleGlobalUp);
    return () => {
      window.removeEventListener('pointerup', handleGlobalUp);
      window.removeEventListener('pointercancel', handleGlobalUp);
      window.removeEventListener('blur', handleGlobalUp);
    };
  }, [onBoostEnd]); // eslint-disable-line react-hooks/exhaustive-deps

  const getZone = (clientX: number): 'left' | 'center' | 'right' => {
    const el = stageRef.current;
    if (!el) return 'center';
    const rect = el.getBoundingClientRect();
    const ratio = (clientX - rect.left) / Math.max(rect.width, 1);
    if (ratio < 0.42) return 'left';
    if (ratio > 0.58) return 'right';
    return 'center';
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLocked || !currentMedia) return;
    // Middle-click toggles Fullscreen cleanly (prevent auto-scroll icon)
    if (e.button === 1) {
      e.preventDefault();
      onToggleFullscreen();
      return;
    }
    if (e.button !== 0) return;
    suppressNextClickRef.current = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture unsupported
    }
    const zone = getZone(e.clientX);
    const now = Date.now();
    const prev = lastClickRef.current;

    // Cancel pending single-click play/pause immediately when starting a double-click/tap
    if (now - prev.time < DOUBLE_CLICK_MS && prev.zone === zone && singleClickTimerRef.current !== null) {
      window.clearTimeout(singleClickTimerRef.current);
      singleClickTimerRef.current = null;
    }

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    // Standard YouTube-style press & hold ANYWHERE on the video (>= 250ms) -> 2× forward speed
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      isHolding2xRef.current = true;
      if (singleClickTimerRef.current !== null) {
        window.clearTimeout(singleClickTimerRef.current);
        singleClickTimerRef.current = null;
      }
      const v = videoRef.current;
      if (v) {
        wasPlayingBeforeHoldRef.current = !v.paused;
        wasMutedBeforeHoldRef.current = v.muted;
        v.playbackRate = 2.0;
        if (v.paused) {
          // Silently fast-forward visually when long-pressing from a paused state
          v.muted = true;
          v.play().catch(() => {});
        }
      }
      onBoostStart();
    }, HOLD_FOR_2X_MS);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (isLocked || e.button !== 0 || !currentMedia) return;

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    if (isHolding2xRef.current || suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      stopAllHolds();
      return;
    }

    const now = Date.now();
    const zone = getZone(e.clientX);
    const prev = lastClickRef.current;
    const isDouble = now - prev.time < DOUBLE_CLICK_MS && prev.zone === zone;

    if (isDouble) {
      if (singleClickTimerRef.current !== null) {
        window.clearTimeout(singleClickTimerRef.current);
        singleClickTimerRef.current = null;
      }
      lastClickRef.current = { time: now, zone };

      if (zone === 'left') {
        onSeekRelative(-10);
      } else if (zone === 'right') {
        onSeekRelative(10);
      } else {
        onToggleFullscreen();
      }
    } else {
      lastClickRef.current = { time: now, zone };
      if (singleClickTimerRef.current !== null) {
        window.clearTimeout(singleClickTimerRef.current);
      }
      singleClickTimerRef.current = window.setTimeout(() => {
        singleClickTimerRef.current = null;
        onTogglePlay();
      }, DOUBLE_CLICK_MS);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!currentMedia) return;
    setHoverZone(getZone(e.clientX));
  };

  // Desktop-intuitive wheel mapping (no left/right split):
  // 1. Horizontal scroll (|deltaX| > |deltaY|) -> Seek -10s (left) / +10s (right), 220ms cooldown
  // 2. Shift + Vertical scroll -> Brightness +5% (up) / -5% (down), clamped 20%–150%
  // 3. Normal Vertical scroll -> Volume +5% (up) / -5% (down), clamped 0%–200%
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isLocked || !currentMedia) return;

    // 1. Horizontal scroll -> Seek -10s / +10s (flipped for macOS Natural Scrolling, 220ms cooldown)
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 4) {
      const now = Date.now();
      if (now - lastHorizontalSeekRef.current < 220) return;
      lastHorizontalSeekRef.current = now;
      onSeekRelative(e.deltaX < 0 ? 10 : -10);
      return;
    }

    // Normalize discrete mouse wheel notches (deltaMode === 1 or |deltaY| >= 40) vs smooth trackpad pixels
    // Sign flipped for macOS Natural Scrolling polarity: deltaY > 0 -> +1 (increase), deltaY < 0 -> -1 (decrease)
    const rawDelta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
    let rawDirection = 0;
    if (Math.abs(rawDelta) >= 40) {
      wheelAccumRef.current = 0;
      rawDirection = rawDelta > 0 ? 1 : rawDelta < 0 ? -1 : 0;
    } else {
      wheelAccumRef.current += rawDelta;
      if (Math.abs(wheelAccumRef.current) < 28) return;
      rawDirection = wheelAccumRef.current > 0 ? 1 : wheelAccumRef.current < 0 ? -1 : 0;
      wheelAccumRef.current = 0;
    }

    if (rawDirection === 0) return;
    const direction = naturalScroll ? -rawDirection : rawDirection;

    // 2. Shift + Vertical scroll -> Brightness (clean integer 20%–150%)
    if (e.shiftKey) {
      const currentBright = Math.round(videoAdjustments.brightness * 100);
      const nextBright = Math.round(Math.min(150, Math.max(20, currentBright + direction * 5)));
      const next = nextBright / 100;
      if (nextBright !== currentBright) onAdjustBrightness(next);
      onShowSideHud('brightness', next);
      return;
    }

    // 3. Normal Vertical scroll anywhere on video -> Volume (clean integer 0%–200%)
    const currentVol = Math.round((isMuted ? 0 : volume) * 100);
    const nextVol = Math.round(Math.min(200, Math.max(0, currentVol + direction * 5)));
    const next = nextVol / 100;
    if (nextVol !== currentVol) onAdjustVolume(next);
    onShowSideHud('volume', next);
  };

  const subFontSize =
    subtitleStyle.size === 'sm'
      ? '0.88em'
      : subtitleStyle.size === 'md'
        ? '1.05em'
        : subtitleStyle.size === 'lg'
          ? '1.28em'
          : '1.52em';

  const subFontFamily =
    subtitleStyle.font === 'serif'
      ? 'Georgia, "Times New Roman", serif'
      : subtitleStyle.font === 'mono'
        ? '"SF Mono", ui-monospace, Menlo, monospace'
        : 'var(--font)';

  return (
    <div
      ref={stageRef}
      className={`video-stage ${currentMedia ? 'has-media' : ''} ${hoverZone === 'right' ? 'zone-right' : ''}`}
      style={
        {
          '--sub-font-size': subFontSize,
          '--sub-bg': `rgba(0, 0, 0, ${subtitleStyle.bgOpacity})`,
          '--sub-color': subtitleStyle.color || '#ffffff',
          '--sub-font': subFontFamily,
        } as React.CSSProperties
      }
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setHoverZone(null)}
      onAuxClick={(e) => {
        if (e.button === 1) e.preventDefault();
      }}
      onContextMenu={(e) => {
        if (isLocked || !currentMedia || !onContextMenuAction) return;
        e.preventDefault();
        onContextMenuAction(e.clientX, e.clientY);
      }}
      onWheel={handleWheel}
    >
      {currentMedia && (
        <>
          <video
            ref={videoRef}
            className={`video-element ${currentMedia.kind === 'audio' ? 'is-audio' : ''}`}
            style={{
              objectFit:
                videoAdjustments.aspectRatio === 'cover'
                  ? 'cover'
                  : videoAdjustments.aspectRatio !== 'auto'
                    ? 'fill'
                    : videoAdjustments.aspect,
              aspectRatio:
                videoAdjustments.aspectRatio !== 'auto' && videoAdjustments.aspectRatio !== 'cover'
                  ? videoAdjustments.aspectRatio.replace(':', ' / ')
                  : undefined,
              width:
                videoAdjustments.aspectRatio !== 'auto' && videoAdjustments.aspectRatio !== 'cover'
                  ? 'auto'
                  : '100%',
              height:
                videoAdjustments.aspectRatio !== 'auto' && videoAdjustments.aspectRatio !== 'cover'
                  ? 'auto'
                  : '100%',
              maxWidth: '100%',
              maxHeight: '100%',
              filter: `brightness(${videoAdjustments.brightness}) contrast(${videoAdjustments.contrast}) saturate(${videoAdjustments.saturation})`,
              transform: `${videoAdjustments.mirror ? 'scaleX(-1) ' : ''}${
                videoAdjustments.rotation ? `rotate(${videoAdjustments.rotation}deg) ` : ''
              }${(() => {
                const rotScale =
                  videoAdjustments.rotation === 90 || videoAdjustments.rotation === 270
                    ? 0.58
                    : 1;
                const finalScale = videoAdjustments.zoom * rotScale;
                return Math.abs(finalScale - 1) > 0.01 ? `scale(${finalScale.toFixed(3)})` : '';
              })()}`.trim() || undefined,
            }}
            src={sourceUrl ?? currentMedia.url}
            playsInline
            onTimeUpdate={onTimeUpdate}
            onLoadedMetadata={onLoadedMetadata}
            onEnded={onEnded}
            onPlay={() => onPlayStateChange(true)}
            onPause={() => onPlayStateChange(false)}
            onVolumeChange={onVolumeChange}
            onError={() => onError(`Unable to play "${currentMedia.name}". This codec may not be supported by Chromium yet.`)}
          >
            {activeSubtitle && (
              <track
                key={`${activeSubtitle.id}-${activeSubtitle.url}`}
                kind="subtitles"
                label={activeSubtitle.label}
                src={activeSubtitle.url}
                default={subtitlesEnabled}
              />
            )}
          </video>

          {currentMedia.kind === 'audio' && (
            <div className="audio-artwork">
              <div className={`audio-disc ${isPlaying ? 'spinning' : ''}`}>
                <Music size={56} strokeWidth={1.5} />
              </div>
              <div className={`audio-visualizer ${isPlaying ? 'is-playing' : ''}`} aria-hidden="true">
                {Array.from({ length: 16 }).map((_, idx) => (
                  <span
                    key={idx}
                    className="audio-viz-bar"
                    style={{ animationDelay: `${(idx % 8) * 95}ms` }}
                  />
                ))}
              </div>
              <div className="audio-title">{currentMedia.name}</div>
              <div className="audio-subtitle">Audio Track • {currentMedia.ext.toUpperCase()}</div>
            </div>
          )}
        </>
      )}

      {/* YouTube-style 2x hold forward speed pill */}
      {isBoosted2x && (
        <div key="player-hud" className="boost-pill" role="status" aria-live="polite">
          <span>2×</span>
          <FastForward size={15} fill="currentColor" />
        </div>
      )}

      {/* MX Player vertical Brightness / Volume scroll HUD */}
      {verticalHud && verticalHud.kind === 'brightness' && (
        <div key="side-hud-brightness" className="mx-hud mx-hud-left" role="status" aria-live="polite">
          <span className="mx-hud-icon"><Sun size={18} /></span>
          <div className="mx-hud-track">
            <div
              className="mx-hud-fill"
              style={{ height: `${Math.max(0, Math.min(100, Math.round(((Math.round(verticalHud.value * 100) - 20) / 130) * 100)))}%` }}
            />
          </div>
          <span className="mx-hud-label">{Math.round(verticalHud.value * 100)}%</span>
        </div>
      )}
      {verticalHud && verticalHud.kind === 'volume' && (() => {
        const pct = Math.round(verticalHud.value * 100);
        const fillColor = pct > 150 ? '#ef4444' : pct > 100 ? '#f59e0b' : undefined;
        return (
          <div key="side-hud-volume" className="mx-hud mx-hud-right" role="status" aria-live="polite">
            <span className="mx-hud-icon">
              {pct === 0 ? <VolumeX size={18} /> : <Volume2 size={18} style={fillColor ? { color: fillColor } : undefined} />}
            </span>
            <div className="mx-hud-track">
              <div
                className="mx-hud-fill"
                style={{
                  height: `${Math.max(0, Math.min(100, Math.round((pct / 200) * 100)))}%`,
                  background: fillColor,
                }}
              />
            </div>
            <span className="mx-hud-label" style={fillColor ? { color: fillColor } : undefined}>{pct}%</span>
          </div>
        );
      })()}

      {/* YouTube-style double-click skip ripples */}
      {seekFeedback && seekFeedback.direction === 'back' && (
        <div key={seekFeedback.id} className="seek-ripple seek-ripple-left">
          <div className="seek-ripple-inner">
            <Rewind size={28} fill="currentColor" />
            <span>−{seekFeedback.seconds}s</span>
          </div>
        </div>
      )}
      {seekFeedback && seekFeedback.direction === 'forward' && (
        <div key={seekFeedback.id} className="seek-ripple seek-ripple-right">
          <div className="seek-ripple-inner">
            <FastForward size={28} fill="currentColor" />
            <span>+{seekFeedback.seconds}s</span>
          </div>
        </div>
      )}
    </div>
  );
};
