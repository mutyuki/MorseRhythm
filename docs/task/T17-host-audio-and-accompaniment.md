---
id: T17
title: "L-07: ホスト音声（お手本・伴奏クリック）と実入力を仮UIへ接続する"
status: 完了
depends_on: T16
issue: "#45 https://github.com/mutyuki/MorseRhythm/issues/45"
assignee: "Issue Developer"
---
## 内容
`packages/browser-runtime/src/audio/` に `AudioOutputPort`（`prepare / schedule / stop / readiness`）の実装を作る。ホストのユーザー操作（`enableHostAudio`）で `AudioContext` を再開し、お手本と伴奏を同じ音声時計の将来時刻へ `start(when)` で予約する。伴奏は `AccompanimentPlan`（4/4、各拍に1音、1拍目 `accent`・2〜4拍目 `weak`、カウントは入力枠の前に `countIn`）を生成し、`AccompanimentRenderer` が役割ID `accent / weak / countIn` を `soundMap` 経由で合成クリックへ対応させて鳴らす。論理層には拍位置と役割だけを置き、音色名・周波数・波形・音量・音源パスを入れない。`soundMap` の対応先を別音源へ差し替えても、拍時刻・強弱の並び・採点・`GameClient`/`RoundView` の型が変わらないことをテスト用レンダラーで確認する。カウントは採点対象にしない。停止・`dispose` で予約・保持・残響を破棄し、`AudioContext` の状態異常は `RuntimeFault` として通知する。参加者側の入力では音を鳴らさず、`InputFeedbackPort` で押下状態だけを即時反映する。仮UIの参加者面に実入力（スペースキー／大きなボタン）を接続し、お手本を聴いて演奏→採点まで通す。入力中も正解リズムバーを表示する。`getOutputTimestamp()` の本格利用はT25で行い、ここでは「未対応機器では診断に未対応と出す」に留める。

依存: T16。入力アダプターの `InputEdge` が採点の入力になる。

## テスト項目

  - 正常系: 偽 `AudioContext` で2小節4/4の計画を渡す → 拍イベントが8件、先頭拍が `accent`、2〜4拍目が `weak`、`start()` が計画の `audioSeconds` と一致し、お手本と伴奏が同じ基準時刻を使う。
  - 正常系: 4拍カウント → 入力枠の前に `countIn` が4件配置され、採点の正解音数・得点に含まれない。
  - 正常系: `soundMap` を合成クリックから別音源（テスト用のダミー音）へ差し替え → 拍の時刻・役割の並び・同一入力の得点が差し替え前と一致し、`RoundView` の型も変わらない。
  - 正常系: 参加者入力 → 音声ノードが1つも作られず、押下表示は即時に変わる。
  - 境界: `stop()` / `dispose()` 後 → 予約ノード0件、保持タイマー0件、残響（接続中のノード）も破棄。再度 `enableHostAudio` → 新しい文脈で予約できる。
  - 異常系: 音声有効化前の予約 → `AUDIO_UNAVAILABLE`、勝敗・採点は変化しない。`AudioContext` が `suspended` のまま → `RuntimeFault` を1回だけ通知。伴奏の再生失敗で採点・HPが変わらない。
  - 回帰: 描画（rAF）を止めても発音予約時刻と記録入力が変わらない。実機で「入力音が鳴らない」「1拍目が強く聞こえる」ことを目視・聴取確認。

## 変更ファイル
`packages/browser-runtime/src/audio/audio-output.ts`(新規)、`packages/browser-runtime/src/audio/audio-plan.ts`(新規)、`packages/browser-runtime/src/audio/accompaniment-renderer.ts`(新規)、`packages/browser-runtime/src/audio/sound-map.ts`(新規)、`packages/browser-runtime/src/audio/*.test.ts`(新規)、`packages/application/src/ports/audio-output.ts`(新規)、`packages/application/src/ports/input-feedback.ts`(新規)、`packages/application/src/room/accompaniment-plan.ts`(新規)、`packages/application/src/room/accompaniment-plan.test.ts`(新規)、`apps/web/src/bootstrap/create-debug-client.ts`（実入力・音声・soundMapの組立）、`apps/web/src/debug-ui/ParticipantPanel.svelte`（実入力接続）

## 参照
`docs/design/game-rules.md` 9節（伴奏の定義・差し替え境界の正本）、`docs/design/contracts.md` 6節（音声予約・伴奏の境界）、`docs/design/architecture.md` 6節（AudioOutputPort/AccompanimentRenderer/soundMap）、`docs/design/logic-plan.md` L-07（入力音なし・即時表示・伴奏）。

## 完了条件
4/4の強弱クリックがカウント込みで鳴り、`soundMap` 差し替えで拍時刻・採点・契約が変わらず、実入力が採点され、入力中もリズムバーが見え、入力音が鳴らず、停止・dispose後に予約と残響が残らない（自動テスト＋実機の聴取確認）。
