// favicon の PNG 版・apple-touch-icon・SNS 共有用の画像（og.png）を favicon.svg とサイトの配色から作る。
// 使い方：npm run og（Playwright の Chromium を使う。PW_EXE で実行ファイルを指定できる）
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const svg = await readFile(ROOT + 'favicon.svg', 'utf8');
const icon = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const browser = await chromium.launch(process.env.PW_EXE ? { executablePath: process.env.PW_EXE } : {});

for (const [name, size] of [['favicon-32.png', 32], ['apple-touch-icon.png', 180]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  // apple-touch-icon は端末が角を丸めるので、角丸なしの四角で塗る
  await page.setContent(`<body style="margin:0;background:${name.startsWith('apple') ? '#120E24' : 'transparent'}"><img src="${icon}" width="${size}" height="${size}" style="display:block"></body>`);
  await page.screenshot({ path: ROOT + name, omitBackground: !name.startsWith('apple') });
  await page.close();
}

const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<!DOCTYPE html><html><head>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@600&family=M+PLUS+2:wght@700&display=block">
<style>
body{margin:0;width:1200px;height:630px;overflow:hidden;background:#120E24;color:#EEEAFF;position:relative;font-family:'M PLUS 2',sans-serif}
.g{position:absolute;border-radius:50%}
.g1{width:1100px;height:1100px;left:-420px;top:-560px;background:radial-gradient(closest-side,#FFB36B,transparent);opacity:.55}
.g2{width:1200px;height:1200px;right:-560px;top:-200px;background:radial-gradient(closest-side,#8C7BFF,transparent);opacity:.6}
.c{position:absolute;left:96px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center}
h1{font-family:'Outfit',sans-serif;font-weight:600;font-size:128px;line-height:1;letter-spacing:-.02em;margin:0 0 36px}
p{font-size:38px;margin:0;color:#D9D3F5}
img{position:absolute;right:96px;bottom:84px;width:132px;height:132px}
</style></head><body><div class="g g1"></div><div class="g g2"></div>
<div class="c"><h1>Qobuz<br>Playlists</h1><p>観てきたライブを、セットリストでふり返る。</p></div><img src="${icon}"></body></html>`);
await page.waitForLoadState('networkidle');
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: ROOT + 'og.png' });
await browser.close();
