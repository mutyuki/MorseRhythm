---
id: T26
title: "L-10: 同期・遅延の診断UIと「受信時刻で採点しない」検証を作る"
status: 完了
depends_on: T25
issue: "#59 https://github.com/mutyuki/MorseRhythm/issues/59"
assignee: "Issue Developer"
---
## 内容
仮UIの診断面に、同期標本（t1〜t4・RTT）・推定オフセットと不確かさ・時刻表（カウント/お手本/入力の開始終了）・伴奏計画の予約状態・提出期限・確定ID・除外理由・戦闘終了理由（`all_players_disconnected` / `host_disconnected`）・エラーを表示する。人工遅延（片道・非対称・ジッター）をスライダーで注入できるテスト操作を置き、実戦操作と分離する。同じ演奏を「遅延なし」と「片道200ms遅延」で送り、採点結果が変わらないこと（発生時刻基準）と、受信時刻基準で計算した場合の見かけの誤差を並べて表示する。`RoundView` のバーは時刻表から描画し、遅延注入でバーの時刻がずれないことを確認する。

依存: T25。commit 済みの時刻表と予約が無いと比較できない。

## テスト項目

  - 正常系: 片道200ms遅延を注入して正解時刻の入力を送信 → 得点100のまま。受信時刻基準の参考値は大きくずれて表示される（採点には未使用）。
  - 正常系: 診断面にRTT・不確かさ・時刻表・伴奏の予約状態・期限・確定IDが出て、値がシナリオの注入値と一致する。
  - 境界: 非対称遅延（上り20/下り180）→ 推定誤差が表示され、「誤差0」と表示されない。
  - 異常系: 遅延中に締切を過ぎた提出 → 遅着として拒否され、得点が遅延分だけ良くならない。ホスト切断と全員切断の終了理由が別の値で表示される。
  - 回帰: 診断表示のON/OFFで採点・HP・進行が変わらない（表示専用であることの確認）。

## 変更ファイル
`apps/web/src/debug-ui/DiagnosticsPanel.svelte`、`apps/web/src/debug-ui/DelayControls.svelte`(新規)、`apps/web/src/debug-ui/DiagnosticsPanel.test.ts`(新規)、`tests/scenarios/latency-scoring.test.ts`(新規)

## 参照
`docs/design/verification.md` 3節（L-10の本人操作と期待結果・ホスト切断の表示）、`docs/design/contracts.md` 6節（受信時刻で採点しない）、`docs/design/logic-plan.md` L-10（発生時刻と受信時刻の誤差比較）。

## 完了条件
片道200ms遅延でも採点が変わらず、受信時刻基準との差が診断に表示され、非対称遅延の誤差が隠されず、終了理由2種が区別され、診断表示の有無でゲーム結果が変わらない。
