# 画面構成とルート

## ルート

| パス | 画面 | 内容 |
|---|---|---|
| `/` | 本番ホスト | 16:9固定ステージ（1280×720基準、`overflow:hidden`）に部屋コード・参加URL・QR・参加者・人数・音声有効化・開始理由・お題・敵HP・ラウンド・直近得点・勝敗を置く。診断・採点・模擬・実装状況・`/admin`リンクを置かない。 |
| `/join/:roomCode` | 本番参加 | 部屋コードをURLから読む最小の器。参加フローはT39/T41。 |
| `/admin` | 管理・開発 | 旧仮UI（模擬モード、ホスト/参加者/診断/採点/テストドライバ、RealRoomPanel）。`/` へ戻るリンクのみ可。 |
| その他 | 404 | 製品名とホームへのリンク。 |

ルータは依存を足さない `apps/web/src/routes.ts`。`popstate` を購読し、遷移は `<a href>` と `history.pushState` のみ。

## 1画面制約

- 16:9を基準にし、スクロールを前提にしない。
- 計測は実ブラウザーのviewport（1280×720相当）で行い、横スクロールが出ないこと。
- 本番画面（`screens/`）は `debug-ui/` をimportしない。`debug-ui/` は `/admin` 専用。

## QR参加フロー

- ホストは表示用の部屋コード（`roomCode`）をQR/URL `…/join/<roomCode>` として提示する。
- 参加者はQRから `/join/:roomCode` を開き、T39以降で名前を入力して参加する。

## 名前規則

- 表示名はT39の `displayName` 契約に従う。`roomCode` と内部 `roomId` は別値。
- 空・制御文字・過長はサーバーで拒否する（T39）。

## `/` に置かないもの

診断、採点テスト、模擬モード、実装状況表、テストドライバ、`/admin` へのリンク。

## SPAフォールバック

サーバー静的配信の規則:

1. `/healthz`・`/tickets`・`/ws` は対象外（既存ルートが優先）。
2. `..` を含むパス・`%2e%2e` は404。
3. 拡張子を持つ未知パス（例 `/assets/missing.js`）は404。
4. 拡張子を持たないGETで `Accept: text/html` を含むときだけ `index.html` を200。
5. `dist` が無いときは従来どおり404（起動は可能）。

## 本番ホスト画面

- 論理ステージは16:9。`width:min(100vw,calc(100dvh*16/9))`・`height:min(100dvh,calc(100vw*9/16))`、`html,body,#app{height:100%;overflow:hidden}`でスクロールさせない。
- 表示は部屋コード、`${joinOrigin}/join/<roomCode>`、QR（`uqr@0.1.3`）、参加者名（同名はplayerId短断片併記）、人数、音声有効化、開始理由、お題（読み・符号・リズムバー）、敵HP、ラウンドn/20、得点、勝敗に限定する。
- `joinOrigin`は既定`window.location.origin`、`VITE_JOIN_ORIGIN`で上書き。`localhost`/`127.0.0.1`ではスマホから開けない警告を出す。
- カウント・お手本・伴奏は`RoundPlan`の絶対音声時刻へ予約し、停止・取消し・disposeで残響ごと破棄する。入力音は鳴らさない。
