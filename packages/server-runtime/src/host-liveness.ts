export interface HostLivenessOptions {
  readonly now: () => number;
  readonly timeoutMs: number;
}

export interface HostLiveness {
  readonly check: (atMs: number) => {
    readonly detected: boolean;
    readonly detectedAtMs: number | null;
  };
  readonly heartbeat: (atMs: number) => void;
  readonly lastHeartbeatMs: () => number | null;
}

/**
 * ホストの心拍を監視する。タイムアウトは1回だけ検出し、
 * 検出時刻を診断用に保持する。
 */
export function createHostLiveness(options: HostLivenessOptions): HostLiveness {
  let last: number | null = null;
  let detectedAt: number | null = null;

  return {
    check: (atMs) => {
      if (detectedAt !== null) {
        return { detected: true, detectedAtMs: detectedAt };
      }
      if (last === null) {
        return { detected: false, detectedAtMs: null };
      }
      if (atMs - last < options.timeoutMs) {
        return { detected: false, detectedAtMs: null };
      }
      detectedAt = atMs;
      return { detected: true, detectedAtMs: detectedAt };
    },
    heartbeat: (atMs) => {
      last = atMs;
    },
    lastHeartbeatMs: () => last,
  };
}
