---
id: T43
title: "UI 用の公開契約・サーバー基盤（availability/総スコア/判定イベント/固定コード/再戦）と入力時刻基準を作る"
status: 完了
depends_on: none
issue: "#81 https://github.com/mutyuki/MorseRhythm/issues/81"
assignee: "Issue Developer"
---

## 内容
`docs/design/ui.md` 13節の「契約・実装に必要な追加」を、画面実装の前提として先に作る。`packages/application/src/client/contracts.ts` に次を追加する: `GameView.availability`（参加・開始・音声有効化・押下/提出・結果確認・退出の可否と理由コード。画面側はフェーズ・人数・役割から再判定せず、文言だけを持つ）、`GameView.outcome`（`won / lost / ended`）、`PlayerView.avatarShape`（`square / triangle / circle`）、`PlayerView.totalScore`（対象ラウンドの100点満点得点の合計。途中参加・復帰・除外は加算しない）、`PlayerScoreView` の判定回数（perfect / close / miss / extra）、`NoteJudged` イベント（`eventId / battleId / roundId / epoch / revision / occurredAt` と `playerId / verdict / inputSequence / serverMonoMs`）。`packages/protocol` は `JoinRoomMessage.avatarShape` を必須にし、`INVALID_AVATAR` を追加、`NoteJudged` をサーバー→クライアントのメッセージとして型・実行時検証・サイズ上限に加える。`packages/application/src/room/room-engine.ts` は `availability` と `totalScore` を snapshot ごとに計算し、`round_resolved` に判定回数を含め、`note_judged` は**提出された入力列が前回より増えたときだけ**1件配信する（同内容の再送では出さない）。`apps/server` は起動設定 `ROOM_CODE`（`A-Z0-9`・1〜12文字）で部屋コードを固定し、未設定の開発時だけランダムにする。`/join/:code` が現在の部屋と一致しないときは `ROOM_NOT_FOUND` を返して部屋を作らない。終了済み（`ended`）からの `startBattle` は同じ部屋の新しい battle（新しい battleId・seed・HP・得点）を作り、接続中の参加者を自動 ready にし、席・図形・名前を保つ。`submit_attempt` は `perform` 以外で拒否し（`INVALID_PHASE`）、提出を理由にフェーズを進めない。入力は演奏枠内として検証し、`startMs`/`durationMs` の負値・枠外・過大件数を拒否する。クライアント結線の基盤もここで作る: `ClockModel` で `inputWindow.startsAtServerMonoMs` を端末単調時刻へ変換した `inputStartClientMs` を入力基準にし（**最初の押下を0msにしない**）、モデルが無いときだけ `perform` へ変わった端末時刻を仮基準として診断に「簡易同期」と残す。`isAccepted` が false の押下は記録せず、`pointercancel / blur / visibilitychange` は保持をキャンセルして音列を作らない。解放のたびに累積の音列を `submitAttempt` へ渡し、`W1`（`inputWindow.endsAtServerMonoMs`）で未解放を解放して1回提出する（端末側で二重の時計補正を足さない）。`docs/design/contracts.md` は既に更新済みのため仕様変更をせず、実装が契約と一致することをテストで固定する。

依存: none。UI 実装（T45/T46）は本タスクの型と snapshot を前提にするが、T44 の見た目の部品は契約と独立に並行できる。

## テスト項目
- 正常系: 各フェーズ・role・接続状態の組み合わせで `availability` を取得 → 表どおりの可否と理由コードになり、可能な操作だけが `true`。UI が独自判定していないことを型テストで示す。
- 正常系: `totalScore` が対象ラウンドの100点満点得点の合計になり、満点10問で1000。途中参加・復帰・除外のラウンドは加算されず、再接続・再読み込みで同じ値になる。
- 正常系: 新しい入力が増えた提出 → `note_judged` が増えた分だけ1件ずつ配信され、`verdict` がサーバー採点と一致し、`eventId` が一意。
- 境界: 同じ内容の再送 → `note_judged` が0件で、HP・得点・`attempt_ack` が変わらない。旧 epoch の入力は破棄される。
- 異常系: `avatarShape` 欠損・未知値 → `INVALID_AVATAR` で参加拒否、部屋の人数と席が変わらない。`avatarShape` は再接続後も同じ値。
- 正常系: `ROOM_CODE=MORSE` で起動 → `/join/MORSE` で参加でき、`/join/WRONG` は `ROOM_NOT_FOUND` で部屋を作らない。未設定の開発時はランダムなコードが `/admin` に表示される。
- 正常系: `ended` 後に `startBattle` → 新しい battleId・HP 1000・得点0で始まり、接続中の参加者が自動 ready、席・図形・名前が残る。部屋コードは変わらない。
- 異常系: `perform` 外の `submit_attempt` → `INVALID_PHASE` で拒否され、フェーズが `perform` に変わらない。負の `startMs`・枠外・件数過大 → 拒否され、得点に反映されない。
- 境界: 時計モデルあり／なしで押下 → ありは `inputStartClientMs` 基準、なしは仮基準で診断に「簡易同期」が残り、どちらも最初の押下が0msにならない。`W1` を超えた解放は `W1` で切られる。
- 回帰: 全員の提出が揃っても演奏枠の終了までは確定しない。`pnpm typecheck` / `lint` / `test` / `build` が成功し、契約スナップショットの変更が意図どおり検出される。

## 変更ファイル
`packages/application/src/client/contracts.ts`、`packages/application/src/client/game-client.ts`、`packages/application/src/client/*.test.ts`、`packages/application/src/room/room-engine.ts`、`packages/application/src/room/*.test.ts`、`packages/protocol/src/messages.ts`、`packages/protocol/src/validate.ts`、`packages/protocol/src/errors.ts`、`packages/protocol/src/*.test.ts`、`packages/browser-runtime/src/transport/websocket-transport.ts`、`packages/browser-runtime/src/input/input-adapter.ts`、`apps/server/src/ws/room-route.ts`、`apps/server/src/ws/room-registry.ts`、`apps/server/src/ws/*.test.ts`、`apps/web/src/bootstrap/real-client.ts`、`tests/scenarios/e2e-battle.test.ts`、`tests/types/contracts.test-d.ts`

## 参照
`docs/design/ui.md` 10・11・12・13節（入力時刻・受付・操作可否・リザルト・契約追加の正本）と [09-clear.png](ui/09-clear.png)、`docs/design/contracts.md` 1〜4節・7節（`availability`・`avatarShape`・`NoteJudged`・`totalScore`・入力規則）、`docs/design/game-rules.md` 10節（参加・席位・再戦。Q-07 を含む）、`docs/design/verification.md` 2節（判定表示・操作可否・リザルト・参加UI）と 5節ゲート、`docs/handoff.md` 次の作業 2〜5、`docs/task/T39-display-name-and-join-flow.md`（名前の検証。図形は同じ流儀）、`docs/task/T25-scheduling-and-output-timestamp.md`（時刻表の基準）。

## 完了条件
`availability`・`outcome`・`totalScore`・`avatarShape`・判定回数・`NoteJudged` が契約とサーバーに実装され、判定イベントは入力が増えたときだけ1件出て再送で重複しない。`ROOM_CODE` 固定と `ROOM_NOT_FOUND`、`ended` からの再戦（新battle・自動ready・席維持）、`perform` 外提出の拒否、入力枠の検証が動く。入力基準が `inputStartClientMs`（時計モデル→枠先頭）になり、最初の押下を0msにせず、モデルなしは「簡易同期」として診断に残る。4コマンドが緑。
