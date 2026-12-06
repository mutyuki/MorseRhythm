import { asPlayerId } from "@morse/domain";
import { describe, expect, it } from "vitest";

import { createRoomActor } from "./room-actor.ts";

const a = asPlayerId("a");
const b = asPlayerId("b");
const c = asPlayerId("c");

function setup() {
  let now = 0;
  const actor = createRoomActor({ hp: 1000, now: () => now });
  return {
    actor,
    tick: (value: number) => {
      now = value;
    },
  };
}

describe("部屋の単一処理列", () => {
  it("確定前の切断者は得点ごと分母から外れ、残り2人で続行する", () => {
    const { actor } = setup();
    actor.connectPlayer(a);
    actor.connectPlayer(b);
    actor.connectPlayer(c);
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
  });

  it("確定後の切断ではHPが変わらない", () => {
    const { actor } = setup();
    actor.connectPlayer(a);
    actor.connectPlayer(b);
    actor.connectPlayer(c);
    actor.beginRound();
    actor.submit(a, 100);
    actor.submit(b, 60);
    actor.submit(c, 40);
    const result = actor.resolveRound();
    expect(result?.damage).toBe(200 / 3);
    const hp = actor.hp();
    actor.disconnectPlayer(c);
    expect(actor.hp()).toBe(hp);
  });

  it("ホスト切断が確定前ならダメージ0、終了要求は1件だけ", () => {
    const { actor } = setup();
    actor.connectPlayer(a);
    actor.beginRound();
    actor.submit(a, 100);
    actor.disconnectHost();
    actor.disconnectHost();

    expect(actor.resolveRound()?.damage).toBe(0);
    expect(actor.hp()).toBe(1000);
    expect(actor.finishRequests()).toEqual([{ reason: "host_disconnected" }]);
  });

  it("提出と切断が同時でも到着順で二重計上しない", () => {
    const first = setup();
    first.actor.connectPlayer(a);
    first.actor.connectPlayer(b);
    first.actor.beginRound();
    first.actor.submit(a, 100);
    first.actor.disconnectPlayer(b);
    expect(first.actor.resolveRound()?.damage).toBe(100);

    const second = setup();
    second.actor.connectPlayer(a);
    second.actor.connectPlayer(b);
    second.actor.beginRound();
    second.actor.disconnectPlayer(b);
    second.actor.submit(a, 100);
    expect(second.actor.resolveRound()?.damage).toBe(100);
  });

  it("1人だけ残ればその得点がダメージ、全員切断は0で終了要求", () => {
    const one = setup();
    one.actor.connectPlayer(a);
    one.actor.connectPlayer(b);
    one.actor.beginRound();
    one.actor.submit(a, 70);
    one.actor.disconnectPlayer(b);
    expect(one.actor.resolveRound()?.damage).toBe(70);

    const none = setup();
    none.actor.connectPlayer(a);
    none.actor.beginRound();
    none.actor.submit(a, 100);
    none.actor.disconnectPlayer(a);
    expect(none.actor.resolveRound()?.damage).toBe(0);
    expect(none.actor.finishRequests()).toEqual([
      { reason: "all_players_disconnected" },
    ]);
  });

  it("心拍停止の検出時刻と理由を診断に残し、分母から外す", () => {
    const { actor, tick } = setup();
    actor.connectPlayer(a);
    actor.connectPlayer(b);
    actor.beginRound();
    actor.submit(a, 100);
    actor.submit(b, 100);
    tick(5000);
    actor.disconnectPlayer(b);

    const result = actor.resolveRound();
    expect(result?.damage).toBe(100);
    expect(result?.includedPlayerIds).toEqual([a]);
    expect(actor.diagnostics()).toEqual([
      { detectedAtMs: 5000, playerId: b, reason: "participant_disconnected" },
    ]);
  });

  it("diagnostics は最大200件のリングバッファに上限し、最新200件を残す", () => {
    const { actor, tick } = setup();
    for (let i = 1; i <= 250; i += 1) {
      const id = asPlayerId(`p-${i}`);
      actor.connectPlayer(id);
      tick(i);
      actor.disconnectPlayer(id);
    }
    const records = actor.diagnostics();
    expect(records).toHaveLength(200);
    expect(records[0]?.detectedAtMs).toBe(51);
    expect(records.at(-1)?.detectedAtMs).toBe(250);
  });

  it("beginRound は未確定ラウンドに残った excluded をクリアする", () => {
    const { actor } = setup();
    actor.connectPlayer(a);
    actor.connectPlayer(b);
    actor.beginRound();
    actor.disconnectPlayer(b);

    // 確定せずに次ラウンドへ移った場合、前ラウンドの excluded は持ち越さない
    actor.beginRound();
    actor.submit(a, 80);
    const result = actor.resolveRound();
    expect(result?.excludedPlayerIds).toEqual([]);
    expect(result?.includedPlayerIds).toEqual([a]);
  });
});
