/**
 * /api/restore-purchase — Vercel (Node serverless)
 * 이 파일은 functions/api/restore-purchase.js 를 그대로 변환한 것이다. 규칙을 고칠 때는 양쪽을 함께 고친다.
 * ---------------------------------------------------------------------------
 * 구매 복원(복원 코드 검증 / 이메일·연락처 + 주문번호 조회 / 데모 구매 기록 저장)
 *
 * POST { action: 'restore', code }
 * → { ok:true, restored:true, purchase:{ orderNo, productId, themeId, themes, amount, issuedAt }, restoreCode }
 *   | { ok:false, error:'invalid_code' }
 *
 * POST { action: 'lookup', contact, orderNo }
 * → { ok:true, purchase, restoreCode } | { ok:false, error:'not_found' | 'bad_contact' | 'bad_request' }
 *
 * POST { action: 'save', restoreCode, buyerContact?, orderNo?, paymentId?, ... }
 * → { ok:true, saved:true, purchase, restoreCode } | { ok:false, error }
 *
 * · 복원 코드는 HMAC-SHA256 서명 토큰(GMY-…)이다. 서명 비밀은 env.RESTORE_SECRET(없으면 폴백 시크릿).
 * · env.GUMIYA_KV 가 있으면 구매 내역·연락처 해시 조회 인덱스·990원 사용 여부를 KV 에 영속 저장하고,
 *   없으면 같은 규칙을 인메모리(globalThis 공유 저장소)로 수행한다.
 * · 이메일/연락처는 SHA-256 해시만 저장하며 원문은 저장하지 않는다.
 * · api/restore-purchase.js (Vercel)와 같은 규칙을 유지한다.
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
const RATE_HITS = new Map();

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

function rateLimited(ip) {
  if (!ip) return false;
  const now = Date.now();
  let e = RATE_HITS.get(ip);
  if (!e || now > e.reset) { RATE_HITS.set(ip, { count: 1, reset: now + 60000 }); return false; }
  e.count++;
  if (RATE_HITS.size > 2000) {
    for (const [k, v] of RATE_HITS) if (now > v.reset) RATE_HITS.delete(k);
  }
  return e.count > 120;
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

async function findPurchaseByLookup(env, contactHash, orderNo) {
  let id = LOOKUP_INDEX.get(contactHash + ':' + orderNo) || await kvGet(env, 'lookup:' + contactHash + ':' + orderNo);
  if (id && typeof id === 'object') id = id.orderNo || id.id || '';
  if (id) {
    const rec = PURCHASES.get(id) || await kvGet(env, 'purchase:' + id);
    if (rec) return rec;
  }
  for (const r of PURCHASES.values()) {
    if (r && r.orderNo === orderNo && r.contactHash === contactHash) return r;
  }
  const direct = await kvGet(env, 'purchase:' + orderNo);
  if (direct && direct.contactHash === contactHash) return direct;
  return null;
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

function demoChecksum(body) {
  return fnv1aHex('GMY-CHK1:' + body);
}

function parseRestoreCode(code) {
  const raw = String(code || '').trim();
  if (raw.length < 16 || raw.length > 600) return null;
  const dot = raw.lastIndexOf('.');
  if (dot < 0) return null;
  const body = raw.slice(0, dot), sig = raw.slice(dot + 1);
  if (body.indexOf('GMY-') !== 0 || !/^[A-Za-z0-9_-]+$/.test(sig)) return null;
  let payload;
  try { payload = JSON.parse(b64urlDecode(body.slice(4))); } catch (e) { return null; }
  if (!payload || typeof payload !== 'object' || payload.v !== 1) return null;
  if (!/^[A-Za-z0-9._:-]{4,80}$/.test(String(payload.p || ''))) return null;
  if (!PRICES[payload.k]) return null;
  if (typeof payload.a !== 'number' || !Number.isFinite(payload.a) || payload.a < 0) return null;
  if (!Number.isFinite(Number(payload.i))) return null;
  if (payload.t != null && payload.t !== '' && !PRICES[payload.t]) return null;
  if (payload.t && PAID_IDS.indexOf(payload.t) < 0) return null;
  if (payload.th != null) {
    if (!Array.isArray(payload.th) || payload.th.length > 20) return null;
    for (let i = 0; i < payload.th.length; i++) {
      if (!PRICES[payload.th[i] || ''] || PAID_IDS.indexOf(payload.th[i]) < 0) return null;
    }
  }
  return { body: body, sig: sig, payload: payload };
}

async function verifyRestoreCode(env, code) {
  const parsed = parseRestoreCode(code);
  if (!parsed) return null;
  const expect = await hmacSign(restoreSecret(env), parsed.body);
  if (parsed.sig.length === expect.length && parsed.sig === expect) return parsed.payload;
  // 데모(체크섬) 코드 — 서버에 RESTORE_SECRET 이 설정되지 않은 시험 배포에서만 허용한다.
  if (parsed.sig.length === 8 && parsed.sig === demoChecksum(parsed.body) && parsed.payload.d === 1 && !(env && env.RESTORE_SECRET)) {
    return parsed.payload;
  }
  return null;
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

function publicPurchase(record) {
  return {
    orderNo: record.orderNo,
    productId: record.productId,
    themeId: record.themeId || '',
    themes: Array.isArray(record.themes) ? record.themes.slice(0, 20) : [],
    amount: record.amount,
    issuedAt: record.issuedAt || 0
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

async function restoreAction(env, body) {
  const code = String((body && (body.code || body.restoreCode)) || '').trim().slice(0, 600);
  const payload = await verifyRestoreCode(env, code);
  if (!payload) return json({ ok: false, error: 'invalid_code' }, 400);
  const record = purchaseFromPayload(payload);
  record.restoreCode = code;
  const stored = PURCHASES.get(record.orderNo) || await kvGet(env, 'purchase:' + record.orderNo);
  if (stored && stored.productId === record.productId) {
    if ((!record.themes || !record.themes.length) && Array.isArray(stored.themes)) record.themes = stored.themes;
    if (stored.issuedAt) record.issuedAt = stored.issuedAt;
  }
  return json({ ok: true, restored: true, purchase: publicPurchase(record), restoreCode: code });
}

async function lookupAction(env, body) {
  const rawContact = String((body && (body.contact || body.buyerContact)) || '').trim().slice(0, 120);
  const orderNo = String((body && (body.orderNo || body.order || body.paymentId)) || '').trim().slice(0, 120);
  if (!rawContact || !orderNo) return json({ ok: false, error: 'bad_request' }, 400);
  if (!/^[A-Za-z0-9._:-]{4,120}$/.test(orderNo)) return json({ ok: false, error: 'bad_request' }, 400);
  const contact = normalizeContact(rawContact);
  if (!contact) return json({ ok: false, error: 'bad_contact' }, 400);
  const hash = await hashContact(contact);
  const rec = await findPurchaseByLookup(env, hash, orderNo);
  if (!rec) return json({ ok: false, error: 'not_found' }, 404);
  return json({ ok: true, purchase: publicPurchase(rec), restoreCode: rec.restoreCode || '' });
}

async function saveAction(env, body) {
  const code = String((body && (body.restoreCode || body.code)) || '').trim().slice(0, 600);
  const payload = await verifyRestoreCode(env, code);
  if (!payload) return json({ ok: false, error: 'invalid_code' }, 400);
  const rawContact = String((body && (body.buyerContact || body.contact)) || '').trim().slice(0, 120);
  const contact = rawContact ? normalizeContact(rawContact) : '';
  if (rawContact && !contact) return json({ ok: false, error: 'bad_contact' }, 400);
  const contactHash = contact ? await hashContact(contact) : '';
  const orderNo = payload.p;
  if (payload.k === 'first_990' && contactHash) {
    const usedBy = await first990UsedBy(env, contactHash);
    if (usedBy && usedBy !== orderNo) return json({ ok: false, error: 'already_used_first_990' }, 409);
  }
  const record = purchaseFromPayload(payload);
  record.restoreCode = code;
  if (contactHash) record.contactHash = contactHash;
  const existing = PURCHASES.get(orderNo) || await kvGet(env, 'purchase:' + orderNo);
  if (existing) {
    if ((!record.themes || !record.themes.length) && Array.isArray(existing.themes)) record.themes = existing.themes;
    if (!record.contactHash && existing.contactHash) record.contactHash = existing.contactHash;
  }
  await storePurchase(env, record, record.contactHash || '');
  if (payload.k === 'first_990' && (record.contactHash || contactHash)) await markFirst990Used(env, record.contactHash || contactHash, orderNo);
  return json({ ok: true, saved: true, purchase: publicPurchase(record), restoreCode: code });
}

async function onRequestPost(context) {
  const env = (context && context.env) || {};
  const request = (context && context.request) || {};
  const headers = request.headers || {};
  const origin = headerOf(headers, 'origin');
  if (origin && !originAllowed(origin, requestHost(context || {}), env)) {
    return json({ ok: false, error: 'forbidden_origin' }, 403, { 'Allow': 'POST, OPTIONS' });
  }
  const ip = headerOf(headers, 'cf-connecting-ip') || headerOf(headers, 'x-real-ip') || headerOf(headers, 'x-forwarded-for');
  if (rateLimited(ip)) return json({ ok: false, error: 'rate_limited' }, 429);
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
  if (!body || typeof body !== 'object') return json({ ok: false, error: 'bad_request' }, 400);
  let action = String(body.action || '').trim().toLowerCase();
  if (!action) {
    if (body.code || body.restoreCode) {
      action = (body.buyerContact || body.contact) ? 'save' : 'restore';
    } else if ((body.contact || body.buyerContact) && (body.orderNo || body.order || body.paymentId)) {
      action = 'lookup';
    }
  }
  if (action === 'restore') return restoreAction(env, body);
  if (action === 'lookup') return lookupAction(env, body);
  if (action === 'save') return saveAction(env, body);
  return json({ ok: false, error: 'bad_request' }, 400);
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
