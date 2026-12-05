import { describe, expect, it } from "vitest";
import { buildClockModel, freezeRoundClock } from "./clock-model.ts";
import { computeClockSample } from "./clock-probe.ts";

const OFFSET = 123;

function symmetricSample(base: number, rtt = 100, offset = OFFSET) {
  const half = rtt / 2;
  return computeClockSample(
    base,
    base + half + offset,
    base + half + offset,
    base + rtt
  );
}

describe("時計同期", () => {
  it("対称100ms遅延でオフセット誤差±5ms以内、不確かさが誤差を下回らない", () => {
    const samples = [1000, 2000, 3000, 4000, 5000].map((base) =>
      symmetricSample(base)
    );
    const model = buildClockModel(samples, { nowMs: 10_000 });

    expect(Math.abs(model.offsetMs - OFFSET)).toBeLessThanOrEqual(5);
    expect(model.quality).toBe("good");
    expect(model.uncertaintyMs).toBeGreaterThanOrEqual(
      Math.abs(model.offsetMs - OFFSET)
    );
  });

  it("上下非対称（上り20ms/下り180ms）の誤差を隠さない", () => {
    const asymmetric = (base: number) =>
      computeClockSample(
        base,
        base + 20 + OFFSET,
        base + 20 + OFFSET,
        base + 200
      );
    expect(asymmetric(1000).serverMinusClientMs).toBeCloseTo(OFFSET - 80);
    const model = buildClockModel(
      [asymmetric(1000), asymmetric(2000), asymmetric(3000)],
      { nowMs: 0 }
    );
    expect(model.uncertaintyMs).toBeGreaterThan(0);
    expect(Math.abs(model.offsetMs - OFFSET)).toBeGreaterThan(5);
  });

  it("ジッター・外れ値を除き、低RTT群だけで推定する", () => {
    const samples = [
      symmetricSample(1000, 40),
      symmetricSample(2000, 40),
      symmetricSample(3000, 40),
      computeClockSample(4000, 4300 + 999, 4800 + 999, 9000),
    ];
    const model = buildClockModel(samples, { nowMs: 0 });
    expect(Math.abs(model.offsetMs - OFFSET)).toBeLessThanOrEqual(5);
  });

  it("標本1件は同期不足で不確かさ最大", () => {
    const model = buildClockModel([symmetricSample(1000)], { nowMs: 0 });
    expect(model.quality).toBe("insufficient");
    expect(model.uncertaintyMs).toBe(Number.POSITIVE_INFINITY);
  });

  it("ラウンド中は固定したモデルを使い、次ラウンドで差し替える", () => {
    const first = buildClockModel(
      [symmetricSample(1000), symmetricSample(2000), symmetricSample(3000)],
      { clockModelId: "clock-1", nowMs: 0 }
    );
    const round = freezeRoundClock(first);
    const second = buildClockModel(
      [
        symmetricSample(4000, 100, 200),
        symmetricSample(5000, 100, 200),
        symmetricSample(6000, 100, 200),
      ],
      { clockModelId: "clock-2", nowMs: 0 }
    );

    expect(round.clockModelId).toBe("clock-1");
    expect(round.toServerMs(1000)).toBe(1000 + first.offsetMs);
    const nextRound = freezeRoundClock(second);
    expect(nextRound.clockModelId).toBe("clock-2");
    expect(nextRound.model.offsetMs).not.toBe(first.offsetMs);
  });
});
