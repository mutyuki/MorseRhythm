import type { Pattern } from "../morse/pattern.js";

declare const difficultyPolicyBrand: unique symbol;

/** DifficultyPolicy の差し替えに使うID。 */
export type DifficultyPolicyId = string & {
  readonly [difficultyPolicyBrand]: "DifficultyPolicyId";
};

export const asDifficultyPolicyId = (value: string): DifficultyPolicyId =>
  value as DifficultyPolicyId;

/** 表示用の難易度。上級は今回収録しない。 */
export type RoundDifficulty = "easy" | "normal";

/** 難易度判定の入力。roundIndexは難化させないことの確認に使う。 */
export interface DifficultyContext {
  readonly pattern: Pick<Pattern, "frameUnits">;
  readonly roundIndex: number;
}

/** 難易度ポリシー。判定は演奏枠で決め、進行で変えない。 */
export interface DifficultyPolicy {
  readonly difficultyFor: (context: DifficultyContext) => RoundDifficulty;
  readonly id: DifficultyPolicyId;
}
