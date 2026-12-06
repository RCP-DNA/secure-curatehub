# 設計書 — 公開サイト

- 作成日: 2026-11-02
- 最終更新: 2026-11-08

4媒体を一画面で扱う追加構想は[制作・配信管理CMS設計案](multimedia-cms-design.md)にまとめた。以下の既存配信計画に対する追加案であり、CMSとYouTube連携は未実装。

## 1. 全体構成

```mermaid
flowchart TD
  A[AIエージェント] -->|ブランチ作成とMarkdown下書き| B[GitHub PR]
  B -->|CI: hugo build| C{サイト運営者が確認}
  C -->|差し戻し| A
  C -->|main へマージ| D[GitHub Actions: build]
  D -->|wrangler deploy| E[Cloudflare Workers Static Assets]
  E --> F[www.example.com]
  D -->|デプロイ成功後| G[X 投稿ジョブ]
  A -->|note用の原稿| H[サイト運営者が note で下書きを作り手動で公開]
```

### 1.1 現在の実装

2026-11-08にBlowfishテーマを採用。Hugo 0.169.0で記事一覧・本文・カテゴリ・紹介ページを生成する。記事画像を一覧と記事背景に利用し、背景は下に向かって薄くなる。以前の独自テンプレートは `docs/archive/initial-site/` に保存した。`scripts/preview-site.sh` は下書きを含むローカルプレビュー専用で、通常ビルドは下書きを除外する。公開・配信の自動化はこれから整備する。

## 2. コンポーネント

| コンポーネント | 内容 |
|---|---|
| Hugo | 静的サイトジェネレーター。`hugo` で `public/` に出力する |
| Wrangler | Cloudflare公式のCLI。`wrangler deploy` で `public/` をアップロードする |
| Cloudflare Workers Static Assets | 静的ファイルを配信する。Workerスクリプトは使わない |
| GitHub Actions | PRでビルドを確認し、mainへのマージでデプロイとX投稿を行う |
| X API v2 | `POST /2/tweets` で告知を投稿する |

## 3. `wrangler.jsonc`（案）

```jsonc
{
  "name": "security-notes",
  "compatibility_date": "2026-11-02",
  "assets": {
    "directory": "./public",
    "not_found_handling": "404-page"
  },
  "routes": [
    { "pattern": "www.example.com", "custom_domain": true }
  ]
}
```

- 静的サイトだけなら `main`（Workerスクリプト）は不要（出典: Workers Best Practices）
- `not_found_handling: "404-page"` は、Hugoが出力する `404.html` を使うための設定

## 4. DNSとドメイン

### 4.1 方針

1. `example.com` のネームサーバーをCloudflareに移す（フルセットアップ）
2. `www.example.com` は、WorkerのCustom Domainとして設定する

### 4.2 Custom DomainとDNSレコード（公式ドキュメントで確認済み）

- Custom Domainを追加すると、CloudflareがDNSレコードとSSL証明書を自動で作る。手動でCNAMEを作る必要はない
- Custom Domainは「既にCNAMEレコードがあるホスト名」には作れない。`secure` のCNAMEが既にあれば、先に削除する
- 自動で作られたDNSレコードは、DNSの一覧に読み取り専用のproxiedレコードとして表示される
- 手動のCNAMEでWorkerにつなぐ方法は、Workers Custom Domainの公式手順にはない。そのためこの設計では使わない
- Custom Domainを使うには、Cloudflareで有効なゾーン（`example.com`）が必要
- 出典: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/

### 4.3 ドメイン構成

| ホスト名 | 用途 | 管理方法 |
|---|---|---|
| example.com | 既存の用途（現状のまま。内容は未確認） | 移行時に既存レコードをそのまま引き継ぐ |
| www.example.com | このプロジェクトのサイト | Workers Custom Domain（自動作成） |
| MX、TXT（SPF、DKIM、DMARC） | 既存のメール | 移行前に必ず確認して引き継ぐ |

## 5. CI/CD

| ワークフロー | トリガー | 処理 |
|---|---|---|
| build | `pull_request` | Hugoでビルドし、エラーがないか確認する |
| deploy | `push`（main） | Hugoでビルドし、`wrangler deploy` を実行する |
| x-post | deployの成功後 | 新しい記事のタイトルとURLをXに投稿する |

### 5.1 noteへの配信

エージェントはnoteに貼り付ける原稿をローカルファイルとして用意する。サイト運営者がnoteの編集画面で下書きを作成し、画像・見出し・リンクを確認して手動で公開する。noteの下書き作成・公開をGitHub Actionsから実行しない。

note proと公式API・有料連携サービスは費用負担を避けるため採用しない。非公式APIや自動ログインも使わず、note用API認証情報の管理機構は設けない。[費用と判断理由](project-overview.md#52-note)を参照。

実装順と記事制作・配信の詳細は[プロジェクト開始計画](project-start-plan.md)に従う。

## 6. 秘密情報の管理

| 名前 | 保存先 | 権限・注意点 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | GitHub Secrets | Workers Scriptsの編集権限だけを付ける。Custom Domainを変更するときだけ、ゾーンに対する Workers Routes Write を追加する |
| `CLOUDFLARE_ACCOUNT_ID` | GitHub Secrets（またはVariables） | 秘密情報ではないが、まとめて管理する |
| X OAuth 2.0 のクライアントIDとシークレット、リフレッシュトークン | GitHub Secrets | 投稿には `tweet.read`・`tweet.write`・`users.read`、リフレッシュトークン取得には `offline.access` を使用する。更新後の認証情報を次回へ安全に引き継ぐ保存方法・権限と並行実行の排他を、X実装前に確定する |

- 出典（権限）: https://developers.cloudflare.com/workers/authorization/workers/

### 6.1 X認証の参照資料

[公式の権限対応表](https://docs.x.com/fundamentals/authentication/guides/v2-authentication-mapping)、[認証とリフレッシュトークン](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code)を参照。

## 7. 学習と記事制作の設計

学習台帳は `docs/study/learning-tracker.md`、未整理の学習メモはGit対象外の `.private-study/` に置く。元の実務記録は運用リポジトリに保持し、公開用に一般化した内容だけを `content/posts/` に置く。編集用原稿は `editorial/x/`・`editorial/note/` を初期配置案とし、公開ビルドには含めない。

実務をシラバスに対応付け、知識の補強と問題演習を経て記事化する。学習順、公開承認、告知の重複防止・再試行、段階ごとの受入条件は[開始ノート](project-start-plan.md)を参照。

## 8. 変更履歴

| 日付 | 内容 |
|---|---|
| 2026-11-02 | 初版作成 |
| 2026-11-05 | noteの非採用理由・手動公開範囲、学習と記事制作の設計を追加。X投稿の権限記述を補正 |

- 2026-11-05: ローカル実装の範囲、テンプレート構成と下書きの扱いを記録。
