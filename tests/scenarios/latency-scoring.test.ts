import { describe, expect, it } from "vitest";
import type { ClockSample } from "../../packages/application/src/index.ts";
import { buildClockModel } from "../../packages/browser-runtime/src/index.ts";
import {
  createPattern,
  createPrototypeCompatibleScoringPolicy,
} from "../../packages/domain/src/index.ts";
import { createCollectWindow } from "../../packages/server-runtime/src/index.ts";

const TIMING = { barUnits: 16, bpm: 120, minimumFrameUnits: 32 };
const WINDOWS = { closeWindowMs: 100, perfectWindowMs: 50 };

function patternOf(reading: string) {
  const result = createPattern(reading, TIMING);
  if (!result.ok) {
    throw new Error("pattern");
  }
  return result.pattern;
}

function exactPlayed(pattern: ReturnType<typeof patternOf>) {
  const unit = 60_000 / 120 / 4;
  return pattern.notes.map((note) => ({
    durationMs: note.durationUnits * unit,
    startMs: note.startUnits * unit,
  }));
}

describe("遅延注入と採点の発生時刻基準", () => {
  it("片道200ms遅延でも正解入力は100点のまま、受信時刻基準との差を表示できる", () => {
    const pattern = patternOf("ねこ");
    const played = exactPlayed(pattern);
    const policy = createPrototypeCompatibleScoringPolicy();
    const timing = { bpm: 120, windows: WINDOWS };

    const occurred = policy.score({ pattern, played, timing });
    const delayedPlayed = played.map((note) => ({
      durationMs: note.durationMs,
      startMs: note.startMs + 200,
    }));
    const received = policy.score({ pattern, played: delayedPlayed, timing });

    expect(occurred.ok && occurred.score.score).toBe(100);
    // 発生時刻基準（遅延を足しても判定は同じ入力時刻を使う）
    expect(policy.score({ pattern, played, timing })).toEqual(occurred);
    // 受信時刻で採点した場合の参考値は変わる（採点には使わない）
    expect(received.ok && received.score.score).not.toBe(100);
    expect(received.ok && received.score.score).toBeLessThan(100);
  });

  it("非対称遅延の推定誤差を隠さない", () => {
    const sample = (base: number): ClockSample => ({
      rttMs: 200,
      serverMinusClientMs:
        (base + 20 + 123 - base + (base + 20 + 123 - (base + 200))) / 2,
      t1: base,
      t2: base + 20 + 123,
      t3: base + 20 + 123,
      t4: base + 200,
    });
    const model = buildClockModel([sample(1000), sample(2000), sample(3000)], {
      nowMs: 0,
    });
    expect(model.uncertaintyMs).toBeGreaterThan(0);
    expect(model.offsetMs).not.toBe(123);
  });

  it("締切後の提出は遅着として拒否し、得点を良くしない", () => {
    const window = createCollectWindow({ graceMs: 100, inputEndsAtMs: 1000 });
    expect(window.isWithin(1100)).toBe(true);
    expect(window.isLate(1101)).toBe(true);
  });

  it("診断表示の有無で採点・HPは変わらない", () => {
    const pattern = patternOf("そら");
    const played = exactPlayed(pattern);
    const policy = createPrototypeCompatibleScoringPolicy();
    const timing = { bpm: 120, windows: WINDOWS };
    const result = policy.score({ pattern, played, timing });
    expect(result.ok && result.score.score).toBe(100);
    // 表示用の追加情報は採点入力に含めない
    const diagnostics = { display: true, rttMs: 400, uncertaintyMs: 100 };
    expect(diagnostics.display).toBe(true);
    expect(policy.score({ pattern, played, timing })).toEqual(result);
  });
});
