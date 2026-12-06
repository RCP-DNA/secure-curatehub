# 手順書 — 公開サイト

- 作成日: 2026-11-02
- 最終更新: 2026-11-05
- 実施状況: 2026-11-05にこのMacへのHugo 0.169.0導入とローカル表示確認まで完了。DNS移行・Workers公開・GitHub Actionsは未実施。
- 実施順: 以下の章順は操作の参照用です。着手は[プロジェクト開始計画](project-start-plan.md)の順序で行い、ローカルのサイト確認後にDNS・公開基盤を整備します。note APIの契約・設定は行いません。

## 1. ネームサーバーをCloudflareに移す

1. Cloudflareダッシュボードで `example.com` をサイトとして追加する（フルセットアップ）
2. 自動で読み込まれたDNSレコードを、今のDNSと1件ずつ照合する。特に次のレコード
   - MX（メールの受信先）
   - TXT（SPF、DKIM、DMARC、各種サービスのドメイン認証）
   - 既存のA/AAAA/CNAME（`example.com` 本体などで使っているもの）
3. 漏れているレコードを手で追加する
4. DNSSECが有効な場合は、ネームサーバーを変える前に、今のレジストラ側でDNSSECを無効にする。Cloudflareでゾーンが有効になってから、DNSSECを有効にし直す
5. レジストラ（`[レジストラ名: 未確認]`）の管理画面で、ネームサーバーをCloudflareが指定した2つに変える
6. Cloudflareでゾーンが Active になるのを待つ
7. メールの送受信とWebの表示を確認する

- 出典: https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/

## 2. Hugoのインストール（Mac）

```bash
brew install hugo  # このMacでは導入済み。別の環境で未導入の場合のみ
hugo version       # 動作確認済みの版は .hugo-version を参照
```

- 出典: https://gohugo.io/installation/macos/

## 3. ローカルでの確認

```bash
cd <this-repository>
./scripts/preview-site.sh  # 下書きを含めて http://localhost:1313/ に表示
# 終了は Ctrl+C
hugo                      # 下書きを除いた通常ビルド。public/ に出力
```

プレビューで[トップページ](http://localhost:1313/)と[下書き記事](http://localhost:1313/posts/tls-certificate-warning/)を確認する。プレビューは127.0.0.1にのみバインドし、外部ネットワークへ公開しない。通常ビルドとプレビューの違いは、下書きを含めるかどうか。

## 4. Workersのセットアップとデプロイ

1. リポジトリ直下に `wrangler.jsonc` を作る（内容は [設計書](design.md) の3章）
2. 初回は手元からデプロイする

```bash
npx wrangler login
hugo
npx wrangler deploy
```

3. `routes` に `custom_domain: true` を書いてあれば、初回のデプロイで `www.example.com` のCustom DomainとDNSレコードが作られる（ゾーンがActiveになっていることが前提）
4. https://www.example.com を開いて表示を確認する

- 出典: https://developers.cloudflare.com/workers/static-assets/
- 出典: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/

## 5. GitHub Actionsのセットアップ

### 5.1 APIトークンを作る

1. Cloudflareダッシュボード → My Profile → API Tokens → Create Token
2. テンプレート「Edit Cloudflare Workers」を使い、アカウントとゾーンを `example.com` に絞る（テンプレートに含まれる権限の範囲は、作成時に画面で確認する: 未確認）

### 5.2 GitHub Secretsに登録する

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

### 5.3 ワークフローの例（`.github/workflows/deploy.yml`）

```yaml
name: deploy
on:
  pull_request:
  push:
    branches: [main]

jobs:
  build-deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          submodules: recursive
          fetch-depth: 0
      - name: Install Hugo
        run: |
          HUGO_VERSION=0.169.0
          curl -sLo hugo.tar.gz "https://github.com/gohugoio/hugo/releases/download/v${HUGO_VERSION}/hugo_extended_${HUGO_VERSION}_linux-amd64.tar.gz"
          tar -xzf hugo.tar.gz hugo
          sudo mv hugo /usr/local/bin/
      - run: hugo --minify
      - name: Deploy
        if: github.event_name == 'push' && github.ref == 'refs/heads/main'
        uses: cloudflare/wrangler-action@v3
        with:
          apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          command: deploy
```

- Hugo 0.169.0 は、2026-11-02時点でGitHubに公開されている最新リリース
- `cloudflare/wrangler-action@v3` の最新のメジャーバージョンは未確認
- 出典: https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/
- 出典: https://gohugo.io/host-and-deploy/

## 6. 変更履歴

| 日付 | 内容 |
|---|---|
| 2026-11-02 | 初版作成 |
| 2026-11-05 | 開始計画に沿った実施順と、note API設定が対象外であることを追記 |

- 2026-11-05: Hugo導入・ローカル画面確認を完了。下書き用プレビュー起動手順を追加。公開処理は未実施。
