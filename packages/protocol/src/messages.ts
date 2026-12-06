import type {
  AttemptId,
  BattleId,
  ClientMonoMs,
  PlayerId,
  RoundId,
  ServerMonoMs,
} from "@morse/domain";

import type { ProtocolAccompanimentPlan } from "./accompaniment.ts";

/** すべてのメッセージに付く共通情報。 */
export interface MessageEnvelope {
  readonly connectionSessionId: string;
  readonly messageId: string;
  readonly protocolVersion: "1";
  /** クライアントの操作要求ID。応答の対応付けに使う。 */
  readonly requestId?: number;
}

/** 戦闘中の操作に付くスコープ。 */
export interface BattleScope {
  readonly battleId: BattleId;
  readonly epoch: number;
  readonly roundId: RoundId;
}

/** 入力エッジ。得点は含まない（採点はサーバーだけが行う）。 */
export interface InputEdge {
  readonly kind: "cancel" | "press" | "release";
  readonly occurredAtClientMonoMs: ClientMonoMs;
  readonly sequence: number;
}

export interface CreateRoomMessage extends MessageEnvelope {
  readonly type: "create_room";
}

export const AVATAR_SHAPES = ["square", "triangle", "circle"] as const;
export type AvatarShape = (typeof AVATAR_SHAPES)[number];

export interface JoinRoomMessage extends MessageEnvelope {
  readonly avatarCoreShape?: AvatarShape;
  readonly avatarShape: AvatarShape;
  readonly displayName: string;
  readonly roomCode: string;
  readonly type: "join_room";
}

export interface ReadyMessage extends MessageEnvelope {
  readonly type: "ready";
}

export interface StartBattleMessage extends MessageEnvelope {
  readonly type: "start_battle";
}

export interface ClockProbeMessage extends MessageEnvelope {
  readonly clientMonoMs: ClientMonoMs;
  readonly type: "clock_probe";
}

export interface RoundPlanReadyMessage extends MessageEnvelope, BattleScope {
  readonly planId: string;
  readonly type: "round_plan_ready";
}

export interface SubmitAttemptMessage extends MessageEnvelope, BattleScope {
  readonly attemptId: AttemptId;
  readonly inputs: readonly InputEdge[];
  readonly type: "submit_attempt";
}

export interface LeaveRoomMessage extends MessageEnvelope {
  readonly type: "leave_room";
}

export interface AudioReadyMessage extends MessageEnvelope {
  readonly audioReady: boolean;
  readonly type: "audio_ready";
}

export interface AudioPlanReadyMessage extends MessageEnvelope, BattleScope {
  readonly planId: string;
  readonly ready: boolean;
  readonly type: "audio_plan_ready";
}

export interface RuntimeFaultMessage extends MessageEnvelope {
  readonly code: string;
  readonly type: "runtime_fault";
}

export interface JoinedMessage extends MessageEnvelope {
  readonly playerId: PlayerId;
  readonly role: "host" | "participant";
  readonly roomId: string;
  readonly type: "joined";
}

export interface RoomSnapshotMessage extends MessageEnvelope {
  readonly snapshot: unknown;
  readonly type: "room_snapshot";
}

export interface ClockReplyMessage extends MessageEnvelope {
  readonly clientMonoMs: ClientMonoMs;
  readonly replyToMessageId: string;
  readonly serverMonoMs: ServerMonoMs;
  readonly type: "clock_reply";
}

export interface RoundPlanAssignment {
  readonly assignmentId: string;
  readonly exampleEndsAtUnits: number;
  readonly exampleStartsAtUnits: number;
  readonly patternId: string;
  readonly playerId: PlayerId;
  readonly questionId: string;
}

export interface RoundPlanSchedule {
  readonly endsAtServerMonoMs: ServerMonoMs;
  readonly startsAtServerMonoMs: ServerMonoMs;
}

export interface RoundPlan {
  readonly accompaniment: ProtocolAccompanimentPlan;
  readonly assignments: readonly RoundPlanAssignment[];
  readonly bpm: number;
  readonly configVersion: string;
  readonly epoch: number;
  readonly roundId: RoundId;
  readonly schedule: RoundPlanSchedule;
}

export interface RoundPlanMessage extends MessageEnvelope {
  readonly plan: RoundPlan;
  readonly type: "round_plan";
}

export interface ScheduleCommittedMessage extends MessageEnvelope, BattleScope {
  readonly planId: string;
  readonly startsAtServerMonoMs: ServerMonoMs;
  readonly type: "schedule_committed";
}

export interface AttemptAckMessage extends MessageEnvelope, BattleScope {
  readonly attemptId: AttemptId;
  readonly status: "accepted" | "duplicate";
  readonly type: "attempt_ack";
}

export interface ResolvedScore {
  readonly playerId: PlayerId;
  readonly score: number;
}

export interface ResolvedCounts {
  readonly close: number;
  readonly extra: number;
  readonly miss: number;
  readonly perfect: number;
}

export interface ResolvedScoreDetail extends ResolvedScore {
  readonly counts: ResolvedCounts;
}

export interface RoundResolvedMessage extends MessageEnvelope, BattleScope {
  readonly result: {
    readonly comboStreak?: number;
    readonly damage: number;
    readonly damageMultiplier?: number;
    readonly hpAfter: number;
    readonly resultId: string;
    readonly scores: readonly ResolvedScoreDetail[];
    readonly syncBonus?: boolean;
  };
  readonly type: "round_resolved";
}

export interface NoteJudgedMessage extends MessageEnvelope, BattleScope {
  readonly eventId: string;
  readonly inputSequence: number;
  readonly occurredAtServerMonoMs: ServerMonoMs;
  readonly playerId: PlayerId;
  readonly serverMonoMs: ServerMonoMs;
  readonly type: "note_judged";
  readonly verdict: "perfect" | "close" | "miss";
}

export interface BattleEndedMessage extends MessageEnvelope {
  readonly battleId: BattleId;
  readonly epoch: number;
  readonly reason: "all_players_disconnected" | "host_disconnected";
  readonly type: "battle_ended";
}

export interface ErrorMessage extends MessageEnvelope {
  readonly code: string;
  readonly type: "error";
}

export type ClientMessage =
  | CreateRoomMessage
  | JoinRoomMessage
  | ReadyMessage
  | StartBattleMessage
  | ClockProbeMessage
  | RoundPlanReadyMessage
  | SubmitAttemptMessage
  | LeaveRoomMessage
  | AudioReadyMessage
  | AudioPlanReadyMessage
  | RuntimeFaultMessage;

export type ServerMessage =
  | JoinedMessage
  | RoomSnapshotMessage
  | ClockReplyMessage
  | RoundPlanMessage
  | ScheduleCommittedMessage
  | AttemptAckMessage
  | RoundResolvedMessage
  | NoteJudgedMessage
  | BattleEndedMessage
  | ErrorMessage;

export type ProtocolMessage = ClientMessage | ServerMessage;

export const PROTOCOL_MESSAGE_TYPES = [
  "create_room",
  "join_room",
  "ready",
  "start_battle",
  "clock_probe",
  "round_plan_ready",
  "submit_attempt",
  "leave_room",
  "audio_ready",
  "audio_plan_ready",
  "runtime_fault",
  "joined",
  "room_snapshot",
  "clock_reply",
  "round_plan",
  "schedule_committed",
  "attempt_ack",
  "round_resolved",
  "note_judged",
  "battle_ended",
  "error",
] as const;

export type ProtocolMessageType = (typeof PROTOCOL_MESSAGE_TYPES)[number];
