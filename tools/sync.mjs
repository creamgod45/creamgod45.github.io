// 更新網頁讀的兩份清單：
//   data/repos.json  GitHub 上公開的專案（全部專案）
//   data/posts.json  部落格最新的文章（開發筆記）
//
//   node tools/sync.mjs            Node 18 以上，不用裝套件
//
// GitHub Actions 每天會跑一次（.github/workflows/sync.yml）。
// 只有內容真的變了才寫檔，才不會每天多一個沒內容的 commit。
// 其中一邊連不上就留著舊的，另一邊照樣更新。
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const OWNER = process.argv[2] ?? process.env.GITHUB_REPOSITORY_OWNER ?? 'creamgod45';
const BLOG = 'https://www.creamgod45.lionfree.net/wordpress';

const get = async (url, headers = {}) => {
  const res = await fetch(url, { headers: { 'User-Agent': 'creamgod45.github.io sync', ...headers }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} 回應 ${res.status}`);
  return res.json();
};

async function repos() {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const all = [];
  for (let page = 1; ; page++) {
    const list = await get(`https://api.github.com/users/${encodeURIComponent(OWNER)}/repos?type=owner&per_page=100&page=${page}`, headers);
    all.push(...list);
    if (list.length < 100) break;
  }
  const day = (utc) => new Date(Date.parse(utc) + 8 * 36e5).toISOString().slice(0, 10); // 台灣的日期
  const web = (url) => (/^https?:\/\//.test(url ?? '') ? url : undefined);
  const list = all
    // 這個網站自己和個人檔案不列：自動更新的 commit 會讓它們的日期一直變
    .filter((r) => !r.private && r.name !== `${OWNER}.github.io` && r.name !== OWNER)
    .map((r) => ({
      name: r.name,
      description: r.description?.trim() || undefined,
      language: r.language ?? undefined,
      homepage: web(r.homepage),
      fork: r.fork || undefined, // fork 來的，在 notes.json 寫了說明才會出現在網頁上
      created: day(r.created_at),
      pushed: day(r.pushed_at),
    }))
    .sort((a, b) => b.pushed.localeCompare(a.pushed) || b.created.localeCompare(a.created) || a.name.localeCompare(b.name));
  if (!list.length) throw new Error('一個專案都沒拿到');
  return { owner: OWNER, repos: list };
}

async function posts() {
  // 標題裡會有 &#8211; 這種寫法，換回原本的字
  const plain = (html) => html.replace(/<[^>]*>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&').trim();
  const [list, categories] = await Promise.all([
    get(`${BLOG}/wp-json/wp/v2/posts?per_page=10&_fields=date,link,title,categories`),
    get(`${BLOG}/wp-json/wp/v2/categories?per_page=100&_fields=id,name`),
  ]);
  const name = new Map(categories.map((c) => [c.id, plain(c.name)]));
  const out = list
    .filter((p) => p.link.startsWith(`${BLOG}/`))
    .map((p) => ({ date: p.date.slice(0, 10), title: plain(p.title.rendered), link: p.link, tags: p.categories.map((id) => name.get(id)).filter(Boolean) }));
  if (!out.length) throw new Error('一篇文章都沒拿到');
  return { posts: out };
}

let failed = 0;
for (const [file, make] of [['repos.json', repos], ['posts.json', posts]]) {
  const path = fileURLToPath(new URL(`../data/${file}`, import.meta.url));
  try {
    const text = `${JSON.stringify(await make(), null, 2)}\n`;
    const old = await readFile(path, 'utf8').catch(() => '');
    if (old.replaceAll('\r\n', '\n') === text) console.log(`${file}：沒有變化`);
    else {
      await writeFile(path, text);
      console.log(`${file}：已更新`);
    }
  } catch (err) {
    failed++;
    console.log(`::warning::${file} 這次沒更新，先用舊的。${err.message}`);
  }
}
if (failed === 2) process.exitCode = 1; // 兩邊都失敗才算出錯
