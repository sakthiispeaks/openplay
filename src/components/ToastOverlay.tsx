import React from 'react';
import {
  Camera,
  FastForward,
  Info,
  Pause,
  Play,
  Repeat,
  Sliders,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ToastMessage } from '../types';

interface ToastOverlayProps {
  toast: ToastMessage | null;
}

export const ToastOverlay: React.FC<ToastOverlayProps> = ({ toast }) => {
  if (!toast) return null;

  const renderIcon = () => {
    switch (toast.icon) {
      case 'play':
        return <Play size={16} fill="currentColor" />;
      case 'pause':
        return <Pause size={16} fill="currentColor" />;
      case 'speed':
        return <FastForward size={16} />;
      case 'volume':
        return <Volume2 size={16} />;
      case 'mute':
        return <VolumeX size={16} />;
      case 'sub':
        return <Subtitles size={16} />;
      case 'loop':
        return <Repeat size={16} />;
      case 'camera':
        return <Camera size={16} />;
      case 'eq':
        return <Sliders size={16} />;
      default:
        return <Info size={16} />;
    }
  };

  return (
    <div key="player-hud" className="toast-pill" role="status" aria-live="polite">
      {renderIcon()}
      <span>{toast.text}</span>
    </div>
  );
};
