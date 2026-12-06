import { describe, expect, it } from "vitest";

import { createPattern } from "../morse/pattern.ts";
import { scorePerformance } from "./score-performance.ts";

const TIMING = { barUnits: 16, bpm: 120, minimumFrameUnits: 32 };
const WINDOWS = { closeWindowMs: 100, perfectWindowMs: 50 };
const UNIT_MS = 125;

const pattern = createPattern("ねこ", TIMING);
if (!pattern.ok) {
  throw new Error("テスト譜面を作れません");
}
const NOTES = pattern.pattern.notes;
const exact = NOTES.map((note) => ({
  durationMs: note.durationUnits * UNIT_MS,
  startMs: note.startUnits * UNIT_MS,
}));

const scoring = {
  bpm: 120,
  windows: WINDOWS,
};

describe("演奏の採点", () => {
  it("正解データ自身は全音perfectで100点", () => {
    const result = scorePerformance({
      pattern: pattern.pattern,
      played: exact,
      timing: scoring,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.score).toBe(100);
      expect(result.score.perfect).toBe(NOTES.length);
      expect(result.score.miss).toBe(0);
      expect(result.score.extra).toBe(0);
    }
  });

  it("途中の1音が抜けても後続の対応がずれない", () => {
    const played = exact.filter((_, index) => index !== 2);
    const result = scorePerformance({
      pattern: pattern.pattern,
      played,
      timing: scoring,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.perfect).toBe(NOTES.length - 1);
      expect(result.score.miss).toBe(1);
      expect(result.score.extra).toBe(0);
      const missed = result.score.judgments.find(
        (judgment) => judgment.verdict === "miss"
      );
      expect(missed?.noteIndex).toBe(2);
    }
  });

  it("余分な入力は減点し、正解音の判定は維持する", () => {
    const played = [...exact, { durationMs: 50, startMs: 3900 }];
    const result = scorePerformance({
      pattern: pattern.pattern,
      played,
      timing: scoring,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.perfect).toBe(NOTES.length);
      expect(result.score.extra).toBe(1);
      expect(result.score.score).toBeLessThan(100);
    }
  });

  it("空演奏は0点で全音miss", () => {
    const result = scorePerformance({
      pattern: pattern.pattern,
      played: [],
      timing: scoring,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.score).toBe(0);
      expect(result.score.miss).toBe(NOTES.length);
      expect(result.score.extra).toBe(0);
    }
  });

  it("開始だけ補正し、保持時間へ二重適用しない", () => {
    const delayed = exact.map((note) => ({
      ...note,
      startMs: note.startMs + 150,
    }));

    const corrected = scorePerformance({
      pattern: pattern.pattern,
      played: delayed,
      timing: { ...scoring, offsetMs: 150 },
    });
    const uncorrected = scorePerformance({
      pattern: pattern.pattern,
      played: delayed,
      timing: scoring,
    });

    expect(corrected.ok && uncorrected.ok).toBe(true);
    if (corrected.ok && uncorrected.ok) {
      expect(corrected.score.score).toBe(100);
      expect(uncorrected.score.score).toBeLessThan(100);
    }
  });

  it("長押しの長さも比較する", () => {
    const tooLong = exact.map((note) => ({
      ...note,
      durationMs: note.durationMs + 300,
    }));
    const result = scorePerformance({
      pattern: pattern.pattern,
      played: tooLong,
      timing: scoring,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.score).toBe(0);
    }
  });

  it("スマホの短タップ(30ms)や自然な長押し(250ms/500ms)はperfectになる", () => {
    const mobilePlayed = NOTES.map((note, index) => {
      const dashDurationMs = index % 2 === 0 ? 250 : 500;
      return {
        durationMs: note.mark === "dot" ? 30 : dashDurationMs,
        startMs: note.startUnits * UNIT_MS,
      };
    });
    const result = scorePerformance({
      pattern: pattern.pattern,
      played: mobilePlayed,
      timing: scoring,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.score).toBe(100);
      expect(result.score.perfect).toBe(NOTES.length);
      expect(result.score.miss).toBe(0);
      expect(result.score.extra).toBe(0);
    }
  });

  it("短点と長点を取り違えた演奏はmissになる", () => {
    const swapped = NOTES.map((note) => ({
      durationMs: note.mark === "dot" ? 375 : 125,
      startMs: note.startUnits * UNIT_MS,
    }));
    const result = scorePerformance({
      pattern: pattern.pattern,
      played: swapped,
      timing: scoring,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.score).toBe(0);
      expect(result.score.miss).toBe(NOTES.length);
    }
  });

  it("余分な入力の減点は0.35倍に緩和され、1回の誤タップで致命傷にならない", () => {
    const fourNote = createPattern("は", TIMING);
    if (!fourNote.ok) {
      throw new Error("テスト譜面を作れません");
    }
    const base = fourNote.pattern.notes.map((note) => ({
      durationMs: note.durationUnits * UNIT_MS,
      startMs: note.startUnits * UNIT_MS,
    }));
    const withOneExtra = [...base, { durationMs: 40, startMs: 3000 }];
    const result = scorePerformance({
      pattern: fourNote.pattern,
      played: withOneExtra,
      timing: scoring,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.perfect).toBe(4);
      expect(result.score.extra).toBe(1);
      expect(result.score.score).toBe(91);
    }
  });

  it("空譜面は0除算せず EMPTY_PATTERN", () => {
    const result = scorePerformance({
      pattern: {
        frameUnits: 32,
        kana: "",
        notes: [],
        rests: [],
        units: 0,
      },
      played: exact,
      timing: scoring,
    });

    expect(result).toEqual({ error: "EMPTY_PATTERN", ok: false });
  });

  it("不正な設定は CONFIG_INVALID", () => {
    const cases = [
      { bpm: 0, windows: WINDOWS },
      { bpm: 120, windows: { closeWindowMs: 100, perfectWindowMs: 101 } },
      { bpm: Number.NaN, windows: WINDOWS },
      { bpm: 120, windows: { closeWindowMs: 0, perfectWindowMs: -1 } },
    ];

    for (const timing of cases) {
      expect(
        scorePerformance({ pattern: pattern.pattern, played: exact, timing })
      ).toEqual({ error: "CONFIG_INVALID", ok: false });
    }
  });

  it("得点は0〜100に丸めて収める", () => {
    const extras = Array.from({ length: 20 }, (_, index) => ({
      durationMs: 125,
      startMs: 10_000 + index * 1000,
    }));
    const result = scorePerformance({
      pattern: pattern.pattern,
      played: extras,
      timing: scoring,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.score).toBe(0);
    }
  });
});
