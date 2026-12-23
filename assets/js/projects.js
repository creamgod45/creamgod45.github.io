// 專案清單：data/repos.json（GitHub Actions 每天更新）配上 data/notes.json（手寫的中文說明）。

// 糖粒的顏色，清單上的標記和 3D 奶油上的是同一份。沒列到的語言是白色
export const SUGAR = { Java: '#ff8b3d', PHP: '#7c8cff', Kotlin: '#bd74ff', JavaScript: '#ffd23f', Rust: '#f2553d', CSS: '#38b8f2', SCSS: '#38b8f2', Python: '#3cc08e', TypeScript: '#2f8cf0', HTML: '#ff5c86', Swift: '#ff7a59', 'C#': '#69bd4f' };
export const sugarOf = (language) => SUGAR[language] ?? '#ffffff';

export const getJson = (url) => fetch(url).then((r) => {
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
});

export async function loadProjects(base = 'data/') {
  const [data, notes] = await Promise.all([getJson(`${base}repos.json`), getJson(`${base}notes.json`)]);
  const works = data.repos
    .filter((r) => !notes.hide.includes(r.name) && (!r.fork || notes.repos[r.name])) // fork 來的，寫了說明才列
    .map((r) => {
      const n = notes.repos[r.name] ?? {};
      const w = { ...r, title: n.title ?? r.name, kind: n.kind ?? '其他', text: n.text ?? r.description ?? '', site: n.site ?? r.homepage, url: `https://github.com/${data.owner}/${r.name}` };
      w.words = [w.title, w.name, w.kind, w.text, w.language, n.words].filter(Boolean).join(' ').toLowerCase();
      return w;
    });
  return { works, kinds: notes.kinds };
}
