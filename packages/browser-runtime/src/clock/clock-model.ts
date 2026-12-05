import type { ClockModel, ClockSample } from "@morse/application";

export interface BuildClockModelOptions {
  readonly clockModelId?: string;
  readonly nowMs: number;
  readonly validityMs?: number;
}

function median(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
    : (sorted[middle] ?? 0);
}

/**
 * 低RTT標本群を選び、外れ値を除いてオフセットと不確かさを推定する。
 * 標本が少ないときは「同期不足」として不確かさを最大にする。
 */
export function buildClockModel(
  samples: readonly ClockSample[],
  options: BuildClockModelOptions
): ClockModel {
  const clockModelId = options.clockModelId ?? "clock-1";
  const validUntilMs = options.nowMs + (options.validityMs ?? 30_000);

  if (samples.length < 3) {
    return {
      clockModelId,
      offsetMs: samples[0]?.serverMinusClientMs ?? 0,
      quality: "insufficient",
      uncertaintyMs: Number.POSITIVE_INFINITY,
      validUntilMs,
    };
  }

  const sortedByRtt = [...samples].sort((a, b) => a.rttMs - b.rttMs);
  const lowCount = Math.max(3, Math.ceil(sortedByRtt.length / 2));
  const lowRtt = sortedByRtt.slice(0, lowCount);
  const offsetMedian = median(
    lowRtt.map((sample) => sample.serverMinusClientMs)
  );

  // 低RTT群の中でも中央から大きく外れた標本を除く。
  const filtered = lowRtt.filter(
    (sample) =>
      Math.abs(sample.serverMinusClientMs - offsetMedian) <=
      Math.max(10, sample.rttMs / 2)
  );
  const used = filtered.length > 0 ? filtered : lowRtt;
  const offsets = used.map((sample) => sample.serverMinusClientMs);
  const offset = median(offsets);
  const spread = Math.max(...offsets) - Math.min(...offsets);
  const minRtt = Math.min(...used.map((sample) => sample.rttMs));
  const uncertainty = Math.max(minRtt / 2, spread / 2);

  return {
    clockModelId,
    offsetMs: offset,
    quality: "good",
    uncertaintyMs: uncertainty,
    validUntilMs,
  };
}

export interface RoundClock {
  readonly clockModelId: string;
  readonly model: ClockModel;
  /** 端末単調時刻をサーバー単調時刻へ変換する（開始前に固定）。 */
  readonly toServerMs: (clientMonoMs: number) => number;
}

/** ラウンド開始時にモデルを固定する。演奏中の再同期では差し替えない。 */
export function freezeRoundClock(model: ClockModel): RoundClock {
  return {
    clockModelId: model.clockModelId,
    model,
    toServerMs: (clientMonoMs) => clientMonoMs + model.offsetMs,
  };
}
