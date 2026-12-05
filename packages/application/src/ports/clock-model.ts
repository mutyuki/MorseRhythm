/** 往復標本。t1〜t4 は端末単調時刻、t2/t3 はサーバー単調時刻。 */
export interface ClockSample {
  readonly rttMs: number;
  readonly serverMinusClientMs: number;
  readonly t1: number;
  readonly t2: number;
  readonly t3: number;
  readonly t4: number;
}

export type ClockSyncQuality = "good" | "insufficient";

/** ラウンド開始前に固定する時計モデル。演奏中は差し替えない。 */
export interface ClockModel {
  readonly clockModelId: string;
  readonly offsetMs: number;
  readonly quality: ClockSyncQuality;
  readonly uncertaintyMs: number;
  readonly validUntilMs: number;
}
