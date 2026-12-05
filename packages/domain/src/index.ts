export type {
  AccompanimentBeat,
  AccompanimentBeatRole,
  AccompanimentPlan,
  AccompanimentTimeSignature,
} from "./accompaniment/accompaniment-plan.js";
export { ACCOMPANIMENT_BEAT_ROLES } from "./accompaniment/accompaniment-plan.js";
export type { RoundDamage, RoundDamageResult } from "./battle/damage.js";
export { roundDamage } from "./battle/damage.js";
export type { Fraction } from "./battle/fraction.js";
export {
  addFractions,
  compareFractions,
  formatFraction,
  fraction,
  fractionToNumber,
  isZeroFraction,
  subtractFractions,
} from "./battle/fraction.js";
export type { BattleHp } from "./battle/hp.js";
export {
  createBattleHp,
  formatHp,
  hpToNumber,
  isHpZero,
  subtractHp,
} from "./battle/hp.js";
export type {
  BattleOutcome,
  BattleProgress,
  ResolveRoundResult,
} from "./battle/outcome.js";
export {
  createBattleProgress,
  determineOutcome,
  resolveRound,
} from "./battle/outcome.js";
export type {
  BattleConfigSnapshot,
  BattleConfigSnapshotResult,
} from "./config/snapshot.js";
export {
  BATTLE_CONFIG_SNAPSHOT_VERSION,
  createBattleConfigSnapshot,
} from "./config/snapshot.js";
export type {
  BattleConfig,
  BattleConfigError,
  BattleConfigErrorCode,
  BattleConfigValidation,
  KnownContentVersions,
} from "./config/validate-battle-config.js";
export {
  deriveMaxHp,
  validateBattleConfig,
} from "./config/validate-battle-config.js";
export type {
  AssignmentId,
  AttemptId,
  BattleId,
  PlayerId,
  RoomId,
  RoundId,
} from "./ids.js";
export {
  asAssignmentId,
  asAttemptId,
  asBattleId,
  asPlayerId,
  asRoomId,
  asRoundId,
} from "./ids.js";
export { normalizeReading } from "./morse/normalize-reading.js";
export type {
  Pattern,
  PatternError,
  PatternErrorCode,
  PatternMark,
  PatternNote,
  PatternRest,
  PatternResult,
  PatternTiming,
} from "./morse/pattern.js";
export { createPattern } from "./morse/pattern.js";
export {
  beatDurationMs,
  countInDurationMs,
  UNITS_PER_BEAT,
  unitDurationMs,
  unitsToMs,
} from "./morse/timing.js";
export { WABUN as WABUN_SYMBOLS } from "./morse/wabun.js";
export type {
  AssignmentContext,
  AssignmentPolicy,
  AssignmentPolicyId,
  AssignmentQuestion,
} from "./policies/assignment-policy.js";
export { asAssignmentPolicyId } from "./policies/assignment-policy.js";
export type {
  DamagePolicy,
  DamagePolicyId,
} from "./policies/damage-policy.js";
export { asDamagePolicyId } from "./policies/damage-policy.js";
export type {
  DifficultyContext,
  DifficultyPolicy,
  DifficultyPolicyId,
  RoundDifficulty,
} from "./policies/difficulty-policy.js";
export { asDifficultyPolicyId } from "./policies/difficulty-policy.js";
export {
  createFixedDifficultyPolicy,
  FIXED_DIFFICULTY_POLICY_ID,
} from "./policies/fixed-difficulty-policy.js";
export type {
  HostDisconnectedPolicy,
  HostDisconnectedPolicyId,
} from "./policies/host-disconnected-policy.js";
export { asHostDisconnectedPolicyId } from "./policies/host-disconnected-policy.js";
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
} from "./policies/scoring-policy.js";
export { asScoringPolicyId } from "./policies/scoring-policy.js";
export {
  createSharedAssignmentPolicy,
  SHARED_ASSIGNMENT_POLICY_ID,
} from "./policies/shared-assignment-policy.js";
export {
  createPrototypeCompatibleScoringPolicy,
  PROTOTYPE_COMPATIBLE_SCORING_POLICY_ID,
} from "./scoring/prototype-compatible-policy.js";
export { scorePerformance } from "./scoring/score-performance.js";
export type {
  AudioSeconds,
  ClientMonoMs,
  OffsetMs,
  ServerMonoMs,
} from "./time.js";
export {
  asAudioSeconds,
  asClientMonoMs,
  asOffsetMs,
  asServerMonoMs,
} from "./time.js";
export {
  DOMAIN_PACKAGE_NAME,
  DOMAIN_VERSION,
  domainVersion,
} from "./version.js";
