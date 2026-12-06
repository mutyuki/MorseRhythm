import type { GameView } from "@morse/application";

export type HostScene =
  | "lobby"
  | "entry"
  | "count_in"
  | "example"
  | "perform"
  | "collect"
  | "attack"
  | "ended";

/** 発音予約済みの区間は通知到着ではなく、同じ絶対時刻から描画する。 */
export function timedSceneOf(
  view: GameView | null,
  serverNowMs: number
): HostScene {
  const round = view?.round;
  if (
    !(
      view &&
      round?.example &&
      ["count_in", "example", "perform"].includes(view.phase)
    )
  ) {
    return sceneOf(view?.phase ?? "lobby");
  }
  const inputStart = round.inputWindow.startsAtServerMonoMs;
  const exampleStart =
    inputStart - (round.example.frameUnits * 60_000) / round.bpm / 4;
  if (serverNowMs < exampleStart) {
    return "count_in";
  }
  if (serverNowMs < inputStart) {
    return "example";
  }
  if (serverNowMs < round.inputWindow.endsAtServerMonoMs) {
    return "perform";
  }
  return "collect";
}

export function sceneOf(phase: GameView["phase"]): HostScene {
  switch (phase) {
    case "lobby":
      return "lobby";
    case "prepare":
    case "question":
      return "entry";
    case "count_in":
      return "count_in";
    case "example":
      return "example";
    case "perform":
      return "perform";
    case "collect":
      return "collect";
    case "resolve":
      return "attack";
    case "ended":
      return "ended";
    default:
      return "lobby";
  }
}

export function startReasonText(
  reason: string | undefined,
  playerCount: number
): string {
  if (reason === "NOT_ENOUGH_PLAYERS" || playerCount === 0) {
    return "参加者0人";
  }
  if (reason === "NOT_READY") {
    return "準備待ち";
  }
  if (reason === "AUDIO_UNAVAILABLE") {
    return "音声を開始できません";
  }
  if (reason === "INVALID_PHASE") {
    return "開始できません";
  }
  return "";
}

export function resultLabel(
  outcome: GameView["outcome"],
  disconnected: boolean
): "CLEAR" | "FAILED" | "ENDED" | "DISCONNECTED" {
  if (disconnected) {
    return "DISCONNECTED";
  }
  if (outcome === "won") {
    return "CLEAR";
  }
  if (outcome === "lost") {
    return "FAILED";
  }
  return "ENDED";
}

export function damageText(
  damage: number | null,
  denominator: number | null
): string {
  if (damage === null) {
    return "";
  }
  return denominator === null
    ? `ダメージ ${Math.round(damage)}`
    : `ダメージ ${Math.round(damage)}（${denominator}人平均）`;
}

export function verdictSummary(counts: {
  readonly close: number;
  readonly extra: number;
  readonly miss: number;
  readonly perfect: number;
}): "perfect" | "close" | "miss" {
  if (counts.miss + counts.extra === 0 && counts.close === 0) {
    return "perfect";
  }
  if (counts.miss + counts.extra === 0) {
    return "close";
  }
  return "miss";
}
