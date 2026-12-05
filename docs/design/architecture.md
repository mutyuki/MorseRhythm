# アーキテクチャ

## 1 構成

携帯回線から接続するため、ホストPCのローカルIPを参加URLにしない。ホストのブラウザーと参加者のブラウザーが、インターネット上の同じ部屋サーバーへ接続する。

```mermaid
flowchart LR
  H[ホストPC 仮UIまたは正式UI] --> HC[ホスト用クライアント]
  P[スマホ 仮UIまたは正式UI] --> PC[参加者用クライアント]
  HC <-->|HTTPS WSS| S[部屋サーバー]
  PC <-->|HTTPS WSS| S
  S --> A[進行と集計 アプリケーション]
  A --> D[変換 採点 HP 勝敗 ドメイン]
  HC --> AU[音声アダプター]
  AU --> SP[PCの共有スピーカー]
```

同一ホストのHTTPS配信とWSS接続を基本構成とし、公開サービス・ドメイン・契約先はまだ選定しない。サーバーが必要という設計と、公開実行の承認を区別する。

## 2 技術構成

| 領域 | 設計上の選択 | 理由 |
|---|---|---|
| ルール・進行・契約 | TypeScript | 既存の知識を使え、ブラウザーとサーバーでルール型を共有できる |
| 仮UI・将来の画面シェル | Svelte + Vite | 現行スタックを利用しつつ、ゲーム処理を外へ出す |
| サーバー | Node.js + Hono（HTTP） + `ws`（WebSocket） | HTTP入口・静的配信・将来のHTTP APIを1つのアプリへ集約し、WSは`ws`の生APIを使う |
| ブラウザー通信 | 標準WebSocket | UIから直接扱わずアダプター経由にする |
| 音声 | Web Audio API | お手本と伴奏を音声時計へ予約する |
| 正式な戦闘描画 | UI工程で選定 | ロジックをPixiJS・Phaser・DOM・SVGへ依存させない |
| 自動検証 | Vitest、GitHub Actions（PR と main push）、必要なブラウザー統合テスト | 純粋関数、偽時計、通信、実ブラウザーを分けて確認する |

パッケージの具体的な版と実行環境はL-00で適合性を確認して固定する。この設計書の作成では依存を追加していない。サーバーはまず単一プロセスのメモリ内状態を扱う。アカウント、永続ランキング、DB、複数サーバー間同期は今回の要求に含めない。

## 3 責務と依存方向

| 層 | 持つ責務 | 持たないもの |
|---|---|---|
| Domain | モールス、譜面、採点、ダメージ、HP、勝敗、ルール設定の検証 | DOM、Svelte、WebSocket、AudioContext、タイマー、色・座標 |
| Application | 部屋と戦闘の状態遷移、割当、提出受付、切断除外、確定処理、表示用状態の投影 | HTML、描画、直接のネットワーク接続、直接の音声再生 |
| Protocol | 通信メッセージ、版、実行時検証、転送用データ型 | 採点の別実装、画面構成 |
| Runtime adapters | ブラウザー入力、時計同期、音声、WebSocket、HTTP入口、サーバーの接続管理 | 独自のHP計算、UIごとの判定幅 |
| Presentation | レイアウト、配色、画像、動き、文言、状態表示、操作の転送 | ルール変更、勝敗確定、提出捏造、採点の正本 |

```text
domain ← application
domain ← protocol
application + protocol ← browser-runtime / server-runtime
applicationの公開契約 ← 仮UI / 正式UI
browser-runtimeの生成関数 ← webアプリの起動処理
```

UIは`GameClient`の公開型と操作だけを使う。起動処理が実アダプターを組み立て、UIへ注入する。UIコンポーネントから`domain`の採点関数やWebSocketへ直接アクセスしない。依存方向はlintまたは境界検査で機械的に確認する。

アプリケーションの状態遷移は、入力コマンド・状態・現在時刻から次状態と効果を返す形にする。効果の実行はruntimeが担当する。汎用DIフレームワークや任意イベントバスは導入せず、用途の明確なインターフェースを使う。

## 4 配置

実装時に作る構成。現時点でこれらの実装ディレクトリは存在するという意味ではない。

```text
.github/
  workflows/             PRとmain pushの検証（型・lint・テスト・ビルド・参照テスト）
Taskfile.yml             補足タスクの薄いラッパー（正はpnpmスクリプト）
.node-version            CIが使うNodeの実測版
apps/
  web/
    src/routes.ts        自前の最小ルータ（/・/join/:roomCode・/admin）
    src/screens/         本番画面（ホスト・参加の器）
    src/admin/           /admin に退避した旧仮UI
    src/bootstrap/       アダプターの生成と注入
    src/debug-ui/        /admin専用のパネル群
    src/presentation/    正式UI工程で使用。今は作り込まない
  server/
    src/http/            Honoアプリ・静的配信・/healthz
    src/ws/              アップグレードと接続
    src/main.ts          起動とgraceful shutdown
packages/
  domain/
    src/morse/           符号・読み・譜面
    src/scoring/         対応付けと個人得点
    src/battle/          HP・人数平均・勝敗
    src/policies/        ルール差し替え境界
  application/
    src/room/            状態遷移とコマンド処理
    src/client/          GameClient、読み取りモデル、操作API
    src/ports/           時計・転送・音声等の抽象
  protocol/
    src/                 転送型と実行時検証
  browser-runtime/
    src/input/           押下・解放の記録
    src/clock/           時計推定
    src/audio/           予約再生と停止
    src/transport/       WebSocket接続
  server-runtime/
    src/                 接続、認可、期限、効果実行（Hono非依存）
  content/
    src/                 問題・攻撃定義・戦闘設定
tests/
  fixtures/              明示的なテストデータ
  scenarios/             協力戦と通信障害のシナリオ
docs/design/             この設計書
```

pnpm workspaceとして構成し、旧`src/`はプロトタイプとして保持する。新旧は実行入口を分ける。新実装から旧`src/`へ直接importしない。必要な純粋処理は仕様を照合して移植し、新構成だけでテスト・起動できるようにする。

出題語彙は[content/words.v1.json](content/words.v1.json)を正本とし、L-03で`content/`パッケージへ写してビルドに含める。語の追加は版を上げて行う。

GitHubの引き継ぎ資料には旧アプリ全体を収録せず、必要な純粋ロジックのスナップショットを`references/prototype/`へ収録する。本文中の旧`src/lib/`は原版の所在を示す。参照コードの対応は[再利用ガイド](../../references/prototype/README.md)を参照する。新規クローンではまずL-00でworkspaceを作る。

## 5 UIを手で変更できる条件

1. UIが受け取るのは数値、ID、フェーズ、割当、結果、接続状態などの読み取りモデル。
2. UI操作は名前付きAPIで渡し、画面上の座標やCSSクラスをゲームコマンドにしない。
3. 色・フォント・余白はUI側のトークン、画像や敵の形はUI側のアセット対応表へ置く。
4. 敵IDや攻撃IDをアセットへ対応させる。ドメインに画像URL、SVGパス、Pixiオブジェクトを入れない。
5. 音符・拍・フェーズの時刻を渡し、UI側でパルスや動きを描く。毎フレームの位置をサーバーから配信しない。
6. アニメーションが省略・遅延・中断されても、HPや次の問題が変わらない。
7. 仮UIを取り外してもロジックが動く。仮UI専用のゲーム分岐をドメインへ入れない。

例: HPバーを円形に変更するなら、`boss.hp / boss.maxHp`を使ってUIだけを書き換える。攻撃をレーザーから衝撃波へ変更するなら、同じ`RoundResolved`を受ける表示だけを差し替える。ダメージ式の変更はUIの担当ではない。

## 6 差し替え境界

| 境界 | 最初の実装 | 将来追加できるもの |
|---|---|---|
| `AssignmentPolicy` | 同じお題を全員へ割当 | 参加者別・グループ別の割当 |
| `DifficultyPolicy` | 常に簡単 | 段階的な難化。仕様確認後に追加 |
| `ScoringPolicy` | 現行互換、50/100ms | 判定幅・重み・整列方式の変更 |
| `DamagePolicy` | 有効参加者の平均 | 別方式を追加する場合もUIから独立 |
| `InputFeedbackPort` | ローカルの押下状態のみ | ホストへ入力を転送して発音する機能 |
| `AudioOutputPort` | ホストのお手本と伴奏（既定は合成クリック） | 音色・音源ファイル・BGM・全員分の発音 |
| `AccompanimentRenderer / soundMap` | 役割ID（`accent / weak / countIn`）を合成クリックへ対応 | サンプル音源・外部音源・曲同期へ差し替え |
| `TransportPort` | インメモリ / WebSocket | テスト用の遅延・切断注入 |
| `ClockPort` | 偽時計 / 実単調時計 | 時刻推定方法の改善 |

将来拡張は型と責務の境界を用意することで支える。別お題の攻撃や全員分のホスト発音を今作るという意味ではない。ホスト発音は通信遅延を伴い、採点補正だけで解消できない点を保持する。

## 7 既存版の扱い

- 符号表・読みの正規化・系列整列の採点・既存テストは照合資料として使う。
- 5問固定、ソロ専用の状態、音ゲーのノーツ画面、音作り画面を新構成の前提にしない。
- 旧実装を一度に整理・削除する作業はロジック実装の前提にしない。
- ルールとUIの混在を移植せず、純粋関数とアダプターに分けて作り直す。

本人の確定仕様として`words.v1`の200語（初級120・中級80、演奏枠32/48単位）、4拍カウント、最小32単位・16単位切上げの演奏枠を使う。出題は戦闘開始時に固定したseedで重複なく選ぶ。コンテンツ・TimingPolicyから変更可能にし、UIに編集機能を持たせない。

音作り機能と旧音ゲー機能は新構成の対象外。SynthStudio、音色編集、EQ・エフェクト編集、マイ音色・音色JSON入出力、SongMode、選曲・ノーツ演奏・その専用採点は移植しない。AudioOutputPortには協力戦に必要なお手本・伴奏の再生責務を持たせ、音作り用APIを公開しない。将来の全員分のホスト発音に向けた境界は維持する。

## 8 技術資料

確認日: 2026-12-05。

- [ws公式](https://github.com/websockets/ws): Node.jsのWebSocket実装。ブラウザーは標準WebSocketを使う。
- [W3C Web Audio](https://www.w3.org/TR/webaudio/): 音声予約と出力時刻を扱うAPI。実機で使える機能は別途検証する。
- [Hono](https://hono.dev/): 軽量なHTTPフレームワーク。`apps/server`のHTTP入口だけに使う。
- [@hono/node-server](https://github.com/honojs/node-server): Node.js向けHonoアダプター。`serve`の`websocket`連携で`ws`の`noServer`を使う。
- [W3C High Resolution Time](https://www.w3.org/TR/hr-time/): 単調時計の性質。異なる端末の時刻を直接比較しない。
- [PixiJS公式](https://pixijs.com/8.x/guides/getting-started/intro): 正式UI工程で描画手段を選ぶ際の再確認先。導入は未決定。

- ラウンドのフェーズ進行は `apps/server` の tick adapter（200ms 間隔）が `RoomEngine.advance(now)` を呼び、engine は `now` 注入だけで時刻を扱う。engine 内で実時計は読まない。

- 音声アダプターは伴奏クリックに加えてお手本譜面（`scheduleExample`）を同じ音声時計へ予約する。音色・波形は`soundMap.example`が決め、論理層へ入れない。
