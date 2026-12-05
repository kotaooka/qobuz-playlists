// 一覧ページを実際のブラウザで開いて確かめる。playlists.json は page.route で差し替え、
// Qobuz のウィジェットは読み込まない（外部に頼らず、何度でも同じ結果にするため）。
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let server, browser, base;

before(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    try {
      const body = await readFile(join(ROOT, path || 'index.html'));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch(process.env.PW_EXE ? { executablePath: process.env.PW_EXE } : {});
});
after(async () => { await browser?.close(); server?.close(); });

async function open(data, { status = 200, reducedMotion = 'no-preference', scheme = 'dark' } = {}) {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion, colorScheme: scheme });
  await page.route('**/playlists.json', (r) => r.fulfill({ status, contentType: 'application/json', body: typeof data === 'string' ? data : JSON.stringify(data) }));
  await page.route('https://widget.qobuz.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>widget</p>' }));
  await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '' }));
  await page.goto(base + 'index.html');
  await page.waitForSelector('[data-state]:not([data-state="loading"])');
  return page;
}

const DATA = {
  version: 1,
  playlists: [
    { id: '300', title: '新しい', date: '2026-12-05' },
    { id: '100', title: '古い', date: '2026-04-30' },
    { id: '200', title: '真ん中 <b>太字にならない</b>', date: '2026-10-02' },
  ],
};

test('全件を公演日の新しい順に、公演日・タイトル・ウィジェット付きで並べる', async () => {
  const page = await open(DATA);
  const items = await page.$$eval('.item', (els) => els.map((e) => ({
    date: e.querySelector('time').textContent,
    datetime: e.querySelector('time').getAttribute('datetime'),
    title: e.querySelector('.item-title').textContent,
  })));
  assert.deepEqual(items.map((i) => i.title), ['新しい', '真ん中 <b>太字にならない</b>', '古い']);
  assert.deepEqual(items.map((i) => i.date), ['2026.12.05', '2026.10.02', '2026.04.30']);
  assert.equal(items[0].datetime, '2026-12-05');
  await page.waitForFunction(() => document.querySelector('.item iframe')?.getAttribute('src'));
  assert.equal(await page.getAttribute('.item iframe', 'src'), 'https://widget.qobuz.com/playlist/300?zone=JP-ja');
  assert.equal(await page.locator('.item-title b').count(), 0);
  await page.close();
});

test('画面から遠いウィジェットは、近づくまで読み込まない', async () => {
  const many = { version: 1, playlists: Array.from({ length: 8 }, (_, i) => ({ id: String(i + 1), title: `p${i}`, date: `2026-01-${String(10 + i)}` })) };
  const page = await open(many);
  await page.waitForFunction(() => document.querySelector('.item iframe')?.getAttribute('src'));
  const last = page.locator('.item iframe').last();
  assert.equal(await last.getAttribute('src'), null);
  await last.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll('.item iframe')].at(-1).getAttribute('src'));
  await page.close();
});

test('件数の表示がデータの件数と同じで、公演として数える', async () => {
  const page = await open(DATA);
  assert.equal(await page.textContent('#count'), '3');
  assert.match(await page.textContent('.site-count'), /^3 公演$/);
  assert.match(await page.textContent('.site-lead'), /観てきたライブ/);
  await page.close();
});

test('0 件なら案内の文言を出す', async () => {
  const page = await open({ version: 1, playlists: [] });
  assert.match(await page.textContent('#grid'), /まだプレイリストがありません。/);
  assert.equal(await page.textContent('#count'), '0');
  await page.close();
});

test('読み込みに失敗したら、その旨を出す', async () => {
  for (const [data, status] of [['{}', 500], ['壊れた JSON', 200], [{ version: 9, playlists: [] }, 200]]) {
    const page = await open(data, { status });
    assert.match(await page.textContent('#grid'), /プレイリストを読み込めませんでした。/);
    await page.close();
  }
});

test('ID が数字でない項目は出さない', async () => {
  const page = await open({ version: 1, playlists: [{ id: '1"><script>', title: 'x', date: '2026-01-01' }, { id: '5', title: 'ok', date: '2026-01-02' }] });
  assert.equal(await page.locator('.item').count(), 1);
  await page.close();
});

test('フッターに作った人・バージョン番号・GitHub と Qobuz へのリンクがある', async () => {
  const page = await open(DATA);
  const { VERSION } = await import('../version.js');
  assert.equal(await page.textContent('#version'), `v${VERSION}`);
  const footer = page.locator('.site-footer');
  assert.equal(await footer.getByRole('link', { name: 'GitHub' }).getAttribute('href'), 'https://github.com/kotaooka/qobuz-playlists');
  assert.equal(await footer.getByRole('link', { name: 'Qobuz', exact: true }).getAttribute('href'), 'https://www.qobuz.com/');
  assert.match(await footer.textContent(), /kotaooka/);
  await page.close();
});

test('スクロールで見出しが薄れ、上のバーが出る', async () => {
  const page = await open(DATA);
  const bar = () => page.$eval('.bar', (e) => [Number(getComputedStyle(e).opacity), getComputedStyle(e).visibility]);
  assert.deepEqual(await bar(), [0, 'hidden']);
  await page.evaluate(() => scrollTo(0, 600));
  await page.waitForFunction(() => {
    const s = getComputedStyle(document.querySelector('.bar'));
    return Number(s.opacity) === 1 && s.visibility === 'visible';
  });
  await page.close();
});

test('動きを減らす設定では背景の光が動かない', async () => {
  const page = await open(DATA, { reducedMotion: 'reduce' });
  await page.evaluate(() => scrollTo(0, 600));
  await page.waitForTimeout(100);
  assert.equal(await page.$eval('.glow span', (e) => getComputedStyle(e).transform), 'none');
  await page.close();
});

test('表示のボタンで 自動→ライト→ダーク→自動 と切り替わり、再読み込みしても保たれる', async () => {
  const page = await open(DATA, { scheme: 'light' });
  const bg = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const button = page.getByRole('button', { name: /^表示/ });
  const ready = () => page.waitForSelector('[data-state]:not([data-state="loading"])');
  assert.match(await button.getAttribute('aria-label'), /^表示：自動/);
  const light = await bg();
  await button.click();
  assert.match(await button.getAttribute('aria-label'), /^表示：ライト/);
  assert.equal(await bg(), light);
  await button.click();
  assert.match(await button.getAttribute('aria-label'), /^表示：ダーク/);
  const dark = await bg();
  assert.notEqual(dark, light);
  await page.reload();
  await ready();
  assert.equal(await bg(), dark);
  assert.match(await button.getAttribute('aria-label'), /^表示：ダーク/);
  await button.click();
  assert.match(await button.getAttribute('aria-label'), /^表示：自動/);
  assert.equal(await bg(), light);
  await page.reload();
  await ready();
  assert.match(await button.getAttribute('aria-label'), /^表示：自動/);
  await page.close();
});

test('表示のボタンは右上にあり、下までスクロールしても画面に残り、キーボードでも押せる', async () => {
  const page = await open(DATA, { scheme: 'dark' });
  const button = page.getByRole('button', { name: /^表示/ });
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(100);
  const box = await button.boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= 60, `y=${box.y}`);
  assert.ok(box.x + box.width >= 375 - 24, `x=${box.x}`);
  assert.ok(box.width >= 44 && box.height >= 44);
  await button.focus();
  await page.keyboard.press('Enter');
  assert.match(await button.getAttribute('aria-label'), /^表示：ライト/);
  await page.close();
});

test('SNS 用のプレビューと favicon の指定がある', async () => {
  const page = await open(DATA);
  const meta = (p) => page.getAttribute(`meta[property="${p}"]`, 'content');
  assert.equal(await meta('og:title'), 'Qobuz Playlists');
  assert.match(await meta('og:image'), /^https:\/\/kotaooka\.github\.io\/qobuz-playlists\/og\.png$/);
  assert.equal(await page.getAttribute('meta[name="twitter:card"]', 'content'), 'summary_large_image');
  assert.ok(await page.getAttribute('link[rel="icon"]', 'href'));
  await page.close();
});
