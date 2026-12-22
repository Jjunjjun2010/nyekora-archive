/* sulora-converter.js — 로마자 니에코라어 → 술로라 문자 변환기 (화면 + 변환 로직)
 *
 * 데이터는 sulora-mapping.js(매핑)와 sulora-glyphs.js(글리프 렌더기)가 담당하고,
 * 이 파일은 토큰화 → 음절 조립 → SVG 출력 → 화면만 담당한다.
 *
 * 처리 원칙:
 *  1) 공백·줄바꿈·문장부호는 그대로 보존.
 *  2) 조합 가능 토큰은 긴 표기 우선 (ny, ng).
 *  3) 마침표 이스케이프(n.g, n.y)는 조합을 강제로 분리.
 *  4) 무모음 자음 = 자체 글자 + 그 위 받침 부호 (2026-12-21/22 확정).
 *     예) harat = h + r + t(받침), Aksor = a(독립모음) + k(받침) + s(o 부호) + r(받침)
 *     단, 단어 첫 무모음 자음(이스케이프 n.ga의 n)은 부호 없는 글자 (잠정).
 *  5) 파찰음 고유어 외 표기: ty/dy ≡ c/j (2026-12-22 확정)
 *     d/t를 받침 기호와 함께 쓰고 y를 다음 자음으로 둔다. 예) Radya = r + d(받침) + y(부호x)
 *  6) 로마자 외 문자는 변환하지 않고 그대로 표시 (지원 외).
 */
window.NyekoraSulora = (function () {
  "use strict";
  const M = window.SULORA_MAPPING, G = window.SuloraGlyphs;

  const CELL = G.META.box;              // { w:150, h:230 }
  const GAP = 8;                        // 글자 사이 간격 (글리프 단위)
  const VB_TOP = 118, VB_BOTTOM = 250;  // 장음 고리(~-100)와 g 꼬리까지 담는 세로 여백
  const PAGE_W = 980;
  const SC = 0.6;                       // 표시 배율 — 화면에서 글자를 줄여 한두 문장이 보이게 함
  const PITCH = Math.round((VB_TOP + VB_BOTTOM) * SC) + 34; // 줄바꿈 행 간격

  const escTxt = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const escAttr = (s) => escTxt(s).replace(/"/g, "&quot;");
  const isLatin = (c) => (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0xc0 && c <= 0x24f);

  /* ---------------------------------------------------------------- 토큰화 */
  // → [{type:"word", src, hasEsc}, {type:"br"}, {type:"n"}, {type:"punct", ch}]
  function tokenize(text) {
    const raw = [];
    for (const ch of text.normalize("NFC")) {
      if (ch === "\n") { raw.push({ type: "br" }); continue; }
      if (/\s/.test(ch)) { raw.push({ type: "n" }); continue; }
      if (ch === M.ESCAPE_DOT) { raw.push({ type: "r", ch }); continue; }
      if (isLatin(ch.codePointAt(0)) || ch === M.LONG_COLON) { raw.push({ type: "r", ch }); continue; }
      raw.push({ type: "punct", ch });
    }
    const out = [];
    let buf = [];
    for (const t of raw) {
      if (t.type === "r") { buf.push(t.ch); continue; }
      if (buf.length) { out.push({ type: "word", src: buf.join(""), hasEsc: buf.some((c) => c === M.ESCAPE_DOT) }); buf = []; }
      out.push(t);
    }
    if (buf.length) out.push({ type: "word", src: buf.join(""), hasEsc: buf.some((c) => c === M.ESCAPE_DOT) });
    return out;
  }

  /* ---------------------------------------------------------------- 로마자 → 단위 */
  // → [{kind:"c",id},{kind:"v",id,long},{kind:"unk",ch}]
  function wordUnits(word, stat) {
    const units = [];
    const s = word.src.toLowerCase();
    let i = 0;
    while (i < s.length) {
      if (word.hasEsc && s[i] === M.ESCAPE_DOT) { units.push({ kind: "sep" }); i += 1; continue; }
      let hit = null;
      for (const m of M.MULTI) if (s.startsWith(m.src, i)) { hit = m; break; } // 긴 표기 우선
      if (hit) { units.push({ kind: "c", id: hit.id, roman: hit.src }); i += hit.src.length; continue; }
      const two = s.slice(i, i + 2);
      if (two === "ty" || two === "dy") { // 파찰음 표기: t/d 받침 + y 자음 (≡ c/j, 2026-12-22 확정)
        units.push({ kind: "cd", id: two[0], roman: two });
        units.push({ kind: "c", id: "y", roman: two });
        i += 2; continue;
      }
      const ch = s[i];
      if (ch === M.LONG_COLON) { // ː → 직전 모음을 장모음으로
        const last = units[units.length - 1];
        if (last && last.kind === "v") last.long = true;
        else if (last && last.kind === "c") stat.warnings.push("ː는 모음 바로 뒤에만 붙입니다: " + word.src);
        i += 1; continue;
      }
      const L = M.LONG_CIRCUMFLEX[ch];
      if (L) { units.push({ kind: "v", id: L.base, long: true, roman: ch }); i += 1; continue; }
      if (ch === "c" || ch === "j") { // c ≡ ty, j ≡ dy (2026-12-22 확정)
        units.push({ kind: "cd", id: ch === "c" ? "t" : "d", roman: ch });
        units.push({ kind: "c", id: "y", roman: ch });
        i += 1; continue;
      }
      const letter = M.LETTERS.find((l) => l.roman === ch);
      if (!letter) {
        stat.unknown.push({ word: word.src, ch });
        units.push({ kind: "unk", ch }); i += 1; continue;
      }
      units.push(letter.vowel ? { kind: "v", id: letter.id, long: false, roman: ch }
                              : { kind: "c", id: letter.id, roman: ch });
      i += 1;
    }
    return units;
  }

  /* ---------------------------------------------------------------- 음절 조립 */
  // → [{base, mark, long, coda} | {unknown}]
  function syllables(units, stat) {
    const cells = [];
    const letterOf = (id) => M.LETTERS.find((l) => l.id === id);

    const attachVowel = (u) => {
      const prev = cells[cells.length - 1];
      if (prev && !prev.unknown && prev.vowelPending) { // 자음 뒤 모음 → 위 부호
        prev.mark = letterOf(u.id).mark;
        prev.long = u.long || prev.long;
        prev.vowelPending = false;
      } else {                                          // 모음만 → carrier 글자
        cells.push({ base: "a", id: "a", mark: letterOf(u.id).mark, long: u.long });
      }
    };

    const nextReal = (i) => { // 이스케이프 경계·미지원 문자 건너뛴 다음 실제 단위
      for (let j = i + 1; j < units.length; j++) {
        if (units[j].kind === "sep" || units[j].kind === "unk") continue;
        return units[j];
      }
      return null;
    };

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.kind === "sep") continue;
      if (u.kind === "unk") { cells.push({ unknown: u.ch }); continue; }
      if (u.kind === "v") {
        const prev = cells[cells.length - 1];
        if (prev && !prev.unknown && prev.vowelPending) {
          prev.mark = letterOf(u.id).mark;
          prev.long = u.long || prev.long;
          prev.vowelPending = false;
        } else {
          cells.push({ base: "a", id: "a", mark: letterOf(u.id).mark, long: u.long });
        }
        continue;
      }
      // 자음
      const nr = nextReal(i);
      if (nr && nr.kind === "v") {
        cells.push({ base: u.id, id: u.id, mark: null, long: false, vowelPending: true });
      } else if (u.kind === "cd") {
        // 파찰음 ty/dy의 첫 성분: 항상 받침 부호를 얹은 자체 글자 (2026-12-22 확정)
        cells.push({ base: u.id, id: u.id, mark: null, long: false, coda: true });
        stat.codaUsed = true;
      } else if (u.kind === "c" && cells.length && !cells[cells.length - 1].unknown) {
        // 앞에 완성된 음절이 있으면 어중 무모음 자음 = 받침  (Aksor: a + k위받침 + so + r위받침)
        cells.push({ base: u.id, id: u.id, mark: null, long: false, coda: true });
        stat.codaUsed = true;
      } else {
        // 단어 첫 무모음 자음 → 부호 없는 자체 글자 (잠정, n.ga의 n)
        cells.push({ base: u.id, id: u.id, mark: null, long: false });
      }
    }
    return cells;
  }

  /* ---------------------------------------------------------------- SVG 렌더 */
  function cellInner(c) {
    let inner = G.baseInner(c.base);
    if (c.mark) inner += G.markPath(c.mark, "mark");
    if (c.coda) inner += G.markPath("coda", "coda");
    if (c.long) inner += G.markPath(c.mark ? "v-long" : "v-long-low", "mark");
    return inner;
  }

  function wordSvg(cells, y, x0) {
    const n = cells.length;
    const w = n * (CELL.w + GAP) - GAP;
    let body = "", annot = "";
    cells.forEach((c, i) => {
      const x = i * (CELL.w + GAP);
      body += c.unknown
        ? '<g transform="translate(' + (x + 30) + ' -20)">' +
          '<rect x="0" y="0" width="40" height="40" fill="none" stroke="#c04a3a" stroke-width="2.5" rx="8"/>' +
          '<text x="20" y="29" font-family="Arial,\'Noto Sans KR\',sans-serif" font-size="22" fill="#c04a3a" text-anchor="middle">?</text></g>'
        : '<g transform="translate(' + x + ' 0)"><g transform="skewX(' + G.STYLE.skew + ')">' + cellInner(c) + "</g></g>";
      const ax = c.unknown ? x + 50 : x + CELL.w / 2;
      annot += '<text x="' + ax + '" y="' + (VB_BOTTOM + 16) + '" font-family="Arial,\'Noto Sans KR\',sans-serif" font-size="16" fill="' + (c.unknown ? "#c04a3a" : "#b3a68a") + '" text-anchor="middle">'
        + escTxt(c.unknown || c.id) + "</text>";
    });
    const svg = '<g transform="translate(' + x0 + ' ' + y + ') scale(' + SC + ')">' +
      '<rect x="-10" y="' + (-VB_TOP + 6) + '" width="' + (w + 20) + '" height="' + (VB_TOP + VB_BOTTOM + 22) + '" rx="14" fill="#fffdf7" stroke="#e2dbca" stroke-width="1.8"/>' +
      body + annot + "</g>";
    return { w: w * SC, svg };
  }

  /* 전체 입력 → SVG 한 장 (줄바꿈 보존, 폭 넘으면 자동 줄바꿈) */
  function renderSvg(tokens, stat, opts = {}) {
    const spacing = !!opts.spacing;       // true: 띄어쓰기 표기 / false: 전통 표기(무간격)
    const parts = [];
    let x = 16, y = Math.round(VB_TOP * SC) + 18;
    const wrap = (need) => { if (x + need > PAGE_W) { x = 16; y += PITCH; } };
    for (const t of tokens) {
      if (t.type === "br") { x = 16; y += PITCH; continue; }
      if (t.type === "n") { x += spacing ? 16 : 5; continue; }
      if (t.type === "punct") {
        parts.push('<text x="' + (x + 6) + '" y="' + (y - 20) + '" font-family="Arial,\'Noto Sans KR\',sans-serif" font-size="17" fill="#4a4436" text-anchor="middle">' + escTxt(t.ch) + "</text>");
        x += 18; continue;
      }
      const units = wordUnits(t, stat);
      const cells = syllables(units, stat);
      if (!cells.length) continue;
      wrap(Math.max(0, (cells.length * (CELL.w + GAP) - GAP) * SC));
      const wo = wordSvg(cells, y, x);
      parts.push(wo.svg);
      x += wo.w + (spacing ? 14 : 4);
    }
    const h = y + Math.round(VB_BOTTOM * SC) + 24;
    const w = Math.max(PAGE_W, x + 20);
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" class="sul-convert-svg">\n' + parts.join("\n") + "\n</svg>";
  }

  function convert(text, opts = {}) {
    const stat = { warnings: [], unknown: [], codaUsed: false };
    const svg = renderSvg(tokenize(text), stat, opts);
    return { svg, stat };
  }

  /* ---------------------------------------------------------------- 화면 */
  let lastSvg = "", tid = null, SPACING = false; // SPACING: 띄어쓰기 표기 토글(표시 단계 전용)

  function renderView() {
    const confirmed = M.CONFIRMED.map((u) =>
      '<div class="sul-note-item sul-ok"><b>✓ ' + escTxt(u.title) + "</b><div>" + escTxt(u.detail) + "</div></div>").join("");
    const unconfirmed = M.UNCONFIRMED.map((u) =>
      '<div class="sul-note-item"><b>⚠ ' + escTxt(u.title) + "</b><div>" + escTxt(u.detail) + "</div></div>").join("");
    const affricateLegend = (M.AFFRICATES || []).map((a) => {
      const g0 = G.baseInner(a.digraph === "ty" ? "t" : "d") + G.markPath("coda", "coda");
      const g1 = G.baseInner("y");
      return '<span class="sul-legend-item" title="' + escAttr((a.ipa || "") + " ≡ " + a.digraph) + '">' +
        '<svg viewBox="-14 -76 320 318" width="56" height="56"><g transform="scale(0.5) skewX(' + G.STYLE.skew + ')">' +
        g0 + '<g transform="translate(160 0)">' + g1 + "</g></g>" +
        '</svg><i>' + escTxt(a.roman) + " (" + escTxt(a.digraph) + ")</i></span>";
    }).join("");
    const legend = M.LETTERS.map((l) => {
      let inner;
      if (l.vowel && l.mark) inner = G.baseInner("a") + G.markPath(l.mark, "mark"); // 부호 모음: carrier + 부호
      else inner = G.baseInner(l.id);
      return '<span class="sul-legend-item" title="' + escAttr(l.ipa || "") + '">' +
        '<svg viewBox="-12 -72 174 314" width="30" height="54"><g transform="skewX(' + G.STYLE.skew + ')">' + inner + "</g></svg>" +
        "<i>" + escTxt(l.roman) + "</i></span>";
    }).join("");
    return (
      '<main id="sulora-conv">' +
      '<div class="crumb"><a href="#">처음</a> / 술로라 변환기</div>' +
      '<h2>술로라 변환기 <span class="sul-sub">Nyekora Aksor</span></h2>' +
      '<p class="note">로마자로 입력한 니에코라어를 술로라 문자로 바꿉니다. 공백·줄바꿈·문장부호는 그대로 유지되고, 조합은 긴 표기(ng, ny)를 우선 인식합니다. n+g·n+y는 <code>n.g</code>·<code>n.y</code>로 분리해 쓸 수 있습니다.</p>' +
      '<div class="bar sul-quickbar"><span class="lc">장모음 입력:</span>' +
      ["\u00E2", "\u00EA", "\u00EE", "\u00F4", "\u00FB", M.LONG_COLON].map((c) =>
        '<button class="btn2 sul-ins" data-ch="' + escAttr(c) + '">' + escTxt(c) + "</button>").join("") +
      "</div>" +
      '<div class="sul-grid">' +
      '<div class="sul-pane"><div class="sul-pane-title">입력 (로마자)</div>' +
      '<textarea id="sul-in" spellcheck="false" placeholder="예: sulora basa harat" aria-label="로마자 입력"></textarea></div>' +
      '<div class="sul-pane"><div class="sul-pane-title">변환 결과 (술로라)</div>' +
      '<div class="bar"><button class="btn2" id="sul-space" aria-pressed="false">띄어쓰기 표시: OFF</button><button class="btn2" id="sul-copy">결과 복사 (SVG)</button><button class="btn2" id="sul-clear">입력 초기화</button></div>' +
      '<div id="sul-out" class="sul-out" aria-live="polite"></div>' +
      '<div id="sul-stat" class="lc"></div><div id="sul-warn" class="sul-warn"></div></div>' +
      "</div>" +
      '<div class="section"><h3>자모 · 로마자 대응표 (마감 문자표 + 확정 파찰음)</h3><div class="sul-legend">' + legend + affricateLegend + "</div></div>" +
      '<div class="section sul-notes"><h3>확정된 대응 규칙 (2026-12-21~22 사용자 확정)</h3>' + confirmed +
      '<h3 style="margin-top:18px;">잠정(작업용) 구분 — 아직 기록되지 않은 항목</h3>' + unconfirmed + "</div>" +
      "</main>"
    );
  }

  function wireView() {
    const $in = document.getElementById("sul-in");
    const $out = document.getElementById("sul-out");
    const $stat = document.getElementById("sul-stat");
    if (!$in || !$out) return;
    const run = () => {
      const r = convert($in.value, { spacing: SPACING });
      lastSvg = r.svg;
      $out.innerHTML = r.svg;
      const bits = [];
      if (r.stat.unknown.length) bits.push("변환 불가 문자 " + r.stat.unknown.length + "개 (빨간 ? 표시)");
      if (r.stat.codaUsed) bits.push("받침 규칙 적용");
      r.stat.warnings.forEach((wmsg) => console.warn("[술로라 변환기] " + wmsg));
      $stat.innerHTML = bits.length ? "· " + bits.map((b) => escTxt(b)).join(" · ") : "";
      const wbox = document.getElementById("sul-warn");
      if (wbox) wbox.innerHTML = r.stat.warnings.slice(0, 5).map((wm) => "<div>· " + escTxt(wm) + "</div>").join("");
    };
    $in.addEventListener("input", () => { clearTimeout(tid); tid = setTimeout(run, 120); });
    document.getElementById("sul-copy").addEventListener("click", () => {
      const btn = document.getElementById("sul-copy");
      const done = () => { btn.textContent = "복사됨 ✓"; setTimeout(() => (btn.textContent = "결과 복사 (SVG)"), 1200); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(lastSvg).then(done, done);
      else done();
    });
    document.getElementById("sul-clear").addEventListener("click", () => { $in.value = ""; run(); });
    const $space = document.getElementById("sul-space");
    $space.addEventListener("click", () => {
      SPACING = !SPACING;
      $space.textContent = "띄어쓰기 표시: " + (SPACING ? "ON" : "OFF");
      $space.setAttribute("aria-pressed", String(SPACING));
      run();
    });
    document.querySelectorAll("#sulora-conv .sul-ins").forEach((b) =>
      b.addEventListener("click", () => { $in.value += b.dataset.ch; $in.focus(); run(); }));
    run();
  }

  return { renderView, wireView, convert };
})();
