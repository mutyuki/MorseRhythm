---
id: T46
title: "スマホ参加画面 P1〜P3（名前と図形で登録・待機・押す面）を実装する"
status: 完了
depends_on: T43, T44
issue: "#86 https://github.com/mutyuki/MorseRhythm/issues/86"
assignee: "Issue Developer"
---

## 内容
`apps/web/src/screens/JoinScreen.svelte` を `docs/design/ui.md` の P1〜P3 へ置き換える（`/join/:roomCode`、部屋コードの入力欄は作らない）。P1 登録: `ニックネーム`ラベル（輪郭28px）と白い入力枠（330×64・角丸なし）、`図形デザイン`ラベルと四角・三角・丸の3択（選択中は白外枠、色は `player`）、`参加`（200×72・枠4px `enemy`・角丸20px）。押すと表示名と `avatarShape` を送り、成功したら自動 ready で P2 へ移る。失敗（`INVALID_NAME` / `INVALID_AVATAR` / `ROOM_NOT_FOUND` / `ROOM_FULL` ほか）は同じ画面に理由を出し、入力を保ったまま再試行できる。P2 待機: `wait` 色の正方形（一辺 `min(62vw, 34vh)`）に白文字＋黒輪郭で状態文言を出す。受付・カウント・お手本・集計・結果表示は `お待ちください`、`pendingNextRound` は「次の問題から参加します」、当問の除外は「今回は対象外です」、再接続中は「再接続中」、全員切断は「終了しました」、ホスト切断は「ホストが切断されました」、再戦待ちは「ホストが開始するまでお待ちください」、終了後は `CLEAR / FAILED` と自分の総スコア。P3 入力: `phase === "perform"`・`includedInRound`・`online`・`submission !== "excluded"`・`availability` の押下/提出が可のときだけ `enemy` 色の正方形（一辺 `min(88vw,46vh)`）を出し、画面全体を押下対象にする（正方形の外でも押せる）。押下中は白20%オーバーレイ。押下・解放は即時反映して入力音を鳴らさず、`isAccepted` が false の間は記録しない。`W1` でボタンを無効化し、保持中なら解放して提出する。`pointercancel / blur / visibilitychange` は保持をキャンセルして音列を作らない。確定後1.6秒だけ自分の100点満点得点を白96pxで重ね、その後 P2 へ戻る。読み・符号・リズムバー・送信状況の細かい表示は置かない（手掛かりは共有画面と音）。`100dvh` 固定・`overflow:hidden` でスクロールさせず、押下ボタンは画面高の40%以上（390×844・360×640）。`/admin` へのリンクを置かない。

依存: T43, T44。`availability`・`avatarShape`・`totalScore`・入力受付（T43）と、トークン・図形・待機面・操作可否（T44）が前提。

## テスト項目
- 正常系: 名前と図形（四角/三角/丸の各1回）を選んで参加 → 送信内容に `displayName` と `avatarShape` が入り、成功後に自動 ready になり P2 へ移る。部屋コードの入力欄が存在しない。
- 正常系: 各状態で P2 の文言が優先どおりに出る（待機／次の問題から／今回は対象外／再接続中／終了／ホスト切断／再戦待ち）。終了時は `CLEAR` または `FAILED` と自分の総スコアだけを出す。
- 正常系: `perform`・対象・接続中・`isAccepted` のときだけ P3 が出て、画面全体の押下が即時に白20%オーバーレイで反応する。入力音が鳴らない。
- 正常系: 解放のたびに累積の音列が提出され、`W1` で保持が解放されて1回提出される。確定後1.6秒だけ自分の得点が96pxで重なり、P2 へ戻る。
- 境界: `count_in`・`example`・`collect` での押下 → 音列に加わらず、提出もされない。`W1` 以降の押下は捨てられる。
- 異常系: 空・13文字・制御文字の名前 → `INVALID_NAME`、未知の図形 → `INVALID_AVATAR`、存在しないコード → `ROOM_NOT_FOUND`、9人目 → `ROOM_FULL` が表示され、画面が固まらない・無限リトライしない。
- 異常系: `pointercancel`・`blur`・`visibilitychange` → 保持がキャンセルされ、正解入力として提出されない。
- 境界: 390×844・360×640 で `scrollHeight <= innerHeight`、押下面が画面高の40%以上。12文字の名前が入力枠に収まる。
- 回帰: P3 に読み・符号・リズムバー・送信状況・部屋コード入力が無い。`screens/` が `debug-ui/` を import しない。`pnpm typecheck` / `lint` / `test` / `build` が成功する。

## 変更ファイル
`apps/web/src/screens/JoinScreen.svelte`、`apps/web/src/screens/JoinScreen.test.ts`(新規・想定)、`apps/web/src/App.svelte`（参加画面の接続）、`apps/web/src/bootstrap/real-client.ts`（join の名前・図形送信と押下/提出の配線）、`packages/browser-runtime/src/input/input-adapter.ts`（キャンセル時の音列非生成の確認。変更あれば）

## 参照
`docs/design/ui.md` 6・7・8・9・10.1〜10.3・11・12.3節（P1〜P3、受付、復帰表示、終了文言）と [06-join.png](ui/06-join.png)・[07-wait.png](ui/07-wait.png)・[08-press.png](ui/08-press.png)・[09-clear.png](ui/09-clear.png)、`docs/design/screens.md`（参加画面・名前と図形・置かないもの）、`docs/design/contracts.md` 1・2・7節、`docs/task/T43-ui-contract-and-server-base.md`・`T44-ui-design-system.md`（前提）、`docs/task/T41-mobile-join-screen-and-local-play.md`（置き換え前の参加画面）。

## 完了条件
`/join/:roomCode` が P1（名前＋図形＋参加）→ 自動 ready → P2（状態文言）→ P3（押す面）→ 1.6秒の得点 → P2 の流れで動き、`availability` とサーバー応答に従って無効・失敗理由を出す。押下は即時・入力音なし・枠外解放とキャンセルを正しく扱い、W1で切り上げて提出する。読み・符号・リズムバー・送信状況・コード入力が無く、390×844・360×640 でスクロールせずボタンが40%以上。4コマンドが緑。
