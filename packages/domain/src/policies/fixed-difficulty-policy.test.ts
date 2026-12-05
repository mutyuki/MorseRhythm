import { describe, expect, it } from "vitest";

import { createFixedDifficultyPolicy } from "./fixed-difficulty-policy.js";

describe("FixedDifficultyPolicy", () => {
  it("演奏枠から難易度を決める（32=easy、48=normal）", () => {
    const policy = createFixedDifficultyPolicy();

    expect(
      policy.difficultyFor({ pattern: { frameUnits: 32 }, roundIndex: 0 })
    ).toBe("easy");
    expect(
      policy.difficultyFor({ pattern: { frameUnits: 48 }, roundIndex: 0 })
    ).toBe("normal");
  });

  it("進行しても難易度を変えない", () => {
    const policy = createFixedDifficultyPolicy();
    const later = policy.difficultyFor({
      pattern: { frameUnits: 32 },
      roundIndex: 19,
    });
    const first = policy.difficultyFor({
      pattern: { frameUnits: 32 },
      roundIndex: 0,
    });

    expect(later).toBe(first);
    expect(later).toBe("easy");
  });
});
