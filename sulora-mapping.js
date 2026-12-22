/* sulora-mapping.js — 로마자 ↔ 술로라 자모 매핑 데이터 (변환 로직과 분리)
 *
 * 근거 계층:
 *  - CONFIRMED: 4차 마감 최종안 F의 문자표 자모 대응 + 받침 표기 규칙.
 *    2026-12-21 사용자 확정으로 승격(기존 Unknown 잠정 매핑 → 확정).
 *  - CONVENTION: 기록관 보존 기록의 로마자 표기 관례(Bâsa의 â, Sûlora의 û,
 *    이전 표기표의 î/û = /iː/, /uː/). 세로플렉스 = 장모음.
 *  - UNCONFIRMED: 아직 기록으로 남지 않은 세부 표기 구분(별도 표시).
 */
window.SULORA_MAPPING = (function () {
  "use strict";

  /* 자모 대응 (4차 마감 문자표 기준) */
  const LETTERS = [
    // 자음
    { id: "p",  roman: "p",  ipa: "/p/" },
    { id: "t",  roman: "t",  ipa: "/t/" },
    { id: "k",  roman: "k",  ipa: "/k/" },
    { id: "b",  roman: "b",  ipa: "/b/" },
    { id: "d",  roman: "d",  ipa: "/d/" },
    { id: "g",  roman: "g",  ipa: "/g/" },
    { id: "m",  roman: "m",  ipa: "/m/" },
    { id: "n",  roman: "n",  ipa: "/n/" },
    { id: "s",  roman: "s",  ipa: "/s/" },
    { id: "h",  roman: "h",  ipa: "/h/" },
    { id: "l",  roman: "l",  ipa: "/l/" },
    { id: "r",  roman: "r",  ipa: "/r/" },
    { id: "w",  roman: "w",  ipa: "/w/" },
    { id: "y",  roman: "y",  ipa: "/j/" },
    { id: "ng", roman: "ng", ipa: "/ŋ/" },
    { id: "ny", roman: "ny", ipa: "/ɲ/" },
    // 모음: a는 모음 받침(carrier) 자체가 글자, e i o u는 글자 위 부호
    { id: "a", roman: "a", ipa: "/a/", vowel: true, mark: null },
    { id: "e", roman: "e", ipa: "/e/", vowel: true, mark: "v-e" },
    { id: "i", roman: "i", ipa: "/i/", vowel: true, mark: "v-i" },
    { id: "o", roman: "o", ipa: "/o/", vowel: true, mark: "v-o" },
    { id: "u", roman: "u", ipa: "/u/", vowel: true, mark: "v-u" },
  ];

  /* 파찰음 (고유어에 없는 소리, 2026-12-22 확정) */
  const AFFRICATES = [
    // ty ≡ c, dy ≡ j — t/d에 받침 기호 + y 자음. Radya = r + d(받침) + y(부호x)
    { id: "c", roman: "c", ipa: "/t\u0283/", digraph: "ty" },
    { id: "j", roman: "j", ipa: "/d\u0292/", digraph: "dy" },
  ];

  /* 장모음 표기 (기록관 관례: Bâsa â / Sûlora û / î·û = /iː·uː/) — CONVENTION */
  const LONG_CIRCUMFLEX = {
    "\u00E2": { base: "a", label: "aː" }, // â
    "\u00EA": { base: "e", label: "eː" }, // ê
    "\u00EE": { base: "i", label: "iː" }, // î
    "\u00F4": { base: "o", label: "oː" }, // ô
    "\u00FB": { base: "u", label: "uː" }, // û
  };
  const LONG_COLON = "\u02D0"; // ː — 접미식 장모음 표기도 함께 받는다 (CONVENTION 확장, 잠정)

  /* 어중 분리 이스케이프: n.g = n+g, n.y = n+y (ng/n y 조합 구분용) — 잠정 규칙 */
  const ESCAPE_DOT = ".";

  /* 표준 토큰 우선순위: 긴 표기 우선 (요구사항) */
  const MULTI = [
    { src: "ny", id: "ny", status: "confirmed" },
    { src: "ng", id: "ng", status: "confirmed" },
  ];

  /* 확정된 대응 규칙 (2026-12-21 사용자 확정으로 승격) — 화면에 별도 섹션 표시 */
  const CONFIRMED = [
    {
      id: "romanization-confirmed",
      title: "술로라 자모 ↔ 로마자 대응 — 확정",
      detail:
        "16자음 + 5모음의 로마자 대응과 받침 표기 규칙이 2026-12-21 사용자 결정으로 확정되었습니다. (기존 기록관 항목 \u201CSûlora 문자의 세부 사항\u201D은 Unknown이었으나, 이 결정으로 자모 대응은 확정 규칙으로 취급합니다.)",
    },
    {
      id: "coda-rule-confirmed",
      title: "받침 표기 규칙 — 확정",
      detail:
        "음절 끝 자음은 자체 글자로 쓰고 그 위에 받침 부호를 얹습니다. 어중에서도 모음을 가지지 않은 자음은 같습니다. 예) harat = h(부호 없음) + r(부호 없음) + t(위에 받침 부호), tulak = t(위에 물결) + l(부호 없음) + k(위에 받침 부호), Aksor = a(독립모음) + k(위에 받침) + s(o 부호) + r(위에 받침). 받침과 모음 부호는 동시에 쓰지 않습니다.",
    },
    {
      id: "affricate-confirmed",
      title: "파찰음 ty·dy ≡ c·j — 확정",
      detail:
        "고유어에 없는 파찰음은 ty(≡c), dy(≡j)로 적습니다. t/d를 받침 기호를 얹은 자체 글자로 쓰고 y를 다음 자음으로 둡니다. 예) Radya = r(부호 없음) + d(받침) + y(부호 없음). 로마자로 c, j를 입력해도 같은 결과가 나옵니다.",
    },
  ];

  /* 아직 기록되지 않은 세부 — 잠정(작업용) 규칙으로 화면에 표시 */
  const UNCONFIRMED = [
    {
      id: "long-vowel-input",
      title: "장모음 입력 방식 — 관례 기반",
      detail:
        "세로플렉스(â ê î ô û)를 기본으로 받고, 모음 뒤 ː(예: oː)도 함께 받습니다. 세로플렉스 표기는 기록관 보존 기록(Bâsa, Sûlora, 이전 표기표의 î/û)에 근거하지만, 현재 문자 체계에서의 공식 장모음 입력 규칙은 별도 확정 기록이 없습니다.",
    },
    {
      id: "ng-ny-ambiguity",
      title: "어중 ng·ny와 n+g·n+y의 구분 — 잠정",
      detail:
        "긴 표기(ng, ny)를 우선 인식합니다. n+g, n+y로 쓰려면 마침표로 분리하세요(예: n.ga, n.yo). 이 이스케이프 규칙은 변환기 작업용이며 실제 표기 체계에서는 미확정입니다.",
    },
    {
      id: "onsetless-consonant",
      title: "단어 첫 무모음 자음(n.ga의 n 등) — 잠정",
      detail:
        "단어가 모음 없이 자음으로 시작하는 경우(이스케이프 n.ga의 n처럼 뒤에 또 자음이 오는 경우)는 부호 없는 자체 글자로 둡니다. 어중·어말 무모음 자음과 달리 이 위치의 표기는 별도 확정 기록이 없어 잠정 처리합니다.",
    },
    {
      id: "spacing-modes",
      title: "띄어쓰기 표시 두 방식 — 변환기 표시 옵션",
      detail:
        "전통 표기(기본, OFF)는 단어 사이 공백을 제거하고 문장부호와 줄바꿈만 유지합니다. 띄어쓰기 표기(ON)는 로마자 원문의 단어 경계를 유지합니다. 공백 제거는 결과 표시 단계에서만 적용되며 원문 입력과 단어 경계 정보는 항상 보존됩니다.",
    },
    {
      id: "non-latin",
      title: "로마자 외 문자 — 지원 외",
      detail:
        "한글·숫자 등 로마자가 아닌 문자는 변환하지 않고 입력 위치에 그대로 표시하며, 결과 복사 시에도 유지됩니다.",
    },
  ];

  return { LETTERS, AFFRICATES, LONG_CIRCUMFLEX, LONG_COLON, MULTI, ESCAPE_DOT, CONFIRMED, UNCONFIRMED };
})();
