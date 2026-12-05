---
id: T01
title: "L-00: 新ワークスペースと検証基盤を作る"
status: 完了
depends_on: none
issue: "#1 https://github.com/mutyuki/MorseRhythm/issues/1"
assignee: "Issue Developer"
---
## 内容
pnpm workspace（`apps/*`, `packages/*`）を作り、TypeScript strict・Biome（Ultracite規約）・Vitest を全パッケージ共通で動かす。ルートスクリプトを `dev:v2` / `typecheck` / `lint` / `test` / `test:ref` / `build` に固定する。`references/prototype` は独立プロジェクトのまま残し、`pnpm --dir references/prototype test`（16件）が通る状態を壊さない。`engines.node` は `>=22.12.0` とし、確認済みの Node 26.13.1 / pnpm 10.34.9 を完了報告に記録する（版は lockfile で固定）。各パッケージの公開入口は `src/index.ts` のみとし、旧`src/` と `references/prototype` への import を禁止する。ディレクトリは architecture.md 4節の予定構成に合わせ、`apps/` と `packages/` が実装済みであるかのような記述を設計書へ足さない。

依存: なし。以降の全タスクがこのコマンド体系と workspace 構成に乗るため。

## テスト項目

  - 正常系: `pnpm install` 後に `pnpm typecheck && pnpm lint && pnpm test && pnpm build` を実行 → 全て終了コード0。
  - 正常系: `pnpm test:ref` → 参照プロトタイプ16件が pass し、`references/prototype` のファイル差分が0件。
  - 異常系: `packages/domain/src/__tmp.ts` から `../../references/prototype/morse` を import して `pnpm lint` → 参照コード直 import の違反として失敗する（確認後にファイル削除）。
  - 境界: テストが1件も無いパッケージを含む `pnpm test` → 0件を成功扱いにせず失敗する設定になっている。
  - 回帰: `pnpm build` の対象に旧Svelte画面・旧`src/`が含まれない → ビルド成果物に旧アプリのチャンクが無い。

## 変更ファイル
`package.json`(新規)、`pnpm-workspace.yaml`(新規)、`pnpm-lock.yaml`(新規)、`tsconfig.base.json`(新規)、`biome.json`(新規)、`vitest.workspace.ts`(新規)、`packages/{domain,application,protocol,content,browser-runtime,server-runtime}/package.json`・`tsconfig.json`・`src/index.ts`(新規)、`packages/domain/src/version.test.ts`(新規)、`apps/web/package.json`(新規)、`apps/server/package.json`(新規)、`.gitignore`（`coverage/` 等を追記）

## 参照
`docs/design/architecture.md` 2・4節（技術構成と配置。何を作るかの正本）、`docs/design/logic-plan.md` L-00（完了条件）、`references/prototype/package.json`（Node/Vitest版の照合）、`AGENTS.md`（Ultracite/Biome と旧資産の扱い）。

## 完了条件
クリーンクローンで `pnpm install --frozen-lockfile` の後 `pnpm typecheck` / `lint` / `test` / `build` / `test:ref` が全て成功し、`pnpm test` の実行件数が0でない。旧プロトタイプのテスト入口が新構成と別コマンドで維持されている。
