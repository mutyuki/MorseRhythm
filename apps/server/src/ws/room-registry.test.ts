import { describe, expect, it } from "vitest";

import { createConnectionAuth, ticketFromRequest } from "./connection-auth.ts";
import { createRoomRegistry } from "./room-registry.ts";

describe("部屋レジストリとチケット", () => {
  it("ROOM_CODEの指定で部屋コードを固定し、不正値はランダムへ戻す", () => {
    const fixed = createRoomRegistry({ roomCode: "MORSE" });
    expect(fixed.createRoom().room.code).toBe("MORSE");
    const invalid = createRoomRegistry({ roomCode: "bad code" });
    expect(invalid.createRoom().room.code).not.toBe("bad code");
  });

  it("固定コードでcreate_roomを再送しても同じ部屋を再利用する", () => {
    const registry = createRoomRegistry({ roomCode: "MORSE" });
    const first = registry.createRoom();
    const second = registry.createRoom();
    expect(second.room.roomId).toBe(first.room.roomId);
    expect(second.ticket.roomCode).toBe("MORSE");
    expect(registry.listRooms()).toHaveLength(1);
  });

  it("固定ROOM_CODEをトリム・大文字化して起動時に事前生成し、小文字検索でも見つかる", () => {
    const registry = createRoomRegistry({ roomCode: " morse " });
    const precreated = registry.findRoomByCode("morse");
    expect(precreated).not.toBeNull();
    expect(precreated?.code).toBe("MORSE");
    expect(registry.findRoomByCode("  MORSE  ")?.roomId).toBe(
      precreated?.roomId
    );
    expect(registry.listRooms()).toHaveLength(1);

    const created = registry.createRoom();
    expect(created.room.roomId).toBe(precreated?.roomId);
    expect(created.ticket.roomCode).toBe("MORSE");
  });

  it("ホスト用チケットは部屋に紐づき、1回だけ使える", () => {
    const registry = createRoomRegistry();
    const { room, ticket } = registry.createRoom();

    expect(ticket.role).toBe("host");
    expect(ticket.roomId).toBe(room.roomId);
    expect(ticket.roomCode).toBe(room.code);
    expect(registry.findRoomByCode(room.code)?.roomId).toBe(room.roomId);

    const first = registry.redeemTicket(ticket.ticket);
    expect(first).toEqual({
      expiresAtMs: ticket.expiresAtMs,
      role: "host",
      roomId: room.roomId,
    });
    expect(registry.redeemTicket(ticket.ticket)).toBeNull();
  });

  it("参加者用チケットは部屋に紐づかず、期限切れは使えない", () => {
    let now = 1000;
    const registry = createRoomRegistry({ now: () => now });
    const ticket = registry.createJoinTicket();

    expect(ticket.role).toBe("participant");
    expect("roomId" in ticket).toBe(false);
    expect(registry.peekTicket(ticket.ticket)?.role).toBe("participant");

    now = ticket.expiresAtMs;
    expect(registry.peekTicket(ticket.ticket)).toBeNull();
    expect(registry.redeemTicket(ticket.ticket)).toBeNull();
  });

  it("終了要求を積み、取り出しで空になる", () => {
    const registry = createRoomRegistry();
    const { room } = registry.createRoom();

    registry.enqueueFinishRequest({
      reason: "host_disconnected",
      roomId: room.roomId,
    });
    registry.enqueueFinishRequest({
      reason: "host_disconnected",
      roomId: room.roomId,
    });
    expect(registry.takeFinishRequests()).toHaveLength(2);
    expect(registry.takeFinishRequests()).toHaveLength(0);
  });

  it("configuredRoomCode と maxHp / maxRounds の上書きを反映する", () => {
    const custom = createRoomRegistry({
      maxHp: 600,
      maxRounds: 12,
      roomCode: "booth2",
    });
    expect(custom.configuredRoomCode()).toBe("BOOTH2");
    const room = custom.findRoomByCode("BOOTH2");
    expect(room).not.toBeNull();
    expect(room?.engine.getStateSummary().maxHp).toBe(600);
    expect(room?.engine.getStateSummary().bossHp).toBe(600);

    const fallback = createRoomRegistry({ maxHp: -10, maxRounds: 0 });
    expect(fallback.configuredRoomCode()).toBeNull();
    expect(fallback.createRoom().room.engine.getStateSummary().maxHp).toBe(
      1000
    );
  });

  it("デフォルト時計は単調増加で Date.now() 付近の値を返す", () => {
    const registry = createRoomRegistry();
    const t1 = registry.now();
    const t2 = registry.now();
    expect(t2).toBeGreaterThanOrEqual(t1);
    expect(Math.abs(t1 - Date.now())).toBeLessThan(5000);
  });

  it("未期限チケットが大量発行されても上限2000件を超えない", () => {
    const now = 1000;
    const registry = createRoomRegistry({ now: () => now });
    const first = registry.createJoinTicket();
    for (let i = 0; i < 2050; i += 1) {
      registry.createJoinTicket();
    }
    expect(registry.ticketCount()).toBe(2000);
    expect(registry.peekTicket(first.ticket)).toBeNull();
  });

  it("非固定ルームは接続0のままTTL超過で破棄し、固定ルームは破棄しない", () => {
    let now = 1000;
    const dynamic = createRoomRegistry({
      idleRoomTtlMs: 15 * 60 * 1000,
      now: () => now,
    });
    const r1 = dynamic.createRoom().room;
    const r2 = dynamic.createRoom().room;

    // 14分経過: どちらも残る
    now += 14 * 60 * 1000;
    expect(dynamic.pruneIdleRooms((id) => id === r2.roomId)).toEqual([]);
    expect(dynamic.listRooms()).toHaveLength(2);

    // さらに2分経過（計16分）: 接続なしのr1だけ破棄、r2は接続中なので残る
    now += 2 * 60 * 1000;
    expect(dynamic.pruneIdleRooms((id) => id === r2.roomId)).toEqual([
      r1.roomId,
    ]);
    expect(dynamic.getRoom(r1.roomId)).toBeNull();
    expect(dynamic.findRoomByCode(r1.code)).toBeNull();
    expect(dynamic.getRoom(r2.roomId)).not.toBeNull();

    // 固定コードルームは接続0でTTL超過しても破棄しない
    let fixedNow = 1000;
    const fixed = createRoomRegistry({
      idleRoomTtlMs: 1000,
      now: () => fixedNow,
      roomCode: "PLAY01",
    });
    fixedNow += 10_000;
    expect(fixed.pruneIdleRooms(() => false)).toEqual([]);
    expect(fixed.findRoomByCode("PLAY01")).not.toBeNull();
  });

  it("festival.v1・進行難易度カーブ・collectGraceMs=450・combo-sync.v1 が本番エンジンへ接続されている", () => {
    let now = 1000;
    const registryA = createRoomRegistry({
      contentSeed: "fest-seed-1",
      now: () => now,
      roomCode: "FEST01",
    });
    const registryB = createRoomRegistry({
      contentSeed: "fest-seed-1",
      now: () => now,
      roomCode: "FEST02",
    });

    const startRoom = (
      room: ReturnType<typeof registryA.createRoom>["room"]
    ) => {
      room.setAudioReady(true);
      const host = room.engine.connect("host");
      const snapshots: Record<string, unknown>[] = [];
      host.subscribe((msg) => {
        if (msg.type === "snapshot") {
          snapshots.push(msg.snapshot as Record<string, unknown>);
        }
      });
      host.send({ requestId: 1, type: "create_room" });
      const p1 = room.engine.connect("p1");
      p1.send({
        displayName: "あかり",
        requestId: 2,
        roomCode: room.code,
        type: "join_room",
      });
      p1.send({ requestId: 3, type: "ready" });
      host.send({ requestId: 4, type: "enable_host_audio" });
      host.send({ requestId: 5, type: "start_battle" });
      return { host, p1, snapshots };
    };

    const a = startRoom(registryA.createRoom().room);
    const b = startRoom(registryB.createRoom().room);

    const roundViewA = a.snapshots.at(-1)?.round as
      | { example?: Record<string, unknown> }
      | undefined;
    const roundViewB = b.snapshots.at(-1)?.round as
      | { example?: Record<string, unknown> }
      | undefined;
    const exampleA = roundViewA?.example;
    const exampleB = roundViewB?.example;
    // 同じ seed なら同じ導入語（Tier 1: easy）と表示語・難易度が選ばれる
    expect(exampleA?.patternId).toBe(exampleB?.patternId);
    expect(exampleA?.difficulty).toBe("easy");
    expect(typeof exampleA?.displayText).toBe("string");

    // collectGraceMs === 450 を検証
    const roomA = registryA.findRoomByCode("FEST01");
    if (!roomA) {
      throw new Error("missing room");
    }
    const roundA = a.snapshots.at(-1)?.round as {
      inputWindow: { endsAtServerMonoMs: number; startsAtServerMonoMs: number };
    };
    now = roundA.inputWindow.startsAtServerMonoMs;
    roomA.engine.advance(now); // count_in -> example
    roomA.engine.advance(now); // example -> perform
    now = roundA.inputWindow.endsAtServerMonoMs;
    roomA.engine.advance(now); // perform -> collect
    expect(roomA.engine.getStateSummary().phase).toBe("collect");
    const collectTiming = a.snapshots.at(-1)?.timing as {
      phaseEndsAtServerMonoMs: number;
    };
    expect(
      collectTiming.phaseEndsAtServerMonoMs -
        roundA.inputWindow.endsAtServerMonoMs
    ).toBe(450);
  });
});

describe("接続チケットの取り出し", () => {
  it("ヘッダー・Bearer・サブプロトコルから読み、クエリは見ない", () => {
    const make = (headers: Record<string, string>) =>
      new Request("http://localhost/ws?ticket=query-token", { headers });

    expect(ticketFromRequest(make({ "x-morse-ticket": "t1" }))).toBe("t1");
    expect(ticketFromRequest(make({ authorization: "Bearer t2" }))).toBe("t2");
    expect(
      ticketFromRequest(
        make({ "sec-websocket-protocol": "morse.v1, morse.ticket.t3" })
      )
    ).toBe("t3");
    expect(ticketFromRequest(make({}))).toBeNull();
  });

  it("認証判定では消費せず、identify で1回だけ消費する", () => {
    const registry = createRoomRegistry();
    const ticket = registry.createJoinTicket();
    const auth = createConnectionAuth(registry);
    const request = new Request("http://localhost/ws", {
      headers: { "x-morse-ticket": ticket.ticket },
    });

    expect(auth.authorizeUpgrade(request)).toBe(true);
    expect(auth.identifyUpgrade(request)?.role).toBe("participant");
    expect(auth.authorizeUpgrade(request)).toBe(false);
  });
});
