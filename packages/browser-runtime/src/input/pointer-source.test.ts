import { describe, expect, it } from "vitest";

import {
  emitPointer,
  FakeEventTarget,
} from "../../../../tests/support/dom-events.ts";
import type { RawInput } from "./pointer-source.ts";
import { createPointerSource } from "./pointer-source.ts";

function setup() {
  const inputs: RawInput[] = [];
  const captured: number[] = [];
  const released: number[] = [];
  const button = Object.assign(new FakeEventTarget(), {
    releasePointerCapture(pointerId: number) {
      released.push(pointerId);
    },
    setPointerCapture(pointerId: number) {
      captured.push(pointerId);
    },
  });
  const windowHost = new FakeEventTarget();
  const dispose = createPointerSource({
    button,
    emit: (input) => inputs.push(input),
    windowHost,
  });
  return { button, captured, dispose, inputs, released, windowHost };
}

describe("pointer 入力源", () => {
  it("pointerdown で capture し、pointerup で release を出す", () => {
    const { button, captured, dispose, inputs } = setup();

    emitPointer(button, "pointerdown", 3, 100);
    emitPointer(button, "pointerup", 3, 180);
    dispose();

    expect(captured).toEqual([3]);
    expect(inputs).toEqual([
      {
        kind: "press",
        owner: { kind: "pointer", pointerId: 3 },
        timeStamp: 100,
      },
      {
        kind: "release",
        owner: { kind: "pointer", pointerId: 3 },
        timeStamp: 180,
      },
    ]);
  });

  it("pointerId の無いイベントを無視する", () => {
    const { button, dispose, inputs } = setup();

    button.emit("pointerdown", { timeStamp: 50 });
    dispose();

    expect(inputs).toEqual([]);
  });

  it("dispose で capture を解放し、window のリスナーも外す", () => {
    const { button, dispose, inputs, released, windowHost } = setup();

    emitPointer(button, "pointerdown", 5, 100);
    dispose();

    expect(released).toEqual([5]);
    expect(windowHost.listenerCount("pointerup")).toBe(0);
    expect(windowHost.listenerCount("pointercancel")).toBe(0);
    expect(inputs).toHaveLength(1);
  });
});
