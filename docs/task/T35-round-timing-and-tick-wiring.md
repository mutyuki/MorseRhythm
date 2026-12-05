---
id: T35
title: "ラウンドの時刻・締切・フェーズ進行と server-runtime の接続を行う"
status: 完了
depends_on: T34
issue: "#65 https://github.com/mutyuki/MorseRhythm/issues/65"
assignee: "Issue Developer"
---

## 内容
`packages/application/src/room/room-engine.ts` に時刻を注入し（`now()` と `advance(nowServerMonoMs)`）、フェーズを `count_in`（4拍）→ `example`（2〜3小節）→ `perform`（演奏枠）→ `collect`（回収猶予）→ `resolve` の順で時間により進める。`inputWindow` を実値（開始・終了のサーバー単調時刻）に、`accompaniment` を `AccompanimentPlan` の実値に、`timing.nowServerMonoMs` を `state.revision` ではなく注入時刻にする。全員提出を待つだけでなく、**収集締切で未提出者を0点として自動確定**する（0点・分母の扱いは T21〜T23 の規則どおり、切断者は除外し接続中の未提出者は0点で分母に残す）。`reducer` / `commands` / `battle-state` を時刻引数に合わせ、`prepare_round` の effect を捨てずに `round_prepared` / `round_scheduled` として配信する。`apps/server` には tick を adapter として置き（`setInterval`。論理層に実時計を入れない）、engine の `advance` を呼ぶ。`packages/server-runtime` の部品を実経路へ接続する: `createRoomActor`（単一処理列・切断・終了要求）、`createAttemptStore`（ACK・再送・重複排除・遅着拒否）、`createCollectWindow`（締切）、`createScheduleBroadcaster`（音声計画の commit 配信）。`takeFinishRequests` を本番コードで消費し、ホスト切断は `host_disconnected`、全員切断は `all_players_disconnected` として `end_battle` → `battle_ended` を**一度だけ**配信する（終了後的確・復帰・途中参加は拒否）。`apps/server/src/ws/room-registry.ts` の部屋設定を `BattleConfig` と `words.v1`（`selectQuestions` + 固定 seed）から作り、8語固定・`maxRounds 20` 直書き・`audio: isReady 常時 true` をやめ、ホストの `audio_ready` 状態に連動させる。`docs/design/architecture.md` に「tick は adapter、engine は時刻注入」、`docs/design/logic-plan.md` の L-09/L-10 に結線と完了証拠を追記する。

依存: T34。成功応答と部屋コードが揃わないと、開始・ready・締切の確認が取れない。

## テスト項目
- 正常系: 偽時計で `advance` を進める → `count_in` → `example` → `perform` → `collect` → `resolve` の順に遷移し、各フェーズの開始・終了時刻が `inputWindow` / `AccompanimentPlan` / `timing` と一致する。
- 正常系: 全員が演奏枠内に提出 → 締切を待たずに `resolve` し、`RoundResolved` が契約形（`eventId` / `occurredAtServerMonoMs` / `revision`）で1回だけ配信される。
- 境界: 1人未提出のまま締切 → 0点で確定し、**進行が止まらない**。切断者は分母から外れ、接続中の未提出は0点で分母に残る。
- 正常系: 例: 3人100/60/40点で40点の人が確定前に切断 → ダメージ80（T21 の規則が実経路で効く）。
- 異常系: ホスト切断 → `host_disconnected` が1回だけ確定し、未確定ラウンドのHPは加算されない。全員切断 → `all_players_disconnected` が1回だけ。終了後の提出・復帰・途中参加は拒否。
- 正常系: ホストの `audio_ready` が false のまま開始要求 → `AUDIO_UNAVAILABLE` で開始しない。true にすると開始できる。
- 正常系: 部屋作成 → `words.v1` から seed 付きで `maxRounds` 語が重複なく選ばれ、同じ seed で同じ順になる。`BattleConfig` の `maxHp` が 1000、`maxRounds` が設定値。
- 境界: 同じ提出を再送 → ACK は同内容、HP の減算は1回分だけ（`attempt-store` 経由）。確定後の遅着は拒否される。
- 回帰: `round_prepared` / `round_scheduled` が実配信され、receiving 側の既存テスト（`tests/scenarios/in-memory-battle.test.ts` 等）が期待値更新のうえで緑。実時間の長い待機を使わない。
- 回帰: `pnpm typecheck` / `lint` / `test` / `build` が成功し、engine から `Date.now` / `performance.now` を直接呼んでいない（境界検査）。

## 変更ファイル
`packages/application/src/room/room-engine.ts`、`packages/application/src/room/reducer.ts`、`packages/application/src/room/commands.ts`、`packages/application/src/room/battle-state.ts`、`packages/application/src/room/*.test.ts`、`apps/server/src/main.ts`（tick adapter）、`apps/server/src/ws/room-registry.ts`、`apps/server/src/ws/room-registry.test.ts`、`apps/server/src/ws/room-route.ts`（配信の追加）、`apps/server/src/ws/ws-server.test.ts`、`tests/scenarios/e2e-battle.test.ts`(新規)、`docs/design/architecture.md`（tick の置き場）、`docs/design/logic-plan.md`（L-09/L-10 の結線）

## 参照
`docs/design/game-rules.md` 2・6・7節（フェーズ・勝敗・切断）、`docs/design/contracts.md` 3・5・8節（イベント形・締切・終了理由）、`docs/design/architecture.md` 3節（実行環境アダプター）、`docs/task/T21-command-queue-and-disconnect.md`・`T22-attempt-ack-and-resend.md`・`T23-host-and-all-disconnect.md`（接続する部品の仕様）、`docs/task/T08-words-v1-content-and-selection.md`（seed 選択）、`apps/server/src/ws/room-registry.ts`（現状スタブ）、`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-morse-rhythm-real-ws-ui-wiring.md`（A3〜A11）。

## 完了条件
偽時計で count_in→example→perform→collect→resolve が進み、未提出は締切で0点確定して進行が止まらない。`timing.nowServerMonoMs` が実時刻、`inputWindow` と `accompaniment` が実値。ホスト切断・全員切断が1回だけ確定し、終了後は拒否される。部屋設定が `BattleConfig` と `words.v1`（seed 重複なし）から作られ、`audio_ready` に連動する。ACK・再送・重複排除・締切集計・音声計画配信が実経路で動き、4コマンドが緑。
