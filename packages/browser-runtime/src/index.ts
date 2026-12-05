/** 公開入口。 */

export type {
  AccompanimentRenderer,
  AudioContextLike,
} from "./audio/accompaniment-renderer.ts";
export { createOscillatorRenderer } from "./audio/accompaniment-renderer.ts";
export type {
  AudioOutput,
  CreateAudioOutputOptions,
} from "./audio/audio-output.ts";
export { createAudioOutput } from "./audio/audio-output.ts";
export type { ScheduledClick } from "./audio/audio-plan.ts";
export { buildAudioSchedule } from "./audio/audio-plan.ts";
export type {
  AudioOutputTimestampLike,
  OutputTimestampSupport,
} from "./audio/output-timestamp.ts";
export {
  outputLatencySeconds,
  readOutputTimestamp,
} from "./audio/output-timestamp.ts";
export type {
  ScheduleCommitter,
  ScheduleTarget,
} from "./audio/schedule-commit.ts";
export { createScheduleCommitter } from "./audio/schedule-commit.ts";
export type { ClickSoundSpec, SoundMap } from "./audio/sound-map.ts";
export { ALTERNATE_SOUND_MAP, DEFAULT_SOUND_MAP } from "./audio/sound-map.ts";
export type {
  BuildClockModelOptions,
  RoundClock,
} from "./clock/clock-model.ts";
export { buildClockModel, freezeRoundClock } from "./clock/clock-model.ts";
export { computeClockSample } from "./clock/clock-probe.ts";
export type {
  InputAdapter,
  InputAdapterOptions,
  InputClockQuality,
  InputEdge,
  VisibilityHost,
} from "./input/input-adapter.ts";
export { createInputAdapter } from "./input/input-adapter.ts";
export type {
  KeyboardLikeEvent,
  KeyboardSourceOptions,
} from "./input/keyboard-source.ts";
export { createKeyboardSource } from "./input/keyboard-source.ts";
export type {
  InputOwner,
  ListenerHost,
  PointerCaptureHost,
  PointerLikeEvent,
  RawInput,
} from "./input/pointer-source.ts";
export { createPointerSource } from "./input/pointer-source.ts";
export type {
  WebSocketTransport,
  WebSocketTransportOptions,
} from "./transport/websocket-transport.ts";
export { createWebSocketTransport } from "./transport/websocket-transport.ts";
