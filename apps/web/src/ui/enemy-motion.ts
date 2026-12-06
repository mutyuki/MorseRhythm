import { unitOffset } from "./metrics.js";

export const ENEMY_Y = 250;
export const ENEMY_REST_X = 1010;
export const ENEMY_START_X = 230;
export const ENEMY_RETURN_BEATS = 3;
export const LASER_BEATS = 2.5;

function progress(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** 敵本体と符号の出現位置を同じ時間・座標系に置く。 */
export function exampleEnemyX(
  elapsedUnits: number,
  patternUnits: number,
  frameUnits: number
): number {
  if (elapsedUnits <= patternUnits) {
    return unitOffset(patternUnits, Math.max(0, elapsedUnits));
  }
  const trailEnd = unitOffset(patternUnits, patternUnits);
  return (
    trailEnd +
    (ENEMY_REST_X - trailEnd) *
      progress(
        (elapsedUnits - patternUnits) / Math.max(1, frameUnits - patternUnits)
      )
  );
}

export function returningEnemyX(elapsedMs: number, beatMs: number): number {
  return (
    ENEMY_REST_X +
    (ENEMY_START_X - ENEMY_REST_X) *
      progress(elapsedMs / (beatMs * ENEMY_RETURN_BEATS))
  );
}
