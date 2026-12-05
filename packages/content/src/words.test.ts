import { createPattern } from "@morse/domain";
import { describe, expect, it } from "vitest";
import wordsSnapshot from "../../../tests/fixtures/words.v1.snapshot.json";
import { validateWordsContent } from "./validate-content.js";
import { morseOf, WORDS_V1_FILE, WORDS_V1_PATTERN_TIMING } from "./words.js";

describe("words.v1 の読み込み", () => {
  it("200件・初級120/中級80・ID連番で読み込める", () => {
    const result = validateWordsContent(WORDS_V1_FILE);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const { pool } = result;
    expect(pool.contentVersion).toBe("words.v1");
    expect(pool.words).toHaveLength(wordsSnapshot.counts.total);
    expect(pool.words.map((word) => word.id)).toEqual(
      Array.from(
        { length: 200 },
        (_, index) => `w${String(index + 1).padStart(3, "0")}`
      )
    );
    expect(
      pool.words.filter((word) => word.difficulty === "easy")
    ).toHaveLength(wordsSnapshot.counts.easy);
    expect(
      pool.words.filter((word) => word.difficulty === "normal")
    ).toHaveLength(wordsSnapshot.counts.normal);
  });

  it("ID・表示語・読みがそれぞれ一意", () => {
    const result = validateWordsContent(WORDS_V1_FILE);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { words } = result.pool;
    expect(new Set(words.map((word) => word.id)).size).toBe(200);
    expect(new Set(words.map((word) => word.text)).size).toBe(200);
    expect(new Set(words.map((word) => word.reading)).size).toBe(200);
  });

  it("全200語の導出値が再計算と一致し、枠が32か48・unitsが9〜47", () => {
    const result = validateWordsContent(WORDS_V1_FILE);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    for (const word of result.pool.words) {
      const pattern = createPattern(word.reading, WORDS_V1_PATTERN_TIMING);
      expect(pattern.ok).toBe(true);
      if (!pattern.ok) {
        continue;
      }
      expect(word.units).toBe(pattern.pattern.units);
      expect(word.notes).toBe(pattern.pattern.notes.length);
      expect(word.frameUnits).toBe(pattern.pattern.frameUnits);
      expect(word.morse).toBe(morseOf(pattern.pattern));
      expect([32, 48]).toContain(word.frameUnits);
      expect(word.units).toBeGreaterThanOrEqual(wordsSnapshot.unitsRange.min);
      expect(word.units).toBeLessThanOrEqual(wordsSnapshot.unitsRange.max);
    }
  });

  it("枠区分が固定fixture（120/80、32/48）と一致する", () => {
    const result = validateWordsContent(WORDS_V1_FILE);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const frames = result.pool.words.reduce<Record<string, number>>(
      (counts, word) => {
        const key = String(word.frameUnits);
        counts[key] = (counts[key] ?? 0) + 1;
        return counts;
      },
      {}
    );
    expect(frames["32"]).toBe(wordsSnapshot.frames["32"]);
    expect(frames["48"]).toBe(wordsSnapshot.frames["48"]);
    expect(result.pool.words.at(0)?.id).toBe(wordsSnapshot.firstId);
    expect(result.pool.words.at(-1)?.id).toBe(wordsSnapshot.lastId);
    expect(wordsSnapshot.idsAllSequential).toBe(true);
  });
});
