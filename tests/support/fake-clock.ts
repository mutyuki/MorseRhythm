import type {
  ClockPort,
  MonotonicMs,
} from "../../packages/application/src/ports/clock.js";
import { asMonotonicMs } from "../../packages/application/src/ports/clock.js";

interface TimerEntry {
  active: boolean;
  at: number;
  readonly listener: () => void;
}

/**
 * テスト・開発用の単調時計。実時間を待たずに期限を発火する。
 *
 * `setNow` は戻せない（単調性）。表示だけを戻すテスト操作は
 * `resetForTest` を使い、保留中の期限は残り時間を保ったまま再基準化する。
 */
export class FakeClock implements ClockPort {
  #now = 0;
  #timers: TimerEntry[] = [];

  readonly now = (): MonotonicMs => asMonotonicMs(this.#now);

  readonly schedule = (at: MonotonicMs, listener: () => void): (() => void) => {
    const entry: TimerEntry = { active: true, at, listener };
    this.#timers.push(entry);
    return () => {
      entry.active = false;
    };
  };

  get pendingCount(): number {
    return this.#timers.filter((timer) => timer.active).length;
  }

  setNow(value: number): void {
    if (!Number.isFinite(value)) {
      throw new TypeError("単調時計の値が有限ではありません");
    }
    if (value < this.#now) {
      throw new RangeError("単調時計を戻すことはできません");
    }
    this.#now = value;
    this.#fireDue();
  }

  advance(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) {
      throw new RangeError("進める時間は0以上の有限数にしてください");
    }
    this.setNow(this.#now + ms);
  }

  /** 表示用に時刻を0へ戻すテスト操作。確定済みの状態には触れない。 */
  resetForTest(): void {
    const previous = this.#now;
    this.#now = 0;
    this.#timers = this.#timers.map((timer) => ({
      ...timer,
      at: Math.max(0, timer.at - previous),
    }));
  }

  #fireDue(): void {
    while (true) {
      const due = this.#timers
        .filter((timer) => timer.active && timer.at <= this.#now)
        .toSorted((left, right) => left.at - right.at)
        .at(0);

      if (!due) {
        return;
      }

      this.#now = Math.max(this.#now, due.at);
      due.active = false;
      this.#timers = this.#timers.filter((timer) => timer !== due);
      due.listener();
    }
  }
}
