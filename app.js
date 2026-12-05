import { VERSION } from './version.js';

const DATA_VERSION = 1;
const grid = document.getElementById('grid');
const count = document.getElementById('count');

document.getElementById('version').textContent = `v${VERSION}`;

// テーマの切り替え（端末に合わせる／ライト／ダーク）。localStorage が使えなくても壊れないようにする
// 右上のボタンを押すたびに 自動 → ライト → ダーク → 自動 と回す。アイコンは今の表示を示す
const MODES = ['auto', 'light', 'dark'];
const MODE_NAMES = { auto: '自動', light: 'ライト', dark: 'ダーク' };
const themeButton = document.getElementById('theme');
const nextMode = (m) => MODES[(MODES.indexOf(m) + 1) % MODES.length];
function showMode(m) {
  themeButton.dataset.mode = m;
  const label = `表示：${MODE_NAMES[m]}（押すと${MODE_NAMES[nextMode(m)]}）`;
  themeButton.setAttribute('aria-label', label);
  themeButton.title = label;
}
showMode(document.documentElement.dataset.theme ?? 'auto');
themeButton.addEventListener('click', () => {
  const m = nextMode(themeButton.dataset.mode);
  if (m === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = m;
  try { m === 'auto' ? localStorage.removeItem('theme') : localStorage.setItem('theme', m); } catch {}
  showMode(m);
});

// スクロールに合わせて、見出しを薄くして上のバーを出す。背景の光は CSS 側で --scroll-px からずらす
const root = document.documentElement;
let ticking = false;
function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    const y = window.scrollY;
    root.style.setProperty('--scroll', Math.min(y / 220, 1).toFixed(3));
    root.style.setProperty('--scroll-px', `${y}px`);
    root.toggleAttribute('data-scrolled', y > 0);
    ticking = false;
  });
}
addEventListener('scroll', onScroll, { passive: true });
onScroll();

function message(text) {
  const p = document.createElement('p');
  p.className = 'message';
  p.textContent = text;
  grid.replaceChildren(p);
}

// ウィジェットは画面に近づいてから読み込む。ブラウザの loading="lazy" は先読みの範囲が広く、
// 最初の画面で全件を読み込んでしまうため、自分で見張る
const WIDGET_MARGIN = '400px 0px';
function loadWidget(iframe) { if (!iframe.src) iframe.src = iframe.dataset.src; }
const watcher = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      loadWidget(e.target);
      watcher.unobserve(e.target);
    }
  }, { rootMargin: WIDGET_MARGIN })
  : null;

function render(playlists) {
  const items = playlists
    .filter((p) => /^\d+$/.test(p?.id) && typeof p.title === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date))
    .sort((a, b) => b.date.localeCompare(a.date));
  count.textContent = String(items.length);
  if (items.length === 0) {
    message('まだプレイリストがありません。');
    return;
  }
  const frag = document.createDocumentFragment();
  for (const p of items) {
    const article = document.createElement('article');
    article.className = 'item';
    const date = document.createElement('p');
    date.className = 'item-date';
    const time = document.createElement('time');
    time.dateTime = p.date;
    time.textContent = p.date.replaceAll('-', '.');
    date.append(time);
    const title = document.createElement('h2');
    title.className = 'item-title';
    title.textContent = p.title;
    const frame = document.createElement('div');
    frame.className = 'frame';
    const iframe = document.createElement('iframe');
    iframe.dataset.src = `https://widget.qobuz.com/playlist/${p.id}?zone=JP-ja`;
    iframe.title = `${p.title}（Qobuz のプレーヤー）`;
    iframe.allow = 'autoplay; encrypted-media';
    frame.append(iframe);
    if (watcher) watcher.observe(iframe); else loadWidget(iframe);
    article.append(date, title, frame);
    frag.append(article);
  }
  grid.replaceChildren(frag);
}

try {
  const res = await fetch('playlists.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data?.version !== DATA_VERSION || !Array.isArray(data.playlists)) throw new Error('形式が違う');
  render(data.playlists);
} catch (e) {
  console.warn(e);
  count.textContent = '–';
  message('プレイリストを読み込めませんでした。時間をおいて開き直してください。');
}
grid.dataset.state = 'ready';
