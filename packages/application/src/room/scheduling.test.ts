import { asServerMonoMs } from "@morse/domain";
import { describe, expect, it } from "vitest";

import { assertScheduleCommitted, commitRoundSchedule } from "./scheduling.ts";

describe("将来時刻のcommit", () => {
  it("余裕があれば同じ開始時刻でcommitできる", () => {
    expect(
      commitRoundSchedule({
        epoch: 1,
        nowServerMonoMs: 1000,
        preparationMarginMs: 500,
        startsAtServerMonoMs: asServerMonoMs(2000),
      })
    ).toEqual({ epoch: 1, ok: true, startsAtServerMonoMs: 2000 });
  });

  it("開始が余裕未満ならCOMMIT_TOO_LATEで実行しない", () => {
    expect(
      commitRoundSchedule({
        epoch: 2,
        nowServerMonoMs: 1800,
        preparationMarginMs: 500,
        startsAtServerMonoMs: asServerMonoMs(2000),
      })
    ).toEqual({ epoch: 2, error: "COMMIT_TOO_LATE", ok: false });
  });

  it("commit前の予約はAUDIO_PLAN_NOT_COMMITTED", () => {
    expect(assertScheduleCommitted(null)).toEqual({
      error: "AUDIO_PLAN_NOT_COMMITTED",
      ok: false,
    });
    expect(
      assertScheduleCommitted({ epoch: 1, startsAtServerMonoMs: 2000 })
    ).toEqual({ ok: true });
  });
});
