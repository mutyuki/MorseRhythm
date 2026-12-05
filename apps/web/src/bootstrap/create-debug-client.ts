import type { GameClient } from "@morse/application";
import { createFixtureClient } from "@morse/application";
import {
  createProductBattleConfigSnapshot,
  DEFAULT_BATTLE_CONFIG,
} from "@morse/content";

import { FakeClock } from "../../../../tests/support/fake-clock.js";

/** 診断面で使う固定seed。戦闘開始seedの固定を再現する。 */
export const DEBUG_SEED = "debug-seed";

/** 診断面に読み取り専用で出す設定情報。 */
export interface DebugConfigInfo {
  readonly errors: readonly { readonly code: string; readonly path: string }[];
  readonly hash: string;
  readonly seed: string;
  readonly version: number;
}

/** 仮UIへ注入するクライアント・偽時計・設定情報。 */
export interface DebugClientBundle {
  readonly client: GameClient;
  readonly clock: FakeClock;
  readonly config: DebugConfigInfo;
}

function readConfigInfo(): DebugConfigInfo {
  const snapshot = createProductBattleConfigSnapshot({
    ...DEFAULT_BATTLE_CONFIG,
    contentSeed: DEBUG_SEED,
  });

  if (!snapshot.ok) {
    return {
      errors: snapshot.errors,
      hash: "—",
      seed: DEBUG_SEED,
      version: 0,
    };
  }

  return {
    errors: [],
    hash: snapshot.snapshot.hash,
    seed: snapshot.snapshot.contentSeed,
    version: snapshot.snapshot.version,
  };
}

/** 仮UIへ注入するfixture一式を組み立てる（テスト・開発専用）。 */
export function createDebugClient(): DebugClientBundle {
  const clock = new FakeClock();

  return {
    client: createFixtureClient({ clock }),
    clock,
    config: readConfigInfo(),
  };
}
