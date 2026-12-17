/**
 * KASI(한국천문연구원) 교차 검수 테스트
 * 실행: node tools/test-kasi-cross.js
 *
 * 구미야 엔진(js/manseryeok.js · js/lunar.js · js/jeolgi-table.js)을 한국천문연구원이
 * 공표한 값과 맞대어 본다. 기준값은 tools/kasi-fixtures.js 에 고정해 두었고,
 * 이 테스트는 네트워크를 쓰지 않는다. 사이트 실행 중에도 외부 API를 부르지 않는다.
 *
 *  1. 24절기 입기 시각 — KASI 「24기 입기 시각(1920~2100)」 1970~2035년 1,584개
 *  2. 음양력 변환 — KASI 음양력 조회 양력 49일 · 음력 28일(윤달 21개)
 *  3. 일진·세차 — 같은 조회의 일진·세차
 *  4. 2026년 달력자료 — 음력 12달 1일
 *  5. 표준시·서머타임 — IANA tzdata Asia/Seoul (1954~1961 +8:30, 1987~1988 서머타임)
 *  6. 자시 3관법 — 밤 11시·자정 경계의 일주·시주를 KASI 일진과 대조
 */
'use strict';
const fs = require('fs');
const path = require('path');
const M = require(path.join(__dirname, '..', 'js', 'manseryeok.js'));
const L = require(path.join(__dirname, '..', 'js', 'lunar.js'));
const F = require(path.join(__dirname, 'kasi-fixtures.js'));

let pass = 0, fail = 0;
const failures = [];

function ok(name, cond, detail) {
  if (cond) { pass++; return true; }
  fail++; failures.push(name + (detail ? ' — ' + detail : ''));
  return false;
}

/* ------------------------------------------------------------------ *
 * 1. 24절기 — KASI 「24기 입기 시각(1920~2100)」 (KST=UTC+9, 분 단위)
 * ------------------------------------------------------------------ */
{
  const years = Object.keys(F.TERMS).map(Number).sort();
  ok('KASI 절기 기준값 1970~2035년 66년', years.length === 66 && years[0] === 1970 && years[65] === 2035,
    years.length + '년 ' + years[0] + '~' + years[years.length - 1]);

  let compared = 0, worst = 0, worstInfo = '', differentDates = [], offBy1MinPlus = [];
  years.forEach(function (year) {
    const line = F.TERMS[year];
    if (!ok('KASI 절기 ' + year + '년 24개', line && line.length === 192, line && String(line.length))) return;
    for (let i = 0; i < 24; i++) {
      const cell = line.substr(i * 8, 8);
      const mo = +cell.substr(0, 2), dd = +cell.substr(2, 2), hh = +cell.substr(4, 2), mi = +cell.substr(6, 2);
      const t = M.termKST(year, i);
      compared++;
      if (t.m !== mo || t.d !== dd) {
        differentDates.push(year + ' ' + M.termNames[i] + ' 구미야 ' + t.m + '/' + t.d + ' ' + t.h + ':' + t.mi +
          ' vs KASI ' + mo + '/' + dd + ' ' + hh + ':' + mi);
        continue;
      }
      const diff = (t.h * 60 + t.mi + t.s / 60) - (hh * 60 + mi);
      if (Math.abs(diff) > Math.abs(worst)) {
        worst = diff;
        worstInfo = year + ' ' + M.termNames[i] + ' 구미야 ' + t.h + ':' + String(t.mi).padStart(2, '0') + ':' +
          String(t.s).padStart(2, '0') + ' vs KASI ' + hh + ':' + String(mi).padStart(2, '0');
      }
      if (Math.abs(diff) > 1.0) {
        offBy1MinPlus.push(year + ' ' + M.termNames[i] + ' ' + diff.toFixed(2) + '분');
      }
    }
  });

  ok('KASI 절기 1,584개 전부 대조', compared === 1584, String(compared));
  ok('KASI 절기 날짜 불일치 0건', differentDates.length === 0, differentDates.slice(0, 5).join(' / '));
  ok('KASI 절기 시각 1분 이상 벌어진 값 0건', offBy1MinPlus.length === 0, offBy1MinPlus.slice(0, 5).join(' / '));
  ok('KASI 절기 최대 오차 1분 이내', Math.abs(worst) <= 1.0, worst.toFixed(2) + '분 ' + worstInfo);
  console.log('  · KASI 24절기 1,584개 대조 · 최대 오차 ' + worst.toFixed(2) + '분 (' + worstInfo + ')');

  // 1970~2035년은 내장 절기 표를 쓴다(그 밖은 VSOP87 직접 계산)
  const inTable = [1970, 1993, 2018, 2026, 2035].every(function (y) { return M.termKST(y, 2).source === 'table'; });
  ok('1970~2035년 절기는 내장 표 사용', inTable);
  ok('표 범위(1940~2035) 일치', M.tableRange[0] === 1940 && M.tableRange[1] === 2035, M.tableRange.join('~'));
}

/* ------------------------------------------------------------------ *
 * 2. 음양력 변환 — KASI 음양력 조회
 * ------------------------------------------------------------------ */
{
  let bad = [], compared = 0;
  F.SOLAR_TO_LUNAR.forEach(function (row) {
    const y = row.solar[0], m = row.solar[1], d = row.solar[2];
    const back = L.solarToLunar(y, m, d);
    compared++;
    const label = y + '-' + m + '-' + d;
    if (!back.ok) { bad.push('solarToLunar 실패 ' + label); return; }
    if (back.y !== row.lunar[0] || back.m !== row.lunar[1] || back.d !== row.lunar[2] || !!back.isLeap !== row.lunar[3]) {
      bad.push(label + ' 구미야 ' + back.y + '-' + back.m + '-' + back.d + (back.isLeap ? '윤' : '') +
        ' vs KASI ' + row.lunar[0] + '-' + row.lunar[1] + '-' + row.lunar[2] + (row.lunar[3] ? '윤' : ''));
    }
  });
  ok('KASI 양력→음력 ' + F.SOLAR_TO_LUNAR.length + '일 100% 일치', compared === F.SOLAR_TO_LUNAR.length && bad.length === 0,
    bad.slice(0, 5).join(' / '));

  let bad2 = [], compared2 = 0;
  F.LUNAR_TO_SOLAR.forEach(function (row) {
    const ly = row.lunar[0], lm = row.lunar[1], ld = row.lunar[2], leap = row.lunar[3];
    const out = L.lunarToSolar(ly, lm, ld, leap);
    compared2++;
    const label = ly + '-음력' + lm + '-' + ld + (leap ? '(윤)' : '');
    if (!out.ok) { bad2.push(label + ' 실패: ' + out.error); return; }
    if (out.y !== row.solar[0] || out.m !== row.solar[1] || out.d !== row.solar[2]) {
      bad2.push(label + ' 구미야 ' + out.y + '-' + out.m + '-' + out.d +
        ' vs KASI ' + row.solar[0] + '-' + row.solar[1] + '-' + row.solar[2]);
    }
  });
  ok('KASI 음력→양력 ' + F.LUNAR_TO_SOLAR.length + '일 100% 일치', compared2 === F.LUNAR_TO_SOLAR.length && bad2.length === 0,
    bad2.slice(0, 5).join(' / '));

  // 1970~2026년 윤달 배치 — KASI가 윤달이라고 한 달과 우리 표의 leapMonth가 같은가
  const leapRows = F.LUNAR_TO_SOLAR.filter(function (r) { return r.lunar[3]; });
  const leapBad = leapRows.filter(function (r) { return L.leapMonth(r.lunar[0]) !== r.lunar[1]; })
    .map(function (r) { return r.lunar[0] + '년 leapMonth=' + L.leapMonth(r.lunar[0]) + ' vs KASI 윤' + r.lunar[1] + '월'; });
  ok('윤달 배치(KASI 윤달 ' + leapRows.length + '개) 일치', leapRows.length >= 20 && leapBad.length === 0, leapBad.slice(0, 5).join(' / '));

  // 윤달이 없는 해에 윤달을 넣으면 거절
  const noLeap = L.lunarToSolar(2026, 6, 1, true);
  ok('윤달 없는 해의 윤달 입력 거절', noLeap.ok === false && /윤달이 없습니다/.test(noLeap.error), noLeap.error);
}

/* ------------------------------------------------------------------ *
 * 3. 일진·세차 — KASI 음양력 조회
 * ------------------------------------------------------------------ */
{
  let badIljin = [], badYear = [], yearSkipped = 0;
  F.SOLAR_TO_LUNAR.forEach(function (row) {
    const y = row.solar[0], m = row.solar[1], d = row.solar[2];
    const label = y + '-' + m + '-' + d;
    const gz = M.dayGanzhi(y, m, d).ganZhi;
    if (gz !== row.iljin) badIljin.push(label + ' 구미야 ' + gz + ' vs KASI ' + row.iljin);

    const s = M.compute({ year: y, month: m, day: d, hour: 12, minute: 0, gender: '여' }, { longitudeMin: 0, applyDst: true });
    const lunarYear = L.solarToLunar(y, m, d);
    // KASI 세차는 음력년 기준 — 설날~입춘 사이는 사주년(입춘 기준)과 다르므로 그 구간만 건너뛴다
    if (lunarYear.ok && lunarYear.y !== s.sajuYear) { yearSkipped++; return; }
    if (s.ganzhi.year !== row.yearGz) badYear.push(label + ' 구미야 ' + s.ganzhi.year + ' vs KASI ' + row.yearGz);
  });
  ok('KASI 일진 ' + F.SOLAR_TO_LUNAR.length + '일 100% 일치', badIljin.length === 0, badIljin.slice(0, 5).join(' / '));
  ok('KASI 세차 100% 일치(설날~입춘 구간 ' + yearSkipped + '일 제외)', badYear.length === 0, badYear.slice(0, 5).join(' / '));

  let badLunarIljin = [];
  F.LUNAR_TO_SOLAR.forEach(function (row) {
    const gz = M.dayGanzhi(row.solar[0], row.solar[1], row.solar[2]).ganZhi;
    if (gz !== row.iljin) badLunarIljin.push(row.solar.join('-') + ' 구미야 ' + gz + ' vs KASI ' + row.iljin);
  });
  ok('음력 입력 경로의 일진도 일치', badLunarIljin.length === 0, badLunarIljin.slice(0, 5).join(' / '));
}

/* ------------------------------------------------------------------ *
 * 4. 2026년 달력자료 — 음력 각 달 1일
 * ------------------------------------------------------------------ */
{
  let bad = [];
  F.LUNAR_2026.forEach(function (row) {
    const out = L.lunarToSolar(2026, row.month, 1, false);
    if (!out.ok || out.y !== row.solar[0] || out.m !== row.solar[1] || out.d !== row.solar[2]) {
      bad.push('음력 ' + row.month + '월 1일 구미야 ' + (out.ok ? out.y + '-' + out.m + '-' + out.d : out.error) +
        ' vs KASI ' + row.solar.join('-'));
      return;
    }
    const gz = M.dayGanzhi(row.solar[0], row.solar[1], row.solar[2]).ganZhi;
    if (gz !== row.iljin) bad.push('음력 ' + row.month + '월 1일 일진 구미야 ' + gz + ' vs KASI ' + row.iljin);
  });
  ok('KASI 2026 달력자료 음력 12달 1일 일치', F.LUNAR_2026.length === 12 && bad.length === 0, bad.slice(0, 5).join(' / '));
}

/* ------------------------------------------------------------------ *
 * 5. 표준시·서머타임 — IANA tzdata Asia/Seoul
 * ------------------------------------------------------------------ */
{
  let bad = [];
  F.TZ_OFFSETS.forEach(function (r) {
    const got = M.koreaOffsetHours(r[0], r[1], r[2], r[3], r[4]);
    const want = r[5];
    // 1908년 이전 지방평균시(+8:27:52)는 소수점 아래가 길어 1초까지 봐준다
    if (Math.abs(got - want) > 1 / 3600) {
      bad.push(r[0] + '-' + r[1] + '-' + r[2] + ' ' + r[3] + ':' + String(r[4]).padStart(2, '0') +
        ' 구미야 ' + got.toFixed(4) + ' vs tzdata ' + want);
    }
  });
  ok('표준시·서머타임 ' + F.TZ_OFFSETS.length + '개 시각 일치', bad.length === 0, bad.slice(0, 5).join(' / '));

  // 1954~1961년 +8:30, 1987·1988년 서머타임의 시각 경계
  ok('1954-03-21 이전 +9:00 → 이후 +8:30', M.koreaOffsetHours(1954, 3, 20, 23, 0) === 9 && M.koreaOffsetHours(1954, 3, 21, 0, 30) === 8.5);
  ok('1961-08-10 +8:30 → +9:00', M.koreaOffsetHours(1961, 8, 9, 23, 0) === 8.5 && M.koreaOffsetHours(1961, 8, 10, 0, 30) === 9);
  ok('1959년 서머타임은 5/3 시작(4월은 아님)', M.koreaOffsetHours(1959, 4, 10, 12, 0) === 8.5 && M.koreaOffsetHours(1959, 5, 3, 1, 0) === 9.5);
  ok('1960년 서머타임은 9/18 종료', M.koreaOffsetHours(1960, 9, 17, 23, 0) === 9.5 && M.koreaOffsetHours(1960, 9, 18, 0, 30) === 8.5);
  ok('1987년 서머타임 02:00 시작', M.koreaOffsetHours(1987, 5, 10, 1, 59) === 9 && M.koreaOffsetHours(1987, 5, 10, 2, 0) === 10);
  ok('1987년 서머타임 03:00 종료', M.koreaOffsetHours(1987, 10, 11, 2, 59) === 10 && M.koreaOffsetHours(1987, 10, 11, 3, 0) === 9);
  ok('1988년 서머타임 02:00 시작·03:00 종료',
    M.koreaOffsetHours(1988, 5, 8, 1, 59) === 9 && M.koreaOffsetHours(1988, 5, 8, 2, 0) === 10 &&
    M.koreaOffsetHours(1988, 10, 9, 2, 59) === 10 && M.koreaOffsetHours(1988, 10, 9, 3, 0) === 9);

  // 서머타임이 일주·시주에 실제로 반영되는가 (1987-06-15 03:00 → 표준시 02:00 → 축시)
  const dst = M.compute({ year: 1987, month: 6, day: 15, hour: 3, minute: 0, gender: '여' }, { jaMode: 'jasi' });
  ok('1987 서머타임 03:00 = 축시', dst.pillars.hour && dst.pillars.hour.branchKo === '축', dst.pillars.hour && dst.pillars.hour.branchKo);
  const noDst = M.compute({ year: 1987, month: 6, day: 15, hour: 3, minute: 0, gender: '여' }, { jaMode: 'jasi', applyDst: false });
  ok('서머타임 보정을 끄면 03:00 = 인시', noDst.pillars.hour && noDst.pillars.hour.branchKo === '인', noDst.pillars.hour && noDst.pillars.hour.branchKo);
  const old = M.compute({ year: 1955, month: 6, day: 15, hour: 12, minute: 0, gender: '여' }, { jaMode: 'jasi' });
  ok('1955년(+9:30) 오프셋이 결과에 기록됨', old.flags.offsetHours === 9.5, String(old.flags.offsetHours));
}

/* ------------------------------------------------------------------ *
 * 6. 자시 3관법 — KASI 일진과 대조
 * ------------------------------------------------------------------ */
{
  // 기준 날짜와 다음 날의 KASI 일진을 함께 가진 짝을 고른다
  const byDate = {};
  F.SOLAR_TO_LUNAR.forEach(function (r) { byDate[r.solar.join('-')] = r.iljin; });
  function nextKey(key) {
    const p = key.split('-').map(Number);
    const n = M.addDays(p[0], p[1], p[2], 1);
    return n.y + '-' + n.m + '-' + n.d;
  }
  const pairs = Object.keys(byDate).filter(function (k) { return !!byDate[nextKey(k)]; }).sort();

  ok('자시 검수용 연속 날짜 짝 5개 이상', pairs.length >= 5, String(pairs.length));

  function gzIndex(name) {
    const s = name[0], b = name[1];
    const stem = M.stems.findIndex(function (x) { return x.ko === s; });
    const branch = M.branches.findIndex(function (x) { return x.ko === b; });
    return { stem: stem, branch: branch, idx: M.ganZhiName(stem, branch) === name ? true : false };
  }
  // 시두법: 자시 천간 = (일간 % 5) * 2
  function jaStemOf(dayGzName) {
    const stem = M.stems.findIndex(function (x) { return x.ko === dayGzName[0]; });
    return M.stems[((stem % 5) * 2) % 10].ko;
  }

  // 관법만 보기 위해 진태양시·서머타임 보정을 끈다(그 보정은 5절에서 따로 검수)
  const BASE = { longitudeMin: 0, applyDst: false };

  let bad = [];
  pairs.forEach(function (key) {
    const p = key.split('-').map(Number);
    const nextP = nextKey(key).split('-').map(Number);
    const today = byDate[key], tomorrow = byDate[nextKey(key)];

    // 22:30(해시) — 세 관법 모두 그날 일진, 해시
    ['jasi', 'midnight', 'splitJasi'].forEach(function (mode) {
      const s = M.compute({ year: p[0], month: p[1], day: p[2], hour: 22, minute: 30, gender: '여' }, { jaMode: mode, longitudeMin: BASE.longitudeMin, applyDst: BASE.applyDst });
      if (s.ganzhi.day !== today) bad.push(key + ' 22:30 ' + mode + ' 일주 ' + s.ganzhi.day + ' ≠ ' + today);
      if (s.pillars.hour.branchKo !== '해') bad.push(key + ' 22:30 ' + mode + ' 시지 ' + s.pillars.hour.branchKo);
    });

    // 23:30(야자시) — 관법마다 일주·시주가 갈린다
    const jasi = M.compute({ year: p[0], month: p[1], day: p[2], hour: 23, minute: 30, gender: '여' }, { jaMode: 'jasi', longitudeMin: BASE.longitudeMin, applyDst: BASE.applyDst });
    if (jasi.ganzhi.day !== tomorrow) bad.push(key + ' 23:30 jasi 일주 ' + jasi.ganzhi.day + ' ≠ ' + tomorrow);
    if (jasi.ganzhi.hour !== jaStemOf(tomorrow) + '자') bad.push(key + ' 23:30 jasi 시주 ' + jasi.ganzhi.hour + ' ≠ ' + jaStemOf(tomorrow) + '자');

    const mid = M.compute({ year: p[0], month: p[1], day: p[2], hour: 23, minute: 30, gender: '여' }, { jaMode: 'midnight', longitudeMin: BASE.longitudeMin, applyDst: BASE.applyDst });
    if (mid.ganzhi.day !== today) bad.push(key + ' 23:30 midnight 일주 ' + mid.ganzhi.day + ' ≠ ' + today);
    if (mid.ganzhi.hour !== jaStemOf(today) + '자') bad.push(key + ' 23:30 midnight 시주 ' + mid.ganzhi.hour + ' ≠ ' + jaStemOf(today) + '자');

    const split = M.compute({ year: p[0], month: p[1], day: p[2], hour: 23, minute: 30, gender: '여' }, { jaMode: 'splitJasi', longitudeMin: BASE.longitudeMin, applyDst: BASE.applyDst });
    if (split.ganzhi.day !== today) bad.push(key + ' 23:30 splitJasi 일주 ' + split.ganzhi.day + ' ≠ ' + today);
    if (split.ganzhi.hour !== jaStemOf(tomorrow) + '자') bad.push(key + ' 23:30 splitJasi 시주 ' + split.ganzhi.hour + ' ≠ ' + jaStemOf(tomorrow) + '자');

    // 00:30(조자시) — 세 관법 모두 다음 날 일진
    ['jasi', 'midnight', 'splitJasi'].forEach(function (mode) {
      const s = M.compute({ year: nextP[0], month: nextP[1], day: nextP[2], hour: 0, minute: 30, gender: '여' }, { jaMode: mode, longitudeMin: BASE.longitudeMin, applyDst: BASE.applyDst });
      if (s.ganzhi.day !== tomorrow) bad.push(nextKey(key) + ' 00:30 ' + mode + ' 일주 ' + s.ganzhi.day + ' ≠ ' + tomorrow);
      if (s.ganzhi.hour !== jaStemOf(tomorrow) + '자') bad.push(nextKey(key) + ' 00:30 ' + mode + ' 시주 ' + s.ganzhi.hour);
    });

    // 01:30 — 축시
    const chuk = M.compute({ year: nextP[0], month: nextP[1], day: nextP[2], hour: 1, minute: 30, gender: '여' }, { jaMode: 'jasi', longitudeMin: BASE.longitudeMin, applyDst: BASE.applyDst });
    if (chuk.pillars.hour.branchKo !== '축') bad.push(nextKey(key) + ' 01:30 시지 ' + chuk.pillars.hour.branchKo);
  });
  ok('자시 3관법 ' + pairs.length + '짝 · 일주·시주 KASI 일진과 일치', bad.length === 0, bad.slice(0, 6).join(' / '));
  console.log('  · 자시 3관법 ' + pairs.length + '짝(정자시설·자정 기준·야자시설) × 5시각 대조');

  // 옛 저장값 호환
  const legacyJosi = M.compute({ year: 2026, month: 10, day: 5, hour: 23, minute: 40, gender: '남' }, { jaMode: 'josi', longitudeMin: 0, applyDst: false });
  const newJasi = M.compute({ year: 2026, month: 10, day: 5, hour: 23, minute: 40, gender: '남' }, { jaMode: 'jasi', longitudeMin: BASE.longitudeMin, applyDst: BASE.applyDst });
  ok("옛 저장값 'josi' = 'jasi'", legacyJosi.ganzhi.day === newJasi.ganzhi.day && legacyJosi.ganzhi.hour === newJasi.ganzhi.hour &&
    legacyJosi.jaMode === 'jasi', legacyJosi.ganzhi.day + '/' + newJasi.ganzhi.day);
  const legacyYaja = M.compute({ year: 2026, month: 10, day: 5, hour: 23, minute: 40, gender: '남' }, { jaMode: 'yaja', longitudeMin: 0, applyDst: false });
  const newMid = M.compute({ year: 2026, month: 10, day: 5, hour: 23, minute: 40, gender: '남' }, { jaMode: 'midnight', longitudeMin: BASE.longitudeMin, applyDst: BASE.applyDst });
  ok("옛 저장값 'yaja' = 'midnight'", legacyYaja.ganzhi.day === newMid.ganzhi.day && legacyYaja.jaMode === 'midnight');

  // 관법 정보 3종
  ok('자시 관법 3종 제공', M.jaModes.length === 3 && M.jaModes.map(function (x) { return x.key; }).join(',') === 'jasi,midnight,splitJasi',
    M.jaModes.map(function (x) { return x.key; }).join(','));
  ok('자시 관법마다 안내 문구', M.jaModes.every(function (x) { return x.label && x.note && x.short; }));
}

/* ------------------------------------------------------------------ *
 * 7. 회귀 방지 — 사이트가 실행 중에 외부 API를 부르지 않는다
 * ------------------------------------------------------------------ */
{
  const jsDir = path.join(__dirname, '..', 'js');
  const hits = fs.readdirSync(jsDir).filter(function (f) { return /\.js$/.test(f); })
    .filter(function (f) { return /astro\.kasi\.re\.kr|apis\.data\.go\.kr/.test(fs.readFileSync(path.join(jsDir, f), 'utf8')); });
  ok('런타임 코드가 KASI API를 호출하지 않음', hits.length === 0, hits.join(', '));
  ok('검수 기준값은 개발용 tools/에만 있음', fs.existsSync(path.join(__dirname, 'kasi-fixtures.js')));
}

console.log('');
if (failures.length) {
  console.log('실패 목록:');
  failures.forEach(function (f) { console.log('  ✗ ' + f); });
}
console.log('결과: ' + pass + ' 통과 / ' + fail + ' 실패');
process.exit(fail ? 1 : 0);
