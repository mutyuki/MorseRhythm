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
  close: () => Promise<void>;
  createGain: () => GainNodeLike;
  createOscillator: () => OscillatorNodeLike;
  readonly currentTime: number;
  readonly destination: AudioDestinationNodeLike;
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

/**
 * soundMap の役割IDを合成クリックへ対応させるレンダラー。
 * 予約したノードを保持し、stop/dispose で切断して残響を残さない。
 */
export function createOscillatorRenderer(
  context: AudioContextLike
): AccompanimentRenderer {
  const nodes: OscillatorNodeLike[] = [];

  const stopNodes = () => {
    for (const oscillator of nodes.splice(0)) {
      try {
        oscillator.stop(0);
      } catch {
        // 既に停止済みのノードは無視する。
      }
      oscillator.disconnect();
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
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = spec.type;
      oscillator.frequency.setValueAtTime(spec.frequency, click.atAudioSeconds);
      if (spec.endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(
          spec.endFrequency,
          click.atAudioSeconds + spec.durationSeconds
        );
      }
      gain.gain.setValueAtTime(spec.gain, click.atAudioSeconds);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        click.atAudioSeconds + spec.durationSeconds
      );
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(click.atAudioSeconds);
      oscillator.stop(click.atAudioSeconds + spec.durationSeconds);
      oscillator.onended = () => {
        const index = nodes.indexOf(oscillator);
        if (index >= 0) {
          nodes.splice(index, 1);
        }
        oscillator.disconnect();
        gain.disconnect();
      };
      nodes.push(oscillator);
    },
    stop: stopNodes,
  };
}
