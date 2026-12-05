# タスク一覧

タスクの正はこのディレクトリ。1タスク1ファイル。状態と issue は移行時点の値。

| 番号 | 名前 | 状態 | issue |
|---|---|---|---|
| [T1](T1-workspace-and-tooling.md) | L-00: 新ワークスペースと検証基盤を作る | 完了 | [#1](https://github.com/mutyuki/MorseRhythm/issues/1) |
| [T2](T2-dev-v2-and-debug-ui.md) | L-00: `pnpm dev:v2` と仮UIシェルを作る | 完了 | [#3](https://github.com/mutyuki/MorseRhythm/issues/3) |
| [T3](T3-boundaries-and-contracts.md) | L-01: パッケージ境界・ID型・公開契約型を作る | 完了 | [#4](https://github.com/mutyuki/MorseRhythm/issues/4) |
| [T4](T4-fixture-adapter-and-subscriptions.md) | L-01: fixture アダプターと購読/dispose を仮UIへ接続する | 完了 | [#7](https://github.com/mutyuki/MorseRhythm/issues/7) |
| [T5](T5-battle-config-and-policies.md) | L-02: `BattleConfig` の検証・スナップショット・Policy 境界を作る | 完了 | [#8](https://github.com/mutyuki/MorseRhythm/issues/8) |
| [T6](T6-clock-and-random-ports.md) | L-02: `ClockPort / RandomPort` と偽時計・決定的実行を作る | 完了 | [#11](https://github.com/mutyuki/MorseRhythm/issues/11) |
| [T7](T7-morse-pattern-and-timing.md) | L-03: 和文モールス変換・譜面・時間枠を移植する | 完了 | [#12](https://github.com/mutyuki/MorseRhythm/issues/12) |
| [T8](T8-words-v1-content-and-selection.md) | L-03: `words.v1` 200語のコンテンツ読み込み・導出値検証・seed選択を作る | 完了 | [#15](https://github.com/mutyuki/MorseRhythm/issues/15) |
| [T9](T9-assignment-policies.md) | L-03: 割当Policy（Shared / FixedDifficulty）と参加者別 Assignment を作る | 未着手 | [#18](https://github.com/mutyuki/MorseRhythm/issues/18) |
| [T10](T10-scoring-policy.md) | L-04: 現行互換の採点Policyを実装する | 未着手 | — |
| [T11](T11-scoring-debug-ui.md) | L-04: 採点を試せる仮UI（正解・ズレ・抜け・余分）を作る | 未着手 | — |
| [T12](T12-damage-hp-and-outcome.md) | L-05: 有理数のダメージ蓄積・HP・勝敗判定を作る | 未着手 | — |
| [T13](T13-battle-state-machine.md) | L-05: 戦闘の状態遷移とコマンド処理を作る | 未着手 | — |
| [T14](T14-in-memory-transport-and-game-client.md) | L-06: インメモリTransportと実 `GameClient`・開始条件を作る | 未着手 | — |
| [T15](T15-debug-ui-battle-flow.md) | L-06: 仮UIで1戦を完走できるようにする | 未着手 | — |
| [T16](T16-input-adapter.md) | L-07: ブラウザー入力アダプターを作る | 未着手 | — |
| [T17](T17-host-audio-and-accompaniment.md) | L-07: ホスト音声（お手本・伴奏クリック）と実入力を仮UIへ接続する | 未着手 | — |
| [T18](T18-protocol-validation.md) | L-08: 通信メッセージと実行時検証を作る | 未着手 | — |
| [T19](T19-ws-room-server.md) | L-08: 部屋サーバー・認証・サーバー採点を実装する | 未着手 | — |
| [T20](T20-websocket-transport.md) | L-08: WebSocket Transport と仮UIの接続表示を作る | 未着手 | — |
| [T21](T21-command-queue-and-disconnect.md) | L-09: 単一処理列と切断（参加者・ホスト）の順序を実装する | 未着手 | — |
| [T22](T22-attempt-ack-and-resend.md) | L-09: 提出ACK・再送・重複排除・遅着拒否を実装する | 未着手 | — |
| [T23](T23-host-and-all-disconnect.md) | L-09: 全員切断・ホスト切断の終了と復帰・新規途中参加を実装する | 未着手 | — |
| [T24](T24-clock-sync.md) | L-10: 時計同期（ClockProbe / ClockModel）と遅延注入を作る | 未着手 | — |
| [T25](T25-scheduling-and-output-timestamp.md) | L-10: 将来時刻予約・commit・音声出力時刻対応を実装する | 未着手 | — |
| [T26](T26-latency-diagnostics.md) | L-10: 同期・遅延の診断UIと「受信時刻で採点しない」検証を作る | 未着手 | — |
| [T27](T27-https-wss-and-load-test.md) | L-11: HTTPS/WSS 検証構成と10人負荷試験を準備する | 未着手 | — |
| [T28](T28-mobile-play.md) | L-11: 公開経路と携帯回線で実機試遊する（ユーザー承認が必要） | 未着手 | — |
| [T29](T29-view-swap-and-contract-freeze.md) | L-12: 表示差し替え試験と公開契約の固定を行う | 未着手 | — |
| [T30](T30-completion-gate.md) | L-12: ロジック層の完了ゲートを判定し手順書を整える | 未着手 | — |
