import { describe, expect, it } from "vitest";
import {
  createPattern,
  normalizeReading,
  pickWords,
  UNIT_SECONDS,
} from "./morse";
import { judge, scorePerformance, totalScore } from "./scoring";
import { createTimeline, phaseAt } from "./timing";
import { WORDS } from "./words";

describe("和文モールスと100語", () => {
  it("短点1・長点3、符号内1・文字間3の比率を守る", () => {
    const pattern = createPattern("いむ");
    expect(
      pattern.notes.map(({ start, duration }) => [start, duration])
    ).toEqual([
      [0, 1],
      [2, 3],
      [8, 3],
    ]);
    expect(pattern.frameUnits).toBe(32);
  });
  it("既知の語をJARLの符号と照合できる", () => {
    expect(
      createPattern("ねこ")
        .notes.map((note) => (note.mark === "dot" ? "." : "-"))
        .join("")
    ).toBe("--.-----");
  });
  it("濁点・半濁点・小さい仮名・半角・ひらがなを統一する", () => {
    expect(normalizeReading("がぱっきゃー")).toBe("カ\u3099ハ\u309aツキヤー");
    expect(createPattern("ｶﾞ")).toEqual(createPattern("が"));
    expect(
      createPattern("が")
        .notes.slice(-2)
        .map((note) => note.duration)
    ).toEqual([1, 1]);
    expect(
      createPattern("ぱ")
        .notes.slice(-5)
        .map((note) => note.duration)
    ).toEqual([1, 1, 3, 3, 1]);
    expect(createPattern("ー").notes.map((note) => note.duration)).toEqual([
      1, 3, 3, 1, 3,
    ]);
  });
  it("空文字や未対応の読みを黙って省略しない", () => {
    expect(() => createPattern("")).toThrow();
    expect(() => createPattern("猫")).toThrow();
  });
  it("重複のない100語が30・40・30語に分かれ、4〜8秒で演奏できる", () => {
    expect(WORDS).toHaveLength(100);
    expect(new Set(WORDS.map((word) => word.id)).size).toBe(100);
    expect(new Set(WORDS.map((word) => word.text)).size).toBe(100);
    expect(new Set(WORDS.map((word) => word.reading)).size).toBe(100);
    expect(
      ["easy", "normal", "hard"].map(
        (level) => WORDS.filter((word) => word.difficulty === level).length
      )
    ).toEqual([30, 40, 30]);
    for (const word of WORDS) {
      const pattern = createPattern(word.reading);
      expect(pattern.frameUnits % 16).toBe(0);
      expect(pattern.frameUnits * UNIT_SECONDS).toBeGreaterThanOrEqual(4);
      expect(pattern.frameUnits * UNIT_SECONDS).toBeLessThanOrEqual(8);
    }
  });
  it("指定難易度から5語を重複なしで選び、元データを変更しない", () => {
    const before = WORDS.map((word) => word.id);
    for (const level of ["easy", "normal", "hard"] as const) {
      const chosen = pickWords(WORDS, level, () => 0.5);
      expect(chosen).toHaveLength(5);
      expect(new Set(chosen.map((word) => word.id)).size).toBe(5);
      expect(chosen.every((word) => word.difficulty === level)).toBe(true);
    }
    expect(WORDS.map((word) => word.id)).toEqual(before);
  });
});

describe("共通時計と進行", () => {
  it("最初の4拍カウント後、お手本の直後に同じ長さの演奏へ進む", () => {
    const clock = createTimeline(createPattern("ねこ"));
    expect(clock.exampleAt).toBe(2);
    expect(clock.performAt - clock.exampleAt).toBe(
      clock.endAt - clock.performAt
    );
    expect(clock.performAt).toBe(clock.exampleAt + clock.frame);
    expect(phaseAt(0, clock)).toBe("count");
    expect(phaseAt(clock.exampleAt, clock)).toBe("example");
    expect(phaseAt(clock.performAt - 0.001, clock)).toBe("example");
    expect(phaseAt(clock.performAt, clock)).toBe("perform");
    expect(phaseAt(clock.endAt, clock)).toBe("done");
  });
  it("練習速度を変えても音と進行の比率を変えない", () => {
    const pattern = createPattern("さくら");
    const normal = createTimeline(pattern);
    const slow = createTimeline(pattern, 0.75);
    expect(slow.endAt).toBeCloseTo(normal.endAt / 0.75);
    expect(slow.unit).toBeCloseTo(UNIT_SECONDS / 0.75);
    expect(slow.performAt).toBe(slow.exampleAt + slow.frame);
    expect(phaseAt(slow.performAt, slow)).toBe("perform");
  });
});

describe("タイミングと長さの採点", () => {
  const pattern = createPattern("ねこ");
  const exact = pattern.notes.map((note) => ({
    start: note.start * UNIT_SECONDS,
    duration: note.duration * UNIT_SECONDS,
  }));
  it("正解データ自身を100点と判定する", () => {
    const score = scorePerformance(pattern, exact, UNIT_SECONDS);
    expect(score.score).toBe(100);
    expect(score.perfect).toBe(pattern.notes.length);
  });
  it("50ms・100msの境界を含めて判定し、押下と長さの両方を評価する", () => {
    expect(judge(0.05, -0.05)).toBe("perfect");
    expect(judge(0.051, 0)).toBe("close");
    expect(judge(-0.1, 0.1)).toBe("close");
    expect(judge(0, 0.101)).toBe("miss");
  });
  it("無入力は0点で、すべて押し忘れになる", () => {
    const score = scorePerformance(pattern, [], UNIT_SECONDS);
    expect(score.score).toBe(0);
    expect(score.miss).toBe(exact.length);
    expect(score.extra).toBe(0);
  });
  it("途中の1音が抜けても、後続の音を正しく照合する", () => {
    const score = scorePerformance(
      pattern,
      exact.filter((_, index) => index !== 2),
      UNIT_SECONDS
    );
    expect(score.perfect).toBe(exact.length - 1);
    expect(score.miss).toBe(1);
    expect(score.extra).toBe(0);
  });
  it("余分な入力で減点し、正解音は維持する", () => {
    const score = scorePerformance(
      pattern,
      [...exact, { start: 3.9, duration: 0.05 }],
      UNIT_SECONDS
    );
    expect(score.perfect).toBe(exact.length);
    expect(score.extra).toBe(1);
    expect(score.score).toBeLessThan(100);
  });
  it("入力時刻だけを補正し、実演の記録を変更しない", () => {
    const delayed = exact.map((note) => ({
      ...note,
      start: note.start + 0.15,
    }));
    expect(scorePerformance(pattern, delayed, UNIT_SECONDS, 150).score).toBe(
      100
    );
    expect(delayed[0].start).toBe(0.15);
    expect(scorePerformance(pattern, delayed, UNIT_SECONDS).score).toBeLessThan(
      100
    );
  });
  it("長押しの長さも比較する", () => {
    const tooLong = exact.map((note) => ({
      ...note,
      duration: note.duration + 0.15,
    }));
    expect(scorePerformance(pattern, tooLong, UNIT_SECONDS).score).toBe(0);
  });
  it("合計は現在の5件から計算するため再挑戦で加算されない", () => {
    const score = scorePerformance(pattern, exact, UNIT_SECONDS);
    const rounds = Array.from({ length: 5 }, (_, index) => ({
      wordId: `${index}`,
      played: exact,
      score,
    }));
    expect(totalScore(rounds)).toBe(500);
    rounds[2] = { ...rounds[2], score: { ...score, score: 50 } };
    expect(totalScore(rounds)).toBe(450);
  });
});
