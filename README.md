# 니에코라 기록관 (Nyekora Archive)

니에코라 설정을 출처·확정 여부와 함께 보고 편집하는 웹사이트입니다.
**GitHub Pages**(무료 웹 호스팅)에 올리고, **Supabase**(무료 클라우드 저장소)에 로그인하면 어느 컴퓨터에서든 내 계정으로 같은 내용을 이어서 편집할 수 있습니다.

## 이 폴더에 든 것

| 파일 | 역할 |
|---|---|
| `archive.html` | 기록관 사이트의 첫 페이지 (저장소 맨 위) |
| `style.css` | 디자인(색, 글자, 배치) |
| `nyekora-app.js` | 화면·검색·편집·심의·이력·백업 기능 |
| `priority-analyzer.js` | 검토 우선순위 추천 (Proposal 분석, 읽기 전용) |
| `nyekora-cloud.js` | 클라우드 로그인과 동기화 |
| `nyekora-data.js` | 설정 데이터 (자동 생성 파일, 직접 고치지 마세요) |
| `cloud-config.js` | **내가 채워야 하는 파일**: Supabase 주소와 공개 키 |
| `data/entries.json` 외 2개 | 설정 데이터의 **기준 파일** (항목, 출처, 분야) |
| `supabase/setup.sql` | Supabase에 한 번 실행할 설정 (본인 전용 기본 규칙) |
| `supabase/setup_public_read.sql` | 방문자 공개 읽기 + 소유자 전용 수정 + 실시간 동기화 설정 |
| `village/` | 니에코라 마을 (Ruwata 대화, 대화/기억 동기화 포함). 페이지는 `village/village.html` |
| `vendor/supabase.js` | Supabase 공식 라이브러리 (v2.117.3, MIT 라이선스) |
| `tools/build_data.py` | `data/*.json`을 고친 뒤 `nyekora-data.js`를 다시 만드는 도구 |
| `sulora.html` | 로마자→Sûlora 변환기 페이지 |
| `sulora-converter.js` / `sulora-mapping.js` / `sulora-glyphs.js` | 변환 로직·자모 매핑·글리프(SVG) |
| `package.json` / `.github/workflows/ci.yml` | 테스트/검증 스크립트와 GitHub Actions CI |

## 먼저 알아 둘 것

- **클라우드 없이도 작동합니다.** `cloud-config.js`를 비워 두면 지금처럼 이 브라우저에만 저장됩니다.
- 클라우드를 켜면 **내가 편집한 내용**(승인·거부·수정·삭제·이력)이 내 계정에 저장됩니다. 기본 설정 데이터(`data/*.json`)는 사이트 파일 안에 있습니다.
- 이 사이트는 **GitHub 저장소가 공개(Public)** 여야 무료로 쓸 수 있고, 공개 저장소의 설정 데이터는 누구나 볼 수 있습니다. 클라우드에 저장된 설정·마을 대화는 **누구나 읽을 수 있고**, 수정은 소유자 계정(`barami77j@gmail.com`)만 할 수 있습니다.
- 이 폴더는 진짜 Supabase 라이브러리와 가짜 서버로 시험했습니다. 진짜 Supabase 서버와의 연결은 아래 **5. 처음 확인하기**로 직접 확인해 주세요.

---

## 1. GitHub에 올리기

1. <https://github.com> 에 로그인하고 오른쪽 위 **＋ → New repository** 를 누릅니다.
2. Repository name: `nyekora-archive`, **Public** 선택 → **Create repository**.
3. 새 저장소 화면의 **uploading an existing file** 링크를 누릅니다.
4. 이 폴더의 **안에 있는 파일과 폴더를 전부**(폴더 자체가 아니라 `archive.html`, `data`, `vendor` 등) 끌어다 놓습니다. `archive.html`이 저장소 맨 위에 보여야 합니다.
5. 아래쪽 **Commit changes** 를 누릅니다.
6. 저장소의 **Settings → Pages → Build and deployment**에서 Source를 **Deploy from a branch**, Branch를 **main / (root)** 로 고르고 **Save**.
7. 1~2분 뒤 `https://내아이디.github.io/nyekora-archive/archive.html` 주소로 사이트가 열립니다. (마을은 `.../village/village.html`)

## 2. Supabase 만들기 (클라우드 저장소)

1. <https://supabase.com> 에서 **Start your project**로 가입(GitHub 계정으로 로그인 가능)합니다.
2. **New project**: 이름 `nyekora`, Database Password는 **새로 만들어 메모해 두세요**(이 사이트 로그인 비밀번호와 별개), Region은 가까운 곳(예: Northeast Asia / Seoul) → **Create new project**. 준비에 1~2분 걸립니다.
3. 왼쪽 메뉴 **SQL Editor → New query** 에 `supabase/setup.sql` 파일의 내용을 **전부 붙여 넣고 Run**. `Success`가 나오면 됩니다. (여러 번 실행해도 안전합니다.)
3-1. 같은 방법으로 `supabase/setup_public_read.sql`도 **한 번 실행**합니다. 방문자는 로그인 없이 읽기·실시간 갱신이 되고, 수정은 소유자 계정만 가능해집니다. (여러 번 실행해도 안전합니다.)
4. 왼쪽 **Authentication**에서 이메일 로그인 설정(Providers/Sign In 항목의 **Email**)을 열고 **Confirm email을 끕니다.** (켜 두면 가입할 때마다 메일 확인이 필요합니다.)
5. 왼쪽 아래 **Project Settings → API**(또는 API Keys)에서 두 가지를 복사합니다.
   - **Project URL** (예: `https://abcdefg.supabase.co`)
   - **anon public** 키 (새 화면에서는 **publishable** 키라고 부르기도 합니다)

   > ⚠️ **service_role 키(또는 secret 키)는 절대 복사하거나 올리지 마세요.** 그 키는 모든 보안을 우회합니다.

화면 이름은 Supabase 업데이트에 따라 조금 다를 수 있습니다.

## 3. cloud-config.js 채우기

1. GitHub 저장소에서 `cloud-config.js`를 열고 연필(✏️) 아이콘을 누릅니다.
2. 방금 복사한 두 값을 따옴표 안에 넣습니다.

   ```js
   window.NYEKORA_CLOUD = {
     url: "https://abcdefg.supabase.co",
     anonKey: "여기에 anon 또는 publishable 키"
   };
   ```
3. **Commit changes**. 1~2분 뒤 사이트가 갱신됩니다.

anon(공개) 키가 공개 저장소에 보이는 것은 정상입니다. 보안은 `setup.sql` + `setup_public_read.sql`의 규칙(**공개 읽기, 소유자만 쓰기**)이 지켜 줍니다.

## 4. 처음 로그인

1. 사이트 위 메뉴의 **☁** 항목을 누릅니다. (상태가 "☁ 로그인 필요"로 보여야 합니다.)
2. 쓰실 이메일과 비밀번호(6자 이상, 길고 어렵게)를 입력하고 **처음 한 번: 계정 만들기**.
3. 계정을 만든 뒤에는 Supabase의 **Authentication → Sign In / Providers**에서 **Allow new users to sign up을 꺼** 두세요. 남이 계정을 만들 수 없게 하는 안전장치입니다. (켜 두어도 남이 내 데이터를 볼 수는 없습니다.)
4. 이후에는 같은 화면에서 **로그인**을 누르면 됩니다.

## 5. 처음 확인하기 (꼭 해 보세요)

1. 아무 항목을 열어 **수정 요청**처럼 간단한 변경을 하나 합니다. 위 메뉴가 잠시 "☁ 저장 중…"을 거쳐 **"☁ 동기화됨"** 이 되면 성공입니다.
2. Supabase **Table Editor → nyekora_archive** 에서 내 행이 1개 생겼는지 봅니다.
3. **다른 브라우저(또는 다른 컴퓨터)** 에서 같은 주소를 열고 로그인해 같은 변경이 보이는지 확인합니다.

## 6. 다른 컴퓨터에서 쓰기

사이트 주소를 열고 **☁ → 로그인**만 하면 됩니다. 로그인하면 내 편집 내용이 자동으로 불러와집니다. 창을 다시 보면(포커스) 다른 컴퓨터의 최신 편집도 자동으로 가져옵니다.

**두 컴퓨터에서 동시에 편집했다면?** 사이트가 덮어쓰지 않고 **"☁ 충돌"** 을 표시합니다. ☁ 화면에서 **클라우드 내용 사용** 또는 **이 컴퓨터 내용으로 덮어쓰기** 중 하나를 고르세요. 고르지 않은 쪽 내용은 **관리 → 자동 백업**에 남습니다.

## 6-1. 마을 NPC 대화 동기화

마을 페이지(`village/`)에서 Ruwata와 나눈 대화도 같은 계정에 저장됩니다.

1. 기록관에서 **☁ → 로그인**을 한 번 하면 마을 페이지에서도 같은 로그인 상태를 그대로 사용합니다.
2. 마을에서 대화하면 최근 기록이 `village_chats` 표에 자동으로 저장되고, 다른 기기에서 로그인하면 같은 대화가 이어집니다.
3. 로그인하지 않아도 대화는 지금처럼 이 브라우저에 저장됩니다(`localStorage`).
4. 대화가 일정량 쌓이면 오래된 내용을 요약해 NPC의 **장기 기억**으로 함께 저장합니다. NPC 정보 패널의 "기억" 항목에서 확인할 수 있습니다.
5. 두 기기에서 동시에 대화해도 메시지는 합쳐지며, 같은 메시지는 중복 저장되지 않습니다.

> 대화 내용은 로그인한 본인만 읽고 쓸 수 있습니다. `village_chats`의 Row Level Security가 본인 행만 허용합니다.

## 7. 문제가 생기면

| 보이는 메시지 | 이유와 해결 |
|---|---|
| ☁ 로컬 전용 | `cloud-config.js`가 비어 있습니다. 3번을 하세요. |
| Supabase 키가 올바르지 않습니다 | URL이나 키를 잘못 복사했습니다. 2-5번에서 다시 복사하세요. |
| Supabase에 표가 아직 없습니다 | 2-3번의 `setup.sql`을 실행하지 않았습니다. |
| 권한 오류입니다 | `setup.sql`을 끝까지 실행했는지 확인하세요(일부만 붙여 넣은 경우). |
| 이메일 확인이 끝나지 않았습니다 | 2-4번의 Confirm email을 끄거나, 받은 메일의 링크를 누르세요. |
| 새 계정 만들기가 꺼져 있습니다 | 4-3번 설정이 켜진 상태입니다. 이미 계정이 있다면 **로그인**을 누르세요. |
| 인터넷 연결이나 주소(URL)를 확인 | 연결이 끊겼거나 URL이 틀렸습니다. 편집은 이 브라우저에 계속 저장되고, 연결되면 자동으로 다시 시도합니다(15초마다, 또는 **지금 동기화**). |
| ☁ 오류 / ☁ 변경 있음이 계속됨 | **☁ → 지금 동기화**를 눌러 보세요. 그래도 안 되면 관리 화면의 **백업을 복사**해 두고 Claude에게 메시지 내용을 알려 주세요. |

## 8. 안전하게 쓰는 법

- 가끔 **관리 → 복구용 백업 보기**의 내용을 복사해 메모장 등에 보관하세요. 클라우드와 별개의 안전망입니다.
- **2026-12-18 갈아끼우기 백업**: `data/backup-pre-swap-2026-12-18.json`은 수정본으로 갈아끼우기 **전의 기록관 전체 상태**(항목 전부 + 편집 이력)를 담은 복구용 백업입니다. 되돌리려면 관리 화면 **복구** 칸에 파일 내용 전체를 붙여 넣고 **복구 실행**을 누르면 됩니다. 브라우저에서는 시드를 갈아끼울 때(`SEEDVER` 변경) 이 백업이 자동으로 **자동 백업 목록**에 들어가고, 저장 데이터가 새 시드 기준으로 정리된 뒤 클라우드에 밀어 올려집니다.
- 클라우드에 로그인한 상태에서 **복구·초기화**를 하면 그 결과가 클라우드에도 반영됩니다. (직전 상태는 자동 백업에 남습니다.)
- Supabase 무료 요금제는 오래 사용하지 않으면 프로젝트가 일시 중지될 수 있습니다(대시보드에서 다시 켤 수 있음). 요금제 정책은 바뀔 수 있으니 Supabase 안내를 확인하세요.
- 클라우드에는 편집 내용 전체가 한 덩어리로 저장됩니다. 이력이 아주 많이 쌓이면 느려질 수 있으니 그때는 알려 주세요.

## 9. 설정 데이터를 새로 추가·수정하고 싶다면

- 평소 편집은 사이트의 **편집** 버튼으로 하세요(클라우드에 저장됩니다).
- 사이트 파일 자체(`data/*.json`)를 바꾸는 일(자료 대량 추가 등)은 Claude에게 맡기면 됩니다. 직접 하려면 `data/entries.json`을 고치고 `python3 tools/build_data.py`를 실행한 뒤 바뀐 파일을 GitHub에 올립니다. 도구가 잘못된 데이터(중복 ID, 없는 출처 등)를 검사해 줍니다.
- 이렇게 파일이 바뀌어도 이미 편집한 항목은 덮어쓰이지 않습니다(편집본이 우선합니다).

## 10. 검토 우선순위 추천

- 위 메뉴의 **📊 우선순위**를 누르면 현재 불러온 데이터의 **Proposal** 항목을 분석해 참고용 순위를 보여 줍니다.
- 점수는 **세계관 영향 · 선행성·차단 · 연관·충돌 위험 · 검토 지연**을 규칙으로 계산합니다. 외부 AI/API를 호출하지 않으며, 데이터를 읽기만 합니다.
- 화면 상단의 **"이번 정리 기준 (2026-12-18)"** 목록은 `priority-reference.js`가 읽어 보여 주는 정리 기준입니다. 확정·정리 완료 항목, 의도적으로 Proposal로 유지한 항목, 남은 미결 검토를 한곳에 모아 보여 주며, 계산 점수와 별개의 참고 목록입니다. 데이터를 바꾸려면 `priority-reference.js`와 `data/priority-ref-2026-12-18.json`을 함께 갱신하세요.
- 승인·거부는 기존처럼 각 항목의 상세 화면에서 직접 합니다. 분석 화면은 상태를 바꾸지 않습니다.
- Supabase 동기화 전 데이터나 백업 파일을 확인하려면 화면의 **다른 데이터 파일로 미리 분석하기**에서 파일을 선택하세요. 이 미리보기도 저장소를 바꾸지 않습니다.
- Gmail 알림은 다음 단계에서 추가할 수 있습니다. (이번 단계에는 포함하지 않았습니다.)

## 11. Gmail 알림 기능 (새 기능)

이 기능을 사용하면 AI가 분석한 우선순위 Top 5를 이메일로 받아볼 수 있습니다.

### 11-1. 기능 개요
- AI가 Proposal 항목을 분석해 점수 상위 5개를 추천합니다.
- 추천 이유, 점수, 카테고리, 기록관 상세 링크가 포함된 이메일이 발송됩니다.
- AI가 임의로 상태를 변경하지 않으며, 확인용 권장 순서만 전달합니다.
- 수동 발송과 주기(daily/weekly) 발송을 지원합니다.

### 11-2. 선행 준비물 (사용자 작업)
1. **Gmail 2단계 인증 켜기**
   - Google 계정 → 보안 → 2단계 인증 설정
2. **Gmail 앱 비밀번호 생성**
   - Google 계정 → 보안 → 앱 비밀번호 → Nyekora Archive 선택 → 16자리 비밀번호 복사
3. **Supabase Edge Function 시크릿 설정**
   - Supabase 대시보드 → Settings → Functions → Secrets에서 아래 값 추가
   - `SMTP_HOSTNAME=smtp.gmail.com`
   - `SMTP_PORT=465`
   - `SMTP_SECURE=true`
   - `SMTP_USERNAME=<본인 Gmail 주소>`
   - `SMTP_PASSWORD=<16자리 앱 비밀번호>`
   - `SMTP_FROM=<Gmail 주소>`
   - `PUBLIC_SITE_URL=https://jjunjjun2010.github.io/nyekora-archive/`
   - `CRON_SECRET=<충분히 긴 임의 문자열>`
   - `ALLOWED_ORIGIN=https://jjunjjun2010.github.io`
4. **SQL 마이그레이션 실행**
   - Supabase 대시보드 → SQL Editor에서 `supabase/setup_notify.sql`을 실행
5. **Edge Function 배포**
   - Supabase 대시보드 → Functions → gmail-digest → Deploy

### 11-3. 사용 방법
1. 사이트 오른쪽 상단 **☁ → 로그인** 후 계정 로그인
2. 해시 메뉴에서 **#notify** 선택 → 알림 설정 화면 표시
3. 수신 이메일, 발송 주기(수동/일일/주간), 보낼 시간/요일을 저장
4. **[테스트 발송]** 버튼으로 메일 수신 확인 (실제 발송 안 함)
5. **[우선순위 발송]** 버튼으로 Top 5 이메일 실제 발송
6. 정기 발송은 Supabase Cron을 통해 자동 수행 (1시간마다 확인)

### 11-4. 보안 체크리스트
- [ ] Gmail 앱 비밀번호가 브라우저·GitHub에 노출되지 않음 (Edge Function 시크릿만 사용)
- [ ] CRON_SECRET이 SQL 파일에 하드코딩되지 않음 (Dashboard/Vault 관리)
- [ ] RLS가 새 테이블에 올바르게 설정됨 (anon 사용자 불가)
- [ ] JWT 없이 send 호출 시 401 에러가 발생하는지 확인
- [ ] 허용되지 않은 Origin에서 호출 시 CORS 차단되는지 확인

### 11-5. 주의사항
- OAuth 7일 리프레시 토큰 만료 문제로 **SMTP 앱 비밀번호**를 기본 방식으로 권장합니다.
- Gmail SMTP 포트 465가 차단될 경우 Resend 등 트랜잭션 메일 API로 대체 권장.
- 한 번 발송한 후 바로 재발송 시 중복 방지( dedup )가 작동하여 skipped 처리될 수 있습니다.
- 승인·거부·상태 변경은 기록관에서 직접 수행하며, 본 기능은 권장 순서만 전달합니다.

## 12. 임시 NPC 회의 시스템

마을 시뮬레이터에 **NPC 회의** 기능을 추가했습니다. 세계관 메모를 안건으로 올리면 참석 NPC가 직업·경험·지식에 따라 의견을 내고, 서로 동의·반론한 뒤 제안 보고서를 만듭니다.

### 12-1. 사용 방법
1. 마을 페이지(`village/village.html`)에서 **NPC 회의** 버튼을 누릅니다. (`village/village.html#meeting`으로 바로 열 수도 있습니다.)
2. 기본 화면은 **AI 의견 회의**입니다. 회의 주제와 세계관 메모를 입력하고 **회의 시작**을 누릅니다.
3. 네 NPC가 순서대로 의견을 내고, 의견이 하나 생성될 때마다 회의 기록이 자동 저장됩니다.
4. 화면의 **규칙 기반 회의** 버튼을 누르면 외부 AI 없이 동작하는 기존 회의(개별 의견 → 토론 → 7개 항목 보고서)를 같은 메뉴에서 열 수 있습니다. (`village/village.html#meeting-rules`)
5. 규칙 기반 회의에서 **기록관에서 저장하기**를 누르면 기록관의 **회의록** 화면에 저장 대기열이 생깁니다. 기록관에서 `기록관에 저장 (Proposal)`을 눌러 완료합니다.

### 12-2. NPC
- **Ruwata(루와타)**: 기존 악기 장인 데이터를 그대로 사용합니다. 악기·소리·재료·제작 시간의 관점에서 말합니다.
- **Meira(메이라)**: 직물 장인. 직물 제작, 염색, 문양, 의복 문화와 실제 착용감을 중시합니다.
- **Tarun(타룬)**: 강가 주민. `tara(강) + -un`이라는 창작 어원 설정을 사용합니다. 젊은 세대·현장 경험·빠른 시도를 중시합니다.
- **Raweran(라웨란)**: 마을 장로. 옛 관습·전통·역사·구전 지식에 밝지만, 무조건 보수적이지 않고 변화의 필요성도 검토합니다.

NPC 정보는 `village/meeting-npcs.js`에 있으며, Ruwata는 `village.js`가 노출하는 기존 `ruwataConversationState.npc` 값을 우선 재사용합니다. 새 NPC 정보는 **회의 시뮬레이션용 임시 정보**이며 공식 설정이 아닙니다.

### 12-3. 보고서와 저장 원칙
- 보고서는 항상 **Proposal** 상태로만 저장됩니다. **Canon으로 자동 승인하지 않습니다.**
- 기존 공식 설정 데이터를 자동으로 수정하지 않습니다.
- 저장된 보고서는 기존 기록관의 `commit()` 경로를 사용하므로 변경 이력·자동 백업·Supabase 동기화가 기존 구조대로 동작합니다.
- 규칙 기반 회의 보고서는 별도 Supabase 표를 추가하지 않고, 기록관 항목(`nyekora_archive`)에 회의 보고서 필드(`meeting`)를 함께 저장합니다. (AI 의견 회의는 아래 12-8의 별도 표를 사용합니다.)
- 로그인하지 않은 방문자가 `이 브라우저에만 보관`을 누르면 공식 기록관이 아니라 **이 브라우저의 회의 기록**에만 남습니다. 클라우드로 동기화되지 않으며, 공식 데이터를 불러오면 기록관 항목 목록에서는 사라질 수 있습니다.
- 회의 진행 중 기록은 `localStorage["nyekora-village:meetings:v1"]`에 저장되며, 기존 Ruwata 대화/기억 키는 건드리지 않습니다.

### 12-4. 관련 파일
| 파일 | 역할 |
|---|---|
| `village/meeting-npcs.js` | 회의용 NPC 프로필 (Ruwata 기존 데이터 재사용) |
| `village/meeting-engine.js` | 규칙 기반 의견·토론·보고서 생성 엔진 (외부 AI/API 호출 없음) |
| `village/meeting-store.js` | 회의 진행 기록·기록관 저장 대기열(localStorage) |
| `village/meeting-ui.js` | 마을 화면의 회의 패널 UI |
| `village/meeting.css` | 마을 회의 패널 스타일 |
| `meeting-archive.js` | 기록관의 회의록 화면과 Proposal 저장 |
| `meeting-archive.css` | 기록관 회의록 화면 스타일 |
| `tests/meeting-engine.test.mjs` | 회의 엔진 테스트 |
| `tests/meeting-store.test.mjs` | 회의 저장소 테스트 |

### 12-5. 테스트
저장소 맨 위에서 아래 명령을 실행합니다.

```bash
node --test tests/meeting-engine.test.mjs tests/meeting-store.test.mjs
```

테스트는 다음을 확인합니다.
- NPC 4명의 직업·지식·성격이 서로 다른지
- 개별 의견이 순서대로 나오고 서로 복사본이 아닌지
- 토론이 다른 참석자의 의견을 실제로 언급하는지
- 회의 중 사용자 의견에 NPC들이 각자 반응하는지
- 보고서가 7개 항목을 갖추고 항상 Proposal인지
- 기록관 저장 항목이 Canon으로 자동 승격되지 않는지
- 회의 기록이 기존 기록관 DB 키를 직접 수정하지 않는지

### 12-6. 회의 AI 연결 인프라 (1단계)
규칙 기반 엔진은 그대로 두고, 이후 AI 기반 의견·토론으로 확장하기 위한 **연결 인프라만** 먼저 추가했습니다.
이번 단계에서는 NPC별 프롬프트·토론 엔진·보고서 생성은 아직 구현하지 않습니다.

- 제공자/모델: 기존 Ruwata와 동일한 **Ollama Cloud / `glm-5.3-flash`**
- 엔드포인트: `https://ollama.com/v1/chat/completions` (OpenAI 호환)
- 공용 연결 모듈: `supabase/functions/_shared/ollama.ts`
- 회의 AI 함수: `supabase/functions/meeting-ai/index.ts` (`ping`, `complete` action)
- 브라우저 래퍼: `village/meeting-ai-client.js` (`NyekoraMeetingAI.ping()` / `.complete()` / `.test()`)
- 보안: AI 키는 Edge Function 시크릿에만 저장하고, 로그인한 사용자의 액세스 토큰을 검증해 미인증 호출을 차단합니다.

관련 파일:
| 파일 | 역할 |
|---|---|
| `supabase/functions/_shared/ollama.ts` | Ollama Cloud 공용 호출 모듈 |
| `supabase/functions/meeting-ai/index.ts` | 회의 AI 호출 Edge Function (연결 확인·범용 완성) |
| `village/meeting-ai-client.js` | 브라우저용 Edge Function 래퍼 |
| `tests/meeting-ai-client.test.mjs` | 클라이언트 요청/인증/오류 처리 테스트 |

**Supabase Secrets 설정** (대시보드 → Project Settings → Edge Functions → Secrets):
- `OLLAMA_API_KEY` (필수): Ollama Cloud API 키
- `OLLAMA_MODEL` (선택): 기본값 `glm-5.3-flash`
- `ALLOWED_ORIGIN` (선택): 기본값 `*` (운영 시 사이트 주소로 제한 권장)

**배포** (Supabase CLI):
```bash
supabase functions deploy meeting-ai
supabase functions deploy chat   # 공용 모듈로 리팩터링된 기존 Ruwata 함수 (선택)
```

배포 후 마을 페이지 콘솔에서 아래를 실행하면 연결 상태를 확인할 수 있습니다. (로그인 필요)
```js
NyekoraMeetingAI.test().then(console.log)
```

### 12-7. AI NPC 의견 생성 (2단계)
기존 규칙 기반 엔진과 분리된 `village/meeting-ai-engine.js`가 NPC별 의견을 생성합니다.
이 단계에서는 **의견 생성**을 구현했고, 통합 UI와 자동 저장은 12-8에서 추가했습니다. NPC 간 토론·사용자 반응·최종 보고서는 이후 단계입니다.

호출 흐름:
1. 사용자가 회의 주제·메모를 입력한다.
2. 클라이언트가 `NyekoraLore.getRelevant`로 관련 기록관 자료만 고른다(상태 포함).
3. NPC마다 순서대로 `meeting-ai`의 `opinion` action을 호출한다.
   - 앞 NPC의 요약을 다음 NPC에게 전달해 같은 관점 반복을 줄인다.
4. 서버가 NPC 프로필·메모 원문·기록관 상태·규칙을 담은 프롬프트를 만들고 GLM을 호출한다.
5. 서버가 응답 JSON을 검증한다. 형식이 어긋나거나 비어 있으면 최대 2회 복구 요청을 보내고(응답이 잘렸으면 길이를 줄여 달라고 요청), 그래도 실패하면 실패 원인(reason·finish_reason)을 로그와 응답에 남긴다. 사용자 메모·API 키는 로그에 출력하지 않는다.
6. 결과는 항상 `Proposal`이며 Canon을 변경하지 않는다.

응답 필드: `npcId`, `stance`(찬성/반대/조건부/보류), `opinion`, `focusElement`, `reasoning`, `questions`, `sourceRefs`, `uncertainties`.
- `sourceRefs`는 서버가 실제로 전달한 기록관 id만 남긴다(없는 id는 제거).
- 사용자가 메모에서 미정이라고 한 요소가 의견에 등장하면 `uncertainties`에 미정 표시를 자동으로 덧붙인다.

관련 파일:
| 파일 | 역할 |
|---|---|
| `supabase/functions/_shared/meeting-core.mjs` | 프롬프트 구성·응답 JSON 검증 (Edge/Node 공용) |
| `supabase/functions/meeting-ai/index.ts` | `opinion` action (서버 검증·최대 2회 복구) |
| `village/meeting-ai-engine.js` | NPC별 의견 생성 오케스트레이션 |
| `tests/meeting-core.test.mjs` | 프롬프트/파서/미정 보정 테스트 |
| `tests/meeting-ai-engine.test.mjs` | 순서·이전 의견 전달·로어 필터 테스트 |

브라우저 확인 (로그인 상태, 마을 페이지 콘솔):
```js
NyekoraMeetingAIEngine.demo(
  "니에코라의 군사 또는 무술, 무기 체계",
  "wataha 창: 물고기를 잡는 작살에서 유래한 대표 무기\nTema Welan의 무술은 실랏·무에타이와 유사\n부채는 방어와 바람을 다루는 도구\n단검의 호신용 사용은 아직 미정이다"
).then(console.log)
```

### 12-8. 통합 회의 UI와 AI 회의 자동 저장 (3단계)
마을의 **NPC 회의** 메뉴 하나로 통합했습니다.
- 기본 화면은 AI 의견 회의이고, **규칙 기반 회의**는 같은 패널 안의 버튼으로 연다.
- 중복 메뉴(`AI 의견 회의` 별도 버튼)는 제거했다.

자동 저장:
- NPC 의견이 하나 생성될 때마다 `village/meeting-ai-store.js`가 같은 회의 기록을 갱신한다.
- 기록에는 주제, 전달 메모, NPC별 의견, 생성 상태, 오류, 생성/수정 시각이 포함된다.
- 로그인 상태면 기존 `meeting-ai-client.js`의 Supabase 세션을 재사용해 `public.meeting_ai_records`에 저장하고, 비로그인 상태면 `localStorage["nyekora-village:ai-meetings:v1"]`에 저장한다.
- 클라우드 저장 실패 시 로컬 사본을 유지하고 화면에 오류와 **다시 시도** 버튼을 표시한다.
- 재접속 후 **저장된 AI 회의록** 목록에서 회의를 다시 열 수 있다.
- 모든 기록은 `status: "Proposal"`, `official: false`이며 기록관 Canon/공식 데이터에는 접근하지 않는다.

Supabase 표 설정 (한 번만):
```sql
-- supabase/setup_meeting_ai.sql
-- 또는: supabase db query --remote=<ref> --file supabase/setup_meeting_ai.sql
```

기존 화면(구버전)에 표시된 결과를 새 형식으로 보존하려면, 그 화면의 콘솔에서 아래를 실행한다.
```js
const s = document.createElement("script");
s.src = "https://jjunjjun2010.github.io/nyekora-archive/village/meeting-ai-import-visible.js?v=" + Date.now();
document.head.appendChild(s);
```
- 현재 보이는 카드의 주제·입장·의견·검토 사항·미확정 요소·오류를 읽어 로컬 회의록으로 저장한다.
- 구버전 화면에는 전달 메모가 표시되지 않으므로 메모는 복원되지 않으며, 그 사실을 기록에 남긴다.

관련 파일:
| 파일 | 역할 |
|---|---|
| `village/meeting-ai-ui.js` | 통합 회의 UI, 순차 생성, 자동 저장 연결, 저장된 회의록 보기 |
| `village/meeting-ai-store.js` | 로컬/Supabase 회의 기록 저장, 재시도, 병합 |
| `village/meeting-ai-import-visible.js` | 구버전 화면 결과를 로컬 회의록으로 가져오기 |
| `supabase/setup_meeting_ai.sql` | `meeting_ai_records` 표·RLS 설정 |
| `tests/meeting-ai-ui.test.mjs` | 순차 생성·실패 재시도 테스트 |
| `tests/meeting-ai-store.test.mjs` | 자동 저장·클라우드 실패 재시도·병합 테스트 |

테스트:
```bash
node --test tests/meeting-engine.test.mjs tests/meeting-store.test.mjs \
  tests/meeting-ai-client.test.mjs tests/meeting-core.test.mjs \
  tests/meeting-ai-engine.test.mjs tests/meeting-ai-ui.test.mjs \
  tests/meeting-ai-store.test.mjs
```

### 12-9. 기록관 자료 검색·지식 품질 강화
회의 AI가 사용자 메모에만 의존하지 않고, 기록관에 축적된 Canon/우선순위 자료를
핵심 지식 기반으로 활용하도록 검색과 프롬프트를 강화했습니다.

**회의 전 검색 (`village/npc-lore.js`의 `getMeetingLore`)**
- 주제·메모·조합 쿼리로 **모든 카테고리**를 검색합니다. (문법 회의라도 관련 예문·문자·의복·건축을 함께 찾음)
- 결과를 상태별(`Canon`/`Proposal`/`Unknown`/`Conflict`)로 나눕니다.
- 검색어에 직접 걸리지 않아도, 같은 태그/검색어를 공유하는 **관련 Canon을 적극 보강**합니다.
- `priority-analyzer.js`가 있으면 `Proposal`을 검토 우선순위 순으로 정렬합니다. (읽기 전용)
- AI에 넘길 항목은 상태 균형(Canon 4 / Proposal 4 / Unknown 2 / Conflict 2, 최대 12)을 맞춥니다.
- 검색 결과 상태를 `found`(찾음) / `insufficient`(자료 부족) / `none`(없음)으로 구분합니다.

**세 가지 구분 (프롬프트 규칙)**
- 기존 확정 설정(`Canon`): 변경하지 않고 판단의 기준으로만 삼음.
- 작성자가 검토 중인 설정(`Proposal`): 기존 설정과 연결·보완·충돌 여부를 검토.
- 새로운 제안: NPC가 내는 아이디어이며 결과는 Proposal로만 보존.
- 사용자 메모는 **[사용자 메모 — 참고 입력]**으로 기록관 자료와 분리해 전달합니다.
- 이미 확정된 내용은 특별한 충돌 근거가 없으면 다시 확정 대상으로 꺼내지 않습니다.
- 자료가 없거나 부족하면 "설정이 없다"고 단정하지 않고 근거 부족을 밝히며, 추측으로 빈 부분을 채우지 않습니다.

**'참고한 기록관 자료' 영역 (`village/meeting-ai-ui.js`)**
- 회의 화면에 별도 영역을 표시합니다: 설정 이름 · 카테고리 · 상태 배지 · 관련 이유 · 참고한 NPC.
- **NPC가 실제로 참고한 자료**와 **검색했지만 사용하지 않은 자료**를 구분합니다.
- 자료가 없으면 "찾지 못함"(설정 부재 아님)을, 부족하면 "자료 부족"을 표시합니다.

**저장·동기화**
- 회의 기록에 `lore`(검색 자료), `loreUsage`(자료별 참고 NPC), `searchResult`를 함께 저장합니다.
- `meeting-ai-store.js`가 기존처럼 `localStorage` + Supabase `meeting_ai_records`에 저장하므로,
  참고 자료 정보도 **클라우드와 함께 동기화**됩니다. (로컬 고정 아님)
- 기록관 설정 데이터는 `nyekora-cloud.js`가 Supabase `nyekora_archive`와 동기화하며,
  검색기는 이 동기화된 데이터를 읽습니다.

관련 파일:
| 파일 | 역할 |
|---|---|
| `village/npc-lore.js` | `getMeetingLore` — 상태별·교차 카테고리 검색, Canon 보강, 우선순위 정렬 |
| `village/meeting-ai-engine.js` | `collectMeetingLore` / `buildLoreUsage` — 검색 연동·자료 사용 추적 |
| `village/meeting-ai-ui.js` | '참고한 기록관 자료' 영역, 검색 결과/사용 여부 표시 |
| `village/meeting-ai-store.js` | `lore`/`loreUsage`/`searchResult` 저장·정규화 |
| `supabase/functions/_shared/meeting-core.mjs` | 세 가지 구분·상태별 자료·기존 설정 검토 프롬프트 |
| `tests/npc-lore-meeting.test.mjs` | 교차 카테고리·Canon 보강·자료 부족·우선순위 균형 테스트 |

> 프롬프트·서버 검증 변경은 `meeting-ai` Edge Function을 다시 배포해야 적용됩니다.
> ```bash
> supabase functions deploy meeting-ai
> ```

테스트:
```bash
node --test tests/
```

## 13. Sûlora 변환기

`sulora.html`에서 로마자 입력을 Sûlora(SVG 글리프)로 변환합니다.

- 2026-12-21 사용자 결정 반영: 자모 대응(16자음 + 5모음), 받침 표기, 파찰음 `ty`(≡c)/`dy`(≡j).
- 미확정(변환기 잠정/작업용): 장모음 입력, 어중 `ng`·`ny`와 `n+g`/`n+y` 구분, 어두 무모음 자음 표기 등.
- 기록관 항목 `sulora-script-details`는 Canon(2026-12-28)으로 반영되어 있으며, 위 잠정 규칙은 별도 Proposal 등록이 남아 있습니다(P0-4 잔여).

## 14. 마을 시각/지형 (참고)

- 마을(`village/`)은 1280×800 스테이지에 지형(산맥·언덕·강·연못·습지)·식생·건물(기록관/시장/작업장/Harat)·주택 3채·NPC 8명을 표시합니다.
- 시간 시스템(06:00~, 10분/초, 일시정지)과 NPC 일과/이동이 동작합니다(일과는 5명 구현).
- AI 회의는 의견 생성 → 종합 → 창작자 결정(채택/수정) 흐름을 지원하며, 결과는 Proposal로만 저장됩니다(`official:false`, Canon 자동 변경 없음).
