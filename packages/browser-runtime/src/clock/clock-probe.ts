import type { ClockSample } from "@morse/application";

/**
 * 往復標本から時計差とRTTを計算する。
 * serverMinusClient = ((t2-t1)+(t3-t4))/2、rtt = (t4-t1)-(t3-t2)。
 */
export function computeClockSample(
  t1: number,
  t2: number,
  t3: number,
  t4: number
): ClockSample {
  return {
    rttMs: t4 - t1 - (t3 - t2),
    serverMinusClientMs: (t2 - t1 + (t3 - t4)) / 2,
    t1,
    t2,
    t3,
    t4,
  };
}
