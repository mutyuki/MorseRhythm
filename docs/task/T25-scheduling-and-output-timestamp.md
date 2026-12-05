---
id: T25
title: "L-10: 将来時刻予約・commit・音声出力時刻対応を実装する"
status: 完了
depends_on: T17, T24
issue: "#57 https://github.com/mutyuki/MorseRhythm/issues/57"
assignee: "Issue Developer"
---
## 内容
`RoundPlan` に十分先の将来時刻を持たせ、ホストの `AudioPlanReady`（お手本と伴奏の予約可否）と参加者の `RoundPlanReady` を集めた後に `ScheduleCommitted` で確定し、ホストは commit を受けてから `AudioContext` へお手本・伴奏を予約する（未確定の音を先に鳴らさない）。commit が予定開始に間に合わない、音声が予約できない、端末が時刻表を受け取れない場合は、その `epoch` を実行せず新しい epoch で再準備し、古い予約（お手本・伴奏・カウント）を取消す（遅れた端末だけ別時刻で始めない）。`getOutputTimestamp()` が使える場合は音声時刻とサーバー時刻の対応を1回だけ適用し、出力遅延を二重加算しない。実行中のホスト音声停止は `RuntimeFault` として扱い、参加者のミスや通常敗北に変換しない。停止・再予約・取消しでお手本・伴奏のノードとタイマー、残響を残さない。

依存: T17, T24。音声アダプターと時計モデルが無いと将来時刻へ予約できない。

## テスト項目

  - 正常系: commit が期限内 → お手本・伴奏・カウントの予約時刻が `audioSeconds` と一致し、参加者の入力開始時刻が同じ時刻表になる。
  - 異常系: commit が開始時刻を過ぎて到着 → そのepochは実行されず、音は予約されず、次のepochが新しい将来時刻で準備される。
  - 境界: 予約取消し → 旧epochのお手本・伴奏ノードが0件、二重発音しない。`getOutputTimestamp()` 未対応 → 未対応として診断に出し、二重補正しない。
  - 正常系: 伴奏の `soundMap` だけを差し替えた状態で commit・予約 → 拍時刻と採点が差し替え前と一致する。
  - 異常系: 実行中に `AudioContext` を `suspend` → `RuntimeFault` が1回、採点結果は「音声異常」と区別され、プレイヤーのmissに変換されない。
  - 回帰: commit を受け取らずに予約しようとする → `AUDIO_PLAN_NOT_COMMITTED` で拒否（フライング発音を防ぐ）。

## 変更ファイル
`packages/application/src/room/scheduling.ts`(新規)、`packages/application/src/room/scheduling.test.ts`(新規)、`packages/browser-runtime/src/audio/schedule-commit.ts`(新規)、`packages/browser-runtime/src/audio/output-timestamp.ts`(新規)、`packages/browser-runtime/src/audio/*.test.ts`(新規)、`packages/server-runtime/src/schedule-broadcast.ts`(新規)

## 参照
`docs/design/contracts.md` 6節（将来時刻への予約手順・epoch無効化・出力時刻・伴奏の予約）、`docs/design/game-rules.md` 9節（伴奏はラウンドの絶対音声時刻へ予約・停止で破棄）、`docs/design/logic-plan.md` L-10（予約失敗時のepoch更新・古い音声の取消し）。

## 完了条件
commit後のみ予約され、遅延commitでepochが無効化され、取消しでお手本・伴奏のノードが残らず、出力時刻の二重加算が無く、soundMap差し替えで拍時刻・採点が変わらず、音声異常が採点ミスへ変換されない。
