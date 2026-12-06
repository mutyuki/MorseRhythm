import type { DamagePolicy } from "../policies/damage-policy.ts";
import { asDamagePolicyId } from "../policies/damage-policy.ts";
import type { Fraction } from "./fraction.ts";
import { compareFractions, fraction } from "./fraction.ts";

/** コンボ・シンクロ・放置ガード付きダメージポリシーID。 */
export const COMBO_SYNC_DAMAGE_POLICY_ID = asDamagePolicyId("combo-sync.v1");

const CROWD_GUARD_MIN_PLAYERS = 4;
const CROWD_GUARD_MIN_GOOD_SCORE = 50;
const SMALL_CROWD_MAX_PLAYERS = 6;
const SMALL_CROWD_OUTLIER_THRESHOLD = 20;
const LARGE_CROWD_MAX_DROPS = 2;

const SOLO_COMBO_THRESHOLD = 55;
const TEAM_COMBO_THRESHOLD = 60;
const MAX_COMBO_BONUS_STEPS = 5;
const COMBO_STEP_DENOMINATOR = 10;

const COOP_SYNC_MIN_PLAYERS = 2;
const COOP_SYNC_SCORE_THRESHOLD = 70;
const COOP_SYNC_MULTIPLIER = fraction(23, 20);
const SOLO_GRACE_MULTIPLIER = fraction(11, 10);
const UNIT_FRACTION = fraction(1, 1);

/** コンボ・シンクロダメージ計算の入力。 */
export interface ComboSyncRoundInput {
  readonly maxScore?: number;
  readonly prevComboStreak?: number;
  readonly scores: readonly number[];
}

/** コンボ・シンクロダメージ計算の内訳。 */
export interface ComboSyncRoundBreakdown {
  readonly baseAverage: Fraction;
  readonly comboMultiplier: Fraction;
  readonly damage: Fraction;
  readonly droppedOutliers: number;
  readonly multiplier: Fraction;
  readonly nextComboStreak: number;
  readonly soloGrace: boolean;
  readonly syncBonus: boolean;
}

/** コンボ・シンクロダメージ計算の結果。 */
export type ComboSyncRoundResult =
  | ({ readonly ok: true } & ComboSyncRoundBreakdown)
  | {
      readonly error:
        | "INVALID_COMBO_STREAK"
        | "INVALID_SCORE"
        | "NO_ELIGIBLE_PLAYERS";
      readonly ok: false;
    };

/** コンボ・シンクロ・放置ガード付きダメージポリシー。 */
export interface ComboSyncDamagePolicy extends DamagePolicy {
  readonly calculate: (input: ComboSyncRoundInput) => ComboSyncRoundResult;
}

function isValidScore(score: number, maxScore: number): boolean {
  return Number.isInteger(score) && score >= 0 && score <= maxScore;
}

function multiplyFractions(left: Fraction, right: Fraction): Fraction {
  return fraction(
    left.numerator * right.numerator,
    left.denominator * right.denominator
  );
}

function filterAfkOutliers(scores: readonly number[]): {
  readonly droppedOutliers: number;
  readonly remaining: readonly number[];
} {
  const count = scores.length;
  if (count < CROWD_GUARD_MIN_PLAYERS) {
    return { droppedOutliers: 0, remaining: scores };
  }

  const goodCount = scores.filter(
    (score) => score >= CROWD_GUARD_MIN_GOOD_SCORE
  ).length;
  if (goodCount * 2 < count) {
    return { droppedOutliers: 0, remaining: scores };
  }

  const sorted = scores.toSorted((left, right) => left - right);
  let dropCount = 0;

  if (count <= SMALL_CROWD_MAX_PLAYERS) {
    if (
      (sorted[0] ?? Number.POSITIVE_INFINITY) < SMALL_CROWD_OUTLIER_THRESHOLD
    ) {
      dropCount = 1;
    }
  } else {
    while (dropCount < LARGE_CROWD_MAX_DROPS && sorted[dropCount] === 0) {
      dropCount += 1;
    }
  }

  return {
    droppedOutliers: dropCount,
    remaining: sorted.slice(dropCount),
  };
}

/**
 * 放置ガード・ラリーコンボ・協力シンクロ・ソロ補正を有理数演算で計算する。
 */
export function calculateComboSyncRound(
  input: ComboSyncRoundInput
): ComboSyncRoundResult {
  const {
    maxScore = Number.POSITIVE_INFINITY,
    prevComboStreak = 0,
    scores,
  } = input;

  if (scores.length === 0) {
    return { error: "NO_ELIGIBLE_PLAYERS", ok: false };
  }
  if (!Number.isInteger(prevComboStreak) || prevComboStreak < 0) {
    return { error: "INVALID_COMBO_STREAK", ok: false };
  }
  if (scores.some((score) => !isValidScore(score, maxScore))) {
    return { error: "INVALID_SCORE", ok: false };
  }

  const { droppedOutliers, remaining } = filterAfkOutliers(scores);
  const remainingTotal = remaining.reduce((total, score) => total + score, 0);
  const baseAverage = fraction(remainingTotal, remaining.length);

  const isSolo = scores.length === 1;
  const comboThreshold = fraction(
    isSolo ? SOLO_COMBO_THRESHOLD : TEAM_COMBO_THRESHOLD,
    1
  );
  const nextComboStreak =
    compareFractions(baseAverage, comboThreshold) >= 0
      ? prevComboStreak + 1
      : 0;
  const comboBonusSteps = Math.min(
    MAX_COMBO_BONUS_STEPS,
    Math.max(0, nextComboStreak - 1)
  );
  const comboMultiplier = fraction(
    COMBO_STEP_DENOMINATOR + comboBonusSteps,
    COMBO_STEP_DENOMINATOR
  );

  const syncCount = scores.filter(
    (score) => score >= COOP_SYNC_SCORE_THRESHOLD
  ).length;
  const syncBonus =
    scores.length >= COOP_SYNC_MIN_PLAYERS && syncCount * 2 >= scores.length;
  const soloGrace = isSolo;

  let modeMultiplier = UNIT_FRACTION;
  if (syncBonus) {
    modeMultiplier = COOP_SYNC_MULTIPLIER;
  } else if (soloGrace) {
    modeMultiplier = SOLO_GRACE_MULTIPLIER;
  }

  const multiplier = multiplyFractions(comboMultiplier, modeMultiplier);
  const damage = multiplyFractions(baseAverage, multiplier);

  return {
    baseAverage,
    comboMultiplier,
    damage,
    droppedOutliers,
    multiplier,
    nextComboStreak,
    ok: true,
    soloGrace,
    syncBonus,
  };
}

/** コンボ・シンクロ・放置ガード付きダメージポリシーを生成する。 */
export function createComboSyncDamagePolicy(): ComboSyncDamagePolicy {
  return {
    calculate: calculateComboSyncRound,
    id: COMBO_SYNC_DAMAGE_POLICY_ID,
  };
}
