import type { ServerMonoMs } from "../time.ts";

/** 伴奏の拍の役割。音色や音源は実行環境側のsoundMapが決める。 */
export const ACCOMPANIMENT_BEAT_ROLES = ["accent", "weak", "countIn"] as const;

/** 伴奏の拍の役割。 */
export type AccompanimentBeatRole = (typeof ACCOMPANIMENT_BEAT_ROLES)[number];

/** 1拍分の拍イベント。atUnitsは計画開始からの拍位置（4単位=1拍）。 */
export interface AccompanimentBeat {
  readonly atUnits: number;
  readonly role: AccompanimentBeatRole;
}

/** 拍子。 */
export interface AccompanimentTimeSignature {
  readonly beatsPerBar: number;
  readonly beatUnit: number;
}

/**
 * 伴奏計画。論理層が持つのは拍グリッドと役割、発音開始の基準時刻だけ。
 *
 * `bars` は演奏する小節数。カウントは `role: "countIn"` の拍として
 * `beats` に含め、演奏小節の前に置く。音色・波形・音量・音源パスは持たない。
 */
export interface AccompanimentPlan {
  readonly bars: number;
  readonly beats: readonly AccompanimentBeat[];
  readonly startsAtServerMonoMs: ServerMonoMs;
  readonly timeSignature: AccompanimentTimeSignature;
}
