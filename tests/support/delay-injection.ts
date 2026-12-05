/** テスト用の片道遅延・ジッター・フレーム落ちを注入する。 */
export interface DelayInjection {
  readonly deliver: (
    sentAtMs: number,
    payload: unknown
  ) => { readonly atMs: number; readonly dropped: boolean };
  readonly setJitterMs: (jitterMs: number) => void;
  readonly setOneWayMs: (upMs: number, downMs: number) => void;
}

export function createDelayInjection(options: {
  readonly downMs: number;
  readonly upMs: number;
}): DelayInjection {
  let up = options.upMs;
  let down = options.downMs;
  let jitter = 0;

  return {
    deliver: (sentAtMs, payload) => {
      const value = Number(payload);
      const dropped = Number.isFinite(value) && value < 0;
      const extra = jitter > 0 ? sentAtMs % (jitter + 1) : 0;
      return { atMs: sentAtMs + up + down + extra, dropped };
    },
    setJitterMs: (value) => {
      jitter = value;
    },
    setOneWayMs: (upValue, downValue) => {
      up = upValue;
      down = downValue;
    },
  };
}
