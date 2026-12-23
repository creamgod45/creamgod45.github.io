// 奶油旁邊的配料，和拿來擠奶油的擠花袋。
// 每一組（group）有自己的位置，可以單獨動；跟著哪一站出現，寫在 things 裡。
import { R, Solid, cross, unit } from './mesh.js';

const BAG = 0;
const NOTES = 1; //   3 張便條
const FLAGS = 4; //   6 面小旗
const WAFERS = 10; // 5 塊餅乾
const CUBES = 15;
const SUGAR = 16; //  6 把糖粒
const CHERRY = 22;
export const GROUPS = 23;

/* ── 貼紙：便條、小旗上的字，和餅乾的紋路，全部畫在同一張圖上 ─────────────── */
const SHEET = 1024;
const cell = (x, y, w, h) => [x / SHEET, y / SHEET, (x + w) / SHEET, (y + h) / SHEET];

const NOTE_TEXT = [['先丟上來', '#ffd56b'], ['再連起來', '#a9e0c0'], ['慢慢長大', '#d3c8ff']];
// 「奶油」在 LanguageManager 介面支援的語言裡怎麼說；最後一面還沒翻，外掛就是在找這種
const FLAG_TEXT = ['奶油', 'cream', 'クリーム', '크림', 'ครีม', ''];
const FONT = '"Cream Round", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';

function stickers() {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = SHEET;
  const c = sheet.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, SHEET, SHEET);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const text = (words, x, y, w, size) => {
    c.font = `${size}px ${FONT}`;
    const wide = c.measureText(words).width;
    if (wide > w) c.font = `${Math.floor((size * w) / wide)}px ${FONT}`;
    c.fillText(words, x, y);
  };
  const faces = { notes: [], flags: [] };
  NOTE_TEXT.forEach(([words], i) => {
    const [x, y, w, h] = [16 + i * 336, 16, 320, 240];
    c.fillStyle = '#3a2430';
    text(words, x + w / 2, y + 86, w - 44, 66);
    c.globalAlpha = 0.28;
    for (const [k, long] of [[0, 0.72], [1, 0.5]]) {
      c.beginPath();
      c.roundRect(x + 40, y + 148 + k * 34, (w - 80) * long, 13, 7);
      c.fill();
    }
    c.globalAlpha = 1;
    faces.notes.push(cell(x, y, w, h));
  });
  FLAG_TEXT.forEach((words, i) => {
    const [x, y, w, h] = [16 + (i % 3) * 336, 280 + Math.floor(i / 3) * 190, 320, 174];
    c.fillStyle = '#3a2430';
    if (words) text(words, x + w * 0.45, y + h / 2 + 4, w * 0.66, 84);
    else {
      c.fillStyle = '#d8344f';
      c.fillRect(x, y, w, h);
      c.strokeStyle = '#fff';
      c.lineWidth = 9;
      c.setLineDash([26, 18]);
      c.strokeRect(x + 34, y + 38, w * 0.58, h - 76);
    }
    faces.flags.push(cell(x, y, w, h));
  });
  // 餅乾：邊緣烤得比較深，中間壓一排小洞
  const [bx, by, bw] = [16, 680, 300];
  const bake = c.createRadialGradient(bx + bw / 2, by + bw / 2, bw * 0.2, bx + bw / 2, by + bw / 2, bw * 0.72);
  bake.addColorStop(0, '#fff');
  bake.addColorStop(1, '#d9a873');
  c.fillStyle = bake;
  c.fillRect(bx, by, bw, bw);
  c.fillStyle = 'rgb(120 66 30 / 0.62)';
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) c.fill(circle(bx + bw * (0.17 + i * 0.22), by + bw * (0.17 + k * 0.22), 10));
  faces.biscuit = cell(bx, by, bw, bw);
  return { sheet, faces };
}
const circle = (x, y, r) => {
  const p = new Path2D();
  p.arc(x, y, r, 0, Math.PI * 2);
  return p;
};

/* ── 草莓：一格一塊方糖 ─────────────────────────────────────────────────── */
const BERRY = [
  '...GG.G..',
  '.GGGGGGG.',
  '..GGGGG..',
  '.RRRGRRR.',
  'RRSRRRSRR',
  'RRRRSRRRR',
  'RSRRRRRSR',
  '.RRRSRRR.',
  '.RRRRRRR.',
  '..RSRSR..',
  '...RRR...',
  '....R....',
];

/** spine 是整條奶油的中線，用來找「奶油的表面在哪裡」；sugar 是每顆糖粒的顏色 */
export function buildToppings(spine, sugar) {
  const solid = new Solid();
  const { sheet, faces } = stickers();
  const things = { notes: [], flags: [], wafers: [], sugar: [] };
  const random = dice(45);
  const top = (x, y) => spine.reduce((best, p) => {
    const d = Math.hypot(p[0] - x, p[1] - y);
    return d < best.d - 0.5 || (d < best.d + 3 && p[2] > best.p[2]) ? { d: Math.min(d, best.d), p } : best;
  }, { d: Infinity, p: spine[0] }).p[2] + R * 0.6;

  /* 擠花袋：嘴巴在原點，往 +z 長 */
  solid.group = BAG;
  const metal = solid.paint('#ffffff', 2);
  metal.lathe([0, 0, 0], [[9.2, 0, 0.36], [10.2, 3, 0.3], [12.2, 10, 0.18], [14.4, 18, 0.06], [16.6, 27, 0], [17, 31, 0]], { sides: 64, round: 3, bumps: (th, deep) => 1 - deep * (0.5 - 0.5 * Math.cos(th * 8)) });
  metal.lathe([0, 0, 0], [[16.8, 29], [19, 29.2], [20.2, 30.6], [20.4, 33.5], [20.2, 36.4], [19, 37.8], [16.5, 38]], { sides: 64, round: 2 });
  const stripe = [[0.85, 0.19, 0.31], [1, 0.965, 0.9]];
  solid.paint('#fff3df', 0.2).lathe([0, 0, 0], [[17.4, 37, 0.1], [20, 42, 0.07], [25, 52, 0.045], [30.5, 66, 0.03], [34.5, 83, 0.03], [35, 99, 0.04], [31, 114, 0.07], [22, 126, 0.14], [12, 134, 0.2], [8.6, 139, 0.16], [10.5, 145, 0.1], [18, 153, 0.15], [25, 161, 0.2], [27.5, 165, 0.22]], {
    sides: 96,
    round: 3,
    bumps: (th, deep) => 1 + deep * (Math.cos(th * 7) * 0.55 + Math.cos(th * 11 + 1.3) * 0.3),
    tint: (th) => stripe[Math.floor((th / (Math.PI * 2)) * 12 + 0.25) % 2],
  });

  /* 便條 */
  [[222, 178, -5], [286, 194, 4], [276, 146, -3]].forEach(([x, y, turn], i) => {
    solid.group = NOTES + i;
    solid.paint(NOTE_TEXT[i][1], 0.25).box([0, 0, 2.6], [47, 35, 4.4], { round: 2.2, face: faces.notes[i] });
    things.notes.push({ x, y, turn: (turn * Math.PI) / 180, w: 47, h: 35 });
  });

  /* 小旗：插在 e 上面 */
  [[291, 74, 40, 7], [326, 101, 34, -3], [292, 10, 34, 5], [363, 86, 34, 4], [326, 47, 26, -4], [381, 36, 36, 6]].forEach(([x, y, tall, turn], i) => {
    solid.group = FLAGS + i;
    solid.paint('#e9c490', 0.2).stick([0, 0, -12], [0, 0, tall], 1.1, 8);
    flag(solid.paint('#fffdf6', 0.12), tall, 36, 19.5, faces.flags[i]);
    things.flags.push({ x, y, z: top(x, y), turn: (turn * Math.PI) / 180 });
  });

  /* 餅乾：排成一個小小的網頁，上面是選單、左邊是側欄 */
  [[0, 27, 86, 14], [-32, -5, 22, 44], [13, 6, 60, 22], [-2, -18, 28, 18], [29, -18, 28, 18]].forEach(([x, y, w, h], i) => {
    solid.group = WAFERS + i;
    const uv = faces.biscuit;
    const face = [uv[0], uv[1], uv[0] + (uv[2] - uv[0]) * Math.min(1, w / 44), uv[1] + (uv[3] - uv[1]) * Math.min(1, h / 44)];
    solid.paint('#edb873', 0.18).box([0, 0, 3.2], [w, h, 5], { round: 2.3, face });
    solid.paint('#fff1d8', 0.3).box([0, 0, 0], [w - 2, h - 2, 3], { round: 1.2 });
    solid.paint('#9a5a45', 0.18).box([0, 0, -3.2], [w, h, 5], { round: 2.3, face, up: -1 }); // 翻過來是巧克力口味
    things.wafers.push({ x: 484 + x, y: 166 + y });
  });

  /* 方糖草莓 */
  solid.group = CUBES;
  const size = 7.3;
  BERRY.forEach((line, j) => [...line].forEach((k, i) => {
    if (k === '.') return;
    const shade = 0.93 + random() * 0.07;
    const color = { G: '#7cc25e', R: '#ea4a60', S: '#ffe2a0' }[k];
    solid.paint(color, 0.35);
    solid.color = solid.color.map((v) => v * shade);
    const tall = size * (k === 'S' ? 1.35 : 1) * (0.92 + random() * 0.16);
    solid.box([(i - 4) * size, (5.5 - j) * size, tall / 2], [size - 0.35, size - 0.35, tall], { round: 0.9, smooth: false });
  }));
  things.cubes = { x: 648, y: 176 };

  /* 糖粒：撒在 G 上面，一個專案一顆 */
  const near = (p, q) => q && Math.hypot(p[0] - q[0], p[1] - q[1]) < 30;
  const inG = spine.filter((p, i) => p[1] < -118 && p[0] < 140 && near(p, spine[i - 6]) && near(p, spine[i + 6])); // 筆畫的頭尾比較細，糖粒會站不住
  if (inG.length) sugar.forEach((color, i) => { // 寫別的字（404）的時候沒有 G，就不撒
    solid.group = SUGAR + (i % 6);
    const p = inG[Math.floor(((i + 0.5 + (random() - 0.5) * 0.7) / sugar.length) * inG.length)];
    const th = Math.PI * (0.5 + (random() - 0.5) * 0.62);
    const side = [-p[4], p[3], 0];
    const n = unit([side[0] * Math.cos(th), side[1] * Math.cos(th), Math.sin(th)]);
    const a = random() * Math.PI * 2;
    const flat = cross(n, [p[3], p[4], 0]);
    const along = [0, 1, 2].map((k) => [p[3], p[4], 0][k] * Math.cos(a) + flat[k] * Math.sin(a));
    const at = [0, 1, 2].map((k) => [p[0], p[1], p[2]][k] + n[k] * (R * 0.98));
    solid.paint(color, 0.5).stick(at.map((v, k) => v - along[k] * 4.2), at.map((v, k) => v + along[k] * 4.2), 2, 10);
    things.sugar.push({ at, color });
  });

  /* 最後的櫻桃，也是整個名字的句點 */
  solid.group = CHERRY;
  solid.paint('#c81e3c', 0.95).lathe([0, 0, 0], [[0, 0], [7, 0.8], [13, 5], [16, 12], [16.2, 18], [13.6, 24.5], [8.6, 28], [4, 27.2], [1.2, 25.4], [0, 25]], { sides: 40 });
  solid.paint('#6f8f3f', 0.3).stick([0, 0, 24], [3, 5, 40], 1, 8).stick([3, 5, 40], [9, 14, 54], 0.95, 8).stick([9, 14, 54], [10.5, 16, 57], 1.6, 8);
  things.cherry = { x: 806, y: -332 };

  return { solid, sheet, things };
}

/** 小旗的布：右邊剪一個缺口，微微捲起來 */
function flag(solid, tall, w, h, face) {
  const N = 10;
  const bend = (f) => Math.sin(f * 3.4) * 2.6 * f;
  const ids = [];
  for (let i = 0; i <= N; i++) {
    const f = i / N;
    const slope = (bend(f + 0.01) - bend(f - 0.01)) / 0.02 / w;
    for (const v of [0, 0.5, 1]) {
      const cut = v === 0.5 ? 1 - 0.2 * Math.max(0, f - 0.9) * 10 : 1;
      const uv = [face[0] + (face[2] - face[0]) * f * cut, face[1] + (face[3] - face[1]) * v];
      ids.push(solid.vertex([w * f * cut, bend(f), tall - h * v], unit([slope, -0.5, 1]), uv)); // 法線往上偷一點，紙旗才透亮
    }
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < 2; k++) solid.quad(ids[i * 3 + k], ids[i * 3 + k + 1], ids[i * 3 + k + 4], ids[i * 3 + k + 3]);
}

/* ── 每一張畫面：東西擺哪裡 ─────────────────────────────────────────────── */
const mix = (a, b, f) => a + (b - a) * f;
const clamp = (v) => Math.min(1, Math.max(0, v));
/** 冒出來的時候稍微超過一點再縮回來 */
const pop = (f) => (f <= 0 ? 0 : f >= 1 ? 1 : 1 + 2.4 * (f - 1) ** 3 + 1.4 * (f - 1) ** 2);

function place(out, group, [x, y, z], turn = 0, size = 1) {
  const [c, s] = [Math.cos(turn) * size, Math.sin(turn) * size];
  out.set([c, s, 0, 0, -s, c, 0, 0, 0, 0, size, 0, x, y, z, 1], group * 16);
}

export function moveToppings(out, { things, t, over, time, hold, lean, still }) {
  // 字差不多擠好了，配料才一個一個上；往回捲就收起來。everyone 記住每一站上到哪裡（秒）
  const dt = Math.min(0.1, Math.max(0, time - (things.time ?? time)));
  things.time = time;
  const everyone = (things.out ??= {});
  const shown = (stop, wait = 0, long = 0.42) => {
    if (still) return over > 0.5 || t > stop - 0.16 ? 1 : 0;
    return clamp(((everyone[stop] ?? 0) - wait) / long);
  };
  for (let stop = 1; stop <= 5; stop++) {
    const on = over > 0.5 || t > stop - 0.16;
    everyone[stop] = Math.min(2, Math.max(0, (everyone[stop] ?? 0) + (on ? dt : -dt * 3)));
  }

  things.notes.forEach((n, i) => place(out, NOTES + i, [n.x, n.y, n.up ?? 0], n.turn, pop(shown(1, i * 0.13))));
  things.flags.forEach((f, i) => {
    const s = shown(2, i * 0.09);
    // 旗桿往後斜，旗面才會朝著看的人；沒事會輕輕晃
    const turn = f.turn + (still ? 0 : Math.sin(time * 1.6 + i * 1.7) * 0.07);
    const [c, n, k] = [Math.cos(turn), Math.sin(turn), pop(s)];
    const [cl, sl] = [Math.cos(0.72), Math.sin(0.72)];
    out.set([c * k, n * k, 0, 0, -n * cl * k, c * cl * k, -sl * k, 0, -n * sl * k, c * sl * k, cl * k, 0, f.x, f.y, f.z + (1 - s) * 50, 1], (FLAGS + i) * 16);
  });

  // 餅乾：每 3.6 秒只換一塊，其他的完全不動
  const beat = still ? 0 : time / 3.6;
  things.wafers.forEach((w, i) => {
    const s = pop(shown(3, i * 0.08));
    const turn = Math.floor(beat) % 5 === i ? clamp((beat % 1) * 2.2) : 1;
    const times = Math.floor((beat - i) / 5) + 1;
    const a = Math.PI * (times - 1 + turn * turn * (3 - 2 * turn));
    const up = Math.sin(turn * Math.PI) * 26 + 6;
    out.set([s, 0, 0, 0, 0, Math.cos(a) * s, Math.sin(a) * s, 0, 0, -Math.sin(a) * s, Math.cos(a) * s, 0, w.x, w.y, up, 1], (WAFERS + i) * 16);
  });

  place(out, CUBES, [things.cubes.x, things.cubes.y, 0], 0.1, pop(shown(4)));
  for (let i = 0; i < 6; i++) {
    const s = shown(5, i * 0.12, 0.6);
    place(out, SUGAR + i, [0, 0, (1 - s * s) * 210], 0, s > 0 ? 1 : 0);
  }
  const drop = over > 0 ? clamp((over - 0.72) / 0.24) : 0;
  place(out, CHERRY, [things.cherry.x, things.cherry.y, (1 - drop * drop) * 210], 0.4, drop > 0 ? 1.15 : 0);

  const sway = still ? 0 : Math.sin(time * 1.1) * 0.02;
  const w = unit([lean[0] + sway, lean[1] + sway * 0.6, lean[2]]);
  const u = unit(cross([0, 1, 0], w));
  const v = cross(w, u);
  out.set([...u, 0, ...v, 0, ...w, 0, ...hold, 1], BAG * 16);
}

/** 每次重新整理都一樣的亂數 */
function dice(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
