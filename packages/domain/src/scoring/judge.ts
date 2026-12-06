import type { PatternMark } from "../morse/pattern.ts";
import type {
  ScoringVerdict,
  ScoringWindows,
} from "../policies/scoring-policy.ts";

/** 浮動小数の境界ゆれを吸収する許容差（ms）。 */
const EPSILON_MS = 1e-5;

/** mark 未指定時に短点とみなす期待長の上限（ms）。 */
const DOT_DURATION_THRESHOLD_MS = 180;
/** 短点の自然なタップを許容する上限倍率（超過分のみ誤差として数える）。 */
const DOT_MAX_DURATION_RATIO = 1.5;
/** 長点の自然な長押し許容帯（下限・上限倍率）。 */
const DASH_MIN_DURATION_RATIO = 0.62;
const DASH_MAX_DURATION_RATIO = 1.45;

/**
 * 短点・長点の自然な押し方（スマホの短タップ・長押し）を踏まえた実効保持誤差（ms）を返す。
 * 許容帯の内側は 0、外側はその境界からの符号付き距離を返す。
 */
export function effectiveDurationErrorMs(
  actualDurationMs: number,
  expectedDurationMs: number,
  mark?: PatternMark
): number {
  const isDot = mark
    ? mark === "dot"
    : expectedDurationMs <= DOT_DURATION_THRESHOLD_MS;

  if (isDot) {
    const maxAllowedMs = expectedDurationMs * DOT_MAX_DURATION_RATIO;
    return actualDurationMs <= maxAllowedMs
      ? 0
      : actualDurationMs - maxAllowedMs;
  }

  const minAllowedMs = expectedDurationMs * DASH_MIN_DURATION_RATIO;
  const maxAllowedMs = expectedDurationMs * DASH_MAX_DURATION_RATIO;
  if (actualDurationMs < minAllowedMs) {
    return actualDurationMs - minAllowedMs;
  }
  if (actualDurationMs > maxAllowedMs) {
    return actualDurationMs - maxAllowedMs;
  }
  return 0;
}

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
