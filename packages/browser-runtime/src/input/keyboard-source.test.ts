import { describe, expect, it } from "vitest";

import {
  emitKey,
  FakeEventTarget,
} from "../../../../tests/support/dom-events.ts";
import { createKeyboardSource } from "./keyboard-source.ts";
import type { RawInput } from "./pointer-source.ts";

function setup() {
  const inputs: RawInput[] = [];
  const windowHost = new FakeEventTarget();
  const dispose = createKeyboardSource({
    emit: (input) => inputs.push(input),
    windowHost,
  });
  return { dispose, inputs, windowHost };
}

describe("キーボード入力源", () => {
  it("repeat の keydown を出さない", () => {
    const { dispose, inputs, windowHost } = setup();

    emitKey(windowHost, "keydown", "Space", 10);
    emitKey(windowHost, "keydown", "Space", 20, true);
    emitKey(windowHost, "keyup", "Space", 30);
    dispose();

    expect(inputs.map((input) => input.kind)).toEqual(["press", "release"]);
  });

  it("code も key も無いイベントを無視する", () => {
    const { dispose, inputs, windowHost } = setup();

    windowHost.emit("keydown", { timeStamp: 10 });
    windowHost.emit("keyup", { timeStamp: 20, key: "" });
    dispose();

    expect(inputs).toEqual([]);
  });
});
