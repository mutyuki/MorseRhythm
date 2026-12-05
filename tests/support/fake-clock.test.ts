import { describe, expect, it } from "vitest";

import { createFixtureClient } from "../../packages/application/src/client/fixture-client.js";
import { asMonotonicMs } from "../../packages/application/src/ports/clock.js";
import { FakeClock } from "./fake-clock.js";
import { createSeededRandom } from "./seeded-random.js";

describe("FakeClock", () => {
  it("期限時刻に達したときだけ購読者を呼ぶ", () => {
    const clock = new FakeClock();
    const calls: string[] = [];
    clock.schedule(asMonotonicMs(clock.now() + 2000), () => calls.push("due"));

    clock.advance(1000);
    expect(calls).toEqual([]);

    clock.advance(1000);
    expect(calls).toEqual(["due"]);
    expect(clock.now()).toBe(2000);
  });

  it("advance(2000) で実時間を待たずに期限を発火し、1秒未満で終わる", () => {
    const clock = new FakeClock();
    let fired = 0;
    clock.schedule(asMonotonicMs(clock.now() + 2000), () => {
      fired += 1;
    });

    const startedAt = performance.now();
    clock.advance(2000);
    const elapsed = performance.now() - startedAt;

    expect(fired).toBe(1);
    expect(elapsed).toBeLessThan(1000);
  });

  it("単調性を守り、逆方向の setNow はエラーにする", () => {
    const clock = new FakeClock();
    clock.advance(500);

    expect(() => clock.setNow(100)).toThrow();
    expect(clock.now()).toBe(500);
  });

  it("保留タイマーが0件でも advance は例外にしない", () => {
    const clock = new FakeClock();
    expect(() => clock.advance(2000)).not.toThrow();
    expect(clock.now()).toBe(2000);
  });

  it("リセットは時刻を戻し、残りの期限は同じ遅延で維持する", () => {
    const clock = new FakeClock();
    let fired = 0;
    clock.schedule(asMonotonicMs(clock.now() + 2000), () => {
      fired += 1;
    });
    clock.advance(1000);

    clock.resetForTest();
    expect(clock.now()).toBe(0);
    expect(clock.pendingCount).toBe(1);

    clock.advance(1000);
    expect(fired).toBe(1);
  });
});

describe("seed 付き乱数", () => {
  it("同じseedから同じ列を作る", () => {
    const first = createSeededRandom("seed-a");
    const second = createSeededRandom("seed-a");

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      const firstValues = [
        first.random.next(),
        first.random.next(),
        first.random.next(),
      ];
      const secondValues = [
        second.random.next(),
        second.random.next(),
        second.random.next(),
      ];
      expect(firstValues).toEqual(secondValues);
      for (const value of firstValues) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(1);
      }
    }
  });

  it("異なるseedは異なる列になる", () => {
    const first = createSeededRandom("seed-a");
    const second = createSeededRandom("seed-b");

    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) {
      const firstValues = [0, 1, 2].map(() => first.random.next());
      const secondValues = [0, 1, 2].map(() => second.random.next());
      expect(firstValues).not.toEqual(secondValues);
    }
  });

  it("seed未指定は CONFIG_INCOMPLETE（暗黙の乱数を使わない）", () => {
    expect(createSeededRandom(null)).toEqual({
      error: "CONFIG_INCOMPLETE",
      ok: false,
    });
    expect(createSeededRandom("")).toEqual({
      error: "CONFIG_INCOMPLETE",
      ok: false,
    });
  });
});

describe("決定的な実行", () => {
  async function runScenario(seed: string) {
    const clock = new FakeClock();
    const random = createSeededRandom(seed);
    if (!random.ok) {
      throw new Error("seed が必要です");
    }
    const client = createFixtureClient({ clock });

    await client.actions.createRoom();
    clock.advance(1000 + Math.floor(random.random.next() * 1000));
    clock.advance(2000);
    await client.actions.leaveRoom();
    await client.actions.createRoom();
    clock.advance(1000);

    const view = client.getSnapshot();
    const result = {
      hash: JSON.stringify(view),
      revision: view.revision,
    };
    client.dispose();
    return result;
  }

  it("同じ設定・seed・コマンド列・偽時計前進で同じ revision と hash になる", async () => {
    const first = await runScenario("deterministic-seed");
    const second = await runScenario("deterministic-seed");

    expect(first.revision).toBe(second.revision);
    expect(first.hash).toBe(second.hash);
  });

  it("fixture の dispose で偽時計の保留タイマーが0件になる", () => {
    const clock = new FakeClock();
    const client = createFixtureClient({ clock });
    expect(clock.pendingCount).toBe(1);

    client.dispose();
    expect(clock.pendingCount).toBe(0);
  });
});
