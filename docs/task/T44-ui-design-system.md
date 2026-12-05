---
id: T44
title: "UI 共通基盤（色トークン・図形3層・符号スケール・判定フィードバック・席グリッド）を作る"
status: 完了
depends_on: none
issue: "#82 https://github.com/mutyuki/MorseRhythm/issues/82"
assignee: "Issue Developer"
---

## 内容
`docs/design/ui.md` 2〜5・12節の見た目を、ホストとスマホで共有できる部品にする（契約型に依存しない props だけにし、T43 と並行できるようにする）。`apps/web/src/ui/tokens.css`（CSS 変数: `bg #000000`・`ink #FFFFFF`・`enemy #EA1F66`・`player #07E3E2`・`hit #FFF01E`・`wait #E3ABBE`・`judgePerfect #00E676`・`judgeClose #FFF01E`・`judgeMiss #FF3B30`・`line rgba(255,255,255,0.9)`）と、差し替え可能なフォントトークン（`Noto Sans JP` 900 相当を固定し、実ファイル未支給のため1箇所に集約）を置く。`apps/web/src/ui/Stage.svelte` は 16:9 固定ステージ（`width:min(100vw,calc(100dvh*16/9))`・`height:min(100dvh,calc(100vw*9/16))`・`overflow:hidden`・`html,body,#app{height:100%}`）と `cqw` 基準のスケールを提供する。`EnemyShape.svelte`・`PlayerShape.svelte` は四角・三角・丸の3層（外枠の帯・空洞・中央）を SVG で描き、敵は `hp / maxHp` から帯 `26 × hp/maxHp`・空洞半径 `230 − 帯`・中央の輪 105/78・白丸 26→105、味方は外接半径30・空洞19・中央9で、判定色は外枠シルエットと外側6pxのグローにだけ当てる（空洞・中央・点の位置を変えない）。`MorseSymbolStrip.svelte` は単位から `k = clamp(700 / units, 12, 40)` を計算し、短点は直径 `k` の円・長点は長さ `3k` のカプセル・高さ `k`、帯は x=60〜760・中心 y=520 に中央寄せで描く（折り返しなし、文字間3単位は詰めない）。`KaraokeState` として「読み→`hit`、各符号は開始時刻で `hit` にし戻さない」を持ち、色だけを切り替える。`JudgeOutline.svelte` は判定（perfect/close/miss）を受けて 260 / 320 / 420ms で戻る光を出し、未入力は確定時に1.2秒赤、同時押下は最後の1件だけ表示する（待ちキューを作らない）。`SeatGrid.svelte` は 4列×2段・1px白線・角丸20pxで、席に図形60pxと名前18px（最大12文字、超は省略、同名は `playerId` 末尾4文字を併記）を出し、`disconnected` は暗く「切断」、`pendingNextRound` は「次問から」、`!includedInRound` は「今回対象外」を優先順で表示する。`ResultFrame.svelte` は `CLEAR / FAILED / ENDED / DISCONNECTED`（白140px・字間0.08em）と総スコア（図形＋64px、名前16px）を出し、コア破裂24片・500ms、`CLEAR` 600ms、総スコア900ms、`開始`1500ms の段取りを props で制御できるようにする。`AvailabilityAction.svelte` は `aria-disabled="true"`・不透明度40%・ポインタ無効・同じ画面内の理由テキスト・処理中表示（二重送信防止）を提供する。画像アセットは使わず、`{@html}` を使わない。影・グラデーション・角丸の多用をしない（ボタンの角丸24pxのみ）。

依存: none。props だけで作るため、契約・サーバー（T43）と並行できる。`ui.md` の図形・色・寸法の正本に従う。

## テスト項目
- 正常系: `k` の計算 → `units = 47`（24音）で `k ≈ 14.9`・描画幅 `≤ 700`。`units = 10` で `k = 40`（上限）、`units = 60` で `k = 12`（下限）になり、折り返さない。
- 境界: 短点の直径・長点の長さ・帯の高さが `k` / `3k` / `k` になり、文字間3単位が間隔として残る。帯の右端が 760 を超えない。
- 正常系: 敵の帯が `hp / maxHp` に比例（満タン26・0で0）し、空洞半径 `230 − 帯`、白丸が経過音数で 26→105 に増える。育った範囲がピンク半透明で、直前半径の輪が400ms残る。
- 正常系: 判定 `perfect / close / miss` → 外枠が緑・黄・赤で 260 / 320 / 420ms 光り、空洞・中央・点の位置が変わらない。未入力は確定時に1.2秒赤。同時2件は最後の1件だけ表示する。
- 正常系: `SeatGrid` の状態優先（切断 > 次問から > 今回対象外 > 通常）が表示に反映され、切断・対象外は光らせない。12文字名は省略され、同名2人に末尾4文字が付く。
- 正常系: `ResultFrame` が `CLEAR / FAILED / ENDED / DISCONNECTED` を出し分け、総スコアを64pxで表示し、演出順（0/600/900/1500ms）を props で制御できる。
- 境界: `AvailabilityAction` が無効時に `aria-disabled="true"`・不透明度40%・ポインタ無効・理由テキスト表示になり、処理中は二重実行しない。
- 回帰: `apps/web/src/ui/` に画像ファイル・`{@html}`・直書きの16進色（トークン以外）が0件。`screens/` から `debug-ui/` を import しない。`pnpm typecheck` / `lint` / `test` / `build` が成功する。

## 変更ファイル
`apps/web/src/ui/tokens.css`(新規)、`apps/web/src/ui/Stage.svelte`(新規)、`apps/web/src/ui/EnemyShape.svelte`(新規)、`apps/web/src/ui/PlayerShape.svelte`(新規)、`apps/web/src/ui/MorseSymbolStrip.svelte`(新規)、`apps/web/src/ui/KaraokeState.ts`(新規)、`apps/web/src/ui/JudgeOutline.svelte`(新規)、`apps/web/src/ui/SeatGrid.svelte`(新規)、`apps/web/src/ui/ResultFrame.svelte`(新規)、`apps/web/src/ui/AvailabilityAction.svelte`(新規)、`apps/web/src/ui/*.test.ts`(新規)、`apps/web/src/main.ts`（tokens の読み込み）

## 参照
`docs/design/ui.md` 2・3・4・5・12節（トークン・図形の3層・配置と符号スケール・判定フィードバック・リザルト）と [01-lobby.png](ui/01-lobby.png)・[02-enemy-entry.png](ui/02-enemy-entry.png)・[03-example.png](ui/03-example.png)・[04-perform.png](ui/04-perform.png)・[05-attack.png](ui/05-attack.png)・[08-press.png](ui/08-press.png)・[09-clear.png](ui/09-clear.png)、`docs/design/screens.md`（1画面制約・席・図形）、`docs/design/verification.md` 2節「判定表示」「状態表示」「リザルト」。

## 完了条件
色トークン・フォントトークン・16:9ステージ・3層の図形（敵/味方・四角/三角/丸）・符号スケール・カラオケ状態・判定フィードバック（260/320/420ms・確定1.2秒）・8席グリッド（状態優先と同名識別）・リザルト骨格・操作可否（`aria-disabled`＋理由＋二重送信防止）が部品として揃い、47単位の語が700pxに収まり、画像アセットと `{@html}` を使っていない。単体テストと4コマンドが緑。
