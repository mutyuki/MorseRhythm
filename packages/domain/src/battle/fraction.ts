/** 正確な有理数。内部の共通分母には依存しない。 */
export interface Fraction {
  readonly denominator: number;
  readonly numerator: number;
}

function greatestCommonDivisor(left: number, right: number): number {
  let a = left;
  let b = right;
  while (b !== 0) {
    const remainder = a % b;
    a = b;
    b = remainder;
  }
  return a;
}

/** 符号と約分を正規化した有理数を作る。分母0・非整数は拒否する。 */
export function fraction(numerator: number, denominator = 1): Fraction {
  if (
    !(Number.isInteger(numerator) && Number.isInteger(denominator)) ||
    denominator === 0
  ) {
    throw new RangeError("有理数は整数の分子と0以外の分母で指定してください");
  }

  const sign = denominator < 0 ? -1 : 1;
  const normalizedNumerator = numerator * sign;
  const normalizedDenominator = Math.abs(denominator);
  const divisor =
    greatestCommonDivisor(
      Math.abs(normalizedNumerator),
      normalizedDenominator
    ) || 1;

  return {
    denominator: normalizedDenominator / divisor,
    numerator: normalizedNumerator / divisor,
  };
}

export function addFractions(left: Fraction, right: Fraction): Fraction {
  return fraction(
    left.numerator * right.denominator + right.numerator * left.denominator,
    left.denominator * right.denominator
  );
}

export function subtractFractions(left: Fraction, right: Fraction): Fraction {
  return fraction(
    left.numerator * right.denominator - right.numerator * left.denominator,
    left.denominator * right.denominator
  );
}

export function compareFractions(left: Fraction, right: Fraction): number {
  const difference =
    left.numerator * right.denominator - right.numerator * left.denominator;
  if (difference === 0) {
    return 0;
  }
  return difference < 0 ? -1 : 1;
}

export function isZeroFraction(value: Fraction): boolean {
  return value.numerator === 0;
}

export function fractionToNumber(value: Fraction): number {
  return value.numerator / value.denominator;
}

/** 表示専用の丸め。勝敗判定には使わない。 */
export function formatFraction(value: Fraction, digits = 1): string {
  return fractionToNumber(value).toFixed(digits);
}
