import { createAccompanimentPlan } from "@morse/application";
import { asServerMonoMs } from "@morse/domain";
import { describe, expect, it } from "vitest";

const SOUND_TERMS = /frequency|waveform|volume|soundMap|\.mp3/iu;

describe("伴奏計画", () => {
  it("4/4・2小節・8拍の役割を作り、開始時刻を保持する", () => {
    const plan = createAccompanimentPlan({
      bars: 2,
      startsAtServerMonoMs: asServerMonoMs(1234),
    });

    expect(plan.timeSignature).toEqual({ beatUnit: 4, beatsPerBar: 4 });
    expect(plan.bars).toBe(2);
    expect(plan.startsAtServerMonoMs).toBe(1234);
    expect(plan.beats).toHaveLength(8);
    expect(plan.beats[0]).toEqual({ atUnits: 0, role: "accent" });
    expect(plan.beats[1]).toEqual({ atUnits: 4, role: "weak" });
  });

  it("カウントを演奏小節の前に置き、音色情報を持たない", () => {
    const plan = createAccompanimentPlan({ bars: 1, countInBeats: 4 });

    expect(plan.beats.slice(0, 4).map((beat) => beat.role)).toEqual([
      "countIn",
      "countIn",
      "countIn",
      "countIn",
    ]);
    expect(plan.beats[4]).toEqual({ atUnits: 16, role: "accent" });
    expect(JSON.stringify(plan)).not.toMatch(SOUND_TERMS);
  });
});
