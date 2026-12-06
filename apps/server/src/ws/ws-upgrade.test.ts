import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { serve } from "@hono/node-server";
import { describe, expect, it } from "vitest";
import { WebSocket, WebSocketServer } from "ws";

import { createApp } from "../http/app.ts";

const NO_SERVER_ERROR = /noServer/u;
const PORT_PATTERN = /:(?<port>\d+)/u;

function start(options: { authorizeUpgrade: (request: Request) => boolean }) {
  const wss = new WebSocketServer({ maxPayload: 64 * 1024, noServer: true });
  const app = createApp({
    ports: options,
    webDistPath: "/nonexistent-dir",
  });
  const websocket = {
    server: wss,
  } as unknown as NonNullable<Parameters<typeof serve>[0]["websocket"]>;
  const server = serve({
    fetch: app.fetch,
    hostname: "127.0.0.1",
    port: 0,
    websocket,
  });
  return { app, server, wss };
}

function portOf(server: ReturnType<typeof serve>): number {
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new Error("port がありません");
  }
  return address.port;
}

describe("WebSocket アップグレード", () => {
  it("許可時は接続でき、ping/pong が1往復し、upgradeリスナーは1つだけ", async () => {
    const { server, wss } = start({ authorizeUpgrade: () => true });
    await once(server, "listening");
    const port = portOf(server);
    let connections = 0;
    wss.on("connection", () => {
      connections += 1;
    });

    const client = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await once(client, "open");
    const pong = once(client, "pong");
    client.ping("hello");
    await pong;

    expect(connections).toBe(1);
    expect(server.listenerCount("upgrade")).toBe(1);

    client.close();
    await once(client, "close");
    wss.close();
    server.close();
  });

  it("拒否時はハンドシェイク前に401で終了し、接続が残らない", async () => {
    const { server, wss } = start({ authorizeUpgrade: () => false });
    await once(server, "listening");
    const port = portOf(server);
    let connections = 0;
    wss.on("connection", () => {
      connections += 1;
    });

    const status = await new Promise<number>((resolve, reject) => {
      const client = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      client.on(
        "unexpected-response",
        (_request: unknown, response: import("node:http").IncomingMessage) => {
          resolve(response.statusCode ?? 0);
          response.destroy();
          client.terminate();
        }
      );
      client.on("error", reject);
    });

    expect(status).toBe(401);
    expect(connections).toBe(0);
    expect(wss.clients.size).toBe(0);
    wss.close();
    server.close();
  });

  it("64KiB超のフレームで切断され、プロセスは落ちない", async () => {
    const { app, server, wss } = start({ authorizeUpgrade: () => true });
    await once(server, "listening");
    const port = portOf(server);

    const client = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await once(client, "open");
    client.send(Buffer.alloc(64 * 1024 + 1, 1));
    const [code] = (await once(client, "close")) as [number];

    expect(code).toBe(1009);
    const health = await app.request("/healthz");
    expect(health.status).toBe(200);
    wss.close();
    server.close();
  });

  it("noServer でない WebSocketServer は起動時に拒否する", () => {
    const bad = new WebSocketServer({ maxPayload: 64 * 1024, port: 0 });
    const app = createApp({
      ports: { authorizeUpgrade: () => true },
      webDistPath: "/nonexistent-dir",
    });
    const websocket = {
      server: bad,
    } as unknown as NonNullable<Parameters<typeof serve>[0]["websocket"]>;

    expect(() => serve({ fetch: app.fetch, port: 0, websocket })).toThrow(
      NO_SERVER_ERROR
    );
    bad.close();
  });

  it("SIGTERM で開いたWS接続を閉じ、終了コード0で停止する", async () => {
    const webDist = mkdtempSync(join(tmpdir(), "morse-signal-"));
    const script = `import('./apps/server/src/main.ts').then((m) => m.startServer({ authorizeUpgrade: () => true, port: 0, webDistPath: ${JSON.stringify(webDist)} }));`;
    const child = spawn(
      process.execPath,
      ["--input-type=module", "-e", script],
      {
        cwd: process.cwd(),
        stdio: ["ignore", "pipe", "pipe"],
      }
    );

    const port = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("起動待ちタイムアウト")),
        10_000
      );
      child.stdout.on("data", (chunk: Buffer) => {
        const match = PORT_PATTERN.exec(chunk.toString());
        const matchedPort = match?.groups?.port;
        if (matchedPort) {
          clearTimeout(timer);
          resolve(Number(matchedPort));
        }
      });
      child.once("exit", (exitCode) => {
        clearTimeout(timer);
        reject(new Error(`早期終了: ${exitCode ?? "?"}`));
      });
    });

    const client = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await once(client, "open");
    const closed = once(client, "close");
    child.kill("SIGTERM");
    const [code, signal] = (await once(child, "exit")) as [
      number | null,
      string | null,
    ];
    await closed;

    if (process.platform === "win32") {
      expect(signal).toBe("SIGTERM");
    } else {
      expect(code).toBe(0);
    }
    rmSync(webDist, { force: true, recursive: true });
  }, 20_000);
});
