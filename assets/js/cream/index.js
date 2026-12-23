// 奶油的舞台：把 lettering.js 的筆順擠成立體的奶油，鏡頭跟著擠花嘴走。
// 只用瀏覽器內建的 WebGL2，沒有任何函式庫。main.js 只要告訴它「看到第幾站」。
import { STROKES } from './lettering.js';
import { R, RING_FLOATS, Pile, contact, cross, respace, ringIndex, rings, samplePath, unit } from './mesh.js';
import * as G from './gl.js';
import { GROUPS, buildToppings, moveToppings } from './toppings.js';
import { OVERVIEW, STOPS } from './stops.js';

const FOV = (26 * Math.PI) / 180;
const SUN = unit([-0.5, 0.48, 0.74]); // 光從左上方來
const LEAN = unit([0.42, 0.5, 1]); //    擠花袋往右上方斜
const MOUTH = R * 1.1; //                擠花嘴離畫布多高
const CREAM = [1, 0.925, 0.79];
const COCOA = [0.13, 0.055, 0.05];
const MOST_PIXELS = 3.6e6;

const linear = (rgb) => rgb.map((v) => (v / 255) ** 2.2);
const mix = (a, b, f) => a + (b - a) * f;
const mixAll = (a, b, f) => a.map((v, i) => mix(v, b[i], f));
const ease = (f) => f * f * (3 - 2 * f);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const join = (list, Type) => {
  const out = new Type(list.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of list) {
    out.set(a, o);
    o += a.length;
  }
  return out;
};

/**
 * flavour  畫布的口味 { canvas: [紅, 綠, 藍], shade: 影子要乘多少 }，從 main.css 讀來的
 * sugar    每顆糖粒的顏色（一個專案一顆）
 * small    手機：三角形少一點
 * still    拍靜態圖用：背景透明、東西都不動（tools/stills.html）
 * strokes、places  要寫的字和鏡頭，平常就是名字
 */
export function mountCream(canvas, { flavour, sugar = [], small = false, still = false, strokes: writing = STROKES, places = STOPS, onLost = () => {} }) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: still, preserveDrawingBuffer: still, powerPreference: 'high-performance' });
  if (!gl) throw new Error('這個瀏覽器沒有 WebGL2');
  let dead = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    dead = true;
    onLost('顯示卡把畫面收走了');
  }, { once: true });

  /* ── 名字：一筆接著一筆，s 是一路走了多遠 ───────────────────────────── */
  const radial = small ? 32 : 48;
  const pile = new Pile();
  const spine = []; // 每一圈的 [x, y, z, 方向 x, 方向 y, s]
  const strokes = [];
  {
    const tubes = [];
    const indices = [];
    const shade = { verts: [], index: [] };
    let s = 0;
    for (const [, d] of writing) {
      const points = samplePath(d, small ? 3.4 : 2.7);
      const last = spine.at(-1);
      if (last) s = last[5] + 26 + Math.hypot(points[0][0] - last[0], points[0][1] - last[1]) * 0.55; // 提起來、移過去
      const tube = rings(points, { s0: s, radial, pile });
      tubes.push(tube.data);
      indices.push(ringIndex(tube.count, radial, spine.length * radial));
      addContact(shade, tube.spine, R * 2.3);
      strokes.push({ from: s, to: s + tube.length, ring: spine.length, rings: tube.count });
      spine.push(...tube.spine);
    }
    strokes.mesh = G.bundle(gl, [3, 3, 3, 2], join(tubes, Float32Array), join(indices, Uint32Array));
    strokes.shade = G.bundle(gl, [4], new Float32Array(shade.verts), new Uint32Array(shade.index));
  }
  const END = spine.at(-1)[5];

  /** s 走到這裡，要畫幾個三角形編號 */
  const drawn = (tip) => strokes.reduce((n, k) => {
    if (tip <= k.from) return n;
    return n + Math.min(k.rings - 1, Math.ceil(clamp((tip - k.from) / (k.to - k.from)) * (k.rings - 1)) + 1) * radial * 6;
  }, 0);

  /** s 走到這裡，擠花嘴在哪裡；兩筆中間會提起來飛過去 */
  const mouthAt = (tip) => {
    let k = strokes.findIndex((q) => tip < q.from);
    if (k < 0) k = strokes.length;
    const now = strokes[Math.max(0, k - 1)];
    const next = strokes[Math.min(strokes.length - 1, k)];
    if (tip > now.to && next !== now) {
      const f = ease(clamp((tip - now.to) / (next.from - now.to)));
      const [x, y, z] = mixAll(spine[now.ring + now.rings - 1], spine[next.ring], f);
      return [x, y, z + Math.sin(f * Math.PI) * R * 2.2];
    }
    const at = clamp((tip - now.from) / (now.to - now.from)) * (now.rings - 1);
    const i = Math.floor(at);
    return mixAll(spine[now.ring + i], spine[now.ring + Math.min(now.rings - 1, i + 1)], at - i).slice(0, 3);
  };

  // 每一站擠到哪裡停：stops.js 給一個點，從上一站往後找離它最近的位置
  let before = 0;
  const stops = places.map((stop) => {
    let [near, s] = [Infinity, END];
    for (const p of spine) {
      if (p[5] < before) continue;
      const d = Math.hypot(p[0] - stop.tip[0], p[1] - stop.tip[1]);
      if (d < near) [near, s] = [d, p[5]];
      if (near < 12 && d > 60) break;
    }
    before = s;
    return { ...stop, s };
  });

  /* ── 會一直變的奶油：訪客自己擠的，和便條之間的線 ────────────────────── */
  const liveTube = (max, sides) => {
    const b = G.bundle(gl, [3, 3, 3, 2], new Float32Array(max * sides * RING_FLOATS), ringIndex(max, sides), gl.DYNAMIC_DRAW);
    return {
      ...b,
      max,
      runs: [], // 每一條從第幾圈開始、有幾圈
      put(first, tube) {
        gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, first * sides * RING_FLOATS * 4, tube.data);
        return { first, count: tube.count, tip: Infinity };
      },
      draw(at) {
        gl.bindVertexArray(b.vao);
        for (const run of this.runs) {
          gl.uniform1f(at.uTip, Math.min(run.tip, 1e8));
          gl.drawElements(gl.TRIANGLES, (run.count - 1) * sides * 6, gl.UNSIGNED_INT, run.first * sides * 24);
        }
      },
    };
  };

  /* ── 配料 ───────────────────────────────────────────────────────────── */
  const { solid, sheet, things } = buildToppings(spine, sugar);
  const props = G.bundle(gl, [3, 3, 4, 2, 1], new Float32Array(solid.verts), new Uint32Array(solid.index));
  const groups = new Float32Array(GROUPS * 16);
  const paper = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, paper);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
  if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);

  const cords = liveTube(160, 16);
  function tie() {
    const [a, b, c] = things.notes;
    cords.runs = [[a, b], [b, c], [c, a]].map(([p, q], i) => {
      const bow = 14 * (i === 1 ? -1 : 1);
      const [dx, dy] = [q.x - p.x, q.y - p.y];
      const len = Math.hypot(dx, dy) || 1;
      const points = Array.from({ length: 25 }, (_, k) => {
        const f = k / 24;
        const out = Math.sin(f * Math.PI) * bow;
        return [p.x + dx * f - (dy / len) * out, p.y + dy * f + (dx / len) * out];
      });
      return cords.put(i * 50, rings(respace(points, Math.max(3, len / 45)), { radial: 16, radius: 1.9 }));
    });
  }
  tie();

  /* ── 影子 ───────────────────────────────────────────────────────────── */
  const SHADOW = small ? 1536 : 2048;
  const depth = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, depth);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  const dark = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, dark);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers([gl.NONE]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const plane = G.bundle(gl, [2], new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), new Uint32Array([0, 1, 2, 0, 2, 3]));
  const P = {
    ground: G.program(gl, G.GROUND_VS, G.GROUND_FS),
    contact: G.program(gl, G.CONTACT_VS, G.CONTACT_FS),
    cream: G.program(gl, G.CREAM_VS, G.CREAM_FS),
    creamDepth: G.program(gl, G.CREAM_DEPTH_VS, G.DEPTH_FS),
    solid: G.program(gl, G.solidVs(GROUPS), G.SOLID_FS),
    solidDepth: G.program(gl, G.solidDepthVs(GROUPS), G.DEPTH_FS),
  };

  /* ── 鏡頭 ───────────────────────────────────────────────────────────── */
  // main.js 改 goal，畫面慢慢跟上。t = 第幾站、over = 拉遠看全名（0–1）、box = 主角放在畫面的哪一塊（左 上 右 下）
  const goal = { t: 0, over: 0, box: [0.5, 0.1, 1, 1] };
  const now = { ...goal };
  let paint = { canvas: linear(flavour.canvas), shade: flavour.shade };
  let intro = still ? 1 : 0;
  let scale = Math.min(devicePixelRatio || 1, 2);
  let size = [1, 1];
  let cam = null;

  function resize() {
    const [w, h] = [canvas.clientWidth || 1, canvas.clientHeight || 1];
    const k = Math.min(scale, Math.sqrt(MOST_PIXELS / (w * h))); // 大螢幕不用畫到每一點，看不出差別，省很多電
    size = [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
    if (canvas.width !== size[0]) canvas.width = size[0];
    if (canvas.height !== size[1]) canvas.height = size[1];
  }

  /** 第 t 站的鏡頭；中間照比例走，路上會跟著擠花嘴、稍微拉遠 */
  function poseAt(t) {
    const i = clamp(Math.floor(t), 0, stops.length - 1);
    const a = stops[i];
    const b = stops[Math.min(stops.length - 1, i + 1)];
    const f = a === b ? 0 : clamp(t - i);
    const e = ease(f);
    const tip = mix(a.s, b.s, ease(clamp((f - 0.05) / 0.9)));
    const road = Math.sin(f * Math.PI) ** 2;
    const follow = road * (b.follow ?? 0.5);
    const mouth = mouthAt(tip);
    const far = 1 + road * (b.back ?? 0.16);
    return {
      tip,
      look: [mix(mix(a.look[0], b.look[0], e), mouth[0], follow), mix(mix(a.look[1], b.look[1], e), mouth[1], follow), mix(a.look[2], b.look[2], e) * far, mix(a.look[3], b.look[3], e) * far],
      tilt: mix(a.tilt, b.tilt, e),
      turn: mix(a.turn ?? 0, b.turn ?? 0, e),
    };
  }

  function camera() {
    const p = poseAt(now.t);
    const o = ease(now.over);
    const look = mixAll(p.look, OVERVIEW.look, o);
    const aspect = size[0] / size[1];
    const [x0, y0, x1, y1] = now.box;
    const h = Math.max(look[3] / (y1 - y0), look[2] / ((x1 - x0) * aspect)); // 寬和高都要放得進去
    const dist = h / (2 * Math.tan(FOV / 2));
    const tilt = (mix(p.tilt, OVERVIEW.tilt, o) * Math.PI) / 180;
    const turn = (mix(p.turn, 0, o) * Math.PI) / 180;
    const back = [Math.sin(tilt) * Math.sin(turn), -Math.sin(tilt) * Math.cos(turn), Math.cos(tilt)];
    const right = [Math.cos(turn), Math.sin(turn), 0];
    const up = cross(back, right);
    const eye = [look[0] + back[0] * dist, look[1] + back[1] * dist, back[2] * dist];
    const [sx, sy] = [x0 + x1 - 1, 1 - y0 - y1];
    const mat = G.mul(G.perspective(FOV, aspect, dist * 0.08, dist * 6, sx, sy), G.view(eye, right, up, back));
    cam = { eye, at: [look[0], look[1], 0], right, up, back, h, aspect, sx, sy, mat, tip: p.tip };
  }

  /** 畫面上的點（0–1）落在畫布的哪裡 */
  function onCanvas(px, py, z = 0) {
    if (!cam) return null;
    const f = Math.tan(FOV / 2);
    const x = (px * 2 - 1 - cam.sx) * f * cam.aspect;
    const y = (1 - py * 2 - cam.sy) * f;
    const d = cam.right.map((v, i) => v * x + cam.up[i] * y - cam.back[i]);
    const k = (z - cam.eye[2]) / d[2];
    return k > 0 ? [cam.eye[0] + d[0] * k, cam.eye[1] + d[1] * k] : null;
  }
  /** 反過來：畫布上的點在畫面的哪裡（0–1） */
  function onScreen([x, y, z = 0]) {
    const m = cam.mat;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) / 2, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) / 2];
  }

  /* ── 換你擠：看全名的時候可以自己擠奶油 ───────────────────────────────── */
  const hand = { tube: null, shade: null, raw: null, spines: [], used: 0, at: null, press: 0, s: 1e4, pile: new Pile() };
  const HAND_R = 11;
  // 疊在名字上、也疊在自己之前擠的上面；刮掉的時候只忘掉自己擠的
  const both = {
    height: (x, y, s) => Math.max(pile.height(x, y, s), hand.pile.height(x, y, s)),
    add: (x, y, s) => hand.pile.add(x, y, s),
  };
  function squeeze(done = false) {
    const points = respace(round(hand.raw), 3);
    const room = hand.tube.max - hand.used;
    if (points.length > room) points.length = Math.max(3, room);
    const tube = rings(points, { s0: hand.s, radial: small ? 16 : 32, radius: HAND_R, pile: both, remember: done });
    const run = hand.tube.put(hand.used, tube);
    hand.tube.runs[hand.spines.length] = run;
    if (done) {
      hand.spines.push(tube.spine);
      hand.used += tube.count;
      hand.s += tube.length + 500;
      const all = { verts: [], index: [] };
      for (const line of hand.spines) addContact(all, line, HAND_R * 2.1);
      G.drop(gl, hand.shade);
      hand.shade = G.bundle(gl, [4], new Float32Array(all.verts), new Uint32Array(all.index));
    } else run.tip = hand.s + tube.length;
  }
  const piping = {
    /** 擠花袋跟著游標走；null = 放回旁邊 */
    hover(at) {
      hand.at = at;
    },
    start(at) {
      hand.tube ??= liveTube(small ? 1600 : 3000, small ? 16 : 32);
      if (hand.used > hand.tube.max - 40) return false; // 奶油用完了
      hand.raw = [at];
      hand.at = at;
      return true;
    },
    move(at) {
      if (!hand.raw) return;
      hand.at = at;
      const last = hand.raw.at(-1);
      if (Math.hypot(at[0] - last[0], at[1] - last[1]) < 5) return;
      hand.raw.push(at);
      squeeze();
    },
    end() {
      if (!hand.raw) return;
      if (hand.raw.length < 2) hand.raw.push([hand.raw[0][0] + 9, hand.raw[0][1] + 5]); // 點一下也有一小坨
      squeeze(true);
      hand.raw = null;
    },
    clear() {
      if (hand.tube) hand.tube.runs = [];
      G.drop(gl, hand.shade);
      Object.assign(hand, { raw: null, spines: [], used: 0, shade: null, pile: new Pile() });
    },
    get empty() {
      return !hand.spines.length;
    },
  };

  /* ── 拖便條 ─────────────────────────────────────────────────────────── */
  const notes = {
    at(px, py) {
      const p = onCanvas(px, py, 4);
      if (!p) return null;
      return things.notes.find((n) => {
        const [dx, dy] = [p[0] - n.x, p[1] - n.y];
        const [c, s] = [Math.cos(-n.turn), Math.sin(-n.turn)];
        return Math.abs(dx * c - dy * s) < n.w / 2 + 2 && Math.abs(dx * s + dy * c) < n.h / 2 + 2;
      }) ?? null;
    },
    drag(note, px, py, grip) {
      const p = onCanvas(px, py, 4);
      if (!p) return;
      note.x = clamp(p[0] - grip[0], -60, 760);
      note.y = clamp(p[1] - grip[1], 125, 260);
      note.held = true;
      tie();
    },
    drop(note) {
      note.held = false;
    },
  };

  /* ── 畫一張 ─────────────────────────────────────────────────────────── */
  function sunlight() {
    // 影子圖只照看得到的範圍；一格一格對齊，鏡頭動的時候影子才不會抖
    const half = Math.max(cam.h * cam.aspect, cam.h * 1.25) * 0.62 + 60;
    const right = unit(cross([0, 1, 0], SUN));
    const up = cross(SUN, right);
    const mid = onCanvas(0.5, 0.5) ?? cam.at;
    const texel = (half * 2) / SHADOW;
    const snap = (axis) => Math.round((mid[0] * axis[0] + mid[1] * axis[1]) / texel) * texel;
    const [a, b] = [snap(right), snap(up)];
    const eye = [0, 1, 2].map((i) => right[i] * a + up[i] * b + SUN[i] * 900);
    return { mat: G.mul(G.ortho(half, half, 10, 2600), G.view(eye, right, up, SUN)), texel };
  }

  function draw(time) {
    resize();
    camera();
    const tip = intro < 1 ? stops[0].s * ease(intro) : cam.tip;
    const mouth = mouthAt(tip);
    const count = drawn(tip);

    // 擠花袋：在路上才出來擠；停下來的時候退到畫面外，不要擋到字。第一站和自己擠的時候例外
    const near = Math.abs(now.t - Math.round(now.t));
    const rest = now.t < 0.5 ? 0 : 1 - ease(clamp((near - 0.02) / 0.16));
    const over = ease(clamp(now.over * 1.2 - 0.1));
    let hold = [mouth[0] + rest * 230, mouth[1] + rest * 430, mouth[2] + MOUTH + rest * 430 + (still ? 0 : Math.sin(time * 1.7) * 0.7)];
    hold = mixAll(hold, [935, 70, 40], over);
    if (hand.at) {
      hand.press = mix(hand.press, hand.raw ? 1 : 0, 0.35);
      hold = mixAll(hold, [hand.at[0], hand.at[1], both.height(hand.at[0], hand.at[1], Infinity) + mix(R * 3, HAND_R * 1.75, hand.press)], over);
    }
    things.notes.forEach((n) => (n.up = mix(n.up ?? 0, n.held ? 9 : 0, 0.25)));
    moveToppings(groups, { things, t: now.t, over: now.over, time, hold, lean: LEAN, still });
    const lift = MOUTH * (1 - rest) * (1 - over);
    const sun = sunlight();

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dark);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 3);
    const pipes = (at, mat, color) => {
      gl.uniformMatrix4fv(at.uCam, false, mat);
      gl.uniform1f(at.uMouth, lift);
      gl.uniform1f(at.uTip, tip);
      if (color) gl.uniform3fv(at.uColor, CREAM);
      gl.bindVertexArray(strokes.mesh.vao);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
      if (hand.tube) {
        gl.uniform1f(at.uMouth, HAND_R * 0.9);
        hand.tube.draw(at);
      }
      if (things.out?.[1] > 0.4 || (still && now.t > 0.85)) {
        if (color) gl.uniform3fv(at.uColor, COCOA);
        gl.uniform1f(at.uMouth, 0);
        cords.draw(at);
      }
    };
    gl.useProgram(P.creamDepth.p);
    pipes(P.creamDepth.at, sun.mat, false);
    const solids = (at, mat) => {
      gl.disable(gl.CULL_FACE);
      gl.uniformMatrix4fv(at.uCam, false, mat);
      gl.uniformMatrix4fv(at.uGroups, false, groups);
      gl.bindVertexArray(props.vao);
      gl.drawElements(gl.TRIANGLES, props.count, gl.UNSIGNED_INT, 0);
    };
    gl.useProgram(P.solidDepth.p);
    solids(P.solidDepth.at, sun.mat);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, ...size);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const start = ({ p, at }) => {
      gl.useProgram(p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, depth);
      gl.uniform1i(at.uShadow, 0);
      gl.uniformMatrix4fv(at.uCam, false, cam.mat);
      gl.uniformMatrix4fv(at.uShadowMat, false, sun.mat);
      gl.uniform1f(at.uTexel, sun.texel);
      gl.uniform3fv(at.uSun, SUN);
      gl.uniform3fv(at.uEye, cam.eye);
      gl.uniform3fv(at.uCanvas, paint.canvas);
      gl.uniform3fv(at.uShade, paint.shade);
      return at;
    };

    let at = start(P.ground);
    gl.disable(gl.CULL_FACE);
    gl.uniform3fv(at.uAt, cam.at);
    gl.uniform1f(at.uClear, still ? 1 : 0);
    gl.bindVertexArray(plane.vao);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0);

    at = start(P.contact);
    gl.enable(gl.BLEND);
    if (still) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    else gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    gl.uniform1f(at.uClear, still ? 1 : 0);
    gl.depthMask(false);
    gl.uniform1f(at.uTip, tip);
    gl.bindVertexArray(strokes.shade.vao);
    gl.drawElements(gl.TRIANGLES, strokes.shade.count, gl.UNSIGNED_INT, 0);
    if (hand.shade) {
      gl.uniform1f(at.uTip, 1e8);
      gl.bindVertexArray(hand.shade.vao);
      gl.drawElements(gl.TRIANGLES, hand.shade.count, gl.UNSIGNED_INT, 0);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    at = start(P.cream);
    gl.enable(gl.CULL_FACE);
    pipes(at, cam.mat, true);

    at = start(P.solid);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, paper);
    gl.uniform1i(at.uSticker, 1);
    solids(at, cam.mat);
    gl.bindVertexArray(null);
  }

  /* ── 時間 ───────────────────────────────────────────────────────────── */
  let running = false;
  let active = true;
  let last = 0;
  let clock = 0;
  let labels = null;
  let odd = false;
  const pace = [];
  function step(ms) {
    if (!running || dead) return;
    requestAnimationFrame(step);
    const dt = Math.min(0.05, (ms - last) / 1000 || 0.016);
    last = ms;
    if (!active || document.hidden) return;
    clock += dt;
    // 鏡頭停下來以後，剩下的只有小旗在晃：一秒畫 30 張就好
    const moving = intro < 1 || hand.at || things.notes.some((n) => n.held) || Math.abs(goal.t - now.t) + Math.abs(goal.over - now.over) + goal.box.reduce((s, v, k) => s + Math.abs(v - now.box[k]), 0) > 0.002;
    odd = !odd;
    if (!moving && odd) return;
    settle(1 - Math.exp(-dt * 5.2));
    if (intro < 1) intro = Math.min(1, intro + dt / (goal.t > 0.05 ? 0.4 : 2.4)); // 等不及往下捲的話，趕快擠完
    draw(clock);
    labels?.(onScreen);

    // 連續一陣子都跑不到 40 張，就降一點解析度
    if (moving) pace.push(dt);
    if (pace.length === 50) {
      const slow = pace.sort((a, b) => a - b)[25] > 0.026;
      pace.length = 0;
      if (slow && scale > 0.75) scale = Math.max(0.75, scale * 0.8);
    }
  }
  function settle(k) {
    const near = (a, b, f, tiny) => (Math.abs(b - a) < tiny ? b : mix(a, b, f));
    now.t = near(now.t, goal.t, k, 0.0004);
    now.over = near(now.over, goal.over, k * 0.7, 0.0006);
    now.box = mixAll(now.box, goal.box, k);
  }

  return {
    goal,
    stops,
    things,
    notes,
    piping,
    onCanvas,
    onScreen,
    start() {
      running = true;
      requestAnimationFrame(step);
    },
    setActive(on) {
      active = on;
    },
    setFlavour(f) {
      paint = { canvas: linear(f.canvas), shade: f.shade };
    },
    /** 不要動畫，直接到位 */
    jump() {
      settle(1);
      now.over = goal.over;
    },
    skipIntro() {
      intro = 1;
    },
    onLabels(fn) {
      labels = fn;
    },
    frame: draw,
  };
}

function addContact(all, line, width) {
  const { verts, index } = contact(line, width);
  const first = all.verts.length / 4;
  for (const i of index) all.index.push(i + first);
  for (const v of verts) all.verts.push(v);
}

/** 把手抖的線修順（Chaikin，修兩次） */
function round(points) {
  let out = points;
  for (let n = 0; n < 2 && out.length > 2; n++) {
    const next = [out[0]];
    for (let i = 0; i < out.length - 1; i++) {
      const [a, b] = [out[i], out[i + 1]];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    next.push(out.at(-1));
    out = next;
  }
  return out;
}
