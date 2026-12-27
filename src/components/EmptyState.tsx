import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Coffee,
  Download,
  FileVideo,
  Film,
  FolderOpen,
  Globe,
  Heart,
  Image as ImageIcon,
  LayoutGrid,
  Library,
  List,
  ListMusic,
  Music,
  Pencil,
  Play,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { CustomAppearance, MediaItem, RecentMediaItem } from '../types';
import { formatTime } from '../utils/format';
import { OpenPlayLogo } from './OpenPlayLogo';

type SidebarSection = 'playlist' | 'library' | 'videos' | 'music' | 'downloads' | 'screenshots';

interface SystemMediaItem {
  id: string;
  name: string;
  path: string;
  url: string;
  ext: string;
  kind: 'video' | 'audio' | 'image';
}

interface EmptyStateProps {
  isDragging: boolean;
  recentItems: RecentMediaItem[];
  playlist: MediaItem[];
  appearance: CustomAppearance;
  mediaServerPort: number;
  favorites: string[];
  onToggleFavorite: (key: string) => void;
  onOpenFiles: () => void;
  onOpenFolder: () => void;
  onPlayRecent: (item: RecentMediaItem) => void;
  onPlayPlaylistIndex: (index: number) => void;
  onPlaySystemMedia: (items: MediaItem[], index: number) => void;
  onClearRecent: () => void;
  onOpenCustomise: () => void;
  onOpenNetworkStream: () => void;
}

const SECTION_LABELS: Record<SidebarSection, string> = {
  playlist: 'Playlist',
  library: 'Media Library',
  videos: 'My Videos',
  music: 'My Music',
  downloads: 'Downloads',
  screenshots: 'My Pictures',
};

export const EmptyState: React.FC<EmptyStateProps> = ({
  isDragging,
  recentItems,
  playlist,
  appearance,
  mediaServerPort,
  favorites,
  onToggleFavorite,
  onOpenFiles,
  onOpenFolder,
  onPlayRecent,
  onPlayPlaylistIndex,
  onPlaySystemMedia,
  onClearRecent,
  onOpenCustomise,
  onOpenNetworkStream,
}) => {
  const [activeSection, setActiveSection] = useState<SidebarSection>('playlist');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [systemItems, setSystemItems] = useState<SystemMediaItem[]>([]);
  const [isLoadingSystem, setIsLoadingSystem] = useState(false);

  const hasWallpaper = Boolean(appearance.wallpaperDataUrl);

  useEffect(() => {
    if (
      activeSection !== 'videos' &&
      activeSection !== 'music' &&
      activeSection !== 'downloads' &&
      activeSection !== 'screenshots'
    ) {
      return;
    }

    let cancelled = false;
    setIsLoadingSystem(true);
    setSystemItems([]);

    window.openplay
      ?.listSystemMedia(activeSection)
      .then((res) => {
        if (!cancelled) setSystemItems(res ?? []);
      })
      .catch(() => {
        if (!cancelled) setSystemItems([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSystem(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSection]);

  const query = searchQuery.trim().toLowerCase();

  const filteredPlaylist = useMemo(
    () =>
      query
        ? playlist.filter((item) => item.name.toLowerCase().includes(query))
        : playlist,
    [playlist, query]
  );

  const filteredRecent = useMemo(() => {
    const base = favoritesOnly
      ? recentItems.filter((item) => favorites.includes(item.path || item.name))
      : recentItems;
    return query
      ? base.filter((item) => item.name.toLowerCase().includes(query))
      : base;
  }, [recentItems, query, favoritesOnly, favorites]);

  const filteredSystem = useMemo(
    () =>
      query
        ? systemItems.filter((item) => item.name.toLowerCase().includes(query))
        : systemItems,
    [systemItems, query]
  );

  return (
    <div
      className={`empty-state vlc-shell ${isDragging ? 'is-dragging' : ''} ${hasWallpaper ? 'has-wallpaper' : ''}`}
      style={
        hasWallpaper
          ? {
              backgroundImage: `linear-gradient(rgba(0, 0, 0, 0.48), rgba(0, 0, 0, 0.64)), url("${appearance.wallpaperDataUrl}")`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : undefined
      }
    >
      {/* VLC-style left sidebar */}
      <aside className="vlc-sidebar" aria-label="Media Library Sidebar">
        <div className="vlc-sidebar-group">
          <div className="vlc-sidebar-heading">Library</div>
          <button
            className={`vlc-sidebar-item ${activeSection === 'playlist' ? 'is-active' : ''}`}
            onClick={() => setActiveSection('playlist')}
          >
            <ListMusic size={15} />
            <span>Playlist</span>
          </button>
          <button
            className={`vlc-sidebar-item ${activeSection === 'library' ? 'is-active' : ''}`}
            onClick={() => setActiveSection('library')}
          >
            <Library size={15} />
            <span>Media Library</span>
          </button>
        </div>

        <div className="vlc-sidebar-group">
          <div className="vlc-sidebar-heading">My Computer</div>
          <button
            className={`vlc-sidebar-item ${activeSection === 'videos' ? 'is-active' : ''}`}
            onClick={() => setActiveSection('videos')}
          >
            <Film size={15} />
            <span>My Videos</span>
          </button>
          <button
            className={`vlc-sidebar-item ${activeSection === 'music' ? 'is-active' : ''}`}
            onClick={() => setActiveSection('music')}
          >
            <Music size={15} />
            <span>My Music</span>
          </button>
          <button
            className={`vlc-sidebar-item ${activeSection === 'downloads' ? 'is-active' : ''}`}
            onClick={() => setActiveSection('downloads')}
          >
            <Download size={15} />
            <span>Downloads</span>
          </button>
          <button
            className={`vlc-sidebar-item ${activeSection === 'screenshots' ? 'is-active' : ''}`}
            onClick={() => setActiveSection('screenshots')}
          >
            <ImageIcon size={15} />
            <span>My Pictures</span>
          </button>
        </div>

        <div className="vlc-sidebar-group">
          <div className="vlc-sidebar-heading">Network</div>
          <button
            className="vlc-sidebar-item"
            onClick={onOpenNetworkStream}
            title="Open Network Stream URL (Cmd+N)"
          >
            <Globe size={15} />
            <span>Open Stream…</span>
          </button>
        </div>

        <div className="vlc-sidebar-footer">
          <button
            className="vlc-donate-btn"
            onClick={() => window.openplay?.openExternal('https://buymeacoffee.com/sakthiispeaks')}
            title="Support OpenPlay on Buy Me a Coffee"
          >
            <Coffee size={14} />
            <span>Buy me a coffee</span>
          </button>
        </div>
      </aside>

      {/* Main content pane */}
      <div className="vlc-main-pane">
        <div className="vlc-pane-header">
          <h2 className="vlc-pane-title">{SECTION_LABELS[activeSection]}</h2>
          <div className="vlc-pane-controls">
            {(activeSection === 'videos' || activeSection === 'downloads') && (
              <div className="vlc-view-toggle" role="group" aria-label="View mode">
                <button
                  className={`vlc-view-btn ${viewMode === 'list' ? 'is-active' : ''}`}
                  onClick={() => setViewMode('list')}
                  title="List View"
                  aria-label="List View"
                >
                  <List size={14} />
                </button>
                <button
                  className={`vlc-view-btn ${viewMode === 'grid' ? 'is-active' : ''}`}
                  onClick={() => setViewMode('grid')}
                  title="Grid View"
                  aria-label="Grid View"
                >
                  <LayoutGrid size={14} />
                </button>
              </div>
            )}
            <div className="vlc-search-wrap">
              <Search size={13} className="vlc-search-icon" />
              <input
                type="search"
                className="vlc-search-input"
                placeholder="Search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search library"
              />
            </div>
          </div>
        </div>

        <div className="vlc-pane-body">
          {activeSection === 'playlist' && filteredPlaylist.length === 0 && !query && (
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
          )}

          {activeSection === 'playlist' && filteredPlaylist.length > 0 && (
            <div className="vlc-file-list">
              {filteredPlaylist.map((item) => {
                const origIndex = playlist.findIndex((p) => p.id === item.id);
                return (
                  <button
                    key={item.id}
                    className="vlc-file-row"
                    onClick={() => onPlayPlaylistIndex(origIndex >= 0 ? origIndex : 0)}
                  >
                    <span className="vlc-file-icon">
                      {item.kind === 'audio' ? <Music size={15} /> : <FileVideo size={15} />}
                    </span>
                    <span className="vlc-file-name" title={item.name}>
                      {item.name}
                    </span>
                    <span className="vlc-file-ext">{item.ext.toUpperCase()}</span>
                    <Play size={13} className="vlc-file-play" />
                  </button>
                );
              })}
            </div>
          )}

          {activeSection === 'playlist' && query && filteredPlaylist.length === 0 && (
            <div className="vlc-empty-note">No playlist items matching “{searchQuery}”.</div>
          )}

          {activeSection === 'library' && (
            <section className="recent-section vlc-library-section">
              <div className="recent-header">
                <div className="recent-title">
                  <Clock size={14} />
                  <span>Continue Watching</span>
                </div>
                {recentItems.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <button
                      className={`text-reset-btn ${favoritesOnly ? 'is-active' : ''}`}
                      onClick={() => setFavoritesOnly((f) => !f)}
                      style={favoritesOnly ? { color: 'var(--accent)' } : undefined}
                    >
                      <Heart size={12} fill={favoritesOnly ? 'currentColor' : 'none'} />
                      <span>{favoritesOnly ? 'Favorites' : 'All'}</span>
                    </button>
                    <button className="text-reset-btn" onClick={onClearRecent}>
                      <Trash2 size={12} />
                      <span>Clear history</span>
                    </button>
                  </div>
                )}
              </div>
              {filteredRecent.length === 0 ? (
                <div className="vlc-empty-note">
                  {query
                    ? `No library items matching “${searchQuery}”.`
                    : 'Your recently played videos and audio will appear here.'}
                </div>
              ) : (
                <div className="recent-grid">
                  {filteredRecent.slice(0, 18).map((item) => {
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
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleFavorite(item.path || item.name);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.stopPropagation();
                                  onToggleFavorite(item.path || item.name);
                                }
                              }}
                              title={favorites.includes(item.path || item.name) ? 'Remove from Favorites' : 'Add to Favorites'}
                              style={{
                                color: favorites.includes(item.path || item.name) ? 'var(--accent)' : 'rgba(255,255,255,0.4)',
                                cursor: 'pointer',
                              }}
                            >
                              <Heart size={13} fill={favorites.includes(item.path || item.name) ? 'currentColor' : 'none'} />
                            </span>
                            <span className="recent-ext">{item.ext.toUpperCase()}</span>
                          </div>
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
              )}
            </section>
          )}

          {(activeSection === 'videos' ||
            activeSection === 'music' ||
            activeSection === 'downloads') && (
            <>
              {isLoadingSystem ? (
                <div className="vlc-empty-note">Scanning {SECTION_LABELS[activeSection]}…</div>
              ) : filteredSystem.length === 0 ? (
                <div className="vlc-empty-note">
                  {query
                    ? `No files matching “${searchQuery}”.`
                    : `No media files found in ${SECTION_LABELS[activeSection]}.`}
                </div>
              ) : viewMode === 'grid' && activeSection !== 'music' ? (
                <div className="vlc-shots-grid">
                  {filteredSystem.map((item, idx) => (
                    <button
                      key={item.id}
                      className="vlc-shot-card"
                      onClick={() => {
                        const playable: MediaItem[] = filteredSystem
                          .filter((x): x is SystemMediaItem & { kind: 'video' | 'audio' } => x.kind !== 'image')
                          .map((x) => ({
                            id: x.id,
                            name: x.name,
                            path: x.path,
                            url: x.url,
                            ext: x.ext,
                            kind: x.kind,
                          }));
                        onPlaySystemMedia(playable, idx);
                      }}
                    >
                      {mediaServerPort > 0 && item.path ? (
                        <img
                          src={`http://127.0.0.1:${mediaServerPort}/api/thumbnail?path=${encodeURIComponent(item.path)}&t=5`}
                          alt=""
                          loading="lazy"
                        />
                      ) : (
                        <div className="vlc-grid-fallback">
                          <FileVideo size={26} />
                        </div>
                      )}
                      <span className="vlc-shot-name" title={item.name}>
                        {item.name}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="vlc-file-list">
                  {filteredSystem.map((item, idx) => (
                    <button
                      key={item.id}
                      className="vlc-file-row"
                      onClick={() => {
                        const playable: MediaItem[] = filteredSystem
                          .filter((x): x is SystemMediaItem & { kind: 'video' | 'audio' } => x.kind !== 'image')
                          .map((x) => ({
                            id: x.id,
                            name: x.name,
                            path: x.path,
                            url: x.url,
                            ext: x.ext,
                            kind: x.kind,
                          }));
                        onPlaySystemMedia(playable, idx);
                      }}
                    >
                      {activeSection !== 'music' && mediaServerPort > 0 && item.path ? (
                        <img
                          className="vlc-file-thumb"
                          src={`http://127.0.0.1:${mediaServerPort}/api/thumbnail?path=${encodeURIComponent(item.path)}&t=5`}
                          alt=""
                          loading="lazy"
                        />
                      ) : (
                        <span className="vlc-file-icon">
                          {item.kind === 'audio' ? <Music size={15} /> : <FileVideo size={15} />}
                        </span>
                      )}
                      <span className="vlc-file-name" title={item.name}>
                        {item.name}
                      </span>
                      <span className="vlc-file-ext">{item.ext.toUpperCase()}</span>
                      <Play size={13} className="vlc-file-play" />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {activeSection === 'screenshots' && (
            <>
              {isLoadingSystem ? (
                <div className="vlc-empty-note">Loading saved screenshots…</div>
              ) : filteredSystem.length === 0 ? (
                <div className="vlc-empty-note">
                  {query
                    ? `No screenshots matching “${searchQuery}”.`
                    : 'No screenshots yet. Press Shift + S while playing a video to capture a frame.'}
                </div>
              ) : (
                <div className="vlc-shots-grid">
                  {filteredSystem.map((shot) => (
                    <button
                      key={shot.id}
                      className="vlc-shot-card"
                      onClick={() => window.openplay?.showItemInFolder(shot.path)}
                      title={`Show ${shot.name} in Finder`}
                    >
                      <img src={shot.url} alt={shot.name} loading="lazy" />
                      <span className="vlc-shot-name">{shot.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Optional compact Continue Watching preview right under Playlist empty card */}
          {activeSection === 'playlist' &&
            filteredPlaylist.length === 0 &&
            !query &&
            appearance.showContinueWatching &&
            recentItems.length > 0 && (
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
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleFavorite(item.path || item.name);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.stopPropagation();
                                  onToggleFavorite(item.path || item.name);
                                }
                              }}
                              title={favorites.includes(item.path || item.name) ? 'Remove from Favorites' : 'Add to Favorites'}
                              style={{
                                color: favorites.includes(item.path || item.name) ? 'var(--accent)' : 'rgba(255,255,255,0.4)',
                                cursor: 'pointer',
                              }}
                            >
                              <Heart size={13} fill={favorites.includes(item.path || item.name) ? 'currentColor' : 'none'} />
                            </span>
                            <span className="recent-ext">{item.ext.toUpperCase()}</span>
                          </div>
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
    </div>
  );
};
