/**
 * core/engine — Playback engine controller wrapper & Stable Volume config.
 */
export {
  PlayerController,
  type DecoderMode,
  type PlayerControllerSnapshot,
  type PlayerStateListener,
} from '../../services/playerController';

export interface StableVolumeConfig {
  threshold: number; // dB
  knee: number; // dB
  ratio: number; // compression ratio
  attack: number; // seconds
  release: number; // seconds
}

export const DEFAULT_STABLE_VOLUME: StableVolumeConfig = {
  threshold: -24,
  knee: 18,
  ratio: 6,
  attack: 0.015,
  release: 0.25,
};
