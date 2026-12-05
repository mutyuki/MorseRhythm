import type { AssignmentPolicy } from "@morse/domain";
import { asAssignmentPolicyId, asPlayerId } from "@morse/domain";
import { describe, expect, it } from "vitest";
import type { Assignment, RoundQuestion } from "./assign.js";
import { assignRound } from "./assign.js";

const QUESTIONS: readonly RoundQuestion[] = [
  { frameUnits: 32, patternId: "w001", questionId: "w001", units: 9 },
  { frameUnits: 48, patternId: "w002", questionId: "w002", units: 35 },
  { frameUnits: 32, patternId: "w003", questionId: "w003", units: 11 },
  { frameUnits: 48, patternId: "w004", questionId: "w004", units: 39 },
];

const BASE_INPUT = {
  assignmentPolicyId: "shared.v1",
  difficultyPolicyId: "fixed.v1",
  epoch: 1,
  players: Array.from({ length: 10 }, (_, index) =>
    asPlayerId(`player-${index + 1}`)
  ),
  questions: QUESTIONS,
  roundIndex: 0,
} as const;

function assignmentIds(assignments: ReadonlyMap<string, Assignment>): string[] {
  return [...assignments.values()].map((assignment) => assignment.assignmentId);
}

describe("ラウンド割当", () => {
  it("10人へ同じpatternId・全員別assignmentId・playerIdと1対1で割り当てる", () => {
    const result = assignRound(BASE_INPUT);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.assignments.size).toBe(10);
    expect(result.emptyReason).toBeNull();
    expect(new Set(assignmentIds(result.assignments)).size).toBe(10);

    const patternIds = new Set(
      [...result.assignments.values()].map((assignment) => assignment.patternId)
    );
    expect(patternIds.size).toBe(1);
    expect(patternIds.has("w001")).toBe(true);

    for (const player of BASE_INPUT.players) {
      const assignment = result.assignments.get(player);
      expect(assignment?.playerId).toBe(player);
    }
  });

  it("参加者1人でも割当1件を返す", () => {
    const result = assignRound({
      ...BASE_INPUT,
      players: [asPlayerId("solo")],
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.assignments.size).toBe(1);
      const assignment = result.assignments.get(asPlayerId("solo"));
      expect(assignment?.exampleStartsAtUnits).toBe(0);
      expect(assignment?.exampleEndsAtUnits).toBe(QUESTIONS[0]?.units);
    }
  });

  it("参加者0人は空Mapと明示的な理由を返す", () => {
    const result = assignRound({ ...BASE_INPUT, players: [] });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.assignments.size).toBe(0);
      expect(result.emptyReason).toBe("NO_PLAYERS");
    }
  });

  it("未登録のPolicy IDを CONFIG_INVALID で拒否する", () => {
    const policy = assignRound({
      ...BASE_INPUT,
      assignmentPolicyId: "unknown.v1",
    });
    const difficulty = assignRound({
      ...BASE_INPUT,
      difficultyPolicyId: "unknown.v1",
    });

    expect(policy).toMatchObject({ ok: false });
    expect(difficulty).toMatchObject({ ok: false });
    if (!policy.ok) {
      expect(policy.errors).toContainEqual({
        code: "CONFIG_INVALID",
        path: "assignmentPolicyId",
      });
    }
    if (!difficulty.ok) {
      expect(difficulty.errors).toContainEqual({
        code: "CONFIG_INVALID",
        path: "difficultyPolicyId",
      });
    }
  });

  it("同じラウンドの再準備で別questionIdを要求されると拒否し、元の割当を維持する", () => {
    const first = assignRound(BASE_INPUT);
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }

    const switchingPolicy: AssignmentPolicy = {
      assign: ({ players }) => {
        const map = new Map();
        for (const [index, player] of players.entries()) {
          map.set(player, QUESTIONS[(index + 1) % QUESTIONS.length]);
        }
        return map;
      },
      id: asAssignmentPolicyId("test-switching.v1"),
    };

    const again = assignRound(
      {
        ...BASE_INPUT,
        assignmentPolicyId: "test-switching.v1",
        existingAssignments: first.assignments,
      },
      { assignmentPolicies: [switchingPolicy] }
    );

    expect(again.ok).toBe(false);
    if (!again.ok) {
      expect(again.errors).toContainEqual({
        code: "CONFIG_INVALID",
        path: "questionId",
      });
      expect(again.assignments).toBe(first.assignments);
    }
  });

  it("差し替えたPolicy（参加者別の別問題）でも割当を作れる", () => {
    const differentPolicy: AssignmentPolicy = {
      assign: ({ players, questions }) => {
        const map = new Map();
        for (const [index, player] of players.entries()) {
          const question = questions[index % questions.length];
          if (question) {
            map.set(player, question);
          }
        }
        return map;
      },
      id: asAssignmentPolicyId("test-different.v1"),
    };

    const result = assignRound(
      {
        ...BASE_INPUT,
        assignmentPolicyId: "test-different.v1",
        players: [asPlayerId("a"), asPlayerId("b")],
      },
      { assignmentPolicies: [differentPolicy] }
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.assignments.get(asPlayerId("a"))?.patternId).toBe("w001");
      expect(result.assignments.get(asPlayerId("b"))?.patternId).toBe("w002");
    }
  });

  it("難易度は演奏枠から決まり、進行indexで変わらない", () => {
    const first = assignRound(BASE_INPUT);
    const later = assignRound({ ...BASE_INPUT, roundIndex: 3 });

    expect(first.ok && later.ok).toBe(true);
    if (first.ok && later.ok) {
      expect(first.assignments.get(asPlayerId("player-1"))?.difficulty).toBe(
        "easy"
      );
      expect(later.assignments.get(asPlayerId("player-1"))?.difficulty).toBe(
        "normal"
      );
    }
  });

  it("出題列が空・roundIndex範囲外は CONFIG_INCOMPLETE", () => {
    const empty = assignRound({ ...BASE_INPUT, questions: [] });
    const outOfRange = assignRound({ ...BASE_INPUT, roundIndex: 99 });

    expect(empty.ok).toBe(false);
    expect(outOfRange.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.errors[0]?.code).toBe("CONFIG_INCOMPLETE");
    }
    if (!outOfRange.ok) {
      expect(outOfRange.errors[0]?.code).toBe("CONFIG_INCOMPLETE");
    }
  });
});
