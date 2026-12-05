import { describe, expect, it } from "vitest";

import { createCommandQueue } from "./command-queue.ts";

describe("単一処理列", () => {
  it("enqueue の順に同期実行し、処理中の追加も同じ drain で扱う", () => {
    const queue = createCommandQueue<number>();
    const seen: number[] = [];
    queue.enqueue(1);
    queue.enqueue(2);
    queue.drain((value) => {
      seen.push(value);
      if (value === 1) {
        queue.enqueue(3);
      }
    });
    expect(seen).toEqual([1, 2, 3]);
    expect(queue.pending()).toBe(0);
  });

  it("drain 中の再入は外側の順序を壊さない", () => {
    const queue = createCommandQueue<string>();
    const seen: string[] = [];
    queue.enqueue("a");
    queue.enqueue("b");
    queue.drain((value) => {
      seen.push(value);
      queue.drain((inner) => seen.push(`inner:${inner}`));
    });
    expect(seen).toEqual(["a", "b"]);
  });
});
