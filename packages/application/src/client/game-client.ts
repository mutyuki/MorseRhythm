import type { RoundId } from "@morse/domain";
import { asServerMonoMs } from "@morse/domain";
import type {
  ClientMessage,
  ServerMessage,
  TransportPort,
} from "../ports/transport.ts";
import type {
  ActionResult,
  GameActions,
  GameClient,
  GameView,
  PlayerRole,
  PresentationEvent,
} from "./contracts.ts";

export interface CreateGameClientOptions {
  readonly role: PlayerRole;
  readonly transport: TransportPort;
}

/** インメモリ開発用のClient。テスト提出だけを追加する。 */
export interface InMemoryGameClient extends GameClient {
  readonly submitAttempt: (
    played: readonly { readonly durationMs: number; readonly startMs: number }[]
  ) => Promise<ActionResult>;
}

function initialView(role: PlayerRole): GameView {
  return {
    availability: {
      acknowledgeResult: false,
      cancelInput: false,
      createRoom: role === "host",
      enableHostAudio: false,
      joinRoom: role === "participant",
      leaveRoom: false,
      press: false,
      ready: false,
      release: false,
      startBattle: false,
      submitAttempt: false,
    },
    availabilityReasons: {},
    battleId: null,
    boss: { bossId: "boss", hp: 0, lastDamage: null, maxHp: 0 },
    connection: "connecting",
    diagnostics: {
      adapterErrors: [],
      clockOffsetMs: null,
      excludedReasons: [],
      receivedCount: 0,
      rttMs: null,
      submitDeadlineServerMonoMs: null,
    },
    epoch: 0,
    input: { isAccepted: false, isHeld: false, recordedNoteCount: 0 },
    isTestFixture: false,
    outcome: null,
    phase: "lobby",
    players: [],
    revision: 0,
    role,
    round: null,
    roundId: null,
    roomCode: null,
    roomId: null,
    selfPlayerId: null,
    timing: {
      audioReadiness: "unknown",
      nowServerMonoMs: asServerMonoMs(0),
      phaseEndsAtServerMonoMs: asServerMonoMs(0),
      phaseStartsAtServerMonoMs: asServerMonoMs(0),
      syncQuality: "unknown",
    },
  };
}

/**
 * 公開 GameClient の実装。TransportPort のメッセージだけを使い、
 * インメモリ専用の近道を作らない。
 */
export function createGameClient(
  options: CreateGameClientOptions
): InMemoryGameClient {
  let view = initialView(options.role);
  let disposed = false;
  let requestId = 0;
  let attemptCount = 0;
  const listeners = new Set<(next: Readonly<GameView>) => void>();
  const effectListeners = new Set<
    (event: Readonly<PresentationEvent>) => void
  >();
  const pending = new Map<number, (result: ActionResult) => void>();

  const notify = () => {
    if (disposed) {
      return;
    }
    for (const listener of [...listeners]) {
      listener(view);
    }
  };

  const handle = (message: ServerMessage) => {
    if (message.type === "snapshot") {
      view = message.snapshot as GameView;
      notify();
      return;
    }
    if (message.type === "event") {
      if (disposed) {
        return;
      }
      for (const listener of [...effectListeners]) {
        listener(message.event as PresentationEvent);
      }
      return;
    }
    const resolve = pending.get(message.requestId);
    if (resolve) {
      pending.delete(message.requestId);
      resolve(message.result as ActionResult);
    }
  };

  const stop = options.transport.subscribe(handle);

  const request = (message: ClientMessage): Promise<ActionResult> => {
    if (disposed) {
      return Promise.resolve({ error: "DISPOSED", ok: false });
    }
    return new Promise((resolve) => {
      pending.set(message.requestId, resolve);
      options.transport.send(message);
    });
  };

  const nextRequestId = () => {
    requestId += 1;
    return requestId;
  };

  const hostOnly = (): Promise<ActionResult> | null =>
    options.role === "host"
      ? null
      : Promise.resolve({ error: "NOT_HOST", ok: false });

  const actions: GameActions = {
    acknowledgeResult: () =>
      request({ requestId: nextRequestId(), type: "acknowledge_result" }),
    cancelInput: () => {
      if (!view.input.isHeld) {
        return;
      }
      view = {
        ...view,
        input: { ...view.input, isHeld: false },
      };
      notify();
    },
    createRoom: () => {
      const denied = hostOnly();
      return (
        denied ?? request({ requestId: nextRequestId(), type: "create_room" })
      );
    },
    enableHostAudio: () => {
      const denied = hostOnly();
      return (
        denied ??
        request({ requestId: nextRequestId(), type: "enable_host_audio" })
      );
    },
    joinRoom: (roomCode, displayName, avatarShape, avatarCoreShape) =>
      options.role === "participant"
        ? request({
            avatarShape: avatarShape ?? "square",
            avatarCoreShape: avatarCoreShape ?? "circle",
            ...(displayName === undefined ? {} : { displayName }),
            requestId: nextRequestId(),
            roomCode,
            type: "join_room",
          })
        : Promise.resolve({ error: "NOT_HOST", ok: false }),
    leaveRoom: () =>
      request({ requestId: nextRequestId(), type: "leave_room" }),
    press: () => {
      if (!view.availability.press || view.input.isHeld) {
        return;
      }
      view = {
        ...view,
        input: {
          isAccepted: view.phase === "perform",
          isHeld: true,
          recordedNoteCount: view.input.recordedNoteCount,
        },
      };
      notify();
    },
    ready: () => request({ requestId: nextRequestId(), type: "ready" }),
    release: () => {
      if (!view.input.isHeld) {
        return;
      }
      view = {
        ...view,
        input: {
          isAccepted: view.phase === "perform",
          isHeld: false,
          recordedNoteCount: view.input.recordedNoteCount + 1,
        },
      };
      notify();
    },
    startBattle: () => {
      const denied = hostOnly();
      return (
        denied ?? request({ requestId: nextRequestId(), type: "start_battle" })
      );
    },
    submitAttempt: (played) => {
      if (disposed) {
        return Promise.resolve({ error: "DISPOSED", ok: false });
      }
      const { epoch, roundId, selfPlayerId } = view;
      if (roundId === null || selfPlayerId === null) {
        return Promise.resolve({ error: "CONFIG_INCOMPLETE", ok: false });
      }
      attemptCount += 1;
      return request({
        attemptId: `attempt-${selfPlayerId}-${roundId}-${attemptCount}`,
        epoch,
        played,
        playerId: selfPlayerId,
        requestId: nextRequestId(),
        roundId,
        type: "submit_attempt",
      });
    },
  };

  return {
    actions,
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      stop();
      options.transport.dispose();
      for (const resolve of pending.values()) {
        resolve({ error: "DISPOSED", ok: false });
      }
      pending.clear();
      listeners.clear();
      effectListeners.clear();
    },
    getSnapshot: () => view,
    submitAttempt: (played) => {
      if (disposed) {
        return Promise.resolve({ error: "DISPOSED", ok: false });
      }
      const { epoch, roundId, selfPlayerId } = view;
      if (roundId === null || selfPlayerId === null) {
        return Promise.resolve({ error: "CONFIG_INCOMPLETE", ok: false });
      }
      attemptCount += 1;
      return request({
        attemptId: `attempt-${selfPlayerId}-${roundId}-${attemptCount}`,
        epoch,
        played,
        playerId: selfPlayerId,
        requestId: nextRequestId(),
        roundId: roundId as RoundId,
        type: "submit_attempt",
      });
    },
    subscribe: (listener) => {
      if (disposed) {
        return () => {
          // dispose 済みの購読は何もしない。
        };
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    subscribeEffects: (listener) => {
      if (disposed) {
        return () => {
          // dispose 済みの購読は何もしない。
        };
      }
      effectListeners.add(listener);
      return () => {
        effectListeners.delete(listener);
      };
    },
  };
}
