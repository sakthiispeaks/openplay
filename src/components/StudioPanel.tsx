import React, { useRef, useState } from 'react';
import {
  FlipHorizontal,
  ImagePlus,
  Moon,
  Repeat,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
  Subtitles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  ABLoop,
  CustomAppearance,
  EmbeddedAudioTrack,
  SubtitleStyle,
  ThemeId,
  VideoAdjustments,
} from '../types';
import { formatTime } from '../utils/format';
import {
  ACCENT_SWATCHES,
  EQ_BANDS,
  EQ_PRESETS,
  formatBandLabel,
  THEME_OPTIONS,
} from '../utils/storage';

interface StudioPanelProps {
  open: boolean;
  onClose: () => void;
  // Audio EQ
  eqEnabled: boolean;
  eqPresetId: string;
  eqGains: number[];
  audioBoost: number;
  onToggleEq: (enabled: boolean) => void;
  onSelectEqPreset: (presetId: string) => void;
  onChangeEqBand: (index: number, gain: number) => void;
  onChangeAudioBoost: (boost: number) => void;
  // Video adjustments
  videoAdjustments: VideoAdjustments;
  onChangeVideoAdjustments: (next: VideoAdjustments) => void;
  onResetVideoAdjustments: () => void;
  // Audio Tracks (multi-language MKV/MP4)
  audioTracks: EmbeddedAudioTrack[];
  activeAudioTrackIndex: number;
  onSelectAudioTrack: (index: number) => void;
  // YouTube-style Quick Settings
  ambientMode: boolean;
  onToggleAmbientMode: (enabled: boolean) => void;
  stableVolume: boolean;
  onToggleStableVolume: (enabled: boolean) => void;
  naturalScroll: boolean;
  onToggleNaturalScroll: (enabled: boolean) => void;
  audioDelayMs: number;
  onChangeAudioDelayMs: (ms: number) => void;
  // App Theme & Customise OpenPlay
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  appearance: CustomAppearance;
  onChangeAppearance: (next: CustomAppearance) => void;
  onResetAppearance: () => void;
  initialTab?: TabId;
  // Subtitle style & timing sync
  subtitleStyle: SubtitleStyle;
  onChangeSubtitleStyle: (next: SubtitleStyle) => void;
  subtitleDelay: number;
  onChangeSubtitleDelay: (delay: number) => void;
  onSearchOnlineSubtitles: () => void;
  onGenerateAutoSubtitles: (language?: string) => void;
  isGeneratingSubs?: boolean;
  autoSubStatus?: string;
  // A-B Loop
  abLoop: ABLoop;
  currentTime: number;
  hasMedia: boolean;
  onSetPointA: () => void;
  onSetPointB: () => void;
  onClearABLoop: () => void;
  // MX Player Sleep Timer
  sleepTimerMode: number | 'end' | null;
  sleepRemainingSec: number | null;
  onSetSleepTimer: (mode: number | 'end' | null) => void;
}

type TabId = 'audio' | 'video' | 'subs';

export const StudioPanel: React.FC<StudioPanelProps> = ({
  open,
  onClose,
  eqEnabled,
  eqPresetId,
  eqGains,
  audioBoost,
  onToggleEq,
  onSelectEqPreset,
  onChangeEqBand,
  onChangeAudioBoost,
  videoAdjustments,
  onChangeVideoAdjustments,
  onResetVideoAdjustments,
  audioTracks,
  activeAudioTrackIndex,
  onSelectAudioTrack,
  ambientMode,
  onToggleAmbientMode,
  stableVolume,
  onToggleStableVolume,
  naturalScroll,
  onToggleNaturalScroll,
  audioDelayMs,
  onChangeAudioDelayMs,
  theme,
  onChangeTheme,
  appearance,
  onChangeAppearance,
  onResetAppearance,
  initialTab,
  subtitleStyle,
  onChangeSubtitleStyle,
  subtitleDelay,
  onChangeSubtitleDelay,
  onSearchOnlineSubtitles,
  onGenerateAutoSubtitles,
  isGeneratingSubs = false,
  autoSubStatus,
  abLoop,
  currentTime,
  hasMedia,
  onSetPointA,
  onSetPointB,
  onClearABLoop,
  sleepTimerMode,
  sleepRemainingSec,
  onSetSleepTimer,
}) => {
  const [tab, setTab] = useState<TabId>(initialTab ?? 'audio');
  const [autoSubLang, setAutoSubLang] = useState<string>('auto');
  const wallpaperInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open && initialTab) setTab(initialTab);
  }, [open, initialTab]);

  if (!open) return null;

  const handleWallpaperPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeAppearance({ ...appearance, wallpaperDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <aside
      className="studio-panel"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="drawer-header">
        <div className="studio-title-wrap">
          <Sparkles size={16} className="accent-icon" />
          <div>
            <h2>Studio</h2>
            <span className="playlist-count">Audio, Video & Subtitles</span>
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close Studio">
          <X size={18} />
        </button>
      </div>

      <div className="studio-tabs">
        <button
          className={`studio-tab ${tab === 'audio' ? 'is-active' : ''}`}
          onClick={() => setTab('audio')}
        >
          <Volume2 size={14} />
          <span>Audio EQ</span>
        </button>
        <button
          className={`studio-tab ${tab === 'video' ? 'is-active' : ''}`}
          onClick={() => setTab('video')}
        >
          <Sliders size={14} />
          <span>Video</span>
        </button>
        <button
          className={`studio-tab ${tab === 'subs' ? 'is-active' : ''}`}
          onClick={() => setTab('subs')}
        >
          <Subtitles size={14} />
          <span>Style</span>
        </button>
      </div>

      <div className="studio-body">
        {tab === 'audio' && (
          <div className="studio-section-stack">
            {audioTracks.length > 1 && (
              <div className="studio-card">
                <div className="studio-card-head">
                  <span>Audio Track</span>
                  <span className="value-badge">{audioTracks.length} tracks</span>
                </div>
                <div className="preset-grid">
                  {audioTracks.map((tr) => (
                    <button
                      key={tr.index}
                      className={`preset-chip ${activeAudioTrackIndex === tr.index ? 'is-active' : ''}`}
                      onClick={() => onSelectAudioTrack(tr.index)}
                      title={`${tr.title} (${tr.codec})`}
                    >
                      {tr.language !== 'und' ? tr.language.toUpperCase() : `Track ${tr.index + 1}`} · {tr.codec}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="studio-card">
              <div className="studio-card-head">
                <span>Volume Boost</span>
                <span className="value-badge">{Math.round(audioBoost * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={audioBoost}
                onChange={(e) => onChangeAudioBoost(parseFloat(e.target.value))}
                className="studio-range"
              />
              <div className="range-labels">
                <span>50%</span>
                <span>100%</span>
                <span>200%</span>
              </div>
              <label className="toggle-row" style={{ paddingTop: 4 }}>
                <span>Stable Volume</span>
                <button
                  className={`toggle-pill ${stableVolume ? 'is-on' : ''}`}
                  onClick={() => onToggleStableVolume(!stableVolume)}
                >
                  {stableVolume ? 'On' : 'Off'}
                </button>
              </label>

              <div className="slider-row" style={{ paddingTop: 6 }}>
                <div className="slider-row-head">
                  <span>Audio Delay (J / K)</span>
                  <span className="value-badge">
                    {audioDelayMs > 0 ? `+${audioDelayMs}ms` : `${audioDelayMs}ms`}
                  </span>
                </div>
                <div className="preset-grid three-col">
                  <button
                    className="preset-chip"
                    onClick={() => onChangeAudioDelayMs(Math.max(-2000, audioDelayMs - 50))}
                  >
                    −50ms
                  </button>
                  <button
                    className="preset-chip"
                    onClick={() => onChangeAudioDelayMs(0)}
                  >
                    Reset
                  </button>
                  <button
                    className="preset-chip"
                    onClick={() => onChangeAudioDelayMs(Math.min(2000, audioDelayMs + 50))}
                  >
                    +50ms
                  </button>
                </div>
              </div>
            </div>

            <div className="studio-card">
              <div className="studio-card-head">
                <span>10-Band Equalizer</span>
                <button
                  className={`toggle-pill ${eqEnabled ? 'is-on' : ''}`}
                  onClick={() => onToggleEq(!eqEnabled)}
                >
                  {eqEnabled ? 'On' : 'Off'}
                </button>
              </div>

              <div className="preset-grid">
                {EQ_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    className={`preset-chip ${eqPresetId === p.id && eqEnabled ? 'is-active' : ''}`}
                    onClick={() => {
                      onToggleEq(true);
                      onSelectEqPreset(p.id);
                    }}
                  >
                    {p.name}
                  </button>
                ))}
              </div>

              <div className={`eq-bands ${!eqEnabled ? 'is-disabled' : ''}`}>
                {EQ_BANDS.map((freq, idx) => (
                  <div key={freq} className="eq-band">
                    <div className="eq-slider-wrap">
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={1}
                        value={eqGains[idx] ?? 0}
                        onChange={(e) => onChangeEqBand(idx, parseInt(e.target.value, 10))}
                        className="eq-vertical-slider"
                        aria-label={`${freq} Hz`}
                      />
                    </div>
                    <span className="eq-label">{formatBandLabel(freq)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'video' && (
          <div className="studio-section-stack">
            <div className="studio-card">
              <div className="studio-card-head">
                <span>Color & Picture</span>
                <button className="text-reset-btn" onClick={onResetVideoAdjustments}>
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
              </div>

              <label className="slider-row">
                <div className="slider-row-head">
                  <span>Brightness</span>
                  <span className="value-badge">{Math.round(videoAdjustments.brightness * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.8}
                  step={0.05}
                  value={videoAdjustments.brightness}
                  onChange={(e) =>
                    onChangeVideoAdjustments({
                      ...videoAdjustments,
                      brightness: parseFloat(e.target.value),
                    })
                  }
                  className="studio-range"
                />
              </label>

              <label className="slider-row">
                <div className="slider-row-head">
                  <span>Contrast</span>
                  <span className="value-badge">{Math.round(videoAdjustments.contrast * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.8}
                  step={0.05}
                  value={videoAdjustments.contrast}
                  onChange={(e) =>
                    onChangeVideoAdjustments({
                      ...videoAdjustments,
                      contrast: parseFloat(e.target.value),
                    })
                  }
                  className="studio-range"
                />
              </label>

              <label className="slider-row">
                <div className="slider-row-head">
                  <span>Saturation</span>
                  <span className="value-badge">{Math.round(videoAdjustments.saturation * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={videoAdjustments.saturation}
                  onChange={(e) =>
                    onChangeVideoAdjustments({
                      ...videoAdjustments,
                      saturation: parseFloat(e.target.value),
                    })
                  }
                  className="studio-range"
                />
              </label>
            </div>

            <div className="studio-card">
              <div className="studio-card-head">
                <span>Aspect Ratio (A)</span>
              </div>
              <div className="preset-grid three-col">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'cover', label: 'Fill' },
                    { id: '16:9', label: '16:9' },
                    { id: '21:9', label: '21:9' },
                    { id: '4:3', label: '4:3' },
                    { id: '1:1', label: '1:1' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    className={`preset-chip ${videoAdjustments.aspectRatio === opt.id ? 'is-active' : ''}`}
                    onClick={() =>
                      onChangeVideoAdjustments({ ...videoAdjustments, aspectRatio: opt.id })
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="studio-card-head" style={{ paddingTop: 4 }}>
                <span>Crop / Zoom (C)</span>
                <span className="value-badge">{Math.round(videoAdjustments.zoom * 100)}%</span>
              </div>
              <div className="preset-grid four-col">
                {[1, 1.15, 1.25, 1.33].map((z) => (
                  <button
                    key={z}
                    className={`preset-chip ${videoAdjustments.zoom === z ? 'is-active' : ''}`}
                    onClick={() =>
                      onChangeVideoAdjustments({ ...videoAdjustments, zoom: z })
                    }
                  >
                    {Math.round(z * 100)}%
                  </button>
                ))}
              </div>
              <button
                className={`studio-action-btn ${videoAdjustments.mirror ? 'is-active' : ''}`}
                onClick={() =>
                  onChangeVideoAdjustments({
                    ...videoAdjustments,
                    mirror: !videoAdjustments.mirror,
                  })
                }
              >
                <FlipHorizontal size={15} />
                <span>{videoAdjustments.mirror ? 'Mirrored Horizontally' : 'Mirror Video'}</span>
              </button>

              <button
                className={`studio-action-btn ${videoAdjustments.rotation !== 0 ? 'is-active' : ''}`}
                onClick={() =>
                  onChangeVideoAdjustments({
                    ...videoAdjustments,
                    rotation: (videoAdjustments.rotation + 90) % 360,
                  })
                }
              >
                <RotateCw size={15} />
                <span>Rotate Video ({videoAdjustments.rotation}°)</span>
              </button>

              <label className="toggle-row" style={{ paddingTop: 4 }}>
                <span>Ambient Mode Glow</span>
                <button
                  className={`toggle-pill ${ambientMode ? 'is-on' : ''}`}
                  onClick={() => onToggleAmbientMode(!ambientMode)}
                >
                  {ambientMode ? 'On' : 'Off'}
                </button>
              </label>

              <label className="toggle-row" style={{ paddingTop: 4 }}>
                <span>Invert Scroll (Natural)</span>
                <button
                  className={`toggle-pill ${naturalScroll ? 'is-on' : ''}`}
                  onClick={() => onToggleNaturalScroll(!naturalScroll)}
                >
                  {naturalScroll ? 'On' : 'Off'}
                </button>
              </label>
            </div>

            <div className="studio-card">
              <div className="studio-card-head">
                <span className="inline-icon-label">
                  <Moon size={13} />
                  Sleep Timer
                </span>
                {sleepRemainingSec !== null && (
                  <span className="value-badge">{formatTime(sleepRemainingSec)}</span>
                )}
              </div>
              <div className="preset-grid three-col">
                {(
                  [
                    { id: null, label: 'Off' },
                    { id: 15, label: '15m' },
                    { id: 30, label: '30m' },
                    { id: 45, label: '45m' },
                    { id: 60, label: '60m' },
                    { id: 'end', label: 'End' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={String(opt.id)}
                    className={`preset-chip ${sleepTimerMode === opt.id ? 'is-active' : ''}`}
                    onClick={() => onSetSleepTimer(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="studio-card">
              <div className="studio-card-head">
                <span className="inline-icon-label">
                  <Repeat size={13} />
                  A–B Loop
                </span>
                {(abLoop.a !== null || abLoop.b !== null) && (
                  <button className="text-reset-btn" onClick={onClearABLoop}>
                    Clear
                  </button>
                )}
              </div>
              <div className="ab-buttons">
                <button
                  className={`preset-chip ${abLoop.a !== null ? 'is-active' : ''}`}
                  onClick={onSetPointA}
                  disabled={!hasMedia}
                >
                  A: {abLoop.a !== null ? formatTime(abLoop.a) : formatTime(currentTime)}
                </button>
                <button
                  className={`preset-chip ${abLoop.b !== null ? 'is-active' : ''}`}
                  onClick={onSetPointB}
                  disabled={!hasMedia || abLoop.a === null}
                >
                  B: {abLoop.b !== null ? formatTime(abLoop.b) : 'Set'}
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'subs' && (
          <div className="studio-section-stack">
            <div className="studio-card">
              <div className="studio-card-head">
                <span>Customise OpenPlay</span>
                <button className="text-reset-btn" onClick={onResetAppearance}>
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
              </div>
              <div className="theme-grid">
                {THEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    className={`theme-chip ${theme === opt.id ? 'is-active' : ''}`}
                    onClick={() => onChangeTheme(opt.id)}
                  >
                    <span
                      className="theme-swatch"
                      style={{
                        background: opt.bg,
                        borderColor: opt.accent,
                      }}
                    >
                      <span className="theme-swatch-dot" style={{ background: opt.accent }} />
                    </span>
                    <span className="theme-chip-label">{opt.name}</span>
                  </button>
                ))}
              </div>

              <div className="slider-row">
                <div className="slider-row-head">
                  <span>Accent Color</span>
                  <input
                    type="color"
                    value={appearance.accentColor ?? THEME_OPTIONS.find((t) => t.id === theme)?.accent ?? '#ff0033'}
                    onChange={(e) => onChangeAppearance({ ...appearance, accentColor: e.target.value })}
                    className="color-picker-input"
                    title="Pick any custom accent color"
                  />
                </div>
                <div className="accent-swatch-row">
                  {ACCENT_SWATCHES.map((hex) => {
                    const active = (appearance.accentColor ?? THEME_OPTIONS.find((t) => t.id === theme)?.accent) === hex;
                    return (
                      <button
                        key={hex}
                        className={`accent-dot-btn ${active ? 'is-active' : ''}`}
                        style={{ background: hex }}
                        onClick={() => onChangeAppearance({ ...appearance, accentColor: hex })}
                        aria-label={`Accent ${hex}`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="studio-card">
              <div className="studio-card-head">
                <span>Home Wallpaper</span>
              </div>
              <input
                ref={wallpaperInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleWallpaperPick}
              />
              <div className="preset-grid">
                <button
                  className="preset-chip"
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                  onClick={() => wallpaperInputRef.current?.click()}
                >
                  <ImagePlus size={13} />
                  <span>Choose Image</span>
                </button>
                <button
                  className="preset-chip"
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                  onClick={() => onChangeAppearance({ ...appearance, wallpaperDataUrl: null })}
                  disabled={!appearance.wallpaperDataUrl}
                >
                  <Trash2 size={13} />
                  <span>Remove</span>
                </button>
              </div>
              <div className="toggle-list">
                <label className="toggle-row">
                  <span>Show Continue Watching</span>
                  <button
                    className={`toggle-pill ${appearance.showContinueWatching ? 'is-on' : ''}`}
                    onClick={() =>
                      onChangeAppearance({
                        ...appearance,
                        showContinueWatching: !appearance.showContinueWatching,
                      })
                    }
                  >
                    {appearance.showContinueWatching ? 'On' : 'Off'}
                  </button>
                </label>
                <label className="toggle-row">
                  <span>Show Drop Hint</span>
                  <button
                    className={`toggle-pill ${appearance.showDropHint ? 'is-on' : ''}`}
                    onClick={() =>
                      onChangeAppearance({
                        ...appearance,
                        showDropHint: !appearance.showDropHint,
                      })
                    }
                  >
                    {appearance.showDropHint ? 'On' : 'Off'}
                  </button>
                </label>
              </div>
            </div>

            <div className="studio-card">
              <div className="studio-card-head">
                <span>Subtitle Size</span>
              </div>
              <div className="preset-grid four-col">
                {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
                  <button
                    key={sz}
                    className={`preset-chip ${subtitleStyle.size === sz ? 'is-active' : ''}`}
                    onClick={() => onChangeSubtitleStyle({ ...subtitleStyle, size: sz })}
                  >
                    {sz.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="studio-card-head" style={{ paddingTop: 6 }}>
                <span>Subtitle Color</span>
              </div>
              <div className="preset-grid four-col">
                {(
                  [
                    { label: 'White', value: '#ffffff' },
                    { label: 'Yellow', value: '#ffe600' },
                    { label: 'Cyan', value: '#38bdf8' },
                    { label: 'Green', value: '#4ade80' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.value}
                    className={`preset-chip ${(subtitleStyle.color ?? '#ffffff') === c.value ? 'is-active' : ''}`}
                    onClick={() => onChangeSubtitleStyle({ ...subtitleStyle, color: c.value })}
                    style={{ color: c.value }}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <div className="studio-card-head" style={{ paddingTop: 6 }}>
                <span>Subtitle Font</span>
              </div>
              <div className="preset-grid three-col">
                {(
                  [
                    { id: 'sans', label: 'Sans' },
                    { id: 'serif', label: 'Serif' },
                    { id: 'mono', label: 'Mono' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    className={`preset-chip ${(subtitleStyle.font ?? 'sans') === f.id ? 'is-active' : ''}`}
                    onClick={() => onChangeSubtitleStyle({ ...subtitleStyle, font: f.id })}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <select
                  aria-label="Auto-subtitle language"
                  value={autoSubLang}
                  onChange={(e) => setAutoSubLang(e.target.value)}
                  disabled={isGeneratingSubs}
                  className="preset-chip"
                  style={{ minWidth: 112, textAlign: 'left' }}
                >
                  <option value="auto">Auto Detect</option>
                  <option value="en">English</option>
                  <option value="ta">Tamil (தமிழ்)</option>
                  <option value="hi">Hindi</option>
                  <option value="ml">Malayalam</option>
                  <option value="te">Telugu</option>
                  <option value="kn">Kannada</option>
                  <option value="es">Spanish</option>
                  <option value="fr">French</option>
                  <option value="de">German</option>
                  <option value="pt">Portuguese</option>
                  <option value="it">Italian</option>
                  <option value="ru">Russian</option>
                  <option value="ja">Japanese</option>
                  <option value="ko">Korean</option>
                  <option value="zh">Chinese</option>
                  <option value="ar">Arabic</option>
                  <option value="tr">Turkish</option>
                  <option value="id">Indonesian</option>
                  <option value="vi">Vietnamese</option>
                </select>
                <button
                  className="studio-action-btn"
                  style={{ flex: 1 }}
                  onClick={() => onGenerateAutoSubtitles(autoSubLang)}
                  disabled={!hasMedia || isGeneratingSubs}
                >
                  <span>
                    {isGeneratingSubs
                      ? autoSubStatus || 'Generating…'
                      : 'Auto-Subtitles (tinyasr)'}
                  </span>
                </button>
              </div>
              <button
                className="studio-action-btn"
                style={{ marginTop: 6 }}
                onClick={onSearchOnlineSubtitles}
              >
                <span>Search Online Subtitles (OpenSubtitles)</span>
              </button>
              <label className="slider-row" style={{ marginTop: 8 }}>
                <div className="slider-row-head">
                  <span>Subtitle Position (Bottom Offset)</span>
                  <span className="value-badge">{subtitleStyle.bottomOffset ?? 0}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={120}
                  step={4}
                  value={subtitleStyle.bottomOffset ?? 0}
                  onChange={(e) =>
                    onChangeSubtitleStyle({
                      ...subtitleStyle,
                      bottomOffset: parseInt(e.target.value, 10),
                    })
                  }
                  className="studio-range"
                />
              </label>
            </div>

            <div className="studio-card">
              <div className="studio-card-head">
                <span>Background Opacity</span>
                <span className="value-badge">{Math.round(subtitleStyle.bgOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={subtitleStyle.bgOpacity}
                onChange={(e) =>
                  onChangeSubtitleStyle({
                    ...subtitleStyle,
                    bgOpacity: parseFloat(e.target.value),
                  })
                }
                className="studio-range"
              />
            </div>

            <div className="studio-card">
              <div className="studio-card-head">
                <span>Subtitle Delay (G / H)</span>
                <span className="value-badge">
                  {Math.round(subtitleDelay * 1000) > 0
                    ? `+${Math.round(subtitleDelay * 1000)}ms`
                    : `${Math.round(subtitleDelay * 1000)}ms`}
                </span>
              </div>
              <div className="preset-grid three-col">
                <button
                  className="preset-chip"
                  onClick={() => onChangeSubtitleDelay(Math.round((subtitleDelay - 0.05) * 1000) / 1000)}
                >
                  −50ms
                </button>
                <button
                  className="preset-chip"
                  onClick={() => onChangeSubtitleDelay(0)}
                >
                  Reset
                </button>
                <button
                  className="preset-chip"
                  onClick={() => onChangeSubtitleDelay(Math.round((subtitleDelay + 0.05) * 1000) / 1000)}
                >
                  +50ms
                </button>
              </div>
              <div className="preset-grid">
                <button
                  className="preset-chip"
                  onClick={() => onChangeSubtitleDelay(Math.round((subtitleDelay - 0.5) * 1000) / 1000)}
                >
                  −500ms
                </button>
                <button
                  className="preset-chip"
                  onClick={() => onChangeSubtitleDelay(Math.round((subtitleDelay + 0.5) * 1000) / 1000)}
                >
                  +500ms
                </button>
              </div>
            </div>

            <div className="subtitle-preview-box">
              <span
                className="subtitle-preview-sample"
                style={{
                  fontSize:
                    subtitleStyle.size === 'sm'
                      ? '12px'
                      : subtitleStyle.size === 'md'
                        ? '15px'
                        : subtitleStyle.size === 'lg'
                          ? '18px'
                          : '21px',
                  background: `rgba(0, 0, 0, ${subtitleStyle.bgOpacity})`,
                  color: subtitleStyle.color ?? '#ffffff',
                  fontFamily:
                    subtitleStyle.font === 'serif'
                      ? 'Georgia, "Times New Roman", serif'
                      : subtitleStyle.font === 'mono'
                        ? '"SF Mono", ui-monospace, Menlo, monospace'
                        : 'var(--font)',
                }}
              >
                Sample subtitle appearance
              </span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
