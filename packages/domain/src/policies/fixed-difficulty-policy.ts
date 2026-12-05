import type { DifficultyPolicy } from "./difficulty-policy.ts";
import { asDifficultyPolicyId } from "./difficulty-policy.ts";

/** 進行で難化しない既定の難易度ポリシーID。 */
export const FIXED_DIFFICULTY_POLICY_ID = asDifficultyPolicyId("fixed.v1");

/** 初級の演奏枠。これ以下をeasyとして扱う。 */
const EASY_FRAME_UNITS = 32;

/**
 * 演奏枠だけで難易度を決め、roundIndexを参照しない。
 * 初級・中級の混合は出題選択（words.v1）が担い、進行で難化させない。
 */
export function createFixedDifficultyPolicy(): DifficultyPolicy {
  return {
    difficultyFor: ({ pattern }) =>
      pattern.frameUnits <= EASY_FRAME_UNITS ? "easy" : "normal",
    id: FIXED_DIFFICULTY_POLICY_ID,
  };
}
