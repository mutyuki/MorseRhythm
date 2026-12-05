import type { RandomPort } from "../../packages/application/src/ports/random.js";

/** seed付き乱数の生成結果。seedが無ければ CONFIG_INCOMPLETE。 */
export type SeededRandomResult =
  | { readonly ok: true; readonly random: RandomPort }
  | { readonly ok: false; readonly error: "CONFIG_INCOMPLETE" };

const UINT32 = 4_294_967_296;

function hashSeed(seed: string): number {
  let hash = 0;

  for (const character of seed) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % UINT32;
  }

  return hash;
}

/**
 * 同じseedから同じ列を返す乱数（線形合同法）。
 * seed未指定では暗黙の乱数を作らず CONFIG_INCOMPLETE を返す。
 */
export function createSeededRandom(
  seed: string | null | undefined
): SeededRandomResult {
  if (typeof seed !== "string" || seed.trim() === "") {
    return { error: "CONFIG_INCOMPLETE", ok: false };
  }

  let state = hashSeed(seed);

  return {
    ok: true,
    random: {
      next: () => {
        state = (state * 1_664_525 + 1_013_904_223) % UINT32;
        return state / UINT32;
      },
    },
  };
}
