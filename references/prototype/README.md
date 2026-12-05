# プロトタイプの参照コード

2026-12-05に既存版から選んだ純粋なTypeScriptのスナップショット。新構成の実装ではなく、仕様照合・回帰検証のための資料。

| ファイル | 再利用する部分 | そのまま持ち込まないもの |
|---|---|---|
| [morse.ts](morse.ts) | 和文符号表、正規化、譜面、演奏枠 | `pickWords`の5問固定、モジュール定数への依存 |
| [words.ts](words.ts) | 元の100語と分類。初級30語の抽出元 | 難易度選択UI。新構成は初級のみ |
| [scoring.ts](scoring.ts) | 系列整列、50/100ms判定、個人100点換算 | 5問ソロの合計得点を協力戦HPへ流用すること |
| [timing.ts](timing.ts) | `createTimeline`、4拍、お手本直後の入力、共通枠 | `createSongTimeline`は旧モード用で移植対象外 |
| [game.test.ts](game.test.ts) | 変換、分類、境界、抜け・余分、時間枠の回帰例 | 5問・500点という旧テストを新要件とみなすこと |
| [mvp-original.md](mvp-original.md) | 最初の試作の背景 | 旧提案・旧UI。現在の設計に優先しない |

原版は旧`src/lib/`。新構成からここを直接importせず、必要な処理を設計上のパッケージへ移植する。音作り画面、音色編集、旧ノーツ演奏、楽曲データ、旧Svelte画面、生成ビルド、ローカル設定は収録していない。

## テスト

```sh
pnpm --dir references/prototype install --frozen-lockfile
pnpm --dir references/prototype test
```

このテストは通信・ブラウザーを使わない。成功しても協力戦・UI・音声同期が完成したという意味ではない。
