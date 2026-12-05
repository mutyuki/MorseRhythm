/** 入力所有者。pointerId またはキーコードのどちらか一方だけを持つ。 */
export type InputOwner =
  | { readonly kind: "pointer"; readonly pointerId: number }
  | { readonly kind: "key"; readonly code: string };

/** 押下・解放・キャンセルの生入力。DOM イベントは外へ出さない。 */
export interface RawInput {
  readonly kind: "press" | "release" | "cancel";
  readonly owner: InputOwner;
  readonly timeStamp: number;
}

/** addEventListener / removeEventListener だけを持つ対象。 */
export interface ListenerHost {
  addEventListener: (
    type: string,
    listener: (event: Event) => void,
    options?: boolean | { readonly capture?: boolean }
  ) => void;
  removeEventListener: (
    type: string,
    listener: (event: Event) => void,
    options?: boolean | { readonly capture?: boolean }
  ) => void;
}

/** pointer capture を持つ要素。無い環境では何もしない。 */
export interface PointerCaptureHost {
  releasePointerCapture?: (pointerId: number) => void;
  setPointerCapture?: (pointerId: number) => void;
}

/** sourc が読み取る pointer イベントの最小形。 */
export interface PointerLikeEvent {
  readonly pointerId: number;
  readonly timeStamp: number;
}

export interface PointerSourceOptions {
  readonly button: ListenerHost & PointerCaptureHost;
  readonly emit: (input: RawInput) => void;
  readonly windowHost: ListenerHost;
}

function asPointerEvent(event: Event): PointerLikeEvent | null {
  const candidate = event as unknown as Partial<PointerLikeEvent>;
  if (typeof candidate.pointerId !== "number") {
    return null;
  }
  if (typeof candidate.timeStamp !== "number") {
    return null;
  }
  return { pointerId: candidate.pointerId, timeStamp: candidate.timeStamp };
}

/**
 * pointerdown / pointerup / pointercancel を正規化する。
 * ボタン外の解放は window 側でも拾い、重複はアダプター側で除く。
 */
export function createPointerSource(options: PointerSourceOptions): () => void {
  let capturedPointerId: number | null = null;

  const emitFor = (
    kind: RawInput["kind"],
    event: Event,
    pointerId?: number
  ) => {
    const parsed = asPointerEvent(event);
    if (!parsed) {
      return;
    }
    options.emit({
      kind,
      owner: { kind: "pointer", pointerId: pointerId ?? parsed.pointerId },
      timeStamp: parsed.timeStamp,
    });
  };

  const onDown = (event: Event) => {
    const parsed = asPointerEvent(event);
    if (!parsed) {
      return;
    }
    capturedPointerId = parsed.pointerId;
    options.button.setPointerCapture?.(parsed.pointerId);
    emitFor("press", event);
  };

  const onUp = (event: Event) => {
    emitFor("release", event);
  };

  const onCancel = (event: Event) => {
    emitFor("cancel", event);
  };

  const onWindowUp = (event: Event) => {
    if (capturedPointerId === null) {
      return;
    }
    emitFor("release", event, capturedPointerId);
  };

  const onWindowCancel = (event: Event) => {
    if (capturedPointerId === null) {
      return;
    }
    emitFor("cancel", event, capturedPointerId);
  };

  options.button.addEventListener("pointerdown", onDown);
  options.button.addEventListener("pointerup", onUp);
  options.button.addEventListener("pointercancel", onCancel);
  options.windowHost.addEventListener("pointerup", onWindowUp, true);
  options.windowHost.addEventListener("pointercancel", onWindowCancel, true);

  return () => {
    options.button.removeEventListener("pointerdown", onDown);
    options.button.removeEventListener("pointerup", onUp);
    options.button.removeEventListener("pointercancel", onCancel);
    options.windowHost.removeEventListener("pointerup", onWindowUp, true);
    options.windowHost.removeEventListener(
      "pointercancel",
      onWindowCancel,
      true
    );
    if (capturedPointerId !== null) {
      options.button.releasePointerCapture?.(capturedPointerId);
    }
    capturedPointerId = null;
  };
}
