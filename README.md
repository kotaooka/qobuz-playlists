<div align="center">

<img src="favicon.svg" width="112" alt="">

<h1>Qobuz Playlists</h1>

<p><b>行ったライブのセットリストを Qobuz のプレイリストにして、1 ページにまとめて共有するサイトです（参戦歴）。</b></p>

<p>
<a href="https://kotaooka.github.io/qobuz-playlists/"><b>サイトを開く</b></a> ·
<a href="#プレイリストを追加する"><b>プレイリストを追加する</b></a> ·
<a href="#外部への送信"><b>外部への送信</b></a>
</p>

<p>
<a href="https://github.com/kotaooka/qobuz-playlists/releases/latest"><img src="https://img.shields.io/github/v/release/kotaooka/qobuz-playlists?style=flat&color=1B1B1B" alt="Release"></a>
<img src="https://img.shields.io/badge/GitHub%20Pages-live-1B1B1B?style=flat" alt="GitHub Pages live">
<a href="LICENSE"><img src="https://img.shields.io/github/license/kotaooka/qobuz-playlists?style=flat&color=1B1B1B" alt="License"></a>
</p>

<p>
<img src="docs/screenshot-375-dark.png" alt="スマホでの表示（ダーク）" width="280">
<img src="docs/screenshot-1280-light.png" alt="PC での表示（ライト）" width="520">
</p>

</div>

公演日の新しい順に、年ごとに区切って並びます。各プレイリストは Qobuz 公式の埋め込みプレーヤーで表示され、その場で試聴でき、「Listen on Qobuz」から全曲を聴けます。

PC・タブレット（幅 768px 以上）では、左に公演日の半券が付いたチケットの形で、最初からプレーヤーが出ます。スマホでは通信を減らすため、公演がチケットの形で並び、右の半券の「試聴」を押した公演だけプレーヤーが開きます。押してからすぐ開くよう、ページを開いて落ち着いたところで、プレーヤーの共通部分（約 550 KiB）を先に読み込んでおきます（データ節約の設定がオンのときは読み込みません）。半券に指が触れた時点で、その公演のプレーヤーの読み込みを始めます。

## プレイリストを追加する

1. Qobuz でプレイリストを公開し、共有メニューから URL をコピーする（`https://open.qobuz.com/playlist/数字` の形）
2. このリポジトリの [Issue を新しく作る](https://github.com/kotaooka/qobuz-playlists/issues/new?template=0-add-playlist.yml) で「プレイリストを追加」を選ぶ
3. 「共有 URL」「タイトル」「公演日」を入れて作成する（公演日は `2024-02-14` の形。`2024/2/14` でも可）

数分でサイトに公開され、Issue に「公開しました」とコメントが付いて閉じます。URL の形が違う・タイトルが空・公演日が暦に無い日・同じプレイリストがすでにある、のときは追加されず、理由がコメントされます。Issue を編集して直すと、もう一度試します。公開だけに失敗したときはその旨がコメントされ、Issue は開いたままになります。

- 追加の処理が動くのは、リポジトリの持ち主が立てた Issue のときだけです
- 1 件ずつ順に処理します。短い間に 3 件以上続けて立てると、待っている 1 件が取り消されることがあります（GitHub の同時実行の決まり）。コメントが付かないときは、その Issue を編集して保存し直すと試し直します
- 受け付ける URL：`open.qobuz.com/playlist/…`・`play.qobuz.com/playlist/…`・`widget.qobuz.com/playlist/…`

## タイトルや公演日を直す・消す

`playlists.json` を GitHub 上で直接編集します（ファイルを開いて鉛筆のボタン → 直して「Commit changes」）。main に入ると数分でサイトに反映されます。

```json
{
  "version": 1,
  "playlists": [
    { "id": "68427546", "title": "アーティスト - ツアー名 - 会場", "date": "2026-02-14" }
  ]
}
```

- `id`：URL の末尾の数字、`date`：公演日（並び順に使う。新しい日付ほど上。同じ日なら先に書いたものが上）
- 消すときは、その `{ … }` の行と、前後のカンマを消します

## 制限

- プレイリスト名は自動では取得しません。Qobuz には一般向けの公式 API が無く、共有ページは robots.txt で機械からの読み取りが禁止されているため、Issue で手入力します
- プレーヤーの表示（ジャケット・曲目・試聴）は Qobuz のウィジェットのままで、見た目は変えられません。ウィジェットの見出しには今の曲が出ます

## 外部への送信

このサイトを見ると、見る人のブラウザが次に接続します。サイト自体はデータを集めません。

| 接続先 | 理由 |
|---|---|
| widget.qobuz.com ほか Qobuz | 埋め込みプレーヤーの表示と試聴 |
| fonts.googleapis.com・fonts.gstatic.com | 書体（Outfit、M PLUS 2）の読み込み |

右上のボタンで選んだ表示（自動／ライト／ダーク）は、見る人のブラウザ（localStorage）にだけ保存します。

## ライセンス

MIT（[LICENSE](LICENSE)）。書体の Outfit と M PLUS 2 は SIL Open Font License 1.1 で、Google Fonts から配信されます。

このサイトは個人で作っているもので、Qobuz 公式とは関係ありません。

## 開発者向け

[docs/development.md](docs/development.md)
