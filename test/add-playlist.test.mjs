import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlaylistId, parseIssueBody, addPlaylist, todayInTokyo } from '../scripts/add-playlist.mjs';

// 期待値は Qobuz の共有メニューが出す URL の形（open / play）と、公式の埋め込みコードの src（widget）から取った
test('3 種の共有 URL から ID を取り出す', () => {
  assert.equal(parsePlaylistId('https://open.qobuz.com/playlist/68427546'), '68427546');
  assert.equal(parsePlaylistId('https://play.qobuz.com/playlist/68427546'), '68427546');
  assert.equal(parsePlaylistId('https://widget.qobuz.com/playlist/68427546?zone=JP-ja'), '68427546');
});

test('https なし・末尾の / ・? 以降・前後の空白があっても取り出す', () => {
  assert.equal(parsePlaylistId('open.qobuz.com/playlist/68427546'), '68427546');
  assert.equal(parsePlaylistId('https://open.qobuz.com/playlist/68427546/'), '68427546');
  assert.equal(parsePlaylistId('https://open.qobuz.com/playlist/68427546?utm=x#a'), '68427546');
  assert.equal(parsePlaylistId('  https://open.qobuz.com/playlist/68427546 \n'), '68427546');
});

test('それ以外の URL は受け付けない', () => {
  for (const bad of [
    '',
    'https://open.qobuz.com/album/abc123',
    'https://open.qobuz.com/playlist/',
    'https://open.qobuz.com/playlist/12ab',
    'https://evil.example.com/playlist/68427546',
    'https://open.qobuz.com.evil.example/playlist/68427546',
    'http://open.qobuz.com/playlist/68427546',
    'https://www.qobuz.com/jp-ja/playlists/68427546',
    'https://open.qobuz.com/playlist/68427546/extra',
  ]) {
    assert.equal(parsePlaylistId(bad), null, bad);
  }
});

test('Issue フォームの本文から URL とタイトルを読む', () => {
  const body = '### 共有 URL\n\nhttps://open.qobuz.com/playlist/68427546\n\n### タイトル\n\n冬の朝に聴く K-POP\n';
  assert.deepEqual(parseIssueBody(body), { url: 'https://open.qobuz.com/playlist/68427546', title: '冬の朝に聴く K-POP' });
});

test('Windows の改行、空欄（_No response_）を扱う', () => {
  const body = '### 共有 URL\r\n\r\nhttps://open.qobuz.com/playlist/1\r\n\r\n### タイトル\r\n\r\n_No response_\r\n';
  assert.deepEqual(parseIssueBody(body), { url: 'https://open.qobuz.com/playlist/1', title: '' });
});

const base = () => ({ version: 1, playlists: [{ id: '100', title: '前からある', added: '2026-11-01' }] });

test('先頭に今日の日付で 1 件足す', () => {
  const r = addPlaylist(base(), { url: 'https://open.qobuz.com/playlist/68427546', title: '  冬の朝に\n聴く  ' }, '2026-12-05');
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.playlists[0], { id: '68427546', title: '冬の朝に 聴く', added: '2026-12-05' });
  assert.equal(r.data.playlists.length, 2);
  assert.equal(r.data.version, 1);
});

test('URL の誤り・タイトル空・重複・長すぎるタイトルは足さず理由を返す', () => {
  const cases = [
    [{ url: 'https://example.com', title: 'a' }, /URL/],
    [{ url: 'https://open.qobuz.com/playlist/5', title: '   ' }, /タイトル/],
    [{ url: 'https://open.qobuz.com/playlist/100', title: 'a' }, /すでに/],
    [{ url: 'https://open.qobuz.com/playlist/5', title: 'あ'.repeat(101) }, /100 文字/],
  ];
  for (const [input, reason] of cases) {
    const r = addPlaylist(base(), input, '2026-12-05');
    assert.equal(r.ok, false);
    assert.match(r.message, reason);
  }
});

test('形式の違う playlists.json には足さない', () => {
  const r = addPlaylist({ version: 2, playlists: [] }, { url: 'https://open.qobuz.com/playlist/5', title: 'a' }, '2026-12-05');
  assert.equal(r.ok, false);
  assert.match(r.message, /形式/);
});

test('日付は日本時間で決める', () => {
  // UTC 2026-12-04 15:30 は日本時間 2026-12-05 00:30
  assert.equal(todayInTokyo(new Date('2026-12-04T15:30:00Z')), '2026-12-05');
  assert.equal(todayInTokyo(new Date('2026-12-04T14:59:00Z')), '2026-12-04');
});

// workflow と同じ呼び方でスクリプトを動かし、終了コード・ファイル・コメントを確かめる
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../scripts/add-playlist.mjs', import.meta.url));
function run(body) {
  const dir = mkdtempSync(join(tmpdir(), 'qp-'));
  const json = join(dir, 'playlists.json');
  const comment = join(dir, 'comment.md');
  writeFileSync(json, JSON.stringify(base()));
  let code = 0;
  try { execFileSync(process.execPath, [SCRIPT, json, comment], { env: { ...process.env, ISSUE_BODY: body }, stdio: 'pipe' }); }
  catch (e) { code = e.status; }
  return { code, data: JSON.parse(readFileSync(json, 'utf8')), comment: readFileSync(comment, 'utf8') };
}

test('スクリプト：足せたら終了コード 0、ファイルに書き、追加のコメントを残す', () => {
  const r = run('### 共有 URL\n\nhttps://open.qobuz.com/playlist/68427546\n\n### タイトル\n\n冬の朝\n');
  assert.equal(r.code, 0);
  assert.equal(r.data.playlists[0].id, '68427546');
  assert.equal(r.data.playlists[0].added, todayInTokyo());
  assert.match(r.comment, /「冬の朝」（ID 68427546）を追加しました/);
  assert.doesNotMatch(r.comment, /数分/);
});

test('スクリプト：足せなければ終了コード 1、ファイルは変えず、理由をコメントに書く', () => {
  const r = run('### 共有 URL\n\nhttps://example.com/\n\n### タイトル\n\nx\n');
  assert.equal(r.code, 1);
  assert.deepEqual(r.data, base());
  assert.match(r.comment, /追加しませんでした。URL の形が違います/);
});

test('先頭の 0 を除いた ID にそろえ、数値で書かれた既存の ID とも重複を見つける', () => {
  assert.equal(parsePlaylistId('https://open.qobuz.com/playlist/0068427546'), '68427546');
  assert.equal(parsePlaylistId('https://open.qobuz.com/playlist/0'), null);
  const data = { version: 1, playlists: [{ id: 100, title: '数値の ID', added: '2026-01-01' }] };
  const r = addPlaylist(data, { url: 'https://open.qobuz.com/playlist/0100', title: 'a' }, '2026-12-05');
  assert.equal(r.ok, false);
  assert.match(r.message, /すでに/);
});

test('Issue フォームの欄の名前が、スクリプトが読む名前と同じ', () => {
  const form = readFileSync(fileURLToPath(new URL('../.github/ISSUE_TEMPLATE/0-add-playlist.yml', import.meta.url)), 'utf8');
  const labels = [...form.matchAll(/^\s+label:\s*(.+)$/gm)].map((m) => m[1].trim());
  assert.deepEqual(labels, ['共有 URL', 'タイトル']);
  assert.match(form, /labels:\s*\["playlist"\]/);
});

test('追加の workflow は、持ち主が立てた playlist の Issue だけで動き、同時実行の制御は job にある', () => {
  const wf = readFileSync(fileURLToPath(new URL('../.github/workflows/add-playlist.yml', import.meta.url)), 'utf8');
  const addJob = wf.slice(wf.indexOf('\n  add:'), wf.indexOf('\n  deploy:'));
  assert.match(addJob, /github\.event\.issue\.user\.login == github\.repository_owner/);
  assert.match(addJob, /contains\(github\.event\.issue\.labels\.\*\.name, 'playlist'\)/);
  assert.match(addJob, /concurrency:\s*\n\s+group: playlists/);
  assert.doesNotMatch(wf.slice(0, wf.indexOf('\njobs:')), /concurrency:/);
  // Issue の本文・タイトルは環境変数の行にだけ置く（run: の中に式で埋め込まない）
  const lines = wf.split('\n').filter((l) => /github\.event\.issue\.(body|title)\b/.test(l));
  assert.ok(lines.length > 0);
  for (const l of lines) assert.match(l, /^\s+[A-Z_]+: \$\{\{ github\.event\.issue\.(body|title) \}\}$/, l);
});

test('スクリプト：追加した ID とタイトルを標準出力に JSON で出す', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qp-'));
  const json = join(dir, 'playlists.json');
  writeFileSync(json, JSON.stringify(base()));
  const out = execFileSync(process.execPath, [SCRIPT, json, join(dir, 'c.md')], { env: { ...process.env, ISSUE_BODY: '### 共有 URL\n\nopen.qobuz.com/playlist/7\n\n### タイトル\n\nt\n' } });
  assert.deepEqual(JSON.parse(out), { id: '7', title: 't' });
});
