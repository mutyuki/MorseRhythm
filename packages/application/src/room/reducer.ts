import type { Fraction } from "@morse/domain";
import { determineOutcome, resolveRound, subtractHp } from "@morse/domain";

import type { BattleState, RoundResolution } from "./battle-state.ts";
import type { BattleCommand } from "./commands.ts";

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

function resolveProgress(
  state: BattleState,
  command: Extract<BattleCommand, { type: "resolve_round" }>
):
  | {
      readonly damage: Fraction;
      readonly ok: true;
      readonly outcome: "ongoing" | "won" | "lost";
      readonly progress: BattleState["progress"];
    }
  | { readonly error: BattleErrorCode; readonly ok: false } {
  if (command.damageOverride === undefined) {
    return resolveRound(state.progress, command.scores);
  }
  if (state.progress.outcome !== "ongoing") {
    return { error: "INVALID_PHASE", ok: false };
  }
  if (command.scores.length === 0) {
    return { error: "NO_ELIGIBLE_PLAYERS", ok: false };
  }
  if (
    command.scores.some(
      (score) =>
        !Number.isInteger(score) || score < 0 || score > state.progress.scoreMax
    )
  ) {
    return { error: "INVALID_SCORE", ok: false };
  }
  const hp = subtractHp(state.progress.hp, command.damageOverride);
  const completedRounds = state.progress.completedRounds + 1;
  const outcome = determineOutcome({
    completedRounds,
    hp,
    maxRounds: state.progress.maxRounds,
  });
  return {
    damage: command.damageOverride,
    ok: true,
    outcome,
    progress: { ...state.progress, completedRounds, hp, outcome },
  };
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

  const resolved = resolveProgress(state, command);
  if (!resolved.ok) {
    return fail(state, resolved.error);
  }
  const { damage: resolvedDamage, outcome, progress } = resolved;

  const resolution: RoundResolution = {
    damage: resolvedDamage,
    hpAfter: progress.hp.current,
    hpBefore: state.progress.hp.current,
    outcome,
    resultId: `round-result:${command.roundId}:${command.revision}`,
    revision: command.revision,
    roundId: command.roundId,
    scores: [...command.scores],
  };

  const ended = outcome !== "ongoing";
  const effects: BattleEffect[] = [
    { id: resolution.resultId, type: "round_resolved" },
  ];
  if (outcome === "won") {
    effects.push({
      id: `battle-won:${command.roundId}`,
      type: "battle_won",
    });
  } else if (outcome === "lost") {
    effects.push({
      id: `battle-lost:${command.roundId}`,
      type: "battle_lost",
    });
  }

  const nextState: BattleState = {
    ...state,
    endedReason: outcome === "ongoing" ? null : outcome,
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
