import { describe, expect, it } from "vitest";
import {
  ENEMY_RETURN_BEATS,
  exampleEnemyX,
  LASER_BEATS,
  returningEnemyX,
} from "./enemy-motion.js";
import { unitOffset } from "./metrics.js";

describe("敵本体とモールス軌跡の往復", () => {
  it("お手本中の敵中心と軌跡の先端が一致し、休符後に右端へ到着する", () => {
    for (const elapsed of [0, 1, 3, 10, 20, 31]) {
      expect(exampleEnemyX(elapsed, 31, 32)).toBe(unitOffset(31, elapsed));
    }
    expect(exampleEnemyX(32, 31, 32)).toBe(1010);
    expect(exampleEnemyX(60, 31, 32)).toBe(1010);
  });
  it("問の終了後はテンポに合わせた3拍で右から左へ戻り、レーザーも2.5拍で収束する", () => {
    expect(ENEMY_RETURN_BEATS).toBe(3);
    expect(LASER_BEATS).toBe(2.5);
    for (const bpm of [60, 120, 180]) {
      const beatMs = 60_000 / bpm;
      expect(returningEnemyX(0, beatMs)).toBe(1010);
      expect(returningEnemyX(1.5 * beatMs, beatMs)).toBe(620);
      expect(returningEnemyX(3 * beatMs, beatMs)).toBe(230);
    }
    for (const patternUnits of [9, 31, 47]) {
      const frameUnits = patternUnits <= 31 ? 32 : 48;
      for (let at = 0; at <= frameUnits; at += 0.25) {
        const x = exampleEnemyX(at, patternUnits, frameUnits);
        expect(x - 230).toBeGreaterThanOrEqual(0);
        expect(x + 230).toBeLessThanOrEqual(1280);
      }
    }
    expect(returningEnemyX(10_000, 500)).toBe(230);
  });
});
