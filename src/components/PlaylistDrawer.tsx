import React from 'react';
import { Bookmark, Download, FileVideo, FolderOpen, Music, Plus, Trash2, X } from 'lucide-react';
import { MediaItem, SceneBookmark } from '../types';
import { formatTime } from '../utils/format';

interface PlaylistDrawerProps {
  open: boolean;
  items: MediaItem[];
  currentIndex: number;
  bookmarks?: SceneBookmark[];
  onJumpBookmark?: (time: number) => void;
  onRemoveBookmark?: (id: string) => void;
  onClose: () => void;
  onSelect: (index: number) => void;
  onRemove: (index: number) => void;
  onClear: () => void;
  onAddFiles: () => void;
  onAddFolder: () => void;
  onSavePlaylist?: () => void;
}

export const PlaylistDrawer: React.FC<PlaylistDrawerProps> = ({
  open,
  items,
  currentIndex,
  bookmarks = [],
  onJumpBookmark,
  onRemoveBookmark,
  onClose,
  onSelect,
  onRemove,
  onClear,
  onAddFiles,
  onAddFolder,
  onSavePlaylist,
}) => {
  if (!open) return null;

  return (
    <aside
      className="playlist-drawer"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="drawer-header">
        <div>
          <h2>Playlist</h2>
          <span className="playlist-count">{items.length} item{items.length === 1 ? '' : 's'}</span>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close playlist">
          <X size={18} />
        </button>
      </div>

      <div className="playlist-toolbar">
        <button className="mini-btn" onClick={onAddFiles} title="Add files">
          <Plus size={14} />
          <span>Add Files</span>
        </button>
        <button className="mini-btn" onClick={onAddFolder} title="Add folder">
          <FolderOpen size={14} />
          <span>Folder</span>
        </button>
        {items.length > 0 && onSavePlaylist && (
          <button className="mini-btn" onClick={onSavePlaylist} title="Save queue as .m3u8 playlist">
            <Download size={14} />
            <span>.m3u8</span>
          </button>
        )}
        {items.length > 0 && (
          <button className="mini-btn danger" onClick={onClear} title="Clear playlist">
            <Trash2 size={14} />
          </button>
        )}
      </div>

      <div className="playlist-list">
        {items.length === 0 ? (
          <div className="playlist-empty">
            Queue is empty. Add videos or audio files, or drag them onto the player.
          </div>
        ) : (
          items.map((item, idx) => {
            const active = idx === currentIndex;
            return (
              <div
                key={item.id}
                className={`playlist-item ${active ? 'is-active' : ''}`}
                onClick={() => onSelect(idx)}
              >
                <div className="playlist-item-icon">
                  {item.kind === 'audio' ? <Music size={15} /> : <FileVideo size={15} />}
                </div>
                <div className="playlist-item-info">
                  <div className="playlist-item-name" title={item.name}>
                    {item.name}
                  </div>
                  <div className="playlist-item-ext">{item.ext.toUpperCase()}</div>
                </div>
                <button
                  className="playlist-item-remove"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(idx);
                  }}
                  title="Remove from playlist"
                  aria-label={`Remove ${item.name}`}
                >
                  <X size={14} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {bookmarks.length > 0 && (
        <div className="bookmarks-section">
          <div className="bookmarks-header">
            <Bookmark size={12} />
            <span>Scene Bookmarks ({bookmarks.length})</span>
          </div>
          <div className="bookmarks-list">
            {bookmarks.map((bm) => (
              <div
                key={bm.id}
                className="playlist-item"
                onClick={() => onJumpBookmark?.(bm.time)}
              >
                <div className="playlist-item-icon">
                  <Bookmark size={13} />
                </div>
                <div className="playlist-item-info">
                  <div className="playlist-item-name">{bm.label}</div>
                  <div className="playlist-item-ext">{formatTime(bm.time)}</div>
                </div>
                <button
                  className="playlist-item-remove"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveBookmark?.(bm.id);
                  }}
                  title="Delete bookmark"
                  aria-label={`Delete ${bm.label}`}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
};
