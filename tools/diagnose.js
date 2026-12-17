/**
 * 개인화 진단 (개발용)
 *  - 대표 입력 5명의 만세력 팩트(원국·오행·용신·대운·세운·신살)를 나란히 출력
 *  - 테마 전체에서 "한 줄 결론·1장 본문"이 사람마다 실제로 달라지는지 유사도로 측정
 * 실행: node tools/diagnose.js
 */
'use strict';
const path = require('path');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'js', 'manseryeok.js'));
const C = require(path.join(ROOT, 'js', 'content.js'));

const SAMPLES = [
  { tag: 'A', year: 1975, month: 3, day: 14, hour: 6, minute: 20, gender: '남' },
  { tag: 'B', year: 1988, month: 11, day: 2, hour: 22, minute: 40, gender: '여' },
  { tag: 'C', year: 1993, month: 10, day: 22, hour: 14, minute: 15, gender: '여' },
  { tag: 'D', year: 1999, month: 7, day: 8, hour: 0, minute: 0, timeUnknown: true, gender: '남' },
  { tag: 'E', year: 2004, month: 1, day: 29, hour: 3, minute: 10, gender: '여' }
];

function calculate(s) {
  return M.compute({
    year: s.year, month: s.month, day: s.day,
    hour: s.hour, minute: s.minute, timeUnknown: !!s.timeUnknown, gender: s.gender
  }, { jaMode: 'josi', applyDst: true });
}

function ageOf(saju) { return new Date().getFullYear() - saju.input.year; }
function daeunNow(saju) {
  const age = ageOf(saju);
  let cur = null, next = null;
  saju.daeun.list.forEach(d => {
    if (age >= d.startAge) cur = d;
    if (!next && d.startAge > age) next = d;
  });
  return { cur, next };
}

/** 문장 집합 유사도 (자카드 + 길이 가중) */
function sentences(text) {
  return String(text).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length > 12);
}
function jaccard(a, b) {
  const A = new Set(sentences(a)), B = new Set(sentences(b));
  if (!A.size && !B.size) return 1;
  let inter = 0;
  A.forEach(x => { if (B.has(x)) inter++; });
  return inter / (A.size + B.size - inter);
}
function charJaccard(a, b) {
  const grams = s => {
    const t = String(s).replace(/\s+/g, '');
    const set = new Set();
    for (let i = 0; i < t.length - 2; i++) set.add(t.slice(i, i + 3));
    return set;
  };
  const A = grams(a), B = grams(b);
  if (!A.size && !B.size) return 1;
  let inter = 0;
  A.forEach(x => { if (B.has(x)) inter++; });
  return inter / (A.size + B.size - inter);
}

function main() {
  const table = SAMPLES.map(s => ({ s, saju: calculate(s) }));

  console.log('=== 1. 만세력 팩트 ===');
  table.forEach(({ s, saju }) => {
    const dn = daeunNow(saju);
    const y = new Date().getFullYear();
    const se = M.seunOf(y, saju.dayMaster.stemIdx);
    console.log(`\n[${s.tag}] ${s.year}-${s.month}-${s.day} ${s.timeUnknown ? '시간모름' : String(s.hour).padStart(2, '0') + ':' + String(s.minute).padStart(2, '0')} ${s.gender}`);
    console.log('  원국:', [saju.ganzhi.year, saju.ganzhi.month, saju.ganzhi.day, saju.ganzhi.hour || '(시주없음)'].join(' '));
    console.log('  일간:', saju.dayMaster.read, '| 신강도:', saju.strength.label, saju.strength.percent + '%',
      '| 오행:', saju.elements.byElem.map(e => e.ko + e.count).join(' '),
      '| 없음:', saju.elements.missing.join('·') || '없음');
    console.log('  용신:', saju.yongsin.yongsin + '(' + saju.yongsin.role + ')', '희신:', saju.yongsin.heesin, '기신:', saju.yongsin.gisin);
    console.log('  대운:', saju.daeun.forward ? '순행' : '역행', saju.daeun.startAgeText, '| 지금:', dn.cur ? dn.cur.ganZhi + '(' + dn.cur.startAge + '세~)' : '첫 대운 전', '| 다음:', dn.next ? dn.next.ganZhi : '-');
    console.log('  세운 ' + y + ':', se.ganZhi, '(' + se.stemTenGod + ')');
    console.log('  신살:', (saju.shinsal || []).map(x => x.ko + '(' + x.where.join('·') + ')').join(', ') || '없음');
    const rel = saju.relations || {};
    console.log('  합충:', M.relationLines(rel).join(' / ') || '없음');
    const tg = C.tenGodTally(saju);
    console.log('  십성 최다:', tg.top, tg.topCount, '자리');
  });

  console.log('\n=== 2. 테마별 출력 유사도 (낮을수록 개인화가 잘 된 것) ===');
  const themes = C.themes;
  const rows = [];
  themes.forEach(theme => {
    const outs = table.map(({ saju }) => {
      const r = C.buildReading(saju, theme, { currentYear: new Date().getFullYear() });
      const oneLine = r.summary.oneLine;
      const body = r.chapters.map(c => c.body.map(p => (p && p.voice) ? p.voice : p).join(' ')).join(' ');
      const ch1 = r.chapters[0].body.map(p => (p && p.voice) ? p.voice : p).join(' ');
      return { oneLine, body, ch1 };
    });
    let oneLineUnique = new Set(outs.map(o => o.oneLine)).size;
    let pairs = [], ch1Pairs = [];
    for (let i = 0; i < outs.length; i++) {
      for (let j = i + 1; j < outs.length; j++) {
        pairs.push(jaccard(outs[i].body, outs[j].body));
        ch1Pairs.push(charJaccard(outs[i].ch1, outs[j].ch1));
      }
    }
    const avg = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
    rows.push({
      id: theme.id,
      oneLineUnique,
      bodySim: +avg(pairs).toFixed(2),
      ch1Sim: +avg(ch1Pairs).toFixed(2)
    });
  });
  rows.sort((a, b) => b.bodySim - a.bodySim);
  console.log('theme             한줄고유(5)  본문유사 1장유사');
  rows.forEach(r => {
    console.log(String(r.id).padEnd(17), String(r.oneLineUnique).padEnd(11), String(r.bodySim).padEnd(9), r.ch1Sim);
  });
  console.log('\n평균 본문 유사도:', (rows.reduce((a, r) => a + r.bodySim, 0) / rows.length).toFixed(3));
  console.log('평균 1장 유사도:', (rows.reduce((a, r) => a + r.ch1Sim, 0) / rows.length).toFixed(3));

  console.log('\n=== 3. 샘플 A의 재회사주 5장 (현재 출력) ===');
  const theme = C.themes.find(t => t.id === 'reunion');
  const r = C.buildReading(table[0].saju, theme, { currentYear: new Date().getFullYear() });
  console.log('한 줄:', r.summary.oneLine);
  r.chapters.forEach(c => {
    console.log(`\n[${c.no}장] ${c.title}`);
    c.body.forEach(p => console.log('  -', (p && p.voice) ? p.voice : p));
  });
}

main();
