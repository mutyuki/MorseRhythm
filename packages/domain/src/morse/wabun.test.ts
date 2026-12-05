import { describe, expect, it } from "vitest";

import { WABUN } from "./wabun.ts";

const SYMBOLS_ONLY = /^[.-]+$/u;

describe("和文モールス符号表", () => {
  it("JARLの主要な符号を持つ", () => {
    expect(WABUN.ア).toBe("--.--");
    expect(WABUN.ン).toBe(".-.-.");
    expect(WABUN["\u3099"]).toBe("..");
    expect(WABUN["\u309a"]).toBe("..--.");
    expect(WABUN.ー).toBe(".--.-");
  });

  it("符号は短点と長点だけで構成される", () => {
    for (const code of Object.values(WABUN)) {
      expect(code).toMatch(SYMBOLS_ONLY);
    }
  });
});
