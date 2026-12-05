---
id: T14
title: "L-06: インメモリTransportと実 `GameClient`・開始条件を作る"
status: 完了
depends_on: T13
issue: "#33 https://github.com/mutyuki/MorseRhythm/issues/33"
assignee: "Issue Developer"
---
## 内容
`TransportPort`（送信・受信購読・接続状態）を `packages/application/src/ports/transport.ts` に定義し、`packages/application/src/client/game-client.ts` で `GameClient` を実装する。開発用にインメモリTransport（`apps/web/src/bootstrap/in-memory-transport.ts`）を作り、ホスト1つと参加者1〜10人を同じルームエンジンへ接続する。`startBattle` は「参加者が1人以上」「接続中の参加者全員がready」「ホスト音声が有効で最初のラウンドを予約できる見込み」の3条件をすべて満たすときだけ受理し、不足時は `NOT_ENOUGH_PLAYERS / NOT_READY / AUDIO_UNAVAILABLE` を返して戦闘を開始しない。開始は1回だけで、開始後にreadyした参加者・途中参加者は当問へ加えず `pendingNextRound` として次問から加える。音声の準備状態は `AudioReadinessPort`（T17の `AudioOutputPort` が実装する最小インターフェース）を注入して判定し、L-07前はテスト用スタブ（未実装と明示）を使う。snapshot・意味イベント（contracts.md 3節）・操作可否を役割別に流し、参加者は自分の割当と自分の得点だけ、ホストは全員分を見る。他参加者の `playerId` での提出、ホスト専用操作の参加者実行は `NOT_HOST` / `FORBIDDEN` で拒否する。通信形式はT18以降の実通信と同じメッセージ契約を通す（インメモリ専用の近道を作らない）。

依存: T13。部屋エンジンのreducerが無いと接続先を作れない。

## テスト項目

  - 正常系: 2人ready・音声readyで開始 → 2人が当問の対象者になり、別々の入力列の得点が分離され、ダメージがT12の式どおり。
  - 正常系: 10人接続 → 全員のsnapshotが同一HP・同一roundIdで、revisionが単調増加。
  - 境界: 参加者0人で開始 → `NOT_ENOUGH_PLAYERS`。1人が未ready → `NOT_READY`（readyした人だけでも開始しない）。音声未準備 → `AUDIO_UNAVAILABLE`。いずれも相・HP・問題数が変わらない。
  - 正常系: 開始後に3人目がready → 当問の分母に入らず `pendingNextRound`、次問の対象者に加わる。開始をもう一度要求 → `INVALID_PHASE`。
  - 境界: 11人目の接続 → `ROOM_FULL`。
  - 異常系: 参加者が `startBattle` → `NOT_HOST`。Aの `playerId` でBが提出 → `FORBIDDEN`、得点は変わらない。
  - 回帰: 購読解除後・`dispose` 後にイベントが届かず、リスナーが呼ばれない。

## 変更ファイル
`packages/application/src/ports/transport.ts`(新規)、`packages/application/src/client/game-client.ts`(新規)、`packages/application/src/client/game-client.test.ts`(新規)、`packages/application/src/room/start-conditions.ts`(新規)、`packages/application/src/room/start-conditions.test.ts`(新規)、`apps/web/src/bootstrap/in-memory-transport.ts`(新規)、`apps/web/src/bootstrap/audio-readiness-stub.ts`(新規)、`packages/application/src/ports/audio-readiness.ts`(新規)、`tests/scenarios/in-memory-battle.test.ts`(新規)

## 参照
`docs/design/game-rules.md` 2節（開始条件と開始1回の正本）、`docs/design/logic-plan.md` L-06、`docs/design/contracts.md` 1・2節（GameClient/GameActions・読み取りモデル）、`docs/design/verification.md` 3節「L-06 開始条件」。

## 完了条件
3条件を満たすときだけ1回開始し、条件不足の3コードが返って状態が変わらず、開始後のreadyが次問から加わり、公開 `GameClient` 経由で最大10人の提出が分離して処理される。
