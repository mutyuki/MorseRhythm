---
id: T29
title: "L-12: 表示差し替え試験と公開契約の固定を行う"
status: 未着手
depends_on: T28
issue: ""
assignee: ""
---
## 内容
仮UIとは別の最小表示（例: 1画面のテキスト＋表ビュー、`apps/web/src/debug-ui/alt-view/`）を同じ `GameClient` へ接続し、起動フラグで切り替えられるようにする。同じ入力列・同じseed・同じ時刻で、両方の表示が同じ個人得点・HP・勝敗に到達することをゴールデンシナリオで確認し、Domain/Application に差分が出ないことを示す。あわせて伴奏の `soundMap` だけを差し替えた状態でも、拍時刻・強弱・採点・表示が変わらないことを同じシナリオで確認する。契約の版（`CONTRACT_VERSION`）と、破壊的変更時の版上げ・移行箇所のルールを `docs/design/contract-changelog.md` に記録する。`GameView` / `RoundView` / `AccompanimentPlan` / `BattleEnded.reason` の型スナップショットテストを追加し、意図しない契約変更を検出する。UIが `domain` を直接呼ばない境界検査を最終確認する。

依存: T28。実機を含む全機能が揃った状態で差し替えを評価する。

## テスト項目

  - 正常系: 同じゴールデンシナリオを仮UIと別表示で実行 → 各問の個人得点・ダメージ・最終HP・勝敗が完全一致。
  - 正常系: 表示切替フラグを変えるだけで両方が起動し、`packages/domain`・`packages/application` の差分が0件。
  - 正常系: `soundMap` を別音源へ差し替えて同じシナリオ → 拍時刻・強弱・得点・HPが差し替え前と一致し、`AccompanimentPlan` の値も変わらない。
  - 境界: 別表示でリズムバーや演出を省く → HP・得点・次問が変わらない（演出非依存の確認）。
  - 異常系: 契約型に必須フィールドを1つ足す → 型スナップショットテストが失敗し、`CONTRACT_VERSION` の更新忘れを検出する。`BattleEnded.reason` の理由追加・改名も検出する。
  - 回帰: `apps/web` から `@morse/domain` への直接 import が0件、購読解除・disposeのテストが引き続き通る。

## 変更ファイル
`apps/web/src/debug-ui/alt-view/AltView.svelte`(新規)、`apps/web/src/debug-ui/alt-view/alt-view.test.ts`(新規)、`apps/web/src/main.ts`（表示切替フラグ）、`packages/application/src/client/contract-version.ts`(新規)、`tests/types/game-view.snapshot.test-d.ts`(新規)、`tests/scenarios/golden-battle.test.ts`(新規)、`docs/design/contract-changelog.md`(新規)

## 参照
`docs/design/logic-plan.md` L-12（別表示への差し替え・契約の版と移行）、`docs/design/architecture.md` 5〜6節（UI変更条件・伴奏の差し替え境界）、`docs/design/contracts.md` 3・4節（`BattleEnded`・`AccompanimentPlan`）、`docs/design/verification.md` 5節（表示差し替えゲート）。

## 完了条件
2つの表示が同じ入力で同じ結果になり、`soundMap` 差し替えでも拍時刻・採点・契約が変わらず、ドメイン・アプリケーションのコード変更なしで切り替えられ、契約版と移行ルールが文書化され、型スナップショットで契約変更を検出できる。
