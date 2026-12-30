# 니에코라 ComfyUI 워크플로우 (정식 v1.0.0)

- **버전**: 1.0.0 (2026-12-29) — 이 폴더의 파일은 **정식 릴리스**이며 초안(`unreviewed-draft`)이 아닙니다.
- **기반**: ComfyUI 표준 워크플로우 포맷. TensorArt의 ComfyUI 워크숍 임포트·로컬 ComfyUI `Load` 양쪽을 목표로 합니다.
- **값 출처(단일 원천)**: `data/images-workflow/test-matrix.trigger-check.draft.json` — 프롬프트·네거티브·시드·LoRA 강도·설정값을 사람이 옮겨 적지 않고 스크립트로 그대로 복사했습니다. 매트릭스를 수정하면 워크플로우도 다시 생성해야 합니다(생성·검증은 이 저장소 밖 스크립트로 수행, 검증 결과 1,640 assertions 전부 통과).

## 1. 파일 구성

| 경로 | 형식 | 용도 |
| --- | --- | --- |
| `wave1/ui/*.json` (9개) | ComfyUI **UI(그래프) 워크플로우** 포맷 (schema `0.4`) | ComfyUI `Load` 버튼·드래그&드롭, TensorArt ComfyUI 워크숍 **Import** 1순위 |
| `wave1/api/*.json` (9개) | ComfyUI **API(프롬프트 제출)** 포맷 | 자동화·API 제출, UI 임포트 실패 시 대체 수단 |

두 형식은 **동일한 그래프**입니다(노드 8개·링크 11개가 완전히 일치하도록 검증됨). 파일마다 하나의 variant를 고정값으로 담고 있습니다.

## 2. 그래프 구조 (커스텀 노드 0개 — ComfyUI 코어 노드만 사용)

```
CheckpointLoaderSimple ──┬─ MODEL ──> LoraLoader ──┬─ MODEL ──> KSampler ──> VAEDecode ──> SaveImage
                         │                        │            (pos/neg/latent)
                         ├─ CLIP  ──> LoraLoader ──┴─ CLIP ──> CLIPTextEncode ×2 (positive / negative)
                         └─ VAE ────────────────────────────────────────────────┘
EmptyLatentImage (1024×1024, batch 1) ──────────────> KSampler.latent_image
```

사용 노드 7종은 전부 ComfyUI 기본 내장: `CheckpointLoaderSimple`, `LoraLoader`, `CLIPTextEncode`, `EmptyLatentImage`, `KSampler`, `VAEDecode`, `SaveImage`. **별도 커스텀 노드 설치가 필요 없습니다.**

## 3. 파일별 설정표 (W1 — 트리거 확정 테스트, 총 18장)

| 파일명 (`ui/`·`api/` 동일) | 트리거 접두어 | LoRA 강도 | seed(기본) | 2번째 장 |
| --- | --- | ---: | ---: | --- |
| `w1-woman-nyekora.json` | `nyekora, ` | 0.9 | 11023 | seed만 **11024**로 바꿔 재실행 |
| `w1-woman-nyekora_style.json` | `nyekora_style, ` | 0.9 | 11023 | 〃 |
| `w1-woman-none.json` | (접두어 없음) | **0** | 11023 | 〃 |
| `w1-harat-nyekora.json` | `nyekora, ` | 0.9 | 11023 | 〃 |
| `w1-harat-nyekora_style.json` | `nyekora_style, ` | 0.9 | 11023 | 〃 |
| `w1-harat-none.json` | (접두어 없음) | **0** | 11023 | 〃 |
| `w1-surala-nyekora.json` | `nyekora, ` | 0.9 | 11023 | 〃 |
| `w1-surala-nyekora_style.json` | `nyekora_style, ` | 0.9 | 11023 | 〃 |
| `w1-surala-none.json` | (접두어 없음) | **0** | 11023 | 〃 |

- 묶음별 비교 대상: `woman`(평민 여성 인물) / `harat`(Harat 사원 건축) / `surala`(목판 실로폰). 같은 묶음 3종은 **본문·네거티브가 완전히 동일**하고 트리거 접두어와 LoRA 강도만 다릅니다.
- **시드는 배치(batch)가 아니라 재실행으로 맞춥니다.** ComfyUI 배치는 노이즈를 한 생성기에서 연속으로 뽑기 때문에 두 번째 이미지가 단독 `seed=11024` 결과와 정확히 같지 않을 수 있습니다. 비교 무결성을 위해 `batch_size=1`을 고정하고, 두 번째 장은 **KSampler의 seed 칸만 11024로 바꿔 실행**하세요(`control_after_generate`는 `fixed`라 재실행해도 값이 자동 변경되지 않습니다).
- 기본 생성 설정(전 파일 동일): **1024×1024 · steps 25 · CFG 4.0 · euler / simple · denoise 1.0**. FLUX.2 Klein **Base(비증류)** 전용 값이며, Distilled(4스텝) 체크포인트에 이 설정을 그대로 쓰면 무효 처리 대상입니다.

## 4. 실행 방법

### 4-1. 로컬 ComfyUI
1. `wave1/ui/`에서 파일 하나를 ComfyUI 창에 **드래그&드롭** 또는 `Load`로 엽니다.
2. `CheckpointLoaderSimple`의 모델 칸에서 **FLUX.2 Klein 9B Base(비증류)** 를 선택합니다(로컬 파일명은 환경마다 다릅니다).
3. `LoraLoader`의 LoRA 칸에서 `기존 로라`(`lora_unet_*` 전용 학습분)를 선택합니다. (`w1-*-none.json`은 강도가 0이므로 LoRA 영향이 없습니다.)
4. `Queue Prompt` 실행 → `output/nyekora-logs/<범주>/`에 파일이 저장됩니다.

### 4-2. TensorArt (ComfyUI 워크숍 모드)
1. TensorArt에서 ComfyUI 워크숍(커스텀 워크플로우) 화면을 열고 **Import/Load**로 `wave1/ui/*.json`을 불러옵니다.
2. 체크포인트 칸은 **FLUX.2-Klein-Base - 9B**(모델 ID `954688092487332680`), LoRA는 업로드한 `기존 로라`를 연결합니다.
3. 생성 전 **장당 차감 크레딧 2.0이 맞는지 UI에서 확인**(다르면 중단·보고). W1 전체는 18장 = **36크레딧**입니다.
4. 임포트가 거부되거나 그래프가 깨져 보이면 **같은 이름의 `wave1/api/*.json`으로 재시도**하고, 그래도 실패하면 오류 메시지를 알려주세요(포맷을 해당 버전에 맞춰 수정해 드립니다).

> TensorArt 쪽 임포트 허용 범위는 TensorArt 버전에 따라 달라질 수 있습니다. 이 워크플로우는 ComfyUI 표준 스키마로 생성·검증했으나, TensorArt 실제 임포트 성공은 사용자 실행 시점에 최종 확인됩니다.

## 5. 생성 결과 기록 (기존 큰 시스템과 연결)

- 이미지는 결과 규격 파일명으로 저장합니다: `<variantId>__s<강도>__seed<시드>.png`
  예: `trigger-woman-commoner-nyekora__s0.9__seed11023.png` (SaveImage 접두어는 `nyekora-logs/<범주>/<이 이름>`으로 이미 설정돼 있습니다. 뒤에 붙는 `_00001`은 ComfyUI 순번 카운터입니다.)
- 결과 JSON 기록 규격·예시·결함 태그는 **`data/images-workflow/results/README.md`** 를 그대로 따릅니다. 6축 채점은 사람이 이미지를 보고 합니다(`visualReviewByHuman: true`).
- 판정 기준(트리거 비교 방법)·웨이브 게이트·비용표는 **`data/images-workflow/README.md`** 의 W1 절차를 따릅니다.

## 6. 검증 상태 (이 릴리스에 포함된 보증 범위)

생성 시 자동 검증(1,640 assertions, 오류 0)으로 다음을 확인했습니다:
- UI 포맷: 노드·링크 ID 연속성, 소켓-링크 상호 참조 정합, 노드 타입별 소켓/위젯 개수 정합.
- API 포맷: 노드별 입력 스키마 정합, 참조 노드·슬롯 실존.
- 교차: UI와 API의 노트 토폴로지·값이 완전 동일.
- 원천 일치: 프롬프트(트리거 접두어 규칙 포함)·네거티브·시드·강도·해상도/steps/CFG/샘플러가 `test-matrix.trigger-check.draft.json`과 일치.

이 검증은 **구조·값의 정합성**까지입니다. 실제 ComfyUI/TensorArt에서 그래프가 정상 오픈·생성되는지는 사용자 실행 시 최종 확인 대상이며, 문제가 있으면 파일명과 오류를 알려주시면 즉시 수정합니다.

## 7. 향후 확장

- W2(가면 무용수 A–D)·W3(신별 인물)·W4(건축+문양)·W5(의전·사물·악기)도 같은 방식으로 매트릭스에서 워크플로우를 생성할 수 있습니다. 요청하시면 동일 규격(`ui/`+`api/` 쌍)으로 만들어 드립니다.
- 시드 11025·11026용 별도 파일이 필요하면 말씀해 주세요(지금은 파일당 기본 seed 11023 + 시드 칸 교체 방식).
