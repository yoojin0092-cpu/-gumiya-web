/**
 * 구미야 만세력 엔진 테스트
 * 실행: node tools/test-manseryeok.js
 *
 * 대조 기준
 *  - 24절기: 한국천문연구원 공표값 (1950·1993·2026년 전 절기, 초 단위 공표)
 *  - 입춘: 2020~2035년 공표 시각
 *  - 일진: 독립 만세력 서비스 공표값 (2026-12-15 계해, 1993-10-22 병자)
 *  - 세차·월건: 같은 공표값 (2026-12-15 병오년 경자월, 1993-10-22 계유년 임술월)
 */
'use strict';
const path = require('path');
const M = require(path.join(__dirname, '..', 'js', 'manseryeok.js'));

let pass = 0, fail = 0, warn = 0;
const failures = [];

function ok(name, cond, detail) {
  if (cond) { pass++; return true; }
  fail++; failures.push(name + (detail ? ' — ' + detail : ''));
  return false;
}
function near(name, got, want, tolMin, extra) {
  const diff = (got - want);
  ok(name, Math.abs(diff) <= tolMin, `got ${got.toFixed(2)} want ${want.toFixed(2)} diff ${diff.toFixed(2)} ${extra || ''}`);
}

/* ---------------- 1. 율리우스일 / 일진 ---------------- */
{
  ok('JDN 1993-10-22 = 2449283', M.dayNumber(1993, 10, 22) === 2449283, String(M.dayNumber(1993, 10, 22)));
  ok('JDN 2026-12-15 = 2461390', M.dayNumber(2026, 12, 15) === 2461390, String(M.dayNumber(2026, 12, 15)));
  const gap = M.dayNumber(2026, 12, 15) - M.dayNumber(1993, 10, 22);
  ok('일수 차이 12107일', gap === 12107, String(gap));

  const today = M.today(new Date('2026-12-15T12:00:00+09:00'));
  ok('2026-12-15 일진 = 계해', today.dayGanZhi === '계해', today.dayGanZhi);
  ok('2026-12-15 세차 = 병오', today.yearGanZhi === '병오', today.yearGanZhi);
  ok('2026-12-15 월건 = 경자', today.monthGanZhi === '경자', today.monthGanZhi);
  ok('2026-12-15 띠 = 돼지', today.dayAnimal === '돼지', today.dayAnimal);

  const p = M.compute({ year: 1993, month: 10, day: 22, hour: 8, minute: 0, gender: '여' });
  ok('1993-10-22 일진 = 병자', p.ganzhi.day === '병자', p.ganzhi.day);
  ok('1993-10-22 세차 = 계유', p.ganzhi.year === '계유', p.ganzhi.year);
  ok('1993-10-22 월건 = 임술', p.ganzhi.month === '임술', p.ganzhi.month);
}

/* ---------------- 2. 24절기 (KASI 공표값) ---------------- */
const GT = {
  1950: [['소한', 1, 6, 6, 38, 29], ['대한', 1, 20, 23, 59, 22], ['입춘', 2, 4, 18, 20, 32], ['우수', 2, 19, 14, 17, 16],
    ['경칩', 3, 6, 12, 35, 13], ['춘분', 3, 21, 13, 34, 53], ['청명', 4, 5, 18, 44, 13], ['곡우', 4, 21, 1, 58, 52],
    ['입하', 5, 6, 12, 24, 26], ['소만', 5, 22, 1, 26, 54], ['망종', 6, 6, 16, 50, 46], ['하지', 6, 22, 9, 35, 47],
    ['소서', 7, 8, 3, 13, 4], ['대서', 7, 23, 20, 29, 40], ['입추', 8, 8, 12, 54, 58], ['처서', 8, 24, 3, 22, 56],
    ['백로', 9, 8, 15, 33, 26], ['추분', 9, 23, 23, 43, 19], ['한로', 10, 9, 5, 51, 26], ['상강', 10, 24, 8, 44, 29],
    ['입동', 11, 8, 8, 43, 30], ['소설', 11, 23, 6, 2, 16], ['대설', 12, 8, 1, 21, 27], ['동지', 12, 22, 19, 13, 5]],
  1993: [['소한', 1, 5, 16, 56, 31], ['대한', 1, 20, 10, 22, 49], ['입춘', 2, 4, 4, 37, 9], ['우수', 2, 19, 0, 35, 9],
    ['경칩', 3, 5, 22, 42, 32], ['춘분', 3, 20, 23, 40, 38], ['청명', 4, 5, 3, 37, 10], ['곡우', 4, 20, 10, 49, 0],
    ['입하', 5, 5, 21, 1, 42], ['소만', 5, 21, 10, 1, 43], ['망종', 6, 6, 1, 15, 13], ['하지', 6, 21, 17, 59, 44],
    ['소서', 7, 7, 11, 32, 2], ['대서', 7, 23, 4, 50, 49], ['입추', 8, 7, 21, 17, 58], ['처서', 8, 23, 11, 50, 17],
    ['백로', 9, 8, 0, 7, 47], ['추분', 9, 23, 9, 22, 28], ['한로', 10, 8, 15, 40, 2], ['상강', 10, 23, 18, 37, 7],
    ['입동', 11, 7, 18, 45, 33], ['소설', 11, 22, 16, 6, 50], ['대설', 12, 7, 11, 33, 49], ['동지', 12, 22, 5, 25, 48]],
  2026: [['소한', 1, 5, 17, 23, 0], ['대한', 1, 20, 10, 45, 0], ['입춘', 2, 4, 5, 2, 8], ['우수', 2, 19, 0, 52, 0],
    ['경칩', 3, 5, 22, 59, 0], ['춘분', 3, 20, 23, 46, 0], ['청명', 4, 5, 3, 40, 0], ['곡우', 4, 20, 10, 39, 0],
    ['입하', 5, 5, 20, 49, 0], ['소만', 5, 21, 9, 37, 0], ['망종', 6, 6, 0, 48, 0], ['하지', 6, 21, 17, 25, 0],
    ['소서', 7, 7, 10, 57, 0], ['대서', 7, 23, 4, 13, 0], ['입추', 8, 7, 20, 43, 0], ['처서', 8, 23, 11, 19, 0],
    ['백로', 9, 7, 23, 41, 0], ['추분', 9, 23, 9, 5, 0], ['한로', 10, 8, 15, 29, 0], ['상강', 10, 23, 18, 38, 0],
    ['입동', 11, 7, 18, 52, 0], ['소설', 11, 22, 16, 23, 0], ['대설', 12, 7, 11, 53, 0], ['동지', 12, 22, 5, 50, 0]]
};

let worstTerm = 0, worstName = '';
Object.keys(GT).forEach(function (yearStr) {
  const year = +yearStr;
  GT[year].forEach(function (row, idx) {
    const t = M.termKST(year, idx);
    const [name, mm, dd, hh, mi, ss] = row;
    // 공표 시각은 '당시 시계' 기준 → 서머타임 기간은 오프셋 차이를 보정해서 비교
    const offsetThen = M.koreaOffsetHours(t.y, t.m, t.d) - (M.termKST(year, idx) ? 0 : 0);
    const base = 9;
    const shiftMin = (M.koreaOffsetHours(year, mm, dd) - base) * 60; // 서머타임/8:30 시계 보정
    const wantMin = hh * 60 + mi + ss / 60;
    const gotMin = t.h * 60 + t.mi + t.s / 60 + shiftMin;
    const diff = gotMin - wantMin;
    const sameDate = (t.m === mm && t.d === dd);
    ok(`절기 ${year} ${name} 날짜`, sameDate, `calc ${t.m}/${t.d} vs ${mm}/${dd}`);
    if (Math.abs(diff) > Math.abs(worstTerm)) { worstTerm = diff; worstName = `${year} ${name}`; }
    near(`절기 ${year} ${name} 시각(±2분)`, gotMin, wantMin, 2, `calc ${t.h}:${t.mi}:${t.s}`);
  });
});
console.log(`  · 24절기 최대 오차: ${worstTerm.toFixed(2)}분 (${worstName})`);

/* ---------------- 3. 입춘 2020~2035 (KASI) ---------------- */
const IPCHUN = [[2020, 2, 4, 18, 3], [2021, 2, 3, 23, 59], [2022, 2, 4, 5, 51], [2023, 2, 4, 11, 43],
  [2024, 2, 4, 17, 27], [2025, 2, 3, 23, 10], [2026, 2, 4, 5, 2], [2027, 2, 4, 10, 46],
  [2028, 2, 4, 16, 31], [2029, 2, 3, 22, 21], [2030, 2, 4, 4, 8], [2031, 2, 4, 9, 58],
  [2032, 2, 4, 15, 49], [2033, 2, 3, 21, 42], [2034, 2, 4, 3, 41], [2035, 2, 4, 9, 32]];
IPCHUN.forEach(function (row) {
  const t = M.termKST(row[0], 2);
  const diff = (t.h * 60 + t.mi + t.s / 60) - (row[3] * 60 + row[4]);
  ok(`입춘 ${row[0]} 날짜`, t.m === row[1] && t.d === row[2], `${t.m}/${t.d}`);
  near(`입춘 ${row[0]} 시각(±1분)`, diff, 0, 1, `${t.h}:${t.mi}:${t.s}`);
});

/* ---------------- 4. 절기 경계 사례 ---------------- */
{
  // 2026년 입춘 05:02:08 이전/이후 출생 → 년주가 갈려야 함
  const before = M.compute({ year: 2026, month: 2, day: 4, hour: 4, minute: 30, gender: '여' });
  const after = M.compute({ year: 2026, month: 2, day: 4, hour: 5, minute: 30, gender: '여' });
  ok('입춘 30분 전 = 을사년', before.ganzhi.year === '을사', before.ganzhi.year);
  ok('입춘 30분 후 = 병오년', after.ganzhi.year === '병오', after.ganzhi.year);
  ok('입춘 전 = 축월(기축)', before.ganzhi.month === '기축', before.ganzhi.month);
  ok('입춘 후 = 인월(경인)', after.ganzhi.month === '경인', after.ganzhi.month);
}
{
  // 1993-10-22 08:00 → 임술월 · 병자일 · 진시(갑진)
  const p = M.compute({ year: 1993, month: 10, day: 22, hour: 8, minute: 0, gender: '여' });
  // 병자일 진시 → 시두법상 임진 (丙辛日 戊子時 기준)
  ok('1993-10-22 08시 시주 = 임진', p.ganzhi.hour === '임진', p.ganzhi.hour);
  ok('1993-10-22 08시 = 진시', p.pillars.hour && p.pillars.hour.branchKo === '진', p.pillars.hour && p.pillars.hour.branchKo);
}
{
  // 자시 3관법: 23:30 출생 — 기본(정자시설)은 다음 날, 자정 기준은 당일
  const josi = M.compute({ year: 2026, month: 5, day: 10, hour: 23, minute: 30, gender: '여' }, { jaMode: 'josi' });
  const yaja = M.compute({ year: 2026, month: 5, day: 10, hour: 23, minute: 30, gender: '여' }, { jaMode: 'yaja' });
  const nextDay = M.compute({ year: 2026, month: 5, day: 11, hour: 0, minute: 30, gender: '여' });
  ok('정자시설 23:30 = 다음 날 일진', josi.ganzhi.day === nextDay.ganzhi.day, `${josi.ganzhi.day} vs ${nextDay.ganzhi.day}`);
  ok('자정 기준 23:30 = 당일 일진', yaja.ganzhi.day !== josi.ganzhi.day, `${yaja.ganzhi.day} vs ${josi.ganzhi.day}`);
  ok('23:30은 자시', josi.pillars.hour.branchKo === '자', josi.pillars.hour.branchKo);
}
{
  // 시두법: 갑/기일 자시 = 갑자시, 경일 자시 = 병자시
  // 2026-05-11(위 nextDay) 일간 기준 자시 간 확인
  const p = M.compute({ year: 2026, month: 5, day: 11, hour: 0, minute: 30, gender: '여' });
  const expectStem = ((p.pillars.day.stemIdx % 5) * 2) % 10;
  ok('시두법 자시 천간', p.pillars.hour.stemIdx === expectStem, `${p.ganzhi.hour} (일간 ${p.pillars.day.stemKo})`);
}
{
  // 서머타임 기간(1987-06-15) 출생: 시계 시각은 1시간 앞당겨져 있었음
  const p = M.compute({ year: 1987, month: 6, day: 15, hour: 3, minute: 0, gender: '여' });
  ok('1987 서머타임 03:00 = 표준시 02:00 → 축시', p.pillars.hour.branchKo === '축', p.pillars.hour.branchKo);
  ok('1987 서머타임 보정 플래그', p.flags.dstPeriod === true, String(p.flags.dstPeriod));
  const raw = M.compute({ year: 1987, month: 6, day: 15, hour: 3, minute: 0, gender: '여' }, { applyDst: false });
  ok('서머타임 보정 끄면 03:00 그대로 인시', raw.pillars.hour.branchKo === '인', raw.pillars.hour.branchKo);
}
{
  // 시간 모름 → 6글자
  const p = M.compute({ year: 2003, month: 5, day: 18, timeUnknown: true, gender: '남' });
  ok('시간 모름 = 시주 없음', p.pillars.hour === null);
  ok('시간 모름 오행 합계 6', p.elements.total === 6, String(p.elements.total));
  ok('시간 모름 오행 비율 합 100%', Math.abs(p.elements.percent.reduce((a, b) => a + b, 0) - 100) < 0.5,
    String(p.elements.percent.reduce((a, b) => a + b, 0)));
}
{
  // 오행 합계는 항상 8글자
  const p = M.compute({ year: 1993, month: 10, day: 22, hour: 8, minute: 0, gender: '여' });
  ok('오행 합계 8', p.elements.total === 8, String(p.elements.total));
  ok('오행 비율 합 100%', Math.abs(p.elements.percent.reduce((a, b) => a + b, 0) - 100) < 0.5,
    String(p.elements.percent.reduce((a, b) => a + b, 0)));
  ok('십성 계산', p.pillars.day.stemTenGod === '일간', p.pillars.day.stemTenGod);
  ok('일간 = 병(화)', p.dayMaster.ko === '병' && p.dayMaster.elemKo === '화', `${p.dayMaster.ko}/${p.dayMaster.elemKo}`);
}
{
  // 대운: 순행/역행, 8개, 시작 나이
  const female = M.compute({ year: 1993, month: 10, day: 22, hour: 8, minute: 0, gender: '여' });
  const male = M.compute({ year: 1993, month: 10, day: 22, hour: 8, minute: 0, gender: '남' });
  // 계유년(음년): 여자는 순행, 남자는 역행
  ok('1993 계유년 여 = 대운 순행', female.daeun.forward === true, String(female.daeun.forward));
  ok('1993 계유년 남 = 대운 역행', male.daeun.forward === false, String(male.daeun.forward));
  ok('대운 8개', female.daeun.list.length === 8, String(female.daeun.list.length));
  ok('대운 시작 나이 합리적(0~10)', female.daeun.startYears >= 0 && female.daeun.startYears <= 10, String(female.daeun.startYears));
  ok('순행 첫 대운 = 월주 다음 간지(계해)', female.daeun.list[0].ganZhi === '계해', female.daeun.list[0].ganZhi);
  ok('역행 첫 대운 = 월주 이전 간지(신유)', male.daeun.list[0].ganZhi === '신유', male.daeun.list[0].ganZhi);
}
{
  // 세운 2027 = 정미
  const s = M.seunOf(2027, 2);
  ok('2027 세운 = 정미', s.ganZhi === '정미', s.ganZhi);
  const m2026 = M.seunOf(2026, 2);
  ok('2026 세운 = 병오', m2026.ganZhi === '병오', m2026.ganZhi);
  const ml = M.monthLuckOf(2027, 2);
  ok('2027 월운 12개', ml.length === 12, String(ml.length));
  ok('2027 인월 = 임인', ml[0].ganZhi === '임인', ml[0].ganZhi);
}
{
  // 표 범위 밖 연도(2040)도 VSOP로 계산되어야 함
  const t = M.termKST(2040, 2);
  ok('2040 입춘 계산(VSOP)', t.source === 'vsop' && t.m === 2 && (t.d === 3 || t.d === 4), `${t.m}/${t.d} ${t.source}`);
  const t2 = M.termKST(2040, 23);
  ok('2040 동지 날짜', t2.m === 12 && (t2.d >= 20 && t2.d <= 23), `${t2.m}/${t2.d}`);
}
{
  // 표와 VSOP 직접계산 일치 (표 10개 연도 무작위 대조)
  const years = [1940, 1955, 1968, 1977, 1988, 1999, 2004, 2013, 2024, 2035];
  let worst = 0;
  years.forEach(function (y) {
    for (let i = 0; i < 24; i++) {
      const tbl = M.termKST(y, i);
      const angle = (285 + 15 * i) % 360;
      const jd = M.termJD(y, i);
      const lam = M.sunApparentLongitude(jd);
      let d = ((lam - angle + 180) % 360 + 360) % 360 - 180;
      worst = Math.max(worst, Math.abs(d) * 1440 / 0.9856);
    }
  });
  ok('표 절기시각의 태양황경 오차 < 30초', worst < 0.5, `worst ${worst.toFixed(3)}분`);
}

/* ---------------- 4-b. 외부 만세력 대조 (2003-05-18 08:00) ---------------- */
{
  // 공표 일진: 계미년 · 정사월 · 신묘일 (독립 만세력 서비스 공표값)
  const p = M.compute({ year: 2003, month: 5, day: 18, hour: 8, minute: 0, gender: '여' });
  ok('2003-05-18 세차 = 계미', p.ganzhi.year === '계미', p.ganzhi.year);
  ok('2003-05-18 월건 = 정사', p.ganzhi.month === '정사', p.ganzhi.month);
  ok('2003-05-18 일진 = 신묘', p.ganzhi.day === '신묘', p.ganzhi.day);
  // 신묘일 진시 → 시두법(丙辛日 戊子時) 임진
  ok('2003-05-18 08시 시주 = 임진', p.ganzhi.hour === '임진', p.ganzhi.hour);
  ok('2003-05-18 오행 분포', p.elements.visible.join('') === '12212',
    p.elements.visible.join('') + ' (목화토금수)');
  ok('2003-05-18 일간 신금', p.dayMaster.ko === '신' && p.dayMaster.elemKo === '금', p.dayMaster.read);
  ok('용신 산출', !!p.yongsin.yongsin && p.yongsin.yongsin.length === 1, JSON.stringify(p.yongsin));
  ok('용신·희신·기신 서로 다름',
    new Set([p.yongsin.yongsin, p.yongsin.heesin, p.yongsin.gisin]).size === 3,
    [p.yongsin.yongsin, p.yongsin.heesin, p.yongsin.gisin].join(','));
}

/* ---------------- 5. 60갑자 무결성 ---------------- */
{
  let bad = 0;
  for (let i = 0; i < 60; i++) {
    const name = M.ganZhiName(i % 10, i % 12);
    if (name.length !== 2) bad++;
  }
  ok('60갑자 이름 생성', bad === 0, String(bad));
  // 2026-12-15부터 60일 주기 확인
  const a = M.today(new Date('2026-12-15T12:00:00+09:00')).dayGanZhi;
  const b = M.today(new Date('2027-02-13T12:00:00+09:00')).dayGanZhi;
  ok('60일 뒤 같은 일진', a === b, `${a} vs ${b}`);
}

/* ---------------- 6. 12운성 ---------------- */
{
  const names = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
  const all = i => names.map((n, b) => M.twelveStage(i, b).ko);
  const gap = all(0);
  ok('갑 장생 = 해', M.twelveStage(0, 11).ko === '장생', M.twelveStage(0, 11).ko);
  ok('갑 제왕 = 묘', M.twelveStage(0, 3).ko === '제왕', M.twelveStage(0, 3).ko);
  ok('갑 병 = 사', M.twelveStage(0, 5).ko === '병', M.twelveStage(0, 5).ko);
  ok('을 장생 = 오', M.twelveStage(1, 6).ko === '장생', M.twelveStage(1, 6).ko);
  ok('을 제왕 = 인', M.twelveStage(1, 2).ko === '제왕', M.twelveStage(1, 2).ko);
  ok('신 장생 = 자', M.twelveStage(7, 0).ko === '장생', M.twelveStage(7, 0).ko);
  ok('신 임관 = 유', M.twelveStage(7, 9).ko === '임관', M.twelveStage(7, 9).ko);
  ok('계 장생 = 묘', M.twelveStage(9, 3).ko === '장생', M.twelveStage(9, 3).ko);
  ok('갑 12운성 순서', gap.join('') === '목욕관대임관제왕쇠병사묘절태양장생', gap.join(''));
  let distinctBad = 0;
  for (let i = 0; i < 10; i++) if (new Set(all(i)).size !== 12) distinctBad++;
  ok('10천간 × 12지지 = 12단계 모두 등장', distinctBad === 0, String(distinctBad));
  // 양인살 = 일간의 제왕지와 일치해야 한다
  let yanginBad = 0;
  for (let i = 0; i < 10; i++) {
    const y = all(i).indexOf('제왕');
    const stage = M.twelveStage(i, y);
    if (stage.ko !== '제왕') yanginBad++;
  }
  ok('제왕지 계산 일관성', yanginBad === 0, String(yanginBad));
}

/* ---------------- 7. 신살 · 귀인 ---------------- */
{
  const P = (label, s, b) => ({ label: label, stemIdx: s, branchIdx: b });
  const chart = (a, b, c, d) => ({ year: a, month: b, day: c, hour: d || null });
  const pick = (list, key) => list.filter(x => x.key === key)[0] || null;

  // 천을귀인: 갑일간 → 축·미
  const s1 = M.analyzeShinsal(chart(P('년', 0, 2), P('월', 2, 1), P('일', 0, 2), P('시', 9, 4)), 0);
  ok('천을귀인(갑·축)', pick(s1, 'cheoneul') && pick(s1, 'cheoneul').where.indexOf('월') >= 0,
    JSON.stringify(pick(s1, 'cheoneul')));

  // 양인살: 갑일간 → 묘
  const s2 = M.analyzeShinsal(chart(P('년', 0, 3), P('월', 2, 1), P('일', 0, 2), null), 0);
  ok('양인살(갑·묘)', pick(s2, 'yangin') && pick(s2, 'yangin').where.indexOf('년') >= 0,
    JSON.stringify(pick(s2, 'yangin')));

  // 도화·역마·화개: 년지 인(寅) → 인오술 = 도화 묘 · 역마 신 · 화개 술
  const s3 = M.analyzeShinsal(chart(P('년', 2, 2), P('월', 2, 8), P('일', 2, 3), P('시', 2, 10)), 2);
  ok('도화살(인오술 → 묘)', pick(s3, 'dohwa') && pick(s3, 'dohwa').where.join('') === '일', JSON.stringify(pick(s3, 'dohwa')));
  ok('역마살(인오술 → 신)', pick(s3, 'yeokma') && pick(s3, 'yeokma').where.join('') === '월', JSON.stringify(pick(s3, 'yeokma')));
  ok('화개살(인오술 → 술)', pick(s3, 'hwagae') && pick(s3, 'hwagae').where.join('') === '시', JSON.stringify(pick(s3, 'hwagae')));
  ok('신살 basis 표기', pick(s3, 'dohwa') && pick(s3, 'dohwa').basis.indexOf('년지') >= 0, pick(s3, 'dohwa').basis);

  // 백호대살: 갑진일주
  const s4 = M.analyzeShinsal(chart(P('년', 2, 2), P('월', 2, 6), P('일', 0, 4), null), 0);
  ok('백호대살(갑진)', pick(s4, 'baekho') && pick(s4, 'baekho').where.join('') === '일', JSON.stringify(pick(s4, 'baekho')));

  // 괴강살: 경진일주
  const s5 = M.analyzeShinsal(chart(P('년', 2, 2), P('월', 2, 6), P('일', 6, 4), null), 6);
  ok('괴강살(경진)', pick(s5, 'goegang') && pick(s5, 'goegang').where.join('') === '일', JSON.stringify(pick(s5, 'goegang')));

  // 실사주 통합: 1993-10-22 08:00 병화 일간
  const p = M.compute({ year: 1993, month: 10, day: 22, hour: 8, minute: 0, gender: '여' });
  ok('계산 결과에 12운성 포함', p.stages && p.stages.year && p.stages.year.ko === '사', p.stages && p.stages.year && p.stages.year.ko);
  ok('계산 결과에 신살 배열', Array.isArray(p.shinsal) && p.shinsal.length > 0, String(p.shinsal && p.shinsal.length));
  ok('계산 결과에 관계 객체', !!p.relations && Array.isArray(p.relations.branchChung), JSON.stringify(p.relations && p.relations.stemHap));
  ok('병화 일간 천을귀인(유)', pick(p.shinsal, 'cheoneul') && pick(p.shinsal, 'cheoneul').where.indexOf('년') >= 0,
    JSON.stringify(pick(p.shinsal, 'cheoneul')));
}

/* ---------------- 8. 원국 한·충·삼합 ---------------- */
{
  const P = (label, s, b) => ({ label: label, stemIdx: s, branchIdx: b });

  // 천간합 갑기 · 육합 자축 · 지지충 진술
  const r = M.pairRelations([P('년', 0, 0), P('월', 5, 1), P('일', 2, 4), P('시', 2, 10)]);
  ok('천간합 갑기', r.stemHap.length === 1 && r.stemHap[0].name === '갑기합', JSON.stringify(r.stemHap));
  ok('천간합 합화 오행', r.stemHap[0].elem === '토', r.stemHap[0].elem);
  ok('육합 자축', r.branchHap.length === 1 && r.branchHap[0].name === '자축합', JSON.stringify(r.branchHap));
  ok('지지충 진술', r.branchChung.length === 1 && r.branchChung[0].name === '진술충', JSON.stringify(r.branchChung));

  // 삼합 완성: 신·자·진
  const r2 = M.pairRelations([P('년', 8, 8), P('월', 2, 6), P('일', 0, 0), P('시', 4, 4)]);
  ok('삼합 신자진 수국', r2.branchSamhap.length === 1 && r2.branchSamhap[0].elem === '수국', JSON.stringify(r2.branchSamhap));
  ok('삼합 위치 표기', r2.branchSamhap[0].positions.join('') === '년일시', r2.branchSamhap[0].positions.join(''));

  // 반합: 자·진 (왕지 자 포함)
  const r3 = M.pairRelations([P('년', 8, 8), P('월', 2, 6), P('일', 0, 0), P('시', 4, 4)].slice(2));
  ok('반합 신자진', r3.branchBanhap.length === 1 && r3.branchBanhap[0].name === '신자진', JSON.stringify(r3.branchBanhap));

  // 세운 대 원국: 병자 일주 × 정오 세운 → 자오충
  const cross = M.crossRelations(P('일', 2, 0), P('세운', 3, 6));
  ok('세운 지지충 자오', cross.branchChung.length === 1 && cross.branchChung[0].name === '자오충', JSON.stringify(cross.branchChung));
  const lines = M.relationLines(r);
  const lineText = lines.join(' | ');
  // 형·파·해를 추가한 뒤로는 줄 수가 늘어난다(천간합·육합·지지충 + 지지형 축술 · 지지파 진축 + 반합 신자진)
  ok('관계 한 줄 요약', lineText.indexOf('천간합') >= 0 && lineText.indexOf('육합') >= 0 && lineText.indexOf('지지충') >= 0, lineText);
  ok('지지형 축술형', r.branchHyeong.length === 1 && r.branchHyeong[0].name === '축술형', JSON.stringify(r.branchHyeong));
  ok('지지파 진축파', r.branchPa.length === 1 && r.branchPa[0].name === '진축파', JSON.stringify(r.branchPa));
  ok('지지해 없음', r.branchHae.length === 0, JSON.stringify(r.branchHae));
  ok('관계 줄 수(형·파 포함)', lines.length === 6, lines.join(' | '));

  // 자형: 진진 (같은 지지 두 개)
  const selfHy = M.pairRelations([P('년', 4, 4), P('일', 4, 4)]);
  ok('자형 진진형', selfHy.branchHyeong.length === 1 && selfHy.branchHyeong[0].name === '진진형', JSON.stringify(selfHy.branchHyeong));
  // 해: 자미
  const hae = M.pairRelations([P('년', 0, 0), P('일', 5, 7)]);
  ok('해 자미해', hae.branchHae.length === 1 && hae.branchHae[0].name === '자미해', JSON.stringify(hae.branchHae));
  // 세운 대 원국 형: 인사형 · 파: 인해파
  const crossHy = M.crossRelations(P('일', 4, 2), P('세운', 3, 5));
  ok('세운 지지형 인사', crossHy.branchHyeong.length === 1 && crossHy.branchHyeong[0].name === '인사형', JSON.stringify(crossHy.branchHyeong));
  const crossPa = M.crossRelations(P('일', 4, 2), P('세운', 3, 11));
  ok('세운 지지파 인해', crossPa.branchPa.length === 1 && crossPa.branchPa[0].name === '인해파', JSON.stringify(crossPa.branchPa));
}

/* ---------------- 9. 음력 · 윤달 변환 ---------------- */
{
  const L = require(path.join(__dirname, '..', 'js', 'lunar.js'));
  ok('음력 모듈 로드', !!L && typeof L.lunarToSolar === 'function');

  // KASI 기준으로 널리 쓰이는 값과 대조
  const pairs = [
    [[2024, 1, 1, false], [2024, 2, 10]],
    [[2023, 1, 1, false], [2023, 1, 22]],
    [[2025, 1, 1, false], [2025, 1, 29]],
    [[2026, 1, 1, false], [2026, 2, 17]],
    [[1988, 1, 1, false], [1988, 2, 18]],
    [[1956, 1, 21, false], [1956, 3, 3]],
    [[1993, 9, 8, false], [1993, 10, 22]],
    [[2017, 5, 1, true], [2017, 6, 24]],
    [[2023, 2, 1, true], [2023, 3, 22]],
    [[2025, 6, 1, true], [2025, 7, 25]]
  ];
  pairs.forEach(([lun, solar]) => {
    const r = L.lunarToSolar(lun[0], lun[1], lun[2], lun[3]);
    ok('음력 ' + lun[0] + '.' + lun[1] + '.' + lun[2] + (lun[3] ? '(윤)' : '') + ' → 양력',
      r.ok && r.y === solar[0] && r.m === solar[1] && r.d === solar[2],
      r.ok ? r.text : r.error);
  });

  // 양력 → 음력 왕복
  const back = L.solarToLunar(2017, 6, 24);
  ok('양력 2017-06-24 → 음력 윤5월 1일', back.ok && back.m === 5 && back.d === 1 && back.isLeap === true, JSON.stringify(back));
  let roundTrip = true;
  for (let y = 1900; y <= 2050; y += 7) {
    const x = L.lunarToSolar(y, 6, 15, false);
    if (!x.ok) { roundTrip = false; break; }
    const b = L.solarToLunar(x.y, x.m, x.d);
    if (!b.ok || b.y !== y || b.m !== 6 || b.d !== 15 || b.isLeap) { roundTrip = false; break; }
  }
  ok('1900~2050 음력↔양력 왕복 일치', roundTrip);

  // 윤달 검증
  const noLeap = L.lunarToSolar(2023, 3, 1, true);
  ok('없는 윤달 거절(2023 윤3월)', noLeap.ok === false && /윤2월/.test(noLeap.error), noLeap.error);
  const noLeapYear = L.lunarToSolar(1988, 3, 1, true);
  ok('윤달 없는 해 거절(1988)', noLeapYear.ok === false, noLeapYear.error);
  const badDay = L.lunarToSolar(2024, 1, 31, false);
  ok('음력 없는 날짜 거절(1월 31일)', badDay.ok === false, badDay.error);
  const outRange = L.lunarToSolar(2060, 1, 1, false);
  ok('음력 지원 범위 밖 안내', outRange.ok === false && outRange.code === 'range', outRange.error);
  ok('2023 윤달은 2월', L.leapMonth(2023) === 2, String(L.leapMonth(2023)));
  ok('2025 윤달은 6월', L.leapMonth(2025) === 6, String(L.leapMonth(2025)));

  // compute() 에 음력으로 넣어도 같은 사주
  const solarS = M.compute({ year: 1993, month: 10, day: 22, hour: 14, minute: 15, gender: '여' }, { jaMode: 'josi' });
  const lunarS = M.compute({ year: 1993, month: 9, day: 8, calendar: 'lunar', hour: 14, minute: 15, gender: '여' }, { jaMode: 'josi' });
  ok('음력 입력 = 양력 입력 같은 사주', solarS.ganzhi.year === lunarS.ganzhi.year &&
    solarS.ganzhi.month === lunarS.ganzhi.month && solarS.ganzhi.day === lunarS.ganzhi.day &&
    solarS.ganzhi.hour === lunarS.ganzhi.hour, solarS.ganzhi.day + ' vs ' + lunarS.ganzhi.day);
  ok('음력 입력에 변환된 양력 담김', lunarS.input.calendar === 'lunar' && lunarS.input.solar &&
    lunarS.input.solar.y === 1993 && lunarS.input.solar.m === 10 && lunarS.input.solar.d === 22, JSON.stringify(lunarS.input.solar));
  ok('양력 입력에 음력 담김', solarS.input.calendar === 'solar' && solarS.input.solarToLunar &&
    solarS.input.solarToLunar.m === 9 && solarS.input.solarToLunar.d === 8, JSON.stringify(solarS.input.solarToLunar));
  let leapErr = '';
  try { M.compute({ year: 2023, month: 3, day: 1, calendar: 'lunar', lunarLeap: true, hour: 9, gender: '남' }, {}); }
  catch (e) { leapErr = e.message; }
  ok('engine: 없는 윤달이면 에러 메시지', /윤2월/.test(leapErr), leapErr);
}

/* ---------------- 10. 출생지 경도 보정 ---------------- */
{
  const cities = M.cities || [];
  ok('도시 표 12곳 이상', cities.length >= 12, String(cities.length));
  const seoul = M.cityByKey('seoul'), busan = M.cityByKey('busan'), jeju = M.cityByKey('jeju');
  ok('서울 -32분', seoul && seoul.minutes === -32, JSON.stringify(seoul));
  ok('부산 -24분', busan && busan.minutes === -24, JSON.stringify(busan));
  ok('제주 -34분', jeju && jeju.minutes === -34, JSON.stringify(jeju));
  // 경도 차이 → 분 환산 검산: (경도 − 135) × 4
  const calc = Math.round((seoul.longitude - 135) * 4);
  ok('경도→분 환산 검산', Math.abs(calc - seoul.minutes) <= 1, calc + ' vs ' + seoul.minutes);

  // 시주 경계에서 서울/부산이 갈리는 시각이 실제로 있는지
  let diff = null;
  for (let h = 0; h < 24 && !diff; h++) {
    for (let mi = 0; mi < 60; mi += 5) {
      const a = M.compute({ year: 1990, month: 6, day: 15, hour: h, minute: mi, gender: '여' }, { jaMode: 'josi', longitudeMin: seoul.minutes, applyDst: true });
      const b = M.compute({ year: 1990, month: 6, day: 15, hour: h, minute: mi, gender: '여' }, { jaMode: 'josi', longitudeMin: busan.minutes, applyDst: true });
      if (a.ganzhi.hour !== b.ganzhi.hour) diff = { h, mi, a: a.ganzhi.hour, b: b.ganzhi.hour };
    }
  }
  ok('서울·부산으로 시주가 갈리는 시각 존재', !!diff, diff ? diff.h + ':' + diff.mi + ' ' + diff.a + '/' + diff.b : 'none');
  // 보정 안 함 = 표준시 그대로
  const none = M.cityByKey('none');
  const noCorr = M.compute({ year: 1990, month: 6, day: 15, hour: 15, minute: 5, gender: '여' }, { jaMode: 'josi', longitudeMin: none.minutes, applyDst: false });
  const seoulSame = M.compute({ year: 1990, month: 6, day: 15, hour: 15, minute: 5, gender: '여' }, { jaMode: 'josi', longitudeMin: seoul.minutes, applyDst: false });
  ok('경도 보정 유무로 시주가 달라짐', noCorr.ganzhi.hour !== seoulSame.ganzhi.hour, noCorr.ganzhi.hour + ' vs ' + seoulSame.ganzhi.hour);
  ok('보정 시각이 기록에 남음', noCorr.flags.longitudeMin === 0 && seoulSame.flags.longitudeMin === -32,
    noCorr.flags.longitudeMin + '/' + seoulSame.flags.longitudeMin);
}

/* ---------------- 10-b. 나라별 출생지(기본 대한민국) ---------------- */
{
  const cs = M.countries || [];
  ok('나라 목록 8개 이상', cs.length >= 8, String(cs.length));
  const kr = M.countryByKey('kr'), us = M.countryByKey('us'), jp = M.countryByKey('jp'), other = M.countryByKey('other');
  ok('기본 나라 = 대한민국 · 서울 기준 −32분', !!kr && kr.name === '대한민국' && kr.minutes === -32, JSON.stringify(kr));
  ['us', 'jp', 'cn', 'ca', 'au', 'gb', 'other'].forEach((k, i) => ok('요청 나라 목록 ' + (i + 1) + ': ' + k, !!M.countryByKey(k)));
  ok('나라별 대표 경도 보정 = round((경도 − 표준자오선) × 4)', cs.every((c) => c.minutes === Math.round((c.longitude - c.std) * 4)),
    cs.map((c) => c.key + ':' + c.minutes).join(','));
  ok('기타 국가는 경도 보정 0분', other && other.minutes === 0);
  ok('미국·일본 방향이 서로 반대', us.minutes < 0 && jp.minutes > 0, us.minutes + '/' + jp.minutes);
  ok('나라 보정으로 시주가 달라지는 시각 존재', (function () {
    for (let h = 0; h < 24; h++) for (let mi = 0; mi < 60; mi += 5) {
      const a = M.compute({ year: 1990, month: 6, day: 15, hour: h, minute: mi, gender: '여' }, { jaMode: 'josi', longitudeMin: kr.minutes, applyDst: false });
      const b = M.compute({ year: 1990, month: 6, day: 15, hour: h, minute: mi, gender: '여' }, { jaMode: 'josi', longitudeMin: jp.minutes, applyDst: false });
      if (a.ganzhi.hour !== b.ganzhi.hour) return true;
    }
    return false;
  })());
}

/* ---------------- 11. 사주 × MBTI ---------------- */
{
  const C = require(path.join(__dirname, '..', 'js', 'content.js'));
  const s = M.compute({ year: 1993, month: 10, day: 22, hour: 14, minute: 15, gender: '여' }, { jaMode: 'josi' });
  const mb = C.sajuMbti(s);
  ok('MBTI 추정값 생성', !!mb && /^[EI][SN][TF][JP]$/.test(mb.code), mb && mb.code);
  ok('두 번째 유형은 한 글자만 다름', (function () {
    if (!mb) return false;
    let d = 0;
    for (let i = 0; i < 4; i++) if (mb.code[i] !== mb.alt[i]) d++;
    return d === 1;
  })(), mb && mb.code + '/' + mb.alt);
  ok('축 근거 4개', mb && mb.reasons.length === 4, String(mb && mb.reasons.length));
  ok('축 점수 0~100', mb && Object.keys(mb.scores).every((k) => mb.scores[k] >= 0 && mb.scores[k] <= 100), JSON.stringify(mb && mb.scores));
  const pair = C.mbtiPairing(s, mb);
  ok('찰떡 유형 3개', pair && pair.best.length === 3, String(pair && pair.best.length));
  ok('주의 유형 2개', pair && pair.care.length === 2, String(pair && pair.care.length));
  ok('찰떡·주의에 이유와 대처', pair && pair.best[0].why.length > 10 && pair.care[0].tip.length > 10);
  ok('내 유형은 찰떡에 없음', pair && pair.best.every((b) => b.code !== mb.code));
  const known = C.mbtiReading(s, 'ENFP');
  ok('내 MBTI를 넣으면 비교', known && known.mine.known === true && known.mine.code === 'ENFP' && !!known.note, known && known.note);

  // 사주가 다르면 MBTI도 갈린다
  const codes = {};
  for (let y = 1960; y < 2010; y += 2) {
    const x = M.compute({ year: y, month: (y % 12) + 1, day: 12, hour: 10, minute: 0, gender: y % 2 ? '여' : '남' }, { jaMode: 'josi' });
    const r = C.sajuMbti(x);
    codes[r.code] = (codes[r.code] || 0) + 1;
  }
  ok('연도별로 MBTI가 갈린다(6종 이상)', Object.keys(codes).length >= 6, JSON.stringify(codes));
}

/* ---------------- 12. 개인화: 사람마다 다른가 ---------------- */
{
  const C = require(path.join(__dirname, '..', 'js', 'content.js'));
  const samples = [
    { year: 1975, month: 3, day: 14, hour: 6, minute: 20, gender: '남' },
    { year: 1988, month: 11, day: 2, hour: 22, minute: 40, gender: '여' },
    { year: 1993, month: 10, day: 22, hour: 14, minute: 15, gender: '여' },
    { year: 1999, month: 7, day: 8, hour: 0, minute: 0, timeUnknown: true, gender: '남' },
    { year: 2004, month: 1, day: 29, hour: 3, minute: 10, gender: '여' },
    { year: 1962, month: 5, day: 3, hour: 18, minute: 45, gender: '남' }
  ];
  const sajus = samples.map((x) => M.compute(x, { jaMode: 'josi' }));
  const iljus = new Set(sajus.map((s) => s.ganzhi.day));
  ok('표본 6명의 일주가 5가지 이상', iljus.size >= 5, Array.from(iljus).join(','));

  let themeFail = 0, oneLineFail = 0;
  C.themes.forEach((theme) => {
    const lines = sajus.map((s) => C.buildReading(s, theme, { currentYear: 2026 }).summary.oneLine);
    if (new Set(lines).size < samples.length) oneLineFail++;
    const bodies = sajus.map((s) => C.buildReading(s, theme, { currentYear: 2026 })
      .chapters.map((c) => c.body.map((p) => String((p && p.voice) ? p.voice : p).trim()).join(' ')).join(' '));
    // 쌍별로 완전히 같은 본문이 있으면 실패
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) if (bodies[i] === bodies[j]) themeFail++;
    }
  });
  ok('전체 테마 모두 사람마다 한 줄 결론이 다름', oneLineFail === 0, oneLineFail + '개 테마에서 중복');
  ok('전체 테마 모두 본문이 완전히 같지 않음', themeFail === 0, themeFail + '건');

  // 시주 유무가 문장에 드러나는가
  const withTime = C.buildReading(sajus[2], C.themes[0], { currentYear: 2026 });
  const noTime = C.buildReading(sajus[3], C.themes[0], { currentYear: 2026 });
  const flat = (r) => r.chapters.map((c) => c.body.map((p) => String((p && p.voice) ? p.voice : p).trim()).join(' ')).join(' ');
  ok('시간 모름이면 6글자 안내', /여섯 글자/.test(flat(noTime)), '');
  ok('시간을 넣으면 시주 설명', /시주|태어난 시각의 글자는/.test(flat(withTime)), '');
  ok('시간 모름이면 시주 민감도 안내', /시주|시지|신강·신약/.test(flat(noTime)), '');

  // 조사 깨짐 방지: '이이', '가가', '(이)', '(가)', 이중 공백
  let styleBad = 0;
  C.themes.forEach((theme) => {
    sajus.forEach((s) => {
      const t = flat(C.buildReading(s, theme, { currentYear: 2026 }));
      if (/[가-힣]이이|\(\s*[이가]\s*\)|\s{2,}|(?<!\.)\.\.(?!\.)/.test(t)) styleBad++;
    });
  });
  ok('조사·공백 깨짐 없음', styleBad === 0, styleBad + '건');
}

/* ---------------- 13. MBTI 16유형 데이터 · 궁합 문장 개별화 ---------------- */
{
  const C = require(path.join(__dirname, '..', 'js', 'content.js'));
  const OFFICIAL = {
    ISTJ: '현실주의자', ISFJ: '수호자', INFJ: '옹호자', INTJ: '전략가',
    ISTP: '장인', ISFP: '모험가', INFP: '중재자', INTP: '논리술사',
    ESTP: '사업가', ESFP: '연예인', ENFP: '활동가', ENTP: '변론가',
    ESTJ: '경영자', ESFJ: '집정관', ENFJ: '선도자', ENTJ: '통솔자'
  };
  const FIELDS = ['name', 'aka', 'group', 'kw', 'line', 'self', 'love', 'strength', 'trigger', 'comm',
    'aid', 'friction', 'fix', 'aidTip', 'way'];
  ok('MBTI 16유형 프로필', Object.keys(C.mbtiProfiles).length === 16, String(Object.keys(C.mbtiProfiles).length));
  let fieldMiss = 0, nameMiss = [], groupMiss = [];
  Object.keys(OFFICIAL).forEach((code) => {
    const p = C.mbtiProfiles[code];
    if (!p) { fieldMiss++; return; }
    FIELDS.forEach((f) => {
      const v = p[f];
      if (f === 'kw') { if (!Array.isArray(v) || v.length < 3) fieldMiss++; }
      else if (f === 'name' || f === 'group') { if (!v) fieldMiss++; }
      else if (!v || String(v).length < 6) fieldMiss++;
    });
    if (p.name !== OFFICIAL[code]) nameMiss.push(code + ':' + p.name);
    if (['분석가형', '외교관형', '관리자형', '탐험가형'].indexOf(p.group) < 0) groupMiss.push(code);
  });
  ok('16유형 필수 필드 15개 모두 채움', fieldMiss === 0, fieldMiss + '건 누락');
  ok('16personalities 한국어 유형명 일치', nameMiss.length === 0, nameMiss.join(', '));
  ok('4개 역할군 배정', groupMiss.length === 0, groupMiss.join(','));
  ok('유형명 표가 프로필과 일치', Object.keys(OFFICIAL).every((c) => C.mbtiName[c] === OFFICIAL[c]));

  const sim = (a, b) => {
    const S = (t) => String(t).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter((x) => x.length > 6);
    const A = new Set(S(a)), B = new Set(S(b));
    let inter = 0;
    A.forEach((x) => { if (B.has(x)) inter++; });
    const uni = A.size + B.size - inter;
    return uni ? inter / uni : 1;
  };

  let worstBest = 0, worstCare = 0, dupText = 0, tfBad = 0, tfModeBad = 0, bestMiss = 0, careMiss = 0;
  let checked = 0;
  const combos = [];
  for (let y = 1962; y <= 2004; y += 6) {
    ['여', '남'].forEach((g) => {
      combos.push({ year: y, month: (y % 12) + 1, day: 12, hour: y % 23, minute: 0, gender: g });
    });
  }
  combos.forEach((inp) => {
    const s = M.compute(inp, { jaMode: 'josi' });
    const mb = C.mbtiReading(s);
    checked++;
    const bestTxt = mb.best.map((b) => b.why + ' ' + b.tip);
    const careTxt = mb.care.map((b) => b.why + ' ' + b.tip);
    if (new Set(bestTxt).size !== bestTxt.length) dupText++;
    if (new Set(careTxt).size !== careTxt.length) dupText++;
    for (let i = 0; i < bestTxt.length; i++) {
      for (let j = i + 1; j < bestTxt.length; j++) worstBest = Math.max(worstBest, sim(bestTxt[i], bestTxt[j]));
    }
    for (let i = 0; i < careTxt.length; i++) {
      for (let j = i + 1; j < careTxt.length; j++) worstCare = Math.max(worstCare, sim(careTxt[i], careTxt[j]));
    }
    if (mb.best.length !== 3) bestMiss++;
    if (mb.care.length !== 2) careMiss++;
    const myT = mb.mine.code.charAt(2) === 'T';
    mb.care.forEach((c) => {
      const theirT = c.code.charAt(2) === 'T';
      const why = c.why || '';
      // T 유형에게 F 설명, F 유형에게 T 설명이 붙으면 실패
      if (theirT && why.indexOf('맞는 말보다 마음이 먼저') >= 0) tfBad++;
      if (!theirT && why.indexOf('마음보다 결론이 먼저') >= 0) tfBad++;
      if (myT && !theirT) {
        if (why.indexOf('나는 결론과 사실이 먼저') < 0 || why.indexOf('맞는 말보다 마음이 먼저') < 0) tfModeBad++;
      } else if (!myT && theirT) {
        if (why.indexOf('나는 그 사람 기분이 먼저') < 0 || why.indexOf('마음보다 결론이 먼저') < 0) tfModeBad++;
      } else if (why.indexOf('나는 결론과 사실이 먼저') >= 0 || why.indexOf('나는 그 사람 기분이 먼저') >= 0) {
        tfModeBad++;
      }
      if (!c.tip || c.tip.length < 20) tfModeBad++;
    });
    mb.best.forEach((b) => {
      if (!b.why || b.why.indexOf(b.code) !== 0 || !b.tip) tfModeBad++;
    });
  });
  ok('궁합 표본 계산', checked >= 14, String(checked));
  ok('찰떡 3유형', bestMiss === 0, String(bestMiss));
  ok('주의 2유형', careMiss === 0, String(careMiss));
  ok('찰떡 3문장 최대 유사도 < 0.45', worstBest < 0.45, worstBest.toFixed(3));
  ok('주의 2문장 최대 유사도 < 0.35', worstCare < 0.35, worstCare.toFixed(3));
  ok('궁합 문장 중복 없음', dupText === 0, String(dupText));
  ok('T/F 설명 뒤바뀜 없음', tfBad === 0, String(tfBad));
  ok('T/F 문장 방향 정확', tfModeBad === 0, String(tfModeBad));
  ok('내 유형 설명 16유형 필드 연결', (function () {
    const s = M.compute(combos[0], { jaMode: 'josi' });
    const mb = C.sajuMbti(s);
    return !!(mb.line && mb.self && mb.love && mb.strength && mb.trigger && mb.comm && mb.keywords.length === 3);
  })());

  // 같은 상대 유형이라도 내 사주가 다르면 문장이 달라진다
  {
    const a = C.mbtiReading(M.compute(combos[0], { jaMode: 'josi' }));
    const b = C.mbtiReading(M.compute(combos[4], { jaMode: 'josi' }));
    const shared = a.best.filter((x) => b.best.some((y) => y.code === x.code));
    ok('사주가 다르면 궁합 문장도 달라짐', shared.length === 0 || shared.every((x) => {
      const other = b.best.filter((y) => y.code === x.code)[0];
      return other.why !== x.why;
    }), shared.map((x) => x.code).join(','));
  }
}

/* ---------------- 14. 현재 상황 · 티저 · 스토리 프리뷰 ---------------- */
{
  const C = require(path.join(__dirname, '..', 'js', 'content.js'));
  const inp = { year: 1993, month: 10, day: 22, hour: 14, minute: 15, gender: '여' };
  const s = M.compute(inp, { jaMode: 'josi' });
  const theme = C.themes.filter((t) => t.id === 'reunion')[0];
  const flat = (r) => r.chapters.map((c) => c.body.map((p) => String((p && p.voice) ? p.voice : p).trim()).join(' ')).join(' ');

  const withSit = C.buildReading(s, theme, {
    currentYear: 2026,
    situation: { relation: '연애중' }
  });
  const text = flat(withSit);
  ok('연애 상태가 문장에 반영', text.indexOf('지금 만나는 사람이 있다고 하셨죠') >= 0);
  ok('상황 요약이 1장에 노출', /지금은 연애중 자리라고 하셨죠/.test(withSit.chapters[0].body.join(' ')));
  ok('상황이 결과 객체에 담김', withSit.situation.relation === '연애중' && !('name' in withSit.situation) && !('job' in withSit.situation) && !('concern' in withSit.situation));

  const noSit = C.buildReading(s, theme, { currentYear: 2026 });
  ok('상황을 비우면 원래 문장', flat(noSit).indexOf('하셨죠') < 0, '');
  ok('상황 없으면 situation 비어 있음', Object.keys(noSit.situation).length === 0);

  const norm = C.normalizeSituation({ name: '  유진  ', relation: '이혼', job: '직장인', concern: 'x'.repeat(120) });
  ok('닉네임·직업·고민은 받지 않는다', norm.name === undefined && norm.job === undefined && norm.concern === undefined && Object.keys(norm).length === 0);
  ok('잘못된 연애 상태 값은 버림', C.normalizeSituation({ relation: '연애중' }).relation === '연애중' && C.normalizeSituation({ relation: '이혼' }).relation === undefined);
  ok('연애 상태 선택지 4종', C.relationOptions.length === 4);
  ok('타로·별자리·올인원은 서비스에서 제거', C.tarotDraw === undefined && C.allInOne === undefined && C.bloodTypes === undefined && C.zodiacProfile === undefined && M.zodiacOf === undefined);

  // 티저 · FAQ
  let teaserMiss = 0, faqMiss = 0, maskMiss = 0;
  C.themes.forEach((t) => {
    if (!t.teaser || t.teaser.length !== 3) teaserMiss++;
    else if (!t.teaser.some((x) => /O{1,}월|OO|O{2,}년/.test(x))) maskMiss++;
    if (!t.faq || t.faq.length < 2) faqMiss++;
    t.faq && t.faq.forEach((f) => { if (!f.q || !f.a || f.a.length < 20) faqMiss++; });
  });
  ok('20테마 티저 3줄', teaserMiss === 0 && C.themes.length === 20, teaserMiss + '/' + C.themes.length);
  ok('티저 마스킹 표기', maskMiss === 0, String(maskMiss));
  ok('테마 FAQ 2개 이상', faqMiss === 0, String(faqMiss));
  ok('공통 FAQ 존재', C.faqGeneral.length >= 3);

  // 신규 테마
  const skin = C.themes.filter((t) => t.id === 'skinship')[0];
  const tojeong = C.themes.filter((t) => t.id === 'tojeong')[0];
  ok('속궁합 테마', !!skin && skin.partner === true && skin.price === '9,900원');
  ok('토정비결 테마', !!tojeong && tojeong.price === '8,900원' && tojeong.focus === 'fate');
  // 3단 가격표: 첫 체험 990원(1인 1회) · 단건 정가 6,900~9,900원 · 패스 14,900/29,900원
  const paidThemes = C.themes.filter((t) => !t.free);
  const priceNums = paidThemes.map((t) => parseInt(String(t.price).replace(/[^0-9]/g, ''), 10));
  ok('유료 테마 19개', paidThemes.length === 19, String(paidThemes.length));
  ok('단건 정가 6,900~9,900원 구간', priceNums.every((n) => n >= 6900 && n <= 9900 && n % 100 === 0), priceNums.join(','));
  ok('가격 4단계(6,900/7,900/8,900/9,900)', ['6900', '7900', '8900', '9900'].every((n) => priceNums.indexOf(+n) >= 0),
    Array.from(new Set(priceNums)).sort().join(','));
  ok('무료 테마(오늘의 기운) 유지', C.themes.filter((t) => t.free).length === 1 && C.themes.filter((t) => t.free)[0].id === 'today');
  ok('주력 심층 테마 7,900~8,900원', ['reunion', 'compat', 'wealth', 'biz', 'seun', 'tojeong'].every((id) => {
    const t = C.themes.filter((x) => x.id === id)[0];
    const n = t ? parseInt(String(t.price).replace(/[^0-9]/g, ''), 10) : 0;
    return n >= 7900 && n <= 8900;
  }));
  ok('프리미엄 테마 9,900원', ['skinship', 'shaman-f', 'exorcist-f', 'exorcist-m', 'yeomra'].every((id) => {
    const t = C.themes.filter((x) => x.id === id)[0];
    return t && t.price === '9,900원';
  }));
  ok('신규 테마가 홈 섹션에 포함', C.sections.some((x) => x.ids.indexOf('skinship') >= 0) &&
    C.sections.some((x) => x.ids.indexOf('tojeong') >= 0));
  ok('섹션 합계 = 테마 수', C.sections.reduce((a, x) => a + x.ids.length, 0) === C.themes.length);

  const skinRead = C.buildReading(s, skin, { currentYear: 2026 });
  ok('속궁합 3장에 온도 계산', skinRead.chapters[2].body.join(' ').indexOf('수(회복과 거리)') >= 0);
  const tj = C.buildReading(s, tojeong, { currentYear: 2026 });
  const tjText = tj.chapters[2].body.join(' ');
  ok('토정비결 12달 문장', (tjText.match(/사주 \d+월\(/g) || []).length === 12, String((tjText.match(/사주 \d+월\(/g) || []).length));
  ok('토정비결 절입 안내', tjText.indexOf('입춘') >= 0 && tjText.indexOf('절입') >= 0);

  const rows = C.monthlyFortune(s, 2027);
  ok('월운 12행', rows.length === 12);
  ok('월운 결 계산', rows.every((m) => m.tone && m.advice && typeof m.score === 'number'));
  ok('월운 첫 달 = 인월', rows[0].ganZhi === '임인', rows[0].ganZhi);

  // 스토리 프리뷰 — 닉네임 입력을 받지 않으므로 항상 '손님' 인트로
  const pv = C.buildPreview(s, theme, { currentYear: 2026, situation: { name: '유진', relation: '솔로' } });
  ok('프리뷰 인트로 이름(닉네임 없음)', pv.intro.title === '손님, 오셨어요', pv.intro.title);
  ok('프리뷰에 이름·직업·고민 미반영', pv.beats.every((b) => b.text.indexOf('유진') < 0 && b.text.indexOf('직장인') < 0));
  ok('프리뷰 독백 6개 이상', pv.beats.length >= 6, String(pv.beats.length));
  ok('프리뷰 문장 모두 채워짐', pv.beats.every((b) => b.label && b.text.length > 10));
  ok('결정적 해 공개 훅', pv.close.line.indexOf('문을 닫고') >= 0, pv.close.line);
  ok('전환 연도가 실제 계산', pv.turn && pv.turn.year >= 2027 && pv.turn.year <= 2036,
    JSON.stringify(pv.turn && pv.turn.year));
  ok('전환 연도 근거', pv.turn && /대운|세운/.test(pv.turn.note), pv.turn && pv.turn.note);
  const pvNo = C.buildPreview(s, theme, { currentYear: 2026 });
  ok('이름 없으면 기본 인트로', pvNo.intro.title === '손님, 오셨어요', pvNo.intro.title);
  ok('프리뷰 테마 이미지 경로', pv.theme && pv.theme.img === theme.img, pv.theme && pv.theme.img);
  ok('프리뷰 4주 한자 카드', pv.pillars && pv.pillars.year && pv.pillars.month && pv.pillars.day &&
    /^[\u4e00-\u9fff]{2}$|^[\u4e00-\u9fff]{2}$/.test(pv.pillars.day.hanja || ''), JSON.stringify(pv.pillars && pv.pillars.day));
  ok('프리뷰 티저 포함', pv.teaser.length === 3);
  ok('프리뷰 닫는 안내에 1장 나머지 포함', pv.close.note.indexOf('1장 나머지') >= 0, pv.close.note);

  // 맛보기 티저 원천 — 20테마 모두 1장 도입부 5문단 이상, 후속 질문이 있는 테마는 첫 답변 160자 초과
  let ch1Short = 0, qaShort = 0, fuThemes = 0;
  C.themes.forEach((t) => {
    const r = C.buildReading(s, t, { currentYear: 2026 });
    if (!r.chapters[0] || r.chapters[0].body.length < 5) ch1Short++;
    const f = C.followups(s, t, { currentYear: 2026 });
    if (f.length) {
      fuThemes++;
      if (String(f[0].a || '').length <= 150) qaShort++;
    }
  });
  ok('20테마 1장 본문 5문단 이상(맛보기 원천)', ch1Short === 0, String(ch1Short));
  ok('후속 질문 테마 첫 답변 150자 초과(맛보기 절단 대상)', fuThemes >= 18 && qaShort === 0, fuThemes + ' / ' + qaShort);
  const dy = C.decisiveYear(s, 2026);
  ok('전환 연도 단독 호출', dy && dy.year > 2026 && dy.age > 0);
}

/* ---------------- 13. 별자리 · 크로스 · 추천 · 궁합 · 월운 · 올인원 ---------------- */
{
  const C = require(path.join(__dirname, '..', 'js', 'content.js'));

  /* 13-2. 사주 × MBTI 크로스 */
  const s = M.compute({ year: 1993, month: 10, day: 22, hour: 8, minute: 0, timeUnknown: false, gender: '여' }, { jaMode: 'josi' });
  const cross = C.crossReading(s, 'ENFP');
  ok('크로스 카드 생성', !!cross && cross.bars.length === 5);
  ok('크로스 한 줄 = 일간 상징 + MBTI 별명', /을 품은|를 품은/.test(cross.title) && cross.title.indexOf('활동가') >= 0, cross.title);
  ok('크로스 일치도 32~97', cross.match >= 32 && cross.match <= 97, String(cross.match));
  ok('크로스 주도 오행 표시', !!cross.sajuMain && !!cross.mbtiMain, cross.sajuMain + '/' + cross.mbtiMain);
  const REL_NAMES = ['일치형', '뿌리강화형', '발산형', '단련형', '보완형'];
  ok('관계형 이름이 5가지 중 하나', REL_NAMES.indexOf(cross.relation.name) >= 0, cross.relation.name);
  const seenRel = {};
  const CROSS_USERS = [
    [1993, 10, 22, 8], [1988, 2, 29, 15], [1975, 6, 3, 6], [2001, 8, 19, 21], [1969, 12, 5, 11], [1990, 4, 12, 3]
  ];
  CROSS_USERS.forEach(function (u) {
    const us = M.compute({ year: u[0], month: u[1], day: u[2], hour: u[3], minute: 0, timeUnknown: false, gender: '여' }, { jaMode: 'josi' });
    ['INTJ', 'ISFJ', 'ENFP', 'ESTP', 'INFJ', 'ENTJ', 'ISFP', 'ENTP'].forEach(function (code) {
      const x = C.crossReading(us, code);
      seenRel[x.relation.name] = 1;
    });
  });
  ok('크로스 관계형 5가지 모두 재현', Object.keys(seenRel).length === 5, Object.keys(seenRel).join(','));
  ['ENFP', 'INTJ', 'ESFP'].forEach(function (code) {
    const x = C.crossReading(s, code);
    ok('관계형 해설 채워짐 ' + code, x.relationText.length > 60, String(x.relationText.length));
  });
  ok('MBTI 환산 오행 합 100', (function () {
    const mix = C.mbtiElementMix('ENFP');
    const sum = ['목', '화', '토', '금', '수'].reduce(function (a, k) { return a + mix.pct[k]; }, 0);
    return Math.abs(sum - 100) <= 1;
  })());

  /* 13-3. 나에게 꼭맞는 추천 12종 */
  const life = C.lifestyleReads(s, 'ENFP');
  ok('추천 카테고리 12개', life.length === 12, String(life.length));
  ok('추천 카드 제목 모두 존재', life.every(function (c) { return c.title && c.title.length > 5; }));
  ok('BEST + 대안 2개', life.filter(function (c) { return !c.flash && !c.set; })
    .every(function (c) { return c.items.length === 3 && c.items[0].best === true; }));
  ok('추천 근거 태그', life.filter(function (c) { return !c.flash && !c.set; })
    .every(function (c) { return c.items[0].tags.length >= 1 && c.items[0].tags.length <= 3; }));
  ok('컬러 카드에 헥스 코드', life.filter(function (c) { return c.key === 'color'; })[0].items
    .every(function (it) { return /^#[0-9A-F]{6}$/i.test(it.hex || ''); }));
  ok('면접 전략 4개 이상', life.filter(function (c) { return c.key === 'interview'; })[0].items.length >= 4);
  ok('행운 세트 4항목', life.filter(function (c) { return c.key === 'lucky'; })[0].setItems.length === 4);
  ok('같은 사주는 같은 추천', JSON.stringify(C.lifestyleReads(s, 'ENFP')) === JSON.stringify(life));
  const s2 = M.compute({ year: 1988, month: 2, day: 29, hour: 15, minute: 0, timeUnknown: false, gender: '남' }, { jaMode: 'josi' });
  const life2 = C.lifestyleReads(s2, 'ISTJ');
  const diffCount = life.filter(function (c, i) { return !c.set && !c.flash && c.items[0].name !== life2[i].items[0].name; }).length;
  ok('다른 사주는 추천이 갈린다', diffCount >= 3, String(diffCount));

  /* 13-4. 관계별 궁합 */
  const partner = M.compute({ year: 1996, month: 3, day: 14, hour: 12, minute: 0, timeUnknown: true, gender: '남' }, { jaMode: 'josi' });
  ok('관계 유형 7종', C.compatRelations.length === 7, String(C.compatRelations.length));
  const cp = C.compatReading(s, partner, 'love', 'ENFP', 'ISTJ');
  ok('궁합 점수 18~96', cp.score >= 18 && cp.score <= 96, String(cp.score));
  ok('궁합 사주 근거', cp.sajuLine.length > 30);
  ok('궁합 십성 근거', cp.godLine.indexOf('들어옵니다') >= 0);
  ok('궁합 MBTI 문장', cp.mbtiKnown && cp.mbtiLine.indexOf('×') >= 0, cp.mbtiLine.slice(0, 40));
  ok('궁합 조언 3개 · 주의 2개', cp.advice.length === 3 && cp.watch.length === 2);
  const cpNo = C.compatReading(s, partner, 'love', 'ENFP', '');
  ok('상대 MBTI 모르면 MBTI 문장 비움', !cpNo.mbtiKnown, cpNo.mbtiLine);
  const cpWork = C.compatReading(s, partner, 'work', 'ENFP', 'ISTJ');
  ok('관계 유형별 조언이 다르다', cp.advice.join(' ') !== cpWork.advice.join(' '));
  ok('관계 유형 라벨', cpWork.relation.label === '직장 동료', cpWork.relation.label);

  /* 13-5. 월운 · 행운의 날 · 연간 */
  const plan = C.monthPlan(s, 2027);
  ok('월운 12달', plan.months.length === 12, String(plan.months.length));
  ok('이번 달 행 포함', plan.thisMonth && plan.thisMonth.now === true);
  ok('월 점수 20~96', plan.months.every(function (m) { return m.total >= 20 && m.total <= 96; }));
  ok('영역 5개 점수', plan.months.every(function (m) {
    return ['job', 'money', 'love', 'health', 'study'].every(function (k) { return m.areas[k] >= 22 && m.areas[k] <= 95; });
  }));
  ok('행운의 날 1~3개', plan.months.every(function (m) { return m.lucky.length >= 1 && m.lucky.length <= 3; }));
  ok('조심할 날 1~2개', plan.months.every(function (m) { return m.care.length >= 1 && m.care.length <= 2; }));
  ok('행운일이 그 달 안에 있다', plan.months.every(function (m) {
    return m.lucky.every(function (d) { return d.m === m.no && d.d >= 1 && d.d <= 31 && /^[가-힣]{2}$/.test(d.ganZhi); });
  }));
  ok('행운일·조심할 날 겹치지 않음', plan.months.every(function (m) {
    return !m.lucky.some(function (a) { return m.care.some(function (b) { return a.d === b.d; }); });
  }));
  ok('월 결·할 일·피할 일', plan.months.every(function (m) { return m.tone && m.good && m.bad; }));

  const an = C.annualReading(s, 2027, 'ENFP');
  ok('연간 총운 20~96', an.total >= 20 && an.total <= 96, String(an.total));
  ok('연간 5대 영역', an.areaList.length === 5 && an.areaList.every(function (a) { return a.score >= 22 && a.score <= 95; }));
  ok('상·하반기 해설', an.half.first.text.length > 20 && an.half.second.text.length > 20);
  ok('기회의 달 3 · 조심할 달 2', an.goodMonths.length === 3 && an.careMonths.length === 2,
    an.goodMonths.join(',') + ' / ' + an.careMonths.join(','));
  ok('연간 MBTI 한 줄', an.mbtiLine.indexOf('ENFP') >= 0, an.mbtiLine.slice(0, 30));
  ok('연간 변수 문장', an.variable.length > 20);
  ok('2027 간지 = 정미', an.ganZhi === '정미', an.ganZhi);

  /* 13-6. 2027 정미년 삼재 체크 · 월별 하이라이트 (2026-12-21 추가) */
  // 칼럼(10-samjae-and-aekmagi·16-2027-samjae-zodiac)의 연도표와 100% 일치해야 한다
  const SAMJAE_COLUMN = [
    [2025, '을사', '돼지·토끼·양', '들삼재'], [2026, '병오', '돼지·토끼·양', '눌삼재'], [2027, '정미', '돼지·토끼·양', '날삼재'],
    [2028, '무신', '호랑이·말·개', '들삼재'], [2029, '기유', '호랑이·말·개', '눌삼재'], [2030, '경술', '호랑이·말·개', '날삼재'],
    [2031, '신해', '소·뱀·닭', '들삼재'], [2032, '임자', '소·뱀·닭', '눌삼재'], [2033, '계축', '소·뱀·닭', '날삼재'],
    [2034, '갑인', '쥐·용·원숭이', '들삼재'], [2035, '을묘', '쥐·용·원숭이', '눌삼재'], [2036, '병진', '쥐·용·원숭이', '날삼재']
  ];
  const sjBad = SAMJAE_COLUMN.filter(function (row) {
    const x = C.samjaeOfYear(row[0]);
    return !x || x.ganzhi !== row[1] || x.samjaeLabel !== row[2] || x.stage !== row[3];
  });
  ok('삼재 연도표 2025~2036 = 기존 칼럼과 100% 일치', sjBad.length === 0, sjBad.map(function (r) { return r[0] + ':' + JSON.stringify(C.samjaeOfYear(r[0])); }).slice(0, 3).join(' / '));
  ok('2027 정미년 삼재띠 = 해묘미(돼지·토끼·양) · 날삼재', (function () {
    const x = C.samjaeOfYear(2027);
    return x.samjaeAnimals.join('·') === '돼지·토끼·양' && x.stage === '날삼재' && x.startYear === 2025 &&
      x.memberBranches.map(function (b) { return M.branches[b].animal; }).sort().join('·') === ['돼지', '토끼', '양'].sort().join('·');
  })());
  // 1995-05-10 돼지띠 → 2027 날삼재(마지막 해), 2025 들·2026 눌 단계
  const sd = M.compute({ year: 1995, month: 5, day: 10, hour: 8, minute: 0, timeUnknown: false, gender: '여' }, { jaMode: 'jasi' });
  const sjD = C.samjaeFor(sd, 2027);
  ok('돼지띠(1995) → 2027 날삼재 · 단계 [2025 들, 2026 눌, 2027 날]', sjD.isSamjae === true && sjD.userAnimal === '돼지' && sjD.stage === '날삼재' &&
    sjD.span.map(function (x) { return x.year + x.stage + (x.active ? '*' : ''); }).join(' ') === '2025들삼재 2026눌삼재 2027날삼재*' &&
    sjD.span[2].active === true, JSON.stringify(sjD.span));
  // 1993-10-22 닭띠 → 2027 삼재 아님, 다음 삼재 2031~2033(들·눌·날)
  const sjN = C.samjaeFor(s, 2027);
  ok('닭띠(1993) → 2027 삼재 아님 · 다음 삼재 2031 들삼재', sjN.isSamjae === false && sjN.userAnimal === '닭' && sjN.startYear === 2031 &&
    sjN.span.map(function (x) { return x.year + x.stage; }).join(' ') === '2031들삼재 2032눌삼재 2033날삼재', String(sjN.startYear));
  // 띠는 입춘 기준 사주년 — 1996-02-01은 입춘 전이라 여전히 1995(돼지)띠다
  const beforeIp = M.compute({ year: 1996, month: 2, day: 1, hour: 12, minute: 0, timeUnknown: false, gender: '여' }, { jaMode: 'jasi' });
  const afterIp = M.compute({ year: 1996, month: 2, day: 10, hour: 12, minute: 0, timeUnknown: false, gender: '여' }, { jaMode: 'jasi' });
  ok('삼재 띠는 입춘 기준(1996-02-01 돼지띠 → 삼재 / 1996-02-10 쥐띠 → 아님)',
    beforeIp.sajuYear === 1995 && C.samjaeFor(beforeIp, 2027).isSamjae === true &&
    afterIp.sajuYear === 1996 && C.samjaeFor(afterIp, 2027).isSamjae === false,
    beforeIp.sajuYear + '/' + afterIp.sajuYear);
  // 월별 하이라이트 — monthlyFortune(월운 엔진) 점수 상위 3·하위 3이고, 시기 챕터의 monthlyHighlight와 모순 없음
  const ya = C.yearAhead(s, 2027);
  ok('2027 yearAhead: 간지 정미·양의 해', ya && ya.ganzhi === '정미' && ya.zodiac === '양');
  ok('2027 좋은 달 3개·조심할 달 3개(중복 없음)', ya.good.length === 3 && ya.care.length === 3 &&
    ya.good.every(function (m) { return ya.care.every(function (c) { return c.no !== m.no; }); }) &&
    ya.good.every(function (m) { return ya.good.filter(function (x) { return x.no === m.no; }).length === 1; }));
  ok('2027 월별 점수 = monthlyFortune 점수와 동일', (function () {
    const rows = C.monthlyFortune(s, 2027);
    return ya.good.concat(ya.care).every(function (m) {
      const r = rows.filter(function (x) { return x.no === m.no; })[0];
      return r && r.score === m.score && r.tone === m.tone && r.ganZhi === m.ganZhi;
    });
  })());
  ok('2027 좋은 달 = 점수 상위 3 · 조심할 달 = 점수 하위 3', (function () {
    const rows = C.monthlyFortune(s, 2027).slice().sort(function (a, b) { return b.score - a.score || a.no - b.no; });
    const top3 = rows.slice(0, 3).map(function (m) { return m.no; }).sort(function (a, b) { return a - b; }).join(',');
    const bot3 = rows.slice(-3).map(function (m) { return m.no; }).sort(function (a, b) { return a - b; }).join(',');
    return ya.good.map(function (m) { return m.no; }).join(',') === top3 && ya.care.map(function (m) { return m.no; }).join(',') === bot3;
  })());
  ok('시기 챕터 월운 하이라이트(monthlyHighlight)와 모순 없음', (function () {
    const hl = C.helper.monthlyHighlight(s, 2027);
    const goodNos = ya.good.map(function (m) { return m.no - 1; });
    const careNos = ya.care.map(function (m) { return m.no - 1; });
    return hl.best.every(function (b) { return goodNos.indexOf(b.m.idx) >= 0; }) && careNos.indexOf(hl.worst.m.idx) >= 0;
  })());
  // 다양한 생년월일에서도 항상 3개씩·모순 없음
  const probeDates = [[1984, 2, 10], [1990, 3, 4], [1995, 5, 10], [2001, 11, 3], [1978, 7, 7], [2008, 1, 20]];
  ok('여러 사주에서 2027 좋은 달·조심할 달 3개씩 유지', probeDates.every(function (d) {
    const p = M.compute({ year: d[0], month: d[1], day: d[2], hour: 9, minute: 0, timeUnknown: false, gender: '여' }, { jaMode: 'jasi', longitudeMin: -32 });
    const a = C.yearAhead(p, 2027);
    return a.good.length === 3 && a.care.length === 3 && a.samjae && typeof a.samjae.isSamjae === 'boolean' &&
      a.good.every(function (m) { return m.label && m.tone && m.ganZhi; });
  }));

}


console.log('');
if (failures.length) {
  console.log('실패 목록:');
  failures.forEach(f => console.log('  ✗ ' + f));
}
console.log(`결과: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
