import { timingSafeEqual } from "node:crypto";

import { Hono } from "hono";

import type { RoomRegistry } from "../../ws/room-registry.ts";

interface TicketBody {
  readonly kind?: unknown;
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

function isHostRequestAllowed(req: {
  header: (name: string) => string | undefined;
  query: (name: string) => string | undefined;
}): boolean {
  if (
    process.env.HOST_LOCAL_ONLY === "1" &&
    (req.header("cf-connecting-ip") !== undefined ||
      req.header("x-forwarded-for") !== undefined)
  ) {
    return false;
  }

  const hostSecret = process.env.HOST_SECRET;
  if (hostSecret) {
    const matched =
      matchesSecret(req.header("x-host-secret"), hostSecret) ||
      matchesSecret(req.query("hostKey"), hostSecret);
    if (!matched) {
      return false;
    }
  }

  return true;
}

/**
 * 短命チケットの発行。トークンは URL クエリに置かず、
 * WebSocket のアップグレードヘッダー（またはサブプロトコル）で渡す。
 */
export function createTicketRoutes(registry: RoomRegistry): Hono {
  const app = new Hono();

  app.get("/public-room", (c) => {
    c.header("cache-control", "no-store");
    return c.json({ roomCode: registry.configuredRoomCode() });
  });

  app.post("/tickets", async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "INVALID_BODY" }, 400);
    }

    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return c.json({ error: "INVALID_BODY" }, 400);
    }

    const body = rawBody as TicketBody;

    if (body.kind === "create_room") {
      if (!isHostRequestAllowed(c.req)) {
        return c.json({ error: "FORBIDDEN" }, 403);
      }
      const { room, ticket } = registry.createRoom();
      return c.json({
        expiresAtMs: ticket.expiresAtMs,
        role: ticket.role,
        roomCode: room.code,
        roomId: room.roomId,
        ticket: ticket.ticket,
      });
    }

    if (body.kind === "join") {
      const ticket = registry.createJoinTicket();
      return c.json({
        expiresAtMs: ticket.expiresAtMs,
        role: ticket.role,
        ticket: ticket.ticket,
      });
    }

    return c.json({ error: "INVALID_KIND" }, 400);
  });

  return app;
}
