---
id: T23
title: "L-09: 全員切断・ホスト切断の終了と復帰・新規途中参加を実装する"
status: 完了
depends_on: T22
issue: "#53 https://github.com/mutyuki/MorseRhythm/issues/53"
assignee: "Issue Developer"
---
## 内容
接続中の有効参加者が0人になったら、未確定の集計と予定を取消し、`BattleEnded(reason=all_players_disconnected)` を一度だけ確定する。ホストが接続していてもプレイヤー0人なら終了し、ダメージを加算せず、0除算も通常敗北への置き換えもしない。ホストの切断を検出した場合は `BattleEnded(reason=host_disconnected)` を一度だけ確定し、参加者が残っていても戦闘を続けない。音声の正本と予約時刻の橋渡しがホスト端末にしかないため、ホストの引き継ぎ・再選出は行わない。未確定ラウンドは集計せず、確定済みHPは巻き戻さない。プレイヤーはその場で終了表示にし、復帰・再接続しても同じ戦闘は再開しない（新しい部屋を作る）。復帰者は資格を再確認して既存 `playerId` を再認証し、`pendingNextRound` と `eligibleFromRound` を持たせて次の問題から参加させる（進行中の問題の分母・対象者へ戻さない）。新規途中参加者は新IDを発行し、同じ `pendingNextRound` 契約で次問から参加、上限10人を守る。終了済み戦闘は復帰・新規参加で再開せず、最終問・勝負確定後も問題を追加しない。仮UIから指定者の切断・結果直前の切断・ホスト切断・復帰・途中参加を再現できるテスト操作を出す。

依存: T22。提出状態と確定順序、収集期限が前提。

## テスト項目

  - 正常系: 全員切断 → `BattleEnded(all_players_disconnected)` が1件だけ、HPは最後の確定値のまま、未確定ラウンドのダメージ0。
  - 正常系: 演奏中にホスト切断 → `BattleEnded(host_disconnected)` が1件だけ、参加者は終了表示、未確定ラウンドのHPは変わらず、確定済みHPも巻き戻らない。
  - 正常系: 当問中に復帰 → 当問の分母に入らず、次問の対象者に加わる（`eligibleFromRound = 次問`）。
  - 正常系: 新規が当問中に参加 → 新ID発行、当問の分母に入らず次問から参加、参加者数は10まで。
  - 境界: 10人接続中に復帰者が戻る → 既存IDの再認証なので11人にならない。新規は `ROOM_FULL`。
  - 異常系: 終了済み戦闘（全員切断・ホスト切断の両方）へ復帰 → 再開せず、HP・問題数が変わらない。ホストが再接続 → 同じ戦闘を引き継がず `BATTLE_ENDED`。二重登録（同じ資格で2接続）→ 古い接続を無効化するか拒否し、二重計上しない。
  - 回帰: 終了理由が `all_players_disconnected` と `host_disconnected` で診断上区別され、終了イベントが二重発行されない。

## 変更ファイル
`packages/server-runtime/src/all-disconnected.ts`(新規)、`packages/server-runtime/src/host-disconnected.ts`(新規)、`packages/server-runtime/src/rejoin.ts`(新規)、`packages/server-runtime/src/join-policy.ts`(新規)、`packages/server-runtime/src/*.test.ts`(新規)、`apps/web/src/debug-ui/TestDriverPanel.svelte`（切断・ホスト切断・復帰・途中参加）

## 参照
`docs/design/game-rules.md` 7節「ホスト切断」（終了理由・未確定ラウンド・再開しない・診断で区別）、`docs/design/contracts.md` 3・8節（`BattleEnded`・`pendingNextRound`・再認証）、`docs/design/verification.md` 2節（復帰・途中参加・ホスト切断）。

## 完了条件
全員切断とホスト切断でそれぞれ一度だけ終了し、未確定ラウンドを加算せず、復帰・新規が当問の分母に入らず次問から参加し、終了後の復帰・再接続で再開しないことがテストで示される。
