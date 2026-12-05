import type { ScoringPolicy } from "../policies/scoring-policy.js";
import { asScoringPolicyId } from "../policies/scoring-policy.js";
import { scorePerformance } from "./score-performance.js";

/** 現行互換の採点ポリシーID。 */
export const PROTOTYPE_COMPATIBLE_SCORING_POLICY_ID = asScoringPolicyId(
  "prototype-compatible.v1"
);

/** 参照プロトタイプと同じ判定・整列・得点式の採点ポリシー。 */
export function createPrototypeCompatibleScoringPolicy(): ScoringPolicy {
  return {
    id: PROTOTYPE_COMPATIBLE_SCORING_POLICY_ID,
    score: scorePerformance,
  };
}
