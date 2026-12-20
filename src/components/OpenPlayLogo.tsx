import React from 'react';

interface OpenPlayLogoProps {
  size?: number;
  showWordmark?: boolean;
}

export const OpenPlayLogo: React.FC<OpenPlayLogoProps> = ({ size = 28, showWordmark = false }) => {
  return (
    <span className="op-logo" style={{ gap: Math.max(8, Math.round(size * 0.28)) }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Playful rounded cinema reel emblem (bold red + crisp white, VLC-inspired charm) */}
        <circle cx="32" cy="32" r="28" fill="#ff0033" />
        {/* Film reel outer ring */}
        <circle cx="32" cy="32" r="21" stroke="#ffffff" strokeWidth="2.5" strokeOpacity="0.28" />
        {/* Subtle sprocket dots around reel */}
        <circle cx="32" cy="11" r="3" fill="#ffffff" />
        <circle cx="32" cy="53" r="3" fill="#ffffff" />
        <circle cx="11" cy="32" r="3" fill="#ffffff" />
        <circle cx="53" cy="32" r="3" fill="#ffffff" />
        <circle cx="17.2" cy="17.2" r="2.6" fill="#ffffff" fillOpacity="0.85" />
        <circle cx="46.8" cy="17.2" r="2.6" fill="#ffffff" fillOpacity="0.85" />
        <circle cx="17.2" cy="46.8" r="2.6" fill="#ffffff" fillOpacity="0.85" />
        <circle cx="46.8" cy="46.8" r="2.6" fill="#ffffff" fillOpacity="0.85" />
        {/* Center dark reel hub with crisp white play triangle */}
        <circle cx="32" cy="32" r="14.5" fill="#1a1a1a" />
        <path
          d="M27.5 24.8C27.5 23.6 28.8 22.9 29.8 23.5L40.5 30.7C41.4 31.3 41.4 32.7 40.5 33.3L29.8 40.5C28.8 41.1 27.5 40.4 27.5 39.2V24.8Z"
          fill="#ffffff"
        />
      </svg>
      {showWordmark && (
        <span className="op-wordmark">
          OpenPlay
        </span>
      )}
    </span>
  );
};
