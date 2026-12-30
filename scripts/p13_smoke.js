// P1-3/P1-4 화면 스모크 — 브라우저 없이 vm으로 nyekora-app.js 를 올려 새 화면을 한 번씩 그려 본다.
// 테스트(142/142 회귀)와 분리된 수동 확인용. 실행: node scripts/p13_smoke.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const el = () => ({ innerHTML: "", value: "", style: {}, select() {}, addEventListener() {} });
const sandbox = {
  console,
  document: {
    addEventListener() {},
    querySelector: () => el(),
    querySelectorAll: () => [],
    getElementById: () => el(),
    createElement: () => el(),
    head: { appendChild() {} },
    title: ""
  },
  location: { hash: "", search: "" },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  navigator: { clipboard: null },
  alert() {},
  scrollTo() {},
  addEventListener() {},
  setTimeout: (f) => 0,
  fetch() { return Promise.reject(new Error("no network in smoke")); }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
const ctx = vm.createContext(sandbox);

for (const f of ["nyekora-data.js", "nyekora-app.js"]) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
}

let fail = 0;
function check(name, fn, mustContain) {
  try {
    const html = fn();
    const ok = typeof html === "string" && html.length > 200 && mustContain.every((s) => html.includes(s));
    console.log((ok ? "OK   " : "FAIL ") + name + " len=" + (html ? html.length : 0));
    if (!ok) {
      fail++;
      mustContain.forEach((s) => { if (!html.includes(s)) console.log("      missing: " + s); });
    }
  } catch (e) {
    fail++;
    console.log("FAIL " + name + " threw: " + (e && e.message));
  }
}

check("dictView", () => vm.runInContext("dictView()", ctx), ["사전 — 니에코라어 자료", "어휘·표현", "setDK("]);
check("timelineView", () => vm.runInContext("timelineView()", ctx), ["연표 — 시대 축", "시대 2", "시기 미정"]);
check("indexView", () => vm.runInContext("indexView()", ctx), ["인물·장소 색인", "장소 (", "인물 ("]);
check("implView", () => vm.runInContext("implView()", ctx), ["구현 상태 대시보드", "Canon 108", "구현 없음"]);
check("backlinks(harat)", () => vm.runInContext("backlinks('arch-harat-name')", ctx), ["이 설정을 사용하는 요소·회의·항목", "하랏(Harat)의 평면 구성"]);
check("backlinks(empty)", () => vm.runInContext("backlinks('surala-wood-bars')", ctx), ["이 설정을 사용하는"]);

for (const h of ["dict", "timeline", "index", "impl", "all", ""]) {
  try {
    vm.runInContext("location.hash='" + h + "';route();", ctx);
    console.log("OK   route('#" + h + "')");
  } catch (e) {
    fail++;
    console.log("FAIL route('#" + h + "') threw: " + (e && e.message));
  }
}

console.log(fail ? "SMOKE FAIL " + fail : "SMOKE PASS");
process.exit(fail ? 1 : 0);
