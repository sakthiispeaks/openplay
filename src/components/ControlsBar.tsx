import React, { useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Languages,
  ListMusic,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Sliders,
  Subtitles,
  Upload,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ABLoop, EmbeddedAudioTrack, MediaChapter, SceneBookmark, SubtitleTrack } from '../types';
import { formatTime } from '../utils/format';

interface ControlsBarProps {
  visible: boolean;
  hasMedia: boolean;
  isVideo: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  buffered: number;
  volume: number;
  isMuted: boolean;
  audioBoost: number;
  naturalScroll?: boolean;
  playbackRate: number;
  isLooping: boolean;
  isFullscreen: boolean;
  showPlaylist: boolean;
  showStudio: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  prevTitle?: string;
  nextTitle?: string;
  subtitles: SubtitleTrack[];
  activeSubtitleId: string | null;
  subtitlesEnabled: boolean;
  audioTracks: EmbeddedAudioTrack[];
  activeAudioTrackIndex: number;
  onSelectAudioTrack: (index: number) => void;
  chapters: MediaChapter[];
  bookmarks?: SceneBookmark[];
  abLoop: ABLoop;
  thumbDataUrl: string | null;
  onRequestThumb: (seconds: number) => void;
  onClearThumb: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onSeekRelative: (delta: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onSpeedChange: (rate: number) => void;
  onToggleLoop: () => void;
  onTogglePiP: () => void;
  onSnapshot: () => void;
  onToggleStudio: () => void;
  onTogglePlaylist: () => void;
  onToggleFullscreen: () => void;
  onSelectSubtitle: (id: string | null) => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  onLoadSubtitleFile: () => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];

export const ControlsBar: React.FC<ControlsBarProps> = ({
  visible,
  hasMedia,
  isVideo,
  isPlaying,
  currentTime,
  duration,
  buffered,
  volume,
  isMuted,
  audioBoost,
  naturalScroll = false,
  playbackRate,
  isLooping,
  isFullscreen,
  showPlaylist,
  showStudio,
  hasPrev,
  hasNext,
  prevTitle,
  nextTitle,
  subtitles,
  activeSubtitleId,
  subtitlesEnabled,
  audioTracks,
  activeAudioTrackIndex,
  onSelectAudioTrack,
  chapters,
  bookmarks = [],
  abLoop,
  thumbDataUrl,
  onRequestThumb,
  onClearThumb,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onSeekRelative,
  onVolumeChange,
  onToggleMute,
  onSpeedChange,
  onToggleLoop,
  onTogglePiP,
  onSnapshot,
  onToggleStudio,
  onTogglePlaylist,
  onToggleFullscreen,
  onSelectSubtitle,
  onPointerEnter,
  onPointerLeave,
  onLoadSubtitleFile,
}) => {
  const scrubberRef = useRef<HTMLDivElement>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState(0);
  const [scrubberWidth, setScrubberWidth] = useState(0);
  const [openMenu, setOpenMenu] = useState<'speed' | 'subs' | 'audio' | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [showRemaining, setShowRemaining] = useState(false);

  const progress = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, Math.max(0, (buffered / duration) * 100)) : 0;
  const loopAPct = abLoop.a !== null && duration > 0 ? Math.min(100, Math.max(0, (abLoop.a / duration) * 100)) : null;
  const loopBPct = abLoop.b !== null && duration > 0 ? Math.min(100, Math.max(0, (abLoop.b / duration) * 100)) : null;

  const getScrubTime = (clientX: number): number => {
    const el = scrubberRef.current;
    if (!el || duration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(rect.width, 1)));
    return ratio * duration;
  };

  const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasMedia || duration <= 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    onSeek(getScrubTime(e.clientX));
  };

  const handleScrubPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrubberRef.current;
    if (!el || duration <= 0) return;
    const rect = el.getBoundingClientRect();
    const x = Math.min(rect.width, Math.max(0, e.clientX - rect.left));
    const t = (x / Math.max(rect.width, 1)) * duration;
    setScrubberWidth(rect.width);
    setHoverX(x);
    setHoverTime(t);
    if (isVideo) {
      onRequestThumb(t);
    }
    if (isScrubbing) {
      onSeek(t);
    }
  };

  const handleScrubPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isScrubbing) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setIsScrubbing(false);
    }
  };

  const clampedTooltipX = Math.max(
    isVideo && thumbDataUrl ? 84 : 28,
    Math.min(scrubberWidth - (isVideo && thumbDataUrl ? 84 : 28), hoverX)
  );

  const effectiveVolume = isMuted ? 0 : Math.max(0, Math.min(2, volume * audioBoost));
  const volumePct = Math.round(effectiveVolume * 100);
  const volumeColor =
    volumePct > 150 ? '#ef4444' : volumePct > 100 ? '#f59e0b' : 'var(--accent)';
  const VolumeIcon = isMuted || effectiveVolume === 0 ? VolumeX : effectiveVolume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      className={`controls-overlay ${visible || openMenu ? 'is-visible' : ''}`}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Floating dock shell */}
      <div className="controls-dock">
        {/* Progress scrubber */}
        <div
          ref={scrubberRef}
          className={`scrubber ${isScrubbing ? 'is-scrubbing' : ''}`}
          onPointerDown={handleScrubPointerDown}
          onPointerMove={handleScrubPointerMove}
          onPointerUp={handleScrubPointerUp}
          onPointerLeave={() => {
            if (!isScrubbing) {
              setHoverTime(null);
              onClearThumb();
            }
          }}
        >
          {hoverTime !== null && duration > 0 && (
            <div className="scrubber-preview" style={{ left: `${clampedTooltipX}px` }}>
              {isVideo && thumbDataUrl && (
                <img src={thumbDataUrl} alt="" className="scrubber-thumb-img" />
              )}
              {chapters.length > 0 && (() => {
                const hoveredChapter = [...chapters]
                  .reverse()
                  .find((c) => hoverTime >= c.startTime);
                return hoveredChapter ? (
                  <div className="scrubber-chapter-label">{hoveredChapter.title}</div>
                ) : null;
              })()}
              <div className="scrubber-tooltip-label">{formatTime(hoverTime)}</div>
            </div>
          )}
          <div className="scrubber-track">
            <div className="scrubber-buffered" style={{ width: `${bufferedPct}%` }} />
            {loopAPct !== null && loopBPct !== null && loopBPct > loopAPct && (
              <div
                className="scrubber-ab-range"
                style={{ left: `${loopAPct}%`, width: `${loopBPct - loopAPct}%` }}
              />
            )}
            <div className="scrubber-fill" style={{ width: `${progress}%` }} />
            {duration > 0 &&
              chapters.map((ch) => {
                if (ch.startTime <= 0.5 || ch.startTime >= duration - 0.5) return null;
                const pct = (ch.startTime / duration) * 100;
                return (
                  <div
                    key={ch.index}
                    className="scrubber-chapter-tick"
                    style={{ left: `${pct}%` }}
                    title={ch.title}
                  />
                );
              })}
            {loopAPct !== null && (
              <div className="scrubber-ab-pin" style={{ left: `${loopAPct}%` }} title="Loop A" />
            )}
            {loopBPct !== null && (
              <div className="scrubber-ab-pin" style={{ left: `${loopBPct}%` }} title="Loop B" />
            )}
            {duration > 0 &&
              bookmarks.map((bm) => {
                const pct = Math.min(100, Math.max(0, (bm.time / duration) * 100));
                return (
                  <button
                    key={bm.id}
                    type="button"
                    className="scrubber-bookmark-dot"
                    style={{ left: `${pct}%` }}
                    title={`${bm.label} • ${formatTime(bm.time)}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSeek(bm.time);
                    }}
                  />
                );
              })}
            <div className="scrubber-thumb" style={{ left: `${progress}%` }} />
          </div>
        </div>

        {/* Control buttons row — crisp YouTube Desktop layout */}
        <div className="controls-row">
          <div className="controls-left">
            <button
              className="ctrl-btn"
              onClick={onTogglePlay}
              disabled={!hasMedia}
              title={isPlaying ? 'Pause (Space / K)' : 'Play (Space / K)'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}
            </button>

            <button
              className="ctrl-btn"
              onClick={onPrev}
              disabled={!hasPrev}
              title={prevTitle ? `Previous: ${prevTitle} (Shift+P)` : 'Previous (Shift+P)'}
              aria-label="Previous track"
            >
              <ChevronLeft size={21} />
            </button>

            <button
              className="ctrl-btn"
              onClick={onNext}
              disabled={!hasNext}
              title={nextTitle ? `Next: ${nextTitle} (Shift+N)` : 'Next (Shift+N)'}
              aria-label="Next track"
            >
              <ChevronRight size={21} />
            </button>

            <button
              className="ctrl-btn"
              onClick={() => onSeekRelative(-10)}
              disabled={!hasMedia}
              title="Back 10s (J / ←)"
              aria-label="Back 10 seconds"
            >
              <RotateCcw size={17} />
            </button>

            <button
              className="ctrl-btn"
              onClick={() => onSeekRelative(10)}
              disabled={!hasMedia}
              title="Forward 10s (L / →)"
              aria-label="Forward 10 seconds"
            >
              <RotateCw size={17} />
            </button>

            <div
              className="volume-group"
              onWheel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const rawDirection = e.deltaY > 0 ? 1 : e.deltaY < 0 ? -1 : 0;
                if (rawDirection === 0) return;
                const direction = naturalScroll ? -rawDirection : rawDirection;
                const next = Math.max(0, Math.min(2, Math.round((effectiveVolume + direction * 0.05) * 100) / 100));
                onVolumeChange(next);
              }}
            >
              <button
                className="ctrl-btn"
                onClick={onToggleMute}
                title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                style={volumePct > 100 ? { color: volumeColor } : undefined}
              >
                <VolumeIcon size={20} />
              </button>
              <div className="volume-slider-wrap">
                <span className="volume-notch" title="100% normal volume" />
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.02}
                  value={effectiveVolume}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  className="volume-slider"
                  style={{ accentColor: volumeColor }}
                  aria-label="Volume (0% to 200%)"
                />
              </div>
              <span
                className={`volume-pct-badge ${volumePct > 100 ? 'is-boosted' : ''}`}
                style={volumePct > 100 ? { color: volumeColor, borderColor: volumeColor } : undefined}
                title={volumePct > 100 ? 'VLC-style software boost active' : 'Volume'}
              >
                {volumePct}%
              </span>
            </div>

            <button
              className="time-readout time-toggle-btn"
              onClick={() => setShowRemaining((r) => !r)}
              title="Click to toggle Elapsed / Remaining time"
            >
              <span>
                {showRemaining && duration > 0
                  ? `−${formatTime(Math.max(0, duration - currentTime))}`
                  : formatTime(currentTime)}
              </span>
              <span className="time-sep">/</span>
              <span className="time-total">{formatTime(duration)}</span>
            </button>
          </div>

          <div className="controls-right">
            {/* Audio Language / Track selector (VLC-style 1-click menu) */}
            {audioTracks.length > 1 && (
              <div className="menu-anchor">
                <button
                  className={`ctrl-btn ${openMenu === 'audio' ? 'is-active' : ''}`}
                  onClick={() => setOpenMenu(openMenu === 'audio' ? null : 'audio')}
                  title="Audio Language / Track"
                  aria-label="Audio Language"
                >
                  <Languages size={18} />
                </button>
                {openMenu === 'audio' && (
                  <div className="popover-menu" onMouseLeave={() => setOpenMenu(null)}>
                    <div className="popover-title">Audio Track</div>
                    {audioTracks.map((tr) => (
                      <button
                        key={tr.index}
                        className={`popover-item ${activeAudioTrackIndex === tr.index ? 'is-selected' : ''}`}
                        onClick={() => {
                          onSelectAudioTrack(tr.index);
                          setOpenMenu(null);
                        }}
                      >
                        {tr.language !== 'und' ? tr.language.toUpperCase() : `Track ${tr.index + 1}`} — {tr.title} ({tr.codec})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Subtitles menu */}
            <div className="menu-anchor">
              <button
                className={`ctrl-btn ${subtitlesEnabled && activeSubtitleId ? 'is-active' : ''}`}
                onClick={() => setOpenMenu(openMenu === 'subs' ? null : 'subs')}
                title="Subtitles (C)"
                aria-label="Subtitles"
              >
                <Subtitles size={18} />
              </button>
              {openMenu === 'subs' && (
                <div className="popover-menu" onMouseLeave={() => setOpenMenu(null)}>
                  <div className="popover-title">Subtitles</div>
                  <button
                    className={`popover-item ${!subtitlesEnabled || !activeSubtitleId ? 'is-selected' : ''}`}
                    onClick={() => {
                      onSelectSubtitle(null);
                      setOpenMenu(null);
                    }}
                  >
                    Off
                  </button>
                  {subtitles.map((track) => (
                    <button
                      key={track.id}
                      className={`popover-item ${subtitlesEnabled && activeSubtitleId === track.id ? 'is-selected' : ''}`}
                      onClick={() => {
                        onSelectSubtitle(track.id);
                        setOpenMenu(null);
                      }}
                    >
                      {track.label}
                    </button>
                  ))}
                  <div className="popover-divider" />
                  <button
                    className="popover-item popover-action"
                    onClick={() => {
                      setOpenMenu(null);
                      onLoadSubtitleFile();
                    }}
                  >
                    <Upload size={14} />
                    <span>Load .srt / .vtt…</span>
                  </button>
                </div>
              )}
            </div>

            {/* Playback speed menu */}
            <div className="menu-anchor">
              <button
                className={`ctrl-btn speed-btn ${playbackRate !== 1 ? 'is-active' : ''}`}
                onClick={() => setOpenMenu(openMenu === 'speed' ? null : 'speed')}
                title="Playback speed (< / >)"
                aria-label="Playback speed"
              >
                {playbackRate === 1 ? '1×' : `${playbackRate}×`}
              </button>
              {openMenu === 'speed' && (
                <div className="popover-menu popover-speed" onMouseLeave={() => setOpenMenu(null)}>
                  <div className="popover-title">Speed · {playbackRate.toFixed(2)}×</div>
                  <div className="speed-slider-wrap">
                    <input
                      type="range"
                      min={0.25}
                      max={3}
                      step={0.05}
                      value={playbackRate}
                      onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
                      className="studio-range"
                      aria-label="Fine playback speed"
                    />
                  </div>
                  <div className="popover-divider" />
                  {SPEED_OPTIONS.map((rate) => (
                    <button
                      key={rate}
                      className={`popover-item ${playbackRate === rate ? 'is-selected' : ''}`}
                      onClick={() => {
                        onSpeedChange(rate);
                        setOpenMenu(null);
                      }}
                    >
                      {rate === 1 ? 'Normal (1×)' : `${rate}×`}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              className={`ctrl-btn ${isLooping ? 'is-active' : ''}`}
              onClick={onToggleLoop}
              title="Loop"
              aria-label="Toggle loop"
            >
              <Repeat size={17} />
            </button>

            {isVideo && (
              <button
                className="ctrl-btn"
                onClick={onSnapshot}
                disabled={!hasMedia}
                title="Take snapshot (S)"
                aria-label="Take snapshot"
              >
                <Camera size={17} />
              </button>
            )}

            <button
              className="ctrl-btn"
              onClick={onTogglePiP}
              disabled={!hasMedia || !isVideo}
              title="Picture in Picture"
              aria-label="Picture in Picture"
            >
              <PictureInPicture2 size={18} />
            </button>

            <button
              className={`ctrl-btn ${showStudio ? 'is-active' : ''}`}
              onClick={onToggleStudio}
              title="Studio (EQ, Video & Style)"
              aria-label="Toggle Studio"
            >
              <Sliders size={17} />
            </button>

            <button
              className={`ctrl-btn ${showPlaylist ? 'is-active' : ''}`}
              onClick={onTogglePlaylist}
              title="Playlist (Q)"
              aria-label="Toggle playlist"
            >
              <ListMusic size={18} />
            </button>

            <button
              className="ctrl-btn"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
