import { normalizeReading } from "./normalize-reading.js";
import { WABUN } from "./wabun.js";

/** 音の種類。 */
export type PatternMark = "dot" | "dash";

/** Pattern 生成のエラーコード。 */
export type PatternErrorCode =
  | "EMPTY_READING"
  | "UNSUPPORTED_CHARACTER"
  | "CONFIG_INVALID";

/** 1件のエラー。表示文言はUIが組み立てる。 */
export interface PatternError {
  readonly character?: string;
  readonly code: PatternErrorCode;
  readonly path: string;
}

/** 枠とテンポの設定。BattleConfig から受け取る。 */
export interface PatternTiming {
  readonly barUnits: number;
  readonly bpm: number;
  readonly minimumFrameUnits: number;
}

/** 正解リズムの1音。単位は演奏単位（4単位=1拍）。 */
export interface PatternNote {
  readonly durationUnits: number;
  readonly mark: PatternMark;
  readonly startUnits: number;
}

/** 音間の休符区間。単位は演奏単位。 */
export interface PatternRest {
  readonly durationUnits: number;
  readonly startUnits: number;
}

/**
 * 正解譜面。秒・画面座標を持たず、単位だけで表す。
 * 表示側はBPMから時間へ変換する。
 */
export interface Pattern {
  readonly frameUnits: number;
  readonly kana: string;
  readonly notes: readonly PatternNote[];
  readonly rests: readonly PatternRest[];
  readonly units: number;
}

/** Pattern 生成の結果。 */
export type PatternResult =
  | { readonly ok: true; readonly pattern: Pattern }
  | { readonly ok: false; readonly errors: readonly PatternError[] };

const CHARACTER_GAP_UNITS = 3;
const SYMBOL_GAP_UNITS = 1;
const DOT_UNITS = 1;
const DASH_UNITS = 3;

function validateTiming(timing: PatternTiming): PatternError[] {
  const errors: PatternError[] = [];

  if (!Number.isFinite(timing.bpm) || timing.bpm <= 0) {
    errors.push({ code: "CONFIG_INVALID", path: "bpm" });
  }
  if (
    !Number.isInteger(timing.minimumFrameUnits) ||
    timing.minimumFrameUnits <= 0
  ) {
    errors.push({ code: "CONFIG_INVALID", path: "minimumFrameUnits" });
  }
  if (!Number.isInteger(timing.barUnits) || timing.barUnits <= 0) {
    errors.push({ code: "CONFIG_INVALID", path: "barUnits" });
  }

  return errors;
}

function collectUnsupported(kana: string): PatternError[] {
  const seen = new Set<string>();
  const errors: PatternError[] = [];

  for (const character of kana) {
    if (WABUN[character] === undefined && !seen.has(character)) {
      seen.add(character);
      errors.push({
        character,
        code: "UNSUPPORTED_CHARACTER",
        path: "reading",
      });
    }
  }

  return errors;
}

function restsOf(notes: readonly PatternNote[]): PatternRest[] {
  const rests: PatternRest[] = [];

  for (let index = 0; index < notes.length - 1; index += 1) {
    const note = notes[index];
    const next = notes[index + 1];
    if (!(note && next)) {
      continue;
    }
    const gap = next.startUnits - (note.startUnits + note.durationUnits);
    if (gap > 0) {
      rests.push({
        durationUnits: gap,
        startUnits: note.startUnits + note.durationUnits,
      });
    }
  }

  return rests;
}

/**
 * 読みから正解譜面を作る。
 *
 * 単位は短点1・長点3・符号内休符1・文字間休符3。枠は
 * `max(minimumFrameUnits, ceil(units / barUnits) × barUnits)`。
 * 未対応文字が1つでもあれば部分成功にせずエラーを返す。
 */
export function createPattern(
  reading: string,
  timing: PatternTiming
): PatternResult {
  const timingErrors = validateTiming(timing);
  if (timingErrors.length > 0) {
    return { errors: timingErrors, ok: false };
  }

  if (reading.trim() === "") {
    return {
      errors: [{ code: "EMPTY_READING", path: "reading" }],
      ok: false,
    };
  }

  const kana = normalizeReading(reading);
  const unsupported = collectUnsupported(kana);
  if (unsupported.length > 0) {
    return { errors: unsupported, ok: false };
  }

  const notes: PatternNote[] = [];
  let cursor = 0;

  Array.from(kana).forEach((character, characterIndex) => {
    const code = WABUN[character];
    if (code === undefined) {
      return;
    }
    if (characterIndex > 0) {
      cursor += CHARACTER_GAP_UNITS;
    }
    Array.from(code).forEach((symbol, symbolIndex) => {
      if (symbolIndex > 0) {
        cursor += SYMBOL_GAP_UNITS;
      }
      const durationUnits = symbol === "." ? DOT_UNITS : DASH_UNITS;
      notes.push({
        durationUnits,
        mark: symbol === "." ? "dot" : "dash",
        startUnits: cursor,
      });
      cursor += durationUnits;
    });
  });

  const units = cursor;
  const frameUnits = Math.max(
    timing.minimumFrameUnits,
    Math.ceil(units / timing.barUnits) * timing.barUnits
  );

  return {
    ok: true,
    pattern: {
      frameUnits,
      kana,
      notes,
      rests: restsOf(notes),
      units,
    },
  };
}
