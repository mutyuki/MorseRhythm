import type { Pattern } from "../morse/pattern.js";

declare const scoringPolicyBrand: unique symbol;

/** ScoringPolicy の差し替えに使うID。 */
export type ScoringPolicyId = string & {
  readonly [scoringPolicyBrand]: "ScoringPolicyId";
};

export const asScoringPolicyId = (value: string): ScoringPolicyId =>
  value as ScoringPolicyId;

/** 判定幅。設定スナップショットから供給する。 */
export interface ScoringWindows {
  readonly closeWindowMs: number;
  readonly perfectWindowMs: number;
}

/** 1音分の判定。 */
export type ScoringVerdict = "perfect" | "close" | "miss";

/** 正解音ごとの判定。入力が無ければ inputIndex は null。 */
export interface JudgedNote {
  readonly inputIndex: number | null;
  readonly noteIndex: number;
  readonly verdict: ScoringVerdict;
}

/** 採点結果。判定幅や整列方式は含めない。 */
export interface ScoreBreakdown {
  readonly close: number;
  readonly extra: number;
  readonly judgments: readonly JudgedNote[];
  readonly miss: number;
  readonly perfect: number;
  /** 0〜100点。 */
  readonly score: number;
}

/** 演奏1音。時刻はms。 */
export interface PlayedNote {
  readonly durationMs: number;
  readonly startMs: number;
}

/** 採点の入力。 */
export interface ScoringInput {
  readonly pattern: Pattern;
  readonly played: readonly PlayedNote[];
  readonly timing: {
    readonly bpm: number;
    readonly offsetMs?: number;
    readonly windows: ScoringWindows;
  };
}

/** 採点結果。空譜面・不正設定は安定コードで拒否する。 */
export type ScoringResult =
  | { readonly ok: true; readonly score: ScoreBreakdown }
  | { readonly error: "CONFIG_INVALID" | "EMPTY_PATTERN"; readonly ok: false };

/** 採点ポリシー。判定幅と整列は実装内部に閉じる。 */
export interface ScoringPolicy {
  readonly id: ScoringPolicyId;
  readonly score: (input: ScoringInput) => ScoringResult;
}
