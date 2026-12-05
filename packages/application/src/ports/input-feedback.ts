/**
 * 入力の即時表示。描画・通信・音声の完了を待たずに押下状態を反映する。
 * 参加者の入力では音を鳴らさない。
 */
export interface InputFeedbackPort {
  readonly setHeld: (held: boolean) => void;
  readonly setRecordedCount: (count: number) => void;
}
