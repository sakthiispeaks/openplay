import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FolderSearch,
  Loader2,
  Play,
  Scissors,
  X,
} from 'lucide-react';
import { MediaItem } from '../types';
import { formatTime, stripExtension } from '../utils/format';

interface ClipDrawerProps {
  open: boolean;
  onClose: () => void;
  currentMedia: MediaItem | null;
  currentTime: number;
  duration: number;
  clipStart: number;
  clipEnd: number;
  onChangeStart: (t: number) => void;
  onChangeEnd: (t: number) => void;
  onSeekTo: (t: number) => void;
  onNotify: (msg: string) => void;
}

export const ClipDrawer: React.FC<ClipDrawerProps> = ({
  open,
  onClose,
  currentMedia,
  currentTime,
  duration,
  clipStart,
  clipEnd,
  onChangeStart,
  onChangeEnd,
  onSeekTo,
  onNotify,
}) => {
  const [mode, setMode] = useState<'fast' | 'accurate'>('accurate');
  const [exporting, setExporting] = useState(false);
  const [lastSavedPath, setLastSavedPath] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const safeDur = Math.max(duration, 0);
  const validRange = safeDur > 0 && clipEnd > clipStart;
  const clipDuration = validRange ? clipEnd - clipStart : 0;
  const startPct = safeDur > 0 ? Math.min(100, Math.max(0, (clipStart / safeDur) * 100)) : 0;
  const widthPct = safeDur > 0 ? Math.min(100 - startPct, Math.max(0, (clipDuration / safeDur) * 100)) : 0;

  const handleExport = async () => {
    if (!currentMedia?.path || !window.openplay || !validRange) return;
    setErrorMsg(null);
    setLastSavedPath(null);

    const base = stripExtension(currentMedia.name).replace(/[^\w.-]+/g, '_');
    const suggested = `${base}_clip_${Math.floor(clipStart)}s-${Math.floor(clipEnd)}s.mp4`;
    const outputPath = await window.openplay.saveClipDialog(suggested);
    if (!outputPath) return;

    setExporting(true);
    try {
      const res = await window.openplay.exportClip({
        inputPath: currentMedia.path,
        outputPath,
        startSeconds: clipStart,
        endSeconds: clipEnd,
        mode,
      });
      if (res.ok) {
        setLastSavedPath(outputPath);
        onNotify(`Clip exported (${formatTime(clipDuration)})`);
      } else {
        setErrorMsg(res.error || 'Failed to export clip');
      }
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setExporting(false);
    }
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
          <Scissors size={16} className="accent-icon" />
          <div>
            <h2>Clip Cutter</h2>
            <span className="playlist-count">Trim & export any segment</span>
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close Clip Cutter">
          <X size={18} />
        </button>
      </div>

      <div className="studio-body">
        {!currentMedia ? (
          <div className="playlist-empty">
            Open a video or audio file to trim and export a clip.
          </div>
        ) : (
          <div className="studio-section-stack">
            {/* Visual mini timeline */}
            <div className="studio-card">
              <div className="studio-card-head">
                <span>Selected Segment</span>
                <span className="value-badge accent-badge">{formatTime(clipDuration)}</span>
              </div>
              <div className="clip-timeline">
                <div
                  className="clip-timeline-selection"
                  style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                />
                {safeDur > 0 && (
                  <div
                    className="clip-timeline-playhead"
                    style={{ left: `${Math.min(100, Math.max(0, (currentTime / safeDur) * 100))}%` }}
                  />
                )}
              </div>
              <div className="range-labels">
                <span>In: {formatTime(clipStart)}</span>
                <span>Out: {formatTime(clipEnd)}</span>
              </div>
            </div>

            {/* Start / End controls */}
            <div className="studio-card">
              <div className="slider-row">
                <div className="slider-row-head">
                  <span>Start (In)</span>
                  <div className="clip-inline-actions">
                    <button
                      className="mini-chip"
                      onClick={() => onChangeStart(Math.min(currentTime, Math.max(0, clipEnd - 0.5)))}
                      title="Set Start to current playback time"
                    >
                      Use {formatTime(currentTime)}
                    </button>
                    <button className="mini-chip" onClick={() => onSeekTo(clipStart)} title="Jump to Start">
                      <Play size={11} />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={safeDur || 1}
                  step={0.1}
                  value={clipStart}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    onChangeStart(Math.min(val, Math.max(0, clipEnd - 0.5)));
                  }}
                  className="studio-range"
                  disabled={safeDur <= 0}
                />
              </div>

              <div className="slider-row">
                <div className="slider-row-head">
                  <span>End (Out)</span>
                  <div className="clip-inline-actions">
                    <button
                      className="mini-chip"
                      onClick={() => onChangeEnd(Math.max(currentTime, Math.min(safeDur, clipStart + 0.5)))}
                      title="Set End to current playback time"
                    >
                      Use {formatTime(currentTime)}
                    </button>
                    <button className="mini-chip" onClick={() => onSeekTo(clipEnd)} title="Jump to End">
                      <Play size={11} />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={safeDur || 1}
                  step={0.1}
                  value={clipEnd}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    onChangeEnd(Math.max(val, Math.min(safeDur, clipStart + 0.5)));
                  }}
                  className="studio-range"
                  disabled={safeDur <= 0}
                />
              </div>
            </div>

            {/* Export Mode */}
            <div className="studio-card">
              <div className="studio-card-head">
                <span>Cut Mode</span>
              </div>
              <div className="preset-grid">
                <button
                  className={`preset-chip ${mode === 'fast' ? 'is-active' : ''}`}
                  onClick={() => setMode('fast')}
                >
                  Fast (Lossless)
                </button>
                <button
                  className={`preset-chip ${mode === 'accurate' ? 'is-active' : ''}`}
                  onClick={() => setMode('accurate')}
                >
                  Exact (MP4)
                </button>
              </div>
              <p className="clip-hint">
                {mode === 'fast'
                  ? 'Instant stream copy without re-encoding (cuts at nearest keyframe).'
                  : 'Frame-accurate H.264/AAC export that plays everywhere.'}
              </p>

              <button
                className="btn-primary clip-export-btn"
                onClick={handleExport}
                disabled={exporting || !validRange || !currentMedia.path}
              >
                {exporting ? <Loader2 size={16} className="spin-icon" /> : <Download size={16} />}
                <span>{exporting ? 'Exporting clip…' : 'Export Clip'}</span>
              </button>

              {errorMsg && <div className="clip-error">{errorMsg}</div>}

              {lastSavedPath && (
                <div className="clip-success">
                  <div className="clip-success-row">
                    <CheckCircle2 size={14} />
                    <span>Saved successfully</span>
                  </div>
                  <button
                    className="mini-btn"
                    onClick={() => window.openplay?.showItemInFolder(lastSavedPath)}
                  >
                    <FolderSearch size={13} />
                    <span>Show in folder</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
