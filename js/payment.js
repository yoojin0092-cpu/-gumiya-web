/*!
 * payment.js — 구미야 결제 모듈 (GumiyaPay)
 * ---------------------------------------------------------------------------
 * · 실제 PG 없이도 전체 유료 흐름을 시험할 수 있는 '데모 모드'와
 *   PortOne V2 실결제 모드를 같은 코드로 처리한다.
 * · 결제 금액은 서버(/api/verify-payment)에서 상품 ID 기준으로 다시 검증한다.
 * · 의존성 없음. window.GumiyaPay 로 노출.
 *
 * 3단 가격 구조
 *   ① 첫 체험 990원 — 구매 이력(localStorage 열람권 0건)이 없는 사용자가 첫 유료 테마 1개를 열 때
 *   ② 단건 정가 6,900~9,900원 — 한 번 결제한 뒤부터는 정상 단가
 *   ③ 묶음 패스 — 5테마 패스 14,900원 / 전체 자유 패스 29,900원
 *
 * 실결제를 켜려면 아래 PORTONE_STORE_ID / PORTONE_CHANNEL_KEY 를 채우거나,
 * 배포 페이지에서 window.GUMIYA_PAY_CONFIG 로 덮어쓴다.
 */
(function (root) {
  'use strict';

  var CONFIG = {
    // ── PortOne V2 (권장) ──────────────────────────────────────────────
    PORTONE_STORE_ID: '',      // 예: 'store-1a2b3c4d-....'
    PORTONE_CHANNEL_KEY: '',   // 예: 'channel-key-....' (카드·간편결제 채널)
    // ── 토스페이먼츠 직접 연동 (선택, 서버 주문 생성 필요) ─────────────
    TOSS_CLIENT_KEY: '',       // 예: 'test_ck_...' / 'live_ck_...'
    // ── 공통 ──────────────────────────────────────────────────────────
    VERIFY_ENDPOINT: '/api/verify-payment',
    RESTORE_ENDPOINT: '/api/restore-purchase',
    TERMS_URL: 'terms.html',
    PRIVACY_URL: 'privacy.html',
    DEMO: null                 // true/false 강제. null이면 키 유무로 자동 판단
  };

  // 배포 페이지에서 공개 설정(store/channel key)만 덮어쓸 수 있다 — API 시크릿은 절대 넣지 않는다.
  if (root && root.GUMIYA_PAY_CONFIG && typeof root.GUMIYA_PAY_CONFIG === 'object') {
    ['PORTONE_STORE_ID', 'PORTONE_CHANNEL_KEY', 'TOSS_CLIENT_KEY', 'DEMO'].forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(root.GUMIYA_PAY_CONFIG, k)) CONFIG[k] = root.GUMIYA_PAY_CONFIG[k];
    });
  }
  // 결제 확인 주소·약관 주소는 같은 사이트의 상대 경로만 허용한다.
  if (typeof CONFIG.VERIFY_ENDPOINT !== 'string' || CONFIG.VERIFY_ENDPOINT.charAt(0) !== '/' || CONFIG.VERIFY_ENDPOINT.charAt(1) === '/') {
    CONFIG.VERIFY_ENDPOINT = '/api/verify-payment';
  }
  if (typeof CONFIG.RESTORE_ENDPOINT !== 'string' || CONFIG.RESTORE_ENDPOINT.charAt(0) !== '/' || CONFIG.RESTORE_ENDPOINT.charAt(1) === '/') {
    CONFIG.RESTORE_ENDPOINT = '/api/restore-purchase';
  }
  if (typeof CONFIG.TERMS_URL !== 'string' || !/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/.test(CONFIG.TERMS_URL)) {
    CONFIG.TERMS_URL = 'terms.html';
  }
  if (typeof CONFIG.PRIVACY_URL !== 'string' || !/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/.test(CONFIG.PRIVACY_URL)) {
    CONFIG.PRIVACY_URL = 'privacy.html';
  }

  var UNLOCK_KEY = 'gumiya_unlocks_v1';
  var PURCHASE_KEY = 'gumiya_purchases_v1';
  var RESTORE_PREFIX = 'GMY-';
  var RESTORE_CHK_SALT = 'GMY-CHK1:';
  var SDK_URL = 'https://cdn.portone.io/v2/browser-sdk.js';

  // 가격 상수 — api/verify-payment.js · functions/api/verify-payment.js 의 PRICES 와 일치시킨다.
  var FIRST_PRICE = 990;
  var PASS_PRICES = { pass_5: 14900, pass_all: 29900 };
  var PASS_POPULAR = ['reunion', 'compat', 'skinship', 'wealth', 'tojeong'];

  var state = {
    method: 'card',
    product: null,
    plan: 'single',        // 'single' | 'pass_5' | 'pass_all'
    passThemes: [],
    onUnlocked: null,
    onCancel: null,
    onEdit: null,
    birthInfo: null,
    contact: '',
    busy: false
  };
  var el = {};
  var rel = {};

  function assign(target) {
    for (var i = 1; i < arguments.length; i++) {
      var src = arguments[i];
      if (!src) continue;
      for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) target[k] = src[k];
    }
    return target;
  }

  function configure(cfg) {
    assign(CONFIG, cfg || {});
    return provider();
  }

  /** 오픈 단계 스위치 — js/launch-config.js 의 GUMIYA_LAUNCH_CONFIG.preLaunchFreeMode
      true 이면 사업자등록 전 단계로 보고 결제창을 열지 않는다 (무료 공개 모드). */
  function launchConfig() {
    var c = null;
    try { c = root.GUMIYA_LAUNCH_CONFIG; } catch (e) { c = null; }
    if ((!c || typeof c !== 'object') && typeof globalThis !== 'undefined') {
      c = globalThis.GUMIYA_LAUNCH_CONFIG || null;
    }
    return (c && typeof c === 'object') ? c : {};
  }

  function isPreLaunchFree() { return launchConfig().preLaunchFreeMode === true; }

  function provider() {
    if (CONFIG.DEMO === true) return 'demo';
    if (CONFIG.PORTONE_STORE_ID && CONFIG.PORTONE_CHANNEL_KEY) return 'portone';
    if (CONFIG.TOSS_CLIENT_KEY) return 'toss';
    if (CONFIG.DEMO === false) return 'portone'; // 키 없이 강제 → 결제 시 안내
    return 'demo';
  }

  function isDemo() { return provider() === 'demo'; }

  function priceOf(v) {
    if (typeof v === 'number') return Math.max(0, Math.round(v));
    var n = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    return n ? parseInt(n, 10) : 0;
  }

  function won(n) {
    var s = String(Math.max(0, Math.round(+n || 0)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /** GA4 전환 이벤트 — 분석 모듈이 없거나 꺼져 있으면 조용히 넘어긴다 (개인정보는 보내지 않는다) */
  function trackEvent(name, params) {
    var a = root.GumiyaAnalytics;
    if (!a || typeof a.track !== 'function') return false;
    try { return a.track(name, params); } catch (e) { return false; }
  }

  /* ---------------- 복원 코드 (데모 체크섬 / 서버 HMAC) ---------------- */
  function utf8Binary(str) {
    if (typeof TextEncoder !== 'undefined') {
      var bytes = new TextEncoder().encode(String(str));
      var s = '';
      for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      return s;
    }
    return unescape(encodeURIComponent(String(str)));
  }

  function b64urlEncode(str) {
    return btoa(utf8Binary(str)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function b64urlDecode(s) {
    var b = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    var bin = atob(b);
    if (typeof TextDecoder !== 'undefined') {
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    return decodeURIComponent(escape(bin));
  }

  function fnv1aHex(str) {
    var h = 0x811c9dc5;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    var hex = (h >>> 0).toString(16);
    while (hex.length < 8) hex = '0' + hex;
    return hex;
  }

  /** 데모 결제용 자체 체크섬 복원 코드 — 서버의 HMAC 서명 코드와 같은 형식(GMY-…)이다 */
  function issueLocalRestoreCode(opts) {
    var o = opts || {};
    var payload = {
      v: 1,
      p: String(o.orderNo || o.paymentId || ''),
      k: String(o.productId || ''),
      t: String(o.themeId || ''),
      a: Math.max(0, Math.round(+o.amount || 0)),
      i: Number(o.issuedAt) || Date.now(),
      d: 1
    };
    if (Array.isArray(o.themes) && o.themes.length) payload.th = o.themes.slice(0, 20);
    var body = RESTORE_PREFIX + b64urlEncode(JSON.stringify(payload));
    return body + '.' + fnv1aHex(RESTORE_CHK_SALT + body);
  }

  function parseLocalRestoreCode(code) {
    var raw = String(code || '').trim();
    if (raw.length < 16 || raw.length > 600) return null;
    var dot = raw.lastIndexOf('.');
    if (dot < 0) return null;
    var body = raw.slice(0, dot), sig = raw.slice(dot + 1);
    if (body.indexOf(RESTORE_PREFIX) !== 0) return null;
    if (!/^[0-9a-f]{8}$/.test(sig)) return null;
    if (fnv1aHex(RESTORE_CHK_SALT + body) !== sig) return null;
    var payload;
    try { payload = JSON.parse(b64urlDecode(body.slice(RESTORE_PREFIX.length))); } catch (e) { return null; }
    if (!payload || typeof payload !== 'object' || payload.v !== 1) return null;
    if (!payload.p || !payload.k || typeof payload.k !== 'string') return null;
    if (typeof payload.a !== 'number' || !isFinite(payload.a) || payload.a < 0) return null;
    return payload;
  }

  /** 유효한 복원 코드 형식인지(서버 검증 전 최소 확인) */
  function looksLikeRestoreCode(code) {
    var raw = String(code || '').trim();
    return raw.length >= 16 && raw.length <= 600 && raw.indexOf(RESTORE_PREFIX) === 0 && raw.lastIndexOf('.') > 0;
  }

  /* ---------------- 열람권 저장 (localStorage) ---------------- */
  function readUnlocks() {
    try {
      var o = JSON.parse(root.localStorage.getItem(UNLOCK_KEY) || '{}');
      return o && typeof o === 'object' ? o : {};
    } catch (e) { return {}; }
  }

  /** 저장된 구매 이력 수(단건 테마·패스 포함). 0건이면 첫 체험 990원 대상 */
  function purchaseCount() {
    var o = readUnlocks();
    var n = 0;
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) n++;
    return n;
  }

  function hasPurchased() { return purchaseCount() > 0; }

  /** 첫 체험 990원 대상인지 — localStorage 구매 이력이 한 건도 없을 때만 */
  function isFirstEligible() { return !hasPurchased(); }

  /** 이 기기에 저장된 구매 영수증 목록(복원 코드 포함) — 최신순 */
  function readPurchases() {
    try {
      var a = JSON.parse(root.localStorage.getItem(PURCHASE_KEY) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }

  function savePurchaseReceipt(receipt) {
    if (!receipt || !receipt.restoreCode || !receipt.orderNo) return false;
    try {
      var list = readPurchases().filter(function (x) { return x && x.orderNo !== receipt.orderNo; });
      list.unshift(receipt);
      root.localStorage.setItem(PURCHASE_KEY, JSON.stringify(list.slice(0, 20)));
      return true;
    } catch (e) { return false; }
  }

  /** 이메일/연락처를 입력한 경우 구매 기록을 서버에 저장한다 (실패해도 결제/열람권에는 영향 없음) */
  function syncPurchaseReceipt(receipt, contact) {
    if (!receipt || !contact || typeof root.fetch !== 'function') return;
    try {
      var payload = {
        action: 'save',
        orderNo: receipt.orderNo,
        paymentId: receipt.orderNo,
        productId: receipt.productId,
        themeId: receipt.themeId || '',
        themes: receipt.themes || [],
        plan: receipt.plan || 'single',
        amount: receipt.amount,
        buyerContact: contact,
        restoreCode: receipt.restoreCode,
        demo: provider() === 'demo'
      };
      root.fetch(CONFIG.RESTORE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify(payload)
      }).then(function (r) { return r && r.json ? r.json().catch(function () { return null; }) : null; })
        .catch(function () { return null; });
    } catch (e) {}
  }

  function hasPassAll() {
    var o = readUnlocks();
    return !!(o.pass_all && o.pass_all.themeId === 'pass_all');
  }

  function isUnlocked(productId) {
    if (!productId) return false;
    if (hasPassAll()) return true;
    var o = readUnlocks();
    return !!(o[productId] && o[productId].themeId === productId);
  }

  function unlock(productId, info) {
    if (!productId) return false;
    var o = readUnlocks();
    o[productId] = assign({
      themeId: productId,
      at: Date.now(),
      mode: provider()
    }, info || {});
    try { root.localStorage.setItem(UNLOCK_KEY, JSON.stringify(o)); } catch (e) { return false; }
    return true;
  }

  function forgot(productId) {
    var o = readUnlocks();
    delete o[productId];
    try { root.localStorage.setItem(UNLOCK_KEY, JSON.stringify(o)); } catch (e) {}
  }

  /** 유료 테마 목록(패스 선택용) — content.js 의 THEMES 를 읽는다 */
  function paidThemes() {
    var C = root && root.GumiyaContent;
    var list = (C && C.themes) || [];
    return list.filter(function (t) {
      return t && !t.free && t.id !== 'today' && priceOf(t.price) > 0;
    });
  }

  /** 5테마 패스 기본 선택 — 지금 보고 있는 테마 + 인기 5종(재회·궁합·속궁합·재물·토정비결) 순서로 5개 */
  function defaultPassThemes(themeId) {
    var ids = paidThemes().map(function (t) { return t.id; });
    var out = [];
    function add(id) {
      if (id && ids.indexOf(id) >= 0 && out.indexOf(id) < 0 && out.length < 5) out.push(id);
    }
    add(themeId);
    PASS_POPULAR.forEach(add);
    ids.forEach(add);
    return out;
  }

  /* ---------------- 가격 계산 ---------------- */
  function singlePrice() {
    if (!state.product) return 0;
    return state.product.firstEligible ? FIRST_PRICE : state.product.price;
  }

  function planPrice(plan) {
    if (plan === 'pass_5') return PASS_PRICES.pass_5;
    if (plan === 'pass_all') return PASS_PRICES.pass_all;
    return singlePrice();
  }

  function productIdFor(plan) {
    if (plan === 'pass_5') return 'pass_5';
    if (plan === 'pass_all') return 'pass_all';
    return state.product.firstEligible ? 'first_990' : state.product.id;
  }

  /* ---------------- 모달 ---------------- */
  function build() {
    if (el.overlay) return el.overlay;
    var overlay = document.createElement('div');
    overlay.className = 'pay-overlay';
    overlay.id = 'payOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'payTitle');
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="pay-sheet" role="document">' +
      '<button type="button" class="pay-close" id="payClose" aria-label="결제 창 닫기">×</button>' +
      '<div class="pay-birth" id="payBirth" hidden>' +
      '<span class="pb-k">입력 정보 확인</span>' +
      '<b class="pb-v" id="payBirthText"></b>' +
      '<button type="button" class="pb-edit" id="payEditBtn">정보 수정</button>' +
      '</div>' +
      '<p class="pay-kicker">구미야 유료 풀이</p>' +
      '<h2 class="pay-title" id="payTitle">상품명</h2>' +
      '<p class="pay-price"><b id="payAmount">0원</b><em id="payAmountNote">1회 결제 · 이 기기에 평생 보관</em></p>' +
      '<div class="pay-report" id="payReport">' +
      '<b>리포트 구성</b> 5개 장 상세 풀이 + AI 1:1 심층 질문 · 구매 복원 코드 즉시 발급' +
      '<span class="pr-sub"> (1장 나머지 + 2~5장 전체 풀이 · 1:1 자유 질문 포함)</span>' +
      '</div>' +
      '<div class="pay-plans" id="payPlans" role="radiogroup" aria-label="결제 옵션"></div>' +
      '<div class="pay-pass" id="payPassBox" hidden>' +
      '<p class="pay-pass-head">5테마 패스로 열 테마 <b id="payPassCount">0/5</b></p>' +
      '<div class="pay-pass-grid" id="payPassGrid"></div>' +
      '</div>' +
      '<ul class="pay-includes" id="payIncludes"></ul>' +
      '<div class="pay-contact">' +
      '<label for="payContact">이메일 또는 연락처 <em>선택 · 구매 복원 조회용</em></label>' +
      '<input type="text" id="payContact" maxlength="80" autocomplete="off" inputmode="email" placeholder="example@email.com 또는 01012345678" />' +
      '<p class="pay-contact-hint">입력하면 구매 기록을 서버에 암호화 해시로 저장해, 기기를 바꿔도 이메일·연락처와 주문번호로 찾을 수 있어요. 결제나 AI 해설에는 쓰지 않습니다.</p>' +
      '</div>' +
      '<div class="pay-methods" role="group" aria-label="결제 수단">' +
      '<button type="button" data-method="card" aria-pressed="true">신용·체크카드</button>' +
      '<button type="button" data-method="kakaopay" aria-pressed="false">카카오페이</button>' +
      '<button type="button" data-method="toss" aria-pressed="false">토스페이</button>' +
      '</div>' +
      '<p class="pay-policy">디지털 콘텐츠 환불 규정 — 결제 후 2~5장을 <b>열람하면 환불이 제한</b>됩니다. ' +
      '열람 전에는 결제일로부터 <b>7일 이내 전액 취소</b>할 수 있습니다. ' +
      '<a href="' + CONFIG.TERMS_URL + '#refund" target="_blank" rel="noopener">이용약관·환불·문의 안내</a> · ' + // terms.html#refund
      '<a href="' + CONFIG.PRIVACY_URL + '" target="_blank" rel="noopener">개인정보처리방침</a></p>' +
      '<p class="pay-policy">결제 확인 후 테마 ID·결제번호·금액은 이 기기의 브라우저 저장소에만 저장되며, AI 해설로는 전송되지 않습니다.</p>' +
      '<p class="pay-error" id="payError" role="alert"></p>' +
      '<button type="button" class="pay-cta" id="payCta">결제하기</button>' +
      '<button type="button" class="pay-restore-btn" id="payRestoreBtn">이미 결제하셨나요? 구매 복원하기</button>' +
      '<p class="pay-note" id="payNote"></p>' +
      '</div>';
    document.body.appendChild(overlay);

    el.overlay = overlay;
    el.sheet = overlay.querySelector('.pay-sheet');
    el.title = overlay.querySelector('#payTitle');
    el.amount = overlay.querySelector('#payAmount');
    el.amountNote = overlay.querySelector('#payAmountNote');
    el.plans = overlay.querySelector('#payPlans');
    el.passBox = overlay.querySelector('#payPassBox');
    el.passGrid = overlay.querySelector('#payPassGrid');
    el.passCount = overlay.querySelector('#payPassCount');
    el.includes = overlay.querySelector('#payIncludes');
    el.cta = overlay.querySelector('#payCta');
    el.note = overlay.querySelector('#payNote');
    el.error = overlay.querySelector('#payError');
    el.close = overlay.querySelector('#payClose');
    el.birth = overlay.querySelector('#payBirth');
    el.birthText = overlay.querySelector('#payBirthText');
    el.birthEdit = overlay.querySelector('#payEditBtn');
    el.contact = overlay.querySelector('#payContact');
    el.restoreBtn = overlay.querySelector('#payRestoreBtn');

    el.close.addEventListener('click', cancel);
    if (el.birthEdit) el.birthEdit.addEventListener('click', function () {
      close();
      if (state.onEdit) { try { state.onEdit(); } catch (e) {} }
    });
    if (el.restoreBtn) el.restoreBtn.addEventListener('click', function () {
      close();
      openRestore();
    });
    overlay.addEventListener('click', function (e) { if (e.target === overlay) cancel(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && el.overlay && !el.overlay.hidden) cancel();
    });
    el.overlay.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-method]') : null;
      if (b) {
        state.method = b.getAttribute('data-method');
        var btns = el.overlay.querySelectorAll('[data-method]');
        for (var i = 0; i < btns.length; i++) {
          btns[i].setAttribute('aria-pressed', String(btns[i] === b));
        }
        return;
      }
      var p = e.target.closest ? e.target.closest('[data-plan]') : null;
      if (p) { setPlan(p.getAttribute('data-plan')); return; }
      var t = e.target.closest ? e.target.closest('[data-pass-theme]') : null;
      if (t) { togglePassTheme(t.getAttribute('data-pass-theme')); return; }
    });
    el.cta.addEventListener('click', startPayment);
    return overlay;
  }

  function openCheckout(opts) {
    // 무료 공개 모드(사업자등록 전)에서는 유료 결제창을 열지 않는다.
    if (isPreLaunchFree()) {
      var msg = launchConfig().noticeText || '정식 오픈 준비 중 · 현재 모든 핵심 운세·만세력 무료 제공';
      notify(msg);
      trackEvent('pay_click', { ok: false, plan: 'prelaunch_free' });
      return false;
    }
    var o = opts || {};
    var p = provider();
    state.product = {
      id: o.productId,
      name: o.productName || '구미야 유료 풀이',
      price: priceOf(o.price),
      includes: o.includes || [],
      firstEligible: isFirstEligible()
    };
    state.onUnlocked = o.onUnlocked || null;
    state.onCancel = o.onCancel || null;
    state.onEdit = o.onEdit || null;
    state.birthInfo = o.birthInfo || null;
    state.contact = '';
    state.method = 'card';
    state.busy = false;
    state.plan = (o.initialPlan === 'pass_5' || o.initialPlan === 'pass_all') ? o.initialPlan : 'single';
    state.passThemes = defaultPassThemes(state.product.id);

    build();
    el.title.textContent = state.product.name;
    el.error.textContent = '';
    el.error.classList.remove('show');
    el.cta.disabled = false;
    if (el.birth && el.birthText) {
      var bi = state.birthInfo;
      if (bi && bi.oneLine) {
        el.birth.hidden = false;
        el.birthText.textContent = bi.oneLine;
        el.birthText.setAttribute('title', bi.oneLine);
      } else {
        el.birth.hidden = true;
        el.birthText.textContent = '';
      }
    }
    if (el.contact) el.contact.value = '';

    var btns = el.overlay.querySelectorAll('[data-method]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', String(btns[i].getAttribute('data-method') === 'card'));
    }

    if (p === 'demo') {
      el.cta.textContent = '테스트 결제 · 미리 열어보기';
      el.cta.setAttribute('data-mode', 'demo');
      el.note.textContent = '결제 키가 아직 설정되지 않아 실제 결제 없이 유료 풀이를 열어 봅니다. (데모 모드)';
    } else {
      el.cta.setAttribute('data-mode', p);
      el.note.textContent = p === 'toss'
        ? '토스페이먼츠 직접 연동은 서버 주문 생성이 필요합니다. README의 PortOne 채널 설정을 권장합니다.'
        : '결제 후 서버에서 금액과 상태를 다시 확인한 뒤 열립니다.';
    }

    syncCheckout();
    el.overlay.hidden = false;
    document.body.classList.add('pay-open');
    try { el.cta.focus(); } catch (e) {}
    return true;
  }

  function planLabel(plan) {
    if (plan === 'pass_5') return '5테마 패스';
    if (plan === 'pass_all') return '전체 자유 패스';
    return state.product && state.product.firstEligible ? '첫 체험 990원' : '이 테마만 단건';
  }

  function renderPlans() {
    var singleFirst = state.product.firstEligible;
    var singleDesc = singleFirst
      ? '정가 ' + won(state.product.price) + ' → 첫 테마 1개만 · 다음부터 정가'
      : '2~5장 전체 풀이 + 1:1 자유 질문 · 이 테마만';
    var cards = [
      { id: 'single', name: singleFirst ? '첫 체험 990원' : '이 테마만 단건', badge: singleFirst ? '1인 1회' : '', price: won(singlePrice()), desc: singleDesc },
      { id: 'pass_5', name: '5테마 패스', badge: '테마당 2,980원', price: won(PASS_PRICES.pass_5), desc: '원하는 유료 테마 5개 선택 잠금 · 인기 5종 기본 선택' },
      { id: 'pass_all', name: '전체 자유 패스', badge: '가장 이득', price: won(PASS_PRICES.pass_all), desc: '유료 19개 테마 전체 + AI 자유 질문 무제한' }
    ];
    el.plans.innerHTML = cards.map(function (c) {
      var on = state.plan === c.id;
      return '<button type="button" class="pay-plan' + (on ? ' is-on' : '') + '" data-plan="' + c.id + '" role="radio" aria-checked="' + String(on) + '">' +
        '<span class="pp-head"><b>' + esc(c.name) + '</b>' + (c.badge ? '<em>' + esc(c.badge) + '</em>' : '') + '</span>' +
        '<span class="pp-price">' + esc(c.price) + '</span>' +
        '<span class="pp-desc">' + esc(c.desc) + '</span>' +
        '</button>';
    }).join('');
  }

  function renderPassBox() {
    if (state.plan !== 'pass_5') { el.passBox.hidden = true; return; }
    el.passBox.hidden = false;
    el.passCount.textContent = state.passThemes.length + '/5';
    el.passGrid.innerHTML = paidThemes().map(function (t) {
      var on = state.passThemes.indexOf(t.id) >= 0;
      return '<button type="button" class="pay-pass-theme' + (on ? ' is-on' : '') + '" data-pass-theme="' + esc(t.id) + '" aria-pressed="' + String(on) + '">' +
        esc(t.title) + ' <small>' + esc(won(priceOf(t.price))) + '</small></button>';
    }).join('');
  }

  function includesFor(plan) {
    if (plan === 'pass_5') {
      return ['선택한 유료 테마 5개 · 2~5장 전체 풀이', '테마마다 1:1 자유 질문 열림', '원하는 테마로 언제든 바꿔 선택'];
    }
    if (plan === 'pass_all') {
      return ['유료 19개 테마 전체 · 2~5장 전체 풀이', 'AI 자유 질문 무제한', '새로 추가되는 유료 테마도 자동 열림'];
    }
    return state.product.includes;
  }

  function amountNoteFor(plan) {
    if (plan === 'pass_5') return '5개 테마 일괄 잠금 · 이 기기에 평생 보관';
    if (plan === 'pass_all') return '유료 19개 전체 + 자유 질문 무제한 · 이 기기에 평생 보관';
    if (state.product.firstEligible) return '첫 결제 1회 한정 · 정가 ' + won(state.product.price) + ' → 990원';
    return '1회 결제 · 이 기기에 평생 보관';
  }

  function syncCheckout() {
    renderPlans();
    renderPassBox();
    el.amount.textContent = won(planPrice(state.plan));
    el.amountNote.textContent = amountNoteFor(state.plan);
    el.includes.innerHTML = includesFor(state.plan).map(function (x) {
      return '<li>' + esc(x) + '</li>';
    }).join('');
    if (provider() !== 'demo') {
      el.cta.textContent = won(planPrice(state.plan)) + ' 결제하기';
    }
  }

  function setPlan(plan) {
    if (['single', 'pass_5', 'pass_all'].indexOf(plan) < 0) return;
    state.plan = plan;
    el.error.classList.remove('show');
    el.error.textContent = '';
    syncCheckout();
  }

  function togglePassTheme(id) {
    var i = state.passThemes.indexOf(id);
    if (i >= 0) {
      state.passThemes.splice(i, 1);
    } else if (state.passThemes.length >= 5) {
      el.error.textContent = '5테마 패스는 테마를 5개까지 고를 수 있어요. 하나를 해제한 뒤 고르세요.';
      el.error.classList.add('show');
      return;
    } else {
      state.passThemes.push(id);
    }
    el.error.classList.remove('show');
    el.error.textContent = '';
    syncCheckout();
  }

  function close() {
    if (!el.overlay) return;
    el.overlay.hidden = true;
    document.body.classList.remove('pay-open');
  }

  function cancel() {
    if (state.busy) return;
    close();
    if (state.onCancel) { try { state.onCancel(); } catch (e) {} }
  }

  function fail(msg) {
    if (!el.error) return;
    el.error.textContent = msg || '결제를 진행하지 못했습니다.';
    el.error.classList.add('show');
    state.busy = false;
    if (el.cta) el.cta.disabled = false;
  }

  /** 결제 완료(데모·실결제 공통) — 선택한 플랜에 따라 열람권과 구매 복원 코드를 저장한다 */
  function completePurchase(info) {
    var plan = state.plan;
    var orderNo = info.orderNo || info.paymentId;
    var codeOpts;
    if (plan === 'pass_all') {
      codeOpts = { orderNo: orderNo, productId: 'pass_all', themeId: '', themes: [], amount: info.amount };
    } else if (plan === 'pass_5') {
      codeOpts = { orderNo: orderNo, productId: 'pass_5', themeId: '', themes: state.passThemes.slice(0, 5), amount: info.amount };
    } else if (info.productId === 'first_990') {
      codeOpts = { orderNo: orderNo, productId: 'first_990', themeId: state.product.id, amount: info.amount };
    } else {
      codeOpts = { orderNo: orderNo, productId: state.product.id, themeId: state.product.id, amount: info.amount };
    }
    // 실결제는 서버가 HMAC 서명 코드를 발급한다. 데모(또는 서버 코드가 없을 때)는 같은 형식의 체크섬 코드를 만든다.
    var restoreCode = info.restoreCode || issueLocalRestoreCode(codeOpts);
    var base = {
      paymentId: info.paymentId,
      orderNo: orderNo,
      restoreCode: restoreCode,
      amount: info.amount,
      method: info.method,
      mode: provider(),
      productId: info.productId
    };
    if (info.demo) base.demo = true;

    var themes;
    if (plan === 'pass_all') {
      unlock('pass_all', assign({ price: PASS_PRICES.pass_all, passId: 'pass_all' }, base));
      themes = paidThemes().map(function (t) { return t.id; });
    } else if (plan === 'pass_5') {
      themes = state.passThemes.slice(0, 5);
      themes.forEach(function (id) {
        unlock(id, assign({ price: PASS_PRICES.pass_5, passId: 'pass_5' }, base));
      });
    } else {
      themes = [state.product.id];
      unlock(state.product.id, assign({ price: info.amount, first: !!state.product.firstEligible }, base));
    }

    var receipt = {
      orderNo: orderNo, restoreCode: restoreCode, productId: info.productId,
      themeId: plan === 'single' ? state.product.id : '', plan: plan,
      themes: themes, amount: info.amount, at: Date.now(), mode: provider()
    };
    savePurchaseReceipt(receipt);
    var contact = state.contact ? String(state.contact).trim() : '';
    if (contact) syncPurchaseReceipt(receipt, contact);

    var result = assign({ plan: plan, productId: info.productId, amount: info.amount, themes: themes, restoreCode: restoreCode, orderNo: orderNo }, info);
    state.busy = false;
    close();
    trackEvent('purchase_complete', {
      product_id: info.productId || productIdFor(plan),
      plan: plan,
      theme_id: state.product ? state.product.id : '',
      value: Number(info.amount) || 0,
      currency: 'KRW'
    });
    if (state.onUnlocked) { try { state.onUnlocked(state.product, result); } catch (e) {} }
  }

  function startPayment() {
    if (state.busy) return;
    var p = provider();
    el.error.classList.remove('show');
    if (state.plan === 'pass_5' && state.passThemes.length !== 5) {
      fail('5테마 패스는 유료 테마를 정확히 5개 선택해야 합니다. (' + state.passThemes.length + '/5)');
      return;
    }
    var rawContact = el.contact ? String(el.contact.value || '').trim() : '';
    if (rawContact) {
      var lc = rawContact.toLowerCase();
      var okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(lc);
      var okPhone = /^\+?[\d\s().-]{9,18}$/.test(rawContact);
      if (!okEmail && !okPhone) {
        fail('이메일 또는 연락처 형식을 확인해 주세요. 비워 두고 결제해도 됩니다.');
        return;
      }
    }
    state.contact = rawContact;
    var pid = productIdFor(state.plan);
    var amount = planPrice(state.plan);
    trackEvent('pay_click', {
      product_id: pid,
      plan: state.plan,
      theme_id: state.product ? state.product.id : '',
      price: amount
    });
    if (p === 'demo') {
      completePurchase({ paymentId: 'demo-' + Date.now(), amount: amount, method: state.method, demo: true, productId: pid });
      return;
    }
    state.busy = true;
    el.cta.disabled = true;
    if (p === 'toss') {
      fail('토스페이먼츠 직접 연동은 아직 준비 중입니다. PortOne 채널 키를 설정해 주세요.');
      return;
    }
    requestPortOne(pid, amount).catch(function (err) {
      fail((err && err.message) || '결제가 취소되었거나 실패했습니다.');
    });
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      if (root.PortOne) return resolve();
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('결제 모듈을 불러오지 못했습니다. 네트워크를 확인해 주세요.')); };
      document.head.appendChild(s);
    });
  }

  function payMethodOf() {
    if (state.method === 'card') return { payMethod: 'CARD' };
    return {
      payMethod: 'EASY_PAY',
      easyPay: { easyPayProvider: state.method === 'kakaopay' ? 'KAKAOPAY' : 'TOSSPAY' }
    };
  }

  function orderNameFor(plan) {
    if (plan === 'pass_5') return '구미야 5테마 패스';
    if (plan === 'pass_all') return '구미야 전체 자유 패스';
    return '구미야 ' + state.product.name + (state.product.firstEligible ? ' (첫 체험 990원)' : '');
  }

  function customDataFor(plan, pid) {
    if (plan === 'pass_5') return { productId: pid, themeId: 'pass_5', themes: state.passThemes.slice(0, 5) };
    if (plan === 'pass_all') return { productId: pid, themeId: 'pass_all' };
    return { productId: pid, themeId: state.product.id };
  }

  function requestPortOne(pid, amount) {
    return loadScript(SDK_URL).then(function () {
      if (!root.PortOne || !root.PortOne.requestPayment) {
        throw new Error('결제 모듈을 불러오지 못했습니다.');
      }
      var paymentId = 'gm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      var req = assign({
        storeId: CONFIG.PORTONE_STORE_ID,
        channelKey: CONFIG.PORTONE_CHANNEL_KEY,
        paymentId: paymentId,
        orderName: orderNameFor(state.plan),
        totalAmount: amount,
        currency: 'KRW',
        customData: customDataFor(state.plan, pid)
      }, payMethodOf());
      return root.PortOne.requestPayment(req).then(function (res) {
        if (!res || res.code) throw new Error((res && res.message) || '결제가 취소되었습니다.');
        return verify(res.paymentId || paymentId, pid).then(function (j) {
          if (!j || !j.ok) {
            if (j && j.error === 'already_used_first_990' && state.plan === 'single' && state.product.firstEligible) {
              state.product.firstEligible = false;
              state.busy = false;
              el.cta.disabled = false;
              syncCheckout();
              throw new Error('이미 이 이메일·연락처로 첫 체험 990원을 사용했어요. 정가(' + won(state.product.price) + ')로 바꿨으니 다시 결제해 주세요.');
            }
            throw new Error(verifyErrorText(j));
          }
          completePurchase({
            paymentId: res.paymentId || paymentId, amount: amount, method: state.method, productId: pid,
            restoreCode: j.restoreCode || '', orderNo: j.orderNo || res.paymentId || paymentId
          });
          return true;
        });
      });
    });
  }

  function verifyErrorText(j) {
    var e = j && j.error;
    if (e === 'already_used_first_990') return '이미 이 이메일·연락처로 첫 체험 990원을 사용했어요. 이메일을 지우고 정가로 다시 시도해 주세요.';
    if (e === 'already_used') return '이미 처리된 결제예요. 구매 복원으로 열어 보세요.';
    if (e === 'amount_mismatch') return '결제 금액이 상품 가격과 달라 열 수 없어요.';
    if (e === 'bad_contact') return '이메일 또는 연락처 형식을 확인해 주세요.';
    if (e === 'not_paid') return '결제가 아직 완료되지 않았어요.';
    return '결제 확인에 실패했습니다. 결제가 이뤄졌다면 고객센터로 알려 주세요.';
  }

  /** 서버에서 금액·결제 상태를 재확인 (클라이언트 금액은 신뢰하지 않는다) */
  function verify(paymentId, pid) {
    return new Promise(function (resolve) {
      if (!paymentId || typeof root.fetch !== 'function') return resolve(null);
      var payload = { paymentId: paymentId, productId: pid };
      if (pid === 'first_990') payload.themeId = state.product.id;
      if (pid === 'pass_5') payload.themes = state.passThemes.slice(0, 5);
      if (state.contact) payload.buyerContact = String(state.contact).trim();
      root.fetch(CONFIG.VERIFY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify(payload)
      }).then(function (r) {
        if (!r || typeof r.json !== 'function') return null;
        return r.json().catch(function () { return null; });
      })
        .then(function (j) {
          if (!j) return resolve(null);
          if (!j.ok) return resolve(j);
          var ok = j.productId === pid;
          if (ok && pid === 'first_990') ok = j.themeId === state.product.id;
          if (!ok) return resolve({ ok: false, error: 'verify_failed' });
          resolve(j);
        })
        .catch(function () { resolve(null); });
    });
  }

  /* ---------------- 구매 복원 (복원 코드 / 이메일+주문번호) ---------------- */
  function recordFromPayload(p) {
    var o = p || {};
    return {
      orderNo: o.p || o.orderNo || o.paymentId || '',
      productId: o.k || o.productId || '',
      themeId: o.t || o.themeId || '',
      themes: Array.isArray(o.th) ? o.th : (Array.isArray(o.themes) ? o.themes : []),
      amount: Number(o.a != null ? o.a : o.amount) || 0,
      issuedAt: Number(o.i != null ? o.i : o.issuedAt) || Date.now(),
      demo: o.d === 1 || !!o.demo,
      restoreCode: o.restoreCode || ''
    };
  }

  function applyRestore(record, restoreCode) {
    var rec = recordFromPayload(record);
    if (!rec.productId) return null;
    var code = restoreCode || rec.restoreCode || '';
    var orderNo = rec.orderNo || rec.paymentId || '';
    var at = Number(rec.issuedAt) || Date.now();
    var amount = Number(rec.amount) || 0;
    var base = {
      paymentId: orderNo, orderNo: orderNo, amount: amount, restoreCode: code,
      mode: rec.demo ? 'demo' : 'restore', productId: rec.productId, restored: true, at: at
    };
    var ids = [];
    var plan = 'single';
    if (rec.productId === 'pass_all') {
      plan = 'pass_all';
      unlock('pass_all', assign({ themeId: 'pass_all', price: PASS_PRICES.pass_all, passId: 'pass_all' }, base));
      ids = paidThemes().map(function (t) { return t.id; });
    } else if (rec.productId === 'pass_5') {
      plan = 'pass_5';
      var list = Array.isArray(rec.themes) ? rec.themes.slice(0, 5) : [];
      list.forEach(function (id) {
        if (paidThemes().some(function (t) { return t.id === id; })) {
          unlock(id, assign({ themeId: id, price: PASS_PRICES.pass_5, passId: 'pass_5' }, base));
          ids.push(id);
        }
      });
    } else if (rec.productId === 'first_990') {
      var tid = rec.themeId;
      if (!tid) return null;
      unlock(tid, assign({ themeId: tid, price: FIRST_PRICE, first: true }, base));
      ids = [tid];
    } else {
      var sid = rec.productId;
      var theme = paidThemes().filter(function (t) { return t.id === sid; })[0];
      var price = amount || (theme ? priceOf(theme.price) : 0);
      unlock(sid, assign({ themeId: sid, price: price }, base));
      ids = [sid];
    }
    if (!ids.length) return null;
    var result = { ok: true, plan: plan, orderNo: orderNo, productId: rec.productId, themeId: rec.themeId || '', themes: ids, restoreCode: code, amount: amount };
    savePurchaseReceipt({ orderNo: orderNo, restoreCode: code, productId: rec.productId, themeId: rec.themeId || '', plan: plan, themes: ids, amount: amount, at: at, mode: 'restore' });
    try {
      document.dispatchEvent(new CustomEvent('gumiya:restored', { detail: result }));
    } catch (e) {}
    return result;
  }

  function restoreFromCode(code) {
    return new Promise(function (resolve) {
      var raw = String(code || '').trim();
      if (!looksLikeRestoreCode(raw)) {
        resolve({ ok: false, message: '복원 코드를 확인해 주세요. GMY-로 시작하는 코드를 붙여넣어 주세요.' });
        return;
      }
      var localPayload = parseLocalRestoreCode(raw);
      function applyLocal() {
        if (!localPayload) {
          resolve({ ok: false, message: '복원 코드를 확인하지 못했어요. 코드를 다시 확인하거나 이메일·주문번호로 조회해 주세요.' });
          return;
        }
        var result = applyRestore(localPayload, raw);
        resolve(result ? { ok: true, result: result } : { ok: false, message: '복원 코드에 열람권 정보가 없어요.' });
      }
      if (typeof root.fetch !== 'function') { applyLocal(); return; }
      root.fetch(CONFIG.RESTORE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ action: 'restore', code: raw })
      }).then(function (r) {
        if (!r || typeof r.json !== 'function') return null;
        return r.json().then(function (j) { return { ok: r.ok, status: r.status, json: j }; }, function () { return null; });
      })
        .then(function (res) {
          if (!res || !res.json) { applyLocal(); return; }
          var j = res.json;
          if (j && j.ok && j.purchase) {
            var result = applyRestore(assign({ restoreCode: j.restoreCode || raw }, j.purchase), j.restoreCode || raw);
            resolve(result ? { ok: true, result: result } : { ok: false, message: '복원 코드에 열람권 정보가 없어요.' });
            return;
          }
          if (j && j.error === 'invalid_code') {
            resolve({ ok: false, message: '복원 코드가 올바르지 않거나 서명이 맞지 않아요. 코드를 다시 확인해 주세요.' });
            return;
          }
          applyLocal();
        })
        .catch(function () { applyLocal(); });
    });
  }

  function restoreByLookup(contact, orderNo) {
    return new Promise(function (resolve) {
      var c = String(contact || '').trim(), o = String(orderNo || '').trim();
      if (!c || !o) {
        resolve({ ok: false, message: '이메일 또는 연락처와 주문번호를 모두 입력해 주세요.' });
        return;
      }
      function localLookup() {
        var hit = readPurchases().filter(function (x) { return x && x.orderNo === o; })[0];
        if (!hit || !hit.restoreCode) {
          resolve({ ok: false, message: '구매 내역을 찾지 못했어요. 이메일·연락처와 주문번호를 확인하거나 복원 코드로 열어 주세요.' });
          return;
        }
        var payload = parseLocalRestoreCode(hit.restoreCode);
        if (!payload) {
          resolve({ ok: false, message: '서버 조회를 할 수 없는 환경이에요. 복원 코드를 직접 입력해 주세요.' });
          return;
        }
        var result = applyRestore(payload, hit.restoreCode);
        resolve(result ? { ok: true, result: result } : { ok: false, message: '구매 내역을 복원하지 못했어요.' });
      }
      if (typeof root.fetch !== 'function') { localLookup(); return; }
      root.fetch(CONFIG.RESTORE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ action: 'lookup', contact: c, orderNo: o })
      }).then(function (r) {
        if (!r || typeof r.json !== 'function') return null;
        return r.json().then(function (j) { return { ok: r.ok, status: r.status, json: j }; }, function () { return null; });
      })
        .then(function (res) {
          if (!res || !res.json) { localLookup(); return; }
          var j = res.json;
          if (j && j.ok && j.purchase) {
            var result = applyRestore(assign({}, j.purchase), j.restoreCode || '');
            resolve(result ? { ok: true, result: result } : { ok: false, message: '구매 정보를 복원하지 못했어요.' });
            return;
          }
          if (j && j.error === 'not_found') {
            resolve({ ok: false, message: '입력한 이메일·연락처와 주문번호로 구매 내역을 찾지 못했어요.' });
            return;
          }
          if (j && (j.error === 'bad_contact' || j.error === 'bad_request')) {
            resolve({ ok: false, message: '이메일·연락처 또는 주문번호 형식을 확인해 주세요.' });
            return;
          }
          localLookup();
        })
        .catch(function () { localLookup(); });
    });
  }

  function buildRestore() {
    if (rel.overlay) return rel.overlay;
    var overlay = document.createElement('div');
    overlay.className = 'pay-overlay restore-overlay';
    overlay.id = 'restoreOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'restoreTitle');
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="pay-sheet restore-sheet" role="document">' +
      '<button type="button" class="pay-close" id="restoreClose" aria-label="구매 복원 창 닫기">×</button>' +
      '<p class="pay-kicker">구매 복원</p>' +
      '<h2 class="pay-title" id="restoreTitle">이미 결제하셨나요?</h2>' +
      '<p class="restore-desc">결제할 때 발급된 <b>구매 복원 코드</b>를 넣거나, 이메일·연락처와 주문번호로 잠금 해제를 되살릴 수 있어요.</p>' +
      '<div class="restore-section">' +
      '<label for="restoreCodeInput">구매 복원 코드</label>' +
      '<input type="text" id="restoreCodeInput" maxlength="600" autocomplete="off" placeholder="GMY-…" />' +
      '<button type="button" class="pay-cta restore-btn" id="restoreCodeBtn">복원 코드로 열기</button>' +
      '</div>' +
      '<div class="restore-or"><span>또는</span></div>' +
      '<div class="restore-section">' +
      '<label for="restoreContactInput">이메일 또는 연락처</label>' +
      '<input type="text" id="restoreContactInput" maxlength="80" autocomplete="off" placeholder="결제할 때 적은 이메일·연락처" />' +
      '<label for="restoreOrderInput">주문번호 (결제번호)</label>' +
      '<input type="text" id="restoreOrderInput" maxlength="120" autocomplete="off" placeholder="예: gm-… 또는 demo-…" />' +
      '<button type="button" class="pay-cta restore-btn ghost" id="restoreLookupBtn">구매 내역 조회</button>' +
      '</div>' +
      '<p class="pay-error" id="restoreMsg" role="alert"></p>' +
      '<div class="restore-local" id="restoreLocal"></div>' +
      '</div>';
    document.body.appendChild(overlay);
    rel.overlay = overlay;
    rel.codeInput = overlay.querySelector('#restoreCodeInput');
    rel.contactInput = overlay.querySelector('#restoreContactInput');
    rel.orderInput = overlay.querySelector('#restoreOrderInput');
    rel.codeBtn = overlay.querySelector('#restoreCodeBtn');
    rel.lookupBtn = overlay.querySelector('#restoreLookupBtn');
    rel.msg = overlay.querySelector('#restoreMsg');
    rel.local = overlay.querySelector('#restoreLocal');
    rel.close = overlay.querySelector('#restoreClose');
    rel.close.addEventListener('click', closeRestore);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeRestore(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && rel.overlay && !rel.overlay.hidden) closeRestore();
    });
    rel.codeBtn.addEventListener('click', function () {
      runRestore(restoreFromCode(rel.codeInput.value), rel.codeBtn, 'code');
    });
    rel.lookupBtn.addEventListener('click', function () {
      runRestore(restoreByLookup(rel.contactInput.value, rel.orderInput.value), rel.lookupBtn, 'lookup');
    });
    rel.local.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-copy-restore]') : null;
      if (!b) return;
      copyText(b.getAttribute('data-copy-restore'), '복원 코드를 복사했어요.', '복원 코드를 길게 눌러 복사해 주세요.');
    });
    return overlay;
  }

  function setRestoreMsg(msg, isError) {
    if (!rel.msg) return;
    rel.msg.textContent = msg || '';
    rel.msg.classList.toggle('show', !!isError && !!msg);
  }

  function runRestore(promise, btn, method) {
    setRestoreMsg('', false);
    if (btn) { btn.disabled = true; }
    promise.then(function (res) {
      trackEvent('restore_action', { method: method || 'code', ok: !!(res && res.ok) });
      if (btn) btn.disabled = false;
      if (res && res.ok) {
        closeRestore();
        return;
      }
      setRestoreMsg((res && res.message) || '복원하지 못했어요.', true);
    }, function () {
      trackEvent('restore_action', { method: method || 'code', ok: false });
      if (btn) btn.disabled = false;
      setRestoreMsg('복원하지 못했어요. 잠시 후 다시 시도해 주세요.', true);
    });
  }

  function renderRestoreLocal() {
    if (!rel.local) return;
    var list = readPurchases().slice(0, 5);
    if (!list.length) { rel.local.innerHTML = ''; return; }
    rel.local.innerHTML = '<p class="restore-local-title">이 기기에 저장된 구매</p>' +
      list.map(function (x) {
        return '<div class="restore-local-item"><span>주문번호 ' + esc(x.orderNo || '') + '</span>' +
          '<code>' + esc(x.restoreCode || '') + '</code>' +
          '<button type="button" data-copy-restore="' + esc(x.restoreCode || '') + '">복사</button></div>';
      }).join('');
  }

  function openRestore() {
    buildRestore();
    setRestoreMsg('', false);
    renderRestoreLocal();
    if (rel.codeInput) rel.codeInput.value = '';
    if (rel.contactInput) rel.contactInput.value = '';
    if (rel.orderInput) rel.orderInput.value = '';
    if (rel.codeBtn) rel.codeBtn.disabled = false;
    if (rel.lookupBtn) rel.lookupBtn.disabled = false;
    rel.overlay.hidden = false;
    document.body.classList.add('pay-open');
    try { rel.codeInput.focus(); } catch (e) {}
    return true;
  }

  function closeRestore() {
    if (!rel.overlay) return;
    rel.overlay.hidden = true;
    if (!el.overlay || el.overlay.hidden) document.body.classList.remove('pay-open');
  }

  function notify(msg) {
    if (!msg) return;
    try { document.dispatchEvent(new CustomEvent('gumiya:toast', { detail: msg })); } catch (e) {}
  }

  function copyText(text, okMsg, failMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { notify(okMsg); }, function () { notify(failMsg); });
    } else {
      notify(failMsg);
    }
  }

  var api = {
    version: '2.0.0',
    config: CONFIG,
    configure: configure,
    provider: provider,
    isDemo: isDemo,
    priceOf: priceOf,
    won: won,
    openCheckout: openCheckout,
    close: close,
    openRestore: openRestore,
    closeRestore: closeRestore,
    restoreFromCode: restoreFromCode,
    restoreByLookup: restoreByLookup,
    issueLocalRestoreCode: issueLocalRestoreCode,
    parseLocalRestoreCode: parseLocalRestoreCode,
    applyRestore: applyRestore,
    purchases: readPurchases,
    isUnlocked: isUnlocked,
    unlocks: readUnlocks,
    isFirstEligible: isFirstEligible,
    isPreLaunchFree: isPreLaunchFree,
    hasPurchased: hasPurchased,
    hasPassAll: hasPassAll,
    paidThemes: paidThemes,
    firstPrice: FIRST_PRICE,
    passPrices: PASS_PRICES,
    passPopular: PASS_POPULAR
  };
  // unlock/forgot은 내부용으로만 둔다 — 콘솔에서 바로 열람권을 만들 수 있는 도구를 공개하지 않는다.
  // 다만 정적 사이트의 localStorage 잠금은 개발자도구로 직접 고칠 수 있는 소프트 게이트이며,
  // 진짜 보호는 서버 렌더링/서명된 열람권(아래 README 보안 한계)으로만 가능하다.
  root.GumiyaPay = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
