/** DOM に依存せず、入力アダプターのリスナーを検査するための偽ターゲット。 */
export interface FakeEventInit extends Record<string, unknown> {
  readonly timeStamp?: number;
}

export type FakeListener = (event: Event) => void;

export class FakeEventTarget {
  readonly listeners = new Map<string, Set<FakeListener>>();
  visibilityState = "visible";

  addEventListener(
    type: string,
    listener: FakeListener,
    _options?: boolean | { readonly capture?: boolean }
  ): void {
    const set = this.listeners.get(type) ?? new Set<FakeListener>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(
    type: string,
    listener: FakeListener,
    _options?: boolean | { readonly capture?: boolean }
  ): void {
    this.listeners.get(type)?.delete(listener);
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }

  emit(type: string, init: FakeEventInit = {}): void {
    const event = {
      type,
      timeStamp: init.timeStamp ?? 0,
      ...init,
    } as unknown as Event;
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event);
    }
  }
}

/** 押下・解放・キャンセルをまとめて発生させる補助。 */
export function emitPointer(
  target: FakeEventTarget,
  type: "pointerdown" | "pointerup" | "pointercancel",
  pointerId: number,
  timeStamp: number
): void {
  target.emit(type, { pointerId, timeStamp });
}

export function emitKey(
  target: FakeEventTarget,
  type: "keydown" | "keyup",
  code: string,
  timeStamp: number,
  repeat = false
): void {
  target.emit(type, { code, repeat, timeStamp });
}
