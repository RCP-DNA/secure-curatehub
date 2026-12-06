# Hugoテーマのローカル比較

作成日: 2026-11-08。Blowfish、Clarity、Newsroomの実物を、同じ下書き記事と仮のサイト名で比較する。ページ内の「大きく開く」から元のサイズで閲覧できる。

- 比較一覧: http://localhost:1317/
- Blowfish: http://localhost:1314/ と http://localhost:1314/posts/tls-certificate-warning/
- Clarity: http://localhost:1315/ と http://localhost:1315/posts/tls-certificate-warning/
- Newsroom: http://localhost:1316/ と http://localhost:1316/posts/tls-certificate-warning/

すべて127.0.0.1でのみ待ち受ける。停止していたらプロジェクトのルートで `./scripts/preview-themes.sh` を実行する。ポートが他のプロセスで使われている場合、スクリプトは既存プロセスを停止しない。実行時のエラーは `.theme-previews/*.log` を確認する。

## 比較の条件

- `.theme-previews/` に3つの独立したHugoサイトと各テーマのコピーを配置し、Gitでは追跡しない。ダウンロード元のLICENSEは各テーマのコピーに含まれる。比較後、Blowfishを正式なローカルサイトに採用した。
- テーマの取得元・取得時コミット: [Blowfish](https://github.com/nunocoracao/blowfish) `a597518`、[Clarity](https://github.com/chipzoller/hugo-clarity) `970be88`、[Newsroom](https://github.com/onweru/newsroom) `983eb56`。いずれもMITライセンスとして配布されている。
- 各サイトの記事本文は作成時点の本プロジェクトの下書きコピー。比較しやすくするため、3つのコピーのfront matterに同じ記事概要を追加した。元記事を編集してもコピーには自動反映されない。
- Newsroomは記事概要のHTMLを途中で切った際のレイアウト崩れを比較用テンプレートで修正。緑の画像はテーマ付属の仮画像で、特定の組織のブランド画像ではない。ClarityはHugoの開発プレビューでソースマップとCSS検証値が不一致になりスタイルが拒否されるため、比較用コピーだけソースマップを無効化した。2026-11-08にBlowfishの採用を決定。
- テーマ間の日付・メニュー・カテゴリの見た目には初期設定の差が残る。日本語表示、アクセシビリティ、デザイン・ブランド調整は採用後に改めて検証する。ClarityとNewsroomは現在のHugoで非推奨APIの警告が出るため、将来のHugo更新時の対応も確認する。

この比較データはローカルの `.theme-previews/` にのみ存在し、Gitで別の環境に複製されない。削除した場合は、上記の取得元からテーマと比較用設定を再作成する必要がある。比較サーバーが停止するとURLは表示できない。

## 採用決定

2026-11-08にBlowfishを採用。比較時の背景表現を正式なローカルサイトへ反映した。証明書の記事画像は仮画像で、公開前に確認する。正式サイト用テーマは `themes/blowfish/` に格納し、MITライセンスを同梱した。
