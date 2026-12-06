import { describe, expect, it } from "vitest";

import type {
  AudioContextLike,
  AudioNodeLike,
  AudioParamLike,
  GainNodeLike,
  OscillatorNodeLike,
} from "./accompaniment-renderer.ts";
import { createOscillatorRenderer } from "./accompaniment-renderer.ts";
import { DEFAULT_SOUND_MAP } from "./sound-map.ts";

interface TrackedOscillator extends OscillatorNodeLike {
  disconnected: boolean;
  throwOnDisconnect: boolean;
  throwOnStop: boolean;
}

interface TrackedGain extends GainNodeLike {
  disconnected: boolean;
}

interface TrackedContext extends AudioContextLike {
  readonly gains: TrackedGain[];
  readonly oscillators: TrackedOscillator[];
}

function createParam(): AudioParamLike {
  let value = 0;
  return {
    exponentialRampToValueAtTime: () => undefined,
    setValueAtTime: (next) => {
      value = next;
    },
    get value() {
      return value;
    },
  };
}

function createDestination(): AudioNodeLike {
  return {
    connect: () => undefined,
    disconnect: () => undefined,
  };
}

function createTrackedOscillator(): TrackedOscillator {
  const osc: TrackedOscillator = {
    connect: () => undefined,
    disconnect: () => {
      if (osc.throwOnDisconnect) {
        throw new Error("disconnect failed");
      }
      osc.disconnected = true;
    },
    disconnected: false,
    frequency: createParam(),
    onended: null,
    start: () => undefined,
    stop: () => {
      if (osc.throwOnStop) {
        throw new Error("already stopped");
      }
    },
    throwOnDisconnect: false,
    throwOnStop: false,
    type: "sine",
  };
  return osc;
}

function createTrackedGain(): TrackedGain {
  const gain: TrackedGain = {
    connect: () => undefined,
    disconnect: () => {
      gain.disconnected = true;
    },
    disconnected: false,
    gain: createParam(),
  };
  return gain;
}

function createTrackedContext(): TrackedContext {
  const oscillators: TrackedOscillator[] = [];
  const gains: TrackedGain[] = [];
  return {
    close: () => Promise.resolve(),
    createGain: () => {
      const gain = createTrackedGain();
      gains.push(gain);
      return gain;
    },
    createOscillator: () => {
      const osc = createTrackedOscillator();
      oscillators.push(osc);
      return osc;
    },
    currentTime: 0,
    destination: createDestination(),
    gains,
    oscillators,
    resume: () => Promise.resolve(),
    state: "running",
  };
}

describe("accompaniment-renderer GainNode 後始末", () => {
  it("stop()でoscillatorとgainの両方を切断し、onended参照も解除する", () => {
    const context = createTrackedContext();
    const renderer = createOscillatorRenderer(context);

    renderer.schedule(
      { atAudioSeconds: 1, atUnits: 0, role: "accent" },
      DEFAULT_SOUND_MAP
    );
    renderer.schedule(
      { atAudioSeconds: 1.5, atUnits: 4, role: "weak" },
      DEFAULT_SOUND_MAP
    );

    expect(renderer.activeNodeCount()).toBe(2);
    expect(context.oscillators[0]?.onended).toBeTypeOf("function");

    renderer.stop();

    expect(renderer.activeNodeCount()).toBe(0);
    expect(context.oscillators.every((osc) => osc.disconnected)).toBe(true);
    expect(context.oscillators.every((osc) => osc.onended === null)).toBe(true);
    expect(context.gains.every((gain) => gain.disconnected)).toBe(true);
  });

  it("onended発火時にoscillatorとgainを切断し、onended参照を解放する", () => {
    const context = createTrackedContext();
    const renderer = createOscillatorRenderer(context);

    renderer.schedule(
      { atAudioSeconds: 1, atUnits: 0, role: "accent" },
      DEFAULT_SOUND_MAP
    );
    expect(renderer.activeNodeCount()).toBe(1);

    const [osc] = context.oscillators;
    const [gain] = context.gains;
    osc?.onended?.();

    expect(renderer.activeNodeCount()).toBe(0);
    expect(osc?.onended).toBeNull();
    expect(osc?.disconnected).toBe(true);
    expect(gain?.disconnected).toBe(true);
  });

  it("oscillator.stopやdisconnectが例外を投げてもgainを確実に切断する", () => {
    const context = createTrackedContext();
    const renderer = createOscillatorRenderer(context);

    renderer.schedule(
      { atAudioSeconds: 1, atUnits: 0, role: "accent" },
      DEFAULT_SOUND_MAP
    );
    const [osc] = context.oscillators;
    const [gain] = context.gains;
    if (osc) {
      osc.throwOnStop = true;
      osc.throwOnDisconnect = true;
    }

    expect(() => renderer.stop()).not.toThrow();
    expect(renderer.activeNodeCount()).toBe(0);
    expect(osc?.onended).toBeNull();
    expect(gain?.disconnected).toBe(true);
  });

  it("60戦分の予約と停止を繰り返してもGainNodeがリークしない", () => {
    const context = createTrackedContext();
    const renderer = createOscillatorRenderer(context);

    for (let battle = 0; battle < 60; battle += 1) {
      for (let beat = 0; beat < 8; beat += 1) {
        renderer.schedule(
          {
            atAudioSeconds: battle * 10 + beat * 0.5 + 1,
            atUnits: beat * 4,
            role: beat % 4 === 0 ? "accent" : "weak",
          },
          DEFAULT_SOUND_MAP
        );
      }
      renderer.stop();
    }

    expect(renderer.activeNodeCount()).toBe(0);
    expect(context.gains).toHaveLength(480);
    expect(context.gains.every((gain) => gain.disconnected)).toBe(true);
    expect(context.oscillators.every((osc) => osc.onended === null)).toBe(true);
  });
});
