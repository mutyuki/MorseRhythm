import { createAccompanimentPlan } from "@morse/application";
import { asServerMonoMs } from "@morse/domain";
import { describe, expect, it } from "vitest";

import { buildAudioSchedule } from "./audio-plan.ts";

describe("音声の予約計画", () => {
  it("2小節4/4は8件、先頭がaccent、2〜4拍目がweak", () => {
    const plan = createAccompanimentPlan({
      bars: 2,
      startsAtServerMonoMs: asServerMonoMs(0),
    });
    const clicks = buildAudioSchedule(plan, {
      bpm: 120,
      startsAtAudioSeconds: 10,
    });

    expect(clicks).toHaveLength(8);
    expect(clicks.map((click) => click.role)).toEqual([
      "accent",
      "weak",
      "weak",
      "weak",
      "accent",
      "weak",
      "weak",
      "weak",
    ]);
    expect(clicks[0]?.atAudioSeconds).toBe(10);
    expect(clicks[1]?.atAudioSeconds).toBe(10.5);
    expect(clicks[4]?.atAudioSeconds).toBe(12);
  });

  it("4拍カウントは入力枠の前にcountInで4件並ぶ", () => {
    const plan = createAccompanimentPlan({ bars: 1, countInBeats: 4 });
    const clicks = buildAudioSchedule(plan, {
      bpm: 120,
      startsAtAudioSeconds: 5,
    });

    expect(clicks.map((click) => click.role)).toEqual([
      "countIn",
      "countIn",
      "countIn",
      "countIn",
      "accent",
      "weak",
      "weak",
      "weak",
    ]);
    expect(clicks[0]?.atAudioSeconds).toBe(5);
    expect(clicks[4]?.atAudioSeconds).toBe(7);
  });

  it("不正なBPMでは予約しない", () => {
    const plan = createAccompanimentPlan({ bars: 1 });
    expect(
      buildAudioSchedule(plan, { bpm: 0, startsAtAudioSeconds: 0 })
    ).toEqual([]);
  });
});
