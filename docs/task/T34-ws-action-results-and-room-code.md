---
id: T34
title: "/ws の操作応答と部屋コードを一本化する"
status: 完了
depends_on: none
issue: "#63 https://github.com/mutyuki/MorseRhythm/issues/63"
assignee: "Issue Developer"
---

## 内容
`apps/server` の `/ws` 経路で、操作の成否と部屋コードが UI に届くようにする。`apps/server/src/ws/room-route.ts` は、クライアントが送る `requestId` を保持したまま engine の返答へ付け直し、**成功時も `action_result` を返す**（`ready` / `start_battle` / `enable_host_audio` / `acknowledge_result`）。失敗時は `error` に同じ `requestId` と安定したエラーコードを載せ、`pending` の先頭1件へ割り当てる現在の実装をやめる。`create_room` / `join_room` は WS で受けても engine へ渡さず `return` しているため、HTTP `/tickets` の role と整合させて engine の部屋作成・参加へ一本化する（二重系統を残さない）。`packages/application/src/client/contracts.ts` の `GameView` に `roomCode: string | null` を追加し、`roomId` と区別する。`apps/server/src/http/routes/tickets.ts` の応答へ表示用の部屋コードを含め、`GameClient.createRoom()` / `joinRoom()` の結果から UI が取得できるようにする。`packages/browser-runtime/src/transport/websocket-transport.ts` は `roomCode` を snapshot から読み、`action_result` を `requestId` で正しく対応付ける。チケットの role はサーバー側で検証してから engine に渡し、本文の role / playerId を信用しない現状の規則を維持する。`docs/design/contracts.md` の `GameView` と応答の記述を追随させる。ゲーム進行・時刻・採点には触れない。

依存: none。T33 の `/ws` 基盤に載る最初の結線で、T35 と並列できる（主ファイルが room-route と engine で分かれる）。

## テスト項目
- 正常系: 実 socket でチケット取得→接続→`ready` / `start_battle` / `enable_host_audio` を送る → 各操作が**同じ `requestId` を持つ成功 `action_result`** で返り、`await actions.*()` が解決する。
- 正常系: `createRoom()` → 応答に部屋コードが入り、`GameView.roomCode` に同じ値が現れる。`joinRoom(code)` → `roomCode` と `roomId` が別値のまま一貫する。
- 正常系: 同じ接続から `requestId` の異なる2要求を続けて送る → 応答が取り違えられず、それぞれの要求へ対応する。
- 境界: 不正な操作（未 ready での `start_battle` 等）→ `error` に `requestId` と安定コード（`NOT_READY` 等）が入り、成功の `action_result` は返らない。UI は理由を表示できる。
- 異常系: チケットの role を本文で偽装 → 拒否され、engine に届かない。未認証の `/ws` アップグレードは T33 どおり 401 のまま。
- 回帰: 既存の `apps/server/src/ws/room-route.test.ts` と `ws-server.test.ts` が緑のまま（送信形の変更は期待値を更新して吸収する）。
- 回帰: `pnpm typecheck` / `lint` / `test` / `build` が成功し、`GameView` の型テストが `roomCode` の追加を検出する。

## 変更ファイル
`apps/server/src/ws/room-route.ts`、`apps/server/src/ws/room-route.test.ts`、`apps/server/src/ws/room-registry.ts`(想定)、`apps/server/src/http/routes/tickets.ts`、`packages/application/src/client/contracts.ts`、`packages/application/src/client/game-client.ts`、`packages/browser-runtime/src/transport/websocket-transport.ts`、`tests/types/contracts.test-d.ts`、`docs/design/contracts.md`（`GameView`・応答の記述）

## 参照
`docs/design/contracts.md` 1〜3節（GameClient/GameView/操作の戻り値）、`docs/task/T19-ws-room-server.md`（`/ws` の担当範囲）、`docs/task/T20-websocket-transport.md`（transport の受信対応）、`docs/task/T33-http-entry-hono.md`（HTTP 入口・`/ws` アップグレードと認証）、`apps/server/src/ws/room-route.ts`（現状: 成功 ack を捨てる箇所・`[...pending.keys()][0]`）、`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-morse-rhythm-real-ws-ui-wiring.md`（判定書。A1/A2/B7 の根拠）。

## 完了条件
実 socket で `ready` / `start_battle` / `enable_host_audio` / `join_room` が `requestId` 付きの成功応答で返り、`createRoom()` から部屋コードを取得できる。同時2要求でも取り違えず、失敗は `requestId` 付きの `error` になる。role 偽装と未認証 upgrade が拒否され、既存の `/ws` テストと4コマンドが緑。`GameView.roomCode` と `docs/design/contracts.md` が一致している。
