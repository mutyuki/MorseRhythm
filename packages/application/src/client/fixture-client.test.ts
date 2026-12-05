import { describe, expect, it } from "vitest";
import type { FixtureScheduler } from "./fixture-client.js";
import { createFixtureClient } from "./fixture-client.js";

interface FakeScheduler {
  readonly cancelCount: number;
  readonly pendingCount: number;
  readonly scheduler: FixtureScheduler;
  readonly tick: () => void;
}

function createFakeScheduler(): FakeScheduler {
  let callbacks: Array<() => void> = [];
  let cancelCount = 0;

  return {
    scheduler: {
      scheduleRepeating(callback) {
        callbacks.push(callback);
        return () => {
          cancelCount += 1;
          callbacks = [];
        };
      },
    },
    get pendingCount() {
      return callbacks.length;
    },
    get cancelCount() {
      return cancelCount;
    },
    tick: () => {
      for (const callback of [...callbacks]) {
        callback();
      }
    },
  };
}

describe("fixture クライアント", () => {
  it("テスト表示用の初期状態を返す", () => {
    const client = createFixtureClient();
    const view = client.getSnapshot();

    expect(view.isTestFixture).toBe(true);
    expect(view.phase).toBe("lobby");
    expect(view.roomId).toBeNull();
    expect(view.availability.createRoom).toBe(true);
    expect(view.boss.maxHp).toBe(1000);

    client.dispose();
  });

  it("1回の状態更新で購読者2人を各1回だけ呼ぶ", async () => {
    const client = createFixtureClient();
    const calls: string[] = [];

    client.subscribe(() => calls.push("a"));
    client.subscribe(() => calls.push("b"));

    const result = await client.actions.createRoom();

    expect(result.ok).toBe(true);
    expect(calls).toEqual(["a", "b"]);
    expect(client.getSnapshot().roomId).not.toBeNull();

    client.dispose();
  });

  it("片方の解除後は残りだけを呼び、二重解除で例外にならない", async () => {
    const client = createFixtureClient();
    const calls: string[] = [];

    const stopA = client.subscribe(() => calls.push("a"));
    client.subscribe(() => calls.push("b"));

    await client.actions.createRoom();
    calls.length = 0;

    stopA();
    stopA();

    await client.actions.leaveRoom();

    expect(calls).toEqual(["b"]);

    client.dispose();
  });

  it("同じリスナーを2回購読すると2回登録として扱う", async () => {
    const client = createFixtureClient();
    let count = 0;
    const listener = () => {
      count += 1;
    };

    client.subscribe(listener);
    client.subscribe(listener);

    await client.actions.createRoom();

    expect(count).toBe(2);

    client.dispose();
  });

  it("スケジューラの更新を購読者へ流す", () => {
    const fake = createFakeScheduler();
    const client = createFixtureClient({ scheduler: fake.scheduler });
    let count = 0;

    client.subscribe(() => {
      count += 1;
    });
    fake.tick();

    expect(count).toBe(1);
    expect(client.getSnapshot().revision).toBe(1);

    client.dispose();
  });

  it("dispose 後は通知せず、操作は DISPOSED、保留タイマーは0件", async () => {
    const fake = createFakeScheduler();
    const client = createFixtureClient({ scheduler: fake.scheduler });
    let count = 0;

    const stop = client.subscribe(() => {
      count += 1;
    });
    expect(fake.pendingCount).toBe(1);

    client.dispose();
    expect(fake.pendingCount).toBe(0);
    expect(fake.cancelCount).toBe(1);

    fake.tick();
    stop();
    const result = await client.actions.createRoom();

    expect(count).toBe(0);
    expect(result).toEqual({ ok: false, error: "DISPOSED" });

    const lateStop = client.subscribe(() => {
      count += 1;
    });
    lateStop();
    expect(count).toBe(0);
  });

  it("部屋作成後の操作可否とエラーコードを返す", async () => {
    const client = createFixtureClient();
    const created = client.getSnapshot();

    await client.actions.createRoom();
    const view = client.getSnapshot();

    expect(created.availability.createRoom).toBe(true);
    expect(view.availability.createRoom).toBe(false);
    expect(view.availability.leaveRoom).toBe(true);
    expect(view.availability.enableHostAudio).toBe(true);
    expect(view.connection).toBe("online");

    const audio = await client.actions.enableHostAudio();
    expect(audio).toEqual({ ok: false, error: "AUDIO_UNAVAILABLE" });

    const early = createFixtureClient();
    const start = await early.actions.startBattle();
    expect(start).toEqual({ ok: false, error: "INVALID_PHASE" });

    early.dispose();
    client.dispose();
  });
});
