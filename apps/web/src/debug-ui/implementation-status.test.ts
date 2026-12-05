import { describe, expect, it } from "vitest";

import {
  IMPLEMENTATION_STAGE_IDS,
  IMPLEMENTATION_STAGES,
  IMPLEMENTATION_STATES,
  isImplementationStageId,
} from "./implementation-status.js";

describe("実装状況表", () => {
  it("L-00〜L-12の13行を順番どおりに持つ", () => {
    expect(IMPLEMENTATION_STAGES).toHaveLength(13);
    expect(IMPLEMENTATION_STAGES.map((stage) => stage.id)).toEqual([
      ...IMPLEMENTATION_STAGE_IDS,
    ]);
  });

  it("L-00〜L-11が実装中で、L-12は未着手", () => {
    const verified = IMPLEMENTATION_STAGES.filter(
      (stage) => stage.state === "検証済み"
    );
    expect(verified).toHaveLength(0);

    const inProgress = IMPLEMENTATION_STAGES.filter(
      (stage) => stage.state === "実装中"
    );
    expect(inProgress.map((stage) => stage.id)).toEqual([
      "L-00",
      "L-01",
      "L-02",
      "L-03",
      "L-04",
      "L-05",
      "L-06",
      "L-07",
      "L-08",
      "L-09",
      "L-10",
      "L-11",
    ]);

    const notStarted = IMPLEMENTATION_STAGES.filter(
      (stage) => stage.state === "未着手"
    );
    expect(notStarted).toHaveLength(1);
  });

  it("状態は既知の3種類だけを使う", () => {
    for (const stage of IMPLEMENTATION_STAGES) {
      expect(IMPLEMENTATION_STATES).toContain(stage.state);
    }
  });

  it("各行に見出しと説明がある", () => {
    for (const stage of IMPLEMENTATION_STAGES) {
      expect(stage.label.trim()).not.toBe("");
      expect(stage.summary.trim()).not.toBe("");
    }
  });

  it("未知の段階IDを拒否する", () => {
    expect(isImplementationStageId("L-00")).toBe(true);
    expect(isImplementationStageId("L-12")).toBe(true);
    expect(isImplementationStageId("L-13")).toBe(false);
    expect(isImplementationStageId("l-01")).toBe(false);
    expect(isImplementationStageId("")).toBe(false);
  });
});
