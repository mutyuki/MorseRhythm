import { describe, expect, it } from "vitest";

import { createFixtureBattleConfig } from "../../../tests/fixtures/battle-config.ts";
import {
  createProductBattleConfigSnapshot,
  DEFAULT_BATTLE_CONFIG,
  deriveMaxHp,
  validateProductBattleConfig,
} from "./battle-config.ts";

const createBattleConfigSnapshot = createProductBattleConfigSnapshot;

describe("製品の既定設定", () => {
  it("検証エラー0件で、敵HPは1000になる", () => {
    const result = validateProductBattleConfig(DEFAULT_BATTLE_CONFIG);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(deriveMaxHp(result.config)).toBe(1000);
      expect(result.config.maxPlayers).toBe(10);
      expect(result.config.maxRounds).toBe(20);
      expect(result.config.contentPoolId).toBe("words.v1");
      expect(result.config.accompanimentId).toBe("click.v1");
    }
  });

  it("perfectRoundsToDefeat だけで敵HPが決まり、問題上限は変わらない", () => {
    const result = validateProductBattleConfig({
      ...DEFAULT_BATTLE_CONFIG,
      perfectRoundsToDefeat: 5,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(deriveMaxHp(result.config)).toBe(500);
      expect(result.config.maxRounds).toBe(20);
    }
  });
});

describe("BattleConfigSnapshot", () => {
  it("同じ設定とseedから同じhash・seedのスナップショットを作る", () => {
    const config = {
      ...createFixtureBattleConfig(),
      contentSeed: "seed-1",
    };

    const first = createBattleConfigSnapshot(config);
    const second = createBattleConfigSnapshot(config);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(first.snapshot.contentSeed).toBe("seed-1");
      expect(first.snapshot.hash).toBe(second.snapshot.hash);
      expect(first.snapshot.version).toBe(1);
      expect(first.snapshot.values.contentPoolId).toBe("words.v1");
      expect(first.snapshot.values.accompanimentId).toBe("click.v1");
    }
  });

  it("contentSeed が無いままスナップショット化すると CONFIG_INCOMPLETE", () => {
    const result = createBattleConfigSnapshot(
      createFixtureBattleConfig({ contentSeed: null })
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContainEqual({
        code: "CONFIG_INCOMPLETE",
        path: "contentSeed",
      });
    }
  });

  it("スナップショットは深く凍結され、配列も書き換えられない", () => {
    const result = createBattleConfigSnapshot(
      createFixtureBattleConfig({ contentSeed: "seed-2" })
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const { snapshot } = result;
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.values)).toBe(true);
    expect(Object.isFrozen(snapshot.policyIds)).toBe(true);
    expect(() => {
      (snapshot.values as { maxRounds: number }).maxRounds = 99;
    }).toThrow();
    expect(() => {
      (snapshot.policyIds as string[]).push("extra");
    }).toThrow();
  });

  it("policy一覧は4つのIDを含み、seedと設定値を保持する", () => {
    const config = createFixtureBattleConfig({ contentSeed: "seed-3" });
    const result = createBattleConfigSnapshot(config);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.snapshot.policyIds).toHaveLength(4);
      expect(result.snapshot.values).toMatchObject({
        maxRounds: 3,
        scoreMax: 50,
      });
      expect(result.snapshot.contentSeed).toBe("seed-3");
    }
  });

  it("maxRounds = 3 のfixtureでもスナップショットを作れる", () => {
    const result = createBattleConfigSnapshot(
      createFixtureBattleConfig({ maxRounds: 3, contentSeed: "seed-4" })
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.snapshot.values.maxRounds).toBe(3);
    }
  });
});
