/**
 * 실제 클릭 시나리오 + 보안(XSS·PII) 감사 테스트 (jsdom)
 *  - 신당 입장 → 폼 입력 → 음력/윤달 전환 → 계산 → 스토리 → 7개 바로가기 → 13개 월간 막대
 *    → 혈액형/타로 → 궁합 → 테마 카드 맛보기(1장 티저 + 블러 잠금) → 데모 결제 → 자유 질문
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
    // 진입 직후: 정지 게이트 없이 영상이 무음 자동재생 중 → 사운드 버튼은 '🔊 소리 켜기'
    const sv = d.getElementById('shrineVideo');
    ok('진입 즉시 정지 게이트 없이 영상 무음 자동재생', !d.getElementById('shrineGate') &&
      sv.getAttribute('src') === 'assets/gumiho-story.mp4' && sv.muted === true && sv.hasAttribute('autoplay'));
    ok('진입 시 사운드 버튼 = 🔊 소리 켜기', d.getElementById('shrineSound').getAttribute('aria-pressed') === 'false' &&
      d.getElementById('shrineSound').textContent.indexOf('소리 켜기') >= 0, d.getElementById('shrineSound').textContent);
    ok('헤더 사운드 버튼도 소리 켜기로 동기화', d.getElementById('soundBtn').getAttribute('aria-pressed') === 'false' &&
      d.getElementById('soundBtn').textContent.indexOf('소리 켜기') >= 0);
    // 화면 첫 터치 → 영상 소리가 켜진다
    d.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
    await wait(40);
    ok('첫 터치 → 영상 소리 켜짐·버튼 ON', sv.muted === false &&
      d.getElementById('shrineSound').getAttribute('aria-pressed') === 'true' &&
      d.getElementById('shrineSound').textContent.indexOf('ON') >= 0, d.getElementById('shrineSound').textContent);
    // 히어로 버튼으로 다시 열기(사용자 클릭) → 소리 켠 재생
    click(window, d.getElementById('shrineOpenBtn'));
    await wait(80);
    ok('다시 열기(사용자 클릭) → 영상 소리 켠 재생·버튼 ON', sv.muted === false &&
      d.getElementById('shrineSound').getAttribute('aria-pressed') === 'true' &&
      d.getElementById('shrineSound').textContent.indexOf('ON') >= 0, d.getElementById('shrineSound').textContent);
    ok('저장 설정 유지(off 아님)', window.localStorage.getItem('gumiya_sound_v1') !== 'off',
      String(window.localStorage.getItem('gumiya_sound_v1')));
    // 인서트가 떠 있는 동안은 영상이 소리를 맡는다 — 첫 포인터 입력이 BGM을 깨우지 않는다
    window.__rejectPlay = false;
    const plays0 = window.__playCalls || 0;
    d.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
    await wait(60);
    ok('인서트 중 첫 터치는 BGM을 깨우지 않는다', (window.__playCalls || 0) === plays0 && playing === false,
      String(window.__playCalls));
    ok('인서트 영상이 소리를 맡는다', !!sv && sv.getAttribute('src') === 'assets/gumiho-story.mp4');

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

  // 2-1. 첫 화면 인서트 → '내 사주 보기' → 만세력 입력 폼
  ok('진입 즉시 인서트가 열려 있음', d.getElementById('shrineIntro').hidden === false);
  ok('인서트 CTA = 내 사주 보기', d.getElementById('shrineEnter').textContent.trim() === '내 사주 보기',
    d.getElementById('shrineEnter').textContent);
  ok('2컷 선택지·스킵 버튼 삭제', !d.getElementById('shrineChoice') &&
    !d.querySelector('#shrineIntro .sc-btn') && d.querySelectorAll('.shrine-skip').length === 0);
  ok('입력 폼은 처음엔 숨김', d.getElementById('saju').hidden === true);
  click(window, d.getElementById('shrineEnter'));
  await wait(40);
  ok('내 사주 보기 → 오프닝 닫힘', d.getElementById('shrineIntro').hidden === true);
  ok('내 사주 보기 → 입력 폼 표시', d.getElementById('saju').hidden === false &&
    d.getElementById('saju').classList.contains('calc-in'));
  ok('내 사주 보기 → BGM 재생', window.__bgmPlayed === true);

  // 2-2. 폼 입력 + 음력/윤달 전환 + MBTI/혈액형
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
  change(window, d.getElementById('birthCity'), 'busan');
  click(window, d.querySelector('#bloodSeg [data-blood="A"]'));
  d.getElementById('userName').value = '유진';
  d.getElementById('userConcern').value = '이직을 해야 할지 고민이에요';
  d.getElementById('sajuForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await wait(320);
  ok('계산 후 결과 뷰 활성', d.getElementById('view-result').classList.contains('active'));
  ok('계산 결과에 사용자 이름 반영', d.getElementById('resultRoot').textContent.indexOf('유진') >= 0);
  // 자동으로 뜬 스토리 프리뷰 정리
  if (d.getElementById('storyOverlay') && !d.getElementById('storyOverlay').hidden) {
    click(window, d.getElementById('storyClose'));
    await wait(40);
  }
  ok('결과 렌더 후 오류 0', errors.length === 0, errors.slice(0, 2).join(' | '));
  // 계산된 뒤 달력 기준을 음력으로 바꾸면 안내 문구·사주가 그 자리에서 갱신된다
  change(window, d.getElementById('calendarMode'), 'lunar');
  await wait(60);
  ok('음력 전환 시 안내 문구 갱신', (d.getElementById('calendarNote').textContent || '').indexOf('음력') >= 0 ||
    (d.getElementById('formError').textContent || '').length > 0, d.getElementById('calendarNote').textContent);
  change(window, d.getElementById('calendarMode'), 'solar');
  await wait(40);
  change(window, d.getElementById('birthDate'), '1993-10-22');
  await wait(40);
  if (d.getElementById('storyOverlay') && !d.getElementById('storyOverlay').hidden) { click(window, d.getElementById('storyClose')); await wait(30); }

  // 2-3. 스토리 자동 오픈 없음 확인 (바로 결과 카드)
  ok('유료 테마 진입 시 스토리 프리뷰 자동 오픈 안 함', d.getElementById('storyOverlay').hidden === true);

  // 2-4. 바로가기 칩 7개
  const chips = Array.from(d.querySelectorAll('#reportNav .nav-chip'));
  ok('리포트 바로가기 칩 7개', chips.length === 7, String(chips.length));
  chips.forEach((c) => click(window, c));
  ok('바로가기 칩 클릭 후 활성 표시', d.querySelector('#reportNav .nav-chip.on') !== null);
  ok('바로가기 대상 섹션 모두 존재', chips.every((c) => !!d.getElementById(c.getAttribute('data-jump'))));

  // 2-5. 월간 막대 13개
  const bars = Array.from(d.querySelectorAll('#monthChart .mbar'));
  ok('월간 막대 13개(이번 달+12달)', bars.length === 13, String(bars.length));
  let monthSwitched = true;
  for (const b of bars) {
    click(window, b);
    const key = b.getAttribute('data-month');
    if (window.__yw.state.monthTab !== key) monthSwitched = false;
    if (/NaN|undefined/.test(d.getElementById('monthDetail').textContent)) monthSwitched = false;
  }
  ok('월간 막대 13개 모두 상세 전환·NaN 없음', monthSwitched);

  // 2-6. 올인원 혈액형 4종 + 선택 안 함, 타로 다시 뽑기
  let bloodOk = true; const bloodDbg = [];
  ['A', 'B', 'O', 'AB'].forEach((b) => {
    let btn = d.querySelector('#bloodSeg [data-blood="' + b + '"]');
    if (!btn) { bloodOk = false; bloodDbg.push(b + ':nobtn'); return; }
    // 이미 선택된 혈액형이면 한 번 눌러 해제한 뒤 다시 선택한다(토글 동작)
    if (btn.classList.contains('active')) { click(window, btn); btn = d.querySelector('#bloodSeg [data-blood="' + b + '"]'); }
    click(window, btn);
    const badge = d.querySelector('#sec-allin [data-badge="blood"] .ab-value');
    const txt = badge ? badge.textContent : 'NULL';
    if (!badge || /NaN|undefined/.test(txt)) { bloodOk = false; bloodDbg.push(b + ':bad ' + txt); }
    if (badge && txt.indexOf(b) < 0) { bloodOk = false; bloodDbg.push(b + ':miss ' + txt); }
  });
  const noneBtn = d.querySelector('#bloodSeg [data-blood=""]');
  if (noneBtn) click(window, noneBtn);
  const noneBadge = d.querySelector('#sec-allin [data-badge="blood"] .ab-value');
  if (!noneBadge || noneBadge.textContent.indexOf('선택 안 함') < 0) bloodOk = false;
  ok('올인원 혈액형 4종·선택 안 함 클릭 시 배지 갱신', bloodOk, bloodDbg.join(','));
  const draw = d.getElementById('allInDrawBtn');
  if (draw) { click(window, draw); await wait(40); }
  ok('타로 다시 뽑기 → 결과 카드', !!d.querySelector('#sec-allin .tarot-result') && !/NaN|undefined/.test(d.getElementById('sec-allin').textContent));

  // 2-7. 궁합 계산
  const cd = d.getElementById('compatDate'); const cm = d.getElementById('compatMbti');
  if (cd && cm) {
    change(window, cd, '1995-03-15');
    change(window, cm, 'ISTJ');
    click(window, d.getElementById('compatBtn'));
    await wait(40);
  }
  const comp = d.getElementById('compatResult');
  ok('궁합 점수 표시·NaN 없음', comp && /\d+점/.test(comp.textContent) && !/NaN|undefined/.test(comp.textContent), comp && comp.textContent.slice(0, 80));
  ok('궁합 7종 관계 칩', d.querySelectorAll('#sec-compat .rel-chip').length === 7);

  // 2-8. 테마 카드 맛보기 → 1장 티저 + 블러 잠금 → 스토리 없이 결과
  const homeTab = d.querySelector('.nav-btn[data-tab="home"]');
  if (homeTab) click(window, homeTab);
  await wait(30);
  const tag = d.querySelector('#sectionsContainer .poster-tag');
  ok('테마 카드 맛보기 배지 존재', !!tag && tag.textContent.trim() === '맛보기', tag && tag.textContent);
  if (tag) click(window, tag);
  await wait(240);
  ok('맛보기 배지 클릭 → 스토리 없이 바로 결과 카드', d.getElementById('storyOverlay').hidden === true &&
    d.getElementById('view-result').classList.contains('active'));
  ok('잠금 결과: 1장 맛보기 티저 + 블러 + 4장 잠금', !!d.getElementById('teaserChapter') &&
    !!d.querySelector('#teaserChapter .teaser-blur') && d.querySelectorAll('#resultRoot .locked-chapter').length === 4 &&
    d.getElementById('resultRoot').querySelectorAll('.chapter:not(.locked-chapter)').length === 1);
  const teaserVisible = d.getElementById('teaserLead') ? d.getElementById('teaserLead').textContent.replace(/\s+/g, ' ').trim() : '';
  ok('1장 맛보기 120~160자·2문장 이상', teaserVisible.length >= 120 && teaserVisible.length <= 160 &&
    (teaserVisible.match(/[.!?…]/g) || []).length >= 2, String(teaserVisible.length) + ' / ' + teaserVisible);
  ok('잠금 테마 질문 칩 전부 잠금', d.querySelectorAll('#resultRoot .qa-chip').length === 3 &&
    Array.from(d.querySelectorAll('#resultRoot .qa-chip')).every((c) => c.classList.contains('is-locked')));
  ok('잠금 상태 AI 호출은 teaser 모드뿐', capturedAI.length >= 1 &&
    capturedAI.every((x) => x.body && x.body.mode === 'teaser'), capturedAI.map((x) => x.body && x.body.mode).join(','));
  const qaTeaserA = d.getElementById('qaTeaserA');
  ok('Q&A 맛보기 답변 160자 이내', !!qaTeaserA && qaTeaserA.textContent.length > 10 && qaTeaserA.textContent.length <= 161,
    qaTeaserA && qaTeaserA.textContent);
  ok('잠금 Q&A 맛보기 AI 응답 반영', d.getElementById('qaTeaser') && d.getElementById('qaTeaser').getAttribute('data-source') === 'ai');

  // 2-9. 데모 결제 → 전체 열림
  const unlockBtn = d.getElementById('unlockBtn');
  ok('페이월 열기 버튼 존재', !!unlockBtn);
  if (unlockBtn) click(window, unlockBtn);
  await wait(100);
  ok('결제 모달 열림', d.getElementById('payOverlay') && d.getElementById('payOverlay').hidden === false);
  ok('결제 모달에 약관·개인정보 링크', d.getElementById('payOverlay') && d.getElementById('payOverlay').innerHTML.indexOf('terms.html') >= 0 &&
    d.getElementById('payOverlay').innerHTML.indexOf('privacy.html') >= 0);
  ok('결제 모달 3단 옵션(첫 체험 990원·5테마 14,900원·전체 29,900원)', (function () {
    const ov = d.getElementById('payOverlay');
    return ov.querySelectorAll('.pay-plan').length === 3 && ov.textContent.indexOf('첫 체험 990원') >= 0 &&
      ov.textContent.indexOf('14,900원') >= 0 && ov.textContent.indexOf('29,900원') >= 0;
  })());
  ok('결제 모달 입력 확인 배지·정보 수정', !!d.getElementById('payBirth') && !d.getElementById('payBirth').hidden &&
    d.getElementById('payBirthText').textContent.indexOf('1993.10.22') >= 0 && d.getElementById('payBirthText').textContent.indexOf('유진') >= 0 &&
    !!d.getElementById('payEditBtn'), d.getElementById('payBirthText') && d.getElementById('payBirthText').textContent);
  ok('결제 모달 리포트 구성·환불 링크', d.getElementById('payOverlay').textContent.indexOf('5개 장 상세 풀이') >= 0 &&
    d.getElementById('payOverlay').textContent.indexOf('구매 복원 코드 즉시 발급') >= 0 &&
    d.getElementById('payOverlay').innerHTML.indexOf('terms.html#refund') >= 0);
  const cta = d.getElementById('payCta');
  if (cta) click(window, cta);
  await wait(250);
  ok('결제 후 화면에 구매 복원 코드 표시', !!d.getElementById('receiptPanel') && !!d.getElementById('restoreCodeText') &&
    /^GMY-/.test(d.getElementById('restoreCodeText').textContent) && !!d.getElementById('copyRestoreBtn'),
    d.getElementById('restoreCodeText') && d.getElementById('restoreCodeText').textContent.slice(0, 30));
  ok('데모 결제 후 5장 전체 열림', d.querySelectorAll('#resultRoot .chapter').length === 5 && d.querySelectorAll('#resultRoot .locked-chapter').length === 0);
  ok('결제 후 맛보기 잠금 제거', !d.getElementById('teaserChapter') && !d.querySelector('#resultRoot .teaser-blur') &&
    !d.querySelector('#resultRoot .qa-chip.is-locked'));
  ok('결제 후 열람권 localStorage 저장', !!JSON.parse(window.localStorage.getItem('gumiya_unlocks_v1') || '{}')[window.__yw.state.theme.id]);
  ok('결제 후 AI 요청 1건 이상', capturedAI.length >= 1, String(capturedAI.length));

  ok('리포트 전체 텍스트에 NaN·undefined·[object Object] 없음',
    !/NaN|undefined|\[object Object\]/.test(d.getElementById('resultRoot').textContent),
    (d.getElementById('resultRoot').textContent.match(/NaN|undefined|\[object Object\]/) || [''])[0]);

  // 2-10. 자유 질문
  const qi = d.getElementById('qaInput');
  if (qi) {
    qi.value = '이번 달에 이직해도 될까요?';
    d.getElementById('qaForm').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await wait(80);
  }
  ok('자유 질문 전송 → 답변 표시', d.getElementById('qaAnswer').textContent.indexOf('이번 달에 이직해도 될까요?') >= 0 ||
    d.getElementById('qaAnswer').textContent.length > 20);
  ok('후속 질문 칩 클릭 가능', d.querySelectorAll('[data-follow]').length >= 3);
  if (d.querySelector('[data-follow="1"]')) click(window, d.querySelector('[data-follow="1"]'));

  // 2-11. AI 요청 본문 최소화·마스킹·no-referrer
  const lastAI = capturedAI[capturedAI.length - 1];
  if (lastAI) {
    ok('AI 요청 no-referrer·credentials omit', lastAI.opts.referrerPolicy === 'no-referrer' && lastAI.opts.credentials === 'omit');
    ok('AI 본문에 이름·출생지·나이·별자리·혈액형·타로·달력 없음', !('name' in (lastAI.body.situation || {})) &&
      !('city' in lastAI.body.sajuSummary) && !('age' in lastAI.body.sajuSummary) && !('zodiac' in lastAI.body.sajuSummary) &&
      !('blood' in lastAI.body.sajuSummary) && !('tarot' in lastAI.body.sajuSummary) && !('calendar' in lastAI.body.sajuSummary) &&
      JSON.stringify(lastAI.body).indexOf('부산') < 0, JSON.stringify(lastAI.body).slice(0, 300));
    ok('AI 본문에 실명 없음', JSON.stringify(lastAI.body).indexOf('유진') < 0);
  } else ok('AI 요청 캡처', false);

  // 2-11-b. GA4 — 실제 입력(이름·생년월일·연락처)이 이용 통계로 새지 않는지
  {
    const A = window.GumiyaAnalytics;
    ok('GA4 모듈 로드(클릭 전 과정)', !!A && Array.isArray(A.getQueue()) && typeof A.allowedParams === 'function');
    const names = A.getQueue().map((e) => e.name);
    ['saju_calculate', 'theme_open', 'paywall_view', 'pay_click', 'purchase_complete'].forEach((n) => {
      ok('GA4 퍼널 이벤트 기록: ' + n, names.indexOf(n) >= 0, names.join(','));
    });
    const paramsText = JSON.stringify(A.getQueue().map((e) => e.params));
    ok('GA4 이벤트에 이름·생년월일·연락처·이메일 없음', !/유진|1993|4643|010-|@/.test(paramsText), paramsText.slice(0, 240));
    ok('GA4 이벤트 파라미터 키가 허용 목록 안', A.getQueue().every((e) => Object.keys(e.params).every((k) => A.allowedParams().indexOf(k) >= 0)));
    ok('GA4 측정 ID 없으면 전 과정 gtag 요청 없음', !window.dataLayer && !d.querySelector('script[src*="googletagmanager"]'));
  }

  // 2-12. 보관함 렌더
  click(window, d.getElementById('saveBtn'));
  click(window, d.querySelector('.nav-btn[data-tab="saved"]'));
  await wait(30);
  ok('보관함 저장·렌더', d.getElementById('savedList').textContent.indexOf(window.__yw.state.theme.title) >= 0);
  dom.window.close();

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

    // 입력값에 HTML을 넣고 계산 → innerHTML 어디에도 주입되지 않음
    change(w, dd.getElementById('birthDate'), '1993-10-22');
    dd.getElementById('birthTime').value = '08:00';
    dd.getElementById('timeUnknown').checked = false;
    dd.getElementById('userName').value = '<img src=x onerror="window.__xss=4">';
    dd.getElementById('userConcern').value = '<svg onload="window.__xss=5">이직';
    dd.getElementById('sajuForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await wait(320);
    if (dd.getElementById('storyOverlay') && !dd.getElementById('storyOverlay').hidden) click(w, dd.getElementById('storyClose'));
    ok('사용자 입력 XSS 무력화', w.__xss === undefined && !dd.querySelector('#resultRoot img[src="x"]') && !dd.querySelector('#resultRoot svg[onload]'));
    ok('사용자 입력은 텍스트로 보존', dd.getElementById('resultRoot').textContent.indexOf('<img src=x') >= 0);
    dom2.window.close();
  }

  /* ================= 4. XSS — URL 파라미터 ================= */
  {
    const dom3 = loadPage('index.html', '?d=1993-10-22&t=08:00&g=%EC%97%AC&id=%3Cimg%20src%3Dx%20onerror%3Dwindow.__xss%3D6%3E', { gumiya_shrine_v1: '1' });
    const w = dom3.window, dd = w.document;
    await wait(450);
    ok('URL id 파라미터 XSS 무력화', w.__xss === undefined && !dd.querySelector('img[src="x"]') && !!dd.getElementById('resultRoot'));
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
    dd.getElementById('userName').value = '유진';
    dd.getElementById('userConcern').value = '유진 test@example.com 010-1234-5678로 연락해줘';
    dd.getElementById('sajuForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await wait(320);
    const sent = [];
    w.fetch = function (url, opts) { if (String(url).indexOf('/api/interpret') >= 0) sent.push(JSON.parse(opts.body)); return Promise.resolve({ ok: false, json: async () => null }); };
    // 데모 결제 후 AI 요청을 다시 유도
    if (dd.getElementById('storyOverlay') && !dd.getElementById('storyOverlay').hidden) click(w, dd.getElementById('storyClose'));
    const ub = dd.getElementById('unlockBtn');
    if (ub) { click(w, ub); await wait(60); const c = dd.getElementById('payCta'); if (c) click(w, c); await wait(180); }
    const body = sent[sent.length - 1];
    ok('고민 문장 이름·이메일·전화 마스킹', !!body && body.situation.concern.indexOf('유진') < 0 && body.situation.concern.indexOf('test@example.com') < 0 &&
      body.situation.concern.indexOf('010-1234-5678') < 0 && body.situation.concern.indexOf('[이메일]') >= 0 && body.situation.concern.indexOf('[연락처]') >= 0,
      body && body.situation.concern);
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
