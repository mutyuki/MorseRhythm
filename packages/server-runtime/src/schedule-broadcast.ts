export interface ScheduleReadiness {
  readonly audioPlanReady: boolean;
  readonly host: boolean;
  readonly roundPlanReady: boolean;
}

export interface ScheduleBroadcastOptions {
  readonly epoch: number;
  readonly marginMs: number;
  readonly nowMs: () => number;
  readonly startsAtServerMonoMs: number;
}

export type ScheduleBroadcast =
  | {
      readonly kind: "committed";
      readonly epoch: number;
      readonly startsAtServerMonoMs: number;
    }
  | {
      readonly kind: "invalidated";
      readonly epoch: number;
      readonly reason: "COMMIT_TOO_LATE" | "NOT_READY";
    };

/**
 * ホストのAudioPlanReadyと全参加者のRoundPlanReadyが揃ったら1回だけcommitする。
 * 開始に間に合わなければそのepochを無効化する。
 */
export function createScheduleBroadcaster(options: ScheduleBroadcastOptions): {
  readonly report: (readiness: ScheduleReadiness) => ScheduleBroadcast | null;
} {
  let reported: ScheduleBroadcast | null = null;
  return {
    report: (readiness) => {
      if (reported) {
        return reported;
      }
      if (
        !(
          readiness.host &&
          readiness.audioPlanReady &&
          readiness.roundPlanReady
        )
      ) {
        return null;
      }
      const lead = options.startsAtServerMonoMs - options.nowMs();
      reported =
        lead < options.marginMs
          ? {
              epoch: options.epoch,
              kind: "invalidated",
              reason: "COMMIT_TOO_LATE",
            }
          : {
              epoch: options.epoch,
              kind: "committed",
              startsAtServerMonoMs: options.startsAtServerMonoMs,
            };
      return reported;
    },
  };
}
