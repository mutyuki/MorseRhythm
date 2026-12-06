import type { AccompanimentBeatRole } from "@morse/domain";

/** soundMap が対応させる合成音の指定。論理層には置かない。 */
export interface ClickSoundSpec {
  readonly durationSeconds: number;
  readonly endFrequency?: number;
  readonly envelope?: "percussive" | "sustain";
  readonly frequency: number;
  readonly gain: number;
  readonly type: "sawtooth" | "sine" | "square" | "triangle";
}

/** 役割IDから実際の音への対応表。差し替え可能。 */
export type SoundMap = Readonly<Record<AccompanimentBeatRole, ClickSoundSpec>> &
  Readonly<{ example?: ClickSoundSpec }>;

/** 4/4の基準音は低いキック、カウントインは高いリム音、お手本は持続三角波で聞き分ける。 */
export const DEFAULT_SOUND_MAP: SoundMap = {
  accent: {
    durationSeconds: 0.18,
    endFrequency: 45,
    frequency: 150,
    gain: 0.5,
    type: "sine",
  },
  countIn: {
    durationSeconds: 0.06,
    endFrequency: 520,
    frequency: 880,
    gain: 0.42,
    type: "triangle",
  },
  example: {
    durationSeconds: 0.09,
    envelope: "sustain",
    frequency: 740,
    gain: 0.38,
    type: "triangle",
  },
  weak: {
    durationSeconds: 0.18,
    endFrequency: 45,
    frequency: 150,
    gain: 0.35,
    type: "sine",
  },
};

/** 差し替え検証用の別音源。時刻・役割・採点には影響しない。 */
export const ALTERNATE_SOUND_MAP: SoundMap = {
  accent: {
    durationSeconds: 0.12,
    frequency: 220,
    gain: 0.4,
    type: "sawtooth",
  },
  countIn: {
    durationSeconds: 0.1,
    frequency: 330,
    gain: 0.2,
    type: "triangle",
  },
  example: {
    durationSeconds: 0.12,
    frequency: 550,
    gain: 0.25,
    type: "triangle",
  },
  weak: { durationSeconds: 0.09, frequency: 110, gain: 0.15, type: "triangle" },
};
