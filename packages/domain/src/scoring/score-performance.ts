import { unitsToMs } from "../morse/timing.ts";
import type {
  JudgedNote,
  ScoringInput,
  ScoringResult,
  ScoringWindows,
} from "../policies/scoring-policy.ts";
import type { TimedNote } from "./align.ts";
import { align } from "./align.ts";

function isValidTiming(bpm: number, windows: ScoringWindows): boolean {
  return (
    Number.isFinite(bpm) &&
    bpm > 0 &&
    Number.isFinite(windows.perfectWindowMs) &&
    Number.isFinite(windows.closeWindowMs) &&
    windows.perfectWindowMs >= 0 &&
    windows.closeWindowMs >= 0 &&
    windows.perfectWindowMs <= windows.closeWindowMs
  );
}

/** 余分な入力1回あたりの減点係数（連打を抑えつつ1回の誤タップで致命傷にしない）。 */
const EXTRA_PENALTY_WEIGHT = 0.35;

function scoreOf(
  judgments: readonly JudgedNote[],
  extra: number,
  noteCount: number
): number {
  const perfect = judgments.filter((note) => note.verdict === "perfect").length;
  const close = judgments.filter((note) => note.verdict === "close").length;
  const raw = Math.round(
    ((perfect + close * 0.5 - extra * EXTRA_PENALTY_WEIGHT) / noteCount) * 100
  );
  return Math.max(0, Math.min(100, raw));
}

/**
 * 演奏を採点する。UI・音声・実時計に依存しない純粋関数。
 * 開始時刻の補正は開始にだけ適用し、保持時間へは適用しない。
 */
export function scorePerformance(input: ScoringInput): ScoringResult {
  const { played, pattern, timing } = input;

  if (!isValidTiming(timing.bpm, timing.windows)) {
    return { error: "CONFIG_INVALID", ok: false };
  }
  if (pattern.notes.length === 0) {
    return { error: "EMPTY_PATTERN", ok: false };
  }

  const offsetMs = timing.offsetMs ?? 0;
  const expected: TimedNote[] = pattern.notes.map((note) => ({
    durationMs: unitsToMs(note.durationUnits, timing.bpm),
    mark: note.mark,
    startMs: unitsToMs(note.startUnits, timing.bpm),
  }));
  const actual: TimedNote[] = played.map((note) => ({
    durationMs: note.durationMs,
    startMs: note.startMs - offsetMs,
  }));

  const { extra, judgments } = align(expected, actual, timing.windows);
  const perfect = judgments.filter((note) => note.verdict === "perfect").length;
  const close = judgments.filter((note) => note.verdict === "close").length;

  return {
    ok: true,
    score: {
      close,
      extra,
      judgments,
      miss: expected.length - perfect - close,
      perfect,
      score: scoreOf(judgments, extra, expected.length),
    },
  };
}
