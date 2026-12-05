import type { CommittedSchedule } from "@morse/application";
import { assertScheduleCommitted } from "@morse/application";
import type { AccompanimentPlan } from "@morse/domain";
import type { ScheduledClick } from "./audio-plan.ts";
import { buildAudioSchedule } from "./audio-plan.ts";
import type { SoundMap } from "./sound-map.ts";

export interface ScheduleTarget {
  readonly cancelAll: () => void;
  readonly schedule: (click: ScheduledClick, sounds: SoundMap) => void;
}

export interface ScheduleCommitter {
  readonly commit: (schedule: CommittedSchedule) => void;
  readonly currentEpoch: () => number | null;
  /** commit 後のみ予約する。未commitは AUDIO_PLAN_NOT_COMMITTED。 */
  readonly reserve: (
    plan: AccompanimentPlan,
    options: { readonly bpm: number; readonly startsAtAudioSeconds: number },
    sounds: SoundMap
  ) =>
    | { readonly ok: true }
    | { readonly error: "AUDIO_PLAN_NOT_COMMITTED"; readonly ok: false };
}

/** epoch のcommitと予約を分離し、古いepochの音を取消す。 */
export function createScheduleCommitter(
  target: ScheduleTarget
): ScheduleCommitter {
  let committed: CommittedSchedule | null = null;

  return {
    commit: (schedule) => {
      if (committed && committed.epoch !== schedule.epoch) {
        target.cancelAll();
      }
      committed = schedule;
    },
    currentEpoch: () => committed?.epoch ?? null,
    reserve: (plan, options, sounds) => {
      const allowed = assertScheduleCommitted(committed);
      if (!allowed.ok) {
        return allowed;
      }
      for (const click of buildAudioSchedule(plan, options)) {
        target.schedule(click, sounds);
      }
      return { ok: true };
    },
  };
}
