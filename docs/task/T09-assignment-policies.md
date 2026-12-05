---
id: T09
title: "L-03: 割当Policy（Shared / FixedDifficulty）と参加者別 Assignment を作る"
status: 完了
depends_on: T08
issue: "#18 https://github.com/mutyuki/MorseRhythm/issues/18"
assignee: "Issue Developer"
---
## 内容
`SharedAssignmentPolicy`（全員同じ問題）と `FixedDifficultyPolicy`（進行で難化しない。初級・中級を混合し、`difficulty` は表示と将来の選択用メタデータとして扱う）を `packages/domain/src/policies/` の実装として追加し、`packages/application/src/room/assign.ts` で `playerId → Assignment`（assignmentId / playerId / questionId / patternId / お手本区間）を全員分作る。全員同じ問題でも1人ずつ別 `assignmentId` を発行し、進行側は単一の `currentQuestion` を参照しない。同じラウンドの再準備・再送では同じ `questionId` を使い、別の語へ差し替えない。`AssignmentPolicy` の差し替えは設定IDのみで行い、採点・戦闘・UI契約を変更しない。仮UIの参加者面に「読み・符号列・演奏単位・難易度・自分の割当ID」を表示し、10人模擬時に割当が別IDであることを確認できるようにする。4拍カウント・演奏枠はT07の値を使い、ここで再実装しない。

依存: T08。割当対象の `words.v1` 選択が先に要る。

## テスト項目

  - 正常系: 10人へ割当 → 10件すべて同じ `patternId`、`assignmentId` は10件すべて相異なる、`playerId` と1対1。
  - 正常系: `FixedDifficultyPolicy` で200語から20問選ぶ → 初級と中級が混在し、進行に応じた難化（後半だけ中級など）が起きない。
  - 正常系: 別Policy（テスト用の固定別問題Policy）へ差し替え → 採点・戦闘のテストが無変更で通り、UI契約の型テストも無変更。
  - 境界: 参加者1人 → 割当1件（空配列や `undefined` を返さない）。参加者0人 → 空Mapと明示的な理由を返す。
  - 異常系: 未登録のPolicy ID → `CONFIG_INVALID`（暗黙にSharedへフォールバックしない）。同じラウンドの再準備で別の `questionId` を要求するPolicy → 拒否され、元の割当が維持される。
  - 回帰: 4拍カウント2秒・枠が `max(32, ceil(units/16)×16)` で、参照実装のタイムライン例と一致。

## 変更ファイル
`packages/domain/src/policies/shared-assignment-policy.ts`(新規)、`packages/domain/src/policies/fixed-difficulty-policy.ts`(新規)、`packages/domain/src/policies/*.test.ts`(新規)、`packages/application/src/room/assign.ts`(新規)、`packages/application/src/room/assign.test.ts`(新規)、`apps/web/src/debug-ui/ParticipantPanel.svelte`（割当表示）

## 参照
`docs/design/game-rules.md` 3節（`RoundAssignments`・混合出題・再準備で同じquestionId）、`docs/design/words.md` 3・4節（難易度は枠で決まり進行で難化しない）、`docs/design/architecture.md` 6節（差し替え境界）、`references/prototype/timing.ts`（4拍・お手本直後の入力・共通枠）。

## 完了条件
10人分の割当が別IDで生成され、初級・中級が混在して進行で難化せず、Policy差し替えでも採点・戦闘・UI契約のテストが通る。仮UIで自分の割当の読み・符号・単位・難易度が読める。
