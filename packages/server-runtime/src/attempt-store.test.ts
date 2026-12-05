import { asPlayerId } from "@morse/domain";
import { describe, expect, it } from "vitest";

import { createAttemptStore } from "./attempt-store.ts";
import { createCollectWindow, finalizeWindowScores } from "./collect-window.ts";
import { createRoomActor } from "./room-actor.ts";

const player = asPlayerId("p1");
const options = {
  battleId: "battle:r1",
  deadlineMs: 1500,
  epoch: 1,
  roundId: "round-1",
};
const base = {
  battleId: "battle:r1",
  epoch: 1,
  fingerprint: "inputs:1",
  receivedAtMs: 1000,
  roundId: "round-1",
};

describe("提出ACKと重複排除", () => {
  it("同じ提出を3回送ってもACKは同内容で、採用は1回だけ", () => {
    const actor = createRoomActor({ hp: 1000 });
    actor.connectPlayer(player);
    actor.beginRound();
    const store = createAttemptStore(options);
    const acks = [1, 2, 3].map((revision) =>
      store.acknowledge({ ...base, attemptId: "a1", revision })
    );

    for (const result of acks) {
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.ack.attemptId).toBe("a1");
      }
    }
    expect(acks[0]?.ok && acks[0].ack.receivedRevision).toBe(1);
    expect(acks[1]?.ok && acks[1].ack.status).toBe("duplicate");
    expect(store.acceptedCount()).toBe(1);

    store.setScore("a1", 100);
    const score = store.scoreOf("a1") ?? 0;
    actor.submit(player, score);
    expect(actor.resolveRound()?.damage).toBe(100);
  });

  it("確定後の再送はSTALE_ATTEMPTで、HPを変えない", () => {
    const store = createAttemptStore(options);
    expect(
      store.acknowledge({ ...base, attemptId: "a1", revision: 1 }).ok
    ).toBe(true);
    store.resolve();
    expect(
      store.acknowledge({ ...base, attemptId: "a1", revision: 2 })
    ).toEqual({
      error: "STALE_ATTEMPT",
      ok: false,
    });
    expect(store.acceptedCount()).toBe(1);
  });

  it("確定前の内容変更はATTEMPT_CONFLICTで拒否し、元の内容を残す", () => {
    const store = createAttemptStore(options);
    store.acknowledge({ ...base, attemptId: "a1", revision: 1 });
    expect(
      store.acknowledge({
        ...base,
        attemptId: "a1",
        fingerprint: "inputs:2",
        revision: 2,
      })
    ).toEqual({ error: "ATTEMPT_CONFLICT", ok: false });
    expect(
      store.acknowledge({ ...base, attemptId: "a1", revision: 3 }).ok
    ).toBe(true);
  });

  it("期限ちょうどは採用、期限+1msはLATE_ATTEMPT", () => {
    const store = createAttemptStore(options);
    expect(
      store.acknowledge({
        ...base,
        attemptId: "a1",
        receivedAtMs: 1500,
        revision: 1,
      }).ok
    ).toBe(true);
    expect(
      store.acknowledge({
        ...base,
        attemptId: "a2",
        receivedAtMs: 1501,
        revision: 2,
      })
    ).toEqual({ error: "LATE_ATTEMPT", ok: false });
  });

  it("旧epochはINVALID_EPOCH、旧battle/roundはSTALE_ATTEMPT", () => {
    const store = createAttemptStore(options);
    expect(
      store.acknowledge({ ...base, attemptId: "a1", epoch: 0, revision: 1 })
    ).toEqual({ error: "INVALID_EPOCH", ok: false });
    expect(
      store.acknowledge({
        ...base,
        attemptId: "a2",
        roundId: "round-0",
        revision: 1,
      })
    ).toEqual({ error: "STALE_ATTEMPT", ok: false });
    expect(
      store.acknowledge({
        ...base,
        attemptId: "a3",
        battleId: "battle:old",
        revision: 1,
      })
    ).toEqual({ error: "STALE_ATTEMPT", ok: false });
  });
});

describe("収集期限と未着0点", () => {
  it("入力終了と通信回収猶予を別値で持ち、期限を計算する", () => {
    const window = createCollectWindow({ graceMs: 500, inputEndsAtMs: 1000 });
    expect(window.deadlineMs()).toBe(1500);
    expect(window.isWithin(1500)).toBe(true);
    expect(window.isLate(1501)).toBe(true);
  });

  it("接続中の未提出は0点で分母に残し、切断・除外は分母から外す", () => {
    const scores = finalizeWindowScores([
      { playerId: "a", score: 100, state: "submitted" },
      { playerId: "b", score: null, state: "pending" },
      { playerId: "c", score: 100, state: "disconnected" },
      { playerId: "d", score: 100, state: "excluded" },
    ]);
    expect(scores).toEqual([
      { playerId: "a", score: 100 },
      { playerId: "b", score: 0 },
    ]);
  });
});
