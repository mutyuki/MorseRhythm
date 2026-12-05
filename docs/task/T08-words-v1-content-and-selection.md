---
id: T08
title: "L-03: `words.v1` 200語のコンテンツ読み込み・導出値検証・seed選択を作る"
status: 完了
depends_on: T07
issue: "#15 https://github.com/mutyuki/MorseRhythm/issues/15"
assignee: "Issue Developer"
---
## 内容
正本 `docs/design/content/words.v1.json`（200語・初級120/中級80・`contentVersion = words.v1`）を `packages/content/src/words.v1.json` へ写して同梱し、読み込み型と検証を実装する。`units / notes / frameUnits / morse` はJSONの保存値を使わず `createPattern` で再計算し、保存値と一致しなければ内容の改変として `CONTENT_MISMATCH`（ID付き）で失敗させる。`frameUnits` は `max(32, ceil(units/16)×16)` で、32か48のみ。検証は200件ちょうど、`id / text / reading` の一意性、`difficulty` 件数120/80と枠の一致（32=easy、48=normal）、`units <= 47`、全語で符号化成功を確認する。`selectQuestions(poolId, count, seed)` は seed付きFisher-Yatesで200語を並べ、先頭から `count` 語を重複なしで返す（難易度で絞らない、配列長に依存しない、同じseedで同じ順）。語数不足は重複で埋めず `CONFIG_INCOMPLETE`（必要数・利用可能数付き）。仮UIの診断面に、seed・選択された語・符号・`units`・枠を読み取り表示する（出題の変更UIは作らない）。

依存: T07。読み→譜面の変換と枠計算が無いと導出値を再計算できない。

## テスト項目

  - 正常系: 読み込み → 200件、`easy 120 / normal 80`、全IDが `w001`〜`w200` 形式で一意、`text`・`reading` も各200件一意。
  - 正常系: 全200語で `units / notes / frameUnits / morse` の再計算値がJSONと一致し、`frameUnits` が32か48のみ、`units` が9〜47。
  - 正常系: 同じseedで `count = 20` を2回 → 同じ並び・重複なし。seedを変えると並びが変わる。`count = 200` → 全語が1回ずつ。
  - 境界: `count = 0`、`count = 201`、プール0件 → `CONFIG_INCOMPLETE` で必要数と利用可能数が返る。選択関数に20の直書きが無い。
  - 異常系: JSONの `units` を1語だけ1つ変えたfixture → `CONTENT_MISMATCH` で該当IDを返す。空読み・ID重複・読み重複・枠と難易度の不一致もID付きで失敗。
  - 回帰: `words.v1` の語数と枠区分（120/80、32/48）が固定fixtureと一致し、語の追加・再分類でテストが落ちる（版を上げるまで既定集合が変わらない）。

## 変更ファイル
`packages/content/src/words.v1.json`(新規・正本の写し)、`packages/content/src/words.ts`(新規)、`packages/content/src/content-pool.ts`(新規)、`packages/content/src/validate-content.ts`(新規)、`packages/content/src/*.test.ts`(新規)、`tests/fixtures/words.v1.snapshot.json`(新規)、`apps/web/src/debug-ui/DiagnosticsPanel.svelte`（seed・選択語・符号・枠の表示）

## 参照
`docs/design/words.md` 1〜5節（フィールド・収録基準・難易度・出題・検証の正本）、`docs/design/content/words.v1.json`（機械可読の正本）、`docs/design/game-rules.md` 3節（seed・枠・不足時）、`docs/design/verification.md` 2節「出題語彙」。

## 完了条件
200語の全導出値が再計算と一致し、120/80と32/48の区分、固定seedの再現性、200問での全語使用、不足時の `CONFIG_INCOMPLETE`、改変検出のテストが通り、20の直書きが無い。
