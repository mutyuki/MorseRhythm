import { asPlayerId, asRoundId, formatHp, hpToNumber } from "@morse/domain";
import { describe, expect, it } from "vitest";

import { createBattleState } from "./battle-state.js";
import type { BattleEffect, CommandResult } from "./reducer.js";
import { applyCommand } from "./reducer.js";

const CONFIG = { epoch: 1, maxHp: 100, maxRounds: 3, scoreMax: 100 };

function expectOk(result: CommandResult): CommandResult & { ok: true } {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error(`command failed: ${result.error}`);
  }
  return result;
}

function startBattle(config = CONFIG) {
  return expectOk(
    applyCommand(createBattleState(config), { type: "start_battle" })
  ).state;
}

function prepare(state: ReturnType<typeof startBattle>, round: number) {
  const roundId = asRoundId(`round-${round}`);
  return {
    roundId,
    state: expectOk(applyCommand(state, { type: "prepare_round", roundId }))
      .state,
  };
}

function resolve(
  state: ReturnType<typeof startBattle>,
  roundId: ReturnType<typeof asRoundId>,
  scores: readonly number[],
  revision = 1
) {
  return applyCommand(state, {
    revision,
    roundId,
    scores,
    type: "resolve_round",
  });
}

function playRound(
  state: ReturnType<typeof startBattle>,
  round: number,
  scores: readonly number[],
  revision = 1
) {
  const prepared = prepare(state, round);
  return {
    roundId: prepared.roundId,
    result: resolve(prepared.state, prepared.roundId, scores, revision),
  };
}

describe("戦闘の状態遷移", () => {
  it("10人満点を10ラウンドで勝利し、11問目は INVALID_PHASE", () => {
    let state = startBattle({
      epoch: 1,
      maxHp: 1000,
      maxRounds: 20,
      scoreMax: 100,
    });
    const perfect = Array.from({ length: 10 }, () => 100);

    for (let round = 1; round <= 10; round += 1) {
      const played = playRound(state, round, perfect);
      const { state: nextState } = expectOk(played.result);
      state = nextState;
      expect(hpToNumber(state.progress.hp)).toBe(1000 - round * 100);
    }

    expect(state.progress.outcome).toBe("won");
    expect(state.phase).toBe("ended");
    expect(state.endedReason).toBe("won");

    const rejected = applyCommand(state, {
      roundId: asRoundId("round-11"),
      type: "prepare_round",
    });
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.error).toBe("INVALID_PHASE");
    }
  });

  it("2人に100と0を注入するとダメージ50・HP950・個人得点を保持する", () => {
    const state = startBattle();
    const played = playRound(state, 1, [100, 0]);
    const result = expectOk(played.result);

    expect(result.state.progress.outcome).toBe("ongoing");
    expect(hpToNumber(result.state.progress.hp)).toBe(50);
    expect(formatHp(result.state.progress.hp, 1)).toBe("50.0");
    expect(result.state.lastResolution?.scores).toEqual([100, 0]);
    expect(result.state.lastResolution?.damage).toEqual({
      denominator: 1,
      numerator: 50,
    });
  });

  it("maxRounds=3 で3問未撃破なら敗北", () => {
    let state = startBattle();
    for (let round = 1; round <= 3; round += 1) {
      const { state: nextState } = expectOk(
        playRound(state, round, [10]).result
      );
      state = nextState;
    }

    expect(state.progress.outcome).toBe("lost");
    expect(state.phase).toBe("ended");
    expect(state.endedReason).toBe("lost");
  });

  it("最終問でHP0なら勝利（敗北より優先）", () => {
    let state = startBattle({
      epoch: 1,
      maxHp: 20,
      maxRounds: 20,
      scoreMax: 100,
    });
    for (let round = 1; round <= 20; round += 1) {
      const { state: nextState } = expectOk(
        playRound(state, round, [1]).result
      );
      state = nextState;
    }

    expect(state.progress.completedRounds).toBe(20);
    expect(state.progress.outcome).toBe("won");
    expect(state.endedReason).toBe("won");
  });

  it("同じ ResolveRound の再実行はHPを二重に減らさず、同じ結果IDを返す", () => {
    const state = startBattle();
    const prepared = prepare(state, 1);
    const first = expectOk(resolve(prepared.state, prepared.roundId, [100, 0]));
    const second = expectOk(
      resolve(prepared.state, prepared.roundId, [100, 0])
    );

    expect(hpToNumber(first.state.progress.hp)).toBe(50);
    expect(hpToNumber(second.state.progress.hp)).toBe(50);
    expect(second.state.lastResolution?.resultId).toBe(
      first.state.lastResolution?.resultId
    );
    expect(second.state.revision).toBe(first.state.revision);
  });

  it("開始後に再度 StartBattle すると INVALID_PHASE で状態が変わらない", () => {
    const state = startBattle();
    const before = {
      hp: state.progress.hp,
      phase: state.phase,
      revision: state.revision,
    };

    const again = applyCommand(state, { type: "start_battle" });

    expect(again.ok).toBe(false);
    if (!again.ok) {
      expect(again.error).toBe("INVALID_PHASE");
      expect(again.state.phase).toBe(before.phase);
      expect(again.state.progress.hp).toEqual(before.hp);
      expect(again.state.revision).toBe(before.revision);
    }
  });

  it("終了後は提出を受け付けない", () => {
    const { state } = expectOk(
      applyCommand(startBattle(), {
        type: "end_battle",
        reason: "host_disconnected",
      })
    );

    const submit = applyCommand(state, {
      playerId: asPlayerId("p1"),
      roundId: asRoundId("round-1"),
      score: 100,
      type: "submit_attempt",
    });

    expect(submit.ok).toBe(false);
    if (!submit.ok) {
      expect(submit.error).toBe("INVALID_PHASE");
    }
  });

  it("AcknowledgeResult は次問の開始を決めない", () => {
    const state = startBattle();
    const played = playRound(state, 1, [10]);
    const resolved = expectOk(played.result).state;

    // acknowledge せずに次の PrepareRound が通る
    const prepared = prepare(resolved, 2);
    expect(prepared.state.roundId).toBe(asRoundId("round-2"));
    expect(prepared.state.phase).toBe("perform");

    // acknowledge しても状態を変更するだけで、次問の可否に影響しない
    const acknowledged = expectOk(
      applyCommand(resolved, { type: "acknowledge_result" })
    );
    expect(acknowledged.state.phase).toBe("prepare");
    expect(acknowledged.state.progress).toEqual(resolved.progress);
  });

  it("有効参加者0人は NO_ELIGIBLE_PLAYERS でHP・進行を変えない", () => {
    const state = startBattle();
    const prepared = prepare(state, 1);
    const before = prepared.state.progress;

    const result = resolve(prepared.state, prepared.roundId, []);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("NO_ELIGIBLE_PLAYERS");
      expect(result.state.progress).toEqual(before);
    }
  });

  it("開始前の PrepareRound は INVALID_PHASE", () => {
    const result = applyCommand(createBattleState(CONFIG), {
      roundId: asRoundId("round-1"),
      type: "prepare_round",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("INVALID_PHASE");
    }
  });

  it("効果には一意なIDが付き、重複再生を避けられる", () => {
    const state = startBattle();
    const prepared = prepare(state, 1);
    const result = expectOk(resolve(prepared.state, prepared.roundId, [100]));
    const ids = result.effects.map((effect: BattleEffect) => effect.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(result.effects.map((effect) => effect.type)).toContain(
      "round_resolved"
    );
  });
});
