/**
 * 乱数の境界。同じseedから同じ列を作る実装を注入する。
 * 暗黙の Math.random を製品・テストのどちらでも使わない。
 */
export interface RandomPort {
  /** [0, 1) の値を返す。 */
  readonly next: () => number;
}
