import { resolveRound } from "@morse/domain";

import type { BattleState, RoundResolution } from "./battle-state.js";
import type { BattleCommand } from "./commands.js";

/** コマンド拒否の理由。 */
export type BattleErrorCode =
  | "INVALID_PHASE"
  | "INVALID_SCORE"
  | "NO_ELIGIBLE_PLAYERS";

/** UIへ渡す効果。同じIDは重複再生しない。 */
export interface BattleEffect {
  readonly id: string;
  readonly type:
    | "attempt_submitted"
    | "battle_ended"
    | "battle_lost"
    | "battle_started"
    | "battle_won"
    | "result_acknowledged"
    | "round_prepared"
    | "round_resolved";
}

/** コマンド適用の結果。失敗時も現在の状態を返す。 */
export type CommandResult =
  | {
      readonly effects: readonly BattleEffect[];
      readonly ok: true;
      readonly state: BattleState;
    }
  | {
      readonly error: BattleErrorCode;
      readonly ok: false;
      readonly state: BattleState;
    };

function fail(state: BattleState, error: BattleErrorCode): CommandResult {
  return { error, ok: false, state };
}

function accept(
  state: BattleState,
  effects: readonly BattleEffect[],
  patch: Partial<BattleState>
): CommandResult {
  return {
    effects,
    ok: true,
    state: { ...state, ...patch, revision: state.revision + 1 },
  };
}

function isResolveRetry(
  state: BattleState,
  command: Extract<BattleCommand, { type: "resolve_round" }>
): boolean {
  return (
    state.lastResolution?.roundId === command.roundId &&
    state.lastResolution.revision === command.revision
  );
}

function retryEffects(state: BattleState): readonly BattleEffect[] {
  const resolution = state.lastResolution;
  return resolution
    ? [{ id: resolution.resultId, type: "round_resolved" }]
    : [];
}

function applyResolve(
  state: BattleState,
  command: Extract<BattleCommand, { type: "resolve_round" }>
): CommandResult {
  // 同じ roundId + revision の再実行は、同じ結果IDでHPを変えない。
  if (isResolveRetry(state, command)) {
    return { effects: retryEffects(state), ok: true, state };
  }
  if (
    !state.started ||
    (state.phase !== "perform" && state.phase !== "collect")
  ) {
    return fail(state, "INVALID_PHASE");
  }
  if (state.roundId !== command.roundId) {
    return fail(state, "INVALID_PHASE");
  }

  const result = resolveRound(state.progress, command.scores);
  if (!result.ok) {
    return fail(state, result.error);
  }

  const { progress } = result;
  const resolution: RoundResolution = {
    damage: result.damage,
    hpAfter: progress.hp.current,
    hpBefore: state.progress.hp.current,
    outcome: result.outcome,
    resultId: `round-result:${command.roundId}:${command.revision}`,
    revision: command.revision,
    roundId: command.roundId,
    scores: [...command.scores],
  };

  const ended = result.outcome !== "ongoing";
  const effects: BattleEffect[] = [
    { id: resolution.resultId, type: "round_resolved" },
  ];
  if (result.outcome === "won") {
    effects.push({
      id: `battle-won:${command.roundId}`,
      type: "battle_won",
    });
  } else if (result.outcome === "lost") {
    effects.push({
      id: `battle-lost:${command.roundId}`,
      type: "battle_lost",
    });
  }

  const nextState: BattleState = {
    ...state,
    endedReason: result.outcome === "ongoing" ? null : result.outcome,
    lastResolution: resolution,
    phase: ended ? "ended" : "resolve",
    progress,
    revision: state.revision + 1,
  };

  return { effects, ok: true, state: nextState };
}

/** コマンドを純粋に適用し、次状態と効果を返す。 */
export function applyCommand(
  state: BattleState,
  command: BattleCommand
): CommandResult {
  switch (command.type) {
    case "start_battle":
      if (state.started) {
        return fail(state, "INVALID_PHASE");
      }
      return accept(
        state,
        [{ id: `battle-started:${state.epoch}`, type: "battle_started" }],
        { phase: "prepare", started: true }
      );

    case "prepare_round":
      if (
        !state.started ||
        (state.phase !== "prepare" && state.phase !== "resolve")
      ) {
        return fail(state, "INVALID_PHASE");
      }
      return accept(
        state,
        [
          {
            id: `round-prepared:${command.roundId}:${state.revision + 1}`,
            type: "round_prepared",
          },
        ],
        {
          lastResolution: null,
          phase: "perform",
          roundId: command.roundId,
        }
      );

    case "submit_attempt":
      if (
        !state.started ||
        state.phase !== "perform" ||
        state.roundId !== command.roundId
      ) {
        return fail(state, "INVALID_PHASE");
      }
      return accept(
        state,
        [
          {
            id: `attempt:${command.roundId}:${command.playerId}:${state.revision + 1}`,
            type: "attempt_submitted",
          },
        ],
        {}
      );

    case "resolve_round":
      return applyResolve(state, command);

    case "acknowledge_result":
      if (state.phase !== "resolve" || !state.lastResolution) {
        return fail(state, "INVALID_PHASE");
      }
      return accept(
        state,
        [
          {
            id: `ack:${state.lastResolution.resultId}`,
            type: "result_acknowledged",
          },
        ],
        { phase: "prepare" }
      );

    case "end_battle":
      if (!state.started || state.phase === "ended") {
        return fail(state, "INVALID_PHASE");
      }
      return accept(
        state,
        [
          {
            id: `battle-ended:${command.reason}`,
            type: "battle_ended",
          },
        ],
        { endedReason: command.reason, phase: "ended" }
      );

    default:
      return fail(state, "INVALID_PHASE");
  }
}
