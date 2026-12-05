---
id: T03
title: "L-01: パッケージ境界・ID型・公開契約型を作る"
status: 完了
depends_on: T01
issue: "#4 https://github.com/mutyuki/MorseRhythm/issues/4"
assignee: "Issue Developer"
---
## 内容
`packages/domain/src/ids.ts` に Room/Battle/Round/Attempt/Assignment/Player のID型（ブランド型）と、`packages/application/src/client/contracts.ts` に `GameClient / GameView / GameActions / ActionResult / InputSignal / PresentationEvent` を contracts.md 1〜3節の粒度で定義する。`GameView` は role・接続状態・roomId/battleId/roundId/epoch/revision・phase・操作可否、`BossView`・`RoundView`・`PlayerView`・`InputView`・`TimingView`・`DiagnosticsView` を contracts.md 2節の必須項目で持つ。`RoundView` には `AccompanimentPlan`（小節数・拍子・`accent / weak / countIn` の拍イベント・発音開始の基準時刻）を含め、`RoundPlan` にも同じ計画を持たせる。`AccompanimentPlan` に音色名・波形・音量・音源パスを入れない（型に存在させない）。`BattleEnded` の理由は `all_players_disconnected | host_disconnected` の union とする。時刻は `clientMonoMs / serverMonoMs / audioSeconds / offsetMs` を別フィールドにして混在させない。`ActionResult` のエラーは文字列リテラル union（`ROOM_FULL / NOT_HOST / NOT_READY / NOT_ENOUGH_PLAYERS / INVALID_PHASE / AUDIO_UNAVAILABLE / CONFIG_INCOMPLETE` ほか）とし、表示文言を持たせない。境界検査は `tests/architecture/dependency-boundaries.test.ts` に実装し、`packages/domain` と `packages/application` からの `svelte` / `ws` / `node:*` / DOM 型 / `Date.now` / `performance.now` import を禁止、`apps/web` から `packages/domain` への直接 import も禁止する。検査器は判定関数として export し、違反fixtureと準拠fixtureの両方でテストする。

依存: T01。パッケージ構成と tsconfig の path 設定が前提。

## テスト項目

  - 正常系: 準拠fixture（application が domain の型だけを import）→ 違反0件。
  - 異常系: `packages/domain` 内のfixtureが `svelte` を import → 検査が1件の違反として報告する。
  - 異常系: `apps/web` のfixtureが `@morse/domain` を直接 import → 違反として報告する（`GameClient` 経由のみ許可）。
  - 境界: 型テストで `GameView` に `any` が現れず、時刻フィールドの取り違え（`clientMonoMs` に `audioSeconds` を代入）が型エラーになる。
  - 異常系: `AccompanimentPlan` に `waveform` や `soundPath` を足す → 型テストが失敗し、音源情報の論理層侵入を検出する。
  - 回帰: `GameActions` の操作一覧が contracts.md 1節の8件＋press/release/cancel と一致し、増減があればテストが落ちる。`BattleEnded.reason` が2値の union で、追加・改名を型テストで検出する。

## 変更ファイル
`packages/domain/src/ids.ts`(新規)、`packages/domain/src/accompaniment/accompaniment-plan.ts`(新規)、`packages/domain/src/index.ts`(新規/追記)、`packages/application/src/client/contracts.ts`(新規)、`packages/application/src/index.ts`(新規)、`tests/architecture/dependency-boundaries.test.ts`(新規)、`tests/architecture/fixtures/`(新規)、`tests/types/contracts.test-d.ts`(新規)

## 参照
`docs/design/contracts.md` 1〜4節（型名・必須項目・`BattleEnded` の理由・`AccompanimentPlan` の正本）、`docs/design/game-rules.md` 9節（伴奏の論理境界）、`docs/design/architecture.md` 3節（依存方向）、`AGENTS.md`（Domain/Application の環境非依存）。

## 完了条件
`pnpm test` で境界検査と型テストが通り、`packages/domain` と `packages/application` のソースに Svelte・ws・node・DOM・グローバル時計への依存が0件で、`AccompanimentPlan` に音源情報が入らないことが型テストで示される。
