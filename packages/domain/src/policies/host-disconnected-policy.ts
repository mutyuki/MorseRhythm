declare const hostDisconnectedPolicyBrand: unique symbol;

/** HostDisconnectedPolicy の差し替えに使うID。 */
export type HostDisconnectedPolicyId = string & {
  readonly [hostDisconnectedPolicyBrand]: "HostDisconnectedPolicyId";
};

export const asHostDisconnectedPolicyId = (
  value: string
): HostDisconnectedPolicyId => value as HostDisconnectedPolicyId;

/**
 * HostDisconnectedPolicy の境界。実装はこの型を満たし、設定はIDだけで差し替える。
 * 具体的な振る舞いは実装タスクで追加する。
 */
export interface HostDisconnectedPolicy {
  readonly id: HostDisconnectedPolicyId;
}
