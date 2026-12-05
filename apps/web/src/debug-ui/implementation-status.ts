/** 仮UIに出すロジック層の段階。並び順が表示順になる。 */
export const IMPLEMENTATION_STAGE_IDS = [
  "L-00",
  "L-01",
  "L-02",
  "L-03",
  "L-04",
  "L-05",
  "L-06",
  "L-07",
  "L-08",
  "L-09",
  "L-10",
  "L-11",
  "L-12",
] as const;

/** 実装状況の段階ID。 */
export type ImplementationStageId = (typeof IMPLEMENTATION_STAGE_IDS)[number];

/** 実装状況の表示状態。 */
export const IMPLEMENTATION_STATES = ["未着手", "実装中", "検証済み"] as const;

/** 実装状況の状態。 */
export type ImplementationState = (typeof IMPLEMENTATION_STATES)[number];

/** 実装状況表の1行。 */
export interface ImplementationStage {
  /** 段階ID（L-00〜L-12）。 */
  readonly id: ImplementationStageId;
  /** 画面に出す短い見出し。 */
  readonly label: string;
  /** その段階で何ができるようになるかの短い説明。 */
  readonly summary: string;
  /** 実装状況。 */
  readonly state: ImplementationState;
}

/**
 * 仮UIが描画する唯一の実装状況表。
 *
 * 未実装の段階を実装済みに見せないため、状態はここだけで管理する。
 * L-00 は本タスク（仮UIシェル）のレビューと本人確認が終わるまで「実装中」とし、
 * 確認後に「検証済み」へ上げる。
 */
export const IMPLEMENTATION_STAGES: readonly ImplementationStage[] =
  Object.freeze([
    {
      id: "L-00",
      label: "開発入口と仮UI",
      summary: "pnpm workspace、検証基盤、3面の仮UIシェル",
      state: "実装中",
    },
    {
      id: "L-01",
      label: "型と公開境界",
      summary: "ドメイン型、GameClient契約、依存境界の検査",
      state: "未着手",
    },
    {
      id: "L-02",
      label: "設定と決定的な実行環境",
      summary: "BattleConfig、Policy、偽時計と乱数",
      state: "未着手",
    },
    {
      id: "L-03",
      label: "モールスと問題割当",
      summary: "読みの正規化、譜面、words.v1、割当方針",
      state: "未着手",
    },
    {
      id: "L-04",
      label: "採点",
      summary: "50/100ms判定、系列整列、個人得点",
      state: "未着手",
    },
    {
      id: "L-05",
      label: "戦闘状態とダメージ",
      summary: "状態遷移、人数平均ダメージ、勝敗",
      state: "未着手",
    },
    {
      id: "L-06",
      label: "インメモリ協力戦",
      summary: "ホスト1人と参加者1〜10人で1戦を完走",
      state: "未着手",
    },
    {
      id: "L-07",
      label: "実入力とホスト音声",
      summary: "ブラウザー入力、お手本、伴奏の予約再生",
      state: "未着手",
    },
    {
      id: "L-08",
      label: "実通信",
      summary: "部屋サーバー、WebSocket、実行時検証",
      state: "未着手",
    },
    {
      id: "L-09",
      label: "切断と提出の回復",
      summary: "切断除外、再送、復帰と途中参加",
      state: "未着手",
    },
    {
      id: "L-10",
      label: "時計同期と予約",
      summary: "ClockProbe、ClockModel、将来時刻予約",
      state: "未着手",
    },
    {
      id: "L-11",
      label: "携帯回線での検証",
      summary: "HTTPS/WSS公開構成と実機試遊",
      state: "未着手",
    },
    {
      id: "L-12",
      label: "ロジック層の完了判定",
      summary: "公開契約固定、表示差し替え試験、完了ゲート",
      state: "未着手",
    },
  ]);

const STAGE_ID_SET: ReadonlySet<string> = new Set(IMPLEMENTATION_STAGE_IDS);

/** 文字列が既知の段階IDかを判定する。 */
export function isImplementationStageId(
  value: string
): value is ImplementationStageId {
  return STAGE_ID_SET.has(value);
}
