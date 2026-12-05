import { describe, expect, it } from "vitest";
import type { SeatPlayer } from "./seat-states.js";
import { displayNameOf, seatLabel, seatStatus } from "./seat-states.js";

const player = (overrides: Partial<SeatPlayer> = {}): SeatPlayer => ({
  avatarShape: "circle",
  connection: "online",
  displayName: "あおい",
  includedInRound: true,
  pendingNextRound: false,
  playerId: "player-1234",
  ...overrides,
});

describe("席の状態", () => {
  it("切断 > 次問から > 今回対象外 > 通常の優先順", () => {
    expect(seatStatus(player({ connection: "offline" }))).toBe("disconnected");
    expect(seatStatus(player({ pendingNextRound: true }))).toBe("pending");
    expect(seatStatus(player({ includedInRound: false }))).toBe("excluded");
    expect(seatStatus(player())).toBe("normal");
    expect(
      seatStatus(
        player({
          connection: "offline",
          includedInRound: false,
          pendingNextRound: true,
        })
      )
    ).toBe("disconnected");
  });

  it("状態の文言を返す", () => {
    expect(seatLabel(player({ connection: "offline" }))).toBe("切断");
    expect(seatLabel(player({ pendingNextRound: true }))).toBe("次問から");
    expect(seatLabel(player({ includedInRound: false }))).toBe("今回対象外");
    expect(seatLabel(player())).toBe("");
  });

  it("12文字を超える名前は省略し、同名は末尾4文字を添える", () => {
    expect(displayNameOf(player({ displayName: "あ".repeat(13) }), [])).toBe(
      `${"あ".repeat(12)}…`
    );
    const all = [
      player({ displayName: "あおい", playerId: "player-ABCD" }),
      player({ displayName: "あおい", playerId: "player-WXYZ" }),
    ];
    const [first] = all;
    if (!first) {
      throw new Error("player");
    }
    expect(displayNameOf(first, all)).toBe("あおい（ABCD）");
  });
});
