import { describe, expect, it } from "vitest";

import { fraction } from "./fraction.js";
import {
  createBattleHp,
  formatHp,
  hpToNumber,
  isHpZero,
  subtractHp,
} from "./hp.js";

describe("HP", () => {
  it("最大HPから開始し、ダメージを正確に引く", () => {
    const hp = createBattleHp(1000);
    const next = subtractHp(hp, fraction(200, 3));

    expect(hpToNumber(next)).toBeCloseTo(933.333_333, 5);
    expect(formatHp(next, 1)).toBe("933.3");
  });

  it("0未満にならず0でクランプする", () => {
    const hp = createBattleHp(10);
    const next = subtractHp(hp, fraction(25, 1));

    expect(isHpZero(next)).toBe(true);
    expect(hpToNumber(next)).toBe(0);
  });

  it("1/3を3回引くとちょうど1減る（丸め累積のずれなし）", () => {
    let hp = createBattleHp(1);
    for (let index = 0; index < 3; index += 1) {
      hp = subtractHp(hp, fraction(1, 3));
    }

    expect(isHpZero(hp)).toBe(true);
  });

  it("最大HPは正の有限数のみ", () => {
    expect(() => createBattleHp(0)).toThrow();
    expect(() => createBattleHp(Number.NaN)).toThrow();
  });
});
