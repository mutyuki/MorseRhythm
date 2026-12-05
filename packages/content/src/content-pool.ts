import type { WordPool } from "./validate-content.ts";
import { validateWordsContent } from "./validate-content.ts";
import { WORDS_V1_EXPECTED, WORDS_V1_FILE } from "./words.ts";

/** 乱数の最小契約。application の RandomPort と構造的に互換。 */
export interface RandomSource {
  readonly next: () => number;
}

/** 選択失敗の理由。重複で埋めず、必要数と利用可能数を返す。 */
export interface SelectionError {
  readonly available: number;
  readonly code: "CONFIG_INCOMPLETE";
  readonly required: number;
}

/** 出題選択の結果。 */
export type SelectionResult =
  | { readonly ok: true; readonly words: WordPool["words"] }
  | { readonly ok: false; readonly errors: readonly SelectionError[] };

function buildWordsV1Pool(): WordPool {
  const result = validateWordsContent(WORDS_V1_FILE);
  if (!result.ok) {
    const detail = result.errors
      .map((error) => `${error.code}:${error.id ?? ""}:${error.path}`)
      .join(", ");
    throw new Error(`words.v1 の内容が不正です: ${detail}`);
  }
  return result.pool;
}

/** words.v1 の検証済みプール。 */
export const WORDS_V1_POOL: WordPool = buildWordsV1Pool();

const POOLS = new Map<string, WordPool>([
  [WORDS_V1_EXPECTED.contentVersion, WORDS_V1_POOL],
]);

/** 既知のプールを返す。未知の版は null。 */
export function getContentPool(poolId: string): WordPool | null {
  return POOLS.get(poolId) ?? null;
}

function insufficient(required: number, available: number): SelectionResult {
  return {
    errors: [{ available, code: "CONFIG_INCOMPLETE", required }],
    ok: false,
  };
}

/**
 * プールから count 語を重複なしで選ぶ。
 *
 * seed付き Fisher-Yates で全語を並べ、先頭から取る。難易度では絞らない。
 * 語数が足りなければ重複で埋めず CONFIG_INCOMPLETE を返す。
 */
export function selectFromPool(
  pool: WordPool,
  count: number,
  random: RandomSource
): SelectionResult {
  const available = pool.words.length;

  if (!Number.isInteger(count) || count <= 0 || count > available) {
    return insufficient(count, available);
  }

  const shuffled = [...pool.words];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const value = Math.min(Math.max(random.next(), 0), 0.999_999_999_99);
    const other = Math.floor(value * (index + 1));
    const current = shuffled[index];
    const target = shuffled[other];
    if (current !== undefined && target !== undefined) {
      shuffled[index] = target;
      shuffled[other] = current;
    }
  }

  return { ok: true, words: shuffled.slice(0, count) };
}

/** poolId のプールから出題を選ぶ。未知の版は利用可能数0として拒否する。 */
export function selectQuestions(
  poolId: string,
  count: number,
  random: RandomSource
): SelectionResult {
  const pool = getContentPool(poolId);
  if (!pool) {
    return insufficient(count, 0);
  }
  return selectFromPool(pool, count, random);
}
