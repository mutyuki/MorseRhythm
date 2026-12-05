export interface AllDisconnectedInput {
  readonly connectedPlayerIds: readonly string[];
  readonly ended: boolean;
}

export interface AllDisconnectedDecision {
  readonly reason: "all_players_disconnected" | null;
  readonly shouldEnd: boolean;
}

/**
 * 接続中の有効参加者が0人なら終了する。ホストが残っていても終了し、
 * 未確定ラウンドのダメージは加算しない（HPは呼び出し側で保持）。
 */
export function decideAllDisconnected(
  input: AllDisconnectedInput
): AllDisconnectedDecision {
  if (input.ended || input.connectedPlayerIds.length > 0) {
    return { reason: null, shouldEnd: false };
  }
  return { reason: "all_players_disconnected", shouldEnd: true };
}
