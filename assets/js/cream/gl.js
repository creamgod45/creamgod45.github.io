// WebGL2 的小工具和所有著色器。
// 光只有一盞，從左上方來；顏色都先換成線性再算，最後才換回螢幕的顏色。

export function program(gl, vertex, fragment) {
  const build = (type, text) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp int;\n${text}`);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const p = gl.createProgram();
  gl.attachShader(p, build(gl.VERTEX_SHADER, vertex));
  gl.attachShader(p, build(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const at = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(p, i);
    at[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
  }
  return { p, at };
}

/** 一包頂點：layout 是每個欄位有幾個數字 */
export function bundle(gl, layout, data, index, usage = gl.STATIC_DRAW) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  const stride = layout.reduce((a, b) => a + b) * 4;
  let offset = 0;
  layout.forEach((size, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
    offset += size * 4;
  });
  let ibo = null;
  if (index) {
    ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, usage);
  }
  gl.bindVertexArray(null);
  return { vao, vbo, ibo, count: index?.length ?? 0 };
}

export function drop(gl, bundled) {
  if (!bundled) return;
  gl.deleteVertexArray(bundled.vao);
  gl.deleteBuffer(bundled.vbo);
  gl.deleteBuffer(bundled.ibo);
}

/* ── 矩陣（直的一欄一欄排） ───────────────────────────────────────────── */
export const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
/** 透視；(sx, sy) 把畫面中心挪到別的地方，主角才能站在文字旁邊 */
export const perspective = (fov, aspect, near, far, sx = 0, sy = 0) => {
  const f = 1 / Math.tan(fov / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, -sx, -sy, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
};
export const ortho = (w, h, near, far) => new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1]);
/** right / up / back 是相機的三個軸 */
export const view = (eye, right, up, back) => {
  const d = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
  return new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, d(right), d(up), d(back), 1]);
};

/* ── 著色器 ───────────────────────────────────────────────────────────── */
const LIGHT = `
uniform vec3 uSun;          // 光從哪裡來
uniform vec3 uEye;
uniform vec3 uCanvas;       // 畫布的顏色（線性）
uniform mat4 uShadowMat;
uniform highp sampler2DShadow uShadow;
uniform float uTexel;       // 影子圖一格有多大（畫布單位）

float lit(vec3 p, vec3 n) {
  vec3 q = (uShadowMat * vec4(p + n * (uTexel * 1.2 + 0.35), 1.)).xyz * .5 + .5;
  if (any(lessThan(q.xy, vec2(.002))) || any(greaterThan(q.xy, vec2(.998))) || q.z > 1.) return 1.;
  vec2 one = 1.7 / vec2(textureSize(uShadow, 0));
  // 先看四個角：全亮或全暗就不用細算，大部分的畫面都在這裡結束
  float z = q.z - .0006;
  float s = textureLod(uShadow, vec3(q.xy + one * vec2(-2., -2.), z), 0.) + textureLod(uShadow, vec3(q.xy + one * vec2(2., -2.), z), 0.)
    + textureLod(uShadow, vec3(q.xy + one * vec2(-2., 2.), z), 0.) + textureLod(uShadow, vec3(q.xy + one * vec2(2., 2.), z), 0.);
  if (s > 3.99 || s < .01) return s * .25;
  s = 0.;
  for (int i = -2; i <= 2; i++) for (int k = -2; k <= 2; k++) {
    vec2 o = vec2(i, k);
    float w = (3. - abs(o.x)) * (3. - abs(o.y));
    s += w * textureLod(uShadow, vec3(q.xy + o * one, z), 0.);
  }
  return s / 81.;
}
vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }
vec3 screen(vec3 c) { return pow(max(c, 0.), vec3(1. / 2.2)); }
`;

// 奶油：頂點順便把「剛擠出來的那一小段」往上提，接到擠花嘴
const PIPE = `
layout(location=0) in vec3 aCenter;
layout(location=1) in vec3 aOut;
layout(location=2) in vec3 aNormal;
layout(location=3) in vec2 aMore;     // 溝深、走了多遠
uniform mat4 uCam;
uniform float uTip;
uniform float uMouth;                 // 擠花嘴離畫布多高
vec3 pipe() {
  float d = uTip - aMore.y;
  float k = clamp(d / 13., 0., 1.);
  float up = 1. - smoothstep(0., 40., d);
  vec3 p = aCenter + vec3(0., 0., up * up * uMouth) + aOut * sqrt(1. - (1. - k) * (1. - k));
  p.z = max(p.z, .02);
  return p;
}
`;
export const CREAM_VS = `${PIPE}
out vec3 vP; out vec3 vN; out float vCave;
void main() { vP = pipe(); vN = aNormal; vCave = aMore.x; gl_Position = uCam * vec4(vP, 1.); }`;

export const CREAM_FS = `${LIGHT}
in vec3 vP; in vec3 vN; in float vCave;
uniform vec3 uColor;
out vec4 color;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uEye - vP);
  float shadow = lit(vP, n);
  float nl = dot(n, uSun);

  // 溝裡、貼著畫布的地方比較暗
  float ao = mix(.50, 1., smoothstep(.0, .6, vCave)) * mix(.60, 1., smoothstep(0., 16., vP.z));

  // 鮮奶油會透光：明暗交界很寬、偏暖，不會一刀切
  float wide = clamp((nl + .42) / 1.42, 0., 1.);
  float day = wide * wide * mix(.22, 1., shadow);
  vec3 sun = vec3(1.04, 1., .92) * day;
  vec3 glow = vec3(1., .46, .22) * .20 * smoothstep(.02, .30, day) * (1. - smoothstep(.22, .62, day));
  vec3 sky = mix(uCanvas * 1.3 + .10, vec3(.60, .575, .585), n.z * .5 + .5) * .74;
  vec3 c = uColor * (sun * .98 + sky * ao + glow);

  vec3 h = normalize(uSun + v);
  float nh = max(dot(n, h), 0.);
  c += (pow(nh, 22.) * .09 + pow(nh, 90.) * .10) * shadow * ao;

  c = mix(c, 1. - exp(-c * 1.9), smoothstep(.55, 1.3, c.g) * .75);
  color = vec4(screen(c), 1.);
}`;

export const CREAM_DEPTH_VS = `${PIPE}void main() { gl_Position = uCam * vec4(pipe(), 1.); }`;
export const DEPTH_FS = 'void main() {}';

// 畫布：一片平的顏色加上點點，跟無邊白板一樣
export const GROUND_VS = `
layout(location=0) in vec2 aCorner;
uniform mat4 uCam; uniform vec3 uAt;
out vec3 vP;
void main() { vP = vec3(aCorner * 6000. + uAt.xy, 0.); gl_Position = uCam * vec4(vP, 1.); }`;
export const GROUND_FS = `${LIGHT}
in vec3 vP;
uniform vec3 uShade;       // 影子落在畫布上變成什麼顏色（乘上去）
uniform float uClear;      // 1 = 背景透明，只留影子（拍靜態圖用）
out vec4 color;
void main() {
  float s = lit(vP, vec3(0., 0., 1.));
  if (uClear > .5) { color = vec4(.10, .04, .13, 1.) * (1. - s) * .42; return; }
  const float GAP = 25.;
  vec2 g = (fract(vP.xy / GAP + .5) - .5) * GAP;
  float px = length(fwidth(vP.xy)) * .75;
  float spot = (1. - smoothstep(.95 - px * .6, .95 + px * .6, length(g))) * (1. - smoothstep(1.2, 5., px));
  vec3 c = mix(screen(uCanvas), vec3(1., .97, .92), spot * .28);
  c *= mix(uShade, vec3(1.), s);
  color = vec4(c, 1.);
}`;

// 奶油和畫布交界的那圈陰影
export const CONTACT_VS = `
layout(location=0) in vec4 aData;   // x y 濃度 走了多遠
uniform mat4 uCam; uniform float uTip;
out float vDark;
void main() { vDark = aData.z * smoothstep(-2., 14., uTip - aData.w); gl_Position = uCam * vec4(aData.xy, .06, 1.); }`;
export const CONTACT_FS = `${LIGHT}
in float vDark; uniform vec3 uShade; uniform float uClear; out vec4 color;
void main() {
  float d = vDark * vDark * .75;
  color = uClear > .5 ? vec4(.10, .04, .13, 1.) * d * .42 : vec4(mix(vec3(1.), uShade, d), 1.);
}`;

// 便條、小旗、餅乾、方糖、糖粒、擠花袋、櫻桃：同一套材質
const SOLID = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
layout(location=3) in vec2 aUv;
layout(location=4) in float aGroup;
uniform mat4 uCam; uniform mat4 uGroups[GROUPS];
`;
export const solidVs = (groups) => `${SOLID.replace('GROUPS', groups)}
out vec3 vP; out vec3 vN; out vec4 vColor; out vec2 vUv;
void main() {
  mat4 m = uGroups[int(aGroup)];
  vec4 p = m * vec4(aPos, 1.);
  vP = p.xyz; vN = mat3(m) * aNormal; vColor = aColor; vUv = aUv;
  gl_Position = uCam * p;
}`;
export const solidDepthVs = (groups) => `${SOLID.replace('GROUPS', groups)}void main() { gl_Position = uCam * uGroups[int(aGroup)] * vec4(aPos, 1.); }`;
export const SOLID_FS = `${LIGHT}
in vec3 vP; in vec3 vN; in vec4 vColor; in vec2 vUv;
uniform sampler2D uSticker;
out vec4 color;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(uEye - vP);
  float shadow = lit(vP, n);
  float metal = step(1.5, vColor.a);
  float gloss = metal > .5 ? 1. : vColor.a;
  vec3 base = linear(vColor.rgb) * linear(texture(uSticker, vUv).rgb);

  float nl = clamp((dot(n, uSun) + .2) / 1.2, 0., 1.);
  vec3 sun = vec3(1.02, .99, .94) * nl * mix(.18, 1., shadow);
  vec3 sky = mix(uCanvas * 1.1 + .04, vec3(.50, .50, .54), n.z * .5 + .5) * .74 * mix(.7, 1., smoothstep(0., 9., vP.z));
  vec3 c = base * (sun * .92 + sky);

  vec3 h = normalize(uSun + v);
  float nh = max(dot(n, h), 0.);
  float rim = pow(1. - max(dot(n, v), 0.), 4.);
  c += (pow(nh, mix(14., 220., gloss)) * mix(.03, .75, gloss * gloss) + rim * gloss * .16) * mix(.25, 1., shadow);

  // 不鏽鋼：假裝反射到一個房間，左邊一扇窗、右邊一條窄窄的光
  vec3 r = reflect(-v, n);
  float side = r.x * .85 + r.y * .35;
  float room = .13 + .22 * smoothstep(-.4, .7, r.z)
    + 1.05 * smoothstep(-.86, -.70, side) * (1. - smoothstep(-.42, -.18, side))
    + .30 * smoothstep(-.10, .30, side) * (1. - smoothstep(.34, .50, side))
    + .80 * smoothstep(.66, .74, side) * (1. - smoothstep(.80, .92, side));
  c = mix(c, vec3(.96, .96, 1.) * room * mix(.72, 1., shadow) + uCanvas * .30, metal);

  c = c / (1. + max(c - .85, 0.) * .5);
  color = vec4(screen(c), 1.);
}`;
