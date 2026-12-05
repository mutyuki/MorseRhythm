declare const monotonicBrand: unique symbol;

/** 単調時計のミリ秒。Date.now() と混在させない。 */
export type MonotonicMs = number & {
  readonly [monotonicBrand]: "MonotonicMs";
};

export const asMonotonicMs = (value: number): MonotonicMs =>
  value as MonotonicMs;

/**
 * 時計の境界。単調時刻の読み取りと、期限の購読だけを持つ。
 * 実装は実時計・偽時計のどちらでもよく、採点・進行はこのポートだけを使う。
 */
export interface ClockPort {
  readonly now: () => MonotonicMs;
  readonly schedule: (at: MonotonicMs, listener: () => void) => () => void;
}
