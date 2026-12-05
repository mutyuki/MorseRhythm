---
id: T40
title: "本番ホスト画面（16:9・1画面）と QR 参加・遊べる配線を作る"
status: 完了
depends_on: T38, T39
issue: "#75 https://github.com/mutyuki/MorseRhythm/issues/75"
assignee: "Issue Developer"
---

## 内容
`apps/web/src/screens/HostScreen.svelte` を本番ホスト画面として作り、プロジェクターで1画面に収める。論理ステージを 16:9 固定（1280×720 基準）で組み、`transform: scale()` で viewport に合わせる（`html,body,#app{height:100%;overflow:hidden}`、ステージは `aspect-ratio:16/9; max-height:100dvh; width:min(100vw, calc(100dvh*16/9))`、文字・余白は `cqw` か `clamp()`、grid の行数は固定で縦積みに伸ばさない）。表示は部屋コード・参加URL・QR、参加者一覧（`displayName` と ready、同名は短い `playerId` 断片を併記）、人数、音声有効化、開始（押せない理由を表示）、お題（読み・符号列・リズムバー）、敵HP、ラウンド n/20、直近の結果と得点、勝敗に限定し、ヘッダー・フッター・モード切替・実装状況・診断・採点テストを置かず、`/admin` へのリンクも置かない。`apps/web/src/screens/JoinQr.svelte` を追加し、`uqr@0.1.3`（依存ゼロ・ESM・型あり。`apps/web` の依存に完全固定で追加）で `${joinOrigin}/join/${roomCode}` の SVG を描く（`<svg role="img" aria-label="参加用QRコード">`）。`joinOrigin` は既定 `window.location.origin`、`VITE_JOIN_ORIGIN` で上書きでき、`localhost`／`127.0.0.1` のときは「スマホから開けない」警告を `/` に出す。`apps/web/src/bootstrap/real-client.ts` を本番経路として直す: 偽の `submitPerfect` / `submitEmpty` / `submitAllPerfect`（空配列を送る実装）を本番から外して `/admin` の模擬専用に戻し、参加者名を `PlayerView.displayName` から取り、入力基準を `ClockModel` で `inputWindow.startsAtServerMonoMs` から変換し（フェーズ遷移を観測した時刻を使わない）、ホスト音声を `round_scheduled` の `RoundPlan` の絶対時刻で予約する（`performance.now()+0.2` をやめる）。お手本の発音を追加する: `packages/application/src/ports/audio-output.ts` に `scheduleExample(notes, bpm, startsAtAudioSeconds)` 相当の口と、`soundMap` に `example` 役割を足し、`packages/browser-runtime/src/audio/` の実装で譜面のお手本を予約する（論理層に音色・波形を入れない）。4拍カウント・お手本・伴奏が同じ音声時計に並び、停止・取消し・`dispose` で残響ごと破棄されることを保つ。`docs/design/screens.md` のホスト画面節と `docs/design/verification.md`（1画面・QR・お手本発音の検証）を追記し、`docs/design/architecture.md` の音声アダプター記述を追随させる。

依存: T38, T39。ルート分割と `/admin` 退避（T38）、参加者名（T39）が前提。

## テスト項目
- 正常系: `/` を 1920×1080・1280×720・1024×576 で開く → `document.documentElement.scrollHeight <= window.innerHeight` がすべてで成立し、スクロールしない。要素の欠け・重なりが無い（目視）。
- 正常系: `/` に「実装状況」「模擬モード」「採点テスト」「診断」「/admin リンク」が無い（文字列検索と目視）。
- 正常系: 部屋作成 → 部屋コードと参加URLが表示され、QR が `${origin}/join/<code>` を指す。実機スマホで読み取って `/join/<code>` が開く（T41 の画面で参加できるところまで）。
- 境界: `localhost` で開く → 「スマホから開けない」警告が出る。`VITE_JOIN_ORIGIN` を LAN IP の `https://` に設定 → QR がその origin を指し、警告が消える。
- 正常系: PC ホストで音声有効化 → 4拍カウント・お手本（譜面の音）・伴奏クリックが `RoundPlan` の絶対時刻に予約され、耳で順に聞こえる。カウントは採点対象に入らない。
- 正常系: 開始条件3種（参加者0人・未ready・音声未準備）→ 押せない理由が画面に出て、条件成立で1回だけ開始する。
- 正常系: 開始→お題→入力→結果→次問が同一画面で進み、HP・ラウンド n/20・直近の得点・勝敗が更新される。押下は即時表示、入力音は鳴らない。
- 異常系: 偽提出（空配列の `submitAllPerfect` 等）が本番経路に残っていない → `git grep` で `/admin` 側の参照のみ。偽の得点でHPが減らない。
- 回帰: `soundMap` の `example` 役割を差し替えても、お手本の時刻・採点・`RoundPlan` が変わらない。`pnpm typecheck` / `lint` / `test` / `build` が成功し、`pnpm install --frozen-lockfile` が通る（`uqr` の固定）。

## 変更ファイル
`apps/web/src/screens/HostScreen.svelte`、`apps/web/src/screens/JoinQr.svelte`(新規)、`apps/web/src/App.svelte`（ホスト画面の接続）、`apps/web/src/bootstrap/real-client.ts`、`apps/web/package.json`（`uqr` 固定）、`pnpm-lock.yaml`（更新）、`packages/application/src/ports/audio-output.ts`、`packages/browser-runtime/src/audio/audio-output.ts`、`packages/browser-runtime/src/audio/accompaniment-renderer.ts`、`packages/browser-runtime/src/audio/sound-map.ts`、`packages/browser-runtime/src/audio/*.test.ts`、`docs/design/screens.md`（ホスト節）、`docs/design/verification.md`（1画面・QR・お手本）、`docs/design/architecture.md`（音声アダプター）

## 参照
`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-morse-rhythm-screens-and-join-qr.md`（3.2・3.3・3.4 と 4.2 Client 結線）、`docs/design/screens.md`（T38 の仕様。ホスト画面の正本）、`docs/design/contracts.md` 2・6節（`RoundView`・音声予約）、`docs/task/T17-host-audio-and-accompaniment.md`（伴奏と入力音なし）、`docs/task/T25-scheduling-and-output-timestamp.md`（commit と予約）、`apps/web/src/bootstrap/real-client.ts`（現状の偽提出・音声起点）。

## 完了条件
`/` が 1920×1080・1280×720・1024×576 でスクロールせず1画面に収まり、実装状況・模擬・診断・採点・`/admin` リンクが無い。QR が `${origin}/join/<code>` を指し、`localhost` では警告、`VITE_JOIN_ORIGIN` で上書きできる。PC でカウント・お手本・伴奏が `RoundPlan` の絶対時刻に鳴り、開始から勝敗まで同一画面で進み、押下は即時・入力音なし。偽提出が本番経路から消え、`uqr@0.1.3` が lockfile で固定され、4コマンドが緑。
