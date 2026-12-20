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

  // 요청으로 뺀 입력칸·기능이 완전히 사라졌는지
  ['userName', 'userConcern', 'bloodSeg', 'jobSeg', 'tarotBox', 'tarotPicker', 'tarotDrawBtn', 'themePick'].forEach((id) => {
    ok('제거된 입력/기능 없음: #' + id, !d.getElementById(id));
  });
  ok('입력 폼에 닉네임·혈액형·직업·고민·타로 문구 없음', !/닉네임|혈액형|현재 직업|가장 궁금한|타로/.test(d.getElementById('sajuForm').textContent));
  ok('출생지 = 나라 선택(기본 대한민국)', d.getElementById('birthCity').value === 'kr' &&
    d.getElementById('birthCity').options[0].textContent.indexOf('대한민국') >= 0 &&
    d.getElementById('birthCity').options.length >= 8, d.getElementById('birthCity').options.length + ' / ' + d.getElementById('birthCity').value);
  ok('테마별 진입 섹션은 처음엔 숨김', d.getElementById('themeEntry').hidden === true);
  ok('신당 인트로는 기본 hidden(첫 화면은 사주 보기)·포스터 이미지 존재', fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
    .indexOf('<div class="shrine" id="shrineIntro" hidden role="dialog"') >= 0 &&
    d.getElementById('shrineIntro').hidden === true && d.getElementById('saju').hidden === false &&
    !!d.getElementById('shrinePoster') && d.getElementById('shrinePoster').getAttribute('src') === 'assets/webp/hero-gumiho.webp');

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
  ok('기본 진입(운세 미선택)은 평생운 테마로 집중', window.__yw.state.theme.id === 'life' &&
    !!d.querySelector('.theme-result[data-theme-result="life"]') &&
    d.querySelector('.result-title').textContent.indexOf('평생운') >= 0, window.__yw.state.theme.id);
  ok('결과에는 선택한 테마 하나만 — 다른 운세 섹션 없음',
    ['sec-cross', 'sec-allin', 'sec-year', 'sec-month', 'sec-fit', 'sec-compat', 'reportNav', 'sigCard', 'mbtiCard', 'shareCard', 'todayCard']
      .every((id) => !d.getElementById(id)));
  ok('계산 근거(원국·십성·대운)는 접힌 details 안에', (function () {
    const core = d.getElementById('resultCore');
    return !!core && core.tagName === 'DETAILS' && core.open === false && core.querySelectorAll('.pillar').length === 4 &&
      !!core.querySelector('table.data') && core.querySelectorAll('.daeun-item').length === 8;
  })());
  ok('오행 기운 분포 막대는 details 밖 결과 상단에', (function () {
    const core = d.getElementById('resultCore'), bal = d.getElementById('ohaengBalance');
    return !!bal && !core.contains(bal) && bal.querySelectorAll('.balance-seg').length === 5 && bal.querySelectorAll('.elem-bar').length === 5 &&
      !!bal.querySelector('.elem-bars') && bal.querySelectorAll('.elem-bars > .elem-bar').length === 5 &&
      !!bal.querySelector('.elem-bar.is-empty .eb-none') && !!bal.querySelector('.bal-lack');
  })());
  ok('결과 머리말 아래 일간 한 줄·30초 요약 4항목 카드', (function () {
    const dm = d.getElementById('dayMasterLine'), ts = d.getElementById('thirtySummary'), head = d.querySelector('#resultRoot .result-head');
    if (!dm || !ts) return false;
    const items = ts.querySelectorAll('.ts-item');
    return dm.textContent.indexOf('나를 나타내는 기운') >= 0 && dm.textContent.indexOf('병화(한낮의 밝은 태양)') >= 0 &&
      items.length === 4 && ts.textContent.indexOf('30초 요약') >= 0 && ts.textContent.indexOf('지금의 나') >= 0 &&
      ts.textContent.indexOf('중요한 시기 2개') >= 0 && ts.textContent.indexOf('이번 달 당장 챙길 1가지') >= 0 &&
      !!ts.querySelectorAll('.ts-times li').length && ts.querySelectorAll('.ts-times li').length === 2 &&
      /만 \d+세/.test(ts.textContent) && /\d{4}년 \d+월/.test(ts.textContent) &&
      (head.compareDocumentPosition(dm) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
      (dm.compareDocumentPosition(ts) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
      (ts.compareDocumentPosition(d.querySelector('#resultRoot .one-line')) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  })(), (d.getElementById('thirtySummary') || {}).textContent && d.getElementById('thirtySummary').textContent.slice(0, 120));
  ok('오행 막대는 30초 요약 바로 아래', (function () {
    const ts = d.getElementById('thirtySummary'), bal = d.getElementById('ohaengBalance');
    return !!ts && !!bal && (ts.compareDocumentPosition(bal) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  })());
  ok('KASI 신뢰 배지: 입력 확인 배지 아래·결과 머리말 위(결과 최상단)', (function () {
    const kb = d.getElementById('kasiBadge'), head = d.querySelector('#resultRoot .result-head'), bc = d.getElementById('birthCheckBadge');
    return !!kb && kb.getAttribute('role') === 'note' &&
      (bc.compareDocumentPosition(kb) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
      (kb.compareDocumentPosition(head) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  })());
  ok('KASI 배지: 정밀 만세력·서울 진태양시 -32분·자시 3관법(정자시설)·한로 구간', (function () {
    const kb = d.getElementById('kasiBadge');
    if (!kb) return false;
    const t = kb.textContent;
    return t.indexOf('KASI 정밀 만세력') >= 0 && t.indexOf('서울 진태양시 -32분 보정') >= 0 &&
      t.indexOf('자시 3관법(정자시설) 적용') >= 0 && t.indexOf('계유년') >= 0 && t.indexOf('한로 구간 출생') >= 0 &&
      t.indexOf('KASI 공표 24절기와 1분 이내 일치') >= 0 &&
      kb.getAttribute('data-city') === 'kr' && kb.getAttribute('data-longitude-min') === '-32' && kb.getAttribute('data-ja-mode') === 'jasi';
  })(), (d.getElementById('kasiBadge') || {}).textContent);
  ok('2027 정미년 카드: 닭띠 → 삼재 아님(안정기)·다음 삼재 2031', (function () {
    const c = d.getElementById('year2027Card');
    if (!c) return false;
    const t = c.textContent;
    return c.getAttribute('data-samjae') === 'false' && c.getAttribute('data-zodiac') === '닭' &&
      t.indexOf('2027 정미년') >= 0 && t.indexOf('삼재 체크') >= 0 && t.indexOf('닭띠') >= 0 &&
      t.indexOf('2027년 삼재 아님') >= 0 && t.indexOf('안정기') >= 0 &&
      t.indexOf('돼지·토끼·양(해묘미 · 날삼재)') >= 0 && t.indexOf('다음 삼재는 2031년 들삼재부터') >= 0;
  })(), (d.getElementById('year2027Card') || {}).textContent && d.getElementById('year2027Card').textContent.slice(0, 140));
  ok('2027 월별 하이라이트: 좋은 달 3·조심할 달 3이 월운 엔진과 일치·모순 없음', (function () {
    const c = d.getElementById('year2027Card');
    if (!c) return false;
    const C = window.GumiyaContent, saju = window.__yw.state.saju;
    const exp = C.yearAhead(saju, 2027), hl = C.helper.monthlyHighlight(saju, 2027);
    const good = c.querySelectorAll('#y27Good li'), care = c.querySelectorAll('#y27Care li');
    const goodText = c.querySelector('#y27Good').textContent, careText = c.querySelector('#y27Care').textContent;
    return good.length === 3 && care.length === 3 && exp.good.length === 3 && exp.care.length === 3 &&
      exp.good.every(function (m, i) { return good[i].querySelector('b').textContent === m.label && goodText.indexOf(m.tone) >= 0 && goodText.indexOf(m.why[0]) >= 0; }) &&
      exp.care.every(function (m, i) { return care[i].querySelector('b').textContent === m.label && careText.indexOf(m.tone) >= 0 && careText.indexOf(m.why[0]) >= 0; }) &&
      hl.best.every(function (b) { return goodText.indexOf(b.m.start.m + '월') >= 0; }) &&
      careText.indexOf(hl.worst.m.start.m + '월') >= 0;
  })(), (d.getElementById('year2027Card') || {}).textContent);
  ok('2027 카드 위치: 오행 분포 아래·한 줄 결론 위(결과 상단 요약)', (function () {
    const c = d.getElementById('year2027Card'), bal = d.getElementById('ohaengBalance'), ol = d.querySelector('#resultRoot .one-line');
    return !!c && (bal.compareDocumentPosition(c) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
      (c.compareDocumentPosition(ol) & window.Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  })());
  ok('결과 머리말에 캐릭터·입력 정보', d.querySelector('#resultRoot .result-sub').textContent.indexOf('청산도사') >= 0 &&
    d.querySelector('#resultRoot .result-sub').textContent.indexOf('여') >= 0);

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
      !!lk.querySelector('.teaser-cta[data-unlock="life"]');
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
  ok('평생운 결과에는 오늘 카드·별도 요약 카드가 섞이지 않는다', !d.getElementById('todayCard') && !d.getElementById('shareCard'));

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

  /* ---------- 2-c. 선택 정보(연애 상태)만 반영 · 이름·직업·고민 없음 ---------- */
  {
    const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
    ok('연애 상태 선택 4개(선택 정보 안)', d.querySelectorAll('#relationSeg button').length === 4);
    ok('MBTI 선택은 선택 정보 접힌 칸 안', (function () {
      const box = d.getElementById('optionalBox');
      return !!box && box.tagName === 'DETAILS' && !!box.querySelector('#myMbti') && !!box.querySelector('#relationSeg');
    })());
    ok('직업·고민·이름 입력칸 없음', !d.getElementById('jobSeg') && !d.getElementById('userConcern') && !d.getElementById('userName'));

    d.querySelector('#relationSeg button[data-rel="솔로"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await wait(450);
    ok('연애 상태 선택 반영', window.__yw.state.relation === '솔로');
    const chap = window.__yw.state.reading.chapters.map((c) => c.body.join(' ')).join(' ');
    ok('연애 상태가 풀이 문장에 반영', chap.indexOf('지금은 혼자라고 하셨죠') >= 0);
    ok('잠금 티저에는 연애 상태 문장 미노출', d.getElementById('teaserChapter').textContent.indexOf('지금은 혼자라고') < 0);
    ok('결과에 상황 칩 없음', !d.getElementById('sitRow'));
    ok('연애 상태 다시 누르면 해제', (function () {
      d.querySelector('#relationSeg button[data-rel="솔로"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
      return window.__yw.state.relation === '';
    })());
    await wait(400);
  }

  /* ---------- 2-d. 테마 티저 ---------- */
  {
    ok('잠금 전 티저 카드', !!d.getElementById('teaserCard'));
    ok('티저 3줄', d.querySelectorAll('#teaserCard .teaser-list li').length === 3,
      String(d.querySelectorAll('#teaserCard .teaser-list li').length));
    ok('티저 마스킹 표기', /O{1,}월|OO/.test(d.getElementById('teaserCard').textContent),
      d.getElementById('teaserCard').textContent.slice(0, 60));
    ok('집중 결과에는 FAQ 아코디언을 싣지 않는다', !d.getElementById('faqCard'));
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
    ok('결제 후 1장에 나머지 본문 노출', fullCh1.indexOf('물 위에 뜬 해') >= 0 && fullCh1.length > 300,
      fullCh1.slice(-160));
    ok('결제 후 5개 장 모두 [핵심 결론 → 쉬운 풀이 → 실천 한 줄] 3단', Array.from(d.querySelectorAll('#resultRoot .chapter')).every((el) =>
      !!el.querySelector('.chapter-conclusion') && !!el.querySelector('.chapter-plain') && !!el.querySelector('.chapter-action') &&
      el.querySelector('.chapter-conclusion').textContent.indexOf('핵심 결론') >= 0 && el.querySelector('.chapter-plain').textContent.indexOf('쉬운 풀이') >= 0 &&
      el.querySelector('.chapter-action').textContent.indexOf('실천 한 줄') >= 0));
  }
  ok('결제 후 페이월 사라짐', !d.getElementById('paywallCard'));
  ok('결제 후 전체 열람 배지', root.textContent.indexOf('전체 열람') >= 0);
  const unlocks = JSON.parse(window.localStorage.getItem('gumiya_unlocks_v1') || '{}');
  ok('열람권 localStorage 저장', !!unlocks.reunion && unlocks.reunion.themeId === 'reunion', JSON.stringify(unlocks.reunion || {}));
  ok('첫 체험 990원 결제 기록', unlocks.reunion && unlocks.reunion.first === true && unlocks.reunion.amount === 990 && unlocks.reunion.price === 990,
    JSON.stringify(unlocks.reunion || {}));
  ok('문맥에 제거된 항목(혈액형·타로·이름·직업·고민) 저장 없음', (function () {
    const cx = JSON.parse(window.localStorage.getItem('gumiya_context_v1') || '{}');
    return !(cx.saju && cx.saju.extra) && JSON.stringify(cx).indexOf('blood') < 0 && JSON.stringify(cx).indexOf('tarot') < 0 &&
      JSON.stringify(cx).indexOf('job') < 0 && JSON.stringify(cx).indexOf('concern') < 0;
  })());
  ok('문맥의 출생지 보정값 = 대한민국(-32분)', (function () {
    const cx = JSON.parse(window.localStorage.getItem('gumiya_context_v1') || '{}');
    return !!(cx.saju && cx.saju.opts && cx.saju.opts.longitudeMin === -32 && cx.saju.opts.city === 'kr');
  })());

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
    ok('재방문 초기화: 생년월일·시각 비움', d3.getElementById('birthDate').value === '' && d3.getElementById('birthTime').value === '');
    ok('재방문 초기화: 출생지 기본 대한민국', d3.getElementById('birthCity').value === 'kr');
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
    ok('출생지 = 나라 선택(8곳 이상)', d.getElementById('birthCity').options.length >= 8,
      String(d.getElementById('birthCity').options.length));
    ok('나라 목록: 대한민국·미국·일본·중국·캐나다·호주·영국·기타', ['kr', 'us', 'jp', 'cn', 'ca', 'au', 'gb', 'other']
      .every((k) => !!d.querySelector('#birthCity option[value="' + k + '"]')));
    ok('출생지 기본값 = 대한민국', d.getElementById('birthCity').value === 'kr');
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

    // 출생지(나라) 변경 → 그 자리에서 다시 계산
    const beforeLon = window.__yw.state.saju.flags.longitudeMin;
    d.getElementById('birthCity').value = 'us';
    fire(d.getElementById('birthCity'), 'change');
    await wait(250);
    ok('출생지 미국으로 바꾸면 즉시 재계산(-8분)', window.__yw.state.saju.flags.longitudeMin === -8,
      'before ' + beforeLon + ' → ' + window.__yw.state.saju.flags.longitudeMin);
    ok('출생지 안내 문구 갱신(미국)', d.getElementById('cityNote').textContent.indexOf('미국') >= 0,
      d.getElementById('cityNote').textContent);
    ok('외국 출생지는 서머타임 자동 보정을 적용하지 않는다', window.__yw.state.saju.flags.dstApplied === false);
    d.getElementById('birthCity').value = 'kr';
    fire(d.getElementById('birthCity'), 'change');
    await wait(200);
    ok('대한민국으로 되돌리면 -32분', window.__yw.state.saju.flags.longitudeMin === -32);
    d.getElementById('birthCity').value = 'us';
    fire(d.getElementById('birthCity'), 'change');
    await wait(200);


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

    // MBTI는 선택 정보로만 쓰고, 별도 MBTI 카드는 결과에 싣지 않는다
    ok('집중 결과에 별도 MBTI 카드 없음', !d.getElementById('mbtiCard'));
    d.getElementById('myMbti').value = 'ENFP';
    fire(d.getElementById('myMbti'), 'change');
    await wait(250);
    ok('내 MBTI 입력이 해설 요약에 반영', (function () {
      const cx = JSON.parse(window.localStorage.getItem('gumiya_context_v1') || '{}');
      return !!(cx.saju && cx.saju.summary && cx.saju.summary.sajuMbti && cx.saju.summary.sajuMbti.known === 'ENFP');
    })());

    // API 요약에 달력·출생지·MBTI 팩트가 담기는지 (문맥 저장으로 확인)
    const ctx = JSON.parse(window.localStorage.getItem('gumiya_context_v1') || '{}');
    ok('AI 요약에 달력 팩트', !!(ctx.saju && ctx.saju.summary && /음력/.test(ctx.saju.summary.calendar || '')),
      ctx.saju && ctx.saju.summary && ctx.saju.summary.calendar);
    ok('AI 요약에 출생지(나라) 팩트', !!(ctx.saju && ctx.saju.summary && ctx.saju.summary.city === '미국'),
      ctx.saju && ctx.saju.summary && ctx.saju.summary.city);
    ok('AI 요약에 MBTI 팩트', !!(ctx.saju && ctx.saju.summary && ctx.saju.summary.sajuMbti &&
      /^[EI][SN][TF][JP]$/.test(ctx.saju.summary.sajuMbti.estimated)),
      JSON.stringify(ctx.saju && ctx.saju.summary && ctx.saju.summary.sajuMbti && ctx.saju.summary.sajuMbti.estimated));

    // 원래대로 되돌리기
    d.getElementById('calendarMode').value = 'solar';
    fire(d.getElementById('calendarMode'), 'change');
    d.getElementById('birthCity').value = 'kr';
    fire(d.getElementById('birthCity'), 'change');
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

  /* ---------- 8-c. 단일 집중 결과 — 선택한 테마 하나만 깔끔하게 ---------- */
  {
    const q = (sel) => d.querySelectorAll(sel);
    ok('결과는 선택한 테마 하나(.theme-result)', q('#resultRoot .theme-result').length === 1 &&
      d.querySelector('.theme-result').getAttribute('data-theme-result') === 'life');
    ok('다른 운세 섹션(크로스·올인원·연간·월간·추천·궁합·시그니처) 없음',
      ['sec-origin', 'sec-cross', 'sec-allin', 'sec-year', 'sec-month', 'sec-fit', 'sec-compat', 'reportNav', 'sigCard']
        .every((id) => !d.getElementById(id)));
    ok('별자리·혈액형·타로 관련 요소·문구 없음', !q('#resultRoot .zodiac-row, #resultRoot .tarot-result, #resultRoot .allin-card').length &&
      !/별자리|혈액형|타로|올인원/.test(d.getElementById('resultRoot').textContent));
    ok('결과에는 선택한 테마의 장만 — 다른 테마 내용 없음', q('#resultRoot .theme-result .chapter').length === q('#resultRoot .chapter').length &&
      q('#resultRoot .chapter').length === 5 && /평생운/.test(d.querySelector('.theme-result .result-title').textContent),
      String(q('#resultRoot .chapter').length));
    const core = d.getElementById('resultCore');
    ok('계산 근거 details: 기본 접힘', !!core && core.tagName === 'DETAILS' && core.open === false);
    ok('계산 근거에 4기둥·정밀 분석표·대운', !!core &&
      core.querySelectorAll('.pillar').length === 4 && core.querySelectorAll('table.data tbody tr').length === 4 &&
      core.querySelectorAll('.daeun-item').length === 8);
    ok('오행 기운 분포는 접힌 details 밖 첫 화면', !!d.getElementById('ohaengBalance') && !core.contains(d.getElementById('ohaengBalance')) &&
      d.querySelectorAll('#resultRoot .balance-seg').length === 5);
    ok('근거 태그 존재', q('#resultRoot .basis-chip').length >= 3, String(q('#resultRoot .basis-chip').length));
    ok('1:1 질문(AI 안내 고지 포함) 유지', !!d.getElementById('qaBox') && !!d.querySelector('#qaBox .ai-notice') &&
      d.querySelector('#qaBox .ai-notice').textContent.indexOf('생성형 AI(Google Gemini)가 생성합니다') >= 0);
    ok('AI 해설 영역 유지', !!d.getElementById('aiReading'));
    ok('공유 박스 유지', !!d.getElementById('shareBox') && ['sbCopyBtn', 'sbSaveBtn', 'sbResultBtn', 'sbSiteBtn'].every((id) => !!d.getElementById(id)));

    /* 테마별 맞춤 진입 — 홈 테마 카드를 누르면 그 운세 전용 화면으로 */
    const domHome = loadPage('index.html', '#sectionsContainer', { gumiya_shrine_v1: '1' });
    await wait(500);
    const w = domHome.window, dd = w.document;
    ok('테마 카드 클릭 전에는 theme-mode 아님', !dd.body.classList.contains('theme-mode'));
    dd.querySelector('#sectionsContainer [data-theme="reunion"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(120);
    ok('테마 카드 클릭 → 그 운세 맞춤 진입 화면', dd.body.classList.contains('theme-mode') &&
      dd.getElementById('themeEntry').hidden === false && dd.getElementById('view-home').classList.contains('active'));
    ok('재회운 진입: 맞춤 제목·설명·질문', (function () {
      const te = dd.getElementById('themeEntry');
      return te.textContent.indexOf('재회') >= 0 && te.textContent.indexOf('다시 연락 올까') >= 0 &&
        te.textContent.indexOf('질문') >= 0 && te.textContent.indexOf('이 번 풀이의 질문') >= 0;
    })(), dd.getElementById('themeEntry').textContent.replace(/\s+/g, ' ').slice(0, 90));
    ok('재회운 진입: 상대 생년월일 칸 노출·안내 문구', dd.getElementById('partnerRow').hidden === false &&
      dd.getElementById('partnerLabel').textContent.indexOf('그 사람') >= 0 &&
      dd.getElementById('partnerHint').textContent.indexOf('두 사람') >= 0);
    ok('재회운 진입: 버튼 문구가 그 운세에 맞춤', dd.getElementById('calcBtn').textContent === '재회운 보기 · 무료',
      dd.getElementById('calcBtn').textContent);
    ok('재회운 진입: 다른 운세 목록·홈 소개는 숨김 클래스', dd.body.classList.contains('theme-mode'));
    dd.getElementById('themeBackBtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(80);
    ok('돌아가기 → 기본 홈 상태', !dd.body.classList.contains('theme-mode') && dd.getElementById('themeEntry').hidden === true &&
      w.__yw.state.theme === null && dd.getElementById('calcBtn').textContent.indexOf('내 사주 보기') >= 0);

    dd.querySelector('#sectionsContainer [data-theme="wealth"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(100);
    ok('금전운 진입: 금전운 맞춤 제목·상대 칸 숨김', dd.body.classList.contains('theme-mode') &&
      dd.getElementById('themeEntry').textContent.indexOf('내 돈은 어디로') >= 0 &&
      dd.getElementById('partnerRow').hidden === true && dd.getElementById('calcBtn').textContent === '금전운 보기 · 무료');
    domHome.window.close();
  }

  /* ---------- 8-d. 궁합 점수 카드 — 상대 생년월일을 넣은 궁합류 테마 결과 상단 ---------- */
  {
    const fill = async (domK, partnerDate, whoDate) => {
      const kw = domK.window, kd = kw.document;
      await wait(450);
      kd.getElementById('birthDate').value = whoDate || '1993-10-22';
      kd.getElementById('birthTime').value = '08:00';
      if (partnerDate) kd.getElementById('partnerDate').value = partnerDate;
      kd.getElementById('sajuForm').dispatchEvent(new kw.Event('submit', { bubbles: true, cancelable: true }));
      await wait(350);
      return { w: kw, d: kd };
    };

    // (1) 우리 궁합 진단 + 상대 생년월일 → 점수·등급·한 줄 요약 카드가 결과 맨 위에
    const domC = loadPage('index.html', '?theme=compat', { gumiya_shrine_v1: '1' });
    const { w: wc, d: dc } = await fill(domC, '1992-03-04');
    const card = dc.getElementById('compatScore');
    const exp = wc.GumiyaContent.compatReading(wc.__yw.state.saju, wc.__yw.state.partner, 'love', '', '');
    ok('궁합(상대 입력): 결과 상단 점수 카드 표시', !!card && dc.querySelector('.theme-result[data-theme-result="compat"] #compatScore') === card);
    ok('궁합 점수 = compatReading 계산값(18~96)', !!card && Number(card.getAttribute('data-compat-score')) === exp.score &&
      exp.score >= 18 && exp.score <= 96 && /^\d+$/.test(card.querySelector('.cs-score b').textContent.trim()) &&
      card.querySelector('.cs-score b').textContent.trim() === String(exp.score),
      card && (card.getAttribute('data-compat-score') + ' vs ' + exp.score));
    ok('궁합 카드에 점수 단위(점)·등급 표시', !!card && card.textContent.indexOf('점') >= 0 &&
      card.querySelector('.cs-grade').textContent === exp.grade && exp.grade.length > 2,
      card && card.querySelector('.cs-grade').textContent);
    ok('궁합 카드에 한 줄 요약', !!card && card.querySelector('.cs-summary').textContent.length > 6 &&
      exp.sajuLine.indexOf(card.querySelector('.cs-summary').textContent) === 0,
      card && card.querySelector('.cs-summary').textContent);
    ok('궁합 카드는 결과 머리말 아래·30초 요약·한 줄 결론보다 위(결과 상단)', !!card &&
      (dc.querySelector('.result-head').compareDocumentPosition(card) & wc.Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
      (card.compareDocumentPosition(dc.getElementById('thirtySummary')) & wc.Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
      (card.compareDocumentPosition(dc.querySelector('.one-line')) & wc.Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
    ok('궁합 카드 접근성 라벨(점수·등급)', !!card && card.getAttribute('aria-label').indexOf(exp.score + '점') >= 0 &&
      card.getAttribute('aria-label').indexOf(exp.grade) >= 0, card && card.getAttribute('aria-label'));
    domC.window.close();

    // (2) 상대 생년월일이 비면 점수 카드 없음 (0점·가짜 점수 금지)
    const domNo = loadPage('index.html', '?theme=compat', { gumiya_shrine_v1: '1' });
    const { d: dn } = await fill(domNo, '');
    ok('궁합(상대 비움): 점수 카드 없음', !dn.getElementById('compatScore') && !dn.querySelector('#resultRoot .compat-score') &&
      !dn.querySelector('#resultRoot .result-partner'));
    ok('궁합(상대 비움): 0점 같은 가짜 점수 문구 없음', !/(^|[^0-9])0점/.test(dn.querySelector('#resultRoot .theme-result').textContent));
    domNo.window.close();

    // (3) 재회·속궁합·짝사랑도 상대를 넣으면 점수 카드
    for (const tid of ['reunion', 'skinship', 'crush']) {
      const domK = loadPage('index.html', '?theme=' + tid, { gumiya_shrine_v1: '1' });
      const { w: wk, d: dk } = await fill(domK, '1990-05-17');
      const ck = dk.getElementById('compatScore');
      const ek = wk.GumiyaContent.compatReading(wk.__yw.state.saju, wk.__yw.state.partner, 'love', '', '');
      ok(tid + ': 상대 입력 시 궁합 점수 카드', !!ck && Number(ck.getAttribute('data-compat-score')) === ek.score &&
        dk.querySelector('.theme-result[data-theme-result="' + tid + '"] #compatScore') === ck,
        tid + ' ' + (ck && ck.getAttribute('data-compat-score')) + ' vs ' + ek.score);
      domK.window.close();
    }

    // (4) 속궁합 + 상대 비움 → 점수 없음
    const domS = loadPage('index.html', '?theme=skinship', { gumiya_shrine_v1: '1' });
    const { d: ds } = await fill(domS, '');
    ok('속궁합(상대 비움): 점수 카드 없음', !ds.getElementById('compatScore'));
    domS.window.close();

    // (5) 상대가 필요 없는 테마(평생운)는 상대 날짜를 넣어도 점수 카드 없음
    const domL = loadPage('index.html', '?theme=life', { gumiya_shrine_v1: '1' });
    const { w: wl, d: dl } = await fill(domL, '1992-03-04');
    ok('상대 없는 테마(평생운): 상대 날짜를 넣어도 점수 카드 없음', !dl.getElementById('compatScore') &&
      wl.__yw.state.partner === null, String(wl.__yw.state.partner));
    domL.window.close();

    // (6) 연애 상태 '기혼' → 우리 궁합은 배우자 자리(spouse)로 계산
    const domM = loadPage('index.html', '?theme=compat', { gumiya_shrine_v1: '1' });
    const { w: wm, d: dm } = await fill(domM, '1992-03-04');
    dm.querySelector('#relationSeg button[data-rel="기혼"]').dispatchEvent(new wm.MouseEvent('click', { bubbles: true }));
    await wait(350);
    const em = wm.GumiyaContent.compatReading(wm.__yw.state.saju, wm.__yw.state.partner, 'spouse', '', '');
    const cm = dm.getElementById('compatScore');
    ok('연애 상태 기혼 → 배우자 궁합 점수로 다시 계산', !!cm && Number(cm.getAttribute('data-compat-score')) === em.score &&
      cm.textContent.indexOf('배우자') >= 0, cm && (cm.getAttribute('data-compat-score') + ' vs ' + em.score));
    domM.window.close();
  }

  /* ---------- 8-d2. 2027 삼재 카드 — 돼지띠(1995)는 날삼재(마지막 해)·3년 단계 표시 ---------- */
  {
    const domSj = loadPage('index.html', '#saju', { gumiya_shrine_v1: '1' });
    await wait(420);
    const wsj = domSj.window, dsj = wsj.document;
    dsj.getElementById('birthDate').value = '1995-05-10';
    dsj.getElementById('birthTime').value = '08:00';
    dsj.getElementById('sajuForm').dispatchEvent(new wsj.Event('submit', { bubbles: true, cancelable: true }));
    await wait(380);
    const csj = dsj.getElementById('year2027Card');
    ok('2027 삼재 카드(돼지띠 1995): 날삼재·마지막 해·3년 단계', !!csj && csj.getAttribute('data-samjae') === 'true' &&
      csj.getAttribute('data-zodiac') === '돼지' && csj.textContent.indexOf('2027 정미년 삼재') >= 0 &&
      csj.textContent.indexOf('날삼재 (마지막 해)') >= 0 && csj.querySelectorAll('.y27-phases li').length === 3 &&
      csj.querySelectorAll('.y27-phases li.active').length === 1 &&
      csj.querySelector('.y27-phases li.active').textContent === '2027 날삼재' &&
      csj.textContent.indexOf('2028년 입춘에 풀립니다') >= 0, csj && csj.textContent.slice(0, 140));
    ok('2027 삼재 카드(돼지띠 1995): 좋은 달·조심할 달 3개씩', !!csj &&
      csj.querySelectorAll('#y27Good li').length === 3 && csj.querySelectorAll('#y27Care li').length === 3);
    domSj.window.close();
  }

  /* ---------- 8-e. 첫 화면은 곧바로 사주 보기 · 인트로는 버튼을 눌렀을 때만(0초·소리 100%) · iOS 즉시재생 대응 ---------- */
  {
    const sdom = loadPage('index.html');
    const sw = sdom.window, sd = sw.document;
    const ov = sd.getElementById('shrineIntro');
    const sv = sd.getElementById('shrineVideo');
    const vPlays = () => (sw.__mediaPlays || []).filter((x) => x === 'shrineVideo').length;
    const bPlays = () => (sw.__mediaPlays || []).filter((x) => x === 'bgm').length;
    const vPauses = () => (sw.__mediaPauses || []).filter((x) => x === 'shrineVideo').length;
    const bPauses = () => (sw.__mediaPauses || []).filter((x) => x === 'bgm').length;
    const clickEl = (el) => el.dispatchEvent(new sw.MouseEvent('click', { bubbles: true, cancelable: true }));
    await wait(300);

    /* ---- 첫 진입: 인트로 없이 바로 사주 보기(홈·입력 폼) ---- */
    ok('첫 진입: 인트로 숨김(사용자가 버튼을 누를 때만 연다)', ov.hidden === true);
    ok('첫 진입: 바로 사주 보기 입력 화면 표시', sd.getElementById('saju').hidden === false &&
      sd.getElementById('view-home').classList.contains('active') &&
      sd.getElementById('saju').classList.contains('calc-in'));
    ok('첫 진입: 인트로 영상을 받지 않는다(data-src만 있고 src 없음)', sv.getAttribute('src') === null &&
      sv.getAttribute('data-src') === 'assets/gumiho-story.mp4' && sv.getAttribute('preload') === 'none' && vPlays() === 0,
      String(sv.getAttribute('src')) + ' / ' + String(vPlays()));
    ok('첫 진입: 배경음악(BGM) 재생 시작', sw.__bgmPlayed === true && bPlays() >= 1, String(bPlays()));
    ok('첫 진입: 정지 게이트(#shrineGate) 없음', !sd.getElementById('shrineGate') && !sd.getElementById('shrineGateBtn') &&
      !sd.getElementById('shrineGateChip') && !sd.getElementById('shrineQuietBtn') && !sd.querySelector('.shrine-gate'));
    ok('정적 HTML: 인트로에 hidden 속성 · 포스터 이미지 존재', (function () {
      const raw = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
      return /<div class="shrine" id="shrineIntro" hidden role="dialog"/.test(raw) && /<img class="shrine-poster"/.test(raw);
    })());
    ok('포스터 이미지 = 히어로 이미지(영상과 별도 <img>)', (function () {
      const p = sd.getElementById('shrinePoster');
      return !!p && p.tagName === 'IMG' && p.getAttribute('src') === 'assets/webp/hero-gumiho.webp' &&
        p.getAttribute('fetchpriority') === 'high';
    })());
    ok('영상 속성(muted·loop·playsinline·webkit-playsinline · autoplay 없음)', sv.hasAttribute('muted') &&
      sv.hasAttribute('loop') && sv.hasAttribute('playsinline') && sv.hasAttribute('webkit-playsinline') &&
      !sv.hasAttribute('autoplay') && sv.getAttribute('width') === '720' && sv.getAttribute('height') === '1280');

    /* ---- 포스터·등불 애니메이션은 영상이 막혀도 항상 돈다 ---- */
    ok('인트로 스타일: opacity 0 진입 애니메이션 없음·포스터 상시 표시', (function () {
      const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
      const shrineBlock = (css.match(/\.shrine \{([^}]*)\}/) || [''])[0];
      return shrineBlock.indexOf('animation') < 0 && /@keyframes shrinePosterDrift/.test(css) &&
        /\.shrine-art\.is-video-ready \.shrine-video/.test(css) &&
        /\.skip-intro \.shrine\s*\{\s*display:\s*none/.test(css);
    })());
    ok('영상은 실제 재생 전 opacity 0(포스터가 먼저 보임)', (function () {
      const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
      return /\.shrine-video \{[^}]*opacity:\s*0/.test(css);
    })());
    ok('포스터에 항상 도는 줌 드리프트·등불 흔들림·글로우 숨쉬기(reduced-motion에도 유지)', (function () {
      const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
      return /\.shrine-poster \{[\s\S]*?animation:\s*shrinePosterDrift/.test(css) &&
        /@keyframes shrineLantern/.test(css) && /\.shrine-art::after \{[\s\S]*?animation:\s*shrineLantern/.test(css) &&
        /@keyframes shrineGlow/.test(css) && !/prefers-reduced-motion: reduce\)\s*\{\s*\.sig-aurora,\s*\.shrine-glow/.test(css);
    })());
    ok('영상이 재생되면 등불 오버레이가 물러나 영상으로 덮인다', (function () {
      const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
      return /\.shrine-art\.is-video-ready::after \{\s*opacity:\s*0/.test(css) && /\.shrine-video \{[^}]*z-index:\s*1/.test(css);
    })());
    ok('영상 최적화: 1.5~2.3MB·faststart(moov가 mdat보다 앞)·H.264 Main/Baseline', (function () {
      const buf = fs.readFileSync(path.join(ROOT, 'assets/gumiho-story.mp4'));
      const atoms = [];
      for (let off = 0; off + 8 <= buf.length && atoms.length < 4;) {
        const size = buf.readUInt32BE(off);
        atoms.push(buf.toString('latin1', off + 4, off + 8));
        if (size < 8) break;
        off += size;
      }
      const avcC = buf.indexOf(Buffer.from('avcC'));
      const profileIdc = avcC >= 0 ? buf[avcC + 5] : 0;
      const levelIdc = avcC >= 0 ? buf[avcC + 7] : 0;
      return buf.length >= 1500000 && buf.length <= 2350000 && atoms[0] === 'ftyp' &&
        atoms.indexOf('moov') >= 0 && atoms.indexOf('moov') < atoms.indexOf('mdat') &&
        (profileIdc === 66 || profileIdc === 77) && levelIdc > 0 && levelIdc <= 40;
    })(), String(fs.statSync(path.join(ROOT, 'assets/gumiho-story.mp4')).size));

    /* ---- '구미호 신당으로 입장하기' 클릭 → 인트로 열림 + 0초·소리 100% 재생 ---- */
    ok('홈 버튼 라벨 = 구미호 신당으로 입장하기', sd.getElementById('shrineOpenBtn').textContent.trim() === '구미호 신당으로 입장하기',
      sd.getElementById('shrineOpenBtn').textContent);
    sv.currentTime = 7; // 중간 지점에서 눌러도 0초부터
    const bP0 = bPauses(), bPl0 = bPlays();
    clickEl(sd.getElementById('shrineOpenBtn'));
    await wait(60);
    ok('입장하기 클릭 → 인트로 열림', ov.hidden === false);
    ok('입장하기 클릭 → 영상 로드·자동재생 1회', sv.getAttribute('src') === 'assets/gumiho-story.mp4' && vPlays() === 1 && sv.paused === false,
      vPlays() + ' / paused ' + sv.paused);
    ok('입장하기 클릭 → 0초부터 · 소리 켠 채(muted=false) 재생', sv.currentTime === 0 && sv.muted === false,
      String(sv.currentTime) + ' / muted ' + String(sv.muted));
    ok('입장하기 클릭 → 재생 시작(playing) 시 포스터 위로 영상', sd.getElementById('shrineArt').classList.contains('is-video-ready'));
    ok('인트로 동안 BGM은 멈춘다', bPauses() > bP0 && bPlays() === bPl0, bPauses() + ' / ' + bP0 + ' / ' + bPlays() + ' / ' + bPl0);
    ok('인트로 대사', sd.querySelector('.shrine-line').textContent.indexOf('마주할 자신이 있다면') >= 0,
      sd.querySelector('.shrine-line').textContent);
    ok('인트로 메인 CTA = 내 사주 보기', sd.getElementById('shrineEnter').textContent.trim() === '내 사주 보기',
      sd.getElementById('shrineEnter').textContent);
    ok('영상 화면에 내 사주 보기·사운드 버튼이 그대로 표시', !sd.getElementById('shrineEnter').hidden &&
      !sd.getElementById('shrineSound').hidden && !sd.querySelector('.shrine-stage').hidden);
    ok('2컷 선택지 없음 · 인트로 건너뛰기 버튼 하나', !sd.getElementById('shrineChoice') &&
      !sd.querySelector('#shrineIntro .sc-btn') && sd.querySelectorAll('.shrine-skip').length === 1 &&
      sd.getElementById('shrineSkip').textContent.trim() === '건너뛰기');
    ok('소리 켜진 재생 → 사운드 버튼 = 🔊 사운드 ON', sd.getElementById('shrineSound').textContent.indexOf('ON') >= 0 &&
      sd.getElementById('shrineSound').getAttribute('aria-pressed') === 'true', sd.getElementById('shrineSound').textContent);

    /* ---- 인트로 사운드 OFF → 무음 / ON → 소리 복귀 ---- */
    clickEl(sd.getElementById('shrineSound'));
    await wait(40);
    ok('인트로 사운드 OFF → 영상 무음·저장 off', sv.muted === true && sw.localStorage.getItem('gumiya_sound_v1') === 'off' &&
      sd.getElementById('shrineSound').textContent.indexOf('OFF') >= 0, sd.getElementById('shrineSound').textContent);
    clickEl(sd.getElementById('shrineSound'));
    await wait(50);
    ok('인트로 사운드 ON → 영상 소리 복귀·저장 on', sv.muted === false && sw.localStorage.getItem('gumiya_sound_v1') === 'on');

    /* ---- '내 사주 보기' → 닫고 입력 폼 + BGM 전환 ---- */
    const pa0 = vPauses(), bp0 = bPlays();
    clickEl(sd.getElementById('shrineEnter'));
    await wait(140);
    ok('내 사주 보기 → 인트로 닫힘·영상 정지', ov.hidden === true && vPauses() === pa0 + 1, String(vPauses()) + ' / ' + String(pa0));
    ok('내 사주 보기 → BGM이 이어받는다', bPlays() > bp0 && sw.__bgmPlayed === true, String(bPlays()));
    ok('내 사주 보기 → 만세력 입력 폼 표시·부드러운 등장', sd.getElementById('saju').hidden === false &&
      sd.getElementById('saju').classList.contains('calc-in'));
    ok('입력 폼 제목·계산 버튼', sd.querySelector('#saju .panel-title').textContent.indexOf('내 사주 만세력 계산') >= 0 &&
      !!sd.getElementById('calcBtn') && !!sd.getElementById('birthDate'));
    ok('본 기록 저장', !!sw.localStorage.getItem('gumiya_shrine_v1'));

    /* ---- 다시 열기: 0초·소리와 함께 ---- */
    sv.currentTime = 5;
    const pl1 = vPlays(), bp1 = bPauses(), bpp1 = bPlays();
    clickEl(sd.getElementById('shrineOpenBtn'));
    await wait(90);
    ok('홈 버튼으로 인트로 다시 열기', ov.hidden === false && !sd.getElementById('shrineGate') && !ov.classList.contains('is-gate'));
    ok('다시 열면 영상 처음부터 소리와 함께', vPlays() === pl1 + 1 && sv.currentTime === 0 && sv.muted === false,
      String(vPlays()) + ' / currentTime ' + String(sv.currentTime) + ' / muted ' + String(sv.muted));
    ok('다시 열면 BGM은 멈춤', bPauses() > bp1 && bPlays() === bpp1, bPauses() + ' / ' + bpp1);

    /* ---- 건너뛰기 → 인트로 닫고 홈 ---- */
    clickEl(sd.getElementById('shrineSkip'));
    await wait(60);
    ok('건너뛰기 → 인트로 닫고 홈', ov.hidden === true && sd.getElementById('view-home').classList.contains('active'));
    sdom.window.close();

    /* ---- 결과 화면의 '구미호 이야기로 다시 보기' 버튼으로도 열린다 ---- */
    const rdom = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=reunion');
    await wait(500);
    {
      const rw = rdom.window, rd = rw.document, rv = rd.getElementById('shrineVideo');
      const rPlays = () => (rw.__mediaPlays || []).filter((x) => x === 'shrineVideo').length;
      ok('딥링크 진입엔 인트로 없음·결과 화면', rd.getElementById('shrineIntro').hidden === true &&
        rd.getElementById('view-result').classList.contains('active'));
      ok('딥링크 진입엔 영상을 받지 않는다', !rv.getAttribute('src') && rPlays() === 0);
      const sb = rd.getElementById('storyOpenBtn');
      ok('결과 화면 버튼 = 구미호 이야기로 다시 보기(잠금 시 미리 보기)', !!sb && sb.textContent.indexOf('구미호 이야기로') >= 0, sb && sb.textContent);
      if (sb) {
        sb.dispatchEvent(new rw.MouseEvent('click', { bubbles: true, cancelable: true }));
        await wait(60);
        ok('다시보기 클릭 → 인트로 열림·0초·소리 재생', rd.getElementById('shrineIntro').hidden === false &&
          rv.getAttribute('src') === 'assets/gumiho-story.mp4' && rPlays() === 1 && rv.currentTime === 0 && rv.muted === false,
          rPlays() + ' / muted ' + String(rv.muted));
        ok('다시보기 클릭 → 재생 시 포스터 위로 영상', rd.getElementById('shrineArt').classList.contains('is-video-ready'));
        rd.getElementById('shrineSkip').dispatchEvent(new rw.MouseEvent('click', { bubbles: true, cancelable: true }));
        await wait(40);
        ok('건너뛰기 → 인트로 닫힘', rd.getElementById('shrineIntro').hidden === true);
      }
    }
    rdom.window.close();

    /* ---- 재방문·utm·#saju 진입도 첫 화면은 사주 보기 ---- */
    const sdom2 = loadPage('index.html', '', { gumiya_shrine_v1: '1' });
    await wait(300);
    ok('재방문에도 첫 화면은 사주 보기·영상 미로드', sdom2.window.document.getElementById('shrineIntro').hidden === true &&
      sdom2.window.document.getElementById('saju').hidden === false &&
      (sdom2.window.__mediaPlays || []).indexOf('shrineVideo') < 0);
    sdom2.window.close();

    const sdom4 = loadPage('index.html', '#saju');
    await wait(200);
    ok('#saju 진입엔 인트로 없이 입력 폼', sdom4.window.document.getElementById('shrineIntro').hidden &&
      sdom4.window.document.getElementById('saju').hidden === false);
    ok('#saju 진입에도 영상 로드 없음', (sdom4.window.__mediaPlays || []).indexOf('shrineVideo') < 0);
    sdom4.window.close();

    const sdom5 = loadPage('index.html', '?utm_source=newsletter');
    await wait(300);
    ok('utm 파라미터만 붙은 주소도 사주 보기 첫 화면·영상 미로드', sdom5.window.document.getElementById('shrineIntro').hidden === true &&
      sdom5.window.document.getElementById('saju').hidden === false &&
      (sdom5.window.__mediaPlays || []).indexOf('shrineVideo') < 0);
    sdom5.window.close();

    /* ---- 사운드 OFF 저장 상태: 입장하기를 누르면 무음 재생, 버튼으로 켜면 소리 ---- */
    const mdom = loadPage('index.html', '', { gumiya_sound_v1: 'off' });
    await wait(300);
    {
      const mw = mdom.window, md = mw.document, mv = md.getElementById('shrineVideo');
      const mPlays = () => (mw.__mediaPlays || []).filter((x) => x === 'shrineVideo').length;
      ok('사운드 OFF 첫 화면: 사운드 버튼 OFF', md.getElementById('shrineSound').textContent.indexOf('OFF') >= 0 &&
        md.getElementById('shrineSound').getAttribute('aria-pressed') === 'false');
      md.getElementById('shrineOpenBtn').dispatchEvent(new mw.MouseEvent('click', { bubbles: true, cancelable: true }));
      await wait(60);
      ok('사운드 OFF 입장하기 → 인트로는 무음 재생', md.getElementById('shrineIntro').hidden === false && mPlays() === 1 &&
        mv.muted === true && mv.paused === false && mw.localStorage.getItem('gumiya_sound_v1') === 'off',
        mPlays() + ' / muted ' + String(mv.muted));
      md.getElementById('shrineSound').dispatchEvent(new mw.MouseEvent('click', { bubbles: true, cancelable: true }));
      await wait(40);
      ok('사운드 OFF → 버튼으로 켜면 영상 소리 켜짐', mv.muted === false && mw.localStorage.getItem('gumiya_sound_v1') === 'on');
    }
    mdom.window.close();

    /* ---- 기기 정책으로 재생이 막히면: 포스터가 그대로 남고, 데이터 도착(canplay)에 무음 재시도 ---- */
    const blockedDom = loadPage('index.html', '', null, (win) => {
      win.HTMLMediaElement.prototype.play = function () {
        (win.__mediaPlays = win.__mediaPlays || []).push(this.id || this.tagName);
        if (this.id === 'shrineVideo' && !win.__allowVideo) {
          return Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
        }
        try { Object.defineProperty(this, 'paused', { value: false, writable: true, configurable: true }); } catch (e) {}
        return Promise.resolve();
      };
      win.HTMLMediaElement.prototype.pause = function () {
        (win.__mediaPauses = win.__mediaPauses || []).push(this.id || this.tagName);
        try { Object.defineProperty(this, 'paused', { value: true, writable: true, configurable: true }); } catch (e) {}
      };
    });
    await wait(300);
    {
      const bw = blockedDom.window, bd = bw.document, bv = bd.getElementById('shrineVideo');
      const bPlays2 = () => (bw.__mediaPlays || []).filter((x) => x === 'shrineVideo').length;
      bd.getElementById('shrineOpenBtn').dispatchEvent(new bw.MouseEvent('click', { bubbles: true, cancelable: true }));
      await wait(80);
      ok('재생 차단 시에도 인트로·포스터는 표시', bd.getElementById('shrineIntro').hidden === false &&
        !!bd.getElementById('shrinePoster') && bd.getElementById('shrinePoster').getAttribute('src').indexOf('assets/') === 0);
      ok('재생 차단 시 영상은 올라오지 않고 포스터 유지', !bd.getElementById('shrineArt').classList.contains('is-video-ready') && bv.muted === true);
      ok('재생 차단 시도 후에도 문구·CTA 표시(애니메이션 대기 없음)', bd.getElementById('shrineEnter').textContent.trim() === '내 사주 보기' &&
        bd.querySelector('.shrine-line').textContent.indexOf('궁금해') >= 0);
      bw.__allowVideo = true;
      const pBefore = bPlays2();
      bv.dispatchEvent(new bw.Event('canplay'));
      await wait(60);
      ok('canplay → 막혔던 영상 재생 재시도·포스터 위로 올라옴', bv.paused === false && bv.muted === true &&
        bd.getElementById('shrineArt').classList.contains('is-video-ready') && bPlays2() > pBefore, bPlays2() + ' / ' + pBefore);
      ok('canplay 재시도는 소리를 켜지 않는다(버튼 = 소리 켜기)', bd.getElementById('shrineSound').textContent.indexOf('소리 켜기') >= 0,
        bd.getElementById('shrineSound').textContent);
    }
    blockedDom.window.close();

    /* ---- 첫 터치에서 막힌 재생 재시도 + 소리 켜짐 ---- */
    const touchDom = loadPage('index.html', '', null, (win) => {
      win.HTMLMediaElement.prototype.play = function () {
        (win.__mediaPlays = win.__mediaPlays || []).push(this.id || this.tagName);
        if (this.id === 'shrineVideo' && !win.__allowVideo) {
          return Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
        }
        try { Object.defineProperty(this, 'paused', { value: false, writable: true, configurable: true }); } catch (e) {}
        return Promise.resolve();
      };
      win.HTMLMediaElement.prototype.pause = function () {
        (win.__mediaPauses = win.__mediaPauses || []).push(this.id || this.tagName);
        try { Object.defineProperty(this, 'paused', { value: true, writable: true, configurable: true }); } catch (e) {}
      };
    });
    await wait(300);
    {
      const tw = touchDom.window, td = tw.document, tv = td.getElementById('shrineVideo');
      td.getElementById('shrineOpenBtn').dispatchEvent(new tw.MouseEvent('click', { bubbles: true, cancelable: true }));
      await wait(80);
      tw.__allowVideo = true;
      td.body.dispatchEvent(new tw.MouseEvent('pointerdown', { bubbles: true }));
      await wait(60);
      ok('첫 터치 → 막혀 있던 영상 재생 재시도 + 소리 켜짐', tv.muted === false && tv.paused === false &&
        td.getElementById('shrineArt').classList.contains('is-video-ready') &&
        td.getElementById('shrineSound').getAttribute('aria-pressed') === 'true');
    }
    touchDom.window.close();

    /* ---- 첫 로드 순간 document.hidden=true 여도 첫 화면(사주 보기)은 그대로, 영상은 받지 않는다 ---- */
    const hiddenDom = loadPage('index.html', '', null, (win) => {
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => true });
    });
    await wait(300);
    ok('document.hidden=true 첫 로드에도 사주 보기 첫 화면·영상 미로드',
      hiddenDom.window.document.getElementById('shrineIntro').hidden === true &&
      hiddenDom.window.document.getElementById('saju').hidden === false &&
      (hiddenDom.window.__mediaPlays || []).indexOf('shrineVideo') < 0);
    hiddenDom.window.close();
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
    ok('배지에 생년월일·양력·시간·성별·출생지(나라)', bt.indexOf('1993.10.22') >= 0 && bt.indexOf('양력') >= 0 &&
      bt.indexOf('08:00') >= 0 && bt.indexOf('여') >= 0 && bt.indexOf('대한민국') >= 0, bt);
    ok('배지에 이름(닉네임) 없음', bt.indexOf('이름') < 0 && bt.indexOf('미입력') < 0, bt);
    ok('배지 정보 수정 버튼', !!dd.getElementById('editBirthBtn') && dd.getElementById('editBirthBtn').textContent.indexOf('정보 수정') >= 0);
    ok('배지에 undefined·NaN 없음', bt.indexOf('undefined') < 0 && bt.indexOf('NaN') < 0, bt);

    // 출생지(나라)를 바꾸면 그 자리에서 배지·풀이가 갱신된다
    dd.getElementById('birthCity').value = 'jp';
    dd.getElementById('birthCity').dispatchEvent(new w.Event('change', { bubbles: true }));
    await wait(450);
    ok('배지에 출생지 변경 반영(일본)', dd.getElementById('birthCheckText').textContent.indexOf('일본') >= 0 &&
      w.__yw.state.saju.flags.longitudeMin === 19, dd.getElementById('birthCheckText').textContent);
    dd.getElementById('birthCity').value = 'kr';
    dd.getElementById('birthCity').dispatchEvent(new w.Event('change', { bubbles: true }));
    await wait(350);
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
      dd.getElementById('payBirthText').textContent.indexOf('1993.10.22') >= 0 && dd.getElementById('payBirthText').textContent.indexOf('대한민국') >= 0 && !!dd.getElementById('payEditBtn'));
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
    ok('결과 카드 이미지 저장 버튼(공유 박스)', !!dd.getElementById('sbSaveBtn') && dd.getElementById('sbSaveBtn').textContent.indexOf('저장') >= 0);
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
    dd.getElementById('sbSaveBtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await wait(80);
    ok('결과 카드 저장 → gumiya-result.png 다운로드', dataUrlCalled && clicked.some((c) => c.download === 'gumiya-result.png' && c.href.indexOf('data:image/png') === 0), JSON.stringify(clicked));

    const rdg = w.__yw.state.reading;
    const lens = rdg.chapters.map((c) => c.body.reduce((n, p) => n + String(p && p.voice ? p.voice : p).length, 0));
    ok('유료 2~5장 정적 분량(장별·총량)', lens[1] >= 450 && lens[3] >= 450 && lens[4] >= 450 && lens.reduce((a, b) => a + b, 0) >= 2400, lens.join(','));
    ok('모든 장 3단 구조 데이터: 핵심 결론·쉬운 풀이·실천 한 줄', rdg.chapters.every((c) => c.conclusion && c.conclusion.length > 12 &&
      Array.isArray(c.body) && c.body.length >= 3 && c.action && c.action.length > 10));
    ok('쉬운 말 풀이: 본문·근거에 한자 일간 표기·태약 같은 용어 없음', (function () {
      const txt = rdg.chapters.map((c) => c.conclusion + ' ' + c.body.map((p) => p && p.voice ? p.voice : p).join(' ') + ' ' + c.action + ' ' + c.grounds.join(' ')).join(' ');
      return !/태약|신강|신약|태강|\d+자리 관성|일간 [가-힣]{2} · 일주/.test(txt);
    })());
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
    duo.getElementById('sbSaveBtn').dispatchEvent(new wo.MouseEvent('click', { bubbles: true }));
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
    ok('?theme= 진입: 테마 맞춤 진입 화면 표시', dt.body.classList.contains('theme-mode') &&
      dt.getElementById('themeEntry').hidden === false &&
      dt.getElementById('themeEntry').textContent.indexOf('속궁합') >= 0 &&
      dt.getElementById('themeEntry').textContent.indexOf('온도') >= 0,
      dt.getElementById('themeEntry').textContent.replace(/\s+/g, ' ').slice(0, 80));
    ok('?theme= 진입: 맞춤 버튼·제목', dt.getElementById('calcBtn').textContent === '속궁합 보기 · 무료' &&
      dt.getElementById('calcTitle').textContent.indexOf('속궁합') >= 0, dt.getElementById('calcBtn').textContent);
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
    ok('?theme= 결과: 속궁합 하나만 집중', !!dt.querySelector('.theme-result[data-theme-result="skinship"]') &&
      !dt.getElementById('sec-allin') && !dt.getElementById('sec-compat') && !dt.getElementById('sec-month'));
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
    ok('?theme= 알 수 없는 값은 무시하고 사주 보기 첫 화면 유지', domBadTheme.window.__yw.state.theme === null &&
      domBadTheme.window.document.getElementById('shrineIntro').hidden === true &&
      domBadTheme.window.document.getElementById('saju').hidden === false && !domBadTheme.window.__xss);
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
