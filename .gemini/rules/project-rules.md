# プロジェクト開発規範 (Antigravity Rules)

本プロジェクト「Steam 500円ガチャ」でタスクを実行する際は、以下のルールを遵守してください。

## 1. アーキテクチャの基本制約
- **Zero-Build & Pure Web**: 
  - 本プロジェクトは HTML5, CSS3, Vanilla JavaScript のみで構築されています。
  - Webpack, Vite, React, Tailwind などのビルド環境・フレームワークを追加しないでください。
- **Serverless & Client-Side Logic**:
  - バックエンドサーバーやRDBMS/NoSQLデータベースを前提とする構成に変更しないでください。
  - ガチャの組み合わせ計算は `app.js` のクライアントサイド処理で完結させます。

## 2. セキュリティ & 品質
- **XSS防止**: ゲームタイトルの描画時は必ず `escapeHtml()` を通すこと。
- **外部リンク**: `target="_blank"` を使う場合は必ず `rel="noopener noreferrer"` をセットすること。
- **画像フォールバック**: Steam CDN画像の404対策として `onerror` のフォールバック処理を維持すること。

## 3. スタイリング
- 色の指定は `style.css` の `:root` で定義された CSS 変数（`--steam-blue`, `--card-bg`, `--price-green` 等）を使用すること。

## 4. テスト実行
- コード変更後は必ず `node --test` を実行し、全テストがパスすることを確認すること。

