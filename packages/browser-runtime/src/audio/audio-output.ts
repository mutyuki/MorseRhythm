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

export interface AudioOutput extends AudioOutputPort {
  readonly activeNodeCount: () => number;
  readonly audioTimeSeconds: () => number;
  readonly scheduledCount: () => number;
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

/**
 * ホスト音声の実装。prepare で AudioContext を再開し、伴奏計画の拍を
 * 音声時計の将来時刻へ予約する。参加者の入力音はここでは鳴らさない。
 */
export function createAudioOutput(
  options: CreateAudioOutputOptions = {}
): AudioOutput {
  const createContext = options.contextFactory ?? defaultContextFactory;
  const soundMap = options.soundMap ?? DEFAULT_SOUND_MAP;
  let context: AudioContextLike | null = null;
  let renderer: AccompanimentRenderer | null = null;
  let faulted = false;
  let scheduled = 0;

  const notifyFault = (fault: AudioRuntimeFault) => {
    if (faulted) {
      return;
    }
    faulted = true;
    options.onFault?.(fault);
  };

  const ensureContext = (): AudioContextLike => {
    if (!context) {
      context = createContext();
      renderer = createOscillatorRenderer(context);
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
      renderer?.dispose();
      renderer = null;
      const closing = context;
      context = null;
      scheduled = 0;
      void closing?.close().catch(() => undefined);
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
