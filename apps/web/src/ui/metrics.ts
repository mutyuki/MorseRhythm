/** 敵全体を画面内へ保ったまま、軌跡を230〜760へ収める。 */
export function symbolScale(units: number): number {
  if (!(units > 0)) {
    return 40;
  }
  return Math.min(40, (STRIP_RIGHT - STRIP_LEFT) / units);
}

export const STRIP_LEFT = 230;
export const STRIP_RIGHT = 760;
export const STRIP_CENTER_Y = 250;

/** 単位上の開始位置を帯の左端からのpxへ変換する。 */
export function unitOffset(units: number, startUnits: number): number {
  return STRIP_LEFT + startUnits * symbolScale(units);
}

/** 帯中央寄せの描画幅。 */
export function stripWidth(units: number): number {
  return units * symbolScale(units);
}

/** 敵の帯幅。満タンで26、HP0で0。 */
export function enemyBand(hp: number, maxHp: number): number {
  if (!(maxHp > 0)) {
    return 0;
  }
  return 26 * Math.min(1, Math.max(0, hp / maxHp));
}

/** 敵の空洞半径。 */
export function enemyInnerRadius(hp: number, maxHp: number): number {
  return 230 - enemyBand(hp, maxHp);
}

/** 白丸は発音区間だけ拡大し、休符では毎回元の半径へ戻す。 */
export function exampleRadius(
  notes: readonly { startUnits: number; durationUnits: number }[],
  elapsedUnits: number,
  patternUnits: number
): number {
  return notes.some(
    (note) =>
      elapsedUnits >= note.startUnits &&
      elapsedUnits < note.startUnits + note.durationUnits
  )
    ? symbolScale(patternUnits) / 2
    : symbolScale(patternUnits) / 5;
}
