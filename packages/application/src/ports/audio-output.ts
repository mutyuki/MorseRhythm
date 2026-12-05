import type { AccompanimentPlan } from "@morse/domain";

/** 音声出力の準備状態。未対応・停止中を区別する。 */
export type AudioOutputReadiness = "ready" | "suspended" | "unavailable";

/** 音声予約の結果。失敗しても採点・HPは変えない。 */
export type AudioScheduleResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: "AUDIO_UNAVAILABLE" };

/** 音声側の実行時故障。表示はUI側で行う。 */
export interface AudioRuntimeFault {
  readonly code: "AUDIO_SUSPENDED" | "AUDIO_UNAVAILABLE";
}

/**
 * 音声出力の境界。論理層は拍位置と役割だけを渡し、
 * 音色・波形・音量・音源は実装側の soundMap が決める。
 */
export interface ExampleNote {
  readonly durationUnits: number;
  readonly startUnits: number;
}

export interface ScheduleExampleOptions {
  readonly bpm: number;
  readonly startsAtAudioSeconds: number;
}

export interface AudioOutputPort {
  readonly dispose: () => void;
  readonly prepare: () => Promise<AudioOutputReadiness>;
  readonly readiness: () => AudioOutputReadiness;
  readonly schedule: (
    plan: AccompanimentPlan,
    options: { readonly bpm: number; readonly startsAtAudioSeconds: number }
  ) => AudioScheduleResult;
  /** お手本譜面を絶対音声時刻へ予約する。 */
  readonly scheduleExample: (
    notes: readonly ExampleNote[],
    options: ScheduleExampleOptions
  ) => AudioScheduleResult;
  readonly stop: () => void;
}
