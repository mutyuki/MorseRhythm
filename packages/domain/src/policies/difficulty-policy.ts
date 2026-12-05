declare const difficultyPolicyBrand: unique symbol;

/** DifficultyPolicy の差し替えに使うID。 */
export type DifficultyPolicyId = string & {
  readonly [difficultyPolicyBrand]: "DifficultyPolicyId";
};

export const asDifficultyPolicyId = (value: string): DifficultyPolicyId =>
  value as DifficultyPolicyId;

/**
 * DifficultyPolicy の境界。実装はこの型を満たし、設定はIDだけで差し替える。
 * 具体的な振る舞いは実装タスクで追加する。
 */
export interface DifficultyPolicy {
  readonly id: DifficultyPolicyId;
}
