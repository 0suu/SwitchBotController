# SwitchBot Controller
## デモ / Demo: https://switchbot-controller.suu31.net/

<p>
  <img src="https://github.com/user-attachments/assets/5a33d24e-edf4-4516-959e-5ae83ae1589a"  width="45%"/>
  <img src="https://github.com/user-attachments/assets/77875e1d-b3d9-42e8-a9dd-1e8936c705c8" width="45%">
</p>

[English README is here](README_en.md)



Electron デスクトップクライアントで SwitchBot Cloud API を操作し、デバイスの状態確認・操作・シーン実行を行うアプリです。React (Vite) + MUI + Redux Toolkit を採用し、英語/日本語 UI に対応しています。

本アプリのコードの約 99% は AI によって自動生成されており、人間による完全な動作確認やコードレビューは行われていません。  
本アプリの利用により、お使いのコンピュータ、SwitchBot デバイス、アカウント、ネットワーク環境などにいかなる不具合・損害が発生した場合でも、作者は一切の責任を負いません。自己責任でご利用ください。

## 主な機能
- デバイス一覧表示と絞り込み、詳細画面でのステータス確認
- デバイスごとの操作パネル（物理デバイスの状態取得、赤外線リモコンのカスタムコマンド実行）
- シーン一覧の取得とワンクリック実行
- API トークン / シークレットの保存・検証、ポーリング間隔やテーマ (light/dark/system)・言語 (en/ja) 設定
- 前回開いていた画面の復元とデバイスステータスの自動ポーリング

## 対応デバイス一覧

[公式 API 仕様](https://github.com/OpenWonderLabs/SwitchBotAPI) とアプリの対応状況は[対応デバイス一覧](DEVICE_SUPPORT_MATRIX.md)で確認できます。

## アプリの使い方（エンドユーザー向け）
1. SwitchBot 公式モバイルアプリから Cloud API の **Open Token** と **Secret Key** を取得します。  
   （「クラウドサービス」→ 開発者向けメニュー。詳しくは SwitchBot の公式ドキュメントを参照してください。）
2. アプリを起動します。
   - パッケージ済みバイナリをお持ちの場合：インストーラ等から通常のデスクトップアプリとしてインストール・起動します。
   - ソースコードから起動する場合は、後述の「開発者向けセットアップ」を参照してください。
3. 画面上部のタブから `Settings` を開きます。
4. **Open Token** と **Secret Key** を入力し、`Validate and Save` ボタンを押します。
   - 検証に成功すると、認証情報がローカルに保存され、アプリから SwitchBot Cloud API にアクセスできるようになります。
   - `Clear Stored Credentials` で保存済みの認証情報を削除できます。
5. 必要に応じて以下を設定します。
   - **Polling Interval**：対象機器の状態を取得する間隔を秒単位で指定します。`0` は定期更新を停止します。初回取得・手動更新・操作後の確認は行います。
   - ウィンドウが非表示の間は定期取得を休止します。表示中は1日10,000回の上限に対し、定期更新分を約7,000回以内に抑えるよう台数に応じて間隔を調整します（最短60秒）。設定画面に実際の間隔と推定回数が表示されます。手動操作や他のアプリの通信は推定に含みません。
   - **Theme**：`Light` / `Dark` / `Follow System`（OS のテーマに追従）。
   - **Language**：`English` / `Japanese`。
6. `Devices` タブを開きます。
   - デバイス一覧からステータスを確認し、詳細画面を開いてより詳細な情報を確認できます。
   - 対応している物理デバイスでは、ON/OFF や位置・モード変更などの操作が可能です。
   - 赤外線リモコンについては、登録済みのカスタムコマンドを UI から実行できます。
7. `Scenes` タブでは：
   - SwitchBot Cloud 上のシーン一覧を取得し、
   - ワンクリックでシーンを実行できます。

## 開発者向けセットアップガイド

### 1. リポジトリのクローンと依存関係のインストール
```bash
git clone https://github.com/0suu/SwitchBotController.git
cd SwitchBotController
npm install
```

### 2. 開発サーバーの起動（ホットリロード）
```bash
npm run dev
```
Vite (renderer) と Electron (main) が並行起動します。  
起動後、Settings 画面から API Token / Secret を登録・検証してください。

開発モードではなく、ビルド済みアプリとして起動したい場合は、先にビルドを行ってから `npm run start` を実行します。
```bash
npm run build
npm run start
```

### 3. テスト
```bash
npm test            # 単体テスト
npm run typecheck
npm run test:coverage
npm run build && npm run test:desktop  # 一時プロファイルでのオフライン起動試験
npm run build:web && npm run test:web  # Webデモの操作・言語復元・外部通信を確認
```

### 4. ビルド & パッケージング
```bash
npm run build       # renderer と main のビルド
npm run package     # 各プラットフォーム向けインストーラを release/ に出力
```
macOS / Linux 向けビルドでは `assets/icon.icns` と `assets/icon.png` が必要です（存在しない場合は独自のアイコンに差し替えてください）。

Electron Builder の設定 (`package.json` の `build` フィールド) により、アプリ ID や配布ターゲット、アイコンなどが制御されます。

依存ライブラリのライセンス一覧は `npm run build:licenses`（`npm run build` 内で自動実行）で `build/licenses/THIRD_PARTY_LICENSES.txt` に生成され、ルートの `LICENSE` と共にインストーラへ同梱されます。依存パッケージを更新した際はこのスクリプトを再実行してください。

### デスクトップ版の更新

Windowsではダウンロード完了後に再起動を案内します。現在のmacOS配布設定では、更新がある場合に[ダウンロードページ](https://github.com/0suu/SwitchBotController/releases/latest)を案内します。Developer ID で署名した macOS ビルドのみ、OS側の更新準備が完了してから再起動を有効にします。

### 5. Cloudflare Pages でのプレビュー (モックモード)
- Git Integration 前提で、renderer 部分だけを静的ホスティングします（Workers/Wrangler でのデプロイは不要です）。
- Cloudflare Pages のビルド設定例:
  - **Build command**: `npm ci && npm run build:web`
  - **Output directory**: `dist`
  - **Preview 環境変数**: `VITE_APP_MODE=mock`（プレビュー環境のみで指定）
- `public/_redirects` に SPA 向けのフォールバック (`/*    /index.html   200`) を配置しています。React Router 等での直リンクアクセスが 200 で配信されます。
- デモには共通の機種定義からサンプルを作成します。検索、照明、リレー、ブラインドなどの操作を試せます。未再現の操作はエラーを表示します。機器の状態は再読み込みで初期化され、言語やテーマなどの設定はブラウザに保存されます。
- 認証情報の入力は不要です。SwitchBot API には接続しません。

任意のブランチを Cloudflare Pages へ手動デプロイする場合は、GitHub Actions の `Deploy Cloudflare Pages` workflow を実行します。
事前に GitHub リポジトリ Secrets として `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を設定してください。
workflow 実行時の `repository` に対象リポジトリ (`0suu/SwitchBotController` など)、`ref` にデプロイしたいブランチ名、`project_name` に Cloudflare Pages のプロジェクト名を指定します。
fork したリポジトリのブランチをデプロイする場合は、`repository` に fork 先 (`user/SwitchBotController` など) を指定します。
Cloudflare Pages 上の preview branch 名を `ref` と分けたい場合は、`pages_branch` を指定します。

## 必要環境
- Node.js 24 推奨（Electron 45 ベース）
- npm
- SwitchBot アカウントの API Token / Secret（アプリ内「Settings」で入力・検証）

## 主要ディレクトリ
- `src/main/` … Electron メインプロセス。SwitchBot API への IPC ハンドラと `electron-store` による設定・認証情報の保存を行います。
- `src/preload/` … コンテキスト分離された bridge (`electronStore` / `switchBotBridge`) を公開します。
- `src/renderer/` … React + Vite フロントエンド。デバイス一覧 / 詳細 / シーン / 設定画面を実装しています。
- `src/api/` … SwitchBot API の型定義とラッパー。

## セキュリティ
APIトークンとシークレットは検証後にElectronの `safeStorage` で暗号化し、この端末に保存します。旧版の設定に両方の値がある場合は、初回読み込み時に自動移行します。OSの保護機能が使用できない場合は移行前のデータを残し、新たな平文保存は行いません。OSのキーチェーンを確認して再試行してください。

旧版では移行後の認証情報を読み込めないため、ダウングレード時は再入力が必要です。以前のバックアップや旧アプリの設定ファイルは自動削除されません。

## ライセンス
ISC License
