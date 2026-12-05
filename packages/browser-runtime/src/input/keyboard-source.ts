import type { RawInput } from "./pointer-source.ts";

/** 読み取るキーボードイベントの最小形。 */
export interface KeyboardLikeEvent {
  readonly code?: string;
  readonly key?: string;
  readonly repeat?: boolean;
  readonly timeStamp: number;
}

export interface KeyboardSourceOptions {
  readonly emit: (input: RawInput) => void;
  readonly windowHost: {
    addEventListener: (type: string, listener: (event: Event) => void) => void;
    removeEventListener: (
      type: string,
      listener: (event: Event) => void
    ) => void;
  };
}

function asKeyboardEvent(event: Event): KeyboardLikeEvent | null {
  const candidate = event as unknown as KeyboardLikeEvent;
  if (typeof candidate.timeStamp !== "number") {
    return null;
  }
  return candidate;
}

function codeOf(event: KeyboardLikeEvent): string | null {
  const code = event.code || event.key;
  return typeof code === "string" && code.length > 0 ? code : null;
}

/**
 * keydown / keyup を正規化する。キーリピートは押下に数えない。
 * 押下中の別キー・別キーの解放はアダプター側で除く。
 */
export function createKeyboardSource(
  options: KeyboardSourceOptions
): () => void {
  const onDown = (event: Event) => {
    const parsed = asKeyboardEvent(event);
    if (!parsed || parsed.repeat === true) {
      return;
    }
    const code = codeOf(parsed);
    if (code === null) {
      return;
    }
    options.emit({
      kind: "press",
      owner: { kind: "key", code },
      timeStamp: parsed.timeStamp,
    });
  };

  const onUp = (event: Event) => {
    const parsed = asKeyboardEvent(event);
    if (!parsed) {
      return;
    }
    const code = codeOf(parsed);
    if (code === null) {
      return;
    }
    options.emit({
      kind: "release",
      owner: { kind: "key", code },
      timeStamp: parsed.timeStamp,
    });
  };

  options.windowHost.addEventListener("keydown", onDown);
  options.windowHost.addEventListener("keyup", onUp);

  return () => {
    options.windowHost.removeEventListener("keydown", onDown);
    options.windowHost.removeEventListener("keyup", onUp);
  };
}
