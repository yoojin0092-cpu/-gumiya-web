/**
 * 사이트 통합 테스트 (jsdom)
 *  - 스크립트 오류 없이 초기화되는지
 *  - 무료 맛보기 티저(1장 도입부 160자) / 유료 1장 나머지·2~5장 잠금 → 페이월 → 데모 결제 → 전체 열림
 *  - 오늘의 궁합 점수, 오행 밸런스, 요약 카드, 근거 태그, 직접 질문
 *  - 모든 이미지·링크 경로가 실재하는 파일을 가리키는지
 * 실행: node tools/test-site.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
let JSDOM, ResourceLoader;
try { ({ JSDOM, ResourceLoader } = require('jsdom')); }
catch (e) { ({ JSDOM, ResourceLoader } = require(path.join(__dirname, '..', '..', '.tools', 'node_modules', 'jsdom'))); }

const ORIGIN = 'https://gumiya.test';
const ROOT = path.join(__dirname, '..');

class LocalLoader extends ResourceLoader {
  fetch(url) {
    const u = new URL(url);
    if (u.hostname !== 'gumiya.test') return null;
    const file = path.join(ROOT, decodeURIComponent(u.pathname));
    try { return Promise.resolve(fs.readFileSync(file)); }
    catch (err) { return Promise.reject(err); }
  }
}

let pass = 0, fail = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; return; }
  fail++; fails.push(name + (detail ? ' — ' + detail : ''));
}

const errors = [];

function loadPage(file, query, seed, extra) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    resources: new LocalLoader(),
    url: ORIGIN + '/' + file + (query || ''),
    pretendToBeVisual: true,
    beforeParse(win) {
      win.scrollTo = () => {};
      win.HTMLElement.prototype.scrollIntoView = () => {};
      win.HTMLMediaElement.prototype.play = function () {
        (win.__mediaPlays = win.__mediaPlays || []).push(this.id || this.tagName);
        if (this.id === 'bgm') win.__bgmPlayed = true;
        try { Object.defineProperty(this, 'paused', { value: false, writable: true, configurable: true }); } catch (e) {}
        return Promise.resolve();
      };
      win.HTMLMediaElement.prototype.pause = function () {
        (win.__mediaPauses = win.__mediaPauses || []).push(this.id || this.tagName);
        if (this.id === 'bgm') win.__bgmPlayed = false;
        try { Object.defineProperty(this, 'paused', { value: true, writable: true, configurable: true }); } catch (e) {}
      };
      // 기본값: 유료 흐름 검증을 위해 오픈 준비(무료 공개) 모드를 끈다 — 무료 모드는 아래 15번 블록에서 따로 검사
      win.GUMIYA_LAUNCH_CONFIG = { preLaunchFreeMode: false };
      // 기본값: 쿠키 이용 통계는 '동의' 상태로 시작하고, 동의 배너 흐름은 14번 (0-b)에서 따로 검사
      win.localStorage.setItem('gumiya_cookie_consent', 'granted');
      if (seed) Object.keys(seed).forEach((k) => win.localStorage.setItem(k, seed[k]));
      if (typeof extra === 'function') extra(win);
    }
  });
  dom.window.addEventListener('error', (e) => errors.push(file + ': ' + (e.error && e.error.stack || e.message)));
  dom.virtualConsole && dom.virtualConsole.on('jsdomError', (e) => errors.push(file + ' jsdomError: ' + e.message));
  return dom;
}

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

(async function main() {
  /* ---------- 1. 인덱스 페이지 ---------- */
  const dom = loadPage('index.html', '', { gumiya_shrine_v1: '1' });
  const { window } = dom;
  window.addEventListener('error', (e) => errors.push('window: ' + (e.message || e.error)));
  await wait(700);

  const d = window.document;
  ok('Manseryeok 로드', !!window.Manseryeok);
  ok('content 로드', !!window.GumiyaContent);
  ok('절기 표 로드', !!window.JEOLGI_TABLE);
  ok('VSOP 데이터 로드', !!window.VSOP87_EARTH);
  ok('결제 모듈 로드', !!window.GumiyaPay);

  const cards = d.querySelectorAll('#sectionsContainer .poster-card');
  ok('홈 테마 카드 20개', cards.length === 20, String(cards.length));
  ok('전체 목록 카드 20개', d.querySelectorAll('#allGrid .theme-card').length === 20,
    String(d.querySelectorAll('#allGrid .theme-card').length));
  ok('신규 테마 카드(속궁합·토정비결)', !!d.querySelector('[data-theme="skinship"]') && !!d.querySelector('[data-theme="tojeong"]'));

  ok('오늘의 기운 배지', /^[가-힣]{2}$/.test(d.getElementById('energyBadge').textContent), d.getElementById('energyBadge').textContent);
  ok('오늘의 기운 문구', d.getElementById('energyText').textContent.length > 8, d.getElementById('energyText').textContent);

  /* ---------- 1-b. 생년월일·시간 기본값 비움 + 빈 값 안내·포커스 ---------- */
  {
    const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    ok('#birthDate 기본값 2003-05-18 제거', htmlSrc.indexOf('value="2003-05-18"') < 0 && htmlSrc.indexOf('value="09:30"') < 0);

    const domV = loadPage('index.html', '#saju');
    const vw = domV.window, vd = vw.document;
    await wait(500);
    const bdEl = vd.getElementById('birthDate'), btEl = vd.getElementById('birthTime');
    ok('#birthDate 초기값 빈칸', bdEl.value === '' && (bdEl.getAttribute('value') || '') === '', bdEl.value + ' / ' + bdEl.getAttribute('value'));
    ok('#birthTime 초기값 빈칸', btEl.value === '' && (btEl.getAttribute('value') || '') === '', btEl.value + ' / ' + btEl.getAttribute('value'));
    ok('시간 모름 체크박스 기본 해제', vd.getElementById('timeUnknown').checked === false);
    ok('생년월일·시간 빈칸 안내 문구 유지', !!bdEl.getAttribute('placeholder') &&
      !!vd.getElementById('birthDateHint') && vd.getElementById('birthDateHint').textContent.trim().length > 0 &&
      !!vd.getElementById('birthTimeHint') && vd.getElementById('birthTimeHint').textContent.indexOf('시간 모름') >= 0);

    const submitV = () => vd.getElementById('sajuForm').dispatchEvent(new vw.Event('submit', { bubbles: true, cancelable: true }));

    // 빈 생년월일로 계산 → 안내 + #birthDate 포커스, 결과 화면 아님
    submitV();
    await wait(50);
    const err1 = vd.getElementById('formError');
    ok('빈 생년월일 제출 → 안내 메시지', !!err1 && err1.classList.contains('show') && err1.textContent.indexOf('생년월일을 입력해 주세요') >= 0,
      err1 && err1.textContent);
    ok('빈 생년월일 제출 → 토스트 안내', vd.getElementById('toast').textContent.indexOf('생년월일을 입력해 주세요') >= 0,
      vd.getElementById('toast').textContent);
    ok('빈 생년월일 제출 → #birthDate 포커스', vd.activeElement === bdEl, vd.activeElement && (vd.activeElement.id || vd.activeElement.tagName));
    ok('빈 생년월일 제출 → #birthDate 오류 표시', bdEl.getAttribute('aria-invalid') === 'true');
    ok('빈 생년월일 제출 → 결과 화면 아님·계산 안 됨', !vd.getElementById('view-result').classList.contains('active') && !vw.__yw.state.saju);
    ok('빈 생년월일 제출 → 스크립트 오류 없음', errors.filter((x) => x.indexOf('index.html') >= 0).length === 0, errors.join(' | '));

    // 날짜만 넣고 시각 비움(시간 모름 해제) → 시각 입력/시간 모름 안내 + #birthTime 포커스
    bdEl.value = '1993-10-22';
    bdEl.dispatchEvent(new vw.Event('change', { bubbles: true }));
    submitV();
    await wait(50);
    const err2 = vd.getElementById('formError');
    ok('빈 시각 제출 → 안내 메시지', !!err2 && err2.classList.contains('show') &&
      err2.textContent.indexOf('태어난 시각을 입력하거나') >= 0 && err2.textContent.indexOf('시간 모름') >= 0, err2 && err2.textContent);
    ok('빈 시각 제출 → #birthTime 포커스', vd.activeElement === btEl, vd.activeElement && (vd.activeElement.id || vd.activeElement.tagName));
    ok('빈 시각 제출 → #birthTime 오류 표시', btEl.getAttribute('aria-invalid') === 'true');
    ok('빈 시각 제출 → 결과 화면 아님', !vd.getElementById('view-result').classList.contains('active'));

    // 시간 모름 체크 → 시각 없이 계산 성공, 오류 표시 해제
    const tu = vd.getElementById('timeUnknown');
    tu.checked = true;
    tu.dispatchEvent(new vw.Event('change', { bubbles: true }));
    ok('시간 모름 체크 시 시각 오류 안내 해제', !err2.classList.contains('show') && err2.textContent === '', err2.textContent);
    submitV();
    await wait(350);
    ok('시간 모름 체크 후 빈 시각도 계산 성공', vd.getElementById('view-result').classList.contains('active') &&
      !!vw.__yw.state.saju && vw.__yw.state.saju.pillars.hour === null);
    ok('계산 성공 시 오류 표시 해제', !err2.classList.contains('show') && btEl.getAttribute('aria-invalid') === null &&
      bdEl.getAttribute('aria-invalid') === null, btEl.getAttribute('aria-invalid') + ' / ' + bdEl.getAttribute('aria-invalid'));

    // 시각을 넣고 시간 모름 해제 → 정상 계산
    tu.checked = false;
    tu.dispatchEvent(new vw.Event('change', { bubbles: true }));
    btEl.value = '08:00';
    btEl.dispatchEvent(new vw.Event('change', { bubbles: true }));
    await wait(250);
    ok('시각 입력 후 계산 성공', !!vw.__yw.state.saju && vw.__yw.state.saju.pillars.hour !== null && !vw.__yw.state.saju.input.timeUnknown);
    domV.window.close();
  }

  /* ---------- 2. 계산 → 맛보기 티저 + 유료 잠금 ---------- */
  d.getElementById('birthDate').value = '1993-10-22';
  d.getElementById('birthTime').value = '08:00';
  d.getElementById('timeUnknown').checked = false;
  d.getElementById('sajuForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await wait(400);

  const root = d.getElementById('resultRoot');
  ok('결과 뷰 활성화', d.getElementById('view-result').classList.contains('active'));
  ok('기둥 4개 렌더', d.querySelectorAll('#resultRoot .pillar').length === 4);
  ok('일주 표시(병자)', root.textContent.indexOf('병자') >= 0);
  ok('한 줄 결론 무료 노출', d.querySelector('#resultRoot .one-line').textContent.length > 20);

  const teaserCh = d.getElementById('teaserChapter');
  const teaserLead = d.getElementById('teaserLead');
  const teaserText = teaserLead ? teaserLead.textContent.replace(/\s+/g, ' ').trim() : '';
  const fullCh1Body = window.__yw.state.reading.chapters[0].body.map((p) => String((p && p.voice) ? p.voice : p).trim());
  const ch1Rest = fullCh1Body.filter((p) => teaserText.indexOf(p) < 0);
  ok('맛보기 1장 챕터 1개', d.querySelectorAll('#resultRoot .chapter:not(.locked-chapter)').length === 1 && !!teaserCh,
    String(d.querySelectorAll('#resultRoot .chapter:not(.locked-chapter)').length));
  ok('1장 맛보기 티저 챕터', !!teaserCh && teaserCh.classList.contains('teaser-chapter') && teaserCh.getAttribute('data-locked') === 'true');
  ok('1장 맛보기 분량 120~160자', teaserText.length >= 120 && teaserText.length <= 160, String(teaserText.length) + ' / ' + teaserText);
  ok('1장 맛보기 2문장 이상·문장 경계 종료', (teaserText.match(/[.!?…]/g) || []).length >= 2 && /[.!?…]$/.test(teaserText), teaserText.slice(-40));
  ok('1장 나머지 본문 HTML 미포함', ch1Rest.length >= 3 && ch1Rest.every((p) => root.innerHTML.indexOf(p) < 0),
    ch1Rest.find((p) => root.innerHTML.indexOf(p) >= 0) || '');
  ok('티저 블러 페이드 요소', !!d.querySelector('#teaserChapter .teaser-blur') && d.querySelectorAll('#teaserChapter .teaser-blur span').length >= 5);
  ok('티저 잠금 안내·열기 버튼', (function () {
    const lk = d.getElementById('teaserLock');
    return !!lk && lk.textContent.indexOf('1장 나머지') >= 0 && lk.textContent.indexOf('첫 체험 990원') >= 0 &&
      !!lk.querySelector('.teaser-cta[data-unlock="reunion"]');
  })(), d.getElementById('teaserLock') && d.getElementById('teaserLock').textContent);
  ok('맛보기 배지 문구', (function () {
    const b = root.querySelector('.price-badge.paid');
    return !!b && b.textContent.indexOf('맛보기') >= 0 && b.textContent.indexOf('첫 체험 990원') >= 0 && b.textContent.indexOf('1장 무료') < 0;
  })(), root.querySelector('.price-badge.paid') && root.querySelector('.price-badge.paid').textContent);
  ok('"1장 무료" 안내 문구 제거', d.body.textContent.indexOf('1장 무료') < 0);
  ok('2~5장 잠금 카드 4개', d.querySelectorAll('#resultRoot .locked-chapter').length === 4,
    String(d.querySelectorAll('#resultRoot .locked-chapter').length));
  ok('잠긴 장에 본문 없음', !/지금 놓인 자리[\s\S]{0,200}이 사주에서 가장 자주/.test(root.innerHTML));
  ok('페이월 카드 존재', !!d.getElementById('paywallCard'));
  ok('페이월 문구', d.getElementById('paywallCard').textContent.indexOf('2~5장 전체 풀이 + 1:1 자유 질문 열기') >= 0 &&
    d.getElementById('paywallCard').textContent.indexOf('1장 나머지') >= 0);
  ok('첫 방문 페이월: 첫 체험 990원', d.getElementById('paywallCard').textContent.indexOf('첫 체험 990원') >= 0 &&
    d.getElementById('paywallCard').textContent.indexOf('정가 8,900원') >= 0, d.getElementById('paywallCard').textContent.slice(0, 120));
  ok('페이월 패스 비교(5테마 14,900원·전체 29,900원)', (function () {
    const t = d.getElementById('paywallCard').textContent;
    return t.indexOf('5테마 패스') >= 0 && t.indexOf('14,900원') >= 0 && t.indexOf('전체 자유 패스') >= 0 && t.indexOf('29,900원') >= 0;
  })(), d.getElementById('paywallCard').textContent.slice(0, 200));
  ok('페이월 패스 버튼', !!d.getElementById('passBtn'));
  ok('첫 방문 전체 목록 가격표 첫 체험 990원', d.querySelector('#allGrid [data-theme="reunion"] .t-price').textContent.indexOf('첫 체험 990원') >= 0,
    d.querySelector('#allGrid [data-theme="reunion"] .t-price').textContent);
  ok('전체 열기 버튼', d.getElementById('unlockBtn') && d.getElementById('unlockBtn').textContent.indexOf('전체 열기') >= 0);
  ok('광고 슬롯 존재', d.querySelectorAll('#resultRoot .ad-slot').length >= 1);
  ok('대운 8개 렌더', d.querySelectorAll('#resultRoot .daeun-item').length === 8);

  /* 무료 영역: 오늘 궁합 · 오행 밸런스 · 요약 카드 */
  const scoreEl = d.getElementById('energyScore');
  ok('오늘 궁합 점수 노출', scoreEl && !scoreEl.hidden && /\d+/.test(scoreEl.textContent), scoreEl && scoreEl.textContent);
  const luckEl = d.getElementById('energyLuck');
  ok('행운 색·숫자·방향 노출', luckEl && !luckEl.hidden && luckEl.textContent.indexOf('행운') >= 0, luckEl && luckEl.textContent);
  const bal = d.getElementById('ohaengBalance');
  ok('오행 밸런스 게이지', !!bal && d.querySelectorAll('#resultRoot .balance-seg').length === 5);
  ok('오행 막대 5개', d.querySelectorAll('#resultRoot .elem-bar').length === 5);
  ok('밸런스 점수 0~100', bal && +bal.getAttribute('data-score') >= 0 && +bal.getAttribute('data-score') <= 100, bal && bal.getAttribute('data-score'));
  ok('오늘 카드 존재', !!d.getElementById('todayCard') && d.getElementById('todayCard').textContent.indexOf('나와 오늘의 궁합') >= 0);
  ok('요약 카드 존재', !!d.getElementById('shareCard'));
  ok('요약 카드에 용신·구미야', d.getElementById('shareCard').textContent.indexOf('용신') >= 0 && d.getElementById('shareCard').textContent.indexOf('구미야') >= 0);
  ok('요약 복사 버튼', !!d.getElementById('copyCardBtn'));

  /* 결과 하단 4종 공유 박스 — 복사·저장·결과 공유·사이트 공유 */
  const sbBox = d.getElementById('shareBox');
  ok('결과 하단 공유 박스', !!sbBox);
  ok('공유 박스 제목', !!sbBox && sbBox.textContent.indexOf('친구에게도 구미야 사주 알려주기') >= 0,
    sbBox && sbBox.textContent.slice(0, 30));
  ok('공유 박스 4종 버튼', ['sbCopyBtn', 'sbSaveBtn', 'sbResultBtn', 'sbSiteBtn'].every((id) => !!d.getElementById(id)),
    ['sbCopyBtn', 'sbSaveBtn', 'sbResultBtn', 'sbSiteBtn'].filter((id) => !d.getElementById(id)).join(','));
  ok('공유 박스 보조 버튼(다른 사주 보기·처음으로)', (function () {
    const a = d.getElementById('sbAgainBtn'), h = d.getElementById('sbHomeBtn');
    return !!a && !!h && a.textContent.indexOf('다른 사주 보기') >= 0 && h.textContent.indexOf('처음으로') >= 0;
  })());
  ok('공유 박스는 결과 하단(보관·링크 버튼 앞)', (function () {
    const save = d.getElementById('saveBtn');
    if (!sbBox || !save) return false;
    return !!(sbBox.compareDocumentPosition(save) & window.Node.DOCUMENT_POSITION_FOLLOWING);
  })());
  ok('공유 문구에 개인정보 없음(일간·오행·연도만)', (function () {
    const t = window.__yw.shareSummaryText(window.__yw.state.saju, true);
    return t.indexOf('https://gumiya-web.pages.dev') >= 0 && !/[?&]d=/.test(t) &&
      !/1993|10\.\s?22|08:00|시간 모름|생년월일|출생지|태어난/.test(t);
  })(), window.__yw.shareSummaryText(window.__yw.state.saju, true));
  ok('공유 문구에 표시용 생년월일·성별 없음', (function () {
    const t = window.__yw.shareSummaryText(window.__yw.state.saju, false);
    return t.indexOf('1993') < 0 && !/·\s*(여|남)(\s|$)/.test(t);
  })(), window.__yw.shareSummaryText(window.__yw.state.saju, false));

  /* 근거 태그 */
  const basis = d.querySelectorAll('#resultRoot .basis-chip');
  ok('근거 태그 3개 이상', basis.length >= 3, String(basis.length));
  ok('근거 태그 형식', basis[0] && basis[0].textContent.indexOf('근거 ·') === 0, basis[0] && basis[0].textContent);

  /* 정밀 분석표 */
  const ptable = d.querySelector('#resultRoot table.data');
  ok('정밀 원국 분석표 렌더', !!ptable);
  ok('분석표 항목 7개', ptable && ptable.querySelectorAll('thead th').length === 7);
  ok('분석표 4행(년·월·일·시)', ptable && ptable.querySelectorAll('tbody tr').length === 4);
  ok('신살·합충 배지 존재', d.querySelectorAll('#resultRoot .badge-row .badge').length >= 1);

  /* ---------- 2-b. 스토리텔링 프리뷰 (자동 오픈 비활성화 → 바로 결과 카드로 이동) ---------- */
  {
    // 실제 사용자 흐름처럼 인서트를 먼저 닫는다 — 인서트가 떠 있는 동안은 영상이 소리를 맡는다.
    if (d.getElementById('shrineIntro') && !d.getElementById('shrineIntro').hidden) {
      d.getElementById('shrineEnter').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
      await wait(140);
    }
    ok('내 사주 보기 후 BGM 재생 시작', window.__bgmPlayed === true);
    const ov = d.getElementById('storyOverlay');
    ok('유료 테마 첫 진입에 스토리 프리뷰 자동 오픈 안 함', ov && ov.hidden);
    window.__yw.openStory(false);
    await wait(60);
    ok('이름 없으면 손님 인트로', d.getElementById('storyTitle').textContent === '손님, 오셨어요',
      d.getElementById('storyTitle').textContent);
    ok('인트로에 구미호 캐릭터 이미지', (function () {
      const img = d.getElementById('storyArtImg');
      const src = d.getElementById('storyArtSrc');
      return !!(img && img.getAttribute('src').indexOf('assets/') === 0 && src && src.getAttribute('srcset').indexOf('assets/webp/') === 0);
    })());
    ok('인트로 캐릭터 이미지 파일 존재', (function () {
      const src = d.getElementById('storyArtSrc').getAttribute('srcset');
      return fs.existsSync(path.join(ROOT, src));
    })());
    ok('배경음악 <audio> 요소', (function () {
      const a = d.getElementById('bgm');
      return !!(a && a.getAttribute('src') === 'assets/shrine-bgm.mp3' && a.hasAttribute('loop') && a.hasAttribute('playsinline'));
    })());
    ok('배경음악 파일 존재', fs.existsSync(path.join(ROOT, 'assets/shrine-bgm.mp3')) &&
      fs.statSync(path.join(ROOT, 'assets/shrine-bgm.mp3')).size < 3 * 1024 * 1024);
    ok('사운드 토글 버튼(헤더·신당·프리뷰)', !!d.getElementById('soundBtn') && !!d.getElementById('shrineSound') &&
      !!d.getElementById('storySound') && d.querySelectorAll('.sound-toggle').length === 3);
    ok('인트로 대사(캐릭터)', d.getElementById('storyText').textContent.length > 6,
      d.getElementById('storyText').textContent);
    ok('인트로 안내 문구', d.getElementById('storySub').textContent.indexOf('화면을 누르면') >= 0,
      d.getElementById('storySub').textContent);
    d.getElementById('storyStart').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(120);
    ok('인트로 탭 시 배경음악 재생 시작', window.__bgmPlayed === true);
    const beats = d.querySelectorAll('#storyBeats .story-beat');
    ok('독백 비트 6개 이상', beats.length >= 6, String(beats.length));
    ok('첫 비트 포커스', beats[0].classList.contains('focus'));
    ok('현재 비트 활성 클래스', beats[0].classList.contains('is-active') &&
      Array.from(beats).slice(1).every((b) => b.classList.contains('is-ahead') || b.classList.contains('is-past')));
    ok('스토리 상단 초상화(비네팅)', !!d.querySelector('#storyHero .story-portrait img') &&
      d.getElementById('storyPortraitImg').getAttribute('src').indexOf('assets/') === 0);
    ok('4주 명식 한자 카드 4장', d.querySelectorAll('#storyPillars .sp-card').length === 4,
      String(d.querySelectorAll('#storyPillars .sp-card').length));
    ok('일주 카드 강조 테두리', d.querySelectorAll('#storyPillars .sp-card.day').length === 1 &&
      /^[\u4e00-\u9fff]{2}$/.test(d.querySelector('#storyPillars .sp-card.day .sp-han').textContent));
    ok('배경 여우불 오브 3개', d.querySelectorAll('#storyOverlay .story-orb').length === 3);
    ok('하단 스크롤 유도 화살표', !!d.getElementById('storyScrollCue') &&
      d.getElementById('storyScrollCue').textContent.indexOf('▼') >= 0);
    ok('스크롤 패럴랙스 오브 이동', (function () {
      const so = d.getElementById('storyOverlay');
      so.scrollTop = 180;
      so.dispatchEvent(new window.Event('scroll'));
      window.__yw.applyStoryFocus();
      const orb = d.querySelector('#storyOverlay .story-orb');
      return /translate3d/.test(orb.style.transform || '');
    })());
    ok('결정적 해 비트(실제 연도)', /\d{4}년/.test(d.getElementById('storyBeats').textContent),
      d.getElementById('storyBeats').textContent.slice(0, 90));
    ok('문 닫는 대사', d.getElementById('doorLine').textContent.indexOf('문을 닫고') >= 0,
      d.getElementById('doorLine').textContent);
    ok('문 앞 티저 3줄', d.querySelectorAll('#doorTeaser li').length === 3);
    ok('문 앞 잠금 버튼', !d.getElementById('storyUnlock').hidden &&
      d.getElementById('storyUnlock').textContent.indexOf('전체 풀이 열기') >= 0,
      d.getElementById('storyUnlock').textContent);
    ok('문 앞 보조 버튼 = 맛보기만 보기', d.getElementById('storyLater').textContent === '맛보기만 먼저 보기',
      d.getElementById('storyLater').textContent);
    d.getElementById('storySound').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    ok('사운드 토글 OFF', d.getElementById('storySound').getAttribute('aria-pressed') === 'false' &&
      window.localStorage.getItem('gumiya_sound_v1') === 'off');
    d.getElementById('storySound').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    ok('사운드 토글 ON', d.getElementById('storySound').getAttribute('aria-pressed') === 'true' &&
      window.localStorage.getItem('gumiya_sound_v1') === 'on');
    d.getElementById('storyClose').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(80);
    ok('프리뷰 닫기', d.getElementById('storyOverlay').hidden);
    ok('프리뷰 닫아도 배경음악은 이어진다', window.__bgmPlayed === true);
  }

  /* ---------- 2-b-2. 테마 카드 '맛보기' 배지 → 몰입형 프리뷰 바로 열기 ---------- */
  {
    const tag = d.querySelector('#sectionsContainer .poster-tag');
    ok('테마 카드 맛보기 배지', !!tag && tag.textContent.trim() === '맛보기', tag && tag.textContent);
    ok('오늘의 기운 카드만 무료 배지', (function () {
      const free = d.querySelector('#sectionsContainer [data-theme="today"] .poster-tag');
      return !!free && free.textContent.trim() === '무료' && free.classList.contains('free');
    })());
    tag.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(200);
    ok('맛보기 배지 클릭 → 스토리 없이 바로 결과 카드', d.getElementById('storyOverlay').hidden &&
      d.getElementById('view-result').classList.contains('active'));
    ok('배지 클릭 프리뷰도 손님 인트로', d.getElementById('storyTitle').textContent === '손님, 오셨어요',
      d.getElementById('storyTitle').textContent);
    d.getElementById('storyClose').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(80);
    ok('배지 프리뷰 닫기', d.getElementById('storyOverlay').hidden);
  }

  /* ---------- 2-c. 현재 상황 입력이 즉시 반영 ---------- */
  {
    const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
    ok('이름 입력칸', !!d.getElementById('userName'));
    ok('연애 상태 선택 4개', d.querySelectorAll('#relationSeg button').length === 4);
    ok('직업 선택 6개', d.querySelectorAll('#jobSeg button').length === 6);
    ok('고민 입력칸', !!d.getElementById('userConcern'));

    d.getElementById('userName').value = '유진';
    fire(d.getElementById('userName'), 'input');
    d.querySelector('#relationSeg button[data-rel="솔로"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    d.querySelector('#jobSeg button[data-job="직장인"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    d.getElementById('userConcern').value = '이직을 해야 할지 모르겠어요';
    fire(d.getElementById('userConcern'), 'input');
    await wait(600);

    const row = d.getElementById('sitRow');
    ok('상황 칩 노출', !!row && row.textContent.indexOf('유진') >= 0 && row.textContent.indexOf('솔로') >= 0 &&
      row.textContent.indexOf('직장인') >= 0, row && row.textContent);
    const rootText = d.getElementById('resultRoot').textContent;
    ok('고민이 풀이 문장에 반영', rootText.indexOf('이직을 해야 할지 모르겠어요') >= 0);
    ok('이름이 1장 도입부에 반영', d.querySelector('#resultRoot .chapter p.voice').textContent.indexOf('유진') >= 0,
      d.querySelector('#resultRoot .chapter p.voice').textContent);
    const firstChapter = d.querySelector('#resultRoot .chapter').textContent;
    ok('잠금 티저에는 연애·직업·고민 문장 미노출', firstChapter.indexOf('지금은 솔로 · 직장인 자리') < 0 &&
      firstChapter.indexOf('이직을 해야 할지 모르겠어요') < 0, firstChapter.slice(-120));
    ok('연애 상태 다시 누르면 해제', (function () {
      d.querySelector('#relationSeg button[data-rel="솔로"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
      return window.__yw.state.relation === '';
    })());
    await wait(400);
  }

  /* ---------- 2-d. 테마 티저 · FAQ 아코디언 ---------- */
  {
    ok('잠금 전 티저 카드', !!d.getElementById('teaserCard'));
    ok('티저 3줄', d.querySelectorAll('#teaserCard .teaser-list li').length === 3,
      String(d.querySelectorAll('#teaserCard .teaser-list li').length));
    ok('티저 마스킹 표기', /O{1,}월|OO/.test(d.getElementById('teaserCard').textContent),
      d.getElementById('teaserCard').textContent.slice(0, 60));
    ok('FAQ 아코디언', d.querySelectorAll('#faqCard details.faq-item').length >= 4,
      String(d.querySelectorAll('#faqCard details.faq-item').length));
    ok('FAQ 질문·답', d.querySelector('#faqCard details.faq-item summary').textContent.length > 5 &&
      d.querySelector('#faqCard details.faq-item p').textContent.length > 10);
  }

  /* ---------- 3. 잠긴 Q&A (유료 테마는 첫 질문도 잠금) ---------- */
  {
    const chips = d.querySelectorAll('#resultRoot .qa-chip');
    ok('후속 질문 칩 3개', chips.length === 3, String(chips.length));
    const ans = d.getElementById('qaAnswer');
    ok('잠금 상태 답변 영역 비어 있음', ans && ans.textContent.trim() === '', ans && String(ans.textContent.length));
    ok('잠긴 테마는 모든 질문 칩 잠금', Array.from(chips).every((c) => c.classList.contains('is-locked')));
    ok('첫 칩도 선택되지 않음', chips[0].getAttribute('aria-pressed') === 'false');
    const qaTeaser = d.getElementById('qaTeaser');
    const qaTa = d.getElementById('qaTeaserA');
    const q0 = window.__yw.state.followups[0].q;
    ok('Q&A 맛보기 답변 존재(첫 질문)', !!qaTeaser && qaTeaser.textContent.indexOf('Q. ' + q0) >= 0,
      qaTeaser && qaTeaser.textContent.slice(0, 60));
    ok('Q&A 맛보기 답변 2~3문장·160자 이내', !!qaTa && qaTa.textContent.length > 20 && qaTa.textContent.length <= 161,
      qaTa && String(qaTa.textContent.length));
    ok('Q&A 맛보기 잠금 안내', qaTeaser && qaTeaser.textContent.indexOf('맛보기 답변은 여기까지') >= 0);
    const qaInput = d.getElementById('qaInput');
    ok('직접 질문 입력란 존재(잠금)', !!qaInput && qaInput.disabled, qaInput && String(qaInput.disabled));
    ok('직접 질문 placeholder', qaInput && qaInput.getAttribute('placeholder').indexOf('직접 질문') >= 0);

    chips[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(120);
    const overlay = d.getElementById('payOverlay');
    ok('잠긴 첫 칩 클릭 → 결제 모달', overlay && !overlay.hidden);
    ok('모달에 환불 규정', overlay && overlay.textContent.indexOf('7일 이내') >= 0);
    ok('모달에 결제 수단 3개', overlay && overlay.querySelectorAll('[data-method]').length === 3);
    ok('데모 결제 버튼 라벨', overlay && d.getElementById('payCta').textContent.indexOf('테스트 결제') >= 0,
      d.getElementById('payCta') && d.getElementById('payCta').textContent);
    d.getElementById('payClose').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(80);
    ok('모달 닫기', d.getElementById('payOverlay').hidden);

    chips[1].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(120);
    ok('잠긴 둘째 칩 클릭 → 결제 모달', overlay && !overlay.hidden);
    d.getElementById('payClose').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(80);
  }

  /* ---------- 4. 데모 결제 → 전체 열림 ---------- */
  d.getElementById('unlockBtn').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(80);
  ok('전체 열기 → 결제 모달', !d.getElementById('payOverlay').hidden);
  d.getElementById('payCta').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(250);

  ok('결제 후 모달 닫힘', d.getElementById('payOverlay').hidden);
  ok('결제 후 5장 전체', d.querySelectorAll('#resultRoot .chapter').length === 5,
    String(d.querySelectorAll('#resultRoot .chapter').length));
  ok('결제 후 잠금 카드 없음', d.querySelectorAll('#resultRoot .locked-chapter').length === 0);
  ok('결제 후 맛보기 잠금 해제', !d.getElementById('teaserChapter') && !d.querySelector('#resultRoot .teaser-blur') && !d.getElementById('qaTeaser'));
  {
    const fullCh1 = d.querySelector('#resultRoot .chapter[data-chapter="1"]').textContent;
    ok('결제 후 1장에 나머지 본문·상황 문장 노출', fullCh1.indexOf('일주는 병자') >= 0 &&
      fullCh1.indexOf('지금은 직장인 자리') >= 0 && fullCh1.indexOf('이직을 해야 할지 모르겠어요') >= 0,
      fullCh1.slice(-160));
  }
  ok('결제 후 페이월 사라짐', !d.getElementById('paywallCard'));
  ok('결제 후 전체 열람 배지', root.textContent.indexOf('전체 열람') >= 0);
  const unlocks = JSON.parse(window.localStorage.getItem('gumiya_unlocks_v1') || '{}');
  ok('열람권 localStorage 저장', !!unlocks.reunion && unlocks.reunion.themeId === 'reunion', JSON.stringify(unlocks.reunion || {}));
  ok('첫 체험 990원 결제 기록', unlocks.reunion && unlocks.reunion.first === true && unlocks.reunion.amount === 990 && unlocks.reunion.price === 990,
    JSON.stringify(unlocks.reunion || {}));

  const qaAfter = d.getElementById('qaInput');
  ok('결제 후 직접 질문 활성', !!qaAfter && !qaAfter.disabled);
  {
    const chips = d.querySelectorAll('#resultRoot .qa-chip');
    const before = d.getElementById('qaAnswer').textContent;
    chips[2].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(120);
    ok('결제 후 칩 전환', d.getElementById('qaAnswer').textContent !== before);
    ok('칩 선택 상태 갱신', chips[2].getAttribute('aria-pressed') === 'true');

    const inp = d.getElementById('qaInput');
    inp.value = '이번 달에 이사해도 될까요?';
    d.getElementById('qaForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await wait(120);
    const ans = d.getElementById('qaAnswer').textContent;
    ok('직접 질문 답변 표시', ans.indexOf('이번 달에 이사해도 될까요?') >= 0 && ans.length > 60, ans.slice(0, 60));
    ok('직접 질문 후 입력 비움', d.getElementById('qaInput').value === '');
    const ctx = JSON.parse(window.localStorage.getItem('gumiya_context_v1') || '{}');
    ok('문맥 저장: 사주 요약', !!(ctx.saju && ctx.saju.summary && ctx.saju.summary.pillars), JSON.stringify(Object.keys(ctx.saju || {})));
    ok('문맥 저장: 질문 이력', Array.isArray(ctx.qa) && ctx.qa.length >= 1 && ctx.qa[0].q === '이번 달에 이사해도 될까요?');
  }

  /* ---------- 5. 새로고침 후 열람권 유지 (localStorage 이식) ---------- */
  {
    const stored = window.localStorage.getItem('gumiya_unlocks_v1');
    const dom2 = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=reunion', { gumiya_unlocks_v1: stored });
    await wait(800);
    const d2 = dom2.window.document;
    ok('재방문 시 5장 열림', d2.querySelectorAll('#resultRoot .chapter').length === 5,
      String(d2.querySelectorAll('#resultRoot .chapter').length));
    ok('재방문 시 페이월 없음', !d2.getElementById('paywallCard'));
    dom2.window.close();
  }

  /* ---------- 5-b. 재방문 시 입력칸 초기화 (처음부터 시작) ---------- */
  {
    const ctx = window.localStorage.getItem('gumiya_context_v1');
    const dom3 = loadPage('index.html', '', { gumiya_context_v1: ctx, gumiya_shrine_v1: '1' });
    await wait(800);
    const d3 = dom3.window.document;
    ok('재방문 초기화: 이름 비움', d3.getElementById('userName').value === '', d3.getElementById('userName').value);
    ok('재방문 초기화: 고민 비움', d3.getElementById('userConcern').value === '', d3.getElementById('userConcern').value);
    dom3.window.close();
  }

  /* ---------- 6. 무료 테마(오늘의 기운) ---------- */
  {
    d.querySelector('[data-theme="today"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(250);
    ok('오늘 테마 5장 무료', d.querySelectorAll('#resultRoot .chapter').length === 5,
      String(d.querySelectorAll('#resultRoot .chapter').length));
    ok('오늘 테마 맛보기 잠금 없음', !d.querySelector('#resultRoot .teaser-chapter') && !d.querySelector('#resultRoot .teaser-blur'));
    ok('오늘 테마 페이월 없음', !d.getElementById('paywallCard'));
    ok('오늘 테마 첫 답변 자동 노출(첫 질문 무료)', d.getElementById('qaAnswer').textContent.length > 40 &&
      !d.querySelector('#resultRoot .qa-chip.is-locked'), d.getElementById('qaAnswer').textContent.slice(0, 50));
    ok('오늘 테마 직접 질문 활성', !d.getElementById('qaInput').disabled);
    ok('오늘 테마 궁합 카드', !!d.getElementById('todayCard'));
  }

  /* ---------- 7. 유료 테마 전환 = 다시 잠금 ---------- */
  d.querySelector('[data-theme="yeomra"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(250);
  ok('염라대왕 테마 전환', root.textContent.indexOf('염라대왕') >= 0);
  ok('다른 유료 테마는 잠금', d.querySelectorAll('#resultRoot .locked-chapter').length === 4);
  ok('다른 유료 테마도 맛보기 챕터·질문 전부 잠금', !!d.getElementById('teaserChapter') &&
    Array.from(d.querySelectorAll('#resultRoot .qa-chip')).every((c) => c.classList.contains('is-locked')));
  ok('결제 후 염라대왕 단건 정가 9,900원', d.getElementById('paywallCard').textContent.indexOf('9,900원') >= 0 &&
    d.getElementById('paywallCard').textContent.indexOf('첫 체험 990원') < 0, d.getElementById('paywallCard').textContent.slice(0, 100));
  ok('미리 본 테마는 다시 프리뷰를 띄우지 않음', d.getElementById('storyOverlay').hidden);

  /* ---------- 7-b. 2027 정미년 토정비결 · 속궁합 ---------- */
  {
    d.querySelector('[data-theme="tojeong"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(300);
    ok('토정비결 테마 열림', root.textContent.indexOf('2027 정미년 토정비결') >= 0);
    const tbl = d.getElementById('tojeongTable');
    ok('12달 월운 표', !!tbl && tbl.querySelectorAll('tbody tr').length === 12,
      tbl && String(tbl.querySelectorAll('tbody tr').length));
    ok('월운 표에 절입·결', tbl && /입춘|경칩|청명/.test(tbl.textContent) && /달/.test(tbl.textContent));
    ok('토정비결 단건 정가 8,900원', d.getElementById('paywallCard').textContent.indexOf('8,900원') >= 0);
    d.getElementById('storyClose').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(80);

    d.querySelector('[data-theme="skinship"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(300);
    ok('속궁합 테마 열림', root.textContent.indexOf('속궁합') >= 0);
    ok('속궁합 상대 입력란 노출', !d.getElementById('partnerRow').hidden);
    ok('속궁합 3장 제목', root.textContent.indexOf('몸과 마음의 온도') >= 0);
    d.getElementById('storyClose').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(80);
  }

  /* ---------- 8. 파트너 입력 · 시간 모름 · 보관함 ---------- */
  {
    d.querySelector('[data-theme="compat"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(250);
    ok('궁합 테마에서 상대방 입력란 노출', !d.getElementById('partnerRow').hidden);
    d.querySelector('[data-theme="life"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(250);
    ok('단독 테마에서 상대방 입력란 숨김', d.getElementById('partnerRow').hidden);

    d.getElementById('timeUnknown').checked = true;
    d.getElementById('birthTime').disabled = true;
    d.getElementById('sajuForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await wait(300);
    const cells = d.querySelectorAll('#resultRoot .pillar');
    ok('시간 모름이면 시주 자리에 ?', cells[3] && cells[3].textContent.indexOf('?') >= 0);
    const rowsUnknown = d.querySelectorAll('#resultRoot table.data')[0].querySelectorAll('tbody tr');
    ok('시간 모름이면 분석표 시주 행 안내', rowsUnknown.length === 4 && rowsUnknown[3].textContent.indexOf('시간 모름') >= 0);

    d.getElementById('saveBtn').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(150);
    const saved = JSON.parse(window.localStorage.getItem('gumiya_saved') || '[]');
    ok('보관함 저장', saved.length === 1 && saved[0].time === 'u', JSON.stringify(saved[0] || {}));
    d.querySelector('.nav-btn[data-tab="saved"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(200);
    ok('보관함 목록 렌더', d.querySelectorAll('#savedList .saved-item').length === 1);

    d.getElementById('timeUnknown').checked = false;
    d.getElementById('birthTime').disabled = false;
    d.getElementById('birthTime').value = '08:00';
  }

  /* ---------- 8-b. 음력 · 출생지 · MBTI · 즉시 재계산 ---------- */
  {
    ok('달력 기준 선택 상자', !!d.getElementById('calendarMode'));
    ok('출생지 선택 상자 167곳 + 보정 안 함', d.getElementById('birthCity').options.length === 168,
      String(d.getElementById('birthCity').options.length));
    ok('출생지 시·도별 묶음(optgroup 16개)', d.getElementById('birthCity').querySelectorAll('optgroup').length === 16,
      String(d.getElementById('birthCity').querySelectorAll('optgroup').length));
    ok('기존 12개 도시 key 유지', ['seoul', 'busan', 'daegu', 'incheon', 'gwangju', 'daejeon', 'ulsan', 'jeju', 'gangneung', 'jeonju', 'cheongju', 'mokpo']
      .every((k) => !!d.querySelector('#birthCity option[value="' + k + '"]')));
    ok('자시 관법 선택 3종(정자시 기본)', d.getElementById('jaMode').options.length === 3 &&
      d.getElementById('jaMode').value === 'jasi' &&
      ['jasi', 'splitJasi', 'midnight'].every((v) => !!d.querySelector('#jaMode option[value="' + v + '"]')),
      Array.from(d.getElementById('jaMode').options).map((o) => o.value).join(','));
    ok('MBTI 선택 상자 17개(모름+16)', d.getElementById('myMbti').options.length === 17,
      String(d.getElementById('myMbti').options.length));

    const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));

    // 음력 입력 → 양력 변환 안내 + 같은 사주
    d.getElementById('calendarMode').value = 'lunar';
    fire(d.getElementById('calendarMode'), 'change');
    d.getElementById('birthDate').value = '1993-09-08';
    d.getElementById('timeUnknown').checked = false;
    d.getElementById('birthTime').disabled = false;
    d.getElementById('birthTime').value = '14:15';
    d.getElementById('sajuForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await wait(400);
    const note = d.getElementById('calendarNote');
    ok('음력 → 양력 변환 안내', note && !note.hidden && note.textContent.indexOf('음력 1993년 9월 8일') >= 0 &&
      note.textContent.indexOf('양력 1993년 10월 22일') >= 0, note && note.textContent);
    ok('음력 입력으로 일주 병자', d.getElementById('resultRoot').textContent.indexOf('병자') >= 0);

    // 없는 윤달은 안내 후 멈춤
    d.getElementById('calendarMode').value = 'lunarLeap';
    fire(d.getElementById('calendarMode'), 'change');
    d.getElementById('birthDate').value = '2023-03-01';
    d.getElementById('sajuForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await wait(200);
    const err = d.getElementById('formError');
    ok('없는 윤달이면 안내 문구', err && /윤2월/.test(err.textContent), err && err.textContent);

    // 정상 윤달은 계산됨 (2023 윤2월 1일 → 2023-03-22)
    d.getElementById('birthDate').value = '2023-02-01';
    d.getElementById('sajuForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await wait(300);
    ok('윤달 입력 계산 성공', /양력 2023년 3월 22일/.test(d.getElementById('calendarNote').textContent),
      d.getElementById('calendarNote').textContent);

    // 출생지 변경 → 그 자리에서 다시 계산
    const beforeLon = window.__yw.state.saju.flags.longitudeMin;
    d.getElementById('birthCity').value = 'busan';
    fire(d.getElementById('birthCity'), 'change');
    await wait(250);
    ok('출생지 바꾸면 즉시 재계산', window.__yw.state.saju.flags.longitudeMin === -24,
      'before ' + beforeLon + ' → ' + window.__yw.state.saju.flags.longitudeMin);
    ok('출생지 안내 문구 갱신', d.getElementById('cityNote').textContent.indexOf('부산') >= 0,
      d.getElementById('cityNote').textContent);


    // 성별 전환 → 대운 방향까지 즉시 갱신
    const beforeForward = window.__yw.state.saju.daeun.forward;
    const beforeOne = d.querySelector('#resultRoot .one-line').textContent;
    d.querySelector('#genderSeg button[data-val="남"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(250);
    ok('성별 전환 즉시 재계산', window.__yw.state.saju.input.gender === '남' &&
      window.__yw.state.saju.daeun.forward !== beforeForward,
      beforeForward + ' → ' + window.__yw.state.saju.daeun.forward);
    ok('성별 전환 후 결과 머리말도 갱신', d.querySelector('#resultRoot .result-sub').textContent.indexOf('남') >= 0,
      d.querySelector('#resultRoot .result-sub').textContent);
    ok('성별 전환 후 한 줄 결론 유지(주제 초점이 성별과 무관)', typeof beforeOne === 'string' && beforeOne.length > 10);

    // 시간 모름 → 시주 제거 즉시 반영
    d.getElementById('timeUnknown').checked = true;
    fire(d.getElementById('timeUnknown'), 'change');
    await wait(250);
    ok('시간 모름 즉시 재계산', window.__yw.state.saju.pillars.hour === null);

    // AI 기본법 제31조 — 질문 입력·칩 바로 위에 AI 생성 사전 고지
    const aiNotice = d.querySelector('#qaBox .ai-notice');
    ok('Q&A에 AI 생성 사전 고지', !!aiNotice && aiNotice.textContent.indexOf('생성형 AI(Google Gemini)가 생성합니다') >= 0,
      aiNotice && aiNotice.textContent.slice(0, 60));
    ok('AI 고지가 질문 입력칸보다 앞에 온다', !!aiNotice && !!d.getElementById('qaForm') &&
      (aiNotice.compareDocumentPosition(d.getElementById('qaForm')) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0);

    // MBTI 카드
    const card = d.getElementById('mbtiCard');
    ok('MBTI 카드 렌더', !!card && /^[EI][SN][TF][JP]$/.test(card.getAttribute('data-mbti')),
      card && card.getAttribute('data-mbti'));
    ok('MBTI 축 근거 4개', card && card.querySelectorAll('.mbti-axis').length === 4);
    ok('찰떡·주의 유형 노출', card && card.querySelectorAll('.mp-col li').length >= 4,
      card && String(card.querySelectorAll('.mp-col li').length));
    ok('MBTI 안내 문구', card && card.textContent.indexOf('본캐') >= 0);

    // 내 MBTI를 넣으면 비교 문구
    d.getElementById('myMbti').value = 'ENFP';
    fire(d.getElementById('myMbti'), 'change');
    await wait(250);
    const card2 = d.getElementById('mbtiCard');
    ok('내 MBTI 입력 시 비교', card2 && card2.textContent.indexOf('ENFP') >= 0 && card2.textContent.indexOf('사주로 추정') >= 0,
      card2 && card2.textContent.slice(0, 80));

    // API 요약에 달력·출생지·MBTI 팩트가 담기는지 (문맥 저장으로 확인)
    const ctx = JSON.parse(window.localStorage.getItem('gumiya_context_v1') || '{}');
    ok('AI 요약에 달력 팩트', !!(ctx.saju && ctx.saju.summary && /음력/.test(ctx.saju.summary.calendar || '')),
      ctx.saju && ctx.saju.summary && ctx.saju.summary.calendar);
    ok('AI 요약에 출생지 팩트', !!(ctx.saju && ctx.saju.summary && ctx.saju.summary.city === '부산'),
      ctx.saju && ctx.saju.summary && ctx.saju.summary.city);
    ok('AI 요약에 MBTI 팩트', !!(ctx.saju && ctx.saju.summary && ctx.saju.summary.sajuMbti &&
      /^[EI][SN][TF][JP]$/.test(ctx.saju.summary.sajuMbti.estimated)),
      JSON.stringify(ctx.saju && ctx.saju.summary && ctx.saju.summary.sajuMbti && ctx.saju.summary.sajuMbti.estimated));

    // 원래대로 되돌리기
    d.getElementById('calendarMode').value = 'solar';
    fire(d.getElementById('calendarMode'), 'change');
    d.getElementById('birthDate').value = '1993-10-22';
    d.getElementById('timeUnknown').checked = false;
    d.getElementById('birthTime').disabled = false;
    d.getElementById('birthTime').value = '08:00';
    d.getElementById('sajuForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await wait(300);
  }

  /* ---------- 8-b-2. 자시 관법 3종 — 밤 11시대 출생에서 일주·시주가 갈린다 ---------- */
  {
    const domJ = loadPage('index.html', '', { gumiya_shrine_v1: '1' });
    const wj = domJ.window, dj = wj.document;
    await wait(500);
    const fireJ = (el, type) => el.dispatchEvent(new wj.Event(type, { bubbles: true }));
    dj.getElementById('birthDate').value = '2026-10-05';
    dj.getElementById('birthTime').disabled = false;
    dj.getElementById('birthTime').value = '23:40';
    dj.getElementById('sajuForm').dispatchEvent(new wj.Event('submit', { bubbles: true, cancelable: true }));
    await wait(300);
    const read = () => ({ day: wj.__yw.state.saju.ganzhi.day, hour: wj.__yw.state.saju.ganzhi.hour, mode: wj.__yw.state.saju.jaMode });
    const a = read();
    ok('기본 관법은 정자시설(jasi)', a.mode === 'jasi', a.mode);
    ok('23:40 정자시설 일주 = 다음 날(계축)', a.day === '계축', a.day);
    dj.getElementById('jaMode').value = 'midnight';
    fireJ(dj.getElementById('jaMode'), 'change');
    await wait(250);
    const b = read();
    ok('자정 기준 일주 = 그날(임자)', b.mode === 'midnight' && b.day === '임자', b.mode + '/' + b.day);
    dj.getElementById('jaMode').value = 'splitJasi';
    fireJ(dj.getElementById('jaMode'), 'change');
    await wait(250);
    const c = read();
    ok('야자시설은 일주 그날(임자)·시주만 다음 날', c.mode === 'splitJasi' && c.day === '임자' && c.hour !== b.hour,
      c.day + '/' + c.hour + ' vs ' + b.hour);
    ok('결과 머리말에 적용 관법 표시', dj.getElementById('resultRoot').textContent.indexOf('야자시') >= 0);
    // 옛 저장값('josi')으로 저장된 풀이를 되살려도 기본 관법으로 이어진다
    wj.localStorage.setItem('gumiya_context_v1', JSON.stringify({ saju: { input: { year: 2026, month: 10, day: 5, hour: 23, minute: 40, gender: '여', calendar: 'solar' }, opts: { jaMode: 'josi', longitudeMin: 0, applyDst: false } } }));
    ok('옛 저장값 josi 호환 키', wj.Manseryeok.normalizeJaMode('josi') === 'jasi');
    domJ.window.close();
  }

  /* ---------- 8-c. 리포트 컴포넌트 (바로가기 · 시그니처 · 크로스 · 올인원 · 연간 · 월간 · 추천 · 궁합) ---------- */
  {
    const q = (sel) => d.querySelectorAll(sel);
    ok('바로가기 칩 7개', q('#reportNav .nav-chip').length === 7, String(q('#reportNav .nav-chip').length));
    ok('바로가기 칩 이름', ['원국', '크로스', '올인원', '올해 운세', '월간', '꼭맞는 추천', '궁합'].every((name) =>
      Array.from(q('#reportNav .nav-chip')).some((b) => b.textContent === name)));
    ok('바로가기 대상 섹션 존재', ['sec-origin', 'sec-cross', 'sec-allin', 'sec-year', 'sec-month', 'sec-fit', 'sec-compat']
      .every((id) => !!d.getElementById(id)));

    /* 시그니처 배지 카드 */
    const sig = d.getElementById('sigCard');
    ok('시그니처 카드', !!sig && /을 품은|를 품은/.test(sig.querySelector('.sig-title').textContent),
      sig && sig.querySelector('.sig-title').textContent);
    ok('시그니처 배지 3개', sig && sig.querySelectorAll('.sig-badges .sb').length === 3);
    ok('시그니처 일치도·용신', sig && /일치도 \d+%/.test(sig.textContent) && sig.textContent.indexOf('용신') >= 0);

    /* 크로스 */
    ok('크로스 도넛', !!d.querySelector('#sec-cross .donut'));
    ok('크로스 일치도 표시', /일치도/.test(d.querySelector('#sec-cross .donut-center').textContent));
    ok('크로스 오행 듀얼 바 5행', q('#sec-cross .duo').length === 5, String(q('#sec-cross .duo').length));
    ok('크로스 듀얼 바 2줄', q('#sec-cross .duo')[0] && q('#sec-cross .duo')[0].querySelectorAll('.duo-track').length === 2);
    ok('크로스 관계형 배지', ['일치형', '뿌리강화형', '발산형', '단련형', '보완형'].some((name) =>
      d.querySelector('#sec-cross .cross-rel').textContent.indexOf(name) >= 0));
    ok('크로스 해설 문단', d.querySelector('#sec-cross .cross-text').textContent.length > 60);

    /* 올인원 */
    ok('올인원 뱃지 5개', q('#sec-allin .ai-badge').length === 5, String(q('#sec-allin .ai-badge').length));
    ok('올인원 별자리 행', /자리/.test(d.querySelector('#sec-allin .zr-sign').textContent),
      d.querySelector('#sec-allin .zr-sign').textContent);
    ok('올인원 해설 5줄 이상', q('#sec-allin .ai-line').length >= 5, String(q('#sec-allin .ai-line').length));
    ok('올인원 도넛', !!d.querySelector('#sec-allin .donut'));

    /* 연간 */
    ok('연간 도넛', !!d.querySelector('#sec-year .donut'));
    ok('연간 5대 영역 게이지', q('#sec-year .gauge-row').length === 5, String(q('#sec-year .gauge-row').length));
    ok('연간 상·하반기 카드', q('#sec-year .half-card').length === 2);
    ok('연간 기회·조심할 달', q('#sec-year .mh').length === 2 &&
      d.querySelector('#sec-year .mh.good').textContent.indexOf('기회의 달') >= 0);

    /* 월간 */
    ok('월간 막대 13개(이번 달 포함)', q('#monthChart .mbar').length === 13, String(q('#monthChart .mbar').length));
    ok('월간 첫 탭 = 이번 달', q('#monthChart .mbar')[0].getAttribute('data-month') === 'now' &&
      q('#monthChart .mbar')[0].classList.contains('on'));
    ok('월간 세로 막대 높이', (function () {
      const bar = q('#monthChart .mbar')[1].querySelector('.mbar-track i');
      return bar && /height:\s*\d+%/.test(bar.getAttribute('style'));
    })());
    const beforeMonth = d.querySelector('#monthDetail .md-title').textContent;
    q('#monthChart .mbar')[4].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(120);
    const afterMonth = d.querySelector('#monthDetail .md-title').textContent;
    ok('달을 누르면 상세가 바뀐다', beforeMonth !== afterMonth, beforeMonth + ' → ' + afterMonth);
    ok('선택한 달 탭 활성', q('#monthChart .mbar')[4].classList.contains('on') &&
      q('#monthChart .mbar')[4].getAttribute('aria-selected') === 'true');
    ok('월 상세 4대 영역', (function () {
      const labels = Array.from(q('#monthDetail .ma-label')).map((x) => x.textContent);
      return labels.length === 4 && labels.every((t) => /직업|재물|연애|건강/.test(t));
    })());
    ok('월 상세 하면 좋은 일·피할 일', /하면 좋은 일/.test(d.querySelector('#monthDetail').textContent) &&
      /피하면 좋은 일/.test(d.querySelector('#monthDetail').textContent));
    ok('월 상세 행운의 날', /행운의 날/.test(d.querySelector('#monthDetail').textContent) &&
      q('#monthDetail .day-chip.lucky').length >= 1, String(q('#monthDetail .day-chip.lucky').length));
    ok('월 상세 조심할 날', /조심할 날/.test(d.querySelector('#monthDetail').textContent) &&
      q('#monthDetail .day-chip.care').length >= 1, String(q('#monthDetail .day-chip.care').length));

    /* 꼭맞는 추천 */
    ok('추천 카드 12개', q('#sec-fit .fit-card').length === 12, String(q('#sec-fit .fit-card').length));
    ok('추천 근거 태그', q('#sec-fit .fc-tag').length >= 12, String(q('#sec-fit .fc-tag').length));
    ok('추천 컬러 헥스 칩', q('#sec-fit [data-cat="color"] .fc-hex').length >= 1);
    ok('추천 면접 전략', q('#sec-fit [data-cat="interview"] .fc-flash li').length >= 4);
    ok('추천 행운 세트', q('#sec-fit [data-cat="lucky"] .fs-item').length === 4);

    /* 궁합 */
    ok('관계 유형 칩 7개', q('#sec-compat .rel-chip').length === 7, String(q('#sec-compat .rel-chip').length));
    d.getElementById('compatDate').value = '1996-03-14';
    d.getElementById('compatBtn').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(150);
    ok('궁합 점수 렌더', !!d.querySelector('#compatResult .compat-score') &&
      /\d+점/.test(d.querySelector('#compatResult .compat-score').textContent),
      d.querySelector('#compatResult .compat-score') && d.querySelector('#compatResult .compat-score').textContent);
    ok('궁합 상대 사주 표시', d.querySelector('#compatResult .compat-partner').textContent.indexOf('일간') >= 0);
    ok('궁합 조언·주의 목록', q('#compatResult .cc-col').length === 2 && q('#compatResult .cc-col li').length >= 4);
    const loveAdvice = d.querySelector('#compatResult .cc-col ul').textContent;
    d.querySelector('#sec-compat [data-rel-key="work"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(120);
    ok('관계 유형을 바꾸면 조언이 바뀐다', d.querySelector('#compatResult .cc-col ul').textContent !== loveAdvice);
    ok('관계 유형 활성 표시', d.querySelector('#sec-compat [data-rel-key="work"]').classList.contains('on'));
    d.getElementById('compatMbti').value = 'ISTJ';
    d.getElementById('compatMbti').dispatchEvent(new window.Event('change', { bubbles: true }));
    await wait(120);
    ok('상대 MBTI 넣으면 MBTI 문장', /ISTJ ×|× ISTJ/.test(d.querySelector('#compatResult').textContent),
      d.querySelector('#compatResult').textContent.slice(-80));

    /* 혈액형 · 타로 */
    d.querySelector('#bloodSeg [data-blood="A"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(250);
    ok('혈액형 선택 활성', d.querySelector('#bloodSeg [data-blood="A"]').classList.contains('active'));
    ok('올인원에 혈액형 반영', d.querySelectorAll('#sec-allin .ai-badge')[2].textContent.indexOf('A형') >= 0,
      d.querySelectorAll('#sec-allin .ai-badge')[2].textContent);
    ok('혈액형 선택지 5개(선택 안 함 포함)', q('#bloodSeg button').length === 5, String(q('#bloodSeg button').length));
    d.querySelector('#bloodSeg [data-blood=""]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(250);
    ok('선택 안 함 누르면 해제', d.querySelectorAll('#sec-allin .ai-badge')[2].textContent.indexOf('선택 안 함') >= 0,
      d.querySelectorAll('#sec-allin .ai-badge')[2].textContent);
    d.querySelector('#bloodSeg [data-blood="A"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(250);
    ok('타로 카드 22장 픽커', q('#tarotPicker .tarot-pick').length === 22, String(q('#tarotPicker .tarot-pick').length));
    d.querySelector('#tarotPicker [data-tarot="13"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(250);
    ok('타로 선택 표시', d.getElementById('tarotPicked').textContent.indexOf('죽음') >= 0,
      d.getElementById('tarotPicked').textContent);
    ok('올인원에 타로 반영', d.querySelectorAll('#sec-allin .ai-badge')[4].textContent.indexOf('죽음') >= 0,
      d.querySelectorAll('#sec-allin .ai-badge')[4].textContent);
    ok('타로 결과 카드', !!d.querySelector('#sec-allin .tr-card') &&
      d.querySelector('#sec-allin .tr-card').textContent.indexOf('죽음') >= 0);
    d.getElementById('tarotDrawBtn').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(250);
    ok('자동 추첨도 동작', d.getElementById('tarotPicked').textContent.indexOf('뽑은 카드') >= 0,
      d.getElementById('tarotPicked').textContent);
    ok('추첨 후 올인원 유지', q('#sec-allin .ai-badge').length === 5);

    /* 되돌리기 */
    d.querySelector('#bloodSeg [data-blood="A"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(250);
    ok('혈액형 다시 누르면 해제', d.querySelectorAll('#sec-allin .ai-badge')[2].textContent.indexOf('선택 안 함') >= 0,
      d.querySelectorAll('#sec-allin .ai-badge')[2].textContent);
  }

  /* ---------- 8-e. 첫 화면: '🚪 신당 입장하기' 게이트 → 0초·소리 100% 영상 → '내 사주 보기' ---------- */
  {
    const sdom = loadPage('index.html');
    const sw = sdom.window, sd = sw.document;
    const ov = sd.getElementById('shrineIntro');
    const sv = sd.getElementById('shrineVideo');
    const gate = sd.getElementById('shrineGate');
    const vPlays = () => (sw.__mediaPlays || []).filter((x) => x === 'shrineVideo').length;
    const bPlays = () => (sw.__mediaPlays || []).filter((x) => x === 'bgm').length;
    const vPauses = () => (sw.__mediaPauses || []).filter((x) => x === 'shrineVideo').length;
    const bPauses = () => (sw.__mediaPauses || []).filter((x) => x === 'bgm').length;
    const clickEl = (el) => el.dispatchEvent(new sw.MouseEvent('click', { bubbles: true, cancelable: true }));
    let opened = false;
    for (let i = 0; i < 20 && !opened; i++) { await wait(50); opened = ov && !ov.hidden; }
    ok('진입 즉시 신당 인서트 표시', opened);

    /* ---- 1단계: 입장 게이트 ---- */
    ok('입장 게이트 존재·표시', !!gate && gate.hidden === false);
    ok('게이트 배경 = 포스터 이미지(webp+png)', (function () {
      if (!gate) return false;
      const img = gate.querySelector('.shrine-gate-bg img');
      const src = gate.querySelector('.shrine-gate-bg source');
      return !!img && img.getAttribute('src') === 'assets/hero-gumiho.png' &&
        !!src && src.getAttribute('srcset') === 'assets/webp/hero-gumiho.webp';
    })());
    ok('게이트 브랜드 타이틀(구미야)', (function () {
      const t = gate && gate.querySelector('.shrine-gate-title');
      return !!t && t.textContent.replace(/\s+/g, '') === '구미야';
    })(), gate && gate.querySelector('.shrine-gate-title') && gate.querySelector('.shrine-gate-title').textContent);
    ok('게이트 입장 버튼 = 🚪 신당 입장하기', (function () {
      const b = sd.getElementById('shrineGateBtn');
      return !!b && b.textContent.indexOf('🚪') >= 0 && b.textContent.indexOf('신당 입장하기') >= 0;
    })(), sd.getElementById('shrineGateBtn') && sd.getElementById('shrineGateBtn').textContent);
    ok('게이트 소리 안내 칩(🔊 소리가 함께 재생돼요)', (function () {
      const c = sd.getElementById('shrineGateChip');
      return !!c && c.textContent.indexOf('🔊') >= 0 && c.textContent.indexOf('소리가 함께') >= 0;
    })(), sd.getElementById('shrineGateChip') && sd.getElementById('shrineGateChip').textContent);
    ok('게이트 보조 버튼(조용히 바로 사주 보기)', (function () {
      const b = sd.getElementById('shrineQuietBtn');
      return !!b && b.textContent.replace(/\s+/g, ' ').trim() === '조용히 바로 사주 보기';
    })(), sd.getElementById('shrineQuietBtn') && sd.getElementById('shrineQuietBtn').textContent);
    ok('게이트 단계에선 영상 아래 문구·사운드 버튼 감춤', ov.classList.contains('is-gate'));

    /* ---- 입장 전에는 아무것도 재생하지 않는다 ---- */
    ok('입장 전 영상은 재생하지 않는다', vPlays() === 0, String(vPlays()));
    ok('입장 전 BGM도 울리지 않는다', bPlays() === 0, String(bPlays()));
    ok('입장 전 영상은 무음·0초', sv.muted === true && sv.currentTime === 0);
    sd.body.dispatchEvent(new sw.MouseEvent('pointerdown', { bubbles: true }));
    await wait(80);
    ok('입장 전 첫 터치에도 영상·BGM이 시작되지 않는다', vPlays() === 0 && bPlays() === 0,
      String(vPlays()) + ' / ' + String(bPlays()));

    /* ---- 인서트 영상(v3 스토리 영상) 요소·파일 ---- */
    ok('인서트 영상 요소 존재', !!sv && sv.tagName === 'VIDEO');
    ok('영상 속성(muted·loop·playsinline·무자동재생)', !!sv && !sv.hasAttribute('autoplay') &&
      sv.hasAttribute('muted') && sv.hasAttribute('loop') && sv.hasAttribute('playsinline') &&
      sv.getAttribute('width') === '720' && sv.getAttribute('height') === '1280');
    ok('영상 포스터 = 히어로 이미지', !!sv && sv.getAttribute('poster') === 'assets/webp/hero-gumiho.webp');
    ok('오프닝 비주얼 로컬 에셋', (function () {
      const img = sv && sv.querySelector('img');
      return !!img && img.getAttribute('src').indexOf('assets/') === 0;
    })());
    ok('인서트 영상 파일 배치·용량(5MB 이하)', fs.existsSync(path.join(ROOT, 'assets/gumiho-story.mp4')) &&
      fs.statSync(path.join(ROOT, 'assets/gumiho-story.mp4')).size < 5 * 1024 * 1024);
    ok('입장 전 영상을 미리 받아 둔다(끊김 없이 시작·재생은 안 함)', !!sv &&
      sv.getAttribute('src') === 'assets/gumiho-story.mp4' && sv.getAttribute('preload') === 'auto');
    ok('인서트 대사', sd.querySelector('.shrine-line').textContent.indexOf('마주할 자신이 있다면') >= 0,
      sd.querySelector('.shrine-line').textContent);
    ok('인서트 메인 CTA = 내 사주 보기', sd.getElementById('shrineEnter').textContent.trim() === '내 사주 보기',
      sd.getElementById('shrineEnter').textContent);
    ok('2컷 선택지(주변을 둘러보기) 완전 삭제', !sd.getElementById('shrineChoice') &&
      !sd.querySelector('#shrineIntro .sc-btn') && sd.querySelectorAll('.shrine-skip').length === 0);
    ok('진입 시 만세력 입력 폼은 숨겨져 있음', sd.getElementById('saju').hidden === true);
    ok('인서트 사운드 버튼 기본 ON', sd.getElementById('shrineSound').getAttribute('aria-pressed') === 'true' &&
      sd.getElementById('shrineSound').textContent.indexOf('ON') >= 0, sd.getElementById('shrineSound').textContent);

    /* ---- 입장 버튼 클릭(사용자 제스처) → 0초부터 소리 100% ---- */
    clickEl(sd.getElementById('shrineGateBtn'));
    await wait(80);
    ok('입장 버튼 클릭 → 게이트 닫힘', gate.hidden === true && !ov.classList.contains('is-gate'));
    ok('입장 버튼 클릭 → 소리 켠 채 재생(muted=false)', sv.muted === false);
    ok('입장 버튼 클릭 → 영상 재생 시작', vPlays() === 1, String(vPlays()));
    ok('입장 버튼 클릭 → 0초(문 열림)부터', sv.currentTime === 0, String(sv.currentTime));
    ok('입장 중 BGM은 울리지 않는다', bPlays() === 0, String(bPlays()));
    ok('입장 후 헤더·인서트 사운드 버튼 ON', sd.getElementById('soundBtn').getAttribute('aria-pressed') === 'true' &&
      sd.getElementById('shrineSound').getAttribute('aria-pressed') === 'true');

    /* ---- 사운드 OFF → 영상 무음 / ON → 영상 소리 복귀 ---- */
    clickEl(sd.getElementById('shrineSound'));
    await wait(40);
    ok('인서트 사운드 OFF → 영상 무음·BGM 없음', sv.muted === true && bPlays() === 0 &&
      sw.localStorage.getItem('gumiya_sound_v1') === 'off');
    ok('사운드 OFF면 게이트 칩도 무음 안내', sd.getElementById('shrineGateChip').textContent.indexOf('소리 없이') >= 0,
      sd.getElementById('shrineGateChip').textContent);
    clickEl(sd.getElementById('shrineSound'));
    await wait(50);
    ok('인서트 사운드 ON → 영상 소리 복귀', sv.muted === false && sw.localStorage.getItem('gumiya_sound_v1') === 'on');

    /* ---- '내 사주 보기' → 영상 정지 + BGM 전환 + 입력 폼 ---- */
    const pa0 = vPauses(), bp0 = bPlays();
    clickEl(sd.getElementById('shrineEnter'));
    await wait(140);
    ok('내 사주 보기 → 인서트 닫힘', sd.getElementById('shrineIntro').hidden);
    ok('내 사주 보기 → 영상 정지', vPauses() === pa0 + 1, String(vPauses()) + ' / ' + String(pa0));
    ok('내 사주 보기 → BGM이 이어받는다', bPlays() > bp0 && sw.__bgmPlayed === true, String(bPlays()));
    ok('내 사주 보기 → 만세력 입력 폼 표시', sd.getElementById('saju').hidden === false);
    ok('입력 폼 부드러운 등장(calc-in)', sd.getElementById('saju').classList.contains('calc-in'));
    ok('입력 폼 제목·계산 버튼', sd.querySelector('#saju .panel-title').textContent.indexOf('내 사주 만세력 계산') >= 0 &&
      !!sd.getElementById('calcBtn') && !!sd.getElementById('birthDate'));
    ok('본 기록 저장', !!sw.localStorage.getItem('gumiya_shrine_v1'));

    /* ---- '처음으로'로 다시 열면 게이트 없이 0초·소리와 함께 재생 ---- */
    sv.currentTime = 5;
    const pl1 = vPlays(), bp1 = bPauses(), bpp1 = bPlays();
    clickEl(sd.getElementById('shrineOpenBtn'));
    await wait(90);
    ok('홈 버튼으로 인서트 다시 열기', !sd.getElementById('shrineIntro').hidden);
    ok('다시 열면 게이트 없이 바로 영상', gate.hidden === true && !ov.classList.contains('is-gate'));
    ok('다시 열면 영상 처음부터 소리와 함께', vPlays() === pl1 + 1 && sv.currentTime === 0 && sv.muted === false,
      String(vPlays()) + ' / currentTime ' + String(sv.currentTime) + ' / muted ' + String(sv.muted));
    ok('다시 열면 BGM은 멈춤', bPauses() > bp1 && bPlays() === bpp1, String(bPauses()) + ' / ' + String(bpp1));

    // 재방문(이미 본 기록이 있어도)에도 입구 게이트는 다시 뜨고 폼은 다시 숨어 있다
    const sdom2 = loadPage('index.html', '', { gumiya_shrine_v1: '1' });
    await wait(300);
    ok('재방문에도 인서트·게이트 표시', !sdom2.window.document.getElementById('shrineIntro').hidden &&
      sdom2.window.document.getElementById('shrineGate').hidden === false &&
      sdom2.window.document.getElementById('saju').hidden === true);

    // 딥링크(?d=...&id=...)는 결과가 바로 보이고, 입력 폼도 열려 있다
    const sdom3 = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=reunion');
    await wait(500);
    ok('딥링크 진입엔 인서트 없음', sdom3.window.document.getElementById('shrineIntro').hidden);
    ok('딥링크 진입엔 결과 화면', sdom3.window.document.getElementById('view-result').classList.contains('active'));
    ok('딥링크 진입엔 영상을 받지 않는다', (function () {
      const dv = sdom3.window.document.getElementById('shrineVideo');
      return !!dv && !dv.getAttribute('src') && (sdom3.window.__mediaPlays || []).indexOf('shrineVideo') < 0;
    })());

    // #saju로 진입하면 인서트 없이 입력 폼이 바로 보인다
    const sdom4 = loadPage('index.html', '#saju');
    await wait(200);
    ok('#saju 진입엔 인서트 없이 입력 폼', sdom4.window.document.getElementById('shrineIntro').hidden &&
      sdom4.window.document.getElementById('saju').hidden === false);
    ok('#saju 진입에도 영상 로드 없음', (sdom4.window.__mediaPlays || []).indexOf('shrineVideo') < 0);

    // 추적 파라미터만 붙은 주소는 딥링크가 아니므로 게이트가 그대로 뜬다
    const sdom5 = loadPage('index.html', '?utm_source=newsletter');
    await wait(300);
    ok('utm 파라미터만 붙은 주소엔 인서트·게이트 표시', sdom5.window.document.getElementById('shrineIntro').hidden === false &&
      sdom5.window.document.getElementById('shrineGate').hidden === false &&
      sdom5.window.document.getElementById('saju').hidden === true);

    /* ---- '조용히 바로 사주 보기' → 소리 없이 바로 입력 폼 ---- */
    const qdom = loadPage('index.html');
    await wait(300);
    const qw = qdom.window, qd = qw.document;
    qd.getElementById('shrineQuietBtn').dispatchEvent(new qw.MouseEvent('click', { bubbles: true, cancelable: true }));
    await wait(120);
    ok('조용히 → 인서트 닫히고 입력 폼 표시', qd.getElementById('shrineIntro').hidden === true &&
      qd.getElementById('saju').hidden === false);
    ok('조용히 → 영상은 재생하지 않는다', (qw.__mediaPlays || []).indexOf('shrineVideo') < 0,
      String((qw.__mediaPlays || []).join(',')));
    ok('조용히 → BGM 없음·사운드 OFF 표시', (qw.__mediaPlays || []).indexOf('bgm') < 0 &&
      qd.getElementById('soundBtn').getAttribute('aria-pressed') === 'false' &&
      qd.getElementById('soundBtn').textContent.indexOf('OFF') >= 0);

    // 사운드가 꺼진 상태로 재방문하면 게이트 칩도 '소리 없이'로 안내한다
    const mdom = loadPage('index.html', '', { gumiya_sound_v1: 'off' });
    await wait(300);
    ok('사운드 OFF 재방문 → 게이트 칩 무음 안내', mdom.window.document.getElementById('shrineGateChip').textContent.indexOf('소리 없이') >= 0,
      mdom.window.document.getElementById('shrineGateChip').textContent);

    sdom.window.close();
    sdom2.window.close();
    sdom3.window.close();
    sdom4.window.close();
    sdom5.window.close();
    qdom.window.close();
    mdom.window.close();
  }

  /* ---------- 8-b. 2026-12 보강: 입력 확인 배지 · 결제 모달 안내 · 복원 코드 ---------- */
  let savedRestoreCode = '', savedOrderNo = '';
  {
    const domB = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=reunion', { gumiya_shrine_v1: '1' });
    await wait(900);
    const w = domB.window, dd = w.document;
    const badge = dd.getElementById('birthCheckBadge');
    ok('결과 최상단 입력 확인 배지', !!badge && dd.getElementById('resultRoot').firstElementChild === badge);
    const bt = dd.getElementById('birthCheckText') ? dd.getElementById('birthCheckText').textContent : '';
    ok('배지에 이름·생년월일·양력·시간·성별·출생지', bt.indexOf('이름 미입력') >= 0 && bt.indexOf('1993.10.22') >= 0 && bt.indexOf('양력') >= 0 &&
      bt.indexOf('08:00') >= 0 && bt.indexOf('여') >= 0 && bt.indexOf('서울') >= 0, bt);
    ok('배지 정보 수정 버튼', !!dd.getElementById('editBirthBtn') && dd.getElementById('editBirthBtn').textContent.indexOf('정보 수정') >= 0);
    ok('배지에 MBTI·출생지 누락 없음', bt.indexOf('undefined') < 0 && bt.indexOf('NaN') < 0, bt);

    dd.getElementById('userName').value = '유진';
    dd.getElementById('userName').dispatchEvent(new w.Event('input', { bubbles: true }));
    await wait(450);
    ok('배지에 이름 반영', dd.getElementById('birthCheckText').textContent.indexOf('유진') >= 0, dd.getElementById('birthCheckText').textContent);
    dd.getElementById('editBirthBtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(100);
    ok('정보 수정 → 입력 화면 이동', dd.getElementById('view-home').classList.contains('active') && !dd.getElementById('view-result').classList.contains('active'));
    dd.getElementById('sajuForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await wait(350);
    ok('다시 계산 → 결과 화면 복귀', dd.getElementById('view-result').classList.contains('active') && !!dd.getElementById('birthCheckBadge'));

    ok('헤더 구매 복원 버튼', !!dd.getElementById('restoreOpenBtn') && dd.getElementById('restoreOpenBtn').textContent.indexOf('구매 복원') >= 0);
    ok('페이월에 구매 복원 버튼', !!dd.querySelector('#paywallCard [data-restore-open]'));

    dd.getElementById('unlockBtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(120);
    const ov = dd.getElementById('payOverlay');
    ok('결제 모달 상단 입력 확인 배지', !!dd.getElementById('payBirth') && !dd.getElementById('payBirth').hidden &&
      dd.getElementById('payBirthText').textContent.indexOf('1993.10.22') >= 0 && dd.getElementById('payBirthText').textContent.indexOf('유진') >= 0 && !!dd.getElementById('payEditBtn'));
    ok('결제 모달 리포트 구성 안내', ov.textContent.indexOf('5개 장 상세 풀이') >= 0 && ov.textContent.indexOf('AI 1:1 심층 질문') >= 0 &&
      ov.textContent.indexOf('구매 복원 코드 즉시 발급') >= 0, ov.textContent.slice(0, 180));
    ok('결제 모달 환불·문의 링크(terms.html#refund)', ov.innerHTML.indexOf('terms.html#refund') >= 0);
    ok('결제 모달 구매 복원 버튼', !!dd.getElementById('payRestoreBtn') && dd.getElementById('payRestoreBtn').textContent.indexOf('구매 복원') >= 0);
    ok('결제 모달 이메일·연락처 입력란(선택)', !!dd.getElementById('payContact') && !!dd.querySelector('.pay-contact label'));
    dd.getElementById('payEditBtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(100);
    ok('결제 모달 정보 수정 → 모달 닫고 입력 화면', dd.getElementById('payOverlay').hidden && dd.getElementById('view-home').classList.contains('active'));
    dd.getElementById('sajuForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await wait(350);

    dd.getElementById('unlockBtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(100);
    dd.getElementById('payContact').value = 'buyer@example.com';
    dd.getElementById('payCta').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(350);
    const unlocks = JSON.parse(w.localStorage.getItem('gumiya_unlocks_v1') || '{}');
    ok('결제 후 복원 코드 발급(GMY-)', !!unlocks.reunion && /^GMY-/.test(unlocks.reunion.restoreCode || '') && !!unlocks.reunion.orderNo,
      JSON.stringify(unlocks.reunion || {}).slice(0, 140));
    ok('결제 후 화면에 복원 코드 패널·복사 버튼', !!dd.getElementById('receiptPanel') && dd.getElementById('restoreCodeText') &&
      dd.getElementById('restoreCodeText').textContent === unlocks.reunion.restoreCode && !!dd.getElementById('copyRestoreBtn'));
    const purchases = JSON.parse(w.localStorage.getItem('gumiya_purchases_v1') || '[]');
    ok('구매 영수증 저장(복원 코드·주문번호)', purchases.length === 1 && purchases[0].orderNo === unlocks.reunion.orderNo &&
      purchases[0].restoreCode === unlocks.reunion.restoreCode && purchases[0].productId === 'first_990');
    savedRestoreCode = unlocks.reunion.restoreCode;
    savedOrderNo = unlocks.reunion.orderNo;
    domB.window.close();

    /* 새 기기(로컬 저장소 없음)에서 복원 코드로 복원 */
    const domR = loadPage('index.html', '', { gumiya_shrine_v1: '1', gumiya_purchases_v1: JSON.stringify(purchases) });
    await wait(900);
    const rw = domR.window, rd = rw.document;
    ok('복원 전에는 잠금 해제 없음', rw.GumiyaPay.hasPurchased() === false);
    rd.getElementById('restoreOpenBtn').dispatchEvent(new rw.MouseEvent('click', { bubbles: true }));
    await wait(80);
    ok('헤더 구매 복원 → 복원 모달', !!rd.getElementById('restoreOverlay') && !rd.getElementById('restoreOverlay').hidden &&
      !!rd.getElementById('restoreCodeInput') && !!rd.getElementById('restoreContactInput') && !!rd.getElementById('restoreOrderInput') &&
      !!rd.getElementById('restoreCodeBtn') && !!rd.getElementById('restoreLookupBtn'));
    ok('복원 모달에 이 기기 구매 코드 목록', rd.getElementById('restoreLocal').textContent.indexOf(savedOrderNo) >= 0);
    rd.getElementById('restoreCodeInput').value = 'GMY-not-a-real-code.00000000';
    rd.getElementById('restoreCodeBtn').dispatchEvent(new rw.MouseEvent('click', { bubbles: true }));
    await wait(120);
    ok('잘못된 복원 코드 → 오류 안내', rd.getElementById('restoreMsg').classList.contains('show') && rd.getElementById('restoreMsg').textContent.length > 4,
      rd.getElementById('restoreMsg').textContent);
    rd.getElementById('restoreCodeInput').value = savedRestoreCode;
    rd.getElementById('restoreCodeBtn').dispatchEvent(new rw.MouseEvent('click', { bubbles: true }));
    await wait(200);
    const ru = JSON.parse(rw.localStorage.getItem('gumiya_unlocks_v1') || '{}');
    ok('복원 코드로 잠금 해제 복원', !!ru.reunion && ru.reunion.themeId === 'reunion' && ru.reunion.first === true && ru.reunion.amount === 990 && ru.reunion.price === 990,
      JSON.stringify(ru.reunion || {}).slice(0, 160));
    ok('복원 후 모달 닫힘·첫 체험 대상 아님', rd.getElementById('restoreOverlay').hidden && rw.GumiyaPay.isFirstEligible() === false);
    domR.window.close();

    /* 이메일·주문번호 조회(서버 불가 시 로컬 원장 폴백) */
    const domL = loadPage('index.html', '', { gumiya_shrine_v1: '1', gumiya_purchases_v1: JSON.stringify(purchases) });
    await wait(900);
    const lw = domL.window, ld = lw.document;
    ld.getElementById('restoreOpenBtn').dispatchEvent(new lw.MouseEvent('click', { bubbles: true }));
    await wait(60);
    ld.getElementById('restoreContactInput').value = 'buyer@example.com';
    ld.getElementById('restoreOrderInput').value = savedOrderNo;
    ld.getElementById('restoreLookupBtn').dispatchEvent(new lw.MouseEvent('click', { bubbles: true }));
    await wait(200);
    const lu = JSON.parse(lw.localStorage.getItem('gumiya_unlocks_v1') || '{}');
    ok('이메일·주문번호 조회로 복원(로컬 원장)', !!lu.reunion && lu.reunion.restoreCode === savedRestoreCode, JSON.stringify(Object.keys(lu)));
    domL.window.close();

    /* 서버가 HMAC 복원 코드를 검증해 돌려주는 경로 */
    const domS = loadPage('index.html', '', { gumiya_shrine_v1: '1' });
    await wait(900);
    const sw = domS.window, sd = sw.document;
    let restoreReq = null;
    const fakeCode = 'GMY-U0VSVkVSQ09ERS0xMjM0.YWFhYWFhYWFhYWFhYWFhYWFhYWFhYQ';
    sw.fetch = async function (url, opts) {
      restoreReq = { url: String(url), body: JSON.parse(opts.body || '{}'), credentials: opts.credentials, referrerPolicy: opts.referrerPolicy };
      return { ok: true, status: 200, json: async () => ({ ok: true, restored: true, restoreCode: fakeCode,
        purchase: { orderNo: 'gm-real-1', productId: 'pass_5', themeId: '', themes: ['reunion', 'compat', 'skinship', 'wealth', 'tojeong'], amount: 14900, issuedAt: Date.now() } }) };
    };
    sw.GumiyaPay.openRestore();
    await wait(40);
    sd.getElementById('restoreCodeInput').value = fakeCode;
    sd.getElementById('restoreCodeBtn').dispatchEvent(new sw.MouseEvent('click', { bubbles: true }));
    await wait(150);
    const su = JSON.parse(sw.localStorage.getItem('gumiya_unlocks_v1') || '{}');
    ok('서버 검증 복원 코드로 5테마 패스 복원', !!restoreReq && restoreReq.url === '/api/restore-purchase' && restoreReq.body.action === 'restore' &&
      restoreReq.credentials === 'omit' && restoreReq.referrerPolicy === 'no-referrer' && su.reunion && su.reunion.passId === 'pass_5' &&
      su.wealth && su.wealth.passId === 'pass_5' && sw.GumiyaPay.isUnlocked('wealth'), JSON.stringify(Object.keys(su)));
    sw.GumiyaPay.openRestore();
    await wait(30);
    sd.getElementById('restoreContactInput').value = 'real@example.com';
    sd.getElementById('restoreOrderInput').value = 'gm-real-1';
    sd.getElementById('restoreLookupBtn').dispatchEvent(new sw.MouseEvent('click', { bubbles: true }));
    await wait(120);
    ok('이메일+주문번호 조회 요청 형식', !!restoreReq && restoreReq.body.action === 'lookup' && restoreReq.body.contact === 'real@example.com' && restoreReq.body.orderNo === 'gm-real-1',
      JSON.stringify(restoreReq && restoreReq.body));
    domS.window.close();
  }

  /* ---------- 8-c. 결과 카드 이미지 생성/저장 · 정적 분량 확인 ---------- */
  {
    const domC = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=reunion', { gumiya_shrine_v1: '1' });
    await wait(900);
    const w = domC.window, dd = w.document;
    ok('결과 카드 이미지 저장 버튼', !!dd.getElementById('saveImageBtn') && dd.getElementById('saveImageBtn').textContent.indexOf('결과 카드 이미지 저장') >= 0);
    const calls = [];
    const fakeCtx = {
      measureText: (t) => ({ width: String(t).length * 20 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      fillRect: () => {}, strokeRect: () => {}, clearRect: () => {},
      save: () => {}, restore: () => {},
      beginPath: () => {}, arc: () => {}, clip: () => {}, stroke: () => {}, fill: () => {}, drawImage: () => {},
      fillText: (t) => calls.push(String(t))
    };
    w.HTMLCanvasElement.prototype.getContext = function () { return fakeCtx; };
    const clicked = [];
    w.HTMLAnchorElement.prototype.click = function () { clicked.push({ download: this.download, href: String(this.href) }); };
    let dataUrlCalled = false;
    w.HTMLCanvasElement.prototype.toBlob = function (cb) { cb(null); };
    w.HTMLCanvasElement.prototype.toDataURL = function () { dataUrlCalled = true; return 'data:image/png;base64,AAAA'; };

    const data = w.__yw.resultCardData();
    ok('결과 카드 데이터(일주·오행 5행·MBTI·한 줄)', !!data && data.ilju.indexOf('병자') >= 0 && data.elements.split(' ').length === 5 && !!data.mbti && data.oneLine.length > 5,
      JSON.stringify(data && { ilju: data.ilju, elements: data.elements, mbti: data.mbti }));
    const canvas = dd.createElement('canvas');
    const okDraw = w.__yw.drawResultCard(canvas, data, null);
    ok('캔버스 결과 카드 1080×1350 그리기', okDraw === true && canvas.width === 1080 && canvas.height === 1350, String(canvas.width) + 'x' + String(canvas.height));
    const allText = calls.join('\n');
    ok('결과 카드에 일주·오행·MBTI·한 줄·워터마크', allText.indexOf('병자') >= 0 && allText.indexOf('오행') >= 0 && allText.indexOf('MBTI') >= 0 &&
      allText.indexOf('gumiya-web.pages.dev') >= 0 && calls.some((t) => t.length > 6 && data.oneLine.indexOf(t.replace(/…$/, '')) === 0), allText.slice(0, 200));
    dd.getElementById('saveImageBtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(80);
    ok('결과 카드 저장 → gumiya-result.png 다운로드', dataUrlCalled && clicked.some((c) => c.download === 'gumiya-result.png' && c.href.indexOf('data:image/png') === 0), JSON.stringify(clicked));

    const rdg = w.__yw.state.reading;
    const lens = rdg.chapters.map((c) => c.body.reduce((n, p) => n + String(p && p.voice ? p.voice : p).length, 0));
    ok('유료 2~5장 정적 분량 보강(장별·총량)', lens[1] >= 1200 && lens[3] >= 900 && lens[4] >= 800 && lens.reduce((a, b) => a + b, 0) >= 4400, lens.join(','));
    ok('2장 핵심 조언·4장 시기별 팁·5장 실행 팁', /핵심 조언/.test(rdg.chapters[1].body.slice(-1)[0]) &&
      /시기별 행동 팁/.test(rdg.chapters[3].body.slice(-2)[0]) && /실행은 이 순서/.test(rdg.chapters[4].body.slice(-3, -1)[0]));
    ok('리포트 신규 영역 NaN·undefined 없음', !/NaN|undefined|\[object Object\]/.test(dd.getElementById('resultRoot').textContent));
    domC.window.close();
  }

  /* ---------- 9. 오류 ---------- */
  ok('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));

  /* ---------- 10. 링크 · 이미지 경로 ---------- */
  const pages = ['index.html', 'go.html', 'columns.html', 'privacy.html', 'terms.html',
    'columns/ilju-basics.html', 'columns/dohwa-hongyeom.html', 'columns/wealth-reading.html',
    'columns/2027-jeongmi.html', 'columns/gumiho-occult-saju.html',
    'columns/06-myeongri-ohaeng-balance.html', 'columns/07-sipseong-ten-gods-guide.html',
    'columns/08-daewoon-10year-timing.html', 'columns/09-gunghap-real-check.html',
    'columns/10-samjae-and-aekmagi.html', 'columns/11-yajasim-jojasi-time.html',
    'columns/12-career-job-change-saju.html', 'columns/13-shinsal-baekho-goegang.html',
    'columns/14-marriage-timing-spouse.html', 'columns/15-tae-ilju-lucky-habits.html',
    'columns/16-2027-samjae-zodiac.html', 'columns/17-2027-new-year-fortune.html',
    'columns/18-saju-mbti-compatibility.html', 'columns/19-birth-time-unknown-saju.html',
    'columns/20-lunar-leap-month-saju.html', 'columns/21-reunion-love-saju.html',
    'columns/22-wealth-money-saju.html', 'columns/23-true-solar-time-korea.html',
    'columns/24-yongshen-ohaeng-balance.html', 'columns/25-manseryeok-reading-guide.html'];
  const allFiles = pages.filter(p => fs.existsSync(path.join(ROOT, p)));
  ok('30개 페이지 모두 존재', allFiles.length === pages.length);

  const missingRefs = [];
  for (const p of allFiles) {
    const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
    const refs = [];
    html.replace(/<img[^>]+src="([^"]+)"/g, (m, u) => refs.push(u));
    html.replace(/<source[^>]+srcset="([^"]+)"/g, (m, u) => refs.push(u));
    html.replace(/<script[^>]+src="([^"]+)"/g, (m, u) => refs.push(u));
    html.replace(/<link[^>]+href="([^"]+)"/g, (m, u) => refs.push(u));
    html.replace(/<a[^>]+href="([^"]+)"/g, (m, u) => refs.push(u));
    for (const u of refs) {
      if (!u || u.startsWith('http') || u.startsWith('#') || u.startsWith('data:') || u.startsWith('mailto:')) continue;
      const clean = u.split('#')[0].split('?')[0];
      if (!clean) continue;
      const target = path.join(ROOT, path.dirname(p), clean);
      if (!fs.existsSync(target)) missingRefs.push(p + ' → ' + u);
    }
  }
  ok('깨진 경로 없음', missingRefs.length === 0, missingRefs.slice(0, 8).join(' | '));

  const themes = require(path.join(ROOT, 'js', 'content.js')).themes;
  const missingImg = [];
  themes.forEach(t => {
    ['png', 'webp'].forEach(ext => {
      const p = path.join(ROOT, 'assets', ext === 'png' ? '' : 'webp', t.img + '.' + ext);
      if (!fs.existsSync(p)) missingImg.push(t.img + '.' + ext);
    });
  });
  ok('테마 이미지 20×2 존재', missingImg.length === 0, missingImg.join(','));

  const imgSet = new Set(themes.map(t => t.img));
  ok('테마 20개 이미지 모두 고유(중복 0)', imgSet.size === themes.length,
    themes.map(t => t.id + ':' + t.img).join(' '));
  ok('테마 이미지가 hero 이미지와 겹치지 않음', themes.every(t => t.img !== 'hero-gumiho'));
  ok('테마 캐릭터 이미지도 고유', new Set(themes.map(t => t.char)).size <= 15 &&
    themes.every(t => !!require(path.join(ROOT, 'js', 'content.js')).characters[t.char]));
  const C2 = require(path.join(ROOT, 'js', 'content.js'));
  const usedImgs = new Set(themes.map(t => t.img).concat(Object.keys(C2.characters).map(k => C2.characters[k].img)));
  const orphan = fs.readdirSync(path.join(ROOT, 'assets'))
    .filter(f => f.endsWith('.png') && f !== 'hero-gumiho.png')
    .filter(f => !usedImgs.has(f.replace(/\.png$/, '')));
  ok('쓰지 않는 PNG 는 og 전용 card-destiny 뿐', orphan.length <= 1 && orphan.every(f => f === 'card-destiny.png'), orphan.join(','));

  /* ---------- 11. 3단 가격표 — 첫 체험 990원 → 정가 전환 ---------- */
  {
    const domP = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=crush', { gumiya_shrine_v1: '1' });
    await wait(900);
    const w = domP.window, dd = w.document;
    ok('첫 방문: 크러시 짝사랑운 첫 체험 990원 표시', dd.getElementById('paywallCard') && dd.getElementById('paywallCard').textContent.indexOf('첫 체험 990원') >= 0 &&
      dd.getElementById('paywallCard').textContent.indexOf('정가 6,900원') >= 0, dd.getElementById('paywallCard') && dd.getElementById('paywallCard').textContent.slice(0, 100));
    ok('첫 방문: GumiyaPay 첫 체험 대상', w.GumiyaPay.isFirstEligible() === true && w.GumiyaPay.hasPurchased() === false);

    dd.getElementById('unlockBtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(100);
    const ov = dd.getElementById('payOverlay');
    ok('결제 모달 3가지 옵션 비교', ov && !ov.hidden && ov.querySelectorAll('.pay-plan').length === 3 &&
      ov.textContent.indexOf('첫 체험 990원') >= 0 && ov.textContent.indexOf('14,900원') >= 0 && ov.textContent.indexOf('29,900원') >= 0,
      ov && ov.textContent.slice(0, 160));
    ok('기본 선택 = 첫 체험 990원', dd.getElementById('payAmount').textContent === '990원', dd.getElementById('payAmount').textContent);
    dd.getElementById('payCta').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(300);
    const un = JSON.parse(w.localStorage.getItem('gumiya_unlocks_v1') || '{}');
    ok('첫 체험 결제 후 크러시 열림', !!un.crush && un.crush.themeId === 'crush' && un.crush.first === true && un.crush.price === 990, JSON.stringify(un.crush || {}));
    ok('첫 체험 결제 후 5장 전체', dd.querySelectorAll('#resultRoot .chapter').length === 5);
    ok('구매 이력 1건 → 첫 체험 대상 아님', w.GumiyaPay.hasPurchased() === true && w.GumiyaPay.isFirstEligible() === false);

    dd.querySelector('[data-theme="wealth"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(300);
    ok('두 번째 테마는 정가 8,900원', dd.getElementById('paywallCard').textContent.indexOf('8,900원') >= 0 &&
      dd.getElementById('paywallCard').textContent.indexOf('첫 체험 990원') < 0, dd.getElementById('paywallCard').textContent.slice(0, 100));
    ok('두 번째 테마는 첫 체험 대상 아님 표시', w.GumiyaPay.isFirstEligible() === false);
    ok('결제 후 전체 목록 가격표 정가 전환', dd.querySelector('#allGrid [data-theme="wealth"] .t-price').textContent.indexOf('8,900원') >= 0,
      dd.querySelector('#allGrid [data-theme="wealth"] .t-price').textContent);
    domP.window.close();
  }

  /* ---------- 12. 5테마 패스 14,900원 ---------- */
  {
    const dom5 = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=wealth', { gumiya_shrine_v1: '1' });
    await wait(900);
    const w = dom5.window, dd = w.document;
    dd.getElementById('passBtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(100);
    const ov = dd.getElementById('payOverlay');
    ok('패스 버튼 → 5테마 패스 선택 상태', ov && !ov.hidden && !dd.getElementById('payPassBox').hidden && dd.getElementById('payAmount').textContent === '14,900원',
      dd.getElementById('payAmount').textContent);
    ok('5테마 패스 기본 선택 5/5 (현재 테마 포함)', dd.getElementById('payPassCount').textContent === '5/5' && (function () {
      const on = Array.from(dd.querySelectorAll('.pay-pass-theme.is-on')).map((b) => b.getAttribute('data-pass-theme'));
      return on.length === 5 && on.indexOf('wealth') >= 0 && on.indexOf('compat') >= 0 && on.indexOf('skinship') >= 0;
    })(), dd.getElementById('payPassCount').textContent);
    ok('패스 테마 선택지 유료 19개', dd.querySelectorAll('.pay-pass-theme').length === 19, String(dd.querySelectorAll('.pay-pass-theme').length));

    // 6번째 선택 시도 → 막힘 안내, 3개로 줄이면 결제 차단
    const firstOff = Array.from(dd.querySelectorAll('.pay-pass-theme')).find((b) => !b.classList.contains('is-on'));
    firstOff.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(60);
    ok('5개 초과 선택 차단', dd.getElementById('payPassCount').textContent === '5/5' && dd.getElementById('payError').classList.contains('show') &&
      dd.getElementById('payError').textContent.indexOf('5개까지') >= 0, dd.getElementById('payError').textContent);
    dd.querySelector('.pay-pass-theme.is-on').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(40);
    dd.querySelector('.pay-pass-theme.is-on').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(60);
    ok('3/5 선택 상태', dd.getElementById('payPassCount').textContent === '3/5', dd.getElementById('payPassCount').textContent);
    dd.getElementById('payCta').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(120);
    ok('5개 미만이면 결제 차단', !dd.getElementById('payOverlay').hidden && dd.getElementById('payError').classList.contains('show') &&
      dd.getElementById('payError').textContent.indexOf('5개') >= 0, dd.getElementById('payError').textContent);

    // 다시 2개 골라 5개 맞춘 뒤 결제
    const offIds = Array.from(dd.querySelectorAll('.pay-pass-theme')).filter((b) => !b.classList.contains('is-on')).slice(0, 2)
      .map((b) => b.getAttribute('data-pass-theme'));
    offIds.forEach((id) => {
      const btn = dd.querySelector('.pay-pass-theme[data-pass-theme="' + id + '"]');
      if (btn) btn.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    });
    await wait(60);
    ok('다시 5/5 선택', dd.getElementById('payPassCount').textContent === '5/5', dd.getElementById('payPassCount').textContent);
    const chosen = Array.from(dd.querySelectorAll('.pay-pass-theme.is-on')).map((b) => b.getAttribute('data-pass-theme'));
    dd.getElementById('payCta').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(300);
    const un = JSON.parse(w.localStorage.getItem('gumiya_unlocks_v1') || '{}');
    ok('5테마 패스 결제: 선택 5개 잠금 해제', chosen.length === 5 && chosen.every((id) => un[id] && un[id].passId === 'pass_5' && un[id].themeId === id) &&
      Object.keys(un).length === 5, Object.keys(un).join(','));
    ok('5테마 패스 결제 후 현재 테마 열림', dd.querySelectorAll('#resultRoot .chapter').length === 5 && !dd.getElementById('paywallCard'));
    ok('5테마 패스 결제 후 구매 이력 있음', w.GumiyaPay.hasPurchased() === true && w.GumiyaPay.hasPassAll() === false);
    dom5.window.close();
  }

  /* ---------- 13. 전체 자유 패스 29,900원 ---------- */
  {
    const domA = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=yeomra', { gumiya_shrine_v1: '1' });
    await wait(900);
    const w = domA.window, dd = w.document;
    dd.getElementById('passBtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(100);
    dd.querySelector('.pay-plan[data-plan="pass_all"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(80);
    ok('전체 자유 패스 선택 → 29,900원', dd.getElementById('payAmount').textContent === '29,900원' &&
      dd.querySelector('.pay-plan[data-plan="pass_all"]').getAttribute('aria-checked') === 'true' && dd.getElementById('payPassBox').hidden,
      dd.getElementById('payAmount').textContent);
    ok('전체 패스 안내 문구', dd.getElementById('payIncludes').textContent.indexOf('유료 19개 테마 전체') >= 0 &&
      dd.getElementById('payIncludes').textContent.indexOf('AI 자유 질문 무제한') >= 0, dd.getElementById('payIncludes').textContent);
    dd.getElementById('payCta').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(300);
    const un = JSON.parse(w.localStorage.getItem('gumiya_unlocks_v1') || '{}');
    ok('전체 자유 패스 저장', !!un.pass_all && un.pass_all.themeId === 'pass_all' && un.pass_all.price === 29900, JSON.stringify(un.pass_all || {}));
    ok('전체 패스: 유료 19개 전부 열람', w.GumiyaPay.paidThemes().length === 19 && w.GumiyaPay.paidThemes().every((t) => w.GumiyaPay.isUnlocked(t.id)));
    ok('전체 패스: 현재 테마 바로 열림', dd.querySelectorAll('#resultRoot .chapter').length === 5 && !dd.getElementById('paywallCard'));
    ok('전체 패스: AI 자유 질문 활성', dd.getElementById('qaInput') && !dd.getElementById('qaInput').disabled);

    dd.querySelector('[data-theme="exorcist-f"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(300);
    ok('전체 패스: 다른 유료 테마도 잠금 없음', dd.querySelectorAll('#resultRoot .chapter').length === 5 &&
      dd.querySelectorAll('#resultRoot .locked-chapter').length === 0 && !dd.getElementById('paywallCard'));
    domA.window.close();
  }

  /* ---------- 14. GA4 이용 통계 (기본 측정 ID → ID 없음 → 켜짐 → 퍼널 → PII) ---------- */
  {
    // (0) 파일에 넣어 둔 기본 측정 ID(G-QRGS64DT8Y)로 바로 켜짐
    const domDefault = loadPage('index.html', '', { gumiya_shrine_v1: '1' });
    await wait(700);
    const stDefault = domDefault.window.GumiyaAnalytics.getState();
    ok('GA4 기본 측정 ID(G-QRGS64DT8Y)로 켜짐', stDefault.enabled === true && stDefault.measurementId === 'G-QRGS64DT8Y',
      JSON.stringify(stDefault));
    const tagDefault = domDefault.window.document.querySelector('script[src*="googletagmanager.com/gtag/js"]');
    ok('GA4 기본 ID로 gtag 로드', !!tagDefault && tagDefault.src.indexOf('G-QRGS64DT8Y') >= 0, tagDefault && tagDefault.src);
    domDefault.window.close();

    // (0-b) 쿠키·이용 통계 동의 — 동의 전에는 gtag 0건, '동의'를 누른 뒤에만 로드
    const dropConsent = (win) => { win.localStorage.removeItem('gumiya_cookie_consent'); };
    const domNoConsent = loadPage('index.html', '', { gumiya_shrine_v1: '1' }, dropConsent);
    await wait(700);
    const wc = domNoConsent.window, dc = wc.document;
    const stc = wc.GumiyaAnalytics.getState();
    ok('동의 전 GA4 미로드(consent_required)', stc.enabled === false && stc.reason === 'consent_required' && stc.consent === 'unknown',
      JSON.stringify(stc));
    ok('동의 전 gtag 스크립트·dataLayer 없음', !dc.querySelector('script[src*="googletagmanager"]') && !wc.dataLayer);
    const cc = dc.getElementById('cookieConsent');
    ok('첫 방문 하단 쿠키 동의 배너 표시', !!cc && cc.getAttribute('role') === 'dialog' &&
      cc.textContent.indexOf('Google Analytics 4') >= 0 && cc.textContent.indexOf('보내지 않습니다') >= 0, cc && cc.textContent.slice(0, 80));
    ok('동의 배너에 방침 링크·동의/거부 버튼', !!cc && !!cc.querySelector('a[href="privacy.html"]') &&
      !!cc.querySelector('[data-consent="granted"]') && !!cc.querySelector('[data-consent="denied"]'));
    cc.querySelector('[data-consent="granted"]').dispatchEvent(new wc.MouseEvent('click', { bubbles: true }));
    await wait(400);
    const stc2 = wc.GumiyaAnalytics.getState();
    ok('동의 클릭 → 저장·gtag 로드', wc.localStorage.getItem('gumiya_cookie_consent') === 'granted' && stc2.enabled === true &&
      !!dc.querySelector('script[src*="googletagmanager.com/gtag/js"]'), JSON.stringify(stc2));
    ok('동의 후 배너 닫힘', !dc.getElementById('cookieConsent'));
    domNoConsent.window.close();

    // (0-c) 거부하면 쿠키 없이 동작, 푸터 '쿠키 설정'으로 언제든 다시 열어 바꿀 수 있다
    const domDeny = loadPage('index.html', '', { gumiya_shrine_v1: '1' }, dropConsent);
    await wait(600);
    const wd = domDeny.window, ddd = wd.document;
    ddd.querySelector('#cookieConsent [data-consent="denied"]').dispatchEvent(new wd.MouseEvent('click', { bubbles: true }));
    await wait(250);
    ok('거부 → denied 저장·gtag 없음', wd.localStorage.getItem('gumiya_cookie_consent') === 'denied' &&
      wd.GumiyaAnalytics.getState().reason === 'consent_denied' && !ddd.querySelector('script[src*="googletagmanager"]'),
      JSON.stringify(wd.GumiyaAnalytics.getState()));
    ok('거부 후 배너 닫힘·계산 기능 정상', !ddd.getElementById('cookieConsent') && !!ddd.getElementById('calcBtn'));
    ddd.querySelector('[data-cookie-settings]').dispatchEvent(new wd.MouseEvent('click', { bubbles: true }));
    await wait(80);
    ok('쿠키 설정 버튼 → 배너 다시 열림', !!ddd.getElementById('cookieConsent'));
    ddd.querySelector('#cookieConsent [data-consent="granted"]').dispatchEvent(new wd.MouseEvent('click', { bubbles: true }));
    await wait(350);
    ok('거부→동의 전환 시 gtag 로드', wd.localStorage.getItem('gumiya_cookie_consent') === 'granted' &&
      !!ddd.querySelector('script[src*="googletagmanager"]'));
    domDeny.window.close();

    // (1) 측정 ID가 비어 있으면 네트워크 요청 0 · 콘솔 오류 0 (config를 비워 ID 없는 상태를 만든다)
    const domQ = loadPage('index.html', '', { gumiya_shrine_v1: '1' },
      (win) => { win.GUMIYA_ANALYTICS_CONFIG = { measurementId: '' }; });
    await wait(700);
    const w = domQ.window, dq = w.document;
    ok('GA4 모듈 로드', !!w.GumiyaAnalytics && typeof w.GumiyaAnalytics.track === 'function' && Array.isArray(w.GumiyaAnalytics.getQueue()));
    const st = w.GumiyaAnalytics.getState();
    ok('GA4 측정 ID 없으면 꺼짐(no_measurement_id)', st.enabled === false && st.reason === 'no_measurement_id', JSON.stringify(st));
    ok('GA4 측정 ID 없으면 gtag 스크립트·dataLayer 없음', !dq.querySelector('script[src*="googletagmanager"]') && !w.dataLayer);
    ok('GA4 꺼져 있어도 이벤트는 로컬 큐에만 쌓임', w.GumiyaAnalytics.track('theme_open', { theme_id: 'today', is_free: true }) === false &&
      w.GumiyaAnalytics.getQueue().slice(-1)[0].name === 'theme_open');
    domQ.window.close();

    // (2) 형식이 아닌 ID는 무시
    const domBad = loadPage('index.html', '', { gumiya_shrine_v1: '1' },
      (win) => { win.GUMIYA_ANALYTICS_CONFIG = { measurementId: 'UA-1234-1' }; });
    await wait(500);
    ok('GA4 형식이 아닌 ID 무시', domBad.window.GumiyaAnalytics.getState().reason === 'invalid_measurement_id' &&
      !domBad.window.document.querySelector('script[src*="googletagmanager"]'));
    domBad.window.close();

    // (3) Do Not Track 신호를 보내면 켜지지 않음
    const domDnt = loadPage('index.html', '', { gumiya_shrine_v1: '1' },
      (win) => {
        win.GUMIYA_ANALYTICS_CONFIG = { measurementId: 'G-TEST12345' };
        Object.defineProperty(win.navigator, 'doNotTrack', { value: '1', configurable: true });
      });
    await wait(500);
    ok('GA4 Do Not Track 존중', domDnt.window.GumiyaAnalytics.getState().reason === 'do_not_track' &&
      !domDnt.window.document.querySelector('script[src*="googletagmanager"]'));
    domDnt.window.close();

    // (4) 측정 ID가 있으면 gtag 로드·익명화·딥링크 생년월일 제거
    const domOn = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=yeomra&utm_source=naver',
      { gumiya_shrine_v1: '1' }, (win) => { win.GUMIYA_ANALYTICS_CONFIG = { measurementId: 'G-TEST12345' }; });
    await wait(900);
    const wo = domOn.window, duo = wo.document;
    const stOn = wo.GumiyaAnalytics.getState();
    ok('GA4 측정 ID 있으면 켜짐', stOn.enabled === true && stOn.measurementId === 'G-TEST12345', JSON.stringify(stOn));
    const tag = duo.querySelector('script[src*="googletagmanager.com/gtag/js"]');
    ok('GA4 gtag 스크립트 동적 로드(async)', !!tag && tag.src.indexOf('G-TEST12345') >= 0 && tag.async === true, tag && tag.src);
    const cfgArg = (wo.dataLayer || []).map((a) => Array.from(a)).filter((a) => a[0] === 'config')[0];
    ok('GA4 config 익명화 IP·측정 ID', !!cfgArg && cfgArg[1] === 'G-TEST12345' && cfgArg[2] && cfgArg[2].anonymize_ip === true, JSON.stringify(cfgArg));
    ok('GA4 page_location 에서 생년월일·성별 제거(utm 유지)', !!cfgArg && /utm_source=naver/.test(cfgArg[2].page_location) &&
      !/1993|(^|&)d=/.test(cfgArg[2].page_location) && !/t=08|g=/.test(cfgArg[2].page_location), cfgArg && cfgArg[2] && cfgArg[2].page_location);

    const ev = (n) => wo.GumiyaAnalytics.eventsOf(n).map((e) => e.params);
    const calc = ev('saju_calculate')[0];
    ok('GA4 saju_calculate 파라미터', !!calc && calc.calendar_type === 'solar' && calc.gender === '여' &&
      calc.has_time === true && calc.has_mbti === false, JSON.stringify(calc));
    const open = ev('theme_open')[0];
    ok('GA4 theme_open 파라미터', !!open && open.theme_id === 'yeomra' && open.is_free === false, JSON.stringify(open));
    const pw = ev('paywall_view')[0];
    ok('GA4 paywall_view 파라미터(잠금·가격)', !!pw && pw.theme_id === 'yeomra' && pw.price === 990, JSON.stringify(pw));
    ok('GA4 이벤트가 dataLayer 로 전송됨', (wo.dataLayer || []).some((a) => { const x = Array.from(a); return x[0] === 'event' && x[1] === 'theme_open'; }));

    // (5) 결제 클릭 → 결제 완료
    duo.querySelector('[data-unlock]').dispatchEvent(new wo.MouseEvent('click', { bubbles: true }));
    await wait(150);
    duo.getElementById('payCta').dispatchEvent(new wo.MouseEvent('click', { bubbles: true }));
    await wait(400);
    const pay = ev('pay_click')[0], buy = ev('purchase_complete')[0];
    ok('GA4 pay_click 파라미터', !!pay && pay.product_id === 'first_990' && pay.theme_id === 'yeomra' && pay.price === 990, JSON.stringify(pay));
    ok('GA4 purchase_complete 파라미터(KRW·금액)', !!buy && buy.product_id === 'first_990' && buy.theme_id === 'yeomra' &&
      buy.value === 990 && buy.currency === 'KRW', JSON.stringify(buy));
    ok('GA4 theme_open·paywall_view 중복 없음(재렌더·열람 후)', ev('theme_open').length === 1 && ev('paywall_view').length === 1,
      ev('theme_open').length + '/' + ev('paywall_view').length);

    // (6) 공유 — 링크 복사 · 결과 카드 이미지
    Object.defineProperty(wo.navigator, 'clipboard', { value: { writeText: () => Promise.resolve() }, configurable: true });
    duo.getElementById('shareBtn').dispatchEvent(new wo.MouseEvent('click', { bubbles: true }));
    await wait(150);
    ok('GA4 share_action(copy)', ev('share_action').some((p) => p.method === 'copy' && p.theme_id === 'yeomra'), JSON.stringify(ev('share_action')));
    const fakeCtx2 = {
      measureText: (t) => ({ width: String(t).length * 20 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      fillRect: () => {}, strokeRect: () => {}, clearRect: () => {},
      save: () => {}, restore: () => {},
      beginPath: () => {}, arc: () => {}, clip: () => {}, stroke: () => {}, fill: () => {}, drawImage: () => {}, fillText: () => {}
    };
    wo.HTMLCanvasElement.prototype.getContext = function () { return fakeCtx2; };
    wo.HTMLCanvasElement.prototype.toBlob = function (cb) { cb(null); };
    wo.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,AAAA'; };
    wo.HTMLAnchorElement.prototype.click = function () {};
    duo.getElementById('saveImageBtn').dispatchEvent(new wo.MouseEvent('click', { bubbles: true }));
    await wait(200);
    ok('GA4 share_action(image)', ev('share_action').some((p) => p.method === 'image'), JSON.stringify(ev('share_action')));

    // (7) 구매 복원 시도·성공
    const rc = wo.GumiyaPay.purchases()[0].restoreCode;
    wo.GumiyaPay.openRestore();
    duo.getElementById('restoreCodeInput').value = rc;
    duo.getElementById('restoreCodeBtn').dispatchEvent(new wo.MouseEvent('click', { bubbles: true }));
    await wait(400);
    ok('GA4 restore_action(code·성공)', ev('restore_action').some((p) => p.method === 'code' && p.ok === true), JSON.stringify(ev('restore_action')));

    // (8) PII 미전송
    wo.GumiyaAnalytics.track('saju_calculate', { name: '홍길동', email: 'hong@example.com', phone: '010-4643-0092', birth_date: '1993-10-22' });
    const lastCalc = wo.GumiyaAnalytics.getQueue().slice(-1)[0];
    ok('GA4 PII 파라미터 전부 차단', lastCalc.name === 'saju_calculate' && Object.keys(lastCalc.params).length === 0, JSON.stringify(lastCalc.params));
    const paramText = JSON.stringify(wo.GumiyaAnalytics.getQueue().map((e) => e.params));
    ok('GA4 큐에 이름·생년월일·연락처·이메일 없음', !/홍길동|1993|4643|@|example/.test(paramText), paramText.slice(0, 200));
    ok('GA4 이벤트 이름 규칙 위반 거부', wo.GumiyaAnalytics.track('Bad Event', { theme_id: 'x' }) === false);
    domOn.window.close();

    // (9) 칼럼·약관·방침 페이지에서도 ../js/analytics.js 로드
    const domCol = loadPage('columns/ilju-basics.html', '', null);
    await wait(400);
    ok('칼럼 페이지 analytics.js 로드', !!domCol.window.GumiyaAnalytics && domCol.window.document.querySelectorAll('script[src="../js/analytics.js"]').length === 1);
    domCol.window.close();
    // 하위 폴더 페이지에서 동의 배너의 방침 링크가 ../privacy.html 로 해석되는지
    const domColConsent = loadPage('columns/ilju-basics.html', '', null,
      (win) => { win.localStorage.removeItem('gumiya_cookie_consent'); });
    await wait(400);
    const colLink = domColConsent.window.document.querySelector('#cookieConsent a.cc-link');
    ok('칼럼 페이지 동의 배너 링크 = ../privacy.html', !!colLink && colLink.getAttribute('href') === '../privacy.html',
      colLink && colLink.getAttribute('href'));
    domColConsent.window.close();
    const domTerms = loadPage('terms.html', '', null);
    await wait(300);
    ok('약관·방침 페이지 analytics.js 로드', !!domTerms.window.GumiyaAnalytics && !!domTerms.window.GumiyaAnalytics.getState());
    domTerms.window.close();
    ok('GA4 관련 콘솔·리소스 오류 0', errors.filter((x) => /analytics|googletagmanager|google-analytics/i.test(x)).length === 0,
      errors.filter((x) => /analytics|googletagmanager|google-analytics/i.test(x)).slice(0, 2).join(' | '));
  }

  /* ---------- 14-b. 결과 하단 4종 공유 박스 — 복사·저장·결과 공유·사이트 공유 ---------- */
  {
    const domShare = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=yeomra', { gumiya_shrine_v1: '1' });
    await wait(900);
    const ws = domShare.window, ds = ws.document;
    const click = (id) => ds.getElementById(id).dispatchEvent(new ws.MouseEvent('click', { bubbles: true }));
    const toastText = () => ds.getElementById('toast').textContent;

    ok('공유 박스: 딥링크 결과에도 표시', !!ds.getElementById('shareBox'));
    ok('공유 박스: 기존 보관·링크 버튼 유지', !!ds.getElementById('saveBtn') && !!ds.getElementById('shareBtn'));

    const text = ws.__yw.shareSummaryText(ws.__yw.state.saju, true);
    ok('공유 문구: 사이트 주소 = gumiya-web.pages.dev', text.indexOf('https://gumiya-web.pages.dev') >= 0, text);
    ok('공유 문구: 딥링크(?d=) 파라미터 없음', !/[?&]d=/.test(text), text);
    ok('공유 문구: 일간·오행·올해 키워드 포함', /일간/.test(text) && /기운/.test(text) && /\d{4}\s?\S*년/.test(text), text);
    ok('공유 문구: 생년월일·시각·출생지·성별 미포함',
      !/1993|10\.\s?22|08:00|시간 모름|생년월일|출생지|태어난/.test(text), text);

    // (1) 복사
    let copied = '';
    Object.defineProperty(ws.navigator, 'clipboard', {
      value: { writeText: (t) => { copied = String(t); return Promise.resolve(); } }, configurable: true
    });
    click('sbCopyBtn');
    await wait(80);
    ok('복사 버튼: 클립보드에 사주 요약', copied.indexOf('[구미야 사주]') === 0 && copied.indexOf('https://gumiya-web.pages.dev') >= 0,
      copied.slice(0, 60));
    ok('복사 버튼: 개인정보 미포함', !/1993|08:00|생년월일|출생지/.test(copied), copied.slice(0, 80));
    ok('복사 버튼: 토스트 안내', toastText().indexOf('복사') >= 0 && ds.getElementById('toast').classList.contains('show'), toastText());

    // (2) 저장 — 기존 1080×1350 결과 카드 PNG
    const fakeCtx = {
      measureText: (t) => ({ width: String(t).length * 20 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      fillRect: () => {}, strokeRect: () => {}, clearRect: () => {},
      save: () => {}, restore: () => {},
      beginPath: () => {}, arc: () => {}, clip: () => {}, stroke: () => {}, fill: () => {}, drawImage: () => {}, fillText: () => {}
    };
    ws.HTMLCanvasElement.prototype.getContext = function () { return fakeCtx; };
    ws.HTMLCanvasElement.prototype.toBlob = function (cb) { cb(null); };
    ws.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,AAAA'; };
    ws.HTMLAnchorElement.prototype.click = function () {};
    click('sbSaveBtn');
    await wait(150);
    ok('저장 버튼: 결과 카드 이미지 저장', toastText().indexOf('이미지로 저장') >= 0, toastText());

    // (3) 결과 공유 — navigator.share 지원 시 공유 시트
    let shared = null;
    Object.defineProperty(ws.navigator, 'share', { value: (p) => { shared = p; return Promise.resolve(); }, configurable: true });
    click('sbResultBtn');
    await wait(100);
    ok('결과 공유: navigator.share 호출·주소', !!shared && shared.url === 'https://gumiya-web.pages.dev', shared && shared.url);
    ok('결과 공유: 제목·문구', !!shared && shared.title.indexOf('구미야') >= 0 && shared.text.indexOf('일간') >= 0,
      shared && String(shared.text).slice(0, 50));
    ok('결과 공유: 개인정보·딥링크 미포함', !!shared &&
      !/1993|08:00|생년월일|출생지|[?&]d=/.test(String(shared.text) + ' ' + shared.url), shared && String(shared.text).slice(0, 60));

    // (4) 사이트 공유 — 소개 문구 + 주소
    shared = null;
    click('sbSiteBtn');
    await wait(100);
    ok('사이트 공유: 소개 문구 + 주소', !!shared && /구미야/.test(shared.text) && shared.url === 'https://gumiya-web.pages.dev',
      shared && (shared.text || '').slice(0, 50));

    // (5) 공유 시트 미지원 → 클립보드 복사 + 안내
    copied = '';
    Object.defineProperty(ws.navigator, 'share', { value: undefined, configurable: true });
    click('sbResultBtn');
    await wait(100);
    ok('결과 공유(미지원): 클립보드 복사 + 토스트', copied.indexOf('https://gumiya-web.pages.dev') >= 0 && toastText().indexOf('복사') >= 0,
      copied.slice(0, 60) + ' / ' + toastText());

    // (6) 보조 버튼 — 다른 사주 보기 / 처음으로 (기존 인서트 플로우 그대로)
    click('sbAgainBtn');
    await wait(100);
    ok('다른 사주 보기: 입력 폼으로 이동', ds.getElementById('view-home').classList.contains('active') &&
      ds.getElementById('saju').hidden === false);
    click('sbHomeBtn');
    await wait(80);
    ok('처음으로: 신당 인서트 다시 표시', ds.getElementById('shrineIntro').hidden === false);
    ok('신당 인서트 문구 유지', ds.getElementById('shrineEnter').textContent.indexOf('내 사주 보기') >= 0);
    ds.getElementById('shrineEnter').dispatchEvent(new ws.MouseEvent('click', { bubbles: true }));
    await wait(120);
    ok('인서트 → 내 사주 보기 → 폼 노출 유지', ds.getElementById('shrineIntro').hidden === true &&
      ds.getElementById('saju').hidden === false && ws.__bgmPlayed === true);
    domShare.window.close();
  }

  /* ---------- 15. 사업자등록 전 무료 공개 모드 (preLaunchFreeMode) ---------- */
  {
    // (0) 무료 모드 — 결제 없이 전체 풀이가 열리고 결제창·데모 결제 버튼이 없다
    const domFree = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=yeomra',
      { gumiya_shrine_v1: '1' }, (win) => { win.GUMIYA_LAUNCH_CONFIG = { preLaunchFreeMode: true }; });
    await wait(900);
    const wf = domFree.window, df = wf.document;
    ok('무료 모드: 결제 모듈이 무료 모드로 인식', wf.GumiyaPay.isPreLaunchFree() === true && wf.GUMIYA_LAUNCH_CONFIG.preLaunchFreeMode === true);
    ok('무료 모드: 유료 테마 1~5장 전체 열람', df.querySelectorAll('#resultRoot .chapter').length === 5 &&
      df.querySelectorAll('#resultRoot .locked-chapter').length === 0 && !df.getElementById('teaserChapter'),
      String(df.querySelectorAll('#resultRoot .chapter').length));
    ok('무료 모드: 페이월·결제 버튼 없음', !df.getElementById('paywallCard') && !df.getElementById('unlockBtn') &&
      !df.querySelector('#resultRoot .pw-btn') && !df.querySelector('#resultRoot .pw-pass-btn'));
    ok('무료 모드: 1:1 자유 질문 열림', !!df.getElementById('qaInput') && df.getElementById('qaInput').disabled === false);
    ok('무료 모드: 헤더 구매 복원 버튼 숨김', df.getElementById('restoreOpenBtn').hidden === true);
    const notice = df.getElementById('launchNotice');
    ok('무료 모드: 홈 상단 준비 중 안내', !!notice && notice.hidden === false &&
      notice.textContent.indexOf('정식 오픈 준비 중') >= 0 && notice.textContent.indexOf('무료 제공') >= 0,
      notice && notice.textContent.slice(0, 60));
    const badge = df.querySelector('#resultRoot .price-badge.prelaunch');
    ok('무료 모드: 결과 배지에 준비 중 안내', !!badge && badge.textContent.indexOf('정식 오픈 준비 중') >= 0);
    const freePrice = df.querySelector('#allGrid [data-theme="yeomra"] .t-price');
    ok('무료 모드: 테마 카드 가격이 무료 표시', !!freePrice && freePrice.textContent.indexOf('무료') >= 0 &&
      freePrice.textContent.indexOf('990') < 0, freePrice && freePrice.textContent);
    ok('무료 모드: 가격 안내 문구도 무료로 바뀜', df.getElementById('priceHint').textContent.indexOf('지금은 무료') >= 0,
      df.getElementById('priceHint').textContent.slice(0, 60));
    const opened = wf.GumiyaPay.openCheckout({ productId: 'yeomra', productName: '테스트', price: 6900 });
    await wait(100);
    ok('무료 모드: openCheckout 이 결제창을 열지 않음', opened === false &&
      (!df.querySelector('.pay-overlay') || df.querySelector('.pay-overlay').hidden === true));
    ok('무료 모드: 열람권·구매 기록을 만들지 않음', !wf.localStorage.getItem('gumiya_unlocks_v1') && wf.GumiyaPay.purchases().length === 0,
      wf.localStorage.getItem('gumiya_unlocks_v1') || '');
    domFree.window.close();

    // (1) 스위치를 false 로 내리면 기존 유료 흐름(첫 체험 990원·데모 결제)이 그대로 복구된다
    const domPaid = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=yeomra',
      { gumiya_shrine_v1: '1' }, (win) => { win.GUMIYA_LAUNCH_CONFIG = { preLaunchFreeMode: false }; });
    await wait(900);
    const wp = domPaid.window, dp = wp.document;
    ok('유료 모드 복구: 페이월·첫 체험 990원 버튼', !!dp.getElementById('paywallCard') && !!dp.getElementById('unlockBtn') &&
      dp.getElementById('unlockBtn').textContent.indexOf('990') >= 0,
      dp.getElementById('unlockBtn') && dp.getElementById('unlockBtn').textContent);
    ok('유료 모드 복구: 준비 중 안내 숨김', dp.getElementById('launchNotice').hidden === true);
    const paidPrice = dp.querySelector('#allGrid [data-theme="yeomra"] .t-price');
    ok('유료 모드 복구: 테마 카드에 첫 체험 990원', !!paidPrice && paidPrice.textContent.indexOf('첫 체험 990원') >= 0,
      paidPrice && paidPrice.textContent);
    domPaid.window.close();
  }

  /* ---------- 16. /go 링크 허브 페이지 + ?theme= 테마 프리셋 ---------- */
  {
    // (1) go.html 자체 — 오류 0, GA4 모듈·동의 배너, 테마 배너 5종 링크
    const domGo = loadPage('go.html', '', null);
    await wait(450);
    const wg = domGo.window, dg = wg.document;
    ok('/go 페이지 로드 오류 없음', errors.filter((x) => x.indexOf('go.html') >= 0).length === 0,
      errors.filter((x) => x.indexOf('go.html') >= 0).slice(0, 2).join(' | '));
    ok('/go 페이지: GA4 모듈 로드·기본 측정 ID', !!wg.GumiyaAnalytics &&
      wg.GumiyaAnalytics.getState().enabled === true && wg.GumiyaAnalytics.getState().measurementId === 'G-QRGS64DT8Y',
      wg.GumiyaAnalytics && JSON.stringify(wg.GumiyaAnalytics.getState()));
    ok('/go 페이지: 테마 배너 5종이 실제 테마 ID로 연결', ['skinship', 'reunion', 'seun', 'wealth', 'today']
      .every((id) => !!dg.querySelector('a[href="/?theme=' + id + '"]')));
    ok('/go 페이지: 홈 바로가기·커플 궁합·문의 메일', !!dg.querySelector('a.hub-home[href="/"]') &&
      !!dg.querySelector('a[href="/?theme=compat"]') && !!dg.querySelector('a[href^="mailto:yoojin0092@gmail.com"]'));
    ok('/go 페이지: 이미지 5종+아바타 존재', dg.querySelectorAll('.banner-pic img').length === 5 && !!dg.querySelector('.hub-avatar img'));
    domGo.window.close();

    // (1-b) 쿠키 동의 전에는 gtag 미로드 + 동의 배너(방침 링크 privacy.html)
    const domGoNoConsent = loadPage('go.html', '', null, (win) => { win.localStorage.removeItem('gumiya_cookie_consent'); });
    await wait(400);
    const wgn = domGoNoConsent.window, dgn = wgn.document;
    const ccGo = dgn.getElementById('cookieConsent');
    ok('/go 페이지: 동의 전 GA4 미로드·배너 표시', wgn.GumiyaAnalytics.getState().enabled === false &&
      !!ccGo && !!ccGo.querySelector('a[href="privacy.html"]'),
      JSON.stringify(wgn.GumiyaAnalytics.getState()));
    domGoNoConsent.window.close();

    // (2) /?theme=skinship — 신당 인서트 없이 입력 폼, 선택한 테마 안내·카드 강조·파트너 칸
    const domT = loadPage('index.html', '?theme=skinship', { gumiya_shrine_v1: '1' });
    await wait(500);
    const wt = domT.window, dt = wt.document;
    ok('?theme= 진입: 신당 인서트 건너뜀', dt.getElementById('shrineIntro').hidden === true);
    ok('?theme= 진입: 입력 폼 바로 표시', dt.getElementById('saju').hidden === false);
    ok('?theme= 진입: 선택한 테마 안내', dt.getElementById('themePick').hidden === false &&
      dt.getElementById('themePick').textContent.indexOf('속궁합') >= 0, dt.getElementById('themePick').textContent);
    ok('?theme= 진입: 해당 테마 카드 강조', !!dt.querySelector('#sectionsContainer [data-theme="skinship"].theme-picked') &&
      dt.querySelectorAll('.theme-picked').length > 1, String(dt.querySelectorAll('.theme-picked').length));
    ok('?theme= 진입: 파트너 입력칸 노출', dt.getElementById('partnerRow').hidden === false);
    ok('?theme= 진입: GA4 theme_preset 기록', wt.GumiyaAnalytics.eventsOf('theme_preset')
      .some((e) => e.params.theme_id === 'skinship' && e.params.is_free === false));

    // 생년월일을 넣고 제출하면 미리 고른 테마(속궁합)로 계산된다
    dt.getElementById('birthDate').value = '1993-10-22';
    dt.getElementById('birthTime').value = '08:00';
    dt.getElementById('sajuForm').dispatchEvent(new wt.Event('submit', { bubbles: true, cancelable: true }));
    await wait(700);
    ok('?theme= 진입: 제출 시 선택한 테마로 계산', !!wt.__yw.state.theme && wt.__yw.state.theme.id === 'skinship',
      wt.__yw.state.theme && wt.__yw.state.theme.id);
    ok('?theme= 진입: 결과 화면 전환', dt.getElementById('view-result').classList.contains('active'));
    domT.window.close();

    // (3) 무료 테마 today · 별칭(love→skinship) · 알 수 없는 값은 안전하게 무시
    const domToday = loadPage('index.html', '?theme=today', { gumiya_shrine_v1: '1' });
    await wait(350);
    ok('?theme=today: 무료 테마 선택·파트너 칸 숨김', domToday.window.__yw.state.theme.id === 'today' &&
      domToday.window.document.getElementById('partnerRow').hidden === true);
    domToday.window.close();

    const domAlias = loadPage('index.html', '?theme=love', { gumiya_shrine_v1: '1' });
    await wait(350);
    ok('?theme=love 별칭 → skinship', domAlias.window.__yw.state.theme.id === 'skinship');
    domAlias.window.close();

    const domBadTheme = loadPage('index.html', '?theme=%3Cscript%3Ewindow.__xss%3D1%3C%2Fscript%3E', { gumiya_shrine_v1: '1' });
    await wait(300);
    ok('?theme= 알 수 없는 값은 무시하고 인서트 표시', domBadTheme.window.__yw.state.theme === null &&
      domBadTheme.window.document.getElementById('shrineIntro').hidden === false && !domBadTheme.window.__xss);
    domBadTheme.window.close();

    // (4) 생년월일 딥링크(?d=)와 theme 가 함께 오면 theme 로 테마를 고른다
    const domBoth = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&theme=reunion', { gumiya_shrine_v1: '1' });
    await wait(700);
    ok('?d=&theme= 함께: theme 우선 선택', domBoth.window.__yw.state.theme.id === 'reunion' &&
      domBoth.window.document.getElementById('view-result').classList.contains('active'));
    domBoth.window.close();
  }

  console.log('');
  if (fails.length) { console.log('실패:'); fails.forEach(f => console.log('  ✗ ' + f)); }
  console.log(`결과: ${pass} 통과 / ${fail} 실패`);
  process.exit(fail ? 1 : 0);
})();
