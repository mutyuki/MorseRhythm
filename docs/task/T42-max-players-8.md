---
id: T42
title: "最大プレイ人数を 8 人へ変更し、既定値・検証・表示・負荷試験・文書を追随させる"
status: 完了
depends_on: none
issue: "#79 https://github.com/mutyuki/MorseRhythm/issues/79"
assignee: "Issue Developer"
---

## 内容
確定値 `maxPlayers` を 10 から 8 へ変更し、既定値・検証・実行時上限・画面表示・負荷試験・設計文書を一貫させる。`packages/content/src/battle-config.ts` の `DEFAULT_BATTLE_CONFIG.maxPlayers` を `8` にし、`packages/domain/src/config/validate-battle-config.ts` の検証上限を `{ key: "maxPlayers", max: 8, min: 1 }` に変更する（`9` はフィールドパス付き `CONFIG_INVALID`、`8` は有効、`1` は有効、`0` は無効）。`packages/server-runtime/src/join-policy.ts` の既定値 `?? 10` と `packages/server-runtime/src/rejoin.ts` の既定引数 `maxPlayers = 10` を `8` にする（呼び出し側が設定値を渡す経路はそのまま）。`apps/web/src/bootstrap/debug-battle.ts` の `MAX_PARTICIPANTS` を `8` にし、模擬対戦の追加上限・`runPerfectBattle` の追加ループを追随させる。`apps/web/src/screens/HostScreen.svelte` の「参加者 n / 10」を「/ 8」にし、**画面へ固定値を書かず** `@morse/content` の `DEFAULT_BATTLE_CONFIG.maxPlayers` を参照する（`GameView` への `maxPlayers` 追加はしない）。管理・デバッグ側も追随させる: `apps/web/src/admin/AdminScreen.svelte` の `runPerfectBattle(10, 10)` を `(8, 10)`（第2引数はラウンド数 10 のまま）、`apps/web/src/debug-ui/HostPanel.svelte` の「10人満点×10ラウンド」「最大10人」を 8 人へ、`apps/web/src/debug-ui/TestDriverPanel.svelte` の `ten-perfect` シナリオ（10人生成）を 8 人へ（id を変える場合は参照テストを grep して追随）。`scripts/load-test/run.ts` は `--clients` の既定を `8`、追加クライアントを9人目（表示「負荷9」）、結果キー `eleventhError` を `overflowError` へ改名し、`docs/runbook/local-https.md` の手順・期待値も同時に 8 人／9人目へ直す。テストは既定値（`battle-config.test.ts` の `maxPlayers` 期待、`1000` は不変）、検証（無効ケースを `9` にし `8` 有効のケースを追加）、fixture の `maxPlayers: 10`（`game-client.test.ts`・`display-name.test.ts`・`room-engine-timing.test.ts`・`in-memory-battle.test.ts`）、「11人目は ROOM_FULL」を9人目へ（`game-client.test.ts`・`ws-server.test.ts`）、`debug-ui-battle.test.ts` の `runPerfectBattle(10, 10)` と `toHaveLength(10)`、`end-rejoin.test.ts` に「8人上限でも既存IDの復帰は `ROOM_FULL` にならない」ケースを追加する。文書は `README.md`（最大8人）、`docs/design/game-rules.md`（ダメージ例を8人、LCM 2,520→840（1〜8）、途中参加の上限、8節の表）、`docs/design/contracts.md`（最大人数の記述）、`docs/design/README.md`（確定要件表）、`docs/design/logic-plan.md`（10人表記）、`docs/design/verification.md`（1/2/10人・上限・模擬socket試験・5節ゲートの「最大10人」）、`docs/runbook/local-https.md`、`docs/task/T28-mobile-play.md`（自動10人試験→8人）を追随させる。**混同しない「10」**: `perfectRoundsToDefeat: 10`（満点10問で撃破）、導出 `maxHp = 1000`、`maxRounds: 20`、`PerfectWindowMs 50 / CloseWindowMs 100`、`words.v1.json` の `notes: 10` 等、`runPerfectBattle` の第2引数（ラウンド数）、T30 の完了ゲート 17 項目は据え置き。**完了済みタスク（T05・T09・T12〜T14・T19・T23・T27 等）の「10人／11人目」は当時の受入記録であり、遡って書き換えない**（T42 で更新するのは未着手の T28 と文書の現在仕様のみ）。`configVersion`（1）と `contentVersion`（`words.v1`）は据え置き。差分は PR 1本とし、docs を先頭コミットに含める。

依存: none。確定値1つとその追随で、層構造・プロトコル形状・画面構成・公開契約の形は変えない。他タスクの完了を待たない。

## テスト項目
- 正常系: `DEFAULT_BATTLE_CONFIG.maxPlayers === 8` で、8人が参加でき、8人で戦闘を開始できる。`configHash` が 8 人設定から安定して計算される（同一設定同士の一致）。
- 境界: 8人接続中に9人目の参加 → `ROOM_FULL` で拒否され、接続は維持され、既存参加者のHP・進行・人数が変わらない。8人目までは `ROOM_FULL` にならない。
- 境界: `maxPlayers: 9` → フィールドパス付き `CONFIG_INVALID`。`8` → 有効、`1` → 有効、`0` → 無効。
- 正常系: 8人上限の部屋へ既存 `playerId` で復帰 → `ROOM_FULL` にならず再認証される（上限は新規参加にのみ効く）。
- 正常系: 負荷試験 `--clients 8` → 結果の `clients` が `8`、`hpAfter` が想定どおり、9人目の追加が `overflowError: "ROOM_FULL"` で記録される（JSON キー改名後も runbook の手順で再現できる）。
- 正常系: `/` の参加者表示が「参加者 n / 8」で、値が定数参照（テンプレートへ `8` を直書きしていない）。8人＋長い名前でも 1920×1080・1280×720・1024×576 で `scrollHeight <= innerHeight` を保つ（実ブラウザー）。
- 異常系: `/join/<code>` から9人目が参加 → 理由（`ROOM_FULL`）が表示され、画面が固まらない・無限リトライしない。
- 正常系: `/admin` の模擬モードで「8人満点×10ラウンド」を実行 → 10問目で勝利し、HP は 1000 から 0 になる（**10問撃破・HP1000 は不変**）。20問上限も不変。
- 回帰: `pnpm typecheck` / `lint` / `test` / `build` と CI が緑。`pnpm install --frozen-lockfile` が通り、依存追加が無い。
- 回帰: 完了済みタスクのファイルに差分が無い（`git diff --stat` が T28・T42・README と文書の追随先のみ）。`docs/verification/local-play-*.md` の記録済み人数を書き換えていない。

## 変更ファイル
`packages/content/src/battle-config.ts`、`packages/content/src/battle-config.test.ts`、`packages/domain/src/config/validate-battle-config.ts`、`packages/domain/src/config/validate-battle-config.test.ts`、`packages/server-runtime/src/join-policy.ts`、`packages/server-runtime/src/rejoin.ts`、`packages/server-runtime/src/end-rejoin.test.ts`、`packages/application/src/client/game-client.test.ts`、`packages/application/src/room/display-name.test.ts`、`packages/application/src/room/room-engine-timing.test.ts`、`tests/scenarios/in-memory-battle.test.ts`、`tests/scenarios/debug-ui-battle.test.ts`、`apps/server/src/ws/ws-server.test.ts`、`apps/web/src/bootstrap/debug-battle.ts`、`apps/web/src/screens/HostScreen.svelte`、`apps/web/src/admin/AdminScreen.svelte`、`apps/web/src/debug-ui/HostPanel.svelte`、`apps/web/src/debug-ui/TestDriverPanel.svelte`、`scripts/load-test/run.ts`、`docs/runbook/local-https.md`、`docs/design/game-rules.md`、`docs/design/contracts.md`、`docs/design/README.md`、`docs/design/logic-plan.md`、`docs/design/verification.md`、`README.md`、`docs/task/T28-mobile-play.md`

## 参照
`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-morse-rhythm-max-players-8.md`（判定書。変更箇所一覧 A1〜D、据え置く「10」、履歴を書き換えない範囲）、`docs/design/game-rules.md` 5・7・8節（ダメージ式・人数上限・設定表）、`docs/design/contracts.md` 5・8節（参加上限の判定・復帰の扱い）、`docs/design/verification.md` 2・5節（人数の検証とゲート）、`docs/task/T05-battle-config-and-policies.md`（`maxPlayers` の確定値と HP 導出。履歴として参照）、`docs/task/T23-host-and-all-disconnect.md`（復帰は上限に数えない）。

## 完了条件
`DEFAULT_BATTLE_CONFIG.maxPlayers === 8` で8人が参加・開始でき、9人目は `ROOM_FULL`（接続維持・HP/進行不変）。検証は `9` がフィールドパス付きで拒否され `8`・`1` が有効、`0` が無効。8人上限でも既存IDの復帰は拒否されない。負荷試験 `--clients 8` が完走し9人目が `overflowError: "ROOM_FULL"`、`/` は「参加者 n / 8」を定数参照で表示し3画面サイズでスクロールしない。10問撃破・HP1000・20問上限・判定幅・語の音数は不変で、完了済みタスクの記録を書き換えていない。`pnpm typecheck` / `lint` / `test` / `build` と CI が緑。
