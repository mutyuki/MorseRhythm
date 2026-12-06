import type {
  AudioOutputPort,
  AudioOutputReadiness,
  AudioRuntimeFault,
  AudioScheduleResult,
  ExampleNote,
} from "@morse/application";
import type { AccompanimentPlan } from "@morse/domain";
import type {
  AccompanimentRenderer,
  AudioContextLike,
} from "./accompaniment-renderer.ts";
import { createOscillatorRenderer } from "./accompaniment-renderer.ts";
import { buildAudioSchedule } from "./audio-plan.ts";
import type { SoundMap } from "./sound-map.ts";
import { DEFAULT_SOUND_MAP } from "./sound-map.ts";

export interface CreateAudioOutputOptions {
  readonly contextFactory?: () => AudioContextLike;
  readonly onFault?: (fault: AudioRuntimeFault) => void;
  readonly soundMap?: SoundMap;
}

export type SfxKind = "hit" | "big_hit" | "miss_hit" | "victory" | "defeat";

export interface AudioOutput extends AudioOutputPort {
  readonly activeNodeCount: () => number;
  readonly audioTimeSeconds: () => number;
  readonly playSfx?: (kind: SfxKind) => void;
  readonly scheduledCount: () => number;
}

interface SfxToneSpec {
  readonly delaySeconds?: number;
  readonly durationSeconds: number;
  readonly endFrequency?: number;
  readonly frequency: number;
  readonly gain: number;
  readonly type: "sine" | "triangle";
}

const SFX_PRESETS: Readonly<Record<SfxKind, readonly SfxToneSpec[]>> = {
  big_hit: [
    {
      durationSeconds: 0.16,
      endFrequency: 48,
      frequency: 180,
      gain: 0.38,
      type: "triangle",
    },
    {
      delaySeconds: 0.015,
      durationSeconds: 0.22,
      frequency: 523,
      gain: 0.16,
      type: "triangle",
    },
    {
      delaySeconds: 0.035,
      durationSeconds: 0.22,
      frequency: 659,
      gain: 0.16,
      type: "triangle",
    },
    {
      delaySeconds: 0.055,
      durationSeconds: 0.22,
      frequency: 784,
      gain: 0.16,
      type: "triangle",
    },
  ],
  defeat: [
    {
      delaySeconds: 0,
      durationSeconds: 0.22,
      frequency: 330,
      gain: 0.24,
      type: "sine",
    },
    {
      delaySeconds: 0.18,
      durationSeconds: 0.22,
      frequency: 311,
      gain: 0.24,
      type: "sine",
    },
    {
      delaySeconds: 0.36,
      durationSeconds: 0.38,
      frequency: 294,
      gain: 0.24,
      type: "sine",
    },
  ],
  hit: [
    {
      durationSeconds: 0.16,
      endFrequency: 48,
      frequency: 180,
      gain: 0.35,
      type: "triangle",
    },
    {
      durationSeconds: 0.11,
      endFrequency: 440,
      frequency: 880,
      gain: 0.22,
      type: "sine",
    },
  ],
  miss_hit: [
    {
      durationSeconds: 0.1,
      endFrequency: 70,
      frequency: 110,
      gain: 0.22,
      type: "sine",
    },
  ],
  victory: [
    {
      delaySeconds: 0,
      durationSeconds: 0.18,
      frequency: 523,
      gain: 0.28,
      type: "triangle",
    },
    {
      delaySeconds: 0.11,
      durationSeconds: 0.18,
      frequency: 659,
      gain: 0.28,
      type: "triangle",
    },
    {
      delaySeconds: 0.22,
      durationSeconds: 0.18,
      frequency: 784,
      gain: 0.28,
      type: "triangle",
    },
    {
      delaySeconds: 0.33,
      durationSeconds: 0.36,
      frequency: 1047,
      gain: 0.28,
      type: "triangle",
    },
  ],
};

function scheduleSfxTone(
  context: AudioContextLike,
  baseTime: number,
  spec: SfxToneSpec
): void {
  const startAt = baseTime + (spec.delaySeconds ?? 0);
  const endAt = Math.max(startAt + 0.01, startAt + spec.durationSeconds);
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = spec.type;
  oscillator.frequency.setValueAtTime(spec.frequency, startAt);
  if (spec.endFrequency !== undefined) {
    oscillator.frequency.exponentialRampToValueAtTime(spec.endFrequency, endAt);
  }
  const peakGain = Math.max(0.0001, spec.gain);
  const attackEnd = Math.min(endAt, startAt + 0.005);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peakGain, attackEnd);
  gain.gain.exponentialRampToValueAtTime(0.0001, endAt);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.onended = () => {
    oscillator.onended = null;
    try {
      oscillator.disconnect();
    } catch {
      // 既に切断済みのノードは無視する。
    }
    try {
      gain.disconnect();
    } catch {
      // 既に切断済みのノードは無視する。
    }
  };
  oscillator.start(startAt);
  oscillator.stop(endAt);
}

function defaultContextFactory(): AudioContextLike {
  const scope = globalThis as unknown as {
    AudioContext?: new () => unknown;
  };
  const Ctor = scope.AudioContext;
  if (!Ctor) {
    throw new Error("AudioContext is unavailable");
  }
  return new Ctor() as AudioContextLike;
}

function attachStateChangeListener(
  target: AudioContextLike,
  listener: () => void
): () => void {
  if (typeof target.addEventListener === "function") {
    target.addEventListener("statechange", listener);
    return () => {
      target.removeEventListener?.("statechange", listener);
    };
  }
  if ("onstatechange" in target) {
    const previous = target.onstatechange ?? null;
    const wrapped = () => {
      previous?.();
      listener();
    };
    target.onstatechange = wrapped;
    return () => {
      if (target.onstatechange === wrapped) {
        target.onstatechange = previous;
      }
    };
  }
  return () => undefined;
}

function isSuspendedState(state: string): boolean {
  return state === "suspended" || state === "interrupted";
}

/**
 * ホスト音声の実装。prepare で AudioContext を再開し、伴奏計画の拍を
 * 音声時計の将来時刻へ予約する。参加者の入力音はここでは鳴らさない。
 */
export function createAudioOutput(
  options: CreateAudioOutputOptions = {}
): AudioOutput & { readonly playSfx: (kind: SfxKind) => void } {
  const createContext = options.contextFactory ?? defaultContextFactory;
  const soundMap = options.soundMap ?? DEFAULT_SOUND_MAP;
  let context: AudioContextLike | null = null;
  let renderer: AccompanimentRenderer | null = null;
  let detachStateListener: (() => void) | null = null;
  let faulted = false;
  let resuming = false;
  let scheduled = 0;

  const notifyFault = (fault: AudioRuntimeFault) => {
    if (faulted) {
      return;
    }
    faulted = true;
    options.onFault?.(fault);
  };

  const handleStateChange = () => {
    const active = context;
    if (!active) {
      return;
    }
    if (active.state === "running") {
      faulted = false;
      return;
    }
    if (isSuspendedState(active.state)) {
      notifyFault({ code: "AUDIO_SUSPENDED" });
    }
  };

  const tryResumeSuspended = () => {
    const active = context;
    if (!active || resuming || !isSuspendedState(active.state)) {
      return;
    }
    resuming = true;
    try {
      void active.resume().then(
        () => {
          resuming = false;
          if (context === active && active.state === "running") {
            faulted = false;
          }
        },
        () => {
          resuming = false;
        }
      );
    } catch {
      resuming = false;
    }
  };

  const ensureContext = (): AudioContextLike => {
    if (!context) {
      const created = createContext();
      context = created;
      renderer = createOscillatorRenderer(created);
      detachStateListener = attachStateChangeListener(
        created,
        handleStateChange
      );
      scheduled = 0;
    }
    return context;
  };

  const readiness = (): AudioOutputReadiness => {
    if (!context) {
      return "unavailable";
    }
    return context.state === "running" ? "ready" : "suspended";
  };

  return {
    activeNodeCount: () => renderer?.activeNodeCount() ?? 0,
    audioTimeSeconds: () => context?.currentTime ?? 0,
    dispose: () => {
      detachStateListener?.();
      detachStateListener = null;
      renderer?.dispose();
      renderer = null;
      const closing = context;
      context = null;
      resuming = false;
      scheduled = 0;
      void closing?.close().catch(() => undefined);
    },
    playSfx: (kind: SfxKind) => {
      const active = context;
      if (active?.state !== "running") {
        return;
      }
      try {
        const now = Math.max(0, active.currentTime);
        for (const tone of SFX_PRESETS[kind]) {
          scheduleSfxTone(active, now, tone);
        }
      } catch {
        // SFX失敗で進行を止めない。
      }
    },
    prepare: async () => {
      let active: AudioContextLike;
      try {
        active = ensureContext();
        if (active.state !== "running") {
          await active.resume();
        }
      } catch {
        notifyFault({ code: "AUDIO_UNAVAILABLE" });
        return "unavailable";
      }
      if (active.state !== "running") {
        notifyFault({ code: "AUDIO_SUSPENDED" });
        return "suspended";
      }
      faulted = false;
      return "ready";
    },
    readiness,
    schedule: (
      plan: AccompanimentPlan,
      scheduleOptions: {
        readonly bpm: number;
        readonly startsAtAudioSeconds: number;
      }
    ): AudioScheduleResult => {
      const activeRenderer = renderer;
      if (readiness() !== "ready" || !activeRenderer) {
        tryResumeSuspended();
        return { error: "AUDIO_UNAVAILABLE", ok: false };
      }
      const clicks = buildAudioSchedule(plan, scheduleOptions);
      for (const click of clicks) {
        activeRenderer.schedule(click, soundMap);
      }
      scheduled += clicks.length;
      return { ok: true };
    },
    scheduledCount: () => scheduled,
    scheduleExample: (notes: readonly ExampleNote[], exampleOptions) => {
      const activeRenderer = renderer;
      if (readiness() !== "ready" || !activeRenderer) {
        tryResumeSuspended();
        return { error: "AUDIO_UNAVAILABLE", ok: false };
      }
      if (!(exampleOptions.bpm > 0)) {
        return { error: "AUDIO_UNAVAILABLE", ok: false };
      }
      const secondsPerUnit = 60 / exampleOptions.bpm / 4;
      for (const note of notes) {
        activeRenderer.schedule(
          {
            atAudioSeconds:
              exampleOptions.startsAtAudioSeconds +
              note.startUnits * secondsPerUnit,
            atUnits: note.startUnits,
            durationSeconds: Math.max(
              0.05,
              note.durationUnits * secondsPerUnit - 0.015
            ),
            role: "example",
          },
          soundMap
        );
      }
      scheduled += notes.length;
      return { ok: true };
    },
    stop: () => {
      renderer?.stop();
      scheduled = 0;
    },
  };
}
