---
id: T45
title: "本番ホスト画面 H1〜H6（受付・敵の登場・お手本・カラオケ・攻撃・リザルト）を実装する"
status: 完了
depends_on: T43, T44
issue: "#85 https://github.com/mutyuki/MorseRhythm/issues/85"
assignee: "Issue Developer"
---

## 内容
`apps/web/src/screens/HostScreen.svelte` を `docs/design/ui.md` の H1〜H6 へ置き換える（白背景の情報グリッドをやめ、`Stage`＋`tokens` の黒背景1画面にする）。H1 受付: 上部3/5に8席（`SeatGrid`）、下部中央に `開始`（幅320×高88・枠4px `enemy`・角丸24・56px輪郭）。押下で音声有効化と開始を同時に行い、別の音声ボタンは置かない。開始できないときはボタン下に24pxで理由（参加者0人／準備待ち／音声を開始できません）を出し、可否は `availability` だけを見る。H2 敵の登場: 左画面外から (420,250) で止まり、4拍カウントの間に (1010,250) へ移動する。H3 お手本: 読み64px輪郭と符号帯を白で出し、敵の白丸を各音の開始で1段成長（90ms・ease-out、半径 `26 + 79 × 経過音数 / 全音数`、直前半径の輪を400ms残し、育成範囲をピンク半透明で満たす）。時刻は `RoundPlan` の絶対時刻とBPMから計算し、`setTimeout` や描画フレームで音の開始時刻を決めない。H4 入力: 読みを `hit` に変え、各符号をその音の開始で `hit` にして戻さない。敵の白丸を初期サイズへ戻して跡を消し、敵は定位置で静止。セルは前回確定得点（初回 `—`）と送信済みの小さな印を出し、押下ごとに `NoteJudged` で外枠を緑・黄・赤に光らせる（260/320/420ms。同時押下は最後の1件。古いepochは捨てる）。確定時は判定回数の要約（全音ぴったり=緑、ミス・未入力・余分なしで「おしい」あり=黄、1つでもミス・未入力・余分=赤）を1.2秒出し、次ラウンドで消す。H5 攻撃: `round_resolved` で対象者のセルから敵中心へ白いビーム（80msずつずらす・線は120ms・太さは得点比例・0点は細く短い）、敵は900msで左へ退場、HP帯は `hpBefore → hpAfter` を500msで減らし、得点はこの時点で更新する。演出は進行を止めず、次のラウンドが来たら即座に切り上げる。終了: 勝利 `勝利`・敗北 `敗北`・全員切断 `終了`・ホスト切断 `接続が切れました` を中央96pxで出し、下に `開始`（同じ部屋の再戦。接続者は自動ready、席・図形・名前を保ち、得点とHPを初期化）。H6 リザルト: `ResultFrame` でコア破裂（24片・500ms）→ `CLEAR / FAILED / ENDED / DISCONNECTED`（600ms・140px）→ 総スコア（900ms・図形＋64px、名前16px）→ `開始`（1500ms）。`runtime_fault` はコード付きの帯で出し、採点・HP・進行を変えない。`battle_won / battle_lost` を勝敗の正とし、受信できない場合だけ `boss.hp === 0` と `phase === "ended"` で補って診断に残す。`/` には QR・部屋コード・参加URL・診断・`/admin` リンクを置かない。`docs/design/verification.md` の受け入れ項目に対応する確認手順を完了報告に残す。

依存: T43, T44。`availability`・`totalScore`・`NoteJudged`・判定回数・再戦（T43）と、トークン・図形・符号帯・判定光・席・リザルト（T44）が前提。

## テスト項目
- 正常系: フェーズ `lobby / prepare / count_in / example / perform / collect / resolve / ended` → H1 / 敵登場 / 4拍移動 / H3 / H4 / H4待ち / H5 / 結果 に切り替わり、各表示が埋まる（fixture view で確認）。
- 正常系: `開始` 押下 → 音声有効化と開始が同時に走り、音声準備に失敗したら開始せず理由を出す。開始不可の理由が24pxで出て、隠れない。
- 正常系: 47単位・24音の語 → 符号が帯の x=60〜760 に収まり、敵・読み・セルと重ならない（目視と幅の計算）。
- 正常系: `NoteJudged(perfect/close/miss)` を順に受ける → 対象セルの外枠が緑・黄・赤に 260/320/420ms 光り、空洞・中央・点は動かない。対象外・切断中のセルは光らずビームも出ない。
- 正常系: `round_resolved` → ビームが80msずつ出て120msで消え、得点が更新され、HP帯が `hpBefore → hpAfter` を500msで動き、ダメージと分母（例「ダメージ 72（2人平均）」）が出る。
- 正常系: 満点10問 → 10問目でコア破裂→`CLEAR`→総スコア1000→`開始`の順に1500ms以内に出て、演出中でも次の開始を受け付ける。
- 異常系: `runtime_fault` → 帯にコードが出て、HP・得点・フェーズが変わらない。`battle_won/lost` 不受信時のみHPとフェーズで補い、診断に記録する。
- 異常系: `/` に QR・部屋コード・参加URL・診断・`/admin` リンクの文字列が無い（検索と目視）。
- 境界: 8人＋12文字の名前＋長い語でも、1920×1080・1280×720・1024×576 で `scrollHeight <= innerHeight`、要素の欠け・重なりが無い（実ブラウザーは T47 で最終確認、ここではレイアウト計算と目視）。
- 回帰: `screens/` が `debug-ui/` を import しない。演出の有無で採点・HP・勝敗のコードが変わらない。`pnpm typecheck` / `lint` / `test` / `build` が成功する。

## 変更ファイル
`apps/web/src/screens/HostScreen.svelte`、`apps/web/src/screens/HostScreen.test.ts`(新規・想定)、`apps/web/src/App.svelte`（ホスト画面の接続）、`apps/web/src/bootstrap/real-client.ts`（音声有効化と開始の同時実行・`NoteJudged` の購読）、`apps/web/src/debug-ui/implementation-status.ts` は T38 で削除済みのため触らない

## 参照
`docs/design/ui.md` 4・5・9・10.3・10.4・10.5・11・12節（H1〜H6、判定フィードバック、復帰表示、終了、操作可否、リザルト）と [01-lobby.png](ui/01-lobby.png)・[02-enemy-entry.png](ui/02-enemy-entry.png)・[03-example.png](ui/03-example.png)・[04-perform.png](ui/04-perform.png)・[05-attack.png](ui/05-attack.png)・[09-clear.png](ui/09-clear.png)、`docs/design/screens.md`（ホスト画面の責務と置かないもの）、`docs/design/contracts.md` 2・3節（ビューとイベント）、`docs/task/T43-ui-contract-and-server-base.md`・`T44-ui-design-system.md`（前提）、`docs/design/verification.md` 3節 "UI" 行。

## 完了条件
`/` が H1〜H6 の黒背景1画面になり、8席・開始と理由・音声同時有効化・敵の登場と移動・お手本の脈拍・カラオケ・押下ごとの判定色・確定要約・ビームと退場・HP帯・ダメージ/分母・CLEAR/FAILED/ENDED と総スコア・再戦が `availability` とサーバーイベントに従って動く。QR・コード・診断・`/admin` リンクが無く、47単位の語と8人が1画面に収まる。演出が採点・HP・勝敗を変えず、4コマンドが緑。
