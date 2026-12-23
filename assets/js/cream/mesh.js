// 把線條和形狀變成三角形。這裡只做幾何，不碰 WebGL。
// 座標：x 往右、y 往上（畫布平面），z 從畫布往外朝向看的人。

export const R = 15; // 奶油的半徑
const RIDGES = 8; // 星形擠花嘴有幾瓣
const DEEP = 0.19; // 溝有多深
const TWIST = 0.0105; // 擠的時候手會慢慢轉，稜線就跟著繞

/* ── 奶油 ─────────────────────────────────────────────────────────────── */

/** SVG 路徑（只用 M 和 C）→ 每隔 step 一個點 */
export function samplePath(d, step) {
  const n = d.match(/-?[\d.]+/g).map(Number);
  let [x0, y0] = n;
  const fine = [[x0, y0]];
  for (let i = 2; i < n.length; i += 6) {
    const [x1, y1, x2, y2, x3, y3] = n.slice(i, i + 6);
    const count = Math.ceil((Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2)) / 1.2);
    for (let k = 1; k <= count; k++) {
      const t = k / count;
      const u = 1 - t;
      const [a, b, c, e] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      fine.push([a * x0 + b * x1 + c * x2 + e * x3, a * y0 + b * y1 + c * y2 + e * y3]);
    }
    [x0, y0] = [x3, y3];
  }
  return respace(fine, step);
}

/** 讓點的間隔一樣長 */
export function respace(points, step) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  const count = Math.max(2, Math.round(total / step));
  const gap = total / count;
  const out = [points[0]];
  let need = gap;
  for (let i = 1; i < points.length; i++) {
    let [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    let len = Math.hypot(bx - ax, by - ay);
    while (len >= need && out.length < count) {
      const f = need / len;
      ax += (bx - ax) * f;
      ay += (by - ay) * f;
      out.push([ax, ay]);
      len -= need;
      need = gap;
    }
    need -= len;
  }
  out.push(points.at(-1));
  return out;
}

/** 記住哪裡已經有奶油，後來的疊上去才會墊高 */
export class Pile {
  cells = new Map();
  size = R * 2;
  key = (x, y) => Math.floor(x / this.size) * 4096 + Math.floor(y / this.size);
  add(x, y, s) {
    const k = this.key(x, y);
    if (!this.cells.has(k)) this.cells.set(k, []);
    this.cells.get(k).push(x, y, s);
  }
  /** (x, y) 這裡，比 before 更早擠的奶油有多高 */
  height(x, y, before) {
    const reach = R * 1.7;
    let near = reach;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const cell = this.cells.get(this.key(x + i * this.size, y + j * this.size));
        if (!cell) continue;
        for (let k = 0; k < cell.length; k += 3) if (cell[k + 2] < before) near = Math.min(near, Math.hypot(cell[k] - x, cell[k + 1] - y));
      }
    }
    return R * 1.15 * (1 - (near / reach) ** 2);
  }
}

const smooth = (list, reach) => list.map((_, i) => {
  let sum = 0;
  let weight = 0;
  for (let k = -reach; k <= reach; k++) {
    const w = Math.exp(-((k / reach) ** 2) * 2.5);
    sum += list[Math.min(list.length - 1, Math.max(0, i + k))] * w;
    weight += w;
  }
  return sum / weight;
});

/**
 * 一圈一圈的奶油。每個頂點：中心(3) 往外(3) 法線(3) 溝深(1) 位置 s(1)
 * s 是「擠到這裡一共走了多遠」，畫的時候只畫到擠花嘴的位置。
 */
export const RING_FLOATS = 11;
export function rings(points, { s0 = 0, radial = 48, radius = R, pile = null, remember = true }) {
  const count = points.length;
  const step = Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]) || 1;
  const data = new Float32Array(count * radial * RING_FLOATS);
  let lift = points.map(([x, y], i) => (pile ? pile.height(x, y, s0 + i * step - R * 3.2) : 0));
  if (pile) lift = smooth(lift, Math.max(1, Math.round((R * 1.3) / step)));
  if (pile && remember) points.forEach(([x, y], i) => pile.add(x, y, s0 + i * step));

  const spine = []; // 之後擠花嘴要沿著走
  let o = 0;
  for (let i = 0; i < count; i++) {
    const [x, y] = points[i];
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(count - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [tx, ty] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const s = s0 + i * step;

    // 轉彎太急的時候，內側的奶油擠在一起，不要翻過去
    const p = points[Math.max(0, i - 2)];
    const q = points[Math.min(count - 1, i + 2)];
    const turn = ((x - p[0]) * (q[1] - y) - (y - p[1]) * (q[0] - x)) / (Math.hypot(x - p[0], y - p[1]) * Math.hypot(q[0] - x, q[1] - y) * 2 * step || 1);

    // 頭尾收圓；手不會每一秒都一樣大力，所以粗細有一點點變化
    const head = Math.min(1, (i * step) / (radius * 1.05));
    const tail = Math.min(1, ((count - 1 - i) * step) / (radius * 1.35));
    const cap = Math.sqrt(1 - (1 - head) ** 2) * Math.sqrt(1 - (1 - tail) ** 2);
    const r = radius * cap * (1 + 0.035 * Math.sin(s * 0.19 + 2.2 * Math.sin(s * 0.041)));
    const z = radius * 0.74 + lift[i] + (1 - tail) ** 2 * radius * 0.5;
    spine.push([x, y, z, tx, ty, s]);

    for (let k = 0; k < radial; k++) {
      // 頂點跟著稜線一起轉，溝才會是一條順的線（radial 要是 16 的倍數，才會剛好有頂點落在溝底）
      const phase = (k / radial) * Math.PI * 2;
      const th = phase - s * TWIST;
      const wave = (RIDGES / 2) * phase;
      const lobe = Math.abs(Math.cos(wave));
      const rr = r * (1 - DEEP + DEEP * lobe);
      const slope = lobe < 0.01 ? 0 : -r * DEEP * (RIDGES / 2) * Math.sin(wave) * Math.sign(Math.cos(wave)); // dr/dθ
      const [c, sn] = [Math.cos(th), Math.sin(th)];
      // 斷面上的法線 (側邊, 往上)
      let ns = rr * c + slope * sn;
      let nu = rr * sn - slope * c;
      const nl = Math.hypot(ns, nu) || 1;
      ns /= nl;
      nu /= nl;
      let side = rr * c;
      const bend = turn * side; // > 0：在彎的內側
      if (bend > 0.85) side *= 0.85 / bend;
      const along = (1 - head) * -1 + (1 - tail) * 1; // 頭尾的法線往外倒
      const nz = Math.hypot(1, along);
      data[o++] = x;
      data[o++] = y;
      data[o++] = z;
      data[o++] = -ty * side;
      data[o++] = tx * side;
      data[o++] = rr * sn;
      data[o++] = (-ty * ns + tx * along) / nz;
      data[o++] = (tx * ns + ty * along) / nz;
      data[o++] = nu / nz;
      data[o++] = lobe;
      data[o++] = s;
    }
  }
  return { data, spine, count, length: (count - 1) * step };
}

/** 一圈接一圈的三角形編號 */
export function ringIndex(count, radial, base = 0) {
  const out = new Uint32Array((count - 1) * radial * 6);
  let o = 0;
  for (let i = 0; i < count - 1; i++) {
    for (let k = 0; k < radial; k++) {
      const a = base + i * radial + k;
      const b = base + i * radial + ((k + 1) % radial);
      out.set([a, b, a + radial, b, b + radial, a + radial], o);
      o += 6;
    }
  }
  return out;
}

/** 奶油貼著畫布那一圈的陰影：沿著線鋪一條中間深、兩邊淡的帶子。每個頂點 x y 濃度 s */
export function contact(spine, width) {
  const verts = [];
  const index = [];
  const row = (x, y, tx, ty, s, dark, left = width, right = width) => {
    verts.push(x - ty * left, y + tx * left, 0, s, x, y, dark, s, x + ty * right, y - tx * right, 0, s);
  };
  const [first, last] = [spine[0], spine.at(-1)];
  row(first[0] - first[3] * width, first[1] - first[4] * width, first[3], first[4], first[5], 0);
  spine.forEach(([x, y, z, tx, ty, s], i) => {
    // 彎得急的地方，內側縮窄一點，帶子才不會自己疊到自己
    const [a, b] = [spine[Math.max(0, i - 2)], spine[Math.min(spine.length - 1, i + 2)]];
    const bend = (a[3] * b[4] - a[4] * b[3]) / (b[5] - a[5] || 1);
    const room = Math.min(width, 0.85 / (Math.abs(bend) || 1e-6));
    row(x, y, tx, ty, s, Math.max(0, 1 - (z - R * 0.74) / (R * 1.4)), bend > 0 ? room : width, bend < 0 ? room : width);
  });
  row(last[0] + last[3] * width, last[1] + last[4] * width, last[3], last[4], last[5], 0);
  for (let i = 0; i < spine.length + 1; i++) {
    const a = i * 3;
    index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4);
  }
  return { verts, index };
}

/* ── 其他東西：便條、小旗、餅乾、方糖、糖粒、擠花袋、櫻桃 ───────────────── */

/** 每個頂點：位置(3) 法線(3) 顏色(3) 光澤(1) 貼紙(2) 屬於哪一組(1) */
export const SOLID_FLOATS = 13;
export const PLAIN = [0.002, 0.002]; // 貼紙圖上固定留白的一點

export class Solid {
  verts = [];
  index = [];
  group = 0;
  color = [1, 1, 1];
  gloss = 0.3;

  paint(hex, gloss = 0.3) {
    this.color = rgb(hex);
    this.gloss = gloss;
    return this;
  }
  vertex(p, n, uv = PLAIN) {
    this.verts.push(...p, ...n, ...this.color, this.gloss, ...uv, this.group);
    return this.verts.length / SOLID_FLOATS - 1;
  }
  quad(a, b, c, d) {
    this.index.push(a, b, c, a, c, d);
  }

  /** 圓角的方塊。face 有給的話，貼紙貼在朝上（up = 1）或朝下（-1）那一面；smooth = false 用比較少的三角形 */
  box([cx, cy, cz], [w, d, h], { round = 1.5, face = null, up = 1, smooth = true } = {}) {
    const half = [w / 2, d / 2, h / 2];
    const r = Math.min(round, ...half);
    // 六個面各自鋪格子；靠邊的格子（離核心 1、0.58、0.27、0 個圓角）往球面推，就變成圓角
    const cuts = smooth ? [1, 0.58, 0.27, 0] : [1, 0];
    const line = (i) => [...cuts.map((t) => -half[i] + r * (1 - t)), ...[...cuts].reverse().map((t) => half[i] - r * (1 - t))];
    for (let axis = 0; axis < 3; axis++) {
      for (const sign of [-1, 1]) {
        const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
        const [us, vs] = [line(u), line(v)];
        const ids = [];
        for (const a of us) {
          for (const b of vs) {
            const p = [0, 0, 0];
            p[axis] = sign * half[axis];
            p[u] = a;
            p[v] = b;
            const core = p.map((value, i) => Math.min(half[i] - r, Math.max(r - half[i], value)));
            const away = p.map((value, i) => value - core[i]);
            const len = Math.hypot(...away) || 1;
            const n = away.map((value) => value / len);
            const q = core.map((value, i) => value + n[i] * r);
            const uv = face && axis === 2 && sign === up ? [face[0] + ((q[0] + half[0]) / w) * (face[2] - face[0]), face[1] + (1 - (q[1] + half[1]) / d) * (face[3] - face[1])] : PLAIN;
            ids.push(this.vertex([q[0] + cx, q[1] + cy, q[2] + cz], n, uv));
          }
        }
        const m = vs.length;
        for (let i = 0; i < us.length - 1; i++) {
          for (let k = 0; k < m - 1; k++) {
            const a = ids[i * m + k];
            const b = ids[(i + 1) * m + k];
            const c = ids[(i + 1) * m + k + 1];
            const e = ids[i * m + k + 1];
            if (sign > 0) this.quad(a, b, c, e);
            else this.quad(a, e, c, b);
          }
        }
      }
    }
    return this;
  }

  /** 沿著 z 軸轉一圈的東西：profile 是 [半徑, 高度, 皺摺]；bumps(角度, 皺摺) 讓它不是正圓，tint(角度) 換顏色，round 補幾個中間點 */
  lathe([cx, cy, cz], profile, { sides = 32, bumps = null, tint = null, round = 1 } = {}) {
    if (round > 1) profile = soften(profile, round);
    const radius = (i, th) => Math.max(0, profile[i][0]) * (bumps ? bumps(th, profile[i][2] ?? 0) : 1);
    const base = this.verts.length / SOLID_FLOATS;
    const keep = this.color;
    for (let i = 0; i < profile.length; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(profile.length - 1, i + 1);
      for (let k = 0; k < sides; k++) {
        const th = (k / sides) * Math.PI * 2;
        const [c, s] = [Math.cos(th), Math.sin(th)];
        const r = radius(i, th);
        const dr = radius(b, th) - radius(a, th);
        const dz = profile[b][1] - profile[a][1];
        const e = 0.02;
        const dth = (radius(i, th + e) - radius(i, th - e)) / (2 * e) / (r || 1);
        const n = unit([c * dz + s * dth * Math.abs(dz), s * dz - c * dth * Math.abs(dz), -dr]);
        if (tint) this.color = tint(th);
        this.vertex([cx + c * r, cy + s * r, cz + profile[i][1]], n);
      }
    }
    this.color = keep;
    for (let i = 0; i < profile.length - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a = base + i * sides + k;
        const b = base + i * sides + ((k + 1) % sides);
        this.quad(a, b, b + sides, a + sides);
      }
    }
    return this;
  }

  /** 兩端圓的小棒子（糖粒、牙籤） */
  stick(a, b, r, sides = 10) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = unit(d);
    const u = unit(Math.abs(w[2]) < 0.9 ? cross(w, [0, 0, 1]) : cross(w, [1, 0, 0]));
    const v = cross(w, u);
    const base = this.verts.length / SOLID_FLOATS;
    const caps = [[a, -1, 0], [a, -1, 0.7], [a, -1, 1], [b, 1, 1], [b, 1, 0.7], [b, 1, 0]];
    for (const [p, way, out] of caps) {
      const along = way * Math.sqrt(1 - out * out);
      for (let k = 0; k < sides; k++) {
        const th = (k / sides) * Math.PI * 2;
        const n = [0, 1, 2].map((i) => (u[i] * Math.cos(th) + v[i] * Math.sin(th)) * out + w[i] * along);
        this.vertex([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], unit(n));
      }
    }
    for (let i = 0; i < caps.length - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const p = base + i * sides + k;
        const q = base + i * sides + ((k + 1) % sides);
        this.quad(p, q, q + sides, p + sides);
      }
    }
    return this;
  }

  ball(c, r, sides = 24) {
    const profile = [];
    for (let i = 0; i <= 12; i++) {
      const t = (i / 12) * Math.PI;
      profile.push([Math.sin(t) * r, -Math.cos(t) * r]);
    }
    return this.lathe(c, profile, { sides });
  }
}

/** 在折線的點之間補上圓滑的曲線（Catmull-Rom） */
function soften(points, times) {
  const out = [];
  const at = (i) => points[Math.min(points.length - 1, Math.max(0, i))];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < times; k++) {
      const t = k / times;
      out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
    }
  }
  return [...out, points.at(-1)];
}

export const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
