/*!
 * 구미야 이용 통계 — Google Analytics 4 (GA4)
 * ------------------------------------------------------------------
 * 1) 측정 ID 넣는 곳 (아래 순서로 먼저 찾은 값 하나만 쓴다)
 *    - 이 파일 바로 아래 `measurementId: 'G-QRGS64DT8Y'` (운영 기본값 — 여기에 적힌 값이 가장 먼저다)
 *    - 이 파일 값을 비우면 <meta name="gumiya-analytics-id" content="G-XXXXXXXXXX">
 *    - 그것도 없으면 콘솔에서 localStorage.setItem('gumiya_analytics_id', 'G-XXXXXXXXXX') 후 새로고침
 * 2) 측정 ID가 비어 있으면 네트워크 요청을 전혀 보내지 않고 조용히 대기한다.
 *    (로컬·미니앱·테스트 환경에서 콘솔 오류 0)
 * 2-b) 쿠키·이용 통계 동의(localStorage.gumiya_cookie_consent = 'granted')를 받기 전에는
 *    gtag.js 를 불러오지 않는다. 첫 방문에 하단 동의 배너를 띄우고, '거부'하면 쿠키 없이 동작한다.
 *    [data-cookie-settings] 버튼을 누르면 언제든 배너를 다시 열어 선택을 바꿀 수 있다.
 * 3) 개인식별정보(이름·생년월일·시각·연락처·이메일·질문 내용)는 허용 목록에 없으므로
 *    어떤 경우에도 GA4로 전송되지 않는다. 주소에 붙은 생년월일 딥링크도 page_location에서 제거한다.
 * 4) 개발자 확인용: window.GumiyaAnalytics.getQueue() / .getState()
 */
/* ▼▼▼ GA4 측정 ID — 유진님이 발급한 구미야 GA4 데이터 스트림 ID ▼▼▼ */
(function (top) {
  top.GUMIYA_ANALYTICS_CONFIG = top.GUMIYA_ANALYTICS_CONFIG || {
    measurementId: 'G-QRGS64DT8Y',
    respectDoNotTrack: true,
    debug: false
  };
})(typeof window !== 'undefined' ? window : this);

(function (root) {
  'use strict';

  var VERSION = '1.1.0';
  var GTM_URL = 'https://www.googletagmanager.com/gtag/js?id=';
  var STORAGE_KEY = 'gumiya_analytics_id';
  // 쿠키·이용 통계 동의 — 'granted' 일 때만 gtag.js 를 불러온다 (개인정보보호법 사전 동의)
  var CONSENT_KEY = 'gumiya_cookie_consent';
  var BANNER_ID = 'cookieConsent';
  var QUEUE_MAX = 200;
  var VALUE_MAX = 100;

  // GA4 이벤트 이름 규칙: 영문 소문자로 시작, 영문·숫자·밑줄 40자 이내
  var EVENT_RE = /^[a-z][a-z0-9_]{0,39}$/;
  var RESERVED = { config: 1, set: 1, js: 1, get: 1, event: 1, consent: 1, page_view: 1 };

  /* 전송을 허용하는 파라미터만 적어 둔다 — 목록에 없는 이름은 값과 함께 버려진다.
     name·birth·email·phone·contact 같은 식별자는 애초에 통과할 수 없다. */
  var PARAMS = {
    calendar_type: 'text',
    gender: 'text',
    has_time: 'bool',
    has_mbti: 'bool',
    theme_id: 'text',
    is_free: 'bool',
    price: 'number',
    product_id: 'text',
    plan: 'text',
    value: 'number',
    currency: 'text',
    method: 'text',
    ok: 'bool'
  };

  // 주소에 남겨도 되는 쿼리(유입 분석용)만 유지한다. d·t·g 같은 생년월일 딥링크는 버린다.
  var KEEP_QUERY = {
    utm_source: 1, utm_medium: 1, utm_campaign: 1, utm_term: 1, utm_content: 1, utm_id: 1,
    gclid: 1, gbraid: 1, wbraid: 1, fbclid: 1, ref: 1
  };

  var cfg = { measurementId: '', respectDoNotTrack: true, debug: false };
  var state = { enabled: false, id: '', checked: false, sent: 0, skipped: 0, rejected: 0, reason: '', consent: 'unknown' };
  var queue = [];

  function warn(msg) {
    if (cfg.debug && root.console && root.console.warn) root.console.warn('[구미야 분석] ' + msg);
  }

  function setupConfig() {
    var given = root.GUMIYA_ANALYTICS_CONFIG;
    if (!given || typeof given !== 'object') {
      root.GUMIYA_ANALYTICS_CONFIG = { measurementId: '', respectDoNotTrack: true, debug: false };
      return;
    }
    if ('measurementId' in given) cfg.measurementId = given.measurementId == null ? '' : String(given.measurementId);
    if ('respectDoNotTrack' in given) cfg.respectDoNotTrack = !!given.respectDoNotTrack;
    if ('debug' in given) cfg.debug = !!given.debug;
    // 편집한 값을 그대로 되돌려 두어 콘솔에서 현재 설정을 확인할 수 있게 한다
    root.GUMIYA_ANALYTICS_CONFIG = {
      measurementId: cfg.measurementId,
      respectDoNotTrack: cfg.respectDoNotTrack,
      debug: cfg.debug
    };
  }

  function doc() { return root.document || null; }

  function resolveId() {
    var id = String(cfg.measurementId == null ? '' : cfg.measurementId).trim();
    var d = doc();
    if (!id && d) {
      var meta = d.querySelector ? d.querySelector('meta[name="gumiya-analytics-id"]') : null;
      if (meta && meta.getAttribute) id = String(meta.getAttribute('content') || '').trim();
      var html = d.documentElement;
      if (!id && html && html.getAttribute) id = String(html.getAttribute('data-gumiya-analytics-id') || '').trim();
    }
    if (!id) {
      try { id = String(root.localStorage.getItem(STORAGE_KEY) || '').trim(); } catch (e) { id = ''; }
    }
    return id;
  }

  function isValidId(id) { return /^G-[A-Z0-9]{4,20}$/i.test(String(id || '')); }

  function dntOn() {
    var nav = root.navigator || {};
    var d = nav.doNotTrack || nav.msDoNotTrack || nav.doNotTrackValue;
    if (d === '1' || d === 'yes' || d === true) return true;
    return nav.globalPrivacyControl === true;
  }

  function safeLocation(href) {
    var u;
    try { u = new root.URL(String(href || '')); } catch (e) { return ''; }
    var kept = [];
    try {
      u.searchParams.forEach(function (value, key) {
        if (!KEEP_QUERY[String(key).toLowerCase()]) return;
        kept.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value).slice(0, 80)));
      });
    } catch (e) { kept = []; }
    return u.origin + u.pathname + (kept.length ? '?' + kept.join('&') : '');
  }

  function safeReferrer(ref) {
    var r = String(ref || '');
    if (!r) return '';
    try {
      if (root.location && new root.URL(r).origin === root.location.origin) return safeLocation(r);
    } catch (e) { /* 형식이 이상하면 그대로 둔다 */ }
    return r;
  }

  function looksLikePii(text) {
    return /@/.test(text) ||
      /\d{4}[-./년]\s?\d{1,2}[-./월]\s?\d{1,2}/.test(text) ||
      /\+?\d[\d\s().-]{6,}/.test(text);
  }

  /** 허용 목록·타입·PII 검사를 통과한 파라미터만 남긴다 */
  function sanitize(params) {
    var out = {};
    if (!params || typeof params !== 'object') return out;
    Object.keys(params).forEach(function (key) {
      var type = PARAMS[key];
      if (!type) { state.rejected++; warn('허용하지 않는 파라미터 무시: ' + key); return; }
      var raw = params[key];
      if (type === 'bool') {
        if (typeof raw === 'boolean') out[key] = raw;
        else if (raw === 0 || raw === 1) out[key] = !!raw;
        return;
      }
      if (type === 'number') {
        var n = Number(raw);
        if (isFinite(n) && n >= 0 && n <= 100000000) out[key] = Math.round(n);
        return;
      }
      var s = String(raw == null ? '' : raw).trim();
      if (!s || s.length > VALUE_MAX || looksLikePii(s)) return;
      if (key === 'currency') {
        if (/^[A-Z]{3}$/.test(s.toUpperCase())) out[key] = s.toUpperCase();
        return;
      }
      out[key] = s;
    });
    return out;
  }

  function track(name, params) {
    var ev = String(name == null ? '' : name).trim();
    if (!EVENT_RE.test(ev) || RESERVED[ev]) { state.rejected++; warn('이벤트 이름 무시: ' + ev); return false; }
    var clean = sanitize(params);
    queue.push({ name: ev, params: clean, at: Date.now() });
    if (queue.length > QUEUE_MAX) queue.shift();
    if (!state.enabled) { state.skipped++; return false; }
    try {
      root.gtag('event', ev, clean);
      state.sent++;
      return true;
    } catch (e) {
      state.rejected++;
      return false;
    }
  }

  function installGtag(id) {
    root.dataLayer = root.dataLayer || [];
    root.gtag = root.gtag || function () { root.dataLayer.push(arguments); };
    root.gtag('js', new Date());
    var opts = { anonymize_ip: true, send_page_view: true };
    var loc = safeLocation(root.location && root.location.href);
    if (loc) opts.page_location = loc;
    var ref = safeReferrer(doc() && doc().referrer);
    if (ref) opts.page_referrer = ref;
    root.gtag('config', id, opts);
    var d = doc();
    var s = d.createElement('script');
    s.async = true;
    s.src = GTM_URL + encodeURIComponent(id);
    s.setAttribute('data-gumiya-analytics', 'gtag');
    (d.head || d.body).appendChild(s);
  }

  /* ---------------- 쿠키·이용 통계 동의 (개인정보보호법 사전 동의) ----------------
     동의 전에는 gtag.js 를 네트워크로 불러오지 않는다. 동의 값은 이 브라우저에만 저장하고
     서버로 보내지 않는다. 거부해도 사이트의 모든 풀이 기능은 그대로 동작한다. */
  function readConsent() {
    try {
      var v = String(root.localStorage.getItem(CONSENT_KEY) || '');
      if (v === 'granted' || v === 'denied') return v;
    } catch (e) { /* 저장소를 막은 브라우저는 미동의로 본다 */ }
    return 'unknown';
  }

  function writeConsent(value) {
    try { root.localStorage.setItem(CONSENT_KEY, value); return true; } catch (e) { return false; }
  }

  /** analytics.js 자신의 위치에서 페이지 기준 경로를 구한다 (칼럼은 ../) */
  function basePath() {
    var src = '';
    var d = doc();
    if (!d) return '';
    try { if (d.currentScript) src = String(d.currentScript.getAttribute('src') || ''); } catch (e) { src = ''; }
    if (!src) {
      var tag = d.querySelector ? d.querySelector('script[src$="js/analytics.js"]') : null;
      if (tag && tag.getAttribute) src = String(tag.getAttribute('src') || '');
    }
    var i = src.lastIndexOf('js/analytics.js');
    return i > 0 ? src.slice(0, i) : '';
  }

  function hideBanner() {
    var d = doc();
    if (!d) return;
    var box = d.getElementById(BANNER_ID);
    if (box && box.parentNode) box.parentNode.removeChild(box);
  }

  /** 첫 방문 하단 동의 배너 — 아주 작게, 본문을 가리지 않게 */
  function showBanner() {
    var d = doc();
    if (!d || !d.body) return null;
    var box = d.getElementById(BANNER_ID);
    if (box) return box;
    box = d.createElement('div');
    box.id = BANNER_ID;
    box.className = 'cookie-consent';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', '이용 통계 쿠키 동의');

    var text = d.createElement('p');
    text.className = 'cc-text';
    var b = d.createElement('b');
    b.textContent = '이용 통계 쿠키';
    text.appendChild(b);
    text.appendChild(d.createTextNode(' 구미야는 방문 수와 어떤 풀이가 읽히는지만 익명으로 보려고 Google Analytics 4를 씁니다. 이름·생년월일·질문 내용은 보내지 않습니다. 동의해야 통계 스크립트가 켜지고, 거부해도 모든 풀이는 그대로 동작합니다. '));
    var link = d.createElement('a');
    link.className = 'cc-link';
    link.setAttribute('href', basePath() + 'privacy.html');
    link.textContent = '자세히';
    text.appendChild(link);

    var actions = d.createElement('div');
    actions.className = 'cc-actions';
    var yes = d.createElement('button');
    yes.type = 'button';
    yes.className = 'cc-btn cc-yes';
    yes.setAttribute('data-consent', 'granted');
    yes.textContent = '동의';
    var no = d.createElement('button');
    no.type = 'button';
    no.className = 'cc-btn cc-no';
    no.setAttribute('data-consent', 'denied');
    no.textContent = '거부';
    actions.appendChild(yes);
    actions.appendChild(no);

    box.appendChild(text);
    box.appendChild(actions);
    d.body.appendChild(box);

    box.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-consent]') : null;
      if (!btn) return;
      e.preventDefault();
      setConsent(btn.getAttribute('data-consent'));
    });
    return box;
  }

  /** 동의/거부 저장 · 동의하면 그 자리에서 gtag 를 켜고, 거부하면 끈 채로 둔다 */
  function setConsent(value) {
    var v = value === 'granted' ? 'granted' : (value === 'denied' ? 'denied' : 'unknown');
    writeConsent(v);
    state.consent = v;
    hideBanner();
    state.checked = false;
    init();
    return v;
  }

  function openConsentBanner() {
    state.consent = readConsent();
    return showBanner();
  }

  function init() {
    if (state.checked) return state.enabled;
    state.checked = true;
    var id = resolveId();
    if (!id) { state.reason = 'no_measurement_id'; return false; }
    if (!isValidId(id)) { state.reason = 'invalid_measurement_id'; warn('측정 ID 형식이 아닙니다: ' + id); return false; }
    if (cfg.respectDoNotTrack && dntOn()) { state.reason = 'do_not_track'; return false; }
    if (!doc() || !doc().head) { state.reason = 'no_document'; return false; }
    // 동의 전에는 스크립트를 불러오지 않는다. 미동의면 배너를 띄우고, 거부면 조용히 둔다.
    var consent = readConsent();
    state.consent = consent;
    if (consent !== 'granted') {
      state.reason = consent === 'denied' ? 'consent_denied' : 'consent_required';
      if (consent === 'unknown') showBanner();
      return false;
    }
    hideBanner();
    state.id = id.toUpperCase();
    state.enabled = true;
    state.reason = 'enabled';
    installGtag(state.id);
    return true;
  }

  function getQueue() {
    return queue.map(function (e) {
      var copy = {};
      Object.keys(e.params).forEach(function (k) { copy[k] = e.params[k]; });
      return { name: e.name, params: copy, at: e.at };
    });
  }

  function getState() {
    return {
      version: VERSION,
      enabled: state.enabled,
      measurementId: state.id,
      reason: state.reason,
      consent: state.consent,
      banner: !!(doc() && doc().getElementById && doc().getElementById(BANNER_ID)),
      sent: state.sent,
      skipped: state.skipped,
      rejected: state.rejected,
      queued: queue.length,
      respectDoNotTrack: cfg.respectDoNotTrack
    };
  }

  /** 이벤트 이름까지 확인하는 테스트·디버그용 조회 */
  function eventsOf(name) {
    return getQueue().filter(function (e) { return e.name === name; });
  }

  root.GumiyaAnalytics = {
    version: VERSION,
    track: track,
    init: init,
    refresh: function () { state.checked = false; return init(); },
    getQueue: getQueue,
    getState: getState,
    eventsOf: eventsOf,
    isValidId: isValidId,
    safeLocation: safeLocation,
    consent: function () { return readConsent(); },
    setConsent: setConsent,
    openConsentBanner: openConsentBanner,
    consentKey: CONSENT_KEY,
    allowedParams: function () { return Object.keys(PARAMS); }
  };

  function bindSettingsLinks() {
    var d = doc();
    if (!d || !d.addEventListener) return;
    d.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-cookie-settings]') : null;
      if (!t) return;
      e.preventDefault();
      openConsentBanner();
    });
  }

  setupConfig();
  bindSettingsLinks();
  init();
})(typeof window !== 'undefined' ? window : this);
