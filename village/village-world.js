/*
  니에코라 마을 - 배치 데이터 단일 출처 (single source of truth)

  - 지도(길, 광장, 건물, 나무, 초목, NPC)와 이동 목적지, NPC 일과 데이터를 한 곳에 모은다.
  - 이 값들은 기존 village/village.html의 정적 마크업과 village.js의 하드코딩을
    그대로 옮긴 것이며, 시제품 배치를 위한 임시 좌표이다. 공식 설정이 아니다.
  - village.js는 이 데이터를 읽어 #stage 안에 요소를 생성한다.
    (id, class, data-* 속성은 기존 정적 마크업과 동일하게 유지된다)
  - 지형 확장(강, 호수, 숲, 산지 등)은 terrain.features에 항목을 추가하는 방식으로
    진행한다. 현재 마을 남쪽에 테스트용 강(river-test)+연못+습지가, 그 뒤 배경으로
    원경 산맥(mountain-range-north)과 서·동 언덕(hill-west, hill-east)이 있으며,
    마을 외곽에 초목(vegetation: 야자/관목/양치/과수 4종)과 농경지·밭·과수원·공터
    (grounds, 강·습지 주변 경작지 포함)이 배치되어 있다.
  - 이 파일은 렌더링이나 대화·회의 기능을 수행하지 않는다. 읽기 전용 데이터이며,
    런타임에 수정하지 않는다.
*/
(function (global) {
  "use strict";

  var world = {
    version: 1,

    // 지도의 기준 해상도 (village.js의 STAGE_W/STAGE_H가 이 값을 사용한다)
    stage: {
      width: 1280,
      height: 800
    },

    /*
      지형. base는 평지(현재 CSS 배경 그라디언트)이다.
      features는 산맥/언덕/강/연못/습지 등 자연 지형 목록이다.
      외형:  village.js의 renderTerrain() + village.css의 .terrain-* 규칙
      위치:  여기의 좌표가 단일 출처. 지형은 길·건물보다 아래(DOM 선행)에 깔린다.
      layer: 렌더 순서(높낮이). 오름차순으로 정렬되어 그려진다.
             0 = 원경(가장 먼 배경 · 산맥), 1 = 중경(언덕),
             2 = 지상(물·저지대 · 강/연못/습지). 미지정이면 2로 간주한다.
             layer는 곧 z층위다. 먼 지형이 가장 먼저 그려져 가장 아래에 깔린다.
      elevation: 높낮이 의미 라벨(far/high/mid/low). 이동 제약 등 후속 로직용 예약 필드.
      그리는 방식은 둘 중 하나다.
      - d:    하나의 닫힌 SVG 경로로 그리는 지형(산맥·언덕·강·습지). 곡선/봉우리가
              이어져 매끄럽다. path 좌표는 스테이지 절대 px.
             gradient(색 정지점 배열 {o, c})와 stroke({color, width})를 선택적으로
             붙일 수 있다.
      - x,y,w,h: 단순 사각/원형 지형(연못 등). type이 lake/river면 원(타원)으로 그린다.
      walkable은 향후 이동 제약에 쓸 예약 필드다(현재 렌더러는 읽지 않는다).
      나무·초목은 언덕/산맥 위에 서는 것이 허용되지만(사면 식생),
      산맥·언덕·연못·습지의 경계상자는 건물·NPC·이동 경로와 겹치지 않는다.
    */
    terrain: {
      base: { type: "grassland" },
      features: [
        /* ---------- layer 0: 원경(가장 먼 배경) ---------- */
        /*
          북쪽 원경 산맥: 지도 상단 가장자리를 가로지르는 봉우리 실루엣.
          봉우리 일부는 지도 위쪽으로 잘려 나가(가장 높은 산) 원경감을 만든다.
          최대 하단 y 88 — 기록관(110), 세로 길(140) 이상 떨어져 건물·NPC·경로와 무접촉.
        */
        {
          id: "mountain-range-north",
          archiveId: null,
          villageOnly: { reason: "마을 북쪽 산맥 시각 배치. 기록관 전용 지형 항목 없음(세계관 자연/지형은 일부 언급되나 이 객체 전용 아님)" },
          type: "mountain",
          layer: 0,
          elevation: "far",
          label: "북쪽 산맥",
          walkable: false,
          d: "M -60 88 L 40 30 L 96 54 L 190 -12 L 252 42 L 342 8 L 430 62 L 520 16 L 610 50 L 700 -8 L 800 56 L 884 22 L 962 64 L 1062 32 L 1152 68 L 1242 28 L 1340 72 L 1340 -40 L -60 -40 Z",
          gradient: [
            { o: "0", c: "#b3dbea" },
            { o: "0.55", c: "#8cc4dc" },
            { o: "1", c: "#6fb0c9" }
          ]
        },

        /* ---------- layer 1: 중경(언덕) ---------- */
        /*
          서쪽 언덕: 마을 서편의 완만한 봉우리. 서측 초목이 사면 위에 선다.
          경계상자 x ≤ 246 — 시장(260)과 무접촉.
        */
        {
          id: "hill-west",
          archiveId: null,
          villageOnly: { reason: "마을 서쪽 언덕 시각 배치. 전용 기록관 지형 항목 없음" },
          type: "hill",
          layer: 1,
          elevation: "high",
          label: "서쪽 언덕",
          walkable: false,
          d: "M -40 430 C 20 340, 120 300, 200 318 C 246 336, 244 420, 214 480 C 184 540, 50 556, -40 546 Z",
          gradient: [
            { o: "0", c: "#7db388" },
            { o: "0.6", c: "#5f9a6e" },
            { o: "1", c: "#4f8a60" }
          ]
        },
        /*
          동쪽 언덕: 작업장 동쪽 지평선의 낮은 언덕. 동측 초목이 사면 위에 선다.
          서쪽 경계상자 x ≥ 1046 — 작업장(870~1020)·루와타(930)와 무접촉.
        */
        {
          id: "hill-east",
          archiveId: null,
          villageOnly: { reason: "마을 동쪽 언덕 시각 배치. 전용 기록관 지형 항목 없음" },
          type: "hill",
          layer: 1,
          elevation: "high",
          label: "동쪽 언덕",
          walkable: false,
          d: "M 1046 392 C 1090 272, 1210 248, 1340 320 L 1340 540 C 1230 566, 1100 520, 1046 392 Z",
          gradient: [
            { o: "0", c: "#79ae84" },
            { o: "0.6", c: "#5c936a" },
            { o: "1", c: "#4d8560" }
          ]
        },

        /* ---------- layer 2: 지상(물·저지대) ---------- */
        /*
          테스트용 강 (시제품 — 수로 곡선은 임시이며 공식 설정이 아니다).
          마을 남쪽을 서쪽 끝에서 동쪽 끝으로 완만한 S 물결로 흐른다.
          - 위치·폭은 이전 3마디 구성과 동일하다:
              가장자리 폭 86 (강둑 y 634~720), 중앙 폭 150 (강둑 y 650~800, 지도 아래로 잘림)
          - 길·광장·건물·NPC와 겹치지 않는다(전부 강보다 위쪽에 있다).
          - 남쪽 나무 네 그루((60,600),(40,720),(1190,600),(1180,720))와 맞물려
            강둑 야자수처럼 보인다.
          - Tarun(500,560)이 북쪽 강둑 바로 위에 서 있어 "강가 주민" 설정과 맞는다.
          - 연못(pond-test)·습지(wetland-test)가 강에 붙어 흐른다.
        */
        {
          id: "river-test",
          archiveId: null,
          villageOnly: { reason: "마을 강 시각 배치(테스트/데모 지형). 전용 기록관 지형 항목 없음" },
          type: "river",
          layer: 2,
          elevation: "low",
          label: "강",
          walkable: false,
          /* 닫힌 경로: 위쪽 강둑(서→동 곡선) → 동쪽 지도 끝 → 아래쪽 강둑(동→서, 중앙에서 지도 아래로 내려감) */
          d: "M -60 634" +
             " C 180 638, 400 650, 640 650" +
             " C 880 650, 1100 638, 1340 634" +
             " L 1340 720 L 1010 720" +
             " C 860 720, 760 800, 640 800" +
             " C 520 800, 420 720, 270 720" +
             " L -60 720 Z",
          gradient: [
            { o: "0", c: "#4fa9cf" },
            { o: "0.55", c: "#3385ae" },
            { o: "1", c: "#2a6f97" }
          ],
          stroke: { color: "#8fd0e6", width: 12 }
        },
        /*
          연못: 강 북쪽 둑(시장 남동쪽)에 인접한 작은 둥근 못.
          남쪽 끝(y 655)이 강 북둑(643~649)을 넘어 자연스럽게 합류한다.
          경계상자 y ≥ 505 — 시장(≤490)·가로 길(≤470)·Tarun(x 500~)·나무(420,560)와 무접촉.
        */
        {
          id: "pond-test",
          archiveId: null,
          villageOnly: { reason: "연못 시각 배치(테스트/데모 지형). 전용 기록관 지형 항목 없음" },
          type: "lake",
          layer: 2,
          elevation: "low",
          label: "연못",
          walkable: false,
          x: 265, y: 505, w: 150, h: 150
        },
        /*
          습지: 강 중앙 폭풍 구간 북쪽 물가의 흐린 갈대 습지대.
          남쪽 끝(y 668~670)이 강 북둑(650~645) 아래로 내려가 강과 합쳐진다.
          경계상자 y ≥ 594 — Tarun(x 500~558)·나무(760,560)와 접촉 없음(6~8px 간격).
        */
        {
          id: "wetland-test",
          archiveId: null,
          villageOnly: { reason: "습지 시각 배치(테스트/데모 지형). 전용 기록관 지형 항목 없음" },
          type: "wetland",
          layer: 2,
          elevation: "low",
          label: "습지",
          walkable: false,
          d: "M 566 612" +
             " C 610 594, 660 600, 716 600" +
             " C 770 600, 830 608, 866 622" +
             " C 886 644, 860 666, 808 668" +
             " C 756 670, 700 662, 656 666" +
             " C 606 670, 570 642, 566 612 Z",
          gradient: [
            { o: "0", c: "#66a898" },
            { o: "0.6", c: "#52948a" },
            { o: "1", c: "#3f8577" }
          ]
        }
      ]
    },

    // 흙길 (외형은 CSS의 .path 규칙, 위치/크기는 이 데이터가 우선한다)
    // path-foot: 생활 공간(공터·밭·경작지)을 잇는 가는 작은 길(주길과 교차 가능).
    paths: [
      { id: "path-h",
        archiveId: null,
        villageOnly: { reason: "마을 이동 경로 시각화 객체(게임플레이 배치)" }, className: "path path-h", x: 300, y: 410, w: 650, h: 60 },
      { id: "path-v",
        archiveId: null,
        villageOnly: { reason: "마을 이동 경로 시각화 객체(게임플레이 배치)" }, className: "path path-v", x: 610, y: 140, w: 60, h: 300 },
      /* 시장 앞 공터 ↔ 연못 동쪽 밭(주길과 교차하는 세로 골목길) */
      { id: "path-foot-1",
        archiveId: null,
        villageOnly: { reason: "마을 이동 경로 시각화 객체(게임플레이 배치)" }, className: "path path-foot", x: 508, y: 404, w: 12, h: 72 },
      /* 광장 동쪽 ↔ 강북 경작지(작업장 남쪽) */
      { id: "path-foot-2",
        archiveId: null,
        villageOnly: { reason: "마을 이동 경로 시각화 객체(게임플레이 배치)" }, className: "path path-foot", x: 742, y: 500, w: 60, h: 12 },
      /* 연못 동쪽 밭 ↔ 강가(Tarun 곁) 걷는 길 */
      { id: "path-foot-3",
        archiveId: null,
        villageOnly: { reason: "마을 이동 경로 시각화 객체(게임플레이 배치)" }, className: "path path-foot", x: 424, y: 548, w: 106, h: 12 }
    ],

    // 중앙 광장 (Kalawa)
    plaza: {
      id: "kalawa",
      archiveId: null,
      villageOnly: { reason: "마을 중앙 광장(칼라와) 배치 객체. 관련 기록관 항목: n-mxpdu0te(광장 역할 제안, Proposal), vocab-technical(용어) — 광장 자체 전용 Canon 항목 없음" },
      kind: "plaza",
      name: "칼라와 (Kalawa, 중앙 광장)",
      desc: "마을 사람들이 모여 이야기를 나누고 작은 축제가 열리는 열린 광장입니다. 배치는 아직 임시이며, 방향이나 건축 양식은 확정된 것이 아닙니다.",
      x: 540, y: 340, w: 200, h: 200
    },

    // 건물 (외형은 CSS의 .archive/.market/.workshop 규칙)
    buildings: [
      {
        id: "building-archive",
        archiveId: null,
        villageOnly: { reason: "마을 UI의 기록관 건물 배치(메타 시설). 세계관 건축 Canon 항목과 별개" },
        kind: "archive",
        name: "니에코라 기록관",
        desc: "마을의 역사와 구전 이야기를 모아 기록하고 보관하는 건물입니다. 야자잎 지붕과 목재 기둥으로 지어졌습니다.",
        x: 560, y: 110, w: 160, h: 130
      },
      {
        id: "building-market",
        archiveId: null,
        villageOnly: { reason: "마을 시장 건물 배치. 관련 기록관 항목: selome-market(시장 용어, Canon), n-mxpdu0te(광장/시장 제안) — 건물 자체 전용 항목 없음" },
        kind: "market",
        name: "작은 시장",
        desc: "아침마다 열리는 소규모 시장입니다. 열대 과일과 생활용품을 파는 좌판이 늘어서 있습니다.",
        x: 260, y: 380, w: 150, h: 110
      },
      {
        id: "building-workshop",
        archiveId: null,
        villageOnly: { reason: "마을 악기 작업장 건물 배치. 제작/악기 관련 기록관 항목은 있으나 이 건물 객체 전용 항목 없음" },
        kind: "workshop",
        name: "루와타의 악기 작업장",
        desc: "장인 루와타가 전통 타악기와 현악기를 만드는 작업장입니다. 나무를 깎고 다듬는 소리가 끊이지 않습니다.",
        x: 870, y: 380, w: 150, h: 110
      },
      {
        /* 배치·크기는 Proposal. 건축 원칙(사각 기단·직선 축·대칭·나가 한 쌍)은 확정 설정. */
        id: "building-harat",
        archiveId: "arch-harat-name",
        kind: "harat",
        name: "하랏 (Harat)",
        desc: "니에코라식 사원입니다. 사각 기단 위에 중앙 성소와 작은 탑이 좌우대칭으로 서 있고, 주 계단 난간을 나가 한 쌍이 지킵니다. (마을 내 위치는 Proposal)",
        x: 1055, y: 320, w: 190, h: 140
      }
    ],

    /*
      주민용 주택 (houses): 기록관·시장·작업장(buildings)과 구분되는 순수 주거용
      건물 목록. buildings와 별도 배열로 관리하며, 렌더링 방식은 buildings와 같다.

      각 항목의 구조:
      - id        : 고유 ID. npcs[].home과 상호 참조된다.
      - kind      : 상수 "house" (주거용 건물임을 나타내는 타입)
      - model     : 외형 모델(village.css의 .house-a/.house-b/.house-c 클래스).
                    크기·지붕 형태가 서로 다른 목조 주택.
      - name/desc : 클릭 시 정보 패널에 표시되는 건물 이름/설명(desc는 거주자까지
                    함께 안내한다).
      - x,y,w,h   : 스테이지 절대 px 위치/크기. 마을 외곽 빈 공간에 배치하며
                    길·NPC·나무·지형·기존 건물·초목과 겹치지 않는다.
      - door      : 현관·대문 지점(x, y). places의 house-* 항목과 같은 좌표로
                    귀가 목적지(이동 도착점)로 쓰인다.
      - residents : 거주 주민의 npc id 배열(빈 집이 되면 집을 새로 배정한다).

      현재 거주 현황:
      - house-northridge : kalor(농부), raweran(장로)
      - house-westgrove  : niluna(상인 보조), meira(직물 장인), tarun(강가 주민)
      - house-eastglade  : yarima(어부), talu(일반 주민), ruwata(기록상 거주지,
                           현재 일과는 작업장 기반 유지)
      3채는 전채 시제품 임시 배치이며 좌표·거주 배정은 확정 전이다.
    */
    houses: [
      {
        id: "house-northridge",
        archiveId: null,
        villageOnly: { reason: "마을 주택 3채 배치 객체. 관련 기록관 항목: house-design-proposal-2026-12-24(주택 디자인 개선안, Proposal) — 개별 주택의 Canon 항목 없음" },
        kind: "house",
        model: "house-a",
        name: "능선 주택 (북쪽)",
        desc: "기록관 북동쪽 능선에 선 목조 주택입니다. 붉은 사다리꼴 지붕을 얹은 단층 집으로, 농부 Kalor와 마을 장로 Raweran이 거주합니다.",
        x: 792, y: 118, w: 84, h: 74,
        door: { x: 830, y: 202 },
        residents: ["kalor", "raweran"]
      },
      {
        id: "house-westgrove",
        archiveId: null,
        villageOnly: { reason: "마을 주택 3채 배치 객체. 관련 기록관 항목: house-design-proposal-2026-12-24(주택 디자인 개선안, Proposal) — 개별 주택의 Canon 항목 없음" },
        kind: "house",
        model: "house-b",
        name: "나무가 주택 (서쪽)",
        desc: "마을 서쪽 나무가에 자리한 목조 주택입니다. 초록 지붕이 양쪽으로 내려오는 넓은 단층 집으로, 상인 보조 Niluna·직물 장인 Meira·강가 주민 Tarun이 함께 거주합니다.",
        x: 100, y: 210, w: 92, h: 68,
        door: { x: 144, y: 288 },
        residents: ["niluna", "meira", "tarun"]
      },
      {
        id: "house-eastglade",
        archiveId: null,
        villageOnly: { reason: "마을 주택 3채 배치 객체. 관련 기록관 항목: house-design-proposal-2026-12-24(주택 디자인 개선안, Proposal) — 개별 주택의 Canon 항목 없음" },
        kind: "house",
        model: "house-c",
        name: "빈터 주택 (동쪽)",
        desc: "작업장 북동쪽 빈터에 세운 작은 목조 주택입니다. 청록 문 지붕과 좁은 처마가 특징이며, 어부 Yarima·일반 주민 Talu가 거주하고 악기 제작자 Ruwata의 거주지로도 기록되어 있습니다.",
        x: 955, y: 115, w: 88, h: 74,
        door: { x: 996, y: 199 },
        residents: ["yarima", "talu", "ruwata"]
      }
    ],

    /*
      NPC의 이동 목적지(수동 이동 버튼과 자동 일과가 함께 사용한다).
      기존 village.js의 destinations를 그대로 옮긴 임시 좌표이며,
      광장/작업장의 공식 방향이나 세계관 설정을 확정하는 값은 아니다.
      house-*는 주민용 주택의 현관(door) 좌표이고, field-north / market-front /
      riverbank는 신규 주민(kalor·niluna·yarima)의 생활 거점이다.
    */
    places: {
      kalawa:   { id: "kalawa",
        villageOnly: { reason: "이동 목적지 마커(칼라와 광장). 광장 자체 전용 Canon 항목 없음" }, archiveId: null,   label: "kalawa 광장",   x: 611, y: 526 },
      workshop: { id: "workshop",
        villageOnly: { reason: "이동 목적지 마커(작업장). 건물 객체 전용 Canon 항목 없음" }, archiveId: null, label: "악기 작업장", x: 930, y: 510 },
      "house-northridge": { id: "house-northridge",
        villageOnly: { reason: "이동 목적지 마커(주택). house-design-proposal-2026-12-24 관련" }, archiveId: null, label: "능선 주택", x: 830, y: 202 },
      "house-westgrove":  { id: "house-westgrove",
        villageOnly: { reason: "이동 목적지 마커(주택). house-design-proposal-2026-12-24 관련" }, archiveId: null,  label: "나무가 주택", x: 144, y: 288 },
      "house-eastglade":  { id: "house-eastglade",
        villageOnly: { reason: "이동 목적지 마커(주택). house-design-proposal-2026-12-24 관련" }, archiveId: null,  label: "빈터 주택", x: 996, y: 199 },
      "field-north":   { id: "field-north",
        villageOnly: { reason: "이동 목적지 마커(마을 북동 논). 지형/농지 전용 Canon 항목 없음" }, archiveId: null,   label: "마을 북동 밭", x: 770, y: 420 },
      "market-front":  { id: "market-front",
        villageOnly: { reason: "이동 목적지 마커(시장 앞). 건물 자체 전용 Canon 항목 없음" }, archiveId: null,  label: "시장 앞 좌판", x: 460, y: 340 },
      "riverbank":     { id: "riverbank",
        villageOnly: { reason: "이동 목적지 마커(연못 물가). 지형 전용 Canon 항목 없음" }, archiveId: null,     label: "연못 물가",    x: 300, y: 420 }
    },

    // 야자수 장식: 기존 treeSpots 12곳을 그대로 유지한다(그림은 SVG 스프라이트).
    trees: [
      { x: 40, y: 40 },
      { x: 110, y: 90 },
      { x: 60, y: 600 },
      { x: 1180, y: 60 },
      { x: 1120, y: 120 },
      { x: 1190, y: 600 },
      { x: 420, y: 560 },
      { x: 760, y: 560 },
      { x: 230, y: 320 },
      { x: 1020, y: 300 },
      { x: 40, y: 720 },
      { x: 1180, y: 720 }
    ],

    /*
      초목: 마을 외곽의 숲과 다양한 식생.

      kinds : 초목 종류 정의. 새 종류를 추가하려면 kinds에 항목 하나,
              village.css의 .veg-* 배치 상자 하나, village.js의 SVG 스프라이트
              하나를 추가하면 된다. size는 참고용 기본 박스(배치 검증용).
      plants: 실제 배치. x/y는 스테이지 px(각 식물이 서 있는 지점),
              s는 크기 배율(transform: scale, 아래(땋은 자리) 기준).
              기존 나무(trees)·강·건물·NPC와 겹치지 않는 좌표만 둔다.
              식생끼리는 겹칠 수 있다(숲 밀도 표현). 밀도 변화는 좌표를
              몰아 넣거나(숲) 흩게(외곽) 둠으로써 표현한다.
              그림은 village.js가 종류별 SVG 스프라이트(2~3가지 실루엣 변형,
              좌우 반전 교차)로 그려 원형 반복감을 줄인다.
    */
    vegetation: {
      kinds: [
        { id: "palm", className: "veg veg-palm", size: { w: 34, h: 34 } },
        { id: "bush", className: "veg veg-bush", size: { w: 30, h: 20 } },
        { id: "fern", className: "veg veg-fern", size: { w: 20, h: 12 } },
        { id: "fruit", className: "veg veg-fruit", size: { w: 38, h: 38 } },
        /* 수변·외곽 자연석(신규). 그림은 village.js의 SVG 스프라이트 */
        { id: "rock", className: "veg veg-rock", size: { w: 30, h: 16 } }
      ],

      plants: [
        /* 북서 숲: 밀도가 높은 숲 지대 (기존 나무 (40,40),(110,90),(180,300) 우측) */
        { kind: "palm", x: 190, y: 24, s: 1.15 },
        { kind: "fern", x: 240, y: 40, s: 1.2 },
        { kind: "bush", x: 270, y: 28, s: 1.0 },
        { kind: "palm", x: 320, y: 20, s: 1.0 },
        { kind: "fern", x: 372, y: 34, s: 1.3 },
        { kind: "bush", x: 420, y: 26, s: 1.1 },
        { kind: "palm", x: 462, y: 44, s: 1.25 },
        { kind: "fern", x: 156, y: 92, s: 1.0 },
        { kind: "fern", x: 240, y: 84, s: 1.0 },
        { kind: "bush", x: 300, y: 96, s: 0.9 },
        { kind: "palm", x: 355, y: 88, s: 1.1 },
        { kind: "bush", x: 415, y: 108, s: 1.0 },
        { kind: "palm", x: 128, y: 102, s: 1.2 },
        { kind: "fern", x: 258, y: 150, s: 1.15 },
        { kind: "bush", x: 320, y: 158, s: 0.95 },
        { kind: "palm", x: 386, y: 142, s: 1.0 },
        { kind: "fern", x: 455, y: 152, s: 1.2 },
        { kind: "palm", x: 240, y: 262, s: 1.05 },
        { kind: "fern", x: 250, y: 226, s: 1.0 },
        { kind: "bush", x: 318, y: 236, s: 1.2 },
        { kind: "palm", x: 385, y: 222, s: 1.15 },
        { kind: "bush", x: 86, y: 30, s: 0.95 },

        /* 북동 숲과 동쪽 숲 기둥 (기존 나무 (1180,60),(1120,120),(1020,300) 주변 간격 활용) */
        { kind: "palm", x: 1245, y: 20, s: 1.5 },
        { kind: "palm", x: 760, y: 18, s: 1.2 },
        { kind: "fern", x: 886, y: 30, s: 1.15 },
        { kind: "bush", x: 938, y: 22, s: 1.05 },
        { kind: "palm", x: 925, y: 20, s: 1.1 },
        { kind: "fern", x: 1040, y: 20, s: 1.25 },
        { kind: "bush", x: 1090, y: 28, s: 0.95 },
        { kind: "palm", x: 1130, y: 30, s: 0.95 },
        { kind: "fern", x: 1150, y: 16, s: 1.0 },
        { kind: "bush", x: 1225, y: 34, s: 1.0 },
        { kind: "fern", x: 1244, y: 90, s: 1.2 },
        { kind: "palm", x: 1200, y: 140, s: 1.05 },
        { kind: "bush", x: 1105, y: 190, s: 1.05 },
        { kind: "fern", x: 1160, y: 196, s: 1.1 },
        { kind: "palm", x: 1230, y: 196, s: 1.1 },
        { kind: "fern", x: 1060, y: 240, s: 1.2 },
        { kind: "bush", x: 1000, y: 240, s: 1.0 },
        { kind: "fern", x: 856, y: 290, s: 1.05 },
        { kind: "palm", x: 920, y: 260, s: 1.0 },

        /* 동쪽 숲 기둥: 강 위쪽 둑(작업장 동쪽) */
        { kind: "fern", x: 1080, y: 350, s: 1.15 },
        { kind: "palm", x: 1120, y: 330, s: 1.05 },
        { kind: "bush", x: 1170, y: 356, s: 1.0 },
        { kind: "fern", x: 1220, y: 344, s: 1.15 },
        { kind: "palm", x: 1150, y: 420, s: 1.0 },
        { kind: "fern", x: 1200, y: 440, s: 1.1 },
        { kind: "bush", x: 1240, y: 470, s: 0.9 },

        /* 서쪽 외곽: 드문드문한 초목 */
        { kind: "fern", x: 18, y: 150, s: 1.2 },
        { kind: "bush", x: 60, y: 190, s: 1.05 },
        { kind: "palm", x: 20, y: 240, s: 1.1 },
        { kind: "fern", x: 66, y: 300, s: 1.25 },
        { kind: "bush", x: 24, y: 360, s: 1.0 },
        { kind: "fern", x: 70, y: 410, s: 1.15 },
        { kind: "palm", x: 20, y: 460, s: 1.05 },
        { kind: "bush", x: 66, y: 505, s: 1.0 },
        { kind: "fern", x: 22, y: 540, s: 1.1 },
        { kind: "bush", x: 160, y: 540, s: 1.0 },
        { kind: "fern", x: 215, y: 560, s: 1.15 },

        /* 강 남쪽 둑: 서쪽과 동쪽 끝 평평한 구간 아래 */
        { kind: "fern", x: 96, y: 728, s: 1.15 },
        { kind: "bush", x: 150, y: 742, s: 1.05 },
        { kind: "palm", x: 205, y: 730, s: 1.0 },
        { kind: "fern", x: 250, y: 740, s: 1.1 },
        { kind: "bush", x: 120, y: 770, s: 0.9 },
        { kind: "fern", x: 1030, y: 730, s: 1.1 },
        { kind: "bush", x: 1080, y: 744, s: 1.0 },
        { kind: "palm", x: 1130, y: 732, s: 1.0 },
        { kind: "fern", x: 1146, y: 748, s: 1.15 },
        { kind: "bush", x: 1245, y: 744, s: 1.05 },

        /* 동쪽 과수원 (동쪽 언덕 기슭, 강 둑 위) — 지면판 orchard-east-ground */
        { kind: "fruit", x: 1050, y: 552, s: 1.02 },
        { kind: "fruit", x: 1094, y: 552, s: 1.05 },
        { kind: "fruit", x: 1138, y: 552, s: 1.0 },
        { kind: "fruit", x: 1050, y: 586, s: 1.0 },
        { kind: "fruit", x: 1094, y: 586, s: 1.05 },
        { kind: "fruit", x: 1138, y: 586, s: 0.98 },

        /* 서쪽 과수원 (강둑 위, 시장 남서쪽) — 지면판 orchard-west-ground */
        { kind: "fruit", x: 136, y: 576, s: 1.0 },
        { kind: "fruit", x: 180, y: 576, s: 1.02 },
        { kind: "fruit", x: 224, y: 576, s: 0.98 },

        /* 수변·외곽 바위 (신규): 강둑·광장 외곽의 자연석.
           기존 지형(강·연못·습지)·건물·나무·NPC·경로와 겹치지 않는 좌표만 둔다. */
        { kind: "rock", x: 88, y: 614, s: 1.0 },
        { kind: "rock", x: 560, y: 300, s: 0.9 },
        { kind: "rock", x: 446, y: 614, s: 1.05 },
        { kind: "rock", x: 910, y: 612, s: 0.95 }
      ]
    },

    /*
      농경지·생활 지면 (grounds): 사람이 만든 지면.
      - 경작지(farm): 강·습지 주변의 갈래 밭. 밭이랑 무늬는 CSS의 .ground-farm.
      - 작은 밭(garden): 건물 사이의 촘촘한 채소 밭.
      - 과수원 지대(orchard): 밟힌 풀밭 지면. 위에 fruit 종류의 과수가 심긴다.
      - 공터(yard): 밟힌 흙 마당(시장 앞, 강둑).
      모두 지형 위, 길·건물보다 아래로 깔리며, 건물·NPC·이동 경로·강가와 겹치지 않는
      좌표만 둔다. 새 지면 추가: grounds에 항목 하나 + 필요하면 .ground-* 클래스 하나.
    */
    grounds: [
      /* 강·습지 주변 경작지 */
      { id: "farm-wetland-north",
        archiveId: null,
        villageOnly: { reason: "마을 경작지 배치 객체. 농경/일상생활 관련 기록관 항목은 있으나 이 장소 전용 항목 없음(soc-daily-open 등 관련)" }, kind: "farm",   label: "습지 북쪽 경작지", x: 566, y: 548, w: 182, h: 38 },
      { id: "farm-river-east",
        archiveId: null,
        villageOnly: { reason: "마을 경작지 배치 객체. 농경/일상생활 관련 기록관 항목은 있으나 이 장소 전용 항목 없음(soc-daily-open 등 관련)" },    kind: "farm",   label: "강북 경작지",      x: 802, y: 500, w: 116, h: 84 },
      /* 작은 밭 */
      { id: "garden-west-pond",
        archiveId: null,
        villageOnly: { reason: "마을 정원 배치 객체. 자연/연꽃 조화 관련 항목(arch-lotus-nature 등)은 있으나 이 장소 전용 항목 없음" },   kind: "garden", label: "연못 동쪽 밭",     x: 424, y: 476, w: 106, h: 72 },
      { id: "garden-northeast",
        archiveId: null,
        villageOnly: { reason: "마을 정원 배치 객체. 자연/연꽃 조화 관련 항목(arch-lotus-nature 등)은 있으나 이 장소 전용 항목 없음" },   kind: "garden", label: "마을 북동 밭",     x: 746, y: 262, w: 114, h: 136 },
      /* 과수원 지대 (위에 fruit 과수 배치) */
      { id: "orchard-east-ground",
        archiveId: null,
        villageOnly: { reason: "마을 과수원 배치 객체. 전용 기록관 항목 없음" }, kind: "orchard", label: "동쪽 과수원",     x: 1038, y: 540, w: 138, h: 90 },
      { id: "orchard-west-ground",
        archiveId: null,
        villageOnly: { reason: "마을 과수원 배치 객체. 전용 기록관 항목 없음" }, kind: "orchard", label: "서쪽 과수원",     x: 128, y: 574, w: 132, h: 62 },
      /* 공터 */
      { id: "yard-market-north",
        archiveId: null,
        villageOnly: { reason: "마을 공터 배치 객체. 전용 기록관 항목 없음" },  kind: "yard",   label: "시장 앞 공터",     x: 414, y: 300, w: 120, h: 104 },
      { id: "yard-east-bank",     kind: "yard",   label: "동쪽 강둑 공터",   x: 1230, y: 572, w: 50, h: 54 }
    ],

    /*
      NPC 배치 정보. 초기 위치는 기존 village.css의 .npc / .npc-meira /
      .npc-tarun / .npc-raweran 좌표 그대로이며, village.js가 인라인 스타일로
      지정한다(인라인 값이 CSS보다 우선하므로 데이터가 배치의 출처가 된다).
      data-* 초기값도 기존 village.html 마크업과 동일하다.
      speechBubble은 대화창을 열 때 머리 위 말풍선을 쓰는 NPC 표시이다.

      주거 연결: home 필드는 houses[].id를 가리키고, houses[].residents에도
      같은 NPC id가 역방향으로 기록된다(양방향 상호 참조).
      - 이동 일과 보유(출퇴근): kalor(농부)·yarima(어부)·niluna(상인 보조).
        집(house-*)과 직업 활동 장소(밭·물가·좌판)를 오간다.
      - 기존 일과 보존: ruwata(작업장 기반, 기존 그대로).
        home은 데이터로만 기록되어 있고 귀가 연동은 다음 단계.
      - 대기 주민(이동 일과 없음): meira·tarun·raweran.
        기존 배치를 유지한 채 현 위치에서 대기하고, talu는 거주지 빈터 주택
        주변의 간단한 생활 행동만 수행한다.
      8명 모두 AI 대화·기억·회의 장치와는 (연결 대상이 확정될 때까지) 분리.
    */
    npcs: [
      {
        id: "ruwata",
        archiveId: null,
        villageOnly: { reason: "마을/NPC 회의 시뮬레이션용 인물 프로필. 기록관 인물(person) Canon 항목 없음(회의용 임시 정보)" },
        name: "Ruwata",
        cssClass: "",
        x: 930, y: 510,
        /* 거주지: 작업장과 가장 가까운 빈터 주택. 기존 일과(작업장 기반)는 보존되며,
           귀가 일과는 다음 단계에서 연결한다. */
        home: "house-eastglade",
        job: "전통 악기 제작자",
        nameMeaning: "ruwa(물) + wata(나무)",
        personality: "신중하고 호기심이 많음",
        knowledge: "수랄라, 수타리",
        memory: "아직 저장된 기억 없음",
        status: "악기 제작 중",
        speechBubble: true
      },
      {
        id: "meira",
        archiveId: null,
        villageOnly: { reason: "마을/NPC 회의 시뮬레이션용 인물 프로필. 기록관 인물(person) Canon 항목 없음(회의용 임시 정보)" },
        name: "Meira",
        cssClass: "npc-meira",
        x: 300, y: 300,
        /* 거주지: 현 위치(서쪽 숲 가장자리)와 가장 가까운 나무가 주택.
           이동 일과 없음(기존 배치 보존) — 현재 위치에서 대기한다. */
        home: "house-westgrove",
        job: "직물 장인",
        nameMeaning: "임시 어원 메모만 있음 (공식 확정 아님)",
        personality: "꼼꼼하고 실용적이며, 자기 의견을 분명히 말함",
        knowledge: "직물 제작, 염색, 문양, 의복 문화",
        memory: "아직 저장된 기억 없음",
        status: "직물 작업 중",
        speechBubble: false
      },
      {
        id: "tarun",
        archiveId: null,
        villageOnly: { reason: "마을/NPC 회의 시뮬레이션용 인물 프로필. 기록관 인물(person) Canon 항목 없음(회의용 임시 정보)" },
        name: "Tarun",
        cssClass: "npc-tarun",
        x: 500, y: 560,
        /* 거주지: 강가 3채 중 가장 가까운 나무가 주택(임시 배치).
           이동 일과 없음(기존 배치 보존) — 강가 현재 위치에서 대기한다. */
        home: "house-westgrove",
        job: "강가 주민",
        nameMeaning: "tara(강) + -un (창작 어원 설정)",
        personality: "활발하고 직설적이며, 새로운 변화를 먼저 해 보려 함",
        knowledge: "강과 물가 생활, 계절 물때, 젊은 세대의 생활",
        memory: "아직 저장된 기억 없음",
        status: "마을을 살피는 중",
        speechBubble: false
      },
      {
        id: "raweran",
        archiveId: null,
        villageOnly: { reason: "마을/NPC 회의 시뮬레이션용 인물 프로필. 기록관 인물(person) Canon 항목 없음(회의용 임시 정보)" },
        name: "Raweran",
        cssClass: "npc-raweran",
        x: 730, y: 170,
        /* 거주지: 능선 주택(현 위치 바로 북동쪽). 이동 일과 없음(기존 배치 보존). */
        home: "house-northridge",
        job: "마을 장로",
        nameMeaning: "임시 어원 메모만 있음 (공식 확정 아님)",
        personality: "신중하고 이야기를 좋아하며, 필요하면 변화도 검토함",
        knowledge: "옛 관습, 전통, 역사, 구전 지식",
        memory: "아직 저장된 기억 없음",
        status: "이야기를 나누는 중",
        speechBubble: false
      },
      /* ---------- 신규 일반 주민 (주거 연결, AI 대화 미연결) ---------- */
      {
        id: "kalor",
        archiveId: null,
        villageOnly: { reason: "마을 시뮬레이션용 주민 프로필. 기록관 인물(person) Canon 항목 없음(마을 전용 임시 정보)" },
        name: "Kalor",
        cssClass: "npc-kalor",
        x: 888, y: 110,
        home: "house-northridge",
        job: "농부",
        nameMeaning: "임시 어원 메모만 있음 (공식 확정 아님)",
        personality: "성실하고 말수가 적음",
        knowledge: "밭일, 씨앗, 계절 농사",
        memory: "아직 저장된 기억 없음",
        status: "밭일 준비 중",
        speechBubble: false
      },
      {
        id: "yarima",
        archiveId: null,
        villageOnly: { reason: "마을 시뮬레이션용 주민 프로필. 기록관 인물(person) Canon 항목 없음(마을 전용 임시 정보)" },
        name: "Yarima",
        cssClass: "npc-yarima",
        x: 486, y: 255,
        home: "house-eastglade",
        job: "어부",
        nameMeaning: "임시 어원 메모만 있음 (공식 확정 아님)",
        personality: "침착하고 물때를 잘 읽음",
        knowledge: "낚시, 그물 손질, 강과 연못 물때",
        memory: "아직 저장된 기억 없음",
        status: "그물을 손질하는 중",
        speechBubble: false
      },
      {
        id: "niluna",
        archiveId: null,
        villageOnly: { reason: "마을 시뮬레이션용 주민 프로필. 기록관 인물(person) Canon 항목 없음(마을 전용 임시 정보)" },
        name: "Niluna",
        cssClass: "npc-niluna",
        x: 424, y: 320,
        home: "house-westgrove",
        job: "상인 보조",
        nameMeaning: "임시 어원 메모만 있음 (공식 확정 아님)",
        personality: "수다스럽고 부지런함",
        knowledge: "좌판 정리, 물품 계산, 시장 풍습",
        memory: "아직 저장된 기억 없음",
        status: "좌판을 준비하는 중",
        speechBubble: false
      },
      {
        id: "talu",
        archiveId: null,
        villageOnly: { reason: "마을 시뮬레이션용 주민 프로필. 기록관 인물(person) Canon 항목 없음(마을 전용 임시 정보)" },
        name: "Talu",
        cssClass: "npc-talu",
        x: 686, y: 300,
        home: "house-eastglade",
        job: "일반 주민",
        nameMeaning: "임시 어원 메모만 있음 (공식 확정 아님)",
        personality: "호기심 많고 동네 정경을 잘 살핌",
        knowledge: "마을 소식, 잡일, 광장 근황",
        memory: "아직 저장된 기억 없음",
        status: "마을을 거니는 중",
        speechBubble: false
      }
    ],

    /*
      NPC 하루 일과. start/end는 게임 내부 시각의 '분' 단위다.
      예: 6 * 60 = 06:00.

      일과 보유 주민(이동): 루와타(기존 일과 보존), kalor·yarima·niluna는
      집(house-* 현관)과 직업 활동 장소(밭·물가·좌판)를 오간다.
      대기 주민: talu만 거주지(house-eastglade)에 머무는 생활 일과(상태 문구만
      바뀌고 대거 이동은 없음). meira·tarun·raweran은 일과 없음 — 기존 배치를
      유지한 채 현 위치에서 대기한다.
      AI 대화·기억·회의 장치에는 연결되지 않는다.
    */
    schedules: {
      ruwata: [
        {
          id: "early_morning_warmup",
          period: "아침",
          start: 6 * 60,
          end: 9 * 60,
          destination: "workshop",
          status: "악기 제작을 준비 중",
          description: "Ruwata는 작업 도구를 정리하고 오늘 사용할 나무를 고르고 있습니다."
        },
        {
          id: "day_deep_work",
          period: "낮",
          start: 9 * 60,
          end: 15 * 60,
          destination: "workshop",
          status: "악기 제작 중",
          description: "Ruwata는 수랄라와 수타리의 음색을 세심하게 다듬고 있습니다."
        },
        {
          id: "afternoon_social",
          period: "낮",
          start: 15 * 60,
          end: 18 * 60,
          destination: "kalawa",
          status: "광장에서 주민들과 교류 중",
          description: "Ruwata는 kalawa 광장에서 악기 소리를 들려 주고 주민들과 이야기를 나눕니다."
        },
        {
          id: "evening_cleanup",
          period: "저녁",
          start: 18 * 60,
          end: 20 * 60,
          destination: "workshop",
          status: "작업장 정리 중",
          description: "Ruwata는 하루 동안 사용한 도구를 정리하고 나무를 정돈하고 있습니다."
        },
        {
          id: "night_rest",
          period: "밤",
          start: 20 * 60,
          end: 24 * 60,
          destination: "workshop",
          status: "휴식 중",
          description: "Ruwata는 작업장을 닫고 조용히 휴식하고 있습니다."
        },
        {
          id: "late_night_rest",
          period: "밤",
          start: 0,
          end: 6 * 60,
          destination: "workshop",
          status: "휴식 중",
          description: "Ruwata는 새벽이 오기 전까지 깊이 잠들어 있습니다."
        }
      ],

      /* 농부 Kalor: 북동 밭 ↔ 능선 주택 왕복 */
      kalor: [
        {
          id: "kalor_morning_leave",
          period: "아침",
          start: 6 * 60,
          end: 9 * 60,
          destination: "field-north",
          status: "밭으로 나가는 중",
          description: "Kalor는 호미와 씨앗 바구니를 챙겨 북동 밭으로 나갑니다."
        },
        {
          id: "kalor_day_farming",
          period: "낮",
          start: 9 * 60,
          end: 15 * 60,
          destination: "field-north",
          status: "밭일 중",
          description: "Kalor는 마을 북동 밭에서 잡초를 뽑고 곁을 갑니다."
        },
        {
          id: "kalor_afternoon_plaza",
          period: "낮",
          start: 15 * 60,
          end: 18 * 60,
          destination: "kalawa",
          status: "광장에서 쉬는 중",
          description: "Kalor는 광장 그늘에서 물을 마시며 주민들과 인사를 나눕니다."
        },
        {
          id: "kalor_evening_home",
          period: "저녁",
          start: 18 * 60,
          end: 20 * 60,
          destination: "house-northridge",
          status: "귀가하는 중",
          description: "Kalor는 농기를 정리하고 능선 주택으로 돌아갑니다."
        },
        {
          id: "kalor_night_rest",
          period: "밤",
          start: 20 * 60,
          end: 24 * 60,
          destination: "house-northridge",
          status: "휴식 중",
          description: "Kalor는 능선 주택에서 하루의 피로를 풉니다."
        },
        {
          id: "kalor_late_night_rest",
          period: "밤",
          start: 0,
          end: 6 * 60,
          destination: "house-northridge",
          status: "휴식 중",
          description: "Kalor는 새벽까지 잠들어 있습니다."
        }
      ],

      /* 어부 Yarima: 연못 물가 ↔ 빈터 주택 왕복 */
      yarima: [
        {
          id: "yarima_morning_net",
          period: "아침",
          start: 6 * 60,
          end: 9 * 60,
          destination: "riverbank",
          status: "그물 준비 중",
          description: "Yarima는 빈터 주택에서 그물을 챙겨 연못 물가로 나갑니다."
        },
        {
          id: "yarima_day_fishing",
          period: "낮",
          start: 9 * 60,
          end: 15 * 60,
          destination: "riverbank",
          status: "낚시 중",
          description: "Yarima는 연못 물가에서 낚시대를 드리고 그물을 점검합니다."
        },
        {
          id: "yarima_afternoon_fixing",
          period: "낮",
          start: 15 * 60,
          end: 18 * 60,
          destination: "riverbank",
          status: "그물 손질 중",
          description: "Yarima는 잡은 고기를 분류하고 찢어진 그물을 꿰매고 있습니다."
        },
        {
          id: "yarima_evening_home",
          period: "저녁",
          start: 18 * 60,
          end: 20 * 60,
          destination: "house-eastglade",
          status: "귀가하는 중",
          description: "Yarima는 물가를 정리하고 빈터 주택으로 돌아갑니다."
        },
        {
          id: "yarima_night_rest",
          period: "밤",
          start: 20 * 60,
          end: 24 * 60,
          destination: "house-eastglade",
          status: "휴식 중",
          description: "Yarima는 빈터 주택에서 조용히 잠을 준비합니다."
        },
        {
          id: "yarima_late_night_rest",
          period: "밤",
          start: 0,
          end: 6 * 60,
          destination: "house-eastglade",
          status: "휴식 중",
          description: "Yarima는 새벽까지 깊이 잠들어 있습니다."
        }
      ],

      /* 상인 보조 Niluna: 시장 앞 좌판 ↔ 나무가 주택 왕복 */
      niluna: [
        {
          id: "niluna_morning_open",
          period: "아침",
          start: 6 * 60,
          end: 9 * 60,
          destination: "market-front",
          status: "좌판 준비 중",
          description: "Niluna는 나무가 주택에서 나와 시장 앞 좌판을 폅니다."
        },
        {
          id: "niluna_day_selling",
          period: "낮",
          start: 9 * 60,
          end: 15 * 60,
          destination: "market-front",
          status: "좌판 보는 중",
          description: "Niluna는 시장 앞에서 과일과 곡식을 좌판에 늘어 놓고 부릅니다."
        },
        {
          id: "niluna_afternoon_plaza",
          period: "낮",
          start: 15 * 60,
          end: 18 * 60,
          destination: "kalawa",
          status: "수금과 인사 중",
          description: "Niluna는 광장을 돌며 거래 물품을 확인하고 주민들과 이야기합니다."
        },
        {
          id: "niluna_evening_home",
          period: "저녁",
          start: 18 * 60,
          end: 20 * 60,
          destination: "house-westgrove",
          status: "귀가하는 중",
          description: "Niluna는 좌판을 거두고 남은 물품을 나무가 주택으로 옮깁니다."
        },
        {
          id: "niluna_night_rest",
          period: "밤",
          start: 20 * 60,
          end: 24 * 60,
          destination: "house-westgrove",
          status: "휴식 중",
          description: "Niluna는 나무가 주택에서 다음 날 좌판을 계산합니다."
        },
        {
          id: "niluna_late_night_rest",
          period: "밤",
          start: 0,
          end: 6 * 60,
          destination: "house-westgrove",
          status: "휴식 중",
          description: "Niluna는 새벽까지 잠들어 있습니다."
        }
      ],

      /* 일반 주민 Talu: 빈터 주택(거주지) 주변 대기 — 대거 이동 없이 마당 생활만 반복 */
      talu: [
        {
          id: "talu_tidy_yard",
          period: "아침",
          start: 6 * 60,
          end: 9 * 60,
          destination: "house-eastglade",
          status: "마당을 쓸는 중",
          description: "Talu는 빈터 주택 마당을 쓸고 물통을 채워 둡니다."
        },
        {
          id: "talu_fix_fence",
          period: "낮",
          start: 9 * 60,
          end: 15 * 60,
          destination: "house-eastglade",
          status: "울타리를 보수하는 중",
          description: "Talu는 빈터 주택 울타리를 보수하고 처마 밑 잡동사니를 정리합니다."
        },
        {
          id: "talu_air_clothes",
          period: "낮",
          start: 15 * 60,
          end: 18 * 60,
          destination: "house-eastglade",
          status: "빨래를 개는 중",
          description: "Talu는 빈터 주택 처마에 널었던 빨래를 개고 냄비를 닦습니다."
        },
        {
          id: "talu_evening_home",
          period: "저녁",
          start: 18 * 60,
          end: 20 * 60,
          destination: "house-eastglade",
          status: "문 앞에서 시장기 확인 중",
          description: "Talu는 빈터 주택 문 앞에서 저녁 거리를 살피고 불을 준비합니다."
        },
        {
          id: "talu_night_rest",
          period: "밤",
          start: 20 * 60,
          end: 24 * 60,
          destination: "house-eastglade",
          status: "휴식 중",
          description: "Talu는 빈터 주택에서 밤을 보냅니다."
        },
        {
          id: "talu_late_night_rest",
          period: "밤",
          start: 0,
          end: 6 * 60,
          destination: "house-eastglade",
          status: "휴식 중",
          description: "Talu는 새벽까지 잠들어 있습니다."
        }
      ]
    }
  };

  // P2-1: 객체 레지스트리 (archiveId / villageOnly 메타 조회)
  function collectRegistry() {
    var list = [];
    function add(obj, kind) {
      if (!obj || !obj.id) return;
      if (obj.archiveId === undefined && !obj.villageOnly) return;
      list.push({
        id: obj.id,
        kind: kind,
        name: obj.name || obj.label || obj.id,
        archiveId: obj.archiveId || null,
        villageOnly: obj.villageOnly || null
      });
    }
    if (world.plaza) add(world.plaza, 'plaza');
    (world.buildings || []).forEach(function (b) { add(b, 'building'); });
    (world.houses || []).forEach(function (h) { add(h, 'house'); });
    Object.keys(world.places || {}).forEach(function (k) { add(world.places[k], 'place-marker'); });
    ((world.terrain && world.terrain.features) || []).forEach(function (f) { add(f, 'terrain'); });
    (world.paths || []).forEach(function (p) { add(p, 'path'); });
    (world.grounds || []).forEach(function (s) { add(s, 'ground'); });
    (world.npcs || []).forEach(function (n) { add(n, 'npc'); });
    return list;
  }

  var _registryCache = null;
  world.getRegistry = function () {
    if (!_registryCache) _registryCache = collectRegistry();
    return _registryCache.slice();
  };
  world.getById = function (id) {
    var reg = world.getRegistry();
    for (var i = 0; i < reg.length; i++) if (reg[i].id === id) return reg[i];
    return null;
  };
  world.getWorldObjectById = function (id) {
    if (world.plaza && world.plaza.id === id) return world.plaza;
    var pools = [].concat(world.buildings || [], world.houses || [], world.paths || [], world.grounds || [], world.npcs || [], ((world.terrain && world.terrain.features) || []));
    for (var i = 0; i < pools.length; i++) if (pools[i] && pools[i].id === id) return pools[i];
    if (world.places && world.places[id]) return world.places[id];
    return null;
  };

  var api = world;
  global.NyekoraVillageWorld = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
