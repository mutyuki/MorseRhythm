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
