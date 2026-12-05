/** 1拍あたりの単位。モールスの比率（短点1・長点3）の基準。 */
export const UNITS_PER_BEAT = 4;

/** 1単位の長さ（ms）。BPM120なら125ms。 */
export function unitDurationMs(bpm: number): number {
  return 60_000 / bpm / UNITS_PER_BEAT;
}

/** 拍の長さ（ms）。 */
export function beatDurationMs(bpm: number): number {
  return UNITS_PER_BEAT * unitDurationMs(bpm);
}

/** 演奏単位をmsへ変換する。 */
export function unitsToMs(units: number, bpm: number): number {
  return units * unitDurationMs(bpm);
}

/** カウントインの長さ（ms）。拍数は設定から受け取る。 */
export function countInDurationMs(countInBeats: number, bpm: number): number {
  return countInBeats * beatDurationMs(bpm);
}
