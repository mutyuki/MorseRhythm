---
id: T36
title: "実通信の GameClient を作り仮UIのモード切替と実入力を接続する"
status: 完了
depends_on: T34, T35
issue: "#67 https://github.com/mutyuki/MorseRhythm/issues/67"
assignee: "Issue Developer"
---

## 内容
`apps/web/src/bootstrap/real-client.ts`（新規）で、`/tickets`（role に応じて `create_room` / `join`）→ `createWebSocketTransport` → `createGameClient` を組み立て、実通信の状態を `GameView` としてパネル群へ流す。現在の `apps/web/src/bootstrap/real-room.ts` は `Record<string, unknown>` を直読みしており `GameClient` を使っていないため、この経路を置き換える（`RealRoomPanel` は同じ props へ寄せる）。`apps/web/src/App.svelte` のモード切替を実装し、`mock`（既存の `createDebugBattle`）と `device`（real client）で同じパネルを使う。`packages/browser-runtime/src/transport/websocket-transport.ts` は `clock_reply`・`round_prepared`・`round_scheduled`・`audio_plan_ready`・`schedule_committed`・`battle_ended` を解釈し、`pending` を `requestId` で対応付ける。`packages/application/src/client/game-client.ts` と `contracts.ts` で `submitAttempt(played)`（または `finishInput()`）を `GameActions`/`GameClient` の公開契約へ昇格し、`press` / `release` / `cancelInput` を no-op から実装へ変える（記録は `InputEdge` の端末単調時刻、提出の `startMs` は入力窓開始からの相対 ms、`occurredAtClientMonoMs` は端末単調時刻。同じフィールドに相対値を入れない）。`apps/web/src/debug-ui/ParticipantPanel.svelte` の `createInputAdapter` の edge を `client.actions.press/release/cancelInput` へ渡し、入力窓内のノートを `submitAttempt` で送る。押下は通信応答を待たず `view.input` で即時表示し、参加者側では音を鳴らさない。ホスト面は `view.roomCode` を表示し、参加者はそのコードで入る。`InMemoryGameClient` 固有の型を UI が参照しないように props を `GameView` と `actions` に寄せる。`apps/web/src/debug-ui/implementation-status.ts` は L-06〜L-09 の実装状況を実態（検証済み／実装中）へ更新する。`docs/design/contracts.md` の提出・`roomCode` の記述と、`docs/design/logic-plan.md` L-07/L-08 の結線を追随させる。時計同期の本格配線（`clock_probe` ループ・変換式の固定）とホスト音声の予約は T37 に残す（ここでは受信イベントを捨てないところまで）。

依存: T34, T35。操作の成功応答・部屋コード（T34）と、時刻・締切つきのラウンド進行（T35）が前提。

## テスト項目
- 正常系: `pnpm dev:v2` を起動し、host タブと participant タブを実 `/ws` で接続 → 同じ部屋コード・同じ HP・問題・結果が表示され、1問を最後まで通せる。
- 正常系: participant がスペースキー／大きなボタンで演奏 → 押下が通信応答を待たずに光り、提出がサーバー採点へ届いて HP が減る。参加者側で入力音が鳴らない。
- 正常系: 10人満点を10問 → 10問目で勝利表示、11問目が出ない。20問目の撃破でも勝利（設定 `maxRounds` を小さくした fixture で確認）。
- 境界: 開始条件3種（参加者0人・未ready・音声未準備）→ 理由付きで拒否され、2人 ready・音声有効で1回だけ開始。開始後に ready した3人目は「次問参加待ち」になる。
- 異常系: 1人未提出のまま締切 → 0点で確定して進行が止まらない（T35 の進行を UI から確認）。
- 異常系: `round_resolved` を二重受信・再送 → 演出とHP表示が二重にならない（`eventId` で消費済み管理）。
- 回帰: UI（`App.svelte`・`debug-ui/*`）が `InMemoryGameClient` 型や `createDebugBattle` の型を参照していない（型テスト・境界検査）。mock モードの既存確認手順は動き続ける。
- 回帰: `pnpm typecheck` / `lint` / `test` / `build` が成功し、`GameActions` の追加が型スナップショットで検出される。

## 変更ファイル
`apps/web/src/bootstrap/real-client.ts`(新規)、`apps/web/src/bootstrap/real-room.ts`（置換または削除）、`apps/web/src/App.svelte`、`apps/web/src/debug-ui/HostPanel.svelte`、`apps/web/src/debug-ui/ParticipantPanel.svelte`、`apps/web/src/debug-ui/RhythmBar.svelte`、`apps/web/src/debug-ui/RealRoomPanel.svelte`、`apps/web/src/debug-ui/implementation-status.ts`、`packages/application/src/client/contracts.ts`、`packages/application/src/client/game-client.ts`、`packages/application/src/client/*.test.ts`、`packages/browser-runtime/src/transport/websocket-transport.ts`、`packages/browser-runtime/src/transport/*.test.ts`、`tests/scenarios/real-client.test.ts`(新規)、`tests/types/contracts.test-d.ts`、`docs/design/contracts.md`、`docs/design/logic-plan.md`

## 参照
`docs/design/contracts.md` 1〜3節（GameClient/GameActions/GameView・イベント）、`docs/design/architecture.md` 5節（UI は公開契約だけを使う）、`docs/task/T14-in-memory-transport-and-game-client.md`（`GameClient` の実装形）、`docs/task/T17-host-audio-and-accompaniment.md`（入力と音声の分離）、`docs/task/T26-latency-diagnostics.md`（診断の受け口）、`apps/web/src/bootstrap/real-room.ts`（現状の直読み経路）、`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-morse-rhythm-real-ws-ui-wiring.md`（B1〜B9）。

## 完了条件
`pnpm dev:v2` で2タブ（host/participant）が実 `/ws` 経由で1戦を完走し、同じ部屋コード・HP・問題・結果を表示する。押下は即時表示、提出はサーバー採点へ届き、入力音は鳴らない。開始条件と締切確定が UI から確認でき、UI がインメモリ固有の型を参照しない。`GameActions` に提出が公開され、4コマンドが緑。`implementation-status.ts` が実態に合っている。
