import type { Pattern, PatternTiming } from "@morse/domain";

import wordsData from "./words.v1.json" with { type: "json" };

/** 出題語彙の難易度。上級は今回収録しない。 */
export type WordDifficulty = "easy" | "normal";

/** words.v1.json の1語。導出値も含むが、実装は再計算して照合する。 */
export interface WordsFileWord {
  readonly difficulty: WordDifficulty;
  readonly frameUnits: number;
  readonly id: string;
  readonly morse: string;
  readonly notes: number;
  readonly reading: string;
  readonly text: string;
  readonly units: number;
}

/** words.v1 の固定条件。版を上げるまで変更しない。 */
export const WORDS_V1_EXPECTED = {
  contentVersion: "words.v1",
  difficultyCounts: { easy: 120, normal: 80 },
  total: 200,
} as const;

/**
 * words.v1 の導出値に使うパターン設定。単位数と枠は版の定義
 * （最小32単位・16単位切上げ）で、BPMは時間換算を伴わない照合のためだけ。
 */
export const WORDS_V1_PATTERN_TIMING: PatternTiming = {
  barUnits: 16,
  bpm: 120,
  minimumFrameUnits: 32,
};

/** 正本JSON。検証関数へ渡すため unknown として持つ。 */
export const WORDS_V1_FILE: unknown = wordsData;

/** Pattern の符号を文字間休止なしで連結する。 */
export function morseOf(pattern: Pattern): string {
  return pattern.notes
    .map((note) => (note.mark === "dot" ? "." : "-"))
    .join("");
}
