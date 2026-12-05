---
id: T22
title: "L-09: 提出ACK・再送・重複排除・遅着拒否を実装する"
status: 完了
depends_on: T21
issue: "#51 https://github.com/mutyuki/MorseRhythm/issues/51"
assignee: "Issue Developer"
---
## 内容
`SubmitAttempt` に対して `AttemptAck`（attemptId・受付revision）を返し、同じ `attemptId` と同じ内容の再送は同じACKを返して一度だけ採用する。確定前の内容変更は `ATTEMPT_CONFLICT` で拒否し、別の再送として受理しない。確定後の再送・遅着・旧 `epoch`・旧 `battleId` は `STALE_ATTEMPT` / `INVALID_EPOCH` で拒否し、ダメージを増やさない。接続中の未提出は `pending`、切断は `disconnected`、受付済みは `submitted`、当問除外は `excluded` として別状態で保持し、診断面へ出す。収集期限は「入力終了時刻」と「通信回収猶予」を別値で持ち、期限満了時の未着は空演奏0点として扱い、分母から除外しない（除外すると残りが有利になるため）。期限制御は偽時計で検証する。

依存: T21。確定処理と単一処理列が無いと重複排除の順序を保証できない。

## テスト項目

  - 正常系: 同じ提出を3回送信 → ACKが3回同内容、HP減少は1回分だけ。
  - 正常系: 確定後に再送 → `STALE_ATTEMPT`、HPは変わらず、結果イベントは増えない。
  - 境界: 収集期限ちょうどに到着 → 採用。期限+1ms → 遅着として拒否（または未着0点扱い）で、どちらを採るかを実装で決めてテストで固定。
  - 異常系: 確定前に同じ `attemptId` で内容を変えて送信 → `ATTEMPT_CONFLICT` で拒否、元の内容が正本のまま。
  - 正常系: 接続中で無提出の人 → 期限満了で0点、分母には残る（残り人数で割って有利にしない）。

## 変更ファイル
`packages/server-runtime/src/attempt-store.ts`(新規)、`packages/server-runtime/src/ack.ts`(新規)、`packages/server-runtime/src/collect-window.ts`(新規)、`packages/server-runtime/src/*.test.ts`(新規)、`apps/web/src/debug-ui/DiagnosticsPanel.svelte`（提出状態の表示）

## 参照
`docs/design/contracts.md` 5節（再送・重複排除・期限・pendingの可視化）、`docs/design/verification.md` 2節（一意性・遅着・ACK再送）。

## 完了条件
再送・重複・内容変更・確定後の遅着・期限満了の各テストが通り、二重ダメージが無く、4つの提出状態が診断面で区別できる。
