import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createRoomRegistry } from "../ws/room-registry.ts";
import { createRoomService } from "../ws/room-route.ts";
import { createApp } from "./app.ts";
import { createAdminRoutes } from "./routes/admin.ts";
import { createTicketRoutes } from "./routes/tickets.ts";

const SECRET_WORDS = /secret|password|token/iu;

const createdDirs: string[] = [];

function makeWebDist(): string {
  const dir = mkdtempSync(join(tmpdir(), "morse-web-"));
  createdDirs.push(dir);
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(dir, "index.html"), "<html><body>debug ui</body></html>");
  writeFileSync(join(dir, "assets", "app.js"), "console.log('app');");
  return dir;
}

function appWith(webDistPath: string, enableTestRoutes = false) {
  return createApp({
    enableTestRoutes,
    ports: { authorizeUpgrade: () => true },
    webDistPath,
  });
}

afterEach(() => {
  for (const dir of createdDirs.splice(0)) {
    rmSync(dir, { force: true, recursive: true });
  }
});

describe("HTTP 入口", () => {
  it("GET /healthz は200のJSONで、秘密を含まない", async () => {
    const response = await appWith("/nonexistent").request("/healthz");
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(Object.keys(body).sort()).toEqual(["status", "version"]);
    expect(JSON.stringify(body)).not.toMatch(SECRET_WORDS);
  });

  it("dist があるときだけ静的配信し、/ はindex.htmlを返す", async () => {
    const dir = makeWebDist();
    const app = appWith(dir);

    const root = await app.request("/");
    expect(root.status).toBe(200);
    expect(await root.text()).toContain("debug ui");

    const explicit = await app.request("/index.html");
    expect(explicit.status).toBe(200);

    const asset = await app.request("/assets/app.js");
    expect(asset.status).toBe(200);
    expect(await asset.text()).toContain("app");
  });

  it("dist が無いときは / が404でも起動できる", async () => {
    const app = appWith("/nonexistent-dir");

    const root = await app.request("/");
    expect(root.status).toBe(404);
    expect(await root.json()).toEqual({ error: "not_found" });
    expect((await app.request("/healthz")).status).toBe(200);
  });

  it("パストラバーサルと拡張子付き未知パスは404で、リポジトリのファイルを配信しない", async () => {
    const dir = makeWebDist();
    const app = appWith(dir);

    const paths = [
      "/../package.json",
      "/%2e%2e%2fpackage.json",
      "/assets/../../package.json",
      "/missing.txt",
      "/assets/missing.js",
    ];
    for (const path of paths) {
      // biome-ignore lint/performance/noAwaitInLoops: 各パスを順に検証する
      const response = await app.request(path, {
        headers: { accept: "text/html" },
      });
      expect(response.status, path).toBe(404);
      const body = await response.text();
      expect(body, path).not.toContain("morse-rhythm");
    }
  });

  it("拡張子なしGETでAcceptがHTMLのときだけindex.htmlを返す", async () => {
    const dir = makeWebDist();
    const app = appWith(dir);

    for (const path of ["/admin", "/join/ABC123", "/unknown-path"]) {
      // biome-ignore lint/performance/noAwaitInLoops: 各パスを順に検証する
      const response = await app.request(path, {
        headers: { accept: "text/html" },
      });
      expect(response.status, path).toBe(200);
      expect(await response.text(), path).toContain("debug ui");
    }

    const json = await app.request("/admin", {
      headers: { accept: "application/json" },
    });
    expect(json.status).toBe(404);
    expect(await json.text()).not.toContain("debug ui");
  });

  it("SPAフォールバックは/healthz・/dist無しに影響しない", async () => {
    const dir = makeWebDist();
    const app = appWith(dir);
    expect(
      (await app.request("/healthz", { headers: { accept: "text/html" } }))
        .status
    ).toBe(200);

    const empty = appWith("/nonexistent-dir");
    expect(
      (await empty.request("/admin", { headers: { accept: "text/html" } }))
        .status
    ).toBe(404);
  });

  it("ハンドラー内の例外はJSONの500で、内部情報を出さない", async () => {
    const app = appWith("/nonexistent", true);

    const response = await app.request("/__test/boom");
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(JSON.parse(body)).toEqual({ error: "internal_error" });
    expect(body).not.toContain("boom");
    expect(body).not.toContain("Error");
  });

  it("SPAフォールバックはHEADを受け付け、index.htmlをキャッシュする", async () => {
    const dir = makeWebDist();
    const app = appWith(dir);

    rmSync(join(dir, "index.html"));

    const head = await app.request("/join/ABC123", {
      headers: { accept: "text/html" },
      method: "HEAD",
    });
    expect(head.status).toBe(200);

    const get = await app.request("/join/ABC123", {
      headers: { accept: "text/html" },
    });
    expect(get.status).toBe(200);
    expect(await get.text()).toContain("debug ui");
  });

  it("POST /tickets で JSON null を受け取っても 500 にならず 400 INVALID_BODY を返す", async () => {
    const app = createApp({
      api: createTicketRoutes(createRoomRegistry()),
      ports: { authorizeUpgrade: () => true },
      webDistPath: "/nonexistent",
    });

    const response = await app.request("/tickets", {
      body: "null",
      headers: { "content-type": "application/json" },
      method: "POST",
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "INVALID_BODY" });
  });

  it("HOST_LOCAL_ONLY=1 のとき転送ヘッダー付きの create_room を 403 で拒否し、join は許可する", async () => {
    const prevLocalOnly = process.env.HOST_LOCAL_ONLY;
    const prevSecret = process.env.HOST_SECRET;
    process.env.HOST_LOCAL_ONLY = "1";
    delete process.env.HOST_SECRET;
    try {
      const app = createApp({
        api: createTicketRoutes(createRoomRegistry()),
        ports: { authorizeUpgrade: () => true },
        webDistPath: "/nonexistent",
      });

      const viaCf = await app.request("/tickets", {
        body: JSON.stringify({ kind: "create_room" }),
        headers: {
          "cf-connecting-ip": "203.0.113.10",
          "content-type": "application/json",
        },
        method: "POST",
      });
      expect(viaCf.status).toBe(403);
      expect(await viaCf.json()).toEqual({ error: "FORBIDDEN" });

      const viaXff = await app.request("/tickets", {
        body: JSON.stringify({ kind: "create_room" }),
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.10",
        },
        method: "POST",
      });
      expect(viaXff.status).toBe(403);
      expect(await viaXff.json()).toEqual({ error: "FORBIDDEN" });

      const localCreate = await app.request("/tickets", {
        body: JSON.stringify({ kind: "create_room" }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      expect(localCreate.status).toBe(200);

      const tunnelJoin = await app.request("/tickets", {
        body: JSON.stringify({ kind: "join" }),
        headers: {
          "cf-connecting-ip": "203.0.113.10",
          "content-type": "application/json",
        },
        method: "POST",
      });
      expect(tunnelJoin.status).toBe(200);
    } finally {
      if (prevLocalOnly === undefined) {
        delete process.env.HOST_LOCAL_ONLY;
      } else {
        process.env.HOST_LOCAL_ONLY = prevLocalOnly;
      }
      if (prevSecret === undefined) {
        delete process.env.HOST_SECRET;
      } else {
        process.env.HOST_SECRET = prevSecret;
      }
    }
  });

  it("HOST_SECRET 設定時は x-host-secret または hostKey 一致時だけ create_room を許可する", async () => {
    const prevLocalOnly = process.env.HOST_LOCAL_ONLY;
    const prevSecret = process.env.HOST_SECRET;
    delete process.env.HOST_LOCAL_ONLY;
    process.env.HOST_SECRET = "booth-secret-123";
    try {
      const app = createApp({
        api: createTicketRoutes(createRoomRegistry()),
        ports: { authorizeUpgrade: () => true },
        webDistPath: "/nonexistent",
      });

      const denied = await app.request("/tickets", {
        body: JSON.stringify({ kind: "create_room" }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      expect(denied.status).toBe(403);

      const viaHeader = await app.request("/tickets", {
        body: JSON.stringify({ kind: "create_room" }),
        headers: {
          "content-type": "application/json",
          "x-host-secret": "booth-secret-123",
        },
        method: "POST",
      });
      expect(viaHeader.status).toBe(200);

      const viaQuery = await app.request("/tickets?hostKey=booth-secret-123", {
        body: JSON.stringify({ kind: "create_room" }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      expect(viaQuery.status).toBe(200);

      const joinWithoutSecret = await app.request("/tickets", {
        body: JSON.stringify({ kind: "join" }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      expect(joinWithoutSecret.status).toBe(200);
    } finally {
      if (prevLocalOnly === undefined) {
        delete process.env.HOST_LOCAL_ONLY;
      } else {
        process.env.HOST_LOCAL_ONLY = prevLocalOnly;
      }
      if (prevSecret === undefined) {
        delete process.env.HOST_SECRET;
      } else {
        process.env.HOST_SECRET = prevSecret;
      }
    }
  });

  it("Admin API は SPA フォールバックより前に動作し、状態取得・運営操作を処理する", async () => {
    const prevLocalOnly = process.env.HOST_LOCAL_ONLY;
    const prevAdminToken = process.env.ADMIN_TOKEN;
    delete process.env.HOST_LOCAL_ONLY;
    delete process.env.ADMIN_TOKEN;
    try {
      const dir = makeWebDist();
      const registry = createRoomRegistry({
        maxHp: 500,
        now: () => 12_345,
        roomCode: "DEMO",
      });
      const service = createRoomService(registry);
      const app = createApp({
        adminApi: createAdminRoutes(registry, service),
        api: createTicketRoutes(registry),
        ports: { authorizeUpgrade: () => true },
        webDistPath: dir,
      });

      const stateRes = await app.request("/api/admin/state", {
        headers: { accept: "text/html, application/json" },
      });
      expect(stateRes.status).toBe(200);
      const stateBody = (await stateRes.json()) as {
        configuredRoomCode: string | null;
        rooms: { maxHp: number; roomCode: string; roomId: string }[];
        serverNowMs: number;
      };
      expect(stateBody.configuredRoomCode).toBe("DEMO");
      expect(stateBody.serverNowMs).toBe(12_345);
      expect(stateBody.rooms).toHaveLength(1);
      expect(stateBody.rooms[0]?.maxHp).toBe(500);
      const roomId = stateBody.rooms[0]?.roomId ?? "";

      const abortRes = await app.request(`/api/admin/rooms/${roomId}/abort`, {
        method: "POST",
      });
      expect(abortRes.status).toBe(200);
      expect(await abortRes.json()).toEqual({ ok: true });

      const lobbyRes = await app.request(
        `/api/admin/rooms/${roomId}/return-to-lobby`,
        { method: "POST" }
      );
      expect(lobbyRes.status).toBe(200);
      expect(await lobbyRes.json()).toEqual({ ok: true });

      const clearRes = await app.request(`/api/admin/rooms/${roomId}/clear`, {
        method: "POST",
      });
      expect(clearRes.status).toBe(200);
      expect(await clearRes.json()).toEqual({ evictedCount: 0, ok: true });

      const badKick = await app.request(`/api/admin/rooms/${roomId}/kick`, {
        body: JSON.stringify({}),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      expect(badKick.status).toBe(400);

      const missingPlayer = await app.request(
        `/api/admin/rooms/${roomId}/kick`,
        {
          body: JSON.stringify({ playerId: "player-999" }),
          headers: { "content-type": "application/json" },
          method: "POST",
        }
      );
      expect(missingPlayer.status).toBe(404);

      const missingRoom = await app.request("/api/admin/rooms/unknown/clear", {
        method: "POST",
      });
      expect(missingRoom.status).toBe(404);
    } finally {
      if (prevLocalOnly === undefined) {
        delete process.env.HOST_LOCAL_ONLY;
      } else {
        process.env.HOST_LOCAL_ONLY = prevLocalOnly;
      }
      if (prevAdminToken === undefined) {
        delete process.env.ADMIN_TOKEN;
      } else {
        process.env.ADMIN_TOKEN = prevAdminToken;
      }
    }
  });

  it("Admin API は ADMIN_TOKEN と HOST_LOCAL_ONLY=1 のガードを守る", async () => {
    const prevLocalOnly = process.env.HOST_LOCAL_ONLY;
    const prevAdminToken = process.env.ADMIN_TOKEN;
    try {
      const registry = createRoomRegistry({ roomCode: "SEC" });
      const service = createRoomService(registry);
      const app = createApp({
        adminApi: createAdminRoutes(registry, service),
        ports: { authorizeUpgrade: () => true },
        webDistPath: "/nonexistent",
      });

      // HOST_LOCAL_ONLY=1 & ADMIN_TOKEN 未設定 -> プロキシ経由を 403、ローカルは 200
      process.env.HOST_LOCAL_ONLY = "1";
      delete process.env.ADMIN_TOKEN;
      expect(
        (
          await app.request("/api/admin/state", {
            headers: { "cf-connecting-ip": "203.0.113.10" },
          })
        ).status
      ).toBe(403);
      expect(
        (
          await app.request("/api/admin/state", {
            headers: { "x-forwarded-for": "203.0.113.10" },
          })
        ).status
      ).toBe(403);
      expect((await app.request("/api/admin/state")).status).toBe(200);

      // ADMIN_TOKEN 設定時 -> 未認証は 401、x-admin-token / ?token= 一致ならプロキシ経由でも 200
      process.env.ADMIN_TOKEN = "ops-secret-42";
      expect((await app.request("/api/admin/state")).status).toBe(401);
      expect(
        (
          await app.request("/api/admin/state", {
            headers: {
              "cf-connecting-ip": "203.0.113.10",
              "x-admin-token": "ops-secret-42",
            },
          })
        ).status
      ).toBe(200);
      expect(
        (await app.request("/api/admin/state?token=ops-secret-42")).status
      ).toBe(200);
    } finally {
      if (prevLocalOnly === undefined) {
        delete process.env.HOST_LOCAL_ONLY;
      } else {
        process.env.HOST_LOCAL_ONLY = prevLocalOnly;
      }
      if (prevAdminToken === undefined) {
        delete process.env.ADMIN_TOKEN;
      } else {
        process.env.ADMIN_TOKEN = prevAdminToken;
      }
    }
  });

  it("静的ファイルとSPAフォールバックに適切な Cache-Control を返す", async () => {
    const dir = makeWebDist();
    const app = appWith(dir);

    const root = await app.request("/");
    expect(root.status).toBe(200);
    expect(root.headers.get("cache-control")).toBe(
      "no-cache, no-store, must-revalidate"
    );

    const index = await app.request("/index.html");
    expect(index.status).toBe(200);
    expect(index.headers.get("cache-control")).toBe(
      "no-cache, no-store, must-revalidate"
    );

    const spa = await app.request("/join/PLAY01", {
      headers: { accept: "text/html" },
    });
    expect(spa.status).toBe(200);
    expect(spa.headers.get("cache-control")).toBe(
      "no-cache, no-store, must-revalidate"
    );

    const asset = await app.request("/assets/app.js");
    expect(asset.status).toBe(200);
    expect(asset.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable"
    );

    const missingAsset = await app.request("/assets/missing.js");
    expect(missingAsset.status).toBe(404);
    expect(missingAsset.headers.get("cache-control")).toBeNull();
  });

  it("GET /public-room は SPA フォールバックより前に固定ルームコードを公開する", async () => {
    const dir = makeWebDist();
    const fixedRegistry = createRoomRegistry({ roomCode: "PLAY01" });
    const fixedApp = createApp({
      api: createTicketRoutes(fixedRegistry),
      ports: { authorizeUpgrade: () => true },
      registry: fixedRegistry,
      webDistPath: dir,
    });

    const fixedRes = await fixedApp.request("/public-room", {
      headers: { accept: "text/html, application/json" },
    });
    expect(fixedRes.status).toBe(200);
    const fixedBody = (await fixedRes.json()) as Record<string, unknown>;
    expect(fixedBody).toEqual({ roomCode: "PLAY01" });
    expect(JSON.stringify(fixedBody)).not.toMatch(SECRET_WORDS);

    const dynamicRegistry = createRoomRegistry();
    const dynamicApp = createApp({
      api: createTicketRoutes(dynamicRegistry),
      ports: { authorizeUpgrade: () => true },
      registry: dynamicRegistry,
      webDistPath: dir,
    });
    const dynamicRes = await dynamicApp.request("/public-room");
    expect(dynamicRes.status).toBe(200);
    expect(await dynamicRes.json()).toEqual({ roomCode: null });
  });
});
