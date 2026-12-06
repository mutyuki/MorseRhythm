import type {
  ClientMessage,
  ClockSample,
  ConnectionState,
  ServerMessage,
  TransportPort,
} from "@morse/application";
import type { ClientMessage as ProtocolClientMessage } from "@morse/protocol";

import { computeClockSample } from "../clock/clock-probe.ts";

const PROTOCOL_VERSION = "1" as const;

export interface WebSocketTransportOptions {
  readonly ticket: string;
  readonly url: string;
  /** テスト用のWebSocket生成。既定はブラウザーの標準WebSocket。 */
  readonly webSocketFactory?: (url: string, protocols: string[]) => WebSocket;
}

export interface WebSocketTransport extends TransportPort {
  readonly clockProbe: () => Promise<ClockSample>;
  readonly connectionState: () => ConnectionState;
  readonly endpoint: string;
  readonly errorCode: () => string | null;
}

function createId(prefix: string): string {
  const webCrypto = globalThis.crypto;
  if (typeof webCrypto?.randomUUID === "function") {
    return `${prefix}-${webCrypto.randomUUID()}`;
  }
  if (typeof webCrypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    webCrypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (byte) =>
      byte.toString(16).padStart(2, "0")
    ).join("");
    return `${prefix}-${hex}`;
  }
  const random = Math.random().toString(36).slice(2);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

function toText(data: unknown): string {
  if (typeof data === "string") {
    return data;
  }
  if (data instanceof ArrayBuffer) {
    return new TextDecoder().decode(data);
  }
  return String(data);
}

function toProtocolInputs(
  played: readonly { readonly durationMs: number; readonly startMs: number }[]
) {
  const inputs: {
    kind: "press" | "release";
    occurredAtClientMonoMs: number;
    sequence: number;
  }[] = [];
  let sequence = 0;
  for (const note of played) {
    sequence += 1;
    inputs.push({
      kind: "press",
      occurredAtClientMonoMs: note.startMs,
      sequence,
    });
    sequence += 1;
    inputs.push({
      kind: "release",
      occurredAtClientMonoMs: note.startMs + note.durationMs,
      sequence,
    });
  }
  return inputs;
}

/**
 * ブラウザーの標準 WebSocket を TransportPort の裏へ隠す。
 * チケットは URL クエリではなくサブプロトコルで渡す。
 */
export function createWebSocketTransport(
  options: WebSocketTransportOptions
): WebSocketTransport {
  const connectionSessionId = createId("session");
  const listeners = new Set<(message: ServerMessage) => void>();
  const pending = new Map<number, { readonly type: ClientMessage["type"] }>();
  let socket: WebSocket | null = null;
  let connectTimer: ReturnType<typeof setTimeout> | null = null;
  let state: ConnectionState = "connecting";
  let errorCode: string | null = null;
  let lastSnapshot: Record<string, unknown> | null = null;
  const outbox: string[] = [];
  const clockWaiters = new Map<
    string,
    {
      readonly reject: (error: Error) => void;
      readonly resolve: (sample: ClockSample) => void;
      readonly timer: ReturnType<typeof setTimeout>;
    }
  >();

  const envelope = () => ({
    connectionSessionId,
    messageId: createId("message"),
    protocolVersion: PROTOCOL_VERSION,
  });

  const emit = (message: ServerMessage) => {
    for (const listener of [...listeners]) {
      listener(message);
    }
  };

  const settlePendingOnDisconnect = () => {
    outbox.length = 0;
    for (const requestId of [...pending.keys()]) {
      pending.delete(requestId);
      emit({
        requestId,
        result: { error: "CONNECTION_FAILED", ok: false },
        type: "action_result",
      });
    }
    for (const [messageId, waiter] of [...clockWaiters.entries()]) {
      clockWaiters.delete(messageId);
      clearTimeout(waiter.timer);
      waiter.reject(new Error("CONNECTION_FAILED"));
    }
  };

  const snapshotWithConnection = (connection: ConnectionState) =>
    lastSnapshot ? { ...lastSnapshot, connection } : null;

  const clearConnectTimer = () => {
    if (connectTimer !== null) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }
  };

  const fail = (code: string) => {
    clearConnectTimer();
    errorCode = code;
    state = "offline";
    settlePendingOnDisconnect();
    const snapshot = snapshotWithConnection("offline");
    if (snapshot) {
      emit({ snapshot, type: "snapshot" });
    }
  };

  const connect = () => {
    state = "connecting";
    const protocols = ["morse.v1", `morse.ticket.${options.ticket}`];
    const ws = options.webSocketFactory
      ? options.webSocketFactory(options.url, protocols)
      : new WebSocket(options.url, protocols);
    socket = ws;
    clearConnectTimer();
    connectTimer = setTimeout(() => {
      connectTimer = null;
      if (state === "connecting") {
        fail("CONNECTION_FAILED");
        try {
          ws.close();
        } catch {
          // 既に閉じているソケットは無視する
        }
      }
    }, 10_000);

    ws.addEventListener("open", () => {
      clearConnectTimer();
      state = "online";
      for (const message of outbox.splice(0)) {
        ws.send(message);
      }
    });

    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: プロトコル種別ごとの分岐を1箇所に保つ
    ws.addEventListener("message", (event) => {
      const data = toText(event.data);
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(data) as Record<string, unknown>;
      } catch {
        return;
      }

      if (parsed.type === "room_snapshot") {
        const snapshot = parsed.snapshot as Record<string, unknown>;
        lastSnapshot = snapshot;
        emit({
          snapshot: { ...snapshot, connection: state },
          type: "snapshot",
        });
        return;
      }

      if (parsed.type === "error") {
        const code = String(parsed.code ?? "UNKNOWN");
        const explicit =
          typeof parsed.requestId === "number" ? parsed.requestId : undefined;
        const requestId = explicit ?? [...pending.keys()][0];
        if (requestId !== undefined) {
          pending.delete(requestId);
          emit({
            requestId,
            result: { error: code, ok: false },
            type: "action_result",
          });
        }
        if (code === "UNAUTHORIZED") {
          fail(code);
          ws.close();
        }
        return;
      }

      if (parsed.type === "action_result") {
        const { requestId } = parsed;
        if (typeof requestId === "number" && pending.has(requestId)) {
          pending.delete(requestId);
          emit({
            requestId,
            result: parsed.result as {
              readonly ok: true;
              readonly roomCode?: string;
              readonly roomId?: string;
            },
            type: "action_result",
          });
        }
        return;
      }

      if (parsed.type === "attempt_ack") {
        const [requestId] =
          [...pending.entries()].find(
            ([, value]) => value.type === "submit_attempt"
          ) ?? [];
        if (requestId !== undefined) {
          pending.delete(requestId);
          emit({ requestId, result: { ok: true }, type: "action_result" });
        }
        return;
      }

      if (parsed.type === "clock_reply") {
        const replyTo = String(parsed.replyToMessageId ?? "");
        const waiter = clockWaiters.get(replyTo);
        if (waiter) {
          clockWaiters.delete(replyTo);
          clearTimeout(waiter.timer);
          const t4 = performance.timeOrigin + performance.now();
          const t1 = Number(parsed.clientMonoMs);
          const server = Number(parsed.serverMonoMs);
          waiter.resolve(computeClockSample(t1, server, server, t4));
        }
        return;
      }

      if (
        parsed.type === "note_judged" ||
        parsed.type === "round_resolved" ||
        parsed.type === "round_prepared" ||
        parsed.type === "round_scheduled" ||
        parsed.type === "schedule_committed" ||
        parsed.type === "audio_plan_ready" ||
        parsed.type === "battle_ended" ||
        parsed.type === "clock_reply" ||
        parsed.type === "joined"
      ) {
        emit({
          event: { type: parsed.type, ...parsed },
          type: "event",
        });
      }
    });

    ws.addEventListener("close", () => {
      clearConnectTimer();
      socket = null;
      if (state === "online") {
        state = "offline";
        settlePendingOnDisconnect();
        const snapshot = snapshotWithConnection("offline");
        if (snapshot) {
          emit({ snapshot, type: "snapshot" });
        }
      } else if (state === "connecting" && errorCode === null) {
        fail("CONNECTION_FAILED");
      } else {
        settlePendingOnDisconnect();
      }
    });

    ws.addEventListener("error", () => {
      if (state === "connecting") {
        fail("CONNECTION_FAILED");
      }
    });
  };

  const send = (message: ClientMessage) => {
    if (state === "offline") {
      emit({
        requestId: message.requestId,
        result: { error: "CONNECTION_FAILED", ok: false },
        type: "action_result",
      });
      return;
    }

    const queue = (payload: string) => {
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        outbox.push(payload);
        return;
      }
      socket.send(payload);
    };

    if (message.type === "submit_attempt") {
      const battleId = lastSnapshot?.battleId;
      const roundId = lastSnapshot?.roundId;
      const epoch = lastSnapshot?.epoch;
      if (typeof battleId !== "string" || typeof roundId !== "string") {
        emit({
          requestId: message.requestId,
          result: { error: "INVALID_PHASE", ok: false },
          type: "action_result",
        });
        return;
      }
      pending.set(message.requestId, { type: message.type });
      const protocol = {
        ...envelope(),
        attemptId: message.attemptId,
        battleId,
        epoch: typeof epoch === "number" ? epoch : 0,
        inputs: toProtocolInputs(message.played),
        roundId,
        requestId: message.requestId,
        type: "submit_attempt",
      } as unknown as ProtocolClientMessage;
      queue(JSON.stringify(protocol));
      return;
    }

    pending.set(message.requestId, { type: message.type });

    let protocol: Record<string, unknown>;
    switch (message.type) {
      case "create_room":
        protocol = {
          ...envelope(),
          requestId: message.requestId,
          type: "create_room",
        };
        break;
      case "join_room":
        protocol = {
          ...envelope(),
          avatarShape: message.avatarShape ?? "square",
          avatarCoreShape: message.avatarCoreShape ?? "circle",
          requestId: message.requestId,
          displayName: message.displayName ?? "参加者",
          roomCode: message.roomCode,
          type: "join_room",
        };
        break;
      case "ready":
        protocol = {
          ...envelope(),
          requestId: message.requestId,
          type: "ready",
        };
        break;
      case "start_battle":
        protocol = {
          ...envelope(),
          requestId: message.requestId,
          type: "start_battle",
        };
        break;
      case "enable_host_audio":
        protocol = {
          ...envelope(),
          requestId: message.requestId,
          audioReady: true,
          type: "audio_ready",
        };
        break;
      case "leave_room":
        protocol = {
          ...envelope(),
          requestId: message.requestId,
          type: "leave_room",
        };
        break;
      default:
        pending.delete(message.requestId);
        emit({
          requestId: message.requestId,
          result: { error: "INVALID_PHASE", ok: false },
          type: "action_result",
        });
        return;
    }
    queue(JSON.stringify(protocol));
  };

  connect();

  return {
    clockProbe: () =>
      new Promise<ClockSample>((resolve, reject) => {
        if (!socket || socket.readyState !== WebSocket.OPEN) {
          reject(new Error("CONNECTION_FAILED"));
          return;
        }
        const t1 = performance.timeOrigin + performance.now();
        const messageId = createId("clock");
        const payload = JSON.stringify({
          clientMonoMs: t1,
          connectionSessionId: "clock",
          messageId,
          protocolVersion: "1",
          type: "clock_probe",
        });
        const timer = setTimeout(() => {
          if (clockWaiters.delete(messageId)) {
            reject(new Error("CLOCK_TIMEOUT"));
          }
        }, 3000);
        clockWaiters.set(messageId, { reject, resolve, timer });
        socket.send(payload);
      }),
    connectionState: () => state,
    dispose: () => {
      clearConnectTimer();
      listeners.clear();
      pending.clear();
      outbox.length = 0;
      for (const [messageId, waiter] of [...clockWaiters.entries()]) {
        clockWaiters.delete(messageId);
        clearTimeout(waiter.timer);
        waiter.reject(new Error("CONNECTION_FAILED"));
      }
      socket?.close();
      socket = null;
      state = "offline";
    },
    endpoint: options.url,
    errorCode: () => errorCode,
    send,
    state: () => (state === "online" ? "connected" : "disconnected"),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
