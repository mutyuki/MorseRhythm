import type { Pattern } from "@morse/domain";
import {
  asRoomId,
  createPattern,
  createPrototypeCompatibleScoringPolicy,
} from "@morse/domain";
import { describe, expect, it } from "vitest";
import type { RoomEngineOptions } from "../room/room-engine.ts";
import { createRoomEngine } from "../room/room-engine.ts";
import { createGameClient } from "./game-client.ts";

const TIMING = { barUnits: 16, bpm: 120, minimumFrameUnits: 32 };
const WINDOWS = { closeWindowMs: 100, perfectWindowMs: 50 };

function patternOf(reading: string): Pattern {
  const result = createPattern(reading, TIMING);
  if (!result.ok) {
    throw new Error("テスト譜面を作れません");
  }
  return result.pattern;
}

const PATTERNS = [patternOf("ねこ"), patternOf("そら")];

function exactPlayed(pattern: Pattern) {
  const unit = 60_000 / 120 / 4;
  return pattern.notes.map((note) => ({
    durationMs: note.durationUnits * unit,
    startMs: note.startUnits * unit,
  }));
}

function baseOptions(
  overrides: Partial<RoomEngineOptions> = {}
): RoomEngineOptions {
  return {
    audio: { isReady: () => true },
    bpm: 120,
    epoch: 1,
    maxHp: 1000,
    maxPlayers: 8,
    maxRounds: 20,
    questions: PATTERNS.map((pattern, index) => ({
      frameUnits: pattern.frameUnits,
      pattern,
      patternId: `w00${index + 1}`,
      questionId: `w00${index + 1}`,
      units: pattern.units,
    })),
    roomId: asRoomId("ROOM1"),
    scoreMax: 100,
    scoring: createPrototypeCompatibleScoringPolicy(),
    windows: WINDOWS,
    ...overrides,
  };
}

function setup(overrides: Partial<RoomEngineOptions> = {}) {
  const engine = createRoomEngine(baseOptions(overrides));
  const host = createGameClient({
    role: "host",
    transport: engine.connect("host"),
  });
  return { engine, host };
}

function participant(
  engine: ReturnType<typeof createRoomEngine>,
  name: string
) {
  return createGameClient({
    role: "participant",
    transport: engine.connect(name),
  });
}

async function joined(
  engine: ReturnType<typeof createRoomEngine>,
  name: string
) {
  const client = participant(engine, name);
  const result = await client.actions.joinRoom("ROOM1");
  expect(result).toEqual({ ok: true });
  return client;
}

describe("開始条件と役割", () => {
  it("参加者0人・未ready・音声未準備の順で拒否し、状態を変えない", async () => {
    const { engine, host } = setup();
    await host.actions.createRoom();

    const noPlayers = await host.actions.startBattle();
    expect(noPlayers).toEqual({ error: "NOT_ENOUGH_PLAYERS", ok: false });

    const guest = await joined(engine, "p1");
    const notReady = await host.actions.startBattle();
    expect(notReady).toEqual({ error: "NOT_READY", ok: false });

    await guest.actions.ready();
    const audio = await host.actions.startBattle();
    expect(audio).toEqual({ error: "AUDIO_UNAVAILABLE", ok: false });

    expect(host.getSnapshot().phase).toBe("lobby");
    expect(host.getSnapshot().boss.hp).toBe(1000);
    expect(host.getSnapshot().round).toBeNull();

    // 音声を有効にすれば開始できる
    expect(await host.actions.enableHostAudio()).toEqual({ ok: true });
    expect(await host.actions.startBattle()).toEqual({ ok: true });
    expect(await host.actions.startBattle()).toEqual({
      error: "INVALID_PHASE",
      ok: false,
    });
  });

  it("参加者の開始は NOT_HOST", async () => {
    const { engine, host } = setup();
    await host.actions.createRoom();
    const guest = await joined(engine, "p1");

    expect(await guest.actions.startBattle()).toEqual({
      error: "NOT_HOST",
      ok: false,
    });
  });

  it("9人目の接続は ROOM_FULL", async () => {
    const { engine, host } = setup();
    await host.actions.createRoom();
    await Promise.all(
      Array.from({ length: 8 }, (_, index) => joined(engine, `p${index + 1}`))
    );
    const extra = participant(engine, "p9");
    expect(await extra.actions.joinRoom("ROOM1")).toEqual({
      error: "ROOM_FULL",
      ok: false,
    });
  });
});

describe("2人の提出とダメージ", () => {
  it("得点が分離され、T12の式どおりのダメージになる", async () => {
    const { engine, host } = setup();
    await host.actions.createRoom();
    const a = await joined(engine, "a");
    const b = await joined(engine, "b");
    await a.actions.ready();
    await b.actions.ready();
    await host.actions.enableHostAudio();
    await host.actions.startBattle();

    const { round } = a.getSnapshot();
    if (!round) {
      throw new Error("round がありません");
    }
    expect(await a.submitAttempt(exactPlayed(PATTERNS[0] as Pattern))).toEqual({
      ok: true,
    });
    expect(await b.submitAttempt([])).toEqual({ ok: true });

    const view = host.getSnapshot();
    expect(view.boss.hp).toBe(950);
    expect(view.players.map((player) => player.score)).toEqual([100, 0]);
  });

  it("他人の playerId での提出は FORBIDDEN", async () => {
    const { engine, host } = setup();
    await host.actions.createRoom();
    const a = await joined(engine, "a");
    const b = await joined(engine, "b");
    await a.actions.ready();
    await b.actions.ready();
    await host.actions.enableHostAudio();
    await host.actions.startBattle();

    const aId = a.getSnapshot().selfPlayerId;
    if (!aId) {
      throw new Error("playerId がありません");
    }
    const bTransport = engine.connect("b-raw");
    const result = await new Promise((resolve) => {
      const stop = bTransport.subscribe((message) => {
        if (message.type !== "action_result") {
          return;
        }
        if (message.requestId === 1) {
          bTransport.send({
            attemptId: "spoof",
            epoch: 1,
            played: exactPlayed(PATTERNS[0] as Pattern),
            playerId: aId,
            requestId: 99,
            roundId: a.getSnapshot().roundId as never,
            type: "submit_attempt",
          });
        }
        if (message.requestId === 99) {
          stop();
          resolve(message.result);
        }
      });
      bTransport.send({
        requestId: 1,
        roomCode: "ROOM1",
        type: "join_room",
      });
    });

    expect(result).toEqual({ error: "FORBIDDEN", ok: false });
  });
});

describe("開始後の参加とスナップショット", () => {
  it("8人の snapshot が同じHP・roundIdで、revision が単調増加する", async () => {
    const { engine, host } = setup();
    await host.actions.createRoom();
    const players: Awaited<ReturnType<typeof joined>>[] = await Promise.all(
      Array.from({ length: 8 }, (_, index) => joined(engine, `p${index + 1}`))
    );
    await Promise.all(players.map((client) => client.actions.ready()));
    await host.actions.enableHostAudio();

    const revisions: number[] = [];
    const stop = host.subscribe((view) => revisions.push(view.revision));
    await host.actions.startBattle();

    const views = [
      host.getSnapshot(),
      ...players.map((client) => client.getSnapshot()),
    ];
    const hpValues = new Set(views.map((view) => view.boss.hp));
    const roundIds = new Set(views.map((view) => view.roundId));
    expect(hpValues.size).toBe(1);
    expect([...roundIds]).toHaveLength(1);
    expect(revisions).toEqual(
      [...revisions].sort((left, right) => left - right)
    );
    stop();
  });

  it("開始後に ready した3人目は当問に入らず、次問から加わる", async () => {
    const { engine, host } = setup();
    await host.actions.createRoom();
    const a = await joined(engine, "a");
    const b = await joined(engine, "b");
    await a.actions.ready();
    await b.actions.ready();
    await host.actions.enableHostAudio();
    await host.actions.startBattle();

    const c = await joined(engine, "c");
    await c.actions.ready();
    expect(c.getSnapshot().players[0]?.pendingNextRound).toBe(true);
    expect(c.getSnapshot().players[0]?.includedInRound).toBe(false);

    await a.submitAttempt(exactPlayed(PATTERNS[0] as Pattern));
    await b.submitAttempt(exactPlayed(PATTERNS[0] as Pattern));

    const view = c.getSnapshot();
    expect(view.phase).toBe("perform");
    expect(view.players[0]?.includedInRound).toBe(true);
    expect(view.players[0]?.pendingNextRound).toBe(false);
    expect(view.round?.assignment?.playerId).toBe(c.getSnapshot().selfPlayerId);
  });

  it("購読解除・dispose 後はイベントが届かない", async () => {
    const { engine, host } = setup();
    await host.actions.createRoom();
    const a = await joined(engine, "a");
    await a.actions.ready();
    await host.actions.enableHostAudio();
    await host.actions.startBattle();

    const events: string[] = [];
    const stop = a.subscribeEffects((event) => events.push(event.type));
    stop();
    await a.submitAttempt([]);
    expect(events).toEqual([]);

    a.dispose();
    expect(await a.actions.ready()).toEqual({ error: "DISPOSED", ok: false });
    expect(await a.submitAttempt([])).toEqual({ error: "DISPOSED", ok: false });
  });
});

describe("UI用の公開契約", () => {
  it("avatarShapeを保持し、totalScoreを対象ラウンド分だけ積み、勝敗を返す", async () => {
    const { engine, host } = setup({ maxHp: 100, maxRounds: 1 });
    await host.actions.createRoom();
    const player = participant(engine, "a");
    const { ok } = await player.actions.joinRoom("ROOM1", "あおい", "triangle");
    expect(ok).toBe(true);
    await player.actions.ready();
    await host.actions.enableHostAudio();
    await host.actions.startBattle();

    const { avatarShape } = player.getSnapshot().players[0] ?? {};
    expect(avatarShape).toBe("triangle");
    const { example } = player.getSnapshot().round ?? {};
    if (!example) {
      throw new Error("example");
    }
    const unit = 60_000 / 120 / 4;
    const played = example.notes.map((note) => ({
      durationMs: note.durationUnits * unit,
      startMs: note.startUnits * unit,
    }));
    expect((await player.actions.submitAttempt(played)).ok).toBe(true);

    expect(player.getSnapshot().players[0]?.totalScore).toBe(100);
    expect(host.getSnapshot().outcome).toBe("won");
    const resolved = host.getSnapshot().round;
    expect(resolved?.completedRounds).toBe(1);
  });

  it("入力が増えた提出だけnote_judgedを1件配信する", async () => {
    let now = 0;
    const { engine, host } = setup({ now: () => now });
    await host.actions.createRoom();
    const player = await joined(engine, "あおい");
    await player.actions.ready();
    await host.actions.enableHostAudio();
    await host.actions.startBattle();
    const inputStart =
      player.getSnapshot().round?.inputWindow.startsAtServerMonoMs;
    if (inputStart === undefined) {
      throw new Error("inputWindow");
    }
    now = inputStart;
    engine.advance(now);
    engine.advance(now);
    expect(player.getSnapshot().phase).toBe("perform");
    const { roundId } = player.getSnapshot();
    const events: string[] = [];
    player.subscribeEffects((event) => {
      if (event.type === "note_judged") {
        events.push(event.type);
      }
    });
    const { example } = player.getSnapshot().round ?? {};
    if (!example) {
      throw new Error("example");
    }
    const unit = 60_000 / 120 / 4;
    const first = example.notes.slice(0, 1).map((note) => ({
      durationMs: note.durationUnits * unit,
      startMs: note.startUnits * unit,
    }));
    expect((await player.actions.submitAttempt(first)).ok).toBe(true);
    expect((await player.actions.submitAttempt(first)).ok).toBe(true);
    expect(player.getSnapshot().roundId).toBe(roundId);
    expect(events).toHaveLength(1);
  });
});

describe("終了からの再戦", () => {
  it("外側と中央の図形を別々に保持し、切断者を次の戦闘へ含めない", async () => {
    const { engine, host } = setup({ maxRounds: 1 });
    await host.actions.createRoom();
    const first = participant(engine, "first");
    const other = participant(engine, "other");
    await first.actions.joinRoom("ROOM1", "残る人", "circle", "square");
    await other.actions.joinRoom("ROOM1", "抜ける人", "triangle", "triangle");
    await first.actions.ready();
    await other.actions.ready();
    await host.actions.enableHostAudio();
    await host.actions.startBattle();
    await first.actions.submitAttempt([]);
    await other.actions.submitAttempt([]);
    expect(host.getSnapshot().phase).toBe("ended");
    other.dispose();
    expect(
      host
        .getSnapshot()
        .players.find((player) => player.displayName === "抜ける人")?.connection
    ).toBe("offline");
    expect((await host.actions.startBattle()).ok).toBe(true);
    expect(host.getSnapshot().players).toHaveLength(1);
    expect(host.getSnapshot().players[0]?.avatarCoreShape).toBe("square");
    first.dispose();
    expect(host.getSnapshot().availability.startBattle).toBe(false);
  });

  it("実時計を注入した戦闘は1音目の提出で演奏枠を終了しない", async () => {
    let now = 1000;
    const { engine, host } = setup({ now: () => now });
    await host.actions.createRoom();
    const player = participant(engine, "live");
    await player.actions.joinRoom("ROOM1");
    await player.actions.ready();
    await host.actions.enableHostAudio();
    await host.actions.startBattle();
    const inputWindow = host.getSnapshot().round?.inputWindow;
    if (!inputWindow) {
      throw new Error("入力枠がありません");
    }
    const frameUnits = host.getSnapshot().round?.example?.frameUnits ?? 0;
    expect(inputWindow.startsAtServerMonoMs - frameUnits * 125 - now).toBe(
      2000
    );
    now = inputWindow.startsAtServerMonoMs + 100;
    engine.advance(now);
    engine.advance(now);
    expect(
      (await player.actions.submitAttempt([{ startMs: 0, durationMs: 125 }])).ok
    ).toBe(true);
    expect(host.getSnapshot().phase).toBe("perform");
    expect(
      (
        await player.actions.submitAttempt([
          { startMs: 0, durationMs: 125 },
          { startMs: 250, durationMs: 375 },
        ])
      ).ok
    ).toBe(true);
    expect(host.getSnapshot().phase).toBe("perform");
  });

  it("同じ部屋で新しいbattleを始め、席・図形・名前を保ち自動readyにする", async () => {
    const { engine, host } = setup({ maxHp: 100, maxRounds: 1 });
    await host.actions.createRoom();
    const player = participant(engine, "a");
    await player.actions.joinRoom("ROOM1", "あおい", "triangle");
    await player.actions.ready();
    await host.actions.enableHostAudio();
    await host.actions.startBattle();
    const firstBattle = host.getSnapshot().battleId;
    const example = player.getSnapshot().round?.example;
    if (!example) {
      throw new Error("example");
    }
    const unit = 60_000 / 120 / 4;
    await player.actions.submitAttempt(
      example.notes.map((note) => ({
        durationMs: note.durationUnits * unit,
        startMs: note.startUnits * unit,
      }))
    );
    expect(host.getSnapshot().outcome).toBe("won");
    expect(host.getSnapshot().phase).toBe("ended");

    const result = await host.actions.startBattle();
    expect(result.ok).toBe(true);
    const view = host.getSnapshot();
    expect(view.battleId).not.toBe(firstBattle);
    expect(view.boss.hp).toBe(100);
    expect(view.outcome).toBeNull();
    expect(view.players[0]?.displayName).toBe("あおい");
    expect(view.players[0]?.avatarShape).toBe("triangle");
    expect(view.players[0]?.totalScore).toBe(0);
    expect(player.getSnapshot().players[0]?.totalScore).toBe(0);
  });
});
