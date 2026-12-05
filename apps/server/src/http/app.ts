import { upgradeWebSocket } from "@hono/node-server";
import { Hono } from "hono";
import {
  createStaticMiddleware,
  defaultWebDistPath,
  staticRootExists,
} from "./static.ts";

/** 接続認証の境界。T33ではスタブ、実認証はT19が決める。 */
export interface UpgradeAuthorizationPort {
  readonly authorizeUpgrade: (request: Request) => boolean;
}

export interface CreateAppOptions {
  readonly enableTestRoutes?: boolean;
  readonly ports: UpgradeAuthorizationPort;
  readonly webDistPath?: string;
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
    return upgradeWebSocket(c, {
      onMessage: () => {
        // T19 が部屋のメッセージ処理を載せる。
      },
      onOpen: () => {
        // 接続後の処理は T19 が載せる。
      },
    });
  });

  if (options.enableTestRoutes) {
    app.get("/__test/boom", () => {
      throw new Error("test only failure");
    });
  }

  const staticMiddleware = createStaticMiddleware(webDistPath);
  if (staticMiddleware) {
    app.use("/*", staticMiddleware);
    if (staticRootExists(webDistPath)) {
      app.get("/", staticMiddleware);
    }
  }

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((_error, c) => c.json({ error: "internal_error" }, 500));

  return app;
}
