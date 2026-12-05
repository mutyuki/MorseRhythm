import type { GameClient } from "@morse/application";
import { createFixtureClient } from "@morse/application";

/** 仮UIへ注入するfixtureクライアントを組み立てる（テスト・開発専用）。 */
export function createDebugClient(): GameClient {
  return createFixtureClient({
    scheduler: {
      scheduleRepeating: (callback, intervalMs) => {
        const timerId = window.setInterval(callback, intervalMs);
        return () => {
          window.clearInterval(timerId);
        };
      },
    },
    tickIntervalMs: 1000,
  });
}
