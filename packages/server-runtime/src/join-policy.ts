import type { PlayerRecord, RejoinResult } from "./rejoin.ts";
import { joinOrRejoin } from "./rejoin.ts";

export interface JoinPolicyOptions {
  readonly maxPlayers?: number;
}

export interface JoinPolicy {
  readonly join: (input: {
    readonly currentRoundIndex: number;
    readonly ended: boolean;
    readonly playerId?: string;
    readonly players: readonly PlayerRecord[];
  }) => RejoinResult;
}

/** 上限10人と終了済み拒否を1箇所に固定する。 */
export function createJoinPolicy(options: JoinPolicyOptions = {}): JoinPolicy {
  const maxPlayers = options.maxPlayers ?? 10;
  return {
    join: (input) => joinOrRejoin(input, maxPlayers),
  };
}
