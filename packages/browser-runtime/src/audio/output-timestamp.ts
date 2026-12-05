/** getOutputTimestamp の対応状況。未対応は診断に出すだけで補正しない。 */
export interface OutputTimestampSupport {
  readonly available: boolean;
  readonly contextTimeSeconds: number | null;
  readonly performanceTimeMs: number | null;
}

export interface AudioOutputTimestampLike {
  readonly contextTime?: number;
  readonly performanceTime?: number;
}

/** 対応していれば1回だけ音声時刻と性能時刻の対応を返す。 */
export function readOutputTimestamp(context: {
  getOutputTimestamp?: () => AudioOutputTimestampLike;
}): OutputTimestampSupport {
  if (!context.getOutputTimestamp) {
    return {
      available: false,
      contextTimeSeconds: null,
      performanceTimeMs: null,
    };
  }
  try {
    const timestamp = context.getOutputTimestamp();
    if (
      typeof timestamp.contextTime !== "number" ||
      typeof timestamp.performanceTime !== "number" ||
      !Number.isFinite(timestamp.contextTime) ||
      !Number.isFinite(timestamp.performanceTime)
    ) {
      return {
        available: false,
        contextTimeSeconds: null,
        performanceTimeMs: null,
      };
    }
    return {
      available: true,
      contextTimeSeconds: timestamp.contextTime,
      performanceTimeMs: timestamp.performanceTime,
    };
  } catch {
    return {
      available: false,
      contextTimeSeconds: null,
      performanceTimeMs: null,
    };
  }
}

/**
 * 出力遅延を1回だけ適用する。未対応なら補正0（二重加算しない）。
 */
export function outputLatencySeconds(support: OutputTimestampSupport): number {
  if (
    !support.available ||
    support.performanceTimeMs === null ||
    support.contextTimeSeconds === null
  ) {
    return 0;
  }
  return Math.max(
    0,
    support.performanceTimeMs / 1000 - support.contextTimeSeconds
  );
}
