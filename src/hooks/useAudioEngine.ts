import { useCallback, useEffect, useRef } from 'react';
import { DEFAULT_STABLE_VOLUME } from '../core/engine';
import { EQ_BANDS } from '../utils/storage';

interface AudioEngineNodes {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  filters: BiquadFilterNode[];
  compressor: DynamicsCompressorNode;
  delay: DelayNode;
  preamp: GainNode;
}

export function useAudioEngine(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  eqEnabled: boolean,
  eqGains: number[],
  audioBoost: number, // 1.0 = 100%, 2.0 = 200%
  stableVolume = false,
  audioDelayMs = 0 // Bluetooth lip-sync delay (-2000 to +2000 ms)
) {
  const nodesRef = useRef<AudioEngineNodes | null>(null);
  const attachedElementRef = useRef<HTMLVideoElement | null>(null);

  const ensureInitialized = useCallback(() => {
    const video = videoRef.current;
    if (!video) return null;

    if (nodesRef.current && attachedElementRef.current === video) {
      if (nodesRef.current.ctx.state === 'suspended') {
        nodesRef.current.ctx.resume().catch(() => {});
      }
      return nodesRef.current;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(video);

      const filters = EQ_BANDS.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.frequency.value = freq;
        if (idx === 0) {
          filter.type = 'lowshelf';
        } else if (idx === EQ_BANDS.length - 1) {
          filter.type = 'highshelf';
        } else {
          filter.type = 'peaking';
          filter.Q.value = 1.4;
        }
        filter.gain.value = 0;
        return filter;
      });

      // Stable Volume compressor (tames sudden loud spikes & lifts quiet dialogue)
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = 0;
      compressor.knee.value = 0;
      compressor.ratio.value = 1;
      compressor.attack.value = DEFAULT_STABLE_VOLUME.attack;
      compressor.release.value = DEFAULT_STABLE_VOLUME.release;

      // Bluetooth / live audio sync delay node (up to 2.5s)
      const delay = ctx.createDelay(2.5);
      delay.delayTime.value = 0;

      const preamp = ctx.createGain();
      preamp.gain.value = 1;

      // Chain: source -> filters[0..9] -> compressor -> delay -> preamp -> destination
      let prev: AudioNode = source;
      for (const f of filters) {
        prev.connect(f);
        prev = f;
      }
      prev.connect(compressor);
      compressor.connect(delay);
      delay.connect(preamp);
      preamp.connect(ctx.destination);

      const created = { ctx, source, filters, compressor, delay, preamp };
      nodesRef.current = created;
      attachedElementRef.current = video;
      return created;
    } catch {
      return null;
    }
  }, [videoRef]);

  useEffect(() => {
    const hasCustomEq = eqEnabled && eqGains.some((g) => g !== 0);
    const hasBoost = Math.abs(audioBoost - 1) > 0.01;
    const hasDelay = audioDelayMs > 0;
    if (!nodesRef.current && !hasCustomEq && !hasBoost && !stableVolume && !hasDelay) return;

    const nodes = ensureInitialized();
    if (!nodes) return;

    nodes.filters.forEach((f, i) => {
      const target = eqEnabled ? (eqGains[i] ?? 0) : 0;
      f.gain.setTargetAtTime(target, nodes.ctx.currentTime, 0.02);
    });

    const delaySec = audioDelayMs >= 0 ? Math.min(2.5, audioDelayMs / 1000) : 0;
    nodes.delay.delayTime.setTargetAtTime(delaySec, nodes.ctx.currentTime, 0.02);

    // Enable gentle anti-clipping limiter when Stable Volume OR VLC-style >100% boost is active
    const useLimiter = stableVolume || audioBoost > 1.01;
    if (useLimiter) {
      nodes.compressor.threshold.setTargetAtTime(
        stableVolume ? DEFAULT_STABLE_VOLUME.threshold : -3,
        nodes.ctx.currentTime,
        0.05
      );
      nodes.compressor.knee.setTargetAtTime(
        stableVolume ? DEFAULT_STABLE_VOLUME.knee : 6,
        nodes.ctx.currentTime,
        0.05
      );
      nodes.compressor.ratio.setTargetAtTime(
        stableVolume ? DEFAULT_STABLE_VOLUME.ratio : 8,
        nodes.ctx.currentTime,
        0.05
      );
    } else {
      nodes.compressor.threshold.setTargetAtTime(0, nodes.ctx.currentTime, 0.05);
      nodes.compressor.knee.setTargetAtTime(0, nodes.ctx.currentTime, 0.05);
      nodes.compressor.ratio.setTargetAtTime(1, nodes.ctx.currentTime, 0.05);
    }

    nodes.preamp.gain.setTargetAtTime(audioBoost, nodes.ctx.currentTime, 0.02);
  }, [eqEnabled, eqGains, audioBoost, stableVolume, audioDelayMs, ensureInitialized]);

  useEffect(() => {
    return () => {
      if (nodesRef.current) {
        nodesRef.current.ctx.close().catch(() => {});
        nodesRef.current = null;
        attachedElementRef.current = null;
      }
    };
  }, []);

  return { ensureInitialized };
}
