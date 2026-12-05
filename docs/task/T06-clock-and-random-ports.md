---
id: T06
title: "L-02: `ClockPort / RandomPort` と偽時計・決定的実行を作る"
status: 完了
depends_on: T05
issue: "#11 https://github.com/mutyuki/MorseRhythm/issues/11"
assignee: "Issue Developer"
---
## 内容
`packages/application/src/ports/clock.ts`・`random.ts` を定義し、`ClockPort` は単調時刻の読み取りと購読（期限用）だけを持つ。テスト/開発用に `FakeClock`（`advance(ms)`、`setNow`、保留タイマーの即時発火）と seed 付き `RandomPort`（同じseedで同じ列）を `tests/support/` に置く。仮UIの診断面へ「設定版・hash・検証エラー」「偽時計の前進／リセット」を読み取り専用＋テスト操作として分離表示する（実戦操作と混ぜない）。`Date.now()` は採点・進行の時計に使わず、境界検査（T03）で機械的に確認する。実時間の長い待機を使うテストを書かない。

依存: T05。設定スナップショットと検証結果を表示・注入する対象が先に要る。

## テスト項目

  - 正常系: 同じ設定・seed・コマンド列・偽時計前進 → 2回の実行で最終 `GameView` の revision と hash が一致する。
  - 正常系: `FakeClock.advance(2000)` → 期限コマンドが実時間待ちなしで発火し、テスト所要時間が1000ms未満。
  - 境界: 偽時計を戻さない（単調性）→ 逆方向 `setNow` はエラー。保留タイマーが0件のとき `advance` しても例外なし。
  - 異常系: seed未指定 → `CONFIG_INCOMPLETE`（暗黙の `Math.random` を使わない）。
  - 回帰: 仮UIの偽時計リセット → 表示上の時刻だけが戻り、確定済みの戦闘状態・HPが変わらない。

## 変更ファイル
`packages/application/src/ports/clock.ts`(新規)、`packages/application/src/ports/random.ts`(新規)、`tests/support/fake-clock.ts`(新規)、`tests/support/seeded-random.ts`(新規)、`tests/support/fake-clock.test.ts`(新規)、`apps/web/src/bootstrap/create-debug-client.ts`（偽時計・seed注入）、`apps/web/src/debug-ui/DiagnosticsPanel.svelte`（設定版・偽時計操作）

## 参照
`docs/design/logic-plan.md` L-02（偽時計・決定的実行・設定編集UIを作らない）、`docs/design/contracts.md` 6節（サーバー単調時計が正本）、`docs/design/verification.md` 2節（偽時計で実時間待機をしない）。

## 完了条件
時計・乱数がポート経由で注入され、同一入力で同一結果になるテストが通り、仮UIの診断面から設定版・検証エラー・偽時計操作だけができる（ゲーム値の編集UIは無い）。
