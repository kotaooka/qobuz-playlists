import { VERSION } from './version.js';

const DATA_VERSION = 1;
const grid = document.getElementById('grid');
const count = document.getElementById('count');

document.getElementById('version').textContent = `v${VERSION}`;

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

const wide = matchMedia('(min-width: 768px)');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const widgetUrl = (id) => `https://widget.qobuz.com/playlist/${id}?zone=JP-ja`;
const WARM_KEEP_MS = 10000;

function warmWidget(id) {
  if (wide.matches || navigator.connection?.saveData || grid.querySelector('.frame')) return;
  const iframe = document.createElement('iframe');
  iframe.className = 'warm';
  iframe.tabIndex = -1;
  iframe.setAttribute('aria-hidden', 'true');
  iframe.addEventListener('load', () => setTimeout(() => iframe.remove(), WARM_KEEP_MS), { once: true });
  iframe.src = widgetUrl(id);
  document.body.append(iframe);
}

function whenIdle(fn) {
  const run = () => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 1000));
  if (document.readyState === 'complete') run(); else addEventListener('load', run, { once: true });
}

function makeFrame(p) {
  const frame = document.createElement('div');
  frame.className = 'frame';
  const iframe = document.createElement('iframe');
  iframe.dataset.src = widgetUrl(p.id);
  iframe.title = `${p.title}（Qobuz のプレーヤー）`;
  iframe.allow = 'autoplay; encrypted-media';
  frame.append(iframe);
  return frame;
}

function openItem(article, { now = false } = {}) {
  const stub = article.querySelector('.stub');
  if (!stub) return null;
  let frame = article.querySelector('.frame');
  if (frame) {
    frame.classList.remove('is-preloading');
    stub.remove();
  } else {
    frame = makeFrame(article.playlist);
    stub.replaceWith(frame);
  }
  article.classList.add('is-open');
  const iframe = frame.querySelector('iframe');
  if (now || !watcher) loadWidget(iframe); else watcher.observe(iframe);
  return iframe;
}

function makeStub(article, p) {
  const stub = document.createElement('button');
  stub.type = 'button';
  stub.className = 'stub';
  stub.setAttribute('aria-label', `試聴：${p.title}`);
  stub.innerHTML = '<span class="stub-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span><span class="stub-text" aria-hidden="true">試聴</span>';
  const preload = () => {
    if (article.querySelector('.frame')) return;
    const frame = makeFrame(p);
    frame.classList.add('is-preloading');
    article.append(frame);
    loadWidget(frame.querySelector('iframe'));
  };
  stub.addEventListener('pointerdown', (e) => { if (e.button === 0) preload(); });
  stub.addEventListener('click', async (e) => {
    const byKeyboard = e.detail === 0;
    if (stub.dataset.tearing) return;
    if (!reduceMotion.matches && stub.animate) {
      stub.dataset.tearing = '';
      preload();
      await stub.animate([
        { transform: 'none', opacity: 1 },
        { transform: 'translate(3px, 1px) rotate(5deg)', opacity: 1, offset: 0.4 },
        { transform: 'translate(12px, 22px) rotate(13deg)', opacity: 0 },
      ], { duration: 480, easing: 'cubic-bezier(.4, .1, .6, 1)', fill: 'forwards' }).finished.catch(() => {});
    }
    const iframe = openItem(article, { now: true });
    if (byKeyboard) iframe?.focus();
  });
  return stub;
}

wide.addEventListener('change', () => {
  if (wide.matches) for (const a of grid.querySelectorAll('.item:not(.is-open)')) openItem(a);
});

function render(playlists) {
  const items = playlists
    .filter((p) => /^\d+$/.test(p?.id) && typeof p.title === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date))
    .sort((a, b) => b.date.localeCompare(a.date));
  count.textContent = String(items.length);
  if (items.length === 0) {
    message('まだプレイリストがありません。');
    return;
  }
  const byYear = new Map();
  for (const p of items) {
    const y = p.date.slice(0, 4);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(p);
  }
  const frag = document.createDocumentFragment();
  for (const [year, list] of byYear) {
    const heading = document.createElement('h2');
    heading.className = 'year';
    const num = document.createElement('span');
    num.className = 'year-num';
    num.textContent = year;
    const n = document.createElement('span');
    n.className = 'year-count';
    n.textContent = `${list.length} 公演`;
    heading.append(num, n);
    frag.append(heading);
    for (const p of list) {
      const article = document.createElement('article');
      article.className = 'item';
      article.playlist = p;
      const date = document.createElement('p');
      date.className = 'item-date';
      const time = document.createElement('time');
      time.dateTime = p.date;
      time.textContent = p.date.replaceAll('-', '.');
      date.append(time);
      const title = document.createElement('h3');
      title.className = 'item-title';
      title.textContent = p.title;
      article.append(date, title, makeStub(article, p));
      if (wide.matches) openItem(article);
      frag.append(article);
    }
  }
  grid.replaceChildren(frag);
  whenIdle(() => warmWidget(items[0].id));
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
