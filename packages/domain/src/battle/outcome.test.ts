import { describe, expect, it } from "vitest";
import { fraction } from "./fraction.ts";
import {
  createBattleProgress,
  determineOutcome,
  resolveRound,
} from "./outcome.ts";

const CONFIG = { maxHp: 100, maxRounds: 3, scoreMax: 100 };
const perfect = Array.from({ length: 10 }, () => 100);

describe("勝敗判定", () => {
  it("HPが0なら勝利、最終問でも勝利を優先する", () => {
    expect(
      determineOutcome({
        completedRounds: 3,
        hp: { current: fraction(0, 1), max: fraction(100, 1) },
        maxRounds: 3,
      })
    ).toBe("won");
  });

  it("HPが残り、完了問題数が上限に達したら敗北", () => {
    expect(
      determineOutcome({
        completedRounds: 3,
        hp: { current: fraction(1, 1), max: fraction(100, 1) },
        maxRounds: 3,
      })
    ).toBe("lost");
  });

  it("上限未満でHPが残っていれば継続", () => {
    expect(
      determineOutcome({
        completedRounds: 2,
        hp: { current: fraction(1, 1), max: fraction(100, 1) },
        maxRounds: 3,
      })
    ).toBe("ongoing");
  });
});

describe("ラウンド解決", () => {
  it("maxRounds=3 のfixtureで3問未撃破なら敗北", () => {
    let progress = createBattleProgress(CONFIG);
    for (let round = 0; round < 3; round += 1) {
      const result = resolveRound(progress, [10]);
      expect(result.ok).toBe(true);
      if (result.ok) {
        const { progress: next } = result;
        progress = next;
      }
    }

    expect(progress.outcome).toBe("lost");
    expect(progress.completedRounds).toBe(3);
  });

  it("満点10ラウンドでHP0・勝利", () => {
    let progress = createBattleProgress({
      maxHp: 1000,
      maxRounds: 20,
      scoreMax: 100,
    });
    for (let round = 0; round < 10; round += 1) {
      const result = resolveRound(progress, perfect);
      expect(result.ok).toBe(true);
      if (result.ok) {
        const { progress: next } = result;
        progress = next;
        expect(result.damage).toEqual(fraction(100, 1));
      }
    }

    expect(progress.outcome).toBe("won");
    expect(progress.completedRounds).toBe(10);
  });

  it("20問目でHP0なら勝利（敗北より優先）", () => {
    let progress = createBattleProgress({
      maxHp: 20,
      maxRounds: 20,
      scoreMax: 100,
    });
    for (let round = 1; round <= 20; round += 1) {
      const result = resolveRound(progress, [1]);
      expect(result.ok).toBe(true);
      if (result.ok) {
        const { progress: next } = result;
        progress = next;
      }
    }

    expect(progress.outcome).toBe("won");
    expect(progress.completedRounds).toBe(20);
  });

  it("0人は NO_ELIGIBLE_PLAYERS でHPも進行も変えない", () => {
    const progress = createBattleProgress(CONFIG);
    const result = resolveRound(progress, []);

    expect(result).toEqual({ error: "NO_ELIGIBLE_PLAYERS", ok: false });
    expect(progress.completedRounds).toBe(0);
    expect(progress.outcome).toBe("ongoing");
  });

  it("勝利後の追加ダメージは INVALID_PHASE で拒否する", () => {
    const progress = createBattleProgress({
      maxHp: 100,
      maxRounds: 3,
      scoreMax: 100,
    });
    const won = resolveRound(progress, [100]);
    expect(won.ok).toBe(true);
    if (!won.ok) {
      return;
    }

    const after = resolveRound(won.progress, [100]);
    expect(after).toEqual({ error: "INVALID_PHASE", ok: false });
    expect(won.progress.hp.current).toEqual(fraction(0, 1));
    expect(won.progress.outcome).toBe("won");
  });

  it("スコアが不正なら INVALID_SCORE", () => {
    const progress = createBattleProgress(CONFIG);
    expect(resolveRound(progress, [101])).toEqual({
      error: "INVALID_SCORE",
      ok: false,
    });
  });
});
