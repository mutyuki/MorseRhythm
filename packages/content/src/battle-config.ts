import type {
  BattleConfig,
  BattleConfigSnapshotResult,
  BattleConfigValidation,
  KnownContentVersions,
} from "@morse/domain";
import {
  asAssignmentPolicyId,
  asDamagePolicyId,
  asDifficultyPolicyId,
  asHostDisconnectedPolicyId,
  createBattleConfigSnapshot,
  validateBattleConfig,
} from "@morse/domain";

export type {
  BattleConfig,
  BattleConfigError,
  BattleConfigSnapshot,
  BattleConfigSnapshotResult,
  BattleConfigValidation,
} from "@morse/domain";
export { deriveMaxHp } from "@morse/domain";

/** 製品が知っているコンテンツ版。未知名は CONFIG_INCOMPLETE になる。 */
export const KNOWN_PRODUCT_VERSIONS: KnownContentVersions = {
  accompanimentIds: ["click.v1"],
  contentPoolIds: ["words.v1"],
};

/**
 * 製品の既定設定（game-rules.md 8節）。`contentSeed` は戦闘開始時に
 * 外部から固定するため、既定では持たない。
 */
export const DEFAULT_BATTLE_CONFIG: BattleConfig = {
  accompanimentId: "click.v1",
  assignmentPolicyId: asAssignmentPolicyId("shared.v1"),
  barUnits: 16,
  bpm: 120,
  closeWindowMs: 100,
  contentPoolId: "words.v1",
  contentSeed: null,
  countInBeats: 4,
  damagePolicyId: asDamagePolicyId("average.v1"),
  difficultyPolicyId: asDifficultyPolicyId("fixed.v1"),
  hostDisconnectedPolicyId: asHostDisconnectedPolicyId("end_battle.v1"),
  maxPlayers: 10,
  maxRounds: 20,
  minimumFrameUnits: 32,
  perfectRoundsToDefeat: 10,
  perfectWindowMs: 50,
  scoreMax: 100,
  showRhythmDuringPerform: true,
};

/** 製品の既知版で設定を検証する。 */
export function validateProductBattleConfig(
  input: unknown
): BattleConfigValidation {
  return validateBattleConfig(input, KNOWN_PRODUCT_VERSIONS);
}

/** 製品の既知版でスナップショットを作る。 */
export function createProductBattleConfigSnapshot(
  input: unknown
): BattleConfigSnapshotResult {
  return createBattleConfigSnapshot(input, KNOWN_PRODUCT_VERSIONS);
}
