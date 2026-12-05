import type { FixtureClient, PlayedNote } from "@morse/application";
import {
  asPlayerId,
  assignRound,
  createFixtureClient,
  createPrototypeCompatibleScoringPolicy,
} from "@morse/application";
import {
  createPattern,
  createProductBattleConfigSnapshot,
  DEFAULT_BATTLE_CONFIG,
  selectQuestions,
  WORDS_V1_POOL,
} from "@morse/content";

import { FakeClock } from "../../../../tests/support/fake-clock.js";
import { createSeededRandom } from "../../../../tests/support/seeded-random.js";
import type { ScoringScenario } from "../debug-ui/test-inputs.js";
import { createScoringTestInputs } from "../debug-ui/test-inputs.js";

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
  readonly reading: string;
  readonly text: string;
  readonly units: number;
}

/** 参加者面に出す自分の割当（読み取り専用）。 */
export interface DebugAssignmentInfo {
  readonly assignmentId: string;
  readonly difficulty: "easy" | "normal";
  readonly distinctAssignmentIds: number;
  readonly frameUnits: number;
  readonly morse: string;
  readonly playerCount: number;
  readonly reading: string;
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
  readonly assignment: DebugAssignmentInfo | null;
  readonly client: FixtureClient;
  readonly clock: FakeClock;
  readonly config: DebugConfigInfo;
  readonly scoringInputs: Record<ScoringScenario, readonly PlayedNote[]> | null;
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
      reading: word.reading,
      text: word.text,
      units: word.units,
    })),
  };
}

function readAssignment(
  selection: DebugSelectionInfo
): DebugAssignmentInfo | null {
  const players = Array.from(
    { length: DEFAULT_BATTLE_CONFIG.maxPlayers },
    (_, index) =>
      asPlayerId(index === 0 ? "fixture-player" : `fixture-player-${index + 1}`)
  );
  const questions = selection.words.map((entry) => ({
    frameUnits: entry.frameUnits,
    patternId: entry.id,
    questionId: entry.id,
    units: entry.units,
  }));

  const result = assignRound({
    assignmentPolicyId: DEFAULT_BATTLE_CONFIG.assignmentPolicyId,
    difficultyPolicyId: DEFAULT_BATTLE_CONFIG.difficultyPolicyId,
    epoch: 0,
    players,
    questions,
    roundIndex: 0,
  });
  if (!result.ok) {
    return null;
  }

  const [selfPlayer] = players;
  const self = selfPlayer ? result.assignments.get(selfPlayer) : undefined;
  const word = selection.words.find((entry) => entry.id === self?.patternId);
  if (!(self && word)) {
    return null;
  }

  return {
    assignmentId: self.assignmentId,
    difficulty: self.difficulty,
    distinctAssignmentIds: new Set(
      [...result.assignments.values()].map(
        (assignment) => assignment.assignmentId
      )
    ).size,
    frameUnits: word.frameUnits,
    morse: word.morse,
    playerCount: result.assignments.size,
    reading: word.reading,
    text: word.text,
    units: word.units,
  };
}

/** 仮UIへ注入するfixture一式を組み立てる（テスト・開発専用）。 */
export function createDebugClient(): DebugClientBundle {
  const clock = new FakeClock();
  const setup = readConfigInfo();
  const selection = readSelection(setup.required);
  const selfWord = selection.words.at(0);
  const pattern = selfWord
    ? createPattern(selfWord.reading, {
        barUnits: DEFAULT_BATTLE_CONFIG.barUnits,
        bpm: DEFAULT_BATTLE_CONFIG.bpm,
        minimumFrameUnits: DEFAULT_BATTLE_CONFIG.minimumFrameUnits,
      })
    : null;
  const scoringInputs =
    pattern?.ok === true
      ? createScoringTestInputs(
          pattern.pattern.notes,
          DEFAULT_BATTLE_CONFIG.bpm
        )
      : null;
  const scoring =
    pattern?.ok === true
      ? {
          case: {
            bpm: DEFAULT_BATTLE_CONFIG.bpm,
            pattern: pattern.pattern,
            windows: {
              closeWindowMs: DEFAULT_BATTLE_CONFIG.closeWindowMs,
              perfectWindowMs: DEFAULT_BATTLE_CONFIG.perfectWindowMs,
            },
          },
          policy: createPrototypeCompatibleScoringPolicy(),
        }
      : null;

  return {
    assignment: readAssignment(selection),
    client: createFixtureClient({
      clock,
      ...(scoring ? { scoring } : {}),
    }),
    clock,
    config: setup.config,
    scoringInputs,
    selection,
  };
}
