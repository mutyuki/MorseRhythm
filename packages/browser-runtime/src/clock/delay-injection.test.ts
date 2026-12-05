import { describe, expect, it } from "vitest";

import { createDelayInjection } from "../../../../tests/support/delay-injection.ts";
import { buildClockModel } from "./clock-model.ts";
import { computeClockSample } from "./clock-probe.ts";

describe("遅延・フレーム落ちの注入", () => {
  it("フレーム落ちしても入力記録は変わらず、同期推定だけ更新する", () => {
    const injection = createDelayInjection({ downMs: 50, upMs: 50 });
    const recorded: number[] = [100, 200, 300];
    const before = buildClockModel(
      [
        computeClockSample(1000, 1150, 1150, 1200),
        computeClockSample(2000, 2150, 2150, 2200),
        computeClockSample(3000, 3150, 3150, 3200),
      ],
      { nowMs: 0 }
    );
    const dropped = injection.deliver(4000, -1);
    expect(dropped.dropped).toBe(true);
    expect(recorded).toEqual([100, 200, 300]);
    const after = buildClockModel(
      [
        computeClockSample(4000, 4150, 4150, 4200),
        computeClockSample(5000, 5150, 5150, 5200),
        computeClockSample(6000, 6150, 6150, 6200),
      ],
      { nowMs: 0 }
    );
    expect(after.quality).toBe("good");
    expect(before.quality).toBe("good");
  });
});
