import { describe, expect, it } from "vitest";

import { createHostLiveness } from "./host-liveness.ts";

describe("ホスト心拍", () => {
  it("タイムアウトを1回だけ検出し、検出時刻を保持する", () => {
    const liveness = createHostLiveness({ now: () => 0, timeoutMs: 1000 });
    liveness.heartbeat(100);
    expect(liveness.check(900)).toEqual({
      detected: false,
      detectedAtMs: null,
    });
    expect(liveness.check(1200)).toEqual({
      detected: true,
      detectedAtMs: 1200,
    });
    expect(liveness.check(5000)).toEqual({
      detected: true,
      detectedAtMs: 1200,
    });
    expect(liveness.lastHeartbeatMs()).toBe(100);
  });

  it("心拍が無ければ検出しない", () => {
    const liveness = createHostLiveness({ now: () => 0, timeoutMs: 1000 });
    expect(liveness.check(2000).detected).toBe(false);
  });
});
