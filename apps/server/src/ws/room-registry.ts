import { randomBytes, randomUUID } from "node:crypto";
import type { RoomEngine } from "@morse/application";
import { createRoomEngine } from "@morse/application";
import type { Pattern, RoomId } from "@morse/domain";
import {
  asRoomId,
  createPattern,
  createPrototypeCompatibleScoringPolicy,
} from "@morse/domain";

const TICKET_TTL_MS = 60_000;
const MAX_PLAYERS = 10;
const BPM = 120;
const WINDOWS = { closeWindowMs: 100, perfectWindowMs: 50 };

export interface TicketRecord {
  readonly expiresAtMs: number;
  readonly role: "host" | "participant";
  readonly roomId: RoomId | null;
}

export interface IssuedTicket {
  readonly expiresAtMs: number;
  readonly role: "host" | "participant";
  readonly roomCode?: string;
  readonly roomId: string;
  readonly ticket: string;
}

export interface JoinTicket {
  readonly expiresAtMs: number;
  readonly role: "participant";
  readonly ticket: string;
}

export interface FinishRequest {
  readonly reason: "all_players_disconnected" | "host_disconnected";
  readonly roomId: RoomId;
}

export interface RoomHandle {
  readonly code: string;
  readonly engine: RoomEngine;
  readonly roomId: RoomId;
}

export interface RoomRegistry {
  /** 部屋に紐づかない参加者用チケットを発行する。 */
  readonly createJoinTicket: () => JoinTicket;
  /** 部屋を作り、その部屋のホスト用チケットを発行する。 */
  readonly createRoom: () => {
    readonly room: RoomHandle;
    readonly ticket: IssuedTicket;
  };
  /** ホスト切断などの終了要求を1件だけ積む。 */
  readonly enqueueFinishRequest: (request: FinishRequest) => void;
  readonly findRoomByCode: (code: string) => RoomHandle | null;
  readonly getRoom: (roomId: RoomId) => RoomHandle | null;
  readonly now: () => number;
  /** チケットを消費せずに有効性だけを見る。 */
  readonly peekTicket: (ticket: string) => TicketRecord | null;
  /** チケットを消費し、対応する資格を返す。期限切れ・使用済みは null。 */
  readonly redeemTicket: (ticket: string) => TicketRecord | null;
  readonly takeFinishRequests: () => readonly FinishRequest[];
  readonly ticketCount: () => number;
}

function randomCode(): string {
  // 表示用の部屋コード。推測できてもホスト権限にはならない。
  return randomBytes(4).toString("hex").toUpperCase().slice(0, 6);
}

function patternOf(reading: string): Pattern {
  const created = createPattern(reading, {
    barUnits: 16,
    bpm: BPM,
    minimumFrameUnits: 32,
  });
  if (!created.ok) {
    throw new Error(`譜面を作れません: ${reading}`);
  }
  return created.pattern;
}

const READINGS = [
  "ねこ",
  "そら",
  "はな",
  "うみ",
  "とり",
  "やま",
  "かわ",
  "つき",
];

function createEngine(roomId: RoomId, roomCode: string): RoomEngine {
  return createRoomEngine({
    audio: { isReady: () => true },
    bpm: BPM,
    epoch: 1,
    maxHp: 1000,
    maxPlayers: MAX_PLAYERS,
    maxRounds: 20,
    questions: READINGS.map((reading) => {
      const pattern = patternOf(reading);
      return {
        frameUnits: pattern.frameUnits,
        pattern,
        patternId: reading,
        questionId: reading,
        units: pattern.units,
      };
    }),
    roomCode,
    roomId,
    scoreMax: 100,
    scoring: createPrototypeCompatibleScoringPolicy(),
    windows: WINDOWS,
  });
}

export function createRoomRegistry(
  options: { readonly now?: () => number } = {}
): RoomRegistry {
  const now = options.now ?? Date.now;
  const rooms = new Map<RoomId, RoomHandle>();
  const roomsByCode = new Map<string, RoomHandle>();
  const tickets = new Map<string, TicketRecord>();
  const finishRequests: FinishRequest[] = [];

  const pruneExpired = () => {
    const at = now();
    for (const [ticket, record] of tickets) {
      if (record.expiresAtMs <= at) {
        tickets.delete(ticket);
      }
    }
  };

  const issue = (
    record: Omit<TicketRecord, "expiresAtMs">
  ): {
    readonly expiresAtMs: number;
    readonly role: "host" | "participant";
    readonly ticket: string;
  } => {
    const ticket = randomBytes(24).toString("base64url");
    const stored: TicketRecord = {
      ...record,
      expiresAtMs: now() + TICKET_TTL_MS,
    };
    tickets.set(ticket, stored);
    return { expiresAtMs: stored.expiresAtMs, role: stored.role, ticket };
  };

  return {
    createRoom: () => {
      pruneExpired();
      const code = randomCode();
      const roomId = asRoomId(`room-${randomUUID()}`);
      const room: RoomHandle = {
        code,
        engine: createEngine(roomId, code),
        roomId,
      };
      rooms.set(roomId, room);
      roomsByCode.set(code, room);
      const base = issue({ role: "host", roomId });
      return {
        room,
        ticket: { ...base, roomCode: code, roomId },
      };
    },
    createJoinTicket: () => {
      pruneExpired();
      const issued = issue({ role: "participant", roomId: null });
      return {
        expiresAtMs: issued.expiresAtMs,
        role: "participant",
        ticket: issued.ticket,
      };
    },
    redeemTicket: (ticket) => {
      const record = tickets.get(ticket);
      if (!record) {
        return null;
      }
      tickets.delete(ticket);
      if (record.expiresAtMs <= now()) {
        return null;
      }
      return record;
    },
    peekTicket: (ticket) => {
      const record = tickets.get(ticket);
      if (!record || record.expiresAtMs <= now()) {
        return null;
      }
      return record;
    },
    findRoomByCode: (code) => roomsByCode.get(code) ?? null,
    getRoom: (roomId) => rooms.get(roomId) ?? null,
    enqueueFinishRequest: (request) => {
      finishRequests.push(request);
    },
    takeFinishRequests: () => finishRequests.splice(0, finishRequests.length),
    now,
    ticketCount: () => tickets.size,
  };
}
