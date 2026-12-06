import { describe, expect, it } from "vitest";

import { createSeededRandom } from "../../../tests/support/seeded-random.ts";
import { WORDS_V1_POOL } from "./content-pool.ts";
import {
  classifyProgressiveTier,
  hasDakutenOrSmallKana,
  selectProgressiveFromPool,
  selectProgressiveQuestions,
} from "./progressive-selection.ts";
import type { WordPool } from "./validate-content.ts";
import type { WordsFileWord } from "./words.ts";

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

function averageNotes(words: readonly WordsFileWord[]): number {
  const total = words.reduce((sum, word) => sum + word.notes, 0);
  return total / words.length;
}

function makeWord(
  overrides: Partial<WordsFileWord> & { readonly id: string }
): WordsFileWord {
  return {
    difficulty: "easy",
    frameUnits: 32,
    morse: "-...",
    notes: 4,
    reading: "は",
    text: "葉",
    units: 9,
    ...overrides,
  };
}

describe("進行難易度カーブ出題選択（selectProgressiveQuestions）", () => {
  it("同じseedで再現性があり、seedを変えると並びが変わる", () => {
    const first = selectProgressiveQuestions(
      "words.v1",
      12,
      randomFor("curve-seed-a")
    );
    const second = selectProgressiveQuestions(
      "words.v1",
      12,
      randomFor("curve-seed-a")
    );
    const other = selectProgressiveQuestions(
      "words.v1",
      12,
      randomFor("curve-seed-b")
    );

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(other.ok).toBe(true);
    if (first.ok && second.ok && other.ok) {
      expect(idsOf(first.words)).toEqual(idsOf(second.words));
      expect(idsOf(first.words)).not.toEqual(idsOf(other.words));
    }
  });

  it("count=12 と count=20 で重複なく指定件数を返す", () => {
    for (const count of [12, 20]) {
      const result = selectProgressiveQuestions(
        "words.v1",
        count,
        randomFor(`dup-check-${count}`)
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.words).toHaveLength(count);
        expect(new Set(idsOf(result.words)).size).toBe(count);
      }
    }
  });

  it("Rounds 1–2 は必ず easy・7音以下・濁音/半濁音/小書き無し・末尾余裕4単位以上になる", () => {
    const seeds = [
      "warmup-1",
      "warmup-2",
      "warmup-3",
      "warmup-4",
      "warmup-5",
      "warmup-6",
      "warmup-7",
      "warmup-8",
    ];

    for (const seed of seeds) {
      const result = selectProgressiveQuestions(
        "words.v1",
        12,
        randomFor(seed)
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        const warmupRounds = result.words.slice(0, 2);
        expect(warmupRounds).toHaveLength(2);
        for (const word of warmupRounds) {
          expect(word.difficulty).toBe("easy");
          expect(word.notes).toBeLessThanOrEqual(7);
          expect(hasDakutenOrSmallKana(word.reading)).toBe(false);
          expect(word.frameUnits - word.units).toBeGreaterThanOrEqual(4);
          expect(classifyProgressiveTier(word)).toBe(1);
        }
      }
    }
  });

  it("清音は Tier 1 に含まれ、濁音・半濁音・小書き仮名は Tier 1 から除外される", () => {
    expect(hasDakutenOrSmallKana("ち")).toBe(false);
    expect(hasDakutenOrSmallKana("て")).toBe(false);
    expect(hasDakutenOrSmallKana("へや")).toBe(false);

    for (const reading of ["が", "ぱ", "っ", "ゃ", "ゅ", "ょ", "ぁ", "ゔ"]) {
      expect(hasDakutenOrSmallKana(reading)).toBe(true);
      const word = makeWord({ id: `w-${reading}`, reading });
      expect(classifyProgressiveTier(word)).toBe(2);
    }
  });

  it("序盤（Rounds 1–2）から終盤（Rounds 9–12）に向けて平均打鍵数が増加する", () => {
    const result = selectProgressiveQuestions(
      "words.v1",
      12,
      randomFor("ramp-seed")
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      const earlyAvg = averageNotes(result.words.slice(0, 2));
      const grooveAvg = averageNotes(result.words.slice(2, 5));
      const stepUpAvg = averageNotes(result.words.slice(5, 8));
      const climaxAvg = averageNotes(result.words.slice(8, 12));

      expect(earlyAvg).toBeLessThan(climaxAvg);
      expect(earlyAvg).toBeLessThanOrEqual(grooveAvg);
      expect(grooveAvg).toBeLessThanOrEqual(stepUpAvg);
      expect(stepUpAvg).toBeLessThan(climaxAvg);

      for (const word of result.words.slice(0, 2)) {
        expect(classifyProgressiveTier(word)).toBe(1);
      }
      for (const word of result.words.slice(2, 5)) {
        expect(classifyProgressiveTier(word)).toBe(2);
      }
      for (const word of result.words.slice(5, 8)) {
        expect(classifyProgressiveTier(word)).toBe(3);
      }
      for (const word of result.words.slice(8, 12)) {
        expect(classifyProgressiveTier(word)).toBe(4);
      }
    }
  });

  it("個別ティアの語数を超える場合も隣接ティアへ重複なくフォールバックする", () => {
    const smallPool: WordPool = {
      contentVersion: "words.test",
      words: [
        makeWord({
          difficulty: "easy",
          frameUnits: 32,
          id: "t1-only",
          notes: 5,
          reading: "うた",
          units: 15,
        }),
        makeWord({
          difficulty: "easy",
          frameUnits: 32,
          id: "t2-only",
          notes: 8,
          reading: "かぜ",
          units: 24,
        }),
        makeWord({
          difficulty: "normal",
          frameUnits: 48,
          id: "t3-a",
          notes: 11,
          reading: "あさひ",
          units: 35,
        }),
        makeWord({
          difficulty: "normal",
          frameUnits: 48,
          id: "t3-b",
          notes: 12,
          reading: "ゆめみ",
          units: 37,
        }),
        makeWord({
          difficulty: "normal",
          frameUnits: 48,
          id: "t4-only",
          notes: 15,
          reading: "かがやき",
          units: 43,
        }),
      ],
    };

    const result = selectProgressiveFromPool(
      smallPool,
      5,
      randomFor("spillover-small")
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.words).toHaveLength(5);
      expect(new Set(idsOf(result.words)).size).toBe(5);
      // index 0 takes the single Tier 1 word; index 1 spills cleanly to Tier 2.
      expect(result.words[0]?.id).toBe("t1-only");
      expect(result.words[1]?.id).toBe("t2-only");
      // Remaining words fill without duplication.
      expect(idsOf(result.words.slice(2)).sort()).toEqual([
        "t3-a",
        "t3-b",
        "t4-only",
      ]);
    }
  });

  it("words.v1 で Tier 4 の件数を超える count=60 や全件 count=200 でも重複なく返す", () => {
    for (const count of [60, 200]) {
      const result = selectProgressiveQuestions(
        "words.v1",
        count,
        randomFor(`spillover-v1-${count}`)
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.words).toHaveLength(count);
        expect(new Set(idsOf(result.words)).size).toBe(count);
      }
    }
  });

  it("不正な count や未知の poolId を CONFIG_INCOMPLETE で拒否し、元プールを変更しない", () => {
    const before = idsOf(WORDS_V1_POOL.words);

    expect(
      selectProgressiveQuestions("words.v1", 0, randomFor("err-seed"))
    ).toEqual({
      errors: [{ available: 200, code: "CONFIG_INCOMPLETE", required: 0 }],
      ok: false,
    });
    expect(
      selectProgressiveQuestions("words.v1", 201, randomFor("err-seed"))
    ).toEqual({
      errors: [{ available: 200, code: "CONFIG_INCOMPLETE", required: 201 }],
      ok: false,
    });
    expect(
      selectProgressiveQuestions("words.v1", 1.5, randomFor("err-seed"))
    ).toEqual({
      errors: [{ available: 200, code: "CONFIG_INCOMPLETE", required: 1.5 }],
      ok: false,
    });
    expect(
      selectProgressiveQuestions("words.v999", 5, randomFor("err-seed"))
    ).toEqual({
      errors: [{ available: 0, code: "CONFIG_INCOMPLETE", required: 5 }],
      ok: false,
    });
    expect(
      selectProgressiveFromPool(
        { contentVersion: "words.empty", words: [] },
        1,
        randomFor("err-seed")
      )
    ).toEqual({
      errors: [{ available: 0, code: "CONFIG_INCOMPLETE", required: 1 }],
      ok: false,
    });

    selectProgressiveQuestions("words.v1", 20, randomFor("mutate-check"));
    expect(idsOf(WORDS_V1_POOL.words)).toEqual(before);
  });
});
