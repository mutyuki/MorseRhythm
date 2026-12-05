import { describe, expect, it } from "vitest";

import { roundDamage } from "./damage.ts";
import { fraction } from "./fraction.ts";

function damageOf(scores: readonly number[]) {
  const result = roundDamage(scores);
  expect(result.ok).toBe(true);
  return result.ok ? result.damage : null;
}

describe("ラウンドダメージ", () => {
  it("人数平均のダメージを返す", () => {
    expect(damageOf([100])).toEqual(fraction(100, 1));
    expect(damageOf([100, 100])).toEqual(fraction(100, 1));
    expect(damageOf([100, 0])).toEqual(fraction(50, 1));
    expect(damageOf([80, 60])).toEqual(fraction(70, 1));
    expect(damageOf(Array.from({ length: 10 }, () => 100))).toEqual(
      fraction(100, 1)
    );
  });

  it("割り切れない平均も有理数のまま返す", () => {
    expect(damageOf([1, 0, 0])).toEqual(fraction(1, 3));
    expect(damageOf([100, 60, 40])).toEqual(fraction(200, 3));
  });

  it("0人は NO_ELIGIBLE_PLAYERS", () => {
    expect(roundDamage([])).toEqual({
      error: "NO_ELIGIBLE_PLAYERS",
      ok: false,
    });
  });

  it("負の値・非整数を INVALID_SCORE で拒否する", () => {
    expect(roundDamage([-1, 100])).toEqual({
      error: "INVALID_SCORE",
      ok: false,
    });
    expect(roundDamage([1.5])).toEqual({
      error: "INVALID_SCORE",
      ok: false,
    });
    expect(roundDamage([Number.NaN])).toEqual({
      error: "INVALID_SCORE",
      ok: false,
    });
  });
});
