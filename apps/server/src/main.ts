import { fileURLToPath } from "node:url";

import { serve } from "@hono/node-server";
import { WebSocketServer } from "ws";
import type { UpgradeAuthorizationPort } from "./http/app.ts";
import { createApp } from "./http/app.ts";
import { createAdminRoutes } from "./http/routes/admin.ts";
import { createTicketRoutes } from "./http/routes/tickets.ts";
import { createTlsServeConfig, tlsFilesFromEnv } from "./tls.ts";
import { createConnectionAuth } from "./ws/connection-auth.ts";
import type { RoomRegistry } from "./ws/room-registry.ts";
import { createRoomRegistry } from "./ws/room-registry.ts";
import { createRoomService } from "./ws/room-route.ts";

export interface StartServerOptions {
  readonly authorizeUpgrade?: UpgradeAuthorizationPort["authorizeUpgrade"];
  readonly hostDisconnectGraceMs?: number;
  readonly hostname?: string;
  readonly port?: number;
  readonly registry?: RoomRegistry;
  readonly tls?: { readonly certPath: string; readonly keyPath: string };
  readonly webDistPath?: string;
}

const HEARTBEAT_INTERVAL_MS = 10_000;
const IDLE_ROOM_PRUNE_INTERVAL_MS = 60_000;
const DEFAULT_HOST_DISCONNECT_GRACE_MS = 10_000;
const MAX_MISSED_PONGS = 3;
const WS_OPEN_STATE = 1;
const POSITIVE_INT_PATTERN = /^[1-9]\d*$/u;
const NON_NEGATIVE_INT_PATTERN = /^\d+$/u;

function parsePositiveIntEnv(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  if (!POSITIVE_INT_PATTERN.test(trimmed)) {
    return undefined;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function parseNonNegativeIntEnv(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  if (!NON_NEGATIVE_INT_PATTERN.test(trimmed)) {
    return undefined;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function startTickLoop(registry: RoomRegistry): NodeJS.Timeout {
  const tick = setInterval(() => {
    const now = registry.now();
    for (const room of registry.listRooms()) {
      try {
        room.engine.advance(now);
      } catch (error) {
        console.error("[tick advance error]", error);
      }
    }
    for (const request of registry.takeFinishRequests()) {
      try {
        registry.getRoom(request.roomId)?.engine.endBattle(request.reason);
      } catch (error) {
        console.error("[tick finish error]", error);
      }
    }
  }, 25);
  tick.unref();
  return tick;
}

function attachHeartbeat(wss: WebSocketServer): NodeJS.Timeout {
  // 4GやCloudflare Tunnelの一時的な揺らぎを許容しつつ、無応答の回線断は確実に閉じる。
  const missedPongs = new Map<unknown, number>();
  wss.on("connection", (socket) => {
    // @hono/node-server のハンドラー登録前の microtask 窓での未処理例外を防ぐ。
    socket.on("error", () => undefined);
    const resetMissed = () => {
      missedPongs.set(socket, 0);
    };
    missedPongs.set(socket, 0);
    socket.on("pong", resetMissed);
    socket.on("message", resetMissed);
    socket.on("close", () => missedPongs.delete(socket));
  });

  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      try {
        const missed = missedPongs.get(socket) ?? 0;
        if (missed >= MAX_MISSED_PONGS) {
          missedPongs.delete(socket);
          socket.terminate();
          continue;
        }
        missedPongs.set(socket, missed + 1);
        if (socket.readyState === WS_OPEN_STATE) {
          socket.ping();
        }
      } catch (error) {
        console.error("[heartbeat error]", error);
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();
  return heartbeat;
}

/** HTTP と WebSocket の起動、停止だけを持つ入口。ゲーム処理は持たない。 */
export function startServer(options: StartServerOptions = {}) {
  const wss = new WebSocketServer({
    handleProtocols: (protocols) =>
      protocols.has("morse.v1") ? "morse.v1" : false,
    maxPayload: 64 * 1024,
    noServer: true,
  });
  wss.on("error", (error) => {
    console.error("[wss error]", error);
  });
  const maxHp = parsePositiveIntEnv(process.env.MAX_HP);
  const maxRounds = parsePositiveIntEnv(process.env.MAX_ROUNDS);
  const registry =
    options.registry ??
    createRoomRegistry({
      ...(process.env.ROOM_CODE ? { roomCode: process.env.ROOM_CODE } : {}),
      ...(maxHp === undefined ? {} : { maxHp }),
      ...(maxRounds === undefined ? {} : { maxRounds }),
    });
  const auth = createConnectionAuth(registry);
  const hostDisconnectGraceMs =
    options.hostDisconnectGraceMs ??
    parseNonNegativeIntEnv(process.env.HOST_DISCONNECT_GRACE_MS) ??
    DEFAULT_HOST_DISCONNECT_GRACE_MS;
  const service = createRoomService(registry, { hostDisconnectGraceMs });
  const app = createApp({
    adminApi: createAdminRoutes(registry, service),
    api: createTicketRoutes(registry),
    ports: {
      // 実認証は短命チケット。テスト用に差し替え可能。
      authorizeUpgrade: options.authorizeUpgrade ?? auth.authorizeUpgrade,
      identifyUpgrade: auth.identifyUpgrade,
    },
    registry,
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

  server.on("error", (error) => {
    console.error("[server error]", error);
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

  const tick = startTickLoop(registry);
  const heartbeat = attachHeartbeat(wss);
  const idleRoomPruner = setInterval(() => {
    try {
      service.pruneIdleRooms();
    } catch (error) {
      console.error("[idle room prune error]", error);
    }
  }, IDLE_ROOM_PRUNE_INTERVAL_MS);
  idleRoomPruner.unref();

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    clearInterval(tick);
    clearInterval(heartbeat);
    clearInterval(idleRoomPruner);
    service.dispose();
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
    (server as { closeIdleConnections?: () => void }).closeIdleConnections?.();
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  return { app, server, shutdown, wss };
}

const [, entry] = process.argv;
if (entry && fileURLToPath(import.meta.url) === entry) {
  startServer();
}
