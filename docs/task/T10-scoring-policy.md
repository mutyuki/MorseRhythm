---
id: T10
title: "L-04: 現行互換の採点Policyを実装する"
status: 完了
depends_on: T09
issue: "#20 https://github.com/mutyuki/MorseRhythm/issues/20"
assignee: "Issue Developer"
---
## 内容
`packages/domain/src/scoring/` に `judge(startError, durationError, windows)`（両方の絶対値の最大が `perfectWindowMs` 以内でperfect、`closeWindowMs` 以内でclose、他はmiss）と系列整列（参照実装の動的計画法と同じコスト式・同じ同点時の優先順）を移植し、`PrototypeCompatibleScoringPolicy` として実装する。個人得点は `clamp(round(100 × (perfect + 0.5×close − extra) / 正解音数), 0, 100)`。判定幅は設定スナップショットから受け取り、`0.05`/`0.1`/`50`/`100` をソースに直書きしない。開始時刻の補正は開始にのみ適用し保持時間へ二重適用しない。空譜面はコンテンツ検証側で拒否済みだが、防御として0除算せずエラーを返す。UIへ渡すのは判定結果と得点で、閾値・整列は公開しない。

依存: T09。正解譜面（Assignment/Pattern）と設定スナップショットが入力に要る。

## テスト項目

  - 正常系: 正解データ自身 → perfect=音数、score=100。
  - 境界: 開始誤差・保持誤差がちょうど50ms → perfect、50ms+1ms → close、ちょうど100ms → close、100ms+1ms → miss（浮動小数のepsilon扱いも固定）。
  - 正常系: 1音抜け → 抜けた音だけmiss、後続の対応がずれずperfect維持。余分な入力 → extraが減点され、正解音の判定は維持。
  - 異常系: 空演奏 → score 0・全音miss。空譜面 → 0除算せず `EMPTY_PATTERN`。
  - 回帰: `tests/fixtures/scoring-cases.json`（参照実装の16テストの入力と期待）と一致し、UI/AudioContext無しで完走する。

## 変更ファイル
`packages/domain/src/scoring/judge.ts`(新規)、`packages/domain/src/scoring/align.ts`(新規)、`packages/domain/src/scoring/score-performance.ts`(新規)、`packages/domain/src/scoring/prototype-compatible-policy.ts`(新規)、`packages/domain/src/scoring/*.test.ts`(新規)、`tests/fixtures/scoring-cases.json`(新規)

## 参照
`references/prototype/scoring.ts`（判定・整列・得点式の照合元）、`references/prototype/game.test.ts` 106〜170行（境界・抜け・余分の回帰例）、`docs/design/game-rules.md` 4節（判定表と式）。

## 完了条件
正解100点、50/100ms境界、抜け・余分・空演奏、系列整列のテストが参照実装と一致して通り、判定幅が設定からのみ供給され、採点がUI・音声なしで動く。
