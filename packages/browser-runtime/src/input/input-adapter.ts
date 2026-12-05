import type { InputKind } from "@morse/application";
import type { ClientMonoMs } from "@morse/domain";
import { asClientMonoMs } from "@morse/domain";

import { createKeyboardSource } from "./keyboard-source.ts";
import type { InputOwner, ListenerHost, RawInput } from "./pointer-source.ts";
import { createPointerSource } from "./pointer-source.ts";

/** 入力時刻の取得品質。domain の ClockQuality と同じ値。 */
export type InputClockQuality =
  | "monotonic"
  | "event_time"
  | "fallback"
  | "unknown";

/** 採点へ渡す正規化済みの入力。DOM イベントは含めない。 */
export interface InputEdge {
  readonly clockQuality: InputClockQuality;
  readonly kind: InputKind;
  readonly occurredAtClientMonoMs: ClientMonoMs;
  readonly owner: InputOwner;
  readonly sequence: number;
}

export interface VisibilityHost {
  addEventListener: (type: string, listener: (event: Event) => void) => void;
  removeEventListener: (type: string, listener: (event: Event) => void) => void;
  readonly visibilityState?: string;
}

export interface InputAdapterOptions {
  readonly button: ListenerHost & {
    releasePointerCapture?: (pointerId: number) => void;
    setPointerCapture?: (pointerId: number) => void;
  };
  readonly documentHost?: VisibilityHost;
  readonly emit: (edge: InputEdge) => void;
  /** イベント時刻が使えないときの端末単調時刻。 */
  readonly now?: () => number;
  readonly windowHost: ListenerHost;
}

export interface InputAdapter {
  /** 生成したリスナーを外す。保持中ならキャンセルを記録する。 */
  readonly dispose: () => void;
  /** 入力枠の終端。保持中なら枠末尾の時刻で解放する。 */
  readonly endFrameAt: (clientMonoMs: ClientMonoMs) => void;
  readonly isHeld: () => boolean;
}

interface HeldState {
  readonly owner: InputOwner;
  readonly startMs: number;
}

function sameOwner(a: InputOwner, b: InputOwner): boolean {
  if (a.kind === "pointer" && b.kind === "pointer") {
    return a.pointerId === b.pointerId;
  }
  if (a.kind === "key" && b.kind === "key") {
    return a.code === b.code;
  }
  return false;
}

function monotonicNow(): number {
  if (typeof performance !== "undefined") {
    return performance.now();
  }
  return Date.now();
}

/**
 * ブラウザーの生イベントを InputEdge へ正規化する。
 * 1人につき同時保持は1つ。記録はイベントハンドラー内で即時に行い、
 * 描画・通信・rAF の完了を待たない。採点・HP には触れない。
 */
export function createInputAdapter(options: InputAdapterOptions): InputAdapter {
  const now = options.now ?? monotonicNow;
  let held: HeldState | null = null;
  let sequence = 0;

  const timeOf = (
    eventTimeStamp: number
  ): {
    readonly ms: number;
    readonly quality: InputClockQuality;
  } => {
    if (Number.isFinite(eventTimeStamp) && eventTimeStamp > 0) {
      return { ms: eventTimeStamp, quality: "monotonic" };
    }
    return { ms: now(), quality: "fallback" };
  };

  const push = (
    kind: InputKind,
    owner: InputOwner,
    ms: number,
    quality: InputClockQuality
  ) => {
    sequence += 1;
    options.emit({
      clockQuality: quality,
      kind,
      occurredAtClientMonoMs: asClientMonoMs(ms),
      owner,
      sequence,
    });
  };

  const record = (input: RawInput) => {
    const time = timeOf(input.timeStamp);

    if (input.kind === "press") {
      if (held !== null) {
        return;
      }
      held = { owner: input.owner, startMs: time.ms };
      push("press", input.owner, time.ms, time.quality);
      return;
    }

    if (held === null || !sameOwner(held.owner, input.owner)) {
      return;
    }

    const { owner, startMs } = held;
    const releaseMs = Math.max(time.ms, startMs);
    held = null;
    push(input.kind, owner, releaseMs, time.quality);
  };

  const cancelHeld = () => {
    if (held === null) {
      return;
    }
    const ms = now();
    const { owner } = held;
    held = null;
    push("cancel", owner, ms, "fallback");
  };

  const disposePointer = createPointerSource({
    button: options.button,
    emit: record,
    windowHost: options.windowHost,
  });
  const disposeKeyboard = createKeyboardSource({
    emit: record,
    windowHost: options.windowHost,
  });

  const onBlur = () => {
    cancelHeld();
  };

  const onVisibilityChange = () => {
    if (options.documentHost?.visibilityState === "hidden") {
      cancelHeld();
    }
  };

  options.windowHost.addEventListener("blur", onBlur);
  options.documentHost?.addEventListener(
    "visibilitychange",
    onVisibilityChange
  );

  return {
    dispose: () => {
      cancelHeld();
      disposePointer();
      disposeKeyboard();
      options.windowHost.removeEventListener("blur", onBlur);
      options.documentHost?.removeEventListener(
        "visibilitychange",
        onVisibilityChange
      );
    },
    endFrameAt: (clientMonoMs) => {
      if (held === null) {
        return;
      }
      const { owner, startMs } = held;
      const ms = Math.max(clientMonoMs as number, startMs);
      held = null;
      push("release", owner, ms, "fallback");
    },
    isHeld: () => held !== null,
  };
}
