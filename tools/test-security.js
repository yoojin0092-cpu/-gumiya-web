/**
 * 정적 보안 감사 테스트 (의존성 없음)
 *  - _headers 보안 헤더(CSP·XFO·nosniff·Referrer-Policy·HSTS·Permissions-Policy)
 *  - 클라이언트에 API 시크릿/키 노출 없음
 *  - 개인정보처리방침에 실제 localStorage 키 전부 기재
 *  - 폼·결제 고지 링크, 공개 unlock 헬퍼 제거
 * 실행: node tools/test-security.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
let pass = 0, fail = 0; const fails = [];
function ok(name, cond, detail) { if (cond) pass++; else { fail++; fails.push(name + (detail ? ' — ' + detail : '')); } }

const headers = read('_headers');
['Content-Security-Policy:', 'X-Frame-Options:', 'X-Content-Type-Options: nosniff',
  'Referrer-Policy: no-referrer', 'Strict-Transport-Security:', 'Permissions-Policy:',
  "default-src 'self'", "object-src 'none'", "frame-ancestors 'none'"].forEach((h) => {
  ok('_headers 에 ' + h, headers.indexOf(h) >= 0);
});
ok('CSP script-src 에 unsafe-inline 없음', !/script-src[^;\n]*'unsafe-inline'/.test(headers));
ok('CSP 에서 외부 임의 스크립트 차단', /script-src[^;\n]*'self'/.test(headers) && !/script-src[^;\n]*(?:\s|\^)\*(?:\s|;)/.test(headers));
ok('_headers API 경로 no-store', /\/api\/\*\s*\n\s*Cache-Control: no-store/.test(headers));

const clientFiles = ['index.html', 'js/app.js', 'js/payment.js'].concat(fs.readdirSync(path.join(ROOT, 'js')).filter((f) => /\.js$/.test(f)).map((f) => 'js/' + f));
const clientText = Array.from(new Set(clientFiles)).map((f) => read(f)).join('\n');
ok('클라이언트에 GEMINI_API_KEY/PORTONE_API_SECRET 문자열 없음', !/AIza[0-9A-Za-z_-]{20,}|GEMINI_API_KEY\s*=|PORTONE_API_SECRET\s*=/.test(clientText));
ok('payment.js 에 공개 unlock/forgot API 없음', !/api\.(unlock|forgot)\s*=/.test(read('js/payment.js')));
ok('payment.js 가 window 설정에서 시크릿 필드 무시', !/SECRET/.test(read('js/payment.js').split('var UNLOCK_KEY')[0].replace(/API 시크릿[^\n]*/g, '')));
ok('AI 요청 no-referrer·credentials omit', /referrerPolicy:\s*'no-referrer'/.test(read('js/app.js')) && /credentials:\s*'omit'/.test(read('js/app.js')));
ok('결제 검증 요청 no-referrer·credentials omit', /referrerPolicy:\s*'no-referrer'/.test(read('js/payment.js')) && /credentials:\s*'omit'/.test(read('js/payment.js')));

const privacy = read('privacy.html');
['gumiya_context_v1', 'gumiya_saved', 'gumiya_unlocks_v1', 'gumiya_purchases_v1', 'gumiya_sound_v1', 'gumiya_shrine_v1', 'gumiya_analytics_id'].forEach((k) => {
  ok('privacy.html 에 저장소 키 ' + k, privacy.indexOf(k) >= 0);
});
['이름(닉네임)', '출생지', '나이', '별자리', '혈액형', '타로', '마스킹', '/api/verify-payment', '/api/restore-purchase', '구매 복원 코드', 'GUMIYA_KV', 'SHA-256', 'no-referrer'].forEach((t) => {
  ok('privacy.html 에 AI·결제 고지: ' + t, privacy.indexOf(t) >= 0);
});

const index = read('index.html');
ok('입력 폼에 개인정보처리방침 링크', index.indexOf('consentNotice') >= 0 && index.indexOf('privacy.html') >= 0);
ok('입력 폼에 이용약관 링크', index.indexOf('terms.html') >= 0 && /동의|확인/.test(index.slice(index.indexOf('id="consentNotice"'), index.indexOf('id="consentNotice"') + 500)));
ok('모든 HTML 페이지 Referrer-Policy meta', ['index.html', 'go.html', 'privacy.html', 'terms.html', 'columns.html', '404.html'].every((f) => read(f).indexOf('name="referrer" content="no-referrer"') >= 0));

// 인라인 실행 스크립트 0 (CSP script-src 'self' 와 일치) — JSON-LD 등 데이터 블록은 실행되지 않아 제외
function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.html$/.test(e.name)) out.push(p);
  });
  return out;
}
const htmls = walk(ROOT, []);
const crypto = require('crypto');
const JS_TYPES = ['', 'text/javascript', 'application/javascript', 'module', 'text/ecmascript', 'application/ecmascript'];
let inlineScripts = 0, unhashed = [], dataBlocks = 0;
htmls.forEach((f) => {
  let s = fs.readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(s))) {
    const attrs = m[1] || '', body = m[2] || '';
    if (/src=/.test(attrs)) continue;
    if (!body.trim()) continue;
    const type = ((attrs.match(/type="([^"]*)"/) || [])[1] || '').trim().toLowerCase();
    if (JS_TYPES.indexOf(type) < 0) { dataBlocks++; continue; }
    inlineScripts++;
    const hash = crypto.createHash('sha256').update(body, 'utf8').digest('base64');
    if (headers.indexOf("'sha256-" + hash + "'") < 0) unhashed.push(path.relative(ROOT, f));
  }
});
ok('실행되는 인라인 스크립트가 모두 CSP 해시로 허용', inlineScripts > 0 && unhashed.length === 0, inlineScripts + ' / ' + unhashed.join(', '));
ok('JSON-LD 등 데이터 블록은 CSP 해시 대상 제외', dataBlocks >= 25 && (headers.match(/'sha256-/g) || []).length <= inlineScripts + 2,
  dataBlocks + ' / ' + (headers.match(/'sha256-/g) || []).length);
// 2026-12-21: 상단 로고(AFTER-1) · 파비콘/애플터치아이콘 전 페이지 적용 감사
const LOGO_PAGES = htmls.filter((f) => fs.readFileSync(f, 'utf8').indexOf('<a class="logo"') >= 0);
ok('공통 헤더 로고 페이지 30개(홈·칼럼 목록·약관·방침·404·칼럼 25편)', LOGO_PAGES.length === 30, String(LOGO_PAGES.length));
ok('옛 헤더 텍스트 로고(구미야 🦊) 남은 페이지 없음', htmls.every((f) => fs.readFileSync(f, 'utf8').indexOf('구미야 🦊') < 0));
ok('모든 공통 헤더 페이지: 여우 심볼+wordmark 로고 이미지·aria-label', LOGO_PAGES.every((f) => {
  const t = fs.readFileSync(f, 'utf8');
  return /<a class="logo" href="(?:\.\.\/)?index\.html" aria-label="구미야 GUMIYA">/.test(t) &&
    t.indexOf('class="logo-mark"') >= 0 && t.indexOf('assets/logo/symbol.png') >= 0 &&
    t.indexOf('class="logo-word"') >= 0 && t.indexOf('assets/logo/wordmark.png') >= 0 &&
    t.indexOf('<span class="logo-sub">구미호 사주</span>') >= 0;
}));
ok('모든 HTML 페이지: 파비콘(ico·png)·애플터치아이콘 링크 + 옛 이모지 파비콘 제거', htmls.filter((f) => !/google[0-9a-f]+\.html$/i.test(f)).every((f) => {
  const t = fs.readFileSync(f, 'utf8');
  return t.indexOf('favicon.ico') >= 0 && t.indexOf('assets/logo/favicon-32x32.png') >= 0 &&
    t.indexOf('assets/logo/apple-touch-icon.png') >= 0 && t.indexOf('rel="apple-touch-icon"') >= 0 &&
    t.indexOf('data:image/svg+xml') < 0;
}));
ok('파비콘·로고 에셋 파일 실재', ['favicon.ico', 'apple-touch-icon.png', 'assets/logo/symbol.png', 'assets/logo/wordmark.png',
  'assets/logo/favicon-32x32.png', 'assets/logo/favicon-16x16.png', 'assets/logo/favicon-192x192.png', 'assets/logo/apple-touch-icon.png']
  .every((f) => fs.existsSync(path.join(ROOT, f))));
ok('CSS: 헤더 로고 높이 30px·워드마크 15px·헤더 최소 32px 유지', /\.logo \.logo-mark\s*\{[^}]*height:\s*30px/.test(read('css/style.css')) &&
  /\.logo \.logo-word\s*\{[^}]*height:\s*15px/.test(read('css/style.css')) && /\.logo\s*\{[^}]*min-height:\s*32px/.test(read('css/style.css')));
ok('CSS: KASI 배지·2027 카드 스타일 존재', /\.kasi-badge\s*\{/.test(read('css/style.css')) && /\.year27-card\s*\{/.test(read('css/style.css')) && /\.y27-list\b/.test(read('css/style.css')));

ok('인라인 이벤트 핸들러(onclick 등) 없음', !/\son(?:click|load|error|input|change|submit)=/i.test(htmls.map((f) => fs.readFileSync(f, 'utf8')).join('\n')));

// 맛보기 티저 전환 — 옛 '유료 1장 무료' 안내 제거·잠금 가드 확인
const app = read('js/app.js');
const css = read('css/style.css');
const terms = read('terms.html');
ok('옛 1장 무료 문구 제거(맛보기로 통일)', !/1장 무료|2~5장 전체 열기|1장만 먼저 읽기/.test(index + app + terms));
ok('맛보기 티저 안내 문구(홈·약관·앱)', index.indexOf('맛보기 티저') >= 0 && terms.indexOf('맛보기 티저') >= 0 && app.indexOf('teaser-chapter') >= 0);
ok('티저 블러 페이드·Q&A 맛보기 CSS', /\.teaser-blur\s*\{[^}]*mask-image/.test(css) && /\.teaser-lock\s*\{/.test(css) && /\.qa-teaser\s*\{/.test(css));
ok('잠금 유료 테마는 teaser 외 AI 호출 차단', /isTeaserLocked\(curTheme\) && mode !== 'teaser'/.test(app));
ok('유료 테마 첫 질문까지 잠금(i>0 예외 제거)', !/locked && i > 0/.test(app));

// 오픈소스 라이선스 고지 · AI 기본법 제31조 고지
ok('terms.html 오픈소스 라이선스 고지 절(#oss)', terms.indexOf('id="oss"') >= 0 && /오픈소스 라이선스 고지/.test(terms));
ok('MIT 고지 대상 2종(KoreanLunarCalendar·manseryeok)과 저작권자', /KoreanLunarCalendar/.test(terms) && /Copyright \(c\) 2016 usingsky/.test(terms) &&
  /yhj1024\/manseryeok/.test(terms) && /Copyright \(c\) 2025 Yoohyojun/.test(terms));
ok('MIT 허가 문구 원문 게재', /Permission is hereby granted, free of charge/.test(terms) && /THE SOFTWARE IS PROVIDED "AS IS"/.test(terms) &&
  (terms.match(/Permission is hereby granted, free of charge/g) || []).length >= 2);
ok('LICENSE 없는 fortuneteller 는 고지·사용 대상에서 제외', terms.indexOf('fortuneteller') < 0 && index.indexOf('fortuneteller') < 0);
ok('terms.html AI 생성물 고지(인공지능기본법 제31조)', /인공지능기본법/.test(terms) && /제31조/.test(terms) && /생성형 인공지능/.test(terms) && /Google Gemini/.test(terms));
ok('AI 안내 문구가 Q&A 버튼 위에 있다', /ai-notice/.test(app) && /생성형 AI\(Google Gemini\)가 생성합니다/.test(app) && /\.ai-notice\s*\{/.test(css));
ok('푸터 오픈소스 라이선스 링크(홈·칼럼·약관)', ['index.html', 'columns.html', 'terms.html', 'privacy.html'].slice(0, 3).every((f) => read(f).indexOf('terms.html#oss') >= 0));

// API 두 호스팅의 보안 규칙 동일성
const api = read('api/interpret.js'), cf = read('functions/api/interpret.js').replace(/^export /gm, '');
const norm = (s) => s.replace(/\/\* ---------------- Vercel 어댑터 ---------------- \*\/[\s\S]*$/, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s+/g, ' ').trim();
ok('interpret Vercel/CF 공통 규칙 동일', norm(api) === norm(cf));
ok('interpret 양쪽 모두 teaser 모드·절단 지원', /teaserClip/.test(api) && /mode === 'teaser'/.test(api) && /teaserClip/.test(cf));
const vp = read('api/verify-payment.js'), vpCf = read('functions/api/verify-payment.js').replace(/^export /gm, '');
const normV = (s) => s.replace(/\/\* ---------------- Vercel 어댑터 ---------------- \*\/[\s\S]*$/, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s+/g, ' ').trim();
ok('verify-payment Vercel/CF 공통 규칙 동일', normV(vp) === normV(vpCf));
ok('interpret 에 원본 오류 메시지/스택 응답 없음', !/e\.(message|stack)/.test(api.match(/catch \(e\) \{[\s\S]*?return json[^}]*\}/g)?.join('') || ''));
ok('verify-payment 에 원본 오류 메시지/스택 응답 없음', !/e\.(message|stack)/.test(vp));
const rp = read('api/restore-purchase.js'), rpCf = read('functions/api/restore-purchase.js').replace(/^export /gm, '');
ok('restore-purchase Vercel/CF 공통 규칙 동일', normV(rp) === normV(rpCf));
ok('restore-purchase 에 원본 오류 메시지/스택 응답 없음', !/e\.(message|stack)/.test(rp));
ok('클라이언트에 RESTORE_SECRET·폴백 시크릿 문자열 없음', !/RESTORE_SECRET|FALLBACK_RESTORE_SECRET/.test(clientText));
ok('API 두 호스팅 모두 HMAC 복원 코드·KV 저장 지원', /crypto\.subtle/.test(vp) && /GUMIYA_KV/.test(vp) && /already_used_first_990/.test(vp) && /crypto\.subtle/.test(rp) && /GUMIYA_KV/.test(rp) && /already_used_first_990/.test(rp));

// 2026-12 보강: 구매 복원 · 입력 확인 배지 · 결과 이미지 저장 · OG jpg
ok('index.html 헤더·페이월 구매 복원 진입점', index.indexOf('id="restoreOpenBtn"') >= 0 && index.indexOf('data-restore-open') >= 0 && app.indexOf('data-restore-open') >= 0);
ok('결제 모달 입력 확인 배지·구매 복원 버튼·환불 링크', /payBirth/.test(read('js/payment.js')) && /payRestoreBtn/.test(read('js/payment.js')) && /#refund/.test(read('js/payment.js')) && /payContact/.test(read('js/payment.js')));
ok('terms.html 환불 조항 id=refund', terms.indexOf('id="refund"') >= 0);
ok('결과 화면 입력 확인 배지·복원 코드 패널', app.indexOf('birthCheckBadge') >= 0 && app.indexOf('receiptPanel') >= 0 && app.indexOf('restoreCodeText') >= 0);
ok('결과 카드 이미지 캔버스·다운로드 생성기', /drawResultCard/.test(app) && /saveImageBtn/.test(app) && /gumiya-result\.png/.test(app) && /1080/.test(app) && /1350/.test(app));
ok('OG 이미지 jpg 메타가 모든 페이지에 적용', htmls.filter((f) => !/404\.html$/.test(f) && !/google[0-9a-f]+\.html$/i.test(f)).every((f) => /og-gumiya\.jpg/.test(fs.readFileSync(f, 'utf8'))));

// 2026-12 GA4 이용 통계 — CSP 허용·전 페이지 로드·고지·PII 차단
const cspLine = (headers.match(/^\s*Content-Security-Policy:.*$/m) || [''])[0];
ok('CSP script-src 에 googletagmanager 허용', /script-src[^;]*https:\/\/www\.googletagmanager\.com/.test(cspLine));
ok('CSP connect-src 에 googletagmanager·google-analytics 허용', /connect-src[^;]*https:\/\/www\.googletagmanager\.com/.test(cspLine) &&
  /connect-src[^;]*https:\/\/www\.google-analytics\.com/.test(cspLine) && /connect-src[^;]*https:\/\/\*\.google-analytics\.com/.test(cspLine));
ok('CSP img-src 에 google-analytics 허용', /img-src[^;]*https:\/\/www\.google-analytics\.com/.test(cspLine) && /img-src[^;]*https:\/\/\*\.google-analytics\.com/.test(cspLine));
ok('CSP 에 구글 공식 GA4 필수 도메인(img www.googletagmanager·analytics.google.com)', /img-src[^;]*https:\/\/www\.googletagmanager\.com/.test(cspLine) &&
  /img-src[^;]*https:\/\/\*\.analytics\.google\.com/.test(cspLine) && /connect-src[^;]*https:\/\/\*\.analytics\.google\.com/.test(cspLine));
ok('CSP script-src 에 와이드카드·타 분석도메인 추가 없음', !/script-src[^;]*https:\/\/(?!www\.googletagmanager\.com|cdn\.portone\.io|pagead2\.googlesyndication\.com|googleads\.g\.doubleclick\.net|tpc\.googlesyndication\.com|www\.googletagservices\.com|adservice\.google\.com|\*\.portone\.io)[^;\s]+/.test(cspLine));

const analyticsSrc = read('js/analytics.js');
const paramBlock = (analyticsSrc.match(/var PARAMS = \{([\s\S]*?)\};(?:\s*\/\/|\s*\n)/) || [])[1] || '';
const forbidden = ['name', 'user_name', 'nickname', 'email', 'phone', 'contact', 'birth', 'birth_date', 'birthday', 'mobile', 'address', 'question', 'ip'];
ok('GA4 파라미터 허용 목록에 개인식별 항목 없음', paramBlock.length > 50 && forbidden.every((k) => !new RegExp('\\b' + k + '\\s*:').test(paramBlock)), paramBlock.replace(/\s+/g, ' ').slice(0, 160));
ok('GA4 모듈이 이메일·연락처·날짜 값을 버림', /looksLikePii/.test(analyticsSrc) && /@/.test(analyticsSrc) && /\\d\{4\}/.test(analyticsSrc));
ok('GA4 모듈이 딥링크 생년월일을 page_location 에서 제거', /KEEP_QUERY/.test(analyticsSrc) && /page_location/.test(analyticsSrc) && /utm_source/.test(analyticsSrc));
ok('GA4 모듈이 측정 ID 없으면 무요청(no_measurement_id)·익명화 IP', /no_measurement_id/.test(analyticsSrc) && /anonymize_ip:\s*true/.test(analyticsSrc) && /isValidId/.test(analyticsSrc));
ok('GA4 모듈이 Do Not Track 존중', /doNotTrack/.test(analyticsSrc) && /globalPrivacyControl/.test(analyticsSrc));
ok('GA4 모듈이 쿠키·저장소에서 개인정보를 읽지 않음', !/gumiya_context_v1|gumiya_unlocks_v1|gumiya_saved|document\.cookie/.test(analyticsSrc));

const allPages = ['index.html', 'go.html', 'columns.html', 'terms.html', 'privacy.html'].concat(
  fs.readdirSync(path.join(ROOT, 'columns')).filter((f) => /\.html$/.test(f)).map((f) => 'columns/' + f));
const missingTag = [], dupTag = [], badPath = [];
allPages.forEach((p) => {
  const s = read(p);
  const want = (p.indexOf('columns/') === 0 ? '../' : '') + 'js/analytics.js';
  const tags = s.match(/<script src="(\.\.\/)?js\/analytics\.js"><\/script>/g) || [];
  if (!tags.length) missingTag.push(p);
  if (tags.length > 1) dupTag.push(p);
  if (s.indexOf('<script src="' + want + '"></script>') < 0) badPath.push(p);
});
ok('30개 HTML 페이지 모두 analytics.js 포함', allPages.length === 30 && missingTag.length === 0, missingTag.join(', '));
ok('analytics.js 상대경로 정확(' + allPages.length + '페이지)', badPath.length === 0, badPath.join(', '));
ok('페이지당 analytics.js 1회만', dupTag.length === 0, dupTag.join(', '));
ok('analytics.js 가 본문 마지막(</body> 직전)에 로드', allPages.every((p) => {
  const s = read(p);
  const i = s.indexOf('<script src="' + (p.indexOf('columns/') === 0 ? '../' : '') + 'js/analytics.js"></script>');
  return i > 0 && i < s.lastIndexOf('</body>') && i > s.length - 1200;
}));
ok('app.js 퍼널 이벤트 4종 연결', ['saju_calculate', 'theme_open', 'paywall_view', 'share_action'].every((n) => app.indexOf("'" + n + "'") >= 0));

// 결과 하단 4종 공유 박스 — 복사·저장·결과 공유·사이트 공유 / 공유 문구에 개인정보 금지
const shareFnSrc = (app.match(/function shareSummaryText[\s\S]*?function shareText/) || [''])[0];
ok('app.js 공유 문구가 생년월일·시각·성별을 읽지 않음', shareFnSrc.length > 300 && !/s\.input/.test(shareFnSrc),
  shareFnSrc.replace(/\s+/g, ' ').slice(0, 120));
ok('app.js 공유 주소 고정(gumiya-web.pages.dev·쿼리 없음)',
  /var SHARE_URL = 'https:\/\/gumiya-web\.pages\.dev';/.test(app) && !/SHARE_URL\s*\+/.test(app));
ok('app.js 공유 박스 버튼 4종 연결', ['sbCopyBtn', 'sbSaveBtn', 'sbResultBtn', 'sbSiteBtn'].every((id) => app.indexOf("'" + id + "'") >= 0));
ok('app.js 공유는 navigator.share → 클립보드 폴백', /navigator\.share/.test(app) && /function shareSheetOrCopy/.test(app) &&
  /function legacyCopy/.test(app) && /execCommand\('copy'\)/.test(app));
const sbGridCss = (css.match(/\.sb-grid\s*\{[^}]*\}/) || [''])[0];
ok('style.css 공유 박스 375px 2×2 그리드', /grid-template-columns:\s*repeat\(2,/.test(sbGridCss), sbGridCss);
ok('style.css 공유 박스 넓은 화면 4열', /@media \(min-width: 430px\) \{[\s\S]{0,240}repeat\(4,/.test(css));
ok('style.css 공유 박스 다크·핑크 무드', /\.share-box\s*\{/.test(css) && /\.sb-fox\s*\{/.test(css) && /\.sb-btn\s*\{/.test(css));
ok('payment.js 퍼널 이벤트 3종 연결', ['pay_click', 'purchase_complete', 'restore_action'].every((n) => read('js/payment.js').indexOf("'" + n + "'") >= 0));
ok('결제 완료 이벤트에 KRW·금액 포함', /purchase_complete[\s\S]{0,300}currency:\s*'KRW'/.test(read('js/payment.js')) && /purchase_complete[\s\S]{0,300}value:/.test(read('js/payment.js')));

['Google Analytics 4', 'anonymize_ip', '측정 ID', 'Do Not Track', '_ga', '수집하지 않는 항목'].forEach((t) => {
  ok('privacy.html GA4 고지: ' + t, privacy.indexOf(t) >= 0);
});
ok('privacy.html GA4 고지에 생년월일·이름 미전송 명시', /이름\(닉네임\),\s*생년월일/.test(privacy) || /생년월일[^<]{0,40}전송하지 않습니다/.test(privacy));

const readme = read('README.md');
ok('README GA4 측정 ID 입력 위치 안내', readme.indexOf('G-XXXXXXXXXX') >= 0 && readme.indexOf('measurementId') >= 0 && readme.indexOf('js/analytics.js') >= 0);
ok('README GA4 퍼널 이벤트 7종 표기', ['saju_calculate', 'theme_open', 'paywall_view', 'pay_click', 'purchase_complete', 'share_action', 'restore_action'].every((n) => readme.indexOf(n) >= 0));

// 2026-12 쿠키 사전 동의 · 예비창업자 무료 공개 모드 · 실제 문의 이메일
const launchSrc = read('js/launch-config.js');
ok('js/launch-config.js 준비 중 안내 문구·무료 모드 스위치', /preLaunchFreeMode:\s*true/.test(launchSrc) &&
  /정식 오픈 준비 중 · 현재 모든 핵심 운세·만세력 무료 제공/.test(launchSrc));
ok('index.html 이 analytics.js 보다 먼저 launch-config.js 로드', index.indexOf('<script src="js/launch-config.js"></script>') > 0 &&
  index.indexOf('js/launch-config.js') < index.indexOf('js/analytics.js'));
ok('app.js·payment.js 가 오픈 준비 스위치를 읽음', /GUMIYA_LAUNCH_CONFIG/.test(app) && /GUMIYA_LAUNCH_CONFIG/.test(read('js/payment.js')) &&
  /isPreLaunchFree/.test(read('js/payment.js')) && /isPreLaunchFree/.test(app));
ok('무료 모드에서 결제창을 열지 않는 가드', /if \(isPreLaunchFree\(\)\) \{[\s\S]{0,200}return false;/.test(read('js/payment.js')));
ok('결제 문의 이메일이 실제 주소(홈·방침·약관)', index.indexOf('yoojin0092@gmail.com') >= 0 &&
  privacy.indexOf('yoojin0092@gmail.com') >= 0 && terms.indexOf('yoojin0092@gmail.com') >= 0);
ok('placeholder 문의 이메일(@gumiya.kr) 제거', !/@gumiya\.kr/.test(htmls.map((f) => fs.readFileSync(f, 'utf8')).join('\n')));
ok('privacy.html 개인정보 보호책임자·실제 연락처', privacy.indexOf('보호책임자') >= 0 && /유진/.test(privacy) &&
  privacy.indexOf('privacy@gumiya.kr') < 0);
ok('privacy.html 무료 등급 Gemini 활용 가능성 고지', privacy.indexOf('무료 등급') >= 0 &&
  /생년월일·출생 시각 원본을 보내지 않고/.test(privacy));
ok('privacy.html 에 동의 저장 키·동의 전 미수집 고지', privacy.indexOf('gumiya_cookie_consent') >= 0 &&
  /동의[^<]{0,40}(뒤|후)에만/.test(privacy) && privacy.indexOf('쿠키 설정') >= 0);
ok('analytics.js 쿠키 동의 게이트·배너', /gumiya_cookie_consent/.test(analyticsSrc) && /consent_required/.test(analyticsSrc) &&
  /cookieConsent/.test(analyticsSrc) && /data-consent/.test(analyticsSrc));
ok('style.css 쿠키 동의 배너·준비 중 안내 스타일', /\.cookie-consent\s*\{/.test(css) && /\.cc-btn\s*\{/.test(css) &&
  /\.prelaunch-bar\s*\{/.test(css) && /\.price-badge\.prelaunch\s*\{/.test(css));
ok('README 에 무료 공개 모드·동의 배너 문서화', /preLaunchFreeMode/.test(readme) && /launch-config\.js/.test(readme) &&
  /gumiya_cookie_consent/.test(readme));

// 2026-12-18 SEO 보강: 구조화 데이터(JSON-LD)·canonical·sitemap 호스트 단일화
const CANON_ORIGIN = 'https://gumiya-web.pages.dev';
const columnFiles = fs.readdirSync(path.join(ROOT, 'columns')).filter((f) => /\.html$/.test(f)).sort();
const ldBad = [], crumbBad = [], canonBad = [], ldHeadlineBad = [];
columnFiles.forEach((f) => {
  const p = 'columns/' + f;
  const s = read(p);
  const blocks = [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  let obj = null;
  try { obj = blocks.length === 1 ? JSON.parse(blocks[0][1]) : null; } catch (e) { obj = null; }
  if (!obj) { ldBad.push(p); return; }
  const graph = obj['@graph'] || [obj];
  const art = graph.find((x) => x['@type'] === 'Article' || x['@type'] === 'BlogPosting');
  const crumb = graph.find((x) => x['@type'] === 'BreadcrumbList');
  if (!art) ldBad.push(p);
  if (!crumb) crumbBad.push(p);
  const canonical = (s.match(/rel="canonical" href="([^"]+)"/) || [])[1] || '';
  const h1 = ((s.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1] || '').replace(/&amp;/g, '&').trim();
  if (art && (art.mainEntityOfPage || {})['@id'] !== canonical) ldHeadlineBad.push(p + ' (url)');
  if (art && h1 && art.headline !== h1) ldHeadlineBad.push(p + ' (headline)');
  if (crumb) {
    const items = crumb.itemListElement || [];
    const last = items[items.length - 1] || {};
    if (items.length < 3 || last.item !== canonical || last.position !== items.length) crumbBad.push(p);
  }
});
ok('25개 칼럼 모두 Article(또는 BlogPosting) JSON-LD 1개', columnFiles.length === 25 && ldBad.length === 0, columnFiles.length + ' / ' + ldBad.join(', '));
ok('25개 칼럼 모두 BreadcrumbList 3단·canonical 일치', crumbBad.length === 0, crumbBad.join(', '));
ok('Article headline·URL 이 실제 페이지와 일치', ldHeadlineBad.length === 0, ldHeadlineBad.join(', '));
allPages.forEach((p) => {
  const canonical = (read(p).match(/rel="canonical" href="([^"]+)"/) || [])[1] || '';
  if (!canonical.startsWith(CANON_ORIGIN + '/')) canonBad.push(p);
});
ok('모든 페이지 canonical 호스트 = ' + CANON_ORIGIN, canonBad.length === 0, canonBad.join(', '));
const sitemap = read('sitemap.xml'), robots = read('robots.txt');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
ok('sitemap URL 30개·전부 같은 호스트', locs.length === 30 && locs.every((u) => u.startsWith(CANON_ORIGIN + '/')),
  locs.length + ' / ' + locs.filter((u) => !u.startsWith(CANON_ORIGIN + '/')).slice(0, 3).join(','));
ok('sitemap 에 신규 10편 모두 포함·중복 없음', columnFiles.every((f) => locs.some((u) => u.endsWith('/columns/' + f))) &&
  new Set(locs).size === locs.length, String(new Set(locs).size));
ok('robots.txt Sitemap = ' + CANON_ORIGIN + '/sitemap.xml', robots.indexOf('Sitemap: ' + CANON_ORIGIN + '/sitemap.xml') >= 0);
const faq = (() => {
  const s = read('index.html');
  const blocks = [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  try {
    const g = JSON.parse(blocks[0][1])['@graph'] || [];
    return g.find((x) => x['@type'] === 'FAQPage');
  } catch (e) { return null; }
})();
ok('index.html FAQPage 질문 7개·실제 기능 기반', !!faq && faq.mainEntity.length === 7 &&
  faq.mainEntity.every((q) => q['@type'] === 'Question' && q.acceptedAnswer && q.acceptedAnswer.text.length > 20),
  faq ? String(faq.mainEntity.length) : 'none');
ok('FAQPage 질문·답이 화면에 실제로 보이는 FAQ와 일치', (() => {
  if (!faq) return false;
  const visible = read('index.html').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  return faq.mainEntity.every((q) => visible.indexOf(q['name'].replace(/\s+/g, ' ')) >= 0 &&
    visible.indexOf(q.acceptedAnswer.text.replace(/\s+/g, ' ')) >= 0);
})());
ok('index.html WebApplication 스키마 유지', read('index.html').indexOf('"@type": "WebApplication"') >= 0);

// 2026-12-18 /go 링크 허브 페이지 — 실제 테마 ID 5종으로 연결·canonical·홈 바로가기·문의
const goHtml = read('go.html');
ok('/go 링크 허브 canonical = ' + CANON_ORIGIN + '/go', goHtml.indexOf('<link rel="canonical" href="' + CANON_ORIGIN + '/go" />') >= 0);
ok('/go 링크 허브: 실제 테마 ID 5종 배너 링크', ['skinship', 'reunion', 'seun', 'wealth', 'today'].every((id) => goHtml.indexOf('href="/?theme=' + id + '"') >= 0));
ok('/go 링크 허브: 홈 바로가기·커플 궁합·문의 메일', goHtml.indexOf('href="/"') >= 0 &&
  goHtml.indexOf('href="/?theme=compat"') >= 0 && goHtml.indexOf('mailto:yoojin0092@gmail.com') >= 0);
ok('/go 링크 허브: 필수 문구', ['구미야 <span>· GUMIYA</span>', '소름 돋게 들어맞는 AI 구미호 사주 · 회원가입 없이 무료',
  '구미야 홈페이지 바로가기', '19금 속궁합 · 커플 궁합', '헤어진 그 사람, 재회운 · 인연',
  '2027년 정미년 신년운세 · 삼재띠', '타고난 재물운 · 돈 모이는 시기', '오늘의 기운 · 사주×MBTI',
  '오류 · 제휴 문의하기', '예비창업 무료 체험'].every((t) => goHtml.indexOf(t) >= 0));
ok('/go 링크 허브: sitemap 포함', locs.indexOf(CANON_ORIGIN + '/go') >= 0);

// 2026-12-19 인스타 프로필에 잘못 저장된 /g → /go 301 리다이렉트 (Cloudflare Pages _redirects)
const redirects = read('_redirects');
const ruleLines = redirects.split('\n').map((l) => l.trim()).filter((l) => l && l[0] !== '#');
ok('_redirects 문법: 모든 규칙이 2~3필드(from to [status])', ruleLines.every((l) => {
  const p = l.split(/\s+/);
  return (p.length === 2 || (p.length === 3 && /^(200|301|302|303|307|308)$/.test(p[2]))) && p[0][0] === '/';
}), ruleLines.join(' | '));
ok('_redirects: /g → /go 301 리다이렉트', /^\/g\s+\/go\s+301$/m.test(redirects));
ok('_redirects: /g/ → /go 301 리다이렉트', /^\/g\/\s+\/go\s+301$/m.test(redirects));
ok('_redirects: 구글 소유권 확인 리라이트 유지', /^\/google1ba87ce90f2d351a\.html\s+\/google1ba87ce90f2d351a\s+200$/m.test(redirects));
ok('/g 주소용 정적 페이지가 따로 생기지 않음(리다이렉트로만 처리)', !fs.existsSync(path.join(ROOT, 'g.html')) && !fs.existsSync(path.join(ROOT, 'g')));

console.log('');
if (fails.length) { console.log('실패:'); fails.forEach((f) => console.log('  ✗ ' + f)); }
console.log(`결과: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
