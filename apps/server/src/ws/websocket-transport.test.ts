import { once } from "node:events";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { serve } from "@hono/node-server";
import { createWebSocketTransport } from "@morse/browser-runtime";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WebSocket, WebSocketServer } from "ws";

import { createApp } from "../http/app.ts";
import { createTicketRoutes } from "../http/routes/tickets.ts";
import { createConnectionAuth } from "./connection-auth.ts";
import { createRoomRegistry } from "./room-registry.ts";
import { createRoomService } from "./room-route.ts";

const FORBIDDEN_WS = /new WebSocket\(|from "ws"/u;

let server: ReturnType<typeof serve>;
let port = 0;
const registry = createRoomRegistry();

beforeAll(async () => {
  const auth = createConnectionAuth(registry);
  const service = createRoomService(registry);
  const app = createApp({
    api: createTicketRoutes(registry),
    ports: auth,
    websocket: { handlers: service.handlers },
    webDistPath: "/nonexistent-dir",
  });
  const wss = new WebSocketServer({ maxPayload: 64 * 1024, noServer: true });
  const websocket = {
    server: wss,
  } as unknown as NonNullable<Parameters<typeof serve>[0]["websocket"]>;
  server = serve({
    fetch: app.fetch,
    hostname: "127.0.0.1",
    port: 0,
    websocket,
  });
  await once(server, "listening");
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new Error("port");
  }
  ({ port } = address);
});

afterAll(() => server.close());

async function ticket(kind: "create_room" | "join") {
  const response = await fetch(`http://127.0.0.1:${port}/tickets`, {
    body: JSON.stringify({ kind }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  return (await response.json()) as Record<string, unknown>;
}

const factory = (url: string, protocols: string[]) =>
  new WebSocket(url, protocols) as unknown as globalThis.WebSocket;

function waitSnapshot(
  transport: ReturnType<typeof createWebSocketTransport>,
  predicate: (snapshot: Record<string, unknown>) => boolean,
  timeoutMs = 4000
) {
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            `snapshot timeout ${transport.connectionState()} ${transport.errorCode()}`
          )
        ),
      timeoutMs
    );
    const stop = transport.subscribe((message) => {
      if (message.type !== "snapshot") {
        return;
      }
      const snapshot = message.snapshot as Record<string, unknown>;
      if (predicate(snapshot)) {
        clearTimeout(timer);
        stop();
        resolve(snapshot);
      }
    });
  });
}

describe("WebSocket Transport", () => {
  it("2クライアントが同じ部屋の snapshot を受け取る", async () => {
    const room = await ticket("create_room");
    const host = createWebSocketTransport({
      ticket: room.ticket as string,
      url: `ws://127.0.0.1:${port}/ws`,
      webSocketFactory: factory,
    });
    const hostSnapshot = await waitSnapshot(
      host,
      (snapshot) => snapshot.role === "host"
    );

    const participant = createWebSocketTransport({
      ticket: (await ticket("join")).ticket as string,
      url: `ws://127.0.0.1:${port}/ws`,
      webSocketFactory: factory,
    });
    participant.send({
      requestId: 1,
      avatarShape: "square",
      roomCode: room.roomCode as string,
      type: "join_room",
    });
    const participantSnapshot = await waitSnapshot(
      participant,
      (snapshot) => typeof snapshot.selfPlayerId === "string"
    );

    expect(participantSnapshot.roomId).toBe(hostSnapshot.roomId);
    expect(participantSnapshot.boss).toEqual(hostSnapshot.boss);
    expect(participantSnapshot.roundId).toBe(hostSnapshot.roundId);
    expect(host.connectionState()).toBe("online");
    expect(host.endpoint).toContain("/ws");

    host.dispose();
    participant.dispose();
  }, 30_000);

  it("再接続で snapshot を取り直し、過去イベントを再生しない", async () => {
    const room = await ticket("create_room");
    const host = createWebSocketTransport({
      ticket: room.ticket as string,
      url: `ws://127.0.0.1:${port}/ws`,
      webSocketFactory: factory,
    });
    await waitSnapshot(host, (snapshot) => snapshot.role === "host");

    const first = createWebSocketTransport({
      ticket: (await ticket("join")).ticket as string,
      url: `ws://127.0.0.1:${port}/ws`,
      webSocketFactory: factory,
    });
    first.send({
      requestId: 1,
      avatarShape: "square",
      roomCode: room.roomCode as string,
      type: "join_room",
    });
    const before = await waitSnapshot(
      first,
      (s) => typeof s.selfPlayerId === "string"
    );
    const events: string[] = [];
    first.subscribe((message) => {
      if (message.type === "event") {
        events.push(message.event ? "event" : "none");
      }
    });
    first.dispose();

    const second = createWebSocketTransport({
      ticket: (await ticket("join")).ticket as string,
      url: `ws://127.0.0.1:${port}/ws`,
      webSocketFactory: factory,
    });
    second.send({
      requestId: 1,
      avatarShape: "square",
      roomCode: room.roomCode as string,
      type: "join_room",
    });
    const after = await waitSnapshot(
      second,
      (s) => typeof s.selfPlayerId === "string"
    );

    expect(after.roomId).toBe(before.roomId);
    expect(after.roundId).toBe(before.roundId);
    expect(after.boss).toEqual(before.boss);
    expect(events).toEqual([]);

    host.dispose();
    second.dispose();
  }, 30_000);

  it("サーバー未起動はCONNECTION_FAILEDで止まり、無限再試行しない", async () => {
    const transport = createWebSocketTransport({
      ticket: "dummy",
      url: "ws://127.0.0.1:1/ws",
      webSocketFactory: factory,
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(transport.connectionState()).toBe("offline");
    expect(transport.errorCode()).toBe("CONNECTION_FAILED");
    transport.dispose();
  });

  it("仮UIはWebSocketを直接importしない", () => {
    const root = "apps/web/src";
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
        } else if (full.endsWith(".ts") || full.endsWith(".svelte")) {
          files.push(full);
        }
      }
    };
    walk(root);
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(FORBIDDEN_WS);
    }
  });
});
