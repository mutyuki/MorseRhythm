export interface LatencyValues {
  readonly downMs: number;
  readonly jitterMs: number;
  readonly oneWayMs: number;
  readonly upMs: number;
}

export interface LatencyDiagnostics {
  readonly asymmetricErrorMs: number;
  readonly occurredDeltaMs: number;
  readonly receivedDeltaMs: number;
  readonly rttMs: number;
  readonly uncertaintyMs: number;
}

/**
 * 診断表示用の計算。採点入力には使わず、発生時刻と受信時刻の差を見せる。
 */
export function buildLatencyDiagnostics(
  values: LatencyValues,
  input: {
    readonly occurredDeltaMs: number;
    readonly occurredToReceivedMs: number;
    readonly uncertaintyMs: number;
  }
): LatencyDiagnostics {
  const rttMs = values.upMs + values.downMs + values.jitterMs;
  return {
    asymmetricErrorMs: Math.abs(values.downMs - values.upMs) / 2,
    occurredDeltaMs: input.occurredDeltaMs,
    receivedDeltaMs: input.occurredDeltaMs + input.occurredToReceivedMs,
    rttMs,
    uncertaintyMs: input.uncertaintyMs,
  };
}
