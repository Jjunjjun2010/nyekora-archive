/*
  니에코라 마을 - 임시 NPC 회의 엔진

  - 외부 AI/API를 호출하지 않는 규칙 기반 시뮬레이터다.
  - 회의 참석 NPC의 직업·지식·성격에 따라 서로 다른 관점의 의견을 만든다.
  - 결과는 항상 "Proposal"이며 공식 설정(Canon)으로 자동 승인하지 않는다.
  - 이 파일은 기록관 데이터(localStorage["nyekora-archive:v1:db"])를 수정하지 않는다.
  - 브라우저와 테스트(Node)에서 함께 쓸 수 있도록 UMD 형태로 노출한다.
*/
(function (global) {
  "use strict";

  var ENGINE_VERSION = "rules-v1";
  var REPORT_NOTICE = "이 보고서는 NPC 회의 시뮬레이션 결과이며 공식 설정이 아닙니다. 기록관에는 Proposal 상태로만 저장됩니다.";
  var MAX_TURNS = 80;

  var STATUS_LABEL = {
    Canon: "확정",
    Proposal: "제안",
    Unknown: "미확인",
    Conflict: "충돌",
    Rejected: "거부"
  };

  var STOPWORDS = {
    "회의": true, "주제": true, "메모": true, "대한": true, "관한": true,
    "대해": true, "관해": true, "어떻게": true, "무엇": true, "우리": true,
    "그리고": true, "하지만": true, "그런데": true, "있는": true, "없는": true,
    "한다": true, "하면": true, "해서": true, "것": true, "등": true,
    "좀": true, "더": true, "수": true, "있는지": true, "없는지": true
  };

  var PARTICLE_SUFFIXES = [
    "으로부터", "로부터", "에서는", "에게서", "이라고", "라고",
    "에서", "에게", "으로", "부터", "까지", "이랑", "이란", "이나",
    "이에요", "인가요", "일까요", "이야", "예요", "인가", "일까",
    "는데", "지만", "네요", "랑", "나", "보다", "처럼", "만큼",
    "이요", "야", "죠", "요",
    "의", "은", "는", "이", "가", "을", "를", "에", "로", "와", "과", "도", "만"
  ];

  var DOMAIN_TERMS = {
    clothing: ["옷감", "의복", "직물", "천", "염색", "문양", "바느질", "장신구", "복식", "제복", "상복", "혼례복", "매듭", "베", "원단"],
    music: ["악기", "음악", "소리", "노래", "수랄라", "수타리", "연주", "현악", "관악", "리듬", "선율", "소리결", "북소리"],
    river: ["강가", "강물", "강변", "강줄기", "물가", "물길", "수위", "물때", "홍수", "나루", "나루터", "어업", "습지", "조수"],
    history: ["역사", "전통", "관습", "구전", "옛", "기록", "장로", "의례", "의식", "기념", "세대", "옛날", "이야기", "옛이야기", "유래"],
    society: ["사회", "규칙", "계급", "신분", "마을", "공동체", "교육", "역할", "분쟁", "합의", "주민", "정치", "행사", "관계", "구성원", "출신", "혈통", "차별", "세습", "동화", "소속", "책임", "기여", "약속", "공동체 약속", "나가족", "지상", "지하세계"],
    architecture: ["건물", "건축", "광장", "하랏", "사원", "집", "지붕", "목재", "구조", "공간", "기둥", "배치"],
    language: ["언어", "문자", "단어", "이름", "작명", "명명", "성씨", "호칭", "표기", "발음", "문법", "수로라", "어휘", "작명법", "지명"],
    trade: ["시장", "교역", "거래", "가격", "물건", "상인", "운반", "생산", "분배", "장사", "품목"],
    food: ["음식", "요리", "식사", "곡식", "과일", "저장", "조리", "식량", "밥"],
    ritual: ["축제", "제사", "결혼", "장례", "가면", "춤", "기념일", "제단", "의식"],
    monument: ["기념물", "기념", "조각", "석상", "동상", "기념비", "상", "추모", "기림", "탑", "비석", "상징물", "건국시조", "시조"],
    military: ["군사", "방위", "병사", "군인", "무력", "전쟁", "평화", "방어", "공격", "군대", "수비", "경계", "초소", "요새", "성곽", "요새화"],
    martial: ["무술", "무예", "전통 신체", "실랏", "무에타이", "격투", "체술", "신체훈련", "무도", "무예수련"],
    weapon: ["무기", "도구", "창", "작살", "단검", "부채", "활", "화살", "칼", "검", "창술", "검술", "무장", "무장해제", "호신"],
    warhistory: ["전쟁", "평화", "역사", "전승", "건국", "나가", "가루다", "과거", "옛날", "전투", "전사"],
    symbol: ["상징", "의례", "축성", "신성", "문화적 역할", "상징물", "의식", "전통 의식"]
  };

  var DOMAIN_LABEL = {
    clothing: "의복·직물",
    music: "음악·악기",
    river: "강·물가",
    history: "역사·구전",
    society: "사회·관습",
    architecture: "건축·공간",
    language: "언어·문자",
    trade: "교역·생활",
    food: "음식·생활",
    ritual: "의례·축제",
    monument: "기념물·조각",
    military: "군사·방위",
    martial: "무술·신체문화",
    weapon: "무기·도구",
    warhistory: "전쟁·평화 역사",
    symbol: "상징·의례"
  };

  var CATEGORY_BY_DOMAIN = {
    clothing: "clothing",
    music: "music",
    history: "history",
    society: "society",
    architecture: "architecture",
    language: "language",
    river: "society",
    trade: "society",
    food: "society",
    ritual: "society",
    monument: "society",
    military: "society",
    martial: "society",
    weapon: "society",
    warhistory: "society",
    symbol: "society"
  };

  var CHANGE_WORDS = ["새", "새로운", "변화", "확장", "도입", "축제", "개방", "실험", "개혁", "젊은", "외부", "교류", "증가", "허용", "시작", "새롭게", "지양", "지향", "폐지", "금지", "없애", "약화", "선언", "마련", "시도", "제안", "무장", "도입", "배치", "창설", "결성"];
  var CAUTION_WORDS = ["위험", "규칙", "전통", "폐쇄", "되돌", "갈등", "분쟁", "논란", "손실", "축소", "급하", "조심", "우려", "전투", "공격", "침략", "살상", "무력"];

  var ROLE_ANGLES = {
    ruwata: {
      music: "악기도 나무가 마르는 시간에 따라 소리가 달라지니, 서두르면 결이 흐트러집니다.",
      craft: "재료를 다루는 일은 손에 익는 시간이 필요합니다.",
      society: "마을의 소리는 사람들이 모이는 방식과도 이어집니다.",
      default: "악기를 다룰 때처럼, 작은 차이를 먼저 확인하는 편이 좋습니다."
    },
    meira: {
      clothing: "직물은 염색과 문양, 계절별 착용 방식까지 함께 봐야 합니다.",
      river: "물가에서 쓰는 천은 젖었을 때 무게와 마찰이 달라집니다.",
      history: "옷에 남은 문양은 지난 세대의 이야기를 품고 있습니다.",
      society: "옷은 사람이 어떤 자리에 서는지를 드러내는 일이기도 합니다.",
      default: "천은 작은 견본으로 먼저 확인하면 실패를 줄일 수 있습니다."
    },
    tarun: {
      river: "강은 계절마다 길이 바뀌고, 물가의 일은 발놀림부터 다릅니다.",
      society: "젊은 세대는 새 방식을 빨리 익히지만, 그만큼 어른들의 경고를 들어야 합니다.",
      trade: "물건은 사람이 오가는 길을 따라 움직입니다.",
      clothing: "강가에서는 옷이 마르는 속도도 생활의 일부입니다.",
      default: "말로만 정하기보다 현장에서 한 번 해 보는 게 빠릅니다."
    },
    raweran: {
      history: "구전에는 같은 일을 겪은 사람들의 대응이 남아 있습니다.",
      society: "관습은 한 사람이 정하는 것이 아니라 여러 세대가 견디며 만든 것입니다.",
      ritual: "의례의 순서에는 공동체가 기억하는 약속이 담겨 있습니다.",
      architecture: "오래된 건물의 배치는 당시 사람들이 무엇을 중요하게 여겼는지 보여 줍니다.",
      default: "지금의 결정이 나중에 어떻게 설명될지도 함께 생각해야 합니다."
    }
  };

  var NPC_EXPERTISE = {
    ruwata: ["music", "ritual", "military", "symbol"],
    meira: ["clothing", "monument", "weapon", "military"],
    tarun: ["society", "military", "weapon"],
    raweran: ["history", "religion", "warhistory", "symbol"]
  };

  function npcExpertiseMatch(npcId, lens) {
    var expertise = NPC_EXPERTISE[npcId] || [];
    return expertise.indexOf(lens) !== -1 || expertise.indexOf("default") !== -1;
  }

  function npcGeneralResidentAngle(npcId, lens) {
    var byNpc = {
      ruwata: "저는 악기를 만드는 장인이니, 이 안건이 마을의 소리나 일상 풍경에 어떤 영향을 줄지 주민의 입장에서 생각해 봅니다.",
      meira: "저는 직물 장인이니, 이 안건이 주민들이 실제로 입거나 쓰는 옷과 직결되는지, 주민의 입장에서 생각해 봅니다.",
      tarun: "저는 이 분야에 대해 전문적인 지식을 가진 건 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 어떻게 느끼고 쓸지 먼저 묻고 싶습니다.",
      raweran: "저는 이 분야에 대한 전문 지식은 부족합니다. 마을 장로로서, 이 안건이 기존 관습과 어떻게 연결되는지 주민의 관점에서 묻고 싶습니다."
    };
    return byNpc[npcId] || "이 안건은 제 전문 분야가 아니어서, 주민의 일반적인 관점에서 지켜보겠습니다.";
  }

  function npcExpertiseAngle(npcId, lens) {
    var byLens = {
      music: {
        ruwata: "사원이나 의례에서 음악과 악기가 어떤 역할을 할 수 있는지, 소리의 전통을 먼저 살피는 편이 좋습니다.",
        meira: "음악과 악기는 저의 전문 분야가 아니어서, 직물 장인으로서 주민의 입장에서 지켜보겠습니다.",
        tarun: "음악과 악기는 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 사람들이 실제로 접하고 즐길 수 있을지 묻고 싶습니다.",
        raweran: "음악과 악기는 제 전문 분야가 아닙니다. 마을 장로로서, 의례와 소리의 전통이 관습과 어떻게 연결되는지 묻고 싶습니다."
      },
      military: {
        ruwata: "군사 활동에서 사용되는 신호와 악기, 전통 의례의 소리를 먼저 살피는 편이 좋습니다.",
        meira: "군사와 방위는 저의 전문 분야가 아닙니다. 직물 장인으로서, 병사들의 복식과 활동에 적합한 직물과 장식을 주민의 입장에서 묻고 싶습니다.",
        tarun: "강과 수상 생활에서의 방위 및 주민의 관점에서, 일반 주민들이 군사 활동을 어떻게 바라보는지 묻고 싶습니다.",
        raweran: "군사와 방위는 제 전문 분야가 아닙니다. 마을 장로로서, 과거 건국 전승과 나가·가루다 관련 역사, 방위 관습을 주민의 관점에서 묻고 싶습니다."
      },
      martial: {
        ruwata: "무술과 전통 신체문화는 저의 전문 분야가 아닙니다. 악기 제작자로서, 무술 연습 시 쓰이는 소리와 리듬의 전통을 주민의 입장에서 묻고 싶습니다.",
        meira: "무술과 전통 신체문화는 저의 전문 분야가 아닙니다. 직물 장인으로서, 무술 수련 시 병사들이 입는 옷과 직물의 실용성을 주민의 입장에서 묻고 싶습니다.",
        tarun: "무술과 전통 신체문화는 저의 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 무술을 어떻게 접하고 배울지 묻고 싶습니다.",
        raweran: "무술과 전통 신체문화는 저의 전문 분야가 아닙니다. 마을 장로로서, 무술이 전승과 관습과 어떻게 연결되는지 주민의 관점에서 묻고 싶습니다."
      },
      weapon: {
        ruwata: "무기와 도구는 저의 전문 분야가 아닙니다. 악기 제작자로서, 무기와 도구가 마을의 소리와 풍경에 미치는 영향을 주민의 입장에서 묻고 싶습니다.",
        meira: "무기와 도구는 저의 전문 분야가 아닙니다. 직물 장인으로서, 병사들이 무기를 휴대할 때 입는 복식과 장식을 주민의 입장에서 묻고 싶습니다.",
        tarun: "무기와 도구는 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 무기와 도구를 어떻게 보는지 묻고 싶습니다.",
        raweran: "무기와 도구는 저의 전문 분야가 아닙니다. 마을 장로로서, 무기와 도구가 전승과 관습과 어떻게 연결되는지 주민의 관점에서 묻고 싶습니다."
      },
      warhistory: {
        ruwata: "전쟁과 평화의 역사는 저의 전문 분야가 아닙니다. 악기 제작자로서, 전쟁과 평화 시 쓰이는 소리와 악기 전통을 주민의 입장에서 묻고 싶습니다.",
        meira: "전쟁과 평화의 역사는 저의 전문 분야가 아닙니다. 직물 장인으로서, 전쟁과 평화 시 병사들이 입는 옷과 천의 관점에서 주민의 입장을 묻고 싶습니다.",
        tarun: "전쟁과 평화의 역사는 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 전쟁과 평화를 어떻게 기억하는지 묻고 싶습니다.",
        raweran: "전쟁과 평화의 역사, 과거 건국 전승과 나가·가루다 관련 역사를 구전과 함께 살피는 편이 좋습니다."
      },
      symbol: {
        ruwata: "군사적 상징과 의례는 저의 전문 분야가 아닙니다. 악기 제작자로서, 군사 의례에서 쓰이는 소리와 악기 전통을 주민의 입장에서 묻고 싶습니다.",
        meira: "군사적 상징과 의례는 저의 전문 분야가 아닙니다. 직물 장인으로서, 군사 의례에서 쓰이는 옷과 천의 관점에서 주민의 입장을 묻고 싶습니다.",
        tarun: "군사적 상징과 의례는 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 군사적 상징과 의례를 어떻게 보는지 묻고 싶습니다.",
        raweran: "군사적 상징과 의례는 저의 전문 분야가 아닙니다. 마을 장로로서, 군사적 상징과 의례가 전승과 관습과 어떻게 연결되는지 주민의 관점에서 묻고 싶습니다."
      },
      ritual: {
        ruwata: "의례에서 쓰이는 소리와 악기 전통을 먼저 살피는 편이 좋습니다.",
        meira: "의례는 제 전문 분야가 아닙니다. 직물 장인으로서, 의례에서 쓰이는 옷과 천의 관점에서 주민의 입장을 묻고 싶습니다.",
        tarun: "의례는 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 의례에 어떻게 참여할지 묻고 싶습니다.",
        raweran: "의례의 순서에는 공동체가 기억하는 약속이 담겨 있습니다."
      },
      clothing: {
        ruwata: "의복과 직물은 제 전문 분야가 아닙니다. 악기 제작자로서, 마을의 소리와 풍경 측면에서 주민의 입장을 묻고 싶습니다.",
        meira: "직물은 염색과 문양, 계절별 착용 방식까지 함께 봐야 합니다.",
        tarun: "의복과 직물은 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 사람들이 실제로 입을 옷을 먼저 묻고 싶습니다.",
        raweran: "의복과 직물은 제 전문 분야가 아닙니다. 마을 장로로서, 옷차림이 관습과 어떻게 연결되는지 묻고 싶습니다."
      },
      monument: {
        ruwata: "기념물과 조각은 제 전문 분야가 아닙니다. 악기 제작자로서, 마을의 소리와 풍경 측면에서 주민의 입장을 묻고 싶습니다.",
        meira: "석상에 표현될 복식과 문양을 살피는 편이 좋습니다. 직물 장인으로서, 복식이 관습과 어떻게 연결되는지 묻고 싶습니다.",
        tarun: "기념물과 조각은 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 기념물을 어떻게 찾고 읽을지 묻고 싶습니다.",
        raweran: "기념물과 조각은 제 전문 분야가 아닙니다. 마을 장로로서, 기념물이 전승과 관습과 어떻게 연결되는지 묻고 싶습니다."
      },
      history: {
        ruwata: "역사와 구전은 제 전문 분야가 아닙니다. 악기 제작자로서, 마을의 소리와 풍경 측면에서 주민의 입장을 묻고 싶습니다.",
        meira: "역사와 구전은 제 전문 분야가 아닙니다. 직물 장인으로서, 옷과 무늬에 남은 지난 세대의 흔적을 주민의 입장에서 묻고 싶습니다.",
        tarun: "역사와 구전은 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 젊은 세대가 실제로 기억하는 방식을 먼저 묻고 싶습니다.",
        raweran: "구전에는 같은 일을 겪은 사람들의 대응이 남아 있습니다."
      },
      religion: {
        ruwata: "종교와 신앙은 제 전문 분야가 아닙니다. 악기 제작자로서, 마을의 소리와 풍경 측면에서 주민의 입장을 묻고 싶습니다.",
        meira: "종교와 신앙은 제 전문 분야가 아닙니다. 직물 장인으로서, 의례에서 쓰이는 옷과 천의 관점에서 주민의 입장을 묻고 싶습니다.",
        tarun: "종교와 신앙은 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 신앙 공간을 어떻게 이용할지 묻고 싶습니다.",
        raweran: "의례의 순서에는 공동체가 기억하는 약속이 담겨 있습니다."
      },
      architecture: {
        ruwata: "건축과 공간은 제 전문 분야가 아닙니다. 악기 제작자로서, 마을의 소리와 풍경 측면에서 주민의 입장을 묻고 싶습니다.",
        meira: "건축과 공간은 제 전문 분야가 아닙니다. 직물 장인으로서, 건물 안에서 쓰이는 옷과 천의 관점에서 주민의 입장을 묻고 싶습니다.",
        tarun: "건축과 공간은 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 공간을 어떻게 방문하고 이용할지 묻고 싶습니다.",
        raweran: "오래된 건물의 배치는 당시 사람들이 무엇을 중요하게 여겼는지 보여 줍니다."
      },
      naming: {
        ruwata: "이름은 노래와 이야기로 남으니, 누가 누구를 어떻게 부르는지부터 봐야 합니다.",
        meira: "이름과 호칭은 사람이 어떤 자리에 서는지, 어떤 소속으로 보이는지를 드러냅니다.",
        tarun: "젊은 세대가 실제로 이름과 호칭을 어떻게 쓰는지부터 드러납니다.",
        raweran: "작명과 호칭에는 세대가 지켜 온 뜻과 순서가 남아 있습니다."
      },
      society: {
        ruwata: "사람들이 모이고 부르는 방식은 마을의 결을 만듭니다.",
        meira: "규칙은 사람들이 실제로 받아들이는 방식이 아니면 오래가지 못합니다.",
        tarun: "젊은 세대가 실제로 지키는 것이 곧 관습이 됩니다.",
        raweran: "관습은 한 사람이 정하는 것이 아니라 여러 세대가 견디며 만든 것입니다."
      }
    };
    var lensTable = byLens[lens];
    if (lensTable && lensTable[npcId]) return lensTable[npcId];
    return npcGeneralResidentAngle(npcId, lens);
  }

  var ROLE_PROPOSALS = {
    ruwata: {
      support: { point: "작은 시험 제작과 소리·재료 확인", themes: ["small-test", "craft-check"] },
      cautious: { point: "재료·쓰임 비교 뒤 결정", themes: ["record-compare", "craft-check"] },
      conditional: { point: "시험 범위와 되돌릴 조건 합의", themes: ["scope-rollback", "record-compare"] }
    },
    meira: {
      support: { point: "견본 천과 염색·문양 시험", themes: ["small-test", "dye-pattern"] },
      cautious: { point: "기존 염색·문양 기록 우선", themes: ["record-compare", "dye-pattern"] },
      conditional: { point: "쓸 옷감과 문양, 제작자 지정", themes: ["scope-rollback", "dye-pattern"] }
    },
    tarun: {
      support: { point: "현장에서 빠른 시범과 조건 확인", themes: ["small-test", "safety-check"] },
      cautious: { point: "안전 규칙과 익숙한 사람 동행", themes: ["safety-check", "scope-rollback"] },
      conditional: { point: "일시·장소·동행자 확정", themes: ["scope-rollback", "safety-check"] }
    },
    raweran: {
      support: { point: "구전·기록과 함께 작은 시험", themes: ["small-test", "intergenerational"] },
      cautious: { point: "관습·구전 대조와 범위 제한", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "관습과의 연결 및 기록 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  var THEME_LABEL = {
    "small-test": "작은 범위에서 먼저 시험하자",
    "record-compare": "기존 기록·관습과 비교하자",
    "craft-check": "재료·쓰임·제작 조건을 확인하자",
    "safety-check": "현장 조건과 안전을 확인하자",
    "scope-rollback": "적용 범위와 되돌릴 조건을 정하자",
    "intergenerational": "세대 간 설명과 기록을 남기자",
    "dye-pattern": "염색·문양의 쓰임을 먼저 확인하자",
    "naming-trial": "작명·호칭을 작은 범위에서 시험하자",
    "naming-record": "기존 이름·호칭 기록을 대조하자",
    "social-check": "당사자와 세대의 반응을 확인하자",
    "guardrail": "차별·특권이 되살아나지 않을 장치를 두자",
    "memo-check": "메모의 미정·가안 항목을 먼저 확인하자"
  };

  var TOPIC_ANGLES = {
    naming: {
      ruwata: "이름은 노래와 이야기로 남으니, 누가 누구를 어떻게 부르는지부터 봐야 합니다.",
      meira: "이름과 호칭은 사람이 어떤 자리에 서는지, 어떤 소속으로 보이는지를 드러냅니다.",
      tarun: "젊은 세대가 실제로 이름과 호칭을 어떻게 쓰는지부터 드러납니다.",
      raweran: "작명과 호칭에는 세대가 지켜 온 뜻과 순서가 남아 있습니다."
    },
    language: {
      ruwata: "언어는 소리의 결이 있고, 이름은 그 결이 굳어진 형태입니다.",
      meira: "글자와 이름은 사람들이 서로를 알아보는 표지가 됩니다.",
      tarun: "말은 현장에서 먼저 쓰이고, 쓰이는 쪽이 기준을 바꿉니다.",
      raweran: "말과 이름에는 세대가 기억해 온 순서가 남아 있습니다."
    },
    society: {
      ruwata: "사람들이 모이고 부르는 방식은 마을의 결을 만듭니다.",
      meira: "규칙은 사람들이 실제로 받아들이는 방식이 아니면 오래가지 못합니다.",
      tarun: "젊은 세대가 실제로 지키는 것이 곧 관습이 됩니다.",
      raweran: "관습은 한 사람이 정하는 것이 아니라 여러 세대가 견디며 만든 것입니다."
    },
    history: {
      ruwata: "이야기는 소리로 남고, 기억은 반복해서 불릴 때 남습니다.",
      meira: "옷과 무늬에도 지난 세대의 선택이 남습니다.",
      tarun: "젊은 사람들은 기록보다 먼저 살아 있는 경험을 기억합니다.",
      raweran: "구전에는 같은 일을 겪은 사람들의 대응이 남아 있습니다."
    },
    architecture: {
      ruwata: "건축과 공간은 제 전문 분야가 아니지만, 마을의 소리와 풍경 측면에서 주민의 입장을 묻고 싶습니다.",
      meira: "건축과 공간은 제 전문 분야가 아니지만, 건물 안에서 쓰이는 옷과 천의 관점에서 주민의 입장을 묻고 싶습니다.",
      tarun: "일반 주민들이 공간을 어떻게 방문하고 이용할지, 접근성과 생활 편의를 먼저 묻고 싶습니다.",
      raweran: "오래된 건물의 배치는 당시 사람들이 무엇을 중요하게 여겼는지 보여 줍니다."
    },
    religion: {
      ruwata: "종교와 신앙은 제 전문 분야가 아니지만, 의례에서 쓰이는 소리와 악기 전통을 주민의 입장에서 묻고 싶습니다.",
      meira: "종교와 신앙은 제 전문 분야가 아니지만, 의례에서 쓰이는 옷과 천의 관점에서 주민의 입장을 묻고 싶습니다.",
      tarun: "일반 주민들이 신앙 공간을 어떻게 이용할지, 젊은 세대의 관점에서 묻고 싶습니다.",
      raweran: "의례의 순서에는 공동체가 기억하는 약속이 담겨 있습니다."
    },
    monument: {
      ruwata: "기념물과 조각은 제 전문 분야가 아니지만, 마을의 소리와 풍경 측면에서 주민의 입장을 묻고 싶습니다.",
      meira: "석상에 표현될 복식과 문양을 살피는 편이 좋습니다. 직물 장인으로서, 복식이 관습과 어떻게 연결되는지 묻고 싶습니다.",
      tarun: "일반 주민들이 기념물을 어떻게 찾고 읽을지, 젊은 세대의 관점에서 묻고 싶습니다.",
      raweran: "기념물과 조각은 제 전문 분야가 아니지만, 마을 장로로서 전승과 관습과의 연결을 묻고 싶습니다."
    },
    clothing: {
      ruwata: "의복과 직물은 제 전문 분야가 아니지만, 마을의 소리와 풍경 측면에서 주민의 입장을 묻고 싶습니다.",
      meira: "직물은 염색과 문양, 계절별 착용 방식까지 함께 봐야 합니다.",
      tarun: "사람들이 실제로 입을 옷을 먼저 묻고 싶습니다. 젊은 주민의 입장에서 실용성을 따져 보고 싶습니다.",
      raweran: "의복과 직물은 제 전문 분야가 아니지만, 마을 장로로서 옷차림이 관습과 어떻게 연결되는지 묻고 싶습니다."
    },
    music: {
      ruwata: "사원이나 의례에서 음악과 악기가 어떤 역할을 할 수 있는지, 소리의 전통을 먼저 살피는 편이 좋습니다.",
      meira: "음악과 악기는 제 전문 분야가 아니지만, 직물 장인으로서 주민의 입장에서 지켜보겠습니다.",
      tarun: "사람들이 실제로 접하고 즐길 수 있을지, 젊은 주민의 관점에서 묻고 싶습니다.",
      raweran: "음악과 악기는 제 전문 분야가 아니지만, 마을 장로로서 의례와 소리의 전통이 관습과 어떻게 연결되는지 묻고 싶습니다."
    },
    military: {
      ruwata: "군사 활동에서 사용되는 신호와 악기, 전통 의례의 소리를 먼저 살피는 편이 좋습니다.",
      meira: "군사와 방위는 저의 전문 분야가 아니지만, 직물 장인으로서 병사들의 복식과 활동에 적합한 직물과 장식을 주민의 입장에서 묻고 싶습니다.",
      tarun: "강과 수상 생활에서의 방위 및 주민의 관점에서, 일반 주민들이 군사 활동을 어떻게 바라보는지 묻고 싶습니다.",
      raweran: "군사와 방위는 저의 전문 분야가 아니지만, 마을 장로로서 과거 건국 전승과 나가·가루다 관련 역사, 방위 관습을 주민의 관점에서 묻고 싶습니다."
    },
    martial: {
      ruwata: "무술과 전통 신체문화는 저의 전문 분야가 아닙니다. 악기 제작자로서, 무술 연습 시 쓰이는 소리와 리듬의 전통을 주민의 입장에서 묻고 싶습니다.",
      meira: "무술과 전통 신체문화는 저의 전문 분야가 아닙니다. 직물 장인으로서, 무술 수련 시 병사들이 입는 옷과 직물의 실용성을 주민의 입장에서 묻고 싶습니다.",
      tarun: "무술과 전통 신체문화는 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 무술을 어떻게 접하고 배울지 묻고 싶습니다.",
      raweran: "무술과 전통 신체문화는 제 전문 분야가 아닙니다. 마을 장로로서, 무술이 전승과 관습과 어떻게 연결되는지 주민의 관점에서 묻고 싶습니다."
    },
    weapon: {
      ruwata: "무기와 도구는 저의 전문 분야가 아닙니다. 악기 제작자로서, 무기와 도구가 마을의 소리와 풍경에 미치는 영향을 주민의 입장에서 묻고 싶습니다.",
      meira: "무기와 도구는 저의 전문 분야가 아닙니다. 직물 장인으로서, 병사들이 무기를 휴대할 때 입는 복식과 장식을 주민의 입장에서 묻고 싶습니다.",
      tarun: "무기와 도구는 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 무기와 도구를 어떻게 보는지 묻고 싶습니다.",
      raweran: "무기와 도구는 저의 전문 분야가 아닙니다. 마을 장로로서, 무기와 도구가 전승과 관습과 어떻게 연결되는지 주민의 관점에서 묻고 싶습니다."
    },
    warhistory: {
      ruwata: "전쟁과 평화의 역사는 저의 전문 분야가 아닙니다. 악기 제작자로서, 전쟁과 평화 시 쓰이는 소리와 악기 전통을 주민의 입장에서 묻고 싶습니다.",
      meira: "전쟁과 평화의 역사는 저의 전문 분야가 아닙니다. 직물 장인으로서, 전쟁과 평화 시 병사들이 입는 옷과 천의 관점에서 주민의 입장을 묻고 싶습니다.",
      tarun: "전쟁과 평화의 역사는 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 전쟁과 평화를 어떻게 기억하는지 묻고 싶습니다.",
      raweran: "전쟁과 평화의 역사, 과거 건국 전승과 나가·가루다 관련 역사를 구전과 함께 살피는 편이 좋습니다."
    },
    symbol: {
      ruwata: "군사적 상징과 의례는 저의 전문 분야가 아닙니다. 악기 제작자로서, 군사 의례에서 쓰이는 소리와 악기 전통을 주민의 입장에서 묻고 싶습니다.",
      meira: "군사적 상징과 의례는 저의 전문 분야가 아닙니다. 직물 장인으로서, 군사 의례에서 쓰이는 옷과 천의 관점에서 주민의 입장을 묻고 싶습니다.",
      tarun: "군사적 상징과 의례는 제 전문 분야가 아닙니다. 젊은 주민의 입장에서, 일반 주민들이 군사적 상징과 의례를 어떻게 보는지 묻고 싶습니다.",
      raweran: "군사적 상징과 의례는 저의 전문 분야가 아닙니다. 마을 장로로서, 군사적 상징과 의례가 전승과 관습과 어떻게 연결되는지 주민의 관점에서 묻고 싶습니다."
    }
  };

  var GENERAL_ANGLES = {
    ruwata: "작은 차이를 먼저 확인하고, 사람들의 반응을 듣는 편이 좋습니다.",
    meira: "사람들이 실제로 쓰고 받아들이는 방식을 먼저 봐야 합니다.",
    tarun: "말로만 정하기보다 현장에서 한 번 해 보는 편이 빠릅니다.",
    raweran: "지금의 결정이 나중에 어떻게 설명될지도 함께 생각해야 합니다."
  };

  var TOPIC_PROPOSALS = {
    naming: {
      ruwata: {
        support: { point: "이름과 호칭이 불리는 방식을 작은 범위에서 시험", themes: ["naming-trial", "naming-record"] },
        cautious: { point: "이름·호칭의 기록과 구전을 먼저 대조", themes: ["naming-record", "social-check"] },
        conditional: { point: "작명 규칙과 예외 범위를 먼저 합의", themes: ["guardrail", "naming-record"] }
      },
      meira: {
        support: { point: "새 호칭이 사람을 드러내는 방식을 견본으로 확인", themes: ["naming-trial", "social-check"] },
        cautious: { point: "기존 호칭과 계급·옷차림 신호의 차이를 먼저 조사", themes: ["naming-record", "guardrail"] },
        conditional: { point: "호칭을 쓸 범위와 대상을 먼저 확정", themes: ["scope-rollback", "social-check"] }
      },
      tarun: {
        support: { point: "젊은 세대가 실제로 쓰는 호칭을 현장에서 조사", themes: ["naming-trial", "social-check"] },
        cautious: { point: "혼란이 생기는 상황부터 확인", themes: ["social-check", "guardrail"] },
        conditional: { point: "시험 대상과 사용 기간을 먼저 합의", themes: ["naming-trial", "guardrail"] }
      },
      raweran: {
        support: { point: "구전 작명 관습과 함께 작은 시험 진행", themes: ["naming-trial", "naming-record"] },
        cautious: { point: "기존 작명·성씨 관습과 대조", themes: ["naming-record", "guardrail"] },
        conditional: { point: "관습과의 연결과 기록 남기기", themes: ["naming-record", "social-check"] }
      }
    },
    society: {
      ruwata: {
        support: { point: "작은 집단에서 먼저 시험해 보기", themes: ["small-test", "social-check"] },
        cautious: { point: "기존 합의와 충돌하는 지점을 먼저 조사", themes: ["record-compare", "social-check"] },
        conditional: { point: "적용 범위와 되돌릴 조건을 먼저 합의", themes: ["scope-rollback", "social-check"] }
      },
      meira: {
        support: { point: "사람들이 받아들이는 방식을 견본으로 확인", themes: ["small-test", "social-check"] },
        cautious: { point: "부담이 큰 집단부터 의견을 모으기", themes: ["social-check", "record-compare"] },
        conditional: { point: "적용 대상과 예외를 먼저 확정", themes: ["scope-rollback", "social-check"] }
      },
      tarun: {
        support: { point: "젊은 세대와 현장에서 먼저 시험", themes: ["small-test", "social-check"] },
        cautious: { point: "현장에서 혼란이 생기는 지점을 먼저 확인", themes: ["social-check", "safety-check"] },
        conditional: { point: "대상·장소·기간을 먼저 합의", themes: ["scope-rollback", "social-check"] }
      },
      raweran: {
        support: { point: "구전과 기록을 함께 보며 작게 시험", themes: ["small-test", "intergenerational"] },
        cautious: { point: "기존 관습과의 충돌을 대조", themes: ["record-compare", "scope-rollback"] },
        conditional: { point: "관습과의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
      }
    }
  };

  TOPIC_PROPOSALS.architecture = {
    ruwata: {
      support: { point: "건축이 마을의 소리와 풍경에 미치는 영향을 주민의 입장에서 살피기", themes: ["craft-check", "social-check"] },
      cautious: { point: "건축 결정이 기존 마을 분위기와 어떻게 다른지 비교하기", themes: ["record-compare", "social-check"] },
      conditional: { point: "건축 범위와 소음·혼잡 문제를 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    meira: {
      support: { point: "건물 안에서 쓰이는 옷과 천의 방식을 먼저 확인하기", themes: ["dye-pattern", "social-check"] },
      cautious: { point: "건축 결정이 의복 문화에 미치는 부담을 먼저 조사하기", themes: ["record-compare", "guardrail"] },
      conditional: { point: "건축 범위와 예외를 먼저 확정하기", themes: ["scope-rollback", "social-check"] }
    },
    tarun: {
      support: { point: "일반 주민들이 공간을 어떻게 방문하고 이용할지 현장에서 조사하기", themes: ["social-check", "safety-check"] },
      cautious: { point: "공간 이용 시 혼란이 생기는 지점을 먼저 확인하기", themes: ["social-check", "safety-check"] },
      conditional: { point: "방문 대상·장소·기간을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    raweran: {
      support: { point: "건축이 관습과 세대 간 합의에 미치는 영향을 구전과 함께 살피기", themes: ["intergenerational", "record-compare"] },
      cautious: { point: "기존 건물 배치와 전통의 충돌을 대조하기", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "건축과 관습의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  TOPIC_PROPOSALS.religion = {
    ruwata: {
      support: { point: "의례에서 쓰이는 소리와 악기 전통을 먼저 살피기", themes: ["craft-check", "intergenerational"] },
      cautious: { point: "종교 결정이 마을의 소리 전통과 어떻게 다른지 비교하기", themes: ["record-compare", "intergenerational"] },
      conditional: { point: "의례 범위와 소리 기준을 먼저 합의하기", themes: ["scope-rollback", "intergenerational"] }
    },
    meira: {
      support: { point: "의례에서 쓰이는 옷과 천의 방식을 먼저 확인하기", themes: ["dye-pattern", "social-check"] },
      cautious: { point: "종교 결정이 의복 문화에 미치는 부담을 먼저 조사하기", themes: ["record-compare", "guardrail"] },
      conditional: { point: "의례 범위와 예외를 먼저 확정하기", themes: ["scope-rollback", "social-check"] }
    },
    tarun: {
      support: { point: "일반 주민들이 신앙 공간을 어떻게 이용할지 현장에서 조사하기", themes: ["social-check", "safety-check"] },
      cautious: { point: "신앙 공간 이용 시 혼란이 생기는 지점을 먼저 확인하기", themes: ["social-check", "safety-check"] },
      conditional: { point: "이용 대상·장소·기간을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    raweran: {
      support: { point: "의례 순서와 공동체의 기억을 구전과 함께 살피기", themes: ["intergenerational", "record-compare"] },
      cautious: { point: "기존 종교 관습과의 충돌을 대조하기", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "의례와 관습의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  TOPIC_PROPOSALS.monument = {
    ruwata: {
      support: { point: "기념물이 마을의 소리와 풍경에 미치는 영향을 주민의 입장에서 살피기", themes: ["craft-check", "social-check"] },
      cautious: { point: "기념물 설치가 기존 마을 분위기와 어떻게 다른지 비교하기", themes: ["record-compare", "social-check"] },
      conditional: { point: "기념물 범위와 유지보수 조건을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    meira: {
      support: { point: "석상에 표현될 복식과 문양을 먼저 확인하기", themes: ["dye-pattern", "social-check"] },
      cautious: { point: "기념물 결정이 의복 문화에 미치는 부담을 먼저 조사하기", themes: ["record-compare", "guardrail"] },
      conditional: { point: "기념물 범위와 예외를 먼저 확정하기", themes: ["scope-rollback", "social-check"] }
    },
    tarun: {
      support: { point: "일반 주민들이 기념물을 어떻게 찾고 읽을지 현장에서 조사하기", themes: ["social-check", "safety-check"] },
      cautious: { point: "기념물 이용 시 혼란이 생기는 지점을 먼저 확인하기", themes: ["social-check", "safety-check"] },
      conditional: { point: "기념물 방문 대상·장소·기간을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    raweran: {
      support: { point: "기념물과 전승·관습의 연결을 구전과 함께 살피기", themes: ["intergenerational", "record-compare"] },
      cautious: { point: "기존 기념물 관습과의 충돌을 대조하기", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "기념물과 관습의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  TOPIC_PROPOSALS.clothing = {
    ruwata: {
      support: { point: "의복이 마을의 소리와 풍경에 미치는 영향을 주민의 입장에서 살피기", themes: ["craft-check", "social-check"] },
      cautious: { point: "의복 결정이 기존 마을 분위기와 어떻게 다른지 비교하기", themes: ["record-compare", "social-check"] },
      conditional: { point: "의복 범위와 계절 예외를 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    meira: {
      support: { point: "직물, 염색, 문양, 계절별 착용 방식을 먼저 확인하기", themes: ["dye-pattern", "social-check"] },
      cautious: { point: "기존 의복과 계급·옷차림 신호의 차이를 먼저 조사하기", themes: ["naming-record", "guardrail"] },
      conditional: { point: "의복 범위와 대상을 먼저 확정하기", themes: ["scope-rollback", "social-check"] }
    },
    tarun: {
      support: { point: "사람들이 실제로 입을 옷을 젊은 세대 관점에서 조사하기", themes: ["social-check", "safety-check"] },
      cautious: { point: "의복 착용 시 혼란이 생기는 지점을 먼저 확인하기", themes: ["social-check", "safety-check"] },
      conditional: { point: "의복 대상·계절·기간을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    raweran: {
      support: { point: "의복과 관습·세대 간 합의의 연결을 구전과 함께 살피기", themes: ["intergenerational", "record-compare"] },
      cautious: { point: "기존 옷차림 관습과의 충돌을 대조하기", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "의복과 관습의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  TOPIC_PROPOSALS.music = {
    ruwata: {
      support: { point: "사원이나 의례에서 음악과 악기의 역할을 먼저 살피기", themes: ["craft-check", "intergenerational"] },
      cautious: { point: "음악 결정이 기존 소리 전통과 어떻게 다른지 비교하기", themes: ["record-compare", "intergenerational"] },
      conditional: { point: "음악 범위와 소리 기준을 먼저 합의하기", themes: ["scope-rollback", "intergenerational"] }
    },
    meira: {
      support: { point: "음악과 악기가 주민 생활에 미치는 영향을 먼저 확인하기", themes: ["social-check", "craft-check"] },
      cautious: { point: "음악 결정이 직물·의복 문화에 미치는 부담을 먼저 조사하기", themes: ["record-compare", "guardrail"] },
      conditional: { point: "음악 범위와 예외를 먼저 확정하기", themes: ["scope-rollback", "social-check"] }
    },
    tarun: {
      support: { point: "사람들이 실제로 접하고 즐기는 음악과 악기를 현장에서 조사하기", themes: ["social-check", "safety-check"] },
      cautious: { point: "음악 이용 시 혼란이 생기는 지점을 먼저 확인하기", themes: ["social-check", "safety-check"] },
      conditional: { point: "음악 대상·장소·기간을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    raweran: {
      support: { point: "음악과 소리 전통이 관습과 연결되는 방식을 구전과 함께 살피기", themes: ["intergenerational", "record-compare"] },
      cautious: { point: "기존 음악 관습과의 충돌을 대조하기", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "음악과 관습의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  TOPIC_PROPOSALS.military = {
    ruwata: {
      support: { point: "군사 활동에서 쓰이는 신호와 악기, 의례의 소리를 먼저 살피기", themes: ["craft-check", "intergenerational"] },
      cautious: { point: "군사 결정이 기존 소리 전통과 어떻게 다른지 비교하기", themes: ["record-compare", "intergenerational"] },
      conditional: { point: "군사 활동 범위와 소리 기준을 먼저 합의하기", themes: ["scope-rollback", "intergenerational"] }
    },
    meira: {
      support: { point: "병사들의 복식과 활동에 적합한 직물과 장식을 먼저 확인하기", themes: ["dye-pattern", "social-check"] },
      cautious: { point: "군사 결정이 의복 문화에 미치는 부담을 먼저 조사하기", themes: ["record-compare", "guardrail"] },
      conditional: { point: "군사 활동 범위와 예외를 먼저 확정하기", themes: ["scope-rollback", "social-check"] }
    },
    tarun: {
      support: { point: "강과 수상 생활에서의 방위 및 주민의 관점을 현장에서 조사하기", themes: ["social-check", "safety-check"] },
      cautious: { point: "군사 활동 시 혼란이 생기는 지점을 먼저 확인하기", themes: ["social-check", "safety-check"] },
      conditional: { point: "군사 활동 대상·장소·기간을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    raweran: {
      support: { point: "과거 건국 전승과 나가·가루다 관련 역사, 방위 관습을 구전과 함께 살피기", themes: ["intergenerational", "record-compare"] },
      cautious: { point: "기존 군사 관습과의 충돌을 대조하기", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "군사 활동과 관습의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  TOPIC_PROPOSALS.martial = {
    ruwata: {
      support: { point: "무술 연습 시 쓰이는 소리와 리듬의 전통을 먼저 살피기", themes: ["craft-check", "intergenerational"] },
      cautious: { point: "무술 결정이 기존 소리 전통과 어떻게 다른지 비교하기", themes: ["record-compare", "intergenerational"] },
      conditional: { point: "무술 수련 범위와 소리 기준을 먼저 합의하기", themes: ["scope-rollback", "intergenerational"] }
    },
    meira: {
      support: { point: "무술 수련 시 병사들이 입는 옷과 직물의 실용성을 먼저 확인하기", themes: ["dye-pattern", "social-check"] },
      cautious: { point: "무술 결정이 의복 문화에 미치는 부담을 먼저 조사하기", themes: ["record-compare", "guardrail"] },
      conditional: { point: "무술 수련 범위와 예외를 먼저 확정하기", themes: ["scope-rollback", "social-check"] }
    },
    tarun: {
      support: { point: "일반 주민들이 무술을 어떻게 접하고 배울지 현장에서 조사하기", themes: ["social-check", "safety-check"] },
      cautious: { point: "무술 수련 시 혼란이 생기는 지점을 먼저 확인하기", themes: ["social-check", "safety-check"] },
      conditional: { point: "무술 수련 대상·장소·기간을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    raweran: {
      support: { point: "무술이 전승과 관습과 연결되는 방식을 구전과 함께 살피기", themes: ["intergenerational", "record-compare"] },
      cautious: { point: "기존 무술 관습과의 충돌을 대조하기", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "무술과 관습의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  TOPIC_PROPOSALS.weapon = {
    ruwata: {
      support: { point: "무기와 도구가 마을의 소리와 풍경에 미치는 영향을 주민의 입장에서 살피기", themes: ["craft-check", "social-check"] },
      cautious: { point: "무기와 도구 결정이 기존 마을 분위기와 어떻게 다른지 비교하기", themes: ["record-compare", "social-check"] },
      conditional: { point: "무기와 도구 범위와 유지보수 조건을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    meira: {
      support: { point: "병사들이 무기를 휴대할 때 입는 복식과 장식을 먼저 확인하기", themes: ["dye-pattern", "social-check"] },
      cautious: { point: "무기와 도구 결정이 의복 문화에 미치는 부담을 먼저 조사하기", themes: ["record-compare", "guardrail"] },
      conditional: { point: "무기와 도구 범위와 예외를 먼저 확정하기", themes: ["scope-rollback", "social-check"] }
    },
    tarun: {
      support: { point: "일반 주민들이 무기와 도구를 어떻게 보는지 현장에서 조사하기", themes: ["social-check", "safety-check"] },
      cautious: { point: "무기와 도구 사용 시 혼란이 생기는 지점을 먼저 확인하기", themes: ["social-check", "safety-check"] },
      conditional: { point: "무기와 도구 사용 대상·장소·기간을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    raweran: {
      support: { point: "무기와 도구가 전승과 관습과 연결되는 방식을 구전과 함께 살피기", themes: ["intergenerational", "record-compare"] },
      cautious: { point: "기존 무기와 도구 관습과의 충돌을 대조하기", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "무기와 도구와 관습의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  TOPIC_PROPOSALS.warhistory = {
    ruwata: {
      support: { point: "전쟁과 평화 시 쓰이는 소리와 악기 전통을 먼저 살피기", themes: ["craft-check", "intergenerational"] },
      cautious: { point: "전쟁과 평화 결정이 기존 소리 전통과 어떻게 다른지 비교하기", themes: ["record-compare", "intergenerational"] },
      conditional: { point: "전쟁과 평화 범위와 소리 기준을 먼저 합의하기", themes: ["scope-rollback", "intergenerational"] }
    },
    meira: {
      support: { point: "전쟁과 평화 시 병사들이 입는 옷과 천의 방식을 먼저 확인하기", themes: ["dye-pattern", "social-check"] },
      cautious: { point: "전쟁과 평화 결정이 의복 문화에 미치는 부담을 먼저 조사하기", themes: ["record-compare", "guardrail"] },
      conditional: { point: "전쟁과 평화 범위와 예외를 먼저 확정하기", themes: ["scope-rollback", "social-check"] }
    },
    tarun: {
      support: { point: "일반 주민들이 전쟁과 평화를 어떻게 기억하는지 현장에서 조사하기", themes: ["social-check", "safety-check"] },
      cautious: { point: "전쟁과 평화 논의 시 혼란이 생기는 지점을 먼저 확인하기", themes: ["social-check", "safety-check"] },
      conditional: { point: "전쟁과 평화 대상·장소·기간을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    raweran: {
      support: { point: "과거 건국 전승과 나가·가루다 관련 역사를 구전과 함께 살피기", themes: ["intergenerational", "record-compare"] },
      cautious: { point: "기존 전쟁과 평화 관습과의 충돌을 대조하기", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "전쟁과 평화와 관습의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  TOPIC_PROPOSALS.symbol = {
    ruwata: {
      support: { point: "군사 의례에서 쓰이는 소리와 악기 전통을 먼저 살피기", themes: ["craft-check", "intergenerational"] },
      cautious: { point: "군사적 상징 결정이 기존 소리 전통과 어떻게 다른지 비교하기", themes: ["record-compare", "intergenerational"] },
      conditional: { point: "군사적 상징 범위와 소리 기준을 먼저 합의하기", themes: ["scope-rollback", "intergenerational"] }
    },
    meira: {
      support: { point: "군사 의례에서 쓰이는 옷과 천의 방식을 먼저 확인하기", themes: ["dye-pattern", "social-check"] },
      cautious: { point: "군사적 상징 결정이 의복 문화에 미치는 부담을 먼저 조사하기", themes: ["record-compare", "guardrail"] },
      conditional: { point: "군사적 상징 범위와 예외를 먼저 확정하기", themes: ["scope-rollback", "social-check"] }
    },
    tarun: {
      support: { point: "일반 주민들이 군사적 상징과 의례를 어떻게 보는지 현장에서 조사하기", themes: ["social-check", "safety-check"] },
      cautious: { point: "군사적 상징과 의례 시 혼란이 생기는 지점을 먼저 확인하기", themes: ["social-check", "safety-check"] },
      conditional: { point: "군사적 상징과 의례 대상·장소·기간을 먼저 합의하기", themes: ["scope-rollback", "social-check"] }
    },
    raweran: {
      support: { point: "군사적 상징과 의례가 전승과 관습과 연결되는 방식을 구전과 함께 살피기", themes: ["intergenerational", "record-compare"] },
      cautious: { point: "기존 군사적 상징과 의례 관습과의 충돌을 대조하기", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "군사적 상징과 의례와 관습의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  TOPIC_PROPOSALS.language = TOPIC_PROPOSALS.naming;
  TOPIC_PROPOSALS.history = TOPIC_PROPOSALS.society;

  var GENERAL_PROPOSALS = {
    ruwata: {
      support: { point: "작은 범위에서 먼저 시험", themes: ["small-test", "scope-rollback"] },
      cautious: { point: "기존 기록과 차이부터 비교", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "적용 범위와 되돌릴 조건 확정", themes: ["scope-rollback", "record-compare"] }
    },
    meira: {
      support: { point: "사람들이 실제로 받아들이는 방식을 견본으로 확인", themes: ["small-test", "social-check"] },
      cautious: { point: "부담이 큰 사람들의 의견을 먼저 모으기", themes: ["social-check", "record-compare"] },
      conditional: { point: "적용 대상과 예외를 먼저 확정", themes: ["scope-rollback", "social-check"] }
    },
    tarun: {
      support: { point: "현장에서 짧게 시험하고 반응 모으기", themes: ["small-test", "social-check"] },
      cautious: { point: "혼란이 생기는 상황부터 확인", themes: ["social-check", "safety-check"] },
      conditional: { point: "일시·대상·장소를 먼저 합의", themes: ["scope-rollback", "social-check"] }
    },
    raweran: {
      support: { point: "구전과 기록을 함께 보며 작게 시험", themes: ["small-test", "intergenerational"] },
      cautious: { point: "기존 관습과의 차이 대조", themes: ["record-compare", "scope-rollback"] },
      conditional: { point: "관습과의 연결을 기록으로 남기기", themes: ["intergenerational", "record-compare"] }
    }
  };

  var LENS_CONCERNS = {
    naming: {
      ruwata: "이름이 노래와 기록으로 남는 방식",
      meira: "사람들이 새 호칭을 받아들이는 방식",
      tarun: "젊은 세대가 실제로 쓰는 호칭",
      raweran: "작명·호칭의 기존 관습"
    },
    society: {
      ruwata: "규칙이 사람들 사이의 거리를 어떻게 바꾸는지",
      meira: "규칙이 사람들의 자리를 어떻게 드러내는지",
      tarun: "젊은 세대가 실제로 받아들이는지",
      raweran: "기존 관습과 세대 간 합의"
    },
    history: {
      ruwata: "이야기가 기록되고 불리는 방식",
      meira: "옛 방식이 남긴 문양과 생활의 흔적",
      tarun: "젊은 세대가 실제로 기억하는 방식",
      raweran: "구전과 현행 관습의 차이"
    },
    architecture: {
      ruwata: "건축이 마을의 소리와 풍경에 미치는 영향",
      meira: "건물 안에서 쓰이는 옷과 천의 방식",
      tarun: "일반 주민들이 공간을 방문하고 이용하는 방식",
      raweran: "건물 배치와 전승·관습의 연결"
    },
    religion: {
      ruwata: "의례에서 쓰이는 소리와 악기 전통",
      meira: "의례에서 쓰이는 옷과 천의 방식",
      tarun: "일반 주민들이 신앙 공간을 이용하는 방식",
      raweran: "의례 순서와 공동체의 기억"
    },
    monument: {
      ruwata: "기념물이 마을의 소리와 풍경에 미치는 영향",
      meira: "석상에 표현될 복식과 문양",
      tarun: "일반 주민들이 기념물을 찾고 읽는 방식",
      raweran: "기념물과 전승·관습의 연결"
    },
    clothing: {
      ruwata: "의복이 마을의 소리와 풍경에 미치는 영향",
      meira: "직물, 염색, 문양, 계절별 착용 방식",
      tarun: "사람들이 실제로 입을 옷과 실용성",
      raweran: "옷차림이 관습과 세대 간 합의에 미치는 영향"
    },
    music: {
      ruwata: "사원이나 의례에서 음악과 악기의 역할",
      meira: "음악과 악기가 주민 생활에 미치는 영향",
      tarun: "사람들이 실제로 접하고 즐기는 음악과 악기",
      raweran: "음악과 소리 전통이 관습과 연결되는 방식"
    },
    military: {
      ruwata: "군사 활동에서 쓰이는 신호와 악기, 의례의 소리",
      meira: "병사들의 복식과 활동에 적합한 직물과 장식",
      tarun: "강과 수상 생활에서의 방위 및 주민의 관점",
      raweran: "과거 건국 전승과 나가·가루다 관련 역사, 방위 관습"
    },
    martial: {
      ruwata: "무술 연습 시 쓰이는 소리와 리듬의 전통",
      meira: "무술 수련 시 병사들이 입는 옷과 직물의 실용성",
      tarun: "일반 주민들이 무술을 어떻게 접하고 배우는 방식",
      raweran: "무술이 전승과 관습과 연결되는 방식"
    },
    weapon: {
      ruwata: "무기와 도구가 마을의 소리와 풍경에 미치는 영향",
      meira: "병사들이 무기를 휴대할 때 입는 복식과 장식",
      tarun: "일반 주민들이 무기와 도구를 바라보는 방식",
      raweran: "무기와 도구가 전승과 관습과 연결되는 방식"
    },
    warhistory: {
      ruwata: "전쟁과 평화 시 쓰이는 소리와 악기 전통",
      meira: "전쟁과 평화 시 병사들이 입는 옷과 천의 방식",
      tarun: "일반 주민들이 전쟁과 평화를 기억하는 방식",
      raweran: "과거 건국 전승과 나가·가루다 관련 역사, 구전"
    },
    symbol: {
      ruwata: "군사 의례에서 쓰이는 소리와 악기 전통",
      meira: "군사 의례에서 쓰이는 옷과 천의 방식",
      tarun: "일반 주민들이 군사적 상징과 의례를 바라보는 방식",
      raweran: "군사적 상징과 의례가 전승과 관습과 연결되는 방식"
    }
  };

  var GENERAL_CONCERNS = {
    ruwata: "시험 결과가 사람들에게 남기는 변화",
    meira: "사람들이 실제로 받아들이는 방식",
    tarun: "현장에서 드러나는 반응과 혼란",
    raweran: "기존 관습과 세대 간 합의"
  };

  var MEMO_RESEARCH = [
    { match: /성씨|작명|호칭|성씨를/, item: "성씨를 쓰지 않을 때 개인 식별과 호칭을 어떻게 할지" },
    { match: /혈통|출신/, item: "혈통·출신 표지가 차별이나 세습 특권의 근거가 된 구체적 사례" },
    { match: /나가족/, item: "나가족의 감찰·중재·추방 또는 복권 권한의 근거와 한계" },
    { match: /동화/, item: "동화가 자발적 합의였는지 제도적 강제였는지 보여 주는 기록" },
    { match: /지상|지구/, item: "‘지상’ 표현과 지하세계 인식이 작명·사회 원리에 미치는 영향" },
    { match: /차별|세습|특권/, item: "출신 표지를 금지하지 않았을 때 생길 차별·세습 특권의 위험" },
    { match: /군사|방위|병사|군인/, item: "군사·방위 체계가 기존 마을 관습과 어떻게 연결되는지" },
    { match: /무술|무예/, item: "무술과 전통 신체문화가 전승과 관습과 연결되는 방식" },
    { match: /무기|도구|창|작살|단검|부채/, item: "무기와 도구가 마을의 소리와 풍경, 문화적 역할에 미치는 영향" },
    { match: /전쟁|평화/, item: "전쟁과 평화의 역사, 과거 건국 전승과 나가·가루다 관련 역사" },
    { match: /상징|의례/, item: "군사적 상징과 의례가 전승과 관습과 연결되는 방식" }
  ];

  var OPINION_TEMPLATES = {
    ruwata: {
      support: [
        "저는 찬성합니다. ‘{focus}’ 안건은 {angle} {memoElement} 기록에 남는 방식과 사람들의 반응을 함께 살펴보면 좋겠습니다. {lore}",
        "좋은 시도라고 봅니다. ‘{focus}’ 안건은 서두르기보다, 사람들이 실제로 받아들이는 방식을 먼저 익힐 시간이 필요합니다. {angle} {memoElement} {lore}"
      ],
      cautious: [
        "지금은 조금 더 지켜보는 편이 좋겠습니다. ‘{focus}’ 안건은 겉으로 보이는 것보다 사람들이 어떻게 이해하고 쓰는지가 중요합니다. {angle} {memoElement} {lore}",
        "서두르면 나중에 고치기 어려운 부분이 생깁니다. ‘{focus}’ 안건이 기존 방식과 어떻게 다른지부터 비교해 봐야 합니다. {angle} {memoElement} {lore}"
      ],
      conditional: [
        "찬성도 반대도 하기 전에 조건을 정하고 싶습니다. ‘{focus}’ 안건을 어디까지 살필지, 잘못됐을 때 어떻게 되돌릴지 먼저 합의하면 좋겠습니다. {angle} {memoElement} {lore}"
      ]
    },
    meira: {
      support: [
        "저는 해 볼 만하다고 봅니다. ‘{focus}’ 안건은 결국 사람들이 서로를 어떻게 부르고 드러내는지와 이어집니다. {angle} {memoElement} {lore}",
        "찬성합니다. ‘{focus}’ 안건이 겉모습뿐 아니라 실제 쓰임에서도 맞는지 알 수 있습니다. {angle} {memoElement} {lore}"
      ],
      cautious: [
        "조금 서두르는 느낌입니다. ‘{focus}’ 안건을 다루려면 기존 관습과 사람들의 실제 반응부터 기록해 두어야 합니다. {angle} {memoElement} {lore}",
        "저는 지금은 조건을 더 분명히 하자는 쪽입니다. ‘{focus}’ 안건이 실제 생활에 어떤 부담을 주는지 모른 채 넓히면 다시 고치기 어렵습니다. {angle} {memoElement} {lore}"
      ],
      conditional: [
        "쓸 범위와 대상을 먼저 정하면 찬성할 수 있습니다. ‘{focus}’ 안건을 누가, 어디서, 어떻게 적용할지 정해야 합니다. {angle} {memoElement} {lore}"
      ]
    },
    tarun: {
      support: [
        "저는 해 보자는 쪽입니다. ‘{focus}’ 안건은 젊은 사람들이 먼저 겪어 보는 쪽이 빠릅니다. {angle} {memoElement} {lore}",
        "해 봅시다. ‘{focus}’ 안건은 현장에서 사람들이 어떻게 받아들이는지 봐야 압니다. {angle} {memoElement} {lore}"
      ],
      cautious: [
        "솔직히 지금은 조금 위험해 보입니다. ‘{focus}’ 안건이 현장에서 바로 통하기에는 준비가 덜 됐어요. {angle} {memoElement} {lore}",
        "저도 새로움을 좋아하지만 이번 건은 준비가 덜 됐습니다. ‘{focus}’에 필요한 사람과 합의가 정해지지 않았어요. {angle} {memoElement} {lore}"
      ],
      conditional: [
        "조건만 맞으면 저는 바로 나설 수 있습니다. ‘{focus}’ 안건을 언제, 어디서, 누구와 함께할지 정해 주세요. {angle} {memoElement} {lore}"
      ]
    },
    raweran: {
      support: [
        "옛이야기에도 비슷한 시도가 있었습니다. ‘{focus}’ 안건을 새로 시작하더라도, 마을이 기억하는 이름과 순서를 함께 적어 두면 후대가 덜 헷갈릴 겁니다. {angle} {memoElement} {lore}",
        "지금 필요한 변화라면 피하지 말아야 합니다. 다만 ‘{focus}’ 안건이 기존 관습과 어떻게 이어지는지 설명할 수 있어야 합니다. {angle} {memoElement} {lore}"
      ],
      cautious: [
        "급하게 바꾸면 나중에 설명하기 어려워집니다. ‘{focus}’ 안건은 지금의 관습과 어떻게 이어지는지부터 구전 기록과 대조해 봐야 합니다. {angle} {memoElement} {lore}",
        "저는 전통을 그대로 두자고만 말하지 않습니다. 다만 ‘{focus}’ 안건을 넓히기 전에, 이전에 비슷한 일로 손해 본 사람이 있었는지부터 살펴야 합니다. {angle} {memoElement} {lore}"
      ],
      conditional: [
        "저는 조건과 기록을 함께 남긴다면 검토할 수 있습니다. ‘{focus}’ 안건이 어떤 관습과 이어지고, 무엇을 바꾸는지 분명히 적어 주세요. {angle} {memoElement} {lore}"
      ]
    }
  };

  var DEBATE_TEMPLATES = {
    ruwata: {
      agree: "{target}의 말에 동의합니다. 특히 ‘{keyPoint}’ 부분은 저도 중요하게 봅니다. {angle} 다만 {myConcern} 부분은 시험 조건에 넣어 두면 좋겠습니다.",
      partial: "{target}의 걱정은 이해합니다. 다만 ‘{keyPoint}’만으로는 {myConcern} 부분을 놓칠 수 있습니다. 저는 {myPoint} 쪽을 먼저 확인하고 싶습니다. {angle}",
      disagree: "저는 {target}와 조금 다르게 봅니다. ‘{keyPoint}’보다 먼저 {myPoint} 작업을 정해야 합니다. 그래야 뒤에 {myConcern} 부분이 생기지 않습니다. {angle}"
    },
    meira: {
      agree: "{target}의 말에 동의합니다. ‘{keyPoint}’는 옷과 생활에도 그대로 이어지는 문제입니다. {angle} 다만 {myConcern} 부분을 확인 항목에 넣어야 실제로 쓸 수 있습니다.",
      partial: "{target}의 방향은 이해합니다. 그래도 ‘{keyPoint}’만으로는 {myConcern} 부분이 빠집니다. 저는 {myPoint} 작업을 먼저 정하자고 말하고 싶습니다. {angle}",
      disagree: "저는 {target}와 다르게 봅니다. ‘{keyPoint}’보다 {myConcern} 부분을 먼저 확인해야 합니다. 그래야 {myPoint} 작업을 해도 나중에 되돌리기 쉽습니다. {angle}"
    },
    tarun: {
      agree: "맞는 말입니다. ‘{keyPoint}’는 현장에서 바로 확인할 수 있습니다. {angle} 다만 {myConcern} 부분은 제가 먼저 살펴보겠습니다.",
      partial: "{target}의 걱정도 알겠습니다. 그런데 ‘{keyPoint}’만 보면 현장의 속도를 놓칩니다. 저는 {myPoint} 작업을 먼저 해 보고, {myConcern} 부분은 함께 확인하자는 쪽입니다. {angle}",
      disagree: "저는 {target}와 생각이 다릅니다. ‘{keyPoint}’를 기다리기보다 {myPoint} 작업을 먼저 해 봐야 합니다. {myConcern} 부분은 그 과정에서 확인하면 됩니다. {angle}"
    },
    raweran: {
      agree: "{target}의 말에 동의합니다. ‘{keyPoint}’는 기록으로 남길 가치가 있습니다. {angle} 다만 {myConcern} 부분은 함께 적어 두어야 나중에 설명할 수 있습니다.",
      partial: "{target}의 뜻은 알겠습니다. 다만 ‘{keyPoint}’만으로는 {myConcern} 부분이 빠질 수 있습니다. 저는 {myPoint} 작업을 함께 남기자는 쪽입니다. {angle}",
      disagree: "저는 {target}와 조금 다르게 봅니다. ‘{keyPoint}’보다 먼저 {myConcern} 부분을 확인해야 합니다. 그래야 {myPoint} 작업이 나중에 문제가 되지 않습니다. {angle}"
    }
  };

  var USER_REACTIONS = {
    ruwata: "그 부분을 시험 조건에 넣고 싶습니다. 특히 {concern} 부분을 함께 보면 좋겠습니다.",
    meira: "그 의견이면 사람들이 실제로 어떻게 받아들이는지부터 확인해야겠습니다. {concern} 부분도 확인 항목에 넣겠습니다.",
    tarun: "좋습니다. 그러면 현장에서 바로 확인할 수 있는 항목부터 정하죠. {concern} 부분은 제가 먼저 살펴보겠습니다.",
    raweran: "그 말씀도 기록에 남겨야겠습니다. {concern} 부분이 기존 관습과 어떻게 이어지는지 함께 적어 두죠."
  };

  function safeText(value) {
    return value == null ? "" : String(value);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function normalize(text) {
    return safeText(text)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function unique(list) {
    var seen = {};
    var out = [];
    (list || []).forEach(function (item) {
      var value = safeText(item).trim();
      if (!value || seen[value]) return;
      seen[value] = true;
      out.push(value);
    });
    return out;
  }

  function stripParticle(word) {
    for (var i = 0; i < PARTICLE_SUFFIXES.length; i += 1) {
      var suffix = PARTICLE_SUFFIXES[i];
      if (word.length - suffix.length >= 2 && word.slice(-suffix.length) === suffix) {
        return word.slice(0, -suffix.length);
      }
    }
    return word;
  }

  function tokenize(text) {
    var normalized = normalize(text);
    if (!normalized) return [];
    var words = normalized.split(" ");
    var out = [];

    words.forEach(function (word) {
      if (!word) return;
      out.push(word);
      var stripped = stripParticle(word);
      if (stripped !== word && stripped.length >= 2) out.push(stripped);
      var second = stripParticle(stripped);
      if (second !== stripped && second.length >= 2) out.push(second);
    });

    return unique(out);
  }

  function tokenFrequency(text) {
    var counts = {};
    tokenize(text).forEach(function (token) {
      if (token.length < 2 || STOPWORDS[token]) return;
      counts[token] = (counts[token] || 0) + 1;
    });
    return counts;
  }

  function splitSentences(text) {
    return safeText(text)
      .split(/[\n\r]+|[.!?。]+/)
      .map(function (item) { return item.replace(/\s+/g, " ").trim(); })
      .filter(function (item) { return item.length >= 4; });
  }

  function isMemoStatusLine(value) {
    return /^(확정|가안|미정|보류|미결정)$/.test(safeText(value).trim());
  }

  function memoStatusCounts(text) {
    var counts = { 확정: 0, 가안: 0, 미정: 0, 보류: 0 };
    safeText(text).split(/\r?\n/).forEach(function (line) {
      var key = line.trim();
      if (Object.prototype.hasOwnProperty.call(counts, key)) counts[key] += 1;
    });
    return counts;
  }

  function extractClaims(text) {
    var tokens = tokenize(text);
    var tokenSet = {};
    tokens.forEach(function (token) { tokenSet[token] = true; });

    var claims = [];
    splitSentences(text).forEach(function (sentence) {
      var trimmed = sentence.trim();
      if (/^\d+\./.test(trimmed) && trimmed.length < 40) return; // 소제목
      if (isMemoStatusLine(trimmed)) return;
      var normalized = normalize(trimmed);
      var hit = 0;
      tokens.forEach(function (token) {
        if (token.length >= 3 && normalized.indexOf(token) !== -1) hit += 1;
      });
      if (hit > 0 || /(제안|원칙|미정|확정|가안|지양|지향|금지|동의|반대|문제)/.test(trimmed)) {
        var status = null;
        if (/미정|미결정|아직 정리|결정되지/.test(trimmed)) status = "미정";
        else if (/가안/.test(trimmed)) status = "가안";
        else if (/확정/.test(trimmed)) status = "확정";
        claims.push({ text: clip(trimmed, 180), status: status || "" });
      }
    });

    return claims.slice(0, 8);
  }

  function extractKeywords(text) {
    var normalized = normalize(text);
    var tokens = tokenize(text);
    var tokenSet = {};
    tokens.forEach(function (token) { tokenSet[token] = true; });
    var matched = [];

    Object.keys(DOMAIN_TERMS).forEach(function (domain) {
      DOMAIN_TERMS[domain].forEach(function (rawTerm) {
        var term = normalize(rawTerm);
        if (!term) return;
        if (term.indexOf(" ") !== -1) {
          if (normalized.indexOf(term) !== -1) matched.push(term);
          return;
        }
        if (tokenSet[term] || normalized.indexOf(term) !== -1) {
          matched.push(term);
        }
      });
    });

    var counts = tokenFrequency(text);
    var common = Object.keys(counts).filter(function (token) {
      return token.length >= 2 && token.length <= 12 && !STOPWORDS[token];
    }).sort(function (a, b) {
      if (counts[b] !== counts[a]) return counts[b] - counts[a];
      return b.length - a.length;
    });

    return unique(matched.concat(common)).slice(0, 12);
  }

  function countWordHits(text, words) {
    var normalized = normalize(text);
    var tokens = tokenize(text);
    var count = 0;
    (words || []).forEach(function (word) {
      var term = normalize(word);
      if (!term) return;
      if (term.indexOf(" ") !== -1) {
        if (normalized.indexOf(term) !== -1) count += 1;
        return;
      }
      if (tokens.indexOf(term) !== -1) count += 1;
    });
    return count;
  }

  function termWeight(term) {
    return term.length >= 4 ? 2 : 1;
  }

  function detectDomains(text) {
    var normalized = normalize(text);
    var tokens = tokenize(text);
    var tokenCounts = {};
    tokens.forEach(function (token) {
      if (token.length < 2 || STOPWORDS[token]) return;
      tokenCounts[token] = (tokenCounts[token] || 0) + 1;
    });
    var scores = [];

    Object.keys(DOMAIN_TERMS).forEach(function (domain) {
      var count = 0;
      DOMAIN_TERMS[domain].forEach(function (rawTerm) {
        var term = normalize(rawTerm);
        if (!term) return;
        if (term.indexOf(" ") !== -1) {
          if (normalized.indexOf(term) !== -1) count += 2 * termWeight(term);
          return;
        }
        if (tokenCounts[term]) {
          count += tokenCounts[term] * termWeight(term);
        } else {
          // 합성어 안의 유의미한 어근도 허용 (예: 성씨사용 → 성씨, 강가에서 → 강가)
          var needle = term.length >= 3 ? term : "";
          if (needle && normalized.indexOf(needle) !== -1) count += 1;
        }
      });
      if (count > 0) scores.push({ domain: domain, score: count });
    });

    scores.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.domain.localeCompare(b.domain);
    });

    if (!scores.length) return [{ domain: "society", score: 1 }];
    return scores.slice(0, 4);
  }

  function detectLensKey(text, domains) {
    var normalized = normalize(text);
    var lenses = [];

    if (/(작명|명명|성씨|호칭|이름|이름짓|이름짓는|작명법)/.test(normalized)) lenses.push("naming");
    if (/(언어|문자|문법|발음|표기|어휘)/.test(normalized)) lenses.push("language");
    if (/(건축|건물|사원|공간|지붕|기둥|배치|구조|건축물|하랏|웰로라|시설)/.test(normalized)) lenses.push("architecture");
    if (/(종교|신앙|사원|제사|제단|신성|예배|기도|축성|성전|사당|불단|의례|의식)/.test(normalized)) lenses.push("religion");
    if (/(건국|시조|조상|구전|전통|관습|유래|옛이야기|세대|창건|건국시조|첫째|첫번째|처음)/.test(normalized)) lenses.push("history");
    if (/(기념물|기념|조각|석상|동상|기념비|상|추모|기림|탑|비석|상징물)/.test(normalized)) lenses.push("monument");
    if (/(의복|직물|옷감|문양|염색|복식|의상|천|바느질|장신구)/.test(normalized)) lenses.push("clothing");
    if (/(음악|악기|소리|노래|연주|수랄라|수타리|리듬|선율|북소리)/.test(normalized)) lenses.push("music");
    if (/(사회|규칙|계급|신분|마을|공동체|제도|분쟁|합의|주민|정치|행사|구성원|출신|혈통|차별|세습|동화|소속|책임|기여|약속)/.test(normalized)) lenses.push("society");
    if (/(군사|방위|병사|군인|무력|전쟁|평화|방어|공격|군대|수비|경계|초소|요새|성곽|요새화)/.test(normalized)) lenses.push("military");
    if (/(무술|무예|전통 신체|실랏|무에타이|격투|체술|신체훈련|무도|무예수련)/.test(normalized)) lenses.push("martial");
    if (/(무기|도구|창|작살|단검|부채|활|화살|칼|검|창술|검술|무장|무장해제|호신)/.test(normalized)) lenses.push("weapon");
    if (/(전쟁|평화|전승|건국|나가|가루다|과거|옛날|전투|전사)/.test(normalized)) lenses.push("warhistory");
    if (/(상징|의례|축성|신성|문화적 역할|상징물|의식|전통 의식)/.test(normalized)) lenses.push("symbol");

    if (!lenses.length) lenses.push("default");

    return lenses;
  }

  function topDomain(meeting) {
    return meeting.analysis.domains && meeting.analysis.domains[0] ? meeting.analysis.domains[0].domain : "society";
  }

  function memoSignals(text) {
    var normalized = normalize(text);
    var signals = { impact: "neutral" };
    if (/(성씨.{0,12}(지양|폐지|금지|사용하지|없애|약화)|혈통.{0,12}(지양|폐지|금지|약화|차별)|출신.{0,12}(지양|금지|차별)|동화.{0,12}(강제|강한)|지양|폐지|없애|약화|지우)/.test(normalized)) {
      signals.impact = "weaken";
    } else if (/(전통.{0,12}(보존|지켜|계승)|관습.{0,12}(지켜|유지)|기록.{0,12}(보존|남))/.test(normalized)) {
      signals.impact = "strengthen";
    }
    return signals;
  }

  function extractClaimsFromMemo(memo) {
    var claims = [];
    splitSentences(memo).forEach(function (sentence) {
      var trimmed = sentence.trim();
      if (/^\d+\./.test(trimmed) && trimmed.length < 45) return;
      if (isMemoStatusLine(trimmed)) return;
      var status = "";
      if (/미정|미결정|결정되지|정리되지/.test(trimmed)) status = "미정";
      else if (/가안/.test(trimmed)) status = "가안";
      else if (/확정/.test(trimmed)) status = "확정";
      var hasSignal = /(제안|원칙|미정|확정|가안|지양|지향|금지|차별|동화|나가족|성씨|혈통|출신|지상|지구|공동체|약속|책임|기여|군사|방위|무술|무예|무기|도구|창|작살|단검|부채|전쟁|평화|전승|상징|의례|의복|직물|의례)/.test(trimmed);
      if (trimmed.length >= 18 && hasSignal) {
        claims.push({ text: clip(trimmed, 180), status: status });
      }
    });
    return claims.slice(0, 8);
  }

  function memoResearchItems(text) {
    var items = [];
    MEMO_RESEARCH.forEach(function (rule) {
      if (rule.match.test(text)) items.push(rule.item);
    });
    return items;
  }

  function extractMemoElements(memo) {
    var elements = [];
    var text = safeText(memo);

    var patterns = [
      /(나가\s*사원[^\s,.;]*|사원[^\s,.;]*)/g,
      /(건국시조[^\s,.;]*|시조[^\s,.;]*)/g,
      /(첫\s*번째\s*사람들[^\s,.;]*)/g,
      /(조상들의?\s*석상[^\s,.;]*|석상[^\s,.;]*)/g,
      /(초기\s*의복[^\s,.;]*|의복[^\s,.;]*)/g,
      /(지역별\s*복식[^\s,.;]*|복식[^\s,.;]*)/g,
      /(동남아[^\s,.;]*)/g,
      /(의례[^\s,.;]*)/g,
      /(음악[^\s,.;]*|악기[^\s,.;]*)/g,
      /(방문[^\s,.;]*)/g,
      /(이용[^\s,.;]*)/g,
      /(기억[^\s,.;]*)/g,
      /(전승[^\s,.;]*)/g,
      /(관습[^\s,.;]*)/g,
      /(wataha\s*창[^\s,.;]*|창[^\s,.;]*)/g,
      /(Tema\s*Welan[^\s,.;]*)/g,
      /(무술[^\s,.;]*)/g,
      /(부채[^\s,.;]*)/g,
      /(단검[^\s,.;]*)/g,
      /(군사[^\s,.;]*)/g,
      /(방위[^\s,.;]*)/g,
      /(무장[^\s,.;]*)/g,
      /(호신[^\s,.;]*)/g
    ];

    patterns.forEach(function (pattern) {
      var matches = text.match(pattern);
      if (matches) {
        matches.forEach(function (m) {
          var cleaned = m.replace(/\s+/g, " ").trim();
          if (cleaned.length >= 2 && elements.indexOf(cleaned) === -1) {
            elements.push(cleaned);
          }
        });
      }
    });

    return elements.slice(0, 6);
  }

  function categorizeMemo(memo) {
    var result = { theme: "", keyElements: [], undecided: [], reviewQuestions: [] };
    var text = safeText(memo);
    var sentences = splitSentences(text);

    sentences.forEach(function (sentence) {
      var trimmed = sentence.trim();
      if (isMemoStatusLine(trimmed)) return;
      var isUndecided = /미정|미결정|아직 정리|결정되지/.test(trimmed);
      var cleaned = trimmed.replace(/^\d+\.\s*/, "");

      if (isUndecided) {
        result.undecided.push(clip(cleaned, 120));
      } else {
        result.keyElements.push(clip(cleaned, 120));
        result.reviewQuestions.push("이 안건의 “" + clip(cleaned, 60) + "” 부분은 어떻게 검토할 것인가?");
      }
    });

    if (!result.theme && sentences.length) {
      result.theme = clip(sentences[0].replace(/^\d+\.\s*/, "").trim(), 80);
    }

    return result;
  }

  function focusFor(claims, topic, memoElements) {
    var text = safeText(topic) + " " + (claims || []).map(function (claim) { return claim.text; }).join(" ");
    var normalized = normalize(text);
    var patterns = [
      /(성씨[^.\n]{0,10}(지양|폐지|사용하지|약화))/,
      /(나가족[^.\n]{0,40})/,
      /(혈통[^.\n]{0,30}(차별|지양|폐지|약화)[^.\n]{0,20})/,
      /(동화[^.\n]{0,30}(강제|강한|자발적))/,
      /(작명|명명|호칭)[^.\n]{0,30}/
    ];
    for (var i = 0; i < patterns.length; i += 1) {
      var match = normalized.match(patterns[i]);
      if (match && match[0]) return clip(match[0].replace(/\s+/g, " ").trim(), 56);
    }
    // 미정 상태인 주장은 핵심 쟁점으로 선택하지 않음 (독립적으로 검토해야 할 항목)
    var nonUndecided = (claims || []).filter(function (claim) { return claim.status !== "미정"; });
    var preferred = null;
    (nonUndecided.length ? nonUndecided : claims || []).some(function (claim) {
      if (/제안|원칙|지양|가안|동화|나가족|성씨|군사|방위|무술|무예|무기|도구|창|작살|단검|부채|전쟁|평화|전승|상징|의례/.test(claim.text)) {
        preferred = claim;
        return true;
      }
      return false;
    });
      if (!preferred) {
      if (nonUndecided.length) preferred = nonUndecided[0];
      else if (claims && claims.length) preferred = claims[0];
    }
    if (!preferred && memoElements && memoElements.length) {
      // memoElements를 fallback으로 사용 (미정 상태 항목 제외)
      var nonUndecidedElements = memoElements.filter(function (el) {
        return !/미정|미결정|아직 정리|결정되지/.test(el);
      });
      if (nonUndecidedElements.length) return clip(nonUndecidedElements[0], 56);
      return clip(memoElements[0], 56);
    }
    return preferred ? clip(preferred.text, 56) : clip(topic, 56);
  }

  function npcConcern(npc, meeting) {
    var lenses = meeting.analysis.lenses || [meeting.analysis.lensKey];
    for (var i = 0; i < lenses.length; i += 1) {
      var concernSet = LENS_CONCERNS[lenses[i]];
      if (concernSet && concernSet[npc.id]) return concernSet[npc.id];
    }
    var top = topDomain(meeting);
    var concernSet2 = LENS_CONCERNS[top];
    if (concernSet2 && concernSet2[npc.id]) return concernSet2[npc.id];
    return GENERAL_CONCERNS[npc.id] || "현장의 조건";
  }

  function npcProposal(npc, stance, meeting) {
    var lens = meeting.analysis.lensKey;
    var lenses = meeting.analysis.lenses || [lens];
    var top = topDomain(meeting);

    var roleDomain = npc.id === "ruwata" ? "music" : npc.id === "meira" ? "clothing" : npc.id === "tarun" ? "river" : "history";
    if (top === roleDomain && ROLE_PROPOSALS[npc.id]) return ROLE_PROPOSALS[npc.id][stance];

    for (var i = 0; i < lenses.length; i += 1) {
      var table = TOPIC_PROPOSALS[lenses[i]];
      if (table && table[npc.id] && table[npc.id][stance]) return table[npc.id][stance];
    }
    var table = TOPIC_PROPOSALS[lens] || TOPIC_PROPOSALS[top] || GENERAL_PROPOSALS;
    return (table[npc.id] && table[npc.id][stance]) || GENERAL_PROPOSALS[npc.id][stance];
  }

  function npcAngle(npc, meeting) {
    var lens = meeting.analysis.lensKey;
    var lenses = meeting.analysis.lenses || [lens];
    var top = topDomain(meeting);

    var roleDomain = npc.id === "ruwata" ? "music" : npc.id === "meira" ? "clothing" : npc.id === "tarun" ? "river" : "history";
    if (top === roleDomain && ROLE_ANGLES[npc.id] && ROLE_ANGLES[npc.id][top]) {
      return ROLE_ANGLES[npc.id][top];
    }

    for (var i = 0; i < lenses.length; i += 1) {
      var table = TOPIC_ANGLES[lenses[i]];
      if (table && table[npc.id]) return table[npc.id];
    }
    var table = TOPIC_ANGLES[lens] || TOPIC_ANGLES[top];
    if (table && table[npc.id]) return table[npc.id];
    return GENERAL_ANGLES[npc.id] || "작은 차이를 먼저 확인하는 편이 좋습니다.";
  }

  function scoreLoreEntry(entry, meeting) {
    var entryTags = Array.isArray(entry.tags) ? entry.tags.join(" ") : "";
    var haystack = normalize([entry.t, entry.claim, entry.c, entryTags].join(" "));
    var score = 0;
    (meeting.analysis.keywords || []).slice(0, 12).forEach(function (keyword) {
      if (keyword.length >= 2 && haystack.indexOf(keyword) !== -1) {
        score += keyword.length >= 4 ? 2 : 1;
      }
    });
    var lens = meeting.analysis.lensKey;
    if (lens === "naming" && /(작명|성씨|호칭|이름|혈통|출신|이름짓)/.test(haystack)) score += 6;
    if (lens === "society" && /(사회|계급|신분|공동체|출신|혈통|구성원|역할|정치|규칙)/.test(haystack)) score += 3;
    if (lens === "history" && /(역사|구전|기록|관습|세대)/.test(haystack)) score += 2;
    if (topDomain(meeting) === "language" && entry.c === "language") score += 3;
    if (topDomain(meeting) === "society" && entry.c === "society") score += 2;
    return score;
  }

  function scoredLore(meeting) {
    return (meeting.analysis.lore || []).map(function (entry) {
      return { entry: entry, score: scoreLoreEntry(entry, meeting) };
    }).filter(function (item) {
      return item.score >= 3;
    }).sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      var order = { Canon: 0, Conflict: 1, Proposal: 2, Unknown: 3 };
      return (order[a.entry.s] || 9) - (order[b.entry.s] || 9);
    });
  }

  function hashString(text) {
    var value = safeText(text);
    var hash = 2166136261;
    for (var i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function makeRng(seed) {
    var state = hashString(seed) || 1;
    return function () {
      state += 0x6D2B79F5;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(list, rng) {
    if (!Array.isArray(list) || !list.length) return "";
    var index = Math.floor(rng() * list.length);
    return list[Math.max(0, Math.min(list.length - 1, index))];
  }

  function fill(template, values) {
    return safeText(template).replace(/\{(\w+)\}/g, function (match, key) {
      return values && values[key] != null ? safeText(values[key]) : match;
    });
  }

  function clip(text, maxLength) {
    var value = safeText(text).replace(/\s+/g, " ").trim();
    if (value.length <= maxLength) return value;
    return value.slice(0, Math.max(0, maxLength - 1)).trim() + "…";
  }

  function stanceLabel(stance) {
    if (stance === "support") return "찬성";
    if (stance === "cautious") return "신중";
    return "조건부";
  }

  function categoryForDomain(domain) {
    return CATEGORY_BY_DOMAIN[domain] || "society";
  }

  function domainLabel(domain) {
    return DOMAIN_LABEL[domain] || DOMAIN_LABEL.society;
  }

  function makeProfile(raw) {
    var source = raw || {};
    return {
      id: safeText(source.id),
      name: safeText(source.name || source.id),
      koName: safeText(source.koName || source.name || source.id),
      displayName: safeText(source.displayName || source.name || source.id),
      gender: safeText(source.gender),
      ageGroup: safeText(source.ageGroup),
      job: safeText(source.job || "마을 주민"),
      personality: safeText(source.personality),
      knowledge: (source.knowledge || []).map(safeText),
      nameMeaning: safeText(source.nameMeaning),
      lens: safeText(source.lens || "자기 경험"),
      values: (source.values || []).map(safeText),
      domains: clone(source.domains || {}),
      change: typeof source.change === "number" ? source.change : 0.5,
      caution: typeof source.caution === "number" ? source.caution : 0.5,
      color: safeText(source.color || "#7fd6c2"),
      note: safeText(source.note || "")
    };
  }

  function normalizeLore(items) {
    return (items || []).slice(0, 8).map(function (entry) {
      if (!entry || !entry.t) return null;
      return {
        id: safeText(entry.id).slice(0, 80),
        t: safeText(entry.t).slice(0, 120),
        s: STATUS_LABEL[entry.s] ? entry.s : "Unknown",
        c: safeText(entry.c).slice(0, 40),
        claim: safeText(entry.claim).slice(0, 700)
      };
    }).filter(Boolean);
  }

  function lookupLore(query, limit) {
    try {
      var provider = global.NyekoraLore;
      if (!provider || typeof provider.getRelevant !== "function") return [];
      var result = provider.getRelevant(query, { limit: limit || 8 });
      return normalizeLore(result && result.items);
    } catch (error) {
      return [];
    }
  }

  function computeStances(meeting) {
    var text = meeting.topic + " " + meeting.memo;
    var changeHits = countWordHits(text, CHANGE_WORDS);
    var cautionHits = countWordHits(text, CAUTION_WORDS);
    var rng = makeRng(meeting.id + "|" + meeting.topic + "|" + meeting.participants.join(","));
    var stances = {};
    var scores = {};

    meeting.npcs.forEach(function (npc) {
      var affinity = 0;
      meeting.analysis.domains.forEach(function (item) {
        affinity += (npc.domains[item.domain] || 0) * item.score;
      });
      affinity = Math.min(1.5, affinity * 0.22);

      var signals = meeting.analysis.signals || { impact: "neutral" };
      var bias = 0;
      if (npc.id === "raweran") {
        if (signals.impact === "weaken") bias -= 1.6;
        else if (/기록|구전|역사|보존|정리|복원/.test(text)) bias += 1.0;
      }
      if (npc.id === "tarun" && /젊|새|변화|현장|시험|도입/.test(text)) bias += 1.0;
      if (npc.id === "meira" && /옷|직물|염색|문양|천|호칭/.test(text)) bias += 0.8;
      if (npc.id === "ruwata" && /악기|소리|음악|이름|호칭|부르/.test(text)) bias += 0.8;

      var score =
        changeHits * 0.8 -
        cautionHits * 0.9 +
        (npc.change - 0.5) * 2.2 -
        (npc.caution - 0.5) * 1.4 +
        affinity +
        bias +
        (rng() - 0.5) * 0.4;

      scores[npc.id] = score;
      stances[npc.id] = score >= 0.7 ? "support" : (score <= -0.5 ? "cautious" : "conditional");
    });

    ensureStanceDiversity(stances, meeting.npcs, scores);
    return { stances: stances, scores: scores };
  }

  function ensureStanceDiversity(stances, npcs, scores) {
    if (!npcs.length) return;
    var counts = { support: 0, cautious: 0, conditional: 0 };
    npcs.forEach(function (npc) { counts[stances[npc.id]] += 1; });

    var values = Object.keys(counts).filter(function (key) { return counts[key] > 0; });
    var byScore = npcs.slice().sort(function (a, b) {
      return (scores[a.id] || 0) - (scores[b.id] || 0);
    });
    var lowest = byScore[0];
    var highest = byScore[byScore.length - 1];

    if (values.length === 1) {
      var only = values[0];
      if (only === "support" && lowest) stances[lowest.id] = "conditional";
      else if (only === "cautious" && highest) stances[highest.id] = "support";
      else if (only === "conditional") {
        if (highest) stances[highest.id] = "support";
        if (lowest && lowest.id !== (highest && highest.id)) stances[lowest.id] = "cautious";
      }
      return;
    }

    if (!counts.support && highest) {
      stances[highest.id] = "support";
    }
    if (!counts.cautious && lowest && (!highest || lowest.id !== highest.id)) {
      stances[lowest.id] = "cautious";
    }
  }

  function primaryDomain(npc, meeting) {
    var best = null;
    meeting.analysis.domains.forEach(function (item) {
      var score = (npc.domains[item.domain] || 0) * item.score;
      if (!best || score > best.score) best = { domain: item.domain, score: score };
    });
    if (best && best.score > 0) return best.domain;
    return meeting.analysis.domains[0] ? meeting.analysis.domains[0].domain : "society";
  }

  function angleFor(npc, meeting) {
    return npcAngle(npc, meeting);
  }

  function loreFor(npc, meeting) {
    var scored = scoredLore(meeting);
    if (!scored.length) return null;
    var index = meeting.npcs.map(function (item) { return item.id; }).indexOf(npc.id);
    if (index < 0) index = 0;
    return scored[index % Math.min(scored.length, 3)].entry;
  }

  function loreSentence(entry, rng) {
    if (!entry) {
      var emptyLines = [
        "기록관에는 이 주제에 대한 확정 기록이 아직 없습니다.",
        "이번 안건은 기록관에서 확정된 자료를 찾지 못했습니다.",
        "기록관 기록만으로는 결론을 내리기 어렵습니다.",
        "아직 공식 기록이 없는 안건이라 더 확인이 필요합니다."
      ];
      return pick(emptyLines, rng || makeRng("lore-empty"));
    }
    var label = STATUS_LABEL[entry.s] || "미확인";
    if (entry.s === "Canon") {
      return "기록관에는 ‘" + entry.t + "’ 기록이 확정(Canon) 기록으로 남아 있습니다.";
    }
    return "기록관에는 ‘" + entry.t + "’ 기록이 " + label + "(" + entry.s + ") 상태로 남아 있어, 아직 공식 결론으로 다루면 안 됩니다.";
  }

  function proposalFor(npc, stance, meeting) {
    if (meeting) return npcProposal(npc, stance, meeting);
    var table = ROLE_PROPOSALS[npc.id] || GENERAL_PROPOSALS[npc.id] || GENERAL_PROPOSALS.ruwata;
    return table[stance] || table.conditional;
  }

  function nextTurnId(meeting, phase) {
    return "t-" + (meeting.turns.length + 1) + "-" + phase;
  }

  function makeTurn(meeting, values) {
    var turn = {
      id: nextTurnId(meeting, values.phase),
      seq: meeting.turns.length + 1,
      phase: values.phase,
      speaker: values.speaker || "npc",
      npcId: values.npcId || "",
      name: values.name || "",
      job: values.job || "",
      color: values.color || "",
      stance: values.stance || "",
      keyPoint: values.keyPoint || "",
      themes: unique(values.themes || []),
      text: safeText(values.text).trim(),
      refs: values.refs || [],
      replyTo: values.replyTo || "",
      memoElementRef: values.memoElementRef || "",
      createdAt: nowIso()
    };
    return turn;
  }

  function createMeeting(options) {
    var opts = options || {};
    var topic = safeText(opts.topic).replace(/\s+/g, " ").trim();
    if (!topic) throw new Error("회의 주제를 입력해 주세요.");

    var memo = safeText(opts.memo).trim();
    var npcSource = opts.npcs || (global.NyekoraMeetingNpcs && global.NyekoraMeetingNpcs.list());
    if (!Array.isArray(npcSource) || !npcSource.length) {
      throw new Error("회의용 NPC 정보를 불러오지 못했습니다.");
    }

    var all = npcSource.map(makeProfile).filter(function (npc) { return !!npc.id; });
    var requested = Array.isArray(opts.participantIds) && opts.participantIds.length
      ? opts.participantIds
      : all.map(function (npc) { return npc.id; });

    var selected = [];
    requested.forEach(function (id) {
      var found = all.filter(function (npc) { return npc.id === id; })[0];
      if (found && selected.every(function (npc) { return npc.id !== found.id; })) selected.push(found);
    });

    if (selected.length < 2) {
      throw new Error("회의에는 두 명 이상의 NPC를 선택해 주세요.");
    }

    var createdAt = opts.now || nowIso();
    var id = safeText(opts.id) || ("meeting-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8));
    var lore = Array.isArray(opts.lore) ? normalizeLore(opts.lore) : lookupLore(topic + " " + memo, 8);

    var analysisText = topic + " " + memo;
    var analysisDomains = detectDomains(analysisText);
    var analysisClaims = extractClaimsFromMemo(memo || topic);
    var analysisSignals = memoSignals(analysisText);
    var analysisLenses = detectLensKey(analysisText, analysisDomains);
    var analysis = {
      keywords: extractKeywords(analysisText),
      domains: analysisDomains,
      lensKey: analysisLenses[0],
      lenses: analysisLenses,
      claims: analysisClaims,
      signals: analysisSignals,
      focus: focusFor(analysisClaims, topic, extractMemoElements(memo || "")),
      memoStatus: memoStatusCounts(memo),
      memoElements: extractMemoElements(memo || ""),
      memoCategories: categorizeMemo(memo || ""),
      stances: {},
      lore: lore
    };

    var meeting = {
      v: 1,
      id: id,
      topic: topic,
      memo: memo,
      createdAt: createdAt,
      updatedAt: createdAt,
      participants: selected.map(function (npc) { return npc.id; }),
      npcs: selected,
      status: "in_progress",
      phase: "opinions",
      turns: [],
      report: null,
      analysis: analysis,
      meta: {
        engine: ENGINE_VERSION,
        official: false,
        proposalOnly: true
      }
    };

    meeting.analysis.stances = {};
    var stanceResult = computeStances(meeting);
    meeting.analysis.stances = stanceResult.stances;
    meeting.analysis.stanceScores = stanceResult.scores;
    return meeting;
  }

  function touch(meeting) {
    meeting.updatedAt = nowIso();
  }

  function opinionTurn(meeting, npc, index) {
    var stance = meeting.analysis.stances[npc.id] || "conditional";
    var proposal = proposalFor(npc, stance, meeting);
    var rng = makeRng(meeting.id + "|opinion|" + npc.id + "|" + index);
    var template = pick((OPINION_TEMPLATES[npc.id] || OPINION_TEMPLATES.ruwata)[stance], rng);
    var entry = loreFor(npc, meeting);

    var memoElements = meeting.analysis.memoElements || [];
    var memoElement = "";
    var expertise = NPC_EXPERTISE[npc.id] || [];

    // 각 NPC의 전문성에 가장 잘 맞는 메모 요소를 선택 (중복 방지)
    var usedElements = meeting.turns
      .filter(function (turn) { return turn.phase === "opinion" && turn.npcId && turn.npcId !== npc.id; })
      .map(function (turn) { return turn.memoElementRef || ""; });

    for (var i = 0; i < memoElements.length; i += 1) {
      var el = memoElements[i];
      if (usedElements.indexOf(el) !== -1) continue; // 이미 다른 NPC가 사용한 요소는 스킵
      var lowerEl = el.toLowerCase();
      var matched = false;
      if (expertise.indexOf("music") !== -1 && /음악|악기|소리|노래|의례/.test(lowerEl)) { matched = true; }
      else if (expertise.indexOf("clothing") !== -1 && /의복|직물|옷감|문양|염색|복식|천|석상/.test(lowerEl)) { matched = true; }
      else if (expertise.indexOf("monument") !== -1 && /석상|기념물|기념|조각|상|탑|비석/.test(lowerEl)) { matched = true; }
      else if (expertise.indexOf("history") !== -1 && /건국|시조|조상|구전|전통|유래|기억|역사/.test(lowerEl)) { matched = true; }
      else if (expertise.indexOf("religion") !== -1 && /사원|제사|제단|신성|예배|기도|의례|의식/.test(lowerEl)) { matched = true; }
      else if (expertise.indexOf("society") !== -1 && /주민|방문|이용|사회|공동체|생활|접근/.test(lowerEl)) { matched = true; }
      else if (expertise.indexOf("military") !== -1 && /군사|방위|병사|군인|무력|방어|공격|군대|수비|경계|창|작살/.test(lowerEl)) { matched = true; }
      else if (expertise.indexOf("martial") !== -1 && /무술|무예|실랏|무에타이|격투|체술|신체훈련|무도/.test(lowerEl)) { matched = true; }
      else if (expertise.indexOf("weapon") !== -1 && /무기|도구|창|작살|단검|부채|활|화살|칼|검|무장|호신/.test(lowerEl)) { matched = true; }
      else if (expertise.indexOf("warhistory") !== -1 && /전쟁|평화|전승|건국|나가|가루다|과거|옛날|전투|전사/.test(lowerEl)) { matched = true; }
      else if (expertise.indexOf("symbol") !== -1 && /상징|의례|축성|신성|문화적 역할|상징물|의식|전통 의식/.test(lowerEl)) { matched = true; }
      if (matched) { memoElement = el; break; }
    }
    if (!memoElement && memoElements.length) {
      // 사용되지 않은 첫 번째 요소 fallback
      for (var j = 0; j < memoElements.length; j += 1) {
        if (usedElements.indexOf(memoElements[j]) === -1) { memoElement = memoElements[j]; break; }
      }
    }
    if (!memoElement && memoElements.length) memoElement = memoElements[0];

    var values = {
      topic: clip(meeting.topic, 70),
      focus: meeting.analysis.focus || clip(meeting.topic, 70),
      keyword: meeting.analysis.keywords[0] || clip(meeting.topic, 20),
      angle: angleFor(npc, meeting),
      lore: loreSentence(entry, rng),
      target: "",
      keyPoint: proposal.point,
      myPoint: proposal.point,
      myConcern: npcConcern(npc, meeting),
      memoElement: memoElement ? "특히 ‘" + memoElement + "’ 부분을 먼저 살펴야 합니다." : ""
    };

    return makeTurn(meeting, {
      phase: "opinion",
      speaker: "npc",
      npcId: npc.id,
      name: npc.displayName,
      job: npc.job,
      color: npc.color,
      stance: stance,
      keyPoint: proposal.point,
      themes: proposal.themes,
      text: fill(template, values),
      memoElementRef: memoElement || "",
      refs: entry ? [{ id: entry.id, t: entry.t, s: entry.s }] : []
    });
  }

  function addNextOpinion(meeting) {
    if (!meeting || meeting.status === "reported") return null;
    if (meeting.phase !== "opinions") return null;

    var opinionCount = meeting.turns.filter(function (turn) { return turn.phase === "opinion"; }).length;
    if (opinionCount >= meeting.npcs.length) {
      meeting.phase = "debate";
      touch(meeting);
      return null;
    }

    var npc = meeting.npcs[opinionCount];
    var turn = opinionTurn(meeting, npc, opinionCount);
    meeting.turns.push(turn);
    if (meeting.turns.length > MAX_TURNS) meeting.turns = meeting.turns.slice(0, MAX_TURNS);
    touch(meeting);

    if (meeting.turns.filter(function (item) { return item.phase === "opinion"; }).length >= meeting.npcs.length) {
      meeting.phase = "debate";
    }
    return turn;
  }

  function stanceRelation(a, b) {
    if (a === b) return "agree";
    if ((a === "support" && b === "cautious") || (a === "cautious" && b === "support")) return "disagree";
    return "partial";
  }

  function addNextDebate(meeting) {
    if (!meeting || meeting.status === "reported") return null;
    if (meeting.phase !== "debate") return null;

    var opinions = meeting.turns.filter(function (turn) { return turn.phase === "opinion"; });
    if (opinions.length < 2) {
      meeting.phase = "open";
      touch(meeting);
      return null;
    }

    var debateCount = meeting.turns.filter(function (turn) { return turn.phase === "debate"; }).length;
    if (debateCount >= meeting.npcs.length) {
      meeting.phase = "open";
      touch(meeting);
      return null;
    }

    var targetNpc = meeting.npcs[debateCount % meeting.npcs.length];
    var speakerNpc = meeting.npcs[(debateCount + 1) % meeting.npcs.length];
    var targetOpinion = opinions.filter(function (turn) { return turn.npcId === targetNpc.id; })[0] || opinions[0];
    var targetTurnNpc = meeting.npcs.filter(function (npc) { return npc.id === targetOpinion.npcId; })[0] || targetNpc;

    var speakerStance = meeting.analysis.stances[speakerNpc.id] || "conditional";
    var targetStance = meeting.analysis.stances[targetOpinion.npcId] || "conditional";
    var relation = stanceRelation(speakerStance, targetStance);
    var proposal = proposalFor(speakerNpc, speakerStance, meeting);
    var rng = makeRng(meeting.id + "|debate|" + speakerNpc.id + "|" + debateCount);
    var group = (DEBATE_TEMPLATES[speakerNpc.id] || DEBATE_TEMPLATES.ruwata)[relation];
    var template = Array.isArray(group) ? pick(group, rng) : safeText(group);
    var themes = proposal.themes.slice();
    if (relation === "agree") themes = themes.concat(targetOpinion.themes || []);

    var text = fill(template, {
      target: targetTurnNpc.koName || targetTurnNpc.name,
      keyPoint: targetOpinion.keyPoint,
      myPoint: proposal.point,
      myConcern: npcConcern(speakerNpc, meeting),
      angle: angleFor(speakerNpc, meeting)
    });

    var turn = makeTurn(meeting, {
      phase: "debate",
      speaker: "npc",
      npcId: speakerNpc.id,
      name: speakerNpc.displayName,
      job: speakerNpc.job,
      color: speakerNpc.color,
      stance: speakerStance,
      keyPoint: proposal.point,
      themes: themes,
      text: text,
      replyTo: targetOpinion.id,
      refs: []
    });

    meeting.turns.push(turn);
    if (meeting.turns.length > MAX_TURNS) meeting.turns = meeting.turns.slice(0, MAX_TURNS);
    touch(meeting);

    if (meeting.turns.filter(function (item) { return item.phase === "debate"; }).length >= meeting.npcs.length) {
      meeting.phase = "open";
    }
    return turn;
  }

  function addUserMessage(meeting, text) {
    if (!meeting || meeting.status === "reported") return [];
    var message = safeText(text).replace(/\s+/g, " ").trim();
    if (!message) return [];

    var keywords = extractKeywords(message);
    var keyword = keywords[0] || clip(message, 18);
    var turns = [];

    var userTurn = makeTurn(meeting, {
      phase: "user",
      speaker: "user",
      name: "사용자",
      text: message,
      keyPoint: keyword,
      themes: ["user-input"]
    });
    meeting.turns.push(userTurn);
    turns.push(userTurn);

    meeting.npcs.forEach(function (npc) {
      var stance = meeting.analysis.stances[npc.id] || "conditional";
      var template = USER_REACTIONS[npc.id] || USER_REACTIONS.ruwata;
      var reaction = makeTurn(meeting, {
        phase: "reaction",
        speaker: "npc",
        npcId: npc.id,
        name: npc.displayName,
        job: npc.job,
        color: npc.color,
        stance: stance,
        keyPoint: keyword,
        themes: ["user-input"].concat(proposalFor(npc, stance, meeting).themes),
        text: fill(template, {
          keyword: keyword,
          concern: npcConcern(npc, meeting)
        }),
        replyTo: userTurn.id
      });
      meeting.turns.push(reaction);
      turns.push(reaction);
    });

    if (meeting.turns.length > MAX_TURNS) meeting.turns = meeting.turns.slice(0, MAX_TURNS);
    touch(meeting);
    return turns;
  }

  function turnsForNpc(meeting, npcId) {
    return meeting.turns.filter(function (turn) { return turn.npcId === npcId && turn.speaker === "npc"; });
  }

  function themeConsensus(meeting) {
    var counts = {};
    meeting.turns.forEach(function (turn) {
      if (turn.speaker !== "npc") return;
      (turn.themes || []).forEach(function (theme) {
        if (!THEME_LABEL[theme]) return;
        counts[theme] = (counts[theme] || 0) + 1;
      });
    });

    var items = Object.keys(counts).filter(function (theme) {
      return counts[theme] >= 2;
    }).sort(function (a, b) {
      return counts[b] - counts[a];
    }).map(function (theme) {
      return THEME_LABEL[theme];
    });

    if (items.length) return items.slice(0, 5);

    return [
      "NPC들은 ‘" + clip(meeting.topic, 60) + "’ 안건을 공식 결론으로 단정하지 않고, 조건과 기록을 남긴 뒤 판단하자는 데 의견을 같이했습니다."
    ];
  }

  function disagreementLines(meeting) {
    var groups = { support: [], cautious: [], conditional: [] };
    meeting.npcs.forEach(function (npc) {
      var stance = meeting.analysis.stances[npc.id] || "conditional";
      groups[stance].push(npc.koName || npc.name);
    });

    var lines = [];
    if (groups.support.length && groups.cautious.length) {
      lines.push("빠른 시험을 강조한 쪽: " + groups.support.join(", ") + ".");
      lines.push("기록·관습과의 대조를 강조한 쪽: " + groups.cautious.join(", ") + ".");
      lines.push("두 입장 모두 조건을 붙였으므로 완전한 대립은 아니며, 시험의 속도와 범위에서 차이가 있습니다.");
    } else if (groups.support.length) {
      lines.push("큰 방향에는 이견이 없었지만, " + (groups.conditional.join(", ") || "일부 참석자") + "는 조건과 범위를 먼저 정하자고 했습니다.");
    } else if (groups.cautious.length) {
      lines.push("큰 방향에는 이견이 없었지만, " + (groups.conditional.join(", ") || "일부 참석자") + "는 작은 시험은 해 볼 수 있다고 했습니다.");
    } else {
      lines.push("입장 차이는 크지 않았고, 각자 강조하는 확인 항목이 달랐습니다.");
    }

    if (groups.conditional.length && groups.support.length && groups.cautious.length) {
      lines.push("조건부 입장: " + groups.conditional.join(", ") + " — 시험 범위와 되돌릴 조건을 먼저 합의하자.");
    }
    return lines;
  }

  function researchLines(meeting) {
    var items = [];
    var claims = meeting.analysis.claims || [];
    var openClaims = claims.filter(function (claim) {
      return claim.status === "미정" || claim.status === "가안";
    });

    if (openClaims.length) {
      items.push("메모에서 ‘미정’·‘가안’으로 표시된 쟁점을 문장별로 확정: " + openClaims.slice(0, 3).map(function (claim) {
        return "‘" + clip(claim.text, 70) + "’";
      }).join(" / "));
    }

    memoResearchItems(meeting.topic + " " + meeting.memo).forEach(function (item) {
      items.push(item);
    });

    var relevant = scoredLore(meeting);
    if (!relevant.length) {
      items.push("기록관에서 ‘" + clip(meeting.topic, 50) + "’과 직접 연결되는 확정(Canon) 자료가 있는지 확인");
    } else if (!relevant.some(function (item) { return item.entry.s === "Canon"; })) {
      items.push("관련 기록은 있으나 Canon은 없으므로 원문을 확인하고 승인 여부는 별도 검토");
    } else {
      items.push("확정(Canon) 기록과 현장 인식 사이에 차이가 있는지 확인");
    }

    relevant.filter(function (item) {
      return item.entry.s === "Unknown" || item.entry.s === "Conflict";
    }).slice(0, 2).forEach(function (item) {
      items.push("‘" + item.entry.t + "’의 원자료 확인 (" + item.entry.s + " 상태)");
    });

    if (items.length < 4) {
      var lens = meeting.analysis.lensKey;
      if (lens === "naming" || lens === "language") {
        items.push("기존 이름·호칭이 실제로 쓰이는 범위와 혼동 사례");
        items.push("호칭을 바꿨을 때 당사자가 느끼는 부담과 예상되는 혼란");
      } else if (lens === "society") {
        items.push("주민이 실제로 감당하는 부담과 예외의 범위");
        items.push("규칙을 시행할 때 차별이나 특권이 생기지 않는 장치");
      } else if (lens === "history") {
        items.push("구전과 현행 관습의 차이, 세대별 기억");
        items.push("비슷한 변화가 과거에 있었는지");
      } else {
        items.push("‘" + clip(meeting.analysis.focus || meeting.topic, 50) + "’의 적용 범위와 예외 사례");
      }
    }

    return unique(items).slice(0, 6);
  }

  function finalProposals(meeting, research) {
    var items = [];
    var lens = meeting.analysis.lensKey;
    var focus = clip(meeting.analysis.focus || meeting.topic, 70);

    items.push("‘" + focus + "’ 안건은 공식 설정으로 바로 확정하지 않고, 기록관에 Proposal로 남긴 뒤 작은 범위의 시험적 적용부터 시작한다.");

    if (research[0]) {
      items.push("시험 전에 다음 항목을 먼저 확인한다: " + research[0] + ".");
    }

    if (lens === "naming" || lens === "language") {
      items.push("적용할 작명·호칭 규칙과 예외를 먼저 정하고, 당사자와 세대의 반응을 기록한다.");
    } else {
      items.push("시험의 범위와 되돌릴 조건을 먼저 정하고, 영향을 받는 사람들의 반응을 기록한다.");
    }

    var supportNpc = meeting.npcs.filter(function (npc) { return meeting.analysis.stances[npc.id] === "support"; })[0];
    if (supportNpc) {
      items.push((supportNpc.koName || supportNpc.name) + "의 제안처럼 " + proposalFor(supportNpc, "support", meeting).point + " 작업을 먼저 실행한다.");
    }

    var carefulNpc = meeting.npcs.filter(function (npc) {
      return meeting.analysis.stances[npc.id] === "cautious" || meeting.analysis.stances[npc.id] === "conditional";
    })[0];
    if (carefulNpc && (!supportNpc || carefulNpc.id !== supportNpc.id)) {
      items.push((carefulNpc.koName || carefulNpc.name) + "의 요구를 반영해 " + proposalFor(carefulNpc, meeting.analysis.stances[carefulNpc.id], meeting).point + " 작업을 함께 남긴다.");
    }

    items.push("시험 결과와 남은 이견을 기록관에 기록하고, 작성자가 검토한 뒤에만 Canon 승격을 논의한다.");
    return unique(items).slice(0, 5);
  }

  function buildReport(meeting) {
    var attendees = meeting.npcs.map(function (npc) {
      var stance = meeting.analysis.stances[npc.id] || "conditional";
      var npcTurns = turnsForNpc(meeting, npc.id);
      var opinions = npcTurns.filter(function (turn) { return turn.phase === "opinion"; });
      var debates = npcTurns.filter(function (turn) { return turn.phase === "debate"; });
      var keyPoints = unique(npcTurns.filter(function (turn) {
        return turn.phase === "opinion" || turn.phase === "debate";
      }).map(function (turn) { return turn.keyPoint; }));
      return {
        id: npc.id,
        name: npc.name,
        koName: npc.koName,
        displayName: npc.displayName,
        job: npc.job,
        stance: stance,
        stanceLabel: stanceLabel(stance),
        main: opinions.length ? clip(opinions[0].text, 420) : "(의견 없음)",
        debate: debates.length ? clip(debates[0].text, 260) : "",
        keyPoints: keyPoints.slice(0, 3)
      };
    });

    var consensus = themeConsensus(meeting);
    var disagreements = disagreementLines(meeting);
    var research = researchLines(meeting);
    var proposals = finalProposals(meeting, research);

    var statusCounts = meeting.analysis.memoStatus || { 확정: 0, 가안: 0, 미정: 0, 보류: 0 };
    var statusLine = (statusCounts["확정"] || statusCounts["가안"] || statusCounts["미정"] || statusCounts["보류"])
      ? "메모의 상태 표시: 확정 " + (statusCounts["확정"] || 0) + "개, 가안 " + (statusCounts["가안"] || 0) + "개, 미정 " + (statusCounts["미정"] || 0) + "개 (회의 결과는 이와 무관하게 Proposal입니다)"
      : "";
    var focusLine = meeting.analysis.focus ? "핵심 쟁점: " + meeting.analysis.focus : "";

    var sections = [
      {
        key: "topic",
        title: "1. 회의 주제와 사용자 메모",
        items: [
          "주제: " + meeting.topic,
          "사용자 메모: " + (meeting.memo || "(없음)")
        ].concat(statusLine ? [statusLine] : []).concat(focusLine ? [focusLine] : [])
      },
      {
        key: "attendees",
        title: "2. 참석자",
        items: attendees.map(function (item) {
          return item.displayName + " — " + item.job + " (" + item.stanceLabel + ")";
        })
      },
      {
        key: "opinions",
        title: "3. NPC별 주요 의견",
        items: attendees.map(function (item) {
          var key = item.keyPoints.length ? " [핵심: " + item.keyPoints.join(" / ") + "]" : "";
          return item.displayName + " (" + item.job + "): " + item.main + key;
        })
      },
      {
        key: "consensus",
        title: "4. NPC 간 합의 사항",
        items: consensus
      },
      {
        key: "disagreements",
        title: "5. 서로 다른 의견 및 이견",
        items: disagreements
      },
      {
        key: "research",
        title: "6. 추가 조사가 필요한 부분",
        items: research
      },
      {
        key: "proposal",
        title: "7. 최종 제안 사항",
        items: proposals.map(function (item, index) { return (index + 1) + ") " + item; })
      }
    ];

    var report = {
      v: 1,
      engine: ENGINE_VERSION,
      official: false,
      proposalOnly: true,
      status: "Proposal",
      topic: meeting.topic,
      memo: meeting.memo,
      meetingId: meeting.id,
      participants: meeting.participants.slice(),
      attendees: attendees,
      consensus: consensus,
      disagreements: disagreements,
      research: research,
      finalProposals: proposals,
      sections: sections,
      notice: REPORT_NOTICE,
      generatedAt: nowIso()
    };

    report.text = renderReportText(report);
    return report;
  }

  function renderReportText(report) {
    var lines = [
      "NPC 회의 제안 보고서",
      "상태: Proposal · 공식 설정 아님",
      ""
    ];

    (report.sections || []).forEach(function (section) {
      lines.push(section.title);
      (section.items || []).forEach(function (item) {
        lines.push("- " + item);
      });
      lines.push("");
    });

    lines.push("※ " + REPORT_NOTICE);
    return lines.join("\n").trim();
  }

  function finalizeMeeting(meeting) {
    if (!meeting) throw new Error("회의 정보가 없습니다.");
    var report = buildReport(meeting);
    meeting.report = report;
    meeting.status = "reported";
    meeting.phase = "report";
    touch(meeting);
    return report;
  }

  function buildArchiveEntry(meeting) {
    if (!meeting) throw new Error("회의 정보가 없습니다.");
    var report = meeting.report || buildReport(meeting);
    var category = categoryForDomain(meeting.analysis.domains[0] ? meeting.analysis.domains[0].domain : "society");
    var topic = clip(meeting.topic, 110);
    var names = report.attendees.map(function (item) { return item.koName || item.name; }).join(", ");
    var firstProposal = report.finalProposals[0] || "추가 검토가 필요합니다.";
    var id = safeText(meeting.id).replace(/[^a-zA-Z0-9_-]/g, "-");
    if (id.indexOf("meeting-") !== 0) id = "meeting-" + id;

    var tags = unique(["meeting", "meeting-report", "npc-simulation", "proposal-only"].concat(
      meeting.analysis.domains.slice(0, 2).map(function (item) { return item.domain; })
    ));

    return {
      id: id,
      t: clip("[회의 제안] " + topic, 120),
      c: category,
      s: "Proposal",
      v: 2,
      lg: "ko",
      tags: tags,
      claim: "‘" + topic + "’에 대한 NPC 회의 제안 보고서입니다. 참석자: " + names +
        ". 최종 제안: " + firstProposal +
        " 공식 설정이 아니며 기록관에는 Proposal 상태로만 저장됩니다.",
      ex: "합의: " + (report.consensus[0] || "-") + "\n이견: " + (report.disagreements[0] || "-"),
      src: [["custom:NPC 회의 시뮬레이션", "임시 NPC 회의 시스템 (" + ENGINE_VERSION + ") · " + (meeting.createdAt || "")]],
      dec: REPORT_NOTICE,
      meeting: {
        id: meeting.id,
        topic: meeting.topic,
        memo: meeting.memo,
        participants: report.attendees.map(function (item) {
          return { id: item.id, name: item.name, koName: item.koName, job: item.job, stance: item.stance };
        }),
        status: "Proposal",
        official: false,
        proposalOnly: true,
        engine: ENGINE_VERSION,
        createdAt: meeting.createdAt,
        report: report
      }
    };
  }

  function summarizeMeeting(meeting) {
    var status = meeting.status === "reported" ? "보고서 작성됨" : "진행 중";
    return {
      id: meeting.id,
      topic: meeting.topic,
      memo: meeting.memo,
      status: status,
      phase: meeting.phase,
      participants: meeting.participants.slice(),
      createdAt: meeting.createdAt,
      updatedAt: meeting.updatedAt,
      hasReport: !!(meeting.report && meeting.report.text)
    };
  }

  var api = {
    ENGINE_VERSION: ENGINE_VERSION,
    REPORT_NOTICE: REPORT_NOTICE,
    STATUS_LABEL: STATUS_LABEL,
    createMeeting: createMeeting,
    addNextOpinion: addNextOpinion,
    addNextDebate: addNextDebate,
    addUserMessage: addUserMessage,
    buildReport: buildReport,
    finalizeMeeting: finalizeMeeting,
    buildArchiveEntry: buildArchiveEntry,
    summarizeMeeting: summarizeMeeting,
    stanceLabel: stanceLabel,
    extractKeywords: extractKeywords,
    detectDomains: detectDomains,
    _renderReportText: renderReportText
  };

  global.NyekoraMeetingEngine = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
