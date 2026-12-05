import { describe, expect, it } from "vitest";

import { EXPECTED_PATTERNS } from "../../../../tests/fixtures/morse-expectations.js";
import { createPattern } from "./pattern.js";
import { unitsToMs } from "./timing.js";

const TIMING = {
  barUnits: 16,
  bpm: 120,
  minimumFrameUnits: 32,
};

function symbolsOf(pattern: {
  readonly notes: readonly { readonly mark: "dot" | "dash" }[];
}): string {
  return pattern.notes
    .map((note) => (note.mark === "dot" ? "." : "-"))
    .join("");
}

describe("Pattern 生成", () => {
  it.each(Object.entries(EXPECTED_PATTERNS))(
    "%s を参照実装と同じ符号・units・notes・休符にする",
    (reading, expected) => {
      const result = createPattern(reading, TIMING);

      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }

      const { pattern } = result;
      expect(pattern.kana).toBe(expected.kana);
      expect(pattern.units).toBe(expected.units);
      expect(pattern.frameUnits).toBe(expected.frameUnits);
      expect(symbolsOf(pattern)).toBe(expected.symbols);
      expect(
        pattern.notes.map((note) => [note.startUnits, note.durationUnits])
      ).toEqual(expected.notes);
      expect(
        pattern.rests.map((rest) => [rest.startUnits, rest.durationUnits])
      ).toEqual(expected.rests);
    }
  );

  it("「ねこ」は最小32単位の枠で、BPM120なら4秒", () => {
    const result = createPattern("ねこ", TIMING);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.pattern.frameUnits).toBe(32);
      expect(unitsToMs(result.pattern.frameUnits, 120)).toBe(4000);
    }
  });

  it("16単位を超える語は次の小節へ切り上げる", () => {
    const result = createPattern("がぱっきゃー", TIMING);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.pattern.units).toBe(103);
      expect(result.pattern.frameUnits).toBe(112);
      expect(result.pattern.frameUnits % TIMING.barUnits).toBe(0);
    }
  });

  it("枠は設定値から計算し、32/16を直書きしない", () => {
    const result = createPattern("いむ", {
      barUnits: 8,
      bpm: 120,
      minimumFrameUnits: 8,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.pattern.units).toBe(11);
      expect(result.pattern.frameUnits).toBe(16);
    }
  });

  it("Pattern は秒や画面座標を持たない", () => {
    const result = createPattern("ねこ", TIMING);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Object.keys(result.pattern).sort()).toEqual([
        "frameUnits",
        "kana",
        "notes",
        "rests",
        "units",
      ]);
      for (const note of result.pattern.notes) {
        expect(Object.keys(note).sort()).toEqual([
          "durationUnits",
          "mark",
          "startUnits",
        ]);
      }
    }
  });

  it("空読みを EMPTY_READING で拒否する", () => {
    for (const reading of ["", "   "]) {
      const result = createPattern(reading, TIMING);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors).toContainEqual({
          code: "EMPTY_READING",
          path: "reading",
        });
      }
    }
  });

  it("未対応文字を1文字でも含めば部分成功にせず拒否する", () => {
    const cases = [
      ["猫", "猫"],
      ["ねこ!", "!"],
      ["漢字", "漢"],
    ] as const;

    for (const [reading, character] of cases) {
      const result = createPattern(reading, TIMING);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors).toContainEqual({
          character,
          code: "UNSUPPORTED_CHARACTER",
          path: "reading",
        });
      }
    }
  });

  it("非有限・範囲外の設定を CONFIG_INVALID で拒否する", () => {
    const cases = [
      [{ barUnits: 16, bpm: 0, minimumFrameUnits: 32 }, "bpm"],
      [{ barUnits: 16, bpm: Number.NaN, minimumFrameUnits: 32 }, "bpm"],
      [{ barUnits: 16, bpm: 120, minimumFrameUnits: 0 }, "minimumFrameUnits"],
      [{ barUnits: 0, bpm: 120, minimumFrameUnits: 32 }, "barUnits"],
    ] as const;

    for (const [timing, path] of cases) {
      const result = createPattern("ねこ", timing);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors).toContainEqual({
          code: "CONFIG_INVALID",
          path,
        });
      }
    }
  });
});
