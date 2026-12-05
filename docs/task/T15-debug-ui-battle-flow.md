---
id: T15
title: "L-06: 仮UIで1戦を完走できるようにする"
status: 完了
depends_on: T14
issue: "#35 https://github.com/mutyuki/MorseRhythm/issues/35"
assignee: "Issue Developer"
---
## 内容
仮UIのホスト面（部屋作成・参加コード・参加者一覧・ready状態・音声有効化・戦闘開始・敵HP・問題数・フェーズ・得点とダメージ）と参加者面（参加・準備・お題・お手本/入力の区別・大きな押下ボタン・送信状況・自分の得点）を、T14の実 `GameClient` に接続する。開始ボタンは人数・全員ready・音声準備の3条件が揃うまで無効にし、押せない理由（`NOT_ENOUGH_PLAYERS / NOT_READY / AUDIO_UNAVAILABLE`）を表示する。音声はL-07までテスト用の準備完了スタブで、画面上に「音声は未実装（テスト用）」と明記する。模擬モードでは同一画面上で複数参加者を切り替えて演奏でき、実端末モードとは表示で区別する。参加者面に `RoundView` の `startUnits / durationUnits / 休符` から正解リズムバーを描画し、入力中も表示し続ける（バーの形は仮のCSSでよい）。実通信が未実装であることも画面上に明記し、無効操作を有効に見せない。

依存: T14。実クライアントと開始条件・インメモリ接続が無いと画面をつなげない。

## テスト項目

  - 正常系: 模擬2人をreadyにして開始→問題→提出→攻撃→結果を1問通す → HPが `(scoreA+scoreB)/2` だけ減る。
  - 正常系: 10人全員満点を10問 → HP 0で勝利表示、11問目が出ない（画面の目視確認）。
  - 正常系: 参加者0人・未ready・音声未準備の各状態で開始ボタン → 押せない理由が表示され、戦闘が始まらない。2人readyで開始後に3人目がready → 3人目は「次問参加待ち」表示になる。
  - 境界: 入力フェーズ中、リズムバーが自分の押下状態に関係なく表示され続ける（目視）。休符区間がバー上で空白になる。
  - 異常系: 実通信・実音声の操作 → 「L-07/L-08で実装」の表示のみで、鳴ったふり・届いたふりをしない。
  - 回帰: 参加者面のレイアウトを変えても、得点・HP・勝敗のコードに差分が出ない。

## 変更ファイル
`apps/web/src/debug-ui/HostPanel.svelte`、`apps/web/src/debug-ui/ParticipantPanel.svelte`、`apps/web/src/debug-ui/RhythmBar.svelte`(新規)、`apps/web/src/App.svelte`、`tests/scenarios/debug-ui-battle.test.ts`(新規)

## 参照
`docs/design/verification.md` 1節（ホスト/参加者/診断の最小表示）、3節（L-06の本人操作: 10人満点・開始条件と3人目のready）、`docs/design/game-rules.md` 2節（入力中も正解バー・開始条件）。

## 完了条件
仮UIから模擬2人で1問、10人で1戦を完走でき、開始条件の不足が理由付きで表示され、開始後のreadyが次問参加待ちになり、HPと勝敗が式どおりで、未実装の音声・実通信が明示されている。
