import { asRoomId, createPattern } from "@morse/domain";
import { describe, expect, it } from "vitest";

import { createRoomEngine } from "./room-engine.ts";

function setup() {
  const pattern = createPattern("ねこ", {
    barUnits: 16,
    bpm: 120,
    minimumFrameUnits: 32,
  });
  if (!pattern.ok) {
    throw new Error("pattern");
  }
  return createRoomEngine({
    audio: { isReady: () => true },
    bpm: 120,
    epoch: 1,
    maxHp: 1000,
    maxPlayers: 10,
    maxRounds: 3,
    questions: [
      {
        frameUnits: pattern.pattern.frameUnits,
        pattern: pattern.pattern,
        patternId: "w1",
        questionId: "w1",
        units: pattern.pattern.units,
      },
    ],
    roomCode: "ROOM01",
    roomId: asRoomId("room-1"),
    scoreMax: 100,
    scoring: {
      id: "score",
      score: () => ({ ok: false, error: "CONFIG_INVALID" }),
    } as never,
    windows: { closeWindowMs: 100, perfectWindowMs: 50 },
  });
}

describe("PlayerView.displayName", () => {
  it("同名の2人を別playerIdで受理し、両方の名前を保持する", () => {
    const engine = setup();
    const host = engine.connect("host");
    const snapshots: Record<string, unknown>[] = [];
    host.subscribe((message) => {
      if (message.type === "snapshot") {
        snapshots.push(message.snapshot as Record<string, unknown>);
      }
    });
    host.send({ requestId: 1, type: "create_room" });

    const a = engine.connect("a");
    a.send({
      displayName: "あおい",
      requestId: 2,
      roomCode: "ROOM01",
      type: "join_room",
    });
    const b = engine.connect("b");
    b.send({
      displayName: "あおい",
      requestId: 3,
      roomCode: "ROOM01",
      type: "join_room",
    });

    const latest = snapshots.at(-1) as {
      players: { displayName: string; playerId: string }[];
    };
    expect(latest.players).toHaveLength(2);
    expect(latest.players.map((player) => player.displayName)).toEqual([
      "あおい",
      "あおい",
    ]);
    expect(new Set(latest.players.map((player) => player.playerId)).size).toBe(
      2
    );
  });
});
