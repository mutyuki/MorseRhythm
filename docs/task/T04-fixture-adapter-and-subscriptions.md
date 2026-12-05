---
id: T04
title: "L-01: fixture アダプターと購読/dispose を仮UIへ接続する"
status: 完了
depends_on: T03
issue: "#7 https://github.com/mutyuki/MorseRhythm/issues/7"
assignee: "Issue Developer"
---
## 内容
`apps/web/src/bootstrap/` に、`GameClient` を満たすfixtureアダプター（`packages/application/src/client/fixture-client.ts`、テスト・開発専用）を作り、仮UIへ明示的に注入する。fixtureの `GameView` には `isTestFixture: true` を持たせ、仮UIの全画面に「テスト表示（実データではありません）」を出す。`subscribe` は解除関数を返し、同じリスナーを二重解除しても例外にせず、`dispose` 後は通知せずタイマーも残さない。仮UIのレイアウト（面の並び・見出し・表の列）を変えても契約型とfixtureを修正しないことを、実際に1画面のレイアウト変更だけで確認する。操作は fixture でも成功/エラーコードを返し、UIがメッセージを自前で組み立てる形にする。

依存: T03。`GameClient`/`GameView` の型と境界検査が無いと注入先を作れない。

## テスト項目

  - 正常系: リスナー2つを購読 → 1回の状態更新で各1回だけ呼ばれる。
  - 正常系: 片方の解除後 → 解除した側は呼ばれず、残りは呼ばれる。二重解除 → 例外なし。
  - 境界: 同一リスナー関数を2回購読 → 2回登録として扱うか1回に正規化するかを実装で決め、テストで固定する（多重通知の再発防止）。
  - 異常系: `dispose()` 後の `subscribe` → 通知されず、`ActionResult` は `DISPOSED` を返す。偽タイマーで `dispose` 後に保留タイマーが0件。
  - 回帰: 仮UIの見出し文言だけを変更 → `packages/application` と型テストの差分が0件、画面は正常表示。

## 変更ファイル
`packages/application/src/client/fixture-client.ts`(新規)、`packages/application/src/client/fixture-client.test.ts`(新規)、`apps/web/src/bootstrap/create-debug-client.ts`(新規)、`apps/web/src/App.svelte`（fixture注入とテスト表示の追記）、`apps/web/src/debug-ui/*.svelte`（`isTestFixture` 表示）

## 参照
`docs/design/logic-plan.md` L-01（fixture adapter の明示注入・購読解除・dispose）、`docs/design/contracts.md` 2節（読み取り専用の状態）。

## 完了条件
仮UIがfixture経由で状態を表示し、「テスト表示」が常に見え、購読解除・二重解除・dispose のテストが通る。レイアウト変更のみのPRで契約型に差分が出ない。
