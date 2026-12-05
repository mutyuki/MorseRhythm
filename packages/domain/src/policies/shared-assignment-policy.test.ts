import { describe, expect, it } from "vitest";

import { asPlayerId } from "../ids.js";
import type { AssignmentQuestion } from "./assignment-policy.js";
import { createSharedAssignmentPolicy } from "./shared-assignment-policy.js";

const QUESTIONS: readonly AssignmentQuestion[] = [
  { patternId: "w001", questionId: "w001" },
  { patternId: "w002", questionId: "w002" },
];

describe("SharedAssignmentPolicy", () => {
  it("全員へ同じ問題を割り当てる", () => {
    const policy = createSharedAssignmentPolicy();
    const players = ["p1", "p2", "p3"].map(asPlayerId);
    const assignment = policy.assign({
      players,
      questions: QUESTIONS,
      roundIndex: 1,
    });

    expect(assignment.size).toBe(3);
    for (const playerId of players) {
      expect(assignment.get(playerId)).toEqual(QUESTIONS[1]);
    }
  });

  it("出題列が空なら空の割当を返す", () => {
    const policy = createSharedAssignmentPolicy();
    const assignment = policy.assign({
      players: [asPlayerId("p1")],
      questions: [],
      roundIndex: 0,
    });

    expect(assignment.size).toBe(0);
  });
});
