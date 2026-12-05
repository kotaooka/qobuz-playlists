# CLAUDE.md

Qobuz の公開プレイリストを 1 ページにまとめる GitHub Pages のサイト。Issue フォームに URL とタイトルを入れると Actions が `playlists.json` に足して公開し直す。使い方は README.md、構成とテストは `docs/development.md`、仕様は SPEC.md。

<!-- common-rules:begin kotaooka/kotaooka.github.io の rules/common.md から tools/sync_rules.py で同期する。この区画は直接直さない -->
## 共通の規則
- 返答は日本語。コード内コメントは書かない。
- 頼まれていない機能・画面要素・変更は足さない。範囲外の変更が必要なら、先に理由を添えて確認する。
- 作業中に依頼の範囲外の問題・改善点を見つけたら、直さずに Issue に起票して報告する。ラベルはリポジトリにあるもの（不具合・改善など）から選ぶ。`.github/ISSUE_TEMPLATE/` があれば、本文はその欄（現象・期待する動き・根拠・完了の条件など）に沿って書く。
- テストを通すために期待値・許容差を緩めたり、テストを消したり飛ばしたりしない。合わないときは原因を調べ、直せなければ報告する。
- Issue の「完了の条件」を満たしたことを確かめてから閉じる。満たせない点が残れば、Issue にコメントで書いて開いたままにする。
- コミットの作者・コミッタは `kotaooka <115392256+kotaooka@users.noreply.github.com>`。コミット前にこのリポジトリで次を実行する。
  ```
  git config user.name "kotaooka"
  git config user.email "115392256+kotaooka@users.noreply.github.com"
  ```
- Issue を直すコミットには `Fixes #番号` を付ける。1 つのコミットに複数の Issue の修正を混ぜない。
<!-- common-rules:end -->

## 作業ルール
- 「できた」と言う前に実際に動かして確かめる（`npm test`、`scripts/check-web.mjs`）。確かめていないものは未確認と書く。
- 挙動を変えたら README も同じコミットで直す。README は使う人向け、開発の手順は `docs/development.md`。
- 未確認のままマージした項目は Issue（ラベル：要確認）にある。作業を始めるときに見て、確かめられるものは確かめて閉じる。
- Qobuz のサイト・API からの自動取得はしない（公式 API が一般公開されておらず、open.qobuz.com は robots.txt で機械の読み取りを禁じている。www.qobuz.com のプレイリストのページは編集部のものしか無い）。表示は公式の埋め込みウィジェット（widget.qobuz.com）だけを使う。
- Issue の本文は workflow の `run:` に直接埋め込まず、環境変数で渡す。

## この PC（Windows 11・PowerShell 7）の環境
- Playwright の Chromium は `%LOCALAPPDATA%\ms-playwright` に入っている版と npm の playwright の版がずれることがある。そのときはテストを `PW_EXE` で手元の Chromium を指して走らせるか、`scripts/check-web.mjs` を `PW_CHANNEL=msedge` で走らせる。
- ポート 8765 は別のプロジェクトのサーバーが使っていることがある。検査用のサーバーは 8791 などの空いているポートで、`-b 127.0.0.1` を付けて立てる。

## リリース
- 公開リポジトリ。`version.js` の番号を上げた PR を main にマージすると自動リリース（`.github/workflows/release.yml`）。Claude はタグを作らない。
- サイトの公開は main への push ごと（`.github/workflows/pages.yml`）。Secrets は使っていない。
