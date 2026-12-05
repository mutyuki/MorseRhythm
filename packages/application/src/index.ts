export type {
  JudgedNote,
  PlayedNote,
  ScoringPolicy,
  ScoringResult,
  ScoringWindows,
} from "@morse/domain";
export {
  asPlayerId,
  asRoomId,
  asRoundId,
  createPrototypeCompatibleScoringPolicy,
  formatFraction,
  formatHp,
  hpToNumber,
} from "@morse/domain";
export type {
  ActionAvailability,
  ActionErrorCode,
  ActionResult,
  AssignmentView,
  AttemptAcceptedEvent,
  AudioReadiness,
  BattleEndedEvent,
  BattleEndReason,
  BattleLostEvent,
  BattlePhase,
  BattleWonEvent,
  BossView,
  ClockQuality,
  ConnectionState,
  DiagnosticsView,
  ExampleRhythmView,
  ExclusionReason,
  GameActionName,
  GameActions,
  GameClient,
  GameView,
  InputKind,
  InputSignal,
  InputView,
  InputWindowView,
  PlayerExcludedEvent,
  PlayerRole,
  PlayerScoreView,
  PlayerView,
  PresentationEvent,
  RhythmNoteView,
  RhythmRestView,
  RoundPlan,
  RoundPreparedEvent,
  RoundResolvedEvent,
  RoundResultView,
  RoundScheduledEvent,
  RoundView,
  RuntimeFaultEvent,
  SubmissionState,
  SyncQuality,
  TimingView,
} from "./client/contracts.js";
export {
  ACTION_ERROR_CODES,
  AUDIO_READINESS,
  BATTLE_PHASES,
  CLOCK_QUALITIES,
  CONNECTION_STATES,
  INPUT_KINDS,
  PLAYER_ROLES,
  SUBMISSION_STATES,
  SYNC_QUALITIES,
} from "./client/contracts.js";
export type {
  FixtureClient,
  FixtureClientOptions,
  FixtureScoringCase,
  FixtureScoringOptions,
} from "./client/fixture-client.js";
export { createFixtureClient } from "./client/fixture-client.js";
export type {
  CreateGameClientOptions,
  InMemoryGameClient,
} from "./client/game-client.js";
export { createGameClient } from "./client/game-client.js";
export type { AudioReadinessPort } from "./ports/audio-readiness.js";
export type { ClockPort, MonotonicMs } from "./ports/clock.js";
export { asMonotonicMs } from "./ports/clock.js";
export type { RandomPort } from "./ports/random.js";
export type {
  ClientMessage,
  ServerMessage,
  TransportPort,
} from "./ports/transport.js";
export type {
  AssignError,
  Assignment,
  AssignRoundInput,
  AssignRoundOptions,
  AssignRoundResult,
  RoundQuestion,
} from "./room/assign.js";
export { assignRound } from "./room/assign.js";
export type {
  BattleState,
  BattleStateConfig,
  BattleTerminationReason,
  RoundResolution,
} from "./room/battle-state.js";
export { createBattleState } from "./room/battle-state.js";
export type {
  BattleCommand,
  BattleEndCommandReason,
} from "./room/commands.js";
export type {
  BattleEffect,
  BattleErrorCode,
  CommandResult,
} from "./room/reducer.js";
export { applyCommand } from "./room/reducer.js";
export type {
  RoomEngine,
  RoomEngineOptions,
  RoomQuestion,
} from "./room/room-engine.js";
export { createRoomEngine } from "./room/room-engine.js";
export type {
  StartConditionError,
  StartConditionInput,
  StartConditionResult,
} from "./room/start-conditions.js";
export { checkStartConditions } from "./room/start-conditions.js";
