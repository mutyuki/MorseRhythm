import type { GameView, JudgementCounts } from "@morse/application";

const COUNT_IN_BEATS = 4;

export type HostScene =
  | "lobby"
  | "entry"
  | "count_in"
  | "example"
  | "perform"
  | "collect"
  | "attack"
  | "ended";

export type TurnTone = "neutral" | "example" | "perform" | "attack";

export interface TurnBadge {
  readonly label: string;
  readonly tone: TurnTone;
}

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

export interface DamageBonusInfo {
  readonly comboStreak?: number | undefined;
  readonly damageMultiplier?: number | undefined;
  readonly syncBonus?: boolean | undefined;
}

export function damageText(
  damage: number | null,
  denominator: number | null,
  bonus?: DamageBonusInfo
): string {
  if (damage === null) {
    return "";
  }
  const rounded = Math.round(damage);
  const comboStreak = bonus?.comboStreak ?? 0;
  const hasCombo = comboStreak >= 2;
  const hasSync = bonus?.syncBonus === true;
  if (hasCombo || hasSync) {
    const parts: string[] = [];
    const multiplierText =
      typeof bonus?.damageMultiplier === "number" && bonus.damageMultiplier > 1
        ? `×${Number(bonus.damageMultiplier.toFixed(2))}`
        : "";
    if (hasCombo) {
      parts.push(
        multiplierText
          ? `${comboStreak}コンボ ${multiplierText}`
          : `${comboStreak}コンボ`
      );
    } else if (multiplierText) {
      parts.push(multiplierText);
    }
    if (hasSync) {
      parts.push("シンクロ！");
    }
    return `ダメージ ${rounded}！（${parts.join("・")}）`;
  }
  return denominator === null
    ? `ダメージ ${rounded}`
    : `ダメージ ${rounded}（${denominator}人平均）`;
}

export function verdictSummary(counts: {
  readonly close: number;
  readonly extra: number;
  readonly miss: number;
  readonly perfect: number;
}): "perfect" | "close" | "miss" {
  if (counts.perfect + counts.close + counts.miss + counts.extra === 0) {
    return "miss";
  }
  if (counts.miss + counts.extra === 0 && counts.close === 0) {
    return "perfect";
  }
  if (counts.miss + counts.extra === 0) {
    return "close";
  }
  return "miss";
}

/** 全参加者の判定回数を合算する。参加者が0件のときは null を返す。 */
export function aggregateCounts(
  scores: readonly { readonly counts: JudgementCounts }[]
): JudgementCounts | null {
  if (scores.length === 0) {
    return null;
  }
  let perfect = 0;
  let close = 0;
  let miss = 0;
  let extra = 0;
  for (const entry of scores) {
    perfect += entry.counts.perfect;
    close += entry.counts.close;
    miss += entry.counts.miss;
    extra += entry.counts.extra;
  }
  return { close, extra, miss, perfect };
}

export function summaryText(counts: JudgementCounts): string {
  const base = `${counts.perfect}ぴったり / ${counts.close}おしい / ${counts.miss}ミス`;
  return counts.extra > 0 ? `${base} / ${counts.extra}余分` : base;
}

export function turnBadgeOf(scene: HostScene, returning: boolean): TurnBadge {
  if (returning || scene === "attack") {
    return { label: "こうげき！", tone: "attack" };
  }
  switch (scene) {
    case "count_in":
    case "entry":
      return { label: "準備！", tone: "neutral" };
    case "example":
      return { label: "お手本 — きいてね", tone: "example" };
    case "perform":
      return { label: "みんなの番！", tone: "perform" };
    case "collect":
      return { label: "集計中…", tone: "neutral" };
    default:
      return { label: "", tone: "neutral" };
  }
}

/** count_in 中の残り拍を 4 → 3 → 2 → 1 で返す。開始前・終了後は null。 */
export function countInDigitOf(
  view: GameView | null,
  serverNowMs: number
): number | null {
  const round = view?.round;
  if (!(round?.example && timedSceneOf(view, serverNowMs) === "count_in")) {
    return null;
  }
  const beatMs = 60_000 / round.bpm;
  const exampleStartMs =
    round.inputWindow.startsAtServerMonoMs -
    (round.example.frameUnits * beatMs) / 4;
  const countInStartMs = exampleStartMs - COUNT_IN_BEATS * beatMs;
  const elapsedMs = serverNowMs - countInStartMs;
  if (elapsedMs < 0 || elapsedMs >= COUNT_IN_BEATS * beatMs) {
    return null;
  }
  return COUNT_IN_BEATS - Math.floor(elapsedMs / beatMs);
}

/** 現在の拍位置（0〜3）を返す。お手本開始時刻と同期する。 */
export function beatIndexOf(
  view: GameView | null,
  serverNowMs: number
): number {
  const round = view?.round;
  const beatMs = 60_000 / (round?.bpm ?? 120);
  const anchorMs = round?.example
    ? round.inputWindow.startsAtServerMonoMs -
      (round.example.frameUnits * beatMs) / 4
    : 0;
  const beat = Math.floor((serverNowMs - anchorMs) / beatMs);
  return ((beat % 4) + 4) % 4;
}

export function roundCounterText(
  completedRounds: number | undefined,
  maxRounds: number | undefined
): string {
  const total = maxRounds ?? 20;
  const current = Math.min((completedRounds ?? 0) + 1, total);
  return `第 ${current} / ${total} 問`;
}
