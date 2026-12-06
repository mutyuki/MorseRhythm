import type { AccompanimentBeatRole, AccompanimentPlan } from "@morse/domain";

export type ScheduledRole = AccompanimentBeatRole | "example";

/** 1拍は4演奏単位。 */
const UNITS_PER_BEAT = 4;

/** 発音予約1件。拍時刻は音声時計の秒で表す。 */
export interface ScheduledClick {
  readonly atAudioSeconds: number;
  readonly atUnits: number;
  readonly durationSeconds?: number;
  readonly role: ScheduledRole;
}

export interface BuildAudioScheduleOptions {
  readonly bpm: number;
  readonly startsAtAudioSeconds: number;
}

/** 拍位置を音声時計の秒へ変換する。UIの描画タイミングには依存しない。 */
export function buildAudioSchedule(
  plan: AccompanimentPlan,
  options: BuildAudioScheduleOptions
): readonly ScheduledClick[] {
  if (!(options.bpm > 0 && Number.isFinite(options.bpm))) {
    return [];
  }
  const secondsPerUnit = 60 / options.bpm / UNITS_PER_BEAT;

  return plan.beats.map((beat) => ({
    atAudioSeconds:
      options.startsAtAudioSeconds + beat.atUnits * secondsPerUnit,
    atUnits: beat.atUnits,
    role: beat.role,
  }));
}
