import { describe, expect, it } from "vitest";

import {
  JUDGE_DURATIONS,
  judgeColor,
  latestJudgement,
  RESULT_TIMINGS,
} from "./judge.js";
import { advanceKaraoke, resetKaraoke, startKaraoke } from "./karaoke-state.js";

describe("判定表示", () => {
  it("perfect/close/missの保持時間とトークン色", () => {
    expect(JUDGE_DURATIONS).toEqual({ close: 320, miss: 420, perfect: 260 });
    expect(judgeColor("perfect")).toBe("var(--mr-judge-perfect)");
  });

  it("同時押下は最後の1件だけを残す", () => {
    const first = { id: 1, verdict: "close" as const };
    expect(latestJudgement(first, { id: 2, verdict: "perfect" })).toEqual({
      id: 2,
      verdict: "perfect",
    });
    expect(latestJudgement(first, { id: 0, verdict: "miss" })).toBe(first);
  });

  it("リザルトの段取りは0/600/900/1500ms", () => {
    expect(RESULT_TIMINGS).toEqual({
      clearMs: 600,
      coreBurstMs: 500,
      scoreMs: 900,
      startMs: 1500,
    });
  });

  it("カラオケは音数が増えても戻らない", () => {
    const started = startKaraoke();
    const three = advanceKaraoke(started, 3, 10);
    expect(three.activeNotes).toBe(3);
    expect(advanceKaraoke(three, 2, 10).activeNotes).toBe(3);
    expect(advanceKaraoke(three, 12, 10).activeNotes).toBe(10);
    expect(resetKaraoke()).toEqual({ active: false, activeNotes: 0 });
  });
});
