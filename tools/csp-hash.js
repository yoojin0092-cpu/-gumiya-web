/**
 * CSP 인라인 스크립트 SHA-256 해시 재생성
 *  - HTML 의 모든 인라인 <script> 본문(주석 제외)에서 해시를 계산해
 *    _headers 의 Content-Security-Policy script-src 에 있는 'sha256-...' 목록을 교체한다.
 *  - JSON-LD(type="application/ld+json")도 함께 포함한다. tools/test-security.js 와 같은 규칙.
 * 실행: node tools/csp-hash.js           (미리보기)
 *      node tools/csp-hash.js --write    (_headers 갱신)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) return;
      walk(p, out);
    } else if (/\.html$/.test(e.name)) out.push(p);
  });
  return out;
}

const hashes = new Set();
const files = walk(ROOT, []);
files.forEach((f) => {
  const html = fs.readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '';
    const body = m[2] || '';
    if (/src=/.test(attrs)) continue;
    if (!body.trim()) continue;
    hashes.add('sha256-' + crypto.createHash('sha256').update(body, 'utf8').digest('base64'));
  }
});

const list = Array.from(hashes).sort();
const headerPath = path.join(ROOT, '_headers');
let header = fs.readFileSync(headerPath, 'utf8');

const lines = header.split('\n');
let changed = 0;
const next = lines.map((line) => {
  if (line.trimStart().indexOf('Content-Security-Policy:') !== 0) return line;
  const parts = line.split(';');
  const idx = parts.findIndex((p) => /script-src/.test(p));
  if (idx < 0) return line;
  const tokens = parts[idx].trim().split(/\s+/).filter((t) => t && !/^'sha256-/.test(t));
  parts[idx] = ' ' + tokens.join(' ') + ' ' + list.map((h) => "'" + h + "'").join(' ');
  changed++;
  return parts.join(';');
});

const out = next.join('\n');
const before = (header.match(/'sha256-/g) || []).length;
const after = (out.match(/'sha256-/g) || []).length;
console.log('HTML 파일 ' + files.length + '개 · 인라인 스크립트 해시 ' + list.length + '개');
console.log('_headers 해시 ' + before + '개 → ' + after + '개 (정책 줄 ' + changed + '개 수정)');

if (process.argv.indexOf('--write') >= 0) {
  fs.writeFileSync(headerPath, out, 'utf8');
  console.log('_headers 저장 완료');
} else {
  console.log('미리보기만 했습니다. 반영하려면 --write 를 붙이세요.');
}
