import { randomBytes, randomUUID } from "node:crypto";
import type { RoomEngine } from "@morse/application";
import { createRoomEngine } from "@morse/application";
import {
  DEFAULT_BATTLE_CONFIG,
  deriveMaxHp,
  selectProgressiveQuestions,
  WORDS_V1_POOL,
} from "@morse/content";
import type { RoomId } from "@morse/domain";
import {
  asRoomId,
  createFestivalScoringPolicy,
  createPattern,
} from "@morse/domain";

const TICKET_TTL_MS = 60_000;
const MAX_TICKETS = 2000;
const DEFAULT_IDLE_ROOM_TTL_MS = 15 * 60 * 1000;
const FESTIVAL_WINDOWS = {
  closeWindowMs: 135,
  perfectWindowMs: 70,
} as const;

function createMonotonicClock(): () => number {
  const base = Date.now() - performance.now();
  return () => Math.trunc(base + performance.now());
}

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
  readonly setAudioReady: (ready: boolean) => void;
}

export interface RoomRegistry {
  /** 環境変数等で固定指定された部屋コード。未設定なら null。 */
  readonly configuredRoomCode: () => string | null;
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
  readonly listRooms: () => readonly RoomHandle[];
  readonly now: () => number;
  /** チケットを消費せずに有効性だけを見る。 */
  readonly peekTicket: (ticket: string) => TicketRecord | null;
  /** 非固定ルームのうち接続0のままTTLを超過したものを破棄し、破棄したroomIdを返す。 */
  readonly pruneIdleRooms: (
    hasActiveConnections?: (roomId: RoomId) => boolean
  ) => readonly RoomId[];
  /** チケットを消費し、対応する資格を返す。期限切れ・使用済みは null。 */
  readonly redeemTicket: (ticket: string) => TicketRecord | null;
  readonly takeFinishRequests: () => readonly FinishRequest[];
  readonly ticketCount: () => number;
  /** ルームの最終アクティブ時刻を更新する。 */
  readonly touchRoom: (roomId: RoomId) => void;
}

function randomCode(): string {
  // 表示用の部屋コード。推測できてもホスト権限にはならない。
  return randomBytes(4).toString("hex").toUpperCase().slice(0, 6);
}

function seededRandom(seed: string): () => number {
  const modulus = 2_147_483_647;
  let state = 1;
  for (const char of seed) {
    state = (state * 31 + char.charCodeAt(0)) % modulus;
  }
  if (state <= 0) {
    state = 1;
  }
  return () => {
    state = (state * 48_271) % modulus;
    return state / modulus;
  };
}

function createQuestions(maxRounds: number, contentSeed?: string | null) {
  const count = Math.min(Math.max(1, maxRounds), WORDS_V1_POOL.words.length);
  const seed = contentSeed ?? DEFAULT_BATTLE_CONFIG.contentSeed ?? randomUUID();
  const selected = selectProgressiveQuestions("words.v1", count, {
    next: seededRandom(seed),
  });
  if (!selected.ok) {
    throw new Error("出題を選べません");
  }
  return selected.words.map((word) => {
    const created = createPattern(word.reading, {
      barUnits: DEFAULT_BATTLE_CONFIG.barUnits,
      bpm: DEFAULT_BATTLE_CONFIG.bpm,
      minimumFrameUnits: DEFAULT_BATTLE_CONFIG.minimumFrameUnits,
    });
    if (!created.ok) {
      throw new Error(`譜面を作れません: ${word.id}`);
    }
    return {
      difficulty: word.difficulty,
      displayReading: word.reading,
      displayText: word.text,
      frameUnits: created.pattern.frameUnits,
      pattern: created.pattern,
      patternId: word.id,
      questionId: word.id,
      units: created.pattern.units,
    };
  });
}

function createEngine(
  roomId: RoomId,
  roomCode: string,
  audioReady: { value: boolean },
  now: () => number,
  config: {
    readonly contentSeed?: string | null;
    readonly maxHp: number;
    readonly maxRounds: number;
  }
): RoomEngine {
  return createRoomEngine({
    audio: { isReady: () => audioReady.value },
    bpm: DEFAULT_BATTLE_CONFIG.bpm,
    collectGraceMs: 450,
    scheduleLeadMs: 500,
    epoch: 1,
    maxHp: config.maxHp,
    maxPlayers: DEFAULT_BATTLE_CONFIG.maxPlayers,
    maxRounds: config.maxRounds,
    now,
    questions: createQuestions(config.maxRounds, config.contentSeed),
    roomCode,
    roomId,
    scoreMax: DEFAULT_BATTLE_CONFIG.scoreMax,
    scoring: createFestivalScoringPolicy(),
    selectQuestions: () =>
      createQuestions(config.maxRounds, config.contentSeed),
    useComboSyncDamage: true,
    windows: FESTIVAL_WINDOWS,
  });
}

const ROOM_CODE_PATTERN = /^[A-Z0-9]{1,12}$/u;

function normalizePositiveInt(
  value: number | undefined,
  fallback: number
): number {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  return fallback;
}

export interface CreateRoomRegistryOptions {
  readonly contentSeed?: string;
  readonly idleRoomTtlMs?: number;
  readonly maxHp?: number;
  readonly maxRounds?: number;
  readonly now?: () => number;
  readonly roomCode?: string;
}

export function createRoomRegistry(
  options: CreateRoomRegistryOptions = {}
): RoomRegistry {
  const now = options.now ?? createMonotonicClock();
  const idleRoomTtlMs = normalizePositiveInt(
    options.idleRoomTtlMs,
    DEFAULT_IDLE_ROOM_TTL_MS
  );
  const maxHp = normalizePositiveInt(
    options.maxHp,
    deriveMaxHp(DEFAULT_BATTLE_CONFIG)
  );
  const maxRounds = normalizePositiveInt(
    options.maxRounds,
    DEFAULT_BATTLE_CONFIG.maxRounds
  );
  const normalizedCode = options.roomCode?.trim().toUpperCase();
  const fixedCode =
    normalizedCode && ROOM_CODE_PATTERN.test(normalizedCode)
      ? normalizedCode
      : null;
  const rooms = new Map<RoomId, RoomHandle>();
  const roomsByCode = new Map<string, RoomHandle>();
  const roomLastActiveAt = new Map<RoomId, number>();
  const tickets = new Map<string, TicketRecord>();
  const finishRequests: FinishRequest[] = [];

  const registerRoom = (code: string): RoomHandle => {
    const roomId = asRoomId(`room-${randomUUID()}`);
    const audioReady = { value: false };
    const room: RoomHandle = {
      code,
      engine: createEngine(roomId, code, audioReady, now, {
        contentSeed: options.contentSeed ?? null,
        maxHp,
        maxRounds,
      }),
      roomId,
      setAudioReady: (ready) => {
        audioReady.value = ready;
      },
    };
    rooms.set(roomId, room);
    roomsByCode.set(code, room);
    roomLastActiveAt.set(roomId, now());
    return room;
  };

  if (fixedCode) {
    registerRoom(fixedCode);
  }

  const pruneExpired = () => {
    const at = now();
    for (const [ticket, record] of tickets) {
      if (record.expiresAtMs <= at) {
        tickets.delete(ticket);
      }
    }
  };

  const enforceTicketCap = () => {
    while (tickets.size >= MAX_TICKETS) {
      const oldest = tickets.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      tickets.delete(oldest);
    }
  };

  const issue = (
    record: Omit<TicketRecord, "expiresAtMs">
  ): {
    readonly expiresAtMs: number;
    readonly role: "host" | "participant";
    readonly ticket: string;
  } => {
    pruneExpired();
    enforceTicketCap();
    const ticket = randomBytes(24).toString("base64url");
    const stored: TicketRecord = {
      ...record,
      expiresAtMs: now() + TICKET_TTL_MS,
    };
    tickets.set(ticket, stored);
    return { expiresAtMs: stored.expiresAtMs, role: stored.role, ticket };
  };

  const pruneIdleRooms = (
    hasActiveConnections?: (roomId: RoomId) => boolean
  ): readonly RoomId[] => {
    if (fixedCode !== null) {
      return [];
    }
    const at = now();
    const pruned: RoomId[] = [];
    for (const [roomId, room] of [...rooms]) {
      const active = hasActiveConnections
        ? hasActiveConnections(roomId)
        : room.engine
            .getStateSummary()
            .players.some((player) => player.connected);
      if (active) {
        roomLastActiveAt.set(roomId, at);
        continue;
      }
      const lastActive = roomLastActiveAt.get(roomId) ?? at;
      if (at - lastActive >= idleRoomTtlMs) {
        rooms.delete(roomId);
        roomsByCode.delete(room.code);
        roomLastActiveAt.delete(roomId);
        pruned.push(roomId);
      }
    }
    return pruned;
  };

  const touchRoom = (roomId: RoomId) => {
    if (rooms.has(roomId)) {
      roomLastActiveAt.set(roomId, now());
    }
  };

  return {
    configuredRoomCode: () => fixedCode,
    createRoom: () => {
      pruneExpired();
      const code = fixedCode ?? randomCode();
      const existing = roomsByCode.get(code);
      if (fixedCode && existing) {
        const base = issue({ role: "host", roomId: existing.roomId });
        return {
          room: existing,
          ticket: { ...base, roomCode: code, roomId: existing.roomId },
        };
      }
      const room = registerRoom(code);
      const base = issue({ role: "host", roomId: room.roomId });
      return {
        room,
        ticket: { ...base, roomCode: code, roomId: room.roomId },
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
    pruneIdleRooms,
    findRoomByCode: (code) =>
      roomsByCode.get(code.trim().toUpperCase()) ?? null,
    getRoom: (roomId) => rooms.get(roomId) ?? null,
    listRooms: () => [...rooms.values()],
    enqueueFinishRequest: (request) => {
      finishRequests.push(request);
    },
    takeFinishRequests: () => finishRequests.splice(0, finishRequests.length),
    now,
    ticketCount: () => tickets.size,
    touchRoom,
  };
}
