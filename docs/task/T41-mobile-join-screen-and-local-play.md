---
id: T41
title: "スマホ参加画面（名前だけで即参加）を作り本番相当の1戦を確認する"
status: 完了
depends_on: T40
issue: "#77 https://github.com/mutyuki/MorseRhythm/issues/77"
assignee: "Issue Developer"
---

## 内容
`apps/web/src/screens/JoinScreen.svelte` をスマホ参加画面として作り、`/join/:roomCode` の URL から部屋コードを読む（部屋コードの入力欄は作らない）。画面は `100dvh` 固定・`overflow:hidden` でスクロールさせず、状態は「名前入力 → 参加する → （同一URLのまま）演奏」に切り替える。名前は1つの入力と大きなボタンだけ、失敗時は `INVALID_NAME` を文言にして再入力を促す。参加すると同時に ready を送り、演奏画面ではお題（読み・符号列）・リズムバー・大きな押下ボタン（画面高の40〜50%）・自分の100点満点得点・送信状況・結果待ちを表示する。押下は通信応答を待たず即時表示し、入力音を鳴らさない。`ClockModel` による入力基準（T40 の配線）を使い、入力窓内のノートを `submitAttempt` で送る。勝敗・終了（`host_disconnected` を含む）は同じ画面で表示し、終了後の再参加は新しい部屋を案内する。`docs/verification/local-play-YYYYMMDD.md` を本番相当の前提で取り直す: `pnpm build` の `apps/web/dist` を `apps/server` が配信し、`docs/runbook/local-https.md`（T27）の手順で同一 LAN の `https://` に PC ホスト（`/`）とスマホ参加者（QR から `/join/<code>`）を接続して1戦を完走する。記録には、1画面（スマホ 390×844）・QR 読み取り・名前だけで参加・開始条件3種・締切確定・切断除外と復帰（各1回）・ホスト切断（1回）・お手本と伴奏の聴取・所要時間と未検証範囲（公開経路・携帯回線・未使用機種）を残す。`README.md` の起動・試遊手順を「本番相当（dist 配信＋ローカル HTTPS、`/` と `/join/<code>`）」と「開発（`/admin`）」に分けて書き、`docs/design/verification.md` 3節の到達点表に「`/join` から名前だけで参加」を追加する。公開先の選定・契約・携帯回線試遊は T28 のまま切り離す。

依存: T40。ホスト画面・QR・実戦配線・お手本発音が無いと、参加画面から1戦を通せない。

## テスト項目
- 正常系: スマホ相当の 390×844 で `/join/<code>` を開く → `scrollHeight <= innerHeight` でスクロールせず、名前入力と「参加する」だけが表示される。部屋コードの入力欄が無い。
- 正常系: 名前を入れて「参加する」→ 同じ URL のまま演奏画面へ切り替わり、自動で ready になり、ホスト画面の参加者一覧に名前と ready が出る。
- 正常系: 押下ボタンが画面高の40%以上あり、押下が即時に光る。入力音が鳴らない。提出後は送信状況と得点が出る。
- 異常系: 空・13文字・制御文字の名前 → `INVALID_NAME` が画面に表示され、参加せず再入力できる。同じ名前の2台が参加しても一覧と得点が壊れない。
- 正常系: 演奏→結果→次問が同じ画面で進み、勝敗（勝利・20問敗北）と `host_disconnected` が表示される。終了後に再参加しようとすると新しい部屋が必要と分かる。
- 正常系（本番相当）: PC の `/` とスマホの `/join/<code>` を同一 LAN のローカル HTTPS で接続し、QR 読み取りから1戦を完走する。PC で4拍カウント・お手本・伴奏が鳴り、スマホで入力して撃破または20問終了まで進む。
- 正常系（本番相当）: 開始条件3種の拒否、未提出の締切0点確定、演奏中の切断で分母から除外して続行、復帰が次問から、全員切断で1回だけ終了、ホスト切断で `host_disconnected` 表示と未確定ラウンド非加算を、それぞれ1回ずつ確認して記録する。
- 異常系: 記録に未検証の範囲（公開経路・携帯回線・未使用機種）が明記され、検証済みと書かれていない。
- 回帰: `pnpm typecheck` / `lint` / `test` / `build` が成功し、`/admin` の確認手順と模擬モードが引き続き動く。`screens/` が `debug-ui/` を import していない。

## 変更ファイル
`apps/web/src/screens/JoinScreen.svelte`、`apps/web/src/App.svelte`（参加画面の接続）、`apps/web/src/bootstrap/real-client.ts`（参加導線の接続）、`docs/verification/local-play-YYYYMMDD.md`(新規・取り直し)、`README.md`（本番相当と開発の手順）、`docs/design/verification.md`（3節の到達点、E2E の記録先）、`docs/design/screens.md`（参加画面の確定内容）

## 参照
`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-morse-rhythm-screens-and-join-qr.md`（3.1 参加画面・3.2 1画面・検証項目 1〜8）、`docs/design/screens.md`（T38 の仕様。参加画面の正本）、`docs/design/contracts.md` 2節（`PlayerView`・`InputView`）、`docs/task/T40-production-host-screen-and-qr.md`（QR・実戦配線・お手本発音）、`docs/task/T37-clock-audio-and-local-play.md`（前回のローカル試遊記録。画面前提が変わるため取り直す）、`docs/runbook/local-https.md`（HTTPS 手順）。

## 完了条件
`/join/<code>` で名前だけ入力して参加し、自動 ready・演奏・結果まで同一 URL・スクロールなし（390×844）で進む。QR 読み取りからの参加が成立し、部屋コード入力が無い。本番相当（dist 配信＋ローカル HTTPS）で PC とスマホの1戦が完走し、開始条件3種・締切確定・切断除外/復帰・全員切断・ホスト切断の各1回が記録に残る。`README.md` が本番相当と `/admin` の手順を分けて記載し、未検証範囲が明記され、4コマンドが緑。
