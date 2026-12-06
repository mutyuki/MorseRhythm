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
      return "通信が切れました";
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

/** お手本終了直前の先行入力受付（300ms前）を出せる条件。 */
export function canPreArm(view: GameView): boolean {
  const self = view.players.find(
    (player) => player.playerId === view.selfPlayerId
  );
  return (
    view.phase === "example" &&
    view.connection === "online" &&
    self?.includedInRound === true &&
    !self.pendingNextRound &&
    self.submission !== "excluded" &&
    Boolean(view.round?.inputWindow)
  );
}

const IN_APP_BROWSER_UA =
  /\b(?:Line|Instagram|FBAN|FBAV|Twitter|MicroMessenger)\b/iu;

/** LINE・Instagram・X等のアプリ内ブラウザかどうかを判定する。 */
export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP_BROWSER_UA.test(userAgent);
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

export type ScoreTierId = "perfect" | "great" | "nice" | "next";

export interface ScoreTier {
  readonly colorVar: string;
  readonly id: ScoreTierId;
  readonly label: string;
}

/** スコア帯ごとの表示ラベルとテーマ色トークンを返す。 */
export function scoreTierOf(score: number | null): ScoreTier {
  if (score === 100) {
    return {
      colorVar: "var(--mr-judge-perfect)",
      id: "perfect",
      label: "PERFECT!!",
    };
  }
  if (score !== null && score >= 80) {
    return {
      colorVar: "var(--mr-hit)",
      id: "great",
      label: "GREAT!",
    };
  }
  if (score !== null && score >= 50) {
    return {
      colorVar: "var(--mr-player)",
      id: "nice",
      label: "NICE!",
    };
  }
  return {
    colorVar: "var(--mr-wait)",
    id: "next",
    label: "NEXT!",
  };
}

export interface RecordedNote {
  readonly durationMs: number;
  readonly startMs: number;
}

const NOTE_START_MIN_MS = -400;
const NOTE_LATE_CLAMP_MARGIN_MS = 500;
const NOTE_LATE_DROP_MARGIN_MS = 700;

/**
 * 押下開始・終了時刻から提出用ノートを組み立てる。
 * 入力窓終了から大きく遅れた押下は破棄し、範囲外によるラウンド全体の無効化を防ぐ。
 */
export function buildNote(
  pressStartMs: number,
  releaseEndMs: number,
  baseMs: number,
  windowMs: number | null
): RecordedNote | null {
  if (
    !(
      Number.isFinite(pressStartMs) &&
      Number.isFinite(releaseEndMs) &&
      Number.isFinite(baseMs)
    )
  ) {
    return null;
  }
  const rawStart = pressStartMs - baseMs;
  const safeWindow =
    windowMs !== null && Number.isFinite(windowMs) && windowMs > 0
      ? windowMs
      : null;
  if (
    safeWindow !== null &&
    rawStart >= safeWindow + NOTE_LATE_DROP_MARGIN_MS
  ) {
    return null;
  }
  const startMs =
    safeWindow === null
      ? Math.max(NOTE_START_MIN_MS, rawStart)
      : Math.min(
          safeWindow + NOTE_LATE_CLAMP_MARGIN_MS,
          Math.max(NOTE_START_MIN_MS, rawStart)
        );
  const rawDuration = Math.max(1, releaseEndMs - pressStartMs);
  const durationMs =
    safeWindow === null
      ? rawDuration
      : Math.min(safeWindow + NOTE_LATE_CLAMP_MARGIN_MS, rawDuration);
  return { durationMs, startMs };
}

const PUBLIC_ROOM_CODE_PATTERN = /^[A-Z0-9_-]{1,12}$/u;

/** GET /public-room の JSON 応答から部屋コードを取り出す。 */
export function parsePublicRoomCode(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const raw = (payload as { readonly roomCode?: unknown }).roomCode;
  if (typeof raw !== "string") {
    return null;
  }
  const normalized = raw.trim().toUpperCase();
  return PUBLIC_ROOM_CODE_PATTERN.test(normalized) ? normalized : null;
}
