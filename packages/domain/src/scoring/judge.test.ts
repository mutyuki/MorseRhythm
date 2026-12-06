import { describe, expect, it } from "vitest";

import { effectiveDurationErrorMs, judge } from "./judge.ts";

const WINDOWS = { closeWindowMs: 100, perfectWindowMs: 50 };

describe("判定", () => {
  it("50/100msの境界を設定幅で判定する", () => {
    expect(judge(50, -50, WINDOWS)).toBe("perfect");
    expect(judge(51, 0, WINDOWS)).toBe("close");
    expect(judge(-100, 100, WINDOWS)).toBe("close");
    expect(judge(0, 101, WINDOWS)).toBe("miss");
  });

  it("浮動小数のepsilonを固定し、境界直上だけをcloseへ落とす", () => {
    expect(judge(50 + 1e-9, 0, WINDOWS)).toBe("perfect");
    expect(judge(50.0001, 0, WINDOWS)).toBe("close");
    expect(judge(100 + 1e-9, 0, WINDOWS)).toBe("close");
    expect(judge(100.001, 0, WINDOWS)).toBe("miss");
  });

  it("判定幅は引数から受け取り、50/100を直書きしない", () => {
    const narrow = { closeWindowMs: 80, perfectWindowMs: 40 };

    expect(judge(40, 0, narrow)).toBe("perfect");
    expect(judge(41, 0, narrow)).toBe("close");
    expect(judge(81, 0, narrow)).toBe("miss");
  });

  it("開始誤差と保持誤差の大きい方を採用する", () => {
    expect(judge(10, 60, WINDOWS)).toBe("close");
    expect(judge(60, 10, WINDOWS)).toBe("close");
    expect(judge(-101, 0, WINDOWS)).toBe("miss");
  });
});

describe("スマホ向けの実効保持誤差", () => {
  it("短点は1.5倍以下の短押しを誤差0とし、長押し相当はmissになる", () => {
    expect(effectiveDurationErrorMs(20, 125, "dot")).toBe(0);
    expect(effectiveDurationErrorMs(30, 125, "dot")).toBe(0);
    expect(effectiveDurationErrorMs(60, 125, "dot")).toBe(0);
    expect(effectiveDurationErrorMs(125, 125, "dot")).toBe(0);
    expect(effectiveDurationErrorMs(187.5, 125, "dot")).toBe(0);

    expect(judge(0, effectiveDurationErrorMs(30, 125, "dot"), WINDOWS)).toBe(
      "perfect"
    );
    expect(judge(0, effectiveDurationErrorMs(250, 125, "dot"), WINDOWS)).toBe(
      "close"
    );
    expect(judge(0, effectiveDurationErrorMs(375, 125, "dot"), WINDOWS)).toBe(
      "miss"
    );
  });

  it("長点は0.62〜1.45倍を誤差0とし、短点相当の短押しはmissになる", () => {
    expect(effectiveDurationErrorMs(240, 375, "dash")).toBe(0);
    expect(effectiveDurationErrorMs(250, 375, "dash")).toBe(0);
    expect(effectiveDurationErrorMs(375, 375, "dash")).toBe(0);
    expect(effectiveDurationErrorMs(500, 375, "dash")).toBe(0);

    expect(judge(0, effectiveDurationErrorMs(250, 375, "dash"), WINDOWS)).toBe(
      "perfect"
    );
    expect(judge(0, effectiveDurationErrorMs(500, 375, "dash"), WINDOWS)).toBe(
      "perfect"
    );
    expect(judge(0, effectiveDurationErrorMs(125, 375, "dash"), WINDOWS)).toBe(
      "miss"
    );
    expect(judge(0, effectiveDurationErrorMs(650, 375, "dash"), WINDOWS)).toBe(
      "miss"
    );
  });

  it("mark省略時も期待長180ms以下を短点として扱う", () => {
    expect(effectiveDurationErrorMs(30, 125)).toBe(0);
    expect(effectiveDurationErrorMs(125, 375)).toBeCloseTo(-107.5);
  });
});
