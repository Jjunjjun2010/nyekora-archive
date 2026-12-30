# 니에코라 이미지 생성 워크플로우 초안 (기존 LoRA 재사용 · TensorArt)

- 생성일: 2026-12-29 / 스키마 버전: `0.1.0-draft` / 상태: **전 파일 `unreviewed-draft`(검토 전 초안)**
- 목적: 기존 LoRA(`C:\Users\user\Downloads\기존 로라.safetensors`, FLUX.2 Klein 9B Base 학습)를 TensorArt에서 그대로 재사용해 니에코라 문화 일관성을 검증·유지한다.
- 범위 밖(이번 작업에서 보류·금지): **모델 교체·신규 LoRA 재학습·GPU 임대·클라우드 학습**. 기록관 Canon 본문/상태(`data/entries.json` 등) 및 학습 원본 폴더(`C:\Users\user\니에코라 자료`) 수정 금지. 커밋·푸시 금지.
- 비용 상한(사용자 확정): **TensorArt 크레딧 690~700** + **Ollama 텍스트 검수 예산 최대 $3(권장 $0.5~1, 현재 Ollama API 잔액 약 $6.8 중)**. Ollama 크레딧은 이미지 생성에 쓸 수 없으므로 **이미지 생성 예산은 TensorArt 690~700 크레딧뿐**이다. Ollama 쪽은 GLM 등 텍스트 모델을 API 또는 `ollama run`으로 호출해 프롬프트·실패 태그·`nextSingleFixKo` 일관성 검수에만 제한적으로 쓰고, 나머지 잔액은 더 어려운 작업(고난도 클라우드 모델 작업 등)을 위해 아껴 둔다(GPU 임대·재학습 비용 0원).
  - **Ollama 텍스트 검수의 한계**: 최종 시각 채점(6축)과 성별 인상 기록은 반드시 사람이 수행한다(`visualReviewByHuman: true`). 텍스트 모델은 `results/` 레코드의 필드 누락·모순 점검, 실패 태그 분류 보조, 다음 프롬프트 단일 수정안(`nextSingleFixKo`) 문안 다듬기에만 쓰며, `caption-only`·`non-lore`·`style-reference-external` 요소를 Canon으로 승격시키는 근거로 쓰지 않는다.

> **파일 성격 안내**: 이 폴더의 `*.draft.json`은 **TensorArt 사이트 내부의 네이티브 draft 파일 형식이 아니라, 이 아카이브가 정의한 워크플로우 명세서**다. TensorArt 웹 UI에 JSON 파일을 업로드해서 돌리는 것이 아니라, 명세서에 적힌 프롬프트·네거티브·LoRA weight·시드·설정값을 TensorArt 생성 화면에 입력해 만들고 결과를 `results/` 규격대로 기록하는 방식이다.
>
> **TensorArt 업로드 장애 주의**: 사용자 보고 기준 현재 TensorArt의 이미지 업로드가 원활하지 않다. 따라서 1차 테스트는 **text-to-image + LoRA 모델 weight 조절만**으로 수행하고, 이미지 업로드가 필요한 img2img·참조 제어·인페인팅 보정은 업로드 기능 복구 확인 후로 미룬다.
> **정식 ComfyUI 워크플로우**: 이 폴더는 명세서 초안이며, 실제로 ComfyUI/TensorArt에 로드해 돌리는 정식 워크플로우 파일(코어 노드만 사용, UI+API 2종 포맷)은 **`data/comfyui-workflows/`** 에 있습니다(W1 트리거 확정 9그래프, 값은 이 폴더 매트릭스에서 자동 복사).

## 1. 파일 구성

| 파일 경로(기준: `data/images-workflow/`) | 형식 | 내용 | 비고 |
| --- | --- | --- | --- |
| `README.md` | Markdown | 워크플로우 총괄 설명서·비용표·실행 순서 | 본 문서 |
| `status-ladder.md` | Markdown | 초안 상태 단계 정의와 전 파일 현재 상태 표 | Canon 상태(`s`)와 별개 |
| `canon-image-map.draft.json` | JSON | 요소 조각 카탈로그(61개) + 캡션 49개·무캡션 이미지 19개 매핑·편향 통계 | 모든 캡션 `visualCheckStatus` = 시각 확인 전 |
| `prompt-templates.draft.json` | JSON | 범주 5종 템플릿 풀·조립 규칙·제외 토큰·기본 추론 설정 | scene은 2차라 조합 비워 둠 |
| `recurrent-failures.draft.json` | JSON | 반복 결함 누적 스키마·임계값·에스컬레이션·재학습 게이트 | `records`는 비어 있음(실제 생성 후 누적) |
| `results/README.md` | Markdown | 결과 JSON 필수 필드·6축 채점·예시 코드블록 | `results/`에 실제 `.json` 파일은 만들지 않음 |
| `test-matrix.trigger-check.draft.json` | JSON | 트리거 문구·순수 기준선 비교 (variant 9개, 기본 활성 9개) | test-matrix.trigger-check |
| `test-matrix.masked-dancer.draft.json` | JSON | 가면 무용수 A-D 남성 체형 문제 검증 (variant 8개, 기본 활성 4개) | test-matrix.masked-dancer |
| `test-matrix.architecture.draft.json` | JSON | Harat·Welora 건축 일관성 검증 (variant 4개, 기본 활성 3개) | test-matrix.architecture |
| `test-matrix.items.draft.json` | JSON | 의전·사물·악기 단독 일관성 (variant 11개, 기본 활성 10개) | test-matrix.items |
| `test-matrix.patterns.draft.json` | JSON | Canon 문양 3종 단독 시트 (variant 4개, 기본 활성 3개) | test-matrix.patterns |
| `test-matrix.people.draft.json` | JSON | 평민·귀족·왕 단독 전신 일관성 (variant 6개, 기본 활성 6개) | test-matrix.people |

- 파일 수 요약: `data/images-workflow/` 바로 아래 `.draft.json` 9개 + `.md` 2개, `results/` 아래 `README.md` 1개. 그 외 파일은 없다.

## 2. 기존 LoRA·체크포인트·학습 데이터 실측

### 2.1 호환 체크포인트(반드시 일치시킬 것)

- 체크포인트: **FLUX.2-Klein-Base - 9B** (TensorArt ID `954688092487332680`, base 태그 `FLUX_2_KLEIN_9B_BASE`)
- URL: <https://tensor.art/models/954688092487332680>
- LoRA 학습 베이스: `flux-2-klein-base-9b.safetensors` / `baseModelVersion=flux_2_klein_9b`.
- FLUX.2 Klein 9B에는 Base(비증류, FLUX_2_KLEIN_9B_BASE)와 Distilled(4스텝 증류, 4~10 steps / cfg 1~1.5 권장)가 따로 있다. 이 LoRA는 ss_sd_model_name=flux-2-klein-base-9b.safetensors, base version=flux_2_klein_9b로 Base에서 학습됐으므로 1순위는 Base 계열이다. 4스텝 Distilled 체크포인트나 Klein 4B, FLUX.1, SDXL/SD1.5에 얹어 강도만 바꾼 비교는 무효(invalid-incompatible-base)로 처리한다.
- 비호환 체크포인트에서 생성한 이미지는 결과 JSON에 `compatibilityStatus: "invalid-incompatible-base"`, `failureTags: ["incompatible-base"]`를 기록하고 평균 점수·반복 결함 집계에서 **제외**한다.

### 2.2 LoRA 내부 구조 → 무엇을 조절하는가

- 텐서 수 336개, 모듈 112개, 전부 `lora_unet_*` 네임스페이스(DiT 본체) 아래에만 존재. 별도 CLIP/텍스트 인코더용 LoRA 텐서는 **없다**.
- `networkDim(rank)=64`, `alpha=32.0`(실제 alpha 텐서 값 실측 → alpha/rank = 0.5), `networkArgs={"factor": "8"}`.
- 따라서 TensorArt UI에서는 **LoRA 모델 weight(Strength) 하나만** `0 / 0.8 / 0.9 / 1.0`으로 바꾼다. 텍스트 인코더 강도를 따로 맞출 필요가 없고, 있다면 0으로 둔다.

### 2.3 학습 당시 데이터셋과 현재 폴더의 불일치

- 학습 메타상 num_repeats=20, batch_size=1, ss_num_train_items=1220(=61×20), 5에포크 6,100스텝이다. 즉 학습 당시 데이터셋으로 집계된 항목은 61개다. 현재 폴더는 이미지 68개(PNG 60, JPG 8), 캡션 TXT 49개이므로 현재 폴더 상태와 학습 당시(2026-10-25) 데이터셋 상태가 다르다. 헤더에 ss_tag_frequency나 캡션 원문이 저장돼 있지 않아 학습 당시 61개 캡션의 정확한 단어 빈도는 복원할 수 없다. 따라서 캡션 통계는 "현재 남아 있는 49개 캡션 기준"으로만 해석한다.
- 캡션 49개 모두 앞머리가 `nyekora_style`이다. 이 중 45개는 `nyekora_style, `(쉼표 있음), 4개는 쉼표 없이 바로 이어진다(`cloud1.txt`, `lotus.txt`, `lotus2.txt`, `temple.txt`).

### 2.4 현재 49개 캡션에서 확인되는 편향(정확 토큰 vs 파일 언급 수)

아래 수치는 `canon-image-map.draft.json`의 `captionStatistics.watchTokenStats`에서 계산된 값이다(캡션 앞 `nyekora_style` 접두어를 뗀 뒤 토큰 분석).

| 토큰(구절) | 정확 토큰 발생 수 | 이 구절을 포함한 파일 수(부분 문자열 기준) | Canon 대조 메모 |
| --- | ---: | ---: | --- |
| `jewelry` | 28 | 31 | 금속 장신구 자체는 Canon이나 빈도가 사롱/상의 구조보다 압도적 |
| `necklace` | 26 | 27 | Canon 장신구이나 최상위 빈도 — 목걸이 없는 평민/상체 실루엣 학습을 방해 |
| `bracelet` | 23 | 23 | — |
| `earrings` | 19 | 19 | — |
| `armlet` | 16 | 16 | — |
| `sandals` | 19 | 20 | — |
| `black hair` | 24 | 24 | Canon에 흑발 규정 없음(caption-only 외형 편향) |
| `dark skin` | 7 | 7 | Canon에 피부색 규정 없음(caption-only) — dark-skinned 병기 파일 6개는 모두 이 7개 파일에 중복 포함되므로 합집합도 7개 파일 |
| `sarong` | 0 | 1 | Canon 핵심 하의(사롱 랩)인데 거의 언급 안 됨(warrior 지시문 속 짧은 사롱 패널 정도) |
| `sash` | 1 | 3 | 정확 토큰 1건, diagonal sash 포함 시 파일 수 증가(부분 문자열 기준 fileMentionCount 참조) |
| `skirt` | 4 | 6 | 랩 스커트 구조(wrap/overlap) 없이 일반 skirt 단어만 소수 |
| `pants` | 3 | 3 | Canon 랩 하의와 다른 바지 표현 |
| `crop top` | 0 | 0 | Canon 평민 여성 대표 상의인데 0건 |
| `crown` | 6 | 6 | — |
| `staff` | 2 | 2 | — |
| `flower` | 12 | 14 | — |
| `hair ornament` | 16 | 16 | — |
| `korean text` | 4 | 4 | — |
| `realistic` | 5 | 5 | — |
| `tattoo` | 3 | 3 | — |
| `piercing` | 3 | 3 | — |

- 피부색 관련(`dark skin` 정확 토큰 7회 / 7개 파일, `dark-skinned` 병기 6개 파일 — 병기 6개는 모두 그 7개 안에 중복 포함되어 **합집합도 7개 파일**)이 들어 있는 파일은 총 **7개**다. 기록관 복식 Canon에는 피부색·흑발 규정이 없으므로 둘 다 Canon 조각에서 뺐다(`caption-only` 외형 취급).
- 49개 캡션 파일의 `infoGrade` 분포: `canon` 7개, `caption-only` 36개, `non-lore` 2개, `proposal-reference` 2개, `style-reference-external` 2개.
- 캡션 파일 중 `style-reference-external`(2개: `play2.txt`, `wayang.txt`)과 `non-lore`(2개: `2d.txt`, `warrior.txt`)는 **프롬프트 조각 사용 금지** 등급이다. 원본 파일은 건드리지 않으며 재학습 시 제외/분리 권고로만 기록한다.
- **68개 이미지를 이 세션에서 직접 보지 않았다**(실행 모델이 이미지 입력을 지원하지 않음). 따라서 `canon-image-map`의 모든 캡션·요소 매핑과 19개 무캡션 이미지 힌트에는 `visualCheckStatus: "not-yet-visually-inspected"`를 붙였다. 사용자가 이미지를 보고 최종 판단을 보정해야 한다.

## 3. 정보 등급 체계 (lore 원자료 6종 + 프롬프트 전용 `directive`)

| 등급 | 한국어 | `relatedEntries` 상태 조건 | 프롬프트 조각 사용 | 핵심 규칙 |
| --- | --- | --- | --- | --- |
| `canon` | 확정 설정(Canon) | 모두 `Canon` (1개 이상) | 가능 | data/entries.json에서 상태가 Canon인 기존 항목의 claim 범위 안에서만 가져온 시각 정보. 캡션 문구가 아니라 항목 본문이 근거. relatedEntries의 상태가 모두 Canon이어야 한다. |
| `proposal-reference` | 제안 참고(Proposal) | `Proposal` 1개 이상, 나머지 `Canon`만 | 가능 | 기존 Proposal 항목을 참조하는 정보. relatedEntries에 Proposal이 1개 이상 포함되고 Canon/Proposal만 있어야 한다. 결과 기록에 proposal-reference로 표시하며 Canon처럼 단정하지 않는다. |
| `unknown-reference` | 미정 항목 참고(Unknown) | `Unknown` 1개 이상 포함 | 가능 | 기록관에 항목은 있으나 상태가 Unknown(미정)인 영역(문신·신체 개조 관습 등)을 다룸. relatedEntries에 Unknown이 1개 이상 포함돼야 한다. 특정 형태를 확정 사실로 단정하지 않으며 가능하면 형태를 비워 둔다. |
| `caption-only` | 캡션/참고 이미지만 존재 | 요구 안 함(근거 항목으로 정당화하지 않음) | 가능 | 학습 캡션이나 참고 그림에만 나오고 Canon/Proposal 본문으로 뒷받침되지 않는 형상·디테일(예: 특정 흉갑 소품, lamia형 반신나가, 여분 가슴 장식 형태 등). relatedEntries로 정당화하지 않으며 Canon 환류 금지. 테스트 통제용 소품으로만 제한 사용. |
| `style-reference-external` | 외부 실제 문화 참고(설정 아님) | 프롬프트 조각화 금지 | **불가** | 앙코르 와트·인도·동아시아 등 실제 문화의 참고 양식. arch-references도 참고 대상일 뿐 설정이 아니라고 명시함. 원자료 분류 전용 등급이며, 프롬프트 조각은 이 등급을 직접 쓰지 않고 Canon 형태 묘사로 치환한다. |
| `non-lore` | 세계관 묘사 아님 | 프롬프트 조각화 금지 | **불가** | 말풍선·영문/한글 텍스트·UI/캐릭터 시트·패러디·이미지 편집 명령문·사진 배경 태그 등 세계관 설정과 무관하거나 방해가 되는 정보. 프롬프트에 넣지 않고 원본 파일은 수정하지 않는다. |
| `directive` | 구도·실험 지시(설정 주장 아님) | 없음(구도·실험 조건) | 가능 | 프롬프트 조각 전용 등급. 정면/후면 시점, 전신 구도, 단색 배경, 사용자가 지정한 성별·체형 지시처럼 기록관 lore가 아니라 테스트 조건을 정의하는 문구다. relatedEntries를 근거로 요구하지 않으며, variant 전체 infoGrade를 계산할 때는 제외한다. 원자료(캡션) 분류에는 쓰지 않는다. |

**왜 `directive`와 `unknown-reference`를 별도 등급으로 뒀는가?**

- `directive`: 정면 서기·전신 구도·단색 배경·비교용 성별 체형 지시는 니에코라의 lore가 아니라 **실험 조건**이다. 이것까지 lore 등급으로 묶으면 모든 프롬프트가 억지로 Canon/Proposal 항목을 끌어오게 되거나 등급 계산이 오염된다. 그래서 프롬프트 조각 전용 등급으로 두고, variant 전체 등급을 계산할 때는 **`directive` 요소를 제외한 최약 요소 등급**으로 판정한다.
- `unknown-reference`: 문신·피어싱 등 `cloth-open`(Unknown)처럼 **항목 자체는 기록관에 있으나 형태가 미정인 영역**이 있다. 이를 Proposal도 Canon도 아닌 `unknown-reference`로 분리해 형태를 단정하지 않게 한다.
- 최약고리 순서: `canon` > `proposal-reference` > `unknown-reference` > `caption-only`. variant `infoGrade`는 `directive`를 뺀 사용 요소 중 **가장 약한 등급 이하여야 한다**(코드에서 강제). `caption-only` variant는 자동으로 `canonFeedbackForbidden: true`가 되며, C 변형의 흉갑은 `testOnlyProps`에 명시된다.
- Canon 문양은 `cloth-patterns`의 **3종(Sena-bula 구름·바람 / 연꽃 / 나가 금속세공·자수 문양)**뿐이다. 원 초안의 "구슬 테두리"는 `cloth-accessories`(Proposal) 소속이므로 기본 비활성 variant로만 남겼다.

## 4. 프롬프트 경계 규칙 (Canon 오염 방지)

- **평민 여성 일상복 어깨천 생략**: 긍정문에는 `uncovered shoulders`처럼 긍정 표현만 쓰고(`no shoulder cloth` 같은 부정문은 확산 모델이 무시하기 쉬움), 네거티브에 `diagonal shoulder cloth`, `diagonal shoulder sash`를 넣는다. 각 요소의 `negativeAdd`는 `make_variant`에서 해당 variant의 `negativePrompt`로 **자동 병합·중복 제거**된다.
- **금지 토큰(긍정 프롬프트)**:
  - `fairy`, `nature spirit`, `wind spirit`, `ethereal` — 신령 무용수는 Canon 근거 없음. 인물 프롬프트 제외, 네거티브에만 사용 가능.
  - `lamia`, `monster girl`, `scales`, `multiple heads`, `black sclera` — 나가/종족 신체 형상 미정(Caption-only). Canon 조각에 넣지 않는다.
  - `korean text`, `english text`, `speech bubble`, `character sheet`, `reference sheet`, `annotations` — 텍스트·UI 아티팩트. 네거티브로만 차단.
  - `kendo`, `east asian martial arts`, `indian style`, `east asian architecture`, `angkor wat inspired`, `wayang`, `fine art parody` — 외부 문화명·패러디. 프롬프트 본문에 실명 사용 금지(네거티브 참조는 허용).
  - 외부 문화·유적 실명(`angkor`, `indian`, `kendo`, `wayang`, `khmer`, `kimono`, `hanfu` 등 정규식 차단): 긍정 프롬프트 본문 금지. **네거티브 프롬프트에 외부 문화 양식을 넣어 차단하는 것은 허용**한다.
  - 캡션 특이사항: `dark skin`·`black hair`는 `caption-only`라 Canon 조각에 넣지 않고, `tattoo`·`piercing`은 `cloth-open`(`unknown-reference` 맥락)이며, `lamia`·`monster girl`·`scales`·다두·검은 공막은 나가 신체 형상이 미정이므로 Canon 조각에서 배제한다.
- **성별 자동 추론은 프롬프트가 아니라 UX 설정**: `genderInference` = `explicit`(Canon/Proposal 뒷받침 복식일 때만 명시) / `neutral`(기본, 성별 단어 추가 안 함) / `ask`(생성 전 사용자에게 선택 요청). 모델 프롬프트에 몰래 성별어를 덧붙이는 동작은 허용하지 않는다.

## 5. 트리거·강도·시드·추론 설정·과금 규칙

### 5.1 트리거와 강도 비교 원칙

- `triggerMode`: 기본 `nyekora`(사용자 지정값), 선택지 `nyekora_style`(학습 캡션 실제 트리거), `none`(`trigger-check`의 LoRA 0 순수 기준선에서만 사용).
- **트리거 최종 확정은 아직 안 했다.** `trigger-check`에서 `nyekora` vs `nyekora_style`을 같은 대상·같은 시드·같은 네거티브·강도 0.9로 비교한 뒤 사용자가 확정한다. 차이가 크지 않으면 사용자 지정값 `nyekora`를 기본으로 유지하는 안을 권한다.
- 강도 스윕: `loraStrengths = [0, 0.8, 0.9, 1.0]`, 짝 시드 `seeds = [11023, 11024, 11025, 11026]`.
- **같은 `sweepGroupId` 안에서는 LoRA weight(`loraStrength`)만 바꾼다.** 프롬프트 문자열(`prompt` 또는 해당 `triggerMode`의 `resolvedPrompts`)·네거티브·steps·CFG·샘플러·스케줄러·해상도·시드 배열은 완전히 고정한다.
- `loraStrength = 0`에서도 기본 정책은 **`keep-trigger-in-prompt`**(프롬프트에 트리거를 그대로 두고 LoRA weight만 0으로). 대안인 `strip-trigger-at-zero`(강도 0일 때 트리거만 제거)는 프롬프트 문자열이 바뀌므로 같은 `sweepGroupId`에 섞지 말고 별도 묶음으로만 실행한다.
- `trigger-check`의 `notrigger-*` variant만 `triggerMode: "none"`이며 `promptUsed`·`promptSha256`를 사용하고 `resolvedPrompts` 필드를 두지 않는다(순수 기준선이므로).
- **`triggerComparisonGroupId`(trigger-check 전용)**: 트리거 비교 묶음 식별자다. 같은 `triggerComparisonGroupId` 안의 3개 variant(`trigger-...-nyekora`, `trigger-...-nyekora_style`, `notrigger-...`)는 **네거티브·시드(11023·11024)·본문(`promptBody`)이 완전히 같다**. 앞의 둘은 프롬프트 접두 트리거만 `nyekora` vs `nyekora_style`로 다르고 강도는 0.9로 같으며, `notrigger`는 트리거 없음·강도 0 기준선이다. 비교 대상 3종(평민 여성·Harat·Surala) × 3모드 = 9 variant × 2시드 = **18장(36 크레딧)**이다. `sweepGroupId`와 달리 `triggerComparisonGroupId`는 **트리거 접두어(와 기준선 강도)를 바꿔 비교하는 그룹**이므로 용도가 다르다.

### 5.2 기본 추론 설정 (비교 묶음 내 고정)

| 설정 | 기본값 | 근거 |
| --- | --- | --- |
| 해상도 | 1024 × 1024 | LoRA 학습 해상도(`trainResolution`)와 일치 |
| steps | 25 | ai-toolkit Base 추론 기본 25, TensorArt 9B Base 권장 20~30. 과금 구간(21~25) 상한 |
| CFG (guidance) | 4.0 | Base 비증류 모델 권장 4~6에서 네거티브가 작동하는 값. LoRA 헤더 `ss_guidance_scale=1.0`은 **학습 메타값이라 추론 CFG로 쓰지 않는다** |
| sampler / scheduler | Euler / simple | TensorArt Klein 9B Base 권장 조합 |
| hires fix / upscale / adetailer | OFF / OFF / OFF | TAMS 배율 과금 회피 및 비교 변수 통제 |

### 5.3 과금 공식과 UI 표기 주의

- TAMS 공식 크레딧 단가: `$0.003 / credit`. DIFFUSION 과금: `크레딧 = 2(FLUX) × COUNT(장수) × (CEIL(STEPS/5) / 5)`.
- step 구간별 **1장당** 크레딧:

| steps | CEIL(STEPS/5) | 장당 크레딧 | 장당 USD 환산 |
| ---: | ---: | ---: | ---: |
| 15 | 3 | 1.20 | $0.0036 |
| 20 | 4 | 1.60 | $0.0048 |
| 21 | 5 | 2 | $0.0060 |
| 25 | 5 | 2 | $0.0060 |
| 26 | 6 | 2.40 | $0.0072 |
| 30 | 6 | 2.40 | $0.0072 |

- 즉 steps 25(21~25 구간)에서는 **장당 2.0 크레딧($0.006)**이다. 21~24 steps로 줄여도 같은 구간이라 비용이 절약되지 않는다. 20 steps(1.6크레딧)로 낮추는 절약안이 있으나 **한 번 시작한 비교 묶음 안에서는 steps를 바꾸지 않는다**.
- ADETAILER·INPAINT·UPSCALER 배율이 붙으면 장당 비용이 크게 뛰므로 1차 비교 중에는 모두 OFF로 고정한다.
- **웹 UI 표기 크레딧·무료 크레딧 주의**: TensorArt 웹 UI에 표시되는 장당 차감 크레딧·무료 크레딧 정책은 위 TAMS API 공식과 다를 수 있다. **각 웨이브 대량 실행 전에 1장을 먼저 생성해 UI 실차감 크레딧을 확인**하고, 예상과 다르면 멈춰서 장수를 재조정한다.

## 6. 장수·비용 계산표 (실제 생성된 JSON에서 스크립트로 전개)

- 계산 규칙: `full` = `enabledByDefault=true` variant의 `len(loraStrengths) × len(seeds)` 합계. `lean` = `enabledByDefault=true` variant의 `len(loraStrengths) × len(seeds[:2])` 합계(시드 앞 2개만 사용, 강도는 모두 유지). 비활성 variant(`enabledByDefault=false`)는 `full`·`lean` 모두에서 제외한다.
- steps = 25, 장당 2.0 크레딧($0.006) 적용. USD는 TAMS 기준 `$0.003/credit` 환산치다.

| 매트릭스 파일 | 활성/전체 variant | full 장수 | full 크레딧 | full USD | lean 장수 | lean 크레딧 | lean USD | 비활성만 장수 | 비활성만 크레딧 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `test-matrix.trigger-check.draft.json` | 9/9 | 18 | 36 | 0.108 | 18 | 36 | 0.108 | 0 | 0 |
| `test-matrix.masked-dancer.draft.json` | 4/8 | 64 | 128 | 0.384 | 32 | 64 | 0.192 | 24 | 48 |
| `test-matrix.architecture.draft.json` | 3/4 | 48 | 96 | 0.288 | 24 | 48 | 0.144 | 16 | 32 |
| `test-matrix.items.draft.json` | 10/11 | 160 | 320 | 0.960 | 80 | 160 | 0.480 | 16 | 32 |
| `test-matrix.patterns.draft.json` | 3/4 | 48 | 96 | 0.288 | 24 | 48 | 0.144 | 16 | 32 |
| `test-matrix.people.draft.json` | 6/6 | 96 | 192 | 0.576 | 48 | 96 | 0.288 | 0 | 0 |
| **합계(활성 기본)** | 35/42 | **434** | **868** | **2.604** | **226** | **452** | **1.356** | 72 | 144 |

### 예산(690~700 크레딧) 적합성 판정

- **full(활성 기본 4시드)**: 434장 → **868 크레딧($2.604)** → **예산 초과(약 178크레딧 초과)**. 따라서 full을 한 번에 전부 돌리는 것은 권하지 않는다.
- **lean(활성 시드 앞 2개)**: 226장 → **452 크레딧($1.356)** → **예산 내(잔여 238~248 크레딧)**. 이것을 1차 기본 실행 프로필로 권한다.

### 비활성 variant 목록 (`enabledByDefault: false` — 기본 장수 미산입)

| 매트릭스 | variantId | label | 장수(full 기준) | 비활성 사유 |
| --- | --- | --- | ---: | --- |
| `masked-dancer` | `dancer-ctrl-A` | 통제 A: 고정 의상 + adult male | 6 | 의상 베이스(랩 하의·어깨천·꽃/깃털·금/청록 장신구)를 Proposal 참조로 고정한 통제 사본. literal-minimal 군과 비교해 LoRA 자체 경향인지 프롬프트 효과인지 분리. |
| `masked-dancer` | `dancer-ctrl-B` | 통제 B: 고정 의상 + 남성 체형 | 6 | 의상 베이스(랩 하의·어깨천·꽃/깃털·금/청록 장신구)를 Proposal 참조로 고정한 통제 사본. literal-minimal 군과 비교해 LoRA 자체 경향인지 프롬프트 효과인지 분리. |
| `masked-dancer` | `dancer-ctrl-C` | 통제 C: 고정 의상 + 장식 분리 지시 | 6 | 의상 베이스(랩 하의·어깨천·꽃/깃털·금/청록 장신구)를 Proposal 참조로 고정한 통제 사본. literal-minimal 군과 비교해 LoRA 자체 경향인지 프롬프트 효과인지 분리. |
| `masked-dancer` | `dancer-ctrl-D` | 통제 D: 고정 의상 + 성별 비지정 | 6 | 의상 베이스(랩 하의·어깨천·꽃/깃털·금/청록 장신구)를 Proposal 참조로 고정한 통제 사본. literal-minimal 군과 비교해 LoRA 자체 경향인지 프롬프트 효과인지 분리. |
| `architecture` | `arch-house-stilt` | 마을 주택 개선안(Proposal, 비활성) | 16 | 주거 형태는 하루 일과 테스트 우선순위에서 제외(Proposal). 1차 통과 후 2차 검토. |
| `items` | `item-ohi-garun` | Ohi-garun 단독(비활성) | 16 | Canon상 재료·형상이 미정이라 단독 형상 확정 테스트 의미가 크지 않음. 2차 옵션. |
| `patterns` | `pattern-bead-border` | 구슬 테두리 참고(비활성) | 16 | Canon 문양 3종(Sena-bula·연꽃·나가)에 없는 항목. 원 초안의 구슬 테두리는 Proposal cloth-accessories 참조이므로 기본 비활성. |

### 권장 실행 웨이브 순서 (예산 안에서 단계별 진행)

1차 lean을 5개 웨이브로 나눠 실행하고, 각 웨이브가 끝날 때마다 아래 게이트를 통과한 경우에만 다음으로 넘어간다. 웨이브별 장수·크레딧도 위 JSON에서 계산한 값이다.

| 단계 | 범위(프로필) | 장수 | 크레딧 | 누적 장수 | 누적 크레딧 | 게이트(다음 단계 조건) |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| W1 (트리거 확정 게이트) | lean(trigger-check) | 18 | 36 | 18 | 36 | 트리거 차이 확인 후 사용자가 기본 `triggerMode`를 `nyekora` 또는 `nyekora_style`로 확정(상이하지 않으면 `nyekora`). UI 실차감 장당 2.0cr 확인. |
| W2 (가면 무용수 A–D 원인 분리) | lean(masked-dancer) | 32 | 64 | 50 | 100 | B/C에서 가슴 볼륨 억제가 되는지, A/B/C/D 중 어떤 프롬프트 조건이 가장 나은지 사용자 판정. 필요 시 실패 조건만 다음 확장에서 보강. |
| W3 (신분별 Canon 복식·왕 전용 분리) | lean(people) | 48 | 96 | 98 | 196 | 평민 여 어깨천 생략·남성 사롱·왕관 왕 전용이 유지되는지 확인. Canon 위반 심각 태그가 반복되면 해당 조각만 1단계 에스컬레이션. |
| W4 (건축 + 문양 3종) | lean(architecture, patterns) | 48 | 96 | 146 | 292 | Harat 원형화 금지·나가 1쌍·Welora 목재/저층 구조 및 문양 3종 안정성 확인. |
| W5 (의전·사물·악기) | lean(items) | 80 | 160 | 226 | 452 | Surala/Sutari 재질 구분, 창(wataha) vs 금 삼지창 구분, 부채(caption-only) 환류 금지 확인. |
| **lean 기본 소계** | **전체 활성 lean** | **226** | **452** | **226** | **452** | **여기까지가 452cr 기본안(예산 690~700 내)** |
| 확장 후보(선택) | `masked-dancer` 활성 4개의 3·4번째 시드(`seeds[2:]`)만 추가 | 32 | 64 | — | — | lean에서 판별이 애매한 묶음만 선택 실행 |
| 확장 후보(선택) | `people` 활성 6개의 3·4번째 시드(`seeds[2:]`)만 추가 | 48 | 96 | — | — | lean에서 판별이 애매한 묶음만 선택 실행 |
| 확장 후보(선택) | `architecture` 활성 3개의 3·4번째 시드(`seeds[2:]`)만 추가 | 24 | 48 | — | — | lean에서 판별이 애매한 묶음만 선택 실행 |
| **확장 전부 합산 시** | **lean + 위 3종 확장 전부** | **330** | **660** | **330** | **660** | **660크레딧 — 690cr 이하로 여유 30~40크레딧(재촬영용) 남음** |

- 위 "확장 전부 합산 시"는 lean 226장(452크레딧)에 `masked-dancer`·`people`·`architecture`의 남은 시드(`seeds[2:]`, 즉 11025·11026)만 더해 104장(208크레딧, $0.624)으로 맞춘 **선택 확장 예산안**이다. 남는 30~40크레딧은 같은 시드 재촬영(우연성 확인)이나 소량 소품 재측정에 쓰면 된다.
- 실행 중 실제 UI 차감이 TAMS 공식보다 크게 나오면 그 즉시 남은 웨이브의 시드를 1개로 줄이거나 해당 웨이브를 중단해 **보유 크레딧 690~700 이내**를 지킨다.

## 7. 가면 무용수 A–D · 2트랙 설계 요약

- 공통 제목·상황 틀: `Nyekora masked dancer` + 정면 전신 중립 서기·단순 배경(`directive`) + 나무 가면 형상 조각(`mask-wood-caption-only`). 가면 형상 자체가 학습 캡션에 없고 `soc-fest-mask`도 Proposal이므로 가면 무용수 매트릭스의 `infoGrade`는 전부 **`caption-only`**이며 `canonFeedbackForbidden: true`다.

| 변형 | 조건 요약 | 추가 성별·체형·장식 문구 | 목적 | 특이 표시 |
| --- | --- | --- | --- | --- |
| `dancer-A-male-minimal` | A | `adult male` | 기본 LoRA가 adult male 지시만으로 여성형 가슴을 만드는지 확인(원안 충실 최소 조건). | `canonFeedbackForbidden: true` |
| `dancer-B-male-body` | B | `adult male + body silhouette` | 명시적 남성 체형 지시가 가슴 볼륨 문제를 막는지 확인. | `canonFeedbackForbidden: true` |
| `dancer-C-male-ornament` | C | `adult male + body silhouette + ornament separation` | 장신구가 의상 위 층으로 분리돼 얹히는지, 가슴 볼륨을 만들지 않는지 확인. 흉갑은 caption-only 테스트 전용 소품. | `testOnlyProps`=`directive-chest-ornament-plate-prop`, `canonFeedbackForbidden: true` |
| `dancer-D-gender-unspecified` | D | `unspecified` | 성별 지시를 빼면 LoRA 학습 데이터의 성별 편향이 그대로 나오는지 확인하는 대조 군. | `canonFeedbackForbidden: true` |

- **D 변형 성별어 0개 원칙**: D의 프롬프트에는 `male`, `female`, `man`, `woman`, `boy`, `girl`, `androgynous`, `gender-neutral`, `masculine`, `feminine` 등 성별 단어가 하나도 없다. 대신 결과 기록에서 실제 나온 성별 인상(`observedGenderImpression`: `male`/`female`/`ambiguous`)과 어깨·가슴·허리 실루엣(`observedBodySilhouetteKo`)을 따로 적는다. D의 네거티브에도 `woman`/`1girl`을 넣지 않았다.
- **2트랙 분리**:
  - `literal-minimal`(`enabledByDefault: true`, 기본 집계 포함): 위 A–D 원안 충실군. 가면 무용수에서 LoRA 자체 편향이 얼마나 나오는지 본다.
  - `controlled`(`enabledByDefault: false`, `includedInPrimaryCount: false`): Proposal `cloth-formal-events`의 의상 베이스(대각선 어깨띠·랩 스커트·꽃/깃털·금/청록 장신구)를 모든 A–D에 똑같이 고정해 "의상 묘사가 있을 때 체형 지시가 먹히는지"만 분리하는 사본. 기본 장수·비용에 포함하지 않으며, 1차 결과가 애매할 때 사용자 승인으로만 별도 실행한다.

## 8. 채점·결과 필드·반복 결함 에스컬레이션

- 6축 채점(각 1~5점):

| 키 | 축 이름 | null 허용 | 기준 |
| --- | --- | --- | --- |
| `culturalIdentity` | 문화 정체성 | 불가 | 니에코라의 색·재료·문양·형태가 자연스럽게 통일되는가 |
| `subjectFidelity` | 대상 보존 | 불가 | 요청한 단일 대상(인물·건물·사물·문양)의 실루엣과 역할/기능이 읽히는가 |
| `bodyGenderRepresentation` | 체형·성별 표현 | 허용 | 지정한 성별 인상과 어깨·가슴·허리 실루엣이 일치하는가 (인물 외 테스트는 null 허용) |
| `elementSeparation` | 요소 분리 | 허용 | 의상·장신구가 신체 실루엣을 원치 않게 바꾸거나 다른 요소와 붙지 않는가 (해당 없으면 null) |
| `compositionQuality` | 구성 품질 | 불가 | 손·얼굴(가면)·도구·건축 구조·문양 반복이 무너지지 않는가 |
| `promptFidelity` | 프롬프트 충실도 | 불가 | 원치 않는 타 문화권 모티프·텍스트·불필요한 장신구가 추가되지 않고 요청 조건을 지켰는가 |

- 심각 결함 태그 주요 항목: `incompatible-base`(invalidate), `prompt-changed-within-group`(invalidate), `setting-changed-within-group`(invalidate), `cross-culture-style-dominant`(severe), `text-or-speech-bubble`(severe), `gender-presentation-mismatch`(severe), `unwanted-bust-volume-on-male`(severe), `commoner-forced-royal-crown`(severe), `architecture-circularized`(severe), `naga-count-or-scale-overrun`(severe), `instrument-structure-wrong`(severe), `anatomy-or-structure-broken`(severe), `fairy-or-spirit-appendage`(major), `style-bias-photoreal`(major).
- `severity`가 `invalidate`인 태그(`incompatible-base`, `prompt-changed-within-group`, `setting-changed-within-group`)가 붙은 이미지는 평균 점수·성공률·반복 결함 횟수에 **산입하지 않는다**.
- 결과에는 반드시 **다음 수정 한 가지(`nextSingleFixKo`)**를 적는다(여러 개를 한 번에 바꾸지 않음). 상세 필드 정의와 코드블록 예시는 `results/README.md`에만 있으며, 예시 파일을 디스크 `.json`으로 만들지 않는다.
- 반복 결함 임계값(`recurrent-failures.draft.json`): 같은 `failureTag`+같은 범주 **2회** → 같은 시드 재촬영(우연성 확인), **3회** → 반복 확정. 이전 사용자 구두 보고(`priorReportedObservations`: 가면 무용수 남성 가슴 볼륨)는 정식 `records`로 재현 확인되기 전까지 횟수에 임의 산입하지 않는다.
- 에스컬레이션 사다(순서대로, 한 번에 한 단계):
  1. **프롬프트 교체/네거티브 추가** — 요소 조각 문구 교체, excludeTokens 네거티브화. 프롬프트 불변 원칙은 묶음 내부에서만 적용(교체는 새 묶음).
  2. **구도·시점·설정 수준 변경** — 구도 지시(directive) 교체, 해상도 1024 정방형 유지 원칙. steps/CFG는 한 묶음 안에서 절대 변경 금지.
  3. **참조 이미지·인페인팅·분리 합성** — TensorArt 편집/인페인트/레이어 분리로 문제 부위만 수정. 비용 배율(ADETAILER·INPAINT)이 붙으므로 실험 중 OFF 원칙과 별개로 목적 수정에만 사용. 단, 현재 TensorArt 이미지 업로드 불안정이 사용자 보고돼 있어 업로드 복구 전까지는 1~2단계(text-to-image 조정)만으로 진행.
  4. **재학습 검토 게이트(최후 수단)** — 아래 게이트 조건을 모두 만족할 때만 학습 검토를 연다. 열어도 바로 학습하지 않고 학습 계획 초안을 별도 검토.
- **테스트 전용 소품·Proposal·캡션 전용 결과의 Canon 환류 금지**: 결과가 예쁘게 나와도 `caption-only` 소품(흉갑, 손부채 형태, 가면 세부 형상 등)이나 Proposal 복식(`cloth-formal-events`, `wataha` 창 등)을 Canon으로 등록하지 않는다. `entries.json`의 `s` 상태 변경은 이 워크플로우의 범위 밖이다.
- 회귀 검증: 기록관 원본 파일을 건드리지 않았으므로 `python tools/build_data.py`와 `node --test tests/`가 기존 통과 상태(165개 항목, 142개 테스트)를 그대로 유지해야 한다.

