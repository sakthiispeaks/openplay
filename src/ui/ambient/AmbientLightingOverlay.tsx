import React, { useEffect, useRef, useState } from 'react';

interface AmbientLightingOverlayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  enabled: boolean;
  isPlaying: boolean;
  isVideo: boolean;
  isFullscreen: boolean;
}

interface AmbientPalette {
  tl: string;
  tr: string;
  bl: string;
  br: string;
}

const SAMPLE_SIZE = 24;
const SAMPLE_INTERVAL_MS = 1000 / 12; // ~12 FPS throttled rAF

const DEFAULT_PALETTE: AmbientPalette = {
  tl: 'rgba(255, 0, 51, 0.14)',
  tr: 'rgba(99, 102, 241, 0.12)',
  bl: 'rgba(255, 0, 51, 0.1)',
  br: 'rgba(56, 189, 248, 0.1)',
};

function boostColor(r: number, g: number, b: number, alpha = 0.44): string {
  const avg = (r + g + b) / 3;
  const sat = 1.25;
  const rr = Math.max(0, Math.min(255, Math.round(avg + (r - avg) * sat)));
  const gg = Math.max(0, Math.min(255, Math.round(avg + (g - avg) * sat)));
  const bb = Math.max(0, Math.min(255, Math.round(avg + (b - avg) * sat)));
  return `rgba(${rr}, ${gg}, ${bb}, ${alpha})`;
}

function sampleRegion(
  data: Uint8ClampedArray,
  size: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): string {
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = (y * size + x) * 4;
      r += data[idx];
      g += data[idx + 1];
      b += data[idx + 2];
      count++;
    }
  }
  if (count === 0) return 'rgba(0,0,0,0)';
  return boostColor(r / count, g / count, b / count);
}

/**
 * Real-time YouTube-style Ambient Mode lighting overlay.
 * Uses a 24x24 offscreen canvas sampled via requestAnimationFrame throttled to 12 FPS
 * with 400ms smooth color interpolation and a 80px blurred multi-point glow backdrop.
 */
export const AmbientLightingOverlay: React.FC<AmbientLightingOverlayProps> = ({
  videoRef,
  enabled,
  isPlaying,
  isVideo,
  isFullscreen,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastSampleRef = useRef<number>(0);
  const [palette, setPalette] = useState<AmbientPalette>(DEFAULT_PALETTE);

  const active = enabled && isVideo && !isFullscreen;

  useEffect(() => {
    if (!active) return;

    if (!canvasRef.current) {
      const c = document.createElement('canvas');
      c.width = SAMPLE_SIZE;
      c.height = SAMPLE_SIZE;
      canvasRef.current = c;
    }

    const half = SAMPLE_SIZE / 2;

    const sampleFrame = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || !video.videoWidth) return;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      try {
        ctx.drawImage(video, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
        const img = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
        setPalette({
          tl: sampleRegion(img, SAMPLE_SIZE, 0, 0, half, half),
          tr: sampleRegion(img, SAMPLE_SIZE, half, 0, SAMPLE_SIZE, half),
          bl: sampleRegion(img, SAMPLE_SIZE, 0, half, half, SAMPLE_SIZE),
          br: sampleRegion(img, SAMPLE_SIZE, half, half, SAMPLE_SIZE, SAMPLE_SIZE),
        });
      } catch {
        // Ignore tainted canvas errors
      }
    };

    sampleFrame();
    if (!isPlaying) return;

    const tick = (now: number) => {
      if (now - lastSampleRef.current >= SAMPLE_INTERVAL_MS) {
        lastSampleRef.current = now;
        sampleFrame();
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [active, isPlaying, videoRef]);

  return (
    <div
      className={`ambient-lighting ${active ? 'is-active' : ''}`}
      aria-hidden="true"
      style={{
        filter: 'blur(80px) saturate(135%)',
        transition: 'opacity 400ms ease, background 400ms ease',
        background: `
          radial-gradient(circle at 18% 22%, ${palette.tl}, transparent 58%),
          radial-gradient(circle at 82% 20%, ${palette.tr}, transparent 58%),
          radial-gradient(circle at 20% 82%, ${palette.bl}, transparent 58%),
          radial-gradient(circle at 80% 82%, ${palette.br}, transparent 58%)
        `,
      }}
    />
  );
};
