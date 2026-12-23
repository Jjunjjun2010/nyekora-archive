(function () {
  "use strict";

  /*
    마을 배치 데이터 (village-world.js).
    길, 광장, 건물, 나무, NPC, 이동 목적지, NPC 일과의 단일 출처이다.
    이 데이터가 없으면 마을 지도를 만들 수 없으므로 나머지 초기화를 중단한다.
  */
  var WORLD = window.NyekoraVillageWorld || null;

  if (!WORLD) {
    console.error("니에코라 마을: village-world.js를 찾지 못했습니다. index.html에서 village.js보다 먼저 로드되어야 합니다.");
    return;
  }

  var stage = document.getElementById("stage");
  var infoPanel = document.getElementById("info-panel");
  var infoTitle = document.getElementById("info-title");
  var infoDesc = document.getElementById("info-desc");
  var infoClose = document.getElementById("info-close");

  /*
    세계 데이터를 #stage 안에 생성한다.
    생성되는 요소의 id, class, data-* 속성은 기존 정적 마크업과 동일하게 유지하며,
    DOM 생성 순서(지형 → 지면(농경지·공터) → 흙길 → 광장 → 건물 → NPC → 나무 → 초목)도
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

    (veg.plants || []).forEach(function (plant) {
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

    // 건물
    (world.buildings || []).forEach(function (building) {
      var node = createElement("div", "building " + building.kind);

      node.id = building.id || "";
      node.dataset.name = building.name || "";
      node.dataset.desc = building.desc || "";
      setBoxGeometry(node, building);

      stage.appendChild(node);
    });

    // NPC
    (world.npcs || []).forEach(function (npc) {
      stage.appendChild(renderNpcButton(npc));
    });

    // 나무
    (world.trees || []).forEach(function (spot) {
      var tree = createElement("div", "tree");

      tree.style.setProperty("--x", spot.x + "px");
      tree.style.setProperty("--y", spot.y + "px");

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
  var ruwataStatusEl = document.getElementById("ruwata-status");
  var timeToggle = document.getElementById("time-toggle");
  var behaviorToggle = document.getElementById("behavior-toggle");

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

  Object.keys(WORLD.places || {}).forEach(function (id) {
    var place = WORLD.places[id];

    destinations[id] = {
      x: place.x,
      y: place.y,
      label: place.label || ""
    };
  });

  /*
    나중에 NPC마다 일정을 바꾸기 쉽도록 NPC 일과를 데이터로 관리한다.
    (village-world.js의 schedules를 사용한다.)
    start/end는 게임 내부 시각의 '분' 단위다.
    예: 6 * 60 = 06:00
  */
  var npcSchedules = WORLD.schedules;

  var moveTimer = null;

  // 게임 내부 시간: 06:00부터 시작
  var gameMinutes = 6 * 60;

  /*
    시간 흐름 속도.
    1초마다 게임 시간 10분이 흐른다.
    필요하면 나중에 이 값만 바꾸면 된다.
  */
  var minutesPerTick = 10;
  var tickMs = 1000;

  var timeInterval = null;
  // 마을에 접속할 때마다 시간은 일시정지 상태로 시작한다.
  var isTimePaused = true;

  /*
    자동 행동이 켜져 있으면 시간대에 따라 Ruwata가 자동 이동한다.
    꺼져 있으면 수동 이동 버튼만 작동한다.
    기본값은 꺼짐이며, 사용자가 직접 켤 수 있다.
  */
  var isAutoBehaviorOn = false;

  // 같은 시간대에 반복 이동하지 않도록 마지막 적용 일정 id를 기억한다.
  var lastAppliedScheduleId = null;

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
      showPlaceInfo(el.dataset.name, el.dataset.desc);
    });
  });

  function showPlaceInfo(name, desc) {
    infoTitle.textContent = name || "";
    infoDesc.textContent = desc || "";

    npcDetails.classList.add("hidden");
    npcActions.classList.add("hidden");

    infoPanel.classList.remove("hidden");
  }

  function showNpcInfo(npcButton) {
    var status = npcButton.dataset.npcId === "ruwata"
      ? ruwataState.status
      : (npcButton.dataset.status || "");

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

    npcDetails.classList.remove("hidden");
    // 이동 버튼은 기존 Ruwata 수동 이동 기능에만 해당한다.
    if (npcButton.dataset.npcId === "ruwata") {
      npcActions.classList.remove("hidden");
    } else {
      npcActions.classList.add("hidden");
    }
    infoPanel.classList.remove("hidden");
  }

  function getNpcInfoDescription(npcButton, status) {
    var job = npcButton.dataset.job || "";
    if (npcButton.dataset.npcId !== "ruwata") {
      return job + " · 현재 상태: " + (status || "");
    }

    var modeText = isAutoBehaviorOn ? "자동 일과 진행 중" : "수동 이동 모드";
    return job + " · " + modeText + " · 현재 상태: " + (status || "");
  }

  npcButtons.forEach(function (npcButton) {
    npcButton.addEventListener("click", function () {
      showNpcInfo(npcButton);
    });
  });

  /*
    지정한 장소로 Ruwata를 이동시킨다.
    source는 "auto" 또는 "manual"이다.
  */
  function moveRuwata(destinationName, source, statusText) {
    var destination = destinations[destinationName];

    if (!destination) {
      return;
    }

    if (moveTimer !== null) {
      window.clearTimeout(moveTimer);
    }

    ruwata.classList.add("is-moving");
    ruwata.style.left = destination.x + "px";
    ruwata.style.top = destination.y + "px";

    if (statusText) {
      setRuwataStatus(statusText);
    } else {
      setRuwataStatus(destination.label + "으로 이동 중");
    }

    ruwataState.destination = destinationName;
    ruwataState.mode = source || "manual";

    /*
      이동 중에도 캐릭터 버튼은 계속 클릭 가능하다.
      CSS transition으로 위치만 바뀌므로 click 이벤트는 유지된다.
    */
    moveTimer = window.setTimeout(function () {
      ruwata.classList.remove("is-moving");

      // 자동 행동 중이라면 일정 상태를 유지하고,
      // 수동 이동이라면 도착 상태를 알려 준다.
      if (source === "auto") {
        var currentSchedule = getCurrentSchedule();
        if (currentSchedule) {
          setRuwataStatus(currentSchedule.status);
        }
      } else {
        setRuwataStatus(destination.label + "에 도착함");
      }

      moveTimer = null;
    }, 1800);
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
  });

  /*
    =========================
    마을 시간 시스템
    =========================
  */

  function startClock() {
    updateTimeDisplay();
    // 자동 행동이 꺼져 있으면 접속 직후 일정에 따라 이동시키지 않는다.
    if (isAutoBehaviorOn) {
      applyScheduleIfNeeded();
    }

    timeInterval = window.setInterval(function () {
      if (isTimePaused) {
        return;
      }

      gameMinutes += minutesPerTick;

      if (gameMinutes >= 24 * 60) {
        gameMinutes = gameMinutes % (24 * 60);
      }

      updateTimeDisplay();

      if (isAutoBehaviorOn) {
        applyScheduleIfNeeded();
      }
    }, tickMs);
  }

  function updateTimeDisplay() {
    var hours = Math.floor(gameMinutes / 60);
    var minutes = gameMinutes % 60;

    var timeText =
      pad2(hours) +
      ":" +
      pad2(minutes);

    var schedule = getCurrentSchedule();

    if (villageTimeEl) {
      villageTimeEl.textContent = timeText;
    }

    if (villagePeriodEl && schedule) {
      villagePeriodEl.textContent = schedule.period;
    }
  }

  function pad2(number) {
    return String(number).padStart(2, "0");
  }

  function getCurrentSchedule() {
    var list = npcSchedules.ruwata;

    for (var i = 0; i < list.length; i += 1) {
      var item = list[i];

      if (gameMinutes >= item.start && gameMinutes < item.end) {
        return item;
      }
    }

    return list[0];
  }

  function applyScheduleIfNeeded() {
    var schedule = getCurrentSchedule();

    if (!schedule) {
      return;
    }

    // 같은 일정이 계속 반복 적용되지 않도록 한다.
    if (schedule.id === lastAppliedScheduleId) {
      return;
    }

    lastAppliedScheduleId = schedule.id;

    ruwataState.scheduleId = schedule.id;
    ruwataState.destination = schedule.destination;
    ruwataState.mode = "auto";

    moveRuwata(schedule.destination, "auto", schedule.status);

    // 패널이 열려 있을 때 상태 설명을 최신화한다.
    if (!infoPanel.classList.contains("hidden") && !npcDetails.classList.contains("hidden")) {
      infoDesc.textContent = schedule.description;
    }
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
      lastAppliedScheduleId = null;
      applyScheduleIfNeeded();
    }
  }

  if (timeToggle) {
    timeToggle.addEventListener("click", function () {
      isTimePaused = !isTimePaused;

      timeToggle.textContent = isTimePaused
        ? "시간 재개"
        : "시간 일시정지";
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
  startClock();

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
        activity: schedule ? schedule.description : ""
      };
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

    var total = conversationFor(DEFAULT_NPC_ID).length;
    var already = ruwataMemory.summarizedCount || 0;
    if (total - already < 12) return;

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
    var history = activeConversation().slice(-16).map(function (message) {
      return {
        role: message.role === "assistant" || message.speaker === "npc" ? "assistant" : "user",
        content: String(message.text || message.content || "").slice(0, 1000)
      };
    });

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
      messages: history,
      state: getVillageStateSnapshot(profile),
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
      body.lore = loreResult.payload;
    }
    if (profile.id === DEFAULT_NPC_ID &&
      (ruwataMemory.summary || (ruwataMemory.facts && ruwataMemory.facts.length))) {
      body.memory = {
        summary: ruwataMemory.summary || "",
        facts: (ruwataMemory.facts || []).slice(0, 8)
      };
    }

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
    setChatDisabled(false);
    chatForm.querySelector("button").textContent = "전송";
    chatInput.focus();
  }

  function finishSending() {
    if (cooldownTimer !== null) return;
    isSending = false;
    setSpeechBubble("...");
    setChatDisabled(false);
    chatInput.focus();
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
})();
