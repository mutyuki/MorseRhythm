import type { Fraction } from "./fraction.ts";
import { fraction } from "./fraction.ts";

/** ラウンドの整数得点から求めたダメージ。 */
export interface RoundDamage {
  readonly damage: Fraction;
  readonly denominator: number;
  readonly totalScore: number;
}

/** ダメージ計算の結果。0人は通常敗北へ読み替えない。 */
export type RoundDamageResult =
  | ({ readonly ok: true } & RoundDamage)
  | {
      readonly error: "INVALID_SCORE" | "NO_ELIGIBLE_PLAYERS";
      readonly ok: false;
    };

function isValidScore(score: number, maxScore: number): boolean {
  return Number.isInteger(score) && score >= 0 && score <= maxScore;
}

/**
 * ダメージ = 有効参加者の得点合計 / 人数。
 * 除算結果を丸めず有理数のまま返す。
 */
export function roundDamage(
  scores: readonly number[],
  maxScore = Number.POSITIVE_INFINITY
): RoundDamageResult {
  if (scores.length === 0) {
    return { error: "NO_ELIGIBLE_PLAYERS", ok: false };
  }
  if (scores.some((score) => !isValidScore(score, maxScore))) {
    return { error: "INVALID_SCORE", ok: false };
  }

  const totalScore = scores.reduce((total, score) => total + score, 0);

  return {
    damage: fraction(totalScore, scores.length),
    denominator: scores.length,
    ok: true,
    totalScore,
  };
}
