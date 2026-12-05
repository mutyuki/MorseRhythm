import { Hono } from "hono";

import type { RoomRegistry } from "../../ws/room-registry.ts";

interface TicketBody {
  readonly kind?: unknown;
}

/**
 * 短命チケットの発行。トークンは URL クエリに置かず、
 * WebSocket のアップグレードヘッダー（またはサブプロトコル）で渡す。
 */
export function createTicketRoutes(registry: RoomRegistry): Hono {
  const app = new Hono();

  app.post("/tickets", async (c) => {
    let body: TicketBody;
    try {
      body = (await c.req.json()) as TicketBody;
    } catch {
      return c.json({ error: "INVALID_BODY" }, 400);
    }

    if (body.kind === "create_room") {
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
