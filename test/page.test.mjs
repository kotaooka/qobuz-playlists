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

const PHONE = { width: 375, height: 812 };
const PC = { width: 1280, height: 900 };

async function open(data, { status = 200, reducedMotion = 'no-preference', scheme = 'dark', viewport = PHONE, saveData = false, clock = false } = {}) {
  const page = await browser.newPage({ viewport, reducedMotion, colorScheme: scheme });
  page.widgetRequests = [];
  page.warmRequests = [];
  if (saveData) await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'connection', { get: () => ({ saveData: true }) }));
  if (clock) await page.clock.install();
  await page.route('**/playlists.json', (r) => r.fulfill({ status, contentType: 'application/json', body: typeof data === 'string' ? data : JSON.stringify(data) }));
  await page.route('https://widget.qobuz.com/**', async (r) => {
    const el = await r.request().frame().frameElement().catch(() => null);
    const warm = await el?.evaluate((e) => e.classList.contains('warm')).catch(() => false);
    (warm ? page.warmRequests : page.widgetRequests).push(r.request().url());
    return r.fulfill({ contentType: 'text/html', body: '<p>widget</p>' });
  });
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

const YEARS = {
  version: 1,
  playlists: [
    { id: '11', title: '23年', date: '2023-08-23' },
    { id: '12', title: '25年の秋', date: '2025-10-01' },
    { id: '13', title: '26年', date: '2026-01-05' },
    { id: '14', title: '25年の春', date: '2025-04-23' },
  ],
};

test('全件を公演日の新しい順に、公演日・タイトル付きで並べる', async () => {
  const page = await open(DATA);
  const items = await page.$$eval('.item', (els) => els.map((e) => ({
    date: e.querySelector('time').textContent,
    datetime: e.querySelector('time').getAttribute('datetime'),
    title: e.querySelector('.item-title').textContent,
  })));
  assert.deepEqual(items.map((i) => i.title), ['新しい', '真ん中 <b>太字にならない</b>', '古い']);
  assert.deepEqual(items.map((i) => i.date), ['2026.12.05', '2026.10.02', '2026.04.30']);
  assert.equal(items[0].datetime, '2026-12-05');
  assert.equal(await page.locator('.item-title b').count(), 0);
  await page.close();
});

test('年ごとに見出し（年と公演数）を出し、その年の公演を続けて並べる', async () => {
  const page = await open(YEARS);
  const seq = await page.$$eval('#grid > *', (els) => els.map((e) => e.matches('.year')
    ? `[${e.querySelector('.year-num').textContent} ${e.querySelector('.year-count').textContent}]`
    : e.querySelector('.item-title').textContent));
  assert.deepEqual(seq, ['[2026 1 公演]', '26年', '[2025 2 公演]', '25年の秋', '25年の春', '[2023 1 公演]', '23年']);
  assert.equal(await page.locator('h2.year').count(), 3);
  assert.equal(await page.locator('h3.item-title').count(), 4);
  await page.close();
});

async function until(fn, ms = 5000) {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('待ちきれなかった');
    await new Promise((r) => setTimeout(r, 50));
  }
}

test('スマホ幅では、落ち着いてから最新の公演のウィジェットを見えない形で 1 つだけ読み込む', async () => {
  const page = await open(DATA);
  await until(() => page.warmRequests.length > 0);
  await page.waitForTimeout(300);
  assert.deepEqual(page.warmRequests, ['https://widget.qobuz.com/playlist/300?zone=JP-ja']);
  assert.equal(await page.locator('.item iframe').count(), 0);
  const warm = page.locator('iframe.warm');
  assert.equal(await warm.isVisible(), false);
  assert.equal(await warm.getAttribute('aria-hidden'), 'true');
  assert.equal(await warm.getAttribute('tabindex'), '-1');
  await page.close();
});

test('先読みのウィジェットは読み込みの 10 秒後に取り除く', async () => {
  const page = await open(DATA, { clock: true });
  await page.clock.runFor(5000);
  await page.waitForFunction(() => document.querySelector('iframe.warm')?.contentDocument === null);
  await page.waitForTimeout(300);
  await page.clock.runFor(9000);
  assert.equal(await page.locator('iframe.warm').count(), 1);
  await page.clock.runFor(2000);
  assert.equal(await page.locator('iframe.warm').count(), 0);
  await page.close();
});

test('PC 幅とデータ節約の設定では先読みしない', async () => {
  for (const opts of [{ viewport: PC }, { saveData: true }]) {
    const page = await open(DATA, opts);
    await page.waitForTimeout(1500);
    assert.deepEqual(page.warmRequests, []);
    assert.equal(await page.locator('iframe.warm').count(), 0);
    await page.close();
  }
});

test('スマホ幅ではプレーヤーを読み込まず、半券の「試聴」を押した公演だけ読み込む', async () => {
  const page = await open(DATA);
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.item iframe').count(), 0);
  assert.equal(page.widgetRequests.length, 0);
  const stubs = page.getByRole('button', { name: /^試聴/ });
  assert.equal(await stubs.count(), 3);
  await page.getByRole('button', { name: '試聴：真ん中 <b>太字にならない</b>' }).click();
  await page.waitForSelector('.item.is-open iframe[src]');
  const srcs = await page.$$eval('.item iframe', (els) => els.map((e) => e.getAttribute('src')));
  assert.deepEqual(srcs, ['https://widget.qobuz.com/playlist/200?zone=JP-ja']);
  assert.equal(await stubs.count(), 2);
  await page.close();
});

test('半券はキーボードでも開け、開いたプレーヤーにフォーカスが移る', async () => {
  const page = await open(DATA);
  await page.getByRole('button', { name: '試聴：新しい' }).focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.item.is-open iframe[src]');
  assert.equal(await page.getAttribute('.item iframe', 'src'), 'https://widget.qobuz.com/playlist/300?zone=JP-ja');
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'IFRAME');
  await page.close();
});

test('半券は押すとちぎれる動きのあとに開き、動きを減らす設定ではすぐ開く', async () => {
  let page = await open(DATA);
  await page.getByRole('button', { name: '試聴：新しい' }).click();
  assert.ok(await page.evaluate(() => document.getAnimations().some((a) => a.effect?.target?.classList?.contains('stub'))));
  await page.waitForFunction(() => document.querySelector('.item iframe')?.getAttribute('src'));
  await page.close();
  page = await open(DATA, { reducedMotion: 'reduce' });
  await page.getByRole('button', { name: '試聴：新しい' }).click();
  assert.equal(await page.locator('.item iframe').count(), 1);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  await page.close();
});

test('半券を押した瞬間に読み込みを始め、ちぎれる動きのあとで読み直さない', async () => {
  const page = await open(DATA);
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (k, o) { return animate.call(this, k, { ...o, duration: 5000 }); };
  });
  await page.getByRole('button', { name: '試聴：新しい' }).click();
  await page.waitForFunction(() => document.querySelector('.item iframe')?.getAttribute('src'));
  assert.equal(await page.locator('.stub').count(), 3, '動きの途中なので半券はまだ残っている');
  assert.equal(await page.locator('.item iframe').isVisible(), false, '読み込み中のプレーヤーはまだ見せない');
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  await page.waitForFunction(() => document.querySelectorAll('.stub').length === 2);
  assert.equal(await page.locator('.item iframe').isVisible(), true);
  await page.waitForTimeout(300);
  assert.deepEqual(page.widgetRequests, ['https://widget.qobuz.com/playlist/300?zone=JP-ja']);
  await page.close();
});

test('ダーク表示でも、中身を描く前のプレーヤーを白く塗らない', async () => {
  const page = await open(DATA, { reducedMotion: 'reduce' });
  await page.unroute('https://widget.qobuz.com/**');
  await page.route('https://widget.qobuz.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><div id="app"></div></body></html>' }));
  await page.getByRole('button', { name: '試聴：新しい' }).click();
  const iframe = page.locator('.item iframe');
  await iframe.waitFor();
  await page.waitForFunction(() => document.querySelector('.item iframe')?.contentDocument === null);
  await iframe.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const box = await iframe.boundingBox();
  const shot = await page.screenshot({ clip: { x: box.x + 8, y: box.y + box.height - 16, width: 4, height: 4 } });
  const rgb = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return [...ctx.getImageData(1, 1, 1, 1).data.slice(0, 3)];
  }, shot.toString('base64'));
  assert.ok(Math.max(...rgb) < 80, `プレーヤーの下地が暗いまま（実際 rgb(${rgb})）`);
  await page.close();
});

test('指が半券に触れた時点で読み込みを始め、離して開いても読み直さない', async () => {
  const page = await open(DATA);
  const stub = page.getByRole('button', { name: '試聴：新しい' });
  await stub.dispatchEvent('pointerdown', { button: 0, isPrimary: true, pointerType: 'touch' });
  await until(() => page.widgetRequests.length === 1);
  assert.equal(await page.locator('.stub').count(), 3, '触れただけでは開かない');
  assert.equal(await page.locator('.item iframe').isVisible(), false);
  await stub.click();
  await page.waitForFunction(() => document.querySelectorAll('.stub').length === 2);
  assert.equal(await page.locator('.item iframe').count(), 1);
  await page.waitForTimeout(300);
  assert.deepEqual(page.widgetRequests, ['https://widget.qobuz.com/playlist/300?zone=JP-ja']);
  await page.close();
});

test('触れたあとスクロールして離さなくても、あとで押せば同じプレーヤーで開く', async () => {
  const page = await open(DATA, { reducedMotion: 'reduce' });
  const stub = page.getByRole('button', { name: '試聴：新しい' });
  await stub.dispatchEvent('pointerdown', { button: 0, isPrimary: true, pointerType: 'touch' });
  await stub.dispatchEvent('pointerdown', { button: 0, isPrimary: true, pointerType: 'touch' });
  await until(() => page.widgetRequests.length === 1);
  await stub.click();
  assert.equal(await page.locator('.item iframe').count(), 1);
  assert.equal(await page.locator('.item iframe').isVisible(), true);
  await page.waitForTimeout(300);
  assert.equal(page.widgetRequests.length, 1);
  await page.close();
});

test('PC 幅では最初からプレーヤーを出し、画面から遠いものは近づくまで読み込まない', async () => {
  const many = { version: 1, playlists: Array.from({ length: 12 }, (_, i) => ({ id: String(i + 1), title: `p${i}`, date: `2026-01-${String(10 + i)}` })) };
  const page = await open(many, { viewport: PC });
  assert.equal(await page.getByRole('button', { name: /^試聴/ }).count(), 0);
  await page.waitForFunction(() => document.querySelector('.item iframe')?.getAttribute('src'));
  assert.equal(await page.getAttribute('.item iframe', 'src'), 'https://widget.qobuz.com/playlist/12?zone=JP-ja');
  const last = page.locator('.item iframe').last();
  assert.equal(await last.getAttribute('src'), null);
  await last.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll('.item iframe')].at(-1).getAttribute('src'));
  await page.close();
});

test('PC 幅では公演日を左の半券に縦書きで出し、タイトルとプレーヤーはその右に置く', async () => {
  const page = await open(DATA, { viewport: PC });
  const r = await page.$eval('.item', (a) => {
    const box = (s) => a.querySelector(s).getBoundingClientRect();
    return { mode: getComputedStyle(a.querySelector('.item-date')).writingMode, date: box('.item-date'), title: box('.item-title'), frame: box('.frame') };
  });
  assert.equal(r.mode, 'vertical-rl');
  assert.ok(r.date.right <= r.title.left, 'タイトルが半券の右にある');
  assert.ok(r.date.right <= r.frame.left, 'プレーヤーが半券の右にある');
  assert.ok(r.frame.width >= 250, `プレーヤーの幅 ${r.frame.width}`);
  await page.close();
});

test('スマホ幅から PC 幅に広げると、閉じていた公演にもプレーヤーが出る', async () => {
  const page = await open(DATA);
  await page.setViewportSize(PC);
  await page.waitForFunction(() => document.querySelectorAll('.item iframe').length === 3);
  assert.equal(await page.getByRole('button', { name: /^試聴/ }).count(), 0);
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

const MANY = { version: 1, playlists: Array.from({ length: 12 }, (_, i) => ({ id: String(i + 1), title: `p${i}`, date: `2026-01-${String(10 + i)}` })) };

test('スクロールで見出しが薄れ、上のバーが出る', async () => {
  const page = await open(MANY);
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
