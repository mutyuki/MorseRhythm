import { describe, expect, it } from "vitest";

import {
  emitKey,
  emitPointer,
  FakeEventTarget,
} from "../../../../tests/support/dom-events.ts";
import type { InputEdge } from "./input-adapter.ts";
import { createInputAdapter } from "./input-adapter.ts";

interface Harness {
  readonly adapter: ReturnType<typeof createInputAdapter>;
  readonly button: FakeEventTarget & {
    released: number[];
    captured: number[];
    releasePointerCapture: (pointerId: number) => void;
    setPointerCapture: (pointerId: number) => void;
  };
  readonly documentHost: FakeEventTarget;
  readonly edges: InputEdge[];
  readonly windowHost: FakeEventTarget;
}

function harness(now = 1000): Harness {
  const edges: InputEdge[] = [];
  const button = Object.assign(new FakeEventTarget(), {
    captured: [] as number[],
    released: [] as number[],
    releasePointerCapture(pointerId: number) {
      button.released.push(pointerId);
    },
    setPointerCapture(pointerId: number) {
      button.captured.push(pointerId);
    },
  });
  const windowHost = new FakeEventTarget();
  const documentHost = new FakeEventTarget();
  const adapter = createInputAdapter({
    button,
    documentHost,
    emit: (edge) => edges.push(edge),
    now: () => now,
    windowHost,
  });
  return { adapter, button, documentHost, edges, windowHost };
}

describe("入力アダプター", () => {
  it("pointerdown→pointerup で press/release を1件ずつ、昇順の sequence で記録する", () => {
    const { adapter, button, edges } = harness();

    emitPointer(button, "pointerdown", 7, 100);
    emitPointer(button, "pointerup", 7, 250);

    expect(edges.map((edge) => edge.kind)).toEqual(["press", "release"]);
    expect(edges.map((edge) => edge.sequence)).toEqual([1, 2]);
    expect(edges[0]?.occurredAtClientMonoMs).toBe(100);
    expect(edges[1]?.occurredAtClientMonoMs).toBe(250);
    expect(edges[0]?.clockQuality).toBe("monotonic");
    expect(edges[0]?.owner).toEqual({ kind: "pointer", pointerId: 7 });
    const press = edges[0]?.occurredAtClientMonoMs ?? 0;
    const release = edges[1]?.occurredAtClientMonoMs ?? 0;
    expect(release - press).toBe(150);
    expect(adapter.isHeld()).toBe(false);
    expect(button.captured).toEqual([7]);
  });

  it("押下中の別指の押下・解放を無視し、保持は1つのまま", () => {
    const { adapter, button, edges } = harness();

    emitPointer(button, "pointerdown", 1, 100);
    emitPointer(button, "pointerdown", 2, 120);
    emitPointer(button, "pointerup", 2, 130);
    expect(adapter.isHeld()).toBe(true);

    emitPointer(button, "pointerup", 1, 200);
    expect(edges.map((edge) => [edge.kind, edge.owner])).toEqual([
      ["press", { kind: "pointer", pointerId: 1 }],
      ["release", { kind: "pointer", pointerId: 1 }],
    ]);
  });

  it("重複した解放は1件だけ記録する", () => {
    const { button, edges } = harness();

    emitPointer(button, "pointerdown", 1, 100);
    emitPointer(button, "pointerup", 1, 200);
    emitPointer(button, "pointerup", 1, 210);
    emitPointer(button, "pointerup", 1, 220);

    expect(edges).toHaveLength(2);
  });

  it("キーリピートは押下1件だけ記録する", () => {
    const { edges, windowHost } = harness();

    emitKey(windowHost, "keydown", "Space", 10);
    emitKey(windowHost, "keydown", "Space", 20, true);
    emitKey(windowHost, "keydown", "Space", 30, true);
    emitKey(windowHost, "keyup", "Space", 40);

    expect(edges.map((edge) => edge.kind)).toEqual(["press", "release"]);
    expect(edges[0]?.occurredAtClientMonoMs).toBe(10);
    expect(edges[1]?.occurredAtClientMonoMs).toBe(40);
  });

  it("別キーの解放を無視する", () => {
    const { edges, windowHost } = harness();

    emitKey(windowHost, "keydown", "KeyA", 10);
    emitKey(windowHost, "keyup", "KeyB", 20);
    emitKey(windowHost, "keyup", "KeyA", 30);

    expect(edges.map((edge) => edge.owner)).toEqual([
      { kind: "key", code: "KeyA" },
      { kind: "key", code: "KeyA" },
    ]);
    expect(edges[1]?.occurredAtClientMonoMs).toBe(30);
  });

  it("pointercancel は cancel として記録し、release に変換しない", () => {
    const { adapter, button, edges } = harness();

    emitPointer(button, "pointerdown", 4, 100);
    emitPointer(button, "pointercancel", 4, 160);

    expect(edges.map((edge) => edge.kind)).toEqual(["press", "cancel"]);
    expect(edges[1]?.occurredAtClientMonoMs).toBe(160);
    expect(adapter.isHeld()).toBe(false);
  });

  it("ボタン外の解放を window で拾い、保持を残さない", () => {
    const { adapter, button, edges, windowHost } = harness();

    emitPointer(button, "pointerdown", 9, 100);
    emitPointer(windowHost, "pointerup", 9, 220);

    expect(edges.map((edge) => edge.kind)).toEqual(["press", "release"]);
    expect(edges[1]?.occurredAtClientMonoMs).toBe(220);
    expect(adapter.isHeld()).toBe(false);
  });

  it("visibilitychange(hidden) で保持を解除し cancel を記録する", () => {
    const { adapter, button, documentHost, edges } = harness(500);

    emitPointer(button, "pointerdown", 1, 100);
    documentHost.visibilityState = "hidden";
    documentHost.emit("visibilitychange");

    expect(edges.map((edge) => edge.kind)).toEqual(["press", "cancel"]);
    expect(edges[1]?.occurredAtClientMonoMs).toBe(500);
    expect(edges[1]?.clockQuality).toBe("fallback");
    expect(adapter.isHeld()).toBe(false);
  });

  it("blur で保持を解除し cancel を記録する", () => {
    const { adapter, button, edges, windowHost } = harness(600);

    emitPointer(button, "pointerdown", 2, 100);
    windowHost.emit("blur");

    expect(edges.map((edge) => edge.kind)).toEqual(["press", "cancel"]);
    expect(edges[1]?.occurredAtClientMonoMs).toBe(600);
    expect(adapter.isHeld()).toBe(false);
  });

  it("枠終了時に保持中なら枠末尾の時刻で解放し、次の枠へ持ち越さない", () => {
    const { adapter, button, edges } = harness();

    emitPointer(button, "pointerdown", 1, 100);
    adapter.endFrameAt(400 as never);
    adapter.endFrameAt(450 as never);
    expect(edges.map((edge) => edge.kind)).toEqual(["press", "release"]);
    expect(edges[1]?.occurredAtClientMonoMs).toBe(400);
    expect(adapter.isHeld()).toBe(false);

    emitPointer(button, "pointerdown", 1, 500);
    emitPointer(button, "pointerup", 1, 560);
    expect(edges.map((edge) => edge.sequence)).toEqual([1, 2, 3, 4]);
    expect(edges[3]?.occurredAtClientMonoMs).toBe(560);
  });

  it("枠末尾が押下より前なら押下時刻で切る", () => {
    const { adapter, button, edges } = harness();

    emitPointer(button, "pointerdown", 1, 700);
    adapter.endFrameAt(600 as never);

    expect(edges[1]?.occurredAtClientMonoMs).toBe(700);
  });

  it("イベント時刻が無いときは now を使い fallback とする", () => {
    const { button, edges } = harness(1234);

    emitPointer(button, "pointerdown", 1, 0);
    emitPointer(button, "pointerup", 1, 0);

    expect(edges[0]?.occurredAtClientMonoMs).toBe(1234);
    expect(edges[0]?.clockQuality).toBe("fallback");
  });

  it("dispose でリスナーを外し、保持中なら cancel を残す", () => {
    const { adapter, button, documentHost, edges, windowHost } = harness(800);

    emitPointer(button, "pointerdown", 1, 100);
    adapter.dispose();

    expect(edges.map((edge) => edge.kind)).toEqual(["press", "cancel"]);
    expect(adapter.isHeld()).toBe(false);
    expect(button.listenerCount("pointerdown")).toBe(0);
    expect(button.listenerCount("pointerup")).toBe(0);
    expect(windowHost.listenerCount("pointerup")).toBe(0);
    expect(windowHost.listenerCount("keydown")).toBe(0);
    expect(windowHost.listenerCount("blur")).toBe(0);
    expect(documentHost.listenerCount("visibilitychange")).toBe(0);
    expect(button.released).toEqual([1]);
  });

  it("採点・HP・勝敗の値を持たず、押下と解放を別々の入力として返す", () => {
    const { button, edges } = harness();

    emitPointer(button, "pointerdown", 1, 100);
    emitPointer(button, "pointerup", 1, 200);

    expect(Object.keys(edges[0] ?? {}).sort()).toEqual([
      "clockQuality",
      "kind",
      "occurredAtClientMonoMs",
      "owner",
      "sequence",
    ]);
    expect(edges).toHaveLength(2);
  });

  it("rAF に依存せず、記録時刻と件数がイベントだけで決まる", () => {
    const original = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = () => {
      throw new Error("rAF は使わない");
    };
    try {
      const { button, edges } = harness();
      emitPointer(button, "pointerdown", 1, 100);
      emitPointer(button, "pointerup", 1, 180);
      expect(edges).toHaveLength(2);
      expect(edges[1]?.occurredAtClientMonoMs).toBe(180);
    } finally {
      globalThis.requestAnimationFrame = original;
    }
  });
});
