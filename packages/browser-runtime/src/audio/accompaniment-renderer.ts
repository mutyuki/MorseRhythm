import type { ScheduledClick } from "./audio-plan.ts";
import type { SoundMap } from "./sound-map.ts";

export interface AudioParamLike {
  exponentialRampToValueAtTime: (value: number, endTime: number) => void;
  setValueAtTime: (value: number, startTime: number) => void;
  readonly value: number;
}

export interface AudioNodeLike {
  connect: (destination: AudioNodeLike) => void;
  disconnect: () => void;
}

export interface AudioDestinationNodeLike extends AudioNodeLike {}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  readonly frequency: AudioParamLike;
  onended?: (() => void) | null;
  start: (when: number) => void;
  stop: (when: number) => void;
  type?: string;
}

/** oscillator / gain だけを使う AudioContext の最小形。 */
export interface AudioContextLike {
  addEventListener?: (type: string, listener: () => void) => void;
  close: () => Promise<void>;
  createGain: () => GainNodeLike;
  createOscillator: () => OscillatorNodeLike;
  readonly currentTime: number;
  readonly destination: AudioDestinationNodeLike;
  onstatechange?: (() => void) | null;
  removeEventListener?: (type: string, listener: () => void) => void;
  resume: () => Promise<void>;
  readonly state: string;
}

/** レンダラーは音を作るだけ。拍の決定・採点には触れない。 */
export interface AccompanimentRenderer {
  readonly activeNodeCount: () => number;
  readonly dispose: () => void;
  readonly schedule: (click: ScheduledClick, sounds: SoundMap) => void;
  readonly stop: () => void;
}

interface TrackedNodePair {
  readonly gain: GainNodeLike;
  readonly oscillator: OscillatorNodeLike;
}

function disconnectPair(pair: TrackedNodePair): void {
  pair.oscillator.onended = null;
  try {
    pair.oscillator.disconnect();
  } catch {
    // 既に切断済みのノードは無視する。
  }
  try {
    pair.gain.disconnect();
  } catch {
    // 既に切断済みのノードは無視する。
  }
}

/**
 * soundMap の役割IDを合成クリックへ対応させるレンダラー。
 * 予約したノードを保持し、stop/dispose で切断して残響を残さない。
 */
export function createOscillatorRenderer(
  context: AudioContextLike
): AccompanimentRenderer {
  const nodes: TrackedNodePair[] = [];

  const stopNodes = () => {
    for (const pair of nodes.splice(0)) {
      pair.oscillator.onended = null;
      try {
        pair.oscillator.stop(0);
      } catch {
        // 既に停止済みのノードは無視する。
      }
      disconnectPair(pair);
    }
  };

  return {
    activeNodeCount: () => nodes.length,
    dispose: stopNodes,
    schedule: (click, sounds) => {
      const spec = sounds[click.role];
      if (!spec) {
        return;
      }
      const duration = click.durationSeconds ?? spec.durationSeconds;
      const now = Math.max(0, context.currentTime);
      if (click.atAudioSeconds + duration <= now) {
        return;
      }
      const startAt = Math.max(now, click.atAudioSeconds);
      const endAt = Math.max(startAt + 0.01, click.atAudioSeconds + duration);
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = spec.type;
      oscillator.frequency.setValueAtTime(spec.frequency, startAt);
      if (spec.endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(
          spec.endFrequency,
          endAt
        );
      }
      const peakGain = Math.max(0.0001, spec.gain);
      if (spec.envelope === "sustain") {
        const attackEnd = Math.min(endAt, startAt + 0.006);
        const releaseStart = Math.max(attackEnd, endAt - 0.012);
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(peakGain, attackEnd);
        gain.gain.setValueAtTime(peakGain, releaseStart);
        gain.gain.exponentialRampToValueAtTime(0.0001, endAt);
      } else {
        const attackEnd = Math.min(endAt, startAt + 0.002);
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(peakGain, attackEnd);
        gain.gain.exponentialRampToValueAtTime(0.0001, endAt);
      }
      oscillator.connect(gain);
      gain.connect(context.destination);
      const pair: TrackedNodePair = { gain, oscillator };
      oscillator.start(startAt);
      oscillator.stop(endAt);
      oscillator.onended = () => {
        const index = nodes.indexOf(pair);
        if (index >= 0) {
          nodes.splice(index, 1);
        }
        disconnectPair(pair);
      };
      nodes.push(pair);
    },
    stop: stopNodes,
  };
}
