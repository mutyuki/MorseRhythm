import { describe, expect, it } from "vitest";

import { buildExactInputs, summarize } from "./run.ts";

describe("負荷試験の入力生成と集計", () => {
  it("満点入力を譜面から生成する", () => {
    const inputs = buildExactInputs({
      round: {
        bpm: 120,
        example: {
          notes: [
            { durationUnits: 2, startUnits: 0 },
            { durationUnits: 2, startUnits: 4 },
          ],
        },
      },
    });
    expect(inputs).toHaveLength(4);
    expect(inputs[0]).toEqual({
      kind: "press",
      occurredAtClientMonoMs: 0,
      sequence: 1,
    });
    expect(inputs[1]).toEqual({
      kind: "release",
      occurredAtClientMonoMs: 250,
      sequence: 2,
    });
  });

  it("配信遅延の集計を返す", () => {
    expect(summarize([10, 30, 20])).toEqual({ max: 30, mean: 20, min: 10 });
    expect(summarize([])).toEqual({ max: 0, mean: 0, min: 0 });
  });
});
