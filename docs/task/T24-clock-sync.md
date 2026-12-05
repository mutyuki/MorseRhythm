---
id: T24
title: "L-10: 時計同期（ClockProbe / ClockModel）と遅延注入を作る"
status: 完了
depends_on: T20
issue: "#54 https://github.com/mutyuki/MorseRhythm/issues/54"
assignee: "Issue Developer"
---
## 内容
`packages/browser-runtime/src/clock/` に `ClockProbe`（t1〜t4の往復標本、`serverMinusClient = ((t2−t1)+(t3−t4))/2`、`rtt = (t4−t1)−(t3−t2)`）と `ClockModel`（低RTT標本群の選択、外れ値除去、推定オフセット・不確かさ・有効期間・`clockModelId`）を実装する。変換式はラウンド開始前に固定し、演奏中に飛び替えない。再同期は問題間だけ行い、長期ドリフトは次ラウンドから反映する。テスト用Transportに片道遅延・上下非対称・ジッター・フレーム落ちを注入できるようにし、`performance.now()` 同士の直接引き算をしない（境界検査＋コードレビュー項目）。RTTが小さいことを誤差0の証拠にせず、不確かさとばらつきを `TimingView` に出す。

依存: T20。WS Transportとサーバーの `ClockReply` が無いと往復標本を取れない。

## テスト項目

  - 正常系: 既知の時計差+一定遅延（往復100ms、対称）→ 推定オフセット誤差が±5ms以内、不確かさ表示が実際の誤差を下回らない。
  - 異常系: 上下非対称（上り20ms/下り180ms）→ 推定誤差が生じ、その値を隠さず `TimingView` に出す（誤差0と表示しない）。
  - 境界: ジッター・外れ値標本を混ぜる → 外れ値が推定から除かれ、低RTT群だけで計算される。標本1件のみ → 不確かさを最大として扱い「同期不足」を返す。
  - 回帰: ラウンド中に再同期要求 → そのラウンドの `clockModelId` と変換式が変わらない。次ラウンドで新しいモデルに切り替わる。
  - 異常系: フレーム落ち注入 → 入力記録の件数・時刻が変わらず、同期推定だけが更新される。

## 変更ファイル
`packages/browser-runtime/src/clock/clock-probe.ts`(新規)、`packages/browser-runtime/src/clock/clock-model.ts`(新規)、`packages/browser-runtime/src/clock/*.test.ts`(新規)、`tests/support/delay-injection.ts`(新規)、`packages/application/src/ports/clock-model.ts`(新規)

## 参照
`docs/design/contracts.md` 6節（往復標本・再同期・ドリフト）、`docs/design/verification.md` 2節（同期の必須検証）、`docs/design/game-rules.md` 4節（補正は開始時刻のみ）。

## 完了条件
既知の時計差と対称遅延で誤差±5ms以内、非対称遅延の誤差が隠されず表示され、ラウンド中に変換式が固定され、外れ値除去と標本不足の扱いがテストで示される。
