---
id: T32
title: "Taskfile を既存 pnpm スクリプトの薄い入口として追加する（補足タスク・L-xx外）"
status: 完了
depends_on: T31
issue: "#27 https://github.com/mutyuki/MorseRhythm/issues/27"
assignee: "Issue Developer"
---

## 内容
go-task v3 の `Taskfile.yml` をリポジトリ直下に追加し、既存の pnpm スクリプトを短く呼べる第2の入口にする。`version: '3'` とし、pnpm 呼び出しは `vars` に1箇所だけ置く。タスクは `install` / `typecheck` / `lint` / `test` / `test:ref` / `build` / `verify`（`deps: [typecheck, lint, test, build]`）/ `dev`（`pnpm dev:v2`）/ `ci`（`verify` の後に `test:ref` を直列）。`cmds` は既存 pnpm スクリプトの呼び出しのみとし、新しい検査・整形・生成の挙動や `biome check --write` のような書き換え系を足さない。検証系タスクに `sources` / `status` のキャッシュを使わない（古い緑で通るのを防ぐ）。`package.json` に `ci` スクリプトは足さない（Taskfile の `ci` と衝突するため）。CI からは `task` を呼ばず pnpm 直呼びのままとする（供給網と決定性のため）。`@go-task/cli` は root devDependency に追加せず、未導入環境は `pnpm dlx @go-task/cli@3.55.0 task …` で版を固定して実行する（依存と lockfile を増やさない）。`tests/tooling/taskfile-parity.test.ts` を追加し、Taskfile の各タスク cmds が `package.json` scripts と1対1で対応すること、`verify` が4検証を含むこと、workflow に `task ` 呼び出しが無いこと、`sources` / `status` が無いことを検査する。`README.md` の開発節に `task` の入口・必要ツール・未導入時の `pnpm dlx` 手順を書き、`AGENTS.md` に「pnpm スクリプトが正・Taskfile はラッパー」を1行足す。`task` と `go` はこの実行環境に無いため、動作確認は `pnpm dlx` を基本にし、バイナリ取得にネットワークが要ることを完了報告に書く。

依存: T31。CI を PR の前提とし、`README.md` / `AGENTS.md` の同じ箇所へ追記するため先に CI を入れる（技術的な依存は無い）。

## テスト項目
- 正常系: `pnpm dlx @go-task/cli@3.55.0 task --list` → `install` / `typecheck` / `lint` / `test` / `test:ref` / `build` / `verify` / `dev` / `ci` の9タスクが説明付きで並ぶ。
- 正常系: `task typecheck` / `lint` / `test` / `build` / `test:ref` → それぞれ `pnpm` の同名スクリプトと同じ終了コード・同じ出力要約になる。
- 正常系: `task verify` → 4検証が実行され、`pnpm typecheck && pnpm lint && pnpm test && pnpm build` と同じ結果。`task ci` → `verify` の後に `test:ref` が直列で走る。
- 境界: `task dev` → `pnpm dev:v2` と同じ起動（表示URLを確認したら停止し、常駐プロセスを残さない）。
- 正常系: `taskfile-parity.test.ts` が通り、全 cmds が `package.json` scripts の呼び出しのみ、workflow の `task ` 呼び出し0件、`verify` が typecheck / lint / test / build を含む。
- 異常系: `package.json` の script 名を1つ変えた fixture → parity テストが該当タスク名を挙げて失敗する（入口のドリフト検出）。
- 異常系: Taskfile の検証タスクへ `status:` を1つ足した fixture → テストが失敗し、キャッシュによる古い緑を防ぐ規約が守られる。
- 回帰: `package.json` の scripts と CI ワークフローが不変（`ci` スクリプトを追加していない）。`pnpm test` に Taskfile 由来の新規テストが含まれて走る。
- 回帰: `README.md` の手順どおり未導入環境で `pnpm dlx @go-task/cli@3.55.0 task --list` が動き、`pnpm` だけで完結する従来手順も残っている。

## 変更ファイル
`Taskfile.yml`(新規)、`tests/tooling/taskfile-parity.test.ts`(新規)、`README.md`（Taskfile の入口・必要ツール・`pnpm dlx` 手順）、`AGENTS.md`（pnpm が正・Taskfile はラッパーの1行）

## 参照
`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-ci-and-taskfile.md`（Change Analyst 判定書。タスク構成・禁止事項の正本）、`docs/task/T01-workspace-and-tooling.md`（固定済みコマンド体系）、`docs/task/T31-ci-workflow.md`（CI が pnpm 直呼びである前提）、`package.json`（scripts 一覧の実物）、`docs/design/architecture.md` 4節（`Taskfile.yml` の位置づけ。T31で追記）、`README.md`（開発・検証の入口）。

## 完了条件
`task --list` に9タスクが並び、`task verify` / `task test:ref` / `task dev` が pnpm スクリプトと同一の結果・起動になる。`taskfile-parity.test.ts` が通り、workflow に `task` 呼び出しが無く、`sources`/`status` のキャッシュを使っていない。`package.json` の scripts と `ci` の名前衝突が無く、`README.md` に `pnpm dlx @go-task/cli@3.55.0` の手順と pnpm のみの従来手順が併記されている。`pnpm typecheck` / `lint` / `test` / `build` が引き続き成功し、`task`/`go` 未導入環境での未実行範囲が完了報告に明記されている。
