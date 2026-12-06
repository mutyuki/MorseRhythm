import type { GameView } from "@morse/application";

export type WaitReason =
  | "wait"
  | "pending"
  | "excluded"
  | "reconnecting"
  | "ended"
  | "host_disconnected"
  | "rematch";

export function waitReasonOf(
  view: GameView,
  hostDisconnected: boolean
): WaitReason {
  if (view.connection !== "online") {
    return "reconnecting";
  }
  if (hostDisconnected) {
    return "host_disconnected";
  }
  const self = view.players.find(
    (player) => player.playerId === view.selfPlayerId
  );
  if (view.phase === "ended") {
    return self?.pendingNextRound ? "rematch" : "ended";
  }
  if (view.phase === "lobby") {
    return (self?.totalScore ?? 0) > 0 ? "rematch" : "wait";
  }
  if (self?.pendingNextRound) {
    return "pending";
  }
  if (self && !self.includedInRound) {
    return "excluded";
  }
  return "wait";
}

export function waitSubtext(
  view: GameView | null,
  reason: WaitReason
): string | null {
  if (!view || reason !== "wait") {
    return null;
  }
  switch (view.phase) {
    case "count_in":
      return "もうすぐ始まるよ！";
    case "example":
      return "お手本をきいてね";
    case "collect":
      return "集計中…";
    case "lobby":
      return "ホストの開始を待っています";
    default:
      return null;
  }
}

export function waitText(reason: WaitReason): string {
  switch (reason) {
    case "pending":
      return "次の問題から参加します";
    case "excluded":
      return "今回は対象外です";
    case "reconnecting":
      return "再接続中";
    case "ended":
      return "終了しました";
    case "host_disconnected":
      return "ホストが切断されました";
    case "rematch":
      return "ホストが開始するまでお待ちください";
    case "wait":
      return "お待ちください";
    default:
      return "お待ちください";
  }
}

/** P3を出せる条件。可否はavailabilityを正とし、画面側でフェーズを再判定しない。 */
export function canPress(view: GameView): boolean {
  const self = view.players.find(
    (player) => player.playerId === view.selfPlayerId
  );
  return (
    view.phase === "perform" &&
    view.connection === "online" &&
    self?.includedInRound === true &&
    self.submission !== "excluded" &&
    view.availability.press &&
    view.availability.submitAttempt
  );
}

export function resultText(view: GameView): string {
  if (view.outcome === "won") {
    return "CLEAR";
  }
  if (view.outcome === "lost") {
    return "FAILED";
  }
  return "終了しました";
}
