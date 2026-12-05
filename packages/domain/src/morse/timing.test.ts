import { describe, expect, it } from "vitest";

import {
  beatDurationMs,
  countInDurationMs,
  unitDurationMs,
  unitsToMs,
} from "./timing.ts";

describe("単位と時間", () => {
  it("BPM120では1単位125ms、1拍500ms、4拍2秒", () => {
    expect(unitDurationMs(120)).toBe(125);
    expect(beatDurationMs(120)).toBe(500);
    expect(countInDurationMs(4, 120)).toBe(2000);
  });

  it("50ms相当の単位計算で1msのずれを出さない", () => {
    expect(unitsToMs(0.4, 120)).toBe(50);
    expect(unitsToMs(31, 120)).toBe(3875);
    expect(Number.isInteger(unitsToMs(1, 120))).toBe(true);
  });

  it("開始単位×125が期待msと一致する", () => {
    for (const units of [0, 1, 7, 10, 16, 31]) {
      expect(unitsToMs(units, 120)).toBe(units * 125);
    }
  });
});
