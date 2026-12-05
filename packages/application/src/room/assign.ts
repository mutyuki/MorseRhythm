import type {
  AssignmentId,
  AssignmentPolicy,
  AssignmentQuestion,
  DifficultyPolicy,
  PlayerId,
  RoundDifficulty,
} from "@morse/domain";
import {
  asAssignmentId,
  createFixedDifficultyPolicy,
  createSharedAssignmentPolicy,
} from "@morse/domain";

/** 割当に使う問題。表示に必要な単位と枠も持つ。 */
export interface RoundQuestion extends AssignmentQuestion {
  readonly frameUnits: number;
  readonly units: number;
}

/** 1人分の割当。全員同じ問題でもassignmentIdは別になる。 */
export interface Assignment {
  readonly assignmentId: AssignmentId;
  readonly difficulty: RoundDifficulty;
  readonly exampleEndsAtUnits: number;
  readonly exampleStartsAtUnits: number;
  readonly patternId: string;
  readonly playerId: PlayerId;
  readonly questionId: string;
}

/** 割当エラー。表示文言はUIが組み立てる。 */
export interface AssignError {
  readonly code: "CONFIG_INCOMPLETE" | "CONFIG_INVALID";
  readonly path: string;
}

/** 1ラウンド分の割当入力。 */
export interface AssignRoundInput {
  readonly assignmentPolicyId: string;
  readonly difficultyPolicyId: string;
  readonly epoch: number;
  readonly existingAssignments?: ReadonlyMap<PlayerId, Assignment>;
  readonly players: readonly PlayerId[];
  readonly questions: readonly RoundQuestion[];
  readonly roundIndex: number;
}

/** 割当結果。失敗時も既存の割当を保持して返す。 */
export type AssignRoundResult =
  | {
      readonly assignments: ReadonlyMap<PlayerId, Assignment>;
      readonly emptyReason: "NO_PLAYERS" | null;
      readonly ok: true;
    }
  | {
      readonly assignments: ReadonlyMap<PlayerId, Assignment>;
      readonly errors: readonly AssignError[];
      readonly ok: false;
    };

/** テスト・差し替え用のPolicy一覧。既定は組み込みポリシー。 */
export interface AssignRoundOptions {
  readonly assignmentPolicies?: readonly AssignmentPolicy[];
  readonly difficultyPolicies?: readonly DifficultyPolicy[];
}

const DEFAULT_ASSIGNMENT_POLICIES: readonly AssignmentPolicy[] = [
  createSharedAssignmentPolicy(),
];
const DEFAULT_DIFFICULTY_POLICIES: readonly DifficultyPolicy[] = [
  createFixedDifficultyPolicy(),
];

function findAssignmentPolicy(
  policies: readonly AssignmentPolicy[],
  id: string
): AssignmentPolicy | null {
  return policies.find((policy) => policy.id === id) ?? null;
}

function findDifficultyPolicy(
  policies: readonly DifficultyPolicy[],
  id: string
): DifficultyPolicy | null {
  return policies.find((policy) => policy.id === id) ?? null;
}

function assignmentIdOf(
  roundIndex: number,
  epoch: number,
  playerId: PlayerId
): AssignmentId {
  return asAssignmentId(`r${roundIndex}:e${epoch}:${playerId}`);
}

function fail(
  errors: readonly AssignError[],
  assignments: ReadonlyMap<PlayerId, Assignment>
): AssignRoundResult {
  return { assignments, errors, ok: false };
}

/**
 * 参加者ごとの割当を作る。
 *
 * - 未登録のPolicy IDは暗黙に既定へフォールバックせず CONFIG_INVALID
 * - 同じラウンドの再準備で questionId が変われば拒否し、元の割当を返す
 * - 参加者0人は空Mapと NO_PLAYERS を返す
 */
export function assignRound(
  input: AssignRoundInput,
  options: AssignRoundOptions = {}
): AssignRoundResult {
  const existing = input.existingAssignments ?? new Map();

  const assignmentPolicy = findAssignmentPolicy(
    options.assignmentPolicies ?? DEFAULT_ASSIGNMENT_POLICIES,
    input.assignmentPolicyId
  );
  if (!assignmentPolicy) {
    return fail(
      [{ code: "CONFIG_INVALID", path: "assignmentPolicyId" }],
      existing
    );
  }

  const difficultyPolicy = findDifficultyPolicy(
    options.difficultyPolicies ?? DEFAULT_DIFFICULTY_POLICIES,
    input.difficultyPolicyId
  );
  if (!difficultyPolicy) {
    return fail(
      [{ code: "CONFIG_INVALID", path: "difficultyPolicyId" }],
      existing
    );
  }

  if (input.questions.length === 0) {
    return fail([{ code: "CONFIG_INCOMPLETE", path: "questions" }], existing);
  }
  if (
    !Number.isInteger(input.roundIndex) ||
    input.roundIndex < 0 ||
    input.roundIndex >= input.questions.length
  ) {
    return fail([{ code: "CONFIG_INCOMPLETE", path: "roundIndex" }], existing);
  }

  if (input.players.length === 0) {
    return { assignments: new Map(), emptyReason: "NO_PLAYERS", ok: true };
  }

  const assigned = assignmentPolicy.assign({
    players: input.players,
    questions: input.questions,
    roundIndex: input.roundIndex,
  });

  const errors: AssignError[] = [];
  const assignments = new Map<PlayerId, Assignment>();

  for (const playerId of input.players) {
    const question = assigned.get(playerId);
    if (!question) {
      errors.push({ code: "CONFIG_INCOMPLETE", path: "players" });
      continue;
    }

    const previous = existing.get(playerId);
    if (previous && previous.questionId !== question.questionId) {
      errors.push({ code: "CONFIG_INVALID", path: "questionId" });
      continue;
    }

    const source = input.questions.find(
      (candidate) => candidate.questionId === question.questionId
    );
    if (!source) {
      errors.push({ code: "CONFIG_INVALID", path: "questionId" });
      continue;
    }

    assignments.set(playerId, {
      assignmentId:
        previous?.assignmentId ??
        assignmentIdOf(input.roundIndex, input.epoch, playerId),
      difficulty: difficultyPolicy.difficultyFor({
        pattern: { frameUnits: source.frameUnits },
        roundIndex: input.roundIndex,
      }),
      exampleEndsAtUnits: source.units,
      exampleStartsAtUnits: 0,
      patternId: question.patternId,
      playerId,
      questionId: question.questionId,
    });
  }

  if (errors.length > 0) {
    return fail(errors, existing);
  }

  return { assignments, emptyReason: null, ok: true };
}
