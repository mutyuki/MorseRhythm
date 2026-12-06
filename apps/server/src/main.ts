import { fileURLToPath } from "node:url";

import { serve } from "@hono/node-server";
import { WebSocketServer } from "ws";
import type { UpgradeAuthorizationPort } from "./http/app.ts";
import { createApp } from "./http/app.ts";
import { createTicketRoutes } from "./http/routes/tickets.ts";
import { createTlsServeConfig, tlsFilesFromEnv } from "./tls.ts";
import { createConnectionAuth } from "./ws/connection-auth.ts";
import type { RoomRegistry } from "./ws/room-registry.ts";
import { createRoomRegistry } from "./ws/room-registry.ts";
import { createRoomService } from "./ws/room-route.ts";

export interface StartServerOptions {
  readonly authorizeUpgrade?: UpgradeAuthorizationPort["authorizeUpgrade"];
  readonly hostname?: string;
  readonly port?: number;
  readonly registry?: RoomRegistry;
  readonly tls?: { readonly certPath: string; readonly keyPath: string };
  readonly webDistPath?: string;
}

/** HTTP と WebSocket の起動、停止だけを持つ入口。ゲーム処理は持たない。 */
export function startServer(options: StartServerOptions = {}) {
  const wss = new WebSocketServer({
    maxPayload: 64 * 1024,
    noServer: true,
  });
  const registry =
    options.registry ??
    createRoomRegistry(
      process.env.ROOM_CODE ? { roomCode: process.env.ROOM_CODE } : {}
    );
  const auth = createConnectionAuth(registry);
  const service = createRoomService(registry);
  const app = createApp({
    api: createTicketRoutes(registry),
    ports: {
      // 実認証は短命チケット。テスト用に差し替え可能。
      authorizeUpgrade: options.authorizeUpgrade ?? auth.authorizeUpgrade,
      identifyUpgrade: auth.identifyUpgrade,
    },
    websocket: { handlers: service.handlers },
    ...(options.webDistPath ? { webDistPath: options.webDistPath } : {}),
  });

  // @hono/node-server は ws の型を構造的に受けるため、ここで境界を1回だけ張る。
  const websocket = {
    server: wss,
  } as unknown as NonNullable<Parameters<typeof serve>[0]["websocket"]>;

  const tlsFiles = options.tls ?? tlsFilesFromEnv();
  const tlsConfig = tlsFiles ? createTlsServeConfig(tlsFiles) : null;
  const server = serve({
    fetch: app.fetch,
    hostname: options.hostname ?? "0.0.0.0",
    port: options.port ?? Number(process.env.PORT ?? 3000),
    websocket,
    ...(tlsConfig ? tlsConfig : {}),
  });

  server.on("listening", () => {
    const address = server.address();
    const port =
      typeof address === "object" && address !== null ? address.port : "?";
    const scheme = tlsConfig ? "https" : "http";
    console.log(
      `MorseRhythm server listening on ${scheme}://127.0.0.1:${port}`
    );
  });

  const tick = setInterval(() => {
    const now = registry.now();
    for (const room of registry.listRooms()) {
      room.engine.advance(now);
    }
    for (const request of registry.takeFinishRequests()) {
      registry.getRoom(request.roomId)?.engine.endBattle(request.reason);
    }
  }, 200);
  tick.unref();

  // TCPが閉じない回線断も検出し、切断者を再戦の対象へ残さない。
  const awaitingPong = new Set<unknown>();
  wss.on("connection", (socket) => {
    socket.on("pong", () => awaitingPong.delete(socket));
    socket.on("close", () => awaitingPong.delete(socket));
  });
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (awaitingPong.has(socket)) {
        socket.terminate();
      } else {
        awaitingPong.add(socket);
        socket.ping();
      }
    }
  }, 5000);
  heartbeat.unref();

  const shutdown = () => {
    clearInterval(tick);
    clearInterval(heartbeat);
    for (const client of wss.clients) {
      client.close(1001, "server shutting down");
    }
    const timeout = setTimeout(() => {
      process.exit(1);
    }, 5000);
    timeout.unref();

    server.close(() => {
      wss.close(() => {
        clearTimeout(timeout);
        process.exit(0);
      });
    });
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  return { app, server, shutdown, wss };
}

const [, entry] = process.argv;
if (entry && fileURLToPath(import.meta.url) === entry) {
  startServer();
}
