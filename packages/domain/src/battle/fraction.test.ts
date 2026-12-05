import { describe, expect, it } from "vitest";

import {
  addFractions,
  compareFractions,
  formatFraction,
  fraction,
  fractionToNumber,
  isZeroFraction,
  subtractFractions,
} from "./fraction.js";

describe("有理数", () => {
  it("約分と符号を正規化する", () => {
    expect(fraction(2, 4)).toEqual({ denominator: 2, numerator: 1 });
    expect(fraction(-2, -4)).toEqual({ denominator: 2, numerator: 1 });
    expect(fraction(2, -4)).toEqual({ denominator: 2, numerator: -1 });
    expect(fraction(0, 5)).toEqual({ denominator: 1, numerator: 0 });
  });

  it("加減算を正確に行う", () => {
    const third = fraction(1, 3);

    expect(addFractions(third, third)).toEqual(fraction(2, 3));
    expect(addFractions(addFractions(third, third), third)).toEqual(
      fraction(1, 1)
    );
    expect(subtractFractions(fraction(1, 2), fraction(1, 3))).toEqual(
      fraction(1, 6)
    );
  });

  it("比較とゼロ判定", () => {
    expect(compareFractions(fraction(1, 3), fraction(1, 2))).toBe(-1);
    expect(compareFractions(fraction(2, 4), fraction(1, 2))).toBe(0);
    expect(isZeroFraction(fraction(0, 7))).toBe(true);
    expect(isZeroFraction(fraction(1, 7))).toBe(false);
  });

  it("数値変換と表示用の丸めを分ける", () => {
    expect(fractionToNumber(fraction(1, 3))).toBeCloseTo(0.333_333, 5);
    expect(formatFraction(fraction(1, 3), 1)).toBe("0.3");
    expect(formatFraction(fraction(999, 1), 1)).toBe("999.0");
    expect(formatFraction(fraction(1, 3), 2)).toBe("0.33");
  });

  it("分母0は拒否する", () => {
    expect(() => fraction(1, 0)).toThrow();
  });
});
