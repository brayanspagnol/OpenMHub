<div align="center">
  <img src="app/assets/icon.svg" width="96" alt="OpenMHub のロゴ">
  <h1>OpenMHub</h1>
  <p><strong>MCHOSE のマウス、キーボード、ヘッドセット向けの非公式オープンソース Linux 設定ツール。</strong></p>
  <p>
    <a href="https://github.com/brayanspagnol/OpenMHub/releases/latest"><img alt="最新リリース" src="https://img.shields.io/github/v/release/brayanspagnol/OpenMHub"></a>
    <a href="LICENSE"><img alt="MIT ライセンス" src="https://img.shields.io/github/license/brayanspagnol/OpenMHub"></a>
    <img alt="プラットフォーム: Linux" src="https://img.shields.io/badge/platform-Linux-blue">
  </p>
  <p><a href="README.md">English</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.pt-PT.md">Português (Portugal)</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.it.md">Italiano</a> · <a href="README.ru.md">Русский</a> · <a href="README.zh-CN.md">简体中文</a> · <strong>日本語</strong></p>
</div>

![OpenMHub のホーム画面](docs/screenshots/home.png)

OpenMHub は、MCHOSE 公式アプリ M HUB が Windows で行っていることを Linux で行います。各デバイスのバッテリー残量と接続状態を表示し、デバイス本体に保存された設定を変更します。

> **非公式：MCHOSE とは提携しておらず、MCHOSE による後援や承認も受けていません。** MCHOSE および M HUB は、その所有者の商標です。OpenMHub は M HUB と同じ HID コマンドを送信します。ファームウェアの更新は意図的に対象外としているため、更新には公式アプリを使用してください。

| マウスのボタン | マウスの DPI |
|---|---|
| ![ボタンの割り当て](docs/screenshots/mouse-buttons.png) | ![DPI ステージ](docs/screenshots/mouse-dpi.png) |
| **デバイスの概要** | **キーボードのライティング** |
| ![バッテリーと接続の概要](docs/screenshots/mouse-overview.png) | ![ライティングエフェクト](docs/screenshots/keyboard-lighting.png) |

## 機能

- **すべてのデバイス**：バッテリー残量、充電状態、スリープ状態、有線または 2.4G 接続、ファームウェア、公式の製品画像。M HUB と同様に、Bluetooth 接続のデバイスにはアクセスできません。
- **マウス**：ボタンの割り当て、DPI ステージ、ポーリングレートとパフォーマンス設定、マクロ、工場出荷時設定へのリセット。
- **キーボード**：ライティングとキーごとの色、3 レイヤーでのキー割り当て、マクロ、スリープタイマー、Top Speed、Mac モード、Win キーロック。
- **ヘッドセット**：サウンドモード、ヘッドセットに保存された EQ、ライト、自動電源オフ、音声ガイダンスの音量。Audio タブでは PipeWire を通じて、M HUB のプリセットを備えた 10 バンドイコライザー、低音、ブリリアンス、ボイス、バーチャル 7.1 サラウンド、音量の均一化、さらにマイクのモニタリング、明瞭度、レベルの均一化、ノイズ低減を利用できます。
- **その他**：デバイスごとに 6 つのプロファイル（JSON でエクスポート可能）、キーボードとマウスのテストツール、バッテリー残量を表示するトレイアイコンとバッテリー低下通知、システム起動時の自動起動、ライトテーマとダークテーマ。

アプリの表示言語は英語、ブラジルポルトガル語、スペイン語、フランス語です。

## 対応デバイス

| デバイス | USB ID | 状態 |
|---|---|---|
| G3 V2 マウス（有線および 2.4G レシーバー） | 3837:418c, 3837:4245 | すべて対応 |
| A5 V3 マウス（有線および 2.4G レシーバー） | 3837:4022, 3837:100b, 3837:100a | DPI、ポーリングレート、デバウンス、スリープ、ボタン割り当て。マクロは未対応、1K レシーバーは未テスト |
| UT98 / G98 V2 キーボード（2.4G ドングルおよび有線） | 41e4:2004, 41e4:2203 | すべて対応 |
| X9 ヘッドセット | 3837:6045 | バッテリーとサウンドモードはユーザーが確認済み、ライトは未検証 |
| V9 PRO ヘッドセット | 291d:385d, 0d8c:0343 | バッテリー、ファームウェア、サウンドモード、オーディオタブを検証済み |
| G9 PRO、S9 PRO、V9 ヘッドセット（V9 PRO と共通のドングル） | 291d:385d | 未検証 |
| V9 TURBO、V9 TURBO+ ヘッドセット | 3837:600d, 3837:600a | 未検証 |
| V9 PRO 2、R9 ヘッドセット | 3837:6011, 3837:6013 | 未検証 |
| V9 TURBO+ 充電ベース（ライト） | 3837:6008 | 未検証 |

その他の MCHOSE デバイスも製品画像付きで表示されますが、誰かがドライバーを追加するまで、バッテリー残量の表示や設定の変更はできません。未検証のデバイスをお持ちの場合は、issue を作成して動作する機能を教えてください。

## インストール

glibc ベースのディストリビューション（Arch、Debian、Ubuntu、Fedora、openSUSE…）であれば、x86-64 でも ARM でもクイックインストールできます：

```sh
f=$(mktemp) && curl -fLo "$f" https://github.com/brayanspagnol/OpenMHub/releases/latest/download/OpenMHub-Installer.run && sh "$f" --yes
```

インストーラーは、udev ルール（root 権限なしでアプリを動かすため）と、必要に応じて Electron 42 をインストールするためにパスワードを求めます。Electron は、Arch ではリポジトリから、それ以外では SHA-256 で検証した公式ビルドを入れます。その他のファイルはすべてホームフォルダーに置かれます。[最新リリース](../../releases/latest)から `OpenMHub-Installer.run` をダウンロードし、ダブルクリックして実行することもできます。更新するには新しいバージョンのインストーラーを実行し、アンインストールするにはもう一度実行して「Uninstall」をクリックします。

Debian、Ubuntu、Fedora、openSUSE では、[最新リリース](../../releases/latest)の `.deb` および `.rpm` パッケージも使えます。これらには Electron が含まれています：

```sh
sudo apt install ./openmhub_*_amd64.deb        # Debian, Ubuntu
sudo dnf install ./openmhub-*.x86_64.rpm        # Fedora
sudo zypper install ./openmhub-*.x86_64.rpm     # openSUSE
```

インストール後は、アプリケーションメニューから「OpenMHub」を開くか、`mhub-linux` を実行します。ウィンドウを閉じてもアプリはトレイに残るため、バッテリーの監視は続きます。トレイには StatusNotifierItem ホスト（waybar の `tray`、KDE、または GNOME 拡張機能）が必要です。

## コントリビュート

ソースからの実行、デバイスの追加、リリースの作成については [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)（英語）を参照してください。変更履歴は [CHANGELOG.md](CHANGELOG.md) にあります。

コードの大部分は、メンテナーの指示のもと、AI コーディングアシスタント（Claude）の助けを借りて書かれました。デバイスのプロトコルは、MCHOSE 自身の設定ツールを調べて得たものです。おかしな点があればお知らせください。

## ライセンス

ソースコードは [MIT ライセンス](LICENSE)で提供されています。ただし、次のものは対象外です：

- **製品画像** © MCHOSE：同梱していません。アプリは M HUB と同様に、MCHOSE の CDN から画像をダウンロードしてキャッシュします。
- **MiSans フォント**（`app/renderer/assets/fonts/`）© Xiaomi、MiSans フォントライセンスに基づきます。
- **サラウンド用の頭部モデル**：MIT KEMAR（Bill Gardner、Keith Martin、MIT Media Lab、1994 年）。サラウンドを初めてオンにしたときに sofacoustics.org からダウンロードされます。

権利者の方で、これらのいずれかの削除を希望される場合は、issue を作成してください。
