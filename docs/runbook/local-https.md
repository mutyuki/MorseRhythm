# ローカルHTTPS/WSS検証

外部公開・契約・デプロイはこの手順に含めない（T28で承認後に実施）。ここでは同一LANの別端末から
`https://` / `wss://` で仮UIと部屋へ入れることだけを確認する。

## 1. 自己署名証明書（リポジトリへコミットしない）

```sh
mkdir -p .local-tls
openssl req -x509 -newkey rsa:2048 -nodes -days 7 \
  -keyout .local-tls/key.pem -out .local-tls/cert.pem \
  -subj "/CN=192.168.1.10" \
  -addext "subjectAltName=IP:192.168.1.10"
```

`.local-tls/` は `.gitignore` 済み。鍵・証明書・トークンをコミットしない。

## 2. サーバーをHTTPS/WSSで起動

```sh
TLS_KEY_PATH=.local-tls/key.pem TLS_CERT_PATH=.local-tls/cert.pem PORT=3000 \
  pnpm --filter @morse/server dev
```

`WSS_BASE_URL` / `VITE_SERVER_ORIGIN` は別端末から見えるホストを指定する:

```sh
VITE_SERVER_ORIGIN=https://192.168.1.10:3000 pnpm dev:v2
```

Vite proxy は `VITE_SERVER_ORIGIN` の scheme を尊重する。`ws://` へ黙ってフォールバックしない。
`/healthz` は T33 の実装をそのまま使う（新設しない）。

## 3. リバースプロキシ方式（基本）

TLS終端をCaddy/nginxに任せる場合は、自己署名またはLAN内CAの証明書を使い、`/ws` を
WebSocketアップグレード付きで `127.0.0.1:3000` へ転送する。Caddy例:

```caddyfile
https://192.168.1.10 {
  reverse_proxy /ws* 127.0.0.1:3000
  reverse_proxy /* 127.0.0.1:3000
  tls .local-tls/cert.pem .local-tls/key.pem
}
```

nginx例: `location /ws { proxy_pass http://127.0.0.1:3000; proxy_http_version 1.1;
proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade"; }`

## 4. 別端末からの確認

1. 端末で `https://<host>:<port>/` を開き、自己署名証明書の例外を手順どおりに許可する。
2. ホスト面で部屋を作成し、別端末の参加者面で同じ部屋コードへ参加する。
3. `wss://` で接続状態が online になり、同じHP・問題・結果が見えることを確認する。
4. 証明書不一致・平文 `ws://` では接続失敗が表示され、平文へ切り替わらないことを確認する。

## 5. 8人負荷試験

サーバー起動後:

```sh
node scripts/load-test/run.ts --url http://127.0.0.1:3000 --clients 8 --rounds 1
```

出力JSONに各ラウンドのHP、submit→resolveのmin/mean/max、配信のばらつき、9人目の
`overflowError: "ROOM_FULL"` が残る。8人は自動クライアントであり、実端末8台の試遊とは別に記録する。

## 6. 公開前の残件

- `/tickets` のレート制限（公開時に追加）。
- 外部公開先の選定・契約・デプロイはT28でユーザー承認後。
