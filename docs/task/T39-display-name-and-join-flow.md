---
id: T39
title: "参加者名（displayName）の契約・プロトコル・参加フローを作る"
status: 完了
depends_on: none
issue: "#72 https://github.com/mutyuki/MorseRhythm/issues/72"
assignee: "Issue Developer"
---

## 内容
参加者名をプロトコルと公開契約へ追加し、join 時にサーバーが検証して保持する。`packages/protocol/src/messages.ts` の `JoinRoomMessage` に `displayName: string` を追加し、`packages/protocol/src/validate.ts` で検証する: NFKC 正規化 → trim → 1〜12 コードポイント、制御文字・改行・双方向制御文字（`U+202A`〜`U+202E`・`U+2066`〜`U+2069`）を拒否、空白のみを拒否。失敗は安定した新エラーコード `INVALID_NAME` を返す（UI が文言を組み立てる）。`packages/application/src/client/contracts.ts` の `PlayerView` に `displayName: string | null` を追加し、未設定は null とする。`packages/application/src/room/room-engine.ts` は検証済みの `join_room` から名前を受け取り、`PlayerView.displayName` に載せる（同名は許可する。学祭で同姓同名があり得るため拒否しない。同名が並ぶ場合の短い `playerId` 断片の併記は表示側で決め、このタスクでは契約に含めない）。`apps/server/src/ws/room-route.ts` はチケットで認証済みの接続からの join に限り `displayName` をエンジンへ渡し、本文の `role` / `playerId` を信用しない規則を維持する。`docs/design/contracts.md` に `JoinRoomMessage.displayName`・`PlayerView.displayName`・`INVALID_NAME` と正規化規則を追記する。表示は Svelte の既定エスケープに任せ、`{@html}` を使わない。部屋コード・ルーティング（T38）には触れない。

依存: none。T38（画面ルーティング）とは主ファイルが分かれるため並列可。

## テスト項目
- 正常系: 名前 `あおい` で join → 受理され、ホスト側の `PlayerView.displayName` に `あおい` が入る。
- 正常系: 全角・半角（`ＡＯＩ`）→ NFKC 正規化され、前後の空白が trim されて保存される。
- 境界: 1コードポイント → 受理。12コードポイント → 受理。13コードポイント → `INVALID_NAME`。サロゲートペア（絵文字など2コードポイント）でも**コードポイント数**で判定する。
- 異常系: 空文字・空白のみ・`\n`／`\t` を含む・制御文字・双方向制御文字 → それぞれ `INVALID_NAME` で join が拒否され、部屋の状態と人数が変わらない。
- 正常系: 同名の2人が join → 両方受理され、`playerId` は別、`displayName` は同じでも状態・得点・分母が壊れない（並び順は `playerId` で安定）。
- 異常系: 未認証・チケット不正の接続から名前付き join → 拒否され、エンジンに届かない。本文の `role: "host"` 偽装は引き続き拒否される。
- 回帰: `displayName` を欠いた `JoinRoomMessage` → 型エラー（型テスト）かつ実行時は `INVALID_NAME` として拒否。既存の join テストは名前を明示して更新する。
- 回帰: `pnpm typecheck` / `lint` / `test` / `build` が成功し、`{@html}` の新規使用が0件。

## 変更ファイル
`packages/protocol/src/messages.ts`、`packages/protocol/src/validate.ts`、`packages/protocol/src/errors.ts`、`packages/protocol/src/*.test.ts`、`packages/application/src/client/contracts.ts`、`packages/application/src/room/room-engine.ts`、`packages/application/src/room/*.test.ts`、`apps/server/src/ws/room-route.ts`、`apps/server/src/ws/room-route.test.ts`、`tests/types/contracts.test-d.ts`、`docs/design/contracts.md`

## 参照
`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-morse-rhythm-screens-and-join-qr.md`（3.4 参加者名の決定事項）、`docs/design/contracts.md` 5節（メッセージの実行時検証・権限）、`docs/design/game-rules.md` 1節（Player の単位）、`packages/protocol/src/messages.ts`・`validate.ts`（現状の `JoinRoomMessage` と検証）、`packages/application/src/client/contracts.ts`（`PlayerView`）。

## 完了条件
名前付き join が受理され `PlayerView.displayName` に出る。NFKC・trim・1〜12コードポイントの規則がテストで固定され、空・13文字・制御文字・空白のみが `INVALID_NAME` で拒否される。同名2人でも状態が壊れず、認証・role 偽装の拒否が維持される。`docs/design/contracts.md` が契約と規則を記載し、4コマンドが緑。
