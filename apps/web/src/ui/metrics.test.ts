import { describe, expect, it } from "vitest";

import {
  enemyBand,
  enemyInnerRadius,
  exampleRadius,
  stripWidth,
  symbolScale,
  unitOffset,
} from "./metrics.js";

describe("符号帯のスケール", () => {
  it("47単位でk≈14.9、幅は700以内", () => {
    const k = symbolScale(47);
    expect(k).toBeCloseTo(14.9, 1);
    expect(stripWidth(47)).toBeLessThanOrEqual(700);
  });

  it("10単位は上限40、60単位は下限12で折り返さない", () => {
    expect(symbolScale(10)).toBe(40);
    expect(symbolScale(60)).toBe(12);
    expect(stripWidth(60)).toBe(720);
  });

  it("短点k・長点3k・高さkになり、開始位置は3単位の間隔を保つ", () => {
    const k = symbolScale(32);
    expect(unitOffset(32, 0)).toBe(60);
    expect(unitOffset(32, 3)).toBe(60 + 3 * k);
    expect(unitOffset(47, 44) + 3 * symbolScale(47)).toBeLessThanOrEqual(760);
  });
});

describe("図形の寸法", () => {
  it("敵の帯はHP比、空洞は230−帯、白丸は26→105", () => {
    expect(enemyBand(1000, 1000)).toBe(26);
    expect(enemyBand(0, 1000)).toBe(0);
    expect(enemyInnerRadius(1000, 1000)).toBe(204);
    expect(exampleRadius(0, 10)).toBe(26);
    expect(exampleRadius(10, 10)).toBe(105);
    expect(exampleRadius(5, 10)).toBeCloseTo(65.5, 1);
  });
});
