import { randomUUID } from "node:crypto";

import type { TransportPort } from "@morse/application";
import {
  asBattleId,
  asPlayerId,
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

/** 部屋ごとに異なる戦闘ID。他部屋の提出を区別するために使う。 */
function battleIdOf(roomId: string): string {
  return `battle:${roomId}`;
}

interface Connection {
  playerId: string | null;
  readonly sessionId: string;
  readonly transport: TransportPort;
}

interface RoomState {
  actor: ReturnType<typeof createRoomActor>;
  attempts: AttemptStore | null;
  audioPlanReady: boolean;
  battleId: string | null;
  clockOffsetMs: number;
  collectWindow: ReturnType<typeof createCollectWindow> | null;
  readonly connections: Map<SocketPort, Connection>;
  hasClockModel: boolean;
  hostDisconnectQueued: boolean;
  inputWindowStartServerMs: number;
  preparedRoundId: string | null;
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
  socket.send(JSON.stringify({ ...message, ...envelope(sessionId) }));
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

export interface RoomService {
  readonly handlers: (identity: unknown) => SocketHandlers;
}

/**
 * 部屋の WebSocket 処理。認証済みチケットの role と roomId だけを信頼し、
 * 本文の role / playerId は使わない。部屋の状態はメモリ内だけに置く。
 */
export function createRoomService(registry: RoomRegistry): RoomService {
  const rooms = new Map<string, RoomState>();
  const socketRooms = new Map<SocketPort, RoomState>();

  const stateOf = (room: RoomHandle): RoomState => {
    const found = rooms.get(room.roomId);
    if (found) {
      return found;
    }
    const created: RoomState = {
      actor: createRoomActor({ hp: 1000, now: registry.now }),
      attempts: null,
      clockOffsetMs: 0,
      hasClockModel: false,
      inputWindowStartServerMs: 0,
      audioPlanReady: false,
      battleId: battleIdOf(room.roomId),
      collectWindow: null,
      preparedRoundId: null,
      scheduled: null,
      scheduledRoundId: null,
      scheduledStartsAtMs: null,
      connections: new Map(),
      hostDisconnectQueued: false,
      room,
    };
    rooms.set(room.roomId, created);
    return created;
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
    const connection: Connection = { playerId: null, sessionId, transport };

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
        sendTo(socket, connection.sessionId, {
          snapshot: {
            ...gameView,
            ...(gameView.battleId === null || gameView.battleId === undefined
              ? {}
              : { battleId: battleIdOf(state.room.roomId) }),
          },
          type: "room_snapshot",
        });
        const roundView = gameView.round as
          | {
              readonly inputWindow?: { readonly startsAtServerMonoMs?: number };
            }
          | null
          | undefined;
        if (
          gameView.phase === "perform" &&
          typeof roundView?.inputWindow?.startsAtServerMonoMs === "number"
        ) {
          state.inputWindowStartServerMs =
            roundView.inputWindow.startsAtServerMonoMs;
        }
        const roundId =
          typeof gameView.roundId === "string" ? gameView.roundId : null;
        if (roundId && gameView.phase === "count_in") {
          if (state.preparedRoundId !== roundId) {
            state.preparedRoundId = roundId;
            broadcast(state, {
              planId: roundId,
              roundId: asRoundId(roundId),
              type: "round_prepared",
              ...envelope("broadcast"),
              battleId: asBattleId(state.battleId ?? ""),
              epoch: EPOCH,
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
              broadcast(state, {
                planId: roundId,
                roundId: asRoundId(roundId),
                startsAtServerMonoMs: asServerMonoMs(
                  result.startsAtServerMonoMs
                ),
                type: "round_scheduled",
                ...envelope("broadcast"),
                battleId: asBattleId(state.battleId ?? ""),
                epoch: EPOCH,
              });
              broadcast(state, {
                planId: roundId,
                startsAtServerMonoMs: asServerMonoMs(
                  result.startsAtServerMonoMs
                ),
                type: "schedule_committed",
                ...envelope("broadcast"),
                battleId: asBattleId(state.battleId ?? ""),
                epoch: EPOCH,
                roundId: asRoundId(roundId),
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
            graceMs: 500,
            inputEndsAtMs: timingForWindow.phaseEndsAtServerMonoMs,
          });
        }
        return;
      }
      if (engineMessage.type === "action_result") {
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
        }
        return;
      }
      if (engineMessage.type === "event") {
        const eventMessage = engineMessage.event as {
          readonly result?: {
            readonly damage: number;
            readonly hpAfter: number;
            readonly hpBefore: number;
            readonly denominator: number;
            readonly includedPlayerIds: readonly string[];
            readonly resultId: string;
            readonly scores: readonly {
              readonly playerId: string;
              readonly score: number;
            }[];
          };
          readonly roundId?: string;
          readonly type?: string;
        };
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
            battleId: asBattleId(battleIdOf(state.room.roomId)),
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
            damage: eventMessage.result.damage,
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
          },
          type: "round_resolved",
          ...envelope("broadcast"),
          battleId: asBattleId(battleIdOf(state.room.roomId)),
          epoch: EPOCH,
          roundId: asRoundId(eventMessage.roundId ?? ""),
        };
        state.attempts?.resolve();
        state.attempts = null;
        state.collectWindow = null;
        state.scheduled = null;
        state.scheduledRoundId = null;
        // 全端末へ同じ内容を1回だけ配信する。
        broadcast(state, resolved);
      }
    });

    state.connections.set(socket, connection);
    socketRooms.set(socket, state);
    void role;
    void roomCode;
    return connection;
  };

  const handlers = (identity: unknown): SocketHandlers => {
    const ticket = identity as TicketRecord | null;

    return {
      onClose: (_event, ws) => {
        const socket = ws as SocketPort;
        const state = socketRooms.get(socket);
        if (!state) {
          return;
        }
        const connection = state.connections.get(socket);
        connection?.transport.dispose();
        state.connections.delete(socket);
        socketRooms.delete(socket);
        if (ticket?.role === "host") {
          state.actor.disconnectHost();
        } else {
          const playerId = connection?.playerId;
          if (playerId) {
            state.actor.disconnectPlayer(asPlayerId(playerId));
          }
        }
        for (const request of state.actor.finishRequests()) {
          registry.enqueueFinishRequest({
            reason: request.reason,
            roomId: state.room.roomId,
          });
        }
        if (state.connections.size === 0) {
          registry.enqueueFinishRequest({
            reason: "all_players_disconnected",
            roomId: state.room.roomId,
          });
        }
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
            connection = attach(state, socket, "participant", message.roomCode);
            connection.transport.send({
              avatarShape: message.avatarShape,
              avatarCoreShape: message.avatarCoreShape ?? "circle",
              displayName: message.displayName,
              requestId,
              roomCode: message.roomCode,
              type: "join_room",
            });
          } else if (ticket.role === "host") {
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
            connection.transport.send({
              requestId,
              type: "start_battle",
            });
            return;
          case "audio_ready":
            if (message.audioReady) {
              state.audioPlanReady = true;
              state.room.setAudioReady(true);
              connection.transport.send({
                requestId,
                type: "enable_host_audio",
              });
            }
            return;
          case "submit_attempt": {
            if (ticket.role !== "participant") {
              sendError(socket, fallbackSession, "NOT_HOST");
              return;
            }
            if (message.battleId !== state.battleId) {
              sendError(socket, fallbackSession, "FORBIDDEN");
              return;
            }
            if (connection.playerId === null) {
              sendError(socket, fallbackSession, "INVALID_PHASE");
              return;
            }
            if (!state.attempts) {
              state.attempts = createAttemptStore({
                battleId: state.battleId,
                deadlineMs:
                  state.collectWindow?.deadlineMs() ?? registry.now() + 5000,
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
              sendError(
                socket,
                connection.sessionId,
                acknowledged.error,
                requestId
              );
              return;
            }
            sendTo(socket, connection.sessionId, {
              attemptId: message.attemptId,
              battleId: message.battleId,
              epoch: message.epoch,
              roundId: message.roundId,
              status: acknowledged.ack.status,
              type: "attempt_ack",
            });
            if (acknowledged.ack.status === "duplicate") {
              return;
            }
            connection.transport.send({
              attemptId: message.attemptId,
              epoch: message.epoch,
              played: state.hasClockModel
                ? toPlayedNotes(message.inputs, {
                    offsetMs: state.clockOffsetMs,
                    windowStartMs: state.inputWindowStartServerMs,
                  })
                : toPlayedNotes(message.inputs),
              playerId: asPlayerId(connection.playerId),
              requestId: 2,
              roundId: message.roundId,
              type: "submit_attempt",
            });
            return;
          }
          case "leave_room":
            connection.transport.send({ requestId: 2, type: "leave_room" });
            connection.transport.dispose();
            state.connections.delete(socket);
            socketRooms.delete(socket);
            socket.close(1000, "leave_room");
            return;
          case "clock_probe": {
            const serverNow = registry.now();
            state.clockOffsetMs = serverNow - (message.clientMonoMs as number);
            sendTo(socket, fallbackSession, {
              clientMonoMs: message.clientMonoMs,
              replyToMessageId: message.messageId,
              serverMonoMs: asServerMonoMs(serverNow),
              type: "clock_reply",
            });
            return;
          }
          default:
            sendError(socket, fallbackSession, "INVALID_MESSAGE");
        }
      },
      onOpen: (_event, ws) => {
        const socket = ws as SocketPort;
        if (!ticket?.roomId) {
          return;
        }
        const room = registry.getRoom(ticket.roomId);
        if (!room) {
          return;
        }
        const state = stateOf(room);
        if (!state.connections.has(socket)) {
          const connection = attach(state, socket, "host", room.code);
          connection.transport.send({ requestId: 0, type: "create_room" });
        }
      },
    };
  };

  return { handlers };
}
