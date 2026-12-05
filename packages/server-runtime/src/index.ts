/** 公開入口。 */

export type { AttemptAck } from "./ack.ts";
export type {
  AllDisconnectedDecision,
  AllDisconnectedInput,
} from "./all-disconnected.ts";
export { decideAllDisconnected } from "./all-disconnected.ts";
export type {
  AttemptError,
  AttemptInput,
  AttemptResult,
  AttemptStore,
  AttemptStoreOptions,
} from "./attempt-store.ts";
export { createAttemptStore } from "./attempt-store.ts";
export type {
  CollectWindow,
  CollectWindowOptions,
  SubmissionState,
  WindowParticipant,
  WindowScore,
} from "./collect-window.ts";
export { createCollectWindow, finalizeWindowScores } from "./collect-window.ts";
export type { CommandQueue } from "./command-queue.ts";
export { createCommandQueue } from "./command-queue.ts";
export type {
  RoundParticipant,
  RoundStanding,
} from "./eligibility.ts";
export { computeRoundStanding } from "./eligibility.ts";
export type {
  BattleEndReason,
  HostDisconnectedDecision,
  HostDisconnectedInput,
} from "./host-disconnected.ts";
export {
  createBattleEndGuard,
  decideHostDisconnected,
} from "./host-disconnected.ts";
export type { HostLiveness, HostLivenessOptions } from "./host-liveness.ts";
export { createHostLiveness } from "./host-liveness.ts";
export type { JoinPolicy, JoinPolicyOptions } from "./join-policy.ts";
export { createJoinPolicy } from "./join-policy.ts";
export type { PlayerRecord, RejoinInput, RejoinResult } from "./rejoin.ts";
export { joinOrRejoin } from "./rejoin.ts";
export type {
  DisconnectReason,
  DisconnectRecord,
  FinishReason,
  FinishRequest,
  RoomActor,
  RoomActorOptions,
  RoundResult,
} from "./room-actor.ts";
export { createRoomActor } from "./room-actor.ts";
export type {
  ScheduleBroadcast,
  ScheduleBroadcastOptions,
  ScheduleReadiness,
} from "./schedule-broadcast.ts";
export { createScheduleBroadcaster } from "./schedule-broadcast.ts";
