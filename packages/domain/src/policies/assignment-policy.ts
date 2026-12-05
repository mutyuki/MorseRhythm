declare const assignmentPolicyBrand: unique symbol;

/** AssignmentPolicy の差し替えに使うID。 */
export type AssignmentPolicyId = string & {
  readonly [assignmentPolicyBrand]: "AssignmentPolicyId";
};

export const asAssignmentPolicyId = (value: string): AssignmentPolicyId =>
  value as AssignmentPolicyId;

/**
 * AssignmentPolicy の境界。実装はこの型を満たし、設定はIDだけで差し替える。
 * 具体的な振る舞いは実装タスクで追加する。
 */
export interface AssignmentPolicy {
  readonly id: AssignmentPolicyId;
}
