import { describe, expect, it } from "vitest";
import { createAudioReadinessStub } from "../../apps/web/src/bootstrap/audio-readiness-stub.js";
import { createInMemoryTransport } from "../../apps/web/src/bootstrap/in-memory-transport.js";
import {
  createGameClient,
  createRoomEngine,
} from "../../packages/application/src/index.js";
import type { Pattern } from "../../packages/domain/src/index.js";
import {
  asRoomId,
  createPattern,
  createPrototypeCompatibleScoringPolicy,
} from "../../packages/domain/src/index.js";

const TIMING = { barUnits: 16, bpm: 120, minimumFrameUnits: 32 };
const WINDOWS = { closeWindowMs: 100, perfectWindowMs: 50 };

function patternOf(reading: string): Pattern {
  const result = createPattern(reading, TIMING);
  if (!result.ok) {
    throw new Error("テスト譜面を作れません");
  }
  return result.pattern;
}

const PATTERN = patternOf("ねこ");

function exactPlayed(pattern: Pattern) {
  const unit = 60_000 / 120 / 4;
  return pattern.notes.map((note) => ({
    durationMs: note.durationUnits * unit,
    startMs: note.startUnits * unit,
  }));
}

function engineWith(audioReady: boolean) {
  return createRoomEngine({
    audio: createAudioReadinessStub(audioReady),
    bpm: 120,
    epoch: 1,
    maxHp: 1000,
    maxPlayers: 10,
    maxRounds: 20,
    questions: [
      {
        frameUnits: PATTERN.frameUnits,
        pattern: PATTERN,
        patternId: "w001",
        questionId: "w001",
        units: PATTERN.units,
      },
    ],
    roomId: asRoomId("ROOM1"),
    scoreMax: 100,
    scoring: createPrototypeCompatibleScoringPolicy(),
    windows: WINDOWS,
  });
}

describe("インメモリ協力戦のシナリオ", () => {
  it("ホスト1人と参加者2人が公開GameClient経由で1ラウンドを完走する", async () => {
    const engine = engineWith(true);
    const host = createGameClient({
      role: "host",
      transport: createInMemoryTransport(engine, "host"),
    });
    const a = createGameClient({
      role: "participant",
      transport: createInMemoryTransport(engine, "a"),
    });
    const b = createGameClient({
      role: "participant",
      transport: createInMemoryTransport(engine, "b"),
    });

    expect(await host.actions.createRoom()).toEqual({ ok: true });
    expect(await a.actions.joinRoom("ROOM1")).toEqual({ ok: true });
    expect(await b.actions.joinRoom("ROOM1")).toEqual({ ok: true });
    await a.actions.ready();
    await b.actions.ready();
    expect(await host.actions.enableHostAudio()).toEqual({ ok: true });
    expect(await host.actions.startBattle()).toEqual({ ok: true });

    expect(await a.submitAttempt(exactPlayed(PATTERN))).toEqual({ ok: true });
    expect(await b.submitAttempt([])).toEqual({ ok: true });

    const view = host.getSnapshot();
    expect(view.boss.hp).toBe(950);
    expect(view.players.map((player) => player.score)).toEqual([100, 0]);
    expect(view.roundId).not.toBeNull();
  });

  it("音声スタブが未対応なら開始できず、AUDIO_UNAVAILABLE", async () => {
    const engine = engineWith(false);
    const host = createGameClient({
      role: "host",
      transport: createInMemoryTransport(engine, "host"),
    });
    const a = createGameClient({
      role: "participant",
      transport: createInMemoryTransport(engine, "a"),
    });

    await host.actions.createRoom();
    await a.actions.joinRoom("ROOM1");
    await a.actions.ready();

    expect(await host.actions.enableHostAudio()).toEqual({
      error: "AUDIO_UNAVAILABLE",
      ok: false,
    });
    expect(await host.actions.startBattle()).toEqual({
      error: "AUDIO_UNAVAILABLE",
      ok: false,
    });
    expect(host.getSnapshot().phase).toBe("lobby");
  });
});
