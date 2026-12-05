import { describe, expect, it } from "vitest";

import { EXPECTED_NORMALIZED } from "../../../../tests/fixtures/morse-expectations.ts";
import { normalizeReading } from "./normalize-reading.ts";
import { createPattern } from "./pattern.ts";

const TIMING = { barUnits: 16, bpm: 120, minimumFrameUnits: 32 };

describe("読みの正規化", () => {
  it("全角カタカナ・ひらがな・小書き・半角を統一する", () => {
    for (const [input, expected] of Object.entries(EXPECTED_NORMALIZED)) {
      expect(normalizeReading(input)).toBe(expected);
    }
  });

  it("濁点・半濁点は独立した文字として扱う", () => {
    expect(normalizeReading("が")).toBe("カ\u3099");
    expect(normalizeReading("ぱ")).toBe("ハ\u309a");
  });

  it("半角カナとひらがなの同じ読みは同じPatternになる", () => {
    const halfWidth = createPattern("ｶﾞ", TIMING);
    const hiragana = createPattern("が", TIMING);

    expect(halfWidth).toEqual(hiragana);
  });
});
