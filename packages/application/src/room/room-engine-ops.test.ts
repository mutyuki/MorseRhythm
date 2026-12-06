import { asPlayerId, asRoomId, createPattern } from "@morse/domain";
import { describe, expect, it } from "vitest";

import type { ServerMessage } from "../ports/transport.ts";
import type { RoomQuestion } from "./room-engine.ts";
import { createRoomEngine } from "./room-engine.ts";

function makeQuestions(prefix = "q"): RoomQuestion[] {
  const created = createPattern("ねこ", {
    barUnits: 16,
    bpm: 120,
    minimumFrameUnits: 32,
  });
  if (!created.ok) {
    throw new Error("pattern");
  }
  return [1, 2, 3].map((index) => ({
    frameUnits: created.pattern.frameUnits,
    pattern: created.pattern,
    patternId: `${prefix}${index}`,
    questionId: `${prefix}${index}`,
    units: created.pattern.units,
  }));
}

function setup() {
  let now = 1000;
  let selectionCount = 0;
  const engine = createRoomEngine({
    audio: { isReady: () => true },
    bpm: 120,
    collectGraceMs: 100,
    epoch: 1,
    maxHp: 500,
    maxPlayers: 8,
    maxRounds: 5,
    now: () => now,
    questions: makeQuestions("init"),
    roomCode: "BOOTH1",
    roomId: asRoomId("room-booth"),
    scheduleLeadMs: 0,
    scoreMax: 100,
    scoring: {
      id: "score",
      score: () => ({
        ok: true,
        score: {
          close: 0,
          extra: 0,
          judgments: [],
          miss: 0,
          perfect: 1,
          score: 100,
        },
      }),
    } as never,
    selectQuestions: () => {
      selectionCount += 1;
      return makeQuestions(`batch${selectionCount}`);
    },
    windows: { closeWindowMs: 100, perfectWindowMs: 50 },
  });

  const host = engine.connect("host-1");
  const hostSnapshots: Record<string, unknown>[] = [];
  host.subscribe((message: ServerMessage) => {
    if (message.type === "snapshot") {
      hostSnapshots.push(message.snapshot as Record<string, unknown>);
    }
  });
  host.send({ requestId: 1, type: "create_room" });
  host.send({ requestId: 2, type: "enable_host_audio" });

  const joinParticipant = (sessionId: string, displayName: string) => {
    const port = engine.connect(sessionId);
    const snapshots: Record<string, unknown>[] = [];
    port.subscribe((message: ServerMessage) => {
      if (message.type === "snapshot") {
        snapshots.push(message.snapshot as Record<string, unknown>);
      }
    });
    port.send({
      avatarCoreShape: "circle",
      avatarShape: "triangle",
      displayName,
      requestId: 10,
      roomCode: "BOOTH1",
      type: "join_room",
    });
    port.send({ requestId: 11, type: "ready" });
    const playerId = (snapshots.at(-1)?.selfPlayerId as string | null) ?? null;
    if (!playerId) {
      throw new Error("missing playerId");
    }
    return { playerId: asPlayerId(playerId), port, snapshots };
  };

  return {
    engine,
    getSelectionCount: () => selectionCount,
    host,
    hostSnapshots,
    joinParticipant,
    setNow: (value: number) => {
      now = value;
    },
  };
}

describe("RoomEngine ブース運営操作", () => {
  it("getStateSummary が部屋・ボスHP・参加者状態を返す", () => {
    const { engine, joinParticipant } = setup();
    const p1 = joinParticipant("s1", "あかり");

    const lobbySummary = engine.getStateSummary();
    expect(lobbySummary.roomId).toBe("room-booth");
    expect(lobbySummary.roomCode).toBe("BOOTH1");
    expect(lobbySummary.phase).toBe("lobby");
    expect(lobbySummary.battleId).toBeNull();
    expect(lobbySummary.roundId).toBeNull();
    expect(lobbySummary.bossHp).toBe(500);
    expect(lobbySummary.maxHp).toBe(500);
    expect(lobbySummary.audioEnabled).toBe(true);
    expect(lobbySummary.players).toEqual([
      {
        avatarCoreShape: "circle",
        avatarShape: "triangle",
        connected: true,
        displayName: "あかり",
        pendingNextRound: false,
        playerId: p1.playerId,
        ready: true,
        score: null,
        totalScore: 0,
      },
    ]);
  });

  it("kickPlayer で参加者を除去し、戦闘中に最後の1人をキックすると終了する", () => {
    const { engine, host, hostSnapshots, joinParticipant } = setup();
    const p1 = joinParticipant("s1", "あかり");
    const p2 = joinParticipant("s2", "ぼたん");
    host.send({ requestId: 20, type: "start_battle" });
    expect(engine.getStateSummary().phase).toBe("count_in");

    expect(engine.kickPlayer(p1.playerId)).toBe(true);
    expect(engine.kickPlayer(p1.playerId)).toBe(false);
    expect(p1.port.state()).toBe("disconnected");
    expect(engine.getStateSummary().players.map((p) => p.playerId)).toEqual([
      p2.playerId,
    ]);
    expect(engine.getStateSummary().phase).toBe("count_in");

    expect(engine.kickPlayer(p2.playerId)).toBe(true);
    expect(engine.getStateSummary().players).toEqual([]);
    expect(engine.getStateSummary().phase).toBe("ended");
    expect(hostSnapshots.at(-1)?.phase).toBe("ended");
  });

  it("abortBattle で戦闘中から audioEnabled を保ったまま lobby へ戻し、次の戦闘を開始できる", () => {
    const { engine, getSelectionCount, host, hostSnapshots, joinParticipant } =
      setup();
    joinParticipant("s1", "あかり");
    host.send({ requestId: 20, type: "start_battle" });
    const firstBattleId = engine.getStateSummary().battleId;
    expect(firstBattleId).toBe("battle-1");
    expect(engine.getStateSummary().phase).toBe("count_in");

    expect(engine.abortBattle()).toBe(true);
    const afterAbort = engine.getStateSummary();
    expect(afterAbort.phase).toBe("lobby");
    expect(afterAbort.battleId).toBeNull();
    expect(afterAbort.roundId).toBeNull();
    expect(afterAbort.audioEnabled).toBe(true);
    expect(afterAbort.bossHp).toBe(500);
    expect(afterAbort.players[0]?.ready).toBe(true);
    expect(getSelectionCount()).toBe(1);
    expect(hostSnapshots.at(-1)?.phase).toBe("lobby");

    // 同じホストのまま再戦開始でき、battleId が進む
    host.send({ requestId: 21, type: "start_battle" });
    expect(engine.getStateSummary().phase).toBe("count_in");
    expect(engine.getStateSummary().battleId).toBe("battle-2");
  });

  it("returnToLobby が切断者を整理し、接続中の参加者を ready=true・スコア0で戻す", () => {
    const { engine, host, joinParticipant, setNow } = setup();
    const p1 = joinParticipant("s1", "あかり");
    const p2 = joinParticipant("s2", "ぼたん");
    host.send({ requestId: 20, type: "start_battle" });

    // p2 切断、p1 は得点獲得
    p2.port.dispose();
    setNow(7000);
    engine.advance(3000);
    engine.advance(7000);
    p1.port.send({
      attemptId: "a1",
      epoch: 1,
      played: [{ durationMs: 125, startMs: 0 }],
      playerId: p1.playerId,
      requestId: 30,
      roundId: "round-1" as never,
      type: "submit_attempt",
    });
    setNow(11_100);
    engine.advance(11_000);
    engine.advance(11_100);
    expect(engine.getStateSummary().bossHp).toBe(400);

    engine.returnToLobby();
    const summary = engine.getStateSummary();
    expect(summary.phase).toBe("lobby");
    expect(summary.audioEnabled).toBe(true);
    expect(summary.bossHp).toBe(500);
    expect(summary.players).toHaveLength(1);
    expect(summary.players[0]).toMatchObject({
      connected: true,
      pendingNextRound: false,
      playerId: p1.playerId,
      ready: true,
      score: null,
      totalScore: 0,
    });
  });

  it("clearRoom が全参加者を退出させてホスト接続と audioEnabled を維持する", () => {
    const { engine, host, hostSnapshots, joinParticipant } = setup();
    const p1 = joinParticipant("s1", "あかり");
    const p2 = joinParticipant("s2", "ぼたん");
    host.send({ requestId: 20, type: "start_battle" });

    const evicted = engine.clearRoom();
    expect(evicted).toBe(2);
    expect(p1.port.state()).toBe("disconnected");
    expect(p2.port.state()).toBe("disconnected");
    expect(host.state()).toBe("connected");

    const summary = engine.getStateSummary();
    expect(summary.phase).toBe("lobby");
    expect(summary.audioEnabled).toBe(true);
    expect(summary.players).toEqual([]);
    expect(hostSnapshots.at(-1)?.phase).toBe("lobby");
    expect(hostSnapshots.at(-1)?.players).toEqual([]);
  });

  it("endBattle が operator_aborted を受け付ける", () => {
    const { engine, host, joinParticipant } = setup();
    joinParticipant("s1", "あかり");
    host.send({ requestId: 20, type: "start_battle" });

    expect(engine.endBattle("operator_aborted")).toBe(true);
    expect(engine.getStateSummary().phase).toBe("ended");
  });
});
