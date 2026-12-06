import { upgradeWebSocket } from "@hono/node-server";
import { Hono } from "hono";
import type { RoomRegistry } from "../ws/room-registry.ts";
import {
  createSpaFallback,
  createStaticCacheControlMiddleware,
  createStaticMiddleware,
  defaultWebDistPath,
  staticRootExists,
} from "./static.ts";

/** 接続認証の境界。T33ではスタブ、実認証はT19が決める。 */
export interface UpgradeAuthorizationPort {
  readonly authorizeUpgrade: (request: Request) => boolean;
  /** 認証済みの資格。未指定なら null。 */
  readonly identifyUpgrade?: (request: Request) => unknown;
}

export interface WebSocketHandlers {
  readonly onClose?: (event: unknown, ws: unknown) => void;
  readonly onMessage?: (event: unknown, ws: unknown) => void;
  readonly onOpen?: (event: unknown, ws: unknown) => void;
}

/** 認証済みの資格から WS のハンドラーを作る境界。 */
export interface WebSocketPort {
  readonly handlers: (identity: unknown) => WebSocketHandlers;
}

export interface CreateAppOptions {
  readonly adminApi?: Hono;
  readonly api?: Hono;
  readonly enableTestRoutes?: boolean;
  readonly ports: UpgradeAuthorizationPort;
  readonly registry?: Pick<RoomRegistry, "configuredRoomCode">;
  readonly webDistPath?: string;
  readonly websocket?: WebSocketPort;
}

/**
 * HTTP 入口。Hono は apps/server の中だけに閉じ込め、
 * ゲーム処理・Protocol からは import しない。
 */
export function createApp(options: CreateAppOptions): Hono {
  const app = new Hono();
  const webDistPath = options.webDistPath ?? defaultWebDistPath();

  app.get("/healthz", (c) => c.json({ status: "ok", version: "0.0.0" }));

  app.get("/ws", (c) => {
    if (c.req.header("upgrade")?.toLowerCase() !== "websocket") {
      return c.json({ error: "upgrade_required" }, 426);
    }
    if (!options.ports.authorizeUpgrade(c.req.raw)) {
      // ハンドシェイク前に拒否し、接続を残さない。
      return c.json({ error: "unauthorized" }, 401);
    }
    const identity = options.ports.identifyUpgrade?.(c.req.raw) ?? null;
    const handlers = options.websocket?.handlers(identity) ?? {};
    return upgradeWebSocket(c, handlers as never);
  });

  if (options.registry) {
    const { registry } = options;
    app.get("/public-room", (c) => {
      c.header("cache-control", "no-store");
      return c.json({ roomCode: registry.configuredRoomCode() });
    });
  }

  if (options.api) {
    app.route("/", options.api);
  }

  if (options.adminApi) {
    app.route("/", options.adminApi);
  }

  if (options.enableTestRoutes) {
    app.get("/__test/boom", () => {
      throw new Error("test only failure");
    });
  }

  const staticMiddleware = createStaticMiddleware(webDistPath);
  if (staticMiddleware) {
    app.use("/*", createStaticCacheControlMiddleware() as never);
    app.use("/*", staticMiddleware);
    if (staticRootExists(webDistPath)) {
      app.get("/", staticMiddleware);
      const spa = createSpaFallback(webDistPath);
      if (spa) {
        app.get("*", spa as never);
      }
    }
  }

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((_error, c) => c.json({ error: "internal_error" }, 500));

  return app;
}
