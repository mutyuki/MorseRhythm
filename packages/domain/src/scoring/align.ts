import type { PatternMark } from "../morse/pattern.ts";
import type { JudgedNote, ScoringWindows } from "../policies/scoring-policy.ts";
import { effectiveDurationErrorMs, judge } from "./judge.ts";

/** 整列対象の音。時刻はms。 */
export interface TimedNote {
  readonly durationMs: number;
  readonly mark?: PatternMark;
  readonly startMs: number;
}

interface Alignment {
  readonly extra: number;
  readonly judgments: readonly JudgedNote[];
}

type Action = "extra" | "match" | "missing";

interface Cell {
  readonly action: Action;
  readonly cost: number;
}

/** 参照実装と同じ整列コスト。開始が大きくずれた音は対応させない。 */
const START_TOLERANCE_MS = 250;
const COST_SCALE_MS = 150;
const MAX_MATCH_COST = 1.9;
const FAR_MATCH_COST = 3;
const INSERT_COST = 1;

function matchCost(
  expected: TimedNote,
  actual: TimedNote,
  startToleranceMs: number
): number {
  const startError = Math.abs(expected.startMs - actual.startMs);
  if (startError > startToleranceMs) {
    return FAR_MATCH_COST;
  }
  const durationError = Math.abs(
    effectiveDurationErrorMs(
      actual.durationMs,
      expected.durationMs,
      expected.mark
    )
  );
  return Math.min(MAX_MATCH_COST, (startError + durationError) / COST_SCALE_MS);
}

function fillCell(
  previousRow: readonly Cell[],
  currentRow: Cell[],
  column: number,
  expected: TimedNote,
  actual: TimedNote,
  startToleranceMs: number
): Cell {
  const match =
    (previousRow[column - 1]?.cost ?? 0) +
    matchCost(expected, actual, startToleranceMs);
  const missing = (previousRow[column]?.cost ?? 0) + INSERT_COST;
  const extra = (currentRow[column - 1]?.cost ?? 0) + INSERT_COST;
  const best = Math.min(match, missing, extra);

  // 同点時は match → missing → extra の順で優先する（参照実装と同じ）。
  if (best === match) {
    return { action: "match", cost: best };
  }
  if (best === missing) {
    return { action: "missing", cost: best };
  }
  return { action: "extra", cost: best };
}

function fillRows(
  expected: readonly TimedNote[],
  actual: readonly TimedNote[],
  startToleranceMs: number
): Cell[][] {
  const rows: Cell[][] = [
    [
      { action: "match", cost: 0 },
      ...actual.map((_, index) => ({
        action: "extra" as const,
        cost: index + 1,
      })),
    ],
    ...expected.map(() => [] as Cell[]),
  ];

  for (let row = 1; row <= expected.length; row += 1) {
    const previousRow = rows[row - 1] ?? [];
    const currentRow: Cell[] = [{ action: "missing", cost: row }];
    const expectedNote = expected[row - 1];
    for (let column = 1; column <= actual.length; column += 1) {
      const actualNote = actual[column - 1];
      if (expectedNote && actualNote) {
        currentRow[column] = fillCell(
          previousRow,
          currentRow,
          column,
          expectedNote,
          actualNote,
          startToleranceMs
        );
      }
    }
    rows[row] = currentRow;
  }

  return rows;
}

function backtrack(
  rows: readonly Cell[][],
  expected: readonly TimedNote[],
  actual: readonly TimedNote[],
  windows: ScoringWindows
): Alignment {
  const judgments: JudgedNote[] = [];
  let extra = 0;
  let row = expected.length;
  let column = actual.length;

  while (row > 0 || column > 0) {
    const action = rows[row]?.[column]?.action ?? "extra";

    if (action === "match") {
      const expectedNote = expected[row - 1];
      const actualNote = actual[column - 1];
      if (expectedNote && actualNote) {
        judgments.push({
          inputIndex: column - 1,
          noteIndex: row - 1,
          verdict: judge(
            actualNote.startMs - expectedNote.startMs,
            effectiveDurationErrorMs(
              actualNote.durationMs,
              expectedNote.durationMs,
              expectedNote.mark
            ),
            windows
          ),
        });
      }
      row -= 1;
      column -= 1;
    } else if (action === "missing") {
      judgments.push({ inputIndex: null, noteIndex: row - 1, verdict: "miss" });
      row -= 1;
    } else {
      extra += 1;
      column -= 1;
    }
  }

  return { extra, judgments: judgments.toReversed() };
}

/** 系列を整列し、正解音ごとの判定と余分な入力を返す。 */
export function align(
  expected: readonly TimedNote[],
  actual: readonly TimedNote[],
  windows: ScoringWindows,
  startToleranceMs = START_TOLERANCE_MS
): Alignment {
  return backtrack(
    fillRows(expected, actual, startToleranceMs),
    expected,
    actual,
    windows
  );
}
