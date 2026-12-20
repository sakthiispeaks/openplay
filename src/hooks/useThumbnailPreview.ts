import { useCallback, useEffect, useRef, useState } from 'react';

export function useThumbnailPreview(
  videoUrl: string | null,
  isVideo: boolean,
  ffmpegThumbBase?: { port: number; path: string } | null
) {
  const thumbVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cacheRef = useRef<Map<number, string>>(new Map());
  const pendingTimeRef = useRef<number | null>(null);
  const seekingRef = useRef(false);
  const lastRemoteFetchRef = useRef<number>(0);
  const lastBucketRef = useRef<number | null>(null);
  const [thumbDataUrl, setThumbDataUrl] = useState<string | null>(null);

  useEffect(() => {
    cacheRef.current.clear();
    lastBucketRef.current = null;
    setThumbDataUrl(null);
    pendingTimeRef.current = null;
    seekingRef.current = false;

    if (!videoUrl || !isVideo || ffmpegThumbBase) {
      thumbVideoRef.current = null;
      return;
    }

    const v = document.createElement('video');
    v.src = videoUrl;
    v.muted = true;
    v.preload = 'metadata';
    v.playsInline = true;
    thumbVideoRef.current = v;

    if (!canvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 240;
      c.height = 135;
      canvasRef.current = c;
    }

    const handleSeeked = () => {
      seekingRef.current = false;
      const canvas = canvasRef.current;
      if (!canvas || !v.videoWidth || !v.videoHeight) return;

      const ratio = v.videoWidth / v.videoHeight;
      const targetW = 240;
      const targetH = Math.max(80, Math.min(160, Math.round(targetW / ratio)));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      try {
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL('image/jpeg', 0.68);
        const key = Math.floor(v.currentTime);
        cacheRef.current.set(key, url);
        if (cacheRef.current.size > 150) {
          const oldest = cacheRef.current.keys().next().value;
          if (oldest !== undefined) cacheRef.current.delete(oldest);
        }
        setThumbDataUrl(url);
      } catch {
        // Ignore tainted canvas errors
      }

      if (pendingTimeRef.current !== null && Math.abs(pendingTimeRef.current - v.currentTime) > 0.75) {
        const next = pendingTimeRef.current;
        pendingTimeRef.current = null;
        seekingRef.current = true;
        v.currentTime = next;
      }
    };

    v.addEventListener('seeked', handleSeeked);
    return () => {
      v.removeEventListener('seeked', handleSeeked);
      v.src = '';
      thumbVideoRef.current = null;
    };
  }, [videoUrl, isVideo, ffmpegThumbBase?.port, ffmpegThumbBase?.path]);

  const requestThumbnail = useCallback(
    (seconds: number) => {
      if (!isVideo || !Number.isFinite(seconds) || seconds < 0) return;

      const bucket = Math.floor(seconds);
      if (lastBucketRef.current === bucket && thumbDataUrl) return;

      // FFmpeg cached thumbnail path for MKV / AVI / WMV / HEVC (keeps last valid frame visible while loading)
      if (ffmpegThumbBase && ffmpegThumbBase.port > 0 && ffmpegThumbBase.path) {
        const cached = cacheRef.current.get(bucket);
        if (cached) {
          lastBucketRef.current = bucket;
          setThumbDataUrl(cached);
          return;
        }
        const now = Date.now();
        if (now - lastRemoteFetchRef.current < 150) return;
        lastRemoteFetchRef.current = now;
        lastBucketRef.current = bucket;
        const url = `http://127.0.0.1:${ffmpegThumbBase.port}/api/thumbnail?path=${encodeURIComponent(
          ffmpegThumbBase.path
        )}&t=${bucket}`;
        const preload = new Image();
        preload.onload = () => {
          cacheRef.current.set(bucket, url);
          setThumbDataUrl(url);
        };
        preload.src = url;
        return;
      }

      const v = thumbVideoRef.current;
      if (!v) return;

      const cached = cacheRef.current.get(bucket);
      if (cached) {
        lastBucketRef.current = bucket;
        setThumbDataUrl(cached);
        return;
      }

      if (seekingRef.current) {
        pendingTimeRef.current = bucket;
        return;
      }

      lastBucketRef.current = bucket;
      seekingRef.current = true;
      try {
        v.currentTime = bucket;
      } catch {
        seekingRef.current = false;
      }
    },
    [isVideo, ffmpegThumbBase, thumbDataUrl]
  );

  const clearThumbnail = useCallback(() => {
    lastBucketRef.current = null;
    setThumbDataUrl(null);
  }, []);

  return { thumbDataUrl, requestThumbnail, clearThumbnail };
}
