import { describe, expect, it } from "vitest";

import { checkStartConditions } from "./start-conditions.js";

describe("開始条件", () => {
  it("参加者1人以上・全員ready・音声readyで開始できる", () => {
    expect(
      checkStartConditions({
        audioReady: true,
        participants: [{ ready: true }, { ready: true }],
      })
    ).toEqual({ ok: true });
  });

  it("参加者0人は NOT_ENOUGH_PLAYERS", () => {
    expect(
      checkStartConditions({ audioReady: true, participants: [] })
    ).toEqual({ error: "NOT_ENOUGH_PLAYERS", ok: false });
  });

  it("1人でも未readyなら NOT_READY", () => {
    expect(
      checkStartConditions({
        audioReady: true,
        participants: [{ ready: true }, { ready: false }],
      })
    ).toEqual({ error: "NOT_READY", ok: false });
  });

  it("音声未準備は AUDIO_UNAVAILABLE", () => {
    expect(
      checkStartConditions({
        audioReady: false,
        participants: [{ ready: true }],
      })
    ).toEqual({ error: "AUDIO_UNAVAILABLE", ok: false });
  });
});
