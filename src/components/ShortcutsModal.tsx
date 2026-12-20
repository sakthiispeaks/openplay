import React from 'react';
import { X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const GESTURES = [
  { keys: 'Double-click Left', desc: 'Skip backward 10 seconds' },
  { keys: 'Double-click Right', desc: 'Skip forward 10 seconds' },
  { keys: 'Double-click Center', desc: 'Toggle fullscreen' },
  { keys: 'Hold Anywhere', desc: 'Temporary 2× forward speed (release to restore)' },
  { keys: 'Scroll Up / Down', desc: 'Adjust volume ±5% (0%–200%)' },
  { keys: 'Shift + Scroll', desc: 'Adjust brightness ±5% (20%–150%)' },
  { keys: 'Scroll Left / Right', desc: 'Seek backward −10s / forward +10s' },
  { keys: 'Single-click', desc: 'Play / Pause' },
];

const SHORTCUTS = [
  { keys: 'Space', desc: 'Play / Pause' },
  { keys: 'J / K', desc: 'Audio sync delay −50ms / +50ms (Bluetooth)' },
  { keys: '← / →', desc: 'Back / Forward 10s (Shift for 5s)' },
  { keys: '↑ / ↓', desc: 'Volume up / down (0%–200%)' },
  { keys: 'Shift + ↑ / ↓', desc: 'Brightness up / down (20%–150%)' },
  { keys: 'M', desc: 'Mute / Unmute' },
  { keys: 'F', desc: 'Toggle fullscreen' },
  { keys: 'V', desc: 'Toggle subtitles' },
  { keys: 'A', desc: 'Cycle aspect ratio (Auto/Fill/16:9/21:9/4:3/1:1)' },
  { keys: 'C', desc: 'Cycle crop / zoom (100% / 115% / 125% / 133%)' },
  { keys: '[ / ] / \\', desc: 'Set A-B Loop start / end / clear' },
  { keys: 'B', desc: 'Add scene bookmark at current time' },
  { keys: 'I', desc: 'Toggle Media Info / Stats for Nerds' },
  { keys: 'Alt + P', desc: 'Picture-in-Picture / Always-on-Top' },
  { keys: '< / >', desc: 'Decrease / increase speed' },
  { keys: '=', desc: 'Reset speed to 1×' },
  { keys: 'N / P (or Shift)', desc: 'Next / Previous video in folder' },
  { keys: 'G / H', desc: 'Subtitle delay −50ms / +50ms' },
  { keys: ', / .', desc: 'Previous / Next single frame' },
  { keys: 'S / Shift + S', desc: 'Save full-res screenshot (Pictures/OpenPlay)' },
  { keys: 'X', desc: 'Open Clip Cutter (trim & export)' },
  { keys: 'R', desc: 'Rotate video 90° (0°/90°/180°/270°)' },
  { keys: 'E', desc: 'Toggle Studio (EQ, Video, Style)' },
  { keys: 'Q', desc: 'Toggle Playlist drawer' },
  { keys: '0 – 9', desc: 'Jump to 0% – 90% of video' },
  { keys: '?', desc: 'Toggle this guide' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Gestures & Keyboard Shortcuts</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-section">
          <h3>YouTube-Style Mouse Gestures</h3>
          <div className="shortcut-grid">
            {GESTURES.map((g) => (
              <div key={g.keys} className="shortcut-row">
                <kbd>{g.keys}</kbd>
                <span>{g.desc}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="modal-section">
          <h3>Keyboard Shortcuts</h3>
          <div className="shortcut-grid">
            {SHORTCUTS.map((s) => (
              <div key={s.keys} className="shortcut-row">
                <kbd>{s.keys}</kbd>
                <span>{s.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
