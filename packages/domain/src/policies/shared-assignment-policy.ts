import type { PlayerId } from "../ids.ts";
import type {
  AssignmentPolicy,
  AssignmentQuestion,
} from "./assignment-policy.ts";
import { asAssignmentPolicyId } from "./assignment-policy.ts";

/** 全員同じ問題を割り当てる既定ポリシーのID。 */
export const SHARED_ASSIGNMENT_POLICY_ID = asAssignmentPolicyId("shared.v1");

/**
 * 全員へ同じ問題を割り当てる。assignmentIdは参加者ごとに発行されるため、
 * 同じ問題でも1人ずつ別の割当になる。
 */
export function createSharedAssignmentPolicy(): AssignmentPolicy {
  return {
    assign: ({ players, questions, roundIndex }) => {
      const assignments = new Map<PlayerId, AssignmentQuestion>();
      const question = questions[roundIndex];
      if (!question) {
        return assignments;
      }
      for (const playerId of players) {
        assignments.set(playerId, question);
      }
      return assignments;
    },
    id: SHARED_ASSIGNMENT_POLICY_ID,
  };
}
