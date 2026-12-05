import type { RoomRegistry, TicketRecord } from "./room-registry.ts";

const TICKET_HEADER = "x-morse-ticket";
const PROTOCOL_PREFIX = "morse.ticket.";

/** WebSocket のサブプロトコルからチケットを取り出す（ブラウザー向け）。 */
function ticketFromProtocols(header: string | null): string | null {
  if (!header) {
    return null;
  }
  for (const raw of header.split(",")) {
    const value = raw.trim();
    if (value.startsWith(PROTOCOL_PREFIX)) {
      return value.slice(PROTOCOL_PREFIX.length);
    }
  }
  return null;
}

/**
 * アップグレード要求からチケットを取り出す。
 * URL クエリには置かず、ヘッダーか WebSocket サブプロトコルを使う。
 */
export function ticketFromRequest(request: Request): string | null {
  const header = request.headers.get(TICKET_HEADER);
  if (header) {
    return header;
  }
  const authorization = request.headers.get("authorization");
  if (authorization?.toLowerCase().startsWith("bearer ")) {
    return authorization.slice(7).trim();
  }
  return ticketFromProtocols(request.headers.get("sec-websocket-protocol"));
}

export interface ConnectionAuth {
  readonly authorizeUpgrade: (request: Request) => boolean;
  readonly identifyUpgrade: (request: Request) => TicketRecord | null;
}

/**
 * 短命チケットで接続を認証する。認証判定では消費せず、
 * 接続確立時に identifyUpgrade が1回だけ消費する。
 */
export function createConnectionAuth(registry: RoomRegistry): ConnectionAuth {
  const ticketOf = (request: Request) => {
    const ticket = ticketFromRequest(request);
    return ticket ? registry.peekTicket(ticket) : null;
  };

  return {
    authorizeUpgrade: (request) => ticketOf(request) !== null,
    identifyUpgrade: (request) => {
      const ticket = ticketFromRequest(request);
      return ticket ? registry.redeemTicket(ticket) : null;
    },
  };
}
