---
id: T37
title: "時計同期・ホスト音声予約・実測診断を接続しローカル HTTPS で1戦を確認する"
status: 完了
depends_on: T36
issue: "#69 https://github.com/mutyuki/MorseRhythm/issues/69"
assignee: "Issue Developer"
---

## 内容
実通信経路で時計同期・ホスト音声・実測診断を動かし、同一 LAN のローカル HTTPS で PC とスマホの1戦を記録する。クライアントは接続時と各ラウンド前に `clock_probe` を数回送り、`ClockModel` を保持してクライアント→サーバーの変換式をラウンド中に固定する（再同期は問題間のみ）。`inputWindow.startsAtServerMonoMs` を変換して入力基準にし、提出の `occurredAtClientMonoMs` は端末単調時刻、`startMs` は入力窓開始からの相対 ms として送る。ホストは `round_scheduled` の `RoundPlan` で `createScheduleCommit` → `AccompanimentRenderer` / `createAudioOutput` にお手本・伴奏（4/4 の `accent / weak / countIn`）を絶対音声時刻で予約し、停止・取消し・`dispose` で残響ごと破棄する。`soundMap` の差し替えで拍時刻・強弱・採点・UI 契約が変わらないことをテスト用レンダラーで確認する。`apps/web/src/debug-ui/DiagnosticsPanel.svelte` と `latency-diagnostics.ts` は、実測の `rttMs`・`clockOffsetMs`・`syncQuality`・`submitDeadlineServerMonoMs` を `GameView.diagnostics` から表示する（`DelayControls` はテスト用として残し、実測と混ざらない表示にする）。サーバーは保存済み `ClockModel` で押下時刻を変換して採点し、受信時刻では採点しない。`docs/verification/local-play-YYYYMMDD.md` に、`docs/runbook/local-https.md`（T27）の手順で同一 LAN の `https://` に PC ホストとスマホ参加者を接続し、PC でお手本・伴奏が鳴り、スマホで入力してボス撃破または20問終了まで完走した記録を残す（切断・復帰・ホスト切断を各1回確認、公開経路・携帯回線は未検証と明記）。`implementation-status.ts` の L-09〜L-11 を実施範囲に合わせて更新する。公開先の選定・契約・携帯回線試遊は T28 のまま切り離す。

依存: T36。実通信の `GameClient` と仮UIが繋がっていないと、同期・音声・診断を実経路で確認できない。

## テスト項目
- 正常系: 端末の時計を±2秒ずらしても、同じ演奏の得点が変わらない（発生時刻基準。`clock_probe` の標本が使われている）。
- 正常系: 片道200msの人工遅延を注入して正解時刻の入力を送る → 得点100のまま。受信時刻基準の参考値だけが大きくずれて表示される。
- 正常系: `round_scheduled` を受けて予約 → お手本・伴奏・カウントが同じ音声時刻に並び、`countIn` は採点対象に入らない。停止・取消し・`dispose` 後にノードと残響が0件。
- 正常系: `soundMap` を別音源へ差し替えて同じ問題を遊ぶ → 拍の時刻・強弱・得点が差し替え前と一致し、`RoundPlan` の値も変わらない。
- 正常系: 診断面に実測 `rttMs`・`clockOffsetMs`・`syncQuality`・`submitDeadlineServerMonoMs` が出て、注入した遅延と整合する。`DelayControls` の値はテスト用と分かれて表示される。
- 正常系（ローカル HTTPS）: 同一 LAN で `https://` を開いた PC ホストとスマホ参加者が同じ部屋コードで1戦を完走する。PC でお手本・伴奏が鳴り、スマホの押下が即時表示され、撃破または20問終了まで進む。
- 正常系（ローカル HTTPS）: 演奏中に参加者を切断 → 分母から除外して続行し、復帰は次問から。全員切断で1回だけ終了。ホスト切断で `host_disconnected` が表示され、未確定ラウンドのHPは加算されず、再接続で再開しない。
- 境界: 音声の有効化前・予約失敗 → `AUDIO_UNAVAILABLE` として開始拒否または当該 epoch 無効化になり、採点・HPを書き換えない。
- 異常系: 計測記録に未検証の範囲（公開経路・携帯回線・未使用機種）が明記され、検証済みと書かれていない。
- 回帰: `pnpm typecheck` / `lint` / `test` / `build` が成功し、`docs/design/verification.md` の E2E 項目を満たす。実機で「入力音が鳴らない」ことを確認。

## 変更ファイル
`apps/web/src/bootstrap/real-client.ts`（時計・音声の配線）、`apps/web/src/debug-ui/DiagnosticsPanel.svelte`、`apps/web/src/debug-ui/latency-diagnostics.ts`、`apps/web/src/debug-ui/implementation-status.ts`、`packages/browser-runtime/src/clock/clock-probe.ts`（送信ループの口）、`packages/browser-runtime/src/transport/websocket-transport.ts`（`clock_reply`・`round_scheduled` の解釈）、`packages/browser-runtime/src/audio/schedule-commit.ts`（配線）、`packages/application/src/client/contracts.ts`（診断の実測値）、`apps/server/src/ws/room-route.ts`（`ClockModel` 変換）、`tests/scenarios/clock-audio-e2e.test.ts`(新規)、`docs/verification/local-play-YYYYMMDD.md`(新規)、`README.md`（ローカル試遊の手順）、`docs/design/verification.md`（E2E の証拠）

## 参照
`docs/design/contracts.md` 6節（往復標本・変換式の固定・予約・出力時刻）、`docs/design/game-rules.md` 4・9節（判定と伴奏）、`docs/design/verification.md` 3・4節（実機と時間の評価・E2E 項目）、`docs/task/T24-clock-sync.md`・`T25-scheduling-and-output-timestamp.md`・`T26-latency-diagnostics.md`（接続する部品）、`docs/runbook/local-https.md`（T27 の HTTPS 手順）、`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-morse-rhythm-real-ws-ui-wiring.md`（B3〜B5/B8、E2E 10項目）。

## 完了条件
端末時計を±2秒ずらしても得点が変わらず、片道200ms遅延でも発生時刻基準で採点される。`round_scheduled` からお手本・伴奏・カウントが予約され、停止・取消しで残響が残らず、`soundMap` 差し替えで拍時刻・得点が不変。診断が実測 RTT・offset・同期品質・提出期限を表示する。`docs/verification/local-play-YYYYMMDD.md` に、同一 LAN のローカル HTTPS で PC ホスト＋スマホ参加者の1戦（撃破または20問終了）、切断・復帰・ホスト切断の各1回、未検証範囲（公開経路・携帯回線）が記録されている。4コマンドが緑。
