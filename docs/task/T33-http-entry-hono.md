---
id: T33
title: "HTTP 入口（Hono）と WS アップグレード基盤を作る（補足タスク・L-08前）"
status: 完了
depends_on: none
issue: "#37 https://github.com/mutyuki/MorseRhythm/issues/37"
assignee: "Issue Developer"
---

## 内容
`apps/server` に HTTP 入口を Hono で作り、T19 以降の部屋サーバーが載る土台を用意する。依存は `hono 4.13.23`・`@hono/node-server 2.1.11`・`ws 8.23.1` を完全固定で追加し（`pnpm-lock.yaml` で固定、catalog 不使用）、`@hono/node-ws` は使わない（上流 deprecated・`ws` の二重管理になるため）。`apps/server/package.json` に dependencies/devDependencies と `typecheck` / `build` / `start` / `dev` スクリプトを足し、`apps/server/tsconfig.json`（`types: ["node"]`）と `apps/server/tsconfig.build.json` を置く。`apps/server/src/http/app.ts` の `createApp({ ports })` に Hono アプリをまとめ、`/healthz` は 200 と JSON（`status: "ok"` と版情報のみ。資格・秘密を出さない）、`apps/web/dist` が存在するときだけ `serveStatic`（root は `apps/web/dist` に限定し、`..` を含むパス・未知パスは 404）、404 と 500 は JSON で返す。`/ws` は `WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })` を `serve({ fetch, port, hostname, websocket: { server: wss } })` へ渡して Hono の `fetch` 経由で upgrade し、`server.on("upgrade")` は自前で足さない（混ぜると内蔵の拒否処理が効かず socket が残る）。アップグレード可否は注入した `authorizeUpgrade(request)` ポートで判定し、拒否時はハンドシェイク前に HTTP 401 を返して接続を残さない（T33 では常に許可/拒否を切り替えられるテスト用スタブを注入し、実認証はT19が担う）。`apps/server/src/main.ts` は `serve` と `wss` の起動、SIGINT/SIGTERM で `server.close` → `wss.close` の graceful shutdown（タイムアウト付き）だけを持つ。開発は `node --watch src/main.ts`（Node 26.13.1 の `.ts` 直接実行。erasable syntax のみで `enum`・`namespace`・parameter properties を使わない）、本番は `node dist/main.js`。ゲーム用の HTTP API、ハートビート、単一処理列、切断検出、採点、認証方式の決定（T19）はこのタスクに含めない。境界検査に「`hono` / `@hono/node-server` は `apps/server` 以外で import 禁止」を追加し、`packages/server-runtime` が Hono 非依存であることを機械的に守る。設計の正本を先に追随させる: `docs/design/architecture.md` のサーバー行を `Node.js + Hono（HTTP）+ ws（WebSocket）` に、4節の `apps/server/src/` を `http/`（Honoアプリ・配信・`/healthz`）と `ws/`（アップグレードと接続）に、`packages/server-runtime` に Hono 非依存を明記し、参照リンクへ hono と `@hono/node-server` を追加。`docs/design/logic-plan.md` L-08 に「HTTP 入口は Hono、WS は `ws`、ゲーム処理と Protocol は Hono に依存させない」、L-11 に自己署名 HTTPS を `@hono/node-server` の `createServer`/`serverOptions` でも起動できる旨を追記。`docs/design/verification.md` 2節「通信」行に `/healthz` の応答・`/ws` 以外と未認証のアップグレード拒否・静的配信のパストラバーサル拒否を追加。`README.md` の技術表「通信・部屋管理」を `Node.js + Hono`＋`ws` に、リポジトリ `AGENTS.md` の Architecture に「Hono は `apps/server` の adapter 層のみ。論理層と `server-runtime` は import しない」を1行足す。CI・Taskfile・root の `package.json` は変更しない（`pnpm -r --if-present` が `apps/server` のスクリプトを拾う）。

依存: none。L-08 の前に挿入する独立タスクで、T18（Protocol）とは並行可。T19 が本タスクの HTTP 入口と `/ws` ルートを使う。

## テスト項目
- 正常系: `GET /healthz` → 200 かつ JSON（`status: "ok"` を含む）。資格・秘密・環境変数の値が本文に出ない。
- 正常系: `apps/web/dist` を用意して起動 → `GET /index.html` とアセットが 200 で返り、`GET /` は `index.html` を返す。未ビルド（dist 無し）でも起動でき、その場合は `/` が 404 になる。
- 境界: `..` を含むパス（`/../package.json`・URL エンコードした `%2e%2e%2f` 等）→ 404。リポジトリ直下のファイル（`package.json` 等）が配信されない。
- 異常系: 未知のパス → JSON の 404。ハンドラー内で throw した経路（テスト用ルート）→ JSON の 500 で、内部スタックやパスを本文に出さない。
- 正常系: `authorizeUpgrade` が許可を返す → `ws` クライアントが `/ws` へ接続でき、`connection` が1回だけ発火し、ping/pong が1往復する。
- 異常系: `authorizeUpgrade` が拒否を返す → ハンドシェイク前に HTTP 401 で終了し、`connection` が0回、socket が宙に残らない（テスト終了時に開いた接続が0）。
- 境界: `WebSocketServer` が `noServer: true` で作られ、`server.on("upgrade")` を自前で登録していない（`listenerCount("upgrade") === 1` を確認）。違反 fixture（noServer なし）で起動時 throw を検出する。
- 異常系: 64KiB を超える WS フレーム → `maxPayload` により切断され、プロセスが落ちない。
- 正常系: SIGTERM を送る → `server.close` → `wss.close` の順で閉じ、開いた WS 接続が閉じられ、タイムアウト内に終了コード0で停止する。
- 正常系: `pnpm build` 後に `node dist/main.js` を起動 → `/healthz` が 200。`pnpm typecheck` / `pnpm lint` / `pnpm test` も成功。
- 異常系: `packages/domain` の fixture が `hono` を import → 境界検査が違反として報告する。`packages/server-runtime` が `hono`・`@hono/node-server` を import しても同様に失敗する。
- 回帰: `packages/domain`・`application`・`protocol`・`server-runtime`・`browser-runtime`・`apps/web` のコードと、CI・Taskfile に差分が無い。依存は lockfile で完全固定され、`pnpm install --frozen-lockfile` が通る。
- 回帰: ハートビート・単一処理列・切断検出・採点・部屋の状態遷移が `apps/server` に実装されていない（T19/T21 の担当のまま）。

## 変更ファイル
`apps/server/package.json`（deps・scripts 追記）、`apps/server/tsconfig.json`(新規)、`apps/server/tsconfig.build.json`(新規)、`apps/server/src/main.ts`(新規)、`apps/server/src/http/app.ts`(新規)、`apps/server/src/http/static.ts`(新規・想定)、`apps/server/src/http/app.test.ts`(新規)、`tests/scenarios/ws-upgrade.test.ts`(新規)、`tests/architecture/dependency-boundaries.ts`（hono 規則の追加）、`tests/architecture/fixtures/`（hono 違反 fixture）、`docs/design/architecture.md`（2・3・4節と参照リンク）、`docs/design/logic-plan.md`（L-08・L-11）、`docs/design/verification.md`（2節 通信）、`README.md`（技術表）、`AGENTS.md`（Hono の層の1行）

## 参照
`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-morse-rhythm-hono.md`（Change Analyst 判定書。採用構成・落とし穴・禁止事項の正本）、`docs/design/architecture.md` 2〜4節（技術構成・責務・配置）、`docs/design/contracts.md` 5節（接続と権限。認証の置き場）、`docs/design/verification.md` 2節「通信」、`docs/task/T19-ws-room-server.md`（この基盤に載る部屋サーバー）、`package.json`・`pnpm-workspace.yaml`・`vitest.config.ts`（scripts と project 解決の実物）、`.github/workflows/ci.yml`（変更しない前提の確認）。

## 完了条件
`/healthz` が 200 の JSON を返し、`apps/web/dist` があるときだけ静的配信され、`..` を含むパスと未知パスが 404、異常系が JSON の 404/500 になる。`/ws` は `noServer` の `wss` を `serve({ websocket })` 経由で使い、許可スタブで接続・ping/pong が成立し、拒否スタブでハンドシェイク前に 401 となって接続が残らない。SIGTERM で開いた接続を閉じて終了コード0。`hono 4.13.23`・`@hono/node-server 2.1.11`・`ws 8.23.1` が lockfile で固定され、`pnpm typecheck` / `lint` / `test` / `build` と `node dist/main.js` の起動確認が成功。`hono` 系の import が `apps/server` 以外で0件であることを境界検査が示し、設計書3件・`README.md`・`AGENTS.md` が Hono の位置づけと HTTP の責務を記載している。ゲームロジック・認証方式・ハートビート・CI 設定は変更していない。
