export interface HostDisconnectedInput {
  readonly ended: boolean;
  readonly hostConnected: boolean;
}

export interface HostDisconnectedDecision {
  readonly reason: "host_disconnected" | null;
  readonly shouldEnd: boolean;
}

/**
 * ホスト切断は参加者が残っていても終了する。引き継ぎ・再選出はしない。
 */
export function decideHostDisconnected(
  input: HostDisconnectedInput
): HostDisconnectedDecision {
  if (input.ended || input.hostConnected) {
    return { reason: null, shouldEnd: false };
  }
  return { reason: "host_disconnected", shouldEnd: true };
}

export type BattleEndReason = "all_players_disconnected" | "host_disconnected";

/** 終了イベントを一度だけ確定するためのガード。 */
export function createBattleEndGuard(): {
  readonly end: (reason: BattleEndReason) => BattleEndReason | null;
  readonly endedReason: () => BattleEndReason | null;
} {
  let ended: BattleEndReason | null = null;
  return {
    end: (reason) => {
      if (ended !== null) {
        return null;
      }
      ended = reason;
      return reason;
    },
    endedReason: () => ended,
  };
}
