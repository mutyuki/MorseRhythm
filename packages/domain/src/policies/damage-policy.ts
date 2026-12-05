declare const damagePolicyBrand: unique symbol;

/** DamagePolicy の差し替えに使うID。 */
export type DamagePolicyId = string & {
  readonly [damagePolicyBrand]: "DamagePolicyId";
};

export const asDamagePolicyId = (value: string): DamagePolicyId =>
  value as DamagePolicyId;

/**
 * DamagePolicy の境界。実装はこの型を満たし、設定はIDだけで差し替える。
 * 具体的な振る舞いは実装タスクで追加する。
 */
export interface DamagePolicy {
  readonly id: DamagePolicyId;
}
