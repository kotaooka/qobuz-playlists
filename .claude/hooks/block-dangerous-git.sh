#!/bin/sh
# Claude Code の PreToolUse フック（Bash・PowerShell）。取り消せない git の操作を、実行の前に止める。
# 止めたときは終了コード 2 で理由を返す（Claude に伝わり、Claude はユーザーに頼む）。
# 見るのは tool_input.command だけ。改行・; | & で区切った 1 コマンドずつ、引用符の中（コミットメッセージなど）は除いて調べる。
# 改行は LF のままにする（.gitattributes に「*.sh text eol=lf」）。

cmds=$(tr -d '\r\n' | awk '{
  if (!match($0, /"command"[ \t]*:[ \t]*"([^"\\]|\\.)*"/)) exit
  s = substr($0, RSTART, RLENGTH)
  sub(/^"command"[ \t]*:[ \t]*"/, "", s); sub(/"$/, "", s)
  gsub(/\\n/, "\n", s); gsub(/\\t/, " ", s); gsub(/\\"/, "\"", s); gsub(/\\\\/, "\\", s)
  gsub(/"[^"\n]*"/, "\"\"", s); gsub(/\047[^\047\n]*\047/, "\047\047", s)
  print s
}' | tr ';|&(){}' '\n\n\n\n\n\n\n')

block() {
  echo "止めました：$1。取り消せない操作なので、別の書き方で回り道をせず、何をなぜしたいかをユーザーに伝えて判断してもらってください。" >&2
  exit 2
}

on_default_branch() {
  b=$(git ${dir:+-C "$dir"} symbolic-ref --short HEAD 2>/dev/null)
  [ "$b" = main ] || [ "$b" = master ]
}

printf '%s\n' "$cmds" | {
set -f
while IFS= read -r seg; do
  set -- $seg
  [ $# -gt 0 ] || continue
  case $1 in
    gh|gh.exe)
      [ "$2" = repo ] && [ "$3" = delete ] && block "リポジトリの削除（gh repo delete）"
      continue ;;
    git|git.exe) shift ;;
    *) continue ;;
  esac
  dir=
  while [ $# -gt 0 ]; do
    case $1 in
      -C) dir=$2; shift 2 ;;
      -c) shift 2 ;;
      -*) shift ;;
      *) break ;;
    esac
  done
  sub=$1; [ $# -gt 0 ] && shift
  case $sub in
    push)
      npos=0; refspec=
      for a in "$@"; do
        case $a in
          --force|--force-with-lease*|--force-if-includes|--mirror) block "強制 push（git push $a）" ;;
          --*) ;;
          -*f*) block "強制 push（git push $a）" ;;
          -*) ;;
          +*) block "強制 push（git push $a）" ;;
          *) npos=$((npos + 1)); [ $npos -ge 2 ] && refspec="$refspec $a" ;;
        esac
      done
      if [ -z "$refspec" ]; then
        on_default_branch && block "既定ブランチ（main）からの push"
      fi
      for r in $refspec; do
        dst=${r##*:}; dst=${dst#refs/heads/}
        case $dst in
          main|master) block "既定ブランチへの直接の push（$r）" ;;
          HEAD) on_default_branch && block "既定ブランチ（main）からの push" ;;
        esac
      done ;;
    reset)
      for a in "$@"; do [ "$a" = --hard ] && block "git reset --hard"; done ;;
    clean)
      dry=; force=
      for a in "$@"; do
        case $a in
          --dry-run) dry=1 ;;
          --force) force=1 ;;
          --*) ;;
          -*n*) dry=1 ;;
        esac
        case $a in --*) ;; -*f*) force=1 ;; esac
      done
      [ -n "$force" ] && [ -z "$dry" ] && block "git clean -f（追跡していないファイルの削除）" ;;
    checkout|restore)
      staged_only=
      if [ "$sub" = restore ]; then
        st=; wt=
        for a in "$@"; do
          case $a in --staged|-S) st=1 ;; --worktree|-W) wt=1 ;; esac
        done
        [ -n "$st" ] && [ -z "$wt" ] && staged_only=1
      fi
      [ -n "$staged_only" ] && continue
      for a in "$@"; do
        case $a in
          .|./|:/|:/.|'*') block "作業中の変更をまとめて捨てる操作（git $sub $a）" ;;
          -f|--force) [ "$sub" = checkout ] && block "作業中の変更を捨てる切り替え（git checkout $a）" ;;
        esac
      done ;;
    stash)
      [ "$1" = clear ] && block "git stash clear（退避した変更をすべて消す）" ;;
  esac
done
exit 0
}
exit $?
