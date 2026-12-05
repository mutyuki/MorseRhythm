import { describe, expect, it } from "vitest";

import { toPlayedNotes } from "./room-route.ts";

describe("入力エッジから採点用の押下・保持への変換", () => {
  it("press/release を対応付け、cancel は押下を捨てる", () => {
    const notes = toPlayedNotes([
      { kind: "press", occurredAtClientMonoMs: 100, sequence: 1 },
      { kind: "release", occurredAtClientMonoMs: 350, sequence: 2 },
      { kind: "press", occurredAtClientMonoMs: 400, sequence: 3 },
      { kind: "cancel", occurredAtClientMonoMs: 450, sequence: 4 },
      { kind: "press", occurredAtClientMonoMs: 500, sequence: 5 },
      { kind: "release", occurredAtClientMonoMs: 480, sequence: 6 },
    ] as never);

    expect(notes).toEqual([
      { durationMs: 250, startMs: 100 },
      { durationMs: 0, startMs: 500 },
    ]);
  });

  it("ClockModelのオフセットと入力窓開始で相対時刻へ変換する", () => {
    const notes = toPlayedNotes(
      [
        { kind: "press", occurredAtClientMonoMs: 1000, sequence: 1 },
        { kind: "release", occurredAtClientMonoMs: 1250, sequence: 2 },
      ] as never,
      { offsetMs: 500, windowStartMs: 1400 }
    );
    expect(notes).toEqual([{ durationMs: 250, startMs: 100 }]);
  });

  it("対応する press の無い release を無視する", () => {
    expect(
      toPlayedNotes([
        { kind: "release", occurredAtClientMonoMs: 100, sequence: 1 },
        { kind: "press", occurredAtClientMonoMs: 200, sequence: 2 },
      ] as never)
    ).toEqual([]);
  });
});
