import type { WebSocketTransport } from "@morse/browser-runtime";
import { createWebSocketTransport } from "@morse/browser-runtime";

export type RealRoomState =
  | { readonly kind: "idle" }
  | { readonly kind: "connecting" }
  | {
      readonly kind: "host";
      readonly roomCode: string;
      readonly roomId: string;
    }
  | { readonly kind: "joined"; readonly roomCode: string }
  | { readonly kind: "error"; readonly code: string };

export interface RealRoomSnapshot {
  readonly bossHp: number | null;
  readonly connection: string;
  readonly errorCode: string | null;
  readonly phase: string;
  readonly roundId: string | null;
  readonly state: RealRoomState;
}

export interface RealRoomSession {
  readonly createHost: (origin: string) => Promise<void>;
  readonly dispose: () => void;
  readonly join: (origin: string, roomCode: string) => Promise<void>;
  readonly snapshot: () => RealRoomSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
}

interface TicketResponse {
  readonly roomCode?: string;
  readonly roomId?: string;
  readonly ticket: string;
}

async function issueTicket(
  origin: string,
  kind: "create_room" | "join"
): Promise<TicketResponse> {
  const response = await fetch(`${origin}/tickets`, {
    body: JSON.stringify({ kind }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  if (!response.ok) {
    throw new Error("TICKET_FAILED");
  }
  return (await response.json()) as TicketResponse;
}

function wsOrigin(origin: string): string {
  const url = new URL(origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/ws";
  return url.toString();
}

/** 実サーバーへ2タブ・別ブラウザーから入るための最小セッション。 */
export function createRealRoomSession(): RealRoomSession {
  const listeners = new Set<() => void>();
  let transport: WebSocketTransport | null = null;
  let state: RealRoomState = { kind: "idle" };
  let view: Record<string, unknown> | null = null;
  let requestId = 0;

  const notify = () => {
    for (const listener of [...listeners]) {
      listener();
    }
  };

  const connect = (origin: string, ticket: string) => {
    transport = createWebSocketTransport({ ticket, url: wsOrigin(origin) });
    transport.subscribe((message) => {
      if (message.type === "snapshot") {
        view = message.snapshot as Record<string, unknown>;
        notify();
      }
    });
  };

  return {
    createHost: async (origin) => {
      state = { kind: "connecting" };
      notify();
      try {
        const ticket = await issueTicket(origin, "create_room");
        connect(origin, ticket.ticket);
        state = {
          kind: "host",
          roomCode: ticket.roomCode ?? "",
          roomId: ticket.roomId ?? "",
        };
      } catch {
        state = { kind: "error", code: "CONNECTION_FAILED" };
      }
      notify();
    },
    dispose: () => {
      transport?.dispose();
      transport = null;
      listeners.clear();
    },
    join: async (origin, roomCode) => {
      state = { kind: "connecting" };
      notify();
      try {
        const ticket = await issueTicket(origin, "join");
        connect(origin, ticket.ticket);
        requestId += 1;
        transport?.send({ requestId, roomCode, type: "join_room" });
        state = { kind: "joined", roomCode };
      } catch {
        state = { kind: "error", code: "CONNECTION_FAILED" };
      }
      notify();
    },
    snapshot: () => {
      const boss = view?.boss as { hp?: number } | undefined;
      return {
        bossHp: typeof boss?.hp === "number" ? boss.hp : null,
        connection: transport?.connectionState() ?? "offline",
        errorCode: transport?.errorCode() ?? null,
        phase: typeof view?.phase === "string" ? view.phase : "—",
        roundId: typeof view?.roundId === "string" ? view.roundId : null,
        state,
      };
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
