/* sulora-glyphs.js — 술로라 글리프 데이터 + SVG 렌더기
 * 자동 생성: 4차 마감 최종안 F(OneDrive/문자 초안/sulora · glyphs.json + variants-palm4.json)에서 추출.
 * 이 파일은 데이터와 렌더기만 담당. 변환 로직은 sulora-converter.js가 담당.
 */
window.SuloraGlyphs = (function () {
  "use strict";
  const DATA = {"meta":{"script":"Sûlora","lang":"니에코라어","note":"붓 한 획(열린 곡선)으로 쓴 음소 문자. 기본형 p/t/k 와 모음 받침(अ)에서 파생한다.","box":{"w":150,"h":230},"stroke":{"width":9,"cap":"round","join":"round","color":"#111"}},"style":{"skew":-3.5,"wMax":12,"wEnd":4.5,"endZone":0.13,"noise":0.5,"curvatureClamp":0.8,"strokeWidth":9,"markWidth":7,"decoWidth":8,"codaWidth":8.5,"tailMode":"wedge","tailExp":2.6,"tailStart":1,"tailEnd":0.2,"bodyTailFactor":0.9,"bodyDecoFactor":0.75},"strokes":{"p":"M35 10 C16 57 8 121 24 170 C34 204 53 220 79 220 C119 220 135 180 135 135 C135 87 128 48 137 18","t":"M16 48 C36 5 73 -5 105 12 C144 32 153 76 146 123 C138 181 113 220 75 220 C48 220 27 205 20 188","k":"M16 45 C45 7 86 -4 115 17 C144 40 142 79 118 96 C101 109 85 109 66 105 C38 99 15 120 15 153 C13 189 38 218 73 220 C102 223 127 205 139 187","carrier":"M42 62 C64 25 123 16 153 43 C181 68 176 109 145 128 C129 139 112 137 99 133 C133 125 164 145 169 174 C176 212 145 240 105 241 C77 242 54 230 42 214","loop-t":"M29 200 C9 195 4 172 15 167 C29 161 39 181 29 200","loop-k":"M123 202 C101 198 97 179 107 172 C122 163 135 185 123 202","swirl-p":"M135 130 C156 124 162 102 149 96 C136 90 125 110 135 130","v-e":"M48 -34 C56 -58 84 -62 94 -46 C98 -39 102 -38 107 -50","v-i":"M84 -62 C76 -50 74 -38 79 -26","v-o":"M48 -46 C58 -24 88 -24 98 -46","v-u":"M50 -40 C57 -50 64 -30 71 -40 C78 -50 85 -30 92 -40","v-long":"M75 -100 C66 -100 62 -93 62 -86 C62 -79 67 -72 75 -72 C83 -72 88 -79 88 -86 C88 -93 84 -100 75 -100 Z","v-long-low":"M75 -52 C66 -52 62 -45 62 -38 C62 -31 67 -24 75 -24 C83 -24 88 -31 88 -38 C88 -45 84 -52 75 -52 Z","coda":"M44 -24 C54 -35 66 -49 74 -64 C64 -71 62 -85 74 -88 C86 -91 92 -79 82 -67 C80 -64 79 -63 77 -60 C88 -48 100 -41 112 -32","loop-p":"M137 18 C133 24 132 30 131 35 C140 42 137 58 125 62 C111 67 100 54 107 42 C112 32 124 31 131 35","s-body":"M16 48 C36 5 73 -5 105 12 C144 32 153 76 146 123 C138 181 113 220 80 220 C62 220 52 206 56 192 C58 178 72 174 80 186 C88 198 76 210 64 208","h-body":"M16 45 C45 7 86 -4 115 17 C144 40 142 79 118 96 C101 109 85 109 66 105 C38 99 15 120 15 153 C13 189 38 218 73 220 C90 220 98 204 92 190 C96 176 82 172 74 182 C66 192 78 202 90 198","hook-s-c":"M64 208 C54 209 46 204 42 196 C39 189 43 183 50 184","hook-h-c":"M90 198 C100 200 110 198 114 190 C117 184 112 178 105 180","hook-r-c":"M137 212 C147 214 155 210 157 202 C159 194 154 188 147 190","hook-w-c":"M137 18 C127 24 118 22 115 14 C112 6 118 0 126 2","tail-p":"M137 18 C147 22 156 32 162 44 C167 54 164 64 156 70","tail-t":"M20 188 C11 198 2 210 -3 222","tail-k":"M124 204 C137 214 150 227 158 242","l":{"op":"flipY","of":"p"}},"letters":{"p":["p"],"t":["t"],"k":["k"],"b":["p","tail-p"],"d":["t","tail-t"],"g":["k","tail-k"],"m":["p","loop-p"],"n":["t","loop-t"],"ng":["k","loop-k"],"s":["s-body","hook-s-c"],"h":["h-body","hook-h-c"],"l":["l"],"r":["l","swirl-p"],"w":["p","hook-w-c"],"y":[{"op":"flipY","of":"s-body"},{"op":"flipY","of":"hook-s-c"}],"ny":[{"op":"flipY","of":"s-body"},{"op":"flipY","of":"hook-s-c"},"loop-t"],"a":["carrier"]}};
  const META = DATA.meta, STYLE = DATA.style, STROKES = DATA.strokes, LETTERS = DATA.letters;

  /* ---------- 경로 유틸 ---------- */
  const num = (n) => Number(Number(n).toFixed(2));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function parsePath(d) {
    const s = [], re = /([MCLZ])([^MCLZ]*)/g; let m;
    while ((m = re.exec(d))) s.push({ cmd: m[1], nums: (m[2].match(/-?\d*\.?\d+/g) || []).map(Number) });
    return s; }
  function toD(segs) { return segs.map((s) => (s.nums.length ? s.cmd + s.nums.map(num).join(" ") : s.cmd)).join(" "); }
  function flipY(d) { return toD(parsePath(d).map((s) => ({ cmd: s.cmd, nums: s.nums.map((v, i) => (i % 2 === 1 ? META.box.h - v : v)) }))); }
  function cubicAt(p0, p1, p2, p3, t) { const u = 1 - t;
    return { x: u*u*u*p0.x + 3*u*u*t*p1.x + 3*u*t*t*p2.x + t*t*t*p3.x,
             y: u*u*u*p0.y + 3*u*u*t*p1.y + 3*u*t*t*p2.y + t*t*t*p3.y }; }
  function samplePath(d) {
    const segs = parsePath(d), pts = []; let cur = null;
    for (const s of segs) {
      if (s.cmd === "M") { cur = { x: s.nums[0], y: s.nums[1] }; pts.push({ ...cur }); }
      else if (s.cmd === "L") { const p = { x: s.nums[0], y: s.nums[1] };
        for (let i = 1; i <= 14; i++) pts.push({ x: cur.x + (p.x - cur.x) * i / 14, y: cur.y + (p.y - cur.y) * i / 14 }); cur = p; }
      else if (s.cmd === "C") { const p0 = cur, p1 = { x: s.nums[0], y: s.nums[1] },
          p2 = { x: s.nums[2], y: s.nums[3] }, p3 = { x: s.nums[4], y: s.nums[5] };
        for (let i = 1; i <= 22; i++) pts.push(cubicAt(p0, p1, p2, p3, i / 22)); cur = p3; }
    }
    return pts.filter((p, i, a) => i === 0 || dist(p, a[i - 1]) > 0.05); }
  function widthProfile(t, st, o) {
    if (o.type === "wedge") { const a = o.start ?? 1, b = o.end ?? 0.2, e = st.tailExp ?? 2.6;
      return st.wMax * (a + (b - a) * Math.pow(t, e)); }
    const s = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.42);
    let w = st.wEnd + (st.wMax - st.wEnd) * s; const z = st.endZone;
    if (t < z) w *= (o.head ?? 0.45) + (1 - (o.head ?? 0.45)) * (t / z);
    if (t > 1 - z) w *= (o.tail ?? 0.45) + (1 - (o.tail ?? 0.45)) * ((1 - t) / z);
    return w; }
  function circum(a, b, c) {
    const ab = dist(a, b), bc = dist(b, c), ca = dist(c, a);
    const A = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
    if (A < 1e-9) return Infinity;
    return ab * bc * ca / (2 * A); }
  function outlineOf(d, st, o = {}) {
    const pts = samplePath(d); if (pts.length < 4) return null;
    const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + dist(pts[i], pts[i - 1]));
    const tot = L[L.length - 1] || 1; const left = [], right = [];
    for (let i = 0; i < pts.length; i++) {
      const t = L[i] / tot; let w = widthProfile(t, st, o);
      const a = pts[Math.max(0, i - 2)], b = pts[i], c = pts[Math.min(pts.length - 1, i + 2)];
      const r = circum(a, b, c); if (r < 60) w = Math.min(w, Math.max(2.2, r * st.curvatureClamp));
      const n = Math.sin(i * 12.9898 + 4.1) * 43758.5453; const jit = (n - Math.floor(n) - 0.5) * st.noise;
      const ta = pts[Math.max(0, i - 1)], tb = pts[Math.min(pts.length - 1, i + 1)];
      let tx = tb.x - ta.x, ty = tb.y - ta.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const nx = -ty, ny = tx; const half = w / 2 + jit;
      left.push({ x: pts[i].x + nx * half, y: pts[i].y + ny * half });
      right.push({ x: pts[i].x - nx * half, y: pts[i].y - ny * half });
    }
    const poly = left.concat(right.slice().reverse());
    const r1 = (x) => Math.round(x * 10) / 10;
    return "M" + poly.map((p) => r1(p.x) + " " + r1(p.y)).join(" L") + " Z"; }

  /* ---------- 글리프 렌더 ---------- */
  function strokeD(name) {
    if (typeof name === "object") {
      if (name.op === "flipY") return flipY(strokeD(name.of));
      throw new Error("알 수 없는 op"); }
    const raw = STROKES[name]; if (raw == null) throw new Error("없는 획: " + name);
    return typeof raw === "string" ? raw : strokeD(raw); }
  function kindOf(name) {
    if (typeof name === "object") return kindOf(name.of);
    if (name === "coda" || name.startsWith("v-")) return "mark";
    if (name.startsWith("tail-")) return "wedge";
    if (/^(loop|hook|swirl)-/.test(name)) return "deco";
    return "body"; }
  function baseInner(id) {
    const paths = LETTERS[id]; if (!paths) throw new Error("없는 글자: " + id);
    return paths.map((n, i) => {
      const kind = kindOf(n), st = STYLE;
      if (kind === "mark" || kind === "deco")
        return '<path d="' + strokeD(n) + '" fill="none" stroke="#111" stroke-width="'
          + (kind === "mark" ? st.markWidth : st.decoWidth) + '" stroke-linecap="round" stroke-linejoin="round"/>';
      let next = paths[i + 1] ? kindOf(paths[i + 1]) : null;
      if (typeof paths[i + 1] === "object" && paths[i + 1] && paths[i + 1].of) next = kindOf(paths[i + 1].of);
      const tail = next === "wedge" ? st.bodyTailFactor : (st.bodyDecoFactor ?? 0.45);
      const o = outlineOf(strokeD(n), st, { type: "sin", head: 0.45, tail });
      return o ? '<path d="' + o + '" fill="#111"/>' : "";
    }).join(""); }
  function markPath(name, kind) {
    const st = STYLE;
    return '<path d="' + strokeD(name) + '" fill="none" stroke="#111" stroke-width="'
      + (kind === "coda" ? st.codaWidth : st.markWidth) + '" stroke-linecap="round" stroke-linejoin="round"/>'; }

  return { META, STYLE, LETTERS, baseInner, markPath, flipY };
})();
