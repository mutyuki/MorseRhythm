export interface PlayerRecord {
  readonly eligibleFromRound: number | null;
  readonly pendingNextRound: boolean;
  readonly playerId: string;
}

export interface RejoinInput {
  readonly currentRoundIndex: number;
  readonly ended: boolean;
  readonly playerId?: string;
  readonly players: readonly PlayerRecord[];
}

export type RejoinResult =
  | {
      readonly kind: "rejoined" | "joined";
      readonly player: PlayerRecord;
      readonly players: readonly PlayerRecord[];
    }
  | { readonly error: "BATTLE_ENDED" | "ROOM_FULL"; readonly kind: "error" };

/**
 * 復帰は既存IDを再認証し、新規は新IDを発行する。どちらも当問には入れず、
 * 次問（currentRoundIndex + 1）から対象にする。終了済みは再開しない。
 */
export function joinOrRejoin(
  input: RejoinInput,
  maxPlayers = 10
): RejoinResult {
  if (input.ended) {
    return { error: "BATTLE_ENDED", kind: "error" };
  }
  const nextRound = input.currentRoundIndex + 1;

  if (input.playerId) {
    const existing = input.players.find(
      (record) => record.playerId === input.playerId
    );
    if (!existing) {
      return { error: "BATTLE_ENDED", kind: "error" };
    }
    const player: PlayerRecord = {
      ...existing,
      eligibleFromRound: nextRound,
      pendingNextRound: true,
    };
    return {
      kind: "rejoined",
      player,
      players: input.players.map((candidate) =>
        candidate.playerId === player.playerId ? player : candidate
      ),
    };
  }

  if (input.players.length >= maxPlayers) {
    return { error: "ROOM_FULL", kind: "error" };
  }
  const player: PlayerRecord = {
    eligibleFromRound: nextRound,
    pendingNextRound: true,
    playerId: `player-${input.players.length + 1}`,
  };
  return {
    kind: "joined",
    player,
    players: [...input.players, player],
  };
}
