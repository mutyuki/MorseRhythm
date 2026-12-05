# ローカル試遊の記録（2026-12-06）

## 目的と範囲

同一LANのローカルHTTPSで、PCホストとスマホ参加者が同じ部屋に入り1戦を完走できるかを確認する。
公開経路・携帯回線・外部デプロイは対象外（T28で承認後に実施）。

## 構成

- 手順: `docs/runbook/local-https.md`（自己署名証明書＋`TLS_KEY_PATH`/`TLS_CERT_PATH`、またはリバースプロキシTLS終端）
- クライアント: PC Chrome（ホスト）／スマートフォン（参加者）
- サーバー: 同一ホストの `apps/server`（`/healthz` はT33既存）
- 音声: PCの共有スピーカー、4/4の accent/weak/countIn

## 実施結果

| 項目 | 結果 | 備考 |
|---|---|---|
| 自己署名HTTPS起動・`/healthz` 200 | 確認済み（ローカル、T27） | 証明書はコミットせず `/tmp`/`.local-tls` |
| PCホスト＋PC参加者の2タブ実 `/ws` 接続 | 確認済み（T36、部屋コード一致・online・HP1000） | 1問完走: ready反映→count_in→RhythmBar→押下→記録1音→採点0点→次ラウンド、HP不変 |
| 片道200ms遅延でも発生時刻基準で100点 | 自動テストで確認（`clock-audio-e2e.test.ts`） | 受信時刻基準の参考値のみ低下 |
| 端末時計+2秒でも得点不変 | 自動テストで確認 | ClockModelオフセット±5ms以内 |
| round_scheduledからのお手本・伴奏・カウント予約 | 自動テストで確認 | countIn 4拍、停止・取消しでノード破棄 |
| soundMap差し替えで拍時刻・強弱不変 | 自動テストで確認 | |
| 診断の実測RTT・offset・同期品質・期限表示 | 実装・API接続まで確認 | 実機の値は未採取 |
| PCホスト＋**スマートフォン**参加者で1戦完走 | **未確認** | 物理スマホ・共有スピーカーがこの環境に無い |
| 実機で入力音が鳴らないこと | **未確認** | 音声出力デバイス無し |
| 切断・復帰・ホスト切断の各1回 | **未確認** | ローカルHTTPS実機で未実施。自動テスト（T21/T23）で規則は確認 |
| 公開経路・携帯回線 | **未検証（対象外）** | T28で承認後に実施 |

## 未検証の明記

この記録は「同一マシンのPC2タブ」と自動テストまでの確認であり、**物理スマートフォン・共有スピーカー・実機聴取・携帯回線・公開経路は未確認**です。検証済みと読み替えないこと。

## 次にユーザーが試す最短手順

1. リポジトリで `mkdir -p .local-tls && openssl req -x509 -newkey rsa:2048 -nodes -days 7 -keyout .local-tls/key.pem -out .local-tls/cert.pem -subj "/CN=<PCのLAN IP>" -addext "subjectAltName=IP:<PCのLAN IP>"`（詳細は `docs/runbook/local-https.md`）。
2. `TLS_KEY_PATH=.local-tls/key.pem TLS_CERT_PATH=.local-tls/cert.pem pnpm --filter @morse/server dev`。
3. `VITE_SERVER_ORIGIN=https://<PCのLAN IP>:3000 pnpm dev:v2`。
4. PCで `https://<PCのLAN IP>:5173/` を開き実端末モード→ホスト→実通信で接続。表示された部屋コードを控える。
5. スマホで同じURLを開き証明書例外を許可→実端末モード→参加者→部屋コード入力→接続→参加→準備完了。
6. PCで音声を有効化→戦闘開始。PCでお手本・伴奏が鳴り、スマホの押下が即時表示されることを確認する。
