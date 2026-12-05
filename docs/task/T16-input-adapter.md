---
id: T16
title: "L-07: ブラウザー入力アダプターを作る"
status: 完了
depends_on: T15
issue: "#41 https://github.com/mutyuki/MorseRhythm/issues/41"
assignee: "Issue Developer"
---
## 内容
`packages/browser-runtime/src/input/` に、`pointerdown/up/cancel`、`keydown/keyup`、`blur`、`visibilitychange` を正規化して `InputEdge`（sequence・press/release/cancel・端末単調時刻・所有者・時刻取得品質）を生成するアダプターを作る。1人につき同時保持は1つ（`pointerId` またはキーを所有者にし、別指の押下・解放を混ぜない）。キーリピート、重複解放、別所有者からの解放を無視し、`pointer capture` と window 側の解放検出でボタン外解放を拾う。`pointercancel / blur / visibilitychange` では保持解除とキャンセル記録を残し、通常解放と区別する（キャンセルを正解入力に変換しない）。入力枠終了時に開いている保持は枠末尾で切り、必ず解除する。記録はイベントハンドラー内で即時に行い、描画・通信の完了を待たない。`click` は採点に使わない。お手本フェーズ中の入力は採点対象に入れない（発生時刻とepochで後段が弾く）。

依存: T15。演奏フェーズとリズムバーが仮UIにあり、入力の記録先が要る。

## テスト項目

  - 正常系: pointerdown→pointerup → press/releaseが1件ずつ、`sequence` が昇順、開始・保持時間が正しい。
  - 境界: 押下中に別指で押す → 2件目は無視され、保持は1つのまま。解放が2回来る → releaseは1件のみ。
  - 異常系: キーリピート連打 → pressは1件のみ。`pointercancel` → cancelが記録され、releaseとして扱われない。
  - 正常系: ボタン外で解放（window側で捕捉）→ releaseが記録され、保持状態が残らない。`visibilitychange`（hidden）→ 保持解除＋cancel。
  - 回帰: 枠終了時に保持中 → 枠末尾の時刻で切り、次の枠へ持ち越さない。rAFを止めても記録時刻・件数が変わらない。

## 変更ファイル
`packages/browser-runtime/src/input/input-adapter.ts`(新規)、`packages/browser-runtime/src/input/pointer-source.ts`(新規)、`packages/browser-runtime/src/input/keyboard-source.ts`(新規)、`packages/browser-runtime/src/input/*.test.ts`(新規)、`tests/support/dom-events.ts`(新規)

## 参照
`docs/design/contracts.md` 7節（入力アダプターの規則）、`docs/design/verification.md` 2節（repeat/別指/pointercancel/枠末尾）、`docs/design/game-rules.md` 3節（お手本直後の入力枠）。

## 完了条件
repeat・別指解放・pointercancel・ボタン外解放・タブ非表示・枠末尾の各テストが通り、アダプターが採点・HPに触れず、押下開始と解放を別々に記録する。
