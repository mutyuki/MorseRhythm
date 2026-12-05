import { describe, expect, it } from "vitest";

import { createSeededRandom } from "../../../tests/support/seeded-random.js";
import {
  getContentPool,
  selectFromPool,
  selectQuestions,
  WORDS_V1_POOL,
} from "./content-pool.js";

function idsOf(words: readonly { readonly id: string }[]): string[] {
  return words.map((word) => word.id);
}

function randomFor(seed: string) {
  const result = createSeededRandom(seed);
  if (!result.ok) {
    throw new Error("seed が必要です");
  }
  return result.random;
}

describe("seed付き出題選択", () => {
  it("同じseedで count=20 を2回選ぶと同じ並び・重複なし", () => {
    const first = selectQuestions("words.v1", 20, randomFor("seed-a"));
    const second = selectQuestions("words.v1", 20, randomFor("seed-a"));

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(first.words).toHaveLength(20);
      expect(new Set(idsOf(first.words)).size).toBe(20);
      expect(idsOf(first.words)).toEqual(idsOf(second.words));
    }
  });

  it("seedを変えると並びが変わる", () => {
    const first = selectQuestions("words.v1", 20, randomFor("seed-a"));
    const second = selectQuestions("words.v1", 20, randomFor("seed-b"));

    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(idsOf(first.words)).not.toEqual(idsOf(second.words));
    }
  });

  it("難易度で絞らず初級と中級が混在する", () => {
    const result = selectQuestions("words.v1", 20, randomFor("mixed-seed"));

    expect(result.ok).toBe(true);
    if (result.ok) {
      const difficulties = new Set(result.words.map((word) => word.difficulty));
      expect([...difficulties].sort()).toEqual(["easy", "normal"]);
    }
  });

  it("count=200 で全語を1回ずつ返す", () => {
    const result = selectQuestions("words.v1", 200, randomFor("all-words"));

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.words).toHaveLength(200);
      expect(new Set(idsOf(result.words)).size).toBe(200);
    }
  });

  it("count=0 / 201 / プール0件は CONFIG_INCOMPLETE で必要数と利用可能数を返す", () => {
    const zero = selectQuestions("words.v1", 0, randomFor("seed-a"));
    const over = selectQuestions("words.v1", 201, randomFor("seed-a"));
    const empty = selectFromPool(
      { contentVersion: "words.v1", words: [] },
      5,
      randomFor("seed-a")
    );

    expect(zero).toEqual({
      errors: [{ available: 200, code: "CONFIG_INCOMPLETE", required: 0 }],
      ok: false,
    });
    expect(over).toEqual({
      errors: [{ available: 200, code: "CONFIG_INCOMPLETE", required: 201 }],
      ok: false,
    });
    expect(empty).toEqual({
      errors: [{ available: 0, code: "CONFIG_INCOMPLETE", required: 5 }],
      ok: false,
    });
  });

  it("未知の contentPoolId はプール無しとして拒否する", () => {
    expect(getContentPool("words.v999")).toBeNull();
    expect(selectQuestions("words.v999", 1, randomFor("seed-a"))).toEqual({
      errors: [{ available: 0, code: "CONFIG_INCOMPLETE", required: 1 }],
      ok: false,
    });
  });

  it("選択しても元のプールを変更しない", () => {
    const before = idsOf(WORDS_V1_POOL.words);
    selectQuestions("words.v1", 20, randomFor("seed-a"));
    expect(idsOf(WORDS_V1_POOL.words)).toEqual(before);
  });
});
