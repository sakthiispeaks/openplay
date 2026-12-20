import React from 'react';
import { Clock, FileVideo, FolderOpen, Music, Pencil, Trash2, Upload } from 'lucide-react';
import { CustomAppearance, RecentMediaItem } from '../types';
import { formatTime } from '../utils/format';
import { OpenPlayLogo } from './OpenPlayLogo';

interface EmptyStateProps {
  isDragging: boolean;
  recentItems: RecentMediaItem[];
  appearance: CustomAppearance;
  onOpenFiles: () => void;
  onOpenFolder: () => void;
  onPlayRecent: (item: RecentMediaItem) => void;
  onClearRecent: () => void;
  onOpenCustomise: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  isDragging,
  recentItems,
  appearance,
  onOpenFiles,
  onOpenFolder,
  onPlayRecent,
  onClearRecent,
  onOpenCustomise,
}) => {
  const hasWallpaper = Boolean(appearance.wallpaperDataUrl);

  return (
    <div
      className={`empty-state ${isDragging ? 'is-dragging' : ''} ${hasWallpaper ? 'has-wallpaper' : ''}`}
      style={
        hasWallpaper
          ? {
              backgroundImage: `linear-gradient(rgba(0, 0, 0, 0.42), rgba(0, 0, 0, 0.56)), url("${appearance.wallpaperDataUrl}")`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : undefined
      }
    >
      <div className="empty-scroll-wrap">
        <div className="empty-card">
          <div className="empty-icon">
            <OpenPlayLogo size={64} />
          </div>
          <h1 className="empty-brand-title">
            Open<span>Play</span>
          </h1>

          <div className="empty-actions">
            <button className="btn-primary" onClick={onOpenFiles}>
              <Upload size={16} />
              <span>Open Media</span>
            </button>
            <button className="btn-secondary" onClick={onOpenFolder}>
              <FolderOpen size={16} />
              <span>Open Folder</span>
            </button>
          </div>

          {appearance.showDropHint && (
            <div className="empty-hint">Drop a video or audio file anywhere to play</div>
          )}
        </div>

        {appearance.showContinueWatching && recentItems.length > 0 && (
          <section className="recent-section">
            <div className="recent-header">
              <div className="recent-title">
                <Clock size={14} />
                <span>Continue Watching</span>
              </div>
              <button className="text-reset-btn" onClick={onClearRecent}>
                <Trash2 size={12} />
                <span>Clear history</span>
              </button>
            </div>
            <div className="recent-grid">
              {recentItems.slice(0, 6).map((item) => {
                const pct =
                  item.duration > 0
                    ? Math.min(100, Math.max(0, (item.currentTime / item.duration) * 100))
                    : 0;
                return (
                  <button
                    key={item.path || item.name}
                    className="recent-card"
                    onClick={() => onPlayRecent(item)}
                  >
                    <div className="recent-card-top">
                      <div className="recent-icon">
                        {item.kind === 'audio' ? <Music size={18} /> : <FileVideo size={18} />}
                      </div>
                      <span className="recent-ext">{item.ext.toUpperCase()}</span>
                    </div>
                    <div className="recent-name" title={item.name}>
                      {item.name}
                    </div>
                    <div className="recent-meta">
                      {formatTime(item.currentTime)} / {formatTime(item.duration)}
                    </div>
                    <div className="recent-progress-track">
                      <div className="recent-progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Chrome-style bottom-right Customise OpenPlay pill button */}
      <button className="customise-fab" onClick={onOpenCustomise}>
        <Pencil size={13} />
        <span>Customise OpenPlay</span>
      </button>
    </div>
  );
};
