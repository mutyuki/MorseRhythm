import { describe, expect, it } from "vitest";

import cases from "../../../../tests/fixtures/scoring-cases.json";
import { createPattern } from "../morse/pattern.ts";
import { judge } from "./judge.ts";
import {
  createPrototypeCompatibleScoringPolicy,
  PROTOTYPE_COMPATIBLE_SCORING_POLICY_ID,
} from "./prototype-compatible-policy.ts";

const TIMING = { barUnits: 16, bpm: cases.pattern.bpm, minimumFrameUnits: 32 };
const pattern = createPattern(cases.pattern.reading, TIMING);
if (!pattern.ok) {
  throw new Error("テスト譜面を作れません");
}

const policy = createPrototypeCompatibleScoringPolicy();
const WINDOWS = { closeWindowMs: 100, perfectWindowMs: 50 };

describe("PrototypeCompatibleScoringPolicy", () => {
  it("既定ポリシーのIDを持つ", () => {
    expect(policy.id).toBe(PROTOTYPE_COMPATIBLE_SCORING_POLICY_ID);
    expect(policy.id).toBe("prototype-compatible.v1");
  });

  it("参照実装の固定ケースと一致する", () => {
    for (const testCase of cases.cases) {
      const result = policy.score({
        pattern: pattern.pattern,
        played: testCase.played,
        timing: {
          bpm: cases.pattern.bpm,
          offsetMs: testCase.offsetMs,
          windows: WINDOWS,
        },
      });

      expect(result.ok, testCase.name).toBe(true);
      if (result.ok) {
        expect(
          {
            close: result.score.close,
            extra: result.score.extra,
            miss: result.score.miss,
            perfect: result.score.perfect,
            score: result.score.score,
          },
          testCase.name
        ).toEqual(testCase.expected);
      }
    }
  });

  it("判定境界の固定ケースと一致する", () => {
    for (const testCase of cases.judges) {
      expect(
        judge(testCase.startErrorMs, testCase.durationErrorMs, WINDOWS),
        `${testCase.startErrorMs}/${testCase.durationErrorMs}`
      ).toBe(testCase.expected);
    }
  });

  it("同じ入力から同じ結果を返す", () => {
    const input = {
      pattern: pattern.pattern,
      played: cases.cases[0]?.played ?? [],
      timing: { bpm: 120, windows: WINDOWS },
    };
    const first = policy.score(input);
    const second = policy.score(input);

    expect(first).toEqual(second);
  });
});
