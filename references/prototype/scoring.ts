import type { Pattern } from "./morse";

export interface PlayedNote {
  duration: number;
  start: number;
}
export type Verdict = "perfect" | "close" | "miss";
export interface JudgedNote {
  inputIndex: number | null;
  noteIndex: number;
  verdict: Verdict;
}
export interface Score {
  close: number;
  extra: number;
  judgments: JudgedNote[];
  miss: number;
  perfect: number;
  score: number;
}
export interface RoundResult {
  played: PlayedNote[];
  score: Score;
  wordId: string;
}

const EPSILON = 1e-8;
export function judge(startError: number, durationError: number): Verdict {
  const error = Math.max(Math.abs(startError), Math.abs(durationError));
  if (error <= 0.05 + EPSILON) {
    return "perfect";
  }
  if (error <= 0.1 + EPSILON) {
    return "close";
  }
  return "miss";
}

// 単純な同じ添字の比較では、1音抜けると以降すべてがずれるため、系列を整列する。
export function scorePerformance(
  pattern: Pattern,
  played: readonly PlayedNote[],
  unitSeconds: number,
  offsetMs = 0
): Score {
  const expected = pattern.notes.map((note) => ({
    start: note.start * unitSeconds,
    duration: note.duration * unitSeconds,
  }));
  const actual = played.map((note) => ({
    ...note,
    start: note.start - offsetMs / 1000,
  }));
  const rows = expected.length + 1;
  const columns = actual.length + 1;
  const costs = Array.from({ length: rows }, () =>
    new Array<number>(columns).fill(0)
  );
  const actions = Array.from({ length: rows }, () =>
    new Array<"match" | "missing" | "extra">(columns).fill("match")
  );
  for (let i = 1; i < rows; i += 1) {
    costs[i][0] = i;
    actions[i][0] = "missing";
  }
  for (let j = 1; j < columns; j += 1) {
    costs[0][j] = j;
    actions[0][j] = "extra";
  }
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < columns; j += 1) {
      const startError = Math.abs(expected[i - 1].start - actual[j - 1].start);
      const durationError = Math.abs(
        expected[i - 1].duration - actual[j - 1].duration
      );
      const match =
        costs[i - 1][j - 1] +
        (startError > 0.25
          ? 3
          : Math.min(1.9, (startError + durationError) / 0.15));
      const missing = costs[i - 1][j] + 1;
      const extra = costs[i][j - 1] + 1;
      const best = Math.min(match, missing, extra);
      costs[i][j] = best;
      let action: "match" | "missing" | "extra" = "extra";
      if (best === match) {
        action = "match";
      } else if (best === missing) {
        action = "missing";
      }
      actions[i][j] = action;
    }
  }
  const judgments: JudgedNote[] = [];
  let extra = 0;
  let i = expected.length;
  let j = actual.length;
  while (i > 0 || j > 0) {
    const action = actions[i][j];
    if (action === "match") {
      judgments.push({
        noteIndex: i - 1,
        inputIndex: j - 1,
        verdict: judge(
          actual[j - 1].start - expected[i - 1].start,
          actual[j - 1].duration - expected[i - 1].duration
        ),
      });
      i -= 1;
      j -= 1;
    } else if (action === "missing") {
      judgments.push({ noteIndex: i - 1, inputIndex: null, verdict: "miss" });
      i -= 1;
    } else {
      extra += 1;
      j -= 1;
    }
  }
  judgments.reverse();
  const perfect = judgments.filter((note) => note.verdict === "perfect").length;
  const close = judgments.filter((note) => note.verdict === "close").length;
  return {
    score: Math.max(
      0,
      Math.min(
        100,
        Math.round(((perfect + close * 0.5 - extra) / expected.length) * 100)
      )
    ),
    perfect,
    close,
    miss: expected.length - perfect - close,
    extra,
    judgments,
  };
}

export function totalScore(results: readonly RoundResult[]): number {
  return results.reduce((total, result) => total + result.score.score, 0);
}
