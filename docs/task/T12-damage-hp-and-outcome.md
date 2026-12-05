---
id: T12
title: "L-05: 有理数のダメージ蓄積・HP・勝敗判定を作る"
status: 完了
depends_on: T10
issue: "#23 https://github.com/mutyuki/MorseRhythm/issues/23"
assignee: "Issue Developer"
---
## 内容
`packages/domain/src/battle/` に、整数得点の合計と分母（有効参加者数）を保持する有理数型と、`damage = Σscore_i / N`、`nextHp = max(0, hp − damage)`、勝利（HP 0、最終問でも勝利優先）・敗北（`completedRounds >= maxRounds` かつ HP > 0）を実装する。HPは各ラウンドの整数得点合計と分母で正確に減算し、丸めたダメージを累積しない（内部単位に公開契約を依存させない）。`N = 0` は0除算せず `NO_ELIGIBLE_PLAYERS` を返し、通常敗北へ読み替えない。表示用の丸め（小数第1位など）は別関数にし、勝敗判定と分ける。`20` と `1000` は設定スナップショットからのみ取る。

依存: T10。個人得点（0〜100）がダメージの入力。

## テスト項目

  - 正常系: 1人100 → damage 100。2人100/100 → 100、100/0 → 50、80/60 → 70。10人100 → 100。
  - 境界: 3ラウンドで各 1/3 ダメージ（1人33点ずつ等）→ 累積がちょうど1で、丸め累積のずれが出ない。
  - 正常系: 満点10ラウンド → HP 0・勝利。`maxRounds = 3` のfixtureで3問未撃破 → 敗北。20問目でHP 0 → 勝利（敗北より優先）。
  - 異常系: N = 0 → `NO_ELIGIBLE_PLAYERS`、HPは変化せず、敗北イベントを出さない。HPが0未満 → 0でclamp。
  - 回帰: 勝利後に追加ダメージを適用 → `INVALID_PHASE` で拒否され、HPが変わらない。

## 変更ファイル
`packages/domain/src/battle/fraction.ts`(新規)、`packages/domain/src/battle/damage.ts`(新規)、`packages/domain/src/battle/hp.ts`(新規)、`packages/domain/src/battle/outcome.ts`(新規)、`packages/domain/src/battle/*.test.ts`(新規)

## 参照
`docs/design/game-rules.md` 5・6節（ダメージ式・分数累積・勝敗優先の正本）、`docs/design/verification.md` 2節（1/2/10人・HP下限・0除算）。

## 完了条件
1/2/10人のダメージ表、分数累積、最終問の勝利優先、0人時のエラー、勝利後の追加攻撃拒否のテストが通り、`20`/`1000` の直書きが無い。
