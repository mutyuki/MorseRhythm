import type {
  ScoringVerdict,
  ScoringWindows,
} from "../policies/scoring-policy.ts";

/** 浮動小数の境界ゆれを吸収する許容差（ms）。 */
const EPSILON_MS = 1e-5;

/**
 * 開始誤差と保持誤差の大きい方で判定する。
 * 判定幅は設定から受け取り、ここへ固定値を書かない。
 */
export function judge(
  startErrorMs: number,
  durationErrorMs: number,
  windows: ScoringWindows
): ScoringVerdict {
  const error = Math.max(Math.abs(startErrorMs), Math.abs(durationErrorMs));

  if (error <= windows.perfectWindowMs + EPSILON_MS) {
    return "perfect";
  }
  if (error <= windows.closeWindowMs + EPSILON_MS) {
    return "close";
  }
  return "miss";
}
