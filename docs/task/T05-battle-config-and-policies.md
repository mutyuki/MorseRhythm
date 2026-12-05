---
id: T05
title: "L-02: `BattleConfig` の検証・スナップショット・Policy 境界を作る"
status: 完了
depends_on: T03
issue: "#8 https://github.com/mutyuki/MorseRhythm/issues/8"
assignee: "Issue Developer"
---
## 内容
`packages/domain/src/policies/` に `AssignmentPolicy / DifficultyPolicy / ScoringPolicy / DamagePolicy / HostDisconnectedPolicy` のインターフェースとID型を作り、`packages/content/src/battle-config.ts` に `BattleConfig` を置く。確定値は `maxPlayers 10`、`maxRounds 20`、`scoreMax 100`、`perfectRoundsToDefeat 10`、`perfectWindowMs 50`、`closeWindowMs 100`、`bpm 120`、`countInBeats 4`、`minimumFrameUnits 32`、`barUnits 16`、`showRhythmDuringPerform true`、`contentPoolId = words.v1`、`accompanimentId = click.v1`、`difficultyPolicyId`（進行で難化しない）、`assignmentPolicyId`、`hostDisconnectedPolicyId`、`damagePolicyId`。`contentSeed` は戦闘開始時に1つ固定してスナップショットへ含め、再接続・再送で変えない（`RandomPort` はT06）。敵HPは `scoreMax × perfectRoundsToDefeat`（=1000）として導出し、定数へ直書きしない。検証は未知・欠損・非有限・範囲外・矛盾（`perfectWindowMs > closeWindowMs`、`maxPlayers 0` や11超、`maxRounds <= 0`）を安定したエラーコードとフィールドパスで返す（`CONFIG_INCOMPLETE` と `CONFIG_INVALID` を区別）。参照する `contentPoolId` / `accompanimentId` が既知の版でない、または `contentSeed` が無い場合は `CONFIG_INCOMPLETE`。語数が必要問題数に足りるかの判定はT08のコンテンツ層が持ち、開始時にT14が確認する。戦闘開始時に `BattleConfigSnapshot`（版・hash・値・seed）を作り、開始後の変更を拒否する。テストfixtureは製品既定値をコピーせず、必要な値を明示して短い譜面・小さい問題数で書く。

依存: T03。設定型がドメインIDと公開契約型に依存する。

## テスト項目

  - 正常系: 既定設定 → 検証エラー0件、`maxHp = 1000`、`perfectRoundsToDefeat` を5にすると `maxHp = 500`（20問上限は変わらない）。
  - 正常系: 同じ `contentSeed` から作った2つのスナップショット → 同じseed・同じhash。snapshotに `contentPoolId = words.v1` と `accompanimentId = click.v1` が入る。
  - 境界: `perfectWindowMs = closeWindowMs` → 有効（50/50でも判定順序が壊れない）。`perfectWindowMs = 101`、`closeWindowMs = 100` → `CONFIG_INVALID`。
  - 異常系: `maxPlayers = 0` / `11` / `maxRounds = 0` / `bpm = 0` / 欠損 / 未知名の `contentPoolId` / `accompanimentId` → それぞれ該当フィールドパス付きのエラー。エラーメッセージに値を埋め込まず、UIが組み立てられるコードのみ返す。
  - 異常系: `contentSeed` が無いままスナップショット化 → `CONFIG_INCOMPLETE`（暗黙のseed生成をしない）。
  - 境界: 同じ設定を2回スナップショット化 → 同じhash、`Object.isFrozen` が真、ネストした配列（policy一覧・seed）も変更不可。
  - 回帰: `maxRounds = 3` のfixtureで遷移ロジックを書き換えずに敗北判定できる（T13で使用する前提の確認）。

## 変更ファイル
`packages/content/src/battle-config.ts`(新規)、`packages/content/src/battle-config.test.ts`(新規)、`packages/domain/src/policies/assignment-policy.ts`(新規)、`packages/domain/src/policies/difficulty-policy.ts`(新規)、`packages/domain/src/policies/scoring-policy.ts`(新規)、`packages/domain/src/policies/damage-policy.ts`(新規)、`packages/domain/src/policies/host-disconnected-policy.ts`(新規)、`packages/domain/src/config/validate-battle-config.ts`(新規)、`packages/domain/src/config/validate-battle-config.test.ts`(新規)、`packages/domain/src/config/snapshot.ts`(新規)、`tests/fixtures/battle-config.*.ts`(新規)

## 参照
`docs/design/game-rules.md` 5〜8節（HP式・設定表・変更可能値・`contentSeed`/`accompanimentId`/`hostDisconnectedPolicyId`）、`docs/design/logic-plan.md` L-02（未確定値を既定値にしない・戦闘中の固定）、`docs/design/words.md` 1・4節（`contentPoolId` とseedの扱い）。

## 完了条件
既定設定の検証とHP導出、`words.v1`・`click.v1`・seedを含むスナップショット、矛盾値・欠損の拒否、スナップショットの不変性のテストが通り、`1000` や `20` が遷移ロジック側に直書きされていない。
