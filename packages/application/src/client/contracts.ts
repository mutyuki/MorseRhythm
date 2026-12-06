import type {
  AccompanimentPlan,
  AssignmentId,
  AttemptId,
  BattleId,
  ClientMonoMs,
  OffsetMs,
  PlayerId,
  RoomId,
  RoundId,
  ServerMonoMs,
} from "@morse/domain";

/** 画面の役割。ホスト画面は参加人数に数えない。 */
export const PLAYER_ROLES = ["host", "participant"] as const;
export type PlayerRole = (typeof PLAYER_ROLES)[number];

/** 接続状態。 */
export const CONNECTION_STATES = [
  "offline",
  "connecting",
  "online",
  "reconnecting",
] as const;
export type ConnectionState = (typeof CONNECTION_STATES)[number];

/** 参加時に選ぶ図形。色は役割固定で、図形は見た目だけに使う。 */
export const AVATAR_SHAPES = ["square", "triangle", "circle"] as const;
export type AvatarShape = (typeof AVATAR_SHAPES)[number];

/** 戦闘のフェーズ。 */
export const BATTLE_PHASES = [
  "lobby",
  "prepare",
  "question",
  "count_in",
  "example",
  "perform",
  "collect",
  "resolve",
  "ended",
] as const;
export type BattlePhase = (typeof BATTLE_PHASES)[number];

/** ActionResultが返す安定したエラーコード。表示文言はUI側で組み立てる。 */
export const ACTION_ERROR_CODES = [
  "ROOM_FULL",
  "NOT_HOST",
  "NOT_READY",
  "INVALID_NAME",
  "INVALID_AVATAR",
  "ROOM_NOT_FOUND",
  "NOT_ENOUGH_PLAYERS",
  "INVALID_PHASE",
  "AUDIO_UNAVAILABLE",
  "CONFIG_INCOMPLETE",
  "CONFIG_INVALID",
  "DISPOSED",
] as const;
export type ActionErrorCode = (typeof ACTION_ERROR_CODES)[number];

/** 操作を無効にしている理由。文言はUIが持ち、コードだけを返す。 */
export const AVAILABILITY_REASONS = [
  "NOT_HOST",
  "NOT_READY",
  "NOT_ENOUGH_PLAYERS",
  "AUDIO_UNAVAILABLE",
  "INVALID_PHASE",
  "NOT_JOINED",
  "NOT_INCLUDED",
  "DISCONNECTED",
] as const;
export type AvailabilityReason = (typeof AVAILABILITY_REASONS)[number];

/** 操作の結果。成功か、表示文言を持たないエラーコードだけを返す。 */
export type ActionResult =
  | {
      readonly ok: true;
      /** 部屋作成・参加の成功時に返す表示用コード。 */
      readonly roomCode?: string;
      readonly roomId?: string;
    }
  | { readonly ok: false; readonly error: ActionErrorCode };

/** 押下・解放・キャンセルの種別。 */
export const INPUT_KINDS = ["press", "release", "cancel"] as const;
export type InputKind = (typeof INPUT_KINDS)[number];

/** 入力時刻の取得品質。基準が違う値を区別する。 */
export const CLOCK_QUALITIES = [
  "monotonic",
  "event_time",
  "fallback",
  "unknown",
] as const;
export type ClockQuality = (typeof CLOCK_QUALITIES)[number];

/** UIからdomainへ渡す入力のプリミティブ。DOMイベントそのものは渡さない。 */
export interface InputSignal {
  readonly clockQuality: ClockQuality;
  readonly kind: InputKind;
  readonly occurredAtClientMonoMs: ClientMonoMs;
  readonly playerId: PlayerId;
}

/** UIが呼べる操作。ホスト専用・参加者専用の可否は実行時に検証する。 */
export interface GameActions {
  readonly acknowledgeResult: () => Promise<ActionResult>;
  readonly cancelInput: (input: InputSignal) => void;
  readonly createRoom: () => Promise<ActionResult>;
  readonly enableHostAudio: () => Promise<ActionResult>;
  readonly joinRoom: (
    roomCode: string,
    displayName?: string,
    avatarShape?: AvatarShape,
    avatarCoreShape?: AvatarShape
  ) => Promise<ActionResult>;
  readonly leaveRoom: () => Promise<ActionResult>;
  readonly press: (input: InputSignal) => void;
  readonly ready: () => Promise<ActionResult>;
  readonly release: (input: InputSignal) => void;
  readonly startBattle: () => Promise<ActionResult>;
  /** 入力窓内で記録した演奏をサーバー採点へ提出する。 */
  readonly submitAttempt: (
    played: readonly { readonly durationMs: number; readonly startMs: number }[]
  ) => Promise<ActionResult>;
}

/** GameActionsの操作名。操作可否の表と対応させる。 */
export type GameActionName = keyof GameActions;

/** 操作ごとの可否。UIはこの表だけを見てボタンを有効・無効にする。 */
export type ActionAvailability = Readonly<Record<GameActionName, boolean>>;

/** ボス（敵）の読み取りモデル。 */
export interface BossView {
  readonly bossId: string;
  readonly hp: number;
  readonly lastDamage: number | null;
  readonly maxHp: number;
}

/** 正解リズムの1音。単位は演奏単位（4単位=1拍）。 */
export interface RhythmNoteView {
  readonly durationUnits: number;
  readonly startUnits: number;
}

/** 正解リズムの休符区間。単位は演奏単位。 */
export interface RhythmRestView {
  readonly durationUnits: number;
  readonly startUnits: number;
}

/** お手本の譜面と演奏枠。秒・画面座標は持たない。 */
export interface ExampleRhythmView {
  readonly difficulty?: "easy" | "normal";
  readonly displayText?: string;
  readonly frameUnits: number;
  readonly notes: readonly RhythmNoteView[];
  readonly patternId: string;
  readonly reading: string;
  readonly rests: readonly RhythmRestView[];
}

/** 参加者ごとの割当。全員同じ問題でも1人ずつ別のassignmentIdを持つ。 */
export interface AssignmentView {
  readonly assignmentId: AssignmentId;
  readonly exampleEndsAtUnits: number;
  readonly exampleStartsAtUnits: number;
  readonly patternId: string;
  readonly playerId: PlayerId;
  readonly questionId: string;
}

/** 入力枠（サーバー単調時計）。 */
export interface InputWindowView {
  readonly endsAtServerMonoMs: ServerMonoMs;
  readonly startsAtServerMonoMs: ServerMonoMs;
}

/** 現在の問題の読み取りモデル。 */
export interface RoundView {
  readonly accompaniment: AccompanimentPlan;
  readonly assignment: AssignmentView | null;
  readonly bpm: number;
  readonly completedRounds: number;
  readonly example: ExampleRhythmView | null;
  readonly inputWindow: InputWindowView;
  readonly maxRounds: number;
  readonly showRhythmDuringInput: boolean;
}

/** 送信・受付の状態。 */
export const SUBMISSION_STATES = [
  "idle",
  "recording",
  "submitted",
  "pending",
  "excluded",
] as const;
export type SubmissionState = (typeof SUBMISSION_STATES)[number];

/** 参加者の読み取りモデル。 */
export interface PlayerView {
  readonly avatarCoreShape?: AvatarShape;
  readonly avatarShape: AvatarShape;
  readonly connection: ConnectionState;
  /** 表示名。未設定はnull（同名は許可する）。 */
  readonly displayName: string | null;
  readonly eligibleFromRound: number | null;
  readonly includedInRound: boolean;
  readonly pendingNextRound: boolean;
  readonly playerId: PlayerId;
  /** 自分の100点満点の得点。未確定はnull。 */
  readonly score: number | null;
  readonly submission: SubmissionState;
  /** 対象として参加したラウンドの100点満点得点の合計。 */
  readonly totalScore: number;
}

/** 自分の入力の読み取りモデル。押下の光は通信応答を待たず反映する。 */
export interface InputView {
  readonly isAccepted: boolean;
  readonly isHeld: boolean;
  readonly recordedNoteCount: number;
}

/** 同期品質。 */
export const SYNC_QUALITIES = ["unknown", "good", "fair", "poor"] as const;
export type SyncQuality = (typeof SYNC_QUALITIES)[number];

/** 音声の準備状態。 */
export const AUDIO_READINESS = ["unknown", "unavailable", "ready"] as const;
export type AudioReadiness = (typeof AUDIO_READINESS)[number];

/** 時刻と進行の読み取りモデル。時刻は単位ごとに別フィールド。 */
export interface TimingView {
  readonly audioReadiness: AudioReadiness;
  readonly nowServerMonoMs: ServerMonoMs;
  readonly phaseEndsAtServerMonoMs: ServerMonoMs;
  readonly phaseStartsAtServerMonoMs: ServerMonoMs;
  readonly syncQuality: SyncQuality;
}

/** 診断の読み取りモデル。 */
export interface DiagnosticsView {
  readonly adapterErrors: readonly string[];
  readonly clockOffsetMs: OffsetMs | null;
  readonly excludedReasons: readonly string[];
  readonly receivedCount: number;
  readonly rttMs: number | null;
  readonly submitDeadlineServerMonoMs: ServerMonoMs | null;
}

/** 確定した勝敗。endedは切断などによる終了。 */
export const BATTLE_OUTCOMES = ["won", "lost", "ended"] as const;
export type BattleOutcome = (typeof BATTLE_OUTCOMES)[number];

/** 戦闘終了の理由。 */
export type BattleEndReason = "all_players_disconnected" | "host_disconnected";

/** 現在の問題から除外された理由。 */
export type ExclusionReason = "disconnected" | "missed_deadline";

/** 集計結果の読み取りモデル。 */
export interface JudgementCounts {
  readonly close: number;
  readonly extra: number;
  readonly miss: number;
  readonly perfect: number;
}

export interface PlayerScoreView {
  readonly counts: JudgementCounts;
  readonly playerId: PlayerId;
  readonly score: number;
}

/** 1問分の確定結果。HPはサーバーが先に更新する。 */
export interface RoundResultView {
  readonly comboStreak?: number;
  readonly damage: number;
  readonly damageMultiplier?: number;
  readonly denominator: number;
  readonly excludedPlayerIds: readonly PlayerId[];
  readonly hpAfter: number;
  readonly hpBefore: number;
  readonly includedPlayerIds: readonly PlayerId[];
  readonly resolvedAtServerMonoMs: ServerMonoMs;
  readonly resultId: string;
  readonly roundId: RoundId;
  readonly scores: readonly PlayerScoreView[];
  readonly syncBonus?: boolean;
  readonly totalScore: number;
}

/** 問題の準備計画。イベントとスナップショットで同じ形を使う。 */
export interface RoundPlan {
  readonly accompaniment: AccompanimentPlan;
  readonly assignments: readonly AssignmentView[];
  readonly bpm: number;
  readonly configVersion: string;
  readonly eligiblePlayerIds: readonly PlayerId[];
  readonly epoch: number;
  readonly roundId: RoundId;
  readonly schedule: InputWindowView;
}

/** 表示用イベントの共通情報。 */
interface PresentationEventBase {
  readonly battleId: BattleId;
  readonly epoch: number;
  readonly eventId: string;
  readonly occurredAtServerMonoMs: ServerMonoMs;
  readonly revision: number;
  readonly roundId: RoundId | null;
}

export interface RoundPreparedEvent extends PresentationEventBase {
  readonly plan: RoundPlan;
  readonly type: "round_prepared";
}

export interface RoundScheduledEvent extends PresentationEventBase {
  readonly plan: RoundPlan;
  readonly type: "round_scheduled";
}

export interface AttemptAcceptedEvent extends PresentationEventBase {
  readonly attemptId: AttemptId;
  readonly playerId: PlayerId;
  readonly type: "attempt_accepted";
}

export interface PlayerExcludedEvent extends PresentationEventBase {
  readonly playerId: PlayerId;
  readonly reason: ExclusionReason;
  readonly type: "player_excluded";
}

export interface RoundResolvedEvent extends PresentationEventBase {
  readonly result: RoundResultView;
  readonly type: "round_resolved";
}

export interface BattleWonEvent extends PresentationEventBase {
  readonly type: "battle_won";
}

export interface BattleLostEvent extends PresentationEventBase {
  readonly type: "battle_lost";
}

export interface BattleEndedEvent extends PresentationEventBase {
  readonly reason: BattleEndReason;
  readonly type: "battle_ended";
}

export const NOTE_VERDICTS = ["perfect", "close", "miss"] as const;
export type NoteVerdict = (typeof NOTE_VERDICTS)[number];

/** 提出された入力1つ分のサーバー判定。入力が増えたときだけ配信する。 */
export interface NoteJudgedEvent extends PresentationEventBase {
  readonly inputSequence: number;
  readonly playerId: PlayerId;
  readonly serverMonoMs: ServerMonoMs;
  readonly type: "note_judged";
  readonly verdict: NoteVerdict;
}

export interface RuntimeFaultEvent extends PresentationEventBase {
  readonly code: string;
  readonly type: "runtime_fault";
}

/** UIが受け取る意味を持つイベント。 */
export type PresentationEvent =
  | RoundPreparedEvent
  | RoundScheduledEvent
  | AttemptAcceptedEvent
  | NoteJudgedEvent
  | PlayerExcludedEvent
  | RoundResolvedEvent
  | BattleWonEvent
  | BattleLostEvent
  | BattleEndedEvent
  | RuntimeFaultEvent;

/** バトル終了時の総合ランク。 */
export type BattleRank = "S" | "A" | "B" | "C";

/** バトル終了時の戦績サマリー。 */
export interface BattleSummaryView {
  readonly completedRounds: number;
  readonly maxComboStreak: number;
  readonly maxRounds: number;
  readonly rank: BattleRank;
  readonly teamPerfectRate: number;
}

/** 部屋と戦闘の読み取り専用状態。UIはこれを変更しない。 */
export interface GameView {
  readonly availability: ActionAvailability;
  /** availabilityで無効にしている操作の理由コード。 */
  readonly availabilityReasons: Readonly<
    Partial<Record<GameActionName, AvailabilityReason>>
  >;
  readonly battleId: BattleId | null;
  readonly battleSummary?: BattleSummaryView;
  readonly boss: BossView;
  readonly connection: ConnectionState;
  readonly diagnostics: DiagnosticsView;
  readonly epoch: number;
  readonly input: InputView;
  /** テスト・開発用のfixtureかどうか。trueの画面は実データではないと表示する。 */
  readonly isTestFixture: boolean;
  /** 確定した勝敗。未確定はnull。 */
  readonly outcome: BattleOutcome | null;
  readonly phase: BattlePhase;
  readonly players: readonly PlayerView[];
  readonly revision: number;
  readonly role: PlayerRole;
  readonly roomCode: string | null;
  readonly roomId: RoomId | null;
  readonly round: RoundView | null;
  readonly roundId: RoundId | null;
  readonly selfPlayerId: PlayerId | null;
  readonly timing: TimingView;
}

/** UIの窓口。状態購読・操作・表示用イベント購読を提供する。 */
export interface GameClient {
  readonly actions: GameActions;
  readonly dispose: () => void;
  readonly getSnapshot: () => Readonly<GameView>;
  readonly subscribe: (
    listener: (view: Readonly<GameView>) => void
  ) => () => void;
  readonly subscribeEffects: (
    listener: (event: Readonly<PresentationEvent>) => void
  ) => () => void;
}
