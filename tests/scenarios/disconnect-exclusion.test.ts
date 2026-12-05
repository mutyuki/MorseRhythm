import { describe, expect, it } from "vitest";
import { asPlayerId } from "../../packages/domain/src/index.ts";
import { createRoomActor } from "../../packages/server-runtime/src/index.ts";

const a = asPlayerId("player-a");
const b = asPlayerId("player-b");
const c = asPlayerId("player-c");

describe("切断除外のシナリオ", () => {
  it("100/60/40点で40点が確定前に切断すると、分母2・ダメージ80で続行する", () => {
    const actor = createRoomActor({ hp: 1000 });
    for (const player of [a, b, c]) {
      actor.connectPlayer(player);
    }
    actor.beginRound();
    actor.submit(a, 100);
    actor.submit(b, 60);
    actor.submit(c, 40);
    actor.disconnectPlayer(c);

    const result = actor.resolveRound();
    expect(result?.damage).toBe(80);
    expect(result?.hpAfter).toBe(920);
    expect(result?.includedPlayerIds).toEqual([a, b]);
    expect(result?.excludedPlayerIds).toEqual([c]);
    expect(actor.finishRequests()).toEqual([]);
  });

  it("ホスト切断の終了要求を1件に集約し、未確定ラウンドを加算しない", () => {
    let now = 1000;
    const actor = createRoomActor({ hp: 500, now: () => now });
    actor.connectPlayer(a);
    actor.beginRound();
    actor.submit(a, 100);
    actor.disconnectHost();
    now = 2000;
    actor.disconnectHost();

    expect(actor.resolveRound()?.damage).toBe(0);
    expect(actor.hp()).toBe(500);
    expect(actor.finishRequests()).toEqual([{ reason: "host_disconnected" }]);
    expect(actor.diagnostics()).toEqual([
      { detectedAtMs: 1000, playerId: null, reason: "host_disconnected" },
    ]);
  });
});
