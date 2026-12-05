import { roundDamage } from "./damage.js";
import type { Fraction } from "./fraction.js";
import type { BattleHp } from "./hp.js";
import { createBattleHp, isHpZero, subtractHp } from "./hp.js";

/** 戦闘の状態。 */
export type BattleOutcome = "ongoing" | "won" | "lost";

/** ラウンドを重ねた戦闘の進行。 */
export interface BattleProgress {
  readonly completedRounds: number;
  readonly hp: BattleHp;
  readonly maxRounds: number;
  readonly outcome: BattleOutcome;
  readonly scoreMax: number;
}

/** ラウンド解決の結果。失敗時は進行を返さない。 */
export type ResolveRoundResult =
  | {
      readonly damage: Fraction;
      readonly ok: true;
      readonly outcome: BattleOutcome;
      readonly progress: BattleProgress;
    }
  | {
      readonly error: "INVALID_PHASE" | "INVALID_SCORE" | "NO_ELIGIBLE_PLAYERS";
      readonly ok: false;
    };

/** 設定から戦闘の進行を作る。 */
export function createBattleProgress(config: {
  readonly maxHp: number;
  readonly maxRounds: number;
  readonly scoreMax: number;
}): BattleProgress {
  if (!Number.isInteger(config.maxRounds) || config.maxRounds <= 0) {
    throw new RangeError("最大問題数は正の整数にしてください");
  }
  if (!Number.isFinite(config.scoreMax) || config.scoreMax <= 0) {
    throw new RangeError("最大得点は正の有限数にしてください");
  }

  return {
    completedRounds: 0,
    hp: createBattleHp(config.maxHp),
    maxRounds: config.maxRounds,
    outcome: "ongoing",
    scoreMax: config.scoreMax,
  };
}

/** HP0なら勝利、上限到達かつHP残りなら敗北。勝利を優先する。 */
export function determineOutcome(input: {
  readonly completedRounds: number;
  readonly hp: BattleHp;
  readonly maxRounds: number;
}): BattleOutcome {
  if (isHpZero(input.hp)) {
    return "won";
  }
  if (input.completedRounds >= input.maxRounds) {
    return "lost";
  }
  return "ongoing";
}

/**
 * 1ラウンドを解決する。
 * - 終了後の追加ダメージは INVALID_PHASE
 * - 有効参加者0人は NO_ELIGIBLE_PLAYERS（HPも進行も変えない）
 */
export function resolveRound(
  progress: BattleProgress,
  scores: readonly number[]
): ResolveRoundResult {
  if (progress.outcome !== "ongoing") {
    return { error: "INVALID_PHASE", ok: false };
  }

  const damage = roundDamage(scores, progress.scoreMax);
  if (!damage.ok) {
    return { error: damage.error, ok: false };
  }

  const hp = subtractHp(progress.hp, damage.damage);
  const completedRounds = progress.completedRounds + 1;
  const outcome = determineOutcome({
    completedRounds,
    hp,
    maxRounds: progress.maxRounds,
  });

  return {
    damage: damage.damage,
    ok: true,
    outcome,
    progress: { ...progress, completedRounds, hp, outcome },
  };
}
