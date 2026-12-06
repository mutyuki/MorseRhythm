import { timingSafeEqual } from "node:crypto";

import { Hono } from "hono";

import type { RoomRegistry } from "../../ws/room-registry.ts";
import type { RoomService } from "../../ws/room-route.ts";

interface KickBody {
  readonly playerId?: unknown;
}

function matchesSecret(actual: string | undefined, expected: string): boolean {
  if (!actual) {
    return false;
  }
  const actualBuf = Buffer.from(actual);
  const expectedBuf = Buffer.from(expected);
  return (
    actualBuf.length === expectedBuf.length &&
    timingSafeEqual(actualBuf, expectedBuf)
  );
}

/**
 * 展示ブース運営向けのHTTP API。
 * WebSocket接続を張らないため、プロジェクター上のホスト接続を乗っ取らない。
 */
export function createAdminRoutes(
  registry: RoomRegistry,
  service: RoomService
): Hono {
  const app = new Hono();

  app.use("/api/admin/*", async (c, next) => {
    const adminToken = process.env.ADMIN_TOKEN;
    if (adminToken) {
      const matched =
        matchesSecret(c.req.header("x-admin-token"), adminToken) ||
        matchesSecret(c.req.query("token"), adminToken);
      if (!matched) {
        return c.json({ error: "UNAUTHORIZED" }, 401);
      }
    } else if (
      process.env.HOST_LOCAL_ONLY === "1" &&
      (c.req.header("cf-connecting-ip") !== undefined ||
        c.req.header("x-forwarded-for") !== undefined)
    ) {
      return c.json({ error: "FORBIDDEN" }, 403);
    }

    c.header("cache-control", "no-store");
    await next();
  });

  app.get("/api/admin/state", (c) =>
    c.json({
      configuredRoomCode: registry.configuredRoomCode(),
      rooms: service.listAdminRooms(),
      serverNowMs: registry.now(),
    })
  );

  app.post("/api/admin/rooms/:roomId/kick", async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "INVALID_BODY" }, 400);
    }
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return c.json({ error: "INVALID_BODY" }, 400);
    }
    const { playerId } = rawBody as KickBody;
    if (typeof playerId !== "string" || playerId.trim().length === 0) {
      return c.json({ error: "INVALID_BODY" }, 400);
    }
    const result = service.kickPlayer(c.req.param("roomId"), playerId.trim());
    if (!result.foundRoom) {
      return c.json({ error: "ROOM_NOT_FOUND" }, 404);
    }
    if (!result.kicked) {
      return c.json({ error: "PLAYER_NOT_FOUND" }, 404);
    }
    return c.json({ ok: true });
  });

  app.post("/api/admin/rooms/:roomId/clear", (c) => {
    const result = service.clearRoom(c.req.param("roomId"));
    if (!result) {
      return c.json({ error: "ROOM_NOT_FOUND" }, 404);
    }
    return c.json({ evictedCount: result.evictedCount, ok: true });
  });

  app.post("/api/admin/rooms/:roomId/abort", (c) => {
    if (!service.abortBattle(c.req.param("roomId"))) {
      return c.json({ error: "ROOM_NOT_FOUND" }, 404);
    }
    return c.json({ ok: true });
  });

  app.post("/api/admin/rooms/:roomId/return-to-lobby", (c) => {
    if (!service.returnToLobby(c.req.param("roomId"))) {
      return c.json({ error: "ROOM_NOT_FOUND" }, 404);
    }
    return c.json({ ok: true });
  });

  return app;
}
