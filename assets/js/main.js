// 頁面的互動。沒有用任何套件，也不會連到別的網站。
// 3D 奶油（cream/）需要的時候才載入；這裡只負責告訴它「看到第幾站」「畫布是什麼口味」。
import { getJson, loadProjects, sugarOf } from './projects.js';

const root = document.documentElement;
const params = new URLSearchParams(location.search);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const portrait = matchMedia('(max-width: 760px), (max-width: 1000px) and (orientation: portrait)'); // 跟 main.css 一樣
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const save = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 不能存就算了 */
  }
};
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
function link(href, text) {
  const a = el('a', '', text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.append(el('span', 'sr', '（另開新分頁）'));
  return a;
}

/* ── 專案清單 ───────────────────────────────────────────────────────────── */
const DAY = 864e5;
/** 台灣的今天，算「幾天前」用 */
const today = (() => {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date()).split('-').map(Number);
  return { y, stamp: Date.UTC(y, m - 1, d) };
})();
function ago(date) {
  const [y, m] = date.split('-').map(Number);
  const days = Math.round((today.stamp - Date.parse(date)) / DAY);
  if (days <= 0) return '今天更新';
  if (days === 1) return '昨天更新';
  if (days < 30) return `${days} 天前更新`;
  return y === today.y ? `${m} 月更新` : `${y} 年 ${m} 月更新`;
}

const projects = loadProjects().catch((err) => {
  console.info('專案清單讀不到，請改用 GitHub 的連結。', err?.message ?? err);
  return { works: [], kinds: [] };
});

/* ── 口味 ───────────────────────────────────────────────────────────────── */
let cream = null;
const flavourButtons = $$('[data-flavour-set]');
/** 顏色只寫在 main.css，這裡讀出來給 3D 用 */
const flavourNow = () => {
  const style = getComputedStyle(root);
  const canvas = style.getPropertyValue('--canvas').trim();
  const rgb = canvas.startsWith('#') ? [1, 3, 5].map((i) => parseInt(canvas.slice(i, i + 2), 16)) : canvas.match(/[\d.]+/g).slice(0, 3).map(Number);
  return { canvas: rgb, shade: style.getPropertyValue('--shade').trim().split(/\s+/).map(Number) };
};
function showFlavour() {
  const now = flavourButtons.find((b) => b.dataset.flavourSet === root.dataset.flavour);
  flavourButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === now)));
  $('[data-flavour-name]').textContent = now.textContent;
  // CSS 的顏色會慢慢變過去，3D 每一格都跟著讀，兩邊才不會差一截
  const until = performance.now() + 800;
  const follow = () => {
    cream?.setFlavour(flavourNow());
    if (performance.now() < until) requestAnimationFrame(follow);
    else $('meta[name="theme-color"]').content = `rgb(${flavourNow().canvas.map(Math.round).join(' ')})`;
  };
  follow();
}
showFlavour();
flavourButtons.forEach((b) => b.addEventListener('click', () => {
  root.dataset.flavour = b.dataset.flavourSet;
  save('cream:flavour', b.dataset.flavourSet);
  showFlavour();
}));

/* ── 3D 奶油 ────────────────────────────────────────────────────────────── */
const canvas = $('[data-cream]');
const fxToggle = $('[data-fx-toggle]');
let loading = null;

function loadCream() {
  loading ??= (async () => {
    const [{ mountCream }, { works }] = await Promise.all([
      import('./cream/index.js'),
      projects,
      document.fonts.load('24px "Cream Round"', '先丟上來再連起來慢慢長大').catch(() => {}), // 便條和小旗上的字
    ]);
    cream = mountCream(canvas, {
      flavour: flavourNow(),
      sugar: works.map((w) => sugarOf(w.language)),
      small: portrait.matches,
      onLost(why) {
        setMap(false);
        cream = null;
        usePictures(why);
      },
    });
    measure();
    follow();
    cream.jump();
    if (scrollY > innerHeight * 0.4) cream.skipIntro(); // 不是從最上面開始看，就不用等開場
    cream.onLabels(placeLabels);
    cream.start();
    root.classList.add('cream-ready');
  })().catch((err) => usePictures(err?.message ?? err));
  return loading;
}
function usePictures(why) {
  console.info('3D 奶油開不起來，改放圖片。', why);
  root.classList.remove('cream-ready');
  root.classList.add('no-3d');
  fxToggle.hidden = true;
}
function setFx(on) {
  root.dataset.fx = on ? 'on' : 'off';
  fxToggle.textContent = on ? '關掉 3D' : '打開 3D';
  if (on) loadCream().then(() => { measure(); follow(); });
  else cream?.setActive(false);
  measure();
}
fxToggle.addEventListener('click', () => {
  const on = root.dataset.fx !== 'on';
  const near = $$('main .stop').find((s) => s.getBoundingClientRect().bottom > innerHeight * 0.4); // 版面高度會變，回到同一段
  setFx(on);
  near?.scrollIntoView({ behavior: 'instant', block: 'start' });
  save('cream:3d', on ? 'on' : 'off');
});

/* ── 捲到哪裡，鏡頭就到哪裡 ─────────────────────────────────────────────── */
const stops = $$('[data-stop]');
const parts = $$('main > section');
const list = $('[data-solid]');
let keys = []; // [捲動位置, 第幾站, 拉遠多少, 主角放哪一塊]，中間照比例走

/** 畫布多大。不能用 innerWidth：Windows 的捲軸會佔掉一條，奶油就會擠在游標旁邊 */
const view = () => [canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight];

/** 文字佔了哪裡，奶油就放在剩下的地方；[上, 下] 是直的畫面可以用的高度 */
function boxFor(id, text, bottom) {
  const [w, h] = view();
  if (portrait.matches) return [0.025, 78 / h, 0.975, Math.min(0.58, Math.max(0.31, bottom / h))];
  if (id === 'hero') return [(text.right + 34) / w, 0.08, 0.97, 0.98];
  if (id === 'contact') return [(text.right + 60) / w, 0.1, 0.985, Math.min(0.94, bottom / h)];
  return [0.02, 0.13, text.left / w - 0.035, 0.96];
}

function measure() {
  const vh = innerHeight;
  const on = root.dataset.fx === 'on' && !root.classList.contains('no-3d');
  keys = [];
  for (const section of stops) {
    const id = section.dataset.stop;
    const text = $('.stop__text', section).getBoundingClientRect();
    const top = text.top + scrollY;
    // 文字擺好的位置：直的畫面貼著下緣，橫的畫面放中間；比畫面高的話，從頭開始看
    const rest = id === 'hero' ? 0 : Math.max(0, Math.min(top - 78, portrait.matches ? top + text.height - vh : top + text.height / 2 - vh / 2));
    // 點選單就停在這裡
    const part = section.closest('section');
    part.style.scrollMarginTop = on ? `${Math.round(part.getBoundingClientRect().top + scrollY - rest)}px` : '';
    if (!cream) continue;

    const t = cream.stops.findIndex((s) => s.id === id);
    const over = id === 'contact' ? 1 : 0;
    const box = boxFor(id, text, id === 'hero' ? top + 30 : portrait.matches ? vh - text.height + 14 : Infinity);
    // 這一段鏡頭不動，讓人好好看；文字比畫面高的話，看完才走
    const from = id === 'hero' ? 0 : rest - vh * 0.2;
    const to = id === 'works' ? list.getBoundingClientRect().bottom + scrollY - vh * 0.8 : Math.max(rest + vh * 0.18, top + text.height - vh * 0.88);
    keys.push([from, t, over, box], [Math.max(from + 1, to), t, over, box]);
    if (id === 'contact') { // 捲到最底會多出頁尾，名字就再讓一點
      const end = document.documentElement.scrollHeight - vh;
      keys.push([end, t, over, boxFor(id, text, portrait.matches ? top - end + 8 : vh - $('.foot').offsetHeight - 6)]);
    }
  }
  for (let i = 1; i < keys.length; i++) keys[i][0] = Math.max(keys[i][0], keys[i - 1][0] + 1);
}

function follow() {
  // 目前在哪一段：導覽列掉一顆糖粒
  const line = innerHeight * 0.5;
  const current = parts.filter((s) => s.getBoundingClientRect().top <= line).at(-1)?.id;
  $$('[data-spy]').forEach((a) => {
    if (a.dataset.spy.split(' ').includes(current)) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  });

  if (!cream || root.dataset.fx !== 'on') return;
  const g = cream.goal;
  if (mapOpen) {
    Object.assign(g, { t: cream.stops.length - 1, over: 1, box: portrait.matches ? [0.03, 0.14, 0.97, 0.76] : [0.05, 0.13, 0.95, 0.8] });
    cream.setActive(true);
    return;
  }
  const y = scrollY;
  let k = keys.findIndex(([at]) => at > y);
  if (k < 0) k = keys.length;
  const [a, b] = [keys[Math.max(0, k - 1)], keys[Math.min(keys.length - 1, k)]];
  const f = a === b ? 0 : Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
  const mix = (p, q) => p + (q - p) * f;
  g.t = mix(a[1], b[1]);
  g.over = mix(a[2], b[2]);
  g.box = a[3].map((v, i) => mix(v, b[3][i]));

  // 被專案清單整個蓋住的時候就不用畫
  const r = list.getBoundingClientRect();
  cream.setActive(!(r.top <= 0 && r.bottom >= innerHeight));
}

const tip = $('[data-tip]');
let pointed = null; // 正指著哪一顆糖粒
let queued = false;
const queue = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    follow();
  });
};
addEventListener('scroll', () => {
  pointed = null;
  tip.hidden = true;
  queue();
}, { passive: true });
new ResizeObserver(() => {
  measure();
  queue();
}).observe(document.body);
addEventListener('resize', () => {
  measure();
  queue();
});

/* ── 指著糖粒、拖便條 ───────────────────────────────────────────────────── */
const onPage = (e) => cream && !mapOpen && root.dataset.fx === 'on' && !e.target.closest?.('a, button, input, [popover], .stop__text, .works__list, .bar');
const at = (e) => {
  const [w, h] = view();
  return [e.clientX / w, e.clientY / h];
};

function sugarAt(e) {
  if (!onPage(e) || Math.abs(cream.goal.t - cream.stops.findIndex((s) => s.id === 'works')) > 0.2) return null;
  const [w, h] = view();
  let best = null;
  cream.things.sugar.forEach(({ at: spot }, i) => {
    const [x, y] = cream.onScreen(spot).map((v, k) => v * (k ? h : w));
    const d = Math.hypot(x - e.clientX, y - e.clientY);
    if (d < (best?.d ?? 20)) best = { d, i, x, y };
  });
  return best;
}
async function pointAt(e) {
  const hit = sugarAt(e);
  if (hit?.i === pointed?.i) return;
  pointed = hit;
  tip.hidden = !hit;
  if (!hit) return;
  const { works } = await projects;
  tip.textContent = works[hit.i].title;
  tip.style.left = `${Math.min(view()[0] - 90, Math.max(90, hit.x))}px`;
  tip.style.top = `${hit.y}px`;
}
const noteAt = (e) => (onPage(e) && Math.abs(cream.goal.t - 1) < 0.25 ? cream.notes.at(...at(e)) : null);

let held = null;
addEventListener('pointermove', (e) => {
  if (held) return cream?.notes.drag(held.note, ...at(e), held.grip);
  if (e.pointerType !== 'mouse') return;
  pointAt(e);
  document.body.style.cursor = pointed ? 'pointer' : noteAt(e) ? 'grab' : '';
}, { passive: true });
addEventListener('pointerdown', (e) => {
  const note = noteAt(e);
  if (note) {
    const p = cream.onCanvas(...at(e), 4);
    held = { note, grip: [p[0] - note.x, p[1] - note.y] };
    e.preventDefault();
  } else if (e.pointerType !== 'mouse') pointAt(e);
});
for (const type of ['pointerup', 'pointercancel']) {
  addEventListener(type, () => {
    if (held) cream?.notes.drop(held.note);
    held = null;
  });
}
// 手指按到便條的時候，不要把頁面捲走
$('#boarderless').addEventListener('touchstart', (e) => {
  const finger = e.touches[0];
  if (e.touches.length === 1 && noteAt({ target: e.target, clientX: finger.clientX, clientY: finger.clientY })) e.preventDefault();
}, { passive: false });
addEventListener('click', async (e) => {
  if (e.pointerType !== 'mouse' || !pointed || !sugarAt(e)) return;
  const { works } = await projects;
  link(works[pointed.i].url, '').click();
});

/* ── 拉遠看，和自己擠奶油 ───────────────────────────────────────────────── */
const map = $('[data-map]');
const clearButton = $('[data-map-clear]');
let mapOpen = false;
let opener = null;
let labels = [];

/** 標籤疊在一起就讓開：上半部的往上推，下半部的往下推 */
function placeLabels(onScreen) {
  if (!mapOpen) return;
  const [w, h] = view();
  const spots = labels.map((l) => {
    l.w ||= l.a.offsetWidth;
    l.h ||= l.a.offsetHeight;
    const [x, y] = onScreen(l.spot);
    return { ...l, way: l.spot[1] > 0 ? -1 : 1, x: Math.min(w - l.w / 2 - 6, Math.max(l.w / 2 + 6, x * w)), y: y * h };
  });
  const placed = [];
  for (const s of spots.sort((p, q) => (p.y - q.y) * p.way)) {
    const beside = placed.filter((o) => o.way === s.way && Math.abs(o.x - s.x) < (o.w + s.w) / 2 + 4).sort((p, q) => (p.y - q.y) * s.way);
    for (const o of beside) if (Math.abs(o.y - s.y) < s.h + 4) s.y = o.y + (s.h + 5) * s.way; // 照順序一路讓過去
    placed.push(s);
    s.a.style.setProperty('--x', Math.round(s.x));
    s.a.style.setProperty('--y', Math.round(s.y));
  }
}
function setMap(open) {
  if (!cream || open === mapOpen) return;
  mapOpen = open;
  map.hidden = !open;
  root.classList.toggle('is-map', open);
  $('#main').inert = $('.foot').inert = open;
  tip.hidden = true;
  if (open) {
    if (!labels.length) {
      labels = cream.stops.filter((s) => s.label).map(({ id, name, label }) => {
        const a = el('a', '', name);
        a.href = `#${id}`;
        $('[data-map-labels]').append(a);
        return { a, spot: label };
      });
    }
    $('[data-map-close]').focus({ preventScroll: true });
  } else {
    cream.piping.end();
    cream.piping.hover(null);
    opener?.focus({ preventScroll: true });
  }
  follow();
}
$$('[data-map-open]').forEach((b) => b.addEventListener('click', () => {
  opener = b;
  setMap(!mapOpen);
}));
$('[data-map-close]').addEventListener('click', () => setMap(false));
clearButton.addEventListener('click', () => {
  cream.piping.clear();
  clearButton.hidden = true;
  $('[data-map-close]').focus({ preventScroll: true });
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && mapOpen) setMap(false);
});
map.addEventListener('click', (e) => {
  if (e.target.closest('a')) setMap(false);
});
$$('.bar a').forEach((a) => a.addEventListener('click', () => setMap(false)));

map.addEventListener('pointerdown', (e) => {
  const spot = cream.onCanvas(...at(e), 6);
  if (e.target.closest('a, button') || !spot || !cream.piping.start(spot)) return;
  map.setPointerCapture(e.pointerId);
});
map.addEventListener('pointermove', (e) => {
  const spot = cream.onCanvas(...at(e), 6);
  if (!spot) return;
  cream.piping.hover(spot);
  cream.piping.move(spot);
});
for (const type of ['pointerup', 'pointercancel']) {
  map.addEventListener(type, () => {
    cream.piping.end();
    clearButton.hidden = cream.piping.empty;
  });
}
map.addEventListener('pointerleave', () => cream.piping.hover(null));

/* ── 選單：點了連結就關起來 ─────────────────────────────────────────────── */
const menu = $('#menu');
menu.addEventListener('click', (e) => {
  if (e.target.closest('a')) menu.hidePopover();
});

/* ── 36 個坑：踩到哪一格就說哪一格 ──────────────────────────────────────── */
{
  const waffle = $('[data-waffle]');
  const pit = $('[data-pit]');
  const roles = $('[data-roles]');
  const cells = $$('li', waffle);
  const buttons = cells.map((li, i) => {
    const button = el('button');
    button.type = 'button';
    button.tabIndex = i ? -1 : 0;
    button.append(el('span', 'sr', $('b', li).textContent));
    const words = { name: $('b', li).textContent, text: $('span', li).textContent };
    li.replaceChildren(button);
    const step = () => {
      buttons.forEach((b) => {
        b.setAttribute('aria-pressed', String(b === button));
        b.tabIndex = b === button ? 0 : -1;
      });
      pit.replaceChildren(el('b', '', words.name), words.text);
    };
    button.addEventListener('click', step);
    button.addEventListener('focus', step);
    button.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && step());
    return button;
  });
  waffle.addEventListener('keydown', (e) => {
    const move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 6, ArrowUp: -6 }[e.key];
    const next = move && buttons[buttons.indexOf(document.activeElement) + move];
    if (!next) return;
    e.preventDefault();
    next.focus({ preventScroll: true });
  });
  let role = '';
  $$('button', roles).forEach((b) => {
    b.append(` ${cells.filter((li) => li.dataset.role === b.dataset.roleSet).length}`);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      role = role === b.dataset.roleSet ? '' : b.dataset.roleSet; // 再按一次就取消
      $$('button', roles).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.roleSet === role)));
      cells.forEach((li) => li.classList.toggle('dry', !!role && li.dataset.role !== role));
    });
  });
  roles.hidden = pit.hidden = false;
  buttons[0].click();
}

/* ── 全部專案 ───────────────────────────────────────────────────────────── */
projects.then(({ works, kinds: names }) => {
  if (!works.length) return;
  const tilt = (i) => `${((i * 47) % 70) - 35}deg`;
  const sugar = (name, i) => {
    const node = el('span', 'sugar', name);
    node.style.setProperty('--sugar', sugarOf(name));
    node.style.setProperty('--tilt', tilt(i));
    return node;
  };
  const items = works.map((w, i) => {
    const li = el('li', `repo${w.created && today.stamp - Date.parse(w.created) < 7 * DAY ? ' repo--new' : ''}`);
    const h = el('h3');
    h.append(link(w.url, w.title));
    li.append(h);
    if (w.text) li.append(el('p', '', w.text));
    const meta = el('p', 'repo__meta');
    if (w.language) meta.append(sugar(w.language, i));
    meta.append(el('span', '', ago(w.pushed)));
    if (w.site) meta.append(link(w.site, '打開來看'));
    li.append(meta);
    return li;
  });
  $('[data-repos]').replaceChildren(...items);
  $('[data-works-note]').textContent = `一共 ${works.length} 個，最近更新的排前面。`;

  const count = new Map();
  for (const { language } of works) if (language) count.set(language, (count.get(language) ?? 0) + 1);
  $('[data-langs]').replaceChildren(...[...count].sort((a, b) => b[1] - a[1]).map(([name, n], i) => {
    const li = el('li');
    li.append(sugar(name, i), ` ${n}`);
    return li;
  }));

  let kind = '';
  let all = false;
  const FIRST = 12;
  const find = $('[data-find]');
  const more = $('[data-more]');
  const show = () => {
    const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    works.forEach((w, i) => {
      const match = (!kind || w.kind === kind) && words.every((q) => w.words.includes(q));
      if (match) n++;
      items[i].hidden = !match || (!all && n > FIRST);
    });
    more.hidden = all || n <= FIRST;
    more.textContent = `顯示全部 ${n} 個`;
    $('[data-empty]').hidden = n > 0;
  };
  const kinds = $('[data-kinds]');
  kinds.append(...['', ...names.filter((k) => works.some((w) => w.kind === k))].map((k) => {
    const b = el('button', '', k || '全部');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(k === kind));
    b.addEventListener('click', () => {
      kind = k;
      $$('button', kinds).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      show();
    });
    return b;
  }));
  find.addEventListener('input', show);
  more.addEventListener('click', () => {
    const next = items.find((li) => li.hidden);
    all = true;
    show();
    $('a', next)?.focus({ preventScroll: true });
  });
  $('[data-works-tools]').hidden = false;
  show();
});

/* ── 筆記：最新的五篇 ───────────────────────────────────────────────────── */
const posts = getJson('data/posts.json').then(({ posts: all }) => {
  $('[data-posts]').replaceChildren(...all.slice(0, 5).map((p) => {
    const li = el('li');
    const time = el('time', '', p.date.replaceAll('-', '.'));
    time.dateTime = p.date;
    li.append(time, link(p.link, p.title));
    return li;
  }));
}).catch((err) => console.info('筆記讀不到，請直接到部落格看。', err?.message ?? err));

setFx(root.dataset.fx === 'on');
if (calm.matches) root.style.scrollBehavior = 'auto';

// 直接打開 #about 這種網址：清單和 3D 都好了以後位置會變，再對準一次（人已經自己捲動就不管了）
const target = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
if (target) {
  let moved = false;
  for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(type, () => (moved = true), { once: true, passive: true });
  Promise.all([projects, posts, loading]).then(() => requestAnimationFrame(() => {
    if (moved) return;
    measure();
    target.scrollIntoView({ behavior: 'instant' });
    follow();
    cream?.jump();
  }));
}
