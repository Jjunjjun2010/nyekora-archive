// 니에코라 — "문법 재정비" 회의 재실행 + 회의록 정리 (브라우저 콘솔용)
//
// 사용법:
//   1) https://jjunjjun2010.github.io/nyekora-archive/village/village.html 접속 (Ctrl+Shift+R 강력 새로고침)
//   2) 기록관에서 로그인 (NPC 회의는 로그인 세션이 필요합니다)
//   3) F12 → Console 탭에 이 파일 내용 전체를 붙여넣고 Enter
//   4) 결과 요약이 출력되면 완료. 새로고침 후 '저장된 AI 회의록'에서 확인.
//
// 하는 일:
//   (1) 기존 "문법 재정비" 회의록 삭제 (로컬 + 클라우드)
//   (2) "문법 재정비(재토론)" → "문법 재정비(구)" 로 제목 변경
//   (3) "문법 재정비" 회의를 새로 실행해 회의록으로 저장 (Proposal, official:false)
//
// 주의: 회의 결과는 항상 Proposal이며 Canon을 수정/승격하지 않습니다.

(async function rerunGrammarMeeting() {
  var TITLE = "문법 재정비";
  var MEMO = "sa, ga, lo, me 등의 조사가 기존의 ne, ri, lu 등과 충돌하는데 문법을 상세히 확인해 주시고 양립이나 통일을 어떻게 할지 토론해보세요";
  var OLD_TITLE = "문법 재정비";
  var RENAME_FROM = "문법 재정비(재토론)";
  var RENAME_TO = "문법 재정비(구)";

  var store = window.NyekoraMeetingAIStore;
  var engine = window.NyekoraMeetingAIEngine;
  var ai = window.NyekoraMeetingAI;
  var npcsApi = window.NyekoraMeetingNpcs;

  function log() {
    console.log.apply(console, ["[문법 재정비]"].concat([].slice.call(arguments)));
  }

  if (!store || !engine || !ai) {
    throw new Error("회의 모듈을 찾지 못했습니다. 페이지를 강력 새로고침(Ctrl+Shift+R)한 뒤 다시 시도하세요.");
  }

  // 0) 로그인 확인 — 회의 생성에 필요하다.
  var session = null;
  try {
    session = await ai.getSession();
  } catch (error) {
    session = null;
  }
  if (!session || !session.access_token) {
    throw new Error("로그인이 필요합니다. 기록관에서 로그인한 뒤 다시 실행하세요.");
  }
  log("로그인 확인됨:", session.user && session.user.email ? session.user.email : "(이메일 없음)");

  // 1) 클라우드 회의록을 먼저 불러온다.
  try {
    await store.pull();
  } catch (error) {
    log("클라우드 목록을 불러오지 못했습니다(로컬 기록으로 계속):", error && error.message ? error.message : error);
  }

  // 2) 기존 "문법 재정비" 삭제 (새 회의를 만들기 전에 지워야 같은 제목과 섞이지 않는다)
  var olds = store.list().filter(function (record) {
    return (record.topic || "").trim() === OLD_TITLE;
  });
  log("삭제 대상 '" + OLD_TITLE + "':", olds.length + "건");
  for (var i = 0; i < olds.length; i += 1) {
    var removed = await store.remove(olds[i].id);
    log(" - 삭제", olds[i].id, removed.ok ? (removed.cloudOk ? "로컬+클라우드" : "로컬만") : "실패");
  }

  // 3) "문법 재정비(재토론)" → "문법 재정비(구)"
  var renames = store.list().filter(function (record) {
    return (record.topic || "").trim() === RENAME_FROM;
  });
  log("이름 변경 대상 '" + RENAME_FROM + "':", renames.length + "건");
  for (var j = 0; j < renames.length; j += 1) {
    var renamed = await store.rename(renames[j].id, RENAME_TO);
    log(" - 변경", renames[j].id, renamed && renamed.ok ? "→ " + RENAME_TO : "실패");
  }

  // 4) 회의 재실행
  var npcs = await engine.resolveNpcList();
  if (!npcs || !npcs.length) {
    throw new Error("회의용 NPC 정보를 찾지 못했습니다. meeting-npcs.js 로드 여부를 확인하세요.");
  }

  var loreInfo = typeof engine.collectMeetingLore === "function"
    ? engine.collectMeetingLore(TITLE, MEMO)
    : null;
  var lore = loreInfo && Array.isArray(loreInfo.all) ? loreInfo.all : [];
  var searchResult = loreInfo && loreInfo.searchResult
    ? loreInfo.searchResult
    : (lore.length ? "found" : "none");
  log("기록관 자료:", lore.length + "건", "(" + searchResult + ")");

  var snapshot = {
    topic: TITLE,
    memo: MEMO,
    npcs: npcs,
    lore: lore,
    searchResult: searchResult,
    statuses: {},
    opinions: {},
    errors: {},
    running: true
  };
  npcs.forEach(function (npc) { snapshot.statuses[npc.id] = "pending"; });

  var record = store.createRecord({
    topic: TITLE,
    memo: MEMO,
    npcs: npcs,
    lore: lore,
    searchResult: searchResult
  });
  record = store.applyRunnerState(record, snapshot);
  await store.save(record);

  var previous = [];
  for (var k = 0; k < npcs.length; k += 1) {
    var npc = npcs[k];
    snapshot.statuses[npc.id] = "running";
    record = store.applyRunnerState(record, snapshot);
    await store.save(record);

    try {
      var opinion = await engine.generateOpinion({
        topic: TITLE,
        memo: MEMO,
        npc: npc,
        lore: lore,
        previous: previous.slice()
      });
      snapshot.opinions[npc.id] = opinion;
      snapshot.statuses[npc.id] = "done";
      previous.push({
        npcId: opinion.npcId,
        stance: opinion.stance,
        focusElement: opinion.focusElement,
        opinion: String(opinion.opinion || "").slice(0, 240)
      });
      log("의견 완료", (k + 1) + "/" + npcs.length, npc.id, "(" + opinion.stance + ")");
    } catch (error) {
      snapshot.errors[npc.id] = error;
      snapshot.statuses[npc.id] = "error";
      log("의견 실패", npc.id, error && error.message ? error.message : error);
    }

    record = store.applyRunnerState(record, snapshot);
    await store.save(record);
  }

  snapshot.running = false;
  record = store.applyRunnerState(record, snapshot);
  var finalSave = await store.save(record);

  if (typeof window.NyekoraMeetingAIUI !== "undefined" && window.NyekoraMeetingAIUI.renderSavedList) {
    try { window.NyekoraMeetingAIUI.renderSavedList(); } catch (error) { /* 무시 */ }
  }

  log("=== 완료 ===");
  log("새 회의록 id:", record.id);
  log("상태:", record.status, "· official:", record.official);
  log("생성:", record.generation.done + "/" + record.generation.total, "실패:", record.generation.failed);
  log("저장:", finalSave && finalSave.state ? finalSave.state : "unknown");
  log("새로고침 후 '저장된 AI 회의록'에서 확인하세요.");
  return record;
})().catch(function (error) {
  console.error("[문법 재정비] 중단:", error && error.message ? error.message : error);
});