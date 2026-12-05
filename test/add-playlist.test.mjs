import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePlaylistId, parseIssueBody, parseDate, addPlaylist } from '../scripts/add-playlist.mjs';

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

test('先頭の 0 を除いた ID にそろえる', () => {
  assert.equal(parsePlaylistId('https://open.qobuz.com/playlist/0068427546'), '68427546');
  assert.equal(parsePlaylistId('https://open.qobuz.com/playlist/0'), null);
});

test('公演日は - / . 区切り・1 桁の月日・全角数字を YYYY-MM-DD にそろえる', () => {
  assert.equal(parseDate('2024-02-14'), '2024-02-14');
  assert.equal(parseDate('2024/2/4'), '2024-02-04');
  assert.equal(parseDate('2024.12.31'), '2024-12-31');
  assert.equal(parseDate(' ２０２４／０２／２９ '), '2024-02-29');
});

test('暦に無い日・形の違う日付は受け付けない', () => {
  for (const bad of ['', '2023-02-29', '2024-13-01', '2024-04-31', '24-02-14', '2024年2月14日', '2024-02', 'あした']) {
    assert.equal(parseDate(bad), null, bad);
  }
});

const BODY = (url, title, date) => `### 共有 URL\n\n${url}\n\n### タイトル\n\n${title}\n\n### 公演日\n\n${date}\n`;

test('Issue フォームの本文から URL・タイトル・公演日を読む', () => {
  assert.deepEqual(parseIssueBody(BODY('https://open.qobuz.com/playlist/1', 'LE SSERAFIM - 東京', '2024/2/14')),
    { url: 'https://open.qobuz.com/playlist/1', title: 'LE SSERAFIM - 東京', date: '2024/2/14' });
});

test('Windows の改行、空欄（_No response_）を扱う', () => {
  const body = '### 共有 URL\r\n\r\nhttps://open.qobuz.com/playlist/1\r\n\r\n### タイトル\r\n\r\n_No response_\r\n\r\n### 公演日\r\n\r\n_No response_\r\n';
  assert.deepEqual(parseIssueBody(body), { url: 'https://open.qobuz.com/playlist/1', title: '', date: '' });
});

const base = () => ({
  version: 1,
  playlists: [
    { id: '300', title: '新しい公演', date: '2025-06-01' },
    { id: '100', title: '古い公演', date: '2023-01-10' },
  ],
});

test('公演日の新しい順の位置に 1 件足す', () => {
  const r = addPlaylist(base(), { url: 'https://open.qobuz.com/playlist/68427546', title: '  真ん中の\n公演  ', date: '2024/2/14' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.entry, { id: '68427546', title: '真ん中の 公演', date: '2024-02-14' });
  assert.deepEqual(r.data.playlists.map((p) => p.id), ['300', '68427546', '100']);
  assert.equal(r.data.version, 1);
});

test('同じ公演日なら、前からあるものの上に足す', () => {
  const r = addPlaylist(base(), { url: 'https://open.qobuz.com/playlist/5', title: 'a', date: '2025-06-01' });
  assert.deepEqual(r.data.playlists.map((p) => p.id), ['5', '300', '100']);
});

test('URL の誤り・タイトル空・長すぎるタイトル・公演日の誤り・重複は足さず理由を返す', () => {
  const ok = { url: 'https://open.qobuz.com/playlist/5', title: 'a', date: '2024-01-01' };
  const cases = [
    [{ ...ok, url: 'https://example.com' }, /URL/],
    [{ ...ok, title: '   ' }, /タイトル/],
    [{ ...ok, title: 'あ'.repeat(101) }, /100 文字/],
    [{ ...ok, date: '' }, /公演日/],
    [{ ...ok, date: '2023-02-29' }, /公演日/],
    [{ ...ok, url: 'https://open.qobuz.com/playlist/0100' }, /すでに/],
  ];
  for (const [input, reason] of cases) {
    const r = addPlaylist(base(), input);
    assert.equal(r.ok, false, JSON.stringify(input));
    assert.match(r.message, reason);
  }
});

test('数値で書かれた既存の ID とも重複を見つける', () => {
  const data = { version: 1, playlists: [{ id: 100, title: '数値の ID', date: '2026-01-01' }] };
  const r = addPlaylist(data, { url: 'https://open.qobuz.com/playlist/100', title: 'a', date: '2026-01-02' });
  assert.equal(r.ok, false);
  assert.match(r.message, /すでに/);
});

test('形式の違う playlists.json には足さない', () => {
  const r = addPlaylist({ version: 2, playlists: [] }, { url: 'https://open.qobuz.com/playlist/5', title: 'a', date: '2024-01-01' });
  assert.equal(r.ok, false);
  assert.match(r.message, /形式/);
});

// workflow と同じ呼び方でスクリプトを動かし、終了コード・ファイル・コメント・標準出力を確かめる
const SCRIPT = fileURLToPath(new URL('../scripts/add-playlist.mjs', import.meta.url));
function run(body) {
  const dir = mkdtempSync(join(tmpdir(), 'qp-'));
  const json = join(dir, 'playlists.json');
  const comment = join(dir, 'comment.md');
  writeFileSync(json, JSON.stringify(base()));
  let code = 0;
  let out = '';
  try { out = execFileSync(process.execPath, [SCRIPT, json, comment], { env: { ...process.env, ISSUE_BODY: body }, stdio: 'pipe' }).toString(); }
  catch (e) { code = e.status; }
  return { code, out, data: JSON.parse(readFileSync(json, 'utf8')), comment: readFileSync(comment, 'utf8') };
}

test('スクリプト：足せたら終了コード 0、ファイルに書き、コメントと ID・タイトルの JSON を出す', () => {
  const r = run(BODY('https://open.qobuz.com/playlist/68427546', '冬の朝', '2024-02-14'));
  assert.equal(r.code, 0);
  assert.deepEqual(r.data.playlists[1], { id: '68427546', title: '冬の朝', date: '2024-02-14' });
  assert.match(r.comment, /「冬の朝」（2024\.02\.14・ID 68427546）を追加しました/);
  assert.deepEqual(JSON.parse(r.out), { id: '68427546', title: '冬の朝' });
});

test('スクリプト：足せなければ終了コード 1、ファイルは変えず、理由をコメントに書く', () => {
  const r = run(BODY('https://example.com/', 'x', '2024-01-01'));
  assert.equal(r.code, 1);
  assert.deepEqual(r.data, base());
  assert.match(r.comment, /追加しませんでした。URL の形が違います/);
});

// Windows で取り込むと改行が CRLF になるので、LF にそろえてから読む
const readText = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

test('Issue フォームの欄の名前が、スクリプトが読む名前と同じ', () => {
  const form = readText('../.github/ISSUE_TEMPLATE/0-add-playlist.yml');
  const labels = [...form.matchAll(/^\s+label:\s*(.+)$/gm)].map((m) => m[1].trim());
  assert.deepEqual(labels, ['共有 URL', 'タイトル', '公演日']);
  assert.match(form, /labels:\s*\["playlist"\]/);
});

test('追加の workflow は、持ち主が立てた playlist の Issue だけで動き、同時実行の制御は job にある', () => {
  const wf = readText('../.github/workflows/add-playlist.yml');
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

test('playlists.json の中身が正しい形で、公演日の新しい順に並んでいる', () => {
  const data = JSON.parse(readFileSync(fileURLToPath(new URL('../playlists.json', import.meta.url)), 'utf8'));
  assert.equal(data.version, 1);
  const ids = new Set();
  for (const p of data.playlists) {
    assert.match(p.id, /^[1-9]\d*$/);
    assert.ok(!ids.has(p.id), `重複 ${p.id}`);
    ids.add(p.id);
    assert.ok(p.title.trim().length > 0);
    assert.equal(parseDate(p.date), p.date, `${p.id} の公演日 ${p.date}`);
  }
  const dates = data.playlists.map((p) => p.date);
  assert.deepEqual(dates, [...dates].sort().reverse());
});
