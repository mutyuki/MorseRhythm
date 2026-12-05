export interface CollectWindowOptions {
  /** 通信回収猶予（ms）。入力終了とは別値。 */
  readonly graceMs: number;
  /** 入力終了時刻（サーバー単調ms）。 */
  readonly inputEndsAtMs: number;
}

export interface CollectWindow {
  readonly deadlineMs: () => number;
  readonly isLate: (receivedAtMs: number) => boolean;
  readonly isWithin: (receivedAtMs: number) => boolean;
}

/** 収集期限 = 入力終了時刻 + 通信回収猶予。 */
export function createCollectWindow(
  options: CollectWindowOptions
): CollectWindow {
  const deadline = options.inputEndsAtMs + options.graceMs;
  return {
    deadlineMs: () => deadline,
    isLate: (receivedAtMs) => receivedAtMs > deadline,
    isWithin: (receivedAtMs) => receivedAtMs <= deadline,
  };
}

export type SubmissionState =
  | "pending"
  | "disconnected"
  | "submitted"
  | "excluded";

export interface WindowParticipant {
  readonly playerId: string;
  readonly score: number | null;
  readonly state: SubmissionState;
}

export interface WindowScore {
  readonly playerId: string;
  readonly score: number;
}

/**
 * 期限満了時の未着は空演奏0点として分母に残す。
 * 切断・除外だけを分母から外す（残りを有利にしない）。
 */
export function finalizeWindowScores(
  participants: readonly WindowParticipant[]
): readonly WindowScore[] {
  return participants
    .filter(
      (participant) =>
        participant.state !== "disconnected" && participant.state !== "excluded"
    )
    .map((participant) => ({
      playerId: participant.playerId,
      score: participant.score ?? 0,
    }));
}
