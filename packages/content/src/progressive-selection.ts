import type { RandomSource, SelectionResult } from "./content-pool.ts";
import { getContentPool } from "./content-pool.ts";
import type { WordPool } from "./validate-content.ts";
import type { WordsFileWord } from "./words.ts";

/** 進行難易度ティア（1: 導入ウォームアップ 〜 4: クライマックス）。 */
export type ProgressiveTier = 1 | 2 | 3 | 4;

/**
 * NFKC→NFD 後の濁点・半濁点（結合文字・単独文字）および小書き仮名。
 * Tier 1 の導入語からはこれらを除外する。
 */
const DAKUTEN_OR_SMALL_KANA =
  /[\u3099\u309a\u309b\u309cぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ]/u;

const TIER_1_MAX_NOTES = 7;
const TIER_1_MIN_MARGIN_UNITS = 4;
const TIER_2_MAX_NOTES = 9;
const TIER_2_MIN_MARGIN_UNITS = 2;
const TIER_3_MAX_NORMAL_NOTES = 12;

/**
 * 各ティアの枯渇時に隣接ティアへフォールバックする順序（0始まり添字）。
 * 全4ティアを網羅するため、プール総数以下の count なら重複なく必ず埋まる。
 */
const TIER_FALLBACK_ORDER: readonly (readonly [
  number,
  number,
  number,
  number,
])[] = [
  [0, 1, 2, 3],
  [1, 0, 2, 3],
  [2, 3, 1, 0],
  [3, 2, 1, 0],
];

function insufficient(required: number, available: number): SelectionResult {
  return {
    errors: [{ available, code: "CONFIG_INCOMPLETE", required }],
    ok: false,
  };
}

/** 読みに濁点・半濁点・小書き仮名が含まれるかを判定する。 */
export function hasDakutenOrSmallKana(reading: string): boolean {
  return DAKUTEN_OR_SMALL_KANA.test(reading.normalize("NFKC").normalize("NFD"));
}

/** 語を重複しない4段階の進行難易度ティアへ分類する。 */
export function classifyProgressiveTier(word: WordsFileWord): ProgressiveTier {
  const endMarginUnits = word.frameUnits - word.units;

  if (
    word.difficulty === "easy" &&
    word.notes <= TIER_1_MAX_NOTES &&
    !hasDakutenOrSmallKana(word.reading) &&
    endMarginUnits >= TIER_1_MIN_MARGIN_UNITS
  ) {
    return 1;
  }

  if (
    word.difficulty === "easy" &&
    word.notes <= TIER_2_MAX_NOTES &&
    endMarginUnits >= TIER_2_MIN_MARGIN_UNITS
  ) {
    return 2;
  }

  if (
    word.difficulty === "easy" ||
    (word.difficulty === "normal" && word.notes <= TIER_3_MAX_NORMAL_NOTES)
  ) {
    return 3;
  }

  return 4;
}

function targetTierIndexForRound(roundIndex: number): 0 | 1 | 2 | 3 {
  if (roundIndex <= 1) {
    return 0;
  }
  if (roundIndex <= 4) {
    return 1;
  }
  if (roundIndex <= 7) {
    return 2;
  }
  return 3;
}

function shuffleInPlace<T>(items: T[], random: RandomSource): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const value = Math.min(Math.max(random.next(), 0), 0.999_999_999_99);
    const other = Math.floor(value * (index + 1));
    const current = items[index];
    const target = items[other];
    if (current !== undefined && target !== undefined) {
      items[index] = target;
      items[other] = current;
    }
  }
  return items;
}

/**
 * プールから進行難易度カーブに沿って count 語を重複なしで選ぶ。
 *
 * - Rounds 1–2 (index 0–1): Tier 1（やさしい導入）
 * - Rounds 3–5 (index 2–4): Tier 2（初級グルーヴ）
 * - Rounds 6–8 (index 5–7): Tier 3（ステップアップ）
 * - Rounds 9+  (index 8+):  Tier 4（クライマックス）
 *
 * 各ティア内は seed 付き Fisher-Yates でシャッフルし、
 * 対象ティアが尽きた場合は隣接ティアへ滑らかにフォールバックする。
 */
export function selectProgressiveFromPool(
  pool: WordPool,
  count: number,
  random: RandomSource
): SelectionResult {
  const available = pool.words.length;

  if (!Number.isInteger(count) || count <= 0 || count > available) {
    return insufficient(count, available);
  }

  const buckets: [
    WordsFileWord[],
    WordsFileWord[],
    WordsFileWord[],
    WordsFileWord[],
  ] = [[], [], [], []];

  for (const word of pool.words) {
    const tierIndex = classifyProgressiveTier(word) - 1;
    buckets[tierIndex]?.push(word);
  }

  for (const bucket of buckets) {
    shuffleInPlace(bucket, random);
  }

  const cursors = [0, 0, 0, 0];
  const selected: WordsFileWord[] = [];

  for (let roundIndex = 0; roundIndex < count; roundIndex += 1) {
    const fallbackOrder =
      TIER_FALLBACK_ORDER[targetTierIndexForRound(roundIndex)];
    if (!fallbackOrder) {
      return insufficient(count, available);
    }

    for (const bucketIndex of fallbackOrder) {
      const bucket = buckets[bucketIndex];
      const cursor = cursors[bucketIndex];
      if (
        bucket !== undefined &&
        cursor !== undefined &&
        cursor < bucket.length
      ) {
        const word = bucket[cursor];
        if (word !== undefined) {
          selected.push(word);
          cursors[bucketIndex] = cursor + 1;
          break;
        }
      }
    }
  }

  return { ok: true, words: selected };
}

/**
 * poolId のプールから進行難易度カーブに沿って出題を選ぶ。
 * 未知の版は利用可能数0として拒否する。
 */
export function selectProgressiveQuestions(
  poolId: string,
  count: number,
  random: RandomSource
): SelectionResult {
  const pool = getContentPool(poolId);
  if (!pool) {
    return insufficient(count, 0);
  }
  return selectProgressiveFromPool(pool, count, random);
}
