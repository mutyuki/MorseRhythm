export const JUDGE_DURATIONS = {
  miss: 420,
  perfect: 260,
  close: 320,
} as const;

export type JudgeVerdict = keyof typeof JUDGE_DURATIONS;

/** 判定色のCSS変数名。 */
export function judgeColor(verdict: JudgeVerdict): string {
  return `var(--mr-judge-${verdict})`;
}

/** 判定光を1件だけ保持する。同時押下は最後の1件を表示する。 */
export function latestJudgement(
  current: { readonly id: number; readonly verdict: JudgeVerdict } | null,
  next: { readonly id: number; readonly verdict: JudgeVerdict }
): { readonly id: number; readonly verdict: JudgeVerdict } {
  if (current && current.id > next.id) {
    return current;
  }
  return next;
}

export const RESULT_TIMINGS = {
  clearMs: 600,
  coreBurstMs: 500,
  scoreMs: 900,
  startMs: 1500,
} as const;
