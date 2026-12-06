export type {
  AccompanimentBeat,
  AccompanimentBeatRole,
  AccompanimentPlan,
  AccompanimentTimeSignature,
} from "./accompaniment/accompaniment-plan.ts";
export { ACCOMPANIMENT_BEAT_ROLES } from "./accompaniment/accompaniment-plan.ts";
export type {
  ComboSyncDamagePolicy,
  ComboSyncRoundBreakdown,
  ComboSyncRoundInput,
  ComboSyncRoundResult,
} from "./battle/combo-damage.ts";
export {
  COMBO_SYNC_DAMAGE_POLICY_ID,
  calculateComboSyncRound,
  createComboSyncDamagePolicy,
} from "./battle/combo-damage.ts";
export type { RoundDamage, RoundDamageResult } from "./battle/damage.ts";
export { roundDamage } from "./battle/damage.ts";
export type { Fraction } from "./battle/fraction.ts";
export {
  addFractions,
  compareFractions,
  formatFraction,
  fraction,
  fractionToNumber,
  isZeroFraction,
  subtractFractions,
} from "./battle/fraction.ts";
export type { BattleHp } from "./battle/hp.ts";
export {
  createBattleHp,
  formatHp,
  hpToNumber,
  isHpZero,
  subtractHp,
} from "./battle/hp.ts";
export type {
  BattleOutcome,
  BattleProgress,
  ResolveRoundResult,
} from "./battle/outcome.ts";
export {
  createBattleProgress,
  determineOutcome,
  resolveRound,
} from "./battle/outcome.ts";
export type {
  BattleConfigSnapshot,
  BattleConfigSnapshotResult,
} from "./config/snapshot.ts";
export {
  BATTLE_CONFIG_SNAPSHOT_VERSION,
  createBattleConfigSnapshot,
} from "./config/snapshot.ts";
export type {
  BattleConfig,
  BattleConfigError,
  BattleConfigErrorCode,
  BattleConfigValidation,
  KnownContentVersions,
} from "./config/validate-battle-config.ts";
export {
  deriveMaxHp,
  validateBattleConfig,
} from "./config/validate-battle-config.ts";
export type {
  AssignmentId,
  AttemptId,
  BattleId,
  PlayerId,
  RoomId,
  RoundId,
} from "./ids.ts";
export {
  asAssignmentId,
  asAttemptId,
  asBattleId,
  asPlayerId,
  asRoomId,
  asRoundId,
} from "./ids.ts";
export { normalizeReading } from "./morse/normalize-reading.ts";
export type {
  Pattern,
  PatternError,
  PatternErrorCode,
  PatternMark,
  PatternNote,
  PatternRest,
  PatternResult,
  PatternTiming,
} from "./morse/pattern.ts";
export { createPattern } from "./morse/pattern.ts";
export {
  beatDurationMs,
  countInDurationMs,
  UNITS_PER_BEAT,
  unitDurationMs,
  unitsToMs,
} from "./morse/timing.ts";
export { WABUN as WABUN_SYMBOLS } from "./morse/wabun.ts";
export type {
  AssignmentContext,
  AssignmentPolicy,
  AssignmentPolicyId,
  AssignmentQuestion,
} from "./policies/assignment-policy.ts";
export { asAssignmentPolicyId } from "./policies/assignment-policy.ts";
export type {
  DamagePolicy,
  DamagePolicyId,
} from "./policies/damage-policy.ts";
export { asDamagePolicyId } from "./policies/damage-policy.ts";
export type {
  DifficultyContext,
  DifficultyPolicy,
  DifficultyPolicyId,
  RoundDifficulty,
} from "./policies/difficulty-policy.ts";
export { asDifficultyPolicyId } from "./policies/difficulty-policy.ts";
export {
  createFixedDifficultyPolicy,
  FIXED_DIFFICULTY_POLICY_ID,
} from "./policies/fixed-difficulty-policy.ts";
export type {
  HostDisconnectedPolicy,
  HostDisconnectedPolicyId,
} from "./policies/host-disconnected-policy.ts";
export { asHostDisconnectedPolicyId } from "./policies/host-disconnected-policy.ts";
export type {
  JudgedNote,
  PlayedNote,
  ScoreBreakdown,
  ScoringInput,
  ScoringPolicy,
  ScoringPolicyId,
  ScoringResult,
  ScoringVerdict,
  ScoringWindows,
} from "./policies/scoring-policy.ts";
export { asScoringPolicyId } from "./policies/scoring-policy.ts";
export {
  createSharedAssignmentPolicy,
  SHARED_ASSIGNMENT_POLICY_ID,
} from "./policies/shared-assignment-policy.ts";
export {
  createFestivalScoringPolicy,
  FESTIVAL_SCORING_POLICY_ID,
  scoreFestivalPerformance,
} from "./scoring/festival-policy.ts";
export {
  createPrototypeCompatibleScoringPolicy,
  PROTOTYPE_COMPATIBLE_SCORING_POLICY_ID,
} from "./scoring/prototype-compatible-policy.ts";
export { scorePerformance } from "./scoring/score-performance.ts";
export type {
  AudioSeconds,
  ClientMonoMs,
  OffsetMs,
  ServerMonoMs,
} from "./time.ts";
export {
  asAudioSeconds,
  asClientMonoMs,
  asOffsetMs,
  asServerMonoMs,
} from "./time.ts";
export {
  DOMAIN_PACKAGE_NAME,
  DOMAIN_VERSION,
  domainVersion,
} from "./version.ts";
