(function () {
  "use strict";

  /*
    마을 배치 데이터 (village-world.js).
    길, 광장, 건물, 나무, NPC, 이동 목적지, NPC 일과의 단일 출처이다.
    이 데이터가 없으면 마을 지도를 만들 수 없으므로 나머지 초기화를 중단한다.
  */
  var WORLD = window.NyekoraVillageWorld || null;

  if (!WORLD) {
    console.error("니에코라 마을: village-world.js를 찾지 못했습니다. village.html에서 village.js보다 먼저 로드되어야 합니다.");
    return;
  }

  var stage = document.getElementById("stage");
  var infoPanel = document.getElementById("info-panel");
  var infoTitle = document.getElementById("info-title");
  var infoDesc = document.getElementById("info-desc");
  var infoClose = document.getElementById("info-close");
  // P2-2: 기록관 연결 상태 배지 영역 (object-badges.js로 채운다)
  var objectRegistry = document.getElementById("object-registry");
  // P2-3: 마을 → 기록관 Proposal 수신함 UI
  var outboxPanel = document.getElementById("outbox-panel");
  var outboxMemo = document.getElementById("outbox-memo");
  var outboxSend = document.getElementById("outbox-send");
  var outboxRite = document.getElementById("outbox-rite");
  var outboxStatus = document.getElementById("outbox-status");
  var proposalHud = document.getElementById("proposal-hud");
  var proposalHudCount = document.getElementById("proposal-hud-count");
  var currentSelectedObjectId = null;

  function refreshProposalHud() {
    if (!proposalHud || !proposalHudCount) return;
    var inbox = window.NyekoraProposalInbox;
    var n = inbox && inbox.pending ? inbox.pending() : 0;
    proposalHudCount.textContent = String(n);
    if (n > 0) proposalHud.classList.remove("hidden");
    else proposalHud.classList.add("hidden");
  }
  refreshProposalHud();
  if (window.NyekoraProposalInbox && window.NyekoraProposalInbox.onChange) {
    window.NyekoraProposalInbox.onChange(refreshProposalHud);
  }
  // ...outbox handlers are attached further down once DOM is ready; see registration block.

  // P2-3 / P2-4: 관찰 메모 & 수직 슬라이스 → 기록관 Proposal 수신함
  function outboxCategoryFor(kind, id) {
    if (kind === "building" || kind === "plaza" || kind === "house" || kind === "ground" || kind === "path" || kind === "terrain") {
      if (id === "building-harat") return "architecture";
      return "architecture";
    }
    return "society";
  }

  function archiveStatusFor(archiveId) {
    if (!archiveId || !window.NyekoraObjectBadge) return "";
    try {
      var byId = window.NyekoraObjectBadge._byId();
      var entry = byId && byId[archiveId];
      return entry ? (entry.s || "") : "";
    } catch (e) { return ""; }
  }

  function outboxToast(text) {
    if (!outboxStatus) return;
    outboxStatus.textContent = text;
  }

  if (outboxSend) {
    outboxSend.addEventListener("click", function () {
      if (!window.NyekoraProposalInbox) { outboxToast("수신함 모듈이 로드되지 않았습니다."); return; }
      var memo = (outboxMemo ? outboxMemo.value : "").trim();
      if (!memo) { outboxToast("메모를 입력해 주세요."); return; }
      var oid = currentSelectedObjectId;
      var worldObject = oid && WORLD.getWorldObjectById ? WORLD.getWorldObjectById(oid) : null;
      var objName = (worldObject && worldObject.name) || oid || "(알 수 없는 객체)";
      var res = window.NyekoraProposalInbox.send({
        objectId: oid || "",
        objectKind: worldObject ? (worldObject.kind || "") : "",
        objectName: objName,
        archiveId: worldObject ? (worldObject.archiveId || "") : "",
        archiveStatus: archiveStatusFor(worldObject ? worldObject.archiveId : ""),
        category: outboxCategoryFor(worldObject ? worldObject.kind : "", oid || ""),
        titleSuggest: "[마을 관찰] " + objName,
        memo: memo
      });
      if (!res || !res.ok) { outboxToast("전송 실패: " + ((res && res.error) || "저장 오류")); return; }
      if (outboxMemo) outboxMemo.value = "";
      var title = (res.item && res.item.objectName) ? res.item.objectName : objName;
      if (res.deduped) {
        outboxToast("이미 대기 중인 같은 제안이 있어 갱신했습니다 (" + window.NyekoraProposalInbox.pending() + "건 대기) — " + title);
      } else {
        outboxToast("Proposal 1건 전송 (" + window.NyekoraProposalInbox.pending() + "건 대기) — " + title);
      }
      refreshProposalHud();
    });
  }

  // P2-4: 정보 패널의 의례 버튼은 정적 메모를 즉시 보내지 않고 '성인 의례 하루' 연출 패널을 연다.
  // Proposal 전송은 연출 패널의 'Proposal로 보내기' 버튼(사용자 클릭)으로만 이뤄진다.
  if (outboxRite) {
    outboxRite.addEventListener("click", function () {
      if (window.NyekoraRiteSlice && window.NyekoraRiteSlice.openPanel) {
        window.NyekoraRiteSlice.openPanel();
        outboxToast("오른쪽 '성인 의례 하루' 패널에서 연출을 재생한 뒤 Proposal로 보낼 수 있습니다.");
      } else {
        outboxToast("의례 연출 모듈(rite-slice.js)이 로드되지 않았습니다.");
      }
    });
  }

  function paintObjectBadge(objectId) {
    if (!objectRegistry) return;
    var info = null;
    try {
      var worldObject = WORLD.getWorldObjectById ? WORLD.getWorldObjectById(objectId) : null;
      if (worldObject && (worldObject.archiveId || worldObject.villageOnly) && window.NyekoraObjectBadge) {
        info = window.NyekoraObjectBadge.getBadgeInfo(worldObject.archiveId, worldObject.villageOnly);
      }
    } catch (error) { /* 배지 실패는 정보 패널 전체를 막지 않는다 */ }
    if (info) {
      objectRegistry.innerHTML = window.NyekoraObjectBadge.renderHtml(info);
      objectRegistry.classList.remove("hidden");
    } else {
      clearObjectBadge();
    }
  }

  function clearObjectBadge() {
    if (!objectRegistry) return;
    objectRegistry.innerHTML = "";
    objectRegistry.classList.add("hidden");
  }

  /*
    세계 데이터를 #stage 안에 생성한다.
    생성되는 요소의 id, class, data-* 속성은 기존 정적 마크업과 동일하게 유지하며,
    DOM 생성 순서(지형 → 지면(농경지·공터) → 흙길 → 광장 → 주민 주택 → 건물 → NPC → 나무 → 초목)도
    기존 층위와 같게 유지한다. (나무·초목은 장식층으로 NPC보다 나중에 생성)
  */
  var SVG_NS = "http://www.w3.org/2000/svg";

  function createElement(tag, className) {
    var node = document.createElement(tag);

    if (className) {
      node.className = className;
    }

    return node;
  }

  /* 공공·상업 건축물 삽화. 좌표계는 각 건물의 데이터 박스(w×h)와 같다. */
  function r(x, y, w, h, fill) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + fill + '"/>';
  }
  function p(d, fill, stroke, width) {
    return '<path d="' + d + '" fill="' + (fill || "none") + '"' +
      (stroke ? ' stroke="' + stroke + '" stroke-width="' + (width || 2) + '"' : "") + '/>';
  }
  function c(x, y, rad, fill) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + rad + '" fill="' + fill + '"/>';
  }
  function each(list, fn) { return list.map(fn).join(""); }

  /* 하랏의 사각 탑: 위로 갈수록 좁아지는 단 + 오래된 회색 석재(미세 톤 차이) */
  function tower(cx, base, width, tiers, step) {
    var out = "", y = base, w = width, i;
    for (i = 0; i < tiers; i++) {
      y -= step;
      out += r(cx - w / 2, y, w, step, i % 2 ? "#a39c90" : "#b0a99c") +
        r(cx - w / 2 - 3, y, w + 6, 3, "#c0baae") +
        r(cx - 2, y + 5, 4, step - 7, "#7c766b");
      w *= 0.8;
    }
    return out + p("M" + (cx - w / 2) + " " + y + "L" + cx + " " + (y - 14) + "L" + (cx + w / 2) + " " + y + "Z", "#89847a") +
      r(cx - 1, y - 21, 2, 9, "#c9a66b");
  }

  var BUILDING_ART = {
    harat:
      tower(34, 62, 36, 4, 15) + tower(156, 62, 36, 4, 15) + tower(95, 40, 58, 6, 18) +
      r(10,60,170,36,"#aea79a") + r(6,56,178,6,"#c0baae") +
      each([18,34,50,134,150,166], function (x) { return r(x,66,6,30,"#c0baae") + r(x+8,70,5,22,"#7c766b"); }) +
      /* 표면 풍화: 아주 옅은 얼룩 (폐허 아님) */
      r(24,72,40,5,"rgba(122,114,102,0.20)") + r(126,70,32,4,"rgba(130,122,110,0.16)") +
      r(4,96,182,14,"#a9a295") + r(-4,108,198,14,"#8f8a7f") + p("M4 97H186M-4 109H194","none","#c0baae",2) +
      r(72,38,46,58,"#b0a99c") + p("M66 44L95 16L124 44Z","#6b635c","#89847a",3) +
      p("M84 96V62Q95 48 106 62V96Z","#3a332c","#c9a66b") +
      p("M76 42V94M112 42V94","none","rgba(120,112,100,0.20)",2) +
      p("M80 94H110L126 122H64Z","#c0baae") + p("M77 100H113M73 107H117M69 114H121","none","#89847a",1.5) +
      r(66,112,50,3,"rgba(110,104,94,0.16)") +
      each([1,-1], function (d) {
        var x = function (v) { return 95 + d * v; };
        return p("M"+x(-16)+" 94L"+x(-33)+" 120q"+(-d*10)+" 6 "+(-d*12)+" -8q0 -10 "+(d*3)+" -13","none","#8a8d80",6) +
          c(x(-42),98,5,"#8a8d80") + c(x(-41),97,1.3,"#efe9dc") +
          p("M"+x(-47)+" 94l"+(d*5)+" -7l"+(d*4)+" 7","#c9a66b");
      }) +
      r(30,126,130,14,"#8f8a7f") + r(34,128,122,10,"#3f8f9a") +
      each([50,68,122,142], function (x) {
        return p("M"+(x-6)+" 133q6 4 12 0z","#4a7a58") + p("M"+(x-4)+" 133q0-6 4-3q4-3 4 3z","#d9b3bd");
      }),

    /*
      기록관: 좌우대칭 2단 지붕 + 석재 기단은 그대로 두고,
      기단·벽·지붕에 모서리를 깎은 다각형 평면(팔각 느낌)을 옅게 넣는다.
      마을 중심 건물이되 과장하지 않도록 장식은 능선·처마 끝의 금색 점 정도만.
    */
    archive:
      /* 기단: 모서리를 깎은 2단 석재 */
      p("M14 104H146L154 110H6Z","#a39a8a") +
      r(6,110,148,7,"#8f8578") +
      p("M10 117H150L144 123H16Z","#6f675c") +
      each([40,80,120], function (x) { return p("M"+x+" 112v5","none","#6f675c",1); }) +
      /* 벽체: 모서리 면이 드러나는 다각형 평면 */
      p("M22 44H138L146 52V104H14V52Z","#6b4423") +
      p("M22 44L14 52V104H22Z","#54341c") +
      p("M138 44L146 52V104H138Z","#54341c") +
      r(14,58,132,2,"#5f3d22") + r(14,84,132,2,"#5f3d22") +
      r(14,94,132,12,"#948a7c") + p("M14 102H146","none","#6f675c",1) +
      each([24,44,116,136], function (x) {
        return r(x-3,44,6,50,"#8a5a34") + r(x-5,96,10,6,"#b0a893");
      }) +
      p("M68 104V72Q80 58 92 72V104Z","#2c1e14","#c9a66b",2) + r(79,70,2,34,"#8a5a34") +
      each([28,108], function (x) {
        return p("M"+x+" 64h16v20h-16z","#17393b","#c9a66b",2) +
          p("M"+(x+5)+" 64v20M"+(x+11)+" 64v20M"+x+" 74h16","none","#c9a66b",1);
      }) +
      /* 1단 처마: 넓은 다각 지붕(앞면 + 좌우 옆면) */
      p("M16 44H144L124 20H36Z","#357a4c") +
      p("M16 44L36 20L44 20L30 44Z","#2a5c3f") +
      p("M144 44L124 20L116 20L130 44Z","#2a5c3f") +
      p("M-8 42H168l5 6H-13Z","#2a5c3f") +
      each([4,18,32,46,60,74,88,102,116,130,144,158], function (x) {
        return p("M"+x+" 48v6","none","#1f4a2d",1);
      }) +
      p("M-8 48l-6 -7l9 2Z","#357a4c") + p("M168 48l6 -7l-9 2Z","#357a4c") +
      r(36,18,88,3,"#2a5c3f") +
      c(40,19,1.6,"#c9a66b") + c(120,19,1.6,"#c9a66b") +
      /* 2단: 목재 받침을 아래층 지붕 능선까지 내려 붙인다(사이로 배경이 비지 않게) */
      p("M40 8H120L124 22H36Z","#5f3d22") +
      p("M36 20H124","none","#4a2f1c",2) +
      p("M42 8H118L102 -30H58Z","#357a4c") +
      p("M42 8L58 -30L46 -30Z","#2a5c3f") +
      p("M118 8L102 -30L114 -30Z","#2a5c3f") +
      r(56,-32,48,3,"#2a5c3f") +
      p("M80 -22L60 8H100Z","#5f3d22") +
      p("M80 -14l3 4-3 4-3-4Z","#c9a66b") +
      p("M80 -22L60 8M80 -22L100 8","none","#c9a66b",1) +
      r(78,-30,4,8,"#4a2f1c") +
      p("M78 -30q-4 -4 -2.5 -7q2.5 2 4 3q-1.5 1.5 -1.5 4Z","#c9a66b") +
      p("M82 -30q4 -4 2.5 -7q-2.5 2 -4 3q1.5 1.5 1.5 4Z","#c9a66b") +
      c(80,-34,2,"#c9a66b"),

    /* 작은 시장: 벽 없는 목조 좌판, 긴 지붕과 낮은 덧차양 */
    market:
      p("M12 14V106M70 14V100M126 14V106","none","#6b4423",6) +
      p("M12 34L28 18M126 34L110 18","none","#8a5a34",3) +
      p("M-8 16L18 -22L112 -30L140 14Z","#b23b3b") + p("M18 -22L112 -30","none","#c9a66b",3) +
      p("M24 -18L12 14M52 -22L48 15M80 -25L84 15M106 -26L120 14","none","#8c2d2d",2) +
      p("M-8 16q9 11 18 0q9 11 19 0q9 11 19 0q9 11 18 0q9 11 19 0q9 11 18 0q9 11 19 0q9 11 18 -2","#f3e9d2") +
      p("M122 34L158 46V56L122 48Z","#e3d2a8") + p("M154 52V100","none","#6b4423",4) +
      p("M34 24v12","none","#6b4423",1) + p("M34 34q-12 6-8 18q4-8 8-10q4 2 8 10q4-12-8-18Z","#d9b23f") +
      r(4,76,84,10,"#a9824f") + r(8,86,76,20,"#8a5a34") + p("M28 86v20M48 86v20M68 86v20","none","#6b4423",1) +
      each([[18,"#d9822b"],[44,"#5ba36b"],[70,"#b23b3b"]], function (g) {
        var x = g[0];
        return c(x-6,69,5,g[1]) + c(x+5,69,5,g[1]) + c(x,64,5,g[1]) +
          p("M"+(x-13)+" 70h26l-4 8h-18Z","#c9a66b","#6b4423",1);
      }) +
      p("M98 80q-9 14 0 26h20q9-12 0-26l-3-6h-14Z","#b0663f") + r(99,72,18,4,"#7d3428") +
      p("M128 108q-6-14 4-22h14q10 10 4 22Z","#c9a66b","#a9824f",1),

    /* 악기 작업장: 비대칭 외쪽지붕, 왼쪽은 목조 작업실, 오른쪽은 열린 작업대 */
    workshop:
      r(2,100,146,10,"#6f675c") + r(6,12,62,90,"#7a4f2d") +
      p("M16 12v90M27 12v90M38 12v90M49 12v90M59 12v90","none","#5f3d22",1) +
      r(24,54,26,48,"#2c1e14") + r(16,26,42,16,"#17393b") + p("M30 26v16M44 26v16","none","#8a5a34") +
      p("M72 30V102M144 38V102M68 36H146","none","#6b4423",5) +
      p("M-8 8L60 -32L76 -4L158 24V34L68 14L-8 20Z","#2f6b43") +
      p("M-8 8L60 -32L76 -4L158 24","none","#5ba36b",3) +
      p("M8 3L14 16M34 -13L40 15M62 -26L66 12M100 6L98 20M130 16L128 27","none","#1f4a2d",2) +
      p("M88 38v10M112 41v9","none","#35230f",1) +
      c(88,57,10,"#a9824f") + c(88,57,3,"#6b4423") + c(112,57,8,"#a9824f") + c(112,57,2.5,"#6b4423") +
      p("M134 44v34","none","#35230f",4) + p("M134 66q-14 12 0 28q14-16 0-28Z","#c9a66b","#6b4423") +
      p("M134 48V90","none","#f3e9d2",1) +
      r(74,80,48,6,"#a9824f") + p("M79 86v16M117 86v16","none","#6b4423",4) +
      p("M86 78q10-12 24 0Z","#d8c08a") + p("M96 75l18-9","none","#35230f",3) +
      p("M126 84h18l-3 18h-12Z","#8a5a34") + p("M126 84h18M129 86l6 14l6-14","none","#f3e9d2",1) +
      each([[150,104],[161,104],[155,95]], function (l) {
        return c(l[0]-6,l[1],6,"#8a5a34") + c(l[0]-6,l[1],3,"#d8c08a");
      }),

    /*
      주민용 주택 3채: 건물 삽화와 같은 평면 색면 방식(그라데이션 없음).
      상자 크기는 데이터(village-world.js houses)가 정하고, 아래 좌표는 그 크기
      (house-a 84×74 / house-b 92×68 / house-c 88×74)에 맞춘 도면이다.
      고상 구조(기둥·들보·계단)와 지붕 색은 모델별 개성으로 유지한다.
    */
    /* 능선 주택: 테라코타 기와 + 진갈색 목재 골격, 높은 박공지붕과 겹처마 */
    "house-a":
      r(6,64,72,3,"#4a3218") +
      each([10,26,54,70], function (x) { return r(x,66,4,12,"#35230f"); }) +
      p("M50 74H34L29 88H55Z","#6b4a2a","#4a3016",1) +
      p("M31 79H53M33 84H51","none","#4a3016",1) +
      r(4,56,76,10,"#8f8578") + r(2,64,80,3,"#6f675c") +
      r(6,-4,72,62,"#8a5a34") +
      each([-4,12,30,48], function (y) { return r(6,y,72,2,"#5a3a1f"); }) +
      each([6,24,60,78], function (x) { return r(x-2,-4,4,62,"#5a3a1f"); }) +
      p("M8 4L18 16M76 4L66 16","none","#5a3a1f",1.5) +
      each([12,56], function (x) {
        return p("M"+x+" 12h16v14h-16z","#17393b","#c9a66b",2) +
          p("M"+(x+8)+" 12v14M"+x+" 19h16","none","#8a5a34",1);
      }) +
      p("M34 56V38Q42 29 50 38V56Z","#2c1e14","#c9a66b",2) + r(41,36,2,20,"#c9a66b") +
      /* 지붕: 기와면 → 목재 박공면 → 겹처마 → 용마루 뿔 */
      p("M42 -52L-8 -4H92Z","#b0543f") +
      p("M42 -46L4 -4H80Z","#6b4423") +
      p("M33 -36H51M26 -28H58M19 -20H65M12 -12H72","none","#4a2f1c",1) +
      p("M42 -46L4 -4M42 -46L80 -4","none","#b08a4a",1.5) +
      r(39,-43,6,5,"#17393b") + c(42,-30,2.2,"#c9a66b") +
      r(40,-54,4,12,"#4a2f1c") +
      p("M40 -54q-5 -5 -4 -8q4 2 6 3q-2 2 -2 5Z","#c9a66b") +
      p("M44 -54q5 -5 4 -8q-4 2 -6 3q2 2 2 5Z","#c9a66b") +
      p("M-10 -2H94l4 5H-14Z","#7d3428") +
      each([-6,6,18,30,42,54,66,78,90], function (x) { return p("M"+x+" 3v6","none","#3a2412",1); }) +
      p("M-10 -2l-5 -6l8 3Z","#c96a4f") + p("M94 -2l5 -6l-8 3Z","#c96a4f"),

    /* 나무가 주택: 초록 아타잎 지붕 + 대나무 벽, 넓은 처마와 오른쪽 툇마루 */
    "house-b":
      r(6,52,80,3,"#4a3218") +
      each([10,26,62,78], function (x) { return r(x,54,4,12,"#3a2a15"); }) +
      p("M54 62H38L33 76H59Z","#8a6636","#5f4522",1) +
      p("M35 67H57M37 72H55","none","#5f4522",1) +
      r(4,44,84,8,"#948a7c") +
      r(6,-4,80,50,"#a98a52") +
      each([-4,12,30,44], function (y) { return r(6,y,80,2,"#7c5a30"); }) +
      each([8,22,68,82], function (x) { return r(x,-4,3,50,"#8a6636"); }) +
      each([14,20,26,32,38,44,50,56,62,68,74,80], function (x) {
        return p("M"+x+" -2V44","none","#b99a62",1);
      }) +
      p("M14 10h20v16H14z","#17393b","#d8c08a",2) + p("M24 10v16M14 18h20","none","#8a6636",1) +
      p("M58 10h20v16H58z","#17393b","#d8c08a",2) + p("M68 10v16M58 18h20","none","#8a6636",1) +
      p("M38 44V28Q46 22 54 28V44Z","#2c1e14","#d8c08a",2) +
      p("M80 42H96V46H80Z","#8a6636") + p("M83 46V54M93 46V54","none","#6b4423",2) +
      /* 지붕: 두툼한 초가 박공 + 겹처마 + 오른쪽 잔가(맞배) */
      p("M46 -40L-8 -4H100Z","#6fae66") +
      p("M46 -34L0 -4H92Z","#3e7a4e") +
      p("M8 -10H84M14 -16H78M20 -22H72M28 -28H64","none","#6fae66",1.5) +
      p("M-10 -2H102l4 5H-14Z","#3e7a4e") +
      each([-4,8,20,32,44,56,68,80,92], function (x) { return p("M"+x+" 3v6","none","#2f5b38",1); }) +
      p("M-10 -2l-5 -6l8 3Z","#8cc47e") + p("M102 -2l5 -6l-8 3Z","#8cc47e") +
      r(34,-42,24,3,"#3e7a4e") + c(46,-44,1.8,"#d8c08a") +
      p("M36 -39v5M44 -39v5M52 -39v5","none","#8a6636",1) +
      p("M62 -22L74 -38H88L98 -22Z","#8cc47e") +
      p("M62 -22L74 -38L78 -38L68 -22Z","#3e7a4e") +
      r(74,-40,14,3,"#3e7a4e") + c(81,-42,1.6,"#d8c08a"),

    /* 빈터 주택: 청록 기와 + 회갈색 회벽, 모서리를 깎은 좁고 높은 2단 지붕 */
    "house-c":
      r(8,56,72,3,"#4a3218") +
      each([12,30,58,74], function (x) { return r(x,58,4,12,"#3a2a18"); }) +
      p("M52 66H36L31 80H57Z","#7a654a","#52402a",1) +
      p("M33 71H55M35 76H53","none","#52402a",1) +
      p("M10 50H78L86 56L80 60H8L2 56Z","#b0a893") +
      r(4,60,80,4,"#8f8578") +
      p("M12 -8H76L84 0V42L76 50H12L4 42V0Z","#a3937e") +
      p("M4 0V42L12 50V-8Z","#7b6c59") +
      p("M84 0V42L76 50V-8Z","#7b6c59") +
      r(6,-8,76,3,"#5a3a1f") + r(6,36,76,3,"#5a3a1f") +
      each([12,76], function (x) { return r(x-2,-8,4,58,"#5a3a1f"); }) +
      p("M17 10h12v16H17z","#17393b","#c9a66b",2) + p("M23 10v16M17 18h12","none","#8a5a34",1) +
      p("M59 10h12v16H59z","#17393b","#c9a66b",2) + p("M65 10v16M59 18h12","none","#8a5a34",1) +
      p("M38 50V30Q44 23 50 30V50Z","#2c1e14","#c9a66b",2) + r(43,28,2,20,"#c9a66b") +
      /* 아래층: 얇은 겹처마 → 위층: 큰 박공면 + 뿔 장식 */
      p("M4 -8H84L76 -26H12Z","#4f9d9b") +
      p("M4 -8L12 -26L-6 -8Z","#2f6d6b") +
      p("M84 -8L76 -26L94 -8Z","#2f6d6b") +
      p("M-6 -6H94l3 4H-9Z","#2f6d6b") +
      each([-2,10,22,34,46,58,70,82], function (x) { return p("M"+x+" -2v6","none","#235c5a",1); }) +
      p("M-6 -6l-4 -6l8 3Z","#2f6d6b") + p("M94 -6l4 -6l-8 3Z","#2f6d6b") +
      p("M44 -58L4 -26H84Z","#6fbdbb") +
      p("M44 -49L30 -26H58Z","#6b4423") +
      p("M34 -35H54M37 -39H51M40 -43H48","none","#4a2f1c",1) +
      p("M44 -49L30 -26M44 -49L58 -26","none","#c9a66b",1.5) +
      r(42,-60,4,12,"#4a2f1c") +
      p("M42 -60q-5 -5 -4 -8q4 2 6 3q-2 2 -2 5Z","#c9a66b") +
      p("M46 -60q5 -5 4 -8q-4 2 -6 3q2 2 2 5Z","#c9a66b") +
      c(44,-38,2,"#c9a66b")
  };

  function setBoxGeometry(node, box) {
    node.style.left = box.x + "px";
    node.style.top = box.y + "px";
    node.style.width = box.w + "px";
    node.style.height = box.h + "px";
  }

  function renderTerrainPath(world, feature) {
    /*
      하나의 닫힌 경로(feature.d)로 그리는 지형(산맥·언덕·강·습지 등).
      SVG path 하나면 곡선강둑·봉우리가 조각 없이 이어진다.
      색은 데이터가 결정한다: feature.gradient(정지점 배열 {o, c})가 있으면
      선형 그라디언트 defs를 만들어 채우고, 없으면 feature.fill 단색.
      feature.stroke가 있으면 같은 경로에 물가선(외곽 강조)을 더한다.
    */
    var svg = document.createElementNS(SVG_NS, "svg");

    svg.setAttribute("class", "terrain terrain-svg terrain-" + feature.type);

    if (feature.id) {
      svg.id = feature.id;
    }

    svg.setAttribute("viewBox", "0 0 " + world.stage.width + " " + world.stage.height);
    svg.setAttribute("preserveAspectRatio", "none");

    var defs = "";
    var fill = feature.fill || "#3385ae";

    if (Array.isArray(feature.gradient) && feature.gradient.length) {
      var gradientId = "terrain-gradient-" + feature.id;

      defs = '<defs><linearGradient id="' + gradientId + '" x1="0" y1="0" x2="0" y2="1">' +
        feature.gradient.map(function (stop) {
          return '<stop offset="' + stop.o + '" stop-color="' + stop.c + '"/>';
        }).join("") +
        '</linearGradient></defs>';
      fill = "url(#" + gradientId + ")";
    }

    var strokeAttrs = feature.stroke
      ? ' stroke="' + feature.stroke.color + '" stroke-width="' + (feature.stroke.width || 4) +
        '" stroke-linejoin="round"'
      : "";

    svg.innerHTML =
      defs +
      '<path d="' + feature.d + '" fill="' + fill + '"' + strokeAttrs + '/>';

    if (feature.label) {
      svg.dataset.name = feature.label;
    }

    stage.appendChild(svg);
  }

  function renderTerrain(world) {
    /*
      지형 feature가 없으면 아무 것도 그리지 않는다.
      지형은 길·건물보다 아래에 깔리도록(기존과 동일하게) #stage에 가장 먼저 생성한다.
      레이어(layer)별 높낮이: 0 = 원경(산맥), 1 = 중경(언덕), 2 = 지상(물·저지대).
      layer 오름차순으로 정렬해 그려 먼 지형이 가장 아래에 깔린다(원본 데이터는 수정하지 않는다).
      d 경로 지형과 단순 사각(x,y,w,h) 지형(lake 등)을 모두 지원한다.
      (이동 제약 walkable 처리는 이후 단계에서 붙인다)
    */
    var features = (world.terrain && world.terrain.features ? world.terrain.features : []).slice();

    features.sort(function (a, b) {
      return (a.layer == null ? 2 : a.layer) - (b.layer == null ? 2 : b.layer);
    });

    features.forEach(function (feature) {
      if (feature.d) {
        renderTerrainPath(world, feature);
        return;
      }

      var node = createElement("div", "terrain terrain-" + feature.type);

      if (feature.id) {
        node.id = feature.id;
      }

      setBoxGeometry(node, feature);

      // 물/원형 장소는 기본적으로 원형으로 그린다(직사각형 지형은 shape로 정의).
      if (feature.type === "lake" || feature.type === "river" || feature.shape === "circle") {
        node.style.borderRadius = "50%";
      }

      if (feature.label) {
        node.dataset.name = feature.label;
      }

      stage.appendChild(node);
    });
  }

  function renderGrounds(world) {
    /*
      농경지·과수원·작은 밭·공터 (village-world.js의 grounds).
      지형 위, 길·건물보다 아래로 깔리는 사람이 만든 지면이다.
      외형은 kind별 CSS 클래스(.ground-farm 등), 위치/크기는 데이터가 결정한다.
    */
    (world.grounds || []).forEach(function (ground) {
      var node = createElement("div", "ground ground-" + ground.kind);

      node.id = ground.id;
      node.dataset.name = ground.label || "";

      setBoxGeometry(node, ground);
      stage.appendChild(node);
    });
  }

  function renderNpcButton(npc) {
    var button = document.createElement("button");

    button.id = npc.id;
    button.className = npc.cssClass ? ("npc " + npc.cssClass) : "npc";
    button.type = "button";
    button.setAttribute("aria-label", npc.name + ", " + npc.job);

    // 기존 정적 마크업의 data-* 초기값과 동일하게 채운다.
    button.dataset.npcId = npc.id;
    button.dataset.name = npc.name || "";
    button.dataset.job = npc.job || "";
    button.dataset.nameMeaning = npc.nameMeaning || "";
    button.dataset.personality = npc.personality || "";
    button.dataset.knowledge = npc.knowledge || "";
    button.dataset.memory = npc.memory || "";
    button.dataset.status = npc.status || "";

    button.style.left = npc.x + "px";
    button.style.top = npc.y + "px";

    /* CSS 도형으로 만든 작은 탑다운 캐릭터 (기존 마크업과 동일) */
    var spriteHtml =
      '<span class="npc-sprite" aria-hidden="true">' +
        '<span class="npc-hair"></span>' +
        '<span class="npc-head"></span>' +
        '<span class="npc-body"></span>' +
        '<span class="npc-arm npc-arm-left"></span>' +
        '<span class="npc-arm npc-arm-right"></span>' +
      '</span>';

    /* 대화 중에도 기본값은 ...으로 표시 (기존 Ruwata 마크업과 동일) */
    var speechBubbleHtml = npc.speechBubble
      ? '<span id="ruwata-speech-bubble"' +
        ' class="ruwata-speech-bubble" aria-live="polite" aria-hidden="true">...</span>'
      : "";

    button.innerHTML =
      '<span class="npc-name">' + npc.name + '</span>' + speechBubbleHtml + spriteHtml;

    return button;
  }

  /* =========================================================
     자연물 SVG 스프라이트 (초목·나무)
     - 기존 데이터(village-world.js의 trees/vegetation)의 좌표·크기 계약은 그대로 둔다.
     - 종류별로 2~3가지 실루엣 변형을 두고 배치 순서(index)로 결정론적으로
       고른다(새로고침해도 같은 모습). 겹쳐 보이지 않게 일부는 좌우 반전한다.
     - 색은 village.css의 기존 초록·목재·자연석 팔레트를 따른다.
     - 스프라이트는 래퍼(.veg/.tree) 아래쪽 기준으로 붙어 --s 배율도 함께 적용된다.
     ========================================================= */
  var VEG_COLORS = {
    dark: "#1f4a2d",
    leaf: "#2f6b43",
    mid: "#27703e",
    light: "#3a8a53",
    pale: "#5ba36b",
    trunk: "#6b4a2c",
    trunkDark: "#4c3319",
    fruit: "#d07a3e",
    fruitDark: "#b4552f",
    rock: "#8d8578",
    rockDark: "#6e675b",
    rockLight: "#a59d8e",
    moss: "#4e7a4e"
  };

  function palmSprite(variant) {
    var shadow = '<ellipse cx="26" cy="59" rx="11" ry="3" fill="rgba(0,0,0,0.16)"/>';

    if (variant === 1) {
      /* 부채야자: 짧은 줄기 + 넓은 부채잎 */
      return shadow +
        '<path d="M26 61 C25 52 24 43 25 34" stroke="' + VEG_COLORS.trunk + '" stroke-width="4" fill="none" stroke-linecap="round"/>' +
        '<path d="M25 34 C13 31 4 23 2 10 C11 18 20 26 25 32 Z" fill="' + VEG_COLORS.leaf + '"/>' +
        '<path d="M25 34 C16 23 15 11 19 1 C24 12 26 24 26 32 Z" fill="' + VEG_COLORS.light + '"/>' +
        '<path d="M25 34 C27 20 32 10 41 4 C37 16 31 27 26 33 Z" fill="' + VEG_COLORS.mid + '"/>' +
        '<path d="M25 34 C37 28 46 26 50 30 C43 35 33 36 26 34 Z" fill="' + VEG_COLORS.leaf + '"/>' +
        '<path d="M25 34 C35 38 41 44 43 51 C34 48 28 42 25 35 Z" fill="' + VEG_COLORS.dark + '"/>' +
        '<circle cx="25" cy="33" r="3" fill="' + VEG_COLORS.dark + '"/>';
    }

    if (variant === 2) {
      /* 가는 아레카 군생: 줄기 2개 + 작은 잎 */
      return shadow +
        '<path d="M20 61 C23 50 19 40 22 28" stroke="' + VEG_COLORS.trunk + '" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
        '<path d="M34 61 C33 54 35 46 32 38" stroke="' + VEG_COLORS.trunkDark + '" stroke-width="2" fill="none" stroke-linecap="round"/>' +
        '<path d="M22 28 C14 25 9 20 8 12 C14 18 18 23 22 27 Z" fill="' + VEG_COLORS.mid + '"/>' +
        '<path d="M22 28 C18 19 18 12 22 6 C25 14 25 22 23 27 Z" fill="' + VEG_COLORS.light + '"/>' +
        '<path d="M22 28 C28 21 33 18 39 18 C34 24 28 27 23 28 Z" fill="' + VEG_COLORS.leaf + '"/>' +
        '<path d="M22 28 C28 30 32 35 33 41 C27 38 23 34 22 29 Z" fill="' + VEG_COLORS.dark + '"/>' +
        '<path d="M32 38 C26 36 22 33 21 27 C25 33 29 36 32 37 Z" fill="' + VEG_COLORS.light + '"/>' +
        '<path d="M32 38 C37 33 41 31 46 32 C42 36 36 38 33 38 Z" fill="' + VEG_COLORS.leaf + '"/>' +
        '<path d="M32 38 C35 42 36 47 34 51 C31 46 30 42 31 39 Z" fill="' + VEG_COLORS.mid + '"/>' +
        '<circle cx="22" cy="28" r="2.2" fill="' + VEG_COLORS.dark + '"/>' +
        '<circle cx="32" cy="38" r="1.8" fill="' + VEG_COLORS.dark + '"/>';
    }

    /* 기본: 키 큰 코코야자(굽은 줄기 + 긴 잎 7장 + 열매) */
    return shadow +
      '<path d="M26 61 C28 51 23 40 25 26" stroke="' + VEG_COLORS.trunk + '" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
      '<path d="M25 26 C16 23 8 26 2 33 C10 32 18 30 24 27 Z" fill="' + VEG_COLORS.dark + '"/>' +
      '<path d="M25 26 C18 17 10 14 4 16 C10 22 18 25 24 27 Z" fill="' + VEG_COLORS.leaf + '"/>' +
      '<path d="M25 26 C24 14 28 6 36 2 C35 12 31 21 26 26 Z" fill="' + VEG_COLORS.mid + '"/>' +
      '<path d="M25 26 C33 17 42 15 48 19 C41 22 32 25 26 27 Z" fill="' + VEG_COLORS.light + '"/>' +
      '<path d="M25 26 C35 26 43 32 46 40 C38 37 29 32 25 27 Z" fill="' + VEG_COLORS.leaf + '"/>' +
      '<path d="M25 26 C30 34 30 43 25 49 C22 41 22 33 24 27 Z" fill="' + VEG_COLORS.mid + '"/>' +
      '<path d="M25 26 C20 32 17 38 17 44 C14 38 17 31 22 27 Z" fill="' + VEG_COLORS.light + '"/>' +
      '<circle cx="25" cy="26" r="2.8" fill="' + VEG_COLORS.mid + '"/>' +
      '<circle cx="22" cy="29" r="1.4" fill="' + VEG_COLORS.trunkDark + '"/>' +
      '<circle cx="28" cy="29" r="1.4" fill="' + VEG_COLORS.trunkDark + '"/>';
  }

  function bushSprite(variant) {
    var shadow = '<ellipse cx="22" cy="27.5" rx="15" ry="2.8" fill="rgba(0,0,0,0.15)"/>';

    if (variant === 2) {
      /* 열대 가시/알로에형 관목: 뾰족한 잎이 방사형 */
      return shadow +
        '<path d="M22 27 L13 9 L18 5 L24 24 Z" fill="' + VEG_COLORS.light + '"/>' +
        '<path d="M22 27 L31 7 L36 11 L25 25 Z" fill="' + VEG_COLORS.leaf + '"/>' +
        '<path d="M22 27 L6 17 L9 11 L20 23 Z" fill="' + VEG_COLORS.dark + '"/>' +
        '<path d="M22 27 L38 19 L39 24 L24 27 Z" fill="' + VEG_COLORS.mid + '"/>' +
        '<path d="M22 27 L21 4 L25 5 L23 26 Z" fill="' + VEG_COLORS.pale + '"/>';
    }

    if (variant === 1) {
      /* 넓고 낮은 덤불: 물결 모양 수관 */
      return shadow +
        '<path d="M2 26 C-1 20 2 14 7 13 C6 8 11 5 15 8 C17 3 25 3 27 8 C33 5 39 9 38 15 C43 17 42 24 37 26 Z" fill="' + VEG_COLORS.mid + '"/>' +
        '<path d="M8 25 C7 19 10 15 14 16 C17 11 23 12 25 16 C30 14 34 18 33 22 C35 24 34 25 32 25 Z" fill="' + VEG_COLORS.light + '" opacity="0.9"/>' +
        '<path d="M15 19 C17 15 21 14 24 15" stroke="' + VEG_COLORS.dark + '" stroke-width="1.4" fill="none"/>' +
        '<circle cx="12" cy="10" r="2.5" fill="' + VEG_COLORS.dark + '"/>' +
        '<circle cx="29" cy="10" r="2.2" fill="' + VEG_COLORS.dark + '"/>' +
        '<circle cx="21" cy="7" r="2" fill="' + VEG_COLORS.leaf + '"/>';
    }

    /* 기본: 불규칙한 열대 관목(겹친 덩어리 + 잎 홈) */
    return shadow +
      '<path d="M3 27 C0 19 4 12 10 11 C11 5 18 3 23 7 C27 2 35 3 38 9 C44 10 46 17 42 22 C45 25 42 28 37 28 L8 28 C4 28 2 28 3 27 Z" fill="' + VEG_COLORS.leaf + '"/>' +
      '<path d="M9 26 C7 19 11 14 16 15 C18 10 25 10 28 15 C33 14 36 19 34 23 C36 25 35 26 33 26 Z" fill="' + VEG_COLORS.light + '" opacity="0.92"/>' +
      '<circle cx="13" cy="11" r="3.2" fill="' + VEG_COLORS.mid + '"/>' +
      '<circle cx="29" cy="9" r="2.8" fill="' + VEG_COLORS.mid + '"/>' +
      '<path d="M21 15 C23 10 26 9 29 11" stroke="' + VEG_COLORS.dark + '" stroke-width="1.5" fill="none"/>';
  }

  function fernSprite(variant) {
    var shadow = '<ellipse cx="16" cy="26" rx="10" ry="2" fill="rgba(0,0,0,0.13)"/>';

    if (variant === 1) {
      /* 수변 양치: 넓게 휘는 잎 + 잔잎 */
      return shadow +
        '<path d="M16 26 C14 18 9 12 3 8" stroke="' + VEG_COLORS.leaf + '" stroke-width="1.7" fill="none"/>' +
        '<path d="M16 26 C15 17 15 10 17 3" stroke="' + VEG_COLORS.mid + '" stroke-width="1.7" fill="none"/>' +
        '<path d="M16 26 C18 18 23 12 29 8" stroke="' + VEG_COLORS.light + '" stroke-width="1.7" fill="none"/>' +
        '<path d="M10 14 L5 12 M11 17 L6 15 M13 20 L8 18" stroke="' + VEG_COLORS.dark + '" stroke-width="1.2"/>' +
        '<path d="M20 14 L25 12 M19 17 L24 15 M18 20 L23 18" stroke="' + VEG_COLORS.dark + '" stroke-width="1.2"/>';
    }

    /* 기본: 물가 갈대/풀다발(이삭 포함) */
    return shadow +
      '<path d="M10 26 C9 18 8 11 5 5" stroke="' + VEG_COLORS.light + '" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
      '<path d="M15 26 C14 17 14 10 15 2" stroke="' + VEG_COLORS.pale + '" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
      '<path d="M19 26 C21 18 22 12 25 6" stroke="' + VEG_COLORS.light + '" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
      '<path d="M23 26 C25 19 28 14 30 10" stroke="' + VEG_COLORS.leaf + '" stroke-width="1.4" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="15" cy="2" rx="1.3" ry="3" fill="' + VEG_COLORS.trunk + '"/>' +
      '<ellipse cx="5" cy="5" rx="1.2" ry="2.7" fill="' + VEG_COLORS.trunk + '"/>';
  }

  function fruitSprite() {
    /* 과수: 불규칙 수관 + 열매 6개 */
    return '<ellipse cx="24" cy="60" rx="12" ry="3" fill="rgba(0,0,0,0.16)"/>' +
      '<path d="M24 60 C24 50 23 42 24 34" stroke="' + VEG_COLORS.trunk + '" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
      '<path d="M24 35 C14 34 6 27 6 18 C6 10 13 5 21 7 C24 1 34 1 38 8 C45 9 47 17 42 23 C44 31 35 35 28 35 Z" fill="' + VEG_COLORS.leaf + '"/>' +
      '<path d="M24 14 C17 14 13 18 14 24 C18 19 21 17 24 16 C28 17 32 21 34 25 C37 18 31 14 24 14 Z" fill="' + VEG_COLORS.light + '"/>' +
      '<circle cx="16" cy="21" r="2.2" fill="' + VEG_COLORS.fruit + '"/>' +
      '<circle cx="30" cy="18" r="2.2" fill="' + VEG_COLORS.fruitDark + '"/>' +
      '<circle cx="23" cy="26" r="2.2" fill="' + VEG_COLORS.fruit + '"/>' +
      '<circle cx="34" cy="27" r="2" fill="' + VEG_COLORS.fruit + '"/>' +
      '<circle cx="13" cy="29" r="2" fill="' + VEG_COLORS.fruitDark + '"/>' +
      '<circle cx="27" cy="30" r="1.8" fill="' + VEG_COLORS.fruitDark + '"/>';
  }

  function rockSprite() {
    /* 바위: 각진 자연석 + 이끼/하이라이트 */
    return '<ellipse cx="22" cy="22" rx="15" ry="3" fill="rgba(0,0,0,0.18)"/>' +
      '<path d="M4 22 L9 10 L18 6 L29 8 L38 14 L40 22 Z" fill="' + VEG_COLORS.rock + '"/>' +
      '<path d="M9 22 L12 13 L19 10 L27 13 L30 22 Z" fill="' + VEG_COLORS.rockLight + '"/>' +
      '<path d="M29 8 L38 14 L36 22 L28 20 Z" fill="' + VEG_COLORS.rockDark + '"/>' +
      '<path d="M15 12 L19 10 L21 14 L16 15 Z" fill="' + VEG_COLORS.rockDark + '" opacity="0.55"/>' +
      '<path d="M10 20 C13 18 18 19 20 21 C15 22 12 22 10 20 Z" fill="' + VEG_COLORS.moss + '" opacity="0.5"/>';
  }

  /* 종류별 스프라이트 크기·지면 기준 오프셋·그리기 함수 */
  var VEG_SPRITES = {
    palm: { w: 52, h: 62, anchor: 18, draw: palmSprite },
    bush: { w: 44, h: 30, anchor: 3, draw: bushSprite },
    fern: { w: 32, h: 28, anchor: 2, draw: fernSprite },
    fruit: { w: 48, h: 64, anchor: 16, draw: fruitSprite },
    rock: { w: 44, h: 26, anchor: 2, draw: rockSprite }
  };

  function buildVegSvg(kindId, index, mirror) {
    var spec = VEG_SPRITES[kindId];

    if (!spec) {
      return "";
    }

    var inner = spec.draw(index % 3);

    if (mirror) {
      inner = '<g transform="translate(' + spec.w + ' 0) scale(-1 1)">' + inner + "</g>";
    }

    return '<svg viewBox="0 0 ' + spec.w + " " + spec.h + '" aria-hidden="true"' +
      ' style="position:absolute;left:50%;margin-left:' + (-spec.w / 2) + "px;" +
      "bottom:" + (-spec.anchor) + "px;width:" + spec.w + "px;height:" + spec.h + 'px">' +
      inner + "</svg>";
  }

  function renderVegetation(veg) {
    /*
      초목: 마을 외곽 숲과 식생 (village-world.js의 vegetation).
      나무(trees)와 같은 장식층에서 trees 뒤에 그린다.
      식물은 CSS 변수 --x/--y(위치), --s(크기)로 배치되며,
      크기 변화는 transform: scale(아래 기준)로 부여한다.
    */
    if (!veg) {
      return;
    }

    var kinds = {};

    (veg.kinds || []).forEach(function (kind) {
      if (kind && kind.id && kind.className) {
        kinds[kind.id] = kind;
      }
    });

    (veg.plants || []).forEach(function (plant, index) {
      var kind = kinds[plant.kind];

      if (!kind) {
        return;
      }

      var node = createElement("div", kind.className);

      node.style.setProperty("--x", plant.x + "px");
      node.style.setProperty("--y", plant.y + "px");

      if (plant.s && plant.s !== 1) {
        node.style.setProperty("--s", plant.s);
      }

      /* 종류별 SVG 스프라이트 — 배치 순서로 변형/반전을 골라 반복감을 줄인다 */
      node.innerHTML = buildVegSvg(plant.kind, index + plant.kind.length, index % 2 === 1);

      stage.appendChild(node);
    });
  }

  function renderWorld(world) {
    if (!stage) {
      console.error("니에코라 마을: #stage 요소를 찾지 못했습니다.");
      return;
    }

    // 지형 (layer 순: 산맥 언덕 → 물·저지대)
    renderTerrain(world);

    // 농경지·밭·과수원·공터 (지형 위, 길·건물보다 아래)
    renderGrounds(world);

    // 흙길
    (world.paths || []).forEach(function (path) {
      var node = createElement("div", path.className);

      if (path.id) {
        node.id = path.id;
      }

      setBoxGeometry(node, path);
      stage.appendChild(node);
    });

    // 중앙 광장
    if (world.plaza) {
      var plaza = createElement("div", "plaza");

      plaza.id = world.plaza.id || "";
      plaza.dataset.name = world.plaza.name || "";
      plaza.dataset.desc = world.plaza.desc || "";
      setBoxGeometry(plaza, world.plaza);

      stage.appendChild(plaza);
    }

    // 주민용 주택 (houses): buildings와 같은 방식으로 렌더링하되 순수 주거용으로 관리한다
    (world.houses || []).forEach(function (house) {
      var node = createElement("div", "building house " + (house.model || "house"));

      node.id = house.id || "";
      node.dataset.name = house.name || "";
      node.dataset.desc = house.desc || "";
      if (house.door) {
        node.dataset.doorX = house.door.x;
        node.dataset.doorY = house.door.y;
      }
      if (house.residents && house.residents.length) {
        node.dataset.residents = house.residents.join(",");
      }

      /*
        외형은 건물과 같은 평면 SVG 삽화(BUILDING_ART)로 그린다.
        위치·크기·클릭 영역·문 좌표·거주자 정보는 데이터(houses)가 그대로 결정하고,
        삽화는 그 상자 위에 시각만 얹는다. (CSS 그라데이션을 쓰지 않아 시장·사원과 결이 같다)
      */
      var art = BUILDING_ART[house.model || ""];

      if (art) {
        node.innerHTML = '<svg class="building-art" viewBox="0 0 ' + house.w + " " +
          house.h + '" aria-hidden="true">' + art + "</svg>";
      } else {
        /* 모델 삽화가 없으면 데이터 오류다. 상자(클릭 영역)는 그대로 두고 알리기만 한다. */
        console.warn("니에코라 마을: 주택 모델 삽화가 없습니다 — " + (house.model || "(모델 없음)"));
      }

      setBoxGeometry(node, house);

      stage.appendChild(node);
    });

    // 건물
    (world.buildings || []).forEach(function (building) {
      var node = createElement("div", "building " + building.kind);

      node.id = building.id || "";
      node.dataset.name = building.name || "";
      node.dataset.desc = building.desc || "";
      setBoxGeometry(node, building);
      if (BUILDING_ART[building.kind]) {
        node.innerHTML = '<svg class="building-art" viewBox="0 0 ' + building.w + " " +
          building.h + '" aria-hidden="true">' + BUILDING_ART[building.kind] + "</svg>";
      }

      stage.appendChild(node);
    });

    // NPC
    (world.npcs || []).forEach(function (npc) {
      stage.appendChild(renderNpcButton(npc));
    });

    // 나무: 야자수 스프라이트(변형·반전 교차) — 좌표는 데이터 그대로
    (world.trees || []).forEach(function (spot, index) {
      var tree = createElement("div", "tree");

      tree.style.setProperty("--x", spot.x + "px");
      tree.style.setProperty("--y", spot.y + "px");

      tree.innerHTML = buildVegSvg("palm", index + 1, index % 2 === 0);

      stage.appendChild(tree);
    });

    // 초목: 마을 외곽 숲과 식생 (나무와 같은 장식층)
    renderVegetation(world.vegetation);
  }

  renderWorld(WORLD);

  // NPC 관련 요소 (배치 데이터로 생성한 뒤에 찾는다)
  var ruwata = document.getElementById("ruwata");
  var npcButtons = document.querySelectorAll(".npc");
  var npcDetails = document.getElementById("npc-details");
  var npcActions = document.getElementById("npc-actions");
  var npcMeaning = document.getElementById("npc-meaning");
  var npcJob = document.getElementById("npc-job");
  var npcPersonality = document.getElementById("npc-personality");
  var npcKnowledge = document.getElementById("npc-knowledge");
  var npcMemory = document.getElementById("npc-memory");
  var npcCurrentStatus = document.getElementById("npc-current-status");

  // 시간 HUD 관련 요소
  var villageTimeEl = document.getElementById("village-time");
  var villagePeriodEl = document.getElementById("village-period");
  var villageDayEl = document.getElementById("village-day");
  var villageSeasonEl = document.getElementById("village-season");
  var villageWeatherEl = document.getElementById("village-weather");
  var villageTimeSyncEl = document.getElementById("village-time-sync");
  var villageResourcesEl = document.getElementById("village-resources");
  var timeNextDayBtn = document.getElementById("time-next-day");
  var ruwataStatusEl = document.getElementById("ruwata-status");
  var npcStatusLabel = document.getElementById("npc-status-label");
  var timeToggle = document.getElementById("time-toggle");
  var behaviorToggle = document.getElementById("behavior-toggle");
  var saveModeToggle = document.getElementById("save-mode-toggle");
  var saveMode = window.NyekoraSaveMode || null;

  // 지도의 기준 해상도 (village-world.js 데이터 사용)
  var STAGE_W = WORLD.stage.width;
  var STAGE_H = WORLD.stage.height;

  /*
    이동 목적지 좌표 (village-world.js의 places 사용).
    기존 destinations와 같은 {x, y, label} 형태로 변환한다.
    현재 시제품 배치에 맞춘 임시 좌표이며,
    광장/작업장의 공식 방향이나 세계관 설정을 확정하는 값은 아니다.
  */
  var destinations = {};

  var worldLoop = window.NyekoraVillageLoop || null;

  Object.keys(WORLD.places || {}).forEach(function (id) {
    var place = WORLD.places[id];
    // P3-2 Tier 2: validate destination and apply entrance/bounds offset.
    var resolved = worldLoop && typeof worldLoop.validateDestination === "function"
      ? worldLoop.validateDestination(id, WORLD)
      : null;

    destinations[id] = resolved && resolved.ok
      ? { x: resolved.x, y: resolved.y, label: resolved.label || place.label || "" }
      : { x: place.x, y: place.y, label: place.label || "" };
  });

  /*
    나중에 NPC마다 일정을 바꾸기 쉽도록 NPC 일과를 데이터로 관리한다.
    (village-world.js의 schedules를 사용한다.)
    start/end는 게임 내부 시각의 '분' 단위다.
    예: 6 * 60 = 06:00
    루와타와 신규 주민(kalor·yarima·niluna·talu)의 일과가 모두 여기 있다.
    NPC별로 마지막에 적용한 일정 id를 기억해 같은 시간대에 반복 적용하지 않는다.
  */
  var npcSchedules = WORLD.schedules;
  var lastAppliedScheduleIds = {};

  /*
    NPC별 이동 타이머. 자동 일과가 여러 주민을 동시에 움직일 수 있으므로
    NPC id를 키로 한 맵으로 관리한다. (기존 Ruwata 단일 타이머를 대체)
  */
  var npcMoveTimers = {};

  /*
    P3-2 Tier 3: waypoint walking state, current seat (destination id) per NPC,
    and the deterministic per-schedule target points (arrival slots).
  */
  var npcPathStates = {};
  var npcSeats = {};
  var scheduledTargets = {};

  /*
    P2-4 연출(rite-slice.js)이 일시적으로 이동 제어권을 가진 NPC 맵.
    여기 있는 NPC는 자동 일과(moveNpc source="auto", applyScheduleIfNeeded)가 밀어내지 않는다.
  */
  var choreographyControlled = {};

  // P3-1 (unbiased world clock): time is a pure function of real time. No sync/poll/anchor/token waste.
  var timeSystem = window.NyekoraVillageTime || null;
  var WORLD_EPOCH_MS = Date.UTC(2027, 0, 1, 0, 0, 0);
  var REAL_MS_PER_GAME_MIN = 100; // 10 game minutes per 1 real second
  var GAME_START_MIN = 6 * 60;
  var DEBUG_OFFSET_MIN = 0;
  try { DEBUG_OFFSET_MIN = parseInt(localStorage.getItem("nyekora-village:debug-offset:min"), 10) || 0; } catch (e) {}
  var timeState = timeSystem
    ? timeSystem.createState({ dayIndex: 0, minuteOfDay: GAME_START_MIN, paused: false, minutesPerTick: 10, tickMs: 1000, seasonLengthDays: 30 })
    : { dayIndex: 0, minuteOfDay: GAME_START_MIN, paused: false, minutesPerTick: 10, tickMs: 1000, seasonLengthDays: 30, seasons: [] };

  // Legacy aliases (kept for compatibility within this file)
  var gameMinutes = timeState.minuteOfDay;
  var minutesPerTick = timeState.minutesPerTick;
  var tickMs = timeState.tickMs;
  var isTimePaused = !!timeState.paused;
  var timeInterval = null;

  function computeGlobalTime() {
    if (timeState.paused) return;
    var tm = Math.floor((Date.now() - WORLD_EPOCH_MS) / REAL_MS_PER_GAME_MIN) + GAME_START_MIN + DEBUG_OFFSET_MIN;
    tm = Math.max(GAME_START_MIN, tm);
    timeState.dayIndex = Math.floor(tm / 1440);
    timeState.minuteOfDay = ((tm % 1440) + 1440) % 1440;
    if (timeSystem && typeof timeSystem.recalc === "function") timeState = timeSystem.recalc(timeState);
  }

  function syncLegacyTime() {
    gameMinutes = timeState.minuteOfDay;
    minutesPerTick = timeState.minutesPerTick;
    tickMs = timeState.tickMs;
    isTimePaused = !!timeState.paused;
  }

  function updateTimeSyncHud() {
    if (!villageTimeSyncEl) return;
    villageTimeSyncEl.textContent = "세계시계";
    villageTimeSyncEl.title = "니에코라·RealTime 기반 결정론 세계시계 (창 간 자동 동기화)";
  }

  // P3-2 Tier 1: resources are a pure function of world time (no persistence, no tokens).
  var resourceCacheMinute = -1;
  var currentResources = null;

  function getWorldAbsoluteMinute() {
    return (Math.max(0, Math.floor(Number(timeState.dayIndex) || 0)) * 1440) +
           (Math.max(0, Math.floor(Number(timeState.minuteOfDay) || 0)) % 1440);
  }

  function getCurrentResources() {
    var absMin = getWorldAbsoluteMinute();
    if (resourceCacheMinute === absMin && currentResources) return currentResources;
    resourceCacheMinute = absMin;
    currentResources = worldLoop && typeof worldLoop.deriveResources === "function"
      ? worldLoop.deriveResources(absMin, npcSchedules)
      : (worldLoop ? worldLoop.INITIAL_STOCK : {});
    return currentResources;
  }

  function updateResourcesHud() {
    if (!villageResourcesEl || !worldLoop || typeof worldLoop.formatResources !== "function") return;
    if (typeof updateEconomyHud === "function") {
      updateEconomyHud();
      return;
    }
    villageResourcesEl.textContent = worldLoop.formatResources(getCurrentResources());
  }

  /*
    자동 행동이 켜져 있으면 시간대에 따라 일과가 정의된 모든 주민
    (루와타 + 신규 주민 kalor·yarima·niluna·talu)이 자동 이동한다.
    꺼져 있으면 수동 이동 버튼만 작동한다.
    기본값은 꺼짐이며, 사용자가 직접 켤 수 있고, 시간 재개 시에도 함께 켜진다.
  */
  var isAutoBehaviorOn = false;

  // 현재 Ruwata 상태
  var ruwataState = {
    status: "악기 제작 중",
    scheduleId: "morning_work",
    destination: "workshop",
    mode: "auto"
  };

  // 창 크기에 맞춰 지도를 비율 유지한 채 축소/확대한다.
  function fitStage() {
    var scale = Math.min(
      window.innerWidth / STAGE_W,
      window.innerHeight / STAGE_H
    );

    scale = Math.min(scale, 1.15);
    stage.style.transform = "scale(" + scale + ")";
  }

  window.addEventListener("resize", fitStage);
  fitStage();

  // 야자수 장식은 renderWorld()가 village-world.js의 trees 데이터로 생성한다.

  /*
    기존 건물·광장 클릭 기능.
    NPC 전용 정보는 숨기고, 장소 설명만 표시한다.
  */
  var clickable = document.querySelectorAll(".building, .plaza");

  clickable.forEach(function (el) {
    var label = document.createElement("span");

    label.className = "label";
    label.textContent = el.dataset.name || "";
    el.appendChild(label);

    el.addEventListener("click", function () {
      showPlaceInfo(el.dataset.name, el.dataset.desc, el.id);
    });
  });

  function showPlaceInfo(name, desc, objectId) {
    infoTitle.textContent = name || "";
    infoDesc.textContent = desc || "";

    // P2-2: 클릭한 객체가 기록관 연결(archiveId)이거나 마을 전용(villageOnly)이면 배지 표시
    if (objectId) paintObjectBadge(objectId); else clearObjectBadge();

    // P2-3: 관찰 메모 수신함 UI 표시 (Canon 자동 변경 없음)
    currentSelectedObjectId = objectId || null;
    if (outboxPanel) outboxPanel.classList.remove("hidden");
    if (outboxStatus) outboxStatus.textContent = "";

    npcDetails.classList.add("hidden");
    npcActions.classList.add("hidden");

    infoPanel.classList.remove("hidden");
  }

  function showNpcInfo(npcButton) {
    // NPC별 현재 상태: ruwata는 전역 상태, 나머지는 데이터셋에서 읽고
    // 자동 행동이 켜져 있으면 일정에 따라 상태가 갱신된다.
    var status;
    if (npcButton.dataset.npcId === "ruwata") {
      status = ruwataState.status;
    } else {
      status = npcButton.dataset.status || "";
      // 자동 행동이 켜져 있고 해당 NPC에 일정이 있으면 일정 상태를 우선 표시 (연출 제어 중은 제외)
      if (isAutoBehaviorOn && npcSchedules[npcButton.dataset.npcId] && !choreographyControlled[npcButton.dataset.npcId]) {
        var current = getCurrentSchedule(npcButton.dataset.npcId);
        if (current && current.status) {
          status = current.status;
        }
      }
    }

    infoTitle.textContent = npcButton.dataset.name || "";
    infoDesc.textContent = getNpcInfoDescription(npcButton, status);

    npcMeaning.textContent = npcButton.dataset.nameMeaning || "";
    npcJob.textContent = npcButton.dataset.job || "";
    npcPersonality.textContent = npcButton.dataset.personality || "";
    npcKnowledge.textContent = npcButton.dataset.knowledge || "";
    npcMemory.textContent = npcButton.dataset.memory || "";

    if (npcCurrentStatus) {
      npcCurrentStatus.textContent = status;
    }

    // 왼쪽 위 HUD 상태 영역을 클릭한 NPC 이름으로 갱신한다.
    if (ruwataStatusEl) {
      ruwataStatusEl.textContent = status;
    }
    if (npcStatusLabel) {
      npcStatusLabel.textContent = (npcButton.dataset.name || "Ruwata") + " 상태";
    }

    npcDetails.classList.remove("hidden");
    // 이동 버튼은 기존 Ruwata 수동 이동 기능에만 해당한다.
    if (npcButton.dataset.npcId === "ruwata") {
      npcActions.classList.remove("hidden");
    } else {
      npcActions.classList.add("hidden");
    }
    // P2-2: NPC도 마을 객체이므로 기록관 연결/마을 전용 배지를 함께 표시한다.
    paintObjectBadge(npcButton.dataset.npcId);
    currentSelectedObjectId = npcButton.dataset.npcId || null;
    if (outboxPanel) outboxPanel.classList.remove("hidden");
    if (outboxStatus) outboxStatus.textContent = "";
    infoPanel.classList.remove("hidden");
  }

  function getNpcInfoDescription(npcButton, status) {
    var job = npcButton.dataset.job || "";
    if (npcButton.dataset.npcId !== "ruwata") {
      return job + " · 현재 상태: " + (status || "");
    }

    var modeText = choreographyControlled[npcButton.dataset.npcId]
      ? "성인 의례 연출 참여 중 (배역 Proposal)"
      : (isAutoBehaviorOn ? "자동 일과 진행 중" : "수동 이동 모드");
    return job + " · " + modeText + " · 현재 상태: " + (status || "");
  }

  npcButtons.forEach(function (npcButton) {
    npcButton.addEventListener("click", function () {
      showNpcInfo(npcButton);
    });
  });

  /*
    지정한 NPC를 지정한 장소로 이동시킨다.
    source는 "auto" 또는 "manual"이다.
    루와타의 기존 동작(setRuwataStatus HUD 연동, ruwataState 기록)은 그대로 유지하며,
    신규 주민(kalor·yarima·niluna·talu)은 dataset.status만 갱신한다.
  */
  /*
    P3-2 Tier 3: 목적지 좌표에 도착 슬롯(여러 주민이 같은 곳에 겹치지 않게
    결정론적으로 분리하는 좌표)을 적용해 최종 목적지를 계산한다.
  */
  function resolveSeatPoint(npcId, destinationName) {
    var destination = destinations[destinationName];
    if (!destination) return null;

    if (!worldLoop || typeof worldLoop.assignArrivalSlots !== "function") {
      return { x: destination.x, y: destination.y, label: destination.label };
    }

    var assignments = [{ npcId: npcId, destinationId: destinationName }];
    Object.keys(npcSeats).forEach(function (id) {
      if (id !== npcId && npcSeats[id] === destinationName) {
        assignments.push({ npcId: id, destinationId: destinationName });
      }
    });

    var slots = worldLoop.assignArrivalSlots(assignments, WORLD) || {};
    var slot = slots[npcId];
    if (slot && slot.ok) {
      return { x: slot.x, y: slot.y, label: slot.label || destination.label };
    }
    return { x: destination.x, y: destination.y, label: destination.label };
  }

  function cancelNpcPath(npcId) {
    if (npcMoveTimers[npcId]) {
      window.clearTimeout(npcMoveTimers[npcId]);
      npcMoveTimers[npcId] = null;
    }
    delete npcPathStates[npcId];
    var el = document.getElementById(npcId);
    if (el) {
      el.classList.remove("is-moving");
      el.style.transitionDuration = "";
    }
  }

  function finishNpcMove(npcId, npcEl, options) {
    npcEl.classList.remove("is-moving");
    npcEl.style.transitionDuration = "";

    if (npcId === "ruwata") {
      if (options.source === "auto") {
        var ruwataSchedule = getCurrentSchedule("ruwata");
        if (ruwataSchedule) setRuwataStatus(ruwataSchedule.status);
      } else {
        setRuwataStatus(options.label + "에 도착함");
      }
      return;
    }

    var npcSchedule = getCurrentSchedule(npcId);
    npcEl.dataset.status =
      (options.source === "auto" && npcSchedule)
        ? npcSchedule.status
        : (options.label + "에 도착함");

    // 이 주민의 정보 패널이 열려 있으면 상태를 즉시 갱신한다.
    if (!infoPanel.classList.contains("hidden") &&
        !npcDetails.classList.contains("hidden") &&
        infoTitle.textContent === (npcEl.dataset.name || "")) {
      infoDesc.textContent = getNpcInfoDescription(npcEl, npcEl.dataset.status);
      ruwataStatusEl.textContent = npcEl.dataset.status;
      npcStatusLabel.textContent = npcEl.dataset.name + " 상태";
    }
  }

  function stepNpcPath(npcId) {
    var state = npcPathStates[npcId];
    if (!state) return;

    var segment = state.segments[state.index];
    if (!segment) {
      delete npcPathStates[npcId];
      finishNpcMove(npcId, state.npcEl, state.options);
      return;
    }

    // Per-segment duration so long routes do not spend 1.8s on tiny steps.
    // The CSS transition list is: left, top, filter.
    var ms = Math.max(120, Math.round(state.totalMs * (segment.len / state.total)));
    state.npcEl.style.transitionDuration = ms + "ms, " + ms + "ms, 150ms";
    state.npcEl.style.left = segment.to.x + "px";
    state.npcEl.style.top = segment.to.y + "px";

    npcMoveTimers[npcId] = window.setTimeout(function () {
      npcMoveTimers[npcId] = null;
      var current = npcPathStates[npcId];
      if (current !== state) return;
      current.index += 1;
      if (current.index >= current.segments.length) {
        delete npcPathStates[npcId];
        finishNpcMove(npcId, current.npcEl, current.options);
      } else {
        stepNpcPath(npcId);
      }
    }, ms);
  }

  function walkNpcPath(npcId, npcEl, path, options) {
    cancelNpcPath(npcId);

    var points = (path || []).map(function (p) {
      return { x: Number(p && p.x), y: Number(p && p.y) };
    }).filter(function (p) {
      return isFinite(p.x) && isFinite(p.y);
    });
    if (!points.length) return false;

    var segments = [];
    var total = 0;
    for (var i = 1; i < points.length; i += 1) {
      var len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      if (len < 0.5) continue;
      segments.push({ from: points[i - 1], to: points[i], len: len });
      total += len;
    }

    if (!segments.length) {
      var goal = points[points.length - 1];
      npcEl.style.left = goal.x + "px";
      npcEl.style.top = goal.y + "px";
      finishNpcMove(npcId, npcEl, options);
      return true;
    }

    npcEl.classList.add("is-moving");
    npcPathStates[npcId] = {
      segments: segments,
      index: 0,
      total: total,
      totalMs: Math.max(600, Math.min(1800, total * 3.2)),
      options: options,
      npcEl: npcEl
    };
    stepNpcPath(npcId);
    return true;
  }

  function moveNpcToDestination(npcId, destinationName, point, source, statusText) {
    if (source === "auto" && choreographyControlled[npcId]) {
      return false;
    }

    var npcEl = document.getElementById(npcId);
    var destination = destinations[destinationName];

    if (!npcEl || !destination || !point) {
      return false;
    }

    var start = {
      x: parseFloat(npcEl.style.left),
      y: parseFloat(npcEl.style.top)
    };
    if (!isFinite(start.x) || !isFinite(start.y)) {
      var npcData = null;
      (WORLD.npcs || []).forEach(function (n) {
        if (n.id === npcId) npcData = n;
      });
      start = {
        x: Number(npcData && npcData.x) || 0,
        y: Number(npcData && npcData.y) || 0
      };
    }

    var goal = { x: Number(point.x) || 0, y: Number(point.y) || 0 };

    // P3-2 Tier 3: deterministic waypoint route; falls back to a direct move.
    var path = worldLoop && typeof worldLoop.routePath === "function"
      ? worldLoop.routePath(start, goal, WORLD)
      : [goal];

    if (npcId === "ruwata") {
      setRuwataStatus(statusText || (destination.label + "으로 이동 중"));
      ruwataState.destination = destinationName;
      ruwataState.mode = source || "manual";
    } else {
      npcEl.dataset.status = statusText || (destination.label + "으로 이동 중");

      if (!infoPanel.classList.contains("hidden") &&
          !npcDetails.classList.contains("hidden") &&
          infoTitle.textContent === (npcEl.dataset.name || "")) {
        ruwataStatusEl.textContent = npcEl.dataset.status;
        npcStatusLabel.textContent = npcEl.dataset.name + " 상태";
      }
    }

    npcSeats[npcId] = destinationName;
    return walkNpcPath(npcId, npcEl, path, {
      npcId: npcId,
      destinationName: destinationName,
      label: destination.label,
      source: source || "manual"
    });
  }

  function moveNpc(npcId, destinationName, source, statusText) {
    var point = resolveSeatPoint(npcId, destinationName);
    if (!point) return;
    moveNpcToDestination(npcId, destinationName, point, source, statusText);
  }

  /*
    지정한 장소로 Ruwata를 이동시킨다.
    기존 수동 이동·자동 일과 코드는 이 전용 함수를 그대로 쓴다.
  */
  function moveRuwata(destinationName, source, statusText) {
    moveNpc("ruwata", destinationName, source, statusText);
  }

  function setRuwataStatus(statusText) {
    ruwataState.status = statusText;

    if (ruwataStatusEl) {
      ruwataStatusEl.textContent = statusText;
    }

    if (npcCurrentStatus) {
      npcCurrentStatus.textContent = statusText;
    }

    // Ruwata 정보 패널이 열려 있다면 설명도 현재 상태에 맞게 갱신한다.
    if (ruwata && !infoPanel.classList.contains("hidden") && !npcDetails.classList.contains("hidden")) {
      if (infoTitle.textContent === (ruwata.dataset.name || "Ruwata")) {
        infoDesc.textContent = getNpcInfoDescription(ruwata, statusText);
      }
    }
  }

  /*
    수동 이동 버튼.
    기존 수동 이동 기능은 보존한다.
    단, 사용자가 버튼을 누르면 자동 행동을 끄고 수동 모드로 전환한다.
  */
  npcActions.addEventListener("click", function (event) {
    var button = event.target.closest("button[data-destination]");

    if (!button) {
      return;
    }

    setAutoBehavior(false);
    moveRuwata(button.dataset.destination, "manual");
  });

  infoClose.addEventListener("click", function () {
    infoPanel.classList.add("hidden");
    clearObjectBadge();
    if (outboxPanel) outboxPanel.classList.add("hidden");
    if (outboxMemo) outboxMemo.value = "";
    currentSelectedObjectId = null;
  });

  /*
    =========================
    마을 시간 시스템
    =========================
  */

  function startClock() {
    computeGlobalTime();
    syncLegacyTime();
    updateTimeDisplay();
    // 자동 행동이 꺼져 있으면 접속 직후 일정에 따라 이동시키지 않는다.
    if (isAutoBehaviorOn) {
      applyScheduleIfNeeded();
    }

    timeInterval = window.setInterval(function () {
      computeGlobalTime();
      syncLegacyTime();
      updateTimeDisplay();

      if (isAutoBehaviorOn) {
        applyScheduleIfNeeded();
      }
    }, 1000);
  }

  function updateTimeDisplay() {
    syncLegacyTime();
    var hours = Math.floor(gameMinutes / 60);
    var minutes = gameMinutes % 60;

    var timeText = pad2(hours) + ":" + pad2(minutes);
    var schedule = getCurrentSchedule();

    if (villageTimeEl) {
      villageTimeEl.textContent = timeText;
    }

    if (villagePeriodEl && schedule) {
      villagePeriodEl.textContent = schedule.period;
    }

    // P3-1: day/season/weather HUD (system labels; lore naming deferred to Phase 5)
    if (timeSystem) {
      var label = timeSystem.getLabel(timeState);
      if (villageDayEl) villageDayEl.textContent = label.day;
      if (villageSeasonEl) villageSeasonEl.textContent = label.season;
      if (villageWeatherEl) villageWeatherEl.textContent = label.weather;
      // Use daypart when no schedule label is available
      if (villagePeriodEl && !schedule) {
        villagePeriodEl.textContent = label.daypart;
      }
    } else {
      if (villageDayEl) villageDayEl.textContent = "Day " + ((timeState.dayIndex || 0) + 1);
    }
    updateResourcesHud();
  }

  function pad2(number) {
    return String(number).padStart(2, "0");
  }

  function getCurrentSchedule(npcId) {
    var list = (npcSchedules || {})[npcId || "ruwata"];

    if (!list || !list.length) {
      return null;
    }

    for (var i = 0; i < list.length; i += 1) {
      var item = list[i];

      if (gameMinutes >= item.start && gameMinutes < item.end) {
        return item;
      }
    }

    return list[0];
  }

  /*
    P3-2 Tier 3: 현재 시각의 모든 일과 목적지를 한 번에 계산해
    같은 목적지에 여러 주민이 몰릴 때 도착 슬롯을 결정론적으로 분리한다.
  */
  function refreshScheduledTargets() {
    var assignments = [];

    Object.keys(npcSchedules || {}).forEach(function (npcId) {
      var schedule = getCurrentSchedule(npcId);
      if (!schedule || !destinations[schedule.destination]) return;
      assignments.push({ npcId: npcId, destinationId: schedule.destination });
    });

    var slots = worldLoop && typeof worldLoop.assignArrivalSlots === "function"
      ? (worldLoop.assignArrivalSlots(assignments, WORLD) || {})
      : null;

    assignments.forEach(function (assignment) {
      var slot = slots && slots[assignment.npcId];
      var destination = destinations[assignment.destinationId];
      scheduledTargets[assignment.npcId] = slot && slot.ok
        ? { x: slot.x, y: slot.y, label: slot.label || destination.label }
        : (destination ? { x: destination.x, y: destination.y, label: destination.label } : null);
      npcSeats[assignment.npcId] = assignment.destinationId;
    });
  }

  function applyScheduleIfNeeded() {
    /*
      자동 행동이 켜져 있으면 schedules에 일정이 있는 모든 주민
      (루와타 + 신규 주민 kalor·yarima·niluna·talu)을 시간대에 맞춰 이동시킨다.
      루와타의 HUD·패널 동작은 기존과 동일하게 유지되고,
      신규 주민은 dataset.status만 갱신된다.
    */
    refreshScheduledTargets();

    Object.keys(npcSchedules || {}).forEach(function (npcId) {
      if (choreographyControlled[npcId]) {
        return;
      }
      var schedule = getCurrentSchedule(npcId);

      if (!schedule) {
        return;
      }

      // 같은 일정이 계속 반복 적용되지 않도록 한다.
      if (lastAppliedScheduleIds[npcId] === schedule.id) {
        return;
      }

      // P3-2 Tier 2: destinations missing from WORLD.places are skipped, not guessed.
      if (!destinations[schedule.destination]) {
        console.warn("[village-loop] unknown destination for " + npcId + ": " + schedule.destination);
        return;
      }

      lastAppliedScheduleIds[npcId] = schedule.id;

      if (npcId === "ruwata") {
        ruwataState.scheduleId = schedule.id;
        ruwataState.destination = schedule.destination;
        ruwataState.mode = "auto";
      }

      var target = scheduledTargets[npcId] || resolveSeatPoint(npcId, schedule.destination);
      if (!target) return;

      moveNpcToDestination(npcId, schedule.destination, target, "auto", schedule.status);

      // 루와타 패널이 열려 있을 때 상태 설명을 최신화한다 (기존 동작 유지).
      if (npcId === "ruwata" &&
          !infoPanel.classList.contains("hidden") &&
          !npcDetails.classList.contains("hidden")) {
        infoDesc.textContent = schedule.description;
      }
    });
  }

  function setAutoBehavior(isOn) {
    isAutoBehaviorOn = isOn;

    if (behaviorToggle) {
      behaviorToggle.textContent = isAutoBehaviorOn
        ? "자동 행동: 켜짐"
        : "자동 행동: 꺼짐";
    }

    if (isAutoBehaviorOn) {
      /*
        수동 모드에서 자동 모드로 돌아올 때,
        현재 시간대의 일정을 즉시 다시 적용할 수 있도록 초기화한다.
      */
      lastAppliedScheduleIds = {};
      applyScheduleIfNeeded();
    }
  }

  if (timeToggle) {
    // Initialize label from restored state
    timeToggle.textContent = timeState.paused ? "시간 재개" : "시간 일시정지";

    timeToggle.addEventListener("click", function () {
      timeState.paused = !timeState.paused;
      if (timeSystem) timeState = timeSystem.setPaused(timeState, timeState.paused);
      syncLegacyTime();

      timeToggle.textContent = timeState.paused
        ? "시간 재개"
        : "시간 일시정지";

      /*
        시간 재개와 동시에 일과 이동이 시작되도록 한다.
        시간 진행 → 일정 판정(getCurrentSchedule) → 목적지 설정(places) →
        이동 실행(moveNpc) 연결이 사용자가 별도 토글을 누르지 않아도 이어진다.
        이미 자동 행동이 켜져 있으면 일시정지 동안 시간이 흐르지 않았으므로
        다시 적용하지 않는다.
      */
      if (!isTimePaused && !isAutoBehaviorOn) {
        setAutoBehavior(true);
      }
    });
  }

  if (behaviorToggle) {
    behaviorToggle.addEventListener("click", function () {
      setAutoBehavior(!isAutoBehaviorOn);
    });
  }

  // 초기 상태 반영
  setRuwataStatus("악기 제작 중");
  updateTimeDisplay();

  function startUnbiasedWorldClock() {
    computeGlobalTime();
    syncLegacyTime();
    updateTimeSyncHud();
    updateTimeDisplay();
    startClock();
  }

  // keep new-day debug button behavior
  if (timeNextDayBtn) {
    timeNextDayBtn.addEventListener("click", function () {
      DEBUG_OFFSET_MIN += 1440;
      try { localStorage.setItem("nyekora-village:debug-offset:min", String(DEBUG_OFFSET_MIN)); } catch (e) {}
      computeGlobalTime();
      syncLegacyTime();
      updateTimeDisplay();
    });
  }

  // P3-2 API 절약모드 토글 (L0 상시 / L1 수동 / L2 일일 한도 자동)
  function updateSaveModeToggle(state) {
    if (!saveModeToggle || !saveMode) return;
    var info = state || saveMode.status();
    var label = "절약모드: " + (info.active ? "켜짐" : "꺼짐");
    if (info.auto && !info.enabled) label = "절약모드: 자동 (일일 한도)";
    saveModeToggle.textContent = label;
    saveModeToggle.setAttribute("aria-pressed", info.active ? "true" : "false");
    saveModeToggle.title = "API 사용 " + info.dailyTokens + " / " + info.dailyLimit +
      " 토큰 (오늘 " + info.dailyCalls + "회) · 응답 캐시·3초 쿨다운 상시 적용" +
      (info.active ? " · 규칙 기반 응답 + 회의 2명 축소" : "");
  }

  if (saveModeToggle && saveMode) {
    saveModeToggle.addEventListener("click", function () {
      saveMode.toggle();
      updateSaveModeToggle();
    });
    saveMode.onChange(updateSaveModeToggle);
    updateSaveModeToggle();
  }

  startUnbiasedWorldClock();

  /*
    대화 시스템(아래 별도 IIFE)에서 현재 마을 상태를 읽을 수 있도록
    읽기 전용 스냅샷을 노출한다.
  */
  window.ruwataVillageState = {
    getSnapshot: function () {
      var schedule = getCurrentSchedule();
      var hours = Math.floor(gameMinutes / 60);
      var minutes = gameMinutes % 60;

      return {
        time: pad2(hours) + ":" + pad2(minutes),
        period: schedule ? schedule.period : "",
        status: ruwataState.status,
        activity: schedule ? schedule.description : "",
        resources: getCurrentResources(),
        day: timeState.dayIndex + 1,
        absoluteMinute: getWorldAbsoluteMinute()
      };
    }
  };

  /*
    P2-4 연출 브리지 (village/rite-slice.js에서 사용).
    - WORLD.places에 없는 임의 좌표(Harat 앞 등)로 NPC를 부드럽게 이동시키되,
      1800ms 뒤 도착 상태 문구를 일정 상태로 덮어쓰지 않는다.
    - 제어 해제 시 자동 행동이 켜져 있으면 즉시 현재 시각 일과로 복귀한다.
    - Canon 데이터나 WORLD.npcs 배열은 변경하지 않고 DOM 위치·dataset.status만 다룬다.
  */
  function setNpcStatusForChoreography(npcId, npcEl, statusText) {
    if (npcId === "ruwata") {
      if (statusText) setRuwataStatus(statusText);
      ruwataState.destination = "choreography";
      ruwataState.mode = "rite";
      return;
    }
    if (statusText) npcEl.dataset.status = statusText;
    if (!infoPanel.classList.contains("hidden") &&
        !npcDetails.classList.contains("hidden") &&
        infoTitle.textContent === (npcEl.dataset.name || "")) {
      if (npcCurrentStatus) npcCurrentStatus.textContent = npcEl.dataset.status || "";
      if (ruwataStatusEl) ruwataStatusEl.textContent = npcEl.dataset.status || "";
      if (npcStatusLabel) npcStatusLabel.textContent = (npcEl.dataset.name || "NPC") + " 상태";
      infoDesc.textContent = getNpcInfoDescription(npcEl, npcEl.dataset.status || "");
    }
  }

  function moveNpcToPoint(npcId, x, y, statusText) {
    var npcEl = document.getElementById(npcId);
    x = Number(x);
    y = Number(y);
    if (!npcEl || !isFinite(x) || !isFinite(y)) return false;

    var curX = parseFloat(npcEl.style.left);
    var curY = parseFloat(npcEl.style.top);
    var moved = !isFinite(curX) || !isFinite(curY) || Math.abs(curX - x) > 0.5 || Math.abs(curY - y) > 0.5;

    // P3-2 Tier 3: 연출 이동은 진행 중인 경로 이동을 취소하고 제어권을 가져온다.
    cancelNpcPath(npcId);
    delete npcSeats[npcId];

    npcEl.style.left = x + "px";
    npcEl.style.top = y + "px";

    if (moved) {
      npcEl.classList.add("is-moving");
      npcMoveTimers[npcId] = window.setTimeout(function () {
        npcEl.classList.remove("is-moving");
        npcMoveTimers[npcId] = null;
      }, 1800);
    } else {
      npcEl.classList.remove("is-moving");
    }

    setNpcStatusForChoreography(npcId, npcEl, statusText || "");
    return true;
  }

  function captureNpcOrigins(npcIds) {
    var out = {};
    (npcIds || []).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var x = parseFloat(el.style.left);
      var y = parseFloat(el.style.top);
      if (!isFinite(x) || !isFinite(y)) {
        for (var i = 0; i < (WORLD.npcs || []).length; i++) {
          if (WORLD.npcs[i].id === id) {
            x = WORLD.npcs[i].x;
            y = WORLD.npcs[i].y;
            break;
          }
        }
      }
      out[id] = {
        x: isFinite(x) ? x : 0,
        y: isFinite(y) ? y : 0,
        status: id === "ruwata" ? ruwataState.status : (el.dataset.status || "")
      };
    });
    return out;
  }

  function restoreNpcOrigins(origins) {
    if (!origins || typeof origins !== "object") return;
    Object.keys(origins).forEach(function (id) {
      var p = origins[id];
      if (p && isFinite(p.x) && isFinite(p.y)) {
        moveNpcToPoint(id, p.x, p.y, p.status || "");
      }
    });
  }

  function setChoreographyControl(npcIds, controlled) {
    var ids = Array.isArray(npcIds) ? npcIds : [];
    var released = false;
    ids.forEach(function (id) {
      if (controlled) {
        choreographyControlled[id] = true;
        cancelNpcPath(id);
        delete npcSeats[id];
      } else {
        if (choreographyControlled[id]) released = true;
        delete choreographyControlled[id];
        delete lastAppliedScheduleIds[id];
        delete npcSeats[id];
      }
    });
    if (!controlled && released && isAutoBehaviorOn) {
      applyScheduleIfNeeded();
    }
  }

  window.NyekoraVillageChoreography = {
    moveNpcToPoint: moveNpcToPoint,
    captureNpcOrigins: captureNpcOrigins,
    restoreNpcOrigins: restoreNpcOrigins,
    setChoreographyControl: setChoreographyControl,
    isChoreographyControlled: function (npcId) { return !!choreographyControlled[npcId]; },
    getGameMinutes: function () { return timeState.minuteOfDay; },
    isTimePaused: function () { return !!timeState.paused; },
    isAutoBehaviorOn: function () { return isAutoBehaviorOn; },
    // P3-1 additions (read-only / safe controls)
    getTimeState: function () { return JSON.parse(JSON.stringify(timeState)); },
    getTimeLabel: function () { return timeSystem ? timeSystem.getLabel(timeState) : null; },
    getTimeSyncStatus: function () { return "unbiased-world"; },
    getResources: function () { return JSON.parse(JSON.stringify(getCurrentResources())); },
    getDestinations: function () { return JSON.parse(JSON.stringify(destinations)); },
    getSeats: function () { return JSON.parse(JSON.stringify(npcSeats)); },
    getNpcPaths: function () {
      var out = {};
      Object.keys(npcPathStates).forEach(function (id) {
        var st = npcPathStates[id];
        out[id] = { index: st.index, segments: st.segments.length, total: st.total, totalMs: st.totalMs };
      });
      return out;
    },
    getRoutePreview: function (from, to) {
      return worldLoop && typeof worldLoop.routePath === "function"
        ? worldLoop.routePath(from, to, WORLD)
        : [];
    },
    advanceDays: function (n) {
      DEBUG_OFFSET_MIN += Math.max(0, Math.floor(Number(n) || 1)) * 1440;
      try { localStorage.setItem("nyekora-village:debug-offset:min", String(DEBUG_OFFSET_MIN)); } catch (e) {}
      computeGlobalTime();
      syncLegacyTime();
      updateTimeDisplay();
      return JSON.parse(JSON.stringify(timeState));
    }
  };
})();

/* =========================================================
   마을 NPC 대화 시스템

   - Ruwata, Meira, Tarun, Raweran과 각각 대화할 수 있다.
   - NPC의 역할/성격/지식은 meeting-npcs.js의 기존 임시 인물 정보를 그대로 쓴다.
   - 대화는 NPC별 localStorage 키에 저장한다.
   - Ruwata만 기존 클라우드 동기화/장기 기억 기능을 사용한다.
   - CHAT_API_URL이 비어 있으면 테스트 응답으로 동작한다.
   ========================================================= */
(function () {
  "use strict";

  var CHAT_API_URL = "https://yzytuvsjsbmyxsybixru.supabase.co/functions/v1/chat";
  var STORAGE_PREFIX = "nyekora-village:chat:v1:";
  var DEFAULT_NPC_ID = "ruwata";

  var chatStore = window.NyekoraChatStore || null;
  var loreLookup = window.NyekoraLore || null;
  var chatSync = window.NyekoraChatSync || null;
  var saveMode = window.NyekoraSaveMode || null;

  var chat = document.getElementById("ruwata-chat");
  var chatClose = document.getElementById("ruwata-chat-close");
  var chatMessages = document.getElementById("ruwata-chat-messages");
  var chatForm = document.getElementById("ruwata-chat-form");
  var chatInput = document.getElementById("ruwata-chat-input");
  var chatTitle = document.getElementById("ruwata-chat-title");
  var chatJob = document.getElementById("ruwata-chat-job");
  var chatNote = document.getElementById("ruwata-chat-note") ||
    document.querySelector(".ruwata-chat-note");
  var chatInputLabel = document.querySelector('label[for="ruwata-chat-input"]');
  var speechBubble = document.getElementById("ruwata-speech-bubble");
  var npcMemoryEl = document.getElementById("npc-memory");

  var CHAT_NOTE_DEFAULT = "대화는 이 브라우저에 저장됩니다. AI(Ollama Cloud)가 생성한 응답은 사실과 다를 수 있습니다.";

  if (!chat || !chatClose || !chatMessages || !chatForm || !chatInput) {
    console.warn("NPC 대화 UI 요소를 찾을 수 없습니다.");
    return;
  }

  var isSending = false;
  var isSummarizing = false;

  var GREETINGS = {
    ruwata: "안녕하세요. 저는 Ruwata입니다. 오늘도 악기를 다듬고 있어요.",
    meira: "안녕하세요. 저는 Meira입니다. 오늘은 직물을 짜고 있어요.",
    tarun: "안녕! 나는 Tarun이야. 강가에서 지내며 마을을 살피고 있어.",
    raweran: "반갑네. 나는 Raweran일세. 마을의 옛이야기를 기억하고 있지."
  };

  function safeText(value) {
    return value == null ? "" : String(value);
  }

  function normalizeProfile(raw) {
    var source = raw || {};
    var id = safeText(source.id || source.name).toLowerCase();
    return {
      id: id,
      name: safeText(source.name || source.koName || id),
      koName: safeText(source.koName || source.name || id),
      displayName: safeText(source.displayName || source.name || id),
      job: safeText(source.job),
      personality: safeText(source.personality),
      knowledge: Array.isArray(source.knowledge) ? source.knowledge.map(safeText).filter(Boolean) : [],
      nameMeaning: safeText(source.nameMeaning),
      lens: safeText(source.lens),
      values: Array.isArray(source.values) ? source.values.map(safeText).filter(Boolean) : []
    };
  }

  function fallbackProfiles() {
    return [
      {
        id: "ruwata",
        name: "Ruwata",
        koName: "루와타",
        displayName: "Ruwata (루와타)",
        job: "전통 악기 제작자",
        personality: "신중하고 호기심이 많음",
        knowledge: ["수랄라(Surala)", "수타리(Sutari)", "목재와 소리", "악기 제작"],
        nameMeaning: "ruwa(물) + wata(나무)",
        lens: "재료와 소리",
        values: ["검증", "장인성", "오래 쓰는 물건"]
      },
      {
        id: "meira",
        name: "Meira",
        koName: "메이라",
        displayName: "Meira (메이라)",
        job: "직물 장인",
        personality: "꼼꼼하고 실용적이며, 자기 의견을 분명히 말함",
        knowledge: ["직물 제작", "염색", "문양", "의복 문화"],
        nameMeaning: "임시 어원 메모만 있음 (공식 확정 아님)",
        lens: "실과 옷감",
        values: ["쓰임", "아름다움", "장인의 손"]
      },
      {
        id: "tarun",
        name: "Tarun",
        koName: "타룬",
        displayName: "Tarun (타룬)",
        job: "강가 주민",
        personality: "활발하고 직설적이며, 새로운 변화를 먼저 해 보려 함",
        knowledge: ["강과 물가 생활", "계절 물때", "젊은 세대의 생활"],
        nameMeaning: "tara(강) + -un (창작 어원 설정)",
        lens: "강과 현장 경험",
        values: ["현장 경험", "빠른 시도", "세대의 변화"]
      },
      {
        id: "raweran",
        name: "Raweran",
        koName: "라웨란",
        displayName: "Raweran (라웨란)",
        job: "마을 장로",
        personality: "신중하고 이야기를 좋아하며, 필요하면 변화도 검토함",
        knowledge: ["옛 관습", "전통", "역사", "구전 지식"],
        nameMeaning: "임시 어원 메모만 있음 (공식 확정 아님)",
        lens: "구전과 관습",
        values: ["기억", "설명 가능함", "세대 간 합의"]
      }
    ];
  }

  function loadProfiles() {
    var api = window.NyekoraMeetingNpcs;
    if (api && typeof api.list === "function") {
      try {
        var listed = api.list();
        if (Array.isArray(listed) && listed.length) {
          return listed.map(normalizeProfile).filter(function (profile) {
            return !!profile.id;
          });
        }
      } catch (error) {
        console.warn("NPC 인물 정보를 읽지 못해 기본값을 사용합니다.", error);
      }
    }
    return fallbackProfiles().map(normalizeProfile);
  }

  var profiles = loadProfiles();
  var profileMap = {};
  profiles.forEach(function (profile) {
    profileMap[profile.id] = profile;
  });

  if (!profileMap[DEFAULT_NPC_ID] && profiles.length) {
    profileMap[DEFAULT_NPC_ID] = profiles[0];
  }

  var activeNpcId = DEFAULT_NPC_ID;
  var conversations = {};

  function profileFor(id) {
    return profileMap[id] || profileMap[DEFAULT_NPC_ID] || normalizeProfile({ id: id, name: id });
  }

  function activeProfile() {
    return profileFor(activeNpcId);
  }

  function storageKey(id) {
    return STORAGE_PREFIX + id;
  }

  function conversationFor(id) {
    if (!Array.isArray(conversations[id])) conversations[id] = [];
    return conversations[id];
  }

  function activeConversation() {
    return conversationFor(activeNpcId);
  }

  function npcButtonFor(id) {
    return document.getElementById(id);
  }

  // 저장된 대화를 NPC별로 복원한다.
  profiles.forEach(function (profile) {
    if (chatStore) {
      var restored = chatStore.load(storageKey(profile.id));
      conversations[profile.id] = restored.messages;
      if (!restored.ok && chatNote) {
        chatNote.textContent = "저장된 대화를 읽지 못했습니다. 원문은 브라우저의 :corrupt 백업에 보존했습니다.";
      }
    } else {
      conversations[profile.id] = [];
    }
  });

  // Ruwata 장기 기억 상태 (기존 기능 유지)
  var ruwataMemory = {
    summary: "",
    facts: [],
    lastSummarizedAt: "",
    summarizedCount: 0
  };

  function memoryLabel() {
    var facts = Array.isArray(ruwataMemory.facts) ? ruwataMemory.facts : [];
    if (ruwataMemory.summary) {
      return facts.length
        ? ruwataMemory.summary + " (" + facts.slice(0, 3).join(" · ") + ")"
        : ruwataMemory.summary;
    }
    if (facts.length) return facts.slice(0, 3).join(" · ");
    return "아직 저장된 기억 없음";
  }

  function updateMemoryDisplay() {
    var label = memoryLabel();
    var button = npcButtonFor(DEFAULT_NPC_ID);
    if (button) button.dataset.memory = label;
    if (npcMemoryEl && activeNpcId === DEFAULT_NPC_ID) npcMemoryEl.textContent = label;
  }

  function setChatHeader(profile) {
    if (chatTitle) chatTitle.textContent = profile.displayName || profile.name;
    if (chatJob) chatJob.textContent = profile.job || "";
    if (chatInput) chatInput.placeholder = (profile.name || "NPC") + "에게 말을 걸어 보세요";
    if (chatInputLabel) chatInputLabel.textContent = (profile.name || "NPC") + "에게 보낼 메시지";
  }

  function updateChatNote(state) {
    if (!chatNote) return;

    if (activeNpcId !== DEFAULT_NPC_ID) {
      chatNote.className = "ruwata-chat-note";
      chatNote.textContent = "이 대화는 이 브라우저에만 저장됩니다. AI(Ollama Cloud)가 생성한 응답은 사실과 다를 수 있습니다.";
      return;
    }

    var status = state && state.status ? state.status : "off";
    var base;

    if (status === "synced") base = "대화가 내 계정에 클라우드로 동기화됩니다.";
    else if (status === "readonly") base = "공식 대화를 실시간으로 불러옵니다. 방문자의 대화는 이 브라우저에만 저장됩니다.";
    else if (status === "syncing") base = "클라우드와 대화를 맞추는 중입니다.";
    else if (status === "dirty") base = "변경된 대화를 클라우드에 저장할 예정입니다.";
    else if (status === "error") base = "대화는 이 브라우저에 저장됩니다. 클라우드 동기화는 잠시 후 다시 시도합니다.";
    else if (status === "signedout") base = "대화는 이 브라우저에 저장됩니다. 기록관 위쪽 ☁에서 로그인하면 다른 기기와도 이어집니다.";
    else base = "대화는 이 브라우저에 저장됩니다.";

    if (chatSync && chatSync.label && status !== "synced") {
      var label = chatSync.label();
      if (label) base += " (" + label + ")";
    }
    chatNote.className = "ruwata-chat-note" +
      (status === "error" ? " sync-error" : (status === "synced" ? " sync-ok" : ""));
    chatNote.textContent = base + " AI(Ollama Cloud)가 생성한 응답은 사실과 다를 수 있습니다.";
  }

  function startChatSync() {
    updateMemoryDisplay();

    if (!chatSync || !chatSync.init) {
      updateChatNote({ status: "off" });
      return;
    }

    chatSync.init({
      npcId: DEFAULT_NPC_ID,
      storageKey: storageKey(DEFAULT_NPC_ID),
      getMessages: function () {
        return conversationFor(DEFAULT_NPC_ID).slice();
      },
      onMessages: function (messages) {
        conversations[DEFAULT_NPC_ID] = messages.slice();
        if (activeNpcId === DEFAULT_NPC_ID) renderConversation();
      },
      onMemory: function (memory) {
        ruwataMemory = memory;
        updateMemoryDisplay();
      },
      onStatus: updateChatNote
    });
  }

  function maybeSummarizeMemory() {
    if (!CHAT_API_URL || isSummarizing || !chatSync || !chatSync.setMemory) return;
    // L1/L2 절약모드에서는 요약 API 호출 자체를 건너뛴다.
    if (saveMode && saveMode.active()) return;

    var total = conversationFor(DEFAULT_NPC_ID).length;
    var already = ruwataMemory.summarizedCount || 0;
    if (total - already < (saveMode ? 18 : 12)) return;

    var recent = conversationFor(DEFAULT_NPC_ID).slice(-60).map(function (message) {
      var role = message.role === "assistant" || message.speaker === "npc" ? "assistant" : "user";
      return {
        role: role,
        content: String(message.text || message.content || "").slice(0, 1000)
      };
    }).filter(function (message) {
      return !!message.content;
    });

    if (recent.length < 6) return;

    isSummarizing = true;
    var controller = new AbortController();
    var timeoutId = window.setTimeout(function () { controller.abort(); }, 30000);

    fetch(CHAT_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "summarize",
        npc: { id: DEFAULT_NPC_ID },
        memory: { summary: ruwataMemory.summary || "", facts: ruwataMemory.facts || [] },
        messages: recent
      }),
      signal: controller.signal
    }).then(function (response) {
      window.clearTimeout(timeoutId);
      if (!response.ok) throw new Error("summarize failed (" + response.status + ")");
      return response.json();
    }).then(function (data) {
      var summary = data && typeof data.summary === "string" ? data.summary : "";
      var facts = data && Array.isArray(data.facts) ? data.facts : [];
      if (!summary && !facts.length) return;
      chatSync.setMemory({
        summary: summary,
        facts: facts,
        lastSummarizedAt: new Date().toISOString(),
        summarizedCount: total
      });
    }).catch(function (error) {
      window.clearTimeout(timeoutId);
      console.warn("장기 기억 요약을 건너뜁니다.", error);
    }).then(function () {
      isSummarizing = false;
    });
  }

  startChatSync();

  // 각 NPC 버튼을 누르면 해당 NPC와의 대화를 연다.
  document.querySelectorAll(".npc").forEach(function (button) {
    var id = button.dataset.npcId;
    if (!id || !profileMap[id]) return;
    button.addEventListener("click", function () {
      openChat(id);
    });
  });

  chatClose.addEventListener("click", closeChat);
  chatForm.addEventListener("submit", function (event) {
    event.preventDefault();
    sendMessage();
  });

  // 같은 브라우저의 다른 탭에서 대화가 바뀌면 현재 화면도 맞춘다.
  if (chatStore) {
    window.addEventListener("storage", function (event) {
      if (!event.key || event.key.indexOf(STORAGE_PREFIX) !== 0) return;
      var id = event.key.slice(STORAGE_PREFIX.length);
      if (!profileMap[id]) return;
      var reloaded = chatStore.load(event.key);
      conversations[id] = reloaded.messages;
      if (id === activeNpcId) renderConversation();
    });
  }

  function openChat(id) {
    activeNpcId = profileMap[id] ? id : DEFAULT_NPC_ID;
    var profile = activeProfile();

    setChatHeader(profile);
    updateChatNote(chatSync && chatSync.status ? chatSync.status() : { status: "off" });

    chat.classList.remove("hidden");
    document.querySelectorAll(".npc").forEach(function (button) {
      button.classList.remove("chat-open");
    });
    var button = npcButtonFor(activeNpcId);
    if (button) button.classList.add("chat-open");
    if (speechBubble) speechBubble.setAttribute("aria-hidden", "false");

    renderConversation();
    if (activeConversation().length === 0) {
      addGreetingMessage();
    }

    window.setTimeout(function () { chatInput.focus(); }, 0);
  }

  function closeChat() {
    chat.classList.add("hidden");
    document.querySelectorAll(".npc").forEach(function (button) {
      button.classList.remove("chat-open");
    });
    if (speechBubble) speechBubble.setAttribute("aria-hidden", "true");
  }

  function renderConversation() {
    chatMessages.innerHTML = "";
    activeConversation().forEach(function (message) {
      renderMessage(message);
    });
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function getVillageStateSnapshot(profile) {
    var snapshot = null;
    try {
      if (window.ruwataVillageState && window.ruwataVillageState.getSnapshot) {
        snapshot = window.ruwataVillageState.getSnapshot();
      }
    } catch (err) {
      console.warn("마을 상태를 읽지 못했습니다.", err);
    }

    var status = "";
    if (profile.id === DEFAULT_NPC_ID && snapshot) {
      status = snapshot.status || "";
    } else {
      var button = npcButtonFor(profile.id);
      status = button && button.dataset.status ? button.dataset.status : "";
    }

    var activity = profile.id === DEFAULT_NPC_ID && snapshot
      ? (snapshot.activity || "")
      : status;

    return {
      time: snapshot ? snapshot.time : "",
      period: snapshot ? snapshot.period : "",
      status: status,
      activity: activity
    };
  }

  // 질문과 관련된 기록관 항목만 고른다. (Rejected·reference-not-lore 제외)
  function selectLore(userText) {
    if (!loreLookup || !loreLookup.getRelevant) {
      return { items: [], payload: [], brief: "", refs: [] };
    }
    try {
      return loreLookup.getRelevant(userText, { limit: 6, briefLimit: 3, refLimit: 3 });
    } catch (error) {
      console.warn("기록관 자료를 찾지 못했습니다.", error);
      return { items: [], payload: [], brief: "", refs: [] };
    }
  }

  // "이어서", "계속", "마저" 같은 짧은 요청이 오면 직전 NPC 답변의 맥락을 덧붙여
  // 자연스럽게 이어지도록 한다. 직전 답변 전체가 아닌 마지막 120자만 인용해
  // 중복 전송을 막는다.
  function maybeRewriteContinuation(lastUserContent, history) {
    var text = lastUserContent.trim();
    if (!isContinuationRequest(text)) return text;

    var lastAssistant = "";
    for (var i = history.length - 1; i >= 0; i -= 1) {
      if (history[i].role === "assistant") {
        lastAssistant = history[i].content;
        break;
      }
    }
    if (!lastAssistant) return text;

    var snippet = lastAssistant.slice(-120).trim();
    if (text.length <= 20) {
      return "방금 말씀하신 \"" + snippet + "\" 부분을 이어서 설명해 주세요.";
    }
    return text + "\n\n(직전 답변 맥락: ...\"" + snippet + "\")";
  }

  function isContinuationRequest(text) {
    var normalized = text.toLowerCase().replace(/[\s\.\?\!]+/g, "");
    var patterns = [
      "이어서", "계속", "마저", "뒷이야기", "나머지", "더말해",
      "이어서말해", "계속해", "마저말해", "덧붙여", "덧붙혀"
    ];
    for (var i = 0; i < patterns.length; i += 1) {
      if (normalized.indexOf(patterns[i]) !== -1) return true;
    }
    return false;
  }

  function requestNpcReply(loreResult) {
    var profile = activeProfile();
    var stateSnapshot = getVillageStateSnapshot(profile);
    var history = activeConversation().slice(-16).map(function (message) {
      return {
        role: message.role === "assistant" || message.speaker === "npc" ? "assistant" : "user",
        content: String(message.text || message.content || "").slice(0, 1000)
      };
    });

    var question = "";
    for (var i = history.length - 1; i >= 0; i -= 1) {
      if (history[i].role === "user") {
        question = history[i].content;
        break;
      }
    }

    // L0: 같은 NPC + 같은 질문 + 같은 마을 날짜 + 같은 참고 기록이면 API 없이 재사용한다.
    var cacheKey = saveMode
      ? saveMode.buildCacheKey(profile.id, question, stateSnapshot.day,
          (loreResult && loreResult.refs || []).map(function (ref) { return ref.id; }))
      : "";
    if (cacheKey) {
      var cached = saveMode.cacheGet(cacheKey);
      if (cached) return Promise.resolve(cached);
    }

    // L1/L2: 규칙 기반 응답으로 전환(API 호출 0).
    if (saveMode && saveMode.active()) {
      return Promise.resolve(createTestResponse(question, loreResult));
    }

    if (history.length) {
      var last = history[history.length - 1];
      if (last.role === "user") {
        last.content = maybeRewriteContinuation(last.content, history);

        if (loreResult && loreResult.brief) {
          var room = 980 - last.content.length;
          var brief = loreResult.brief;
          if (room > 40) {
            if (brief.length > room) {
              brief = brief.slice(0, room - 24) + "\n[[/NYEKORA_LORE_BRIEF]]";
            }
            last.content = last.content + "\n\n" + brief;
          }
        }
      }
    }

    var body = {
      messages: saveMode ? saveMode.capHistory(history) : history,
      state: stateSnapshot,
      npc: {
        id: profile.id,
        name: profile.name,
        koName: profile.koName,
        displayName: profile.displayName,
        job: profile.job,
        personality: profile.personality,
        knowledge: profile.knowledge,
        nameMeaning: profile.nameMeaning,
        lens: profile.lens,
        values: profile.values
      }
    };
    if (loreResult && loreResult.payload && loreResult.payload.length) {
      body.lore = saveMode ? saveMode.capLore(loreResult.payload) : loreResult.payload;
    }
    if (profile.id === DEFAULT_NPC_ID &&
      (ruwataMemory.summary || (ruwataMemory.facts && ruwataMemory.facts.length))) {
      body.memory = {
        summary: ruwataMemory.summary || "",
        facts: (ruwataMemory.facts || []).slice(0, 8)
      };
      if (saveMode) body.memory = saveMode.capMemory(body.memory) || body.memory;
    }

    var estimatedTokens = saveMode ? saveMode.estimateTokens(body) : 0;
    var controller = new AbortController();
    var timeoutId = window.setTimeout(function () { controller.abort(); }, 30000);

    return fetch(CHAT_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal
    }).then(function (response) {
      window.clearTimeout(timeoutId);
      if (!response.ok) {
        return response.json().catch(function () {
          return { error: "채팅 서버 오류 (" + response.status + ")", type: "server_error" };
        }).then(function (errData) {
          var err = new Error(errData.error || "채팅 서버 오류 (" + response.status + ")");
          err.status = response.status;
          err.type = errData.type || "server_error";
          err.retryAfter = parseInt(response.headers.get("x-retry-after") || "0", 10) || 60;
          throw err;
        });
      }
      return response.json();
    }, function (networkErr) {
      window.clearTimeout(timeoutId);
      throw networkErr;
    }).then(function (data) {
      var reply = data && typeof data.reply === "string" ? data.reply.trim() : "";
      if (!reply) {
        throw new Error("빈 응답을 받았습니다.");
      }
      if (saveMode) {
        saveMode.recordUsage(estimatedTokens + saveMode.estimateTokens(reply));
        if (cacheKey) saveMode.cacheSet(cacheKey, reply, stateSnapshot.day);
      }
      return reply;
    });
  }

  function sendMessage() {
    if (isSending) return;

    var text = chatInput.value.trim();
    if (!text) return;

    isSending = true;
    addUserMessage(text);
    chatInput.value = "";
    setSpeechBubble("...");
    setChatDisabled(true);

    var loreResult = selectLore(text);

    // CHAT_API_URL이 비어 있으면 예전처럼 테스트 응답으로 동작한다.
    if (!CHAT_API_URL) {
      window.setTimeout(function () {
        var testResponse = createTestResponse(text, loreResult);
        addNpcMessage(testResponse, loreResult.refs);
        finishSending();
      }, 650);
      return;
    }

    requestNpcReply(loreResult).then(function (reply) {
      addNpcMessage(reply, loreResult.refs);
    }).catch(function (err) {
      console.error("NPC AI 응답 실패:", err);
      handleReplyError(err);
    }).finally(function () {
      finishSending();
    });
  }

  function handleReplyError(err) {
    var type = err && err.type ? err.type : "";
    var retryAfter = err && err.retryAfter ? err.retryAfter : 0;
    var status = err && err.status ? err.status : 0;

    if (type === "rate_limit" || type === "upstream_rate_limit" || status === 429) {
      var seconds = retryAfter > 0 ? retryAfter : 60;
      addErrorMessage("요청이 너무 많습니다. " + seconds + "초 뒤에 다시 말을 걸어 주세요.");
      setCooldown(seconds);
      return;
    }

    addErrorMessage("...죄송해요, 지금은 대답하기가 어렵네요. 잠시 뒤에 다시 말을 걸어 주세요.");
  }

  var cooldownTimer = null;

  function setCooldown(seconds) {
    if (cooldownTimer !== null) {
      window.clearTimeout(cooldownTimer);
    }
    setChatDisabled(true);
    var remain = seconds;
    chatForm.querySelector("button").textContent = remain + "초 뒤 전송";

    function tick() {
      remain -= 1;
      if (remain > 0) {
        chatForm.querySelector("button").textContent = remain + "초 뒤 전송";
        cooldownTimer = window.setTimeout(tick, 1000);
      } else {
        finishCooldown();
      }
    }
    cooldownTimer = window.setTimeout(tick, 1000);
  }

  function finishCooldown() {
    cooldownTimer = null;
    isSending = false;
    setSpeechBubble("...");
    setChatDisabled(false);
    chatForm.querySelector("button").textContent = "전송";
    chatInput.focus();
  }

  function finishSending() {
    if (cooldownTimer !== null) return;
    isSending = false;
    setSpeechBubble("...");
    // L0: 응답 직후짜리 연속 전송을 막아 토큰 낭비를 줄인다.
    setCooldown(saveMode ? saveMode.cooldownMs() / 1000 : 1);
  }

  function addErrorMessage(text) {
    var row = document.createElement("div");
    var content = document.createElement("div");
    var bubble = document.createElement("div");

    row.className = "ruwata-chat-message error";
    content.className = "ruwata-chat-content";
    bubble.className = "ruwata-chat-bubble error";
    bubble.textContent = text;

    content.appendChild(bubble);
    row.appendChild(content);
    chatMessages.appendChild(row);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function addGreetingMessage() {
    var profile = activeProfile();
    var greeting = {
      id: "greeting-" + profile.id,
      speaker: "npc",
      role: "assistant",
      name: profile.displayName,
      text: GREETINGS[profile.id] || ("안녕하세요. 저는 " + profile.displayName + "입니다. " + profile.job + "입니다."),
      createdAt: new Date().toISOString(),
      refs: []
    };
    appendToConversation(greeting);
  }

  function addUserMessage(text) {
    appendToConversation(makeChatMessage("user", text, []));
  }

  function addNpcMessage(text, refs) {
    appendToConversation(makeChatMessage("npc", text, refs || []));
    if (activeNpcId === DEFAULT_NPC_ID) {
      window.setTimeout(maybeSummarizeMemory, 1500);
    }
  }

  function makeChatMessage(speaker, text, refs) {
    var profile = activeProfile();
    var name = speaker === "npc" ? profile.displayName : "사용자";
    if (chatStore && chatStore.makeMessage) {
      return chatStore.makeMessage(speaker, text, refs, name);
    }
    return {
      id: "m-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
      speaker: speaker,
      role: speaker === "npc" ? "assistant" : "user",
      name: name,
      text: text,
      createdAt: new Date().toISOString(),
      refs: refs || []
    };
  }

  function appendToConversation(message) {
    var npcId = activeNpcId;
    var list = conversationFor(npcId);
    list.push(message);

    if (!chatStore) {
      renderMessage(message);
      chatMessages.scrollTop = chatMessages.scrollHeight;
      if (npcId === DEFAULT_NPC_ID && chatSync && chatSync.schedule) chatSync.schedule();
      return;
    }

    var result = chatStore.append(storageKey(npcId), npcId, message);

    if (result.ok) {
      // 저장소에 이미 있던 메시지와 메모리 메시지를 합쳐 중복을 막는다.
      var merged = chatStore.dedupe(list.concat(result.messages));
      conversations[npcId] = merged;

      // 저장소가 비워졌거나 일부만 남아 있으면 메모리의 기록도 다시 저장한다.
      if (merged.length > result.messages.length) {
        chatStore.save(storageKey(npcId), npcId, merged);
      }

      if (npcId === DEFAULT_NPC_ID && chatSync && chatSync.schedule) chatSync.schedule();

      if (activeNpcId === npcId) {
        if (result.added) {
          renderMessage(result.added);
        } else {
          renderConversation();
        }
      }
    } else {
      // 저장에 실패해도 이번 실행 중 대화는 메모리에 남긴다.
      console.warn("대화를 저장하지 못했습니다.", result.error);
      if (chatNote) {
        chatNote.textContent = "대화를 브라우저에 저장하지 못했습니다. 이번 실행 중에만 남습니다.";
      }
      renderMessage(message);
    }

    if (activeNpcId === npcId) {
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }
  }

  function renderMessage(message) {
    var speaker = message.speaker === "npc" ? "npc" : (message.speaker === "error" ? "error" : "user");
    var text = String(message.text || message.content || "");
    var row = document.createElement("div");
    var content = document.createElement("div");
    var bubble = document.createElement("div");

    // 지도 캐릭터의 .npc 스타일과 충돌하지 않도록 이름을 분리한다.
    var rowClass = "ruwata-chat-message ";
    if (speaker === "error") {
      rowClass += "error";
      bubble.className = "ruwata-chat-bubble error";
    } else {
      rowClass += (speaker === "npc" ? "assistant" : "user");
      bubble.className = "ruwata-chat-bubble";
    }
    row.className = rowClass;
    content.className = "ruwata-chat-content";
    bubble.textContent = text;

    if (speaker !== "error") {
      var time = document.createElement("span");
      time.className = "ruwata-chat-time";
      time.textContent = formatMessageTime(message.createdAt);
      time.title = formatFullTime(message.createdAt);
      bubble.appendChild(time);
    }

    content.appendChild(bubble);

    if (speaker === "npc" && Array.isArray(message.refs) && message.refs.length) {
      content.appendChild(buildRefs(message.refs));
    }

    row.appendChild(content);
    chatMessages.appendChild(row);
  }

  function buildRefs(refs) {
    var box = document.createElement("div");
    box.className = "ruwata-chat-refs";
    box.appendChild(document.createTextNode("참고 기록: "));

    refs.slice(0, 3).forEach(function (ref, index) {
      if (index > 0) box.appendChild(document.createTextNode(" · "));
      box.appendChild(document.createTextNode((ref.t || ref.id || "기록") + " "));
      var status = document.createElement("span");
      status.className = "lore-status " + String(ref.s || "Unknown").toLowerCase();
      status.textContent = loreStatusLabel(ref.s);
      box.appendChild(status);
    });

    return box;
  }

  function loreStatusLabel(status) {
    if (loreLookup && loreLookup.statusLabel && loreLookup.statusLabel[status]) {
      return loreLookup.statusLabel[status];
    }
    return status || "미확인";
  }

  function formatMessageTime(value) {
    var date = new Date(value);
    if (isNaN(date.getTime())) return "";
    var now = new Date();
    var sameDay = date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();
    var hours = String(date.getHours()).padStart(2, "0");
    var minutes = String(date.getMinutes()).padStart(2, "0");
    return sameDay ? hours + ":" + minutes : (date.getMonth() + 1) + "/" + date.getDate() + " " + hours + ":" + minutes;
  }

  function formatFullTime(value) {
    var date = new Date(value);
    return isNaN(date.getTime()) ? "" : date.toLocaleString("ko-KR");
  }


  function setSpeechBubble(text) { if (speechBubble) speechBubble.textContent = text; }

  function setChatDisabled(disabled) {
    chatInput.disabled = disabled;
    chatForm.querySelector("button").disabled = disabled;
  }

  // TEST RESPONSE ONLY: 입력별로 미리 정한 문장을 반환한다.
  function createTestResponse(userText, loreResult) {
    var items = loreResult && loreResult.items ? loreResult.items : [];
    if (items.length) {
      var top = items[0];
      var label = loreStatusLabel(top.s);
      var claim = String(top.claim || "").replace(/\s+/g, " ").slice(0, 180);
      if (top.s === "Canon") {
        return "기록관의 확정 기록에는 ‘" + top.t + "’에 대해 이렇게 남아 있어요: " + claim;
      }
      return "기록관 기록에는 ‘" + top.t + "’이(가) 아직 " + label + " 상태로 남아 있어요: " + claim +
        " 아직 확정된 내용은 아니에요.";
    }

    var normalized = userText.toLowerCase();
    if (normalized.includes("이름") || normalized.includes("누구")) {
      var profile = activeProfile();
      return "저는 " + profile.displayName + "입니다. " + profile.nameMeaning + ".";
    }
    if (normalized.includes("악기") || normalized.includes("수랄라") || normalized.includes("수타리")) {
      return "저는 수랄라와 수타리의 소리를 살피며 전통 악기를 만들고 있어요.";
    }
    if (normalized.includes("광장") || normalized.includes("kalawa")) {
      return "kalawa 광장에서는 주민들의 이야기를 듣는 시간이 좋아요.";
    }
    return "흥미로운 이야기네요. 저는 아직 많은 것을 배우는 중이에요. 이 메시지는 테스트용 응답입니다.";
  }

  function addLongTermMemory(memoryText) {
    if (!memoryText) return;
    var fact = String(memoryText).trim().slice(0, 200);
    if (!fact) return;

    var facts = [];
    (ruwataMemory.facts || []).concat([fact]).forEach(function (item) {
      if (item && facts.indexOf(item) === -1 && facts.length < 12) facts.push(item);
    });

    var next = {
      summary: ruwataMemory.summary || "",
      facts: facts,
      lastSummarizedAt: ruwataMemory.lastSummarizedAt || new Date().toISOString(),
      summarizedCount: ruwataMemory.summarizedCount || 0
    };

    if (chatSync && chatSync.setMemory) chatSync.setMemory(next);
    else {
      ruwataMemory = next;
      updateMemoryDisplay();
    }
  }

  var ruwataNpcState = {
    id: "ruwata",
    name: "Ruwata",
    displayName: "Ruwata (루와타)",
    job: "전통 악기 제작자",
    personality: "신중하고 호기심이 많음",
    knowledge: ["수랄라(Surala)", "수타리(Sutari)"],
    longTermMemory: []
  };

  // 다른 모듈이 npc.conversation을 읽을 때도 항상 최신 대화를 보도록 한다.
  Object.defineProperty(ruwataNpcState, "conversation", {
    get: function () {
      return conversationFor(DEFAULT_NPC_ID);
    }
  });

  window.ruwataConversationState = {
    npc: ruwataNpcState,
    addLongTermMemory: addLongTermMemory,
    getMessages: function () {
      return conversationFor(DEFAULT_NPC_ID).slice();
    },
    getMemory: function () {
      return {
        summary: ruwataMemory.summary || "",
        facts: (ruwataMemory.facts || []).slice(),
        lastSummarizedAt: ruwataMemory.lastSummarizedAt || "",
        summarizedCount: ruwataMemory.summarizedCount || 0
      };
    },
    summarizeNow: maybeSummarizeMemory,
    syncStatus: function () {
      return chatSync && chatSync.status ? chatSync.status() : { status: "off" };
    },
    reload: function () {
      if (!chatStore) return;
      var result = chatStore.load(storageKey(DEFAULT_NPC_ID));
      conversations[DEFAULT_NPC_ID] = result.messages;
      if (activeNpcId === DEFAULT_NPC_ID) renderConversation();
    }
  };

  // === P3-3/P3-4/P3-5/P3-6: 경제(순수 모듈) + 사건/기록 + 플레이어 행동 + 리플레이 ===
  // village-world.js / Canon / NPC 데이터는 건드리지 않는다.
  var economy = window.NyekoraEconomy || null;
  var economyHelpBtn = document.getElementById("economy-help-toggle");
  var PLAYER_ACTIONS_KEY = "nyekora-village:player-actions:v1";
  var ECONOMY_LOG_KEY = "nyekora-village:day-economy-log:v1";

  function economyDayKey() {
    var snap = window.ruwataVillageState && window.ruwataVillageState.getSnapshot
      ? window.ruwataVillageState.getSnapshot()
      : null;
    return snap && snap.day != null ? String(snap.day) : "day-unknown";
  }

  function loadPlayerActions() {
    try {
      var raw = globalThis.localStorage && globalThis.localStorage.getItem(PLAYER_ACTIONS_KEY);
      var data = raw ? JSON.parse(raw) : null;
      if (!data || data.day !== economyDayKey() || !Array.isArray(data.actions)) {
        return { day: economyDayKey(), actions: [] };
      }
      return data;
    } catch (e) {
      return { day: economyDayKey(), actions: [] };
    }
  }

  function savePlayerActions(state) {
    try {
      if (globalThis.localStorage) {
        globalThis.localStorage.setItem(PLAYER_ACTIONS_KEY, JSON.stringify(state));
      }
    } catch (e) { /* ignore */ }
  }

  function currentAppetite() {
    // 동적 캐릭터 속성: 기본 normal. (시간/세월/캐릭터 상태에 따라 확장 가능)
    if (ruwataState && typeof ruwataState.appetite === "string") return ruwataState.appetite;
    return "normal";
  }

  function getEconomyResult() {
    var base = getCurrentResources();
    var actions = loadPlayerActions().actions;
    var snap = window.ruwataVillageState && window.ruwataVillageState.getSnapshot
      ? window.ruwataVillageState.getSnapshot()
      : { day: null, absoluteMinute: getWorldAbsoluteMinute() };
    if (!economy || typeof economy.deriveEconomy !== "function") {
      return {
        minute: snap.absoluteMinute,
        day: snap.day,
        resources: base,
        stockChange: 0,
        dailyConsumption: 0,
        dailySurplus: 0,
        keywords: [],
        appliedActions: []
      };
    }
    return economy.deriveEconomy(base, {
      population: (ruwataState && ruwataState.population) || 5,
      appetite: currentAppetite(),
      actions: actions,
      day: snap.day,
      minute: snap.absoluteMinute
    });
  }

  function getEconomySnapshot() {
    var result = getEconomyResult();
    if (economy && typeof economy.snapshotForLog === "function") {
      return economy.snapshotForLog(result);
    }
    return {
      minute: result.minute,
      stockChange: result.stockChange || 0,
      dailyConsumption: result.dailyConsumption || 0,
      dailySurplus: result.dailySurplus || 0,
      grain: (result.resources && result.resources.grain) || 0,
      fish: (result.resources && result.resources.fish) || 0,
      wood: (result.resources && result.resources.wood) || 0,
      ore: (result.resources && result.resources.ore) || 0,
      appetite: result.appetite || "normal",
      keywords: result.keywords || [],
      appliedActions: result.appliedActions || []
    };
  }

  function saveEconomySnapshotLog() {
    var snap = getEconomySnapshot();
    var existing = "";
    try { existing = globalThis.localStorage && globalThis.localStorage.getItem(ECONOMY_LOG_KEY) || ""; } catch (e) { existing = ""; }
    var logs = [];
    try { logs = JSON.parse(existing); } catch (e) { logs = []; }
    if (!Array.isArray(logs)) logs = [];
    var last = logs.length ? logs[logs.length - 1] : null;
    if (last && String(last.day) === String(snap.day) && Number(last.minute) === Number(snap.minute)) return snap;
    logs.push(snap);
    if (logs.length > 30) logs = logs.slice(logs.length - 30);
    try {
      if (globalThis.localStorage) globalThis.localStorage.setItem(ECONOMY_LOG_KEY, JSON.stringify(logs));
    } catch (e) { /* ignore */ }
    return snap;
  }

  function recordEconomyProposal() {
    if (!economy || typeof economy.buildEconomyProposal !== "function") {
      return "Proposal: 경제·자원 배분 제안\n데이터 없음";
    }
    var proposal = economy.buildEconomyProposal(getEconomyResult());
    return proposal.text;
  }

  function updateEconomyHud() {
    if (!villageResourcesEl) return;
    var base = getCurrentResources();
    var baseText = worldLoop && typeof worldLoop.formatResources === "function"
      ? worldLoop.formatResources(base)
      : "";
    var snap = getEconomySnapshot();
    var kw = snap.keywords && snap.keywords.length ? " · " + snap.keywords.join("·") : "";
    var actionCount = (snap.appliedActions || []).length;
    var actionText = actionCount ? " · 도움 " + actionCount + "회" : "";
    villageResourcesEl.textContent = baseText + " | 소비 " + snap.dailyConsumption + " 잔여 " + snap.dailySurplus + kw + actionText;
    villageResourcesEl.title = "P3-3/4/5: 생산=deriveResources, 소비/재고변화=deriveEconomy, 기록은 명시적 행동 시 저장";
  }

  function recordPlayerAction(type) {
    var state = loadPlayerActions();
    var snap = window.ruwataVillageState && window.ruwataVillageState.getSnapshot
      ? window.ruwataVillageState.getSnapshot()
      : { day: null, absoluteMinute: getWorldAbsoluteMinute() };
    state.day = economyDayKey();
    state.actions.push({ type: type, amount: 1, day: snap.day, minute: snap.absoluteMinute });
    savePlayerActions(state);
    saveEconomySnapshotLog(); // P3-4: 명시적 행동 시에만 저장(주기적 쓰기 없음)
    updateEconomyHud();
    return state;
  }

  if (economyHelpBtn) {
    economyHelpBtn.addEventListener("click", function () {
      // P3-5 최소 참여: 클릭 1회 = 마을 돕기 1회(명시적 행동)
      recordPlayerAction("help_farm");
      economyHelpBtn.textContent = "일 돕기 완료";
      window.setTimeout(function () {
        economyHelpBtn.textContent = "일 돕기";
      }, 1200);
    });
  }

  // P3-6 리플레이 확인(개발자 콘솔용, 자동 실행/타이머 없음)
  function runEconomyReplayTests() {
    if (!economy || typeof economy.runReplayCheck !== "function") return [];
    var cases = [
      { name: "풍년", input: { stock: { grain: 10, fish: 6, wood: 5, ore: 2 }, population: 5, appetite: "normal", actions: [] } },
      { name: "보통", input: { stock: { grain: 4, fish: 2, wood: 4, ore: 1 }, population: 5, appetite: "normal", actions: [] } },
      { name: "빈곤", input: { stock: { grain: 1, fish: 0, wood: 1, ore: 0 }, population: 5, appetite: "normal", actions: [] } },
      { name: "플레이어도움", input: { stock: { grain: 4, fish: 2, wood: 4, ore: 1 }, population: 5, appetite: "normal", actions: [{ type: "help_farm", amount: 1 }] } }
    ];
    var results = economy.runReplayCheck(cases);
    results.forEach(function (r) {
      console.log("[P3-6 경제 리플레이] " + r.name + ": " + (r.pass ? "PASS" : "FAIL") +
        " stockChange=" + r.stockChange + " surplus=" + r.dailySurplus + " consumption=" + r.dailyConsumption +
        " keywords=" + (r.keywords || []).join(","));
    });
    return results;
  }

  window.NyekoraVillageEconomyState = {
    getEconomyResult: getEconomyResult,
    getEconomySnapshot: getEconomySnapshot,
    saveEconomySnapshotLog: saveEconomySnapshotLog,
    recordEconomyProposal: recordEconomyProposal,
    recordPlayerAction: recordPlayerAction,
    runEconomyReplayTests: runEconomyReplayTests
  };

  // 초기 HUD 1회 갱신(타이머 없음)
  updateEconomyHud();
})();
