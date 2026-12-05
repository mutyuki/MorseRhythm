# タスク一覧

タスクの正はこのディレクトリ。1タスク1ファイル。状態と issue は現在値。

| 番号 | 名前 | 状態 | issue |
|---|---|---|---|
| [T01](T01-workspace-and-tooling.md) | L-00: 新ワークスペースと検証基盤を作る | 完了 | [#1](https://github.com/mutyuki/MorseRhythm/issues/1) |
| [T02](T02-dev-v2-and-debug-ui.md) | L-00: `pnpm dev:v2` と仮UIシェルを作る | 完了 | [#3](https://github.com/mutyuki/MorseRhythm/issues/3) |
| [T03](T03-boundaries-and-contracts.md) | L-01: パッケージ境界・ID型・公開契約型を作る | 完了 | [#4](https://github.com/mutyuki/MorseRhythm/issues/4) |
| [T04](T04-fixture-adapter-and-subscriptions.md) | L-01: fixture アダプターと購読/dispose を仮UIへ接続する | 完了 | [#7](https://github.com/mutyuki/MorseRhythm/issues/7) |
| [T05](T05-battle-config-and-policies.md) | L-02: `BattleConfig` の検証・スナップショット・Policy 境界を作る | 完了 | [#8](https://github.com/mutyuki/MorseRhythm/issues/8) |
| [T06](T06-clock-and-random-ports.md) | L-02: `ClockPort / RandomPort` と偽時計・決定的実行を作る | 完了 | [#11](https://github.com/mutyuki/MorseRhythm/issues/11) |
| [T07](T07-morse-pattern-and-timing.md) | L-03: 和文モールス変換・譜面・時間枠を移植する | 完了 | [#12](https://github.com/mutyuki/MorseRhythm/issues/12) |
| [T08](T08-words-v1-content-and-selection.md) | L-03: `words.v1` 200語のコンテンツ読み込み・導出値検証・seed選択を作る | 完了 | [#15](https://github.com/mutyuki/MorseRhythm/issues/15) |
| [T09](T09-assignment-policies.md) | L-03: 割当Policy（Shared / FixedDifficulty）と参加者別 Assignment を作る | 完了 | [#18](https://github.com/mutyuki/MorseRhythm/issues/18) |
| [T10](T10-scoring-policy.md) | L-04: 現行互換の採点Policyを実装する | 完了 | [#20](https://github.com/mutyuki/MorseRhythm/issues/20) |
| [T11](T11-scoring-debug-ui.md) | L-04: 採点を試せる仮UI（正解・ズレ・抜け・余分）を作る | 完了 | [#22](https://github.com/mutyuki/MorseRhythm/issues/22) |
| [T12](T12-damage-hp-and-outcome.md) | L-05: 有理数のダメージ蓄積・HP・勝敗判定を作る | 完了 | [#23](https://github.com/mutyuki/MorseRhythm/issues/23) |
| [T13](T13-battle-state-machine.md) | L-05: 戦闘の状態遷移とコマンド処理を作る | 完了 | [#30](https://github.com/mutyuki/MorseRhythm/issues/30) |
| [T14](T14-in-memory-transport-and-game-client.md) | L-06: インメモリTransportと実 `GameClient`・開始条件を作る | 完了 | [#33](https://github.com/mutyuki/MorseRhythm/issues/33) |
| [T15](T15-debug-ui-battle-flow.md) | L-06: 仮UIで1戦を完走できるようにする | 完了 | [#35](https://github.com/mutyuki/MorseRhythm/issues/35) |
| [T16](T16-input-adapter.md) | L-07: ブラウザー入力アダプターを作る | 完了 | [#41](https://github.com/mutyuki/MorseRhythm/issues/41) |
| [T17](T17-host-audio-and-accompaniment.md) | L-07: ホスト音声（お手本・伴奏クリック）と実入力を仮UIへ接続する | 完了 | [#45](https://github.com/mutyuki/MorseRhythm/issues/45) |
| [T18](T18-protocol-validation.md) | L-08: 通信メッセージと実行時検証を作る | 完了 | [#36](https://github.com/mutyuki/MorseRhythm/issues/36) |
| [T19](T19-ws-room-server.md) | L-08: 部屋サーバー・認証・サーバー採点を実装する | 完了 | [#42](https://github.com/mutyuki/MorseRhythm/issues/42) |
| [T20](T20-websocket-transport.md) | L-08: WebSocket Transport と仮UIの接続表示を作る | 完了 | [#46](https://github.com/mutyuki/MorseRhythm/issues/46) |
| [T21](T21-command-queue-and-disconnect.md) | L-09: 単一処理列と切断（参加者・ホスト）の順序を実装する | 完了 | [#47](https://github.com/mutyuki/MorseRhythm/issues/47) |
| [T22](T22-attempt-ack-and-resend.md) | L-09: 提出ACK・再送・重複排除・遅着拒否を実装する | 完了 | [#51](https://github.com/mutyuki/MorseRhythm/issues/51) |
| [T23](T23-host-and-all-disconnect.md) | L-09: 全員切断・ホスト切断の終了と復帰・新規途中参加を実装する | 完了 | [#53](https://github.com/mutyuki/MorseRhythm/issues/53) |
| [T24](T24-clock-sync.md) | L-10: 時計同期（ClockProbe / ClockModel）と遅延注入を作る | 完了 | [#54](https://github.com/mutyuki/MorseRhythm/issues/54) |
| [T25](T25-scheduling-and-output-timestamp.md) | L-10: 将来時刻予約・commit・音声出力時刻対応を実装する | 完了 | [#57](https://github.com/mutyuki/MorseRhythm/issues/57) |
| [T26](T26-latency-diagnostics.md) | L-10: 同期・遅延の診断UIと「受信時刻で採点しない」検証を作る | 完了 | [#59](https://github.com/mutyuki/MorseRhythm/issues/59) |
| [T27](T27-https-wss-and-load-test.md) | L-11: HTTPS/WSS 検証構成と10人負荷試験を準備する | 完了 | [#61](https://github.com/mutyuki/MorseRhythm/issues/61) |
| [T28](T28-mobile-play.md) | L-11: 公開経路と携帯回線で実機試遊する（ユーザー承認が必要） | 未着手 | — |
| [T29](T29-view-swap-and-contract-freeze.md) | L-12: 表示差し替え試験と公開契約の固定を行う | 未着手 | — |
| [T30](T30-completion-gate.md) | L-12: ロジック層の完了ゲートを判定し手順書を整える | 未着手 | — |
| [T31](T31-ci-workflow.md) | CI を GitHub Actions で整備する（補足タスク・L-xx外） | 完了 | [#25](https://github.com/mutyuki/MorseRhythm/issues/25) |
| [T32](T32-taskfile.md) | Taskfile を既存 pnpm スクリプトの薄い入口として追加する（補足タスク・L-xx外） | 完了 | [#27](https://github.com/mutyuki/MorseRhythm/issues/27) |
| [T33](T33-http-entry-hono.md) | HTTP 入口（Hono）と WS アップグレード基盤を作る（補足タスク・L-08前） | 完了 | [#37](https://github.com/mutyuki/MorseRhythm/issues/37) |
| [T34](T34-ws-action-results-and-room-code.md) | /ws の操作応答と部屋コードを一本化する | 完了 | [#63](https://github.com/mutyuki/MorseRhythm/issues/63) |
| [T35](T35-round-timing-and-tick-wiring.md) | ラウンドの時刻・締切・フェーズ進行と server-runtime の接続を行う | 完了 | [#65](https://github.com/mutyuki/MorseRhythm/issues/65) |
| [T36](T36-real-client-and-ui-mode.md) | 実通信の GameClient を作り仮UIのモード切替と実入力を接続する | 完了 | [#67](https://github.com/mutyuki/MorseRhythm/issues/67) |
| [T37](T37-clock-audio-and-local-play.md) | 時計同期・ホスト音声予約・実測診断を接続しローカル HTTPS で1戦を確認する | 完了 | [#69](https://github.com/mutyuki/MorseRhythm/issues/69) |
| [T38](T38-route-split-and-spa-fallback.md) | 画面を / ・/join/:roomCode ・/admin に分割し SPA フォールバックを実装する | 完了 | [#71](https://github.com/mutyuki/MorseRhythm/issues/71) |
| [T39](T39-display-name-and-join-flow.md) | 参加者名（displayName）の契約・プロトコル・参加フローを作る | 完了 | [#72](https://github.com/mutyuki/MorseRhythm/issues/72) |
| [T40](T40-production-host-screen-and-qr.md) | 本番ホスト画面（16:9・1画面）と QR 参加・遊べる配線を作る | 完了 | [#75](https://github.com/mutyuki/MorseRhythm/issues/75) |
| [T41](T41-mobile-join-screen-and-local-play.md) | スマホ参加画面（名前だけで即参加）を作り本番相当の1戦を確認する | 完了 | [#77](https://github.com/mutyuki/MorseRhythm/issues/77) |
| [T42](T42-max-players-8.md) | 最大プレイ人数を 8 人へ変更し、既定値・検証・表示・負荷試験・文書を追随させる | 完了 | [#80](https://github.com/mutyuki/MorseRhythm/pull/80) |
| [T43](T43-ui-contract-and-server-base.md) | UI 用の公開契約・サーバー基盤（availability/総スコア/判定イベント/固定コード/再戦）と入力時刻基準を作る | 完了 | [#81](https://github.com/mutyuki/MorseRhythm/issues/81) |
| [T44](T44-ui-design-system.md) | UI 共通基盤（色トークン・図形3層・符号スケール・判定フィードバック・席グリッド）を作る | 完了 | [#82](https://github.com/mutyuki/MorseRhythm/issues/82) |
| [T45](T45-host-screen-h1-h6.md) | 本番ホスト画面 H1〜H6（受付・敵の登場・お手本・カラオケ・攻撃・リザルト）を実装する | 完了 | [#85](https://github.com/mutyuki/MorseRhythm/issues/85) |
| [T46](T46-phone-screen-p1-p3.md) | スマホ参加画面 P1〜P3（名前と図形で登録・待機・押す面）を実装する | 完了 | [#86](https://github.com/mutyuki/MorseRhythm/issues/86) |
| [T47](T47-integration-rematch-and-e2e.md) | 本番画面を実通信へ統合し、再戦・実ブラウザーE2E・試遊記録を仕上げる | 完了 | [#89](https://github.com/mutyuki/MorseRhythm/issues/89) |
