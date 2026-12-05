---
id: T02
title: "L-00: `pnpm dev:v2` と仮UIシェルを作る"
status: 完了
depends_on: T01
issue: "#3 https://github.com/mutyuki/MorseRhythm/issues/3"
assignee: "Issue Developer"
---
## 内容
`apps/web` に Svelte + Vite の仮UIシェルを作り、`pnpm dev:v2` で1コマンド起動できるようにする。画面は「ホスト」「参加者」「診断」の3面と、模擬モード/実端末モードの切替を持つ。表示はテキスト・ボタン・表だけで、実装状況を `apps/web/src/debug-ui/implementation-status.ts` の1つの表（L-00〜L-12 × 未実装/実装中/検証済み）から描画する。未実装の操作（部屋作成・参加・戦闘開始・押下・送信）は `disabled` で置き、押せるのに何も起きない状態や、固定点数で採点が動いたように見える表示を作らない。サーバー実装前でも起動できるよう、起動時の接続先表示は「未接続（L-08で実装）」とする。

依存: T01。workspace と vite/vitest の土台が無いと起動入口を作れない。

## テスト項目

  - 正常系: `pnpm dev:v2` → 表示されたURLを開くと3面と実装状況の表が出る。
  - 正常系: 実装状況表のL-00行だけが「検証済み」以外の正しい状態（未着手/実装中）で、行数がL-00〜L-12の13行。
  - 境界: 未実装ボタンを押す → 何も送信されず、`disabled` のまま。クリックイベントでダミー得点やダミーHPが書き換わらない。
  - 異常系: `implementation-status.ts` に未知のIDを入れる → 型エラーまたは表の検証テストが失敗する（列挙の取りこぼし検出）。
  - 回帰: 別タスクでホスト面のレイアウト文言を変えても、実装状況表と起動コマンドが壊れない（文言変更のみの差分で動作確認）。

## 変更ファイル
`apps/web/index.html`(新規)、`apps/web/vite.config.ts`(新規)、`apps/web/src/main.ts`(新規)、`apps/web/src/App.svelte`(新規)、`apps/web/src/debug-ui/HostPanel.svelte`(新規)、`apps/web/src/debug-ui/ParticipantPanel.svelte`(新規)、`apps/web/src/debug-ui/DiagnosticsPanel.svelte`(新規)、`apps/web/src/debug-ui/implementation-status.ts`(新規)、`apps/web/src/debug-ui/implementation-status.test.ts`(新規)、`package.json`（`dev:v2` 追記）

## 参照
`docs/design/verification.md` 1節（仮UIの3面と最小操作の正本）、`docs/design/logic-plan.md` L-00（未実装は無効表示）、`docs/design/contracts.md` 2節（将来表示する読み取りモデルの項目）。

## 完了条件
新規クローンで `pnpm install && pnpm dev:v2` だけから仮UIが開き、3面と13行の実装状況表が見え、未実装操作は全て無効表示で、ダミーの得点・HPがどこにも表示されない。
