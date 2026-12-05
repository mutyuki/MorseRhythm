---
id: T18
title: "L-08: 通信メッセージと実行時検証を作る"
status: 完了
depends_on: T03, T14
issue: "#36 https://github.com/mutyuki/MorseRhythm/issues/36"
assignee: "Issue Developer"
---
## 内容
`packages/protocol/src/` に、contracts.md 5節のメッセージ（CreateRoom / JoinRoom / Ready / StartBattle / ClockProbe / RoundPlanReady / SubmitAttempt / LeaveRoom / AudioReady / AudioPlanReady / RuntimeFault / Joined / RoomSnapshot / ClockReply / RoundPlan / ScheduleCommitted / AttemptAck / RoundResolved / BattleEnded / Error）の型と、実行時検証を実装する。すべてに `protocolVersion / messageId / connectionSessionId` を必須とし、戦闘中の操作には `battleId / roundId / epoch` を必須にする。`RoundPlan` の `AccompanimentPlan` は小節数・拍子（4/4）・拍イベント（拍位置と `accent / weak / countIn`）・発音開始基準時刻だけを持ち、音色・波形・音量・音源パス・`soundMap` を型に置かない。`BattleEnded.reason` は `all_players_disconnected | host_disconnected` のみ許可する。検証は型・有限数・文字列長・メッセージサイズ上限・入力件数上限・`sequence` の単調性・ID形式・未知種別・拍イベントの順序と役割を対象にし、失敗は安定エラーコードで返す。`SubmitAttempt` は生の入力列（得点ではない）だけを受け、得点フィールドは型に存在させない。採点の別実装を protocol に置かない。

依存: T03, T14。契約型と `TransportPort` のメッセージ境界が前提。

## テスト項目

  - 正常系: 各メッセージの最小有効形 → 検証通過し、往復で同じ内容に戻る。伴奏計画付き `RoundPlan` も往復で一致。
  - 境界: 入力件数が上限ちょうど → 通過、上限+1 → `TOO_MANY_INPUTS`。メッセージサイズ上限ちょうど → 通過、+1バイト → `MESSAGE_TOO_LARGE`。
  - 異常系: `NaN`/`Infinity` を含む時刻、負の `sequence`、重複 `sequence`、未知の種別、欠損 `epoch` → それぞれのコードで拒否。
  - 異常系: 伴奏計画に未知の役割ID、順序が逆行する拍、`meter` が4/4以外の値 → `INVALID_ACCOMPANIMENT`。`BattleEnded.reason` に未知の理由 → 拒否。
  - 異常系: クライアントが `score: 100` や `soundMap` / 音源パスを送る → 未知フィールドとして無視され、サーバー採点に影響しない（型に存在しないことも型テストで確認）。
  - 回帰: 同じ `messageId` の再送 → 検証は通り、重複排除はT22の層で行う（ここでは弾かない）。

## 変更ファイル
`packages/protocol/src/messages.ts`(新規)、`packages/protocol/src/accompaniment.ts`(新規)、`packages/protocol/src/validate.ts`(新規)、`packages/protocol/src/errors.ts`(新規)、`packages/protocol/src/*.test.ts`(新規)、`tests/types/protocol.test-d.ts`(新規)

## 参照
`docs/design/contracts.md` 4・5節（メッセージ表・`AccompanimentPlan`・`BattleEnded` の理由・実行時検証の対象）、`docs/design/architecture.md` 3節（Protocolの責務）。

## 完了条件
全メッセージの有効形が通り、サイズ・件数・型・順序・未知種別・伴奏役割の拒否テストが通り、`SubmitAttempt` に得点フィールドが無く、`BattleEnded.reason` が2値に固定されている。
