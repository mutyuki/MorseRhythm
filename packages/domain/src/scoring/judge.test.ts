import { describe, expect, it } from "vitest";

import { judge } from "./judge.ts";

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
