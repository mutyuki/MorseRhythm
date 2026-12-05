---
id: T20
title: "L-08: WebSocket Transport と仮UIの接続表示を作る"
status: 完了
depends_on: T19
issue: "#46 https://github.com/mutyuki/MorseRhythm/issues/46"
assignee: "Issue Developer"
---
## 内容
`packages/browser-runtime/src/transport/websocket.ts` に `TransportPort` の実装を作り、UIから `WebSocket` を直接触らせない。接続先URLは環境変数（`.env.example` に例を置き、実値・資格は含めない）から起動処理が受け取り、`GameClient` へ注入する。接続・切断・再接続の状態を `GameView.connection` に反映し、再接続時はまずsnapshotを取り直してから購読を再開する。仮UIのホスト面・参加者面に接続先と部屋コードを表示し、複数タブ・別ブラウザーから同じ部屋へ入れるようにする。`pnpm dev:v2` が web（Vite 5173）と server（Hono・3000）を同時に起動する形へ拡張し、開発時は `/ws` と `/healthz` を Vite から server へ proxy する（静的配信と `/healthz` の実装は T33 のものを使い、重複して作らない）。

依存: T19。接続先のサーバーとメッセージ処理が無いと接続できない。

## テスト項目

  - 正常系: エフェメラルポートでサーバーを起動し、アダプター経由で2クライアント接続 → 両方のsnapshotの roomId・HP・roundIdが一致。
  - 正常系: 片方のタブを再読み込み → snapshot再取得後に同じHP・問題が見え、過去の攻撃イベントを二重再生しない。
  - 境界: サーバー未起動で接続 → `CONNECTION_FAILED` を表示し、UIが無限リトライで固まらない（再試行は明示操作）。
  - 異常系: 資格なしで接続 → `UNAUTHORIZED` で切断され、roomIdやHPが表示されない。
  - 回帰: 仮UIから `WebSocket` を直接 import していない（境界検査）。

## 変更ファイル
`packages/browser-runtime/src/transport/websocket-transport.ts`(新規)、`packages/browser-runtime/src/transport/*.test.ts`(新規)、`apps/web/src/bootstrap/create-debug-client.ts`（URL注入）、`apps/web/src/debug-ui/HostPanel.svelte`（接続先・部屋コード）、`.env.example`(新規)、`package.json`（`dev:v2` の同時起動）、`apps/web/vite.config.ts`（`/ws`・`/healthz` の proxy。変更）

## 参照
`docs/design/logic-plan.md` L-08（別タブ・別端末から同じ部屋）、`docs/design/contracts.md` 5節（接続と権限）、`docs/design/architecture.md` 2節（標準WebSocketをUIから直接扱わない）、`docs/task/T33-http-entry-hono.md`（静的配信・`/healthz` の所有者。ここでは作らない）。

## 完了条件
`pnpm dev:v2` から2つのブラウザーで同じ部屋へ入り、同じHP・問題・結果が見える。接続失敗・未認証がUIに表示され、UIが `WebSocket` を直接使っていない。静的配信・`/healthz` は T33 の実装を変更していない。
