/**
 * 자산·경로·중복·BGM 무결성 감사 테스트 (의존성 없음)
 *  - index.html / js / css / columns의 모든 assets/ 참조 실재
 *  - 20개 테마 이미지 고유성(중복 0), PNG 640×800 · WebP 800×1000
 *  - 신당 히어로 이미지 예외 크기(640×960)
 *  - shrine-bgm.mp3 프레임 무결성·길이·용량
 * 실행: node tools/test-assets.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'js', 'content.js'));

let pass = 0, fail = 0; const fails = [];
function ok(name, cond, detail) { if (cond) pass++; else { fail++; fails.push(name + (detail ? ' — ' + detail : '')); } }
function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/^(node_modules|\.git)$/.test(e.name)) walk(p, out); }
    else out.push(p);
  });
  return out;
}
function sha(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function pngDim(file) {
  const b = fs.readFileSync(file);
  if (b.slice(1, 4).toString() !== 'PNG') return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}
function jpegDim(file) {
  const b = fs.readFileSync(file);
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    }
    const len = b.readUInt16BE(i + 2);
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}
function webpDim(file) {
  const b = fs.readFileSync(file);
  if (b.slice(0, 4).toString() !== 'RIFF' || b.slice(8, 12).toString() !== 'WEBP') return null;
  if (b.slice(12, 16).toString() === 'VP8 ') {
    return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  }
  return null;
}

/* 1. 참조 경로 */
const files = walk(ROOT, []).filter((p) => /\.(html|js|css)$/.test(p) && !p.includes(path.sep + 'tools' + path.sep));
const missing = [], checked = new Set();
files.forEach((f) => {
  const s = fs.readFileSync(f, 'utf8');
  const re = /assets\/[A-Za-z0-9_./-]+/g; let m;
  while ((m = re.exec(s))) {
    const rel = m[0].replace(/[.,;:)\'"]+$/, '');
    checked.add(rel);
    if (!fs.existsSync(path.join(ROOT, rel))) missing.push(path.relative(ROOT, f) + ' → ' + rel);
  }
});
ok('assets 참조 실재 (' + checked.size + '종)', missing.length === 0, missing.slice(0, 5).join(', '));

/* 2. 테마 이미지 고유성·쌍 존재·크기 */
const imgIds = Array.from(new Set(C.themes.map((t) => t.img)));
ok('테마 이미지 ID 20종(고유)', imgIds.length === 20, String(imgIds.length));
const hashes = new Map(); let dupImg = 0, badPng = [], badWebp = [], missPair = [];
imgIds.forEach((id) => {
  const png = path.join(ROOT, 'assets', id + '.png');
  const webp = path.join(ROOT, 'assets', 'webp', id + '.webp');
  if (!fs.existsSync(png) || !fs.existsSync(webp)) { missPair.push(id); return; }
  const d1 = pngDim(png), d2 = webpDim(webp);
  if (!d1 || d1.w !== 640 || d1.h !== 800) badPng.push(id + ':' + JSON.stringify(d1));
  if (!d2 || d2.w !== 800 || d2.h !== 1000) badWebp.push(id + ':' + JSON.stringify(d2));
  const h1 = sha(fs.readFileSync(png)), h2 = sha(fs.readFileSync(webp));
  if (hashes.has(h1)) dupImg++; else hashes.set(h1, id);
  if (hashes.has(h2)) dupImg++; else hashes.set(h2, id);
});
ok('테마 PNG/WebP 쌍 누락 0', missPair.length === 0, missPair.join(','));
ok('테마 PNG 640×800 전부', badPng.length === 0, badPng.slice(0, 4).join(', '));
ok('테마 WebP 800×1000 전부', badWebp.length === 0, badWebp.slice(0, 4).join(', '));
ok('테마 이미지 해시 중복 0', dupImg === 0, String(dupImg));
/* 2-b. 로고·파비콘 에셋 무결성 (2026-12-21) */
ok('로고 심볼/워드마크 PNG(RGBA 투명) 존재', (function () {
  const a = fs.readFileSync(path.join(ROOT, 'assets/logo/symbol.png')), b = fs.readFileSync(path.join(ROOT, 'assets/logo/wordmark.png'));
  return a.slice(1, 4).toString() === 'PNG' && b.slice(1, 4).toString() === 'PNG' && a[25] === 6 && b[25] === 6 &&
    pngDim(path.join(ROOT, 'assets/logo/symbol.png')).w === 280 && pngDim(path.join(ROOT, 'assets/logo/wordmark.png')).h === 117;
})());
ok('파비콘 PNG 크기: 32×32 · 16×16 · 192×192', JSON.stringify(pngDim(path.join(ROOT, 'assets/logo/favicon-32x32.png'))) === '{"w":32,"h":32}' &&
  JSON.stringify(pngDim(path.join(ROOT, 'assets/logo/favicon-16x16.png'))) === '{"w":16,"h":16}' &&
  JSON.stringify(pngDim(path.join(ROOT, 'assets/logo/favicon-192x192.png'))) === '{"w":192,"h":192}');
ok('애플 터치 아이콘 180×180 (루트·assets 동일)', JSON.stringify(pngDim(path.join(ROOT, 'assets/logo/apple-touch-icon.png'))) === '{"w":180,"h":180}' &&
  sha(fs.readFileSync(path.join(ROOT, 'apple-touch-icon.png'))) === sha(fs.readFileSync(path.join(ROOT, 'assets/logo/apple-touch-icon.png'))));
ok('favicon.ico ICO 헤더(00 00 01 00) + 16/32/48 3종', (function () {
  const b = fs.readFileSync(path.join(ROOT, 'favicon.ico'));
  return b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 && b.readUInt16LE(4) === 3;
})());
const heroWebp = webpDim(path.join(ROOT, 'assets/webp/hero-gumiho.webp'));
const heroPng = pngDim(path.join(ROOT, 'assets/hero-gumiho.png'));
ok('히어로 이미지 존재·정상 크기', !!heroWebp && heroWebp.w === 640 && heroWebp.h === 960 && !!heroPng && heroPng.w === 667 && heroPng.h === 1000,
  JSON.stringify([heroWebp, heroPng]));

/* 2-a. OG 이미지(.jpg 1200×630) + HTML 메타 교체 */
{
  const ogFile = path.join(ROOT, 'assets/og-gumiya.jpg');
  const ogExists = fs.existsSync(ogFile);
  const ogDim = ogExists ? jpegDim(ogFile) : null;
  const ogSize = ogExists ? fs.statSync(ogFile).size : 0;
  ok('assets/og-gumiya.jpg 존재 · JPEG 1200×630', !!ogDim && ogDim.w === 1200 && ogDim.h === 630, JSON.stringify(ogDim));
  ok('og-gumiya.jpg 용량 1.5MB 이하', ogSize > 5000 && ogSize < 1.5 * 1024 * 1024, String(ogSize));
  const htmlPages = ['index.html', 'go.html', 'columns.html', 'terms.html', 'privacy.html'].concat(
    fs.readdirSync(path.join(ROOT, 'columns')).filter((f) => /\.html$/.test(f)).map((f) => 'columns/' + f));
  const badOg = [], badTw = [], missingOg = [], hostMismatch = [];
  htmlPages.forEach((p) => {
    const s = fs.readFileSync(path.join(ROOT, p), 'utf8');
    if (!/property="og:image" content="https:\/\/[^"\/]+\/assets\/og-gumiya\.jpg"/.test(s)) missingOg.push(p);
    // og:image 호스트는 canonical 호스트와 같아야 한다(도메인 교체 시 한 곳만 바뀌는 사고 방지)
    const og = (s.match(/property="og:image" content="([^"]+)"/) || [])[1] || '';
    const can = (s.match(/rel="canonical" href="([^"]+)"/) || [])[1] || '';
    if (og && can) {
      try {
        if (new URL(og).origin !== new URL(can).origin) hostMismatch.push(p);
      } catch (e) { hostMismatch.push(p); }
    }
    if (/property="og:image"[^>]*\.webp/.test(s)) badOg.push(p);
    if (/name="twitter:image"[^>]*\.webp/.test(s)) badTw.push(p);
    if (p === 'index.html' || p === 'terms.html')
      if (!/name="twitter:image" content="https:\/\/[^"\/]+\/assets\/og-gumiya\.jpg"/.test(s)) badTw.push(p);
  });
  ok(htmlPages.length + '개 HTML 페이지 og:image → og-gumiya.jpg 교체', htmlPages.length === 30 && missingOg.length === 0, missingOg.join(', '));
  ok('og:image 호스트 = canonical 호스트', hostMismatch.length === 0, hostMismatch.join(', '));
  ok('og:image / twitter:image 에 .webp 잔존 없음', badOg.length === 0 && badTw.length === 0, badOg.concat(badTw).join(', '));
  const ogIndex = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  ok('index.html OG 1200×630·jpeg 메타', /og:image:width" content="1200"/.test(ogIndex) && /og:image:height" content="630"/.test(ogIndex) && /og:image:type" content="image\/jpeg"/.test(ogIndex));
}

/* 2-b. 맛보기 티저 블러 페이드 CSS (다크 배경 대응) */
const cssText = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
ok('티저 블러 페이드 CSS(.teaser-blur) 존재', /\.teaser-blur\s*\{[^}]*mask-image/.test(cssText) && /\.teaser-blur\s*\{[^}]*filter:\s*blur/.test(cssText));
ok('티저 잠금 패널 다크 배경 CSS(.teaser-lock) 존재', /\.teaser-lock\s*\{[^}]*background[^}]*#0e0a12/.test(cssText));
ok('375px 넘침 방지에 티저·Q&A 맛보기 포함', /\.teaser-lead,\s*\.teaser-lock-note,\s*\.qa-teaser-a/.test(cssText.replace(/\n/g, ' ')));
ok('375px 넘침 방지에 복원 코드·입력 배지·결제 배지 포함', /\.bc-text,\s*\.rc-note,\s*\.rc-code[\s\S]*?overflow-wrap:\s*anywhere/.test(cssText));
ok('375px box-sizing border-box·복원 입력 필드 폭 100%', /^\s*\*\s*\{\s*box-sizing:\s*border-box;\s*\}/m.test(cssText) && /\.restore-section input\s*\{[^}]*width:\s*100%/.test(cssText));

/* 3. GA4 이용 통계 모듈 (의존성 없이 로드·PII 차단 검사) */
{
  const analyticsFile = path.join(ROOT, 'js', 'analytics.js');
  const exists = fs.existsSync(analyticsFile);
  const size = exists ? fs.statSync(analyticsFile).size : 0;
  ok('js/analytics.js 존재 · 24KB 이하', exists && size > 2000 && size < 24 * 1024, String(size));
  let A = null;
  try { A = require(analyticsFile).GumiyaAnalytics; } catch (e) { A = null; }
  ok('analytics.js 로드 후 GumiyaAnalytics API 노출', !!A && typeof A.track === 'function' && typeof A.getQueue === 'function' && typeof A.getState === 'function');
  ok('GA4 측정 ID 형식 검사', !!A && A.isValidId('G-XXXXXXXXXX') === true && A.isValidId('G-ABC12345') === true &&
    A.isValidId('') === false && A.isValidId('UA-1234-1') === false && A.isValidId('G-') === false);
  const analyticsSrc = exists ? fs.readFileSync(analyticsFile, 'utf8') : '';
  ok('GA4 기본 측정 ID = G-QRGS64DT8Y', /measurementId:\s*'G-QRGS64DT8Y'/.test(analyticsSrc));
  // Node에는 document가 없으므로 켜지지 않고 no_document로 멈춘다(브라우저에서만 켜짐)
  ok('문서 없는 환경에서는 켜지지 않음(no_document)', !!A && A.getState().enabled === false && A.getState().reason === 'no_document',
    A && JSON.stringify(A.getState()));
  const piiGuarded = A ? (A.track('saju_calculate', { name: '홍길동', email: 'a@b.co', phone: '010-4643-0092', birth_date: '1993-10-22' }), A.getQueue().slice(-1)[0]) : null;
  ok('이름·이메일·연락처·생년월일 파라미터 전부 차단', !!piiGuarded && Object.keys(piiGuarded.params).length === 0, JSON.stringify(piiGuarded && piiGuarded.params));
  const kept = A ? (A.track('theme_open', { theme_id: 'yeomra', is_free: false, price: 990, currency: 'krw', method: 'copy' }), A.getQueue().slice(-1)[0]) : null;
  ok('허용 퍼널 파라미터는 그대로 기록', !!kept && kept.params.theme_id === 'yeomra' && kept.params.is_free === false &&
    kept.params.price === 990 && kept.params.currency === 'KRW' && kept.params.method === 'copy', JSON.stringify(kept && kept.params));
  const piiValue = A ? (A.track('theme_open', { theme_id: 'a@b.co' }), A.getQueue().slice(-1)[0]) : null;
  ok('값에 이메일·날짜가 섞이면 버림', !!piiValue && piiValue.params.theme_id === undefined, JSON.stringify(piiValue && piiValue.params));
  ok('GA4 이벤트 이름 규칙 위반 거부', !!A && A.track('Bad Event', {}) === false && A.track('', {}) === false && A.track('page_view', {}) === false);
  if (A) for (let i = 0; i < 260; i++) A.track('theme_open', { theme_id: 't' + i });
  ok('이벤트 큐 상한 200 유지', !!A && A.getQueue().length === 200, String(A && A.getQueue().length));
  const src = exists ? fs.readFileSync(analyticsFile, 'utf8') : '';
  ok('생년월일 딥링크 page_location 제거 · 익명화 IP', /anonymize_ip:\s*true/.test(src) && /KEEP_QUERY/.test(src) && /page_location/.test(src));
}

/* 3-b. BGM MP3 무결성 */
const mp3 = fs.readFileSync(path.join(ROOT, 'assets', 'shrine-bgm.mp3'));
let pos = 0;
if (mp3.slice(0, 3).toString() === 'ID3') {
  const size = ((mp3[6] & 0x7f) << 21) | ((mp3[7] & 0x7f) << 14) | ((mp3[8] & 0x7f) << 7) | (mp3[9] & 0x7f);
  pos = 10 + size;
}
const BR = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
let frames = 0, dur = 0, badBytes = 0;
while (pos + 4 <= mp3.length) {
  const h = mp3.readUInt32BE(pos);
  if (((h >> 21) & 0x7ff) !== 0x7ff) { badBytes++; pos++; continue; }
  const ver = (h >> 19) & 3, layer = (h >> 17) & 3, br = (h >> 12) & 15, sr = (h >> 10) & 3, pad = (h >> 9) & 1;
  if (ver !== 3 || layer !== 1 || br === 0 || br === 15 || sr > 2) { badBytes++; pos++; continue; }
  const srHz = [44100, 48000, 32000][sr];
  const flen = Math.floor(144 * BR[br] * 1000 / srHz) + pad;
  if (flen <= 0 || pos + flen > mp3.length) break;
  frames++; dur += 1152 / srHz; pos += flen;
}
ok('BGM MP3 크기 3MB 이하', mp3.length > 10000 && mp3.length < 3 * 1024 * 1024, String(mp3.length));
ok('BGM MP3 프레임 무결성(깨진 바이트 0)', frames > 100 && badBytes === 0 && pos === mp3.length, frames + ' frames / bad ' + badBytes + ' / end ' + pos);
ok('BGM MP3 길이 15~35초', dur >= 15 && dur <= 35, dur.toFixed(2) + 's');

console.log('');
if (fails.length) { console.log('실패:'); fails.forEach((f) => console.log('  ✗ ' + f)); }
console.log(`결과: ${pass} 통과 / ${fail} 실패 · 파일 참조 ${checked.size}종 · 이미지 ${imgIds.length * 2 + 2}개 · BGM ${frames}프레임 ${dur.toFixed(2)}초 ${(mp3.length / 1024).toFixed(0)}KB`);
process.exit(fail ? 1 : 0);
