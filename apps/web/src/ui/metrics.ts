/** 符号帯の1単位あたりのpx。47単位の語が700pxに収まる。 */
export function symbolScale(units: number): number {
  if (!(units > 0)) {
    return 40;
  }
  return Math.min(40, Math.max(12, 700 / units));
}

export const STRIP_LEFT = 60;
export const STRIP_RIGHT = 760;
export const STRIP_CENTER_Y = 520;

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

/** 白丸の半径。お手本の経過音数で26→105。 */
export function exampleRadius(
  elapsedNotes: number,
  totalNotes: number
): number {
  if (!(totalNotes > 0)) {
    return 26;
  }
  const ratio = Math.min(1, Math.max(0, elapsedNotes / totalNotes));
  return 26 + (105 - 26) * ratio;
}
