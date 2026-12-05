---
id: T31
title: "CI を GitHub Actions で整備する（補足タスク・L-xx外）"
status: 完了
depends_on: none
issue: "#25 https://github.com/mutyuki/MorseRhythm/issues/25"
assignee: "Issue Developer"
---

## 内容
PR と `main` push で型・lint・テスト・ビルド・参照テストを自動実行する CI を `.github/workflows/ci.yml` に追加する。`.node-version` に `26.13.1` を固定し、Node は `actions/setup-node` の `node-version-file` で決める（`engines` の `>=22.12.0` は下限の主張として残す）。pnpm は `pnpm/action-setup` に版を書かず `packageManager`（`pnpm@10.34.9`）から解決し、`cache: pnpm` を使う。トリガは `pull_request`（opened / synchronize / reopened）・`push`（`main`）・`workflow_dispatch`、`permissions: contents: read` のみ、`concurrency` は `ci-${{ github.ref }}` で `cancel-in-progress: true`、`timeout-minutes: 15`。ジョブは2本に分ける: `verify`（checkout → setup → `pnpm install --frozen-lockfile` → `pnpm typecheck` → `pnpm lint` → `pnpm test` → `pnpm build` を**ステップ分割**）と、`reference`（`pnpm test:ref` のみ。`actions/cache` のキーは `references/prototype/pnpm-lock.yaml`）。`secrets` は使わず、デプロイ・公開・ブラウザー統合テスト・負荷試験・`pnpm dev:v2`（常駐）は含めない。`paths-ignore` は入れない（必須チェック未報告とT30の証拠欠落を避ける）。CI から `task` は呼ばない（pnpm 直呼び）。ドリフト防止として `tests/tooling/workflow-commands.test.ts` を追加し、workflow の `run:` が `package.json` scripts の許可集合だけを呼ぶこと、`.node-version` と `packageManager` の一致、`secrets.` 参照0件、トリガと権限の存在を機械的に検査する。設計の正本も追随させる: `docs/design/architecture.md` 2節の自動検証行に GitHub Actions、4節の配置に `.github/workflows/`・`Taskfile.yml`・`.node-version` を追加し、`docs/design/verification.md` 2節冒頭に「CI が実行し赤の PR はマージしない」、5節ゲートの型・lint・テスト・ビルド項目に CI 実行 URL を証拠とする旨を追記し、`docs/design/logic-plan.md` 1節の作業規約に「PR は CI 緑を条件にする」を1項足す。`README.md` に検証コマンドと CI の記載、リポジトリ `AGENTS.md` の Decisions and verification に CI 緑必須を1行足す。branch protection の有効化はこのタスクに含めない（マージ運用が変わるためユーザー判断）。導入前に `main` が `pnpm lint` / `pnpm test` で緑であることを確認し、赤なら整形差分を先に直す。

依存: none。L-04〜L-12 の連鎖とは独立で、既存の pnpm スクリプトを呼ぶだけ。台帳・プロジェクトの並行可否は Orchestrator が決める。

## テスト項目
- 正常系: PR を作成 → `verify`（typecheck / lint / test / build）と `reference`（test:ref）が両方緑になり、PR 上で各ステップの結果が読める。
- 正常系: `main` へ push → 同じ2ジョブが緑。`workflow_dispatch` で手動実行も緑。
- 正常系: `workflow-commands.test.ts` が通り、workflow の `run:` が `pnpm install` と scripts（typecheck / lint / test / test:ref / build）以外を呼ばず、`task` 呼び出しが0件、`secrets.` 参照が0件、`permissions: contents: read` と3トリガがある。
- 境界: `.node-version` を `26.13.1`、`package.json` の `packageManager` を `pnpm@10.34.9` に固定 → テストが両者と workflow の参照（`node-version-file`・版を書かない action-setup）の一致を確認する。片方だけ変えた fixture で失敗する。
- 異常系: 意図的な lint 違反（例: 未使用変数）を1行入れた PR → `verify` が赤になり、該当ステップで停止する。確認後に戻し、赤のままマージしない。
- 異常系: `references/prototype` のテストを1件落とす → `reference` ジョブだけが赤になり、`verify` の結果は緑のまま読める（切り分けの確認）。確認後に戻す。
- 境界: 同じ PR へ続けて push → 古い実行が `cancel-in-progress` で打ち切られ、最新コミットの結果だけが残る。
- 回帰: CI 追加の前後で `pnpm typecheck` / `lint` / `test` / `build` / `test:ref` のローカル結果が変わらず、テスト実行時間が15分未満に収まる（実測値を記録）。
- 回帰: T27（HTTPS/WSS・負荷試験）やブラウザー統合テストのジョブがこのワークフローに混ざっていない。

## 変更ファイル
`.github/workflows/ci.yml`(新規)、`.node-version`(新規)、`tests/tooling/workflow-commands.test.ts`(新規)、`docs/design/architecture.md`（2・4節）、`docs/design/verification.md`（2・5節）、`docs/design/logic-plan.md`（1節）、`README.md`（検証コマンド・CI）、`AGENTS.md`（CI 緑必須の1行）

## 参照
`docs/design/verification.md` 2・5節（検証の正本とゲート）、`docs/design/architecture.md` 2・4節（技術構成と配置）、`docs/design/logic-plan.md` 1節（AIの作業規約）、`docs/task/T01-workspace-and-tooling.md`（固定済みのコマンド体系と完了条件）、`package.json`・`vitest.config.ts`・`biome.json`（scripts・projects・lint 対象の実物）、`/var/lib/openbot/OpenBot/Shared/changes/2026-12-05-ci-and-taskfile.md`（Change Analyst 判定書。方針の正本）、`references/prototype/package.json`（`test:ref` が独立して動く前提）。

## 完了条件
PR で `verify` と `reference` が緑、`main` push でも緑になり、実行 URL が PR 本文とT30の証拠に残る。Node 26.13.1 と pnpm 10.34.9 が `.node-version` と `packageManager` から決まり、`secrets.` 参照0件・`contents: read`・`task` 呼び出し0件をテストで確認。意図的な lint 違反で赤になることを確認して戻し、`workflow-commands.test.ts` と既存の5コマンドが成功。設計書3件と `README.md`・`AGENTS.md` が CI の実行場所と合格条件を記載し、branch protection は未変更。
