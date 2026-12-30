# 초안 상태 사다(status-ladder) — 워크플로우 초안 전용

- 작성일: 2026-12-29 / 현재 모든 생성 파일의 상태: **`unreviewed-draft`**
- **기록관 항목 상태(`entries.json`의 `s`: `Canon` / `Proposal` / `Unknown` / `Rejected`)와 이 문서의 워크플로우 초안 상태는 완전히 별개다.** 여기서 초안 상태를 올려도 기록관 Canon 항목 상태는 절대 바뀌지 않는다.

## 1. 상태 단계 정의

| 단계 | 상태값 | 의미 | 다음 단계로 올리는 조건 | 승인 주체 |
| --- | --- | --- | --- | --- |
| 0 | `unreviewed-draft` | 자동 생성된 초안. 사용자가 아직 검토·승인하지 않음 | 사용자가 문구·매핑·비용표를 읽고 검토 완료 | 사용자 |
| 1 | `reviewed-local` | 사용자가 초안 내용을 로컬에서 검토함 | 특정 웨이브 실행을 명시적으로 승인 | 사용자 |
| 2 | `ready-for-wave` | 해당 웨이브 실행이 승인됨(크레딧 소모 가능 상태) | 실제 TensorArt에서 1장 테스트로 UI 실차감 확인 + 비교 묶음 설정 고정 확인 | 사용자 |
| 3 | `running-verified` | 묶음 생성 진행·결과 JSON 기록 중 | 해당 묶음 결과가 `results/` 스키마대로 기록되고 비호환/무효 건이 분리됨 | 사용자(채점 결과 기록) |
| 4-A | `trigger-verified` | (`trigger-check` 전용) 비교를 마치고 기본 트리거가 확정됨 | 사용자가 `nyekora` 또는 `nyekora_style` 중 하나를 확정해 매트릭스 `triggerModeDefault`에 반영 승인 | 사용자 |
| 4-B | `validated-in-phase1` | 해당 매트릭스 1차 검증 통과(평균 점수·심각 결함 기준 충족) | 사용자가 채점표와 환류 금지 여부를 확인 | 사용자 |
| 보류 | `needs-retake` / `escalating` | 재촬영 필요 / 반복 결함으로 에스컬레이션 중 | 재촬영 통과 또는 상위 단계 처방 검증 | 사용자 |
| 종료 | `deprecated` / `invalidated` | 폐기된 초안 / 비호환 베이스·프롬프트 변경 등으로 무효화 | 폐기 사유 기록 후 보관(삭제하지 않음) | 사용자 |

## 2. 상태 전이 공통 규칙

- 초안 상태를 `unreviewed-draft`에서 `ready-for-wave` 이상으로 바꾸는 결정은 **항상 사용자**가 한다. 스크립트가 임의로 승격하지 않는다.
- `triggerModeDefault`는 현재 모든 매트릭스에서 `nyekora`로 잠겨 있으나 **확정값이 아니라 미검증 기본값**이다. `trigger-check` 결과 후 사용자 확정 시 일괄 변경한다.
- 아래 기록관 `Rejected` 항목 4개는 어떤 프롬프트·`relatedEntries`·`contextEntryIds`·채점 환류에도 쓰지 않는다(검증 스크립트로 0건 참조 확인):
  - `n-mxpedgef`
  - `loan-affricate-ts-ds`
  - `loan-temaha-loan-classification`
  - `loan-basa-bare-spelling`

## 3. 현재 파일별 상태표 (전부 `unreviewed-draft`)

| 파일 | `draftStatus` / 문서 상태 | 다음 상태로 올리려면 |
| --- | --- | --- |
| `README.md` | `unreviewed-draft (문서 헤더 기준)` | 사용자가 내용 검토 후 `reviewed-local`로 승인 |
| `status-ladder.md` | `unreviewed-draft (본 문서)` | 사용자가 내용 검토 후 `reviewed-local`로 승인 |
| `canon-image-map.draft.json` | `unreviewed-draft` | 사용자가 내용 검토 후 `reviewed-local`로 승인 |
| `prompt-templates.draft.json` | `unreviewed-draft` | 사용자가 내용 검토 후 `reviewed-local`로 승인 |
| `recurrent-failures.draft.json` | `unreviewed-draft` | 사용자가 내용 검토 후 `reviewed-local`로 승인 |
| `test-matrix.trigger-check.draft.json` | `unreviewed-draft` | 사용자가 내용·비용·설정 검토 (`trigger-check` 실행·비교 후 `trigger-verified`) |
| `test-matrix.masked-dancer.draft.json` | `unreviewed-draft` | 사용자가 내용·비용·설정 검토 (해당 웨이브 승인 후 `ready-for-wave`) |
| `test-matrix.architecture.draft.json` | `unreviewed-draft` | 사용자가 내용·비용·설정 검토 (해당 웨이브 승인 후 `ready-for-wave`) |
| `test-matrix.items.draft.json` | `unreviewed-draft` | 사용자가 내용·비용·설정 검토 (해당 웨이브 승인 후 `ready-for-wave`) |
| `test-matrix.patterns.draft.json` | `unreviewed-draft` | 사용자가 내용·비용·설정 검토 (해당 웨이브 승인 후 `ready-for-wave`) |
| `test-matrix.people.draft.json` | `unreviewed-draft` | 사용자가 내용·비용·설정 검토 (해당 웨이브 승인 후 `ready-for-wave`) |
| `results/README.md` | `unreviewed-draft` (문서 헤더 기준) | 첫 실제 결과 기록 전 스키마 검토 |

- `results/README.md`도 상태 표기 일관성을 위해 문서 상단에 `draftStatus: unreviewed-draft`를 명시한다.
- `canon-image-map.draft.json`의 캡션 매핑 전 항목은 추가로 `visualCheckStatus: "not-yet-visually-inspected"` 상태다. 이것은 파일의 `draftStatus`와 다른 **시각 확인 여부** 축이며, 사용자가 원본 이미지를 보고 확인하기 전까지 시각 확인 완료로 간주하지 않는다.
