import type { ServerMonoMs } from "@morse/domain";

export interface RoundScheduleInput {
  readonly epoch: number;
  readonly nowServerMonoMs: number;
  /** commitの準備に必要な最小余裕。開始がこれ未満なら実行しない。 */
  readonly preparationMarginMs: number;
  readonly startsAtServerMonoMs: number;
}

export type ScheduleCommitResult =
  | {
      readonly epoch: number;
      readonly ok: true;
      readonly startsAtServerMonoMs: ServerMonoMs;
    }
  | {
      readonly epoch: number;
      readonly error: "COMMIT_TOO_LATE";
      readonly ok: false;
    };

/** commit が予定開始に間に合うかを判定する。遅れた epoch は実行しない。 */
export function commitRoundSchedule(
  input: RoundScheduleInput
): ScheduleCommitResult {
  const lead = input.startsAtServerMonoMs - input.nowServerMonoMs;
  if (lead < input.preparationMarginMs) {
    return { epoch: input.epoch, error: "COMMIT_TOO_LATE", ok: false };
  }
  return {
    epoch: input.epoch,
    ok: true,
    startsAtServerMonoMs: input.startsAtServerMonoMs as ServerMonoMs,
  };
}

export interface CommittedSchedule {
  readonly epoch: number;
  readonly startsAtServerMonoMs: number;
}

/** commit 前の予約を拒否する。 */
export function assertScheduleCommitted(
  commit: CommittedSchedule | null
):
  | { readonly ok: true }
  | { readonly error: "AUDIO_PLAN_NOT_COMMITTED"; readonly ok: false } {
  return commit === null
    ? { error: "AUDIO_PLAN_NOT_COMMITTED", ok: false }
    : { ok: true };
}
