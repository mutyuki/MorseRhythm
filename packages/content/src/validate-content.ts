import { createPattern } from "@morse/domain";
import type { WordDifficulty, WordsFileWord } from "./words.ts";
import {
  morseOf,
  WORDS_V1_EXPECTED,
  WORDS_V1_PATTERN_TIMING,
} from "./words.ts";

/** 内容検証のエラーコード。 */
export type ContentErrorCode =
  | "CONTENT_INCOMPLETE"
  | "CONTENT_INVALID"
  | "CONTENT_MISMATCH";

/** 1件の内容エラー。表示文言は持たない。 */
export interface ContentError {
  readonly code: ContentErrorCode;
  readonly id?: string;
  readonly path: string;
}

/** 検証済みの出題プール。 */
export interface WordPool {
  readonly contentVersion: string;
  readonly words: readonly WordsFileWord[];
}

/** 内容検証の結果。 */
export type WordsContentValidation =
  | { readonly ok: true; readonly pool: WordPool }
  | { readonly ok: false; readonly errors: readonly ContentError[] };

const WORD_ID = /^w\d{3}$/u;
const ALLOWED_FRAMES = new Set([32, 48]);
const MAX_UNITS = 47;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDifficulty(value: unknown): value is WordDifficulty {
  return value === "easy" || value === "normal";
}

function parseWord(
  raw: unknown,
  index: number,
  errors: ContentError[]
): WordsFileWord | null {
  if (!isRecord(raw)) {
    errors.push({ code: "CONTENT_INVALID", path: `words[${index}]` });
    return null;
  }

  const id = typeof raw.id === "string" ? raw.id : "";
  const path = id === "" ? `words[${index}]` : id;
  const required = {
    difficulty: isDifficulty(raw.difficulty),
    frameUnits: typeof raw.frameUnits === "number",
    morse: typeof raw.morse === "string",
    notes: typeof raw.notes === "number",
    reading: typeof raw.reading === "string",
    text: typeof raw.text === "string",
    units: typeof raw.units === "number",
  };

  for (const [field, valid] of Object.entries(required)) {
    if (!valid) {
      errors.push({ code: "CONTENT_INCOMPLETE", path: `${path}.${field}` });
    }
  }

  if (
    id === "" ||
    !required.difficulty ||
    !required.frameUnits ||
    !required.morse ||
    !required.notes ||
    !required.reading ||
    !required.text ||
    !required.units
  ) {
    return null;
  }

  return {
    difficulty: raw.difficulty as WordDifficulty,
    frameUnits: raw.frameUnits as number,
    id,
    morse: raw.morse as string,
    notes: raw.notes as number,
    reading: raw.reading as string,
    text: raw.text as string,
    units: raw.units as number,
  };
}

function checkUniqueness(
  words: readonly WordsFileWord[],
  field: "id" | "text" | "reading",
  errors: ContentError[]
): void {
  const seen = new Set<string>();

  for (const word of words) {
    const value = word[field];
    if (seen.has(value)) {
      errors.push({ code: "CONTENT_MISMATCH", id: word.id, path: field });
    }
    seen.add(value);
  }
}

function checkWordDerivation(
  word: WordsFileWord,
  errors: ContentError[]
): void {
  if (!WORD_ID.test(word.id)) {
    errors.push({ code: "CONTENT_MISMATCH", id: word.id, path: "id" });
  }
  if (word.reading.trim() === "") {
    errors.push({ code: "CONTENT_MISMATCH", id: word.id, path: "reading" });
    return;
  }

  const pattern = createPattern(word.reading, WORDS_V1_PATTERN_TIMING);
  if (!pattern.ok) {
    errors.push({ code: "CONTENT_MISMATCH", id: word.id, path: "reading" });
    return;
  }

  const derived = pattern.pattern;
  const expected = {
    frameUnits: derived.frameUnits,
    morse: morseOf(derived),
    notes: derived.notes.length,
    units: derived.units,
  };

  for (const key of ["units", "notes", "frameUnits", "morse"] as const) {
    if (word[key] !== expected[key]) {
      errors.push({ code: "CONTENT_MISMATCH", id: word.id, path: key });
    }
  }

  if (!ALLOWED_FRAMES.has(word.frameUnits)) {
    errors.push({
      code: "CONTENT_MISMATCH",
      id: word.id,
      path: "frameUnits",
    });
  }
  if (word.units > MAX_UNITS) {
    errors.push({ code: "CONTENT_MISMATCH", id: word.id, path: "units" });
  }
  const expectedFrame = word.difficulty === "easy" ? 32 : 48;
  if (word.frameUnits !== expectedFrame) {
    errors.push({ code: "CONTENT_MISMATCH", id: word.id, path: "difficulty" });
  }
}

function checkCounts(
  words: readonly WordsFileWord[],
  errors: ContentError[]
): void {
  if (words.length !== WORDS_V1_EXPECTED.total) {
    errors.push({ code: "CONTENT_MISMATCH", path: "words" });
  }

  const counts = {
    easy: words.filter((word) => word.difficulty === "easy").length,
    normal: words.filter((word) => word.difficulty === "normal").length,
  };

  if (
    counts.easy !== WORDS_V1_EXPECTED.difficultyCounts.easy ||
    counts.normal !== WORDS_V1_EXPECTED.difficultyCounts.normal
  ) {
    errors.push({ code: "CONTENT_MISMATCH", path: "words" });
  }
}

/**
 * words.v1 の内容を検証する。
 *
 * 保存された導出値は使わず、読みから再計算して一致を確認する。
 * 不一致は内容の改変として CONTENT_MISMATCH とIDを返す。
 */
export function validateWordsContent(
  input: unknown,
  expectedVersion: string = WORDS_V1_EXPECTED.contentVersion
): WordsContentValidation {
  if (!isRecord(input)) {
    return {
      errors: [{ code: "CONTENT_INVALID", path: "$" }],
      ok: false,
    };
  }

  const errors: ContentError[] = [];
  const { contentVersion, words } = input;

  if (contentVersion !== expectedVersion) {
    errors.push({ code: "CONTENT_MISMATCH", path: "contentVersion" });
  }
  if (!Array.isArray(words)) {
    return {
      errors: [...errors, { code: "CONTENT_INVALID", path: "words" }],
      ok: false,
    };
  }

  const parsed: WordsFileWord[] = [];
  for (const [index, raw] of words.entries()) {
    const word = parseWord(raw, index, errors);
    if (word) {
      parsed.push(word);
    }
  }

  checkCounts(parsed, errors);
  checkUniqueness(parsed, "id", errors);
  checkUniqueness(parsed, "text", errors);
  checkUniqueness(parsed, "reading", errors);
  for (const word of parsed) {
    checkWordDerivation(word, errors);
  }

  if (errors.length > 0) {
    return { errors, ok: false };
  }

  return {
    ok: true,
    pool: {
      contentVersion: expectedVersion,
      words: parsed,
    },
  };
}
