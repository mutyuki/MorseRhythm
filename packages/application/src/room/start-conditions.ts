/** 開始条件の不足理由。 */
export type StartConditionError =
  | "NOT_ENOUGH_PLAYERS"
  | "NOT_READY"
  | "AUDIO_UNAVAILABLE";

/** 開始条件の入力。 */
export interface StartConditionInput {
  readonly audioReady: boolean;
  readonly participants: readonly { readonly ready: boolean }[];
}

export type StartConditionResult =
  | { readonly ok: true }
  | { readonly error: StartConditionError; readonly ok: false };

/**
 * 開始は「参加者1人以上」「接続中の全員ready」「ホスト音声ready」の
 * 3条件をすべて満たすときだけ許可する。
 */
export function checkStartConditions(
  input: StartConditionInput
): StartConditionResult {
  if (input.participants.length === 0) {
    return { error: "NOT_ENOUGH_PLAYERS", ok: false };
  }
  if (input.participants.some((participant) => !participant.ready)) {
    return { error: "NOT_READY", ok: false };
  }
  if (!input.audioReady) {
    return { error: "AUDIO_UNAVAILABLE", ok: false };
  }
  return { ok: true };
}
