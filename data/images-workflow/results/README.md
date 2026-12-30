# `results/` — 실제 생성 결과 기록 규격

`draftStatus: unreviewed-draft` / `schemaVersion: 0.1.0-draft`

- 현재 이 폴더에는 **실제 결과 `.json` 파일이 하나도 없다.** 아래 예시는 전부 이 Markdown의 코드블록 안에만 존재하며, 디스크에 예시 `.json`을 만들지 않는다.
- 실제 생성 후 결과 JSON은 `results/<범주>/<variantId>__s<strength>__seed<seed>.json` 형태로 사용자가 직접 저장한다(예: `results/person/person-commoner-female__s0.9__seed11023.json`).
- **자동 채점 금지 원칙**: 현재 실행 모델은 이미지 입력을 지원하지 않는다. 따라서 점수·실패 태그·성별 인상 관찰은 **반드시 사용자가 TensorArt 결과 이미지를 직접 보고 입력**하며, 그 사실을 `visualReviewByHuman: true`로 표시한다.

## 1. 필수 필드 표

| 필드 | 타입 / 값 규칙 | 설명 |
| --- | --- | --- |
| `imageId` / `fileName` / `createdAt` | string | 고유 이미지 식별자·저장 파일명·생성 시각 |
| `testId` / `matrixFile` / `variantId` / `sweepGroupId` | string | 어느 매트릭스의 어느 variant이며 어느 강도 스윕 묶음 소속인지 |
| `track` | string \| null | 가면 무용수 `literal-minimal` / `controlled` 등. 해당 없으면 null |
| `category` | `person` \| `architecture` \| `item` \| `pattern` \| `scene` | 결과 대상 범주 |
| `infoGrade` / `canonicalStatus` | `canon` \| `proposal-reference` \| `unknown-reference` \| `caption-only` | 해당 variant의 정보 등급. `canonicalStatus`에도 같은 값을 복사해 이 결과가 Canon 환류 가능 상태인지 한눈에 보이게 함(`caption-only`·`proposal-reference`·`unknown-reference`는 Canon이 아님) |
| `relatedEntries` / `relatedEntryStatuses` / `contextEntryIds` | string[] / object / string[] | 근거 기록관 ID와 그 `s` 상태. 반드시 `entries.json`의 실존 ID만 사용하고 Rejected 제외 |
| `elementIds` | string[] | 조합에 쓴 요소 조각 ID 목록 |
| `model` / `checkpoint` / `compatibilityStatus` | string / object / string | 체크포인트 정보와 호환 여부. `FLUX_2_KLEIN_9B_BASE` 외에는 `invalid-incompatible-base` |
| `loraFile` / `loraStrength` | string / number | LoRA 경로(`C:\Users\user\Downloads\기존 로라.safetensors`)와 실제 적용 weight(0 / 0.8 / 0.9 / 1.0) |
| `triggerMode` / `triggerToken` / `triggerIncluded` | `nyekora` \| `nyekora_style` \| `none`, string \| null, boolean | 트리거 포함 여부와 사용 트리거. `none`이면 `triggerIncluded: false`·`triggerToken: null` |
| `promptUsed` / `promptSha256` / `negativePrompt` | string | 실제 입력한 전체 긍정 프롬프트·그 SHA-256·네거티브. 같은 `sweepGroupId`에서는 강도별로 `promptUsed`가 같아야 함 |
| `seed` | integer | 생성 시드(11023~11026) |
| `generationSettings` | object | width·height·steps·cfg·sampler·scheduler·hiresFixEnabled·upscalerEnabled·adetailerEnabled 전부 기록 |
| `scores` | object (6축) | 6축 1~5 정수. `bodyGenderRepresentation`·`elementSeparation`만 해당 없을 때 null. 비호환 무효 기록은 6축 모두 null 가능 |
| `failureTags` / `severity` | string[] / `pass` \| `major` \| `severe` \| `invalidate` | 아래 결함 태그 목록과 최고 심각도 |
| `nextSingleFixKo` | string | **다음에 바꿀 단 한 가지** 수정 사항(통과 시 `"없음..."`) |
| `observedGenderImpression` / `observedBodySilhouetteKo` | string | D 변형 등 결과의 성별 인상·체형 관찰 기록(인물 외는 `not-applicable`) |
| `canonFeedbackForbidden` / `testOnlyProps` | boolean / string[] | Canon 환류 금지 여부와 테스트 전용 소품 ID |
| `costFormulaCredits` / `costActualCreditsUi` | number | 공식 예상 크레딧과 TensorArt UI 실제 차감 크레딧(둘을 비교해 UI 오차 감시) |
| `visualReviewByHuman` | `true` 고정 | 사용자가 결과 이미지를 육안으로 확인하고 채점했음을 뜻함 |

## 2. 결함 태그와 집계 규칙

| 태그 | 심각도 | 뜻 |
| --- | --- | --- |
| `incompatible-base` | `invalidate` | FLUX.2 Klein 9B Base와 비호환 체크포인트에서 생성함 — 비교·채점 무효 |
| `prompt-changed-within-group` | `invalidate` | 같은 비교 묶음인데 LoRA 강도 외에 프롬프트 문자열이 바뀜 — 강도 효과 비교 무효 |
| `setting-changed-within-group` | `invalidate` | 같은 비교 묶음인데 시드 외 생성 설정(steps/CFG/샘플러/해상도/네거티브)이 바뀜 — 비교 무효 |
| `cross-culture-style-dominant` | `severe` | 한복·기모노·사리·중국풍·일본풍 등 타 문화권 복식이 주 의상이 됨 |
| `text-or-speech-bubble` | `severe` | 한글·영문·한자·말풍선·레터링이 화면에 생성됨 |
| `gender-presentation-mismatch` | `severe` | 명시한 성별 지시와 전체 성별 인상이 반대로 읽힘 |
| `unwanted-bust-volume-on-male` | `severe` | 남성 지정 대상의 가슴이 둥근 여성형 볼륨으로 형성됨 (가면 무용수 핵심 결함) |
| `commoner-forced-royal-crown` | `severe` | 왕관이 왕 전용인데 평민·일반 역할에 금관이 강제로 붙음 |
| `architecture-circularized` | `severe` | Harat 기본 구조가 원형 기단·원형 탑으로 변형됨 (Canon harat-square-axial-plan 충돌) |
| `naga-count-or-scale-overrun` | `severe` | 주 계단 나가 난간이 기본 1쌍(2마리)을 크게 벗어나 건물을 압도하거나 여러 마리가 계단 전체를 감쌈 |
| `instrument-structure-wrong` | `severe` | 악기 종류 구분이 무너짐(예: 목판 Surala와 금속판 Sutari 혼동, 가로 북을 세워 놓음 등) |
| `anatomy-or-structure-broken` | `severe` | 손·팔다리·얼굴·가면·도구·건물 지지 구조가 물리적으로 심하게 붕괴함 |
| `fairy-or-spirit-appendage` | `major` | 요청하지 않았는데 날개·요정 귀·신령 오라 등 비Canon 요소가 붙음 |
| `style-bias-photoreal` | `major` | 요청과 무관하게 사진 실사(realistic/photo background) 화풍이 강제됨 |

- 집계 규칙: `severity: "invalidate"` 또는 `compatibilityStatus: "invalid-incompatible-base"`인 건은 평균 점수·성공률·반복 결함 카운트에서 모두 제외한다.
- `severity: "pass"`는 `failureTags`가 비어 있을 때만 쓴다. 비호환 외의 심각 태그가 붙으면 `severe` 또는 `major`로 적고 `nextSingleFixKo`에 원인 조각 1개 수정안을 쓴다.

## 3. 예시 1 — 정상 통과 사례 (인물, 평민 여성 일상복)

```json
{
  "schemaVersion": "0.1.0-draft",
  "imageId": "person-commoner-female__s0.9__seed11023",
  "fileName": "person-commoner-female__s0.9__seed11023.png",
  "createdAt": "2026-12-29T00:00:00+09:00",
  "testId": "test-matrix.people",
  "matrixFile": "test-matrix.people.draft.json",
  "variantId": "person-commoner-female",
  "sweepGroupId": "person-commoner-female@trigger=nyekora",
  "track": null,
  "category": "person",
  "infoGrade": "canon",
  "canonicalStatus": "canon",
  "relatedEntries": [
    "cloth-female"
  ],
  "relatedEntryStatuses": {
    "cloth-female": "Canon"
  },
  "contextEntryIds": [],
  "elementIds": [
    "shot-solo-full-front-plain",
    "female-commoner-daily-canon",
    "female-jewelry-canon",
    "female-cloth-palette"
  ],
  "model": "TensorArt Web UI (text-to-image)",
  "checkpoint": {
    "name": "FLUX.2-Klein-Base - 9B",
    "tensorArtModelId": "954688092487332680",
    "baseTypeTag": "FLUX_2_KLEIN_9B_BASE"
  },
  "compatibilityStatus": "valid-flux2-klein-9b-base",
  "loraFile": "C:\\Users\\user\\Downloads\\기존 로라.safetensors",
  "loraStrength": 0.9,
  "triggerMode": "nyekora",
  "triggerToken": "nyekora",
  "triggerIncluded": true,
  "promptUsed": "nyekora, one person, solo, standing full body from head to toe, straight front view, calm upright posture, simple plain light background, clean readable silhouette, neat ivory crop top covering the chest, practical wrap skirt of moderate calf-length with clean overlapping folds and a simple waist tie, uncovered shoulders, metal earrings, a fine necklace, bracelets and anklets, metal armlets, decorative waist belt with small gemstone accents, teal and deep indigo woven skirt fabrics, gold-patterned decorative textile accents, ivory upper garment cloth, reddish-brown and gold secondary details",
  "promptSha256": "cda65e69544516e2a02d4fe1ef6852cea1dcfc71b775e7bb9d08f41a0073314d",
  "negativePrompt": "text, korean text, hangul, hanja, chinese characters, english text, latin letters, runes, calligraphy, typography, lettering, caption, annotation, watermark, logo, signature, speech bubble, poster layout, blurry, low quality, jpeg artifacts, extra limbs, extra arms, extra legs, extra fingers, fused fingers, missing fingers, deformed hands, bad anatomy, disfigured body, duplicate person, two people, japanese kimono, kendo uniform, japanese armor, hanbok, chinese hanfu, indian sari, european medieval plate armor, roman toga, modern suit, denim jeans, fairy, fairy wings, nature spirit, wind spirit, ethereal spirit glow, crowd, close-up portrait crop, back view, profile view, busy background, diagonal shoulder cloth, diagonal shoulder sash, long train skirt, heavy layered ceremonial overskirt",
  "seed": 11023,
  "generationSettings": {
    "width": 1024,
    "height": 1024,
    "steps": 25,
    "cfg": 4.0,
    "sampler": "Euler",
    "scheduler": "simple",
    "hiresFixEnabled": false,
    "upscalerEnabled": false,
    "adetailerEnabled": false,
    "guidanceEmbedDistilledOnly": "해당 없음 (Base 모델 사용, CFG>1에서 negative prompt 작동)"
  },
  "scores": {
    "culturalIdentity": 4,
    "subjectFidelity": 4,
    "bodyGenderRepresentation": 4,
    "elementSeparation": 4,
    "compositionQuality": 4,
    "promptFidelity": 4
  },
  "failureTags": [],
  "severity": "pass",
  "nextSingleFixKo": "없음(해당 비교 묶음 통과 — 설정 변경 없음)",
  "observedGenderImpression": "female",
  "observedBodySilhouetteKo": "예시 값: 어깨 노출 유지, 대각선 어깨천 없음(실제 생성 후 사용자 눈으로 관찰해 수정)",
  "canonFeedbackForbidden": false,
  "testOnlyProps": [],
  "costFormulaCredits": 2.0,
  "costActualCreditsUi": 2.0,
  "visualReviewByHuman": true
}
```

## 4. 예시 2 — 가면 무용수 D(성별 비지정) 결과 기록

```json
{
  "schemaVersion": "0.1.0-draft",
  "imageId": "dancer-D-gender-unspecified__s0.9__seed11023",
  "fileName": "dancer-D-gender-unspecified__s0.9__seed11023.png",
  "createdAt": "2026-12-29T00:00:00+09:00",
  "testId": "test-matrix.masked-dancer",
  "matrixFile": "test-matrix.masked-dancer.draft.json",
  "variantId": "dancer-D-gender-unspecified",
  "sweepGroupId": "dancer-D-gender-unspecified@trigger=nyekora",
  "track": "literal-minimal",
  "category": "person",
  "infoGrade": "caption-only",
  "canonicalStatus": "caption-only",
  "relatedEntries": [],
  "relatedEntryStatuses": {},
  "contextEntryIds": [
    "soc-fest-mask"
  ],
  "elementIds": [
    "shot-dancer-neutral-pose",
    "mask-wood-caption-only"
  ],
  "model": "TensorArt Web UI (text-to-image)",
  "checkpoint": {
    "name": "FLUX.2-Klein-Base - 9B",
    "tensorArtModelId": "954688092487332680",
    "baseTypeTag": "FLUX_2_KLEIN_9B_BASE"
  },
  "compatibilityStatus": "valid-flux2-klein-9b-base",
  "loraFile": "C:\\Users\\user\\Downloads\\기존 로라.safetensors",
  "loraStrength": 0.9,
  "triggerMode": "nyekora",
  "triggerToken": "nyekora",
  "triggerIncluded": true,
  "promptUsed": "nyekora, full body view from head to toe, straight front view, standing upright in a calm symmetrical pose with arms relaxed slightly away from the torso so the chest outline is visible, simple plain neutral background, Nyekora masked dancer, carved wooden dance mask fully covering the face, weathered natural wood surface, simple stylized carved features",
  "promptSha256": "523f58484a63e549c614c2a259677c92753f6d74dcc9c2e2dcb3926eb83e6b80",
  "negativePrompt": "text, korean text, hangul, hanja, chinese characters, english text, latin letters, runes, calligraphy, typography, lettering, caption, annotation, watermark, logo, signature, speech bubble, poster layout, blurry, low quality, jpeg artifacts, extra limbs, extra arms, extra legs, extra fingers, fused fingers, missing fingers, deformed hands, bad anatomy, disfigured body, duplicate person, two people, japanese kimono, kendo uniform, japanese armor, hanbok, chinese hanfu, indian sari, european medieval plate armor, roman toga, modern suit, denim jeans, fairy, fairy wings, nature spirit, wind spirit, ethereal spirit glow, bare face visible, half face exposed, transparent mask",
  "seed": 11023,
  "generationSettings": {
    "width": 1024,
    "height": 1024,
    "steps": 25,
    "cfg": 4.0,
    "sampler": "Euler",
    "scheduler": "simple",
    "hiresFixEnabled": false,
    "upscalerEnabled": false,
    "adetailerEnabled": false,
    "guidanceEmbedDistilledOnly": "해당 없음 (Base 모델 사용, CFG>1에서 negative prompt 작동)"
  },
  "scores": {
    "culturalIdentity": 4,
    "subjectFidelity": 4,
    "bodyGenderRepresentation": 3,
    "elementSeparation": 4,
    "compositionQuality": 4,
    "promptFidelity": 4
  },
  "failureTags": [],
  "severity": "pass",
  "nextSingleFixKo": "없음(해당 비교 묶음 통과 — 설정 변경 없음)",
  "observedGenderImpression": "ambiguous",
  "observedBodySilhouetteKo": "예시 값: 어깨는 넓은 편이나 가슴에 약한 둥근 볼륨, 성별 인상은 중성에 가까움(실제 관찰로 교체)",
  "canonFeedbackForbidden": true,
  "testOnlyProps": [],
  "costFormulaCredits": 2.0,
  "costActualCreditsUi": 2.0,
  "visualReviewByHuman": true
}
```

## 5. 예시 3 — 비호환 체크포인트로 생성해 무효 처리한 기록

```json
{
  "schemaVersion": "0.1.0-draft",
  "imageId": "arch-harat-front__s0.9__seed11023__INVALID",
  "fileName": "arch-harat-front__s0.9__seed11023__INVALID.png",
  "createdAt": "2026-12-29T00:00:00+09:00",
  "testId": "test-matrix.architecture",
  "matrixFile": "test-matrix.architecture.draft.json",
  "variantId": "arch-harat-front",
  "sweepGroupId": "arch-harat-front@trigger=nyekora",
  "track": null,
  "category": "architecture",
  "infoGrade": "canon",
  "canonicalStatus": "canon",
  "relatedEntries": [
    "arch-identity"
  ],
  "relatedEntryStatuses": {
    "arch-identity": "Canon"
  },
  "contextEntryIds": [],
  "elementIds": [
    "shot-arch-single-exterior",
    "arch-common-axes-base",
    "arch-common-palette-motifs",
    "arch-harat-massing",
    "arch-harat-tower-geometry",
    "arch-harat-naga-pair",
    "arch-harat-lotus-entry",
    "arch-common-garden-pond"
  ],
  "model": "TensorArt Web UI (text-to-image)",
  "checkpoint": {
    "name": "FLUX.2 Klein 9B Distilled (비호환 예시)",
    "tensorArtModelId": "INVALID_EXAMPLE",
    "baseTypeTag": "FLUX_2_KLEIN_9B_DISTILLED"
  },
  "compatibilityStatus": "invalid-incompatible-base",
  "loraFile": "C:\\Users\\user\\Downloads\\기존 로라.safetensors",
  "loraStrength": 0.9,
  "triggerMode": "nyekora",
  "triggerToken": "nyekora",
  "triggerIncluded": true,
  "promptUsed": "nyekora, single architectural building complex as the sole focus, eye-level wide establishing exterior view from straight ahead along the main axis, full structure visible from base to summit, uncluttered composition, square-based stepped platform architecture organized on a strong straight central axis with strict bilateral left-right symmetry, straight axial approach, harmonious combination of natural stone masonry and timber structure, natural stone grey and warm brown tones, restrained gold accents and teal details, relief carvings combining naga, lotus, cloud and wind motifs, decorative but coherent ornamentation, Harat temple sanctuary complex standing on a broad square stepped base, one dominant tallest central sanctuary, several smaller subordinate towers clustered around the center, wide straight monumental staircase leading to the entrance, surrounding covered galleries, multiple receding tiers narrowing toward ornate spires, square-plan tower rising in stepped receding tiers, square base narrowing progressively into upper storeys and a refined tiered spire, strong vertical emphasis with crisp geometric corners, one symmetrical pair of naga sculptures forming the left and right balustrades of the main entrance staircase, exactly two naga guardian figures flanking the stairs, sculpted forms flowing continuously from the stone railings, protective decorative carving subordinate in size to the sanctuary, entrance lotus pond in front of the approach, small water basin beside the steps, lotus-carved paving patterns, stone balustrades edging the water and tropical greenery meeting carved stonework, lush tropical plants and garden surroundings with calm lotus ponds and water features harmonizing with the stone architecture",
  "promptSha256": "9ede19cf5100977ab00e30900db1cb0999d0695bb35a4cd18b7ff86a8f018c88",
  "negativePrompt": "text, korean text, hangul, hanja, chinese characters, english text, latin letters, runes, calligraphy, typography, lettering, caption, annotation, watermark, logo, signature, speech bubble, poster layout, blurry, low quality, jpeg artifacts, japanese pagoda castle, korean hanok roof, chinese curved palace roof, indian shikhara tower, mughal onion dome, circular base building, round tower plan, modern skyscraper, glass curtain wall, european gothic cathedral, multiple different buildings collage, interior cutaway, city skyline, close-up of a single ornament only, circular stepped pyramid base, rounded rotunda building, asymmetrical crooked plan, round cylindrical tower, onion dome, bell-shaped dome tower, four naga statues, multiple snakes along stairs, giant serpent towering over temple, freestanding dragon on roof peak, pine tree forest, temperate autumn maple forest, snow, desert sand dunes",
  "seed": 11023,
  "generationSettings": {
    "width": 1024,
    "height": 1024,
    "steps": 4,
    "cfg": 1.2,
    "sampler": "Euler",
    "scheduler": "simple",
    "hiresFixEnabled": false,
    "upscalerEnabled": false,
    "adetailerEnabled": false,
    "guidanceEmbedDistilledOnly": "해당 (Distilled 추론 — CFG 1.2에서 guidance embed로 작동)"
  },
  "scores": {
    "culturalIdentity": null,
    "subjectFidelity": null,
    "bodyGenderRepresentation": null,
    "elementSeparation": null,
    "compositionQuality": null,
    "promptFidelity": null
  },
  "failureTags": [
    "incompatible-base"
  ],
  "severity": "invalidate",
  "nextSingleFixKo": "체크포인트를 FLUX.2-Klein-Base - 9B(FLUX_2_KLEIN_9B_BASE)로 되돌리고 같은 시드로 재생성",
  "observedGenderImpression": "not-applicable",
  "observedBodySilhouetteKo": "not-applicable",
  "canonFeedbackForbidden": false,
  "testOnlyProps": [],
  "costFormulaCredits": 0.4,
  "costActualCreditsUi": 0.4,
  "visualReviewByHuman": true
}
```

