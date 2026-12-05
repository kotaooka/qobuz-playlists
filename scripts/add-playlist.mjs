// Issue フォーム「プレイリストを追加」の本文を読み、playlists.json の公演日の位置に 1 件足す。
// GitHub Actions（.github/workflows/add-playlist.yml）から呼ばれる。依存なしの Node.js で書く。
//
// 使い方：ISSUE_BODY='…' node scripts/add-playlist.mjs <playlists.json> <コメントを書き出すファイル>
//   終了コード 0：足した（標準出力に {"id","title"} の JSON）/ 1：足さなかった（理由はコメントのファイル）/ 2：スクリプトの誤り

import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const DATA_VERSION = 1;
export const MAX_TITLE = 100;

const HOSTS = ['open.qobuz.com', 'play.qobuz.com', 'widget.qobuz.com'];

/** 共有 URL からプレイリスト ID（数字の文字列、先頭の 0 なし）を取り出す。受け付けない形なら null。 */
export function parsePlaylistId(input) {
  let s = String(input ?? '').trim();
  if (!s) return null;
  if (!/^[a-z]+:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || !HOSTS.includes(u.hostname)) return null;
  const m = u.pathname.match(/^\/playlist\/(\d+)\/?$/);
  if (!m) return null;
  const id = m[1].replace(/^0+/, '');
  return id || null;
}

/** 公演日を YYYY-MM-DD にそろえる。区切りは - / . 、全角数字も可。暦に無い日や形の違うものは null。 */
export function parseDate(input) {
  const s = String(input ?? '').normalize('NFKC').trim();
  const m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return `${m[1]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Issue フォームの本文（### 見出しごとの欄）から URL・タイトル・公演日を読む。 */
export function parseIssueBody(body) {
  const fields = {};
  const parts = String(body ?? '').replace(/\r\n?/g, '\n').split(/^### +/m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf('\n');
    const name = (nl === -1 ? part : part.slice(0, nl)).trim();
    let value = nl === -1 ? '' : part.slice(nl + 1).trim();
    if (value === '_No response_') value = '';
    fields[name] = value;
  }
  return { url: fields['共有 URL'] ?? '', title: fields['タイトル'] ?? '', date: fields['公演日'] ?? '' };
}

/** data に 1 件足した新しいデータを返す（公演日の新しい順の位置へ）。足せなければ { ok: false, message }。 */
export function addPlaylist(data, { url, title, date }) {
  if (!data || data.version !== DATA_VERSION || !Array.isArray(data.playlists)) {
    return { ok: false, message: `playlists.json の形式が違います（version ${DATA_VERSION} の形式を読めるようにしてください）。` };
  }
  const id = parsePlaylistId(url);
  if (!id) {
    return { ok: false, message: 'URL の形が違います。Qobuz の共有メニューでコピーした `https://open.qobuz.com/playlist/数字` の形の URL を入れてください。' };
  }
  const cleanTitle = String(title ?? '').replace(/\s+/g, ' ').trim();
  if (!cleanTitle) return { ok: false, message: 'タイトルを入れてください。' };
  if ([...cleanTitle].length > MAX_TITLE) return { ok: false, message: `タイトルは ${MAX_TITLE} 文字までにしてください。` };
  const cleanDate = parseDate(date);
  if (!cleanDate) return { ok: false, message: '公演日を `2024-02-14` の形で入れてください（暦にある日付にしてください）。' };
  const dup = data.playlists.find((p) => String(p?.id).replace(/^0+/, '') === id);
  if (dup) return { ok: false, message: `このプレイリスト（ID ${id}）はすでに「${dup.title}」として載っています。` };
  const entry = { id, title: cleanTitle, date: cleanDate };
  const playlists = [...data.playlists];
  const at = playlists.findIndex((p) => String(p?.date ?? '') <= cleanDate);
  playlists.splice(at === -1 ? playlists.length : at, 0, entry);
  return { ok: true, entry, data: { ...data, playlists } };
}

async function main() {
  const [jsonPath, commentPath] = process.argv.slice(2);
  if (!jsonPath || !commentPath) {
    console.error('使い方：node scripts/add-playlist.mjs <playlists.json> <comment.md>');
    process.exit(2);
  }
  const data = JSON.parse(await readFile(jsonPath, 'utf8'));
  const r = addPlaylist(data, parseIssueBody(process.env.ISSUE_BODY));
  if (!r.ok) {
    await writeFile(commentPath, `追加しませんでした。${r.message}\n\nこの Issue を編集して直すと、もう一度試します。\n`);
    process.exit(1);
  }
  await writeFile(jsonPath, JSON.stringify(r.data, null, 2) + '\n');
  await writeFile(commentPath, `「${r.entry.title}」（${r.entry.date.replaceAll('-', '.')}・ID ${r.entry.id}）を追加しました。\n`);
  process.stdout.write(JSON.stringify({ id: r.entry.id, title: r.entry.title }) + '\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => { console.error(e); process.exit(2); });
}
