import type { Fraction } from "./fraction.ts";
import {
  formatFraction,
  fraction,
  fractionToNumber,
  isZeroFraction,
  subtractFractions,
} from "./fraction.ts";

/** HP。現在値は有理数で保持し、丸めた値を累積しない。 */
export interface BattleHp {
  readonly current: Fraction;
  readonly max: Fraction;
}

/** 最大HPで初期化する。 */
export function createBattleHp(maxHp: number): BattleHp {
  if (!Number.isFinite(maxHp) || maxHp <= 0) {
    throw new RangeError("最大HPは正の有限数にしてください");
  }
  const max = fraction(maxHp);
  return { current: max, max };
}

/** ダメージを引き、0未満は0でクランプする。 */
export function subtractHp(hp: BattleHp, damage: Fraction): BattleHp {
  const next = subtractFractions(hp.current, damage);
  return {
    current: next.numerator <= 0 ? fraction(0) : next,
    max: hp.max,
  };
}

export function isHpZero(hp: BattleHp): boolean {
  return isZeroFraction(hp.current);
}

export function hpToNumber(hp: BattleHp): number {
  return fractionToNumber(hp.current);
}

/** 表示専用の丸め。勝敗判定には使わない。 */
export function formatHp(hp: BattleHp, digits = 1): string {
  return formatFraction(hp.current, digits);
}
