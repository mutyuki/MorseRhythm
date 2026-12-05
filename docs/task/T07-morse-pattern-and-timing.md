---
id: T07
title: "L-03: 和文モールス変換・譜面・時間枠を移植する"
status: 完了
depends_on: T05
issue: "#12 https://github.com/mutyuki/MorseRhythm/issues/12"
assignee: "Issue Developer"
---
## 内容
`packages/domain/src/morse/` に符号表（JARL和文、濁点・半濁点は独立文字）、読みの正規化（NFKC→NFD、全角カタカナ・ひらがな・小書きの統一）、`Pattern` 生成を移植する。比率は短点1・長点3・符号内休符1・文字間休符3単位、`units` は末尾音の終わりまで、`frameUnits = max(minimumFrameUnits, ceil(units / barUnits) × barUnits)` を設定値から計算する（32/16を直書きしない）。単位→ms は `bpm` から導出（BPM120で1単位125ms、4拍2秒）。`Pattern` は秒・画面座標を持たず、正解リズムバーの材料として音ごとの `startUnits / durationUnits / mark` と休符区間（音間ギャップ）を公開する。空読み・未対応文字・非有限設定は安定エラーコード（`EMPTY_READING` / `UNSUPPORTED_CHARACTER` / `CONFIG_INVALID`）で拒否し、黙って文字を落とさない。`pickWords` の5問固定は移植しない。

依存: T05。枠とBPMを設定から取るため。

## テスト項目

  - 正常系: 参照プロトタイプと同じ既知語（例: 「ねこ」「そら」）→ 符号列・`units`・`notes` が参照実装と一致。
  - 正常系: 「ねこ」→ 枠は最小32単位、BPM120で4秒。長い語で `units` が16単位を超える → 次小節へ切り上げ。
  - 境界: 50ms相当の単位計算（125ms/単位）で、`startUnits × 125` が期待msと一致し、浮動小数の丸めで1msずれない。
  - 異常系: 空文字・記号・漢字のままの読み → それぞれのエラーコードで拒否。1文字でも未対応なら部分成功にしない。
  - 回帰: 濁点付き・半濁点・小書き（「きゃ」）・半角カナ・ひらがな → 正規化後の符号が参照実装と一致。

## 変更ファイル
`packages/domain/src/morse/wabun.ts`(新規)、`packages/domain/src/morse/normalize-reading.ts`(新規)、`packages/domain/src/morse/pattern.ts`(新規)、`packages/domain/src/morse/timing.ts`(新規)、`packages/domain/src/morse/*.test.ts`(新規)、`tests/fixtures/morse-expectations.ts`(新規)

## 参照
`references/prototype/morse.ts`（符号表・正規化・枠の照合元）、`references/prototype/game.test.ts`（比率・境界の回帰例）、`docs/design/game-rules.md` 3節（4拍・32/16単位・BPM120）。

## 完了条件
参照実装と既知語・正規化・枠の一致テストが通り、閾値32/16/120が設定経由になり、`Pattern` に秒・座標が含まれない。
