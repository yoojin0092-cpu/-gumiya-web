/**
 * /api/verify-payment — Vercel (Node serverless)
 * 이 파일은 functions/api/verify-payment.js 를 그대로 변환한 것이다. 규칙을 고칠 때는 양쪽을 함께 고친다.
 * ---------------------------------------------------------------------------
 * POST { paymentId, productId, themeId?, themes?, buyerContact? }
 * → { ok:true, productId, themeId, amount, paymentId, orderNo, restoreCode, themes }
 *   | { ok:false, error }
 *
 * · productId: 유료 테마 ID(단건 정가) | 'first_990'(첫 체험 990원 · themeId 필수) | 'pass_5' | 'pass_all'
 *   (구버전처럼 productId 없이 themeId 만 와도 단건 정가로 처리한다)
 * · 금액은 클라이언트가 보낸 값을 쓰지 않고 아래 PRICES 의 상품 가격과 대조한다.
 * · PORTONE_API_SECRET 이 없으면 503 not_configured (데모 모드에서는 호출되지 않는다).
 * · PortOne V2 결제 조회: GET https://api.portone.io/payments/{paymentId}
 *   Authorization: PortOne {PORTONE_API_SECRET}
 * · env.GUMIYA_KV 가 바인딩되면 paymentId 1회용 기록 · 구매 내역 · 연락처 해시 기준 990원 사용 여부를
 *   KV 에 영속 저장한다. 바인딩이 없으면 같은 규칙을 인메모리(globalThis 공유 저장소)로 수행한다.
 * · buyerContact(이메일/연락처)가 오면 해시(SHA-256)만 저장하고, 같은 연락처의 first_990 재사용을
 *   409 already_used_first_990 으로 차단한다.
 * · 결제 확인 후 HMAC 서명 복원 코드(GMY-…)와 주문번호(paymentId)를 발급한다.
 * · api/verify-payment.js (Vercel)와 같은 규칙을 유지한다.
 */
const PRICES = {
  reunion: 8900,
  compat: 7900,
  crush: 6900,
  wealth: 8900,
  biz: 7900,
  lucky: 6900,
  'shaman-m': 6900,
  family: 7900,
  life: 8900,
  bead: 7900,
  'exorcist-f': 9900,
  'exorcist-m': 9900,
  'shaman-f': 9900,
  'reaper-f': 7900,
  'reaper-m': 7900,
  yeomra: 9900,
  seun: 7900,
  skinship: 9900,
  tojeong: 8900,
  // 단건 외 상품 — 첫 체험 990원(1인 1회, 클라이언트 구매 이력 0건일 때) · 묶음 패스
  first_990: 990,
  pass_5: 14900,
  pass_all: 29900
};

const MAX_BODY_BYTES = 4000;
const FALLBACK_RESTORE_SECRET = 'gumiya-restore-fallback-2026-v1-6c1f2a9b';
// 인스턴스가 여러 개인 서버리스에서도 같은 프로세스 안에서는 메모리 기록을 공유한다.
// 실서비스에서는 env.GUMIYA_KV(Cloudflare KV 등)를 바인딩해 영속 저장한다.
const STORE = (globalThis.__GUMIYA_PAY_STORE__ = globalThis.__GUMIYA_PAY_STORE__ || {
  usedPayments: new Map(),
  purchases: new Map(),
  lookup: new Map(),
  first990: new Map()
});
const USED_PAYMENTS = STORE.usedPayments;
const PURCHASES = STORE.purchases;
const LOOKUP_INDEX = STORE.lookup;
const FIRST_990_USED = STORE.first990;
const PAID_IDS = Object.keys(PRICES).filter((k) => k !== 'first_990' && k !== 'pass_5' && k !== 'pass_all');

function json(body, status, extra) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  };
  if (extra) Object.keys(extra).forEach((k) => { headers[k] = extra[k]; });
  return new Response(JSON.stringify(body), { status: status || 200, headers: headers });
}

function headerOf(headers, name) {
  if (!headers) return '';
  try {
    if (typeof headers.get === 'function') return String(headers.get(name) || '');
    return String(headers[name] || headers[String(name).toLowerCase()] || '');
  } catch (e) { return ''; }
}

function originAllowed(origin, host, env) {
  if (!origin) return true;
  let o;
  try { o = new URL(origin); } catch (e) { return false; }
  if (o.protocol !== 'https:' && o.protocol !== 'http:') return false;
  if (host && o.host === host) return true;
  const list = String((env && env.ALLOWED_ORIGINS) || '').split(',').map((x) => x.trim()).filter(Boolean);
  return list.indexOf(origin) >= 0;
}

function requestHost(context) {
  const h = headerOf(context && context.request && context.request.headers, 'host');
  if (h) return h;
  try { return new URL(context.request.url).host; } catch (e) { return ''; }
}

/* ---------------- 저장소 (KV 또는 인메모리) ---------------- */
function kvOf(env) {
  const kv = env && env.GUMIYA_KV;
  return kv && typeof kv.get === 'function' && typeof kv.put === 'function' ? kv : null;
}

async function kvGet(env, key) {
  const kv = kvOf(env);
  if (!kv) return null;
  try {
    const raw = await kv.get(key);
    if (raw == null) return null;
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (e) { return null; }
}

async function kvPut(env, key, value, ttlSeconds) {
  const kv = kvOf(env);
  if (!kv) return false;
  try {
    const opts = ttlSeconds ? { expirationTtl: ttlSeconds } : undefined;
    await kv.put(key, JSON.stringify(value), opts);
    return true;
  } catch (e) { return false; }
}

function pruneUsed(now) {
  if (USED_PAYMENTS.size > 2000) {
    for (const [k, v] of USED_PAYMENTS) if (now - v > 24 * 60 * 60 * 1000) USED_PAYMENTS.delete(k);
  }
}

function markUsed(paymentId) {
  const now = Date.now();
  USED_PAYMENTS.set(paymentId, now);
  pruneUsed(now);
}

async function paymentUsed(env, paymentId) {
  if (USED_PAYMENTS.has(paymentId)) return true;
  const rec = await kvGet(env, 'used:' + paymentId);
  return !!rec;
}

async function markUsedPersistent(env, paymentId) {
  markUsed(paymentId);
  await kvPut(env, 'used:' + paymentId, { at: Date.now() }, 60 * 60 * 24 * 30);
}

async function first990UsedBy(env, contactHash) {
  if (!contactHash) return null;
  if (FIRST_990_USED.has(contactHash)) return FIRST_990_USED.get(contactHash);
  const rec = await kvGet(env, 'first990:' + contactHash);
  return rec ? (rec.orderNo || '1') : null;
}

async function markFirst990Used(env, contactHash, orderNo) {
  if (!contactHash) return;
  FIRST_990_USED.set(contactHash, orderNo);
  await kvPut(env, 'first990:' + contactHash, { orderNo: orderNo, at: Date.now() }, 60 * 60 * 24 * 365);
}

async function storePurchase(env, record, contactHash) {
  if (!record || !record.orderNo) return false;
  if (contactHash) record.contactHash = contactHash;
  PURCHASES.set(record.orderNo, record);
  await kvPut(env, 'purchase:' + record.orderNo, record, 60 * 60 * 24 * 365);
  if (contactHash) {
    LOOKUP_INDEX.set(contactHash + ':' + record.orderNo, record.orderNo);
    await kvPut(env, 'lookup:' + contactHash + ':' + record.orderNo, record.orderNo, 60 * 60 * 24 * 365);
  }
  return true;
}

/* ---------------- 연락처 해시 ---------------- */
function normalizeContact(raw) {
  const c = String(raw == null ? '' : raw).trim().toLowerCase();
  if (!c || c.length > 100) return '';
  if (c.indexOf('@') >= 0) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c) ? c : '';
  }
  const digits = c.replace(/[\s().-]/g, '');
  if (!/^\+?\d{9,15}$/.test(digits)) return '';
  return digits.replace(/^\+82/, '0');
}

async function hashContact(contact) {
  const enc = new TextEncoder();
  const buf = await crypto.subtle.digest('SHA-256', enc.encode('gumiya-contact-v1|' + contact));
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
  return out;
}

/* ---------------- HMAC 복원 코드 ---------------- */
function utf8Binary(str) {
  if (typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(String(str));
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }
  return unescape(encodeURIComponent(String(str)));
}

function b64urlEncode(str) {
  const b = btoa(utf8Binary(str));
  return b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function b64urlDecode(s) {
  let b = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  while (b.length % 4) b += '=';
  const bin = atob(b);
  if (typeof TextDecoder !== 'undefined') {
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return decodeURIComponent(escape(bin));
}

function bytesToB64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function restoreSecret(env) {
  return String((env && env.RESTORE_SECRET) || FALLBACK_RESTORE_SECRET);
}

async function hmacSign(secret, msg) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return bytesToB64url(new Uint8Array(sig)).slice(0, 22);
}

function fnv1aHex(str) {
  let h = 0x811c9dc5;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  let hex = (h >>> 0).toString(16);
  while (hex.length < 8) hex = '0' + hex;
  return hex;
}

async function makeRestoreCode(env, payload) {
  const body = 'GMY-' + b64urlEncode(JSON.stringify(payload));
  const sig = await hmacSign(restoreSecret(env), body);
  return body + '.' + sig;
}

function purchaseFromPayload(payload) {
  return {
    orderNo: payload.p,
    productId: payload.k,
    themeId: payload.t || '',
    themes: Array.isArray(payload.th) ? payload.th.slice(0, 20) : [],
    amount: payload.a,
    issuedAt: Number(payload.i) || 0,
    demo: payload.d === 1
  };
}

function sanitizeThemes(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (let i = 0; i < arr.length && out.length < 5; i++) {
    const id = String(arr[i] || '').slice(0, 40);
    if (PRICES[id] && PAID_IDS.indexOf(id) >= 0 && out.indexOf(id) < 0) out.push(id);
  }
  return out;
}

async function onRequestPost(context) {
  const env = (context && context.env) || {};
  const request = (context && context.request) || {};
  const headers = request.headers || {};
  const origin = headerOf(headers, 'origin');
  if (origin && !originAllowed(origin, requestHost(context || {}), env)) {
    return json({ ok: false, error: 'forbidden_origin' }, 403, { 'Allow': 'POST, OPTIONS' });
  }
  const secret = env.PORTONE_API_SECRET;
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ ok: false, error: 'bad_request' }, 400);
  }
  let rawLen = 0;
  try { rawLen = JSON.stringify(body || {}).length; } catch (e) { rawLen = MAX_BODY_BYTES + 1; }
  const clen = Number(headerOf(headers, 'content-length') || 0);
  if (rawLen > MAX_BODY_BYTES || (Number.isFinite(clen) && clen > MAX_BODY_BYTES)) {
    return json({ ok: false, error: 'payload_too_large' }, 413);
  }
  const paymentId = String((body && body.paymentId) || '').slice(0, 120);
  const themeId = String((body && body.themeId) || '').slice(0, 40);
  const productId = String((body && (body.productId || body.themeId)) || '').slice(0, 40);
  if (!paymentId || !/^[A-Za-z0-9._:-]+$/.test(paymentId) || !productId) return json({ ok: false, error: 'bad_request' }, 400);
  const isFirst = productId === 'first_990';
  const isPass = productId === 'pass_5' || productId === 'pass_all';
  const price = PRICES[productId];
  if (!price) return json({ ok: false, error: 'bad_request' }, 400);
  // 첫 체험 990원은 실제 유료 테마 하나에만 허용한다(무료 테마·패스로 우회 불가). themeId 필수.
  if (isFirst && (!themeId || themeId === 'first_990' || !PRICES[themeId] || themeId === 'pass_5' || themeId === 'pass_all')) {
    return json({ ok: false, error: 'bad_request' }, 400);
  }
  // 단건 결제는 productId 가 곧 테마 ID 이며, themeId 가 함께 오면 같아야 한다.
  if (!isFirst && !isPass && themeId && themeId !== productId) {
    return json({ ok: false, error: 'bad_request' }, 400);
  }
  // 5테마 패스는 선택한 테마 5개(선택)를 함께 받을 수 있다. 오면 유료 테마 5개인지 확인한다.
  const rawThemes = body && body.themes;
  let themes = [];
  if (rawThemes != null) {
    if (!Array.isArray(rawThemes) || rawThemes.length > 5) return json({ ok: false, error: 'bad_request' }, 400);
    themes = sanitizeThemes(rawThemes);
    if (themes.length !== rawThemes.length || (themes.length > 0 && themes.length !== 5)) {
      return json({ ok: false, error: 'bad_request' }, 400);
    }
    if (themes.length && productId !== 'pass_5') return json({ ok: false, error: 'bad_request' }, 400);
  }
  // 구매 복원용 연락처(이메일/휴대전화) — 선택. 해시만 저장한다.
  const rawContact = body && body.buyerContact != null ? String(body.buyerContact).trim().slice(0, 120) : '';
  const contact = rawContact ? normalizeContact(rawContact) : '';
  if (rawContact && !contact) return json({ ok: false, error: 'bad_contact' }, 400);
  const contactHash = contact ? await hashContact(contact) : '';
  if (!secret) return json({ ok: false, error: 'not_configured' }, 503);
  if (await paymentUsed(env, paymentId)) return json({ ok: false, error: 'already_used' }, 409);
  // 같은 연락처로 첫 체험 990원을 이미 썼으면 차단한다.
  if (isFirst && contactHash) {
    const usedBy = await first990UsedBy(env, contactHash);
    if (usedBy) return json({ ok: false, error: 'already_used_first_990' }, 409);
  }

  let res;
  try {
    res = await fetch('https://api.portone.io/payments/' + encodeURIComponent(paymentId), {
      headers: { 'Authorization': 'PortOne ' + secret, 'Content-Type': 'application/json' }
    });
  } catch (e) {
    return json({ ok: false, error: 'upstream' }, 502);
  }
  if (!res.ok) {
    return json({ ok: false, error: res.status === 404 ? 'not_found' : 'upstream' }, res.status === 404 ? 404 : 502);
  }

  let data;
  try { data = await res.json(); } catch (e) { return json({ ok: false, error: 'upstream' }, 502); }

  const status = data && data.status;
  const total = data && data.amount && Number(data.amount.total);
  const paid = data && data.amount && data.amount.paid != null ? Number(data.amount.paid) : total;
  if (status !== 'PAID') return json({ ok: false, error: 'not_paid', status: status || null }, 402);
  // 금액은 '이상'이 아니라 상품 가격과 정확히 같아야 한다 — 다른 상품 결제를 돌려 쓰는 것을 막는다.
  if (!Number.isFinite(total) || !Number.isFinite(paid) || total !== price || paid < price) {
    return json({ ok: false, error: 'amount_mismatch', paid: Number.isFinite(total) ? total : 0, expected: price }, 402);
  }
  if (data && data.currency && String(data.currency).toUpperCase() !== 'KRW') {
    return json({ ok: false, error: 'currency_mismatch' }, 402);
  }
  // PortOne 결제에 심어 둔 customData(productId·themeId)도 대조한다.
  let cd = data && data.customData != null ? data.customData : null;
  if (typeof cd === 'string') { try { cd = JSON.parse(cd); } catch (e) { cd = null; } }
  if (cd && typeof cd === 'object') {
    if (cd.productId && String(cd.productId) !== productId) {
      return json({ ok: false, error: 'product_mismatch' }, 402);
    }
    const cdTheme = isPass ? productId : (isFirst ? themeId : productId);
    if (cd.themeId && String(cd.themeId) !== cdTheme) {
      return json({ ok: false, error: 'theme_mismatch' }, 402);
    }
    if (!themes.length && productId === 'pass_5' && Array.isArray(cd.themes)) {
      themes = sanitizeThemes(cd.themes);
    }
  }
  const now = Date.now();
  await markUsedPersistent(env, paymentId);
  const resolvedThemeId = (isFirst || !isPass) ? (themeId || productId) : productId;
  const payload = {
    v: 1,
    p: paymentId,
    k: productId,
    t: (isFirst || !isPass) ? resolvedThemeId : '',
    a: total,
    i: now
  };
  if (isPass && themes.length) payload.th = themes;
  const restoreCode = await makeRestoreCode(env, payload);
  const record = purchaseFromPayload(payload);
  record.paymentId = paymentId;
  record.restoreCode = restoreCode;
  await storePurchase(env, record, contactHash);
  if (isFirst && contactHash) await markFirst990Used(env, contactHash, paymentId);
  return json({
    ok: true,
    productId: productId,
    themeId: resolvedThemeId,
    amount: total,
    paymentId: paymentId,
    orderNo: paymentId,
    restoreCode: restoreCode,
    themes: payload.th || []
  });
}

async function onRequestGet() {
  return json({ ok: false, error: 'method_not_allowed' }, 405, { 'Allow': 'POST, OPTIONS' });
}

async function onRequestOptions(context) {
  const c = context || {};
  const env = c.env || {};
  const request = c.request || {};
  const origin = headerOf(request.headers, 'origin');
  if (origin && !originAllowed(origin, requestHost(c), env)) {
    return new Response(null, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(null, {
    status: 204,
    headers: { 'Allow': 'POST, OPTIONS', 'Cache-Control': 'no-store' }
  });
}


/* ---------------- Vercel 어댑터 ---------------- */
module.exports = async function handler(req, res) {
  var method = String(req.method || 'POST').toUpperCase();
  if (method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.setHeader('Cache-Control', 'no-store');
    res.status(204).end();
    return;
  }
  if (method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.setHeader('Cache-Control', 'no-store');
    res.status(405).json({ ok: false, error: 'method_not_allowed' });
    return;
  }
  try {
    var ctx = {
      request: {
        headers: {
          get: function (k) {
            var h = req.headers || {};
            var key = String(k).toLowerCase();
            if (h[key] != null) return h[key];
            for (var name in h) if (name.toLowerCase() === key) return h[name];
            return null;
          }
        },
        json: async function () {
          if (req.body && typeof req.body === 'object') return req.body;
          return JSON.parse(typeof req.body === 'string' && req.body ? req.body : '{}');
        }
      },
      env: process.env
    };
    var r = await onRequestPost(ctx);
    var body = await r.text();
    res.status(r.status);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(body);
  } catch (e) {
    res.status(500).json({ ok: false, error: 'server' });
  }
};
