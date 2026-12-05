import type { ScoringInput, ScoringResult } from "@morse/domain";
import { asScoringPolicyId, createPattern } from "@morse/domain";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../../tests/support/fake-clock.js";
import { createFixtureClient } from "./fixture-client.js";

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

  it("時計の前進を購読者へ流す", () => {
    const clock = new FakeClock();
    const client = createFixtureClient({ clock });
    let count = 0;

    client.subscribe(() => {
      count += 1;
    });
    clock.advance(1000);

    expect(count).toBe(1);
    expect(client.getSnapshot().revision).toBe(1);

    client.dispose();
  });

  it("dispose 後は通知せず、操作は DISPOSED、保留タイマーは0件", async () => {
    const clock = new FakeClock();
    const client = createFixtureClient({ clock });
    let count = 0;

    const stop = client.subscribe(() => {
      count += 1;
    });
    expect(clock.pendingCount).toBe(1);

    client.dispose();
    expect(clock.pendingCount).toBe(0);

    clock.advance(1000);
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

describe("fixture の採点ケース注入", () => {
  const pattern = createPattern("ねこ", {
    barUnits: 16,
    bpm: 120,
    minimumFrameUnits: 32,
  });
  if (!pattern.ok) {
    throw new Error("テスト譜面を作れません");
  }

  it("注入したPolicyへ入力と設定を渡して結果を返す", () => {
    const inputs: ScoringInput[] = [];
    const fixed: ScoringResult = {
      ok: true,
      score: {
        close: 0,
        extra: 0,
        judgments: [],
        miss: 0,
        perfect: 0,
        score: 42,
      },
    };
    const client = createFixtureClient({
      scoring: {
        case: {
          bpm: 120,
          pattern: pattern.pattern,
          windows: { closeWindowMs: 100, perfectWindowMs: 50 },
        },
        policy: {
          id: asScoringPolicyId("test-policy"),
          score: (input) => {
            inputs.push(input);
            return fixed;
          },
        },
      },
    });

    const result = client.submitTestPerformance([
      { durationMs: 125, startMs: 0 },
    ]);

    expect(result).toBe(fixed);
    expect(inputs).toHaveLength(1);
    expect(inputs[0]?.timing).toEqual({
      bpm: 120,
      windows: { closeWindowMs: 100, perfectWindowMs: 50 },
    });
    expect(inputs[0]?.pattern).toBe(pattern.pattern);

    client.dispose();
  });

  it("採点ケース未注入・dispose後は CONFIG_INVALID", () => {
    const plain = createFixtureClient();
    expect(plain.submitTestPerformance([])).toEqual({
      error: "CONFIG_INVALID",
      ok: false,
    });
    plain.dispose();

    const scored = createFixtureClient({
      scoring: {
        case: {
          bpm: 120,
          pattern: pattern.pattern,
          windows: { closeWindowMs: 100, perfectWindowMs: 50 },
        },
        policy: {
          id: asScoringPolicyId("test-policy"),
          score: () => ({
            ok: true,
            score: {
              close: 0,
              extra: 0,
              judgments: [],
              miss: 0,
              perfect: 0,
              score: 0,
            },
          }),
        },
      },
    });
    scored.dispose();
    expect(scored.submitTestPerformance([])).toEqual({
      error: "CONFIG_INVALID",
      ok: false,
    });
  });
});
