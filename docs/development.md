# 開発者向け

## 構成

| ファイル | 中身 |
|---|---|
| `index.html`・`style.css`・`app.js` | 一覧ページ（ビルドなし。`app.js` が `playlists.json` を読んで並べる） |
| `version.js` | 版番号（ここだけに書く） |
| `playlists.json` | 載せるプレイリスト（形式は README） |
| `favicon.svg` | アイコンの元。`favicon-32.png`・`apple-touch-icon.png`・`og.png` は `npm run og` で作り直す |
| `scripts/add-playlist.mjs` | Issue の本文を読んで `playlists.json` に足す（依存なし） |
| `.github/ISSUE_TEMPLATE/0-add-playlist.yml` | 「プレイリストを追加」のフォーム（ラベル `playlist` が付く） |
| `.github/workflows/add-playlist.yml` | 持ち主の `playlist` の Issue を処理する。add（足して main に push）→ deploy（`pages.yml` を呼んで公開）→ report（コメントして閉じる） |
| `.github/workflows/pages.yml` | main への push で GitHub Pages に公開する |
| `.github/workflows/release.yml` | `version.js` の番号の Release が無ければ作る |
| `.github/workflows/ci.yml` | PR でテストを走らせる |
| `.github/workflows/security.yml` | 秘密情報の漏れ・依存の脆弱性の検査 |
| `SPEC.md`・`design/` | 仕様とデザインの案 |

同時実行の制御（`concurrency`）は add の job に置く。workflow に置くと、他人の Issue で起きた実行が、待っている持ち主の実行を取り消すため。

Actions がボットとして main に push したコミットでは、ほかの workflow が動かない（GitHub の仕様）。そのため `add-playlist.yml` は、続けて `pages.yml` を呼び出して公開する。

## テスト

```powershell
npm ci
```

```powershell
npx playwright install chromium
```

```powershell
npm test
```

- `test/add-playlist.test.mjs`：URL から ID を取り出す処理・Issue の本文の読み取り・追加の判定
- `test/page.test.mjs`：ページを Chromium で開いて確かめる（`playlists.json` と Qobuz・Google Fonts への通信は差し替えるので、ネットにつながなくても動く）
- Playwright のブラウザを入れずに、手元の Chromium を使うときは環境変数 `PW_EXE` に実行ファイルのパスを入れる

## 見た目の自動検査

```powershell
python -m http.server 8791 -b 127.0.0.1
```

別の PowerShell で：

```powershell
node scripts/check-web.mjs http://127.0.0.1:8791/index.html --no-font-budget --out check-web-out
```

`playlists.json` が空だと一覧が出ないので、検査するときはテスト用のデータに一時的に差し替える（コミットしない）。

転送量の「合計」と「JavaScript」は、Qobuz のウィジェット（1 つめで約 350 KiB）を含むため基準を超える。サイト自身のファイルは合わせて約 15 KiB。ウィジェットは画面に近づいてから読み込むようにして、最初の画面で読み込むのを 1〜3 個にしている。スマホ幅では一覧にウィジェットを出さないが、ページが落ち着いたら最新の公演のウィジェットを見えない iframe（`.warm`）で 1 つ読み込み、共通のファイル（`max-age` 30 日）をキャッシュに入れる。押してから曲目が出るまでは、実測で約 1.6〜2.4 秒から約 0.75 秒になった。

## リリース

`version.js` の番号を上げた PR を main にマージすると、`release.yml` がタグ `v<番号>` と Release を作る。公開は main への push ごとに `pages.yml` が行う。

## 初めの設定（済み）

- Settings → Pages の Source を「GitHub Actions」にする
- ラベル `playlist`・`不具合`・`改善`・`要確認` を作る
