import { describe, expect, it, vi } from "vitest";

import { createRoomRegistry } from "./room-registry.ts";
import type { SocketPort } from "./room-route.ts";
import { createRoomService, toPlayedNotes } from "./room-route.ts";

function fakeSocket() {
  const sent: Record<string, unknown>[] = [];
  const close = vi.fn();
  const socket: SocketPort = {
    close,
    readyState: 1,
    send: (data: string) => {
      sent.push(JSON.parse(data) as Record<string, unknown>);
    },
  };
  return { close, sent, socket };
}

function clientMsg(payload: Record<string, unknown>) {
  return {
    data: JSON.stringify({
      connectionSessionId: "c1",
      messageId: "m1",
      protocolVersion: "1",
      ...payload,
    }),
  };
}

describe("RoomService 運営操作（WS非干渉）", () => {
  it("listAdminRooms / kickPlayer / abortBattle / returnToLobby / clearRoom がホストWSを閉じずに動作する", () => {
    let now = 1000;
    const registry = createRoomRegistry({
      maxHp: 600,
      now: () => now,
      roomCode: "BOOTH",
    });
    const service = createRoomService(registry);

    // 起動直後（ホスト未接続）でも事前生成ルームが見える
    const initial = service.listAdminRooms();
    expect(initial).toHaveLength(1);
    expect(initial[0]?.roomCode).toBe("BOOTH");
    expect(initial[0]?.hostOnline).toBe(false);
    expect(initial[0]?.maxHp).toBe(600);

    // ホスト接続 + 音声有効化
    const created = registry.createRoom();
    const hostTicket = registry.redeemTicket(created.ticket.ticket);
    const hostWs = fakeSocket();
    const hostHandlers = service.handlers(hostTicket);
    hostHandlers.onOpen?.({}, hostWs.socket);
    hostHandlers.onMessage?.(
      clientMsg({ audioReady: true, requestId: 1, type: "audio_ready" }),
      hostWs.socket
    );

    // 参加者2名参加 + ready
    const join = (name: string) => {
      const jt = registry.createJoinTicket();
      const redeemed = registry.redeemTicket(jt.ticket);
      const ws = fakeSocket();
      const handlers = service.handlers(redeemed);
      handlers.onMessage?.(
        clientMsg({
          avatarCoreShape: "circle",
          avatarShape: "square",
          displayName: name,
          requestId: 1,
          roomCode: "BOOTH",
          type: "join_room",
        }),
        ws.socket
      );
      handlers.onMessage?.(
        clientMsg({ requestId: 2, type: "ready" }),
        ws.socket
      );
      return { handlers, ws };
    };

    const p1 = join("あかり");
    const p2 = join("ぼたん");

    const [beforeBattle] = service.listAdminRooms();
    expect(beforeBattle?.hostOnline).toBe(true);
    expect(beforeBattle?.audioEnabled).toBe(true);
    expect(beforeBattle?.players).toHaveLength(2);

    // 戦闘開始
    hostHandlers.onMessage?.(
      clientMsg({ requestId: 2, type: "start_battle" }),
      hostWs.socket
    );
    expect(service.listAdminRooms()[0]?.phase).toBe("count_in");

    // 1人キック: 対象参加者だけ close(4000, "kicked")、ホストと他参加者は維持
    const p1Id = beforeBattle?.players[0]?.playerId ?? "";
    expect(service.kickPlayer(created.room.roomId, p1Id)).toEqual({
      foundRoom: true,
      kicked: true,
    });
    expect(p1.ws.close).toHaveBeenCalledWith(4000, "kicked");
    expect(p2.ws.close).not.toHaveBeenCalled();
    expect(hostWs.close).not.toHaveBeenCalled();

    // バトル中断 -> lobby へ戻り、ホスト接続と audioEnabled を維持
    expect(service.abortBattle(created.room.roomId)).toBe(true);
    const [afterAbort] = service.listAdminRooms();
    expect(afterAbort?.phase).toBe("lobby");
    expect(afterAbort?.hostOnline).toBe(true);
    expect(afterAbort?.audioEnabled).toBe(true);
    expect(hostWs.close).not.toHaveBeenCalled();

    // 再び戦闘開始 -> returnToLobby
    now = 5000;
    hostHandlers.onMessage?.(
      clientMsg({ requestId: 3, type: "start_battle" }),
      hostWs.socket
    );
    expect(service.listAdminRooms()[0]?.phase).toBe("count_in");
    expect(service.returnToLobby(created.room.roomId)).toBe(true);
    expect(service.listAdminRooms()[0]?.phase).toBe("lobby");
    expect(hostWs.close).not.toHaveBeenCalled();

    // clearRoom -> 残り参加者を 4000 "room_cleared" で閉じ、ホストは生きたまま
    expect(service.clearRoom(created.room.roomId)).toEqual({
      evictedCount: 1,
    });
    expect(p2.ws.close).toHaveBeenCalledWith(4000, "room_cleared");
    expect(hostWs.close).not.toHaveBeenCalled();
    const [afterClear] = service.listAdminRooms();
    expect(afterClear?.hostOnline).toBe(true);
    expect(afterClear?.audioEnabled).toBe(true);
    expect(afterClear?.players).toEqual([]);
  });
});

describe("入力エッジから採点用の押下・保持への変換", () => {
  it("press/release を対応付け、cancel は押下を捨てる", () => {
    const notes = toPlayedNotes([
      { kind: "press", occurredAtClientMonoMs: 100, sequence: 1 },
      { kind: "release", occurredAtClientMonoMs: 350, sequence: 2 },
      { kind: "press", occurredAtClientMonoMs: 400, sequence: 3 },
      { kind: "cancel", occurredAtClientMonoMs: 450, sequence: 4 },
      { kind: "press", occurredAtClientMonoMs: 500, sequence: 5 },
      { kind: "release", occurredAtClientMonoMs: 480, sequence: 6 },
    ] as never);

    expect(notes).toEqual([
      { durationMs: 250, startMs: 100 },
      { durationMs: 0, startMs: 500 },
    ]);
  });

  it("ClockModelのオフセットと入力窓開始で相対時刻へ変換する", () => {
    const notes = toPlayedNotes(
      [
        { kind: "press", occurredAtClientMonoMs: 1000, sequence: 1 },
        { kind: "release", occurredAtClientMonoMs: 1250, sequence: 2 },
      ] as never,
      { offsetMs: 500, windowStartMs: 1400 }
    );
    expect(notes).toEqual([{ durationMs: 250, startMs: 100 }]);
  });

  it("対応する press の無い release を無視する", () => {
    expect(
      toPlayedNotes([
        { kind: "release", occurredAtClientMonoMs: 100, sequence: 1 },
        { kind: "press", occurredAtClientMonoMs: 200, sequence: 2 },
      ] as never)
    ).toEqual([]);
  });
});

function setupActiveBattle(options: {
  readonly hostDisconnectGraceMs?: number;
  readonly nowRef: { value: number };
}) {
  const registry = createRoomRegistry({
    now: () => options.nowRef.value,
    roomCode: "GRACE",
  });
  const service = createRoomService(registry, {
    ...(options.hostDisconnectGraceMs === undefined
      ? {}
      : { hostDisconnectGraceMs: options.hostDisconnectGraceMs }),
  });

  const created = registry.createRoom();
  const hostTicket = registry.redeemTicket(created.ticket.ticket);
  const hostWs = fakeSocket();
  const hostHandlers = service.handlers(hostTicket);
  hostHandlers.onOpen?.({}, hostWs.socket);
  hostHandlers.onMessage?.(
    clientMsg({ audioReady: true, requestId: 1, type: "audio_ready" }),
    hostWs.socket
  );

  const joinParticipant = (name: string) => {
    const jt = registry.createJoinTicket();
    const redeemed = registry.redeemTicket(jt.ticket);
    const ws = fakeSocket();
    const handlers = service.handlers(redeemed);
    handlers.onMessage?.(
      clientMsg({
        avatarCoreShape: "circle",
        avatarShape: "square",
        displayName: name,
        requestId: 10,
        roomCode: "GRACE",
        type: "join_room",
      }),
      ws.socket
    );
    handlers.onMessage?.(
      clientMsg({ requestId: 11, type: "ready" }),
      ws.socket
    );
    return { handlers, ws };
  };

  const p1 = joinParticipant("あかり");
  hostHandlers.onMessage?.(
    clientMsg({ requestId: 2, type: "start_battle" }),
    hostWs.socket
  );

  return {
    created,
    hostHandlers,
    hostWs,
    joinParticipant,
    p1,
    registry,
    service,
  };
}

function advanceToPerform(
  room: ReturnType<typeof createRoomRegistry>["createRoom"] extends () => {
    readonly room: infer R;
  }
    ? R
    : never,
  nowRef: { value: number }
) {
  for (let i = 0; i < 400; i += 1) {
    nowRef.value += 100;
    room.engine.advance(nowRef.value);
    if (room.engine.getStateSummary().phase === "perform") {
      return;
    }
  }
  throw new Error("perform フェーズへ到達しませんでした");
}

function latestSnapshot(sent: Record<string, unknown>[]) {
  for (let i = sent.length - 1; i >= 0; i -= 1) {
    if (sent[i]?.type === "room_snapshot") {
      return sent[i]?.snapshot as Record<string, unknown>;
    }
  }
  throw new Error("room_snapshot が見つかりません");
}

describe("ホスト切断猶予とリーク対策・submit_attempt ACK", () => {
  it("猶予時間内にホストが再接続すれば host_disconnected を積まずに戦闘継続する", () => {
    vi.useFakeTimers();
    try {
      const nowRef = { value: 1000 };
      const { created, hostHandlers, hostWs, registry, service } =
        setupActiveBattle({ hostDisconnectGraceMs: 10_000, nowRef });

      hostHandlers.onClose?.({}, hostWs.socket);
      vi.advanceTimersByTime(5000);
      expect(registry.takeFinishRequests()).toEqual([]);

      // 猶予内に新ホスト接続が張り直される（F5リロード相当）
      const reconnectTicket = registry.redeemTicket(
        registry.createRoom().ticket.ticket
      );
      const nextHostWs = fakeSocket();
      const nextHostHandlers = service.handlers(reconnectTicket);
      nextHostHandlers.onOpen?.({}, nextHostWs.socket);

      vi.advanceTimersByTime(15_000);
      expect(registry.takeFinishRequests()).toEqual([]);
      expect(created.room.engine.getStateSummary().phase).toBe("count_in");
      service.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("猶予時間内にホストが戻らなければ期限切れで host_disconnected を積む", () => {
    vi.useFakeTimers();
    try {
      const nowRef = { value: 1000 };
      const { created, hostHandlers, hostWs, registry, service } =
        setupActiveBattle({ hostDisconnectGraceMs: 10_000, nowRef });

      hostHandlers.onClose?.({}, hostWs.socket);
      vi.advanceTimersByTime(9999);
      expect(registry.takeFinishRequests()).toEqual([]);

      vi.advanceTimersByTime(1);
      expect(registry.takeFinishRequests()).toEqual([
        { reason: "host_disconnected", roomId: created.room.roomId },
      ]);
      service.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("service.dispose() は待機中のホスト切断猶予タイマーを解除する", () => {
    vi.useFakeTimers();
    try {
      const nowRef = { value: 1000 };
      const { hostHandlers, hostWs, registry, service } = setupActiveBattle({
        hostDisconnectGraceMs: 10_000,
        nowRef,
      });

      hostHandlers.onClose?.({}, hostWs.socket);
      service.dispose();
      vi.advanceTimersByTime(20_000);
      expect(registry.takeFinishRequests()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("submit_attempt はエンジン受理時だけ attempt_ack を返し、拒否時は実 requestId で error を返す", () => {
    const nowRef = { value: 1000 };
    const { created, joinParticipant, p1 } = setupActiveBattle({ nowRef });
    advanceToPerform(created.room, nowRef);

    const snapshot = latestSnapshot(p1.ws.sent);
    const sessionId = p1.ws.sent[0]?.connectionSessionId as string;
    const scope = {
      battleId: snapshot.battleId,
      epoch: snapshot.epoch,
      roundId: snapshot.roundId,
    };

    // 1. 範囲外の時刻を持つ提出 -> エンジンが INVALID_PHASE で拒否し、attempt_ack は送らない
    p1.ws.sent.length = 0;
    p1.handlers.onMessage?.(
      clientMsg({
        attemptId: "attempt-invalid",
        inputs: [
          { kind: "press", occurredAtClientMonoMs: -5000, sequence: 1 },
          { kind: "release", occurredAtClientMonoMs: -4900, sequence: 2 },
        ],
        requestId: 77,
        type: "submit_attempt",
        ...scope,
      }),
      p1.ws.socket
    );
    expect(p1.ws.sent.some((m) => m.type === "attempt_ack")).toBe(false);
    expect(
      p1.ws.sent.some((m) => m.type === "action_result" && m.requestId === 2)
    ).toBe(false);
    expect(p1.ws.sent).toContainEqual(
      expect.objectContaining({
        code: "INVALID_PHASE",
        connectionSessionId: sessionId,
        requestId: 77,
        type: "error",
      })
    );

    // 2. 別 battleId -> 実 requestId と実 sessionId で FORBIDDEN
    p1.ws.sent.length = 0;
    p1.handlers.onMessage?.(
      clientMsg({
        attemptId: "attempt-wrong-battle",
        battleId: "battle:other",
        epoch: snapshot.epoch,
        inputs: [],
        requestId: 78,
        roundId: snapshot.roundId,
        type: "submit_attempt",
      }),
      p1.ws.socket
    );
    expect(p1.ws.sent).toContainEqual(
      expect.objectContaining({
        code: "FORBIDDEN",
        connectionSessionId: sessionId,
        requestId: 78,
        type: "error",
      })
    );

    // 3. 途中参加（pendingNextRound）による提出 -> エンジン拒否（CONFIG_INVALID）で attempt_ack なし
    const late = joinParticipant("おくれ");
    const lateSessionId = late.ws.sent[0]?.connectionSessionId as string;
    late.ws.sent.length = 0;
    late.handlers.onMessage?.(
      clientMsg({
        attemptId: "attempt-late-joiner",
        inputs: [],
        requestId: 79,
        type: "submit_attempt",
        ...scope,
      }),
      late.ws.socket
    );
    expect(late.ws.sent.some((m) => m.type === "attempt_ack")).toBe(false);
    expect(late.ws.sent).toContainEqual(
      expect.objectContaining({
        code: "CONFIG_INVALID",
        connectionSessionId: lateSessionId,
        requestId: 79,
        type: "error",
      })
    );

    // 4. 正常提出 -> attempt_ack(accepted) のみ（action_result(requestId: 2) は出さない）
    p1.ws.sent.length = 0;
    p1.handlers.onMessage?.(
      clientMsg({
        attemptId: "attempt-ok",
        inputs: [
          { kind: "press", occurredAtClientMonoMs: 0, sequence: 1 },
          { kind: "release", occurredAtClientMonoMs: 120, sequence: 2 },
        ],
        requestId: 80,
        type: "submit_attempt",
        ...scope,
      }),
      p1.ws.socket
    );
    expect(p1.ws.sent).toContainEqual(
      expect.objectContaining({
        attemptId: "attempt-ok",
        status: "accepted",
        type: "attempt_ack",
      })
    );
    expect(
      p1.ws.sent.some((m) => m.type === "action_result" && m.requestId === 2)
    ).toBe(false);

    // 5. 同一 attemptId の再送 -> attempt_ack(duplicate)
    p1.ws.sent.length = 0;
    p1.handlers.onMessage?.(
      clientMsg({
        attemptId: "attempt-ok",
        inputs: [
          { kind: "press", occurredAtClientMonoMs: 0, sequence: 1 },
          { kind: "release", occurredAtClientMonoMs: 120, sequence: 2 },
        ],
        requestId: 81,
        type: "submit_attempt",
        ...scope,
      }),
      p1.ws.socket
    );
    expect(p1.ws.sent).toContainEqual(
      expect.objectContaining({
        attemptId: "attempt-ok",
        status: "duplicate",
        type: "attempt_ack",
      })
    );
  });

  it("collectWindow のティック揺らぎ猶予（850ms）内なら collect 中の提出を LATE_ATTEMPT にしない", () => {
    const nowRef = { value: 1000 };
    const { created, p1 } = setupActiveBattle({ nowRef });
    advanceToPerform(created.room, nowRef);

    const snapshot = latestSnapshot(p1.ws.sent);
    const timing = snapshot.timing as { phaseEndsAtServerMonoMs: number };
    const performEndsAt = timing.phaseEndsAtServerMonoMs;
    // collect へ遷移させる（performEndsAt + 100ms）
    nowRef.value = performEndsAt + 100;
    created.room.engine.advance(nowRef.value);
    expect(created.room.engine.getStateSummary().phase).toBe("collect");

    // 800ms をわずかに超えた 820ms（25ms ティックの揺らぎ内）でも受理される
    nowRef.value = performEndsAt + 820;
    p1.ws.sent.length = 0;
    p1.handlers.onMessage?.(
      clientMsg({
        attemptId: "attempt-jitter",
        battleId: snapshot.battleId,
        epoch: snapshot.epoch,
        inputs: [],
        requestId: 90,
        roundId: snapshot.roundId,
        type: "submit_attempt",
      }),
      p1.ws.socket
    );
    expect(p1.ws.sent).toContainEqual(
      expect.objectContaining({
        attemptId: "attempt-jitter",
        status: "accepted",
        type: "attempt_ack",
      })
    );
  });

  it("leave_room は requestId: 2 の action_result を送らず退出処理し、join_room 失敗時はゾンビ接続を残さない", () => {
    let now = 1000;
    const registry = createRoomRegistry({
      idleRoomTtlMs: 5000,
      now: () => now,
    });
    const service = createRoomService(registry);
    const created = registry.createRoom();
    const hostWs = fakeSocket();
    const hostHandlers = service.handlers(
      registry.redeemTicket(created.ticket.ticket)
    );
    hostHandlers.onOpen?.({}, hostWs.socket);

    const joinOne = (name: string) => {
      const ws = fakeSocket();
      const handlers = service.handlers(
        registry.redeemTicket(registry.createJoinTicket().ticket)
      );
      handlers.onMessage?.(
        clientMsg({
          avatarShape: "square",
          displayName: name,
          requestId: 1,
          roomCode: created.room.code,
          type: "join_room",
        }),
        ws.socket
      );
      return { handlers, ws };
    };

    const players = Array.from({ length: 8 }, (_, idx) => joinOne(`p${idx}`));

    // 9人目の join_room は ROOM_FULL だが、ソケットは開いたままゾンビ接続が解除される
    const overflow = joinOne("p9");
    expect(overflow.ws.sent).toContainEqual(
      expect.objectContaining({
        code: "ROOM_FULL",
        requestId: 1,
        type: "error",
      })
    );
    expect(overflow.ws.close).not.toHaveBeenCalled();

    // 1人目が leave_room しても action_result(requestId: 2) は送られない
    const [first] = players;
    if (!first) {
      throw new Error("missing player");
    }
    first.ws.sent.length = 0;
    first.handlers.onMessage?.(
      clientMsg({ requestId: 5, type: "leave_room" }),
      first.ws.socket
    );
    expect(
      first.ws.sent.some((m) => m.type === "action_result" && m.requestId === 2)
    ).toBe(false);
    expect(first.ws.close).toHaveBeenCalledWith(1000, "leave_room");

    // ゾンビが残っていないため、同じソケットで再 join_room できる
    overflow.ws.sent.length = 0;
    overflow.handlers.onMessage?.(
      clientMsg({
        avatarShape: "square",
        displayName: "p9-retry",
        requestId: 2,
        roomCode: created.room.code,
        type: "join_room",
      }),
      overflow.ws.socket
    );
    expect(overflow.ws.sent).toContainEqual(
      expect.objectContaining({
        requestId: 2,
        result: expect.objectContaining({ ok: true }),
        type: "action_result",
      })
    );

    // ホスト接続中はアイドル破棄されず、全員切断後に TTL 超過で破棄される
    now += 10_000;
    expect(service.pruneIdleRooms()).toBe(0);

    for (const player of players.slice(1)) {
      player.handlers.onClose?.({}, player.ws.socket);
    }
    overflow.handlers.onClose?.({}, overflow.ws.socket);
    hostHandlers.onClose?.({}, hostWs.socket);

    now += 6000;
    expect(service.pruneIdleRooms()).toBe(1);
    expect(registry.getRoom(created.room.roomId)).toBeNull();
  });
});
