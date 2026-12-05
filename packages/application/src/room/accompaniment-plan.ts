import type {
  AccompanimentBeat,
  AccompanimentPlan,
  ServerMonoMs,
} from "@morse/domain";
import { asServerMonoMs } from "@morse/domain";

/** 1拍は4演奏単位。 */
const UNITS_PER_BEAT = 4;
const BEATS_PER_BAR = 4;

export interface CreateAccompanimentPlanInput {
  readonly bars: number;
  readonly countInBeats?: number;
  readonly startsAtServerMonoMs?: ServerMonoMs;
}

/**
 * 4/4 の伴奏計画を作る。カウントは演奏小節の前に countIn として置き、
 * 拍の役割だけを持つ（音色・音源は持たない）。
 */
export function createAccompanimentPlan(
  input: CreateAccompanimentPlanInput
): AccompanimentPlan {
  const countIn = input.countInBeats ?? 0;
  const beats: AccompanimentBeat[] = [];

  for (let index = 0; index < countIn; index += 1) {
    beats.push({ atUnits: index * UNITS_PER_BEAT, role: "countIn" });
  }

  const barStartUnits = countIn * UNITS_PER_BEAT;
  for (let bar = 0; bar < input.bars; bar += 1) {
    for (let beat = 0; beat < BEATS_PER_BAR; beat += 1) {
      beats.push({
        atUnits: barStartUnits + (bar * BEATS_PER_BAR + beat) * UNITS_PER_BEAT,
        role: beat === 0 ? "accent" : "weak",
      });
    }
  }

  return {
    bars: input.bars,
    beats,
    startsAtServerMonoMs: input.startsAtServerMonoMs ?? asServerMonoMs(0),
    timeSignature: { beatUnit: 4, beatsPerBar: BEATS_PER_BAR },
  };
}
