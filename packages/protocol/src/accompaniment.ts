import type { ServerMonoMs } from "@morse/domain";

export const ACCOMPANIMENT_BEAT_ROLES = ["accent", "weak", "countIn"] as const;
export type AccompanimentBeatRole = (typeof ACCOMPANIMENT_BEAT_ROLES)[number];

/** 拍イベント。atUnits は計画開始からの拍位置。 */
export interface AccompanimentBeat {
  readonly atUnits: number;
  readonly role: AccompanimentBeatRole;
}

/** 4/4 固定の拍子。 */
export interface AccompanimentMeter {
  readonly beatsPerBar: 4;
  readonly beatUnit: 4;
}

/**
 * 論理層が運ぶ伴奏計画。音色・波形・音量・音源パス・soundMap は持たない。
 */
export interface ProtocolAccompanimentPlan {
  readonly bars: number;
  readonly beats: readonly AccompanimentBeat[];
  readonly meter: AccompanimentMeter;
  readonly startsAtServerMonoMs: ServerMonoMs;
}
