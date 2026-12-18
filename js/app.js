/*!
 * app.js — 구미야 UI
 * 의존: Manseryeok(js/manseryeok.js), GumiyaContent(js/content.js)
 *
 * 저장소
 *  · gumiya_saved          보관함 목록
 *  · gumiya_context_v1     계산된 사주 요약 + 최근 풀이 + 최근 질문 (AI 이어묻기용)
 */
(function () {
  'use strict';

  var M = window.Manseryeok;
  var C = window.GumiyaContent;
  var SITE = 'https://gumiya-web.pages.dev';
  /** 공유·복사에 쓰는 대표 주소 — 배포 도메인 고정. 생년월일 딥링크(?d=) 파라미터는 절대 붙이지 않는다. */
  var SHARE_URL = 'https://gumiya-web.pages.dev';
  var SHARE_SITE_LINE = '구미호가 읽어주는 사주, 구미야 — 생년월일만 넣으면 여덟 글자와 오늘의 기운까지 무료로 봐 줍니다.';

  var CTX_KEY = 'gumiya_context_v1';
  var CONTEXT_VERSION = 1;
  var AI_TIMEOUT = 8000;

  var state = {
    gender: '여',
    theme: null,
    saju: null,
    partner: null,
    reading: null,
    followups: [],
    aiReading: '',
    aiSeq: 0,
    relation: '',
    job: '',
    situation: {},
    preview: null,
    previewShown: false,
    previewSeen: {},
    blood: '',
    tarotNo: null,
    compatRel: 'love',
    compatDate: '',
    compatMbti: '',
    monthTab: 'now',
    monthPlan: null,
    annual: null,
    allIn: null
  };

  var ELEM_CLASS = { 목: 'wood', 화: 'fire', 토: 'earth', 금: 'metal', 수: 'water' };

  var Pay = window.GumiyaPay;

  /* ---------------- 오픈 단계 스위치 (예비창업자 안전 모드) ---------------- */
  /** js/launch-config.js 의 preLaunchFreeMode — 사업자등록 전에는 모든 유료 테마를 무료로 연다 */
  function launchConfig() {
    var c = window.GUMIYA_LAUNCH_CONFIG;
    if (!c || typeof c !== 'object') c = {};
    return {
      free: c.preLaunchFreeMode === true,
      noticeText: c.noticeText || '정식 오픈 준비 중 · 현재 모든 핵심 운세·만세력 무료 제공',
      noticeDetail: c.noticeDetail || '사업자등록 전 준비 기간이라 결제를 받지 않습니다. 모든 풀이를 무료로 열어 두었습니다.',
      contactEmail: c.contactEmail || ''
    };
  }

  function isPreLaunchFree() { return launchConfig().free; }

  /* ---------------- 이용 통계 (GA4) ---------------- */
  /** 퍼널 이벤트 — 분석 모듈이 없거나 측정 ID가 비어 있으면 조용히 넘긴다.
      이름·생년월일·연락처 같은 개인식별정보는 파라미터로 넘기지 않는다. */
  function trackEvent(name, params) {
    var a = window.GumiyaAnalytics;
    if (!a || typeof a.track !== 'function') return false;
    try { return a.track(name, params); } catch (e) { return false; }
  }

  // 같은 화면에서 같은 테마의 페이월이 여러 번 그려질 때 한 번만 세기 위한 표시
  var paywallSeen = {};
  // 테마 진입도 한 번만 센다 (입력·출생지·MBTI를 바꿀 때마다 재계산되므로)
  var themeSeen = {};

  /** 테마 결과·맛보기 진입을 한 번만 기록 */
  function trackThemeOpen(theme) {
    if (!theme || themeSeen[theme.id]) return false;
    themeSeen[theme.id] = true;
    return trackEvent('theme_open', { theme_id: theme.id, is_free: !isPaidTheme(theme) });
  }

  /** 잠금 페이월(1장 티저 뒤 결제 안내)이 화면에 나오면 한 번 기록 */
  function trackPaywallView(theme) {
    if (!theme || paywallSeen[theme.id]) return false;
    paywallSeen[theme.id] = true;
    return trackEvent('paywall_view', { theme_id: theme.id, price: shownPrice(theme) });
  }

  /** 유료 상품인지 (오늘의 기운처럼 free:true 테마는 무료) */
  function isPaidTheme(theme) {
    if (!theme || theme.free) return false;
    return priceOf(theme) > 0;
  }

  function priceOf(theme) {
    if (!theme) return 0;
    if (typeof theme.price === 'number') return theme.price;
    if (Pay && Pay.priceOf) return Pay.priceOf(theme.price);
    var n = String(theme.price || '').replace(/[^0-9]/g, '');
    return n ? parseInt(n, 10) : 0;
  }

  function priceText(theme) {
    if (Pay && Pay.won) return Pay.won(priceOf(theme));
    return priceOf(theme).toLocaleString('ko-KR') + '원';
  }

  /** 첫 체험 990원 대상인지 — 구매 이력(localStorage 열람권)이 한 건도 없을 때만 */
  function firstEligible() {
    return !!(Pay && Pay.isFirstEligible && Pay.isFirstEligible());
  }

  /** 지금 이 사용자에게 보여 줄 단건 가격 — 첫 결제 전에는 990원, 이후에는 정가 */
  function shownPrice(theme) {
    return firstEligible() ? 990 : priceOf(theme);
  }

  function shownPriceText(theme) {
    return (Pay && Pay.won) ? Pay.won(shownPrice(theme)) : shownPrice(theme).toLocaleString('ko-KR') + '원';
  }

  function wonText(n) {
    return (Pay && Pay.won) ? Pay.won(n) : Number(n).toLocaleString('ko-KR') + '원';
  }

  /** 이 테마의 전체 풀이(1장 나머지 + 2~5장 + 1:1 질문)가 열려 있는지 */
  function isUnlocked(theme) {
    if (!isPaidTheme(theme)) return true;
    // 사업자등록 전 무료 공개 모드 — 결제 없이 전체 풀이를 연다
    if (isPreLaunchFree()) return true;
    return !!(Pay && Pay.isUnlocked(theme.id));
  }

  /** 이 테마가 맛보기만 열린 잠금 상태인지 */
  function isTeaserLocked(theme) {
    return isPaidTheme(theme) && !isUnlocked(theme);
  }

  /* ---------------- 맛보기 티저 자르기 ---------------- */
  var TEASER_MAX = 160;

  /** 문서를 문장 단위로 자른다 (문장부호 뒤 공백 기준) */
  function splitSentences(text) {
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!s) return [];
    var m = s.match(/[^.!?…]+[.!?…]+(?:["'”’)\]]+)?|[^.!?…]+$/g);
    return (m || [s]).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  /** 글자를 160자·최대 문장 수 안에서 문장 경계로 자른다 (QA 맛보기용) */
  function clipTeaser(text, maxLen, maxSent) {
    var limit = maxLen || TEASER_MAX;
    var cap = maxSent || 3;
    var ss = splitSentences(text);
    var out = [], total = 0;
    for (var i = 0; i < ss.length; i++) {
      if (out.length >= cap) break;
      var add = (total ? 1 : 0) + ss[i].length;
      if (total + add > limit) break;
      out.push(ss[i]);
      total += add;
    }
    if (!out.length) {
      var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
      var cut = s.slice(0, limit - 1).replace(/\s+\S*$/, '');
      out.push((cut || s.slice(0, limit - 1)) + (s.length >= limit ? '…' : ''));
    }
    return out.join(' ');
  }

  /** 1장 맛보기: 도입부 문단을 160자 이내로 문단·문장 경계를 지켜 자른다 */
  function chapterTeaserParts(ch) {
    var body = (ch && ch.body) || [];
    var items = body.map(function (p) {
      var isVoice = p && typeof p === 'object' && p.voice;
      return { text: String(isVoice ? p.voice : (p || '')).replace(/\s+/g, ' ').trim(), voice: !!isVoice };
    }).filter(function (x) { return x.text; });
    var parts = [], total = 0;
    function addPart(text, voice) {
      if (!text) return false;
      var add = (total ? 1 : 0) + text.length;
      if (total + add > TEASER_MAX) return false;
      parts.push({ text: text, voice: !!voice });
      total += add;
      return true;
    }
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (addPart(it.text, it.voice)) continue;
      var ss = splitSentences(it.text);
      for (var j = 0; j < ss.length; j++) {
        if (!addPart(ss[j], it.voice && j === 0)) break;
      }
      if (parts.length) break;
      var cut = it.text.slice(0, TEASER_MAX - 1).replace(/\s+\S*$/, '');
      parts.push({ text: (cut || it.text.slice(0, TEASER_MAX - 1)) + '…', voice: it.voice });
      break;
    }
    return parts;
  }

  function chapterTeaserText(ch) {
    return chapterTeaserParts(ch).map(function (x) { return x.text; }).join(' ');
  }

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  /** AI로 보내기 전에 이름·연락처·이메일·주민번호·카드번호·URL을 지운다 (브라우저 안에서만 처리) */
  function redactPII(text, maxLen) {
    var s = String(text == null ? '' : text);
    var names = [];
    try {
      var st = state && state.situation ? state.situation : {};
      if (st.name) names.push(String(st.name));
      var nm = $('userName') ? String($('userName').value || '').trim() : '';
      if (nm) names.push(nm);
    } catch (e) {}
    names.forEach(function (n) {
      if (n && n.length >= 2) s = s.split(n).join('고객');
    });
    s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[이메일]')
      .replace(/\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/g, '[연락처]')
      .replace(/\b\d{6}[-\s]?\d{7}\b/g, '[주민번호]')
      .replace(/\b(?:\d{4}[-\s]?){3}\d{4}\b/g, '[카드번호]')
      .replace(/https?:\/\/[^\s]+/gi, '[링크]')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
    return typeof maxLen === 'number' ? s.slice(0, maxLen) : s;
  }

  /** AI에는 사주 계산에 꼭 필요한 값만 보낸다 — 생년월일로 역추론 가능한 나이·출생지·달력·별자리 등은 제외 */
  function summaryForAI(summary) {
    if (!summary || typeof summary !== 'object') return null;
    var out = {};
    for (var k in summary) {
      if (!Object.prototype.hasOwnProperty.call(summary, k)) continue;
      if (['age', 'calendar', 'lunarLeap', 'city', 'longitudeMinutes', 'zodiac', 'blood', 'tarot', 'cross', 'allIn', 'situation'].indexOf(k) >= 0) continue;
      out[k] = summary[k];
    }
    return out;
  }

  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(window.__tt);
    window.__tt = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  function paragraphs(text) {
    var raw = String(text || '').replace(/\r\n/g, '\n').trim();
    if (!raw) return '';
    var parts = raw.split(/\n{2,}/);
    if (parts.length < 2) parts = raw.split(/\n/);
    return parts.filter(function (p) { return p.trim(); })
      .map(function (p) { return '<p>' + esc(p.trim()) + '</p>'; }).join('');
  }

  /* ---------------- 화면 전환 ---------------- */
  function showView(name) {
    var views = document.querySelectorAll('.view');
    for (var i = 0; i < views.length; i++) views[i].classList.remove('active');
    var el = $('view-' + name);
    if (el) el.classList.add('active');
    var btns = document.querySelectorAll('.nav-btn');
    for (var j = 0; j < btns.length; j++) {
      btns[j].classList.toggle('active', btns[j].getAttribute('data-tab') === name ||
        (name === 'result' && btns[j].getAttribute('data-tab') === 'all'));
    }
    window.scrollTo(0, 0);
    if (name === 'saved') renderSaved();
  }

  function routeFromHash() {
    var h = (location.hash || '#home').replace('#', '');
    if (h === 'saju') {
      showView('home');
      revealCalc(true);
      var bd = $('birthDate');
      if (bd) setTimeout(function () { try { bd.focus({ preventScroll: true }); } catch (e) {} }, 420);
      return;
    }
    if (['home', 'all', 'saved', 'result'].indexOf(h) >= 0) {
      if (h === 'result' && !state.reading) { showView('home'); return; }
      showView(h);
      return;
    }
    showView('home');
  }

  /* ---------------- 오늘의 기운 · 나와 오늘의 궁합 ---------------- */
  function renderToday() {
    var info;
    try { info = C.todayLine(state.saju); } catch (e) { return; }
    var badge = $('energyBadge'), meta = $('energyMeta'), text = $('energyText');
    var score = $('energyScore'), luck = $('energyLuck');
    if (!badge) return;

    badge.textContent = info.ganZhi;
    var d = info.date;
    meta.textContent = '오늘의 기운 · ' + d.y + '. ' + d.m + '. ' + d.d + ' · ' + info.term.name + ' 구간';

    if (!state.saju) {
      text.textContent = info.text;
      if (score) { score.hidden = true; score.innerHTML = ''; }
      if (luck) { luck.hidden = true; luck.innerHTML = ''; }
      return;
    }

    var f = C.todayFortune(state.saju);
    text.textContent = f.headline || info.text;
    if (score) {
      score.hidden = false;
      score.innerHTML = '<b>' + f.score + '</b><i>점</i><em>' + esc(f.grade) + '</em>';
    }
    if (luck) {
      luck.hidden = false;
      luck.innerHTML =
        '<span class="luck-dot e-' + (ELEM_CLASS[f.elem] || 'earth') + '"></span>' +
        '<span>행운 ' + esc(f.color) + ' · ' + esc(f.number) + ' · ' + esc(f.dir) + '</span>';
    }
  }

  /* ---------------- 저장 문맥 (localStorage) ---------------- */
  function readCtx() {
    var c = null;
    try { c = JSON.parse(localStorage.getItem(CTX_KEY) || 'null'); } catch (e) { c = null; }
    if (!c || typeof c !== 'object' || c.v !== CONTEXT_VERSION) {
      c = { v: CONTEXT_VERSION, saju: null, readings: [], qa: [] };
    }
    if (!Array.isArray(c.readings)) c.readings = [];
    if (!Array.isArray(c.qa)) c.qa = [];
    return c;
  }

  function writeCtx(c) {
    try {
      c.updatedAt = Date.now();
      localStorage.setItem(CTX_KEY, JSON.stringify(c));
    } catch (e) {}
  }

  function godNameOf(key) {
    return (C.tenGodText && C.tenGodText[key]) ? C.tenGodText[key].name : '';
  }

  /** AI·요약 카드에 쓰는 계산 결과 요약. 생년월일 원문은 담지 않는다(달력 종류·출생지 보정만). */
  function buildSummary(s) {
    if (!s) return null;
    var year = new Date().getFullYear();
    var age = year - s.input.year;
    var daeunNow = null, daeunNext = null;
    (s.daeun.list || []).forEach(function (d) {
      if (age >= d.startAge) daeunNow = d;
      if (!daeunNext && d.startAge > age) daeunNext = d;
    });
    var seunThis = M.seunOf(year, s.dayMaster.stemIdx);
    var seunNext = M.seunOf(year + 1, s.dayMaster.stemIdx);
    var f = null;
    try { f = C.todayFortune(s); } catch (e) {}
    var relations = [];
    try { relations = M.relationLines ? M.relationLines(s.relations) : []; } catch (e) {}
    var mb = null;
    try { mb = C.mbtiReading(s, ($('myMbti') || {}).value || ''); } catch (e) { mb = null; }
    var sit = C.normalizeSituation(state.situation || readSituation());
    var zod = null, cross = null, allin = null;
    try { zod = M.zodiacOf(s.input.year, s.input.month, s.input.day); } catch (e) { zod = null; }
    try { cross = C.crossReading(s, ($('myMbti') || {}).value || ''); } catch (e) { cross = null; }
    try {
      allin = C.allInOne(s, { mbti: ($('myMbti') || {}).value || '', blood: state.blood, tarotNo: state.tarotNo });
    } catch (e) { allin = null; }
    return {
      gender: s.input.gender,
      zodiac: zod ? { ko: zod.ko, el: zod.el, ruler: zod.ruler, range: zod.rangeText } : null,
      blood: state.blood || null,
      tarot: (state.tarotNo === 0 || state.tarotNo) ? {
        no: (C.tarotCard(state.tarotNo) || {}).no,
        ko: (C.tarotCard(state.tarotNo) || {}).ko,
        kw: (C.tarotCard(state.tarotNo) || {}).kw
      } : null,
      cross: cross ? {
        title: cross.title, code: cross.code, match: cross.match,
        relation: cross.relation.name, sajuMain: cross.sajuMain, mbtiMain: cross.mbtiMain
      } : null,
      allIn: allin ? { score: allin.score, tone: allin.tone } : null,
      situation: {
        relation: sit.relation || null,
        job: sit.job || null,
        concern: sit.concern || null
      },
      age: age,
      calendar: s.input.calendar === 'lunar'
        ? ('음력' + (s.input.lunarLeap ? ' 윤달' : '') + ' 입력 → 양력 변환 후 계산')
        : '양력 입력',
      lunarLeap: !!s.input.lunarLeap,
      city: cityOf().name,
      longitudeMinutes: currentOpts().longitudeMin,
      hourKnown: !s.input.timeUnknown,
      ilju: s.ganzhi.day,
      iljuTrait: (C.ilju && C.ilju[s.ganzhi.day]) ? C.ilju[s.ganzhi.day].k : null,
      sajuMbti: mb ? {
        estimated: mb.mine.code,
        estimatedName: mb.mine.name,
        alternate: mb.mine.alt,
        known: mb.mine.known ? mb.mine.code : null,
        keywords: (mb.mine.keywords || []).join('·'),
        line: mb.mine.line || '',
        self: mb.mine.self || '',
        love: mb.mine.love || '',
        comm: mb.mine.comm || '',
        trigger: mb.mine.trigger || '',
        axes: mb.mine.reasons.map(function (r) { return r.axis + ': ' + r.letter; }),
        best: mb.best.map(function (b) { return b.code + '(' + b.name + ')'; }),
        bestDetail: mb.best.map(function (b) { return b.code + ': ' + b.why + ' / 대처: ' + b.tip; }),
        care: mb.care.map(function (b) { return b.code + '(' + b.name + ')'; }),
        careDetail: mb.care.map(function (b) { return b.code + ': ' + b.why + ' / 대처: ' + b.tip; }),
        careTip: mb.care[0] ? mb.care[0].tip : ''
      } : null,
      pillars: {
        year: s.ganzhi.year, month: s.ganzhi.month,
        day: s.ganzhi.day, hour: s.ganzhi.hour || null
      },
      pillarsKo: ['year', 'month', 'day', 'hour'].map(function (k) {
        return s.pillars[k] ? s.pillars[k].ko : '?';
      }).join(' · '),
      dayMaster: s.dayMaster.read + '(' + s.dayMaster.han + ')',
      strength: s.strength.label + ' ' + s.strength.percent + '%',
      elements: s.elements.byElem.map(function (e) {
        return e.ko + ' ' + e.count + '개(' + e.percent + '%)';
      }).join(' · '),
      dominant: s.elements.dominant,
      missing: s.elements.missing,
      yongsin: s.yongsin.yongsin + '(' + s.yongsin.role + ')',
      heesin: s.yongsin.heesin,
      gisin: s.yongsin.gisin,
      daeunNow: daeunNow ? daeunNow.startAge + '세 시작 ' + daeunNow.ganZhi + ' 대운(' + godNameOf(daeunNow.stemTenGod) + ')' : null,
      daeunNext: daeunNext ? daeunNext.startAge + '세 시작 ' + daeunNext.ganZhi + ' 대운(' + godNameOf(daeunNext.stemTenGod) + ')' : null,
      seunThis: year + ' ' + seunThis.ganZhi + '년(' + godNameOf(seunThis.stemTenGod) + ')',
      seunNext: (year + 1) + ' ' + seunNext.ganZhi + '년(' + godNameOf(seunNext.stemTenGod) + ')',
      shinsal: (s.shinsal || []).map(function (x) { return x.ko + '(' + x.where.join('·') + ')'; }),
      relations: relations,
      today: f ? {
        ganZhi: f.ganZhi, score: f.score, grade: f.grade,
        luckColor: f.color, luckNumber: f.number, luckDir: f.dir, headline: f.headline
      } : null
    };
  }

  /** 출생지 선택값 → 경도 보정 분 */
  function cityOf() {
    var key = ($('birthCity') || {}).value || 'seoul';
    return (M.cityByKey && M.cityByKey(key)) || { key: 'seoul', name: '서울', minutes: -32, longitude: 126.98 };
  }
  function calendarMode() {
    var v = ($('calendarMode') || {}).value || 'solar';
    return v === 'lunarLeap' ? 'lunar' : (v === 'lunar' ? 'lunar' : 'solar');
  }

  function lunarLeapOn() {
    return ($('calendarMode') || {}).value === 'lunarLeap';
  }

  function currentOpts() {
    var city = cityOf();
    var manual = !!($('longitude') || {}).checked;
    return {
      jaMode: M.normalizeJaMode(($('jaMode') || {}).value || 'jasi'),
      longitudeMin: manual ? -32 : (city.minutes || 0),
      applyDst: !!($('dst') || {}).checked,
      manualLongitude: manual,
      city: manual ? 'seoul' : city.key
    };
  }

  function saveContext() {
    if (!state.saju || !state.theme || !state.reading) return;
    try {
      var c = readCtx();
      c.saju = {
        input: state.saju.input, opts: currentOpts(), summary: buildSummary(state.saju),
        situation: state.situation || readSituation(),
        extra: { blood: state.blood || '', tarotNo: (state.tarotNo === 0 || state.tarotNo) ? state.tarotNo : null }
      };
      var read = {
        themeId: state.theme.id, title: state.theme.title,
        character: state.reading.character ? state.reading.character.name : '',
        oneLine: state.reading.summary.oneLine,
        keywords: state.reading.summary.keywords,
        at: Date.now()
      };
      c.readings = [read].concat(c.readings.filter(function (x) { return x && x.themeId !== read.themeId; })).slice(0, 8);
      writeCtx(c);
    } catch (e) {}
  }

  function recordQA(q, a, src) {
    try {
      var c = readCtx();
      c.qa = [{ q: q, a: a, src: src || 'local', themeId: state.theme ? state.theme.id : null, at: Date.now() }]
        .concat(c.qa.filter(function (x) { return x && x.q !== q; })).slice(0, 12);
      writeCtx(c);
    } catch (e) {}
  }

  function updateQA(q, a) {
    try {
      var c = readCtx(), hit = false;
      c.qa = c.qa.map(function (x) {
        if (x && x.q === q) { hit = true; return { q: x.q, a: a, src: 'ai', themeId: x.themeId, at: Date.now() }; }
        return x;
      });
      if (!hit) return recordQA(q, a, 'ai');
      writeCtx(c);
    } catch (e) {}
  }

  function restoreContext() {
    var c = readCtx();
    if (!c.saju || !c.saju.input) return;
    try {
      var inp = c.saju.input;
      if ($('birthDate')) $('birthDate').value = inp.year + '-' + pad2(inp.month) + '-' + pad2(inp.day);
      if (inp.timeUnknown) {
        if ($('timeUnknown')) $('timeUnknown').checked = true;
        if ($('birthTime')) $('birthTime').disabled = true;
      } else if ($('birthTime')) {
        $('birthTime').value = pad2(inp.hour) + ':' + pad2(inp.minute);
      }
      setGender(inp.gender);
      var o = c.saju.opts || {};
      if ($('calendarMode') && inp.calendar === 'lunar') {
        $('calendarMode').value = inp.lunarLeap ? 'lunarLeap' : 'lunar';
      }
      if ($('birthCity') && o.city) $('birthCity').value = o.city;
      if ($('jaMode') && o.jaMode) $('jaMode').value = M.normalizeJaMode(o.jaMode);
      if ($('longitude')) $('longitude').checked = !!(o.manualLongitude);
      if ($('dst')) $('dst').checked = o.applyDst !== false;
      var st = c.saju.situation || {};
      state.situation = st;
      state.relation = st.relation || '';
      state.job = st.job || '';
      if ($('userName') && st.name) $('userName').value = st.name;
      if ($('userConcern') && st.concern) $('userConcern').value = st.concern;
      syncSeg($('relationSeg'), 'data-rel', state.relation);
      syncSeg($('jobSeg'), 'data-job', state.job);
      var extra = c.saju.extra || {};
      state.blood = extra.blood || '';
      state.tarotNo = (extra.tarotNo === 0 || extra.tarotNo) ? extra.tarotNo : null;
      var btns = document.querySelectorAll('#bloodSeg button');
      for (var bi = 0; bi < btns.length; bi++) {
        btns[bi].classList.toggle('active', btns[bi].getAttribute('data-blood') === state.blood);
      }
      renderTarotPicker();
      state.saju = M.compute(inp, {
        jaMode: M.normalizeJaMode(o.jaMode || 'jasi'),
        longitudeMin: o.longitudeMin || 0,
        applyDst: o.applyDst !== false
      });
    } catch (e) {}
  }

  /* ---------------- AI 해설 (없으면 조용히 계산 엔진으로) ---------------- */

  // 캐릭터별 말투 지침 — AI가 같은 목소리로 말하도록 서버에 함께 보낸다.
  var TONE = {
    eunbi: '여자 성인 구미호. 다정하지만 사람 마음을 꿰뚫는 존댓말. "앉아요", "여우는 기다릴 줄 알거든요" 같은 결.',
    geum: '남자 성인 구미호. 감정보다 숫자·순서를 먼저 말하는 건조한 존댓말.',
    chorong: '여자 애기 구미호. 들뜨고 귀여운 반말, 느낌표를 조금 쓴다.',
    bokdong: '남자 애기 구미호. 밝고 서두르는 반말, 복 타령을 한다.',
    eunsil: '할머니 구미호. "아이고 이 사람아"로 시작하는 자애로운 반말. 밥과 집 이야기를 곁들인다.',
    cheongsan: '할아버지 구미호. "허허"와 "~일세"체의 느린 반말. 산과 길의 비유.',
    bead: '말하는 여우구슬. "…"로 끊어 말하는 낮은 목소리, 속마음을 비추는 화법.',
    fire: '여우불. 직설적이고 뜨거운 반말, 불의 비유.',
    seoyeon: '여자 퇴마사. 실무적인 존댓말, "실장 서연입니다" 같은 현장감. 끊고 정리하는 말투.',
    ganghyeok: '남자 퇴마사. 짧고 건조한 존댓말, 각도와 방어의 언어.',
    hwayeon: '여자 무당. 신이 말을 전하는 듯한 사투리 섞인 반말.',
    taesan: '남자 박수무당. "야", "부동산부터 볼까" 같은 호탕한 반말. 계약·문서 비유.',
    wolhwa: '여자 저승사자. 차갑고 정중한 존댓말, 목록과 끝맺음의 언어.',
    heukrang: '남자 저승사자. 낮고 조용한 존댓말, 몸과 기한의 언어.',
    yeomra: '염라대왕. "~하오"체의 위엄 있는 말투, 장부와 업의 언어.'
  };

  function aiAvailable() {
    return typeof window.fetch === 'function' && typeof window.Promise === 'function';
  }

  function aiPayload(question, mode) {
    var c = readCtx();
    var summary = c.saju && c.saju.summary ? c.saju.summary : buildSummary(state.saju);
    var theme = state.theme || (state.reading && state.reading.theme) || null;
    var ch = theme ? (C.characters[theme.char] || {}) : {};
    var partner = null;
    if (state.partner) {
      partner = {
        dayMaster: state.partner.dayMaster.read,
        pillars: {
          year: state.partner.ganzhi.year, month: state.partner.ganzhi.month,
          day: state.partner.ganzhi.day, hour: state.partner.ganzhi.hour || null
        },
        elements: state.partner.elements.byElem.map(function (e) { return e.ko + ' ' + e.count; }).join(' · ')
      };
    }
    return {
      mode: mode === 'reading' ? 'reading' : (mode === 'teaser' ? 'teaser' : 'answer'),
      question: redactPII(question, 300),
      situation: {
        relation: (state.situation || {}).relation || null,
        job: (state.situation || {}).job || null,
        concern: redactPII((state.situation || {}).concern || '', 80) || null
      },
      sajuSummary: summaryForAI(summary),
      theme: theme ? {
        id: theme.id, title: theme.title, question: theme.question,
        focus: theme.focus, ask: theme.ask
      } : null,
      character: theme ? {
        key: theme.char, name: ch.name, label: ch.label,
        tagline: ch.tagline, tone: TONE[theme.char] || '',
        greet: ch.greet || [], bridge: ch.bridge || [], sign: ch.sign || []
      } : null,
      partner: partner,
      historyContext: {
        qa: c.qa.slice(0, 4).map(function (x) { return { q: redactPII(x.q, 160), a: redactPII(String(x.a || ''), 500) }; }),
        readings: c.readings.slice(0, 3).map(function (x) { return { title: x.title, oneLine: x.oneLine }; })
      }
    };
  }

  /** 8초 안에 답이 없거나 서버·키가 없으면 null — 화면에는 아무 표시도 남기지 않는다. */
  function askAI(question, mode) {
    if (!aiAvailable() || !state.saju) return Promise.resolve(null);
    // 유료 테마가 잠금 상태면 맛보기(teaser) 요청 외에는 AI를 호출하지 않는다
    var curTheme = (state.reading && state.reading.theme) || state.theme;
    if (isTeaserLocked(curTheme) && mode !== 'teaser') return Promise.resolve(null);
    var ctrl = null, timer = null;
    try { if (window.AbortController) ctrl = new window.AbortController(); } catch (e) {}
    var opts = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify(aiPayload(question, mode))
    };
    if (ctrl) opts.signal = ctrl.signal;
    return new Promise(function (resolve) {
      var done = false;
      function finish(v) { if (done) return; done = true; clearTimeout(timer); resolve(v); }
      timer = setTimeout(function () {
        try { if (ctrl) ctrl.abort(); } catch (e) {}
        finish(null);
      }, AI_TIMEOUT);
      try {
        window.fetch('/api/interpret', opts).then(function (r) {
          return r && r.ok ? r.json() : null;
        }).then(function (j) {
          var t = j && j.ok && typeof j.text === 'string' ? j.text.trim() : '';
          finish(t && t.length > 20 ? t : null);
        }).catch(function () { finish(null); });
      } catch (e) { finish(null); }
    });
  }

  function renderAiReading() {
    var host = $('aiReading');
    if (!host) return;
    var theme = state.reading ? state.reading.theme : state.theme;
    if (!state.aiReading || !isUnlocked(theme)) { host.hidden = true; host.innerHTML = ''; return; }
    var ch = state.reading ? state.reading.character : null;
    host.hidden = false;
    host.innerHTML =
      '<div class="ai-head"><span class="ai-kicker">AI 심층 해설</span>' +
      '<span class="ai-badge">Gemini</span></div>' +
      (ch ? '<p class="ai-who">' + esc(ch.name + ' · ' + ch.label) + '</p>' : '') +
      '<div class="ai-body">' + paragraphs(state.aiReading) + '</div>' +
      '<p class="ai-note">위에서 계산한 여덟 글자를 그대로 근거로 쓴 해설입니다. 사주를 새로 계산하지 않습니다.</p>';
  }

  function requestReadingAI() {
    if (!state.saju || !state.theme) return;
    if (!isUnlocked(state.theme)) return;
    var q = '이 주제에서 가장 먼저 짚어야 할 것과, 이번 주에 바로 할 행동 하나를 근거를 들어 3문단으로.';
    var seq = ++state.aiSeq;
    askAI(q, 'reading').then(function (text) {
      if (!text || seq !== state.aiSeq) return;
      state.aiReading = text;
      renderAiReading();
    });
  }

  /* ---------------- 섹션 · 전체 목록 렌더 ---------------- */
  function themeCard(t) {
    var c = C.characters[t.char];
    return '<button type="button" class="poster-card" data-theme="' + t.id + '">' +
      '<span class="poster-img">' +
      '<picture><source type="image/webp" srcset="assets/webp/' + t.img + '.webp" />' +
      '<img src="assets/' + t.img + '.png" alt="' + esc(c.label + ' ' + c.name + ' — ' + t.title) + '" width="138" height="184" loading="lazy" decoding="async" /></picture>' +
      '<span class="poster-tag' + (t.free ? ' free' : '') + '" title="맛보기 열기">' + (t.free ? '무료' : '맛보기') + '</span>' +
      '</span>' +
      '<span class="p-title">' + esc(t.title) + '</span>' +
      '<span class="p-sub">' + esc(t.sub) + '</span>' +
      '<span class="p-author">' + esc(c.label + ' · ' + c.name) + '</span>' +
      '</button>';
  }

  function renderSections() {
    var host = $('sectionsContainer');
    if (!host) return;
    var html = '';
    C.sections.forEach(function (sec) {
      var items = sec.ids.map(function (id) {
        return C.themes.filter(function (t) { return t.id === id; })[0];
      }).filter(Boolean);
      html += '<section class="sec">' +
        '<div class="sec-head wrap"><h2 class="sec-title">' + esc(sec.title) + '</h2>' +
        '<button type="button" class="more-btn" data-goto="all">전체 보기</button></div>' +
        '<div class="carousel">' + items.map(themeCard).join('') + '</div></section>';
    });
    host.innerHTML = html;
  }

  function renderAllGrid() {
    var host = $('allGrid');
    if (!host) return;
    host.innerHTML = C.themes.map(function (t) {
      var c = C.characters[t.char];
      return '<button type="button" class="theme-card" data-theme="' + t.id + '">' +
        '<picture><source type="image/webp" srcset="assets/webp/' + t.img + '.webp" />' +
        '<img src="assets/' + t.img + '.png" alt="' + esc(c.name) + '" width="56" height="56" loading="lazy" /></picture>' +
        '<span><span class="t-title">' + esc(t.title) + '</span><br />' +
        '<span class="t-sub">' + esc(t.sub) + '</span><br />' +
        '<span class="t-price">' + esc(c.name) + (t.free || isPreLaunchFree() ? ' · 무료' : (firstEligible() ? ' · 첫 체험 990원' : ' · ' + esc(t.price))) + '</span></span>' +
        '</button>';
    }).join('');
  }

  /* ---------------- 입력 ---------------- */
  function fieldError(fieldId, msg) {
    var e = new Error(msg);
    e.field = fieldId;
    return e;
  }

  /** 검증에 걸린 입력칸으로 포커스·스크롤을 옮기고 표시를 남긴다 */
  function focusInvalidField(e) {
    var id = e && e.field;
    var target = id ? $(id) : null;
    var bd = $('birthDate'), bt = $('birthTime');
    if (bd) bd.removeAttribute('aria-invalid');
    if (bt) bt.removeAttribute('aria-invalid');
    if (!target) return;
    try { target.setAttribute('aria-invalid', 'true'); } catch (x) {}
    try { if (target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (x) {}
    try { target.focus({ preventScroll: true }); } catch (x) { try { target.focus(); } catch (y) {} }
  }

  function readForm() {
    var dateStr = ($('birthDate') || {}).value || '';
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!m) throw fieldError('birthDate', '생년월일을 입력해 주세요.');
    var unknown = ($('timeUnknown') || {}).checked;
    var t = ($('birthTime') || {}).value || '';
    var hour = 0, minute = 0;
    if (!unknown) {
      var tm = /^(\d{1,2}):(\d{2})$/.exec(t);
      if (!tm) throw fieldError('birthTime', '태어난 시각을 입력하거나 "시간 모름"을 선택해 주세요.');
      hour = +tm[1]; minute = +tm[2];
    }
    var cal = calendarMode();
    if (cal === 'lunar' && +m[1] > 2050) throw new Error('음력 입력은 2050년까지 지원합니다. 그 뒤 출생은 양력으로 넣어 주세요.');
    var opts = currentOpts();
    return {
      input: {
        year: +m[1], month: +m[2], day: +m[3],
        hour: hour, minute: minute, timeUnknown: !!unknown, gender: state.gender,
        calendar: cal, lunarLeap: lunarLeapOn()
      },
      opts: opts
    };
  }

  function computePartner(theme) {
    var el = $('partnerDate');
    if (!el || !el.value) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(el.value);
    if (!m) return null;
    return M.compute({
      year: +m[1], month: +m[2], day: +m[3], hour: 12, minute: 0,
      timeUnknown: true, gender: state.gender === '여' ? '남' : '여'
    }, { jaMode: 'jasi' });
  }

  function readFromForm(theme) {
    var { input, opts } = readForm();
    var saju = M.compute(input, opts);
    var partner = theme && theme.partner ? computePartner(theme) : null;
    return { saju: saju, partner: partner };
  }

  /** 입력한 달력과 변환 결과를 한 줄로 */
  function renderCalendarNote(saju) {
    var el = $('calendarNote');
    if (!el) return;
    if (!saju) { el.hidden = true; return; }
    var inp = saju.input;
    var parts = [];
    if (inp.calendar === 'lunar' && inp.solar) {
      parts.push('음력 ' + inp.inputYear + '년 ' + (inp.lunarLeap ? '윤' : '') + inp.inputMonth + '월 ' + inp.inputDay + '일 → 양력 ' +
        inp.solar.y + '년 ' + inp.solar.m + '월 ' + inp.solar.d + '일로 계산했습니다.');
    } else if (inp.solarToLunar) {
      parts.push('양력 ' + inp.year + '년 ' + inp.month + '월 ' + inp.day + '일 (음력 ' + inp.solarToLunar.y + '년 ' +
        (inp.solarToLunar.isLeap ? '윤' : '') + inp.solarToLunar.m + '월 ' + inp.solarToLunar.d + '일) 기준입니다.');
    }
    var city = cityOf();
    parts.push('출생지 ' + city.name + ' 보정 ' + (currentOpts().longitudeMin) + '분.');
    el.textContent = parts.join(' ');
    el.hidden = false;
  }

  /** 사주로 추정한 MBTI · 상대 유형 궁합 카드 */
  function mbtiCard(s) {
    var mb = null;
    try { mb = C.mbtiReading(s, ($('myMbti') || {}).value || ''); } catch (e) { mb = null; }
    if (!mb) return '';
    var mine = mb.mine;
    var kws = (mine.keywords || []).map(function (k) { return '<span class="kw">' + esc(k) + '</span>'; }).join('');
    var axisHtml = mine.reasons.map(function (r, idx) {
      var pct = Math.round(r.score);
      var myLetter = mine.known ? mine.code.charAt(idx) : r.letter;
      var diffNote = (mine.known && myLetter !== r.letter)
        ? '내 MBTI는 ' + myLetter + ' (사주 원국은 ' + r.letter + ' 성향) · '
        : '';
      return '<div class="mbti-axis"><span class="ma-name">' + esc(r.axis) + '</span>' +
        '<span class="ma-bar"><i style="width:' + pct + '%"></i></span>' +
        '<b class="ma-letter">' + esc(myLetter) + '</b>' +
        '<p class="ma-why">' + esc(diffNote + r.text) + '</p></div>';
    }).join('');
    var bestHtml = mb.best.map(function (b) {
      return '<li><b>' + esc(b.code) + '</b> ' + esc(b.name) +
        '<span class="mp-why">' + esc(b.why) + '</span>' +
        '<span class="mp-tip">' + esc(b.tip) + '</span></li>';
    }).join('');
    var careHtml = mb.care.map(function (b) {
      return '<li><b>' + esc(b.code) + '</b> ' + esc(b.name) +
        '<span class="mp-why">' + esc(b.why) + '</span>' +
        '<span class="mp-tip">' + esc(b.tip) + '</span></li>';
    }).join('');
    var profileHtml = (mine.self ? '<div class="mbti-profile">' +
      '<p class="mpg-line">' + esc(mine.line) + '</p>' +
      '<p class="mpg-self">' + esc(mine.self) + '</p>' +
      '<dl class="mpg-facts">' +
      (mine.love ? '<div><dt>연애</dt><dd>' + esc(mine.love) + '</dd></div>' : '') +
      (mine.strength ? '<div><dt>강점</dt><dd>' + esc(mine.strength) + '</dd></div>' : '') +
      (mine.trigger ? '<div><dt>갈등 트리거</dt><dd>' + esc(mine.trigger) + '</dd></div>' : '') +
      (mine.comm ? '<div><dt>소통 방식</dt><dd>' + esc(mine.comm) + '</dd></div>' : '') +
      '</dl></div>' : '');
    return '<section class="panel mbti-card" id="mbtiCard" data-mbti="' + esc(mine.code) + '">' +
      '<div class="mbti-head"><h3 class="sec-title" style="font-size:15px;margin:0;">내 사주 MBTI &amp; 궁합</h3>' +
      '<span class="mbti-badge">' + esc(mine.known ? '내가 넣은 유형' : '사주 추정') + '</span></div>' +
      '<div class="mbti-main"><b class="mbti-code">' + esc(mine.code) + '</b>' +
      '<div><span class="mbti-name">' + esc(mine.name) + ' · ' + esc(mine.aka || '') + '</span>' +
      '<span class="mbti-alt">' + esc(mine.group || '') + ' · 두 번째 유형 ' + esc(mine.alt) + ' ' + esc(mine.altName) + '</span></div></div>' +
      (kws ? '<div class="kw-row" style="margin-bottom:10px;">' + kws + '</div>' : '') +
      (mine.known ? '<p class="mbti-note">' + esc(mb.note) + '</p>' : '') +
      profileHtml +
      '<div class="mbti-axes">' + axisHtml + '</div>' +
      '<div class="mbti-pair"><div class="mp-col"><h4>찰떡 궁합</h4><ul>' + bestHtml + '</ul></div>' +
      '<div class="mp-col care"><h4>부딪히기 쉬운 유형</h4><ul>' + careHtml + '</ul></div></div>' +
      '<p class="hint">' + esc(mb.note) + ' 같은 유형이라도 사주가 다르면 부딪히는 자리는 달라집니다.</p>' +
      '</section>';
  }

  function run(theme, silent) {
    var err = $('formError');
    if (err) { err.textContent = ''; err.classList.remove('show'); }
    var res;
    try {
      res = readFromForm(theme);
    } catch (e) {
      if (err) { err.textContent = e.message; err.classList.add('show'); }
      if (!silent) { toast(e.message); focusInvalidField(e); }
      return false;
    }
    var bdEl = $('birthDate'), btEl = $('birthTime');
    if (bdEl) bdEl.removeAttribute('aria-invalid');
    if (btEl) btEl.removeAttribute('aria-invalid');
    state.saju = res.saju;
    state.partner = res.partner;
    state.theme = theme;
    state.aiReading = '';
    state.situation = C.normalizeSituation(readSituation());
    state.reading = C.buildReading(res.saju, theme, {
      partnerSaju: res.partner,
      currentYear: new Date().getFullYear(),
      situation: state.situation
    });
    state.followups = C.followups(res.saju, theme, {
      currentYear: new Date().getFullYear(),
      situation: state.situation
    });
    trackEvent('saju_calculate', {
      calendar_type: res.saju.input.calendar === 'lunar' ? (res.saju.input.lunarLeap ? 'lunar_leap' : 'lunar') : 'solar',
      gender: res.saju.input.gender,
      has_time: !res.saju.input.timeUnknown,
      has_mbti: !!myMbti()
    });
    trackThemeOpen(theme);
    renderResult();
    renderCalendarNote(res.saju);
    renderToday();
    showView('result');
    pushUrl(theme);
    saveContext();
    requestReadingAI();
    return true;
  }

  function pushUrl(theme) {
    try {
      var f = readForm();
      var q = '?d=' + f.input.year + '-' + pad2(f.input.month) + '-' + pad2(f.input.day) +
        '&t=' + (f.input.timeUnknown ? 'u' : pad2(f.input.hour) + ':' + pad2(f.input.minute)) +
        '&g=' + encodeURIComponent(state.gender) + '&id=' + encodeURIComponent(theme.id);
      history.replaceState(null, '', 'index.html' + q + '#result');
    } catch (e) {}
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /** 받침에 따라 '은/는' 고르기 (도시 이름 등) */
  function josaName(word) {
    var w = String(word || '');
    if (!w) return '는';
    var c = w.charCodeAt(w.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '는';
    return (c - 0xAC00) % 28 !== 0 ? '은' : '는';
  }

  /* ================================================================== *
   * 리포트 컴포넌트 — 바로가기 · 시그니처 · 크로스 · 올인원 · 연간 · 월간 · 추천 · 궁합
   * ================================================================== */

  function josaFix(word, pair) {
    var parts = pair.split('/');
    var w = String(word || '');
    if (!w) return parts[1];
    var c = w.charCodeAt(w.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return parts[1];
    return (c - 0xAC00) % 28 !== 0 ? parts[0] : parts[1];
  }

  function myMbti() { return ($('myMbti') || {}).value || ''; }

  function userName() {
    var n = (($('userName') || {}).value || '').trim();
    return n || '당신';
  }

  /** 원형 도넛 링 게이지 */
  function donutRing(pct, label, tone) {
    var r = 52, circ = 2 * Math.PI * r;
    var v = Math.max(0, Math.min(100, Math.round(pct || 0)));
    var len = v / 100 * circ;
    return '<div class="donut-wrap' + (tone ? ' ' + tone : '') + '">' +
      '<svg class="donut" viewBox="0 0 120 120" role="img" aria-label="' + esc(label + ' ' + v + '점') + '">' +
      '<circle class="donut-bg" cx="60" cy="60" r="' + r + '"></circle>' +
      '<circle class="donut-fg" cx="60" cy="60" r="' + r + '" stroke-dasharray="' + len.toFixed(1) + ' ' + circ.toFixed(1) + '" transform="rotate(-90 60 60)"></circle>' +
      '</svg>' +
      '<div class="donut-center"><b>' + v + '</b><span>' + esc(label) + '</span></div>' +
      '</div>';
  }

  function secHead(kicker, title, desc) {
    return '<div class="sec-head2"><span class="sec-kicker">' + esc(kicker) + '</span>' +
      '<h2 class="sec-title2">' + esc(title) + '</h2>' +
      (desc ? '<p class="sec-desc2">' + esc(desc) + '</p>' : '') + '</div>';
  }

  /* ---------------- 바로가기 칩 ---------------- */
  var NAV_CHIPS = [
    ['sec-origin', '원국'],
    ['sec-cross', '크로스'],
    ['sec-allin', '올인원'],
    ['sec-year', '올해 운세'],
    ['sec-month', '월간'],
    ['sec-fit', '꼭맞는 추천'],
    ['sec-compat', '궁합']
  ];

  function reportNavHtml() {
    return '<nav class="report-nav" id="reportNav" aria-label="리포트 바로가기">' +
      NAV_CHIPS.map(function (c) {
        return '<button type="button" class="nav-chip" data-jump="' + c[0] + '">' + esc(c[1]) + '</button>';
      }).join('') + '</nav>';
  }

  /* ---------------- 시그니처 배지 카드 ---------------- */
  function sigCardHtml(s) {
    var x = null;
    try { x = C.crossReading(s, myMbti()); } catch (e) { x = null; }
    if (!x) return '';
    var name = userName();
    return '<section class="sig-card" id="sigCard" aria-label="시그니처 리포트">' +
      '<span class="sig-aurora" aria-hidden="true"></span>' +
      '<p class="sig-kicker">✦ 시그니처 리포트</p>' +
      '<h3 class="sig-title">' + (name === '당신' ? '당신은 ' : esc(name) + '님은 ') + '<em>' + esc(x.daySym) + '</em>' + esc(josaFix(x.daySym, '을/를')) + ' 품은 <em>' + esc(x.nick) + '</em></h3>' +
      '<p class="sig-sub">' + esc(x.daySymLine) + ' · ' + esc(x.code) + ' ' + esc(x.name) + '</p>' +
      '<div class="sig-badges">' +
      '<span class="sb rel">' + esc(x.relation.name) + '</span>' +
      '<span class="sb match">일치도 ' + x.match + '%</span>' +
      '<span class="sb yong">용신 ' + esc(s.yongsin.yongsin) + '</span>' +
      '</div></section>';
  }

  /* ---------------- 사주 × MBTI 크로스 ---------------- */
  function crossBlock(s) {
    var x = null;
    try { x = C.crossReading(s, myMbti()); } catch (e) { x = null; }
    if (!x) return '';
    var bars = x.bars.map(function (b) {
      var cls = ELEM_CLASS[b.el] || 'earth';
      return '<div class="duo" data-elem="' + esc(b.el) + '">' +
        '<span class="duo-name e-' + cls + '">' + esc(b.el) + '</span>' +
        '<div class="duo-tracks">' +
        '<span class="duo-track"><i class="duo-fill ' + cls + '" style="width:' + b.saju + '%"></i></span>' +
        '<span class="duo-track alt"><i class="duo-fill alt ' + cls + '" style="width:' + b.mbti + '%"></i></span>' +
        '</div>' +
        '<span class="duo-val"><b>' + b.saju + '</b><em>' + b.mbti + '</em></span>' +
        '</div>';
    }).join('');
    var donut = donutRing(x.match, '일치도', 'pink');
    return '<section class="sec-block" id="sec-cross">' +
      secHead('CROSS', '사주 × MBTI 크로스', '타고난 기운(사주)과 지금 쓰는 성격(MBTI)을 같은 오행 축에 겹쳤습니다.') +
      '<div class="panel cross-card">' +
      '<div class="cross-top">' + donut +
      '<div class="cross-main">' +
      '<span class="cross-rel">' + esc(x.relation.name) + '</span>' +
      '<h3 class="cross-title">' + esc(x.title) + '</h3>' +
      '<p class="cross-sub">사주 주도 ' + esc(x.sajuMain) + ' ' + x.sajuMainPct + '% · MBTI 주도 ' + esc(x.mbtiMain) + ' ' + x.mbtiMainPct + '%</p>' +
      '<p class="cross-sum">' + esc(x.relation.summary) + '</p>' +
      '</div></div>' +
      '<div class="duo-legend"><span><i class="lg lg-saju"></i>사주 오행 비율</span><span><i class="lg lg-mbti"></i>MBTI 환산 오행</span></div>' +
      '<div class="duo-bars">' + bars + '</div>' +
      '<p class="cross-text">' + esc(x.relationText) + '</p>' +
      '<p class="cross-gap">' + esc(x.gapLine) + '</p>' +
      '<div class="cross-axes">' + x.letters.map(function (t) {
        return '<span class="axis-chip">' + esc(t) + '</span>';
      }).join('') + '</div>' +
      '<p class="hint">' + esc(x.note) + '</p>' +
      '</div></section>';
  }

  /* ---------------- 5대 요소 올인원 ---------------- */
  function allInBlock(s) {
    var a = null;
    try {
      a = C.allInOne(s, { mbti: myMbti(), blood: state.blood, tarotNo: state.tarotNo });
    } catch (e) { a = null; }
    if (!a) return '';
    state.allIn = a;
    var badges = a.badges.map(function (b) {
      return '<div class="ai-badge" data-badge="' + esc(b.key) + '">' +
        '<span class="ab-ico">' + b.icon + '</span>' +
        '<span class="ab-label">' + esc(b.label) + '</span>' +
        '<b class="ab-value">' + esc(b.value) + '</b></div>';
    }).join('');
    var lines = a.lines.map(function (l) {
      return '<li class="ai-line"><span class="al-who">' + l.icon + ' ' + esc(l.who) + '</span>' +
        '<div class="al-body"><b class="al-value">' + esc(l.value) + '</b>' +
        '<p class="al-text">' + esc(l.text) + '</p></div></li>';
    }).join('');
    var z = a.zodiac;
    return '<section class="sec-block" id="sec-allin">' +
      secHead('ALL IN ONE', '5대 요소 올인원 운명 진단', '사주 · 별자리 · 혈액형 · MBTI · 타로를 한 장에 겹쳐 읽습니다.') +
      '<div class="panel allin-card">' +
      '<div class="allin-top">' + donutRing(a.score, '시너지', 'gold') +
      '<div class="allin-main"><span class="allin-kicker">종합 시너지</span>' +
      '<h3 class="allin-title">' + esc(a.tone) + '</h3>' +
      '<p class="allin-sub">' + esc(a.synergyText) + '</p></div></div>' +
      '<div class="allin-badges">' + badges + '</div>' +
      '<div class="zodiac-row">' +
      '<span class="zr-sign">' + z.icon + ' ' + esc(z.ko) + '</span>' +
      '<span class="zr-el">' + esc(z.el) + '의 원소</span>' +
      '<span class="zr-ruler">수호성 ' + esc(z.ruler) + '</span>' +
      '<span class="zr-range">' + esc(z.rangeText) + '</span>' +
      '</div>' +
      '<div class="zr-kw">' + z.kw.map(function (k) { return '<span class="kw">' + esc(k) + '</span>'; }).join('') + '</div>' +
      '<ul class="allin-lines">' + lines + '</ul>' +
      (a.tarot ? '<div class="tarot-result"><div class="tr-card"><span class="tr-no">' + a.tarot.no + '</span>' +
        '<b class="tr-name">' + esc(a.tarot.ko) + '</b><span class="tr-en">' + esc(a.tarot.en) + '</span></div>' +
        '<div class="tr-body"><b>' + esc(a.tarot.kw) + '</b><p>' + esc(a.tarot.up) + '</p>' +
        '<p class="tr-ask">Q. ' + esc(a.tarot.ask) + '</p></div></div>' : '') +
      '<button type="button" class="btn btn-sm allin-draw" id="allInDrawBtn">✨ 오늘의 운명 카드 다시 뽑기</button>' +
      '<p class="hint">혈액형과 타로는 재미로 보는 값입니다. 사주·별자리·MBTI는 계산 근거를 함께 표시했습니다.</p>' +
      '</div></section>';
  }

  /* ---------------- 올해 운세 ---------------- */
  function annualBlock(s) {
    var a = null;
    try { a = C.annualReading(s, new Date().getFullYear() + 1, myMbti()); } catch (e) { a = null; }
    if (!a) return '';
    state.annual = a;
    var gauges = a.areaList.map(function (ar) {
      return '<div class="gauge-row" data-area="' + ar.key + '">' +
        '<span class="g-label">' + esc(ar.label) + '</span>' +
        '<span class="g-track"><i style="width:' + ar.score + '%"></i></span>' +
        '<b class="g-val">' + ar.score + '</b></div>';
    }).join('');
    return '<section class="sec-block" id="sec-year">' +
      secHead('YEAR', a.year + ' ' + a.ganZhi + '년 운세', '한 해의 큰 기운과 다섯 영역을 한 화면에.') +
      '<div class="panel year-card">' +
      '<div class="year-top">' + donutRing(a.total, '총운', 'pink') +
      '<div class="year-main"><span class="year-kicker">' + esc(a.year + ' ' + a.hanja) + ' · ' + esc(a.animalLabel) + '</span>' +
      '<h3 class="year-title">' + esc(a.summary) + '</h3>' +
      '<p class="year-sub">상반기는 천간, 하반기는 지지의 기운이 먼저 옵니다.</p></div></div>' +
      '<div class="gauge-list">' + gauges + '</div>' +
      '<div class="half-grid">' +
      '<div class="half-card"><span class="hc-k">🌱 ' + esc(a.half.first.part) + ' · ' + esc(a.half.first.god) + '</span>' +
      '<p class="hc-t">' + esc(a.half.first.text) + '</p></div>' +
      '<div class="half-card"><span class="hc-k">🍂 ' + esc(a.half.second.part) + ' · ' + esc(a.half.second.god) + '</span>' +
      '<p class="hc-t">' + esc(a.half.second.text) + '</p></div>' +
      '</div>' +
      '<div class="year-notes">' +
      '<p class="yn"><span>🔁 올해의 변수</span>' + esc(a.variable) + '</p>' +
      (a.mbtiLine ? '<p class="yn"><span>🧬 ' + esc(a.mbtiLine.split(' — ')[0]) + '</span>' + esc(a.mbtiLine.split(' — ')[1] || '') + '</p>' : '') +
      '</div>' +
      '<div class="month-hint-row">' +
      '<span class="mh good">🍀 기회의 달 · ' + a.goodMonths.map(function (n) { return n + '월'; }).join(' · ') + '</span>' +
      '<span class="mh bad">🧯 조심할 달 · ' + a.careMonths.map(function (n) { return n + '월'; }).join(' · ') + '</span>' +
      '</div></div></section>';
  }

  /* ---------------- 월간 (세로 막대 + 상세 카드) ---------------- */
  function monthChips(list, kind) {
    if (!list || !list.length) return '<span class="day-chip none">이번 달은 없음</span>';
    return list.map(function (d) {
      return '<span class="day-chip ' + kind + '">' +
        '<b>' + d.m + '/' + d.d + '</b><em>(' + esc(d.weekday) + ')</em>' +
        '<span class="dc-gz">' + esc(d.ganZhi) + '</span>' +
        (d.why ? '<i class="dc-why">' + esc(d.why) + '</i>' : '') +
        '</span>';
    }).join('');
  }

  function monthDetailHtml() {
    var plan = state.monthPlan;
    if (!plan) return '';
    var all = [plan.thisMonth].concat(plan.months);
    var m = all.filter(function (x) { return x.key === state.monthTab; })[0] || plan.thisMonth;
    state.monthNow = m;
    var areas = [
      ['job', '💼 직업'], ['money', '💰 재물'], ['love', '💘 연애'], ['health', '💪 건강']
    ];
    var areaHtml = areas.map(function (a) {
      return '<div class="ma-row"><span class="ma-label">' + a[1] + '</span>' +
        '<span class="ma-track"><i style="width:' + m.areas[a[0]] + '%"></i></span>' +
        '<b class="ma-val">' + m.areas[a[0]] + '</b></div>';
    }).join('');
    return '<div class="md-head"><div>' +
      '<h4 class="md-title">' + esc(m.label + ' · ' + m.ganZhi + '월') + (m.now ? ' <span class="now-tag">이번 달</span>' : '') + '</h4>' +
      '<p class="md-sub">' + esc(m.startM + '월 ' + m.startD + '일 ' + m.termName + '부터 · ' + m.stemGodKo + '·' + m.branchGodKo) + '</p>' +
      '</div><span class="md-score">' + m.total + '<em>점</em></span></div>' +
      '<p class="md-tone">' + esc(m.tone) + '</p>' +
      '<div class="md-areas">' + areaHtml + '</div>' +
      '<div class="md-lists">' +
      '<div class="md-list good"><span class="md-k">✅ 하면 좋은 일</span><p>' + esc(m.good) + '</p></div>' +
      '<div class="md-list bad"><span class="md-k">⛔ 피하면 좋은 일</span><p>' + esc(m.bad) + '</p></div>' +
      '</div>' +
      '<div class="md-days">' +
      '<div class="md-daycol"><span class="md-k">🍀 행운의 날</span><div class="day-chips">' + monthChips(m.lucky, 'lucky') + '</div></div>' +
      '<div class="md-daycol"><span class="md-k">⚠️ 조심할 날</span><div class="day-chips">' + monthChips(m.care, 'care') + '</div></div>' +
      '</div>' +
      '<p class="hint">월의 기운은 절입(24절기)에 바뀌고, 행운·조심할 날은 양력 달력 기준으로 계산했습니다.</p>';
  }

  function monthBlock(s) {
    var plan = null;
    try { plan = C.monthPlan(s, new Date().getFullYear() + 1); } catch (e) { plan = null; }
    if (!plan) return '';
    state.monthPlan = plan;
    if (!state.monthTab) state.monthTab = 'now';
    var all = [plan.thisMonth].concat(plan.months);
    if (!all.some(function (m) { return m.key === state.monthTab; })) state.monthTab = 'now';
    var bars = all.map(function (m) {
      var h = Math.max(8, Math.min(100, Math.round((m.total - 25) / 70 * 100)));
      var cls = m.total >= 70 ? 'good' : (m.total <= 52 ? 'bad' : '');
      return '<button type="button" class="mbar' + (cls ? ' ' + cls : '') + (m.key === state.monthTab ? ' on' : '') + '"' +
        ' data-month="' + m.key + '" role="tab" aria-selected="' + (m.key === state.monthTab) + '">' +
        '<span class="mbar-score">' + m.total + '</span>' +
        '<span class="mbar-track"><i style="height:' + h + '%"></i></span>' +
        '<span class="mbar-label">' + (m.now ? '이번' : esc(m.short)) + '</span></button>';
    }).join('');
    return '<section class="sec-block" id="sec-month">' +
      secHead('MONTHLY', '월간 운세', '달을 누르면 그 달의 결·영역별 점수·행운의 날이 바로 바뀝니다.') +
      '<div class="panel month-card">' +
      '<div class="month-chart" id="monthChart" role="tablist" aria-label="월 선택">' + bars + '</div>' +
      '<div class="month-detail" id="monthDetail" aria-live="polite">' + monthDetailHtml() + '</div>' +
      '</div></section>';
  }

  /* ---------------- 나에게 꼭맞는 추천 ---------------- */
  function lifestyleBlock(s) {
    var cats = [];
    try { cats = C.lifestyleReads(s, myMbti()); } catch (e) { cats = []; }
    if (!cats.length) return '';
    var cards = cats.map(function (c) {
      var tags;
      if (c.flash) {
        return '<article class="fit-card wide" data-cat="' + c.key + '">' +
          '<div class="fc-head"><span class="fc-ico">' + c.icon + '</span>' +
          '<h3 class="fc-title">' + esc(c.title) + '</h3></div>' +
          '<ul class="fc-flash">' + c.items.map(function (it) {
            return '<li><b>' + esc(it.n) + '</b><span class="fc-tag">' + esc((it.tags || []).join(' · ')) + '</span>' +
              '<p>' + esc(it.d) + '</p></li>';
          }).join('') + '</ul></article>';
      }
      if (c.set) {
        return '<article class="fit-card wide" data-cat="' + c.key + '">' +
          '<div class="fc-head"><span class="fc-ico">' + c.icon + '</span>' +
          '<h3 class="fc-title">' + esc(c.title) + '</h3><span class="fc-best">BEST</span></div>' +
          '<div class="fc-set">' + c.setItems.map(function (it) {
            return '<div class="fs-item"><span class="fs-k">' + esc(it.label) + '</span>' +
              '<b class="fs-v">' + esc(it.value) + '</b>' +
              '<span class="fc-tag">' + esc((it.tags || []).join(' · ')) + '</span></div>';
          }).join('') + '</div></article>';
      }
      var best = c.items[0];
      var alts = c.items.slice(1);
      tags = (best.tags || []).map(function (t) { return '<span class="fc-tag">' + esc(t) + '</span>'; }).join('');
      var hex = (c.hex && best.hex) ? '<span class="fc-hex" style="background:' + esc(best.hex) + '"></span>' : '';
      return '<article class="fit-card" data-cat="' + c.key + '">' +
        '<div class="fc-head"><span class="fc-ico">' + c.icon + '</span>' +
        '<h3 class="fc-title">' + esc(c.title) + '</h3><span class="fc-best">BEST</span></div>' +
        '<div class="fc-main">' + hex +
        '<b class="fc-name">' + esc(best.name) + '</b>' +
        '<p class="fc-desc">' + esc(best.desc) + '</p>' +
        '<div class="fc-tags">' + tags + '</div></div>' +
        '<ul class="fc-alts">' + alts.map(function (it) {
          var h = (c.hex && it.hex) ? '<span class="fc-hex sm" style="background:' + esc(it.hex) + '"></span>' : '';
          return '<li>' + h + '<b>' + esc(it.name) + '</b><span>' + esc(it.desc) + '</span></li>';
        }).join('') + '</ul></article>';
    }).join('');
    return '<section class="sec-block" id="sec-fit">' +
      secHead('JUST FOR ME', '나에게 꼭맞는 추천', '일간·용신·MBTI를 겹쳐 골랐습니다. 카드 아래 태그가 그 근거입니다.') +
      '<div class="fit-grid">' + cards + '</div></section>';
  }

  /* ---------------- 관계별 궁합 ---------------- */
  function compatBlock(s) {
    var rels = C.compatRelations || [];
    var chips = rels.map(function (r) {
      return '<button type="button" class="rel-chip' + (state.compatRel === r.key ? ' on' : '') + '" data-rel-key="' + r.key + '">' +
        r.icon + ' ' + esc(r.label) + '</button>';
    }).join('');
    var mbtiOpts = '<option value="">모름 · 사주로만</option>' + (C.mbtiTypes || []).map(function (t) {
      return '<option value="' + t + '">' + t + ' · ' + (C.mbtiName[t] || '') + '</option>';
    }).join('');
    return '<section class="sec-block" id="sec-compat">' +
      secHead('COMPAT', '관계별 사주 × MBTI 궁합', '관계 유형에 따라 보는 자리가 다릅니다. 상대 생년월일과 MBTI를 넣어 보세요.') +
      '<div class="panel compat-card">' +
      '<div class="rel-chips" role="group" aria-label="관계 유형">' + chips + '</div>' +
      '<div class="compat-form">' +
      '<div class="cf-field"><label for="compatDate">상대 생년월일 (양력)</label>' +
      '<input type="date" id="compatDate" min="1900-01-01" max="2100-12-31" value="' + esc(state.compatDate || '') + '" /></div>' +
      '<div class="cf-field"><label for="compatMbti">상대 MBTI</label>' +
      '<select id="compatMbti">' + mbtiOpts + '</select></div>' +
      '</div>' +
      '<button type="button" class="btn btn-pink compat-go" id="compatBtn">궁합 보기</button>' +
      '<div class="compat-result" id="compatResult">' +
      '<p class="hint">상대 생년월일을 넣으면 사주로, MBTI까지 넣으면 두 축으로 함께 계산합니다.</p></div>' +
      '</div></section>';
  }

  function renderCompat() {
    var host = $('compatResult');
    if (!host || !state.saju) return;
    var dateStr = ($('compatDate') || {}).value || '';
    var their = ($('compatMbti') || {}).value || '';
    state.compatDate = dateStr;
    state.compatMbti = their;
    if (!dateStr) {
      host.innerHTML = '<p class="hint">상대 생년월일을 넣어 주세요. MBTI만으로도 계산은 되지만, 사주 쪽 근거가 비어 버립니다.</p>';
      return;
    }
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!m) { host.innerHTML = '<p class="hint">날짜 형식을 확인해 주세요.</p>'; return; }
    var partner = null;
    try {
      partner = M.compute({
        year: +m[1], month: +m[2], day: +m[3], hour: 12, minute: 0,
        timeUnknown: true, gender: state.gender === '여' ? '남' : '여'
      }, { jaMode: 'jasi', longitudeMin: 0, applyDst: true });
    } catch (e) { partner = null; }
    if (!partner) { host.innerHTML = '<p class="hint">상대 사주를 계산하지 못했습니다. 날짜를 확인해 주세요.</p>'; return; }
    var res = null;
    try { res = C.compatReading(state.saju, partner, state.compatRel, myMbti(), their); } catch (e) { res = null; }
    if (!res) { host.innerHTML = '<p class="hint">궁합을 계산하지 못했습니다.</p>'; return; }
    host.innerHTML =
      '<div class="compat-top">' + donutRing(res.score, '궁합', res.score >= 70 ? 'pink' : '') +
      '<div class="compat-main"><span class="compat-rel">' + res.relation.icon + ' ' + esc(res.relation.label) + ' · ' + esc(res.relation.lens) + '</span>' +
      '<b class="compat-score">' + res.score + '점</b>' +
      '<p class="compat-grade">' + esc(res.grade) + '</p>' +
      '<p class="compat-partner">상대 ' + esc(res.partner.dayMaster) + ' 일간 · ' + esc(res.partner.pillars.join(' · ')) + ' · 용신 ' + esc(res.partner.yongsin) + '</p>' +
      '</div></div>' +
      '<p class="compat-line">' + esc(res.sajuLine) + '</p>' +
      '<p class="compat-line">' + esc(res.godLine) + '</p>' +
      (res.mbtiLine ? '<p class="compat-line">' + esc(res.mbtiLine) + '</p>' : '') +
      '<div class="compat-cols">' +
      '<div class="cc-col"><h4>이 관계에서 할 것</h4><ul>' + res.advice.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="cc-col care"><h4>조심할 것</h4><ul>' + res.watch.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>' +
      '</div>';
  }

  /* ---------------- 타로 픽커 ---------------- */
  function renderTarotPicker() {
    var host = $('tarotPicker');
    if (host && C.tarotMajor) {
      host.innerHTML = C.tarotMajor.map(function (c) {
        var on = state.tarotNo === c.no;
        return '<button type="button" class="tarot-pick' + (on ? ' on' : '') + '" data-tarot="' + c.no + '" role="option" aria-selected="' + on + '">' +
          '<span class="tp-no">' + c.no + '</span>' +
          '<span class="tp-name">' + esc(c.ko) + '</span>' +
          '<span class="tp-kw">' + esc(c.kw) + '</span></button>';
      }).join('');
    }
    var pick = $('tarotPicked');
    if (pick) {
      if (state.tarotNo !== null && state.tarotNo !== undefined && state.tarotNo !== '') {
        var card = C.tarotCard(state.tarotNo);
        pick.textContent = '뽑은 카드 · ' + card.label + ' (' + card.kw + ')';
        pick.classList.add('on');
      } else {
        pick.textContent = '아직 뽑지 않았어요';
        pick.classList.remove('on');
      }
    }
  }

  function setBlood(v) {
    state.blood = (!v || state.blood === v) ? '' : v;
    var btns = document.querySelectorAll('#bloodSeg button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute('data-blood') === state.blood);
    }
  }

  function drawTarot() {
    var card = C.tarotDraw(state.saju);
    state.tarotNo = card.no;
    renderTarotPicker();
    toast('오늘의 운명 카드 · ' + card.label + ' (' + card.kw + ')');
    recomputeIfReady();
  }

  /* ---------------- 구미호 신당 오프닝 ---------------- */
  var SHRINE_KEY = 'gumiya_shrine_v1';

  function shrineGo(target) {
    closeShrine();
    if (target === 'today') {
      openTheme('today');
      playBgm();
      return;
    }
    showView('home');
    playBgm();
    revealCalc(true);
  }

  /* ---- 인서트 영상(v3 스토리 영상) ----
     영상 자체에 BGM·구미호 대사가 들어 있어, 인서트가 보이는 동안 shrine-bgm.mp3는 울리지 않는다.

     첫 진입은 '🚪 신당 입장하기' 게이트(1단계)를 먼저 보여 준다. 그 버튼을 누르기 전에는 영상도 BGM도
     재생하지 않고, 누르는 순간 — 그 클릭 콜백 안에서 동기적으로 — muted=false · currentTime=0 · play()를
     호출해 0초(문 열림)부터 소리 100%로 재생한다. (iOS Safari·모바일 Chrome은 사용자 제스처 안에서
     시작한 재생만 소리를 허용한다. 그래서 '무음으로 틀고 나중에 켜기'가 아니라 처음부터 소리를 켠다.)
     인서트를 닫으면 영상을 멈추고 그때부터 BGM이 이어진다. */
  var shrineVideoLoaded = false;      // 영상 src를 붙여 로드를 시작했는지 (딥링크 진입엔 끝까지 붙이지 않는다)
  var shrineVideoWasPlaying = false;  // 백그라운드로 갈 때 영상이 재생 중이었는지(복귀 시 재개용)

  function shrineOpenNow() {
    var ov = $('shrineIntro');
    return !!ov && !ov.hidden;
  }

  /** 입장 게이트(1단계)가 떠 있는 동안인지 — 이때는 영상도 BGM도 재생하지 않는다. */
  function shrineGateNow() {
    var g = $('shrineGate');
    return !!g && !g.hidden && shrineOpenNow();
  }

  function shrineGateEl() { return $('shrineGate'); }

  function shrineVideoEl() { return $('shrineVideo'); }

  /** 인서트를 실제로 열 때만 영상을 받는다 — data-src를 src로 옮긴다. */
  function loadShrineVideo() {
    var v = shrineVideoEl();
    if (!v) return null;
    if (!shrineVideoLoaded) {
      var src = v.getAttribute('data-src');
      if (!src) return v;
      v.setAttribute('src', src);
      try { if (v.preload !== 'auto') v.preload = 'auto'; } catch (e) {}
      shrineVideoLoaded = true;
    }
    return v;
  }

  /** 게이트의 안내 문구는 사용자의 사운드 설정을 그대로 보여 준다. */
  function syncShrineGateChip() {
    var chip = $('shrineGateChip');
    if (chip) chip.textContent = bgmOn ? '🔊 소리가 함께 재생돼요' : '🔇 소리 없이 재생돼요';
  }

  /** 첫 진입: 문 앞에서 멈춰 있는 입장 게이트. 영상은 미리 받아 두기만 하고 재생하지 않는다. */
  function showShrineGate() {
    var ov = $('shrineIntro'), g = shrineGateEl(), v = shrineVideoEl();
    if (!ov) return;
    if (g) g.hidden = false;
    ov.classList.add('is-gate');
    // 게이트 단계에서는 아무 소리도 내지 않는다 — 첫 터치에 자동으로 재생을 붙이는 와이어도 잠시 뺀다.
    dropBgmFirstGesture();
    if (v) {
      try { if (!v.paused) v.pause(); } catch (e) {}
      try { v.muted = true; } catch (e) {}
      try { v.currentTime = 0; } catch (e) {}
    }
    // 클릭 즉시 끊김 없이 시작되도록 영상만 미리 받아 둔다(재생은 금지).
    loadShrineVideo();
    syncShrineGateChip();
    syncSoundUi();
  }

  /** '🚪 신당 입장하기' 클릭 — 클릭 콜백 안에서 동기적으로 소리 켠 재생을 시작한다(iOS Safari 필수).
      사운드 설정이 OFF인 사용자는 무음으로 재생하고, 버튼 표시도 OFF 그대로 둔다. */
  function enterShrine() {
    var ov = $('shrineIntro'), g = shrineGateEl();
    var v = loadShrineVideo();
    if (v) {
      try { v.muted = !bgmOn; } catch (e) {}
      try { v.currentTime = 0; } catch (e) {}
      var started = null;
      try { started = v.play(); } catch (e) { started = null; }
      if (started && typeof started.then === 'function') {
        started.then(function () {
          syncSoundUi();
        }, function () {
          // 소리 있는 재생이 막히면(정책·기기) 무음으로라도 영상은 틀어 준다 — 사운드 버튼은 ON 유지.
          try { v.muted = true; } catch (e) {}
          try {
            var p2 = v.play();
            if (p2 && typeof p2.catch === 'function') p2.catch(function () {});
          } catch (e) {}
        });
      }
    }
    if (g) g.hidden = true;
    if (ov) ov.classList.remove('is-gate');
    try { document.body.style.overflow = 'hidden'; } catch (e) {}
    try { localStorage.setItem(SHRINE_KEY, String(Date.now())); } catch (e) {}
    syncSoundUi();
  }

  /** '조용히 바로 사주 보기' — 영상·BGM 없이 곧바로 입력 폼으로 간다. */
  function shrineQuietEnter(e) {
    if (e) { try { e.preventDefault(); e.stopPropagation(); } catch (err) {} }
    closeShrine();
    // 조용히 보겠다는 선택이므로 사운드도 OFF로 두고 버튼도 그렇게 보여 준다(한 번 누르면 다시 켜진다).
    setBgm(false);
    showView('home');
    revealCalc(true);
  }

  /** restart=true면 처음부터, gesture=true면 소리를 켠다(제스처 안에서는 바로 켤 수 있다). */
  function startShrineVideo(restart, gesture) {
    if (shrineGateNow()) return;   // 입장 전에는 아무것도 재생하지 않는다
    var v = loadShrineVideo();
    if (!v) return;
    if (document.hidden) return;
    var wasPlaying = false;
    try { wasPlaying = !v.paused; } catch (e) { wasPlaying = false; }
    // 첫 재생은 반드시 무음 — 소리는 재생이 시작된 뒤(제스처가 있으면)에 켠다.
    if (restart || !wasPlaying) { try { v.muted = true; } catch (e) {} }
    if (restart) { try { v.currentTime = 0; } catch (e) {} }
    try {
      var p = v.play();
      if (p && typeof p.then === 'function') {
        p.then(function () {
          if (gesture) unmuteShrineVideo();
        }, function () { /* 자동재생 차단 → 무음 상태 그대로 둔다(첫 터치에서 다시 시도) */ });
      } else if (gesture) {
        unmuteShrineVideo();
      }
    } catch (e) {}
  }

  function resumeShrineVideo() {
    var v = shrineVideoEl();
    if (!v || document.hidden) return;
    try {
      var p = v.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) {}
  }

  function unmuteShrineVideo() {
    var v = shrineVideoEl();
    if (!v || !bgmOn) return;
    try { v.muted = false; } catch (e) {}
  }

  function muteShrineVideo() {
    var v = shrineVideoEl();
    if (!v) return;
    try { v.muted = true; } catch (e) {}
  }

  function stopShrineVideo() {
    var v = shrineVideoEl();
    if (!v) return;
    try { v.pause(); } catch (e) {}
  }

  function openShrine(fromUser) {
    var ov = $('shrineIntro');
    if (!ov) return;
    ov.hidden = false;
    syncSoundUi();
    // BGM과 영상 소리가 겹치지 않게: 인서트 동안은 BGM을 멈추고 영상 소리만 쓴다.
    pauseBgm();
    if (fromUser) {
      // '처음으로'·히어로 버튼으로 다시 열 때는 이미 사용자 제스처가 있으므로 게이트 없이 0초부터 소리와 함께 재생한다.
      enterShrine();
    } else {
      // 첫 진입 — '🚪 신당 입장하기' 게이트(1단계)를 먼저 보여 준다(입장 전 무재생).
      showShrineGate();
    }
    try { document.body.style.overflow = 'hidden'; } catch (e) {}
    try { localStorage.setItem(SHRINE_KEY, String(Date.now())); } catch (e) {}
  }

  function closeShrine() {
    var ov = $('shrineIntro'), g = shrineGateEl();
    if (!ov) return;
    if (g) g.hidden = true;
    ov.classList.remove('is-gate');
    ov.hidden = true;
    stopShrineVideo();  // 영상을 멈춘 뒤 인서트를 닫는다 — 이어지는 BGM은 호출하는 쪽에서 시작한다.
    try { document.body.style.overflow = ''; } catch (e) {}
    try { localStorage.setItem(SHRINE_KEY, String(Date.now())); } catch (e) {}
    if (bgmOn) wireBgmFirstGesture();
  }

  function shrineEnter() {
    // 인서트의 '내 사주 보기' → 영상을 멈추고 그 소리 자리를 shrine-bgm.mp3가 이어받는다.
    closeShrine();
    playBgm();
    showView('home');
    revealCalc(true);
  }

  /** 입력 폼(#saju)을 부드럽게 드러낸다. 스크롤은 scroll=false 로 끌 수 있다. */
  function revealCalc(scroll) {
    var sec = $('saju');
    if (!sec) return null;
    if (sec.hidden) {
      sec.hidden = false;
      sec.classList.remove('calc-in');
      void sec.offsetWidth; // 리플로우 → 애니메이션 재시작
      sec.classList.add('calc-in');
      setTimeout(function () { sec.classList.remove('calc-in'); }, 900);
    }
    if (scroll !== false) {
      setTimeout(function () {
        try { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { try { sec.scrollIntoView(); } catch (e2) {} }
      }, 60);
    }
    return sec;
  }

  /** 딥링크(?d=·?id=)·결과 화면·지정 화면(#saju 등)으로 바로 들어온 경우에는 인서트를 띄우지 않는다.
      utm_* 같은 추적 파라미터만 붙은 주소는 딥링크가 아니므로 인서트를 그대로 띄운다. */
  function skipShrineInsert() {
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('d') || q.get('id') || q.get('restore') || themeFromQuery()) return true;
    } catch (e) {}
    var h = (location.hash || '').replace('#', '');
    if (h && h !== 'home') return true;
    if (state.reading) return true;
    return false;
  }

  /* ---------------- 결과 렌더 ---------------- */
  function pillarCell(p) {
    if (!p) {
      return '<div class="pillar"><div class="p-top">시</div>' +
        '<span class="elem-box metal">?</span><div class="p-sub" style="font-size:10.5px;color:var(--muted);">모름</div></div>';
    }
    return '<div class="pillar">' +
      '<div class="p-top">' + p.label + '주</div>' +
      '<span class="elem-box ' + p.stemElemClass + '">' + p.stemKo + '</span>' +
      '<span class="elem-box ' + p.branchElemClass + '">' + p.branchKo + '</span>' +
      '<div class="p-sub" style="font-size:10.5px;color:var(--muted);margin-top:4px;">' + p.ko + ' · ' + p.animal + '</div>' +
      '</div>';
  }

  function elemBars(el) {
    return '<div class="elem-bars">' + el.byElem.map(function (e) {
      return '<div class="elem-bar" data-elem="' + e.ko + '" data-percent="' + e.percent + '"><span class="eb-name">' + e.ko + '</span>' +
        '<span class="eb-track"><span class="eb-fill ' + e.cls + '" style="width:' + Math.max(0, e.percent) + '%"></span></span>' +
        '<span class="eb-val">' + e.count + '개 · ' + e.percent + '%</span></div>';
    }).join('') + '</div>';
  }

  /** 오행 밸런스 게이지 (포스텔러·사주픽 스타일) */
  function balanceBlock(s) {
    var bal = C.ohaengBalance(s.elements);
    var segs = s.elements.byElem.map(function (e) {
      return '<span class="balance-seg ' + e.cls + '" style="width:' + Math.max(e.percent, 0) + '%" ' +
        'title="' + esc(e.ko + ' ' + e.percent + '%') + '"></span>';
    }).join('');
    var notes = [];
    notes.push('가장 강한 ' + bal.strongest);
    notes.push(bal.missing.length ? '없는 오행 ' + bal.missing.join('·') : '가장 얇은 ' + bal.weakest);
    return '<div class="balance-card" id="ohaengBalance" data-score="' + bal.score + '">' +
      '<div class="balance-head">' +
      '<h3 class="balance-title">오행 밸런스</h3>' +
      '<span class="balance-score"><b>' + bal.score + '</b> 균형 · ' + esc(bal.label) + '</span>' +
      '</div>' +
      '<div class="balance-stack" role="img" aria-label="오행 비율 ' + esc(s.elements.byElem.map(function (e) { return e.ko + ' ' + e.percent + '%'; }).join(', ')) + '">' + segs + '</div>' +
      elemBars(s.elements) +
      '<p class="balance-note">' + esc(notes.join(' · ')) + '</p>' +
      '<p class="hint">표면 여덟 글자의 비율입니다. 100에 가까울수록 다섯 기운이 고르게 잡혀 있습니다.</p>' +
      '</div>';
  }

  function daeunTrack(saju) {
    var nowAge = new Date().getFullYear() - saju.input.year;
    var idxNow = -1;
    saju.daeun.list.forEach(function (d, i) { if (nowAge >= d.startAge) idxNow = i; });
    return '<div class="daeun-track">' + saju.daeun.list.map(function (d, i) {
      return '<div class="daeun-item' + (i === idxNow ? ' now' : '') + '">' +
        '<div class="d-age">' + d.startAge + '세</div>' +
        '<div class="d-gz">' + d.ganZhi + '</div>' +
        '<div class="d-god">' + (C.tenGodText[d.stemTenGod] ? C.tenGodText[d.stemTenGod].name : '') + '</div>' +
        '</div>';
    }).join('') + '</div>';
  }

  /* ---------------- 정밀 원국 분석표 ---------------- */
  function preciseTable(s) {
    var labels = [['year', '년'], ['month', '월'], ['day', '일'], ['hour', '시']];
    var rows = labels.map(function (l) {
      var k = l[0], p = s.pillars[k];
      if (!p) {
        return '<tr><td><strong>' + l[1] + '</strong></td><td colspan="6" class="muted">시간 모름 — 시주 제외</td></tr>';
      }
      var st = s.stages && s.stages[k] ? s.stages[k] : null;
      var hidden = p.hidden.map(function (h) { return h.ko; }).join(' ');
      return '<tr>' +
        '<td><strong>' + l[1] + '</strong></td>' +
        '<td><span class="eb-chip ' + p.stemElemClass + '">' + p.stemKo + '</span></td>' +
        '<td><span class="eb-chip ' + p.branchElemClass + '">' + p.branchKo + '</span></td>' +
        '<td>' + (k === 'day' ? '일간' : (C.tenGodText[p.stemTenGod] ? C.tenGodText[p.stemTenGod].name : '')) + '</td>' +
        '<td>' + (C.tenGodText[p.branchTenGod] ? C.tenGodText[p.branchTenGod].name : '') + '</td>' +
        '<td style="color:var(--muted);">' + esc(hidden) + '</td>' +
        '<td>' + (st ? '<strong>' + esc(st.ko) + '</strong>' : '-') + '</td>' +
        '</tr>';
    }).join('');

    var rel = s.relations || {};
    var pairText = function (x) { return (x.pairs || []).map(function (p) { return p.join('·'); }).join(', '); };
    var badges = [];
    (s.shinsal || []).forEach(function (x) {
      badges.push('<span class="badge ' + (x.kind === '귀인' ? 'gwi' : 'sal') + '">' + esc(x.ko) + ' ' + esc(x.where.join('·')) + '</span>');
    });
    (rel.stemHap || []).forEach(function (x) { badges.push('<span class="badge rel">천간합 ' + esc(x.name) + '(' + esc(x.elem) + ') ' + esc(pairText(x)) + '</span>'); });
    (rel.stemChung || []).forEach(function (x) { badges.push('<span class="badge rel">천간충 ' + esc(x.name) + ' ' + esc(pairText(x)) + '</span>'); });
    (rel.branchHap || []).forEach(function (x) { badges.push('<span class="badge rel">육합 ' + esc(x.name) + '(' + esc(x.elem) + ') ' + esc(pairText(x)) + '</span>'); });
    (rel.branchSamhap || []).forEach(function (x) { badges.push('<span class="badge rel">삼합 ' + esc(x.name) + ' ' + esc(x.elem) + ' ' + esc((x.positions || []).join('·')) + '</span>'); });
    (rel.branchBanhap || []).forEach(function (x) { badges.push('<span class="badge rel">반합 ' + esc(x.name) + ' ' + esc((x.positions || []).join('·')) + '</span>'); });
    (rel.branchChung || []).forEach(function (x) { badges.push('<span class="badge rel">지지충 ' + esc(x.name) + ' ' + esc(pairText(x)) + '</span>'); });
    if (!badges.length) badges.push('<span class="badge">합·충·신살 없음</span>');

    return '<div class="panel" style="padding:14px;">' +
      '<div class="table-scroll"><table class="data"><thead><tr>' +
      '<th>구분</th><th>천간</th><th>지지</th><th>천간 십성</th><th>지지 십성</th><th>지장간</th><th>12운성</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="badge-row">' + badges.join('') + '</div>' +
      '<p class="hint">12운성은 일간 기준입니다. 신살은 일간(천을·양인·백호·괴강)과 년지·일지의 삼합(도화·역마·화개)으로 판별했고, 합·충은 네 기둥 사이의 관계입니다. 음간의 양인은 학파에 따라 인·사·신·해 대신 진·미·술·축을 쓰기도 합니다.</p>' +
      '</div>';
  }

  /* ---------------- 오늘의 궁합 · 공유 카드 ---------------- */
  function todayCard(s, f) {
    if (!f || f.score == null) return '';
    var notes = (f.notes || []).length
      ? '<ul class="today-notes">' + f.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>'
      : '';
    return '<div class="today-card" id="todayCard" data-score="' + f.score + '">' +
      '<div class="today-score" role="img" aria-label="나와 오늘의 궁합 ' + f.score + '점">' +
      '<b>' + f.score + '</b><span>점</span><em>' + esc(f.grade) + '</em>' +
      '</div>' +
      '<div class="today-main">' +
      '<p class="today-kicker">나와 오늘의 궁합 · ' + esc(f.date.m + '월 ' + f.date.d + '일 ' + f.ganZhi + '일 · ' + f.animal) + '</p>' +
      '<p class="today-headline">' + esc(f.headline) + '</p>' +
      '<div class="luck-row">' +
      '<span class="luck-chip"><span class="luck-dot e-' + (ELEM_CLASS[f.elem] || 'earth') + '"></span>행운 색 <b>' + esc(f.color) + '</b></span>' +
      '<span class="luck-chip">숫자 <b>' + esc(f.number) + '</b></span>' +
      '<span class="luck-chip">방향 <b>' + esc(f.dir) + '</b></span>' +
      '</div>' +
      '<p class="today-action"><b>오늘 한 줄</b> ' + esc(f.action) + '</p>' +
      '<p class="today-advice">' + esc(f.advice) + '</p>' +
      notes +
      '</div></div>';
  }

  function shareFacts(s, f) {
    var year = new Date().getFullYear(), age = year - s.input.year;
    var dn = null;
    (s.daeun.list || []).forEach(function (d) { if (age >= d.startAge) dn = d; });
    return [
      ['일간', s.dayMaster.read],
      ['기운', s.strength.label + ' ' + s.strength.percent + '%'],
      ['용신', s.yongsin.yongsin + ' · 희신 ' + s.yongsin.heesin],
      ['지금 대운', dn ? dn.ganZhi + '(' + dn.startAge + '세~)' : '첫 대운 전']
    ];
  }

  /* ---------------- 공유 문구 (개인정보 미포함) ---------------- */
  /** 공유·복사 문구에는 이름·생년월일·태어난 시각·출생지·성별을 절대 담지 않는다.
      명식의 키워드(일주·일간·오행·올해 운)와 사이트 주소만 쓴다. (개인정보보호법 대응) */
  function shareSummaryText(s, withUrl) {
    s = s || state.saju;
    var lines = ['[구미야 사주]'];
    if (!s) {
      lines.push(SHARE_SITE_LINE);
      if (withUrl !== false) lines.push(SHARE_URL);
      return lines.join('\n');
    }
    var head = [];
    var ilju = null;
    try { ilju = (C.ilju && s.ganzhi) ? C.ilju[s.ganzhi.day] : null; } catch (e) { ilju = null; }
    if (ilju && ilju.k && s.ganzhi.day) head.push("'" + ilju.k + "' " + s.ganzhi.day + ' 일주');
    if (s.dayMaster && s.dayMaster.read) head.push(s.dayMaster.read + ' 일간');
    if (head.length) lines.push(head.join(' · '));
    var chart = [];
    if (s.elements && s.elements.dominant) chart.push('가장 강한 기운 ' + s.elements.dominant);
    if (s.yongsin && s.yongsin.yongsin) chart.push('용신 ' + s.yongsin.yongsin);
    if (s.strength && s.strength.label) chart.push(s.strength.label + ' ' + s.strength.percent + '%');
    if (chart.length) lines.push(chart.join(' · '));
    var yearLine = annualShareLine(s);
    if (yearLine) lines.push(yearLine);
    if (withUrl !== false) lines.push('👉 내 사주도 무료로 보기 ' + SHARE_URL);
    return lines.join('\n');
  }

  /** 화면에 나온 연도 운세 한 줄 — 계산 결과의 글자만 쓰고 생년월일은 읽지 않는다 */
  function annualShareLine(s) {
    var a = state.annual;
    if (a && a.year && a.half) {
      return a.year + ' ' + a.ganZhi + '년 · 상반기 ' + a.half.first.god + ' / 하반기 ' + a.half.second.god + ' 기운';
    }
    try {
      var y = new Date().getFullYear();
      var seun = M.seunOf(y, s.dayMaster.stemIdx);
      if (seun && seun.ganZhi) return y + ' ' + seun.ganZhi + '년 · ' + (godNameOf(seun.stemTenGod) || '새 기운');
    } catch (e) {}
    return '';
  }

  function shareText(s) {
    return shareSummaryText(s, true);
  }

  /** 구형 브라우저용 복사 폴백 — 화면 밖 textarea 를 골라 execCommand('copy') */
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = String(text);
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { ta.setSelectionRange(0, ta.value.length); } catch (e) {}
      var ok = false;
      try { ok = !!(document.execCommand && document.execCommand('copy')); } catch (e2) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function trackShare(method) {
    return trackEvent('share_action', { method: method, theme_id: (state.theme || {}).id || '' });
  }

  /** 클립보드 복사 + 토스트 안내 (실패하면 폴백 복사 → 그래도 안 되면 안내) */
  function copyToClipboard(text, okMsg, failMsg, method) {
    var done = function () { toast(okMsg); if (method) trackShare(method); };
    var fail = function () { if (legacyCopy(text)) { done(); return; } toast(failMsg); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { navigator.clipboard.writeText(text).then(done, fail); return; } catch (e) {}
    }
    fail();
  }

  /** navigator.share 우선, 없거나 실패하면 클립보드 복사 + 안내 토스트 */
  function shareSheetOrCopy(payload, method, fallbackText) {
    var useCopy = function (msg) {
      copyToClipboard(fallbackText, msg || '공유 시트가 없는 환경이라 문장을 복사했어요. 원하는 곳에 붙여넣어 주세요.',
        '복사하지 못했어요. 화면의 문장을 길게 눌러 복사해 주세요.', method);
    };
    if (navigator.share && typeof navigator.share === 'function') {
      try {
        return Promise.resolve(navigator.share({ title: payload.title, text: payload.text, url: payload.url }))
          .then(function () {
            toast(payload.doneMsg || '공유 창을 열었어요.');
            trackShare(method);
            return true;
          }, function (err) {
            if (err && err.name === 'AbortError') return false; // 사용자가 공유를 취소함
            useCopy('공유 창을 열지 못해 요약 문장을 복사했어요.');
            return false;
          });
      } catch (e) { /* 지원하지 않는 브라우저 — 아래 복사로 */ }
    }
    useCopy();
    return Promise.resolve(false);
  }

  function copyShareSummary() {
    if (!state.saju) return;
    copyToClipboard(shareSummaryText(state.saju, true),
      '사주 요약을 복사했어요. 붙여넣기만 하면 돼요.',
      '복사하지 못했어요. 화면의 문장을 길게 눌러 복사해 주세요.', 'copy');
  }

  function shareMyResult() {
    if (!state.saju) return;
    var text = shareSummaryText(state.saju, false);
    shareSheetOrCopy({ title: '구미야 사주 요약', text: text, url: SHARE_URL, doneMsg: '공유 창을 열었어요.' },
      'result', text + '\n' + SHARE_URL);
  }

  function shareSite() {
    shareSheetOrCopy({ title: '구미야 · 구미호 사주 만세력', text: SHARE_SITE_LINE, url: SHARE_URL, doneMsg: '공유 창을 열었어요.' },
      'site', SHARE_SITE_LINE + '\n' + SHARE_URL);
  }

  /* ---------------- 결과 하단 4종 공유 박스 ---------------- */
  function shareBoxBtn(id, ico, label, sub) {
    return '<button type="button" class="sb-btn" id="' + id + '">' +
      '<span class="sb-b-ico" aria-hidden="true">' + ico + '</span>' +
      '<span class="sb-b-label">' + esc(label) + '</span>' +
      '<span class="sb-b-sub">' + esc(sub) + '</span></button>';
  }

  function shareBoxHtml() {
    var I = {
      copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.4"/><path d="M5.6 15V6.6A2.6 2.6 0 0 1 8.2 4H15"/></svg>',
      save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v10"/><path d="M8 10.6 12 14.6l4-4"/><path d="M5 18.5h14"/></svg>',
      result: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="17.4" cy="6.2" r="2.5"/><circle cx="6.6" cy="12" r="2.5"/><circle cx="17.4" cy="17.8" r="2.5"/><path d="M8.9 10.8 15.1 7.4"/><path d="M8.9 13.2 15.1 16.6"/></svg>',
      site: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 13.4a4 4 0 0 0 5.7 0l2.3-2.3a4 4 0 1 0-5.7-5.7l-1.3 1.3"/><path d="M13.4 10.6a4 4 0 0 0-5.7 0l-2.3 2.3a4 4 0 1 0 5.7 5.7l1.3-1.3"/></svg>',
      again: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 5.5v5h-5"/><path d="M18.4 10.5a7 7 0 1 0 .3 5"/></svg>',
      home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 11.2 12 4.5l7.5 6.7"/><path d="M6.5 10v9.5h11V10"/></svg>'
    };
    return '<section class="share-box" id="shareBox" aria-labelledby="sbTitle">' +
      '<div class="sb-head">' +
      '<span class="sb-fox" aria-hidden="true">🦊</span>' +
      '<div class="sb-head-txt">' +
      '<h2 class="sb-title" id="sbTitle">친구에게도 구미야 사주 알려주기!</h2>' +
      '<p class="sb-sub">복사·저장·공유로 내 사주를 보여 주세요. 생년월일 같은 개인정보는 담기지 않습니다.</p>' +
      '</div></div>' +
      '<div class="sb-grid">' +
      shareBoxBtn('sbCopyBtn', I.copy, '복사', '요약 문장') +
      shareBoxBtn('sbSaveBtn', I.save, '저장', '결과 카드 PNG') +
      shareBoxBtn('sbResultBtn', I.result, '결과 공유', '내 사주 요약') +
      shareBoxBtn('sbSiteBtn', I.site, '사이트 공유', '구미야 소개') +
      '</div>' +
      '<div class="sb-foot">' +
      '<button type="button" class="sb-link" id="sbAgainBtn"><span class="sb-l-ico" aria-hidden="true">' + I.again + '</span>다른 사주 보기</button>' +
      '<span class="sb-sep" aria-hidden="true"></span>' +
      '<button type="button" class="sb-link" id="sbHomeBtn"><span class="sb-l-ico" aria-hidden="true">' + I.home + '</span>처음으로</button>' +
      '</div></section>';
  }

  function shareCard(s, f) {
    var cells = ['year', 'month', 'day', 'hour'].map(function (k) {
      var p = s.pillars[k], label = { year: '년', month: '월', day: '일', hour: '시' }[k];
      if (!p) {
        return '<div class="sc-pillar muted"><span class="sc-col">?</span><span class="sc-col">?</span><em>' + label + '</em></div>';
      }
      return '<div class="sc-pillar">' +
        '<span class="sc-col e-' + p.stemElemClass + '">' + p.stemKo + '</span>' +
        '<span class="sc-col e-' + p.branchElemClass + '">' + p.branchKo + '</span>' +
        '<em>' + label + '</em></div>';
    }).join('');
    var facts = shareFacts(s, f).map(function (row) {
      return '<div class="sc-fact"><dt>' + esc(row[0]) + '</dt><dd>' + esc(row[1]) + '</dd></div>';
    }).join('');
    return '<section class="share-card" id="shareCard" aria-label="구미야 사주 요약 카드">' +
      '<div class="sc-head"><span class="sc-brand">구미야</span><span class="sc-tag">사주 요약 카드</span></div>' +
      '<p class="sc-who">' + esc(s.input.year + '. ' + pad2(s.input.month) + '. ' + pad2(s.input.day) +
        (s.input.timeUnknown ? ' · 시간 모름' : ' · ' + pad2(s.input.hour) + ':' + pad2(s.input.minute)) + ' · ' + s.input.gender) + '</p>' +
      '<div class="sc-pillars">' + cells + '</div>' +
      '<p class="sc-line">' + esc(state.reading.summary.oneLine) + '</p>' +
      '<dl class="sc-facts">' + facts + '</dl>' +
      '<div class="sc-today">' +
      '<span class="sc-today-label">오늘의 기운</span>' +
      '<b>' + (f && f.score != null ? f.score + '점' : '-') + '</b>' +
      (f && f.score != null ? '<span>' + esc(f.color) + ' · ' + esc(f.number) + ' · ' + esc(f.dir) + '</span>' : '') +
      '</div>' +
      '<p class="sc-foot">gumiya-web.pages.dev</p>' +
      '<div class="sc-actions">' +
      '<button type="button" class="sc-copy" id="copyCardBtn">요약 문장 복사</button>' +
      '<button type="button" class="sc-copy sc-save-img" id="saveImageBtn">결과 카드 이미지 저장</button>' +
      '</div>' +
      '</section>';
  }

  /* ---------------- 유료/무료 구분 ---------------- */
  function chapterArticle(ch) {
    var paras = ch.body.map(function (p) {
      var isVoice = p && typeof p === 'object' && p.voice;
      return '<p class="' + (isVoice ? 'voice' : '') + '">' + esc(isVoice ? p.voice : p) + '</p>';
    }).join('');
    var basis = (ch.grounds && ch.grounds.length)
      ? '<div class="basis-row">' + ch.grounds.slice(0, 3).map(function (g) {
        return '<span class="basis-chip">근거 · ' + esc(g) + '</span>';
      }).join('') + '</div>'
      : '';
    var ad = (ch.no === 2) ? '<div class="ad-slot" data-ad-slot="in-article">광고 영역 · Google AdSense</div>' : '';
    return ad + '<article class="chapter" data-chapter="' + ch.no + '"><div class="chapter-head">' +
      '<span class="chapter-no">' + ch.no + '장</span>' +
      '<h2 class="chapter-title">' + esc(ch.title) + '</h2></div>' + basis + paras + '</article>';
  }

  /** 잠긴 1장 — 도입부 티저만 보여 주고 나머지 본문은 HTML에 담지 않는다 */
  function teaserChapter(reading, theme) {
    var ch = reading.chapters[0];
    var parts = chapterTeaserParts(ch);
    var visible = parts.map(function (x) {
      return '<p class="teaser-lead' + (x.voice ? ' voice' : '') + '">' + esc(x.text) + '</p>';
    }).join('');
    var priceLabel = firstEligible() ? '첫 체험 990원' : shownPriceText(theme);
    return '<article class="chapter teaser-chapter" data-chapter="1" data-locked="true" id="teaserChapter" aria-label="' + esc('1장 ' + ch.title + ' · 맛보기') + '">' +
      '<div class="chapter-head">' +
      '<span class="chapter-no">1장</span>' +
      '<h2 class="chapter-title">' + esc(ch.title) + '</h2>' +
      '<span class="lock-chip">🔒 맛보기</span></div>' +
      '<div class="teaser-lead-wrap" id="teaserLead">' + visible + '</div>' +
      '<div class="teaser-blur" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></div>' +
      '<div class="teaser-lock" id="teaserLock">' +
      '<p class="teaser-lock-title">🔒 맛보기는 여기까지예요</p>' +
      '<p class="teaser-lock-note">1장 나머지 본문과 2~5장 전체 풀이, 1:1 자유 질문은 ' + esc(priceLabel) + '으로 이어집니다.</p>' +
      '<button type="button" class="teaser-cta" data-unlock="' + esc(theme.id) + '">전체 풀이 열기 · ' + esc(priceLabel) + '</button>' +
      '</div></article>';
  }

  /** 잠긴 장 — 본문은 HTML에 담지 않고 제목·근거만 보여 준다 */
  function lockedChapter(ch) {
    var basis = (ch.grounds && ch.grounds.length)
      ? '<div class="basis-row">' + ch.grounds.slice(0, 3).map(function (g) {
        return '<span class="basis-chip">근거 · ' + esc(g) + '</span>';
      }).join('') + '</div>'
      : '';
    return '<article class="chapter locked-chapter" data-chapter="' + ch.no + '" aria-label="' + esc(ch.no + '장 ' + ch.title + ' · 유료 풀이') + '">' +
      '<div class="chapter-head">' +
      '<span class="chapter-no">' + ch.no + '장</span>' +
      '<h2 class="chapter-title">' + esc(ch.title) + '</h2>' +
      '<span class="lock-chip">🔒 잠김</span></div>' +
      basis +
      '<div class="locked-body" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>' +
      '</article>';
  }

  function paywallCard(theme, reading) {
    var lc = launchConfig();
    // 무료 공개 모드에서는 결제·가격 대신 준비 중 안내 배지만 보여 준다 (실제로는 잠금이 풀려 이 카드가 나오지 않는다)
    if (lc.free) {
      return '<div class="paywall paywall-free" id="paywallCard">' +
        '<span class="pw-badge pw-badge-free">오픈 준비 중</span>' +
        '<h3 class="pw-title">' + esc(lc.noticeText) + '</h3>' +
        '<p class="pw-desc">' + esc(lc.noticeDetail) + '</p>' +
        '</div>';
    }
    var regular = priceText(theme);
    var first = firstEligible();
    var price = first ? '990원' : regular;
    var includes = (reading ? reading.chapters : []).map(function (c) {
      return c.no + '장 ' + c.title;
    }).concat(['1:1 자유 질문 · 내 사주로 계속 묻기']);
    return '<div class="paywall" id="paywallCard">' +
      '<span class="pw-badge">유료 풀이</span>' +
      '<h3 class="pw-title">1장 나머지와 2~5장 전체 풀이 + 1:1 자유 질문 열기</h3>' +
      '<p class="pw-desc">' + esc(theme.title) + ' · ' + esc(theme.sub) + '</p>' +
      '<ul class="pw-list">' + includes.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      (first
        ? '<p class="pw-price pw-first"><b>첫 체험 990원</b><em><s>정가 ' + esc(regular) + '</s> · 첫 결제 1회 한정, 다음 테마부터 정가</em></p>'
        : '<p class="pw-price"><b>' + esc(regular) + '</b><em>1회 결제 · 이 기기에 평생 보관</em></p>') +
      '<button type="button" class="pw-btn" id="unlockBtn" data-unlock="' + esc(theme.id) + '">' +
      (first ? '첫 체험으로 전체 열기 (990원)' : '전체 열기 (' + esc(regular) + ')') + '</button>' +
      '<div class="pw-pass-compare" id="payPassCompare">' +
      '<p class="pw-pass-title">더 많이 볼 거라면 패스가 이득</p>' +
      '<ul class="pw-pass-list">' +
      '<li><b>5테마 패스 ' + esc(wonText(14900)) + '</b><span>원하는 유료 테마 5개 선택 잠금 · 테마당 2,980원</span></li>' +
      '<li><b>전체 자유 패스 ' + esc(wonText(29900)) + '</b><span>유료 19개 전체 + AI 자유 질문 무제한</span></li>' +
      '</ul>' +
      '<button type="button" class="pw-pass-btn" id="passBtn" data-unlock="' + esc(theme.id) + '" data-pass-plan="pass_5">패스로 한번에 열기</button>' +
      '</div>' +
      '<p class="pw-note">디지털 콘텐츠 · 열람 후 환불 제한 · 미열람 7일 이내 취소</p>' +
      '<button type="button" class="pw-restore" data-restore-open>이미 결제하셨나요? 구매 복원하기</button>' +
      '</div>';
  }

  function openPaywall(plan) {
    var theme = (state.reading && state.reading.theme) || state.theme;
    if (!theme) return;
    if (isPreLaunchFree()) { toast(launchConfig().noticeText); return; }
    if (!Pay) { toast('결제 모듈을 불러오지 못했어요.'); return; }
    Pay.openCheckout({
      productId: theme.id,
      productName: theme.title,
      price: theme.price,
      initialPlan: plan || 'single',
      birthInfo: birthInfo(),
      onEdit: editBirthInfo,
      includes: (state.reading ? state.reading.chapters.map(function (c) { return c.no + '장 ' + c.title; }) : [])
        .concat(['1:1 자유 질문 · 내 사주로 계속 묻기']),
      onUnlocked: function (product, result) {
        var used = (result && result.plan) || 'single';
        toast(used === 'pass_all' ? '전체 자유 패스로 유료 19개 테마를 모두 열었어요. 구매 복원 코드가 발급됐어요.'
          : used === 'pass_5' ? '5테마 패스로 선택한 테마 5개를 열었어요. 구매 복원 코드가 발급됐어요.'
          : '전체 풀이를 열었어요. 구매 복원 코드가 발급됐어요.');
        closeStory();
        if (state.reading) renderResult();
        renderAllGrid();
        requestReadingAI();
      }
    });
  }

  /* ---------------- 캐릭터에게 한 가지 더 ---------------- */
  function qaBlock(locked) {
    var list = state.followups || [];
    if (!list.length) return '';
    var chips = list.map(function (x, i) {
      var isLocked = !!locked;
      return '<button type="button" class="qa-chip' + (isLocked ? ' is-locked' : '') + '" data-follow="' + i + '" aria-pressed="false"' +
        (isLocked ? ' aria-disabled="true"' : '') + '>' +
        (isLocked ? '<span class="qa-lock">🔒</span> ' : '') + 'Q. ' + esc(x.q) + '</button>';
    }).join('');
    var form = locked
      ? '<form class="qa-ask is-locked" id="qaForm" autocomplete="off">' +
      '<label class="sr-only" for="qaInput">직접 질문 입력</label>' +
      '<input type="text" id="qaInput" name="q" maxlength="120" disabled placeholder="전체 풀이를 열면 직접 질문할 수 있어요" />' +
      '<button type="button" class="qa-send" id="qaSend" disabled>잠김</button>' +
      '</form>' +
      '<button type="button" class="qa-unlock" data-unlock="' + esc((state.theme || {}).id) + '">1:1 자유 질문 열기 · ' + esc(shownPriceText(state.theme)) + '</button>'
      : '<form class="qa-ask" id="qaForm" autocomplete="off">' +
      '<label class="sr-only" for="qaInput">직접 질문 입력</label>' +
      '<input type="text" id="qaInput" name="q" maxlength="120" placeholder="직접 질문 입력하기 — 예: 이번 달에 이사해도 될까요?" />' +
      '<button type="submit" class="qa-send" id="qaSend">전송</button>' +
      '</form>';
    // 잠금 상태의 맛보기 답변 — 로컬 엔진 답변을 2~3문장(160자 이내)만 보여 준다
    var preview = '';
    if (locked) {
      var first = list[0];
      var full = String(first.a || '').trim();
      var short = clipTeaser(full, TEASER_MAX, 3);
      if (short) {
        preview = '<div class="qa-teaser" id="qaTeaser">' +
          '<span class="qa-teaser-q">Q. ' + esc(first.q) + '</span>' +
          '<p class="qa-teaser-a" id="qaTeaserA">' + esc(short) + (short.length < full.length ? '…' : '') + '</p>' +
          '<p class="qa-teaser-note">🔒 맛보기 답변은 여기까지 · 나머지 답변과 다른 질문은 전체 풀이를 열면 이어집니다.</p>' +
          '</div>';
      }
    }
    return '<div class="qa-box" id="qaBox">' +
      '<div class="qa-head">' +
      '<h2 class="sec-title" style="font-size:15px;margin:0;">캐릭터에게 한 가지 더 물어보기</h2>' +
      '<span class="qa-preview">1:1 Q&amp;A</span></div>' +
      '<p class="hint" style="margin:0;">' +
      (locked
        ? '유료 테마의 1:1 질문은 전체 풀이를 열면 캐릭터에게 이어서 물을 수 있어요.'
        : '위에서 계산한 내 여덟 글자·용신·대운으로 답합니다. 질문을 직접 적어도 됩니다.') +
      '</p>' +
      '<p class="ai-notice">🤖 <b>AI 안내</b> — 이 질문의 답변은 생성형 AI(Google Gemini)가 생성합니다. AI 기본법 제31조에 따른 사전 고지이며, 사실과 다를 수 있으니 참고용으로만 봐 주세요.</p>' +
      preview +
      '<div class="qa-chips">' + chips + '</div>' +
      form +
      (locked ? '' : '<p class="qa-privacy">질문을 보내면 계산된 여덟 글자와 질문만 AI 해설(Google Gemini)로 전송됩니다. 생년월일 원본은 전송하지 않습니다.</p>') +
      '<div class="qa-answer" id="qaAnswer" aria-live="polite"></div>' +
      '</div>';
  }
  function setQaAnswer(who, label, text, question, src) {
    var box = $('qaAnswer');
    if (!box) return;
    box.setAttribute('data-source', src || 'local');
    box.innerHTML = '<span class="qa-who">' +
      (src === 'ai' ? '<span class="ai-tag">AI</span> ' : '') +
      esc(who + ' · ' + label) + '</span>' +
      (question ? '<span class="qa-q">Q. ' + esc(question) + '</span>' : '') +
      paragraphs(text);
  }

  /** 잠금 상태의 AI 맛보기 — /api/interpret(teaser 모드)가 2~3문장으로 잘라 답한다. 실패하면 로컬 맛보기 유지 */
  function requestQATeaser() {
    var theme = state.reading ? state.reading.theme : state.theme;
    if (!isTeaserLocked(theme)) return;
    var item = (state.followups || [])[0];
    if (!item) return;
    var seq = ++state.aiSeq;
    askAI(item.q, 'teaser').then(function (text) {
      if (!text || seq !== state.aiSeq) return;
      var box = $('qaTeaser');
      var a = $('qaTeaserA');
      if (!box || !a) return;
      a.textContent = clipTeaser(text, TEASER_MAX, 3) + '…';
      box.setAttribute('data-source', 'ai');
    });
  }

  function showFollow(i, ask) {
    var list = state.followups || [];
    var item = list[i];
    if (!item) return;
    var theme = state.reading ? state.reading.theme : state.theme;
    if (isTeaserLocked(theme)) { openPaywall(); return; }
    setQaAnswer(item.who, item.label, item.a, '', 'local');
    var chips = document.querySelectorAll('[data-follow]');
    for (var k = 0; k < chips.length; k++) {
      chips[k].setAttribute('aria-pressed', String(+chips[k].getAttribute('data-follow') === i));
    }
    if (!ask) return;
    recordQA(item.q, item.a, 'preset');
    var seq = ++state.aiSeq;
    askAI(item.q, 'answer').then(function (text) {
      if (!text || seq !== state.aiSeq) return;
      setQaAnswer(item.who, item.label, text, item.q, 'ai');
      updateQA(item.q, text);
    });
  }

  function submitCustom() {
    var input = $('qaInput');
    if (!input || !state.saju || !state.theme) return;
    if (isTeaserLocked(state.theme)) { openPaywall(); return; }
    var q = (input.value || '').trim();
    if (q.length < 2) {
      toast('질문을 두 글자 이상 적어 주세요.');
      try { input.focus(); } catch (e) {}
      return;
    }
    var det = C.customAnswer(state.saju, state.theme, q);
    if (!det) return;
    setQaAnswer(det.who, det.label, det.a, det.q, 'local');
    input.value = '';
    recordQA(det.q, det.a, 'custom');
    var seq = ++state.aiSeq;
    askAI(det.q, 'answer').then(function (text) {
      if (!text || seq !== state.aiSeq) return;
      setQaAnswer(det.who, det.label, text, det.q, 'ai');
      updateQA(det.q, text);
    });
  }

  /* ---------------- 입력 정보 확인 배지 (생년월일 오입력 방지) ---------------- */
  function birthInfo() {
    var info = { name: '', dateText: '', calText: '', timeText: '', gender: state.gender || '여', city: '', oneLine: '' };
    try {
      var f = readForm();
      var inp = f.input;
      info.name = (($('userName') || {}).value || '').trim();
      info.calText = inp.calendar === 'lunar' ? (inp.lunarLeap ? '음력 윤달' : '음력') : '양력';
      info.dateText = inp.year + '.' + pad2(inp.month) + '.' + pad2(inp.day);
      if (inp.calendar === 'lunar' && state.saju && state.saju.input && state.saju.input.solar) {
        var so = state.saju.input.solar;
        info.dateText = '음력 ' + info.dateText + ' → 양력 ' + so.y + '.' + pad2(so.m) + '.' + pad2(so.d);
      }
      info.timeText = inp.timeUnknown ? '시간 모름' : pad2(inp.hour) + ':' + pad2(inp.minute);
      info.city = cityOf().name;
    } catch (e) {}
    var parts = [info.name || '이름 미입력'];
    if (info.dateText) parts.push(info.dateText + (info.dateText.indexOf('음력') === 0 ? '' : ' (' + info.calText + ')'));
    if (info.timeText) parts.push(info.timeText);
    if (info.gender) parts.push(info.gender);
    if (info.city) parts.push(info.city);
    info.oneLine = parts.join(' · ');
    return info;
  }

  function editBirthInfo() {
    if (Pay && Pay.close) { try { Pay.close(); } catch (e) {} }
    showView('home');
    revealCalc(true);
    var bd = $('birthDate');
    if (bd) setTimeout(function () { try { bd.focus({ preventScroll: true }); } catch (e) {} }, 120);
    toast('생년월일·시간을 고친 뒤 다시 계산하면 바로 반영돼요.');
  }

  function unlockRecordFor(theme) {
    if (!theme || !Pay || !Pay.unlocks) return null;
    var o = Pay.unlocks() || {};
    if (o[theme.id] && o[theme.id].themeId === theme.id) return o[theme.id];
    if (o.pass_all && o.pass_all.themeId === 'pass_all') return o.pass_all;
    return null;
  }

  function receiptPanelHtml(theme) {
    var un = unlockRecordFor(theme);
    if (!un || !un.restoreCode) return '';
    var order = un.orderNo || un.paymentId || '';
    return '<div class="receipt-panel" id="receiptPanel" aria-label="구매 복원 코드">' +
      '<div class="rc-head"><span class="rc-badge">구매 완료</span><b>구매 복원 코드</b></div>' +
      '<code class="rc-code" id="restoreCodeText">' + esc(un.restoreCode) + '</code>' +
      '<p class="rc-note">기기를 바꾸거나 캐시를 지워도 이 코드로 잠금 해제를 되살릴 수 있어요.' +
      (order ? ' 주문번호 <b>' + esc(order) + '</b>' : '') + '</p>' +
      '<button type="button" class="rc-copy" id="copyRestoreBtn">복원 코드 복사</button>' +
      '</div>';
  }

  function copyRestoreCode() {
    var theme = (state.reading && state.reading.theme) || state.theme;
    var un = unlockRecordFor(theme);
    if (!un || !un.restoreCode) { toast('복원 코드가 없어요.'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(un.restoreCode).then(function () { toast('구매 복원 코드를 복사했어요.'); },
        function () { toast('복사하지 못했어요. 코드를 길게 눌러 복사해 주세요.'); });
    } else {
      toast('코드를 길게 눌러 복사해 주세요.');
    }
  }

  /* ---------------- 결과 카드 이미지 (Canvas) ---------------- */
  var resultCardImg = null, resultCardImgTried = false;
  var CARD_ELEM_COLORS = { wood: '#6ee09f', fire: '#ff7a9c', earth: '#f3c867', metal: '#cbd5e1', water: '#7cc0ff' };

  function loadResultCardImage(cb) {
    if (resultCardImg) { if (cb) cb(resultCardImg); return; }
    if (resultCardImgTried || typeof window.Image !== 'function') { if (cb) cb(null); return; }
    resultCardImgTried = true;
    try {
      var img = new window.Image();
      img.onload = function () { resultCardImg = img; if (cb) cb(img); };
      img.onerror = function () { if (cb) cb(null); };
      img.src = 'assets/webp/hero-gumiho.webp';
    } catch (e) { if (cb) cb(null); }
  }

  function cardArtImage() {
    try {
      var existing = document.querySelector('.hero-art') || document.querySelector('.result-head img');
      if (existing && existing.complete && existing.naturalWidth) return existing;
    } catch (e) {}
    return resultCardImg;
  }

  function fillWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    var lines = [], cur = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      var test = cur + ch;
      var w = ctx.measureText ? ctx.measureText(test).width : test.length * 20;
      if (w > maxWidth && cur) { lines.push(cur); cur = ch; } else { cur = test; }
    }
    if (cur) lines.push(cur);
    if (maxLines && lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1] || '';
      lines[maxLines - 1] = (last.length > 1 ? last.slice(0, last.length - 1) : last) + '…';
    }
    for (var k = 0; k < lines.length; k++) ctx.fillText(lines[k], x, y + k * lineHeight);
    return lines.length;
  }

  function resultCardData() {
    var s = state.saju, r = state.reading;
    if (!s || !r) return null;
    var t = r.theme || {}, c = r.character || {};
    var f = null;
    try { f = C.todayFortune(s); } catch (e) { f = null; }
    var mbtiCode = '', mbtiName = '';
    try {
      var mb = C.mbtiReading(s, myMbti());
      if (mb && mb.mine) { mbtiCode = mb.mine.code || ''; mbtiName = mb.mine.name || ''; }
    } catch (e) {}
    return {
      name: (($('userName') || {}).value || '').trim(),
      themeTitle: t.title || '구미야 사주 풀이',
      character: c.name || '',
      birth: s.input.year + '.' + pad2(s.input.month) + '.' + pad2(s.input.day) + ' · ' + s.input.gender,
      pillars: ['year', 'month', 'day', 'hour'].map(function (k) {
        var p = s.pillars[k];
        return p ? { ko: p.stemKo + p.branchKo, stemKo: p.stemKo, branchKo: p.branchKo, stemElemClass: p.stemElemClass, branchElemClass: p.branchElemClass } : null;
      }),
      ilju: s.ganzhi.day + (s.dayMaster ? ' · ' + s.dayMaster.read : ''),
      elements: s.elements.byElem.map(function (e) { return e.ko + e.count; }).join(' '),
      mbti: mbtiCode ? mbtiCode + (mbtiName ? ' · ' + mbtiName : '') : '',
      oneLine: (r.summary && r.summary.oneLine) || '',
      today: f && f.score != null ? f.score + '점 · ' + f.grade : '',
      color: f ? f.color : ''
    };
  }

  function drawResultCard(canvas, data, img) {
    if (!canvas || !data) return false;
    var W = 1080, H = 1350;
    canvas.width = W;
    canvas.height = H;
    var ctx = null;
    try { ctx = canvas.getContext ? canvas.getContext('2d') : null; } catch (e) { ctx = null; }
    if (!ctx) return false;

    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#200e30');
    bg.addColorStop(0.55, '#120c1c');
    bg.addColorStop(1, '#07070b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (ctx.createRadialGradient) {
      var g1 = ctx.createRadialGradient(840, 220, 30, 840, 220, 560);
      g1.addColorStop(0, 'rgba(255,46,99,0.45)');
      g1.addColorStop(0.55, 'rgba(255,46,99,0.12)');
      g1.addColorStop(1, 'rgba(255,46,99,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);
      var g2 = ctx.createRadialGradient(100, 1220, 20, 100, 1220, 480);
      g2.addColorStop(0, 'rgba(229,184,105,0.16)');
      g2.addColorStop(1, 'rgba(229,184,105,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, W, H);
    }

    // 문양: 동심원
    if (ctx.beginPath && ctx.arc && ctx.stroke) {
      ctx.save();
      ctx.strokeStyle = 'rgba(229,184,105,0.22)';
      ctx.lineWidth = 3;
      for (var ri = 0; ri < 3; ri++) {
        ctx.beginPath();
        ctx.arc(840, 250, 250 + ri * 34, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 대표 일러스트 (원형 크롭)
    if (img && img.naturalWidth) {
      try {
        var iw = img.naturalWidth, ih = img.naturalHeight;
        var dh = 640, dw = dh * (iw / ih);
        ctx.save();
        if (ctx.beginPath && ctx.arc && ctx.clip) {
          ctx.beginPath();
          ctx.arc(830, 270, 235, 0, Math.PI * 2);
          ctx.clip();
        }
        if (ctx.drawImage) ctx.drawImage(img, 830 - dw / 2, 270 - dh / 2, dw, dh);
        ctx.restore();
      } catch (e) { try { ctx.restore(); } catch (e2) {} }
    }

    // 상단 브랜드
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ff2e63';
    ctx.font = '900 62px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
    ctx.fillText('구미야', 76, 128);
    ctx.fillStyle = '#e5b869';
    ctx.font = '700 28px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
    ctx.fillText('九尾夜 · 구미호 사주 리포트', 76, 174);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
    fillWrappedText(ctx, (data.name ? data.name + '님의 ' : '') + data.themeTitle, 76, 260, 560, 58, 2);
    ctx.fillStyle = '#b9b4c4';
    ctx.font = '600 28px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
    ctx.fillText(data.birth || '', 76, 390);
    if (data.character) {
      ctx.fillStyle = '#e5b869';
      ctx.font = '700 26px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
      ctx.fillText(data.character, 76, 438);
    }

    // 사주 기둥 4개
    var labels = ['년', '월', '일', '시'];
    var boxW = 222, boxH = 190, gap = 16, startX = 76, startY = 520;
    for (var i = 0; i < 4; i++) {
      var x = startX + i * (boxW + gap);
      ctx.fillStyle = 'rgba(255,255,255,0.055)';
      ctx.fillRect(x, startY, boxW, boxH);
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 2;
      if (ctx.strokeRect) ctx.strokeRect(x, startY, boxW, boxH);
      var p = data.pillars[i];
      ctx.textAlign = 'center';
      if (p) {
        ctx.fillStyle = CARD_ELEM_COLORS[p.stemElemClass] || '#ffffff';
        ctx.font = '900 72px "Noto Serif KR", "Noto Sans KR", serif';
        ctx.fillText(p.stemKo, x + boxW / 2, startY + 84);
        ctx.fillStyle = CARD_ELEM_COLORS[p.branchElemClass] || '#ffffff';
        ctx.fillText(p.branchKo, x + boxW / 2, startY + 158);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.font = '900 72px "Noto Serif KR", "Noto Sans KR", serif';
        ctx.fillText('?', x + boxW / 2, startY + 120);
      }
      ctx.fillStyle = '#8e8e98';
      ctx.font = '700 22px "Noto Sans KR", sans-serif';
      ctx.fillText(labels[i], x + boxW / 2, startY + boxH + 34);
    }
    ctx.textAlign = 'left';

    // 요약 사실 (일주 · 오행 · MBTI)
    var fy = 810;
    ctx.fillStyle = '#e5b869';
    ctx.font = '700 26px "Noto Sans KR", sans-serif';
    ctx.fillText('일주', 76, fy);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 38px "Noto Sans KR", sans-serif';
    ctx.fillText(data.ilju || '', 76, fy + 46);

    ctx.fillStyle = '#e5b869';
    ctx.font = '700 26px "Noto Sans KR", sans-serif';
    ctx.fillText('오행', 76, fy + 108);
    ctx.fillStyle = '#f5f5f7';
    ctx.font = '800 36px "Noto Sans KR", sans-serif';
    ctx.fillText(data.elements || '', 76, fy + 154);

    if (data.mbti) {
      ctx.fillStyle = 'rgba(255,46,99,0.18)';
      ctx.fillRect(740, fy - 42, 264, 72);
      ctx.strokeStyle = 'rgba(255,46,99,0.55)';
      ctx.lineWidth = 2;
      if (ctx.strokeRect) ctx.strokeRect(740, fy - 42, 264, 72);
      ctx.fillStyle = '#ffd4df';
      ctx.font = '800 30px "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MBTI ' + data.mbti, 872, fy + 4);
      ctx.textAlign = 'left';
    }

    // 한 줄 결론
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.fillRect(76, 1010, 928, 190);
    ctx.strokeStyle = 'rgba(229,184,105,0.32)';
    ctx.lineWidth = 2;
    if (ctx.strokeRect) ctx.strokeRect(76, 1010, 928, 190);
    ctx.fillStyle = '#ff2e63';
    ctx.fillRect(76, 1010, 8, 190);
    ctx.fillStyle = '#8e8e98';
    ctx.font = '700 24px "Noto Sans KR", sans-serif';
    ctx.fillText('한 줄 결론', 112, 1052);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 36px "Noto Sans KR", sans-serif';
    fillWrappedText(ctx, data.oneLine || '', 112, 1104, 860, 50, 3);

    // 푸터 (워터마크)
    ctx.fillStyle = '#e5b869';
    ctx.font = '900 34px "Noto Sans KR", sans-serif';
    ctx.fillText('gumiya-web.pages.dev', 76, 1290);
    ctx.fillStyle = '#8e8e98';
    ctx.font = '600 24px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('입춘·24절기 기준 만세력', 1004, 1290);
    ctx.textAlign = 'left';
    return true;
  }

  function exportCanvasPng(canvas, filename) {
    var anchor = document.createElement('a');
    anchor.download = filename || 'gumiya-result.png';
    function clickWith(url, revoke) {
      anchor.href = url;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      try { anchor.click(); } catch (e) {}
      try { document.body.removeChild(anchor); } catch (e) {}
      if (revoke && window.URL && window.URL.revokeObjectURL) {
        setTimeout(function () { try { window.URL.revokeObjectURL(url); } catch (e) {} }, 1000);
      }
    }
    if (typeof canvas.toBlob === 'function' && window.URL && typeof window.URL.createObjectURL === 'function') {
      canvas.toBlob(function (blob) {
        if (blob) clickWith(window.URL.createObjectURL(blob), true);
        else { try { var u = canvas.toDataURL('image/png'); if (u) clickWith(u, false); } catch (e) {} }
      }, 'image/png');
    } else if (typeof canvas.toDataURL === 'function') {
      var url = '';
      try { url = canvas.toDataURL('image/png'); } catch (e) {}
      if (url) clickWith(url, false);
    }
  }

  function saveResultImage() {
    if (!state.saju || !state.reading) return false;
    var data = resultCardData();
    if (!data) return false;
    var canvas = document.createElement('canvas');
    var img = cardArtImage();
    loadResultCardImage(null);
    var ok = false;
    try { ok = drawResultCard(canvas, data, img); } catch (e) { ok = false; }
    if (!ok) {
      toast('이 브라우저에서는 이미지 저장을 지원하지 않아요. 요약 문장 복사를 이용해 주세요.');
      return false;
    }
    exportCanvasPng(canvas, 'gumiya-result.png');
    toast('결과 카드를 이미지로 저장했어요. (gumiya-result.png)');
    trackEvent('share_action', { method: 'image', theme_id: (state.theme || {}).id || '' });
    return true;
  }

  function renderResult() {
    var host = $('resultRoot');
    if (!host || !state.reading) return;
    var r = state.reading, s = state.saju, t = r.theme, c = r.character;
    var f = C.todayFortune(s);
    var kw = r.summary.keywords.map(function (k) { return '<span class="kw">' + esc(k) + '</span>'; }).join('');

    var paid = isPaidTheme(t);
    var unlocked = isUnlocked(t);
    var locked = paid && !unlocked;
    if (locked) trackPaywallView(t);
    var chapters = locked ? teaserChapter(r, t) : r.chapters.map(chapterArticle).join('');
    var lockedChapters = locked
      ? '<div class="ad-slot" data-ad-slot="in-article">광고 영역 · Google AdSense</div>' +
        teaserBlock(t, true) + paywallCard(t, r) + r.chapters.slice(1).map(lockedChapter).join('')
      : '';
    var lockedPriceLabel = firstEligible() ? '첫 체험 990원' : shownPriceText(t);
    var statusBadge = paid
      ? (isPreLaunchFree()
        ? '<span class="price-badge prelaunch">' + esc(launchConfig().noticeText) + '</span>'
        : (locked
          ? '<span class="price-badge paid">맛보기 · 전체 풀이는 ' + esc(lockedPriceLabel) + '으로 열기</span>'
          : '<span class="price-badge open">전체 열람 · ' + esc(priceText(t)) + '</span>'))
      : '<span class="price-badge free">무료 풀이</span>';

    var bi = birthInfo();
    var receiptHtml = (paid && unlocked) ? receiptPanelHtml(t) : '';

    host.innerHTML =
      '<div class="birth-check" id="birthCheckBadge" aria-label="입력 정보 확인">' +
      '<span class="bc-icon" aria-hidden="true">✦</span>' +
      '<span class="bc-text" id="birthCheckText"><b>입력 확인</b> ' + esc(bi.oneLine) + '</span>' +
      '<button type="button" class="bc-edit" id="editBirthBtn">정보 수정</button>' +
      '</div>' +
      receiptHtml +
      '<div class="result-head">' +
      '<picture><source type="image/webp" srcset="assets/webp/' + t.img + '.webp" />' +
      '<img src="assets/' + t.img + '.png" alt="' + esc(c.name) + '" width="54" height="54" /></picture>' +
      '<div><h2 class="result-title">' + esc(t.title) + '</h2>' +
      '<p class="result-sub">' + esc(c.label + ' · ' + c.name) + ' · ' +
      esc(s.input.year + '.' + s.input.month + '.' + s.input.day + ' ' + (s.input.timeUnknown ? '시간 모름' : pad2(s.input.hour) + ':' + pad2(s.input.minute)) + ' · ' + s.input.gender) +
      '</p>' + statusBadge + '</div></div>' +

      reportNavHtml() +
      sigCardHtml(s) +

      '<div class="one-line">' + esc(r.summary.oneLine) + '</div>' +
      situationBlock() +
      '<button type="button" class="story-open" id="storyOpenBtn">' +
      (locked ? '구미호 이야기로 미리 보기 · 3분' : '구미호 이야기로 다시 보기') + '</button>' +

      '<div class="sec-block" id="sec-origin">' +
    secHead('ORIGIN', '사주 원국', '여덟 글자와 오행 · 신강도 · 대운까지 계산 그대로.') +
    '<div class="panel" style="padding:14px;">' +
    '<div class="pillars">' + pillarCell(s.pillars.year) + pillarCell(s.pillars.month) + pillarCell(s.pillars.day) + pillarCell(s.pillars.hour) + '</div>' +
    '<p class="hint" style="text-align:center;margin-top:6px;">' + esc(s.sajuYear + '년 ' + s.ganzhi.year + '년 · ' + s.terms.current.name + ' 구간 출생 · ' + M.jaModeInfo(s.jaMode).short + ' 적용') + '</p>' +
    '<div class="kw-row" style="justify-content:center;">' + kw + '</div>' +
    '<dl class="facts">' +
    '<div class="fact"><dt>일간</dt><dd>' + esc(s.dayMaster.read) + '</dd></div>' +
    '<div class="fact"><dt>신강·신약</dt><dd>' + esc(s.strength.label) + ' ' + s.strength.percent + '%</dd></div>' +
    '<div class="fact"><dt>가장 강한 오행</dt><dd>' + esc(s.elements.dominant) + '</dd></div>' +
    '<div class="fact"><dt>용신 · 희신</dt><dd>' + esc(s.yongsin.yongsin) + '(' + esc(s.yongsin.role) + ') · ' + esc(s.yongsin.heesin) + '</dd></div>' +
    '</dl>' +
    '</div>' +

    balanceBlock(s) +
    todayCard(s, f) +

    '<h2 class="sec-title" style="font-size:15px;margin:22px 0 8px;">정밀 원국 분석</h2>' +
    preciseTable(s) +

    '<h2 class="sec-title" style="font-size:15px;margin:22px 0 8px;">대운 흐름</h2>' +
    daeunTrack(s) +
    '<p class="hint">' + esc(s.daeun.forward ? '순행' : '역행') + ' 대운 · ' + esc(s.daeun.startAgeText) + ' 시작. 지금 구간을 분홍색으로 표시했습니다.</p>' +
    ((t.id === 'tojeong' || t.id === 'seun') ? tojeongTable(s) : '') +
    '</div>' +

      crossBlock(s) +
      mbtiCard(s) +
      allInBlock(s) +
      annualBlock(s) +
      monthBlock(s) +
      lifestyleBlock(s) +
      compatBlock(s) +

      shareCard(s, f) +

      '<div class="ai-panel" id="aiReading" hidden></div>' +

      '<div class="divider"></div>' + chapters + lockedChapters +

      qaBlock(locked) +

      faqBlock(t) +

      shareBoxHtml() +

      '<div class="panel" style="margin-top:8px;">' +
      '<p style="font-size:12px;color:var(--muted);line-height:1.7;margin:0 0 12px;">' +
      '이 풀이는 만세력 계산 결과를 바탕으로 한 참고용 해석입니다. 의학·법률·투자 판단을 대신하지 않습니다.</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
      '<button type="button" class="btn btn-sm" id="saveBtn">보관함에 담기</button>' +
      '<button type="button" class="btn btn-sm" id="shareBtn">링크 복사</button>' +
      '<button type="button" class="btn btn-sm" id="againBtn">다른 주제로 보기</button>' +
      '</div></div>';

    var sb = $('saveBtn');
    if (sb) sb.addEventListener('click', saveCurrent);
    var shb = $('shareBtn');
    if (shb) shb.addEventListener('click', shareCurrent);
    var ag = $('againBtn');
    if (ag) ag.addEventListener('click', function () { location.hash = 'all'; });
    var cb = $('copyCardBtn');
    if (cb) cb.addEventListener('click', copyCard);
    var sib = $('saveImageBtn');
    if (sib) sib.addEventListener('click', saveResultImage);
    var sbc = $('sbCopyBtn');
    if (sbc) sbc.addEventListener('click', copyShareSummary);
    var sbs = $('sbSaveBtn');
    if (sbs) sbs.addEventListener('click', function () { saveResultImage(); });
    var sbr = $('sbResultBtn');
    if (sbr) sbr.addEventListener('click', shareMyResult);
    var sbsite = $('sbSiteBtn');
    if (sbsite) sbsite.addEventListener('click', shareSite);
    var sbag = $('sbAgainBtn');
    if (sbag) sbag.addEventListener('click', function () { showView('home'); revealCalc(true); });
    var sbhm = $('sbHomeBtn');
    if (sbhm) sbhm.addEventListener('click', function () { openShrine(true); });
    var ebb = $('editBirthBtn');
    if (ebb) ebb.addEventListener('click', editBirthInfo);
    var crb = $('copyRestoreBtn');
    if (crb) crb.addEventListener('click', copyRestoreCode);
    var qf = $('qaForm');
    if (qf) qf.addEventListener('submit', function (e) { e.preventDefault(); submitCustom(); });
    var sob = $('storyOpenBtn');
    if (sob) sob.addEventListener('click', function () { openStory(false); });
    var cgo = $('compatBtn');
    if (cgo) cgo.addEventListener('click', renderCompat);
    var cdt = $('compatDate');
    if (cdt) cdt.addEventListener('change', renderCompat);
    var cmb = $('compatMbti');
    if (cmb) cmb.addEventListener('change', renderCompat);
    var adb = $('allInDrawBtn');
    if (adb) adb.addEventListener('click', drawTarot);
    if (state.compatDate) renderCompat();

    if ((state.followups || []).length && !locked) showFollow(0, false);
    if (locked) requestQATeaser();
    renderAiReading();

    document.title = t.title + ' · ' + s.dayMaster.read + ' 일간 — 구미야';
  }

  function copyCard() {
    if (!state.saju || !state.reading) return;
    copyToClipboard(shareText(state.saju), '요약 문장을 복사했어요.',
      '복사하지 못했어요. 카드 문장을 길게 눌러 복사해 주세요.', 'copy');
  }

  /* ---------------- 보관함 ---------------- */
  function saveCurrent() {
    try {
      var arr = JSON.parse(localStorage.getItem('gumiya_saved') || '[]');
      var f = readForm();
      arr.unshift({
        id: state.theme.id, title: state.theme.title,
        date: f.input.year + '-' + pad2(f.input.month) + '-' + pad2(f.input.day),
        time: f.input.timeUnknown ? 'u' : pad2(f.input.hour) + ':' + pad2(f.input.minute),
        gender: state.gender, char: state.theme.char, at: Date.now()
      });
      localStorage.setItem('gumiya_saved', JSON.stringify(arr.slice(0, 20)));
      toast('보관함에 담았어요.');
    } catch (e) { toast('저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.'); }
  }

  function shareCurrent() {
    var url = location.href;
    var themeId = (state.theme || {}).id || '';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        toast('링크를 복사했어요.');
        trackEvent('share_action', { method: 'copy', theme_id: themeId });
      },
        function () { toast('복사하지 못했어요. 주소창의 링크를 복사해 주세요.'); });
    } else {
      toast('주소창의 링크를 복사해 주세요.');
    }
  }

  function renderSaved() {
    var host = $('savedList');
    if (!host) return;
    var arr = [];
    try { arr = JSON.parse(localStorage.getItem('gumiya_saved') || '[]'); } catch (e) {}
    if (!arr.length) { host.innerHTML = '아직 담은 풀이가 없어요.'; return; }
    host.innerHTML = arr.map(function (x, i) {
      return '<button type="button" class="saved-item" data-saved="' + i + '">' +
        '<span><span class="s-title">' + esc(x.title) + '</span><br />' +
        '<span class="s-meta">' + esc(x.date) + ' · ' + esc(x.gender) + ' · ' + esc(C.characters[x.char] ? C.characters[x.char].name : '') + '</span></span>' +
        '<span style="color:var(--pink);">›</span></button>';
    }).join('');
    host.__data = arr;
  }

  function openSaved(i) {
    var host = $('savedList');
    var arr = (host && host.__data) || [];
    var x = arr[i];
    if (!x) return;
    $('birthDate').value = x.date;
    if (x.time === 'u') {
      $('timeUnknown').checked = true;
    } else {
      $('timeUnknown').checked = false;
      $('birthTime').value = x.time;
    }
    setGender(x.gender);
    var theme = C.themes.filter(function (t) { return t.id === x.id; })[0] || C.themes[0];
    run(theme, true);
  }

  /* ================================================================== *
   * 현재 상황 · 티저 · FAQ · 스토리 프리뷰
   * ================================================================== */
  function readSituation() {
    return {
      name: ($('userName') || {}).value || '',
      relation: state.relation || '',
      job: state.job || '',
      concern: ($('userConcern') || {}).value || ''
    };
  }

  function syncSeg(seg, attr, value) {
    if (!seg) return;
    var btns = seg.querySelectorAll('button[' + attr + ']');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute(attr) === value);
    }
  }

  function situationBlock() {
    var r = state.reading;
    var sit = (r && r.situation) || {};
    var bits = [];
    if (sit.name) bits.push('<span class="sit-chip name">' + esc(sit.name) + '</span>');
    if (sit.relation) bits.push('<span class="sit-chip">' + esc(sit.relation) + '</span>');
    if (sit.job) bits.push('<span class="sit-chip">' + esc(sit.job) + '</span>');
    if (sit.concern) bits.push('<span class="sit-chip concern">“' + esc(sit.concern) + '”</span>');
    if (!bits.length) {
      return '<p class="sit-empty" id="sitRow">이름 · 연애 상태 · 직업 · 고민을 넣으면 이 풀이가 그 자리에 맞춰 다시 쓰입니다.</p>';
    }
    return '<div class="sit-row" id="sitRow" aria-label="입력한 현재 상황">' +
      '<span class="sit-kicker">지금 이 자리</span>' + bits.join('') + '</div>';
  }

  function teaserBlock(theme, locked) {
    if (!theme || !theme.teaser || !theme.teaser.length) return '';
    return '<div class="teaser-card" id="teaserCard">' +
      '<span class="teaser-kicker">' + (locked ? '잠긴 1장 나머지와 2~5장에서 알 수 있어요' : '이 풀이에서 짚는 것') + '</span>' +
      '<ul class="teaser-list">' + theme.teaser.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      '<p class="teaser-note">연도 · 달 · 자리는 내 사주로 계산해 채웁니다.</p></div>';
  }

  /** 무료 공개 모드에서는 결제·유료 안내가 담긴 FAQ 답변을 현재 상태에 맞게 바꾼다 */
  function faqForMode(list) {
    if (!isPreLaunchFree()) return list;
    return list.map(function (x) {
      var text = String((x && x.q) || '') + ' ' + String((x && x.a) || '');
      if (!/유료|결제|환불|990/.test(text)) return x;
      return {
        q: x.q,
        a: '지금은 정식 오픈 준비 기간이라 모든 테마의 1~5장을 결제 없이 무료로 열어 두었습니다. 유료 판매를 시작하면 화면에 가격과 환불 규정을 먼저 안내합니다.'
      };
    });
  }

  function faqBlock(theme) {
    var list = faqForMode(((theme && theme.faq) || []).concat(C.faqGeneral || []));
    if (!list.length) return '';
    return '<section class="faq-card" id="faqCard">' +
      '<h2 class="sec-title" style="font-size:15px;margin:0 0 8px;">자주 묻는 질문</h2>' +
      list.map(function (x, i) {
        return '<details class="faq-item"' + (i === 0 ? ' open' : '') + '>' +
          '<summary>' + esc(x.q) + '</summary><p>' + esc(x.a) + '</p></details>';
      }).join('') + '</section>';
  }

  /** 정미년 토정비결 · 세운 테마의 12달 표 */
  function tojeongTable(s) {
    var year = new Date().getFullYear() + 1;
    var rows = C.monthlyFortune(s, year);
    if (!rows || !rows.length) return '';
    return '<details class="advanced" id="tojeongTable" open><summary>' + year + '년 열두 달 월운</summary>' +
      '<div class="table-scroll" style="margin-top:10px;"><table class="data month-table"><thead><tr>' +
      '<th>달</th><th>월건</th><th>절입</th><th>십성</th><th>결</th></tr></thead><tbody>' +
      rows.map(function (m) {
        var cls = m.score >= 3 ? 'good' : (m.score <= -2 ? 'bad' : '');
        return '<tr class="' + cls + '">' +
          '<td class="num">' + m.no + '월</td>' +
          '<td><strong>' + esc(m.ganZhi) + '</strong></td>' +
          '<td class="num">' + esc(m.start.y + '.' + pad2(m.start.m) + '.' + pad2(m.start.d)) + ' ' + esc(m.term) + '</td>' +
          '<td>' + esc(m.god) + '</td>' +
          '<td>' + esc(m.tone) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="hint">' + year + '년은 입춘부터 새해로 봅니다. 강조된 달에 큰 결정을 몰아두고, 무거운 달에는 계약·이사를 미루세요.</p></details>';
  }

  /* ---------------- 스토리 프리뷰 (식스텔링 방식) ---------------- */
  function previewData() {
    if (!state.saju || !state.reading) return null;
    var theme = state.reading.theme || state.theme;
    if (!theme) return null;
    try {
      return C.buildPreview(state.saju, theme, {
        currentYear: new Date().getFullYear(),
        situation: state.situation || readSituation()
      });
    } catch (e) { return null; }
  }

  /* ---------------- 배경음악 (구미호 신당 BGM) ---------------- */
  var SOUND_KEY = 'gumiya_sound_v1';
  var bgmOn = true;            // 사용자의 '켜기/끄기' 설정 (localStorage에 저장) — 기본 ON
  var bgmNeedsGesture = false; // 브라우저가 자동재생을 막아 실제로는 멈춰 있는 상태 (내부 상태일 뿐, 버튼 표시는 건드리지 않는다)
  var bgmWasPlaying = false;   // 백그라운드로 갈 때 재생 중이었는지 (복귀 시 재개용)
  var bgmBroken = false;       // 음원 자체를 못 읽는 상태 — 안내는 한 번만, 설정은 유지
  try { bgmOn = localStorage.getItem(SOUND_KEY) !== 'off'; } catch (e) { bgmOn = true; }

  function bgmEl() { return $('bgm'); }

  function syncSoundUi() {
    // 버튼은 '사용자의 설정'만 보여 준다 — 자동재생이 잠깐 막혔다고 OFF로 꺾지 않는다.
    // (첫 터치에서 자동으로 다시 재생되므로, 화면에는 ON이 그대로 남아 있어야 한다.)
    var on = bgmOn;
    var btns = document.querySelectorAll('.sound-toggle');
    for (var i = 0; i < btns.length; i++) {
      btns[i].textContent = on ? '🔊 사운드 ON' : '🔇 사운드 OFF';
      btns[i].setAttribute('aria-pressed', String(on));
      btns[i].classList.toggle('off', !on);
      btns[i].title = on ? '배경음악 끄기' : '배경음악 켜기';
    }
  }

  function markBgmPlaying() {
    bgmNeedsGesture = false;
    dropBgmFirstGesture();
  }

  function bgmPlayFailed(err) {
    if (err && err.name === 'AbortError') return; // pause()가 play()를 끊은 정상 흐름
    if (err && (err.name === 'NotAllowedError' || /not allowed|user gesture|autoplay/i.test(String(err.message || '')))) {
      // 사용자 터치가 아닌 자리에서 재생을 시도한 경우: 설정·버튼은 ON으로 두고,
      // 문서 첫 포인터/키 입력 순간 다시 재생한다(wireBgmFirstGesture).
      bgmNeedsGesture = true;
      wireBgmFirstGesture();
      return;
    }
    // 파일 누락·디코딩 오류 등 실제로 재생할 수 없는 상태 — 사용자의 설정은 건드리지 않고 안내만 한 번.
    pauseBgm();
    if (bgmBroken) return;
    bgmBroken = true;
    toast('배경음악을 재생하지 못했어요. 사운드 버튼을 한 번 누르면 다시 시도합니다.');
  }

  function playBgm() {
    var a = bgmEl();
    if (!a || !bgmOn) return;
    if (document.hidden) return;
    // 인서트가 보이는 동안은 영상에 BGM·대사가 함께 들어 있으므로 shrine-bgm.mp3는 울리지 않는다.
    // (이 함수를 부르는 첫 터치 핸들러는 제스처 안이므로 영상 소리를 켜도 된다.)
    if (shrineGateNow()) return;  // 입장 게이트가 떠 있는 동안은 아무 소리도 내지 않는다
    if (shrineOpenNow()) { startShrineVideo(false, true); return; }
    try {
      var p = a.play();
      if (p && typeof p.then === 'function') {
        p.then(function () { markBgmPlaying(); }, function (err) { bgmPlayFailed(err); });
      } else if (a.paused === false) {
        markBgmPlaying();
      }
    } catch (err) {
      bgmPlayFailed(err);
    }
  }

  function pauseBgm() {
    var a = bgmEl();
    if (!a) return;
    try { a.pause(); } catch (e) {}
  }

  function setBgm(on) {
    bgmOn = !!on;
    bgmNeedsGesture = false;
    bgmBroken = false;
    try { localStorage.setItem(SOUND_KEY, bgmOn ? 'on' : 'off'); } catch (e) {}
    if (bgmOn) {
      if (shrineGateNow()) {
        // 입장 전에는 소리를 내지 않는다 — 게이트의 '신당 입장하기'에서 켤 설정만 기억해 둔다.
      } else if (shrineOpenNow()) {
        // 인서트 중에는 영상 소리가 그 역할을 한다 (버튼 클릭 자체가 제스처)
        startShrineVideo(false, true);
      } else {
        wireBgmFirstGesture();
        playBgm();
      }
    } else {
      dropBgmFirstGesture();
      pauseBgm();
      muteShrineVideo();
    }
    syncSoundUi();
    syncShrineGateChip();
  }

  function toggleBgm(e) {
    if (e) { try { e.stopPropagation(); e.preventDefault(); } catch (err) {} }
    // 버튼은 사용자가 보는 그대로 동작한다 — ON이면 끄고, OFF면 켠다.
    setBgm(!bgmOn);
  }

  /* 문서 첫 포인터/터치/키 입력에서 자동재생 차단을 풀고 BGM을 켠다.
     브라우저는 사용자 제스처가 있어야 play()를 허용하므로, 진입 시 재생이 막혀도
     첫 터치 한 번이면 소리가 바로 나도록 문서 전체에 once 리스너를 건다. */
  var BGM_GESTURES = ['pointerdown', 'mousedown', 'touchstart', 'keydown', 'click'];
  var bgmFirstGestureWired = false;

  function onBgmFirstGesture(e) {
    var t = e && e.target;
    // 사운드 토글 자체를 누른 경우는 사용자의 켜기/끄기 의도를 따른다(여기서 재생을 끼워 넣지 않는다).
    if (t && t.closest && t.closest('.sound-toggle')) return;
    if (!bgmOn) { dropBgmFirstGesture(); return; }
    playBgm();
  }

  function wireBgmFirstGesture() {
    if (bgmFirstGestureWired) return;
    bgmFirstGestureWired = true;
    for (var i = 0; i < BGM_GESTURES.length; i++) {
      // 캡처 단계에서 잡아 오버레이·버튼 핸들러보다 먼저 재생을 시도한다.
      document.addEventListener(BGM_GESTURES[i], onBgmFirstGesture, true);
    }
  }

  function dropBgmFirstGesture() {
    if (!bgmFirstGestureWired) return;
    bgmFirstGestureWired = false;
    for (var i = 0; i < BGM_GESTURES.length; i++) {
      document.removeEventListener(BGM_GESTURES[i], onBgmFirstGesture, true);
    }
  }

  function bindBgmPageLifecycle() {
    var a = bgmEl();
    if (a) {
      a.addEventListener('playing', markBgmPlaying);
      a.addEventListener('error', function () {
        bgmBroken = false; // 사용자가 버튼으로 다시 시도할 수 있게 열어 둔다
        bgmPlayFailed(null);
      });
    }
    document.addEventListener('visibilitychange', function () {
      var el = bgmEl(), v = shrineVideoEl();
      if (document.hidden) {
        bgmWasPlaying = !!(el && !el.paused);
        if (bgmWasPlaying) pauseBgm();
        shrineVideoWasPlaying = !!(v && !v.paused);
        if (shrineVideoWasPlaying) stopShrineVideo();
      } else {
        var again = bgmWasPlaying;
        bgmWasPlaying = false;
        if (shrineOpenNow()) {
          // 인서트 중이면 영상이 소리를 맡고 있으니 영상만 이어서 재생한다.
          if (shrineVideoWasPlaying) { shrineVideoWasPlaying = false; resumeShrineVideo(); }
        } else if (again && bgmOn) {
          playBgm();
        }
      }
    });
    window.addEventListener('pagehide', function () {
      var el = bgmEl(), v = shrineVideoEl();
      bgmWasPlaying = !!(el && !el.paused);
      pauseBgm();
      shrineVideoWasPlaying = !!(v && !v.paused);
      if (shrineVideoWasPlaying) stopShrineVideo();
    });
    window.addEventListener('pageshow', function () {
      if (shrineOpenNow()) {
        if (shrineVideoWasPlaying) { shrineVideoWasPlaying = false; resumeShrineVideo(); }
        return;
      }
      if (bgmWasPlaying && bgmOn) playBgm();
      bgmWasPlaying = false;
    });
    // 진입 즉시 재생을 시도하고, 막히면 첫 터치를 기다린다.
    // 첫 화면이 신당 인서트면 영상이 소리를 맡으므로 BGM은 인서트를 닫을 때 시작한다.
    if (bgmOn) wireBgmFirstGesture();
    if (skipShrineInsert()) playBgm();
  }

  /* ---------------- 스토리 프리뷰 스크롤 모션 ---------------- */
  var storyObserver = null;
  var storyTick = 0;

  function storyPillarsHtml(pillars) {
    if (!pillars) return '';
    var order = [['year', '년주'], ['month', '월주'], ['day', '일주'], ['hour', '시주']];
    return order.map(function (o) {
      var p = pillars[o[0]];
      var isDay = o[0] === 'day';
      if (!p) {
        return '<div class="sp-card sp-empty"><span class="sp-label">' + o[1] + '</span>' +
          '<span class="sp-han">?</span><span class="sp-ko">시간 모름</span></div>';
      }
      return '<div class="sp-card' + (isDay ? ' day' : '') + '" data-pillar="' + o[0] + '">' +
        '<span class="sp-label">' + o[1] + '</span>' +
        '<span class="sp-han">' + esc(p.hanja) + '</span>' +
        '<span class="sp-ko">' + esc(p.ko) + '</span></div>';
    }).join('');
  }

  function setStoryArt(imgName) {
    var name = imgName || 'hero-gumiho';
    var webp = 'assets/webp/' + name + '.webp';
    var png = 'assets/' + name + '.png';
    var src = $('storyArtSrc'), img = $('storyArtImg');
    if (src) src.setAttribute('srcset', webp);
    if (img) img.setAttribute('src', png);
    var psrc = $('storyPortraitSrc'), pimg = $('storyPortraitImg');
    if (psrc) psrc.setAttribute('srcset', webp);
    if (pimg) pimg.setAttribute('src', png);
  }

  function resetStoryMotion() {
    var ov = $('storyOverlay');
    if (!ov) return;
    try { ov.scrollTop = 0; } catch (e) {}
    var orbs = ov.querySelectorAll('.story-orb');
    for (var i = 0; i < orbs.length; i++) orbs[i].style.transform = '';
    var hero = $('storyHero');
    if (hero) hero.classList.remove('is-stuck');
    var cue = $('storyScrollCue');
    if (cue) cue.classList.remove('hide');
  }

  function applyStoryFocus() {
    var host = $('storyBeats');
    if (!host) return;
    var beats = host.querySelectorAll('.story-beat');
    if (!beats.length) return;
    var ov = $('storyOverlay');
    var vh = window.innerHeight || 640;
    var mid = vh * 0.5;
    var best = 0, bestD = Infinity;
    for (var i = 0; i < beats.length; i++) {
      var r = beats[i].getBoundingClientRect();
      var d = Math.abs(r.top + r.height / 2 - mid);
      if (d < bestD) { bestD = d; best = i; }
    }
    for (var j = 0; j < beats.length; j++) {
      var b = beats[j];
      var rect = b.getBoundingClientRect();
      var active = j === best;
      b.classList.toggle('focus', active);
      b.classList.toggle('is-active', active);
      b.classList.toggle('is-past', !active && rect.bottom < mid);
      b.classList.toggle('is-ahead', !active && rect.top > mid);
      b.classList.toggle('in-view', rect.top < vh && rect.bottom > 0);
    }
    var y = ov ? ov.scrollTop : 0;
    var orbs = ov ? ov.querySelectorAll('.story-orb') : [];
    for (var k = 0; k < orbs.length; k++) {
      var sp = parseFloat(orbs[k].getAttribute('data-speed') || '0.2');
      var sway = Math.sin(y * 0.0035 + k * 1.7) * 28;
      orbs[k].style.transform = 'translate3d(' + sway.toFixed(1) + 'px,' + (-y * sp).toFixed(1) + 'px,0)';
    }
    var hero = $('storyHero');
    if (hero) hero.classList.toggle('is-stuck', y > 60);
    var cue = $('storyScrollCue');
    if (cue && ov) {
      var nearEnd = (ov.scrollHeight - ov.clientHeight - y) < 160;
      cue.classList.toggle('hide', nearEnd);
    }
  }

  function focusNearestBeat() { applyStoryFocus(); }

  function onStoryScroll() {
    if (storyTick) return;
    if (window.requestAnimationFrame) {
      storyTick = window.requestAnimationFrame(function () { storyTick = 0; applyStoryFocus(); });
    } else {
      storyTick = setTimeout(function () { storyTick = 0; applyStoryFocus(); }, 40);
    }
  }

  function observeStoryBeats() {
    if (storyObserver) { try { storyObserver.disconnect(); } catch (e) {} storyObserver = null; }
    if (typeof window.IntersectionObserver !== 'function') return;
    var host = $('storyBeats');
    if (!host) return;
    storyObserver = new window.IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        entries[i].target.classList.toggle('is-in', entries[i].isIntersecting);
      }
    }, { root: $('storyOverlay'), rootMargin: '-16% 0px -16% 0px', threshold: [0.15, 0.5, 0.85] });
    var beats = host.querySelectorAll('.story-beat');
    for (var j = 0; j < beats.length; j++) storyObserver.observe(beats[j]);
  }

  function startStoryBody() {
    if ($('storyIntro')) $('storyIntro').hidden = true;
    if ($('storyBody')) $('storyBody').hidden = false;
    var ov = $('storyOverlay');
    if (ov) { try { ov.scrollTop = 0; } catch (e) {} }
    observeStoryBeats();
    applyStoryFocus();
  }

  function closeStory() {
    var ov = $('storyOverlay');
    if (ov) ov.hidden = true;
    try { document.body.style.overflow = ''; } catch (e) {}
  }

  function openStory(skipIntro) {
    var pv = previewData();
    var ov = $('storyOverlay');
    if (!pv || !ov) return false;
    state.preview = pv;
    var theme = state.reading ? state.reading.theme : state.theme;
    if (theme) state.previewSeen[theme.id] = true;
    state.previewShown = true;
    if ($('storyKicker')) $('storyKicker').textContent = pv.intro.kicker;
    if ($('storyTitle')) $('storyTitle').textContent = pv.intro.title;
    if ($('storyText')) $('storyText').textContent = pv.intro.text;
    if ($('storySub')) $('storySub').textContent = pv.intro.sub;
    if ($('storyStart')) $('storyStart').textContent = pv.intro.cta;
    if ($('storyChar')) $('storyChar').textContent = pv.character.label + ' · ' + pv.character.name;
    setStoryArt((pv.theme && pv.theme.img) || 'hero-gumiho');
    if ($('storyPillars')) $('storyPillars').innerHTML = storyPillarsHtml(pv.pillars);
    if ($('storyBeats')) {
      $('storyBeats').innerHTML = pv.beats.map(function (b, i) {
        return '<div class="story-beat" data-beat="' + i + '">' +
          '<span class="sb-label">' + esc(b.label) + '</span>' +
          '<p class="sb-text">' + esc(b.text) + '</p></div>';
      }).join('');
    }
    if ($('doorLine')) $('doorLine').textContent = pv.close.line;
    if ($('doorNote')) $('doorNote').textContent = pv.close.note;
    if ($('doorTeaser')) {
      $('doorTeaser').innerHTML = (pv.teaser || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
    }
    var paid = theme ? isPaidTheme(theme) : false;
    var unlocked = theme ? isUnlocked(theme) : true;
    var unlockBtn = $('storyUnlock');
    if (unlockBtn) {
      unlockBtn.hidden = !paid || unlocked;
      unlockBtn.textContent = paid && !unlocked ? '전체 풀이 열기 · ' + shownPriceText(theme) : '';
      unlockBtn.setAttribute('data-unlock', theme ? theme.id : '');
    }
    if ($('storyLater')) $('storyLater').textContent = paid && !unlocked ? '맛보기만 먼저 보기' : '풀이로 돌아가기';
    if ($('storyIntro')) $('storyIntro').hidden = !!skipIntro;
    if ($('storyBody')) $('storyBody').hidden = !skipIntro;
    resetStoryMotion();
    syncSoundUi();
    ov.hidden = false;
    playBgm();
    try { document.body.style.overflow = 'hidden'; } catch (e) {}
    if (skipIntro) { observeStoryBeats(); setTimeout(applyStoryFocus, 30); }
    return true;
  }

  /** 테마 카드의 '맛보기' 배지를 눌러도 중간 스토리 화면 없이 바로 결과 카드로 이동한다 */
  function openThemePreview(id) {
    var theme = C.themes.filter(function (t) { return t.id === id; })[0];
    if (!theme) return;
    if (!state.saju) { openTheme(id); return; }
    var row = $('partnerRow');
    if (row) row.hidden = !theme.partner;
    run(theme, true);
  }

  function maybeOpenPreview() {
    // 사용자 요청으로 중간 스토리 프리뷰 화면 비활성화 — 바로 결과 카드로 이동
  }

  /* ---------------- 리포트 인터랙션 ---------------- */
  function jumpTo(id) {
    var el = $(id);
    if (!el) return;
    try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    catch (e) { window.scrollTo(0, el.offsetTop - 60); }
    var chips = document.querySelectorAll('#reportNav .nav-chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('on', chips[i].getAttribute('data-jump') === id);
    }
  }

  function setMonthTab(key) {
    if (!state.monthPlan) return;
    state.monthTab = key;
    var all = [state.monthPlan.thisMonth].concat(state.monthPlan.months);
    var m = all.filter(function (x) { return x.key === key; })[0] || state.monthPlan.thisMonth;
    var bars = document.querySelectorAll('#monthChart .mbar');
    for (var i = 0; i < bars.length; i++) {
      var on = bars[i].getAttribute('data-month') === m.key;
      bars[i].classList.toggle('on', on);
      bars[i].setAttribute('aria-selected', String(on));
    }
    var detail = $('monthDetail');
    if (detail) detail.innerHTML = monthDetailHtml();
  }

  function setCompatRel(key) {
    state.compatRel = key || 'love';
    var chips = document.querySelectorAll('#sec-compat .rel-chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('on', chips[i].getAttribute('data-rel-key') === state.compatRel);
    }
    if (state.compatDate) renderCompat();
  }

  /* ---------------- 이벤트 ---------------- */
  function setGender(g) {
    state.gender = g === '남' ? '남' : '여';
    var btns = document.querySelectorAll('#genderSeg button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute('data-val') === state.gender);
    }
  }

  /** 입력이 바뀐 뒤 이미 풀이를 보고 있으면 그 자리에서 다시 계산한다 */
  function recomputeIfReady() {
    if (!state.reading) return false;
    var theme = state.reading.theme || state.theme;
    if (!theme) return false;
    return run(theme, true);
  }

  function openTheme(id) {
    var theme = C.themes.filter(function (t) { return t.id === id; })[0];
    if (!theme) return;
    var note = $('themePick');
    if (note && state.theme && state.theme.id !== theme.id) note.hidden = true;
    highlightThemeCard(theme.id);
    var row = $('partnerRow');
    if (row) row.hidden = !theme.partner;
    if (!state.saju) {
      state.theme = theme;
      showView('home');
      var t = $('saju');
      if (t) t.scrollIntoView({ behavior: 'smooth' });
      toast(theme.free ? '생년월일을 넣으면 바로 풀이가 나와요.' : '생년월일을 넣으면 맛보기를 먼저 볼 수 있어요.');
      return;
    }
    run(theme, false);
  }

  function fillSelects() {
    var citySel = $('birthCity');
    if (citySel && M.cities && !citySel.options.length) {
      var groups = (M.cityGroups ? M.cityGroups() : []);
      var html = groups.map(function (g) {
        return '<optgroup label="' + esc(g.province) + '">' + g.cities.map(function (c) {
          return '<option value="' + esc(c.key) + '"' + (c.key === 'seoul' ? ' selected' : '') + '>' +
            esc(c.name) + (c.minutes === 0 ? '' : ' (' + c.minutes + '분)') + '</option>';
        }).join('') + '</optgroup>';
      }).join('');
      var rest = M.cities.filter(function (c) { return !c.province; });
      html += rest.map(function (c) {
        return '<option value="' + esc(c.key) + '">' + esc(c.name) + '</option>';
      }).join('');
      citySel.innerHTML = html;
    }
    var mbtiSel = $('myMbti');
    if (mbtiSel && C.mbtiTypes && !mbtiSel.options.length) {
      mbtiSel.innerHTML = '<option value="">모름 · 사주로만 추정</option>' +
        C.mbtiTypes.map(function (t) {
          return '<option value="' + t + '">' + t + ' · ' + (C.mbtiName[t] || '') + '</option>';
        }).join('');
    }
  }

  function bind() {
    var form = $('sajuForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var theme = state.theme || C.themes[0];
        if (!theme.partner) { var row = $('partnerRow'); if (row) row.hidden = !theme.partner; }
        run(theme, false);
      });
    }

    document.addEventListener('click', function (e) {
      var pvTag = e.target.closest('.poster-tag');
      if (pvTag) {
        var pvCard = pvTag.closest('[data-theme]');
        if (pvCard) { e.preventDefault(); openThemePreview(pvCard.getAttribute('data-theme')); return; }
      }
      var t = e.target.closest('[data-theme]');
      if (t) { openTheme(t.getAttribute('data-theme')); return; }
      var g = e.target.closest('[data-goto]');
      if (g) { location.hash = g.getAttribute('data-goto'); return; }
      var sv = e.target.closest('[data-saved]');
      if (sv) { openSaved(+sv.getAttribute('data-saved')); return; }
      var qc = e.target.closest('[data-follow]');
      if (qc) { showFollow(+qc.getAttribute('data-follow'), true); return; }
      var rst = e.target.closest('[data-restore-open]');
      if (rst) { if (Pay && Pay.openRestore) Pay.openRestore(); return; }
      var un = e.target.closest('[data-unlock]');
      if (un) { openPaywall(un.getAttribute('data-pass-plan') || 'single'); return; }
      var nb = e.target.closest('.nav-btn');
      if (nb) {
        var tab = nb.getAttribute('data-tab');
        if (tab === 'saju') { location.hash = 'saju'; return; }
        location.hash = tab;
        return;
      }
      var jp = e.target.closest('[data-jump]');
      if (jp) { jumpTo(jp.getAttribute('data-jump')); return; }
      var mo = e.target.closest('[data-month]');
      if (mo) { setMonthTab(mo.getAttribute('data-month')); return; }
      var rk = e.target.closest('[data-rel-key]');
      if (rk) { setCompatRel(rk.getAttribute('data-rel-key')); return; }
      var bl = e.target.closest('[data-blood]');
      if (bl) { setBlood(bl.getAttribute('data-blood')); recomputeIfReady(); return; }
      var tr = e.target.closest('[data-tarot]');
      if (tr) {
        var no = +tr.getAttribute('data-tarot');
        state.tarotNo = state.tarotNo === no ? null : no;
        renderTarotPicker();
        recomputeIfReady();
        return;
      }
      var sh = e.target.closest('[data-shrine]');
      if (sh) {
        var target = sh.getAttribute('data-shrine');
        var next = sh.getAttribute('data-next');
        if (target === 'look' && next) { shrineStep(+next); return; }
        shrineGo(target);
        return;
      }
    });

    var seg = $('genderSeg');
    if (seg) {
      seg.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-val]');
        if (b) {
          var changed = b.getAttribute('data-val') !== state.gender;
          setGender(b.getAttribute('data-val'));
          if (changed) recomputeIfReady();
        }
      });
    }

    var relSeg = $('relationSeg');
    if (relSeg) {
      relSeg.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-rel]');
        if (!b) return;
        var v = b.getAttribute('data-rel');
        state.relation = state.relation === v ? '' : v;
        syncSeg(relSeg, 'data-rel', state.relation);
        recomputeIfReady();
      });
    }

    var jobSeg = $('jobSeg');
    if (jobSeg) {
      jobSeg.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-job]');
        if (!b) return;
        var v = b.getAttribute('data-job');
        state.job = state.job === v ? '' : v;
        syncSeg(jobSeg, 'data-job', state.job);
        recomputeIfReady();
      });
    }

    var sitTimer = null;
    ['userName', 'userConcern'].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('input', function () {
        clearTimeout(sitTimer);
        sitTimer = setTimeout(function () { recomputeIfReady(); }, 320);
      });
      el.addEventListener('change', function () { recomputeIfReady(); });
    });

    var shrineBtn = $('shrineOpenBtn');
    if (shrineBtn) shrineBtn.addEventListener('click', function () { openShrine(true); });
    var shrineEnterBtn = $('shrineEnter');
    if (shrineEnterBtn) shrineEnterBtn.addEventListener('click', shrineEnter);
    var shrineGateBtn = $('shrineGateBtn');
    if (shrineGateBtn) shrineGateBtn.addEventListener('click', function (e) {
      if (e) { try { e.preventDefault(); } catch (err) {} }
      enterShrine();
    });
    var shrineQuietBtn = $('shrineQuietBtn');
    if (shrineQuietBtn) shrineQuietBtn.addEventListener('click', shrineQuietEnter);
    var shrineSound = $('shrineSound');
    if (shrineSound) shrineSound.addEventListener('click', toggleBgm);
    var tarotBtn = $('tarotDrawBtn');
    if (tarotBtn) tarotBtn.addEventListener('click', drawTarot);

    var storySound = $('storySound');
    if (storySound) storySound.addEventListener('click', toggleBgm);
    var headerSound = $('soundBtn');
    if (headerSound) headerSound.addEventListener('click', toggleBgm);
    bindBgmPageLifecycle();
    syncSoundUi();

    var storyStart = $('storyStart');
    if (storyStart) {
      storyStart.addEventListener('click', function (e) {
        if (e) e.stopPropagation();
        playBgm();
        startStoryBody();
      });
    }
    var storyClose = $('storyClose');
    if (storyClose) storyClose.addEventListener('click', closeStory);
    var storyLater = $('storyLater');
    if (storyLater) storyLater.addEventListener('click', closeStory);
    var storyOv = $('storyOverlay');
    if (storyOv) {
      storyOv.addEventListener('scroll', onStoryScroll, { passive: true });
      storyOv.addEventListener('click', function (e) {
        if (e.target.closest && (e.target.closest('.sound-toggle') || e.target.closest('.story-close'))) return;
        var intro = $('storyIntro');
        if (intro && !intro.hidden && (e.target === storyOv || e.target === intro || (e.target.closest && e.target.closest('#storyIntro')))) {
          playBgm();
          startStoryBody();
        }
      });
    }

    var tu = $('timeUnknown');
    if (tu) {
      tu.addEventListener('change', function () {
        $('birthTime').disabled = tu.checked;
        if (tu.checked && $('birthTime')) $('birthTime').removeAttribute('aria-invalid');
        var fe = $('formError');
        if (tu.checked && fe && fe.textContent.indexOf('태어난 시각') >= 0) { fe.textContent = ''; fe.classList.remove('show'); }
        recomputeIfReady();
      });
    }

    // 달력·출생지·MBTI·시각이 바뀌면 결과를 그 자리에서 다시 계산
    ['calendarMode', 'birthCity', 'myMbti', 'birthDate', 'birthTime', 'jaMode', 'dst', 'longitude'].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('change', function () {
        var cm = $('calendarMode');
        if (cm && cm.value !== 'solar' && $('birthDate')) {
          $('birthDate').max = '2050-12-31';
        } else if ($('birthDate')) {
          $('birthDate').max = '2100-12-31';
        }
        if (el.getAttribute && el.getAttribute('aria-invalid')) {
          el.removeAttribute('aria-invalid');
          var fe = $('formError');
          if (fe) { fe.textContent = ''; fe.classList.remove('show'); }
        }
        var city = cityOf();
        var note = $('cityNote');
        if (note) {
          note.textContent = city.minutes === 0
            ? '경도 보정 없이 표준시 그대로 계산합니다.'
            : city.name + josaName(city.name) + ' 표준시보다 약 ' + Math.abs(city.minutes) + '분 ' +
              (city.minutes < 0 ? '늦은' : '빠른') + ' 태양시로 계산합니다.';
        }
        recomputeIfReady();
      });
    });

    var eb = $('energyBar');
    if (eb) {
      eb.addEventListener('click', function () {
        openTheme('today');
      });
    }

    document.addEventListener('gumiya:restored', function (e) {
      var d = (e && e.detail) || {};
      var n = (d.themes && d.themes.length) || 0;
      toast(n ? '구매를 복원했어요. ' + n + '개 테마가 열렸어요.' : '구매를 복원했어요.');
      if (state.reading) renderResult();
      renderAllGrid();
    });
    document.addEventListener('gumiya:toast', function (e) {
      if (e && e.detail) toast(String(e.detail));
    });

    window.addEventListener('hashchange', routeFromHash);

    // 히어로 문구 회전
    var heroes = [
      { k: '입춘·24절기 기준 만세력', t: '오늘, 어떤<br /><em>답</em>이 필요해?', s: '구미호부터 염라대왕까지 15인의 목소리로 읽는 내 사주. 계산은 무료예요.' },
      { k: '업보와 대운', t: '피할 수 없는<br /><em>업보</em>와 대운', s: '염라대왕이 직접 읽는 인생의 진짜 무게와 전환점.' },
      { k: '재물의 흐름', t: '올해, 내 <em>돈</em>은<br />모일까?', s: '금여우가 짚어주는 재물과 사업의 타이밍.' }
    ];
    var hIdx = 0, dots = document.querySelectorAll('.hero-dots .dot');
    function setHero(i) {
      hIdx = i;
      var h = heroes[i];
      var k = document.querySelector('.hero-kicker');
      if (k) k.textContent = h.k;
      if ($('heroTitle')) $('heroTitle').innerHTML = h.t;
      if ($('heroSub')) $('heroSub').textContent = h.s;
      for (var j = 0; j < dots.length; j++) dots[j].classList.toggle('active', j === i);
    }
    for (var i = 0; i < dots.length; i++) {
      (function (i) { dots[i].addEventListener('click', function () { setHero(i); }); })(i);
    }
    setInterval(function () { setHero((hIdx + 1) % heroes.length); }, 7000);

    var yn = $('yearNow');
    if (yn) yn.textContent = new Date().getFullYear();
  }

  /* ---------------- 딥링크 · ?theme= 링크 허브 프리셋 ---------------- */
  // /go 링크 허브가 넘기는 테마 키. 실제 테마 ID(C.themes[].id)를 먼저 찾고,
  // 흔히 쓰기 쉬운 별칭 몇 개만 같은 뜻의 테마로 이어 준다. 모르는 값은 조용히 무시한다.
  var THEME_ALIASES = {
    love: 'skinship', couple: 'compat', match: 'compat', compatibility: 'compat',
    money: 'wealth', fortune: 'wealth', newyear: 'seun', samjae: 'seun', mbti: 'today'
  };

  function themeFromQuery() {
    var raw = '';
    try { raw = String(new URLSearchParams(location.search).get('theme') || '').trim().toLowerCase(); } catch (e) { return null; }
    if (!raw) return null;
    var key = THEME_ALIASES[raw] || raw;
    return C.themes.filter(function (t) { return t.id === key; })[0] || null;
  }

  function highlightThemeCard(id) {
    var cards = document.querySelectorAll('[data-theme]');
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.toggle('theme-picked', cards[i].getAttribute('data-theme') === id);
    }
  }

  /** ?theme=테마ID 로 들어오면 신당 인서트를 건너뛰고 그 테마를 선택한 채 입력 폼을 연다 */
  function applyThemeQuery(theme) {
    state.theme = theme;
    var row = $('partnerRow');
    if (row) row.hidden = !theme.partner;
    highlightThemeCard(theme.id);
    var note = $('themePick');
    if (note) {
      note.hidden = false;
      note.innerHTML = '<b>선택한 테마</b> ' + esc(theme.title) + ' <span>' + esc(theme.sub) + '</span>';
    }
    trackEvent('theme_preset', { theme_id: theme.id, is_free: !isPaidTheme(theme) });
    showView('home');
    revealCalc(true);
    toast('선택한 테마 · ' + theme.title);
  }

  function fromQuery() {
    var q = new URLSearchParams(location.search);
    var d = q.get('d'), t = q.get('t'), g = q.get('g'), id = q.get('id');
    var picked = themeFromQuery();
    if (g) setGender(g);
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) $('birthDate').value = d;
    if (t === 'u') {
      $('timeUnknown').checked = true;
      $('birthTime').disabled = true;
    } else if (t && /^\d{2}:\d{2}$/.test(t)) {
      $('birthTime').value = t;
    }
    if (!d) {
      if (picked) applyThemeQuery(picked);
      return;
    }
    var theme = C.themes.filter(function (x) { return x.id === id; })[0] || picked || C.themes[0];
    var row = $('partnerRow');
    if (row) row.hidden = !theme.partner;
    run(theme, true);
  }

  function renderLaunchNotice() {
    var lc = launchConfig();
    var bar = $('launchNotice');
    if (bar) {
      if (lc.free) {
        bar.hidden = false;
        bar.innerHTML = '<span class="pl-mark" aria-hidden="true">✦</span>' +
          '<span class="pl-body"><b>' + esc(lc.noticeText) + '</b>' +
          '<span class="pl-sub">' + esc(lc.noticeDetail) + '</span></span>';
      } else {
        bar.hidden = true;
        bar.innerHTML = '';
      }
    }
    // 가격 안내 문구도 무료 기간에는 사실대로 바꾸고, 결제 이력이 없으니 '구매 복원' 버튼도 숨긴다
    var restoreBtn = $('restoreOpenBtn');
    if (restoreBtn) restoreBtn.hidden = lc.free;
    var hint = $('priceHint');
    if (hint && lc.free) {
      hint.innerHTML = '계산 결과·오늘의 기운은 물론 <strong>심층 19개 테마 전체 풀이(1장 나머지·2~5장·1:1 질문)</strong>까지 지금은 무료입니다. ' +
        '정식 오픈 전 준비 기간이라 결제를 받지 않습니다.';
    }
  }

  function init() {
    renderLaunchNotice();
    renderSections();
    renderAllGrid();
    fillSelects();
    renderTarotPicker();
    bind();
    // 재방문 시에도 이전 입력이 남지 않고 처음 상태부터 시작한다 (보관함에서 불러오기 가능)
    if (!location.search && $('userName')) $('userName').value = '';
    if (!location.search && $('userConcern')) $('userConcern').value = '';
    renderToday();
    var yn = $('yearNow');
    if (yn) yn.textContent = new Date().getFullYear();
    if (location.search) fromQuery();
    else routeFromHash();
    // 진입 화면: 기본은 신당 인서트(1컷)가 바로 뜨고 만세력 입력 폼은 숨김.
    // 딥링크·#saju/#result·이미 계산된 결과가 있으면 인서트 없이 폼·결과를 그대로 보여 준다.
    if (skipShrineInsert()) {
      revealCalc(false);
    } else {
      openShrine();
    }
    // 계산기 정상 동작 확인용 지표 (개발자 도구)
    window.__yw = { state: state, version: '1.5.0', contextKey: CTX_KEY, openStory: openStory, openThemePreview: openThemePreview, applyStoryFocus: applyStoryFocus, chapterTeaserText: chapterTeaserText, clipTeaser: clipTeaser, birthInfo: birthInfo, resultCardData: resultCardData, drawResultCard: drawResultCard, saveResultImage: saveResultImage, shareSummaryText: shareSummaryText, shareUrl: SHARE_URL };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
