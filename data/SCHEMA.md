# 니에코라 기록관 데이터 스키마 (P1-1)

> 기준: 2026-12-29. 이 문서는 `data/entries.json` 항목 구조의 최소 명세입니다.
> 검증의 단일 소스는 `tools/build_data.py`이며, 이 문서는 그 규칙을 사람용으로 고정합니다.

## 1. 파일 역할

- `data/entries.json` — 항목(엔트리) 배열. **콘텐츠 SSOT**.
- `data/categories.json` — 분야 메타(`meta.statuses`, `categories[]`).
- `data/sources.json` — 출처 목록(엔트리의 `src` 참조 대상).
- `nyekora-data.js` — 위 데이터로부터 `build_data.py`가 생성하는 번들(직접 편집 금지).

## 2. 항목 공통 필드

### 필수(모든 항목)

| 필드 | 타입 | 규칙 |
|---|---|---|
| `id` | string | 비어 있지 않음, 전역 유일. 현행 slug 형식 유지(리네임 금지). |
| `c` | string | `categories.json`의 category id (`language/music/history/clothing/society/architecture`). |
| `s` | string | `Canon` \| `Proposal` \| `Unknown` \| `Conflict` \| `Rejected`. |
| `t` | string | 제목. |
| `v` | integer | `>= 1` (1=1차 자료, 2=2차 자료 권장). |
| `lg` | string | 언어 코드(예: `ko`). |
| `src` | array | 출처 참조 배열. 각 항목은 `[sourceId, locator/note]`. `sourceId`는 `sources.json` id 또는 `custom:<이름>`. |
| `tags` | string[] | 태그 배열. |
| `claim` | string | 비어 있지 않은 설명/주장 본문. |

### 기존 선택 필드(있는 경우 유지)

| 필드 | 타입 | 의미 |
|---|---|---|
| `ex` | string | 예시/보충. |
| `dec` | string | 결정/판정 메모. |
| `hint` | string | 자료 단서. |
| `res` | string | 해소/정리 메모. |
| `conf` | array | 텍스트형 충돌 메모(기존 형식 유지). |
| `meeting` | object | 회의 보고서 메타/본문(회의 항목). |
| `localOnly` | boolean | 로컬 전용 표시. |
| `official` | boolean | 공식 여부 표시(회의 산출물 맥락). |

## 3. P1-1 메타데이터 확장 (optional)

모든 필드는 **선택**이다. 미기재는 "미분류/기본값"으로 간주하며, 기존 165개는 채우지 않아도 검증을 통과한다.
값을 채울 때는 **메타만 추가**하고 Canon 본문/상태(`claim/ex/dec/s` 등)는 변경하지 않는다(P1-5 원칙).

| 필드 | 타입 | 허용값 | 기본(미기재) | 의미 |
|---|---|---|---|---|
| `entityType` | string | `concept` \| `person` \| `place` \| `event` \| `item` \| `language` \| `organization` | 미분류 | 개체 종류. |
| `impl` | string | `none` \| `visual` \| `rules` \| `simulation` \| `verified` | `none` | 구현 상태(정본↔구현 혼동 방지 축). |
| `era` | string[] | `"pre"`,`"1"`..`"10"`,`"modern"`,`"post"`,`"unknown"` | `[]` | 시대 축(다중 가능). |
| `aliases` | string[] | 비어있지 않은 문자열, 중복 없음 | `[]` | 별명/이칭/표기 변형(검색·역링크용). |
| `importance` | string | `core` \| `normal` \| `minor` | `normal` | 중요도(우선 노출/백필 기준). |
| `relations` | object[] | 아래 관계 객체 | `[]` | 항목 간 명시적 연결. |

### 판정 기준 (2026-12-29 백필 기준, 이후에도 이 기준을 유지)

- `impl`: `none`(기본, 구현 없음) → `visual`(시각물로 구현) → `rules`(코드에 규칙으로 구현) → `simulation`(시뮬레이션·게임 루틴에서 동작) → `verified`(구현 + 테스트/스모크 검증 통과). 상승 축이며 현재 배정 예:
  - `visual`: 마을/건축 시각 구현(village.css·SVG) 항목 6건.
  - `rules`: 술로라 변환기에 규칙이 구현된 항목(자모·파찰음 표기) 2건.
  - `simulation`: NPC 회의 시뮬레이션 산출물(회의 보고서) 4건.
  - `verified`: 현재 0건(테스트로 검증된 구현이 생기면 사용).
- `aliases`: 고유명사·이칭·표기 변형만(검색·역링크용). 낱말 나열 같은 본문 성분은 넣지 않는다. 의미 있는 값이 없으면 미기재.
- `era`: 서술이 실제로 놓인 시대가 명확할 때만. 시대를 특정할 수 없는 항목(언어 규칙 등)은 미기재(= 미분류)로 둔다.

### `relations` 항목

```json
{ "type": "related", "target": "arch-harat-name", "note": "선택 메모" }
```

- `type` (필수): `related`(연관) | `prerequisite`(선행/의존) | `conflict`(충돌/긴장) | `uses`(참조·사용) | `mentions`(등장/언급, 역링크용).
- `target` (필수): 존재하는 엔트리 `id`. 자기참조 금지.
- `note` (선택): 문자열, 1줄 근거.
- 허용 키: `type`, `target`, `note`만.

## 4. 검증 규칙 (`build_data.py`)

- 필수 필드/기존 규칙: id 유일·비공백, 상태/분야 유효, `v`는 1 이상 정수, `src` 참조 유효, `claim` 비공백, `tags` 배열.
- P1-1 선택 필드: **존재할 때만** 타입/허용값/중복/참조 무결성 검사.
- 알 수 없는 최상위 키는 현재 차단하지 않음(하위호환). 단, `relations` 항목 내부의 알 수 없는 키는 차단.
- 검증 실패 시 `nyekora-data.js`/`priority-reference.js`를 갱신하지 않고 종료.

## 5. 변경 절차

1. `data/entries.json`(또는 categories/sources) 수정.
2. `python tools/build_data.py` 실행(검증 + 번들 재생성).
3. `node --test tests/` 실행.
4. 데이터 변경은 diff에서 의도한 필드만 바뀌었는지 확인(특히 P1-5는 메타 필드만).

## 6. 명시적 비목표 (이번 스키마에서 하지 않음)

- 엔트리 `id` 리네임/체계 변경.
- `src`와 별개의 `source` 필드 추가(의미 중복/충돌).
- `placeId/personIds` 중복 축 추가(필요 시 relations로 표현, 추후 재검토).
- Canon 본문/상태의 자동 변경.
