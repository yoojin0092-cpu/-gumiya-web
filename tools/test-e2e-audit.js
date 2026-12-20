/**
 * 실제 클릭 시나리오 + 보안(XSS·PII) 감사 테스트 (jsdom)
 *  - 신당 입트(포스터 즉시 표시) → 폼 입력 → 음력/윤달 전환 → 나라(출생지) 변경 → 계산
 *    → 선택한 운세 하나에 집중한 결과(평생운) → 스토리 프리뷰 → 링크 잠금 → 데모 결제 → 자유 질문
 *  - /go → ?theme= 테마별 맞춤 진입(재회운·금전운) → 그 운세 하나만 결과에
 *  - 요청으로 뺀 입력(닉네임·혈액형·직업·고민·타로·별자리)이 어디에도 없는지
 *  - 사용자 입력·localStorage·URL 파라미터 XSS
 *  - AI 요청 최소화·마스킹·no-referrer
 *  - 배경음악 자동재생 차단·오류·백그라운드 전환
 * 실행: node tools/test-e2e-audit.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
let JSDOM, ResourceLoader;
try { ({ JSDOM, ResourceLoader } = require('jsdom')); }
catch (e) { ({ JSDOM, ResourceLoader } = require(path.join(__dirname, '..', '..', '.tools', 'node_modules', 'jsdom'))); }

const ORIGIN = 'https://gumiya.test';
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; return; }
  fail++; fails.push(name + (detail ? ' — ' + detail : ''));
}
const errors = [];
const rejections = [];
process.on('unhandledRejection', (e) => { rejections.push(String(e && e.stack || e)); });

class LocalLoader extends ResourceLoader {
  fetch(url) {
    const u = new URL(url);
    if (u.hostname !== 'gumiya.test') return null;
    const file = path.join(ROOT, decodeURIComponent(u.pathname));
    try { return Promise.resolve(fs.readFileSync(file)); }
    catch (err) { return Promise.reject(err); }
  }
}
function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

function loadPage(file, query, seed, extra) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', resources: new LocalLoader(),
    url: ORIGIN + '/' + file + (query || ''), pretendToBeVisual: true,
    beforeParse(win) {
      win.scrollTo = () => {};
      win.HTMLElement.prototype.scrollIntoView = () => {};
      win.HTMLMediaElement.prototype.play = function () { win.__bgmPlayed = true; return Promise.resolve(); };
      win.HTMLMediaElement.prototype.pause = function () { win.__bgmPlayed = false; };
      win.fetch = () => Promise.resolve({ ok: false, status: 503, json: async () => ({ ok: false }) });
      // 이 감사는 유료 흐름을 클릭해 보는 것이므로 오픈 준비(무료 공개) 모드를 끈다.
      win.GUMIYA_LAUNCH_CONFIG = { preLaunchFreeMode: false };
      win.localStorage.setItem('gumiya_cookie_consent', 'granted');
      if (seed) Object.keys(seed).forEach((k) => win.localStorage.setItem(k, seed[k]));
      if (typeof extra === 'function') extra(win);
    }
  });
  dom.window.addEventListener('error', (e) => errors.push(file + ': ' + (e.error && e.error.stack || e.message)));
  dom.virtualConsole && dom.virtualConsole.on('jsdomError', (e) => errors.push(file + ' jsdomError: ' + e.message));
  return dom;
}
function click(win, el) { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })); }
function change(win, el, value) { el.value = value; el.dispatchEvent(new win.Event('change', { bubbles: true })); }

const REMOVED_IDS = ['userName', 'userConcern', 'bloodSeg', 'jobSeg', 'tarotBox', 'tarotPicker'];
const OTHER_SECTIONS = ['sec-cross', 'sec-allin', 'sec-year', 'sec-month', 'sec-fit', 'sec-compat', 'reportNav', 'sigCard', 'mbtiCard', 'shareCard'];

(async function main() {
  /* ================= 1. 배경음악 상태 ================= */
  {
    const dom = loadPage('index.html', '', { gumiya_shrine_v1: '1' });
    const { window } = dom; const d = window.document;
    await wait(350);
    const a = d.getElementById('bgm');
    let playing = false;
    Object.defineProperty(a, 'paused', { configurable: true, get: () => !playing });
    window.__rejectPlay = true;
    a.play = function () {
      window.__playCalls = (window.__playCalls || 0) + 1;
      if (window.__rejectPlay) return Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
      playing = true; return Promise.resolve();
    };
    a.pause = function () { window.__pauseCalls = (window.__pauseCalls || 0) + 1; playing = false; };
    // 첫 화면: 인트로 없이 바로 사주 보기 — 영상은 '구미호 신당으로 입장하기'를 눌렀을 때만 0초·소리로 재생
    const sv = d.getElementById('shrineVideo');
    ok('첫 화면: 인트로 없이 사주 보기 입력 화면', d.getElementById('shrineIntro').hidden === true &&
      d.getElementById('saju').hidden === false && !d.getElementById('shrineGate'));
    ok('첫 화면: 인트로 영상 미로드(data-src만)', !sv.getAttribute('src') &&
      sv.getAttribute('data-src') === 'assets/gumiho-story.mp4' && !sv.hasAttribute('autoplay'));
    ok('첫 화면 포스터 이미지 존재(영상보다 먼저 보이는 <img>)',
      !!d.getElementById('shrinePoster') && d.getElementById('shrinePoster').getAttribute('src') === 'assets/webp/hero-gumiho.webp');
    ok('첫 화면 사운드 버튼 = 🔊 사운드 ON', d.getElementById('shrineSound').getAttribute('aria-pressed') === 'true' &&
      d.getElementById('shrineSound').textContent.indexOf('ON') >= 0, d.getElementById('shrineSound').textContent);
    ok('헤더 사운드 버튼도 ON으로 동기화', d.getElementById('soundBtn').getAttribute('aria-pressed') === 'true' &&
      d.getElementById('soundBtn').textContent.indexOf('ON') >= 0);
    // '구미호 신당으로 입장하기' 클릭 → 인트로 열림 + 0초·소리 100% 재생
    click(window, d.getElementById('shrineOpenBtn'));
    await wait(80);
    ok('입장하기 클릭 → 인트로 열림·영상 0초·소리 재생', d.getElementById('shrineIntro').hidden === false &&
      sv.getAttribute('src') === 'assets/gumiho-story.mp4' && sv.muted === false && sv.currentTime === 0 &&
      d.getElementById('shrineArt').classList.contains('is-video-ready'),
      'muted ' + String(sv.muted) + ' / t ' + String(sv.currentTime));
    ok('인트로 사운드 버튼 = 🔊 사운드 ON',
      d.getElementById('shrineSound').getAttribute('aria-pressed') === 'true' &&
      d.getElementById('shrineSound').textContent.indexOf('ON') >= 0, d.getElementById('shrineSound').textContent);
    ok('저장 설정 유지(off 아님)', window.localStorage.getItem('gumiya_sound_v1') !== 'off',
      String(window.localStorage.getItem('gumiya_sound_v1')));
    // 인서트가 떠 있는 동안은 영상이 소리를 맡는다 — 첫 포인터 입력이 BGM을 깨우지 않는다
    window.__rejectPlay = false;
    const plays0 = window.__playCalls || 0;
    d.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
    await wait(60);
    ok('인트로 중 첫 터치는 BGM을 깨우지 않는다', (window.__playCalls || 0) === plays0 && playing === false,
      String(window.__playCalls));
    ok('인트로 영상이 소리를 맡는다', !!sv && sv.getAttribute('src') === 'assets/gumiho-story.mp4');

    click(window, d.getElementById('shrineSound'));
    ok('사운드 끄기 → OFF·저장 off', d.getElementById('shrineSound').getAttribute('aria-pressed') === 'false' &&
      window.localStorage.getItem('gumiya_sound_v1') === 'off');
    ok('끄면 헤더 버튼도 OFF', d.getElementById('soundBtn').getAttribute('aria-pressed') === 'false' &&
      d.getElementById('soundBtn').textContent.indexOf('OFF') >= 0);
    click(window, d.getElementById('shrineSound'));
    await wait(50);
    ok('사운드 켜기 → ON·저장 on', d.getElementById('shrineSound').getAttribute('aria-pressed') === 'true' &&
      window.localStorage.getItem('gumiya_sound_v1') === 'on');

    // 인서트를 닫아도 BGM은 이어진다
    click(window, d.getElementById('shrineEnter'));
    await wait(60);
    ok('인서트 닫고 입력 폼이 떠도 BGM 유지', playing === true, String(playing));

    // 백그라운드 전환 시 정지, 복귀 시 재개
    playing = true;
    let hidden = true;
    Object.defineProperty(d, 'hidden', { configurable: true, get: () => hidden });
    const p0 = window.__pauseCalls || 0, pl0 = window.__playCalls || 0;
    d.dispatchEvent(new window.Event('visibilitychange'));
    ok('visibilitychange(hidden) 시 BGM 일시정지', (window.__pauseCalls || 0) === p0 + 1);
    hidden = false;
    d.dispatchEvent(new window.Event('visibilitychange'));
    await wait(50);
    ok('visibilitychange(visible) 시 BGM 재개', (window.__playCalls || 0) === pl0 + 1 && d.getElementById('shrineSound').getAttribute('aria-pressed') === 'true');

    // 오디오 파일 오류 → 사용자 설정은 끊지 않고 안내만
    window.localStorage.setItem('gumiya_sound_v1', 'on');
    a.dispatchEvent(new window.Event('error'));
    ok('오디오 오류 시 설정 유지 + 안내 문구', d.getElementById('shrineSound').getAttribute('aria-pressed') === 'true' &&
      window.localStorage.getItem('gumiya_sound_v1') === 'on' && d.getElementById('toast').textContent.indexOf('배경음악') >= 0,
      d.getElementById('toast').textContent);
    dom.window.close();
  }

  /* ================= 2. 전체 클릭 시나리오 ================= */
  // 이용 통계는 끈 상태로 둔다 — 클릭 전 과정에 gtag 요청이 섞이지 않게(GA4는 test-site가 따로 검사)
  const dom = loadPage('index.html', '', { gumiya_shrine_v1: '1' },
    (win) => { win.GUMIYA_ANALYTICS_CONFIG = { measurementId: '' }; });
  const { window } = dom; const d = window.document;
  await wait(450);
  const capturedAI = [];
  window.fetch = function (url, opts) {
    if (String(url).indexOf('/api/interpret') >= 0) {
      try { capturedAI.push({ url: String(url), opts: opts || {}, body: JSON.parse(opts.body) }); } catch (e) {}
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, text: '일간 병화 기준으로 설명합니다.\n\n문서를 천천히 확인하세요.\n\n이번 주에 하나만 정하세요.' }) });
    }
    return Promise.resolve({ ok: false, status: 404, json: async () => ({ ok: false }) });
  };
  ok('초기 로드 오류 0', errors.filter((x) => x.indexOf('index.html') >= 0).length === 0, errors.join(' | '));

  // 2-1. 첫 화면 = 만세력 입력 폼(인트로는 버튼으로만 열린다)
  ok('진입 즉시 사주 보기 입력 화면(인트로 숨김)', d.getElementById('shrineIntro').hidden === true &&
    d.getElementById('saju').hidden === false && d.getElementById('view-home').classList.contains('active'));
  ok('인트로 CTA = 내 사주 보기', d.getElementById('shrineEnter').textContent.trim() === '내 사주 보기',
    d.getElementById('shrineEnter').textContent);
  ok('인트로 건너뛰기 버튼 1개(2컷 선택지 없음)', !!d.getElementById('shrineSkip') && !d.getElementById('shrineChoice') &&
    d.querySelectorAll('.shrine-skip').length === 1);
  ok('첫 화면부터 입력 폼 표시·BGM 재생', d.getElementById('saju').hidden === false && window.__bgmPlayed === true);
  ok('입력 폼에 뺀 항목 없음(닉네임·혈액형·직업·고민·타로)', REMOVED_IDS.every((id) => !d.getElementById(id)) &&
    !/닉네임|혈액형|현재 직업|가장 궁금한|타로/.test(d.getElementById('sajuForm').textContent));
  ok('출생지 = 나라 선택 · 기본 대한민국', d.getElementById('birthCity').value === 'kr' &&
    d.getElementById('birthCity').options.length >= 8 && d.getElementById('birthCity').options[0].textContent.indexOf('대한민국') >= 0);

  // 2-2. 폼 입력 + 음력/윤달 전환 + 나라 변경 + 선택 정보
  change(window, d.getElementById('birthDate'), '1993-10-22');
  d.getElementById('birthTime').value = '08:00';
  d.getElementById('timeUnknown').checked = false;
  change(window, d.getElementById('calendarMode'), 'lunar');
  await wait(50);
  change(window, d.getElementById('calendarMode'), 'lunarLeap');
  await wait(30);
  change(window, d.getElementById('calendarMode'), 'solar');
  change(window, d.getElementById('birthDate'), '1993-10-22');
  change(window, d.getElementById('myMbti'), 'ENFP');
  click(window, d.querySelector('#relationSeg [data-rel="솔로"]'));
  await wait(60);
  ok('연애 상태 선택', window.__yw.state.relation === '솔로');
  d.getElementById('sajuForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await wait(320);
  ok('계산 후 결과 뷰 활성', d.getElementById('view-result').classList.contains('active'));
  ok('기본 진입은 평생운 하나에 집중', window.__yw.state.theme.id === 'life' &&
    !!d.querySelector('.theme-result[data-theme-result="life"]') &&
    d.querySelector('.result-title').textContent.indexOf('평생운') >= 0, window.__yw.state.theme.id);
  ok('결과에 다른 운세 섹션 없음', OTHER_SECTIONS.every((id) => !d.getElementById(id)));
  ok('결과에 별자리·혈액형·타로·올인원 문구 없음', !/별자리|혈액형|타로|올인원/.test(d.getElementById('resultRoot').textContent));
  ok('계산 근거는 접힌 details, 기둥 4개·정밀표·대운 8개', (function () {
    const core = d.getElementById('resultCore');
    return !!core && core.tagName === 'DETAILS' && core.open === false && core.querySelectorAll('.pillar').length === 4 &&
      !!core.querySelector('table.data') && core.querySelectorAll('.daeun-item').length === 8;
  })());
  ok('연애 상태가 풀이 문장에 반영', window.__yw.state.reading.chapters.map((c) => c.body.join(' ')).join(' ').indexOf('지금은 혼자라고 하셨죠') >= 0);
  ok('결과 렌더 후 오류 0', errors.length === 0, errors.slice(0, 2).join(' | '));
  // 결과가 떠 있는 상태에서 출생지(나라)를 바꾸면 그 자리에서 다시 계산된다
  change(window, d.getElementById('birthCity'), 'us');
  await wait(250);
  ok('출생지 미국 → 경도 보정 -8분으로 즉시 재계산', window.__yw.state.saju && window.__yw.state.saju.flags.longitudeMin === -8,
    window.__yw.state.saju && String(window.__yw.state.saju.flags.longitudeMin));
  ok('KASI 배지: 출생지 미국 변경 시 즉시 갱신(워싱턴 D.C. 진태양시 -8분 보정)', (function () {
    const kb = d.getElementById('kasiBadge');
    return !!kb && kb.getAttribute('data-city') === 'us' && kb.getAttribute('data-longitude-min') === '-8' &&
      kb.textContent.indexOf('미국 워싱턴 D.C. 진태양시 -8분 보정') >= 0 && kb.textContent.indexOf('서울') < 0;
  })(), (d.getElementById('kasiBadge') || {}).textContent);
  change(window, d.getElementById('birthCity'), 'kr');
  await wait(250);
  ok('출생지 대한민국 → 경도 보정 -32분으로 되돌림', window.__yw.state.saju && window.__yw.state.saju.flags.longitudeMin === -32);
  ok('KASI 배지: 대한민국 복귀 시 서울 진태양시 -32분 보정으로 갱신', (function () {
    const kb = d.getElementById('kasiBadge');
    return !!kb && kb.getAttribute('data-city') === 'kr' && kb.getAttribute('data-longitude-min') === '-32' &&
      kb.textContent.indexOf('서울 진태양시 -32분 보정') >= 0;
  })());
  ok('KASI 배지: 관법(자시 처리) 선택값을 그대로 표시', (function () {
    const kb = d.getElementById('kasiBadge');
    return !!kb && kb.getAttribute('data-ja-mode') === window.__yw.state.saju.jaMode &&
      kb.textContent.indexOf('자시 3관법(') >= 0 && kb.textContent.indexOf('적용') >= 0;
  })());

  // 2-3. 스토리 프리뷰는 자동으로 열리지 않고, __yw.openStory 로 열면 '손님' 인트로
  ok('유료 테마 진입 시 스토리 프리뷰 자동 오픈 안 함', d.getElementById('storyOverlay').hidden === true);
  window.__yw.openStory(false);
  await wait(80);
  ok('스토리 프리뷰 열기 → 손님 인트로', d.getElementById('storyOverlay').hidden === false &&
    d.getElementById('storyTitle').textContent === '손님, 오셨어요', d.getElementById('storyTitle').textContent);
  click(window, d.getElementById('storyClose'));
  await wait(40);

  // 2-4. 잠긴 Q&A · 데모 결제 → 전체 열림
  const chips = d.querySelectorAll('#resultRoot .qa-chip');
  ok('잠긴 테마: 후속 질문 칩 3개 모두 잠금', chips.length === 3 &&
    Array.from(chips).every((c) => c.classList.contains('is-locked')));
  ok('잠긴 테마: 직접 질문 입력 비활성', d.getElementById('qaInput').disabled === true);
  ok('잠금 상태 AI 호출은 teaser 모드뿐', capturedAI.length >= 1 && capturedAI.every((x) => x.body && x.body.mode === 'teaser'),
    capturedAI.map((x) => x.body && x.body.mode).join(','));
  click(window, chips[0]);
  await wait(120);
  ok('잠긴 질문 클릭 → 결제 모달', d.getElementById('payOverlay') && d.getElementById('payOverlay').hidden === false);
  click(window, d.getElementById('payClose'));
  await wait(60);
  click(window, d.getElementById('unlockBtn'));
  await wait(100);
  ok('전체 열기 → 결제 모달', d.getElementById('payOverlay').hidden === false);
  ok('결제 모달 3단 옵션(990원·14,900원·29,900원)', (function () {
    const ov = d.getElementById('payOverlay');
    return ov.querySelectorAll('.pay-plan').length === 3 && ov.textContent.indexOf('첫 체험 990원') >= 0 &&
      ov.textContent.indexOf('14,900원') >= 0 && ov.textContent.indexOf('29,900원') >= 0;
  })());
  ok('결제 모달 입력 확인 배지(이름 없음)', !!d.getElementById('payBirth') && !d.getElementById('payBirth').hidden &&
    d.getElementById('payBirthText').textContent.indexOf('1993.10.22') >= 0 &&
    d.getElementById('payBirthText').textContent.indexOf('대한민국') >= 0 &&
    d.getElementById('payBirthText').textContent.indexOf('이름') < 0, d.getElementById('payBirthText').textContent);
  click(window, d.getElementById('payCta'));
  await wait(250);
  ok('결제 후 화면에 구매 복원 코드 표시', !!d.getElementById('receiptPanel') && !!d.getElementById('restoreCodeText') &&
    /^GMY-/.test(d.getElementById('restoreCodeText').textContent) && !!d.getElementById('copyRestoreBtn'),
    d.getElementById('restoreCodeText') && d.getElementById('restoreCodeText').textContent.slice(0, 30));
  ok('데모 결제 후 5장 전체 열림', d.querySelectorAll('#resultRoot .chapter').length === 5 &&
    d.querySelectorAll('#resultRoot .locked-chapter').length === 0);
  ok('결제 후 맛보기 잠금 제거', !d.getElementById('teaserChapter') && !d.querySelector('#resultRoot .qa-chip.is-locked'));
  ok('결제 후 열람권 localStorage 저장(life)', !!JSON.parse(window.localStorage.getItem('gumiya_unlocks_v1') || '{}')[window.__yw.state.theme.id]);
  ok('결제 후 AI 요청 1건 이상', capturedAI.length >= 1, String(capturedAI.length));
  ok('리포트 전체 텍스트에 NaN·undefined·[object Object] 없음',
    !/NaN|undefined|\[object Object\]/.test(d.getElementById('resultRoot').textContent),
    (d.getElementById('resultRoot').textContent.match(/NaN|undefined|\[object Object\]/) || [''])[0]);

  // 2-5. 자유 질문 + XSS 문자열은 텍스트로만
  const qi = d.getElementById('qaInput');
  qi.value = '이번 달에 이사해도 될까요?';
  d.getElementById('qaForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await wait(80);
  ok('자유 질문 전송 → 답변 표시', d.getElementById('qaAnswer').textContent.indexOf('이번 달에 이사해도 될까요?') >= 0 ||
    d.getElementById('qaAnswer').textContent.length > 20);
  ok('후속 질문 칩 클릭 가능', d.querySelectorAll('[data-follow]').length >= 3);
  if (d.querySelector('[data-follow="1"]')) click(window, d.querySelector('[data-follow="1"]'));

  // 2-6. AI 요청 본문 최소화·마스킹·no-referrer
  const lastAI = capturedAI[capturedAI.length - 1];
  if (lastAI) {
    ok('AI 요청 no-referrer·credentials omit', lastAI.opts.referrerPolicy === 'no-referrer' && lastAI.opts.credentials === 'omit');
    ok('AI 본문에 이름·출생지·나이·달력·직업·고민 없음', !('name' in (lastAI.body.situation || {})) &&
      !('job' in (lastAI.body.situation || {})) && !('concern' in (lastAI.body.situation || {})) &&
      !('city' in lastAI.body.sajuSummary) && !('age' in lastAI.body.sajuSummary) &&
      !('zodiac' in lastAI.body.sajuSummary) && !('blood' in lastAI.body.sajuSummary) &&
      !('tarot' in lastAI.body.sajuSummary) && !('calendar' in lastAI.body.sajuSummary) &&
      JSON.stringify(lastAI.body).indexOf('대한민국') < 0, JSON.stringify(lastAI.body).slice(0, 300));
    ok('AI 본문 현재 상황은 연애 상태만', lastAI.body.situation && lastAI.body.situation.relation === '솔로' &&
      Object.keys(lastAI.body.situation).length === 1, JSON.stringify(lastAI.body.situation));
  } else ok('AI 요청 캡처', false);

  // 2-7. GA4 — 실제 입력(이름·생년월일·연락처)이 이용 통계로 새지 않는지
  {
    const A = window.GumiyaAnalytics;
    ok('GA4 모듈 로드(클릭 전 과정)', !!A && Array.isArray(A.getQueue()) && typeof A.allowedParams === 'function');
    const names = A.getQueue().map((e) => e.name);
    ['saju_calculate', 'theme_open', 'paywall_view', 'pay_click', 'purchase_complete'].forEach((n) => {
      ok('GA4 퍼널 이벤트 기록: ' + n, names.indexOf(n) >= 0, names.join(','));
    });
    const paramsText = JSON.stringify(A.getQueue().map((e) => e.params));
    ok('GA4 이벤트에 이름·생년월일·연락처·이메일 없음', !/1993|4643|010-|@/.test(paramsText), paramsText.slice(0, 240));
    ok('GA4 이벤트 파라미터 키가 허용 목록 안', A.getQueue().every((e) => Object.keys(e.params).every((k) => A.allowedParams().indexOf(k) >= 0)));
    ok('GA4 측정 ID 없으면 전 과정 gtag 요청 없음', !window.dataLayer && !d.querySelector('script[src*="googletagmanager"]'));
  }

  // 2-8. 보관함 렌더
  click(window, d.getElementById('saveBtn'));
  click(window, d.querySelector('.nav-btn[data-tab="saved"]'));
  await wait(30);
  ok('보관함 저장·렌더', d.getElementById('savedList').textContent.indexOf(window.__yw.state.theme.title) >= 0);
  dom.window.close();

  /* ================= 2-b. /go → 테마별 맞춤 진입(재회운·금전운) ================= */
  {
    const domT = loadPage('index.html', '?theme=reunion', { gumiya_shrine_v1: '1' });
    const w = domT.window, dd = w.document;
    await wait(450);
    ok('?theme=reunion: 인트로 건너뛰고 테마 진입', dd.getElementById('shrineIntro').hidden === true &&
      dd.getElementById('saju').hidden === false && dd.getElementById('themeEntry').hidden === false);
    ok('?theme=reunion: 재회운 맞춤 제목·설명', dd.getElementById('themeEntry').textContent.indexOf('다시 연락 올까') >= 0 &&
      dd.getElementById('themeEntry').textContent.indexOf('재회운') >= 0);
    ok('?theme=reunion: 상대 생년월일 칸 노출·맞춤 안내', dd.getElementById('partnerRow').hidden === false &&
      dd.getElementById('partnerLabel').textContent.indexOf('그 사람') >= 0);
    ok('?theme=reunion: 버튼·제목 맞춤', dd.getElementById('calcBtn').textContent === '재회운 보기 · 무료' &&
      dd.getElementById('calcTitle').textContent.indexOf('재회사주') >= 0, dd.getElementById('calcBtn').textContent);
    ok('?theme=reunion: 홈 히어로·운세 목록은 theme-mode로 숨김', dd.body.classList.contains('theme-mode'));
    change(w, dd.getElementById('birthDate'), '1993-10-22');
    dd.getElementById('birthTime').value = '08:00';
    dd.getElementById('partnerDate').value = '1992-03-04';
    dd.getElementById('sajuForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await wait(350);
    ok('재회운 제출 → 재회운 결과 하나만', dd.getElementById('view-result').classList.contains('active') &&
      !!dd.querySelector('.theme-result[data-theme-result="reunion"]') &&
      dd.querySelector('.result-title').textContent.indexOf('재회') >= 0 && OTHER_SECTIONS.every((id) => !dd.getElementById(id)));
    ok('재회운 결과: 상대 일간·일주 한 줄', !!dd.querySelector('.result-partner') &&
      dd.querySelector('.result-partner').textContent.indexOf('일간') >= 0 &&
      dd.querySelector('.result-partner').textContent.indexOf('일주') >= 0);
    ok('재회운 결과: 3장에 상대 사주 반영', w.__yw.state.reading.chapters[2].body.join(' ').indexOf('상대의 일간') >= 0);
    ok('재회운 결과: 상대를 넣으면 궁합 점수 카드', (function () {
      const cs = dd.getElementById('compatScore');
      const e = w.GumiyaContent.compatReading(w.__yw.state.saju, w.__yw.state.partner, 'love', '', '');
      return !!cs && Number(cs.getAttribute('data-compat-score')) === e.score &&
        cs.textContent.indexOf('점') >= 0 && cs.textContent.indexOf(e.grade) >= 0;
    })(), dd.getElementById('compatScore') && dd.getElementById('compatScore').textContent);
    ok('재회운 결과: 테마 질문·티저·캐릭터', dd.getElementById('resultRoot').textContent.indexOf('은비호') >= 0);
    domT.window.close();

    const domW = loadPage('index.html', '?theme=wealth', { gumiya_shrine_v1: '1' });
    const ww = domW.window, dw = ww.document;
    await wait(400);
    ok('?theme=wealth: 금전운 맞춤 진입·상대 칸 숨김', dw.getElementById('themeEntry').textContent.indexOf('내 돈은 어디로') >= 0 &&
      dw.getElementById('partnerRow').hidden === true && dw.getElementById('calcBtn').textContent === '금전운 보기 · 무료');
    dw.getElementById('birthDate').value = '1993-10-22';
    dw.getElementById('birthTime').value = '08:00';
    dw.getElementById('sajuForm').dispatchEvent(new ww.Event('submit', { bubbles: true, cancelable: true }));
    await wait(350);
    ok('금전운 제출 → 금전운 결과 하나만', !!dw.querySelector('.theme-result[data-theme-result="wealth"]') &&
      OTHER_SECTIONS.every((id) => !dw.getElementById(id)) &&
      dw.getElementById('resultRoot').textContent.indexOf('금전운') < 0); // 제목은 '금여우의 재물 흐름'
    domW.window.close();
  }

  /* ================= 3. XSS — 입력·localStorage ================= */
  {
    const dom2 = loadPage('index.html', '', {
      gumiya_shrine_v1: '1',
      gumiya_saved: JSON.stringify([{ id: 'reunion', title: '<img src=x onerror="window.__xss=1">', date: '1993-10-22', time: '08:00', gender: '여', char: 'eunbi', at: 1 }]),
      gumiya_context_v1: JSON.stringify({ v: 1, saju: null, readings: [], qa: [{ q: '<svg onload="window.__xss=2">', a: '<img src=x onerror="window.__xss=3">', themeId: 'reunion' }] })
    });
    const w = dom2.window, dd = w.document;
    await wait(350);
    click(w, dd.querySelector('.nav-btn[data-tab="saved"]'));
    await wait(30);
    ok('보관함 localStorage XSS 무력화', w.__xss === undefined && !dd.querySelector('#savedList img[src="x"]') &&
      dd.getElementById('savedList').textContent.indexOf('<img src=x') >= 0);

    // 질문 입력에 HTML을 넣고 계산 → innerHTML 어디에도 주입되지 않음
    change(w, dd.getElementById('birthDate'), '1993-10-22');
    dd.getElementById('birthTime').value = '08:00';
    dd.getElementById('timeUnknown').checked = false;
    dd.getElementById('sajuForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await wait(320);
    // 잠금 테마 → 간단히 질문은 잠금이므로 결제 후 직접 질문으로 검사
    if (dd.getElementById('unlockBtn')) {
      click(w, dd.getElementById('unlockBtn'));
      await wait(60);
      if (dd.getElementById('payCta')) click(w, dd.getElementById('payCta'));
      await wait(200);
    }
    const qi = dd.getElementById('qaInput');
    qi.value = '<img src=x onerror="window.__xss=4"><svg onload="window.__xss=5">이직';
    dd.getElementById('qaForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await wait(120);
    ok('사용자 질문 XSS 무력화', w.__xss === undefined && !dd.querySelector('#qaAnswer img[src="x"]') && !dd.querySelector('#qaAnswer svg[onload]'));
    ok('사용자 질문은 텍스트로 보존', dd.getElementById('qaAnswer').textContent.indexOf('<img src=x') >= 0);
    dom2.window.close();
  }

  /* ================= 4. XSS — URL 파라미터 ================= */
  {
    const dom3 = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=%3Cimg%20src%3Dx%20onerror%3Dwindow.__xss%3D6%3E', { gumiya_shrine_v1: '1' });
    const w = dom3.window, dd = w.document;
    await wait(450);
    ok('URL id 파라미터 XSS 무력화', w.__xss === undefined && !dd.querySelector('img[src="x"]') && !!dd.getElementById('resultRoot'));
    ok('URL id에 없는 테마 → 기본 평생운으로 안전하게', w.__yw.state.theme.id === 'life');
    dom3.window.close();
  }

  /* ================= 5. AI 마스킹 단위 검증 ================= */
  {
    const dom4 = loadPage('index.html', '', { gumiya_shrine_v1: '1' });
    const w = dom4.window, dd = w.document;
    await wait(300);
    change(w, dd.getElementById('birthDate'), '1993-10-22');
    dd.getElementById('birthTime').value = '08:00';
    dd.getElementById('timeUnknown').checked = false;
    dd.getElementById('sajuForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await wait(320);
    const sent = [];
    w.fetch = function (url, opts) { if (String(url).indexOf('/api/interpret') >= 0) sent.push(JSON.parse(opts.body)); return Promise.resolve({ ok: false, json: async () => null }); };
    const ub = dd.getElementById('unlockBtn');
    if (ub) { click(w, ub); await wait(60); const c = dd.getElementById('payCta'); if (c) click(w, c); await wait(180); }
    const qi = dd.getElementById('qaInput');
    qi.value = '유진 test@example.com 010-1234-5678로 연락해줘';
    dd.getElementById('qaForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await wait(120);
    const body = sent[sent.length - 1];
    ok('질문 문장 이메일·전화 마스킹', !!body && body.question.indexOf('유진') >= 0 &&
      body.question.indexOf('test@example.com') < 0 && body.question.indexOf('010-1234-5678') < 0 &&
      body.question.indexOf('[이메일]') >= 0 && body.question.indexOf('[연락처]') >= 0, body && body.question);
    ok('AI 요청에 출생지·달력·나이 없음', !!body && !('city' in body.sajuSummary) && !('calendar' in body.sajuSummary) &&
      !('age' in body.sajuSummary));
    dom4.window.close();
  }

  await wait(80);
  ok('unhandled promise rejection 0', rejections.length === 0, rejections.slice(0, 2).join(' | '));
  ok('전체 런타임 오류 0', errors.length === 0, errors.slice(0, 3).join(' | '));

  console.log('');
  if (fails.length) { console.log('실패:'); fails.forEach((f) => console.log('  ✗ ' + f)); }
  console.log(`결과: ${pass} 통과 / ${fail} 실패`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
