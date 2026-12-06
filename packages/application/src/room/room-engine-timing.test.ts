import { asRoomId, asServerMonoMs, createPattern } from "@morse/domain";
import { describe, expect, it } from "vitest";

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
