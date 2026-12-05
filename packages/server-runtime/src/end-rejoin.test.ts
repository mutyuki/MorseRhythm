import { describe, expect, it } from "vitest";

import { decideAllDisconnected } from "./all-disconnected.ts";
import {
  createBattleEndGuard,
  decideHostDisconnected,
} from "./host-disconnected.ts";
import { createJoinPolicy } from "./join-policy.ts";

describe("全員切断とホスト切断の終了", () => {
  it("接続0人で一度だけ all_players_disconnected になる", () => {
    expect(
      decideAllDisconnected({ connectedPlayerIds: [], ended: false })
    ).toEqual({ reason: "all_players_disconnected", shouldEnd: true });
    expect(
      decideAllDisconnected({ connectedPlayerIds: ["a"], ended: false })
        .shouldEnd
    ).toBe(false);

    const guard = createBattleEndGuard();
    expect(guard.end("all_players_disconnected")).toBe(
      "all_players_disconnected"
    );
    expect(guard.end("all_players_disconnected")).toBeNull();
    expect(guard.endedReason()).toBe("all_players_disconnected");
  });

  it("ホスト切断は参加者が残っていても一度だけ終了する", () => {
    expect(
      decideHostDisconnected({ ended: false, hostConnected: false })
    ).toEqual({ reason: "host_disconnected", shouldEnd: true });
    expect(
      decideHostDisconnected({ ended: false, hostConnected: true }).shouldEnd
    ).toBe(false);

    const guard = createBattleEndGuard();
    expect(guard.end("host_disconnected")).toBe("host_disconnected");
    expect(guard.end("all_players_disconnected")).toBeNull();
  });
});

describe("復帰と新規途中参加", () => {
  const existing = [
    { eligibleFromRound: null, pendingNextRound: false, playerId: "p1" },
    { eligibleFromRound: null, pendingNextRound: false, playerId: "p2" },
  ];

  it("当問中の復帰は既存IDを再認証し、次問から対象にする", () => {
    const result = createJoinPolicy().join({
      currentRoundIndex: 3,
      ended: false,
      playerId: "p1",
      players: existing,
    });
    expect(result.kind).toBe("rejoined");
    if (result.kind !== "error") {
      expect(result.player.playerId).toBe("p1");
      expect(result.player.pendingNextRound).toBe(true);
      expect(result.player.eligibleFromRound).toBe(4);
      expect(result.players).toHaveLength(2);
    }
  });

  it("新規は新IDを発行し、次問から参加、10人まで", () => {
    const result = createJoinPolicy().join({
      currentRoundIndex: 0,
      ended: false,
      players: existing,
    });
    expect(result.kind).toBe("joined");
    if (result.kind !== "error") {
      expect(result.player.playerId).toBe("player-3");
      expect(result.player.eligibleFromRound).toBe(1);
    }

    const full = Array.from({ length: 10 }, (_, index) => ({
      eligibleFromRound: null,
      pendingNextRound: false,
      playerId: `p${index + 1}`,
    }));
    expect(
      createJoinPolicy().join({
        currentRoundIndex: 0,
        ended: false,
        players: full,
      })
    ).toEqual({ error: "ROOM_FULL", kind: "error" });

    const rejoinFull = createJoinPolicy().join({
      currentRoundIndex: 0,
      ended: false,
      playerId: "p1",
      players: full,
    });
    expect(rejoinFull.kind).toBe("rejoined");
    if (rejoinFull.kind !== "error") {
      expect(rejoinFull.players).toHaveLength(10);
    }
  });

  it("終了済み戦闘への復帰・新規参加はBATTLE_ENDEDで再開しない", () => {
    expect(
      createJoinPolicy().join({
        currentRoundIndex: 5,
        ended: true,
        playerId: "p1",
        players: existing,
      })
    ).toEqual({ error: "BATTLE_ENDED", kind: "error" });
    expect(
      createJoinPolicy().join({
        currentRoundIndex: 5,
        ended: true,
        players: existing,
      })
    ).toEqual({ error: "BATTLE_ENDED", kind: "error" });
  });
});
