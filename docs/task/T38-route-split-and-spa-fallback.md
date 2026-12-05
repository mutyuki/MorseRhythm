---
id: T38
title: "画面を / ・/join/:roomCode ・/admin に分割し SPA フォールバックを実装する"
status: 完了
depends_on: none
issue: "#71 https://github.com/mutyuki/MorseRhythm/issues/71"
assignee: "Issue Developer"
---

## 内容
`apps/web` に依存を足さない自前の最小ルータ（`apps/web/src/routes.ts`）を置き、`location.pathname` から `/`・`/join/:roomCode`・`/admin` を判定する（`popstate` を購読し、遷移は `<a href>` と `history.pushState` のみ。ルータライブラリは使わない）。`apps/web/src/App.svelte` はルータと3画面の切替だけに縮小し（604行 → 100行未満）、ヘッダーのテストバナー・モード切替ラジオ・フッター・実装状況テーブルを外す。既存の `HostPanel`・`ParticipantPanel`・`RealRoomPanel`・`DiagnosticsPanel`・`ScoringPanel`・`TestDriverPanel` と模擬モード（`createDebugBattle`）は `apps/web/src/admin/AdminScreen.svelte` へ移す。`/` は本番ホスト画面の器だけを置き、T40 まで製品名と「ホスト画面は準備中」の1行に留める（診断・採点・模擬・実装状況を置かない）。`/join/:roomCode` も T41 まで同じく最小のプレースホルダにし、部屋コードを URL から読むところだけ用意する。`apps/web/src/debug-ui/implementation-status.ts` と `implementation-status.test.ts` を削除する（実装状況表は本番画面に置かないため、状態更新ではなく撤去で実態に合わせる。`docs/task/T02`・`T36`・`T37` の記述は歴史として書き換えない）。`apps/web/index.html` の title を製品名 `MorseRhythm` にする。サーバーの静的配信（`apps/server/src/http/static.ts`・`http/app.ts`）に SPA フォールバック規則を実装する: (1) `/healthz`・`/tickets`・`/ws` は対象外、(2) `..` を含むパスと `%2e%2e` は 404、(3) 拡張子を持つ未知パス（`/assets/missing.js`）は 404、(4) 拡張子を持たない GET で `Accept` に `text/html` を含むとき（`/`・`/admin`・`/join/ABC123`）は `index.html` を 200、(5) `dist` が無いときは従来どおり 404（起動はできる）。`apps/server/src/http/app.test.ts` の「未知パスは404」を (3) と (4) に分けた期待値へ更新し、規則の変更点をテストで固定する。`docs/design/screens.md`（新規）に3ルートの仕様・1画面制約（16:9・スクロール禁止・計測方法）・QR 参加フロー・名前規則・`/admin` の収容物・`/` に置かないもの・フォールバック規則を書く。`docs/design/architecture.md` 4節の `apps/web/src/` に `routes.ts`・`screens/`（本番）・`admin/`（退避）を追加し、`debug-ui/` は `/admin` 専用と明記する。

依存: none。T39（参加者名）とは主ファイルが分かれるため並列可。

## テスト項目
- 正常系: `/` → 本番ホストの器のみ（製品名と準備中の1行）。「実装状況」「模擬モード」「採点テスト」「診断」の文字列が無い。
- 正常系: `/admin` を直接開く → 模擬モード・デバッグ参加者面・診断（遅延注入）・採点テスト・テストドライバ・`RealRoomPanel` が揃い、従来の確認手順が動く。
- 正常系: `/` から `/admin` へのリンクが無い（`git grep` と目視）。`/admin` から `/` へ戻るリンクはあってよい。
- 正常系: サーバーで dist を配信して `/admin`・`/join/ABC123` を直接 GET → 200 で `index.html`。ブラウザーの再読み込みでも同じ画面が出る（SPA フォールバック）。
- 境界: `/assets/missing.js` → 404（index.html を返さない）。`/../package.json`・`/%2e%2e/package.json`・`/join/../x` → 404。リポジトリ直下のファイルが配信されない。
- 境界: `Accept: application/json` で `/admin` → index.html を返さず 404。`/healthz`・`/tickets`・`/ws` はフォールバックの影響を受けない。
- 異常系: `dist` が無い状態で起動 → 起動でき、`/` は 404（従来どおり）。未知の拡張子付きパスで 500 にならない。
- 回帰: `implementation-status` への参照が `git grep` で0件（ファイル・import・テストとも削除）。`pnpm typecheck` / `lint` / `test` / `build` が成功し、既存の `/ws`・`/healthz` テストが緑。
- 回帰: `debug-ui/` の各パネルが `/admin` からのみ import され、`screens/` から `debug-ui/` を import していない（境界検査）。

## 変更ファイル
`apps/web/src/routes.ts`(新規)、`apps/web/src/App.svelte`、`apps/web/src/admin/AdminScreen.svelte`(新規)、`apps/web/src/screens/HostScreen.svelte`(新規・器のみ)、`apps/web/src/screens/JoinScreen.svelte`(新規・器のみ)、`apps/web/src/debug-ui/implementation-status.ts`(削除)、`apps/web/src/debug-ui/implementation-status.test.ts`(削除)、`apps/web/index.html`、`apps/server/src/http/static.ts`、`apps/server/src/http/app.ts`、`apps/server/src/http/app.test.ts`、`docs/design/screens.md`(新規)、`docs/design/architecture.md`（4節）

## 参照
`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-morse-rhythm-screens-and-join-qr.md`（判定書。3.1・3.5・4.1 の正本）、`docs/design/verification.md` 1節（仮UIの役割。本番相当へ読み替える）、`docs/design/architecture.md` 4〜5節（配置と UI 境界）、`docs/task/T33-http-entry-hono.md`（静的配信の実装）、`docs/task/T02-dev-v2-and-debug-ui.md`（旧仮UIの内容。歴史として参照）、`apps/web/src/App.svelte`（現状604行）、`apps/server/src/http/app.test.ts`（既存の404期待）。

## 完了条件
`/`・`/join/:roomCode`・`/admin` が分離し、`/` から診断・採点・模擬モード・実装状況が消え、`/admin` に旧機能が揃う。`/admin`・`/join/ABC123` の直リンクが dist 配信で 200（index.html）、`/assets/missing.js`・`/../package.json`・`/join/../x` が 404、`Accept: application/json` には index.html を返さない。`implementation-status` の参照が0件で、`pnpm typecheck` / `lint` / `test` / `build` が成功。`docs/design/screens.md` と `architecture.md` が3ルートと配置を記載している。
