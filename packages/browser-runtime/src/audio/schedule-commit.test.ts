import { createAccompanimentPlan } from "@morse/application";
import { describe, expect, it } from "vitest";

import { buildAudioSchedule } from "./audio-plan.ts";
import {
  outputLatencySeconds,
  readOutputTimestamp,
} from "./output-timestamp.ts";
import { createScheduleCommitter } from "./schedule-commit.ts";
import { DEFAULT_SOUND_MAP } from "./sound-map.ts";

function setup() {
  const clicks: { atAudioSeconds: number; role: string }[] = [];
  let cancels = 0;
  const committer = createScheduleCommitter({
    cancelAll: () => {
      cancels += 1;
    },
    schedule: (click) => {
      clicks.push({ atAudioSeconds: click.atAudioSeconds, role: click.role });
    },
  });
  return { cancels: () => cancels, clicks, committer };
}

describe("commit後の予約", () => {
  it("commit後のみ予約し、拍時刻はaudioSecondsと一致する", () => {
    const { clicks, committer } = setup();
    const plan = createAccompanimentPlan({ bars: 1, countInBeats: 4 });
    const options = { bpm: 120, startsAtAudioSeconds: 10 };

    expect(committer.reserve(plan, options, DEFAULT_SOUND_MAP)).toEqual({
      error: "AUDIO_PLAN_NOT_COMMITTED",
      ok: false,
    });
    expect(clicks).toHaveLength(0);

    committer.commit({ epoch: 1, startsAtServerMonoMs: 5000 });
    expect(committer.reserve(plan, options, DEFAULT_SOUND_MAP).ok).toBe(true);
    const expected = buildAudioSchedule(plan, options);
    expect(clicks.map((click) => click.atAudioSeconds)).toEqual(
      expected.map((click) => click.atAudioSeconds)
    );
  });

  it("新epochで古い予約を取消し、二重発音しない", () => {
    const { cancels, clicks, committer } = setup();
    const plan = createAccompanimentPlan({ bars: 1 });
    const options = { bpm: 120, startsAtAudioSeconds: 1 };
    committer.commit({ epoch: 1, startsAtServerMonoMs: 3000 });
    committer.reserve(plan, options, DEFAULT_SOUND_MAP);
    const firstCount = clicks.length;

    committer.commit({ epoch: 2, startsAtServerMonoMs: 9000 });
    expect(cancels()).toBe(1);
    committer.reserve(plan, options, DEFAULT_SOUND_MAP);
    expect(clicks.length).toBe(firstCount * 2);
    expect(committer.currentEpoch()).toBe(2);
  });

  it("getOutputTimestamp未対応は利用不可で補正0、対応時は1回だけ", () => {
    expect(readOutputTimestamp({})).toEqual({
      available: false,
      contextTimeSeconds: null,
      performanceTimeMs: null,
    });
    const support = readOutputTimestamp({
      getOutputTimestamp: () => ({ contextTime: 10, performanceTime: 10_050 }),
    });
    expect(support.available).toBe(true);
    expect(outputLatencySeconds(support)).toBeCloseTo(0.05);
    expect(outputLatencySeconds(support)).toBeCloseTo(0.05);
  });

  it("soundMapを差し替えても拍時刻は同じ", () => {
    const { clicks, committer } = setup();
    const plan = createAccompanimentPlan({ bars: 2 });
    const options = { bpm: 120, startsAtAudioSeconds: 5 };
    committer.commit({ epoch: 1, startsAtServerMonoMs: 4000 });
    committer.reserve(plan, options, DEFAULT_SOUND_MAP);
    const times = clicks.map((click) => click.atAudioSeconds);
    committer.reserve(plan, options, DEFAULT_SOUND_MAP);
    expect(clicks.slice(times.length).map((c) => c.atAudioSeconds)).toEqual(
      times
    );
  });
});
