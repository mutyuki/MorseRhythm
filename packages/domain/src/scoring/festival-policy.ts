import { unitsToMs } from "../morse/timing.ts";
import type {
  JudgedNote,
  ScoringInput,
  ScoringPolicy,
  ScoringResult,
  ScoringWindows,
} from "../policies/scoring-policy.ts";
import { asScoringPolicyId } from "../policies/scoring-policy.ts";
import type { TimedNote } from "./align.ts";
import { align } from "./align.ts";

/** イベント・スマホ演奏向けの寛容オフセット補正付き採点ポリシーID。 */
export const FESTIVAL_SCORING_POLICY_ID = asScoringPolicyId("festival.v1");

/** 300ms 先行入力（プリ・アーム）を二重減点せず対応づける整列許容幅（ms）。 */
const FESTIVAL_START_TOLERANCE_MS = 320;
/** 自動オフセット推定に必要な最小マッチ音数。 */
const MIN_MATCHED_FOR_OFFSET = 2;
/** 自動オフセット補正の下限・上限（ms）。端末・音響の一定遅延のみを吸収する。 */
const MIN_AUTO_OFFSET_MS = -60;
const MAX_AUTO_OFFSET_MS = 110;
/** close 判定の得点係数。 */
const CLOSE_CREDIT_WEIGHT = 0.65;
/** 余分な入力1回あたりの減点係数。 */
const EXTRA_PENALTY_WEIGHT = 0.35;

function isValidTiming(
  bpm: number,
  windows: ScoringWindows,
  offsetMs: number
): boolean {
  return (
    Number.isFinite(bpm) &&
    bpm > 0 &&
    Number.isFinite(offsetMs) &&
    Number.isFinite(windows.perfectWindowMs) &&
    Number.isFinite(windows.closeWindowMs) &&
    windows.perfectWindowMs >= 0 &&
    windows.closeWindowMs >= 0 &&
    windows.perfectWindowMs <= windows.closeWindowMs
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle] ?? 0;
  }
  const lower = sorted[middle - 1] ?? 0;
  const upper = sorted[middle] ?? 0;
  return (lower + upper) / 2;
}

function estimateBoundedOffsetMs(
  expected: readonly TimedNote[],
  actual: readonly TimedNote[],
  judgments: readonly JudgedNote[]
): number {
  const signedErrors: number[] = [];

  for (const judgment of judgments) {
    if (judgment.inputIndex === null) {
      continue;
    }
    const expectedNote = expected[judgment.noteIndex];
    const actualNote = actual[judgment.inputIndex];
    if (expectedNote && actualNote) {
      signedErrors.push(actualNote.startMs - expectedNote.startMs);
    }
  }

  if (signedErrors.length < MIN_MATCHED_FOR_OFFSET) {
    return 0;
  }

  return clamp(median(signedErrors), MIN_AUTO_OFFSET_MS, MAX_AUTO_OFFSET_MS);
}

function scoreOf(
  perfect: number,
  close: number,
  extra: number,
  noteCount: number
): number {
  const raw = Math.round(
    ((perfect + close * CLOSE_CREDIT_WEIGHT - extra * EXTRA_PENALTY_WEIGHT) /
      noteCount) *
      100
  );
  return clamp(raw, 0, 100);
}

/**
 * 2パス整列と有界中央値オフセット補正によるイベント向け採点。
 * UI・音声・実時計に依存しない純粋関数。
 */
export function scoreFestivalPerformance(input: ScoringInput): ScoringResult {
  const { played, pattern, timing } = input;
  const baseOffsetMs = timing.offsetMs ?? 0;

  if (!isValidTiming(timing.bpm, timing.windows, baseOffsetMs)) {
    return { error: "CONFIG_INVALID", ok: false };
  }
  if (pattern.notes.length === 0) {
    return { error: "EMPTY_PATTERN", ok: false };
  }

  const expected: TimedNote[] = pattern.notes.map((note) => ({
    durationMs: unitsToMs(note.durationUnits, timing.bpm),
    mark: note.mark,
    startMs: unitsToMs(note.startUnits, timing.bpm),
  }));
  const actualPass1: TimedNote[] = played.map((note) => ({
    durationMs: note.durationMs,
    startMs: note.startMs - baseOffsetMs,
  }));

  const pass1 = align(
    expected,
    actualPass1,
    timing.windows,
    FESTIVAL_START_TOLERANCE_MS
  );
  const autoOffsetMs = estimateBoundedOffsetMs(
    expected,
    actualPass1,
    pass1.judgments
  );

  const finalAlignment =
    autoOffsetMs === 0
      ? pass1
      : align(
          expected,
          played.map((note) => ({
            durationMs: note.durationMs,
            startMs: note.startMs - (baseOffsetMs + autoOffsetMs),
          })),
          timing.windows,
          FESTIVAL_START_TOLERANCE_MS
        );

  const { extra, judgments } = finalAlignment;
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
      score: scoreOf(perfect, close, extra, expected.length),
    },
  };
}

/** 一定遅延を吸収し、先行入力を二重減点しないイベント向け採点ポリシー。 */
export function createFestivalScoringPolicy(): ScoringPolicy {
  return {
    id: FESTIVAL_SCORING_POLICY_ID,
    score: scoreFestivalPerformance,
  };
}
