---
id: T19
title: "L-08: 部屋サーバー・認証・サーバー採点を実装する"
status: 未着手
depends_on: T18
issue: ""
assignee: ""
---
## 内容
`apps/server/src/` に Node.js + `ws` の部屋サーバーを作る。HTTPは仮UIの配信とヘルスチェック、WSは部屋の作成・参加・準備・開始・提出・切断を扱う。ホスト資格と参加者資格はサーバーが発行し（推測困難なトークン）、本文の `role` / `playerId` を信用しない。参加上限10はサーバーで判定し、参加URLに管理資格を含めない。部屋コードは表示用で、コードだけではホスト権限を得られない。`startBattle` はT14と同じ3条件（参加者1人以上・接続中の全員ready・ホスト音声準備済み）をサーバーでも再検証し、開始は1回だけにする。ホスト接続は専用の接続IDで追跡し、切断を検出したら `host_disconnected` の終了要求をT21の単一処理列へ渡す（このタスクでは終了処理の実装はT23へ委ねる）。`SubmitAttempt` の生入力はサーバーが保存済みClockModelで採点し（T24前は同一時計前提の暫定変換）、得点はサーバーだけが決める。`RoundResolved` を全接続端末へ同じ内容で配信する。メモリ内状態のみとし、再起動で部屋が消えることを前提にする（永続化しない）。ログに資格・秘密値を出さない。

依存: T18。検証済みメッセージ型が無いと受信処理を書けない。

## テスト項目

  - 正常系: 実socketで host作成→2人参加→準備→開始→満点提出 → サーバー採点100、HPが `(100+100)/2` 減り、3端末に同じ `RoundResolved` が届く。
  - 正常系: 2人readyで開始後に3人目がready → サーバーが当問の対象者へ加えず、次問の対象者へ加える。
  - 境界: 11人目の参加 → `ROOM_FULL` で接続を維持したまま拒否（状態は変わらない）。参加者0人・未ready・音声未準備での `StartBattle` → それぞれ `NOT_ENOUGH_PLAYERS / NOT_READY / AUDIO_UNAVAILABLE`。
  - 異常系: 参加者トークンで `StartBattle` → `NOT_HOST`。本文だけ `role: "host"` に改ざん → 拒否。他部屋の `roomId` への提出 → `FORBIDDEN`。
  - 異常系: クライアントが得点を名乗る／巨大メッセージ／型不正 → 接続を落とさず `Error` を返し、HP・得点は変わらない。
  - 正常系: ホストのsocketを閉じる → サーバーが `host_disconnected` の終了要求を1件だけ処理列へ入れる（HPはこの時点で変化しない）。
  - 回帰: サーバー再起動 → 部屋は復元されず、再起動後に同じroomIdへ接続すると `ROOM_NOT_FOUND`。

## 変更ファイル
`apps/server/src/main.ts`(新規)、`apps/server/src/room-registry.ts`(新規)、`apps/server/src/connection-auth.ts`(新規)、`apps/server/src/handlers/*.ts`(新規)、`apps/server/src/*.test.ts`(新規)、`tests/scenarios/ws-server.test.ts`(新規)

## 参照
`docs/design/contracts.md` 5・8節（接続と権限・サーバー採点・ホスト切断の扱い）、`docs/design/game-rules.md` 2・7節（開始条件・ホスト切断）、`docs/design/architecture.md` 1節（部屋サーバー構成）、`docs/design/verification.md` 2節（権限・上限・型不正）。

## 完了条件
実socketで1戦が通り、開始条件の3コードと上限・権限偽装・型不正・別部屋入力が拒否され、全端末へ同じHPが届き、ホスト切断が1件の終了要求として処理列へ入り、資格がログに出ない。
