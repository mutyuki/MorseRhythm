import type { Pattern } from "./morse";
import { BEAT_UNITS, UNIT_SECONDS } from "./morse";

export type Phase = "count" | "example" | "perform" | "done";
export interface Timeline {
  beat: number;
  endAt: number;
  exampleAt: number;
  frame: number;
  performAt: number;
  unit: number;
}
export function createTimeline(pattern: Pattern, speed = 1): Timeline {
  const unit = UNIT_SECONDS / speed;
  const beat = BEAT_UNITS * unit;
  const frame = pattern.frameUnits * unit;
  const exampleAt = 4 * beat;
  const performAt = exampleAt + frame;
  return {
    unit,
    beat,
    frame,
    exampleAt,
    performAt,
    endAt: performAt + frame,
  };
}
export function phaseAt(time: number, timeline: Timeline): Phase {
  if (time < timeline.exampleAt) {
    return "count";
  }
  if (time < timeline.performAt) {
    return "example";
  }
  if (time < timeline.endAt) {
    return "perform";
  }
  return "done";
}

export function createSongTimeline(pattern: Pattern, bpm: number): Timeline {
  const unit = 60 / bpm / 4;
  const beat = unit * 4;
  const count = beat * 4;
  const frame = pattern.frameUnits * unit;
  // 判定補正+300msでも最後の音の解放を受け付ける余白。
  return {
    unit,
    beat,
    frame,
    exampleAt: count,
    performAt: count,
    endAt: count + frame + 0.4,
  };
}
