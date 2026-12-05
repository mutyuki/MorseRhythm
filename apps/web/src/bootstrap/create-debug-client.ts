import type { GameClient } from "@morse/application";
import { createFixtureClient } from "@morse/application";
import {
  createProductBattleConfigSnapshot,
  DEFAULT_BATTLE_CONFIG,
  selectQuestions,
  WORDS_V1_POOL,
} from "@morse/content";

import { FakeClock } from "../../../../tests/support/fake-clock.js";
import { createSeededRandom } from "../../../../tests/support/seeded-random.js";

/** 診断面で使う固定seed。戦闘開始seedの固定を再現する。 */
export const DEBUG_SEED = "debug-seed";

/** 診断面に読み取り専用で出す設定情報。 */
export interface DebugConfigInfo {
  readonly errors: readonly { readonly code: string; readonly path: string }[];
  readonly hash: string;
  readonly seed: string;
  readonly version: number;
}

/** 診断面に出す選択語の読み取り情報。 */
export interface DebugSelectedWord {
  readonly frameUnits: number;
  readonly id: string;
  readonly morse: string;
  readonly text: string;
  readonly units: number;
}

/** 診断面に出す出題選択の情報（読み取り専用）。 */
export interface DebugSelectionInfo {
  readonly available: number;
  readonly error: "CONFIG_INCOMPLETE" | null;
  readonly required: number;
  readonly seed: string;
  readonly words: readonly DebugSelectedWord[];
}

/** 仮UIへ注入するクライアント・偽時計・設定・選択情報。 */
export interface DebugClientBundle {
  readonly client: GameClient;
  readonly clock: FakeClock;
  readonly config: DebugConfigInfo;
  readonly selection: DebugSelectionInfo;
}

interface DebugSetup {
  readonly config: DebugConfigInfo;
  readonly required: number;
}

function readConfigInfo(): DebugSetup {
  const snapshot = createProductBattleConfigSnapshot({
    ...DEFAULT_BATTLE_CONFIG,
    contentSeed: DEBUG_SEED,
  });

  if (!snapshot.ok) {
    return {
      config: {
        errors: snapshot.errors,
        hash: "—",
        seed: DEBUG_SEED,
        version: 0,
      },
      required: 0,
    };
  }

  return {
    config: {
      errors: [],
      hash: snapshot.snapshot.hash,
      seed: snapshot.snapshot.contentSeed,
      version: snapshot.snapshot.version,
    },
    required: snapshot.snapshot.values.maxRounds,
  };
}

function readSelection(required: number): DebugSelectionInfo {
  const available = WORDS_V1_POOL.words.length;
  const random = createSeededRandom(DEBUG_SEED);

  if (!random.ok) {
    return {
      available,
      error: "CONFIG_INCOMPLETE",
      required,
      seed: DEBUG_SEED,
      words: [],
    };
  }

  const selected = selectQuestions("words.v1", required, random.random);
  if (!selected.ok) {
    return {
      available,
      error: "CONFIG_INCOMPLETE",
      required,
      seed: DEBUG_SEED,
      words: [],
    };
  }

  return {
    available,
    error: null,
    required,
    seed: DEBUG_SEED,
    words: selected.words.map((word) => ({
      frameUnits: word.frameUnits,
      id: word.id,
      morse: word.morse,
      text: word.text,
      units: word.units,
    })),
  };
}

/** 仮UIへ注入するfixture一式を組み立てる（テスト・開発専用）。 */
export function createDebugClient(): DebugClientBundle {
  const clock = new FakeClock();
  const setup = readConfigInfo();

  return {
    client: createFixtureClient({ clock }),
    clock,
    config: setup.config,
    selection: readSelection(setup.required),
  };
}
