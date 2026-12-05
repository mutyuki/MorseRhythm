import type { PlayerId } from "@morse/domain";

export interface RoundParticipant {
  readonly connected: boolean;
  readonly playerId: PlayerId;
  readonly score: number | null;
}

export interface RoundStanding {
  readonly damage: number;
  readonly excludedPlayerIds: readonly PlayerId[];
  readonly includedPlayerIds: readonly PlayerId[];
  readonly scores: readonly {
    readonly playerId: PlayerId;
    readonly score: number;
  }[];
}

/**
 * 接続中の参加者だけで分子・分母を作る。切断者は得点を送っていても除外する。
 * 全員切断なら damage 0（0除算しない）。
 */
export function computeRoundStanding(
  participants: readonly RoundParticipant[]
): RoundStanding {
  const included = participants.filter((participant) => participant.connected);
  const excludedPlayerIds = participants
    .filter((participant) => !participant.connected)
    .map((participant) => participant.playerId);
  const scores = included.map((participant) => ({
    playerId: participant.playerId,
    score: participant.score ?? 0,
  }));
  const total = scores.reduce((sum, entry) => sum + entry.score, 0);
  const damage = scores.length === 0 ? 0 : total / scores.length;

  return {
    damage,
    excludedPlayerIds,
    includedPlayerIds: included.map((participant) => participant.playerId),
    scores,
  };
}
