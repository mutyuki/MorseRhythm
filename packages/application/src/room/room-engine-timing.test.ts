import {
  asPlayerId,
  asRoomId,
  asRoundId,
  asServerMonoMs,
  createPattern,
  createPrototypeCompatibleScoringPolicy,
} from "@morse/domain";
import { describe, expect, it } from "vitest";

import type {
  GameView,
  PlayerView,
  PresentationEvent,
} from "../client/contracts.ts";
import type { ServerMessage } from "../ports/transport.ts";
import { createRoomEngine } from "./room-engine.ts";

function setup(scheduleLeadMs = 0) {
  const created = createPattern("ねこ", {
    barUnits: 16,
    bpm: 120,
    minimumFrameUnits: 32,
  });
  if (!created.ok) {
    throw new Error("pattern");
  }
  let now = 1000;
  const engine = createRoomEngine({
    audio: { isReady: () => true },
    bpm: 120,
    collectGraceMs: 100,
    scheduleLeadMs,
    epoch: 1,
    maxHp: 1000,
    maxPlayers: 8,
    maxRounds: 3,
    now: () => now,
    questions: [0, 1, 2].map((index) => ({
      frameUnits: created.pattern.frameUnits,
      pattern: created.pattern,
      patternId: `w${index + 1}`,
      questionId: `w${index + 1}`,
      units: created.pattern.units,
    })),
    roomCode: "ROOM01",
    roomId: asRoomId("room-1"),
    scoreMax: 100,
    scoring: {
      id: "score",
      score: () => ({ ok: false, error: "CONFIG_INVALID" }),
    } as never,
    windows: { closeWindowMs: 100, perfectWindowMs: 50 },
  });
  const host = engine.connect("host");
  const snapshots: Record<string, unknown>[] = [];
  host.subscribe((message) => {
    if (message.type === "snapshot") {
      snapshots.push(message.snapshot as Record<string, unknown>);
    }
  });
  return {
    engine,
    host,
    setNow: (value: number) => {
      now = value;
    },
    snapshots,
  };
}

function latest(snapshots: Record<string, unknown>[]) {
  return snapshots.at(-1) as Record<string, unknown>;
}

describe("偽時計によるラウンド進行", () => {
  it("count_in→example→perform→collect→resolve の順に進み、時刻が実値になる", () => {
    const { engine, host, setNow, snapshots } = setup();
    host.send({ requestId: 1, type: "create_room" });
    const participant = engine.connect("p1");
    const pSnapshots: Record<string, unknown>[] = [];
    participant.subscribe((message) => {
      if (message.type === "snapshot") {
        pSnapshots.push(message.snapshot as Record<string, unknown>);
      }
    });
    participant.send({ requestId: 2, roomCode: "ROOM01", type: "join_room" });
    participant.send({ requestId: 3, type: "ready" });
    host.send({ requestId: 4, type: "enable_host_audio" });
    host.send({ requestId: 5, type: "start_battle" });

    expect(latest(snapshots).phase).toBe("count_in");
    const timing = latest(snapshots).timing as Record<string, number>;
    expect(timing.nowServerMonoMs).toBe(1000);

    setNow(1500);
    engine.advance(1500);
    expect(latest(snapshots).phase).toBe("count_in");
    setNow(3000);
    engine.advance(3000);
    expect(latest(snapshots).phase).toBe("example");

    setNow(7000);
    engine.advance(7000);
    expect(latest(snapshots).phase).toBe("perform");
    const round = latest(snapshots).round as {
      accompaniment: { beats: unknown[] };
      inputWindow: { endsAtServerMonoMs: number; startsAtServerMonoMs: number };
    };
    expect(round.inputWindow.startsAtServerMonoMs).toBe(7000);
    expect(round.inputWindow.endsAtServerMonoMs).toBe(11_000);
    expect(round.accompaniment.beats.length).toBeGreaterThan(0);
    void asServerMonoMs(0);

    setNow(11_000);
    engine.advance(11_000);
    expect(latest(snapshots).phase).toBe("collect");

    setNow(11_100);
    engine.advance(11_100);
    // 未提出のまま締切 → 0点で確定し、次のラウンド準備へ進む（停止しない）。
    expect(["resolve", "count_in"]).toContain(latest(snapshots).phase);
    expect((latest(snapshots).boss as { hp: number }).hp).toBe(1000);
    // 回収期限が100msずれても、次問は最初の小節頭から12秒後。
    expect(
      (latest(snapshots).timing as Record<string, number>)
        .phaseStartsAtServerMonoMs
    ).toBe(13_000);
    void pSnapshots;
  });

  it("実通信では最初の拍を500ms先へ予約する", () => {
    const { engine, host, snapshots } = setup(500);
    host.send({ requestId: 1, type: "create_room" });
    const participant = engine.connect("p1");
    participant.send({ requestId: 2, roomCode: "ROOM01", type: "join_room" });
    participant.send({ requestId: 3, type: "ready" });
    host.send({ requestId: 4, type: "enable_host_audio" });
    host.send({ requestId: 5, type: "start_battle" });
    expect(
      (latest(snapshots).timing as Record<string, number>)
        .phaseStartsAtServerMonoMs
    ).toBe(1500);
  });
});

function setupScored(
  overrides: {
    readonly audioReady?: boolean;
    readonly collectGraceMs?: number;
    readonly maxHp?: number;
    readonly maxRounds?: number;
    readonly useComboSyncDamage?: boolean;
  } = {}
) {
  const created = createPattern("ねこ", {
    barUnits: 16,
    bpm: 120,
    minimumFrameUnits: 32,
  });
  if (!created.ok) {
    throw new Error("pattern");
  }
  const unitMs = 60_000 / 120 / 4;
  const exactPlayed = created.pattern.notes.map((note) => ({
    durationMs: note.durationUnits * unitMs,
    startMs: note.startUnits * unitMs,
  }));
  let now = 1000;
  let audioReady = overrides.audioReady ?? true;
  const engine = createRoomEngine({
    audio: { isReady: () => audioReady },
    bpm: 120,
    collectGraceMs: overrides.collectGraceMs ?? 200,
    epoch: 1,
    maxHp: overrides.maxHp ?? 1000,
    maxPlayers: 8,
    maxRounds: overrides.maxRounds ?? 3,
    now: () => now,
    questions: [0, 1, 2].map((index) => ({
      difficulty: index === 0 ? ("easy" as const) : ("normal" as const),
      displayReading: "ねこ",
      displayText: "猫",
      frameUnits: created.pattern.frameUnits,
      pattern: created.pattern,
      patternId: `w${index + 1}`,
      questionId: `w${index + 1}`,
      units: created.pattern.units,
    })),
    roomCode: "ROOM01",
    roomId: asRoomId("room-scored"),
    scheduleLeadMs: 0,
    scoreMax: 100,
    scoring: createPrototypeCompatibleScoringPolicy(),
    ...(overrides.useComboSyncDamage === undefined
      ? {}
      : { useComboSyncDamage: overrides.useComboSyncDamage }),
    windows: { closeWindowMs: 100, perfectWindowMs: 50 },
  });
  const host = engine.connect("host");
  const hostSnapshots: GameView[] = [];
  const hostEvents: PresentationEvent[] = [];
  host.subscribe((message: ServerMessage) => {
    if (message.type === "snapshot") {
      hostSnapshots.push(message.snapshot as GameView);
    } else if (message.type === "event") {
      hostEvents.push(message.event as PresentationEvent);
    }
  });
  host.send({ requestId: 1, type: "create_room" });
  if (audioReady) {
    host.send({ requestId: 2, type: "enable_host_audio" });
  }

  let nextReq = 10;
  const joinPlayer = (
    sessionId: string,
    displayName: string,
    autoReady = true
  ) => {
    const port = engine.connect(sessionId);
    const snapshots: GameView[] = [];
    const events: PresentationEvent[] = [];
    port.subscribe((message: ServerMessage) => {
      if (message.type === "snapshot") {
        snapshots.push(message.snapshot as GameView);
      } else if (message.type === "event") {
        events.push(message.event as PresentationEvent);
      }
    });
    nextReq += 1;
    port.send({
      displayName,
      requestId: nextReq,
      roomCode: "ROOM01",
      type: "join_room",
    });
    if (autoReady) {
      nextReq += 1;
      port.send({ requestId: nextReq, type: "ready" });
    }
    const playerId = snapshots.at(-1)?.selfPlayerId;
    if (!playerId) {
      throw new Error("missing playerId");
    }
    return {
      events,
      playerId: asPlayerId(playerId),
      port,
      snapshots,
    };
  };

  const advanceTo = (ms: number) => {
    now = ms;
    engine.advance(ms);
  };

  return {
    advanceTo,
    engine,
    exactPlayed,
    host,
    hostEvents,
    hostSnapshots,
    joinPlayer,
    setAudioReady: (value: boolean) => {
      audioReady = value;
    },
    setNow: (value: number) => {
      now = value;
    },
  };
}

describe("RoomEngine P0 修正（collect確定・デッドロック・席あふれ・再戦検証・送信状態）", () => {
  it("予定時刻付き collect では途中提出で早期確定せず collectEndsAtMs を待ち、順不同の短い再送で上書きしない", () => {
    const { advanceTo, exactPlayed, host, hostSnapshots, joinPlayer } =
      setupScored({ collectGraceMs: 200 });
    const p1 = joinPlayer("s1", "あかり");
    host.send({ requestId: 20, type: "start_battle" });

    // count_in(1000..3000) -> example(3000..7000) -> perform(7000..11000) -> collect(11000..11200)
    advanceTo(3000);
    advanceTo(7000);
    expect(hostSnapshots.at(-1)?.phase).toBe("perform");

    const snapshotsBeforeFirstNote = hostSnapshots.length;
    p1.port.send({
      attemptId: "a1",
      epoch: 1,
      played: exactPlayed.slice(0, 1),
      playerId: p1.playerId,
      requestId: 30,
      roundId: asRoundId("round-1"),
      type: "submit_attempt",
    });
    // 初回提出で1回だけ snapshot を配信する
    expect(hostSnapshots.length).toBe(snapshotsBeforeFirstNote + 1);
    expect(hostSnapshots.at(-1)?.players[0]?.submission).toBe("submitted");

    // 2音目・最終フラッシュでは不要な snapshot ストームを起こさず note_judged は届く
    const snapshotsAfterFirstNote = hostSnapshots.length;
    p1.port.send({
      attemptId: "a2",
      epoch: 1,
      played: exactPlayed.slice(0, 2),
      playerId: p1.playerId,
      requestId: 31,
      roundId: asRoundId("round-1"),
      type: "submit_attempt",
    });
    expect(hostSnapshots.length).toBe(snapshotsAfterFirstNote);

    advanceTo(11_000);
    expect(hostSnapshots.at(-1)?.phase).toBe("collect");

    // collect 中の最終提出でも collectEndsAtMs (11200) まで早期確定しない
    p1.port.send({
      attemptId: "a3",
      epoch: 1,
      played: exactPlayed,
      playerId: p1.playerId,
      requestId: 32,
      roundId: asRoundId("round-1"),
      type: "submit_attempt",
    });
    expect(hostSnapshots.at(-1)?.phase).toBe("collect");
    expect(hostSnapshots.at(-1)?.boss.hp).toBe(1000);

    // 遅延到着した短い旧提出（1音だけ）は新しい完全提出を上書きしない
    p1.port.send({
      attemptId: "stale",
      epoch: 1,
      played: exactPlayed.slice(0, 1),
      playerId: p1.playerId,
      requestId: 33,
      roundId: asRoundId("round-1"),
      type: "submit_attempt",
    });
    expect(hostSnapshots.at(-1)?.phase).toBe("collect");

    // note_judged は入力が増えた3回分だけ（stale再送は0件）
    const noteJudged = p1.events.filter(
      (event) => event.type === "note_judged"
    );
    expect(noteJudged).toHaveLength(3);

    // collectEndsAtMs で確定し、完全提出の満点100が反映される
    advanceTo(11_200);
    const resolveSnapshot = hostSnapshots.find(
      (snapshot) => snapshot.phase === "resolve"
    );
    expect(resolveSnapshot?.boss.lastDamage).toBe(100);
    expect(hostSnapshots.at(-1)?.boss.hp).toBe(900);
    expect(hostSnapshots.at(-1)?.roundId).toBe("round-2");
    expect(hostSnapshots.at(-1)?.phase).toBe("count_in");

    // Round 2 の example 開始時に前問スコアがリセットされる
    const round2StartsAt =
      hostSnapshots.at(-1)?.timing.phaseStartsAtServerMonoMs ?? 0;
    advanceTo(round2StartsAt + 2000);
    expect(hostSnapshots.at(-1)?.phase).toBe("example");
    expect(hostSnapshots.at(-1)?.players[0]?.score).toBeNull();
  });

  it("R1対象者全員が切断しても途中参加者が接続中なら collect で停止せず R2 へ進む", () => {
    const { advanceTo, host, hostSnapshots, joinPlayer } = setupScored({
      collectGraceMs: 200,
    });
    const playerA = joinPlayer("a", "Aさん");
    host.send({ requestId: 20, type: "start_battle" });

    // R1 の途中で B さんが参加（未 ready のままでもデッドロックしない）
    advanceTo(3000);
    const playerB = joinPlayer("b", "Bさん", false);
    expect(playerB.snapshots.at(-1)?.players[0]?.pendingNextRound).toBe(true);
    expect(playerB.snapshots.at(-1)?.players[0]?.submission).toBe("excluded");

    // A さんが R1 途中で離脱
    playerA.port.dispose();
    expect(hostSnapshots.at(-1)?.phase).toBe("example");

    // perform -> collect -> collectEndsAtMs 到達で R2 へ正常遷移
    advanceTo(7000);
    advanceTo(11_000);
    expect(hostSnapshots.at(-1)?.phase).toBe("collect");

    advanceTo(11_200);
    const latestHost = hostSnapshots.at(-1);
    expect(latestHost?.phase).toBe("count_in");
    expect(latestHost?.roundId).toBe("round-2");
    const bView = latestHost?.players.find(
      (player) => player.playerId === playerB.playerId
    );
    expect(bView?.includedInRound).toBe(true);
    expect(bView?.pendingNextRound).toBe(false);
  });

  it("ロビーの離脱者整理・戦闘開始時の切断者掃除・接続中優先の8席並び順を保つ", () => {
    const { host, hostSnapshots, joinPlayer } = setupScored();
    const leaver = joinPlayer("leaver", "退出者");
    const ghost = joinPlayer("ghost", "切断者");
    const active = joinPlayer("active", "参加者1");

    // ロビー中の明示離脱は即座に除去される
    leaver.port.send({ requestId: 40, type: "leave_room" });
    expect(
      hostSnapshots
        .at(-1)
        ?.players.some((player) => player.playerId === leaver.playerId)
    ).toBe(false);

    // ロビーで切断したゴーストは初回 start_battle で確実に除去される
    ghost.port.dispose();
    host.send({ requestId: 41, type: "start_battle" });
    expect(hostSnapshots.at(-1)?.players.map((p) => p.playerId)).toEqual([
      active.playerId,
    ]);

    // 戦闘中に8人満員から1人切断し、新規参加しても接続中8人が index 0..7 に並ぶ
    const others = [2, 3, 4, 5, 6, 7, 8].map((n) =>
      joinPlayer(`p${n}`, `参加者${n}`)
    );
    active.port.dispose();
    const ninth = joinPlayer("p9", "参加者9");

    const players = hostSnapshots.at(-1)?.players ?? [];
    expect(players).toHaveLength(9);
    expect(
      players.slice(0, 8).every((player) => player.connection === "online")
    ).toBe(true);
    expect(
      players.slice(0, 8).some((player) => player.playerId === ninth.playerId)
    ).toBe(true);
    expect(players[8]?.playerId).toBe(active.playerId);
    expect(players[8]?.connection).toBe("offline");
    void others;
  });

  it("再戦の開始条件を満たさない拒否でリザルト画面のスコアと状態を破壊せず、ended中の参加者はpendingNextRoundになる", () => {
    const { advanceTo, exactPlayed, host, hostSnapshots, joinPlayer } =
      setupScored({ collectGraceMs: 100, maxHp: 100, maxRounds: 1 });
    const p1 = joinPlayer("p1", "あかり");
    host.send({ requestId: 20, type: "start_battle" });

    advanceTo(3000);
    advanceTo(7000);
    p1.port.send({
      attemptId: "a1",
      epoch: 1,
      played: exactPlayed,
      playerId: p1.playerId,
      requestId: 21,
      roundId: asRoundId("round-1"),
      type: "submit_attempt",
    });
    advanceTo(11_000);
    advanceTo(11_100);

    const endedSnapshot = hostSnapshots.at(-1);
    expect(endedSnapshot?.phase).toBe("ended");
    expect(endedSnapshot?.boss.lastDamage).toBe(100);
    expect(endedSnapshot?.players[0]?.totalScore).toBe(100);
    const endedBattleId = endedSnapshot?.battleId;

    // 結果画面中に全員切断してから再戦を押しても拒否され、スコアや battleId が保持される
    p1.port.dispose();
    const actionResults: ServerMessage[] = [];
    const stop = host.subscribe((message) => {
      if (message.type === "action_result") {
        actionResults.push(message);
      }
    });
    host.send({ requestId: 99, type: "start_battle" });
    stop();
    expect(actionResults.at(-1)).toEqual({
      requestId: 99,
      result: { error: "NOT_ENOUGH_PLAYERS", ok: false },
      type: "action_result",
    });
    const afterRejected = hostSnapshots.at(-1);
    expect(afterRejected?.battleId).toBe(endedBattleId);
    expect(afterRejected?.players[0]?.totalScore).toBe(100);

    // 結果画面中にQR参加した来場者は pendingNextRound=true（rematch待機表示）になり、再戦開始で解除される
    const visitor = joinPlayer("visitor", "新規来場者", false);
    expect(visitor.snapshots.at(-1)?.phase).toBe("ended");
    expect(visitor.snapshots.at(-1)?.players[0]?.pendingNextRound).toBe(true);

    host.send({ requestId: 100, type: "start_battle" });
    expect(hostSnapshots.at(-1)?.phase).toBe("count_in");
    expect(visitor.snapshots.at(-1)?.players[0]?.pendingNextRound).toBe(false);
    expect(visitor.snapshots.at(-1)?.players[0]?.includedInRound).toBe(true);
  });

  it("submission 状態が idle → recording → submitted、途中参加者は excluded として遷移する", () => {
    const { advanceTo, exactPlayed, host, hostSnapshots, joinPlayer } =
      setupScored({ collectGraceMs: 100 });
    const p1 = joinPlayer("p1", "あかり");

    const findPlayer = (playerId: string): PlayerView | undefined =>
      hostSnapshots
        .at(-1)
        ?.players.find((player) => player.playerId === playerId);

    // ロビーでは idle
    expect(findPlayer(p1.playerId)?.submission).toBe("idle");

    host.send({ requestId: 20, type: "start_battle" });
    // count_in / example では idle
    expect(findPlayer(p1.playerId)?.submission).toBe("idle");
    advanceTo(3000);
    expect(findPlayer(p1.playerId)?.submission).toBe("idle");

    // 途中参加者は excluded
    const late = joinPlayer("late", "途中参加");
    expect(findPlayer(late.playerId)?.submission).toBe("excluded");

    // perform 開始で対象者は recording、途中参加者は excluded
    advanceTo(7000);
    expect(findPlayer(p1.playerId)?.submission).toBe("recording");
    expect(findPlayer(late.playerId)?.submission).toBe("excluded");

    // 提出すると submitted
    p1.port.send({
      attemptId: "a1",
      epoch: 1,
      played: exactPlayed.slice(0, 1),
      playerId: p1.playerId,
      requestId: 21,
      roundId: asRoundId("round-1"),
      type: "submit_attempt",
    });
    expect(findPlayer(p1.playerId)?.submission).toBe("submitted");
    expect(findPlayer(late.playerId)?.submission).toBe("excluded");
  });

  it("combo-sync.v1 と battleSummary・漢字表示・難易度バッジ・再戦リセットが連動する", () => {
    const {
      advanceTo,
      exactPlayed,
      host,
      hostEvents,
      hostSnapshots,
      joinPlayer,
    } = setupScored({
      collectGraceMs: 100,
      maxHp: 240,
      maxRounds: 3,
      useComboSyncDamage: true,
    });
    const p1 = joinPlayer("p1", "あかり");
    const p2 = joinPlayer("p2", "ぼたん");
    host.send({ requestId: 20, type: "start_battle" });

    // Round 1: displayText / difficulty が example に載る
    const r1Snap = hostSnapshots.at(-1);
    expect(r1Snap?.round?.example?.displayText).toBe("猫");
    expect(r1Snap?.round?.example?.difficulty).toBe("easy");

    // Round 1 完走: 2人満点 -> comboStreak=1, syncBonus=true, multiplier=1.15 -> damage=115, hpAfter=125
    advanceTo(3000);
    advanceTo(7000);
    p1.port.send({
      attemptId: "r1-p1",
      epoch: 1,
      played: exactPlayed,
      playerId: p1.playerId,
      requestId: 30,
      roundId: asRoundId("round-1"),
      type: "submit_attempt",
    });
    p2.port.send({
      attemptId: "r1-p2",
      epoch: 1,
      played: exactPlayed,
      playerId: p2.playerId,
      requestId: 31,
      roundId: asRoundId("round-1"),
      type: "submit_attempt",
    });
    advanceTo(11_000);
    advanceTo(11_100);

    const r1Resolved = hostEvents.find(
      (event) => event.type === "round_resolved" && event.roundId === "round-1"
    );
    expect(r1Resolved?.type).toBe("round_resolved");
    if (r1Resolved?.type === "round_resolved") {
      expect(r1Resolved.result.damage).toBe(115);
      expect(r1Resolved.result.hpAfter).toBe(125);
      expect(r1Resolved.result.comboStreak).toBe(1);
      expect(r1Resolved.result.damageMultiplier).toBe(1.15);
      expect(r1Resolved.result.syncBonus).toBe(true);
    }

    // Round 2: normal 難易度・2コンボ(1.1) × シンクロ(1.15) = 1.265 -> damage=126.5 -> HP 0 で撃破！
    const r2Snap = hostSnapshots.at(-1);
    expect(r2Snap?.round?.example?.difficulty).toBe("normal");
    const r2Start = r2Snap?.timing.phaseStartsAtServerMonoMs ?? 0;
    advanceTo(r2Start + 2000);
    advanceTo(r2Start + 6000);
    p1.port.send({
      attemptId: "r2-p1",
      epoch: 1,
      played: exactPlayed,
      playerId: p1.playerId,
      requestId: 32,
      roundId: asRoundId("round-2"),
      type: "submit_attempt",
    });
    p2.port.send({
      attemptId: "r2-p2",
      epoch: 1,
      played: exactPlayed,
      playerId: p2.playerId,
      requestId: 33,
      roundId: asRoundId("round-2"),
      type: "submit_attempt",
    });
    advanceTo(r2Start + 10_000);
    advanceTo(r2Start + 10_100);

    const r2Resolved = hostEvents.find(
      (event) => event.type === "round_resolved" && event.roundId === "round-2"
    );
    if (r2Resolved?.type === "round_resolved") {
      expect(r2Resolved.result.damage).toBe(126.5);
      expect(r2Resolved.result.hpAfter).toBe(0);
      expect(r2Resolved.result.comboStreak).toBe(2);
      expect(r2Resolved.result.damageMultiplier).toBe(1.27);
      expect(r2Resolved.result.syncBonus).toBe(true);
    }

    const ended = hostSnapshots.at(-1);
    expect(ended?.phase).toBe("ended");
    expect(ended?.outcome).toBe("won");
    expect(ended?.battleSummary).toEqual({
      completedRounds: 2,
      maxComboStreak: 2,
      maxRounds: 3,
      rank: "S",
      teamPerfectRate: 100,
    });

    // 再戦すると comboStreak / battleSummary がリセットされる
    host.send({ requestId: 40, type: "start_battle" });
    const rematchSnap = hostSnapshots.at(-1);
    expect(rematchSnap?.phase).toBe("count_in");
    expect(rematchSnap?.battleSummary).toBeUndefined();
  });

  it("敗北時は battleSummary が teamPerfectRate に応じたランク（C / B）を返す", () => {
    const { advanceTo, host, hostSnapshots, joinPlayer } = setupScored({
      collectGraceMs: 100,
      maxHp: 500,
      maxRounds: 1,
      useComboSyncDamage: true,
    });
    joinPlayer("p1", "あかり");
    host.send({ requestId: 20, type: "start_battle" });

    // 未提出のまま締切 -> 0%・敗北・ランク C
    advanceTo(3000);
    advanceTo(7000);
    advanceTo(11_000);
    advanceTo(11_100);

    const ended = hostSnapshots.at(-1);
    expect(ended?.phase).toBe("ended");
    expect(ended?.outcome).toBe("lost");
    expect(ended?.battleSummary).toEqual({
      completedRounds: 1,
      maxComboStreak: 0,
      maxRounds: 1,
      rank: "C",
      teamPerfectRate: 0,
    });
  });
});
