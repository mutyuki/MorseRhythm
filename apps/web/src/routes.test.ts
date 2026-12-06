import { describe, expect, it } from "vitest";

import { parseRoute } from "./routes.ts";

describe("最小ルータ", () => {
  it("/・/join・/join/:roomCode・/adminを判定する", () => {
    expect(parseRoute("/")).toEqual({ name: "home" });
    expect(parseRoute("/admin")).toEqual({ name: "admin" });
    expect(parseRoute("/join")).toEqual({ name: "join", roomCode: "" });
    expect(parseRoute("/join/")).toEqual({ name: "join", roomCode: "" });
    expect(parseRoute("/join/ABC123")).toEqual({
      name: "join",
      roomCode: "ABC123",
    });
  });

  it("前後空白や全角英数字を正規化し、未知パスや不正コードはnotFound", () => {
    expect(parseRoute("/join/TEST01/")).toEqual({
      name: "join",
      roomCode: "TEST01",
    });
    expect(parseRoute("/join/%20play01%20")).toEqual({
      name: "join",
      roomCode: "PLAY01",
    });
    expect(parseRoute("/join/ＰＬＡＹ０１")).toEqual({
      name: "join",
      roomCode: "PLAY01",
    });
    expect(parseRoute("/join/%E0%A4%A")).toEqual({ name: "notFound" });
    expect(parseRoute("/join/ABC/extra")).toEqual({ name: "notFound" });
    expect(parseRoute("/unknown")).toEqual({ name: "notFound" });
  });
});
