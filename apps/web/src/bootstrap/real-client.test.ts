import type { ClockSample, GameView } from "@morse/application";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectRealClient,
  createClockSyncManager,
  createRealClient,
} from "./real-client.js";
import { createRealRoomSession } from "./real-room.js";

function sample(offsetMs: number, rttMs = 10): ClockSample {
  return {
    rttMs,
    serverMinusClientMs: offsetMs,
    t1: 0,
    t2: offsetMs + rttMs / 2,
    t3: offsetMs + rttMs / 2,
    t4: rttMs,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("HOST_SECRET と HTTP 403 エラー判別", () => {
  it("create_room時のみlocation.searchのhostKeyをx-host-secretヘッダーに載せる", async () => {
    vi.stubGlobal("location", { search: "?hostKey=booth-secret-123" });
    const fetchMock = vi.fn((_input: unknown, _init?: RequestInit) =>
      Promise.resolve(
        new Response(JSON.stringify({ error: "FORBIDDEN" }), { status: 403 })
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      connectRealClient({ origin: "http://127.0.0.1:8787", role: "host" })
    ).rejects.toThrow("403");

    const hostHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<
      string,
      string
    >;
    expect(hostHeaders["x-host-secret"]).toBe("booth-secret-123");

    fetchMock.mockClear();
    await expect(
      connectRealClient({
        origin: "http://127.0.0.1:8787",
        role: "participant",
        roomCode: "ROOM1",
      })
    ).rejects.toThrow("403");

    const participantHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<
      string,
      string
    >;
    expect(participantHeaders["x-host-secret"]).toBeUndefined();
  });

  it("hostKeyが空文字・空白のみのときはx-host-secretを送らない", async () => {
    vi.stubGlobal("location", { search: "?hostKey=%20%20" });
    const fetchMock = vi.fn((_input: unknown, _init?: RequestInit) =>
      Promise.resolve(
        new Response(JSON.stringify({ error: "FORBIDDEN" }), { status: 403 })
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    let caught: unknown = null;
    try {
      await connectRealClient({
        origin: "http://127.0.0.1:8787",
        role: "host",
      });
    } catch (error) {
      caught = error;
    }

    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<
      string,
      string
    >;
    expect(headers["x-host-secret"]).toBeUndefined();
    expect(caught).toBeInstanceOf(Error);
    expect((caught as { status?: number }).status).toBe(403);
    expect((caught as Error).message).toContain("403");
  });

  it("real-roomのcreateHostは403でFORBIDDEN、500でCONNECTION_FAILEDを区別し、hostKeyを送る", async () => {
    vi.stubGlobal("location", { search: "?hostKey=stage-key" });
    const fetchMock = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "FORBIDDEN" }), { status: 403 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "SERVER_ERROR" }), { status: 500 })
      );
    vi.stubGlobal("fetch", fetchMock);

    const session = createRealRoomSession();
    await session.createHost("http://127.0.0.1:8787");
    expect(session.snapshot().state).toEqual({
      code: "FORBIDDEN",
      kind: "error",
    });
    const firstHeaders = (
      fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    )[1]?.headers as Record<string, string>;
    expect(firstHeaders["x-host-secret"]).toBe("stage-key");

    await session.createHost("http://127.0.0.1:8787");
    expect(session.snapshot().state).toEqual({
      code: "CONNECTION_FAILED",
      kind: "error",
    });
    session.dispose();
  });
});

describe("6時間運用クロックドリフト再同期と自動再試行", () => {
  it("onlineかつlobby/endedのとき60秒ごとにバックグラウンド再同期し、perform中は絶対に書き換えない", async () => {
    vi.useFakeTimers();
    let phase: GameView["phase"] = "lobby";
    let connection: GameView["connection"] = "online";
    let currentOffset = 100;
    const clockProbe = vi.fn(() => Promise.resolve(sample(currentOffset)));
    const updated = vi.fn();

    const sync = createClockSyncManager({
      clockProbe,
      getSnapshot: () => ({ connection, phase }),
      onUpdated: updated,
    });

    const initial = sync.startProbe();
    await vi.advanceTimersByTimeAsync(700);
    await initial;
    expect(sync.model()?.offsetMs).toBe(100);
    expect(updated).toHaveBeenCalledTimes(1);

    // perform中は60秒経っても再同期しない。
    phase = "perform";
    currentOffset = 250;
    clockProbe.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(clockProbe).not.toHaveBeenCalled();
    expect(sync.model()?.offsetMs).toBe(100);

    // endedへ遷移して60秒後に再同期される。
    phase = "ended";
    await vi.advanceTimersByTimeAsync(61_000);
    expect(sync.model()?.offsetMs).toBe(250);
    expect(updated).toHaveBeenCalledTimes(2);

    // offline中は再同期しない。
    connection = "offline";
    currentOffset = 400;
    clockProbe.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(clockProbe).not.toHaveBeenCalled();
    expect(sync.model()?.offsetMs).toBe(250);

    // lobbyで再同期開始直後にperformへ変わったら書き換えず破棄する。
    connection = "online";
    phase = "lobby";
    currentOffset = 550;
    let calls = 0;
    clockProbe.mockImplementation(() => {
      calls += 1;
      if (calls === 3) {
        phase = "perform";
      }
      return Promise.resolve(sample(currentOffset));
    });
    await vi.advanceTimersByTimeAsync(61_000);
    expect(sync.model()?.offsetMs).toBe(250);

    sync.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clockModelがnullの間はonline時に2s->4s->8sのバックオフで自動再試行し、disposeでタイマーを掃除する", async () => {
    vi.useFakeTimers();
    const state = {
      connection: "online" as GameView["connection"],
      phase: "lobby" as GameView["phase"],
    };
    let probeInvocations = 0;
    const clockProbe = vi.fn<() => Promise<ClockSample>>(() => {
      probeInvocations += 1;
      return Promise.reject(new Error("CLOCK_TIMEOUT"));
    });

    const sync = createClockSyncManager({
      clockProbe,
      getSnapshot: () => state,
    });

    // 初回プローブ失敗（10回×120ms = 1200ms） -> 2s後に再試行が予約される。
    const first = sync.startProbe();
    await vi.advanceTimersByTimeAsync(1200);
    await first;
    expect(sync.model()).toBeNull();
    const afterFirst = probeInvocations;
    expect(afterFirst).toBe(10);

    // 1.9秒時点ではまだ再試行されない。
    await vi.advanceTimersByTimeAsync(1900);
    expect(probeInvocations).toBe(afterFirst);

    // 2秒到達で再試行開始し、再び10回失敗（100ms + 1200ms） -> 次は4s後。
    await vi.advanceTimersByTimeAsync(1300);
    const afterSecond = probeInvocations;
    expect(afterSecond).toBe(20);

    // 3.9秒時点ではまだ走らない。
    await vi.advanceTimersByTimeAsync(3900);
    expect(probeInvocations).toBe(afterSecond);

    // 4秒到達で3回目失敗（100ms + 1200ms） -> 次は8s後。
    await vi.advanceTimersByTimeAsync(1300);
    const afterThird = probeInvocations;
    expect(afterThird).toBe(30);

    // 7.9秒時点ではまだ走らない。
    await vi.advanceTimersByTimeAsync(7900);
    expect(probeInvocations).toBe(afterThird);

    // 8秒到達時に成功させるとclockModelが確立する。
    clockProbe.mockImplementation(() => {
      probeInvocations += 1;
      return Promise.resolve(sample(42));
    });
    await vi.advanceTimersByTimeAsync(700);
    expect(sync.model()?.offsetMs).toBe(42);

    sync.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("real-clientの音声故障通知", () => {
  it("AudioContextの予期せぬsuspended遷移をstatus().audioFaultへ反映し、復帰でクリアする", async () => {
    const stateListeners = new Set<() => void>();
    let currentState = "running";
    vi.stubGlobal(
      "AudioContext",
      vi.fn(function mockAudioContext() {
        return {
          addEventListener: (type: string, listener: () => void) => {
            if (type === "statechange") {
              stateListeners.add(listener);
            }
          },
          close: () => Promise.resolve(),
          createGain: () => ({
            connect: () => undefined,
            disconnect: () => undefined,
            gain: {
              exponentialRampToValueAtTime: () => undefined,
              setValueAtTime: () => undefined,
            },
          }),
          createOscillator: () => ({
            connect: () => undefined,
            disconnect: () => undefined,
            frequency: {
              exponentialRampToValueAtTime: () => undefined,
              setValueAtTime: () => undefined,
            },
            start: () => undefined,
            stop: () => undefined,
          }),
          currentTime: 0,
          destination: {},
          removeEventListener: (type: string, listener: () => void) => {
            if (type === "statechange") {
              stateListeners.delete(listener);
            }
          },
          resume: () => {
            currentState = "running";
            return Promise.resolve();
          },
          get state() {
            return currentState;
          },
        };
      })
    );
    vi.stubGlobal(
      "WebSocket",
      vi.fn(function mockWebSocket() {
        return {
          addEventListener: () => undefined,
          close: () => undefined,
          readyState: 0,
          removeEventListener: () => undefined,
          send: () => undefined,
        };
      })
    );

    const bundle = createRealClient(
      "host",
      "ticket-1",
      "http://127.0.0.1:8787",
      "ROOM1"
    );
    const notified = vi.fn();
    bundle.controller.subscribe(notified);

    expect(await bundle.prepareAudio()).toBe(true);
    expect(bundle.controller.status().audioFault).toBeNull();

    currentState = "suspended";
    for (const listener of stateListeners) {
      listener();
    }
    expect(bundle.controller.status().audioFault).toBe("AUDIO_SUSPENDED");
    expect(notified).toHaveBeenCalled();

    expect(await bundle.prepareAudio()).toBe(true);
    expect(bundle.controller.status().audioFault).toBeNull();

    bundle.controller.dispose();
  });
});
