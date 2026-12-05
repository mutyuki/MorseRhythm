---
id: T13
title: "L-05: 戦闘の状態遷移とコマンド処理を作る"
status: 完了
depends_on: T12
issue: "#30 https://github.com/mutyuki/MorseRhythm/issues/30"
assignee: "Issue Developer"
---
## 内容
`packages/application/src/room/` に、`BattleState`（フェーズ: lobby / prepare / question / count / example / perform / collect / resolve / ended）と、コマンド（`StartBattle / PrepareRound / SubmitAttempt / ResolveRound / AcknowledgeResult`）から次状態と効果（予定・通知）を返す純粋な reducer を作る。`StartBattle` は lobby からの1回だけ受理し、開始後は lobby へ戻らない（2回目は `INVALID_PHASE`）。開始条件の判定（人数・ready・音声）はT14が持ち、ここでは受け取った開始コマンドの順序と1回性だけを守る。1ラウンドのHP更新は `ResolveRound` で1回だけ行い、同じ `roundId + revision` の再実行は同じ結果を返してダメージを二重適用しない。フェーズ違反の提出・確定は `INVALID_PHASE` で拒否する。`maxRounds` 到達時の敗北判定と、最終問での勝利優先をT12の関数で行う。終了後（勝利・敗北・`BattleEnded` の各理由）は提出・確定を受け付けない。仮UIにテスト用Driver（参加者の得点を明示注入して1/2/10人で進める）を提供し、実戦操作と分離する。

依存: T12。ダメージ・HP・勝敗のドメイン関数が要る。

## テスト項目

  - 正常系: 10人満点を10ラウンド → 10問目で勝利し、11問目の `PrepareRound` が `INVALID_PHASE`。HPは各問100ずつ減る。
  - 正常系: 2人に100と0を注入 → 個人表示100/0、ダメージ50、HP 950。
  - 境界: `maxRounds = 3` で3問未撃破 → 敗北。最終問でHP 0 → 勝利で終了。
  - 異常系: 同じ `ResolveRound` を2回投入 → HP変化は1回分のみ、結果イベントのIDも同一（重複再生されない）。
  - 異常系: 開始後に再度 `StartBattle` → `INVALID_PHASE` で拒否され、フェーズ・HPが変わらない。終了後の `SubmitAttempt` → 拒否。
  - 回帰: `AcknowledgeResult` は次問の開始時刻を決めない（呼ばなくても次の `PrepareRound` が設定どおり進む）。

## 変更ファイル
`packages/application/src/room/battle-state.ts`(新規)、`packages/application/src/room/commands.ts`(新規)、`packages/application/src/room/reducer.ts`(新規)、`packages/application/src/room/reducer.test.ts`(新規)、`apps/web/src/debug-ui/TestDriverPanel.svelte`(新規)

## 参照
`docs/design/game-rules.md` 2・6節（フェーズ図・開始は1回だけ・受付へ戻らない・HP更新の1回性）、`docs/design/contracts.md` 3節（イベントとrevision）、`docs/design/logic-plan.md` L-05（テスト用Driver）。

## 完了条件
1/2/10人で1戦が最後まで遷移し、開始が1回だけで受付へ戻らず、再実行で二重ダメージが無く、フェーズ違反・終了後の操作が拒否され、テストDriverから得点を注入してHP変化を確認できる。
