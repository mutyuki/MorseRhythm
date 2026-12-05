import { describe, expect, it } from "vitest";

import { createScheduleBroadcaster } from "./schedule-broadcast.ts";

function setup(now: number, startsAt: number) {
  return createScheduleBroadcaster({
    epoch: 7,
    marginMs: 500,
    nowMs: () => now,
    startsAtServerMonoMs: startsAt,
  });
}

describe("ScheduleCommittedの配信", () => {
  it("全員準備完了で一度だけcommitし、二重には配信しない", () => {
    const broadcaster = setup(1000, 3000);
    const readiness = {
      audioPlanReady: true,
      host: true,
      roundPlanReady: true,
    };
    expect(broadcaster.report(readiness)?.kind).toBe("committed");
    expect(broadcaster.report(readiness)?.kind).toBe("committed");
    expect(
      broadcaster.report({
        audioPlanReady: false,
        host: true,
        roundPlanReady: true,
      })
    ).toEqual({ epoch: 7, kind: "committed", startsAtServerMonoMs: 3000 });
  });

  it("開始に間に合わなければepochを無効化する", () => {
    const broadcaster = setup(2800, 3000);
    expect(
      broadcaster.report({
        audioPlanReady: true,
        host: true,
        roundPlanReady: true,
      })
    ).toEqual({ epoch: 7, kind: "invalidated", reason: "COMMIT_TOO_LATE" });
  });
});
