---
id: T27
title: "L-11: HTTPS/WSS 検証構成と10人負荷試験を準備する"
status: 完了
depends_on: T26
issue: "#61 https://github.com/mutyuki/MorseRhythm/issues/61"
assignee: "Issue Developer"
---
## 内容
公開経路で使う前提の技術準備として、`WSS_BASE_URL` 等を環境変数化し、リバースプロキシ（TLS終端）の設定例と起動手順を `docs/runbook/local-https.md` に書く。ローカル検証用に自己署名証明書での HTTPS/WSS 起動オプションを用意し（リバースプロキシ方式を基本に、`@hono/node-server` の `createServer` / `serverOptions` へ `node:https` のサーバーを渡す方式も選べるようにする）、秘密鍵・証明書・資格をリポジトリへコミットしない（`.gitignore` と `.env.example` のみ）。ヘルスチェックは T33 で実装済みの `/healthz` を前提にし、新設しない（負荷試験の到達確認に使う）。10人の自動クライアント負荷試験スクリプト（満点入力・計測ログ）を `scripts/load-test/` に作る。実測の記録テンプレート（RTT/ジッター・時計不確かさ・出力推定・タップ誤差・1問の所要時間・撃破時間・20問終了時間・機種/回線/距離）を用意する。公開先の選定・契約・公開実行はこのタスクに含めない。

依存: T26。診断と遅延注入が無いと計測値を切り分けられない。

## テスト項目

  - 正常系: 自己署名HTTPSで起動 → 同一LANの別端末から `https://…` で仮UIが開き、`wss://…` で部屋へ参加できる（証明書例外の手順を runbook どおりに実施）。
  - 正常系: 負荷試験10人 → 1戦が完走し、各問のサーバー処理時間・配信遅延・HPがログに残る。
  - 境界: 11人目の負荷クライアント → `ROOM_FULL` で拒否され、既存10人のHP・進行に影響しない。
  - 異常系: 証明書不一致・平文 `ws://` で本番想定URLへ接続 → 接続失敗を明示し、黙って平文へフォールバックしない。
  - 回帰: `git ls-files` に鍵・証明書・トークン・`.env` が含まれない。

## 変更ファイル
`docs/runbook/local-https.md`(新規)、`scripts/load-test/run.ts`(新規)、`scripts/load-test/*.test.ts`(新規)、`apps/server/src/tls.ts`(新規・HTTPS 起動オプション。`/healthz` は T33 の既存実装を使う)、`docs/verification-record-template.md`(新規)、`.env.example`、`.gitignore`

## 参照
`docs/design/architecture.md` 1節（同一ホストのHTTPS配信とWSS接続）、`docs/design/verification.md` 4節（区別して計測する項目）、`docs/design/logic-plan.md` L-11（公開実行は承認後）、`docs/task/T33-http-entry-hono.md`（`/healthz` と HTTPS 起動オプションの前提）。

## 完了条件
自己署名HTTPS/WSSで別端末から仮UIへ参加でき、10人負荷試験が完走して計測ログが残り、鍵・秘密がリポジトリに含まれず、公開・契約は未実施と明記されている。`/healthz` を重複して実装していない。
