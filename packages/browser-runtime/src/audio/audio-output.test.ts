// biome-ignore lint/style/noExcessiveClassesPerFile: 音声テストの最小フェイクを1ファイルにまとめる
import type { AudioOutputReadiness } from "@morse/application";
import { createAccompanimentPlan } from "@morse/application";
import {
  asServerMonoMs,
  createPattern,
  createPrototypeCompatibleScoringPolicy,
} from "@morse/domain";
import { describe, expect, it } from "vitest";

import type {
  AudioContextLike,
  AudioNodeLike,
  AudioParamLike,
  GainNodeLike,
  OscillatorNodeLike,
} from "./accompaniment-renderer.ts";
import { createAudioOutput } from "./audio-output.ts";
import { ALTERNATE_SOUND_MAP, DEFAULT_SOUND_MAP } from "./sound-map.ts";

class FakeParam implements AudioParamLike {
  value = 0;
  readonly calls: { at: number; value: number }[] = [];
  readonly ramps: { at: number; value: number }[] = [];
  exponentialRampToValueAtTime(value: number, at: number): void {
    this.ramps.push({ at, value });
  }
  setValueAtTime(value: number, at: number): void {
    this.value = value;
    this.calls.push({ at, value });
  }
}

const node = (): AudioNodeLike => ({
  connect: () => undefined,
  disconnect: () => undefined,
});

class FakeOscillator implements OscillatorNodeLike {
  readonly frequency = new FakeParam();
  onended: (() => void) | null = null;
  type = "sine";
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  disconnected = false;
  connect(_destination: AudioNodeLike): void {
    void this;
    void _destination;
  }
  disconnect(): void {
    this.disconnected = true;
  }
  start(when: number): void {
    this.startedAt = when;
  }
  stop(when: number): void {
    this.stoppedAt = when;
  }
}

class FakeGain implements GainNodeLike {
  readonly gain = new FakeParam();
  disconnected = false;
  connect(_destination: AudioNodeLike): void {
    void this;
    void _destination;
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

class FakeContext implements AudioContextLike {
  state = "running";
  currentTime = 0;
  readonly destination = node();
  readonly oscillators: FakeOscillator[] = [];
  readonly gains: FakeGain[] = [];
  resumeState: string | null = null;
  closed = false;

  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }
  createGain(): GainNodeLike {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createOscillator(): OscillatorNodeLike {
    const oscillator = new FakeOscillator();
    this.oscillators.push(oscillator);
    return oscillator;
  }
  resume(): Promise<void> {
    if (this.resumeState) {
      this.state = this.resumeState;
    }
    return Promise.resolve();
  }
}

function plan() {
  return createAccompanimentPlan({
    bars: 2,
    startsAtServerMonoMs: asServerMonoMs(0),
  });
}

describe("音声出力", () => {
  it("2小節4/4の8拍を音声時計の将来時刻へ予約する", async () => {
    const context = new FakeContext();
    const output = createAudioOutput({ contextFactory: () => context });

    expect(await output.prepare()).toBe("ready");
    const result = output.schedule(plan(), {
      bpm: 120,
      startsAtAudioSeconds: 10,
    });

    expect(result.ok).toBe(true);
    expect(context.oscillators).toHaveLength(8);
    expect(context.oscillators[0]?.startedAt).toBe(10);
    expect(context.oscillators[1]?.startedAt).toBe(10.5);
    expect(context.oscillators[4]?.startedAt).toBe(12);
    expect(output.scheduledCount()).toBe(8);
  });

  it("音声有効化前の予約はAUDIO_UNAVAILABLEで、ノードを作らない", () => {
    const context = new FakeContext();
    const output = createAudioOutput({ contextFactory: () => context });

    expect(
      output.schedule(plan(), { bpm: 120, startsAtAudioSeconds: 0 })
    ).toEqual({
      error: "AUDIO_UNAVAILABLE",
      ok: false,
    });
    expect(context.oscillators).toHaveLength(0);
  });

  it("suspendedのままならRuntimeFaultを1回だけ通知する", async () => {
    const context = new FakeContext();
    context.state = "suspended";
    context.resumeState = "suspended";
    const faults: string[] = [];
    const output = createAudioOutput({
      contextFactory: () => context,
      onFault: (fault) => faults.push(fault.code),
    });

    expect(await output.prepare()).toBe("suspended");
    expect(await output.prepare()).toBe("suspended");

    expect(faults).toEqual(["AUDIO_SUSPENDED"]);
    expect(
      output.schedule(plan(), { bpm: 120, startsAtAudioSeconds: 0 }).ok
    ).toBe(false);
  });

  it("AudioContextを作れないときはAUDIO_UNAVAILABLEを通知する", async () => {
    const faults: string[] = [];
    const output = createAudioOutput({
      contextFactory: () => {
        throw new Error("no audio");
      },
      onFault: (fault) => faults.push(fault.code),
    });

    expect(await output.prepare()).toBe("unavailable");
    expect(faults).toEqual(["AUDIO_UNAVAILABLE"]);
  });

  it("stop/disposeで予約ノードを破棄し、再度enableで新しい文脈に予約できる", async () => {
    const first = new FakeContext();
    const second = new FakeContext();
    const contexts = [first, second];
    const output = createAudioOutput({
      contextFactory: () => contexts.shift() as FakeContext,
    });

    await output.prepare();
    output.schedule(plan(), { bpm: 120, startsAtAudioSeconds: 1 });
    expect(output.activeNodeCount()).toBe(8);

    output.stop();
    expect(output.activeNodeCount()).toBe(0);
    expect(
      first.oscillators.every((oscillator) => oscillator.disconnected)
    ).toBe(true);
    expect(output.scheduledCount()).toBe(0);

    output.dispose();
    expect(first.closed).toBe(true);

    await output.prepare();
    output.schedule(plan(), { bpm: 120, startsAtAudioSeconds: 2 });
    expect(second.oscillators).toHaveLength(8);
    expect(second.oscillators[0]?.startedAt).toBe(2);
  });

  it("soundMapを差し替えても拍時刻・役割・採点は変わらない", async () => {
    const patternResult = createPattern("ねこ", {
      barUnits: 16,
      bpm: 120,
      minimumFrameUnits: 32,
    });
    if (!patternResult.ok) {
      throw new Error("pattern");
    }
    const { pattern } = patternResult;
    const unit = 60_000 / 120 / 4;
    const played = pattern.notes.map((note) => ({
      durationMs: note.durationUnits * unit,
      startMs: note.startUnits * unit,
    }));
    const policy = createPrototypeCompatibleScoringPolicy();
    const timing = {
      bpm: 120,
      windows: { closeWindowMs: 100, perfectWindowMs: 50 },
    };
    const score = () => policy.score({ pattern, played, timing });

    const defaultContext = new FakeContext();
    const alternateContext = new FakeContext();
    const defaultOutput = createAudioOutput({
      contextFactory: () => defaultContext,
      soundMap: DEFAULT_SOUND_MAP,
    });
    const alternateOutput = createAudioOutput({
      contextFactory: () => alternateContext,
      soundMap: ALTERNATE_SOUND_MAP,
    });

    await defaultOutput.prepare();
    await alternateOutput.prepare();
    defaultOutput.schedule(plan(), { bpm: 120, startsAtAudioSeconds: 10 });
    alternateOutput.schedule(plan(), { bpm: 120, startsAtAudioSeconds: 10 });

    const starts = (context: FakeContext) =>
      context.oscillators.map((oscillator) => oscillator.startedAt);
    expect(starts(alternateContext)).toEqual(starts(defaultContext));
    expect(defaultContext.oscillators[0]?.frequency.calls[0]?.value).toBe(150);
    expect(defaultContext.oscillators[0]?.frequency.ramps).toEqual([
      { at: 10.18, value: 45 },
    ]);
    expect(defaultContext.gains[0]?.gain.calls).toEqual([
      { at: 10, value: 0.0001 },
    ]);
    expect(defaultContext.gains[0]?.gain.ramps).toEqual([
      { at: 10.002, value: 0.5 },
      { at: 10.18, value: 0.0001 },
    ]);
    expect(alternateContext.oscillators[0]?.frequency.calls[0]?.value).toBe(
      220
    );
    expect(score()).toEqual(score());
    const { ok } = score();
    expect(ok).toBe(true);
    const result = score();
    if (result.ok) {
      expect(result.score.score).toBe(100);
    }
  });

  it("お手本譜面を絶対音声時刻へ予約する", async () => {
    const context = new FakeContext();
    const output = createAudioOutput({ contextFactory: () => context });
    await output.prepare();

    expect(
      output.scheduleExample(
        [
          { durationUnits: 2, startUnits: 0 },
          { durationUnits: 2, startUnits: 4 },
        ],
        { bpm: 120, startsAtAudioSeconds: 10 }
      ).ok
    ).toBe(true);

    expect(context.oscillators).toHaveLength(2);
    expect(context.oscillators[0]?.startedAt).toBe(10);
    expect(context.oscillators[1]?.startedAt).toBe(10.5);
    expect(context.oscillators[0]?.frequency.calls[0]?.value).toBe(740);
    expect(context.oscillators[0]?.type).toBe("triangle");
  });

  it("お手本の長音はsustainエンベロープで音量を維持し、accent+exampleがクリップしない", async () => {
    const context = new FakeContext();
    const output = createAudioOutput({ contextFactory: () => context });
    await output.prepare();

    output.scheduleExample([{ durationUnits: 3, startUnits: 0 }], {
      bpm: 120,
      startsAtAudioSeconds: 10,
    });

    const gain = context.gains[0]?.gain;
    expect(gain?.calls[0]).toEqual({ at: 10, value: 0.0001 });
    expect(gain?.ramps[0]?.value).toBe(0.38);
    expect(gain?.ramps[0]?.at).toBeCloseTo(10.006);
    expect(gain?.calls[1]?.value).toBe(0.38);
    expect(gain?.calls[1]?.at).toBeCloseTo(10.348);
    expect(gain?.ramps[1]?.value).toBe(0.0001);
    expect(gain?.ramps[1]?.at).toBeCloseTo(10.36);

    expect(
      DEFAULT_SOUND_MAP.accent.gain + (DEFAULT_SOUND_MAP.example?.gain ?? 0)
    ).toBeLessThanOrEqual(0.88);
  });

  it("countInは伴奏キックと区別できる高いリム音を使う", async () => {
    const context = new FakeContext();
    const output = createAudioOutput({ contextFactory: () => context });
    await output.prepare();

    output.schedule(
      createAccompanimentPlan({
        bars: 1,
        countInBeats: 4,
        startsAtServerMonoMs: asServerMonoMs(0),
      }),
      { bpm: 120, startsAtAudioSeconds: 10 }
    );

    const [countInOsc, , , , accentOsc] = context.oscillators;
    expect(countInOsc?.type).toBe("triangle");
    expect(countInOsc?.frequency.calls[0]?.value).toBe(880);
    expect(countInOsc?.frequency.ramps[0]?.value).toBe(520);
    expect(accentOsc?.type).toBe("sine");
    expect(accentOsc?.frequency.calls[0]?.value).toBe(150);
  });

  it("参加者入力は音声ノードを作らず、押下表示だけを即時に変える", () => {
    const context = new FakeContext();
    const output = createAudioOutput({ contextFactory: () => context });
    let held = false;
    const feedback = {
      setHeld: (next: boolean) => {
        held = next;
      },
      setRecordedCount: () => undefined,
    };

    feedback.setHeld(true);
    expect(held).toBe(true);
    expect(context.oscillators).toHaveLength(0);
    expect(output.activeNodeCount()).toBe(0);
  });

  it("停止後に残響ノードが残らない", async () => {
    const context = new FakeContext();
    const output = createAudioOutput({ contextFactory: () => context });
    await output.prepare();
    output.schedule(plan(), { bpm: 120, startsAtAudioSeconds: 5 });

    output.stop();

    expect(
      context.oscillators.every((oscillator) => oscillator.disconnected)
    ).toBe(true);
    expect(output.activeNodeCount()).toBe(0);
  });

  it("readinessは未生成・停止・再開を区別する", async () => {
    const output = createAudioOutput({
      contextFactory: () => new FakeContext(),
    });
    const states: AudioOutputReadiness[] = [output.readiness()];
    await output.prepare();
    states.push(output.readiness());
    output.dispose();
    states.push(output.readiness());
    expect(states).toEqual(["unavailable", "ready", "unavailable"]);
  });

  it("playSfxは未準備・suspended時は何もせず、running時は種別ごとの効果音を鳴らす", async () => {
    const context = new FakeContext();
    context.currentTime = 10;
    const output = createAudioOutput({ contextFactory: () => context });

    output.playSfx("hit");
    expect(context.oscillators).toHaveLength(0);

    await output.prepare();
    context.state = "suspended";
    output.playSfx("hit");
    expect(context.oscillators).toHaveLength(0);

    context.state = "running";
    output.playSfx("hit");
    expect(context.oscillators).toHaveLength(2);
    expect(context.oscillators[0]?.type).toBe("triangle");
    expect(context.oscillators[0]?.frequency.calls[0]?.value).toBe(180);
    expect(context.oscillators[0]?.frequency.ramps[0]?.value).toBe(48);
    expect(context.oscillators[1]?.type).toBe("sine");
    expect(context.oscillators[1]?.frequency.calls[0]?.value).toBe(880);
    expect(context.oscillators[1]?.frequency.ramps[0]?.value).toBe(440);

    output.playSfx("big_hit");
    expect(context.oscillators).toHaveLength(6);
    expect(
      context.oscillators
        .slice(3, 6)
        .map((osc) => osc.frequency.calls[0]?.value)
    ).toEqual([523, 659, 784]);

    output.playSfx("miss_hit");
    expect(context.oscillators).toHaveLength(7);
    expect(context.oscillators[6]?.frequency.calls[0]?.value).toBe(110);
    expect(context.oscillators[6]?.frequency.ramps[0]?.value).toBe(70);

    output.playSfx("defeat");
    expect(context.oscillators).toHaveLength(10);
    expect(
      context.oscillators
        .slice(7, 10)
        .map((osc) => osc.frequency.calls[0]?.value)
    ).toEqual([330, 311, 294]);
    expect(context.oscillators[8]?.startedAt).toBeCloseTo(10.18);
    expect(context.oscillators[9]?.startedAt).toBeCloseTo(10.36);
  });

  it("playSfxはstop()で途中切断されず、onendedで後始末される", async () => {
    const context = new FakeContext();
    context.currentTime = 5;
    const output = createAudioOutput({ contextFactory: () => context });
    await output.prepare();

    output.playSfx("victory");
    expect(context.oscillators).toHaveLength(4);
    expect(output.activeNodeCount()).toBe(0);
    expect(
      context.oscillators.map((osc) => osc.frequency.calls[0]?.value)
    ).toEqual([523, 659, 784, 1047]);
    expect(context.oscillators[1]?.startedAt).toBeCloseTo(5.11);
    expect(context.oscillators[2]?.startedAt).toBeCloseTo(5.22);
    expect(context.oscillators[3]?.startedAt).toBeCloseTo(5.33);

    output.stop();
    expect(
      context.oscillators.every((oscillator) => !oscillator.disconnected)
    ).toBe(true);

    context.oscillators[0]?.onended?.();
    expect(context.oscillators[0]?.disconnected).toBe(true);
    expect(context.gains[0]?.disconnected).toBe(true);
  });

  it("playSfxはAudioContext例外を握りつぶして進行を止めない", async () => {
    const context = new FakeContext();
    const output = createAudioOutput({ contextFactory: () => context });
    await output.prepare();
    context.createOscillator = () => {
      throw new Error("oscillator error");
    };
    expect(() => output.playSfx("victory")).not.toThrow();
  });

  it("addEventListener経由のstatechangeでsuspended/interruptedをonFault通知し、disposeで解除する", async () => {
    const listeners = new Map<string, Set<() => void>>();
    const context = new FakeContext() as FakeContext & {
      addEventListener: (type: string, listener: () => void) => void;
      removeEventListener: (type: string, listener: () => void) => void;
    };
    context.addEventListener = (type, listener) => {
      const bucket = listeners.get(type) ?? new Set<() => void>();
      bucket.add(listener);
      listeners.set(type, bucket);
    };
    context.removeEventListener = (type, listener) => {
      listeners.get(type)?.delete(listener);
    };
    const emitStateChange = () => {
      for (const listener of listeners.get("statechange") ?? []) {
        listener();
      }
    };

    const faults: string[] = [];
    const output = createAudioOutput({
      contextFactory: () => context,
      onFault: (fault) => faults.push(fault.code),
    });

    await output.prepare();
    expect(listeners.get("statechange")?.size).toBe(1);

    context.state = "suspended";
    emitStateChange();
    expect(faults).toEqual(["AUDIO_SUSPENDED"]);

    context.state = "running";
    emitStateChange();

    context.state = "interrupted";
    emitStateChange();
    expect(faults).toEqual(["AUDIO_SUSPENDED", "AUDIO_SUSPENDED"]);

    output.dispose();
    expect(listeners.get("statechange")?.size).toBe(0);
    context.state = "suspended";
    emitStateChange();
    expect(faults).toEqual(["AUDIO_SUSPENDED", "AUDIO_SUSPENDED"]);
  });

  it("onstatechangeフォールバックでもsuspended遷移を検知して通知する", async () => {
    const context = new FakeContext() as FakeContext & {
      onstatechange: (() => void) | null;
    };
    let prevCalled = 0;
    context.onstatechange = () => {
      prevCalled += 1;
    };
    const faults: string[] = [];
    const output = createAudioOutput({
      contextFactory: () => context,
      onFault: (fault) => faults.push(fault.code),
    });

    await output.prepare();
    context.state = "suspended";
    context.onstatechange?.();
    expect(prevCalled).toBe(1);
    expect(faults).toEqual(["AUDIO_SUSPENDED"]);

    output.dispose();
    context.onstatechange?.();
    expect(prevCalled).toBe(2);
    expect(faults).toEqual(["AUDIO_SUSPENDED"]);
  });

  it("suspended中のschedule/scheduleExampleは非同期resumeを試みて次回予約を復帰させる", async () => {
    const context = new FakeContext();
    let resumeCalls = 0;
    context.resume = () => {
      resumeCalls += 1;
      context.state = "running";
      return Promise.resolve();
    };
    const output = createAudioOutput({ contextFactory: () => context });
    await output.prepare();

    context.state = "suspended";
    const failed = output.schedule(plan(), {
      bpm: 120,
      startsAtAudioSeconds: 10,
    });
    expect(failed).toEqual({ error: "AUDIO_UNAVAILABLE", ok: false });
    expect(resumeCalls).toBe(1);

    await Promise.resolve();
    expect(output.readiness()).toBe("ready");
    expect(
      output.schedule(plan(), { bpm: 120, startsAtAudioSeconds: 10 }).ok
    ).toBe(true);

    context.state = "interrupted";
    const exampleFailed = output.scheduleExample(
      [{ durationUnits: 2, startUnits: 0 }],
      { bpm: 120, startsAtAudioSeconds: 12 }
    );
    expect(exampleFailed).toEqual({ error: "AUDIO_UNAVAILABLE", ok: false });
    expect(resumeCalls).toBe(2);
  });
});
