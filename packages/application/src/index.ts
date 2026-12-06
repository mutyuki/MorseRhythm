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
  BattleRank,
  BattleSummaryView,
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
  JudgementCounts,
  NoteJudgedEvent,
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
} from "./client/contracts.ts";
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
} from "./client/contracts.ts";
export type {
  FixtureClient,
  FixtureClientOptions,
  FixtureScoringCase,
  FixtureScoringOptions,
} from "./client/fixture-client.ts";
export { createFixtureClient } from "./client/fixture-client.ts";
export type {
  CreateGameClientOptions,
  InMemoryGameClient,
} from "./client/game-client.ts";
export { createGameClient } from "./client/game-client.ts";
export type {
  AudioOutputPort,
  AudioOutputReadiness,
  AudioRuntimeFault,
  AudioScheduleResult,
  ExampleNote,
  ScheduleExampleOptions,
} from "./ports/audio-output.ts";
export type { AudioReadinessPort } from "./ports/audio-readiness.ts";
export type { ClockPort, MonotonicMs } from "./ports/clock.ts";
export { asMonotonicMs } from "./ports/clock.ts";
export type {
  ClockModel,
  ClockSample,
  ClockSyncQuality,
} from "./ports/clock-model.ts";
export type { InputFeedbackPort } from "./ports/input-feedback.ts";
export type { RandomPort } from "./ports/random.ts";
export type {
  ClientMessage,
  ServerMessage,
  TransportPort,
} from "./ports/transport.ts";
export type { CreateAccompanimentPlanInput } from "./room/accompaniment-plan.ts";
export { createAccompanimentPlan } from "./room/accompaniment-plan.ts";
export type {
  AssignError,
  Assignment,
  AssignRoundInput,
  AssignRoundOptions,
  AssignRoundResult,
  RoundQuestion,
} from "./room/assign.ts";
export { assignRound } from "./room/assign.ts";
export type {
  BattleState,
  BattleStateConfig,
  BattleTerminationReason,
  RoundResolution,
} from "./room/battle-state.ts";
export { createBattleState } from "./room/battle-state.ts";
export type {
  BattleCommand,
  BattleEndCommandReason,
} from "./room/commands.ts";
export type {
  BattleEffect,
  BattleErrorCode,
  CommandResult,
} from "./room/reducer.ts";
export { applyCommand } from "./room/reducer.ts";
export type {
  RoomEngine,
  RoomEngineOptions,
  RoomQuestion,
} from "./room/room-engine.ts";
export { createRoomEngine } from "./room/room-engine.ts";
export type {
  CommittedSchedule,
  RoundScheduleInput,
  ScheduleCommitResult,
} from "./room/scheduling.ts";
export {
  assertScheduleCommitted,
  commitRoundSchedule,
} from "./room/scheduling.ts";
export type {
  StartConditionError,
  StartConditionInput,
  StartConditionResult,
} from "./room/start-conditions.ts";
export { checkStartConditions } from "./room/start-conditions.ts";
