declare const scoringPolicyBrand: unique symbol;

/** ScoringPolicy の差し替えに使うID。 */
export type ScoringPolicyId = string & {
  readonly [scoringPolicyBrand]: "ScoringPolicyId";
};

export const asScoringPolicyId = (value: string): ScoringPolicyId =>
  value as ScoringPolicyId;

/**
 * ScoringPolicy の境界。実装はこの型を満たし、設定はIDだけで差し替える。
 * 具体的な振る舞いは実装タスクで追加する。
 */
export interface ScoringPolicy {
  readonly id: ScoringPolicyId;
}
