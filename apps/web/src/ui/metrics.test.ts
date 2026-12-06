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
  it("47単位の軌跡が敵の走路内の530pxへ収まる", () => {
    const k = symbolScale(47);
    expect(k).toBeCloseTo(11.3, 1);
    expect(stripWidth(47)).toBeLessThanOrEqual(530);
  });

  it("短い語は上限40、長い語も帯へ収めて折り返さない", () => {
    expect(symbolScale(10)).toBe(40);
    expect(symbolScale(60)).toBeCloseTo(530 / 60);
    expect(stripWidth(60)).toBe(530);
  });

  it("短点k・長点3k・高さkになり、開始位置は3単位の間隔を保つ", () => {
    const k = symbolScale(32);
    expect(unitOffset(32, 0)).toBe(230);
    expect(unitOffset(32, 3)).toBe(230 + 3 * k);
    expect(unitOffset(47, 44) + 3 * symbolScale(47)).toBeLessThanOrEqual(760);
  });
});

describe("図形の寸法", () => {
  it("敵の帯はHP比、空洞は230−帯", () => {
    expect(enemyBand(1000, 1000)).toBe(26);
    expect(enemyBand(0, 1000)).toBe(0);
    expect(enemyInnerRadius(1000, 1000)).toBe(204);
  });

  it("短音は1単位、長音は3単位だけ拡大し、終了時と音間は元に戻る", () => {
    const notes = [
      { startUnits: 0, durationUnits: 1 },
      { startUnits: 2, durationUnits: 3 },
      { startUnits: 6, durationUnits: 1 },
    ];
    for (const elapsed of [0, 0.99, 2, 3, 4.99, 6, 6.99]) {
      expect(exampleRadius(notes, elapsed, 32)).toBe(symbolScale(32) / 2);
    }
    for (const elapsed of [-1, 1, 1.99, 5, 5.99, 7, 32]) {
      expect(exampleRadius(notes, elapsed, 32)).toBe(symbolScale(32) / 5);
    }
    expect(exampleRadius([], 0, 32)).toBe(symbolScale(32) / 5);
    for (const units of [10, 32, 47, 60]) {
      expect(exampleRadius(notes, 0, units) * 2).toBe(symbolScale(units));
    }
  });
});
