import { describe, expect, it } from "vitest";

import { createPattern } from "../morse/pattern.ts";
import {
  createFestivalScoringPolicy,
  FESTIVAL_SCORING_POLICY_ID,
} from "./festival-policy.ts";
import { createPrototypeCompatibleScoringPolicy } from "./prototype-compatible-policy.ts";

const TIMING = { barUnits: 16, bpm: 120, minimumFrameUnits: 32 };
const WINDOWS = { closeWindowMs: 100, perfectWindowMs: 50 };
const UNIT_MS = 125;

const patternResult = createPattern("ねこ", TIMING);
if (!patternResult.ok) {
  throw new Error("テスト譜面を作れません");
}
const PATTERN = patternResult.pattern;
const NOTES = PATTERN.notes;
const EXACT = NOTES.map((note) => ({
  durationMs: note.durationUnits * UNIT_MS,
  startMs: note.startUnits * UNIT_MS,
}));

const BASE_TIMING = {
  bpm: 120,
  windows: WINDOWS,
};

const festival = createFestivalScoringPolicy();
const prototype = createPrototypeCompatibleScoringPolicy();

describe("FestivalScoringPolicy (festival.v1)", () => {
  it("festival.v1 のIDを持ち決定的に採点する", () => {
    expect(festival.id).toBe(FESTIVAL_SCORING_POLICY_ID);
    expect(festival.id).toBe("festival.v1");

    const input = {
      pattern: PATTERN,
      played: EXACT,
      timing: BASE_TIMING,
    };
    expect(festival.score(input)).toEqual(festival.score(input));
  });

  it("全体が一律 +85ms 遅れた正確なリズムは自動補正で100点になる", () => {
    const delayed = EXACT.map((note) => ({
      ...note,
      startMs: note.startMs + 85,
    }));

    const festivalResult = festival.score({
      pattern: PATTERN,
      played: delayed,
      timing: BASE_TIMING,
    });
    const prototypeResult = prototype.score({
      pattern: PATTERN,
      played: delayed,
      timing: BASE_TIMING,
    });

    expect(festivalResult.ok && prototypeResult.ok).toBe(true);
    if (festivalResult.ok && prototypeResult.ok) {
      expect(festivalResult.score.score).toBe(100);
      expect(festivalResult.score.perfect).toBe(NOTES.length);
      expect(festivalResult.score.close).toBe(0);
      expect(festivalResult.score.miss).toBe(0);
      expect(festivalResult.score.extra).toBe(0);
      expect(prototypeResult.score.score).toBeLessThanOrEqual(50);
    }
  });

  it("一律の先行 (-45ms) も許容範囲内で吸収して100点になる", () => {
    const early = EXACT.map((note) => ({
      ...note,
      startMs: note.startMs - 45,
    }));

    const result = festival.score({
      pattern: PATTERN,
      played: early,
      timing: BASE_TIMING,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.score).toBe(100);
      expect(result.score.perfect).toBe(NOTES.length);
    }
  });

  it("自動補正の上下限 (-60..+110ms) を超える一律ずれは完全吸収せず減点する", () => {
    const tooLate = EXACT.map((note) => ({
      ...note,
      startMs: note.startMs + 170,
    }));
    const tooEarly = EXACT.map((note) => ({
      ...note,
      startMs: note.startMs - 120,
    }));

    const lateResult = festival.score({
      pattern: PATTERN,
      played: tooLate,
      timing: BASE_TIMING,
    });
    const earlyResult = festival.score({
      pattern: PATTERN,
      played: tooEarly,
      timing: BASE_TIMING,
    });

    expect(lateResult.ok && earlyResult.ok).toBe(true);
    if (lateResult.ok && earlyResult.ok) {
      // +170 - 110 = +60ms、-120 - (-60) = -60ms → いずれも close (0.65倍 = 65点)
      expect(lateResult.score.perfect).toBe(0);
      expect(lateResult.score.close).toBe(NOTES.length);
      expect(lateResult.score.score).toBe(65);
      expect(earlyResult.score.perfect).toBe(0);
      expect(earlyResult.score.close).toBe(NOTES.length);
      expect(earlyResult.score.score).toBe(65);
    }
  });

  it("明示的な offsetMs と残留ドリフトを二重適用せず合成する", () => {
    const shifted = EXACT.map((note) => ({
      ...note,
      startMs: note.startMs + 190,
    }));

    const result = festival.score({
      pattern: PATTERN,
      played: shifted,
      timing: { ...BASE_TIMING, offsetMs: 150 },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.score).toBe(100);
      expect(result.score.perfect).toBe(NOTES.length);
    }
  });

  it("1音目の -280ms プリ・アーム入力を extra に分裂させず二重減点しない", () => {
    const preArmed = EXACT.map((note, index) =>
      index === 0 ? { ...note, startMs: note.startMs - 280 } : note
    );

    const festivalResult = festival.score({
      pattern: PATTERN,
      played: preArmed,
      timing: BASE_TIMING,
    });
    const prototypeResult = prototype.score({
      pattern: PATTERN,
      played: preArmed,
      timing: BASE_TIMING,
    });

    expect(festivalResult.ok && prototypeResult.ok).toBe(true);
    if (festivalResult.ok && prototypeResult.ok) {
      expect(festivalResult.score.extra).toBe(0);
      expect(festivalResult.score.judgments[0]?.inputIndex).toBe(0);
      expect(festivalResult.score.judgments[0]?.verdict).toBe("miss");
      expect(festivalResult.score.perfect).toBe(NOTES.length - 1);
      expect(prototypeResult.score.extra).toBe(1);
      expect(festivalResult.score.score).toBeGreaterThan(
        prototypeResult.score.score
      );
    }
  });

  it("短点と長点を取り違えた演奏は補正されず 0 点になる", () => {
    const swapped = NOTES.map((note) => ({
      durationMs: note.mark === "dot" ? 375 : 125,
      startMs: note.startUnits * UNIT_MS + 80,
    }));

    const result = festival.score({
      pattern: PATTERN,
      played: swapped,
      timing: BASE_TIMING,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.score).toBe(0);
      expect(result.score.miss).toBe(NOTES.length);
    }
  });

  it("前後にブレる不安定なリズムは自動補正で隠されず減点される", () => {
    const jitterClose = EXACT.map((note, index) => ({
      ...note,
      startMs: note.startMs + (index % 2 === 0 ? -90 : 90),
    }));
    const jitterMiss = EXACT.map((note, index) => ({
      ...note,
      startMs: note.startMs + (index % 2 === 0 ? -130 : 130),
    }));

    const closeResult = festival.score({
      pattern: PATTERN,
      played: jitterClose,
      timing: BASE_TIMING,
    });
    const missResult = festival.score({
      pattern: PATTERN,
      played: jitterMiss,
      timing: BASE_TIMING,
    });

    expect(closeResult.ok && missResult.ok).toBe(true);
    if (closeResult.ok && missResult.ok) {
      expect(closeResult.score.perfect).toBe(0);
      expect(closeResult.score.close).toBe(NOTES.length);
      expect(closeResult.score.score).toBe(65);
      expect(missResult.score.score).toBe(0);
      expect(missResult.score.miss).toBe(NOTES.length);
    }
  });

  it("入力0件は 0 点で全音が未入力の miss になる", () => {
    const result = festival.score({
      pattern: PATTERN,
      played: [],
      timing: BASE_TIMING,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.score).toBe(0);
      expect(result.score.perfect).toBe(0);
      expect(result.score.close).toBe(0);
      expect(result.score.miss).toBe(NOTES.length);
      expect(result.score.extra).toBe(0);
      expect(
        result.score.judgments.every(
          (judgment) =>
            judgment.inputIndex === null && judgment.verdict === "miss"
        )
      ).toBe(true);
    }
  });

  it("一致が1音だけのときは自動オフセット補正を発動しない", () => {
    const [first] = EXACT;
    if (!first) {
      throw new Error("テスト譜面に音がありません");
    }
    const singleLate = [{ ...first, startMs: first.startMs + 85 }];

    const result = festival.score({
      pattern: PATTERN,
      played: singleLate,
      timing: BASE_TIMING,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.perfect).toBe(0);
      expect(result.score.close).toBe(1);
      expect(result.score.miss).toBe(NOTES.length - 1);
    }
  });

  it("空譜面と不正設定を安定エラーコードで拒否する", () => {
    expect(
      festival.score({
        pattern: {
          frameUnits: 32,
          kana: "",
          notes: [],
          rests: [],
          units: 0,
        },
        played: EXACT,
        timing: BASE_TIMING,
      })
    ).toEqual({ error: "EMPTY_PATTERN", ok: false });

    expect(
      festival.score({
        pattern: PATTERN,
        played: EXACT,
        timing: { bpm: 0, windows: WINDOWS },
      })
    ).toEqual({ error: "CONFIG_INVALID", ok: false });

    expect(
      festival.score({
        pattern: PATTERN,
        played: EXACT,
        timing: { bpm: 120, offsetMs: Number.NaN, windows: WINDOWS },
      })
    ).toEqual({ error: "CONFIG_INVALID", ok: false });
  });
});
