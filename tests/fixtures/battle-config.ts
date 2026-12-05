import type { BattleConfig } from "../../packages/domain/src/index.js";
import {
  asAssignmentPolicyId,
  asDamagePolicyId,
  asDifficultyPolicyId,
  asHostDisconnectedPolicyId,
} from "../../packages/domain/src/index.js";

/**
 * テスト専用の戦闘設定。製品既定値をコピーせず、短い譜面と小さい問題数を
 * 明示する。既定値の検証には DEFAULT_BATTLE_CONFIG を使う。
 */
export function createFixtureBattleConfig(
  overrides: Partial<BattleConfig> = {}
): BattleConfig {
  return {
    accompanimentId: "click.v1",
    assignmentPolicyId: asAssignmentPolicyId("shared.v1"),
    barUnits: 4,
    bpm: 60,
    closeWindowMs: 80,
    contentPoolId: "words.v1",
    contentSeed: "fixture-seed",
    countInBeats: 2,
    damagePolicyId: asDamagePolicyId("average.v1"),
    difficultyPolicyId: asDifficultyPolicyId("fixed.v1"),
    hostDisconnectedPolicyId: asHostDisconnectedPolicyId("end_battle.v1"),
    maxPlayers: 2,
    maxRounds: 3,
    minimumFrameUnits: 8,
    perfectRoundsToDefeat: 1,
    perfectWindowMs: 40,
    scoreMax: 50,
    showRhythmDuringPerform: true,
    ...overrides,
  };
}
