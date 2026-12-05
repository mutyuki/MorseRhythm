import { describe, expect, it } from "vitest";

import { buildLatencyDiagnostics } from "./latency-diagnostics.ts";

describe("遅延診断の表示値", () => {
  it("片道200msの受信時刻ずれと発生時刻の差を別々に出す", () => {
    const diagnostics = buildLatencyDiagnostics(
      { downMs: 200, jitterMs: 0, oneWayMs: 200, upMs: 200 },
      { occurredDeltaMs: 0, occurredToReceivedMs: 200, uncertaintyMs: 100 }
    );
    expect(diagnostics.occurredDeltaMs).toBe(0);
    expect(diagnostics.receivedDeltaMs).toBe(200);
    expect(diagnostics.rttMs).toBe(400);
  });

  it("非対称（上り20/下り180）は誤差80msを表示し0にしない", () => {
    const diagnostics = buildLatencyDiagnostics(
      { downMs: 180, jitterMs: 0, oneWayMs: 100, upMs: 20 },
      { occurredDeltaMs: 0, occurredToReceivedMs: 180, uncertaintyMs: 90 }
    );
    expect(diagnostics.asymmetricErrorMs).toBe(80);
    expect(diagnostics.uncertaintyMs).toBe(90);
  });
});
