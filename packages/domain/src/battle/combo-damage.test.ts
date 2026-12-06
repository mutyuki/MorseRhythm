import { describe, expect, it } from "vitest";

import {
  COMBO_SYNC_DAMAGE_POLICY_ID,
  calculateComboSyncRound,
  createComboSyncDamagePolicy,
} from "./combo-damage.ts";
import { fraction } from "./fraction.ts";

describe("ComboSyncDamagePolicy (combo-sync.v1)", () => {
  it("combo-sync.v1 のIDを持ち、calculateComboSyncRound と同じ結果を返す", () => {
    const policy = createComboSyncDamagePolicy();

    expect(policy.id).toBe(COMBO_SYNC_DAMAGE_POLICY_ID);
    expect(policy.id).toBe("combo-sync.v1");
    expect(policy.calculate({ prevComboStreak: 1, scores: [80, 80] })).toEqual(
      calculateComboSyncRound({ prevComboStreak: 1, scores: [80, 80] })
    );
  });

  it("ソロプレイは Solo Hero Grace (×11/10) と 55 点コンボ閾値を適用する", () => {
    const pass = calculateComboSyncRound({ prevComboStreak: 0, scores: [55] });
    expect(pass).toEqual({
      baseAverage: fraction(55, 1),
      comboMultiplier: fraction(1, 1),
      damage: fraction(121, 2),
      droppedOutliers: 0,
      multiplier: fraction(11, 10),
      nextComboStreak: 1,
      ok: true,
      soloGrace: true,
      syncBonus: false,
    });

    const second = calculateComboSyncRound({
      prevComboStreak: 1,
      scores: [55],
    });
    expect(second).toEqual({
      baseAverage: fraction(55, 1),
      comboMultiplier: fraction(11, 10),
      damage: fraction(1331, 20),
      droppedOutliers: 0,
      multiplier: fraction(121, 100),
      nextComboStreak: 2,
      ok: true,
      soloGrace: true,
      syncBonus: false,
    });

    const reset = calculateComboSyncRound({
      prevComboStreak: 3,
      scores: [54],
    });
    expect(reset).toEqual({
      baseAverage: fraction(54, 1),
      comboMultiplier: fraction(1, 1),
      damage: fraction(297, 5),
      droppedOutliers: 0,
      multiplier: fraction(11, 10),
      nextComboStreak: 0,
      ok: true,
      soloGrace: true,
      syncBonus: false,
    });
  });

  it("4人ファミリーで1人放置（<20点）を除外して平均・コンボ・シンクロを計算する", () => {
    const family = calculateComboSyncRound({
      prevComboStreak: 0,
      scores: [80, 80, 80, 0],
    });
    expect(family).toEqual({
      baseAverage: fraction(80, 1),
      comboMultiplier: fraction(1, 1),
      damage: fraction(92, 1),
      droppedOutliers: 1,
      multiplier: fraction(23, 20),
      nextComboStreak: 1,
      ok: true,
      soloGrace: false,
      syncBonus: true,
    });

    // 2人以上が>=50なら、20点未満の最小値1件のみ除外する
    const lowestDropped = calculateComboSyncRound({
      prevComboStreak: 0,
      scores: [90, 80, 15, 0],
    });
    expect(lowestDropped).toEqual({
      baseAverage: fraction(185, 3),
      comboMultiplier: fraction(1, 1),
      damage: fraction(851, 12),
      droppedOutliers: 1,
      multiplier: fraction(23, 20),
      nextComboStreak: 1,
      ok: true,
      soloGrace: false,
      syncBonus: true,
    });

    // 20点ちょうどは除外しない
    const boundary = calculateComboSyncRound({
      prevComboStreak: 0,
      scores: [80, 80, 80, 20],
    });
    expect(boundary.ok && boundary.droppedOutliers).toBe(0);

    // 50点以上が過半数未満なら放置ガードを発動しない
    const notEnoughGood = calculateComboSyncRound({
      prevComboStreak: 0,
      scores: [90, 40, 10, 0],
    });
    expect(notEnoughGood.ok && notEnoughGood.droppedOutliers).toBe(0);

    // 3人以下では放置ガードを発動しない
    const trio = calculateComboSyncRound({
      prevComboStreak: 0,
      scores: [90, 80, 0],
    });
    expect(trio.ok && trio.droppedOutliers).toBe(0);
  });

  it("7〜8人ルームでは過半数が50点以上のとき 0 点のみ最大2件除外する", () => {
    const crowd8 = calculateComboSyncRound({
      prevComboStreak: 0,
      scores: [80, 80, 80, 80, 80, 80, 0, 0],
    });
    expect(crowd8).toEqual({
      baseAverage: fraction(80, 1),
      comboMultiplier: fraction(1, 1),
      damage: fraction(92, 1),
      droppedOutliers: 2,
      multiplier: fraction(23, 20),
      nextComboStreak: 1,
      ok: true,
      soloGrace: false,
      syncBonus: true,
    });

    // 0点が3人いても除外は最大2件まで
    const crowd3Zeros = calculateComboSyncRound({
      prevComboStreak: 0,
      scores: [80, 80, 80, 80, 80, 0, 0, 0],
    });
    expect(crowd3Zeros.ok).toBe(true);
    if (crowd3Zeros.ok) {
      expect(crowd3Zeros.droppedOutliers).toBe(2);
      expect(crowd3Zeros.baseAverage).toEqual(fraction(200, 3));
    }

    // 7人では 0 点のみ対象（10点・15点は除外しない）
    const crowd7 = calculateComboSyncRound({
      prevComboStreak: 0,
      scores: [80, 80, 80, 80, 15, 10, 0],
    });
    expect(crowd7.ok).toBe(true);
    if (crowd7.ok) {
      expect(crowd7.droppedOutliers).toBe(1);
      expect(crowd7.baseAverage).toEqual(fraction(345, 6));
    }

    // 50点以上が半数未満なら除外しない
    const lowCrowd = calculateComboSyncRound({
      prevComboStreak: 0,
      scores: [80, 80, 80, 0, 0, 0, 0, 0],
    });
    expect(lowCrowd.ok && lowCrowd.droppedOutliers).toBe(0);
  });

  it("連続コンボで倍率が ×1.0 から ×1.5 まで段階的に上昇して上限で張り付く", () => {
    const expected = [
      { damage: fraction(65, 1), multiplier: fraction(1, 1), streak: 1 },
      { damage: fraction(143, 2), multiplier: fraction(11, 10), streak: 2 },
      { damage: fraction(78, 1), multiplier: fraction(6, 5), streak: 3 },
      { damage: fraction(169, 2), multiplier: fraction(13, 10), streak: 4 },
      { damage: fraction(91, 1), multiplier: fraction(7, 5), streak: 5 },
      { damage: fraction(195, 2), multiplier: fraction(3, 2), streak: 6 },
      { damage: fraction(195, 2), multiplier: fraction(3, 2), streak: 7 },
    ];

    let streak = 0;
    for (const step of expected) {
      const result = calculateComboSyncRound({
        prevComboStreak: streak,
        scores: [65, 65],
      });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.nextComboStreak).toBe(step.streak);
        expect(result.comboMultiplier).toEqual(step.multiplier);
        expect(result.multiplier).toEqual(step.multiplier);
        expect(result.damage).toEqual(step.damage);
        expect(result.syncBonus).toBe(false);
        streak = result.nextComboStreak;
      }
    }
  });

  it("平均が閾値未満のラウンドでコンボが 0 にリセットされる", () => {
    const result = calculateComboSyncRound({
      prevComboStreak: 5,
      scores: [59, 60],
    });

    expect(result).toEqual({
      baseAverage: fraction(119, 2),
      comboMultiplier: fraction(1, 1),
      damage: fraction(119, 2),
      droppedOutliers: 0,
      multiplier: fraction(1, 1),
      nextComboStreak: 0,
      ok: true,
      soloGrace: false,
      syncBonus: false,
    });
  });

  it("2人以上で半数以上が70点以上なら Co-op Sync Bonus (×23/20) がコンボ倍率と乗算される", () => {
    const halfSync = calculateComboSyncRound({
      prevComboStreak: 0,
      scores: [70, 50],
    });
    expect(halfSync).toEqual({
      baseAverage: fraction(60, 1),
      comboMultiplier: fraction(1, 1),
      damage: fraction(69, 1),
      droppedOutliers: 0,
      multiplier: fraction(23, 20),
      nextComboStreak: 1,
      ok: true,
      soloGrace: false,
      syncBonus: true,
    });

    const belowHalf = calculateComboSyncRound({
      prevComboStreak: 0,
      scores: [80, 69, 69],
    });
    expect(belowHalf.ok && belowHalf.syncBonus).toBe(false);

    const stacked = calculateComboSyncRound({
      prevComboStreak: 5,
      scores: [80, 70, 60],
    });
    expect(stacked).toEqual({
      baseAverage: fraction(70, 1),
      comboMultiplier: fraction(3, 2),
      damage: fraction(483, 4),
      droppedOutliers: 0,
      multiplier: fraction(69, 40),
      nextComboStreak: 6,
      ok: true,
      soloGrace: false,
      syncBonus: true,
    });
  });

  it("0人・不正得点・不正コンボ数を安定エラーコードで拒否する", () => {
    expect(calculateComboSyncRound({ scores: [] })).toEqual({
      error: "NO_ELIGIBLE_PLAYERS",
      ok: false,
    });
    expect(calculateComboSyncRound({ scores: [-1, 80] })).toEqual({
      error: "INVALID_SCORE",
      ok: false,
    });
    expect(calculateComboSyncRound({ scores: [80.5] })).toEqual({
      error: "INVALID_SCORE",
      ok: false,
    });
    expect(calculateComboSyncRound({ maxScore: 100, scores: [101] })).toEqual({
      error: "INVALID_SCORE",
      ok: false,
    });
    expect(
      calculateComboSyncRound({ prevComboStreak: -1, scores: [80] })
    ).toEqual({
      error: "INVALID_COMBO_STREAK",
      ok: false,
    });
    expect(
      calculateComboSyncRound({ prevComboStreak: 1.5, scores: [80] })
    ).toEqual({
      error: "INVALID_COMBO_STREAK",
      ok: false,
    });
  });
});
