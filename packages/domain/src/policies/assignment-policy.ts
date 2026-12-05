import type { PlayerId } from "../ids.ts";

declare const assignmentPolicyBrand: unique symbol;

/** AssignmentPolicy の差し替えに使うID。 */
export type AssignmentPolicyId = string & {
  readonly [assignmentPolicyBrand]: "AssignmentPolicyId";
};

export const asAssignmentPolicyId = (value: string): AssignmentPolicyId =>
  value as AssignmentPolicyId;

/** 割当対象の問題。patternIdはwords.v1のID。 */
export interface AssignmentQuestion {
  readonly patternId: string;
  readonly questionId: string;
}

/** 1ラウンド分の割当入力。 */
export interface AssignmentContext {
  readonly players: readonly PlayerId[];
  readonly questions: readonly AssignmentQuestion[];
  readonly roundIndex: number;
}

/**
 * 参加者への問題割当ポリシー。設定IDだけで差し替える。
 * 進行側は単一の currentQuestion を参照せず、この割当を読む。
 */
export interface AssignmentPolicy {
  readonly assign: (
    context: AssignmentContext
  ) => ReadonlyMap<PlayerId, AssignmentQuestion>;
  readonly id: AssignmentPolicyId;
}
