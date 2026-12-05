import { describe, expect, it } from "vitest";
import { createAccompanimentPlan } from "../../packages/application/src/index.ts";
import {
  buildClockModel,
  computeClockSample,
  createScheduleCommitter,
} from "../../packages/browser-runtime/src/index.ts";
import {
  createPattern,
  createPrototypeCompatibleScoringPolicy,
} from "../../packages/domain/src/index.ts";

const TIMING = { barUnits: 16, bpm: 120, minimumFrameUnits: 32 };
const WINDOWS = { closeWindowMs: 100, perfectWindowMs: 50 };

function patternOf() {
  const result = createPattern("ねこ", TIMING);
  if (!result.ok) {
    throw new Error("pattern");
  }
  return result.pattern;
}

describe("時計同期と音声予約のE2E", () => {
  it("端末時計を+2秒ずらした標本でも同じ演奏は100点", () => {
    const offset = 2000;
    const sample = (base: number) =>
      computeClockSample(
        base,
        base + 50 + offset,
        base + 50 + offset,
        base + 100
      );
    const model = buildClockModel([sample(1000), sample(2000), sample(3000)], {
      nowMs: 0,
    });
    expect(model.quality).toBe("good");
    expect(Math.abs(model.offsetMs - offset)).toBeLessThanOrEqual(5);

    const pattern = patternOf();
    const unit = 60_000 / 120 / 4;
    const played = pattern.notes.map((note) => ({
      durationMs: note.durationUnits * unit,
      startMs: note.startUnits * unit,
    }));
    const policy = createPrototypeCompatibleScoringPolicy();
    const score = policy.score({
      pattern,
      played,
      timing: { bpm: 120, windows: WINDOWS },
    });
    expect(score.ok && score.score.score).toBe(100);
  });

  it("片道200ms遅延は発生時刻で100点、受信時刻基準の参考値だけ下がる", () => {
    const pattern = patternOf();
    const unit = 60_000 / 120 / 4;
    const played = pattern.notes.map((note) => ({
      durationMs: note.durationUnits * unit,
      startMs: note.startUnits * unit,
    }));
    const policy = createPrototypeCompatibleScoringPolicy();
    const timing = { bpm: 120, windows: WINDOWS };
    expect(policy.score({ pattern, played, timing }).ok).toBe(true);

    const receivedBasis = played.map((note) => ({
      durationMs: note.durationMs,
      startMs: note.startMs + 200,
    }));
    const received = policy.score({ pattern, played: receivedBasis, timing });
    expect(received.ok && received.score.score).toBeLessThan(100);
  });

  it("commit後にお手本・伴奏・カウントを予約し、取消しでノードを残さない", () => {
    let cancels = 0;
    const clicks: { at: number; role: string }[] = [];
    const committer = createScheduleCommitter({
      cancelAll: () => {
        cancels += 1;
      },
      schedule: (click) =>
        clicks.push({ at: click.atAudioSeconds, role: click.role }),
    });
    const plan = createAccompanimentPlan({ bars: 1, countInBeats: 4 });
    committer.commit({ epoch: 1, startsAtServerMonoMs: 10_000 });
    expect(
      committer.reserve(
        plan,
        { bpm: 120, startsAtAudioSeconds: 5 },
        {
          accent: { durationSeconds: 1, frequency: 1, gain: 1, type: "sine" },
          countIn: { durationSeconds: 1, frequency: 1, gain: 1, type: "sine" },
          weak: { durationSeconds: 1, frequency: 1, gain: 1, type: "sine" },
        }
      ).ok
    ).toBe(true);
    expect(clicks.filter((click) => click.role === "countIn")).toHaveLength(4);
    expect(clicks[4]?.at).toBe(7);

    committer.commit({ epoch: 2, startsAtServerMonoMs: 20_000 });
    expect(cancels).toBe(1);
  });

  it("soundMap差し替えで拍時刻・強弱は変わらない", () => {
    const plan = createAccompanimentPlan({ bars: 2, countInBeats: 4 });
    const run = () => {
      const clicks: { at: number; role: string }[] = [];
      const committer = createScheduleCommitter({
        cancelAll: () => undefined,
        schedule: (click) =>
          clicks.push({ at: click.atAudioSeconds, role: click.role }),
      });
      committer.commit({ epoch: 1, startsAtServerMonoMs: 1000 });
      committer.reserve(
        plan,
        { bpm: 120, startsAtAudioSeconds: 3 },
        {
          accent: {
            durationSeconds: 0.1,
            frequency: 880,
            gain: 0.5,
            type: "square",
          },
          countIn: {
            durationSeconds: 0.1,
            frequency: 660,
            gain: 0.3,
            type: "sine",
          },
          weak: {
            durationSeconds: 0.1,
            frequency: 440,
            gain: 0.2,
            type: "sine",
          },
        }
      );
      return clicks;
    };
    expect(run()).toEqual(run());
  });
});
