import type { Fraction, PlayerId, RoundId } from "@morse/domain";

/** ネットワーク終了・運営中断の理由。勝敗は resolve の結果から決まる。 */
export type BattleEndCommandReason =
  | "all_players_disconnected"
  | "host_disconnected"
  | "operator_aborted";

/** 戦闘へ投入するコマンド。 */
export type BattleCommand =
  | { readonly type: "start_battle" }
  | { readonly type: "prepare_round"; readonly roundId: RoundId }
  | {
      readonly playerId: PlayerId;
      readonly roundId: RoundId;
      readonly score: number;
      readonly type: "submit_attempt";
    }
  | {
      readonly damageOverride?: Fraction;
      readonly revision: number;
      readonly roundId: RoundId;
      readonly scores: readonly number[];
      readonly type: "resolve_round";
    }
  | { readonly type: "acknowledge_result" }
  | {
      readonly reason: BattleEndCommandReason;
      readonly type: "end_battle";
    };
