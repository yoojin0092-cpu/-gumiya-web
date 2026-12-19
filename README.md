# 구미야 (九尾夜) — gumiya-web

구미호·퇴마사·무당·저승사자·염라대왕 15인의 목소리로 읽는 한국 사주 만세력 사이트.
정적 파일 + 선택형 서버리스 함수(AI 해설 · 결제 검증)로 동작합니다.

> 작업 폴더명은 `yeowoobyeol-web` 그대로이고, 배포용 패키지는 `downloads/gumiya-web.zip`(루트에 파일이 바로 놓이는 구조)입니다.

---

## 1. 폴더 구성

```
gumiya-web.zip 을 풀면 (루트에 바로 파일이 놓입니다)
├── index.html                  홈 + 만세력 계산기 + 결과(오늘의 기운 무료 5장 / 유료 테마 맛보기 티저·잠금) + 보관함
├── go.html                     /go 링크 허브 (인스타·유튜브 프로필 링크 1개용 — 인기 테마 5종 배너 + 홈 + 문의)
├── columns.html                사주 칼럼 목록
├── columns/                    칼럼 25편 (ilju-basics … 25-manseryeok-reading-guide)
├── privacy.html                개인정보처리방침 (AI·결제 처리 포함)
├── terms.html                  이용약관 (제5조 유료 콘텐츠·환불 규정)
├── 404.html · robots.txt · sitemap.xml
├── css/style.css               디자인 시스템 (다크 #0b0b0f / 포인트 #ff2e63 / 금빛 #e5b869)
├── css/go.css                  /go 링크 허브 전용 스타일 (모바일 480px 중앙 정렬·다크 럭셔리)
├── js/
│   ├── vsop87-data.js          VSOP87D 지구 궤도 급수
│   ├── jeolgi-table.js         24절기 입기 시각 표 1940~2035 (한국표준시)
│   ├── lunar.js                한국 음력 표 1000~2050 (음력·윤달 → 양력 변환, MIT 음력표)
│   ├── manseryeok.js           만세력 계산 엔진 (사주·오행·십성·12운성·신살·합충형파해·대운·월운·음력·경도)
│   ├── content.js              15 캐릭터 · 20 주제 · 5장 개인화 풀이 · 16유형 MBTI · 사주×MBTI 크로스
│   │                           · 스토리 프리뷰 · 티저·FAQ · 오늘 궁합
│   ├── launch-config.js        오픈 단계 스위치 (preLaunchFreeMode: 사업자등록 전 무료 공개 모드)
│   ├── payment.js              결제 모듈 GumiyaPay (데모 / PortOne V2 / Toss 자리)
│   ├── analytics.js            GA4 이용 통계 (측정 ID G-QRGS64DT8Y 내장 · 쿠키 동의 후에만 로드)
│   └── app.js                  UI · 무료/유료 잠금 · 저장 문맥 · AI 호출 · 결제 연결
├── functions/api/              Cloudflare Pages Functions
│   ├── interpret.js            POST /api/interpret  (Gemini 해설)
│   ├── verify-payment.js       POST /api/verify-payment (PortOne 결제 검증 · 복원 코드 발급 · 990원 연락처 중복 차단)
│   └── restore-purchase.js     POST /api/restore-purchase (복원 코드 검증 · 이메일+주문번호 조회 · 구매 기록 저장)
├── api/                        Vercel Serverless Functions (functions/ 와 같은 규칙)
│   ├── interpret.js
│   ├── verify-payment.js
│   └── restore-purchase.js
├── assets/                     테마 PNG 20장 + 캐릭터·hero + webp/ + og-gumiya.jpg(1200×630 OG 썸네일)
└── tools/
    ├── test-manseryeok.js      엔진·음력·도시·나라·MBTI 16유형·크로스·추천·궁합·월운 테스트 433건 (의존성 없음)
    ├── test-kasi-cross.js      KASI 공표값 교차 검수 (24절기 1,584개·음양력 77일·일진·표준시·자시 3관법) 100건
    ├── kasi-fixtures.js        위 검수용 KASI·tzdata 고정 기준값 (개발 전용, 사이트는 읽지 않음)
    ├── test-site.js            사이트 통합 테스트 (jsdom)
    ├── test-e2e-audit.js       실제 클릭 전 과정 + XSS/PII + BGM 상태 감사 (jsdom)
    ├── test-api.js             서버리스 함수 단위 테스트 (fetch 스텁)
    ├── test-assets.js          이미지 경로·중복·크기 + MP3 무결성 감사
    ├── test-security.js        보안 헤더·시크릿 노출·방침 일치 정적 감사
    ├── make-og.py              OG 이미지(assets/og-gumiya.jpg 1200×630) 생성 스크립트 (PIL)
    ├── simulate-quality.js     가상 사용자 120명 전 테마·전 기능 품질 시뮬레이션
    └── diagnose.js             대표 5명 팩트·유사도 진단 (개발용)
```

## 1-b. 결과 화면 구성 (선택한 운세 하나에 집중)

결과 화면은 **선택한 테마 하나**만 깔끔하게 보여 줍니다. 재회운을 골랐으면 재회운만, 금전운을 골랐으면 금전운만 나옵니다. 다른 운세(연간·월간·궁합·올인원·크로스 등)는 결과에 섞지 않습니다. 모든 수치는 만세력 엔진이 그 자리에서 계산합니다.

| 영역 | 내용 |
|---|---|
| 결과 머리말 | 테마 이미지 · 제목 · 캐릭터 · 생년월일·시간·성별 · 가격/무료 배지 |
| 궁합 점수 (`#compatScore`) | 상대가 필요한 테마(재회·궁합·속궁합·짝사랑)에서 **상대 생년월일을 넣었을 때만** 결과 머리말 바로 아래에 표시 — `compatReading()`의 18~96점 + 등급 + 한 줄 요약. 상대가 비면 카드 자체를 만들지 않는다(0점·가짜 점수 없음) |
| 한 줄 결론 + 키워드 | 이 테마에 맞춘 한 줄 결론과 계산 근거 키워드 |
| 상대 한 줄 | 상대가 필요한 테마(재회·궁합·속궁합·짝사랑)에서 상대 생년월일을 넣었을 때만 표시 |
| 테마 본문 | 이 테마의 1~5장 풀이(근거 태그 포함) → AI 심층 해설 → 1:1 후속 질문·자유 질문 |
| `#resultCore` 계산 근거 | 접힌 `<details>` 안에 여덟 글자(4기둥)·정밀 원국 분석표·오행 밸런스·대운 흐름 |
| 특수 테마 | `today`는 오늘의 궁합 카드, `seun`·`tojeong`은 2027년 12달 월운 표를 함께 표시 |
| 하단 | 공유 박스(복사·저장·결과 공유·사이트 공유) + 보관함·링크 복사·다른 운세 보기 |

### 테마별 맞춤 진입 화면 (`#themeEntry`)

- `/go` 링크 허브나 홈 테마 카드에서 운세를 고르면(`/?theme=<테마ID>` 또는 카드 클릭) 그 운세에 맞춘 제목·설명·질문·입력 버튼이 있는 진입 화면이 열립니다. 홈 히어로·다른 운세 목록은 숨기고 입력 폼만 보여 줍니다(`body.theme-mode`).
- 상대가 필요한 테마는 `그 사람 생년월일 (선택)` 칸과 안내 문구가 함께 나타납니다. `← 다른 운세 보기`로 기본 홈으로 돌아갑니다.
- 운세를 고르지 않고 일반 `/`에서 바로 계산하면 **평생운(`life`)** 하나로 집중 풀이합니다.

### 신당 입장 인서트 (`#shrineIntro`)

**첫 화면은 인트로가 아니라 곧바로 사주 보기(홈·`내 사주 만세력 계산` 입력 폼) 화면입니다.** 인트로(`#shrineIntro`)는 HTML에 `hidden`으로 들어 있어 첫 진입에서는 열리지 않고, 영상 파일(`assets/gumiho-story.mp4`)도 받지 않습니다(`data-src` · `preload="none"`).

인트로는 사용자가 **홈의 `구미호 신당으로 입장하기`** 또는 **결과 화면의 `구미호 이야기로 다시 보기`** 버튼을 직접 눌렀을 때만 열립니다. 그 클릭 제스처 안에서 동기적으로 `currentTime = 0` · `muted = false` · `play()`를 호출해 **0초부터 소리 100%로 재생**합니다(iOS Safari·모바일 Chrome은 사용자 제스처 안에서만 소리를 허용하므로, 이 경로가 iOS에서 소리까지 확실히 나는 방식입니다). 사용자가 사운드를 OFF(`gumiya_sound_v1 = off`)해 둔 경우에만 무음으로 재생합니다.

열린 인트로는 포스터 이미지(`#shrinePoster`, `assets/webp/hero-gumiho.webp`)와 문구가 HTML에 그대로 있어 자바스크립트·영상이 없어도 바로 보이고, 포스터의 줌 드리프트(`shrinePosterDrift`)·등불 흔들림(`shrineLantern`)·글로우 숨쉬기(`shrineGlow`)가 영상 재생 여부와 상관없이 항상 돌아서 저전력 모드·인앱 WebView처럼 재생이 막혀도 정지 사진처럼 보이지 않습니다. 실제 재생(`playing`)이 시작될 때만 포스터 위로 영상이 부드럽게 올라오고(`.shrine-art.is-video-ready`) 등불 오버레이는 물러납니다. 영상은 2026-12-19에 경량화했습니다 — H.264 Main · 720×1280 · 24초 · `yuv420p` · `+faststart`(moov가 mdat보다 앞) · 약 2.0MB.

영상 요소에는 `muted · loop · playsinline · webkit-playsinline · preload="none"`과 `data-src`가 HTML에 직접 박혀 있고, `hardenShrineVideo()`가 열 때 `defaultMuted · playsInline · webkit-playsinline · preload=auto`를 한 번 더 보장합니다. `play()`가 기기 정책으로 거절되면 `canplay`/`loadeddata` 데이터 도착 시점에 무음으로 다시 시도하고(`retryShrineAutoplay`), 그래도 막히면 화면 첫 터치·`🔊 소리 켜기` 버튼에서 다시 재생하며 소리를 켭니다. 영상 위에는 `九尾夜 · 구미호 신당` · 한 줄 대사 · **`내 사주 보기`** 버튼과 우상단 사운드 버튼, 좌상단 `건너뛰기` 버튼이 얹혀 있습니다. `내 사주 보기`를 누르면 영상을 멈추고 인트로를 닫으며 입력 폼(`#saju`)으로 돌아가고, 그때부터 BGM(`shrine-bgm.mp3`)이 영상 소리 자리를 이어받습니다.
열람 기록은 `localStorage`의 `gumiya_shrine_v1`에 남기며, 영상·BGM·이미지 모두 `assets/` 안의 로컬 파일입니다(외부 URL 없음).

### `/go` 링크 허브와 `?theme=` 테마 프리셋

- `go.html`은 인스타그램·유튜브 프로필 링크 1개(`https://gumiya-web.pages.dev/go`)에 연결하는 모바일 링크 허브입니다. 상단 원형 구미호 아이콘 + `구미야 · GUMIYA` + 소개 문구, `🦊 구미야 홈페이지 바로가기`(`/`), 인기 테마 큰 비주얼 배너 5종(속궁합·커플 궁합 → `/?theme=skinship`, 재회운 → `/?theme=reunion`, 2027 정미년 신년운세·삼재띠 → `/?theme=seun`, 재물운 → `/?theme=wealth`, 오늘의 기운·사주×MBTI → `/?theme=today`), `🚨 오류 · 제휴 문의하기`(`mailto:yoojin0092@gmail.com`)와 예비창업 무료 체험 안내가 들어 있습니다. 커플 궁합(`/?theme=compat`)·테마별 칼럼으로 이어지는 작은 보조 링크도 함께 둡니다.
- `_redirects`에는 인스타 프로필에 `o`가 빠진 채 저장된 `/g`도 `/go`로 연결되도록 `/g /go 301`, `/g/ /go 301` 리다이렉트 규칙이 있습니다(Cloudflare Pages 정적 리다이렉트, 2026-12-19 추가).
- `js/app.js`의 `fromQuery()`는 `?theme=<테마ID>`를 읽어(`themeFromQuery()`) 신당 인서트를 건너뛰고 **그 테마에 맞춘 진입 화면**(`enterThemeMode()` → `#themeEntry`)을 엽니다. 테마별 제목·설명·질문·버튼 문구·상대 생년월일 칸(`partnerRow`)이 바뀌고, 제출하면 그 테마 하나만 풀이합니다. `?d=…&theme=…`처럼 딥링크와 함께 오면 `theme`가 우선하며, 실제 테마 ID가 아닌 값은 조용히 무시합니다(흔한 별칭 `love→skinship`, `match→compat`, `money→wealth`, `newyear→seun`, `mbti→today`만 매핑).
- 링크 허브는 `sitemap.xml`과 30개 HTML 페이지 검사(test-security·test-assets·test-site)에 포함되며, 인라인 스크립트가 없어 CSP 해시도 늘지 않습니다(CSP 헤더 1,329자 유지).


### 배경음악(BGM) — 기본 ON, 인서트에서는 영상 소리

- 인서트 영상에 BGM과 구미호 대사가 함께 들어 있어, **인서트가 보이는 동안 `shrine-bgm.mp3`는 울리지 않습니다**(소리 겹침 방지). 인서트를 닫으면 그 자리를 BGM이 이어받습니다.
- 사운드 설정은 기본 ON(`gumiya_sound_v1`). `localStorage`에 `off`가 저장된 경우(사용자가 직접 끈 경우)에만 무음으로 시작하고 버튼도 `🔇 사운드 OFF`로 표시합니다.
- 첫 진입은 정지 게이트 없이 **무음 자동재생으로 바로 시작**하고, 화면 첫 터치·`🔊 소리 켜기` 버튼·헤더 사운드 버튼에 소리가 켜집니다. 사운드가 OFF면 첫 터치에도 무음이고, 버튼을 눌러 켜면 그 제스처 안에서 `muted=false`로 소리가 납니다.
- 인서트를 닫으면 영상을 멈추고 BGM을 재생합니다. 백그라운드로 갈 때는 둘 다 잠시 멈췄다가 돌아오면 재개하고, 음원을 못 읽는 경우에도 사용자 설정은 건드리지 않고 안내만 한 번 띄웁니다.
- 사운드 토글은 헤더(`#soundBtn`)·인서트(`#shrineSound`)·스토리 프리뷰(`#storySound`) 세 곳에 있고 모두 같은 설정을 공유합니다.

## 2. 무료 / 유료 구조

| 구분 | 내용 | 가격 |
|---|---|---|
| 무료 | 만세력 계산(여덟 글자·정밀 원국 분석표·오행 밸런스·대운이 접힌 계산 근거에), 한 줄 결론, **오늘의 기운 1~5장 전체 + 첫 번째 후속 질문**, 유료 19개 테마 **1장 도입부 맛보기 티저**(2~3문장·160자 이내) | 0원 |
| 유료 | 유료 테마 **1장 나머지 + 2~5장 전체 풀이** + **1:1 자유 질문(AI 이어묻기)** | 첫 체험 990원(1인 1회) · 단건 6,900~9,900원 · 5테마 패스 14,900원 · 전체 자유 패스 29,900원 |

- `today`(오늘의 기운) 테마는 `free: true` 로 전체(1~5장 + 첫 질문 1회 무료)가 무료입니다.
- 유료 테마는 1장도 **도입부 맛보기(2~3문장 · 160자 이내)**만 본문이 렌더되고, 나머지 문단은 `.teaser-blur` 블러 페이드 잠금으로 표시됩니다(잠긴 본문 텍스트는 HTML에 담지 않습니다). 2~5장은 **제목·근거 태그만 보이는 잠금 카드**입니다.
- 잠금 상태에서는 첫 번째 질문 칩을 포함한 모든 1:1 질문이 잠기고(유료 테마의 '첫 질문 1회 무료'도 결제 후 열림), 직접 질문 입력은 비활성화됩니다. Q&A 맛보기 답변은 로컬 엔진 2~3문장(160자 이내), `/api/interpret` teaser 모드도 같은 길이로 잘라 답합니다.
- 결제하면 `localStorage`의 `gumiya_unlocks_v1` 에 열람권이 저장되어 같은 브라우저에서 계속 열립니다.

가격표는 두 곳에 있습니다. **함께 고쳐야 합니다.**

- 화면 가격: `js/content.js` 의 `THEMES[].price`
- 서버 검증 가격: `functions/api/verify-payment.js` 와 `api/verify-payment.js` 의 `PRICES`

> **현재 배포 상태: 사업자등록 전 무료 공개 모드(`preLaunchFreeMode: true`).**
> 위 유료 구조는 코드에 그대로 남아 있지만, 지금은 결제창을 열지 않고 심층 19개 테마 전체를 무료로 제공합니다(2-d항).
> 사업자등록·통신판매업 신고 뒤 `js/launch-config.js` 의 스위치만 `false` 로 바꾸면 위 가격이 그대로 되살아납니다.

> ⚠️ **보호 수준**: 이 사이트는 정적 배포이면서 풀이 문장을 브라우저에서 생성합니다.
> 따라서 2~5장 잠금은 **화면 잠금(soft gate)** 이고, 개발자 도구로 우회할 수 있습니다.
> 결제 검증(`/api/verify-payment`)과 열람권 기록은 진짜지만, 문장 자체를 서버에서만 내려주는
> 구조가 아니면 완전한 보호는 어렵습니다. 매출이 커지면 2~5장을 서버리스에서 생성해
> 결제 검증 후에만 내려주는 방식으로 옮기는 것을 권합니다.

## 2-b. 풀이가 사람마다 달라지는 방식

`js/content.js` 는 문장 틀을 돌려쓰지 않고, 계산된 만세력 값으로 문장을 조립합니다.

| 재료 | 문장에 어떻게 들어가나 |
|---|---|
| 일주(60갑자) | 일주마다 고유한 성격·관계·일/돈 문장 (`ILJU` 표 60개) |
| 일간(10천간) | 성격 문장 + 이 사주에서 그 결을 받쳐 주는 오행 비율 |
| 신강·신약 | 판단 문장 + 무엇을 조심할지 |
| 주도 십성 | 지장간 비중까지 반영한 무게 → 습성·반복되는 함정 |
| 오행 과다·결핍 | 테마별 해석(관계·돈·일·몸·정리·큰 흐름) |
| 12운성 | 기둥별 배치 + 일지의 결 |
| 신살·귀인 | 잡힌 자리(년·월·일·시)까지 붙여 해석 |
| 원국 합충형파해 | 어떤 자리가 붙고 부딪히는지 + 그 자리에서 생기는 일 |
| 대운·세운 | 지금 구간·다음 전환 나이, 세운이 원국과 맺는 관계 |
| 시주 유무 | 시간을 모르면 “여섯 글자”로 읽었다는 안내 + 12시지별로 신강·신약이 어떻게 갈리는지 실제 재계산 |
| 테마 | 같은 사주라도 초점(연애·돈·일·몸·정리·큰 흐름·오늘)에 따라 다른 장을 씀 |

문장 선택은 사주에서 뽑은 고정 시드(`seedOf`)로 정합니다. **같은 사주는 항상 같은 문장**, 다른 사주는 다른 문장이 나옵니다.

### 사주 × MBTI (16personalities 기준 16유형 데이터)

`js/content.js` 의 `sajuMbti()` 가 일간의 음양, 주도 십성 비중, 오행 분포로 4축(E/I·S/N·T/F·J/P) 점수를 냅니다.

- 1순위 유형 + 한 글자만 다른 2순위(부캐) 유형
- 축마다 근거 수치(양 기운 %, 식상/인성 %, 재성 %, 관성 %)를 문장으로 표시
- **16개 유형별 고유 프로필**(`MBTI_PROFILE`): 16personalities.com/ko 의 한국어 유형명(전략가·논리술사·통솔자 … 연예인)과
  4개 역할군(분석가형·외교관형·관리자형·탐험가형), 2030 눈높이로 다시 쓴 성향·연애 방식·강점·갈등 트리거·소통 방식
- 궁합 문장은 유형마다 따로 씁니다. 같은 상대 유형이라도 내 사주의 T/F·E/I·용신·주도 십성에 따라 달라지고,
  서로 다른 상대 유형이면 **같은 문장이 나오지 않습니다**(테스트로 유사도 상한을 강제).
  - 찰떡 3유형: 유형 고유의 `aid`(왜 도움이 되는지) + 내 용신이 원하는 글자를 그 유형이 갖고 있는지 + 내 주도 십성의 반대편 + 유형별 `aidTip`
  - 주의 2유형: **T/F 방향을 정확히 계산**해 "나는 결론이 먼저, 상대는 마음이 먼저"(내가 T·상대 F) 또는
    "나는 마음이 먼저, 상대는 결론이 먼저"(내가 F·상대 T)로만 씁니다. T 유형에게 F 설명이 붙지 않습니다.
- 결과 화면 무료 영역에 카드로 노출(유형 설명·연애·강점·갈등 트리거·소통 방식 포함)되고,
  3장·후속 질문·자유 질문("내 MBTI는?")에도 이어집니다
- 입력란에서 본인 MBTI를 넣으면 "내가 아는 유형 vs 사주 추정 유형"을 비교합니다
- 전제: 사주는 타고난 결(본캐), MBTI는 지금 쓰는 사회생활 모드

### 선택 정보 입력 (연애 상태 · MBTI)

닉네임·혈액형·현재 직업·가장 궁금한 고민 한 줄·타로·별자리 입력은 **서비스에서 제거**했습니다. 입력 폼은 달력 기준·생년월일·태어난 시각·출생지(나라)·성별이 기본이고, `선택 정보 — MBTI · 연애 상태` 접힌 칸에서만 두 가지를 고를 수 있습니다.

| 입력 | 어디에 반영되나 |
|---|---|
| 연애 상태(솔로·연애중·기혼·돌싱) | 1장 요약 + 2장 본문(배우자 자리 수와 엮어서) |
| 내 MBTI(선택) | 해설 요약의 `sajuMbti`(사주 추정 유형과 비교), AI 프롬프트 |

### 스토리텔링 프리뷰 (식스텔링 방식)

유료 테마를 처음 열면 **인트로 오버레이 → 스크롤 독백 → 결정적 해 → 잠금** 순서로 이어집니다(세션당 1회, 결과 상단 버튼으로 다시 열기).

1. 인트로: 캐릭터가 "손님, 오셨어요"로 맞이하고 화면을 누르면 시작
2. 독백 6~7개: 타고난 결 → 기운의 무게 → 비어 있는 자리 → 지금 놓인 자리 → (입력한 현재 상황) → 물은 것 → **문이 열리는 해**
   스크롤에 따라 현재 읽는 문장만 또렷해집니다(`.story-beat.focus`)
3. 전환 연도는 **실제 계산**입니다: 다음 대운이 바뀌는 해 또는 10년 안에 세운이 일지와 합·충·형으로 엮이는 첫해
4. 마지막에 "여기서부터는 문을 닫고 전할게요" + 마스킹 티저 3줄 + `전체 풀이 열기`

### 테마별 티저 · FAQ

- `THEMES[].teaser`: 잠금 화면·프리뷰 문 앞에 보이는 3줄. 실제 연도·달·자리는 `O월`, `OOO O년`처럼 가리고 무엇을 알 수 있는지만 약속합니다.
- `THEMES[].faq` + `FAQ_GENERAL`: 결과 화면 아래 아코디언(`<details>`).

### 신규 테마

| id | 제목 | 캐릭터 | 가격 | 특징 |
|---|---|---|---|---|
| `skinship` | 속궁합 · 스킨십 케미 | 은비호 | 9,900원 | 상대 생년월일 입력, 일지·수화 기운으로 온도와 리듬 계산 |
| `tojeong` | 2027 정미년 토정비결 | 청산도사 | 8,900원 | 2027년 12달 월운(절입 기준) 표 + 달마다 결·행동 |

## 2-d. 예비창업자 안전 오픈 모드 (사업자등록 전 무료 공개)

사업자등록·통신판매업 신고 전에 유료 결제를 받으면 "무단 카드결제·유료 영업" 오해를 살 수 있어, **결제 코드를 지우지 않고 스위치로만 가리는** 구조를 두었습니다.

```js
// js/launch-config.js — 이 한 줄이 스위치입니다
preLaunchFreeMode: true   // ← 사업자등록·통신판매업·PG 계약 뒤 false 로 바꾸면 유료 판매 재개
```

| 스위치 | 화면 | 결제 |
|---|---|---|
| `true` (지금) | 홈 상단·결과 배지에 `정식 오픈 준비 중 · 현재 모든 핵심 운세·만세력 무료 제공` 안내. 테마 카드는 `무료`, 1장 나머지·2~5장·1:1 질문까지 전부 열림 | 결제창·데모 결제 버튼이 열리지 않음(`GumiyaPay.openCheckout` 이 안내만 표시). `/api/verify-payment` 호출 0 |
| `false` | 기존 가격·맛보기 티저·페이월 그대로 | 990원 첫 체험 · 6,900~9,900원 단건 · 14,900 / 29,900원 패스 · 구매 복원 코드 전부 복구 |

- 스위치는 `js/app.js`(`isUnlocked`·`paywallCard`·`renderLaunchNotice`), `js/payment.js`(`openCheckout` 가드, `GumiyaPay.isPreLaunchFree()`)가 읽습니다.
- 테스트는 모드를 명시해 돌립니다. `test-site.js`·`test-e2e-audit.js`는 기본 `preLaunchFreeMode: false`(유료 흐름 검증)로 페이지를 열고, 무료 모드 전용 검증 블록을 따로 둡니다.
- 유료 판매를 켤 때 함께 볼 것: `terms.html` 제2조의2(준비 기간 무료 제공)·제5조, `privacy.html` 8항(결제 위탁), README 8항.

## 2-c. 음력 · 윤달 · 출생지 입력

- 달력 기준: 양력 / 음력 / 음력·윤달. 음력은 `js/lunar.js`(한국천문연구원 음양력 계열 표, MIT 라이선스)로 변환하고 **변환된 양력 날짜를 화면에 함께 표시**합니다.
- 윤달이 없는 해에 윤달을 넣으면 “2023년의 윤달은 윤2월입니다”처럼 그 해의 윤달을 알려 줍니다. 음력은 1900~2050년을 지원합니다.
- 출생지: **나라 선택**(기본값 `대한민국`) — 대한민국·미국·일본·중국·캐나다·호주·영국·뉴질랜드·베트남·필리핀·태국·기타 국가. `js/manseryeok.js`의 `M.countries`에 나라별 수도·대표 도시 경도와 표준자오선을 두고, 차이를 분으로 환산(`round((경도 − 표준자오선) × 4)`)해 진태양시 보정에 씁니다(대한민국은 서울 기준 −32분으로 기존과 동일).
  기타 국가는 보정 0분, 외국 출생지에는 한국 서머타임 규칙을 적용하지 않습니다. 옛 출생지 저장값(국내 시·군 key)은 복원할 때 대한민국으로 이어 받습니다.
- 자시 처리(3관법): 밤 11시~자정 子時의 일주를 어느 날로 보느냐입니다. **정자시설(기본, 밤 11시부터 일주·시주 다음 날)** · **야자시설(일주는 그날, 시주만 다음 날 일간)** · **자정 기준(자정에 일주가 바뀜)** 중에서 고급 설정에서 고릅니다.
  옛 저장값 `josi`는 `jasi`(정자시설), `yaja`는 `midnight`(자정 기준)로 자동 변환됩니다.
- 표준시·서머타임: 1908년 이전 지방평균시(+8:27:52), 1912~1954·1961~ +9:00, 1954-03-21~1961-08-09 +8:30, 서머타임 1948~1960·1987~1988년(1987·1988년은 02:00 시작·03:00 종료)을 시각까지 반영합니다.

## 3. 로컬에서 확인

```bash
cd yeowoobyeol-web                # 작업 폴더 (배포 패키지는 gumiya-web.zip)
python3 -m http.server 8000     # → http://localhost:8000
```

정적 서버만으로도 계산·맛보기 티저·데모 결제·잠금 해제까지 모두 동작합니다.
`/api/interpret` 이 없으면 AI 없이 계산 엔진 답변으로 **조용히** 대체됩니다(오류 배너 없음).

## 4. 테스트

```bash
node tools/test-manseryeok.js   # 엔진 (의존성 없음)
node tools/test-kasi-cross.js   # KASI 공표값 교차 검수 (의존성 없음, 네트워크 없음)
node tools/test-site.js         # 사이트 통합 (jsdom)
node tools/test-e2e-audit.js    # 클릭 전 과정 + XSS/PII + BGM 상태 (jsdom)
node tools/test-api.js          # 서버리스 함수 (fetch 스텁, 네트워크 없음)
node tools/test-assets.js       # 이미지 경로·중복·크기 + MP3 무결성
node tools/test-security.js     # _headers·시크릿·방침 일치 정적 감사
node tools/simulate-quality.js  # 120명 전 테마 시뮬레이션
```

`test-site.js` 가 확인하는 것: 첫 화면은 곧바로 사주 보기(인트로 `hidden`·영상 미로드·BGM 재생), 홈 `구미호 신당으로 입장하기`·결과 `구미호 이야기로 다시 보기` 클릭 시 인트로 0초·소리 100% 재생·`내 사주 보기`로 입력 폼 복귀·딥링크 예외·재생 차단 시 포스터 유지·`canplay`/첫 터치 재시도·포스터·등불 애니메이션·영상 경량화(faststart), 제거된 입력(닉네임·혈액형·직업·고민·타로·별자리) 없음, 나라 선택 출생지, 선택한 테마 하나만 집중한 결과(`#resultCore` 접힌 계산 근거), 테마별 맞춤 진입(`#themeEntry`),
20개 테마 이미지가 **모두 고유**하고 실제 파일이 있는지, 무료 맛보기 티저 노출(160자 이내·나머지 1장 본문 HTML 미포함·`.teaser-blur` 페이드) → 1장 나머지·2~5장 잠금 → 페이월 문구·가격 → 데모 결제 → 5장 전체 열림 → 새로고침 후에도 열람권 유지, 잠금 상태 Q&A 전면 잠금(첫 질문 포함), 오늘 궁합 점수, 오행 밸런스, 요약 카드, 근거 태그, 직접 질문,
음력·윤달 입력과 양력 변환 안내, 출생지 변경 즉시 재계산, 성별·시간 모름 전환 즉시 재계산, 사주 MBTI 카드,
**GA4 이용 통계(측정 ID 없을 때 무요청·있을 때 gtag 로드·딥링크 생년월일 제거·퍼널 7종 파라미터·PII 차단)**, **쿠키 동의 배너(미동의 시 gtag 0건·배너 노출 → 동의 클릭 시 로드·거부 시 미로드)**, **사업자등록 전 무료 공개 모드(결제창 미노출·19개 테마 전체 무료 열람·`preLaunchFreeMode: false` 시 결제 복구)**,
**스토리 프리뷰(인트로·독백 6개 이상·결정적 해·문 닫는 대사·닫기)**, **현재 상황 입력 즉시 반영(이름·연애·직업·고민)**,
**티저 3줄·FAQ 아코디언**, **신규 테마(속궁합·토정비결)와 12달 월운 표**, AI 요약에 달력·출생지·MBTI 팩트가 담기는지.

`simulate-quality.js` 는 가상 사용자 120명(1940~2015년, 양력·음력·윤달, 시간 모름, 남/여, 서울·부산·제주·보정 없음)으로
**20개 테마 전부** 2,400건 + 미리보기 2,400건 + 후속 질문 6,480건 + 자유 질문 2,400건을 생성하고
① 중복·유사도(테마별 20개) ② 문자열 오류(undefined·NaN·null·[object Object]·문장부호) ③ 조사 오류(은/는·이/가·을/를·으로/로·과/와·이라/라, 영문 약자 포함)
④ 설명 없는 명리 용어 ⑤ 입력 변화 반영(음력 왕복·출생지 시주 경계·성별 대운·MBTI 16종 전환) ⑥ **16×16 MBTI 궁합 전수 검사**(찰떡/주의 세트 중복, T/F·E/I·S/N·J/P 축 모순)
⑦ **연애 상태 반영**(넣으면 반영, 비우면 누출 0 · 닉네임·직업·고민은 받지 않음) ⑧ **리포트 계산 전부**(크로스·연간·월간 12달·행운일·추천 12종·궁합 7종 — 별자리·혈액형·타로는 제거)을 검사합니다.

```bash
node tools/simulate-quality.js            # 판정까지 (실패 시 exit 1)
node tools/simulate-quality.js --sample   # 대표 4명 실제 출력까지
```

## 5. 결제 설정 (PortOne V2 권장)

`js/payment.js` 맨 위의 설정을 채우면 **데모 모드에서 실결제 모드로 자동 전환**됩니다.

> ⚠️ 지금은 사업자등록 전 **무료 공개 모드**(`js/launch-config.js` 의 `preLaunchFreeMode: true`)라 결제 키를 채워도 결제창이 열리지 않습니다.
> 실결제를 시작할 때는 키 설정과 함께 이 스위치를 `false` 로 바꿔야 합니다(2-d항).

```js
var CONFIG = {
  PORTONE_STORE_ID: '',      // 예: 'store-1a2b3c4d-....'
  PORTONE_CHANNEL_KEY: '',   // 예: 'channel-key-....' (카드·간편결제 채널)
  TOSS_CLIENT_KEY: '',       // 토스페이먼츠 직접 연동용 (선택)
  VERIFY_ENDPOINT: '/api/verify-payment',
  TERMS_URL: 'terms.html',
  DEMO: null                 // null=자동, true=강제 데모
};
```

1. **포트원 가입 → 스토어 생성 → 채널(카드/간편결제) 연결**
2. `PORTONE_STORE_ID`, `PORTONE_CHANNEL_KEY` 를 `payment.js` 에 넣거나, 배포 HTML에서
   `window.GUMIYA_PAY_CONFIG = { PORTONE_STORE_ID: '...', PORTONE_CHANNEL_KEY: '...' }`
   를 `js/payment.js` 앞에 선언해 덮어씁니다.
3. **서버 시크릿**: PortOne 콘솔 → 결제 연동 → API Secret 을 발급해
   Cloudflare Pages → Settings → Environment variables → `PORTONE_API_SECRET` (Secret) 로 저장.
   Vercel 은 Project → Settings → Environment Variables 에 같은 이름으로 저장.
4. **정산 계좌**: PortOne 콘솔 → 정산 → 계좌 등록(사업자 또는 개인). 카드사 정산 주기(D+2~D+5)에 맞춰 입금됩니다.
5. **웹훅(권장)**: PortOne 콘솔에서 `Transaction.Paid` 웹훅을 받으려면 별도 엔드포인트가 필요합니다.
   현재 구현은 결제 직후 `결제 조회 → 금액 대조` 방식이라 웹훅 없이도 열람권이 발급됩니다.

결제 흐름: `전체 열기` / `패스로 한번에 열기` → 체크아웃 모달(입력 정보 확인 배지·정보 수정, 리포트 구성 5개 장 상세 풀이 + AI 1:1 심층 질문 안내, 첫 체험 990원 · 단건 정가 · 5테마 패스 14,900원 · 전체 자유 패스 29,900원 비교, 선택 이메일/연락처, 환불 규정 `terms.html#refund`·수단 선택) → PortOne 결제창 →
`POST /api/verify-payment { paymentId, productId, themeId?, themes?, buyerContact? }` → 서버가 PortOne 결제 조회로 `status=PAID` 와
**상품 가격과 정확히 일치하는 금액**을 확인 → `ok:true` 일 때만 열람권 저장 + **구매 복원 코드(`GMY-…`)·주문번호** 발급.

### 구매 복원 · 990원 중복 차단 (2026-12 보강)

- 결제 완료(데모·실결제 공통) 시 결과 화면 상단에 **구매 복원 코드(`GMY-…`)**와 주문번호가 표시되고 복사할 수 있습니다. `gumiya_unlocks_v1`·`gumiya_purchases_v1`에 함께 저장됩니다.
- 헤더 `구매 복원` · 페이월 · 결제 모달 하단의 **이미 결제하셨나요? 구매 복원하기** → 복원 모달에서 **복원 코드 입력** 또는 **이메일/연락처 + 주문번호 조회**로 잠금 해제를 즉시 되살립니다.
- 실결제 복원 코드는 서버가 `RESTORE_SECRET`(없으면 폴백 시크릿) 으로 HMAC-SHA256 서명합니다. 데모(키 없음)는 같은 `GMY-…` 형식의 체크섬 코드를 쓰며, 서버에 `RESTORE_SECRET` 이 설정된 실서비스에서는 체크섬 데모 코드를 거절합니다.
- `buyerContact`(이메일/휴대전화)는 **SHA-256 해시만** 저장하며, 같은 연락처의 `first_990` 재사용을 `409 already_used_first_990` 으로 차단합니다.
- **Cloudflare KV 바인딩**: `env.GUMIYA_KV` 가 있으면 `used:<paymentId>` · `purchase:<orderNo>` · `lookup:<contactHash>:<orderNo>` · `first990:<contactHash>` 를 영속 저장합니다. 없으면 같은 규칙을 인메모리(globalThis 공유 저장소)로 처리합니다.
- 환경변수(선택): `RESTORE_SECRET`(복원 코드 서명 비밀, 실서비스 권장), `GUMIYA_KV`(KV 바인딩), `PORTONE_API_SECRET`, `ALLOWED_ORIGINS`.

- `productId`: 유료 테마 ID(단건 정가 6,900~9,900원) · `first_990`(첫 체험 990원 · `themeId` 필수) · `pass_5`(14,900원) · `pass_all`(29,900원)
- 첫 체험 990원은 `gumiya_unlocks_v1` 구매 이력이 0건일 때 클라이언트가 판정합니다. 한 번이라도 결제하면 그 뒤로는 단건 정가로 표시·결제됩니다.
- 5테마 패스는 모달에서 유료 테마 5개를 선택(기본값: 현재 테마 + 인기 5종 재회·궁합·속궁합·재물·토정비결)해 잠금 해제하고, 전체 자유 패스는 `pass_all` 열람권으로 유료 19개 전체와 AI 자유 질문을 엽니다.

- **Toss 직접 연동**: `TOSS_CLIENT_KEY` 만 넣으면 결제 버튼이 안내 문구와 함께 막힙니다.
  토스페이먼츠는 서버에서 주문 생성(`/api/toss-order`) 후 결제창을 여는 구조라 별도 구현이 필요합니다.
  간편결제(카카오페이·토스페이)만 쓰려면 PortOne 채널로 붙이는 쪽이 간단합니다.
- **데모 모드**(키 없음): 버튼이 `테스트 결제 · 미리 열어보기` 로 표시되고, 실제 결제 없이 2~5장이 열립니다.
  오너·테스터가 유료 화면을 그대로 확인할 수 있습니다.

> ⚠️ 실결제를 열기 전에 **사업자등록·통신판매업 신고·PG 심사**가 필요합니다.
> 전자상거래법상 디지털 콘텐츠는 청약철회 제한 고지·동의가 필수이며, `terms.html` 제5조에 반영해 두었습니다.

## 5-b. 방문자·전환 측정 (GA4)

방문자 수와 어떤 테마·단계에서 결제로 이어지는지 보려면 Google Analytics 4 측정 ID만 넣으면 됩니다.

**1) 측정 ID 입력 (한 곳만)**

구미야 GA4 측정 ID **`G-QRGS64DT8Y`** 가 `js/analytics.js` 에 들어 있어 따로 설정하지 않아도 켜집니다.

```js
// js/analytics.js 맨 위
window.GUMIYA_ANALYTICS_CONFIG = window.GUMIYA_ANALYTICS_CONFIG || {
  measurementId: 'G-QRGS64DT8Y',   // ← 유진님이 발급한 GA4 데이터 스트림 측정 ID
  respectDoNotTrack: true,
  debug: false
};
```

다른 ID로 바꾸거나 잠시 끌 때(같은 효과, 위 값이 비어 있을 때만 쓰입니다):
- 이 파일 값을 `measurementId: 'G-XXXXXXXXXX'` 로 바꾸기
- 페이지에 `<meta name="gumiya-analytics-id" content="G-XXXXXXXXXX">` 추가
- 브라우저 콘솔에서 `localStorage.setItem('gumiya_analytics_id', 'G-XXXXXXXXXX')` 후 새로고침 — 배포 전 로컬 확인용

**2) 동작 방식**

- **쿠키·이용 통계 사전 동의**: 첫 방문에 화면 하단에 작은 동의 배너(`.cookie-consent`)가 뜨고, **“동의”를 누른 뒤에만** `gtag.js` 를 불러옵니다. 선택은 `localStorage.gumiya_cookie_consent = 'granted' | 'denied'` 에 저장됩니다.
  - 거부(`denied`)하면 GA4 스크립트·쿠키 없이 동작하고, 배너도 다시 뜨지 않습니다. 사주 계산·풀이 열람은 그대로 됩니다.
  - 푸터의 **쿠키 설정** 버튼(`[data-cookie-settings]`)을 누르면 언제든 배너를 다시 열어 선택을 바꿀 수 있습니다.
  - 동의 전에 쌓인 이벤트는 로컬 큐에만 남기고 **나중에 몰아서 보내지 않습니다**(동의 전 데이터 전송 금지).
- 측정 ID가 비어 있거나 `G-` 형식이 아니면 **네트워크 요청을 전혀 보내지 않습니다**(로컬·미니앱·테스트 안전, 콘솔 오류 0).
- 켜지면 `https://www.googletagmanager.com/gtag/js?id=…` 를 동적으로 불러오고 `gtag('config', id, { anonymize_ip: true })` 로 초기화합니다.
- 30개 HTML 페이지(`index.html`·`go.html`·`columns.html`·`columns/*.html` 25편·`terms.html`·`privacy.html`) 전부에 `js/analytics.js`(칼럼은 `../js/analytics.js`)가 들어 있습니다.
- 브라우저의 Do Not Track · Global Privacy Control 신호가 있으면 동의와 무관하게 수집하지 않습니다(`respectDoNotTrack: false` 로 끌 수 있음).

**3) 수집하는 퍼널 이벤트**

| 이벤트 | 시점 | 파라미터 |
| --- | --- | --- |
| `saju_calculate` | 사주 계산 실행 | `calendar_type`, `gender`, `has_time`, `has_mbti` |
| `theme_open` | 테마 결과·맛보기 진입 | `theme_id`, `is_free` |
| `paywall_view` | 잠금 페이월(결제 안내) 노출 | `theme_id`, `price` |
| `pay_click` | 결제·체험 버튼 클릭 | `product_id`, `theme_id`, `price`, `plan` |
| `purchase_complete` | 결제 완료 | `product_id`, `theme_id`, `value`, `currency: 'KRW'`, `plan` |
| `share_action` | 결과 카드 이미지 저장 / 링크 복사 / 결과 하단 4종 공유 박스 | `method: 'image' \| 'copy' \| 'result' \| 'site'`, `theme_id` |
| `restore_action` | 구매 복원 시도·성공 | `method: 'code' \| 'lookup'`, `ok` |
| `theme_preset` | `/go` 링크의 `?theme=` 테마로 진입 | `theme_id`, `is_free` |

방문 페이지 수는 GA4가 자동으로 보내는 `page_view` 로 집계됩니다.

**3-1) 결과 하단 4종 공유 박스 (바이럴)**

결과 화면 맨 아래(`#resultRoot` 하단, 보관·링크 버튼 바로 위)에 `친구에게도 구미야 사주 알려주기!` 공유 박스(`#shareBox`)가 있습니다.

| 버튼 | 동작 | `share_action.method` |
| --- | --- | --- |
| 복사 (`#sbCopyBtn`) | 일간·오행·올해 운 한 줄 요약 + `https://gumiya-web.pages.dev` 를 클립보드로 (`navigator.clipboard` → `execCommand` 폴백 → 토스트) | `copy` |
| 저장 (`#sbSaveBtn`) | 기존 1080×1350 결과 카드 PNG 저장(`saveResultImage`) | `image` |
| 결과 공유 (`#sbResultBtn`) | `navigator.share` 로 내 사주 요약 + 주소 공유, 미지원·실패 시 복사 + 안내 토스트 | `result` |
| 사이트 공유 (`#sbSiteBtn`) | 구미야 소개 문구 + 주소 공유(같은 폴백) | `site` |

- 공유·복사 문구에는 **이름·생년월일·태어난 시각·출생지·성별을 넣지 않습니다**(`shareSummaryText()`). 사주 명식의 키워드(일주·일간·오행·용신·올해 운)와 `https://gumiya-web.pages.dev` 만 쓰고, 딥링크 `?d=` 파라미터도 붙이지 않습니다. `tools/test-security.js`·`tools/test-site.js` 가 이 규칙을 검사합니다.
- 375px 폭에서는 2×2, 430px 이상에서는 4열 그리드입니다. 보조 버튼 `다른 사주 보기`(입력 폼으로 이동) · `처음으로`(신당 인서트)는 기존 플로우를 그대로 씁니다.

**4) 개인정보**

- 이름·생년월일·출생 시각·출생지·연락처·이메일·질문 내용은 **GA4로 전송하지 않습니다.** 파라미터는 허용 목록(`js/analytics.js` 의 `PARAMS`)에 있는 이름만 통과하고, 값에 이메일·전화번호·날짜 형태가 있으면 버립니다.
- 딥링크(`?d=1993-10-22&t=08:00&g=여`)의 생년월일 파라미터는 `page_location` 에서 제거하고 `utm_*`·`gclid` 등 유입 파라미터만 남깁니다.
- 개발자 확인: 콘솔에서 `GumiyaAnalytics.getQueue()`(쌓인 이벤트) / `.getState()`(켜짐 여부·사유).
- `_headers` CSP에는 `googletagmanager.com`(script·connect)과 `google-analytics.com`(connect·img)만 허용으로 추가해 두었습니다. 호스팅이 Vercel이면 `vercel.json` 또는 대시보드 헤더에도 같은 CSP를 넣어야 합니다.
- 개발자 확인: `GumiyaAnalytics.getState().consent`(현재 동의 상태) · `.setConsent('granted')` / `.setConsent('denied')` 로 배너 없이 상태 전환.

## 6. AI 해설 설정 (Gemini, 선택)

`/api/interpret` 는 `GEMINI_API_KEY` 가 있을 때만 동작합니다.

| 호스팅 | 설정 위치 | 라우팅 |
|---|---|---|
| Cloudflare Pages | Settings → Environment variables → `GEMINI_API_KEY` (Secret) | `functions/api/interpret.js` → `/api/interpret` |
| Vercel | Project → Settings → Environment Variables | `api/interpret.js` → `/api/interpret` |

- 모델: 기본 `gemini-3.5-flash-lite` (`GEMINI_MODEL` 로 변경 가능). 이 모델은 생각 수준 기본값이 `MINIMAL` 이라 지연이 최소화되고, `thinkingBudget: 0` 은 400 오류로 거절되므로 보내지 않습니다.
- `mode`: `reading`(결제 후 심층 해설) · `answer`(1:1 질문 답변) · `teaser`(유료 테마 미결제 Q&A 맛보기 — 서버에서 160자·3문장 이내로 절단)
- 무료 등급은 분당 요청 수 제한이 있습니다. 초과하면 429 → 클라이언트는 계산 엔진 답변으로 자동 대체.
- 키가 없으면 `503 no_key` → 역시 조용히 대체. **오류 배너는 뜨지 않습니다.**
- 서버는 사주를 다시 계산하지 않고, 클라이언트가 보낸 계산 요약만 근거로 씁니다(프롬프트에 명시).

**AI 기본법(인공지능 발전과 신뢰 기반 조성 등에 관한 기본법) 제31조 대응 — 2026-01-22 시행**

- 제31조 제1항(사전 고지): AI 답변이 나오는 1:1 Q&A 영역에 `🤖 AI 안내 — 이 질문의 답변은 생성형 AI(Google Gemini)가 생성합니다` 문구를 버튼 바로 위에 상시 표시합니다(`js/app.js`의 `qaBlock`).
- 제31조 제2항(결과물 표시): AI가 만든 답변에는 `AI` 배지(`.ai-tag`)를 붙이고, 엔진이 계산한 수치·문장과 구분합니다.
- 같은 내용을 `terms.html` 제12조와 푸터(`index.html`·`columns.html`·`terms.html`)에 적었습니다.
- 과태료 조항은 제43조(3천만 원 이하)이며, 과기정통부는 최소 1년 계도기간을 두고 있습니다.

## 7. 만세력 엔진 요약

| 항목 | 규칙 |
|---|---|
| 달력 | 양력 / 음력 / 음력·윤달 입력. 음력은 한국천문연구원 음양력 계열 표(1000~2050)로 양력 변환 후 계산 |
| 출생지 | 나라 선택(대한민국 기본 · 서울 −32분, 미국 −8분, 일본 +19분 등 수도·대표 도시 경도). 진태양시 기준으로 일주·시주 경계를 판정 |
| 년주 | 입춘(황경 315°) 절입 **시각** 기준. 입춘 전 출생은 전년도 간지 |
| 월주 | 12절 절입 시각 기준(입춘→인월 … 소한→축월). 월두법으로 월간 결정 |
| 일주 | 율리우스일 기반 `(JDN + 49) mod 60` |
| 시주 | 시두법. 자시 23:00~00:59 … 해시 21:00~22:59 |
| 자시 처리 | 3관법 — 정자시설(23시부터 다음 날, 기본) / 야자시설(일주 그날·시주만 다음 날) / 자정 기준 |
| 표준시 | 한국 표준시 이력(1908-04-01 이전 +8:27:52, 1912~1954·1961~ +9:00, 1954-03-21~1961-08-09 +8:30)과 서머타임 12개 기간. 1987·1988년은 02:00 시작·03:00 종료까지 시각 반영 |
| 절기 계산 | VSOP87D 태양 겉보기 황경 + IAU1980 장동 + ΔT, 뉴턴 반복 (KASI 공표값과 1분 이내) |
| 12운성 | 일간 기준 장생~양 |
| 신살·귀인 | 천을귀인 · 양인 · 백호 · 괴강 · 도화 · 역마 · 화개 |
| 원국 관계 | 천간합·천간충·육합·삼합·반합·지지충·지지형(자형 포함)·지지파·지지해 |

### 오늘의 궁합 점수 (0~100)

`js/content.js` 의 `todayFortune()` 이 계산합니다.

1. 기준 50점
2. 오늘 천간·지지 오행 ↔ 용신(+15/+11) · 희신(+8/+6) · 기신(−12/−9)
3. 오늘 십성 ↔ 신강·신약 (신강: 식상·재성·관성 가점, 신약: 인성·비겁 가점)
4. 오늘 일진과 **일지**의 육합(+6)·충(−8)·천간합(+3)·천간충(−4)
5. 오늘 천을귀인(+8), 양인·백호(+2)
6. 12~98 사이로 자름 → 85+ 최상 / 70+ 좋음 / 55+ 무난 / 40+ 주의 / 그 미만 쉬어감

행운 색·방향은 용신의 `YONG_USAGE`, 숫자는 오행별 전통 숫자(목 3·8, 화 2·7, 토 5·0, 금 4·9, 수 1·6)입니다.

### 사주 궁합 점수 (18~96) — 결과 상단 카드

`js/content.js` 의 `compatReading(a, b, 관계, 내 MBTI, 상대 MBTI)` 이 계산하고, `js/app.js` 의 `compatScoreCard()` 가 결과 상단(`#compatScore`)에 그립니다.

- 표시 조건: `theme.partner` 테마(`compat`·`reunion`·`skinship`·`crush`)에서 상대 생년월일을 넣어 `state.partner` 가 있을 때만. 비어 있으면 아무것도 그리지 않습니다.
- 관계 자리: 기본 `love`(연인·썸). 연애 상태를 `기혼`으로 고른 `compat`·`skinship` 은 `spouse`(배우자)로 계산합니다. 상대 MBTI 입력칸은 아직 없어 비워 두고 사주만으로 계산합니다.
- 계산: 기준 50점 + 일간 오행 관계(+8~−4) + 용신 보완(최대 +12) + 일지 합·충·형·파·해(+6~−9) + 관계에 맞는 십성(+5/−1) + (상대 MBTI를 알 때만) MBTI 가점. 18~96 사이로 자르고 85+ `아주 잘 맞는 자리` / 72+ `잘 맞는 자리` / 58+ `맞춰가면 편한 자리` / 44+ `노력이 필요한 자리` / 그 아래 `서로 다른 결을 인정해야 하는 자리` 등급을 붙입니다.
- 카드 구성: 큰 숫자 + `점` · `연인·썸 · 궁합 점수`(또는 `배우자 · 궁합 점수`) · 등급 · `sajuLine` 첫 문장 한 줄 요약 · 점수만큼 채워지는 하단 게이지.

## 7-b. 오픈소스 · 데이터 출처 (MIT 고지)

`terms.html` 의 「오픈소스 라이선스 고지」(`terms.html#oss`)에 저작권자와 MIT 허가 문구 전문을 실었습니다.

| 대상 | 쓰는 곳 | 라이선스 |
|---|---|---|
| [usingsky/KoreanLunarCalendar](https://github.com/usingsky/KoreanLunarCalendar) | `js/lunar.js` 음력 월별 일수·윤달 배치 표 | MIT · Copyright (c) 2016 usingsky |
| [yhj1024/manseryeok](https://github.com/yhj1024/manseryeok) | 자시 3관법 구분·한국 표준시 이력 검토(코드 복사 없음) | MIT · Copyright (c) 2025 Yoohyojun |
| [KASI 천문우주지식정보](https://astro.kasi.re.kr) | 24절기·음양력 검수 기준값(`tools/kasi-fixtures.js`, 개발 전용) | 공공데이터 이용허락범위 제한 없음 |

- 절기·일주·십성·대운·신살 엔진(`js/manseryeok.js`), 문장·캐릭터·그림은 구미야 자체 구현·제작입니다.
- 경도 표는 공개된 행정구역 표준 좌표를 바탕으로 자체 정리했고, 특정 저장소의 표를 복사하지 않았습니다.
- `hjsh200219/fortuneteller` 는 LICENSE 파일이 없어(README에만 MIT 표기) 코드·데이터를 쓰지 않았습니다. 같은 이유로 이 사이트의 고지 대상에서도 뺐습니다.

## 8. 배포 전에 반드시 바꿀 것

1. **도메인** — 모든 파일이 현재 배포 호스트인 `https://gumiya-web.pages.dev` 기준입니다(2026-12-18 통일).
   canonical·`og:url`·JSON-LD URL·`sitemap.xml`·`robots.txt` 가 모두 같은 호스트를 가리켜야 검색엔진이 색인합니다.
   `gumiya.kr` 을 구매해 연결하면 아래처럼 한 번에 치환하고, `js/app.js` 의 `SITE`·`SHARE_URL`, 결과 카드 워터마크도 함께 바꾸세요.
   ```bash
   grep -rl "gumiya-web.pages.dev" . | xargs sed -i 's|https://gumiya-web.pages.dev|https://gumiya.kr|g'
   ```
2. **AdSense** — `ca-pub-XXXXXXXXXXXXXXXX` 교체, 주석 해제, `ads.txt` 추가.
2-b. **GA4 측정 ID** — `js/analytics.js` 의 `measurementId` 에 `G-QRGS64DT8Y` 가 들어 있습니다(바꿀 때는 `G-XXXXXXXXXX` 형식). 쿠키 동의 배너는 첫 방문에 자동으로 뜨고, 동의 전에는 통계 스크립트를 불러오지 않습니다(5-b항).
3. **사업자 정보·연락처** — 문의 메일은 `yoojin0092@gmail.com` 으로 넣어 두었습니다(`index.html` 푸터·`privacy.html` 10항·`terms.html` 11항). 사업자등록 후 상호·대표·사업자등록번호·통신판매업 신고번호를 같은 자리에 추가하세요.
4. **결제 키** — 5항 참고. 공개 저장소에 시크릿을 커밋하지 마세요(스토어 ID·채널 키는 공개 값, API Secret 은 서버 환경변수만).
5. **검색 등록** — Google Search Console / 네이버 서치어드바이저에 `sitemap.xml` 제출.

## 9. 데이터 처리

- 생년월일·시각 **원본**은 서버로 전송되지 않고 브라우저에서만 계산됩니다.
- AI 해설 요청 시 **계산된 여덟 글자 요약 + 질문·연애 상태·직업·고민 한 줄·최근 Q&A 요약**만 전송되며, 서버는 저장하지 않습니다.
  프롬프트에는 **출생지·달력 종류·나이·정확한 생년월일·시각을 보내지 않습니다**(닉네임·직업·고민·별자리·혈액형·타로는 입력받지 않습니다). 질문·최근 대화에 이메일·전화번호·주민등록번호·카드번호·URL이 있으면 브라우저와 서버에서 한 번 더 마스킹합니다.
  AI 요청은 `referrerPolicy: no-referrer`, `credentials: omit`으로 보내 딥링크의 생년월일이 Referer로 새지 않게 합니다.
- 브라우저 저장소(localStorage)에만 저장되는 항목:
  - `gumiya_context_v1` — 계산 요약 + 최근 풀이·질문 + 현재 상황(이름 포함) + 선택값
  - `gumiya_saved` — 보관함(최대 20개)
  - `gumiya_unlocks_v1` — 유료 열람권(테마 ID·결제번호·주문번호·복원 코드·금액·수단·시각)
  - `gumiya_purchases_v1` — 최근 구매 영수증(상품 ID·주문번호·복원 코드·금액·시각, 최대 20건. 이메일·연락처 원문은 저장하지 않음)
  - `gumiya_sound_v1` — 사운드 설정
  - `gumiya_shrine_v1` — 신당 오프닝 열람 시각
  - `gumiya_cookie_consent` — 이용 통계(GA4) 쿠키 동의 여부(`granted`/`denied`)
- 딥링크(`?d=…&t=…&g=…&id=…`)로 공유하면 주소에 생년월일이 담기므로 공유 범위는 사용자가 결정합니다. 외부 요청에는 `Referrer-Policy: no-referrer`를 적용합니다.
- **익명 이용 통계(GA4)**: 쿠키 동의 배너에서 **동의한 경우에만** `googletagmanager.com`에서 gtag.js를 불러와 방문 페이지·퍼널 이벤트만 보냅니다. 이벤트 파라미터는 허용 목록(테마 ID·상품 ID·금액·성별·달력 종류·입력 유무·공유 방식·복원 방법)에 있는 값만 전송하고, 이름·생년월일·출생지·연락처·질문 내용은 보내지 않습니다. 딥링크의 `d`·`t`·`g` 파라미터는 `page_location`에서 제거하고 `utm_*`만 남깁니다. 브라우저 저장소에는 `gumiya_cookie_consent`(동의 여부)·`gumiya_analytics_id`(로컬 확인용, 선택)만 해당되며 GA4 쿠키(`_ga`, `_ga_*`)는 Google이 설정합니다.

## 10. 보안 점검 결과와 남는 한계

- **XSS**: `app.js`의 `innerHTML` 출력은 모두 `esc()`(작은따옴표 포함)로 이스케이프하고 `paragraphs()`도 텍스트만 `<p>`로 감쌉니다. `payment.js`의 상품 포함 목록·약관 URL도 검증/이스케이프합니다. `test-e2e-audit.js`가 입력·localStorage·URL 파라미터 XSS를 검사합니다.
- **보안 헤더**: Cloudflare Pages용 `_headers`에 CSP, X-Frame-Options(DENY), X-Content-Type-Options(nosniff), Referrer-Policy(no-referrer), HSTS, Permissions-Policy, COOP를 설정했습니다. **실행되는** 인라인 스크립트(칼럼 필터)만 `_headers` CSP에 SHA-256 해시로 허용하고, JSON-LD는 데이터 블록이라 실행되지 않으므로 해시 목록에서 제외했습니다. 헤더 값이 길어지면(약 2.7KB) 호스팅이 `Content-Security-Policy`를 통째로 내보내지 않으므로, 인라인 스크립트를 추가하면 `node tools/csp-hash.js --write`로 해시를 다시 만들고 배포 후 응답 헤더에 CSP가 실제로 실렸는지 확인하세요. AdSense 승인 후 인라인 스크립트를 활성화할 때는 CSP에 해당 도메인과 해시/nonce를 추가하세요.
- **AI API(`/api/interpret`)**: POST만 허용(GET 405), 같은 출처만 허용(교차 출처 403, `ALLOWED_ORIGINS` 환경변수로 예외 지정), 본문 24KB 제한, 질문 300자·상황·히스토리 길이 제한, IP별 분당 20회 레이트 리밋, PII 마스킹을 Vercel/Cloudflare 두 구현에 동일하게 적용했습니다.
- **결제 검증(`/api/verify-payment`)**: POST만 허용, 같은 출처만 허용, 결제 상태 PAID·**상품 가격과 정확히 일치하는 금액**·KRW·`customData.themeId` 일치를 확인하고, 같은 paymentId의 재사용을 메모리에서 막습니다. 응답에는 원본 오류·스택을 노출하지 않습니다.
- **정적 사이트의 구조적 한계(실서비스 전 보강 필요)**:
  1. 유료 2~5장 본문과 결제 로직이 클라이언트에 있으므로 localStorage의 `gumiya_unlocks_v1`은 개발자도구로 조작할 수 있습니다. 진짜 보호는 **유료 본문을 서버에서만 내려주고, 서버가 서명한 열람권을 발급**해야 가능합니다. 첫 체험 990원의 '1인 1회'는 이제 `buyerContact` 해시 기준으로 서버(KV/메모리)에서 차단하지만, 연락처를 입력하지 않으면 기존처럼 클라이언트 구매 이력에 의존합니다.
  2. paymentId 재사용·구매 내역·990원 사용 이력은 `env.GUMIYA_KV` 를 바인딩하면 영속 저장됩니다. 바인딩하지 않으면 서버리스 인스턴스 메모리(globalThis 공유)로만 유지되므로 실서비스에서는 **Cloudflare KV/D1 바인딩과 `RESTORE_SECRET` 설정**을 권장합니다.
  3. 레이트 리밋도 인스턴스 단위입니다. Cloudflare Rate Limiting / Vercel WAF 규칙을 함께 켜고, Gemini API 키를 서버 환경변수에만 두세요(이미 `GEMINI_API_KEY`, `PORTONE_API_SECRET` 모두 서버 전용).

## 11. 브라우저 지원

최신 Chrome·Safari·Edge·Firefox, iOS 15+, Android 8+. 외부 의존성 0(폰트는 시스템 스택).
결제 모드에서만 PortOne SDK(`cdn.portone.io`)를, GA4 측정 ID를 넣었을 때만 `googletagmanager.com/gtag/js` 를 동적으로 불러옵니다.
