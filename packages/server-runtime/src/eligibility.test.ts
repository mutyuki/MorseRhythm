import { asPlayerId } from "@morse/domain";
import { describe, expect, it } from "vitest";

import { computeRoundStanding } from "./eligibility.ts";

const a = asPlayerId("a");
const b = asPlayerId("b");
const c = asPlayerId("c");

describe("有効参加者とダメージ", () => {
  it("切断者を分子・分母の両方から外す", () => {
    const standing = computeRoundStanding([
      { connected: true, playerId: a, score: 100 },
      { connected: true, playerId: b, score: 60 },
      { connected: false, playerId: c, score: 40 },
    ]);
    expect(standing.scores).toEqual([
      { playerId: a, score: 100 },
      { playerId: b, score: 60 },
    ]);
    expect(standing.damage).toBe(80);
    expect(standing.excludedPlayerIds).toEqual([c]);
  });

  it("未提出の接続者は0点として分母に残す", () => {
    const standing = computeRoundStanding([
      { connected: true, playerId: a, score: 100 },
      { connected: true, playerId: b, score: null },
    ]);
    expect(standing.damage).toBe(50);
  });

  it("全員切断は0除算せずダメージ0", () => {
    const standing = computeRoundStanding([
      { connected: false, playerId: a, score: 100 },
    ]);
    expect(standing.damage).toBe(0);
    expect(standing.includedPlayerIds).toEqual([]);
  });
});
