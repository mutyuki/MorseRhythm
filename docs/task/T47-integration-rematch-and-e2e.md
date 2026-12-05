---
id: T47
title: "本番画面を実通信へ統合し、再戦・実ブラウザーE2E・試遊記録を仕上げる"
status: 完了
depends_on: T45, T46
issue: "#89 https://github.com/mutyuki/MorseRhythm/issues/89"
assignee: "Issue Developer"
---

## 内容
ホスト（T45）とスマホ（T46）を実通信へ統合し、終了→再戦→次の1戦までを本番画面で通す。`apps/web/src/App.svelte`・`bootstrap/real-client.ts` で、H1 の `開始` が音声有効化と `startBattle` を同時に行い、`ended` からの `開始` が同じ部屋の新しい battle（新しい battleId・HP1000・得点0）を始め、接続中の参加者が自動 ready・席/図形/名前を保つことを確認する。再戦のたびに部屋コードと紙QRのURLが変わらないこと、新しい参加者が再戦待ちでも同じ `/join/<code>` から加われることを確認する。`/` に QR・部屋コード・参加URL・診断・`/admin` リンクが残っていないこと、`/join` にコード入力が残っていないことを検索で確認する。実ブラウザー（Playwright 等の既存手段。新規依存は最小限）で、1920×1080・1280×720・1024×576 の `scrollHeight <= innerHeight` と要素の欠け、390×844・360×640 のスクロールなしと押下面40%以上、47単位の語・8人・12文字名での崩れ、`judgePerfect / judgeClose / judgeMiss` の見分け（色＋保持時間、投影相当）を確認する。サーバー側は、全員の提出が揃っても演奏枠の終了まで確定しないこと、`availability` と結果の食い違いが起きないこと、`note_judged` が入力増加時だけ1件で再送で重複しないこと、対象外・切断中に判定色とビームが出ないことを確認する。仕上げに `docs/verification/play-YYYYMMDD.md` を新規に作り、固定 `ROOM_CODE` と紙QR相当のURLで PC ホスト＋スマホ参加者の1戦、切断・復帰・全員切断・ホスト切断、再戦、CLEAR/FAILED と総スコア、判定色と要約、所要時間を記録する。未検証（公開経路・携帯回線・実プロジェクター・紙QRの印刷）を明記し、`README.md` の起動・試遊手順（`ROOM_CODE` と `/admin` の使い分け）と `docs/design/verification.md` の該当行（実施済み／未検証）を追随させる。`/admin` の模擬・診断・採点・テストドライバが引き続き動くことも確認する。

依存: T45, T46。両画面が無いと統合と E2E ができない。

## テスト項目
- 正常系: `ROOM_CODE` 固定で起動 → `/` の `開始` から1戦を完走し、`/join/<code>` から参加したスマホが同じ HP・問題・結果を表示する。`/` に QR・コード・参加URL・診断・`/admin` リンクが無い。
- 正常系: 勝利後に `開始` → 新しい battle が始まり、席・図形・名前が残り、HP1000・得点0・総スコア0に戻る。接続中の参加者は自動 ready。部屋コードと紙QRのURLは不変。
- 正常系: 再戦待ちの間に新しい参加者が `/join/<code>` から加わり、次戦から参加できる（`ROOM_FULL` は9人目のみ）。
- 正常系: 判定色 → 50ms以内・100ms以内・100ms超で緑・黄・赤に光り、確定要約が同じ判定になる。全員の提出が揃っても枠終了まで確定しない。
- 正常系: 切断・次問待ち・今回対象外・復帰がホストのセルと P2 に優先順で出て、対象外・切断中は判定色もビームも出ない。
- 境界: 1920×1080・1280×720・1024×576 と 390×844・360×640 でスクロールせず、47単位の語・8人・12文字名で要素が欠けない（実測値 `scrollHeight`/`innerHeight` を記録）。
- 異常系: `runtime_fault`・`battle_ended` の各理由が通常の敗北やミスとして表示されず、HP・進行が変わらない。
- 異常系: `availability` が不可の操作を UI から呼べない（無効表示・理由あり）。サーバー拒否時は snapshot を正とし、勝手に再試行しない。
- 回帰: `/admin` の模擬モード・診断・採点テスト・テストドライバが動く。`pnpm typecheck` / `lint` / `test` / `build` と CI が緑。
- 回帰: `docs/verification/play-YYYYMMDD.md` に、実施した範囲と未検証（公開経路・携帯回線・実プロジェクター・紙QR印刷）が区別して書かれ、実測値が残る。

## 変更ファイル
`apps/web/src/App.svelte`、`apps/web/src/bootstrap/real-client.ts`、`apps/web/src/screens/HostScreen.svelte`、`apps/web/src/screens/JoinScreen.svelte`、`tests/scenarios/screens-e2e.test.ts`(新規)、`apps/web/src/**/*.test.ts`（統合の追随）、`docs/verification/play-YYYYMMDD.md`(新規)、`README.md`（`ROOM_CODE`・試遊手順）、`docs/design/verification.md`（実施状況）

## 参照
`docs/design/ui.md` 9・10・11・12・13・14節（フェーズ対応・接続・操作可否・リザルト・差分・未決）と [01-lobby.png](ui/01-lobby.png)・[04-perform.png](ui/04-perform.png)・[05-attack.png](ui/05-attack.png)・[09-clear.png](ui/09-clear.png)、`docs/design/screens.md`（ルート・1画面制約・参加フロー）、`docs/design/game-rules.md` 10節（固定コード・再戦）、`docs/design/verification.md` 2節（参加UI・判定表示・状態表示・操作可否・リザルト）と 3節 UI 行、`docs/handoff.md` 次の作業 1〜8、`docs/task/T43-ui-contract-and-server-base.md`・`T45-host-screen-h1-h6.md`・`T46-phone-screen-p1-p3.md`（前提）、`docs/task/T28-mobile-play.md`（公開経路は別タスクのまま）。

## 完了条件
本番の `/` と `/join/<code>` が実通信で1戦を完走し、勝利後に `開始` で同じ部屋の新しい battle が始まり、席・図形・名前・部屋コードが保たれる。判定色と確定要約、状態の優先表示、操作可否、ダメージ/分母、CLEAR/FAILED/ENDED と総スコアが仕様どおり動く。3つのホスト解像度と2つのスマホ解像度でスクロールせず、47単位・8人・12文字名で崩れない。`/admin` が維持され、`docs/verification/play-YYYYMMDD.md` に実施結果と未検証範囲が記録され、4コマンドと CI が緑。
