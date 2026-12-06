import type {
  BattleOutcome,
  BattleProgress,
  Fraction,
  RoundId,
} from "@morse/domain";
import { createBattleProgress } from "@morse/domain";

import type { BattlePhase } from "../client/contracts.ts";

/** 戦闘終了の理由。勝敗とネットワーク終了・運営中断を区別する。 */
export type BattleTerminationReason =
  | BattleOutcome
  | "all_players_disconnected"
  | "host_disconnected"
  | "operator_aborted";

/** 1ラウンド分の確定結果。同じコマンドの再実行でも同じIDを使う。 */
export interface RoundResolution {
  readonly damage: Fraction;
  readonly hpAfter: Fraction;
  readonly hpBefore: Fraction;
  readonly outcome: BattleOutcome;
  readonly resultId: string;
  readonly revision: number;
  readonly roundId: RoundId;
  readonly scores: readonly number[];
}

/** 戦闘の状態。フェーズ・進行・直近の結果だけを持つ。 */
export interface BattleState {
  readonly endedReason: BattleTerminationReason | null;
  readonly epoch: number;
  readonly lastResolution: RoundResolution | null;
  readonly phase: BattlePhase;
  readonly progress: BattleProgress;
  readonly revision: number;
  readonly roundId: RoundId | null;
  readonly started: boolean;
}

/** 戦闘状態の初期化設定。値は BattleConfigSnapshot から供給する。 */
export interface BattleStateConfig {
  readonly epoch: number;
  readonly maxHp: number;
  readonly maxRounds: number;
  readonly scoreMax: number;
}

/** ロビーから開始前の状態を作る。 */
export function createBattleState(config: BattleStateConfig): BattleState {
  return {
    endedReason: null,
    epoch: config.epoch,
    lastResolution: null,
    phase: "lobby",
    progress: createBattleProgress({
      maxHp: config.maxHp,
      maxRounds: config.maxRounds,
      scoreMax: config.scoreMax,
    }),
    revision: 0,
    roundId: null,
    started: false,
  };
}
