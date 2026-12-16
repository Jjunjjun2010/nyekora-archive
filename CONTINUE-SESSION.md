# Nyekora 기록관·회의 AI 개선 작업 — 이월 요약 (2026-12-16)

> Continue(또는 다른 AI)에서 이어서 작업할 때 이 파일을 그대로 참조하거나,
> 맨 아래 "복사용 시작 프롬프트"를 채팅 첫 메시지로 붙여넣으면 됩니다.

## 1. 프로젝트 위치와 특징
- 작업 폴더: `C:\Users\user\OneDrive\nyekora-archive` (git 저장소, GitHub Pages + Supabase 연동)
- 서비스: 니에코라 설정 기록관(정적 웹) + 마을 시뮬레이터 + NPC 회의(AI)
- 모든 검색·프롬프트 기능은 **기록관 데이터(Supabase `nyekora_archive` 동기화분 포함)를 읽는다. 로컬 고정 아님.**

## 2. 이번 세션에서 완료한 일
**목표**: NPC들이 사용자 메모만 보지 않고 기록관의 Canon/우선순위 자료까지 활용하게 만들기.

1. `village/npc-lore.js` — `getMeetingLore()` 추가
   - 주제·메모·조합 쿼리로 **모든 카테고리** 검색(동일 카테고리 제한 없음)
   - 상태별 그룹화: `Canon / Proposal / Unknown / Conflict`
   - 같은 태그·검색어를 공유하는 **관련 Canon 적극 보강**(범용 카테고리 태그는 제외해 노이즈 감소)
   - `priority-analyzer.js` 연동: 우선순위 분석기가 있으면 Proposal을 검토 우선순위 순 정렬(읽기 전용)
   - AI 전달분은 상태 균형(Canon 4 / Proposal 4 / Unknown 2 / Conflict 2, 최대 12)
   - `searchResult: "found" | "insufficient" | "none"`, 항목별 `reason`(관련 이유), `cName`(카테고리 표시명) 부착
   - 기존 `getRelevant()`는 그대로 보존(하위 호환, Ruwata 대화에서도 사용)
2. `village/meeting-ai-engine.js` — `collectMeetingLore()`, `buildLoreUsage()` 추가, lore 상한 12
3. `supabase/functions/_shared/meeting-core.mjs` — 프롬프트 강화 (아래 규칙 참조)
4. `supabase/functions/meeting-ai/index.ts` — `MAX_LORE_ITEMS` 6 → 12
5. `village/meeting-ai-ui.js` + `meeting.css` — **'참고한 기록관 자료' 영역** 추가
6. `village/meeting-ai-store.js` — 기록에 `lore`/`loreUsage`/`searchResult` 저장·정규화(Supabase `meeting_ai_records`의 JSON에 함께 동기화됨)
7. `village/index.html` — `../priority-analyzer.js` 로드 추가
8. `tests/npc-lore-meeting.test.mjs` 신규 + 기존 4개 테스트 파일 확장
9. README 12-9절 문서화
10. **Supabase Edge Function `meeting-ai` 배포 완료** (version 3, ACTIVE, verify_jwt=true)

## 3. 이번 기능의 핵심 규칙 (꼭 지켜야 함!)
**세 가지 구분** (서버 프롬프트에 그대로 명시되어 있음):
1. 기존 확정 설정 = `Canon` → **변경하지 않고 판단의 기준으로만** 사용. 특별한 충돌 근거가 없으면 다시 확정 대상으로 꺼내지 않음.
2. 작성자가 검토 중인 설정 = `Proposal` → 기존 설정과 **연결·보완·충돌** 여부를 검토.
3. 새로운 제안 = NPC의 아이디어 → 반드시 '제안'임을 밝히고 결과는 **Proposal로만 보존**.

이밖의 원칙:
- 사용자 메모는 `[사용자 메모 — 참고 입력 (기록관 확정 자료와 별개)]`로 구분해 전달. 메모에만 있는 내용을 Canon처럼 말하지 않음.
- 자료를 찾지 못했다고 설정이 없다고 단정하지 않음(설정 부재 아님). 근거 부족 시 추측으로 채우지 않음.
- 회의 결과는 항상 `Proposal`, `official:false`. **Canon을 AI가 수정·승격하는 것은 절대 금지.**
- NPC 4명(루와타·메이라·타룬·라웨란)의 성격·전문 분야는 `village/meeting-npcs.js`와 `NPC_ROLE_GUIDE`로 유지.
- 규칙 기반 회의(`meeting-engine.js` / `meeting-ui.js` / `meeting-store.js`)는 이번 작업 범위 밖 — 건드리지 말 것.
- NPC 간 토론 기능도 이번에 구현하지 않음(의견 생성만).

## 4. 데이터 흐름 (요약)
```
회의 시작 (meeting-ai-ui.js startMeeting)
  → engine.collectMeetingLore(topic, memo)   [npc-lore.js getMeetingLore]
     → 상태별 그룹 + 균형화 promptItems + searchResult
  → runner가 NPC마다 meeting-ai Edge Function opinion 호출
     → 서버가 프롬프트 구성(meeting-core.mjs) → GLM(ollama.com) 호출 → JSON 검증
  → 의견마다 meeting-ai-store.js가 자동 저장
     (localStorage["nyekora-village:ai-meetings:v1"] + Supabase meeting_ai_records)
  → 화면에 '참고한 기록관 자료' 영역 (사용한 자료 / 검색했으나 미사용 자료 / 없음·부족 구분)
```

## 5. 변경 파일 목록 (git status 기준, 2026-12-16)
| 파일 | 변경 내용 |
|---|---|
| `village/npc-lore.js` | `getMeetingLore` 등 회의용 확장 검색 추가 / SYNONYMS 보강 |
| `village/meeting-ai-engine.js` | `collectMeetingLore`, `buildLoreUsage` 추가 / DEFAULT_LORE_LIMIT 12 |
| `village/meeting-ai-ui.js` | 참고 자료 영역 렌더링 + startMeeting에서 회의용 검색 사용 |
| `village/meeting-ai-store.js` | `lore`/`loreUsage`/`searchResult` 정규화·저장 / VERSION v2 |
| `village/meeting.css` | `.ai-lore-*` 스타일 추가 |
| `village/index.html` | `priority-analyzer.js` 로드 |
| `supabase/functions/_shared/meeting-core.mjs` | 세 가지 구분·기존 설정 검토·자료 부족 규칙 / lore 12 / sourceRefs 지시 강화 |
| `supabase/functions/meeting-ai/index.ts` | MAX_LORE_ITEMS 12 |
| `village/meeting-npcs.js` 외 | 변경 없음(전문 분야 유지 — 확인만 함) |
| `README.md` | 12-9절 문서화 |
| `tests/…`(5개 파일) | 기존 테스트 보존 + 신규 테스트 |
| `tests/npc-lore-meeting.test.mjs` | **신규** |

## 6. 테스트와 배포 상태
- 전체 테스트: `node --test tests/` → **88 pass / 0 fail** (저장소 최상단에서 실행)
- Edge Function: `npx --yes supabase functions deploy meeting-ai --remote=yzytuvsjsbmyxsybixru` 로 배포됨.
  (버전 3 ACTIVE. 재배포 필요 시 동일 명령. PowerShell stderr 경고는 무해.)
- 참고: `npc-lore.js` 변경은 정적 파일이므로 GitHub Pages push 시 자동 반영.

## 7. 남은 할 일 (다음 작업 제안, 우선순위 순)
1. **git 커밋/푸시**: 위 변경 파일들이 아직 커밋되지 않음.
2. **브라우저 수동 확인**: `village/index.html` → NPC 회의 → 주제 "문법과 문자 체계" + 임의 메모로 실행.
   확인할 것: ① '참고한 기록관 자료' 영역 표시, ② 상태 배지(Canon/Proposal…), ③ 참고한 NPC 표시, ④ 자료 없음/부족 메시지, ⑤ 자동 저장·재시도 정상.
3. (선택) 규칙 기반 회의 엔진(`meeting-engine.js`)도 `getMeetingLore`로 교체할지 논의 — 이번 범위 밖이므로 사용자와 상의 후 착수.
4. (선택) `npc-lore.js`의 SYNONYMS가 부족하면 추가 단어 확보(예: 직물 관련 용어).

이어서 작업할 때도 이 규칙 섹션(§3)을 우선 지키며, 위 요약과 다른 방향으로 확장하려면 사용자에게 먼저 확인할 것.

## 8. 복사용 시작 프롬프트 (이 박스 전체를 Continue 첫 메시지로 붙여넣기)
```text
nyekora-archive 프로젝트(C:\Users\user\OneDrive\nyekora-archive)에서 이어서 작업한다.
먼저 CONTINUE-SESSION.md 파일을 참고해 맥락을 파악하라.

지금까지의 완료 사항: 기록관 자료 검색 강화(getMeetingLore), AI 프롬프트 세 가지 구분,
'참고한 기록관 자료' UI 영역, lore/loreUsage 저장, Supabase meeting-ai v3 배포, 테스트 88개 통과.

반드시 지킬 규칙(CONTINUE-SESSION.md §3):
- 회의 결과는 항상 Proposal로 저장, Canon을 AI가 수정/승격 금지
- Canon=기준(변경 금지), Proposal=검토 대상, 새 제안=Proposal 보존
- 규칙 기반 회의(meeting-engine.js)와 NPC 성격은 변경 금지
- 변경 후 node --test tests/ 전체 통과 확인

이제 다음 작업을 진행하라: CONTINUE-SESSION.md §7의 남은 할 일 중 1) git 커밋/푸시 준비 2) 브라우저 수동 확인 체크리스트 작성.
```
