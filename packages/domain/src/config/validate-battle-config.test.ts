import { describe, expect, it } from "vitest";

import { createFixtureBattleConfig } from "../../../../tests/fixtures/battle-config.ts";
import type { BattleConfigError } from "./validate-battle-config.ts";
import { validateBattleConfig } from "./validate-battle-config.ts";

const KNOWN_VERSIONS = {
  accompanimentIds: ["click.v1"],
  contentPoolIds: ["words.v1"],
};

function validate(config: unknown) {
  return validateBattleConfig(config, KNOWN_VERSIONS);
}

function errorPaths(errors: readonly BattleConfigError[]): string[] {
  return errors.map((error) => error.path);
}

describe("BattleConfig の検証", () => {
  it("明示したfixtureを検証できる", () => {
    const result = validate(createFixtureBattleConfig());
    expect(result.ok).toBe(true);
  });

  it("perfectWindowMs と closeWindowMs が同値でも有効", () => {
    const result = validate(
      createFixtureBattleConfig({ perfectWindowMs: 80, closeWindowMs: 80 })
    );
    expect(result.ok).toBe(true);
  });

  it("perfectWindowMs が closeWindowMs を超えると CONFIG_INVALID", () => {
    const result = validate(
      createFixtureBattleConfig({ perfectWindowMs: 101, closeWindowMs: 100 })
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContainEqual({
        code: "CONFIG_INVALID",
        path: "perfectWindowMs",
      });
    }
  });

  it.each([
    ["maxPlayers", 0],
    ["maxPlayers", 9],
    ["maxRounds", 0],
    ["bpm", 0],
    ["scoreMax", 0],
    ["perfectRoundsToDefeat", 0],
    ["countInBeats", -1],
    ["minimumFrameUnits", 0],
    ["barUnits", 0],
  ])("%s = %s を範囲外として拒否する", (field, value) => {
    const result = validate(
      createFixtureBattleConfig({ [field]: value } as never)
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(errorPaths(result.errors)).toContain(field);
      expect(
        result.errors.every((error) => error.code === "CONFIG_INVALID")
      ).toBe(true);
    }
  });

  it("非有限数を拒否する", () => {
    const result = validate(createFixtureBattleConfig({ bpm: Number.NaN }));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContainEqual({
        code: "CONFIG_INVALID",
        path: "bpm",
      });
    }
  });

  it("欠損フィールドを CONFIG_INCOMPLETE で返す", () => {
    const config = createFixtureBattleConfig();
    const { maxRounds: _maxRounds, ...missing } = config;

    const result = validate(missing);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContainEqual({
        code: "CONFIG_INCOMPLETE",
        path: "maxRounds",
      });
    }
  });

  it("未知の contentPoolId / accompanimentId を CONFIG_INCOMPLETE で返す", () => {
    const pool = validate(
      createFixtureBattleConfig({ contentPoolId: "words.v999" })
    );
    const accompaniment = validate(
      createFixtureBattleConfig({ accompanimentId: "click.v999" })
    );

    expect(pool.ok).toBe(false);
    if (!pool.ok) {
      expect(pool.errors).toContainEqual({
        code: "CONFIG_INCOMPLETE",
        path: "contentPoolId",
      });
    }

    expect(accompaniment.ok).toBe(false);
    if (!accompaniment.ok) {
      expect(accompaniment.errors).toContainEqual({
        code: "CONFIG_INCOMPLETE",
        path: "accompanimentId",
      });
    }
  });

  it("未知キーを CONFIG_INVALID で拒否する", () => {
    const result = validate({
      ...createFixtureBattleConfig(),
      unknownSetting: 1,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContainEqual({
        code: "CONFIG_INVALID",
        path: "unknownSetting",
      });
    }
  });

  it("エラーはコードとフィールドパスだけを持ち、値を埋め込まない", () => {
    const result = validate(createFixtureBattleConfig({ maxPlayers: 0 }));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      for (const error of result.errors) {
        expect(Object.keys(error).sort()).toEqual(["code", "path"]);
      }
    }
  });

  it("maxPlayers は8と1が有効、9はフィールドパス付きで無効", () => {
    for (const maxPlayers of [8, 1]) {
      const result = validate(createFixtureBattleConfig({ maxPlayers }));
      expect(result.ok).toBe(true);
    }
    const invalid = validate(createFixtureBattleConfig({ maxPlayers: 9 }));
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.errors).toContainEqual({
        code: "CONFIG_INVALID",
        path: "maxPlayers",
      });
    }
  });

  it("maxRounds = 3 のfixtureはそのまま検証できる", () => {
    const result = validate(createFixtureBattleConfig({ maxRounds: 3 }));

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.maxRounds).toBe(3);
      expect(result.config.contentSeed).toBe("fixture-seed");
    }
  });
});
