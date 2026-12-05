---
id: T11
title: "L-04: 採点を試せる仮UI（正解・ズレ・抜け・余分）を作る"
status: 完了
depends_on: T10
issue: "#22 https://github.com/mutyuki/MorseRhythm/issues/22"
assignee: "Issue Developer"
---
## 内容
仮UIの参加者面に、演奏パターンを選ぶテスト操作（正解入力／開始+100msズレ／1音抜け／空入力／余分な入力）を置き、選択した入力列を `GameClient` 経由で提出して、音ごとの判定（perfect/close/miss/extra）と100点満点の得点を表示する。採点は `PrototypeCompatibleScoringPolicy` の結果だけを読み、UI側で閾値比較・再計算・得点式の複製をしない（`debug-ui` から `@morse/domain/scoring` を import しないことをテストで確認）。テスト入力の生成は `tests/support/` か `apps/web/src/debug-ui/test-inputs.ts` に閉じ、製品の入力経路（T16）と混ぜない。

依存: T10。採点Policyと判定結果の型が無いと表示できない。

## テスト項目

  - 正常系: 正解入力 → 全音perfect・100点。1音抜け → 抜けた音のみmissで得点が式どおり下がる（例: 4音で3perfectなら75）。
  - 境界: 100msズレ → close表示で50点（4音全てcloseの場合）。50msちょうど → perfect。
  - 異常系: 空入力 → 0点・全音miss。余分な入力 → extra件数が表示され、得点はclampで0未満にならない。
  - 境界: 得点が小数になる場合（3音で2perfect+1close）→ 83点（round仕様）で、表示がUI側の独自丸めになっていない。
  - 回帰: 仮UIのスコア表示を別コンポーネントへ差し替えても採点結果・テストが変わらない。

## 変更ファイル
`apps/web/src/debug-ui/ScoringPanel.svelte`(新規)、`apps/web/src/debug-ui/test-inputs.ts`(新規)、`apps/web/src/debug-ui/ScoringPanel.test.ts`(新規)、`packages/application/src/client/fixture-client.ts`（採点ケースの注入）

## 参照
`docs/design/verification.md` 3節（L-04の本人操作: 正解・1音抜け・100ms超）、`docs/design/logic-plan.md` L-04（UIは結果だけを受ける・採点を複製しない）。

## 完了条件
5種類のテスト入力で判定と得点が表示され、得点が式どおり（100/75/50/0等）で、`debug-ui` が採点関数を import していないことがテストで示される。
