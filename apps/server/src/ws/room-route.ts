import { randomUUID } from "node:crypto";

import type { RoomEngine, TransportPort } from "@morse/application";
import {
  asBattleId,
  asPlayerId,
  asRoomId,
  asRoundId,
  asServerMonoMs,
} from "@morse/domain";
import type { ClientMessage, InputEdge } from "@morse/protocol";
import { validateMessage } from "@morse/protocol";
import type { AttemptStore } from "@morse/server-runtime";
import {
  createAttemptStore,
  createCollectWindow,
  createRoomActor,
  createScheduleBroadcaster,
} from "@morse/server-runtime";

import type {
  RoomHandle,
  RoomRegistry,
  TicketRecord,
} from "./room-registry.ts";

/** 送信だけを必要とする socket の最小形。 */
export interface SocketPort {
  readonly close: (code?: number, reason?: string) => void;
  readonly readyState?: number;
  readonly send: (data: string) => void;
}

export interface IncomingPort {
  readonly data: unknown;
}

export interface SocketHandlers {
  readonly onClose?: (event: unknown, ws: unknown) => void;
  readonly onMessage?: (event: unknown, ws: unknown) => void;
  readonly onOpen?: (event: unknown, ws: unknown) => void;
}

const EPOCH = 1;
const COLLECT_WINDOW_GRACE_MS = 500;

/** 部屋ごとに異なる戦闘ID。他部屋の提出を区別するために使う。 */
function battleIdOf(roomId: string): string {
  return `battle:${roomId}`;
}

interface PendingAttemptSubmission {
  readonly attemptId: string;
  readonly battleId: string;
  readonly epoch: number;
  readonly requestId: number;
  readonly roundId: string;
  readonly status: "accepted" | "duplicate";
}

interface Connection {
  pendingAttempt: PendingAttemptSubmission | null;
  playerId: string | null;
  readonly role: "host" | "participant";
  readonly sessionId: string;
  readonly transport: TransportPort;
}

interface RoomState {
  actor: ReturnType<typeof createRoomActor>;
  attempts: AttemptStore | null;
  audioPlanReady: boolean;
  battleId: string | null;
  collectWindow: ReturnType<typeof createCollectWindow> | null;
  readonly connections: Map<SocketPort, Connection>;
  currentPhase: string;
  currentRoundId: string | null;
  hostDisconnectTimer: ReturnType<typeof setTimeout> | null;
  lastResolvedKey: string | null;
  preparedRoundId: string | null;
  readonly rejectedAttempts: Map<string, string>;
  readonly room: RoomHandle;
  scheduled: ReturnType<typeof createScheduleBroadcaster> | null;
  scheduledRoundId: string | null;
  scheduledStartsAtMs: number | null;
}

function envelope(sessionId: string) {
  return {
    connectionSessionId: sessionId,
    messageId: randomUUID(),
    protocolVersion: "1" as const,
  };
}

function sendTo(
  socket: SocketPort,
  sessionId: string,
  message: Record<string, unknown>
) {
  if (socket.readyState !== undefined && socket.readyState !== 1) {
    return;
  }
  try {
    socket.send(JSON.stringify({ ...message, ...envelope(sessionId) }));
  } catch {
    // 送信直前に切断されたソケットは無視する
  }
}

function sendError(
  socket: SocketPort,
  sessionId: string,
  code: string,
  requestId?: number
) {
  sendTo(socket, sessionId, {
    code,
    ...(requestId === undefined ? {} : { requestId }),
    type: "error",
  });
}

/** 入力エッジを採点用の押下・保持へ変換する。得点はサーバーだけが決める。 */
export function toPlayedNotes(
  inputs: readonly InputEdge[],
  options: { readonly offsetMs?: number; readonly windowStartMs?: number } = {}
): readonly { readonly durationMs: number; readonly startMs: number }[] {
  const offset = options.offsetMs ?? 0;
  const windowStart = options.windowStartMs ?? 0;
  const notes: { durationMs: number; startMs: number }[] = [];
  let pressedAt: number | null = null;

  for (const input of inputs) {
    if (input.kind === "press") {
      pressedAt =
        (input.occurredAtClientMonoMs as number) + offset - windowStart;
      continue;
    }
    if (pressedAt === null) {
      continue;
    }
    if (input.kind === "release") {
      const releasedAt =
        (input.occurredAtClientMonoMs as number) + offset - windowStart;
      notes.push({
        durationMs: Math.max(0, releasedAt - pressedAt),
        startMs: pressedAt,
      });
    }
    pressedAt = null;
  }

  return notes;
}

export type AdminRoomPlayer = ReturnType<
  RoomEngine["getStateSummary"]
>["players"][number];

export interface AdminRoomSummary {
  readonly audioEnabled: boolean;
  readonly battleId: string | null;
  readonly bossHp: number;
  readonly hostOnline: boolean;
  readonly maxHp: number;
  readonly phase: string;
  readonly players: readonly AdminRoomPlayer[];
  readonly roomCode: string;
  readonly roomId: string;
  readonly roundId: string | null;
}

export interface CreateRoomServiceOptions {
  /** ホスト切断後にバトル終了を猶予する時間（ms）。0は即時終了。 */
  readonly hostDisconnectGraceMs?: number;
}

export interface RoomService {
  readonly abortBattle: (roomId: string) => boolean;
  readonly clearRoom: (
    roomId: string
  ) => { readonly evictedCount: number } | null;
  readonly dispose: () => void;
  readonly handlers: (identity: unknown) => SocketHandlers;
  readonly kickPlayer: (
    roomId: string,
    playerId: string
  ) => { readonly foundRoom: boolean; readonly kicked: boolean };
  readonly listAdminRooms: () => readonly AdminRoomSummary[];
  readonly pruneIdleRooms: () => number;
  readonly returnToLobby: (roomId: string) => boolean;
}

/**
 * 部屋の WebSocket 処理。認証済みチケットの role と roomId だけを信頼し、
 * 本文の role / playerId は使わない。部屋の状態はメモリ内だけに置く。
 */
export function createRoomService(
  registry: RoomRegistry,
  options: CreateRoomServiceOptions = {}
): RoomService {
  const hostDisconnectGraceMs =
    typeof options.hostDisconnectGraceMs === "number" &&
    Number.isFinite(options.hostDisconnectGraceMs) &&
    options.hostDisconnectGraceMs > 0
      ? options.hostDisconnectGraceMs
      : 0;
  const rooms = new Map<string, RoomState>();
  const socketRooms = new Map<SocketPort, RoomState>();

  const stateOf = (room: RoomHandle): RoomState => {
    const found = rooms.get(room.roomId);
    if (found) {
      return found;
    }
    const created: RoomState = {
      actor: createRoomActor({
        hp: room.engine.getStateSummary().maxHp,
        now: registry.now,
      }),
      attempts: null,
      audioPlanReady: false,
      battleId: battleIdOf(room.roomId),
      collectWindow: null,
      connections: new Map(),
      currentPhase: "lobby",
      currentRoundId: null,
      hostDisconnectTimer: null,
      lastResolvedKey: null,
      preparedRoundId: null,
      rejectedAttempts: new Map(),
      room,
      scheduled: null,
      scheduledRoundId: null,
      scheduledStartsAtMs: null,
    };
    rooms.set(room.roomId, created);
    return created;
  };

  const clearHostDisconnectTimer = (state: RoomState) => {
    if (state.hostDisconnectTimer !== null) {
      clearTimeout(state.hostDisconnectTimer);
      state.hostDisconnectTimer = null;
    }
  };

  const hasConnectedHost = (state: RoomState): boolean =>
    [...state.connections.values()].some((conn) => conn.role === "host");

  const isBattleActive = (state: RoomState): boolean =>
    state.currentPhase !== "lobby" && state.currentPhase !== "ended";

  const resetRoundState = (state: RoomState) => {
    state.attempts = null;
    state.collectWindow = null;
    state.currentRoundId = null;
    state.lastResolvedKey = null;
    state.preparedRoundId = null;
    state.rejectedAttempts.clear();
    state.scheduled = null;
    state.scheduledRoundId = null;
    state.scheduledStartsAtMs = null;
    state.actor.beginRound();
  };

  const replacePreviousHost = (state: RoomState, nextSocket: SocketPort) => {
    clearHostDisconnectTimer(state);
    for (const [existingSocket, existingConn] of [...state.connections]) {
      if (existingSocket !== nextSocket && existingConn.role === "host") {
        state.connections.delete(existingSocket);
        socketRooms.delete(existingSocket);
        existingConn.transport.dispose();
        try {
          existingSocket.close(1000, "replaced");
        } catch {
          // 既に閉じているソケットは無視する
        }
      }
    }
    state.actor.reconnectHost();
  };

  const broadcast = (state: RoomState, message: Record<string, unknown>) => {
    for (const [socket, connection] of state.connections) {
      sendTo(socket, connection.sessionId, message);
    }
  };

  const attach = (
    state: RoomState,
    socket: SocketPort,
    role: "host" | "participant",
    roomCode: string
  ): Connection => {
    const sessionId = `session-${randomUUID()}`;
    const transport = state.room.engine.connect(sessionId);
    const connection: Connection = {
      pendingAttempt: null,
      playerId: null,
      role,
      sessionId,
      transport,
    };

    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: engineの応答種別ごとの分岐を1箇所に保つ
    transport.subscribe((engineMessage) => {
      if (engineMessage.type === "snapshot") {
        const snapshot = engineMessage.snapshot as {
          readonly selfPlayerId?: string | null;
        };
        connection.playerId = snapshot.selfPlayerId ?? null;
        if (connection.playerId !== null) {
          state.actor.connectPlayer(asPlayerId(connection.playerId));
        }
        const gameView = engineMessage.snapshot as Record<string, unknown>;
        const previousPhase = state.currentPhase;
        if (typeof gameView.phase === "string") {
          state.currentPhase = gameView.phase;
        }
        const scopedBattleId =
          typeof gameView.battleId === "string"
            ? `${state.room.roomId}:${gameView.battleId}`
            : null;
        const battleChanged =
          scopedBattleId !== null && scopedBattleId !== state.battleId;
        if (scopedBattleId !== null) {
          state.battleId = scopedBattleId;
        }
        const nextRoundId =
          typeof gameView.roundId === "string" ? gameView.roundId : null;
        if (nextRoundId !== state.currentRoundId || battleChanged) {
          state.currentRoundId = nextRoundId;
          state.attempts = null;
          state.collectWindow = null;
          state.rejectedAttempts.clear();
        }
        if (gameView.phase === "ended" && previousPhase !== "ended") {
          clearHostDisconnectTimer(state);
          resetRoundState(state);
        }
        sendTo(socket, connection.sessionId, {
          snapshot: {
            ...gameView,
            ...(scopedBattleId === null ? {} : { battleId: scopedBattleId }),
          },
          type: "room_snapshot",
        });
        const roundId =
          typeof gameView.roundId === "string" ? gameView.roundId : null;
        if (roundId && gameView.phase === "count_in") {
          if (state.preparedRoundId !== roundId) {
            state.preparedRoundId = roundId;
            const preparedBattleId = state.battleId ?? "";
            queueMicrotask(() => {
              broadcast(state, {
                planId: roundId,
                roundId: asRoundId(roundId),
                type: "round_prepared",
                battleId: asBattleId(preparedBattleId),
                epoch: EPOCH,
              });
            });
          }
          const timing = gameView.timing as {
            readonly phaseStartsAtServerMonoMs?: number;
          };
          if (
            typeof timing.phaseStartsAtServerMonoMs === "number" &&
            (!state.scheduled ||
              state.scheduledStartsAtMs !== timing.phaseStartsAtServerMonoMs)
          ) {
            state.scheduledStartsAtMs = timing.phaseStartsAtServerMonoMs;
            state.scheduledRoundId = null;
            state.scheduled = createScheduleBroadcaster({
              epoch: EPOCH,
              marginMs: 0,
              nowMs: registry.now,
              startsAtServerMonoMs: timing.phaseStartsAtServerMonoMs,
            });
          }
          if (state.scheduled && state.scheduledRoundId !== roundId) {
            const result = state.scheduled.report({
              audioPlanReady: state.audioPlanReady,
              host: true,
              roundPlanReady: true,
            });
            if (result?.kind === "committed") {
              state.scheduledRoundId = roundId;
              const committedBattleId = state.battleId ?? "";
              const startsAtServerMonoMs = asServerMonoMs(
                result.startsAtServerMonoMs
              );
              queueMicrotask(() => {
                broadcast(state, {
                  planId: roundId,
                  roundId: asRoundId(roundId),
                  startsAtServerMonoMs,
                  type: "round_scheduled",
                  battleId: asBattleId(committedBattleId),
                  epoch: EPOCH,
                });
                broadcast(state, {
                  planId: roundId,
                  startsAtServerMonoMs,
                  type: "schedule_committed",
                  battleId: asBattleId(committedBattleId),
                  epoch: EPOCH,
                  roundId: asRoundId(roundId),
                });
              });
            }
          }
        }
        const timingForWindow = gameView.timing as {
          readonly phaseEndsAtServerMonoMs?: number;
        };
        if (
          !state.collectWindow &&
          gameView.phase === "perform" &&
          typeof timingForWindow.phaseEndsAtServerMonoMs === "number"
        ) {
          state.collectWindow = createCollectWindow({
            graceMs: COLLECT_WINDOW_GRACE_MS,
            inputEndsAtMs: timingForWindow.phaseEndsAtServerMonoMs,
          });
        }
        return;
      }
      if (engineMessage.type === "action_result") {
        if (engineMessage.requestId === 0 && connection.pendingAttempt) {
          const pending = connection.pendingAttempt;
          connection.pendingAttempt = null;
          if (engineMessage.result.ok) {
            sendTo(socket, connection.sessionId, {
              attemptId: pending.attemptId,
              battleId: pending.battleId,
              epoch: pending.epoch,
              roundId: pending.roundId,
              status: pending.status,
              type: "attempt_ack",
            });
          } else {
            state.rejectedAttempts.set(
              pending.attemptId,
              engineMessage.result.error
            );
            sendError(
              socket,
              connection.sessionId,
              engineMessage.result.error,
              pending.requestId
            );
          }
          return;
        }
        if (engineMessage.requestId <= 0) {
          return;
        }
        if (engineMessage.result.ok) {
          sendTo(socket, connection.sessionId, {
            requestId: engineMessage.requestId,
            result: {
              ok: true,
              roomCode: state.room.code,
              roomId: state.room.roomId,
            },
            type: "action_result",
          });
        } else {
          sendError(
            socket,
            connection.sessionId,
            engineMessage.result.error,
            engineMessage.requestId
          );
          if (
            connection.role === "participant" &&
            connection.playerId === null
          ) {
            state.connections.delete(socket);
            socketRooms.delete(socket);
            connection.transport.dispose();
          }
        }
        return;
      }
      if (engineMessage.type === "event") {
        const eventMessage = engineMessage.event as {
          readonly battleId?: string;
          readonly result?: {
            readonly comboStreak?: number;
            readonly damage: number;
            readonly damageMultiplier?: number;
            readonly hpAfter: number;
            readonly hpBefore: number;
            readonly denominator: number;
            readonly includedPlayerIds: readonly string[];
            readonly resultId: string;
            readonly scores: readonly {
              readonly playerId: string;
              readonly score: number;
            }[];
            readonly syncBonus?: boolean;
          };
          readonly roundId?: string;
          readonly type?: string;
        };
        const eventBattleId =
          typeof eventMessage.battleId === "string"
            ? `${state.room.roomId}:${eventMessage.battleId}`
            : (state.battleId ?? battleIdOf(state.room.roomId));
        if (eventMessage.type === "note_judged") {
          const judged = eventMessage as unknown as {
            readonly eventId: string;
            readonly inputSequence: number;
            readonly occurredAtServerMonoMs: number;
            readonly playerId: string;
            readonly serverMonoMs: number;
            readonly verdict: "perfect" | "close" | "miss";
          };
          broadcast(state, {
            ...envelope("broadcast"),
            battleId: asBattleId(eventBattleId),
            epoch: EPOCH,
            eventId: judged.eventId,
            inputSequence: judged.inputSequence,
            occurredAtServerMonoMs: asServerMonoMs(
              judged.occurredAtServerMonoMs
            ),
            playerId: asPlayerId(judged.playerId),
            roundId: asRoundId(eventMessage.roundId ?? ""),
            serverMonoMs: asServerMonoMs(judged.serverMonoMs),
            type: "note_judged",
            verdict: judged.verdict,
          });
          return;
        }
        if (eventMessage.type !== "round_resolved" || !eventMessage.result) {
          return;
        }
        const resolved = {
          result: {
            ...(typeof eventMessage.result.comboStreak === "number"
              ? { comboStreak: eventMessage.result.comboStreak }
              : {}),
            damage: eventMessage.result.damage,
            ...(typeof eventMessage.result.damageMultiplier === "number"
              ? { damageMultiplier: eventMessage.result.damageMultiplier }
              : {}),
            hpAfter: eventMessage.result.hpAfter,
            hpBefore: eventMessage.result.hpBefore,
            denominator: eventMessage.result.denominator,
            includedPlayerIds: eventMessage.result.includedPlayerIds,
            resultId: eventMessage.result.resultId,
            scores: eventMessage.result.scores.map((score) => ({
              counts: (score as { readonly counts?: unknown }).counts ?? {
                close: 0,
                extra: 0,
                miss: 0,
                perfect: 0,
              },
              playerId: asPlayerId(score.playerId),
              score: score.score,
            })),
            ...(typeof eventMessage.result.syncBonus === "boolean"
              ? { syncBonus: eventMessage.result.syncBonus }
              : {}),
          },
          type: "round_resolved",
          battleId: asBattleId(eventBattleId),
          epoch: EPOCH,
          roundId: asRoundId(eventMessage.roundId ?? ""),
        };
        const resolvedKey = `${eventBattleId}:${eventMessage.roundId ?? ""}:${eventMessage.result.resultId}`;
        if (state.lastResolvedKey !== resolvedKey) {
          state.lastResolvedKey = resolvedKey;
          state.attempts?.resolve();
          state.attempts = null;
          state.collectWindow = null;
          state.rejectedAttempts.clear();
          state.scheduled = null;
          state.scheduledRoundId = null;
          state.scheduledStartsAtMs = null;
        }
        // engine は接続ごとに1回ずつ event を流すため、この接続にだけ送る。
        sendTo(socket, connection.sessionId, resolved);
      }
    });

    state.connections.set(socket, connection);
    socketRooms.set(socket, state);
    registry.touchRoom(state.room.roomId);
    void roomCode;
    return connection;
  };

  const enqueueActorFinishes = (state: RoomState) => {
    for (const request of state.actor.finishRequests()) {
      registry.enqueueFinishRequest({
        reason: request.reason,
        roomId: state.room.roomId,
      });
    }
    state.actor.clearFinishRequests();
  };

  const scheduleHostDisconnect = (state: RoomState) => {
    clearHostDisconnectTimer(state);
    const timer = setTimeout(() => {
      state.hostDisconnectTimer = null;
      if (isBattleActive(state) && !hasConnectedHost(state)) {
        enqueueActorFinishes(state);
      } else {
        state.actor.clearFinishRequests();
      }
    }, hostDisconnectGraceMs);
    timer.unref();
    state.hostDisconnectTimer = timer;
  };

  const flushFinishesAfterDisconnect = (
    state: RoomState,
    wasActive: boolean
  ) => {
    if (!wasActive) {
      state.actor.clearFinishRequests();
      return;
    }
    const hasAllLeft = state.actor
      .finishRequests()
      .some((request) => request.reason === "all_players_disconnected");
    if (state.hostDisconnectTimer === null) {
      enqueueActorFinishes(state);
    } else if (hasAllLeft) {
      clearHostDisconnectTimer(state);
      registry.enqueueFinishRequest({
        reason: "all_players_disconnected",
        roomId: state.room.roomId,
      });
      state.actor.clearFinishRequests();
    }
    if (state.connections.size === 0 && !hasAllLeft) {
      clearHostDisconnectTimer(state);
      registry.enqueueFinishRequest({
        reason: "all_players_disconnected",
        roomId: state.room.roomId,
      });
      state.actor.clearFinishRequests();
    }
  };

  const handleDisconnect = (
    socket: SocketPort,
    ticket: TicketRecord | null
  ) => {
    const state = socketRooms.get(socket);
    if (!state) {
      return;
    }
    const connection = state.connections.get(socket);
    connection?.transport.dispose();
    state.connections.delete(socket);
    socketRooms.delete(socket);
    if (state.connections.size === 0) {
      registry.touchRoom(state.room.roomId);
    }
    const active = isBattleActive(state);
    if (connection?.role === "host" || ticket?.role === "host") {
      if (!hasConnectedHost(state) && active) {
        state.actor.disconnectHost();
        if (hostDisconnectGraceMs > 0) {
          scheduleHostDisconnect(state);
        }
      }
    } else if (connection?.playerId) {
      state.actor.disconnectPlayer(asPlayerId(connection.playerId));
    }
    flushFinishesAfterDisconnect(state, active);
  };

  const validateSubmitAttempt = (
    state: RoomState,
    connection: Connection,
    ticket: TicketRecord,
    message: Extract<ClientMessage, { readonly type: "submit_attempt" }>
  ): string | null => {
    if (ticket.role !== "participant") {
      return "NOT_HOST";
    }
    if (message.battleId !== state.battleId) {
      return "FORBIDDEN";
    }
    if (connection.playerId === null) {
      return "INVALID_PHASE";
    }
    const wrongPhase =
      state.currentPhase !== "perform" && state.currentPhase !== "collect";
    const wrongRound =
      state.currentRoundId !== null && message.roundId !== state.currentRoundId;
    if (wrongPhase || wrongRound) {
      return "STALE_ATTEMPT";
    }
    return state.rejectedAttempts.get(message.attemptId) ?? null;
  };

  const handleSubmitAttempt = (
    socket: SocketPort,
    state: RoomState,
    connection: Connection,
    ticket: TicketRecord,
    message: Extract<ClientMessage, { readonly type: "submit_attempt" }>,
    requestId: number
  ) => {
    const validationError = validateSubmitAttempt(
      state,
      connection,
      ticket,
      message
    );
    if (validationError !== null) {
      sendError(socket, connection.sessionId, validationError, requestId);
      return;
    }
    if (!state.attempts) {
      state.attempts = createAttemptStore({
        battleId: state.battleId ?? message.battleId,
        deadlineMs:
          state.collectWindow?.deadlineMs() ?? registry.now() + 10_000,
        epoch: EPOCH,
        roundId: message.roundId,
      });
    }
    const acknowledged = state.attempts.acknowledge({
      attemptId: message.attemptId,
      battleId: message.battleId,
      epoch: message.epoch,
      fingerprint: JSON.stringify(message.inputs),
      receivedAtMs: registry.now(),
      revision: message.epoch,
      roundId: message.roundId,
    });
    if (!acknowledged.ok) {
      sendError(socket, connection.sessionId, acknowledged.error, requestId);
      return;
    }
    if (acknowledged.ack.status === "duplicate") {
      sendTo(socket, connection.sessionId, {
        attemptId: message.attemptId,
        battleId: message.battleId,
        epoch: message.epoch,
        roundId: message.roundId,
        status: acknowledged.ack.status,
        type: "attempt_ack",
      });
      return;
    }
    connection.pendingAttempt = {
      attemptId: message.attemptId,
      battleId: message.battleId,
      epoch: message.epoch,
      requestId,
      roundId: message.roundId,
      status: acknowledged.ack.status,
    };
    try {
      connection.transport.send({
        attemptId: message.attemptId,
        epoch: message.epoch,
        played: toPlayedNotes(message.inputs),
        playerId: asPlayerId(connection.playerId as string),
        requestId: 0,
        roundId: message.roundId,
        type: "submit_attempt",
      });
    } finally {
      if (connection.pendingAttempt !== null) {
        connection.pendingAttempt = null;
        sendError(socket, connection.sessionId, "INVALID_PHASE", requestId);
      }
    }
  };

  const handlers = (identity: unknown): SocketHandlers => {
    const ticket = identity as TicketRecord | null;

    return {
      onClose: (_event, ws) => {
        handleDisconnect(ws as SocketPort, ticket);
      },
      // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: 接続ごとの状態解決とメッセージ分岐を1箇所に保つ
      onMessage: (event, ws) => {
        const socket = ws as SocketPort;
        const raw = (event as IncomingPort).data;
        const fallbackSession = `session-${randomUUID()}`;

        if (typeof raw !== "string") {
          sendError(socket, fallbackSession, "INVALID_MESSAGE");
          return;
        }

        let parsed: unknown;
        try {
          parsed = JSON.parse(raw);
        } catch {
          sendError(socket, fallbackSession, "INVALID_MESSAGE");
          return;
        }

        const result = validateMessage(parsed);
        if (!result.ok) {
          sendError(
            socket,
            fallbackSession,
            result.errors[0]?.code ?? "INVALID_MESSAGE"
          );
          return;
        }
        const message = result.value as ClientMessage;

        if (!ticket) {
          sendError(socket, fallbackSession, "UNAUTHORIZED");
          return;
        }

        if (message.type === "clock_probe") {
          const serverNow = registry.now();
          const existingRoomState = socketRooms.get(socket);
          const existingConnection = existingRoomState?.connections.get(socket);
          sendTo(socket, existingConnection?.sessionId ?? fallbackSession, {
            clientMonoMs: message.clientMonoMs,
            replyToMessageId: message.messageId,
            serverMonoMs: asServerMonoMs(serverNow),
            type: "clock_reply",
          });
          return;
        }

        const existingState = socketRooms.get(socket);
        let room: RoomHandle | null = existingState?.room ?? null;
        if (!room && message.type === "join_room") {
          room = registry.findRoomByCode(message.roomCode);
        }
        if (!room && ticket.roomId) {
          room = registry.getRoom(ticket.roomId);
        }

        if (!room) {
          sendError(socket, fallbackSession, "ROOM_NOT_FOUND");
          return;
        }

        const state = stateOf(room);
        const requestId =
          (message as { readonly requestId?: number }).requestId ?? 0;
        let connection = state.connections.get(socket);

        if (!connection) {
          if (message.type === "join_room") {
            if (ticket.role !== "participant") {
              sendError(socket, fallbackSession, "NOT_HOST", requestId);
              return;
            }
            connection = attach(state, socket, "participant", state.room.code);
            connection.transport.send({
              avatarShape: message.avatarShape,
              avatarCoreShape: message.avatarCoreShape ?? "circle",
              displayName: message.displayName,
              requestId,
              roomCode: state.room.code,
              type: "join_room",
            });
          } else if (ticket.role === "host") {
            replacePreviousHost(state, socket);
            connection = attach(state, socket, "host", room.code);
            connection.transport.send({ requestId: 0, type: "create_room" });
          } else {
            sendError(socket, fallbackSession, "INVALID_MESSAGE", requestId);
            return;
          }
          return;
        }

        switch (message.type) {
          case "create_room":
            sendTo(socket, connection.sessionId, {
              requestId,
              result: {
                ok: true,
                roomCode: state.room.code,
                roomId: state.room.roomId,
              },
              type: "action_result",
            });
            return;
          case "join_room":
            sendError(socket, connection.sessionId, "INVALID_PHASE", requestId);
            return;
          case "ready":
            connection.transport.send({
              requestId,
              type: "ready",
            });
            return;
          case "start_battle":
            if (
              ticket.role === "host" &&
              (state.currentPhase === "lobby" || state.currentPhase === "ended")
            ) {
              clearHostDisconnectTimer(state);
              state.actor.clearFinishRequests();
              resetRoundState(state);
            }
            connection.transport.send({
              requestId,
              type: "start_battle",
            });
            return;
          case "audio_ready":
            if (ticket.role !== "host") {
              sendError(socket, connection.sessionId, "NOT_HOST", requestId);
              return;
            }
            state.audioPlanReady = message.audioReady;
            state.room.setAudioReady(message.audioReady);
            if (message.audioReady) {
              connection.transport.send({
                requestId,
                type: "enable_host_audio",
              });
            }
            return;
          case "submit_attempt":
            handleSubmitAttempt(
              socket,
              state,
              connection,
              ticket,
              message,
              requestId
            );
            return;
          case "leave_room":
            if (connection.playerId !== null) {
              state.actor.disconnectPlayer(asPlayerId(connection.playerId));
            }
            connection.transport.send({ requestId: 0, type: "leave_room" });
            connection.transport.dispose();
            state.connections.delete(socket);
            socketRooms.delete(socket);
            if (state.connections.size === 0) {
              registry.touchRoom(state.room.roomId);
            }
            flushFinishesAfterDisconnect(state, isBattleActive(state));
            closeSocketSafely(socket, 1000, "leave_room");
            return;
          default:
            sendError(
              socket,
              connection.sessionId,
              "INVALID_MESSAGE",
              requestId
            );
        }
      },
      onOpen: (_event, ws) => {
        const socket = ws as SocketPort;
        if (!ticket?.roomId || ticket.role !== "host") {
          return;
        }
        const room = registry.getRoom(ticket.roomId);
        if (!room) {
          return;
        }
        const state = stateOf(room);
        replacePreviousHost(state, socket);
        if (!state.connections.has(socket)) {
          const connection = attach(state, socket, "host", room.code);
          connection.transport.send({ requestId: 0, type: "create_room" });
        }
      },
    };
  };

  const resetActorForRoom = (state: RoomState) => {
    state.actor = createRoomActor({
      hp: state.room.engine.getStateSummary().maxHp,
      now: registry.now,
    });
    if ([...state.connections.values()].some((conn) => conn.role === "host")) {
      state.actor.reconnectHost();
    }
    for (const conn of state.connections.values()) {
      if (conn.role === "participant" && conn.playerId !== null) {
        state.actor.connectPlayer(asPlayerId(conn.playerId));
      }
    }
  };

  const listAdminRooms = (): readonly AdminRoomSummary[] =>
    registry.listRooms().map((room) => {
      const state = rooms.get(room.roomId);
      const summary = room.engine.getStateSummary();
      const hostOnline = state
        ? [...state.connections.values()].some((conn) => conn.role === "host")
        : false;
      return {
        audioEnabled: summary.audioEnabled,
        battleId: summary.battleId,
        bossHp: summary.bossHp,
        hostOnline,
        maxHp: summary.maxHp,
        phase: summary.phase,
        players: summary.players,
        roomCode: room.code,
        roomId: room.roomId,
        roundId: summary.roundId,
      };
    });

  const closeSocketSafely = (
    socket: SocketPort,
    code: number,
    reason: string
  ) => {
    try {
      socket.close(code, reason);
    } catch {
      // 既に閉じているソケットは無視する
    }
  };

  const evictParticipantSockets = (
    state: RoomState,
    predicate: (conn: Connection) => boolean,
    reason: string
  ) => {
    for (const [socket, conn] of [...state.connections]) {
      if (conn.role === "participant" && predicate(conn)) {
        state.connections.delete(socket);
        socketRooms.delete(socket);
        closeSocketSafely(socket, 4000, reason);
      }
    }
  };

  const kickPlayer = (
    roomId: string,
    playerId: string
  ): { readonly foundRoom: boolean; readonly kicked: boolean } => {
    const room = registry.getRoom(asRoomId(roomId));
    if (!room) {
      return { foundRoom: false, kicked: false };
    }
    const kicked = room.engine.kickPlayer(asPlayerId(playerId));
    if (!kicked) {
      return { foundRoom: true, kicked: false };
    }
    const state = rooms.get(room.roomId);
    if (!state) {
      return { foundRoom: true, kicked: true };
    }
    evictParticipantSockets(
      state,
      (conn) => conn.playerId === playerId,
      "kicked"
    );
    state.actor.disconnectPlayer(asPlayerId(playerId));
    state.actor.clearFinishRequests();
    const summary = room.engine.getStateSummary();
    state.currentPhase = summary.phase;
    if (summary.phase === "ended" || summary.phase === "lobby") {
      resetRoundState(state);
    }
    return { foundRoom: true, kicked: true };
  };

  const clearRoom = (
    roomId: string
  ): { readonly evictedCount: number } | null => {
    const room = registry.getRoom(asRoomId(roomId));
    if (!room) {
      return null;
    }
    const state = rooms.get(room.roomId);
    const evictedSockets: SocketPort[] = [];
    if (state) {
      clearHostDisconnectTimer(state);
      for (const [socket, conn] of [...state.connections]) {
        if (conn.role === "participant") {
          state.connections.delete(socket);
          socketRooms.delete(socket);
          evictedSockets.push(socket);
        }
      }
      resetRoundState(state);
      state.battleId = battleIdOf(room.roomId);
      state.currentPhase = "lobby";
      resetActorForRoom(state);
    }
    const evictedCount = room.engine.clearRoom();
    for (const socket of evictedSockets) {
      try {
        socket.close(4000, "room_cleared");
      } catch {
        // 既に閉じているソケットは無視する
      }
    }
    if (state) {
      resetRoundState(state);
      state.currentPhase = "lobby";
      state.actor.clearFinishRequests();
    }
    return { evictedCount };
  };

  const transitionRoomToLobby = (
    roomId: string,
    mode: "abort" | "return_to_lobby"
  ): boolean => {
    const room = registry.getRoom(asRoomId(roomId));
    if (!room) {
      return false;
    }
    const state = rooms.get(room.roomId);
    if (state) {
      clearHostDisconnectTimer(state);
      resetRoundState(state);
      state.battleId = battleIdOf(room.roomId);
      state.currentPhase = "lobby";
      resetActorForRoom(state);
    }
    if (mode === "abort") {
      room.engine.abortBattle();
    } else {
      room.engine.returnToLobby();
    }
    if (state) {
      resetRoundState(state);
      state.currentPhase = "lobby";
      state.actor.clearFinishRequests();
    }
    return true;
  };

  const dispose = () => {
    for (const state of rooms.values()) {
      clearHostDisconnectTimer(state);
    }
  };

  const pruneIdleRooms = (): number => {
    const pruned = registry.pruneIdleRooms((roomId) => {
      const state = rooms.get(roomId);
      return state !== undefined && state.connections.size > 0;
    });
    for (const roomId of pruned) {
      const state = rooms.get(roomId);
      if (state) {
        clearHostDisconnectTimer(state);
        rooms.delete(roomId);
      }
    }
    return pruned.length;
  };

  return {
    abortBattle: (roomId) => transitionRoomToLobby(roomId, "abort"),
    clearRoom,
    dispose,
    handlers,
    kickPlayer,
    listAdminRooms,
    pruneIdleRooms,
    returnToLobby: (roomId) => transitionRoomToLobby(roomId, "return_to_lobby"),
  };
}
