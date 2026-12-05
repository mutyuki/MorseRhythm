import { fileURLToPath } from "node:url";

import { serve } from "@hono/node-server";
import { WebSocketServer } from "ws";
import type { UpgradeAuthorizationPort } from "./http/app.ts";
import { createApp } from "./http/app.ts";

export interface StartServerOptions {
  readonly authorizeUpgrade?: UpgradeAuthorizationPort["authorizeUpgrade"];
  readonly hostname?: string;
  readonly port?: number;
  readonly webDistPath?: string;
}

/** HTTP と WebSocket の起動、停止だけを持つ入口。ゲーム処理は持たない。 */
export function startServer(options: StartServerOptions = {}) {
  const wss = new WebSocketServer({
    maxPayload: 64 * 1024,
    noServer: true,
  });
  const app = createApp({
    ports: {
      // 実認証は T19。既定は拒否（未認証のアップグレードを通さない）。
      authorizeUpgrade: options.authorizeUpgrade ?? (() => false),
    },
    ...(options.webDistPath ? { webDistPath: options.webDistPath } : {}),
  });

  // @hono/node-server は ws の型を構造的に受けるため、ここで境界を1回だけ張る。
  const websocket = {
    server: wss,
  } as unknown as NonNullable<Parameters<typeof serve>[0]["websocket"]>;

  const server = serve({
    fetch: app.fetch,
    hostname: options.hostname ?? "127.0.0.1",
    port: options.port ?? Number(process.env.PORT ?? 3000),
    websocket,
  });

  server.on("listening", () => {
    const address = server.address();
    const port =
      typeof address === "object" && address !== null ? address.port : "?";
    console.log(`MorseRhythm server listening on http://127.0.0.1:${port}`);
  });

  const shutdown = () => {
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
