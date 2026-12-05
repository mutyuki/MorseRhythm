import { describe, expect, it } from "vitest";

import { parseRoute } from "./routes.ts";

describe("最小ルータ", () => {
  it("/・/join/:roomCode・/adminを判定する", () => {
    expect(parseRoute("/")).toEqual({ name: "home" });
    expect(parseRoute("/admin")).toEqual({ name: "admin" });
    expect(parseRoute("/join/ABC123")).toEqual({
      name: "join",
      roomCode: "ABC123",
    });
  });

  it("末尾スラッシュを許し、未知パスはnotFound", () => {
    expect(parseRoute("/join/TEST01/")).toEqual({
      name: "join",
      roomCode: "TEST01",
    });
    expect(parseRoute("/unknown")).toEqual({ name: "notFound" });
    expect(parseRoute("/join/")).toEqual({ name: "notFound" });
  });
});
