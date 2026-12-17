/**
 * 대규모 품질 시뮬레이션 — 전 테마 · 전 기능 · 문장·조사·중복 전수 검사
 * ---------------------------------------------------------------------------
 *  · 120명의 가상 사용자(1940~2015년, 양력/음력/윤달, 시간 모름, 남/여, 국내/보정 없음)
 *  · 20개 테마 전부 + 5대 요소 올인원 + 크로스 + 연간/월간 + 추천 12종 + 궁합 7종
 *  · 16개 MBTI 입력 전부, 4개 혈액형 전부, 타로 22장 전부를 실제로 생성
 *  · 검사 항목
 *     ① 사람마다 문장이 실제로 다른가 (중복 문단 비율, 쌍별 유사도)
 *     ② 문자열 오류 (undefined·NaN·null·[object Object]·깨진 괄호/문장부호)
 *     ③ 조사 오류 (은/는·이/가·을/를·으로/로·과/와·이라/라, 영문 약자 포함)
 *     ④ 읽기 쉬움 (설명 없는 명리 용어, 지나치게 긴 문장)
 *     ⑤ 입력 변화 반영 (음력 왕복·출생지 경계·성별 대운·MBTI 16종)
 *     ⑥ MBTI 궁합 16×16 전수 — 찰떡/주의 중복, T/F·E/I·S/N·J/P 축 모순
 *     ⑦ 현재 상황 반영과 비움 시 누출 0
 *     ⑧ 리포트 구성요소 계산값 범위·개수·태그·궁합 점수대
 * 실행: node tools/simulate-quality.js [--sample] [--users=120]
 */
'use strict';
const path = require('path');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'js', 'manseryeok.js'));
const C = require(path.join(ROOT, 'js', 'content.js'));
const L = require(path.join(ROOT, 'js', 'lunar.js'));

const argv = process.argv.slice(2);
const SHOW_SAMPLE = argv.includes('--sample');
const USER_COUNT = (function () {
  const hit = argv.find((a) => a.indexOf('--users=') === 0);
  return hit ? Math.max(1, parseInt(hit.split('=')[1], 10) || 120) : 120;
})();

/* ---------------- 결정적 난수 ---------------- */
let seed = 20261216;
function rnd() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
function pickFrom(arr) { return arr[Math.floor(rnd() * arr.length) % arr.length]; }
function intBetween(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }

const MBTI = ['ISTJ', 'ISFJ', 'INFJ', 'INTJ', 'ISTP', 'ISFP', 'INFP', 'INTP',
  'ESTP', 'ESFP', 'ENFP', 'ENTP', 'ESTJ', 'ESFJ', 'ENFJ', 'ENTJ'];
const BLOOD = ['A', 'B', 'O', 'AB'];
const CITIES = ['seoul', 'busan', 'daegu', 'incheon', 'gwangju', 'daejeon', 'ulsan', 'jeju', 'none'];
const HOURS = [0, 1, 2, 3, 5, 7, 9, 11, 13, 15, 18, 21, 23];
const NAMES = ['서윤', '민준', '지우', '하린', '도윤', '수아', '예준', '가은', '은우', '소율'];

function makeUsers(n) {
  const users = [];
  for (let i = 0; i < n; i++) {
    // 1940~2015년을 고르게 덮는다
    let year = 1940 + Math.floor(i * 76 / n);
    if (year > 2015) year = 2015;
    let month = intBetween(1, 12);
    let day = intBetween(1, 28);
    let calendar = 'solar';
    let lunarLeap = false;
    const lunarSlot = i % 5 === 0;
    if (lunarSlot) {
      const lm = L.leapMonth(year);
      if (i % 10 === 0 && lm) {
        calendar = 'lunar';
        lunarLeap = true;
        month = lm;
        day = intBetween(1, Math.min(15, L.monthLength(year, lm, true)));
      } else {
        calendar = 'lunar';
        lunarLeap = false;
        day = intBetween(1, Math.min(28, L.monthLength(year, month, false)));
      }
    }
    const timeUnknown = i % 8 === 0;
    users.push({
      id: i + 1, year, month, day,
      hour: timeUnknown ? 0 : pickFrom(HOURS),
      minute: timeUnknown ? 0 : pickFrom([0, 5, 10, 23, 25, 40, 55]),
      timeUnknown,
      gender: i % 2 === 0 ? '여' : '남',
      city: CITIES[i % CITIES.length],
      calendar, lunarLeap,
      mbti: MBTI[i % 16],
      blood: BLOOD[i % 4],
      name: NAMES[i % NAMES.length]
    });
  }
  return users;
}

function computeUser(u) {
  const city = M.cityByKey(u.city) || M.cityByKey('none');
  const opts = { jaMode: 'josi', longitudeMin: city.minutes, applyDst: true };
  const saju = M.compute({
    year: u.year, month: u.month, day: u.day,
    hour: u.hour, minute: u.minute, timeUnknown: u.timeUnknown, gender: u.gender,
    calendar: u.calendar, lunarLeap: u.lunarLeap
  }, opts);
  return { saju, opts };
}

/* ---------------- 문자열·조사 도구 ---------------- */
function paragraphsOf(reading) {
  const out = [];
  reading.chapters.forEach((ch) => {
    ch.body.forEach((p) => {
      const t = (p && typeof p === 'object') ? p.voice : p;
      if (t) out.push(String(t).trim());
    });
  });
  return out;
}
function sentencesOf(text) {
  return String(text).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 8);
}
function jaccard(a, b) {
  const A = new Set(sentencesOf(a)), B = new Set(sentencesOf(b));
  let inter = 0;
  A.forEach((x) => { if (B.has(x)) inter++; });
  const uni = A.size + B.size - inter;
  return uni ? inter / uni : 1;
}

/** 한국어 받침 판정 — content.js의 josa와 같은 규칙(괄호·영문 약자 포함) */
function hasJong(word) {
  let w = String(word || '').trim();
  while (w.length) {
    const tail = w.charAt(w.length - 1);
    if ('"\'’”)]}».,!?'.indexOf(tail) >= 0) { w = w.slice(0, -1); continue; }
    break;
  }
  if (!w) return false;
  const c = w.charCodeAt(w.length - 1);
  if (c >= 0xAC00 && c <= 0xD7A3) return (c - 0xAC00) % 28 !== 0;
  const last = w.charAt(w.length - 1).toUpperCase();
  if (last >= 'A' && last <= 'Z') return 'NMLR'.indexOf(last) >= 0;
  if (last >= '0' && last <= '9') return '013678'.indexOf(last) >= 0;
  return false;
}

/* 문자열 오류 — JSON으로 직렬화하면 사라지는 undefined도 잡으려 객체를 직접 훑는다 */
const STRING_BAD_RE = /undefined|NaN|\[object Object\]|\bnull\b|\$\{|%s|\{\d+\}|\uFFFD/;
function walkStrings(obj, where, visit, depth) {
  depth = depth || 0;
  if (depth > 14 || obj == null) return;
  if (typeof obj === 'string') { visit(obj, where); return; }
  if (typeof obj === 'number') {
    if (!isFinite(obj)) visit(String(obj), where);
    return;
  }
  if (Array.isArray(obj)) { obj.forEach((x, i) => walkStrings(x, where + '[' + i + ']', visit, depth + 1)); return; }
  if (typeof obj === 'object') {
    Object.keys(obj).forEach((k) => {
      if (k === 'saju' || k === 'partnerSaju' || k === 'theme' || k === 'character') return;
      walkStrings(obj[k], where + '.' + k, visit, depth + 1);
    });
  }
}

function styleIssuesOf(s) {
  const out = [];
  if (STRING_BAD_RE.test(s)) out.push('문자열 오류(' + (s.match(STRING_BAD_RE) || [''])[0] + ')');
  if (/[ \t]{2,}/.test(s)) out.push('이중 공백');
  // 말줄임표(...)는 허용하고, 우연히 붙은 마침표(..)만 잡는다
  const masked = s.replace(/\.\.\./g, '…');
  if (/\.\./.test(masked)) out.push('이중 마침표');
  if (/\s+[,.;:!?]/.test(masked)) out.push('문장부호 앞 공백');
  if (/[,;:]\s*[.!?]/.test(masked)) out.push('겹친 문장부호');
  if (/\(\s*\)|\[\s*\]/.test(s)) out.push('빈 괄호');
  if (s !== s.trim()) out.push('앞뒤 공백');
  if (sentencesOf(s).some((x) => x.length > 170)) out.push('긴 문장');
  return out;
}

/** 동적 값 뒤 조사 검사 — 텍스트 안에서 토큰+조사 조합을 찾아 받침과 대조한다 */
function particleIssuesOf(text, tokens) {
  const out = [];
  const re = /(?<![가-힣])([가-힣]{1,5}|[A-Z]{1,4})(은|는|이|가|을|를|으로|로|과|와|이라|라)(?![가-힣])/g;
  let m;
  // 오탐이 잦은 일반 단어(명사+조사가 우연히 겹침)는 제외
  const SKIP = { '가을': 1, '나을': 1, '마을': 1, '그은': 1 };
  while ((m = re.exec(text))) {
    const tok = m[1];
    if (SKIP[tok]) continue;
    if (m[0] === '양가') continue; // '양가(兩家)'는 조사가 아니라 단어
    if (tokens.indexOf(tok) < 0) continue;
    const p = m[2];
    const jong = hasJong(tok);
    const lastHangul = tok.replace(/[^가-힣]/g, '');
    if (!lastHangul && !/^[A-Z]+$/.test(tok)) continue;
    let want;
    if (p === '은' || p === '는') want = jong ? '은' : '는';
    else if (p === '이' || p === '가') want = jong ? '이' : '가';
    else if (p === '을' || p === '를') want = jong ? '을' : '를';
    else if (p === '과' || p === '와') want = jong ? '과' : '와';
    else if (p === '이라' || p === '라') want = jong ? '이라' : '라';
    else if (p === '으로' || p === '로') {
      const cc = lastHangul ? lastHangul.charCodeAt(lastHangul.length - 1) : 0;
      const rieul = cc >= 0xAC00 && cc <= 0xD7A3 && (cc - 0xAC00) % 28 === 8;
      want = (jong && !rieul) ? '으로' : '로';
    }
    if (want && p !== want) {
      out.push({ kind: tok + ' + ' + p + ' (→ ' + tok + want + ')', ctx: text.slice(Math.max(0, m.index - 12), m.index + m[0].length + 14) });
    }
  }
  return out;
}

function tokensFor(saju) {
  const t = [];
  ['목', '화', '토', '금', '수'].forEach((x) => t.push(x));
  ['year', 'month', 'day', 'hour'].forEach((k) => { if (saju.pillars[k]) t.push(saju.pillars[k].ko); });
  Object.keys(M.cityByKey ? {} : {}); // noop
  t.push(saju.ganzhi.year, saju.ganzhi.month, saju.ganzhi.day, saju.ganzhi.hour);
  ['장생', '목욕', '관대', '임관', '제왕', '쇠', '병', '사', '묘', '절', '태', '양'].forEach((x) => t.push(x));
  ['천을귀인', '도화살', '역마살', '화개살', '양인살', '백호대살', '괴강살'].forEach((x) => t.push(x));
  ['비견', '겁재', '식신', '상관', '편재', '정재', '편관', '정관', '편인', '정인'].forEach((x) => t.push(x));
  ['자축합', '인해합', '묘술합', '진유합', '사신합', '오미합',
    '묘유충', '사해충', '인신충', '자오충', '진술충', '축미충',
    '묘진해', '신해해', '유술해', '인사해', '자미해', '축오해',
    '사신파', '술미파', '오묘파', '인해파', '자유파', '진축파',
    '사신형', '술미형', '오오형', '유유형', '인사형', '인신형', '자묘형', '진진형', '축미형', '축술형', '해해형'].forEach((x) => t.push(x));
  t.push('신강', '신약', '중화', '태강', '태약', '매우 강', '강', '약', '매우 약');
  MBTI.forEach((x) => { t.push(x); x.split('').forEach((c) => t.push(c)); });
  // 괄호 풀이가 붙은 십성 표기
  ['비견', '겁재', '식신', '상관', '편재', '정재', '편관', '정관', '편인', '정인'].forEach((name) => {
    const key = Object.keys(C.tenGodText).filter((k) => C.tenGodText[k].name === name)[0];
    if (key) {
      const gl = { bigyeon: '내 힘으로 서는 기운', geobjae: '경쟁하고 몫을 나누는 기운', siksin: '만들고 먹여 살리는 기운', sanggwan: '말과 재주로 표현하는 기운', pyeonjae: '여러 길로 들어오는 돈', jeongjae: '한 우물에서 버는 돈', pyeongwan: '압박을 힘으로 바꾸는 기운', jeonggwan: '책임과 자리를 지키는 기운', pyeonin: '직관으로 파고드는 기운', jeongin: '배우고 보호받는 기운' }[key];
      if (gl) t.push(name + '(' + gl + ')');
    }
  });
  return t;
}

/* ---------------- 어려운 용어 사전 ---------------- */
const HARD_TERMS = ['식상생재', '관인상생', '정인', '편인', '정재', '편재', '정관', '편관', '비견', '겁재', '식신', '상관',
  '12운성', '합충형파해', '공망', '삼합', '반합', '육합', '천간충', '지지충', '지지형', '지지파', '지지해', '신강', '신약', '양인', '백호', '도화'];

function jargonAudit(text) {
  const explained = {};
  HARD_TERMS.forEach((term) => {
    if (new RegExp(term + '[^()]{0,6}\\([^)]{1,40}\\)').test(text)) explained[term] = true;
    if (new RegExp('\\([^)]{0,40}' + term + '[^)]{0,40}\\)').test(text)) explained[term] = true;
  });
  const hits = [];
  HARD_TERMS.forEach((term) => {
    if (explained[term]) return;
    const idx = text.indexOf(term);
    if (idx >= 0) hits.push({ term, ctx: text.slice(Math.max(0, idx - 10), idx + term.length + 18) });
  });
  return hits;
}

/* ---------------- 실행 ---------------- */
function main() {
  const users = makeUsers(USER_COUNT);
  const rows = [];
  const errors = [];
  const textIssues = [];
  const particleHits = [];
  const jargonHits = [];
  const themeTexts = {};      // themeId → [ {userId, oneLine, paras, text} ]
  const mbtiCodes = {};
  const mbtiReport = { pairs: [], dup: 0, tfBad: 0, modeBad: 0, count: 0, axisBad: 0, setBad: 0, worst: null };
  const sitReport = { tested: 0, miss: 0, noSitLeak: 0 };
  let readings = 0, paragraphCount = 0, sentenceCount = 0, previews = 0, followupAnswers = 0, customAnswers = 0;

  function auditText(s, where, tokens) {
    styleIssuesOf(s).forEach((x) => textIssues.push({ where, issue: x, s: s.slice(0, 140) }));
    if (tokens) particleIssuesOf(s, tokens).forEach((h) => particleHits.push({ where, ...h }));
  }

  users.forEach((u) => {
    let saju, opts;
    try {
      const r = computeUser(u);
      saju = r.saju; opts = r.opts;
    } catch (e) {
      errors.push('U' + u.id + ' 계산 실패: ' + e.message);
      return;
    }
    const tokens = tokensFor(saju);
    const partnerRow = rows.length ? rows[(rows.length * 7 + 3) % rows.length] : null;
    const sit = {
      name: u.name, relation: ['솔로', '연애중', '기혼', '돌싱'][u.id % 4],
      job: ['직장인', '프리랜서·전문직', '사업', '취준생', '학생', '무직·수험생'][u.id % 6],
      concern: ['이번 달에 이직을 해야 할지 고민이에요', '그 사람에게 다시 연락해도 될까요', '큰 지출을 지금 해도 될까요'][u.id % 3]
    };

    C.themes.forEach((theme) => {
      try {
        const reading = C.buildReading(saju, theme, {
          currentYear: 2026,
          situation: u.id % 3 === 0 ? sit : null,
          partnerSaju: theme.partner && partnerRow && partnerRow !== null ? partnerRow.saju : null
        });
        readings++;
        const paras = paragraphsOf(reading);
        paragraphCount += paras.length;
        const text = paras.join(' ');
        sentencesOf(text).forEach((s) => sentenceCount++);
        styleIssuesOf(text).forEach((x) => textIssues.push({ where: 'U' + u.id + '/' + theme.id, issue: x, s: text.slice(0, 140) }));
        particleIssuesOf(text, tokens).forEach((h) => particleHits.push({ where: 'U' + u.id + '/' + theme.id, ...h }));
        jargonAudit(text).forEach((h) => jargonHits.push({ uid: u.id, tid: theme.id, ...h }));
        // 한 풀이 안에서 똑같은 문단이 두 번 나오면 복붙 오류
        const seenP = {};
        paras.forEach((p) => { seenP[p] = (seenP[p] || 0) + 1; });
        Object.keys(seenP).forEach((p) => {
          if (seenP[p] > 1) textIssues.push({ where: 'U' + u.id + '/' + theme.id, issue: '한 풀이 안 문단 중복', s: p.slice(0, 120) });
        });
        (themeTexts[theme.id] = themeTexts[theme.id] || []).push({ uid: u.id, oneLine: reading.summary.oneLine, paras, text });

        // 미리보기·후속 질문·자유 질문도 같은 검사
        const pv = C.buildPreview(saju, theme, { currentYear: 2026, situation: u.id % 3 === 0 ? sit : null });
        previews++;
        walkStrings(pv, 'U' + u.id + '/preview/' + theme.id, (s, w) => auditText(s, w, tokens));
        const fq = C.followups(saju, theme, { currentYear: 2026, situation: u.id % 3 === 0 ? sit : null });
        followupAnswers += fq.length;
        fq.forEach((item, qi) => {
          walkStrings(item, 'U' + u.id + '/follow/' + theme.id + '/' + qi, (s, w) => auditText(s, w, tokens));
        });
        const customQ = ['제 MBTI는 뭐고 이번 달에 이사해도 될까요?', '재회할 수 있을까?', '돈은 언제 들어와?', '올해 건강 괜찮아?'][u.id % 4];
        const ca = C.customAnswer(saju, theme, customQ);
        customAnswers++;
        walkStrings(ca, 'U' + u.id + '/custom/' + theme.id, (s, w) => auditText(s, w, tokens));
      } catch (e) {
        errors.push('U' + u.id + '/' + theme.id + ' 풀이 실패: ' + e.message);
      }
    });

    /* ---- MBTI (사용자가 넣은 유형 + 추정) ---- */
    try {
      const mb = C.mbtiReading(saju, u.mbti);
      if (!mb) errors.push('U' + u.id + ' MBTI 결과 없음');
      else {
        mbtiReport.count++;
        if (mb.mine.code !== u.mbti) mbtiReport.axisBad++;
        if (mb.mine.known !== true) mbtiReport.axisBad++;
        mbtiCodes[u.mbti] = (mbtiCodes[u.mbti] || 0) + 1;
        checkMbtiResult(mb, mbtiReport, 'U' + u.id);
        walkStrings(mb, 'U' + u.id + '/mbti', (s, w) => auditText(s, w, tokens));
      }
    } catch (e) {
      errors.push('U' + u.id + ' MBTI 실패: ' + e.message);
    }

    /* ---- 현재 상황 반영 ---- */
    try {
      const theme = C.themes.find((t) => t.id === 'reunion');
      const concern = '이번 달에 이직을 해야 할지 고민이에요';
      const sit2 = { name: '테스트', relation: '솔로', job: '직장인', concern };
      const withSit = C.buildReading(saju, theme, { currentYear: 2026, situation: sit2 });
      const flatSit = withSit.chapters.map((c) => c.body.map((p) => String((p && p.voice) ? p.voice : p)).join(' ')).join(' ');
      sitReport.tested++;
      if (flatSit.indexOf(concern) < 0 || flatSit.indexOf('테스트님') < 0) sitReport.miss++;
      const noSit = C.buildReading(saju, theme, { currentYear: 2026 });
      const flatNo = noSit.chapters.map((c) => c.body.map((p) => String((p && p.voice) ? p.voice : p)).join(' ')).join(' ');
      if (flatNo.indexOf('하셨죠') >= 0 || flatNo.indexOf('테스트님') >= 0) sitReport.noSitLeak++;
    } catch (e) {
      errors.push('U' + u.id + ' 상황 반영 실패: ' + e.message);
    }

    rows.push({ u, saju, opts });
  });

  /* ---------- ① 중복 · 유사도 ---------- */
  const dupReport = [];
  Object.keys(themeTexts).forEach((tid) => {
    const list = themeTexts[tid];
    const counter = {};
    list.forEach((r) => r.paras.forEach((p) => { counter[p] = (counter[p] || 0) + 1; }));
    const totalParas = list.reduce((a, r) => a + r.paras.length, 0);
    const duplicated = Object.keys(counter).filter((k) => counter[k] > 1)
      .reduce((a, k) => a + (counter[k] - 1), 0);
    const pairs = [];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) pairs.push(jaccard(list[i].text, list[j].text));
    }
    pairs.sort((a, b) => a - b);
    const avg = pairs.reduce((a, b) => a + b, 0) / (pairs.length || 1);
    const p95 = pairs[Math.floor(pairs.length * 0.95)] || 0;
    const max = pairs.length ? pairs[pairs.length - 1] : 0;
    const oneLineUnique = new Set(list.map((r) => r.oneLine)).size;
    dupReport.push({
      theme: tid, users: list.length,
      dupRate: +(duplicated / (totalParas || 1)).toFixed(3),
      avgSim: +avg.toFixed(3), p95Sim: +p95.toFixed(3), maxSim: +max.toFixed(3),
      oneLineUnique, oneLineRate: +(oneLineUnique / list.length).toFixed(3)
    });
  });
  dupReport.sort((a, b) => b.avgSim - a.avgSim);

  /* ---------- ③ 입력 변화 반영 ---------- */
  const inputChecks = [];
  let lunarSame = 0, lunarTested = 0;
  rows.slice(0, Math.min(30, rows.length)).forEach(({ u, saju }) => {
    if (u.calendar !== 'solar') return;
    lunarTested++;
    const lun = saju.input.solarToLunar;
    if (!lun) return;
    try {
      const again = M.compute({
        year: lun.y, month: lun.m, day: lun.d, calendar: 'lunar', lunarLeap: lun.isLeap,
        hour: u.hour, minute: u.minute, timeUnknown: u.timeUnknown, gender: u.gender
      }, { jaMode: 'josi', longitudeMin: M.cityByKey(u.city).minutes, applyDst: true });
      if (again.ganzhi.year === saju.ganzhi.year && again.ganzhi.day === saju.ganzhi.day) lunarSame++;
      else inputChecks.push('음력 왕복 불일치 U' + u.id);
    } catch (e) {
      inputChecks.push('음력 왕복 실패 U' + u.id + ': ' + e.message);
    }
  });
  let cityDiff = 0, cityTested = 0;
  const cityExamples = [];
  for (let h = 0; h < 24; h++) {
    for (let mi = 0; mi < 60; mi += 5) {
      const a = M.compute({ year: 1990, month: 6, day: 15, hour: h, minute: mi, gender: '여' }, { jaMode: 'josi', longitudeMin: -32, applyDst: true });
      const b = M.compute({ year: 1990, month: 6, day: 15, hour: h, minute: mi, gender: '여' }, { jaMode: 'josi', longitudeMin: -24, applyDst: true });
      cityTested++;
      if (a.ganzhi.hour !== b.ganzhi.hour) {
        cityDiff++;
        if (cityExamples.length < 3) cityExamples.push(h + ':' + String(mi).padStart(2, '0') + ' 서울 ' + a.ganzhi.hour + ' / 부산 ' + b.ganzhi.hour);
      }
    }
  }
  let genderDiff = 0;
  rows.slice(0, 10).forEach(({ u }) => {
    const m1 = M.compute({ year: u.year, month: u.month, day: u.day, hour: u.hour, minute: u.minute, timeUnknown: u.timeUnknown, gender: '남' }, { jaMode: 'josi' });
    const m2 = M.compute({ year: u.year, month: u.month, day: u.day, hour: u.hour, minute: u.minute, timeUnknown: u.timeUnknown, gender: '여' }, { jaMode: 'josi' });
    if (m1.daeun.forward !== m2.daeun.forward) genderDiff++;
  });
  let leapReject = 0;
  [1990, 1993, 2004, 2017, 2020, 2023].forEach((y) => {
    const lm = L.leapMonth(y);
    const bad = lm === 2 ? 3 : 2;
    const r = L.lunarToSolar(y, bad, 1, true);
    if (!r.ok) leapReject++;
  });

  /* ---------- ⑧ 리포트 구성요소 ---------- */
  const rep = {
    titles: new Set(), rel: {}, crossBad: 0, lifeBad: 0, monthBad: 0, luckyBad: 0,
    allinBad: 0, zodiacBad: 0, tarotBad: 0, compatBad: 0, compatScores: [], tagBad: 0,
    annualBad: 0, todayBad: 0, monthFortuneBad: 0, mbtiChangeBad: 0
  };
  const bloodSeen = {}, tarotSeen = {};
  rows.forEach((row, i) => {
    const saju = row.saju;
    const code = row.u.mbti;
    const tokens = tokensFor(saju);
    try {
      const x = C.crossReading(saju, code);
      rep.titles.add(x.title);
      rep.rel[x.relation.name] = (rep.rel[x.relation.name] || 0) + 1;
      if (!(x.match >= 32 && x.match <= 97) || x.bars.length !== 5 || x.relationText.length < 60) rep.crossBad++;
      if (x.code !== code) rep.mbtiChangeBad++;
      walkStrings(x, 'U' + row.u.id + '/cross', (s, w) => auditText(s, w, tokens));

      // 같은 사주라도 MBTI를 바꾸면 결과가 달라져야 한다
      const other = MBTI[(i + 5) % 16];
      const x2 = C.crossReading(saju, other);
      if (x2.code !== other || x2.title === x.title) rep.mbtiChangeBad++;
      walkStrings(x2, 'U' + row.u.id + '/cross2', (s, w) => auditText(s, w, tokens));

      const life = C.lifestyleReads(saju, code);
      if (life.length !== 12) rep.lifeBad++;
      life.forEach((c) => {
        if (c.flash || c.set) return;
        if (c.items.length !== 3) rep.lifeBad++;
        c.items.forEach((it) => { if (!it.tags.length || it.tags.length > 3) rep.tagBad++; });
        if (!c.items[0].tags.some((t) => /용신|희신|일간|빈 /.test(t))) rep.lifeBad++;
      });
      walkStrings(life, 'U' + row.u.id + '/life', (s, w) => auditText(s, w, tokens));

      const mp = C.monthPlan(saju, 2027);
      if (mp.months.length !== 12 || !mp.thisMonth) rep.monthBad++;
      mp.months.concat([mp.thisMonth]).forEach((m) => {
        if (!(m.total >= 20 && m.total <= 96)) rep.monthBad++;
        if (!m.lucky.length || !m.care.length) rep.monthBad++;
        m.lucky.forEach((dd) => { if (dd.m !== m.no || dd.d < 1 || dd.d > 31) rep.luckyBad++; });
        m.care.forEach((dd) => { if (dd.m !== m.no || dd.d < 1 || dd.d > 31) rep.luckyBad++; });
      });
      walkStrings(mp, 'U' + row.u.id + '/monthPlan', (s, w) => auditText(s, w, tokens));

      const an = C.annualReading(saju, 2027, code);
      if (an.areaList.length !== 5 || an.goodMonths.length !== 3 || an.careMonths.length !== 2) rep.annualBad++;
      walkStrings(an, 'U' + row.u.id + '/annual', (s, w) => auditText(s, w, tokens));

      const ai = C.allInOne(saju, { mbti: code, blood: row.u.blood, tarotNo: i % 22 });
      bloodSeen[row.u.blood] = 1; tarotSeen[i % 22] = 1;
      if (ai.badges.length !== 5 || !ai.synergyText || ai.lines.length < 5) rep.allinBad++;
      if (ai.zodiac.ko !== M.zodiacOf(saju.input.year, saju.input.month, saju.input.day).ko) rep.zodiacBad++;
      if (!(ai.score >= 40 && ai.score <= 94)) rep.allinBad++;
      if (!ai.blood || ai.blood.key !== row.u.blood) rep.allinBad++;
      if (!ai.tarot || ai.tarot.no !== i % 22) rep.tarotBad++;
      walkStrings(ai, 'U' + row.u.id + '/allin', (s, w) => auditText(s, w, tokens));

      const card = C.tarotDraw(saju, new Date(2026, 11, 16));
      if (!(card.no >= 0 && card.no <= 21) || !card.ko) rep.tarotBad++;

      const tf = C.todayFortune(saju);
      if (!tf || !tf.headline || !tf.advice || tf.score < 0 || tf.score > 100) rep.todayBad++;
      walkStrings(tf, 'U' + row.u.id + '/todayFortune', (s, w) => auditText(s, w, tokens));
      const mf = C.monthlyFortune(saju, 2027);
      if (!Array.isArray(mf) || mf.length !== 12) rep.monthFortuneBad++;
      walkStrings(mf, 'U' + row.u.id + '/monthlyFortune', (s, w) => auditText(s, w, tokens));

      const partner = rows[(i * 7 + 3) % rows.length];
      if (partner && partner !== row) {
        const cp = C.compatReading(saju, partner.saju, C.compatRelations[i % 7].key, code, MBTI[(i + 3) % 16]);
        if (!cp || cp.score < 18 || cp.score > 96 || cp.advice.length !== 3 || cp.watch.length !== 2) rep.compatBad++;
        else rep.compatScores.push(cp.score);
        walkStrings(cp, 'U' + row.u.id + '/compat', (s, w) => auditText(s, w, tokens));
      }
    } catch (e) {
      errors.push('U' + row.u.id + ' 리포트 실패: ' + e.message);
    }
  });

  /* 모든 혈액형·타로 22장을 실제로 한 번씩은 통과시킨다 */
  if (rows.length) {
    BLOOD.forEach((b) => {
      const ai = C.allInOne(rows[0].saju, { mbti: rows[0].u.mbti, blood: b, tarotNo: 0 });
      if (!ai || !ai.blood || ai.blood.key !== b) rep.allinBad++;
      bloodSeen[b] = 1;
    });
    for (let n = 0; n < 22; n++) {
      const ai = C.allInOne(rows[0].saju, { mbti: rows[0].u.mbti, blood: 'A', tarotNo: n });
      if (!ai || !ai.tarot || ai.tarot.no !== n) rep.tarotBad++;
      tarotSeen[n] = 1;
    }
  }

  /* ---------- ⑥ MBTI 16×16 전수 궁합 ---------- */
  const pairMatrix = { tested: 0, bad: 0, dupWhy: 0, tfBad: 0 };
  for (let i = 0; i < 16 && i < rows.length; i++) {
    MBTI.forEach((code) => {
      const saju = rows[i].saju;
      try {
        const mb = C.mbtiReading(saju, code);
        pairMatrix.tested++;
        if (!mb || mb.mine.code !== code) { pairMatrix.bad++; return; }
        checkMbtiResult(mb, mbtiReport, 'MX' + i + '/' + code);
        const bestWhy = mb.best.map((b) => b.why).filter(Boolean);
        const careWhy = mb.care.map((b) => b.why).filter(Boolean);
        if (new Set(bestWhy).size !== bestWhy.length || new Set(careWhy).size !== careWhy.length) pairMatrix.dupWhy++;
        // 찰떡 문장에 '주의' 문구가, 주의 문장에 '찰떡' 문구가 섞이지 않는다
        mb.best.forEach((b) => {
          if (/같은 말을 다르게 알아듣습니다|결론을 보는 눈\(T\/F\)은 비슷한데|특히 크게 부딪힙니다/.test(b.why || '')) pairMatrix.bad++;
          if (b.code === mb.mine.code || mb.care.some((x) => x.code === b.code)) pairMatrix.bad++;
        });
        mb.care.forEach((c) => {
          if (/그 결을 갖고 있지는|반대편을 채워 줍니다/.test(c.why || '')) pairMatrix.bad++;
          if (c.code === mb.mine.code || mb.best.some((x) => x.code === c.code)) pairMatrix.bad++;
        });
      } catch (e) {
        errors.push('MBTI 16×16 실패 ' + code + ': ' + e.message);
      }
    });
  }

  const uniqBy = (arr, keyFn) => {
    const map = new Map();
    arr.forEach((x) => { const k = keyFn(x); if (!map.has(k)) map.set(k, x); });
    return Array.from(map.values());
  };
  const textUnique = uniqBy(textIssues, (x) => x.issue + '|' + x.where.replace(/U\d+/g, 'U*'));
  const particleUnique = uniqBy(particleHits, (x) => x.kind + '|' + x.ctx.replace(/\d+/g, '#'));
  const jargonUnique = uniqBy(jargonHits, (x) => x.term + '|' + x.tid);

  /* ---------- 리포트 ---------- */
  console.log('=== 시뮬레이션 요약 ===');
  console.log('가상 사용자 ' + users.length + '명(1940~2015년, 남/여, 양력·음력·윤달, 시간 모름, 서울·부산·제주·보정없음) · 풀이 ' + readings + '건 · 미리보기 ' + previews + '건');
  console.log('후속 질문 ' + followupAnswers + '건 · 자유 질문 ' + customAnswers + '건 · 문단 ' + paragraphCount + '개 · 문장 ' + sentenceCount + '개');
  console.log('사용자 MBTI 16종 전부 · 혈액형 ' + Object.keys(bloodSeen).length + '종 · 타로 ' + Object.keys(tarotSeen).length + '장');
  console.log('계산/생성 오류: ' + errors.length);
  errors.slice(0, 6).forEach((e) => console.log('  ! ' + e));

  console.log('\n=== ① 중복·유사도 (테마별 20개, 유사도 낮을수록 개인화 잘 됨) ===');
  console.log('theme        사용자  중복문단율  평균유사도  상위5%  최대    한줄고유');
  dupReport.forEach((r) => {
    console.log(
      String(r.theme).padEnd(12) + String(r.users).padEnd(8) + String(r.dupRate).padEnd(12) +
      String(r.avgSim).padEnd(12) + String(r.p95Sim).padEnd(8) + String(r.maxSim).padEnd(8) + r.oneLineUnique + '/' + r.users);
  });
  const avgSimAll = dupReport.reduce((a, r) => a + r.avgSim, 0) / (dupReport.length || 1);
  const worstTheme = dupReport[0];
  const maxDup = Math.max(...dupReport.map((r) => r.dupRate));
  console.log('전체 평균 유사도: ' + avgSimAll.toFixed(3) + ' / 가장 비슷한 테마: ' + worstTheme.theme + ' (' + worstTheme.avgSim + ') / 최대 중복문단율: ' + maxDup.toFixed(3));

  console.log('\n=== ② 문자열·문장 스타일 문제 ===');
  const textCount = {};
  textIssues.forEach((x) => { textCount[x.issue] = (textCount[x.issue] || 0) + 1; });
  console.log('총 ' + textIssues.length + '건 (유형 ' + Object.keys(textCount).length + '종)');
  Object.keys(textCount).sort((a, b) => textCount[b] - textCount[a]).forEach((k) => console.log('  ' + k + ' × ' + textCount[k]));
  textUnique.slice(0, 8).forEach((x) => console.log('  예) ' + x.where + ' [' + x.issue + '] ' + x.s.replace(/\s+/g, ' ').slice(0, 100)));

  console.log('\n=== ③ 조사(은/는·이/가·을/를·으로/로·과/와·이라/라) 오류 ===');
  console.log('총 ' + particleHits.length + '건 / 고유 ' + particleUnique.length + '종');
  particleUnique.slice(0, 10).forEach((x) => console.log('  [' + x.kind + '] ' + x.where + ' :: …' + x.ctx.replace(/\s+/g, ' ') + '…'));

  console.log('\n=== ④ 읽기 쉬움: 설명 없는 명리 용어 ===');
  const termCount = {};
  jargonHits.forEach((h) => { termCount[h.term] = (termCount[h.term] || 0) + 1; });
  const termList = Object.keys(termCount).sort((a, b) => termCount[b] - termCount[a]);
  console.log('총 ' + jargonHits.length + '건 · ' + termList.length + '종');
  termList.slice(0, 12).forEach((t) => console.log('  ' + t + ' × ' + termCount[t]));
  jargonUnique.slice(0, 6).forEach((h) => console.log('  예) ' + h.term + ' → …' + h.ctx.replace(/\s+/g, ' ') + '…'));

  console.log('\n=== ⑤ 입력 변화 반영 ===');
  console.log('음력↔양력 왕복 일치: ' + lunarSame + '/' + lunarTested);
  console.log('출생지(서울 vs 부산)로 시주가 갈린 시각: ' + cityDiff + '/' + cityTested + ' (5분 간격 기준)');
  cityExamples.forEach((x) => console.log('  예) ' + x));
  console.log('성별로 대운 방향이 갈린 사람: ' + genderDiff + '/10');
  console.log('없는 윤달 거절: ' + leapReject + '/6');
  inputChecks.slice(0, 5).forEach((x) => console.log('  ! ' + x));

  console.log('\n=== ⑥ 사주 × MBTI 분포 ===');
  const codes = Object.keys(mbtiCodes).sort((a, b) => mbtiCodes[b] - mbtiCodes[a]);
  console.log('사용자 입력 유형: ' + codes.length + '종 전부 — ' + codes.map((c) => c + '(' + mbtiCodes[c] + ')').join(' '));

  console.log('\n=== ⑦ MBTI 궁합 문장 개별화·축 일관성 ===');
  const pairAvg = mbtiReport.pairs.reduce((a, b) => a + b, 0) / (mbtiReport.pairs.length || 1);
  const pairMax = mbtiReport.pairs.length ? Math.max(...mbtiReport.pairs) : 0;
  console.log('검사 ' + mbtiReport.count + '명 · 찰떡 문장 쌍 ' + mbtiReport.pairs.length +
    ' · 평균 유사도 ' + pairAvg.toFixed(3) + ' · 최대 ' + pairMax.toFixed(3));
  if (mbtiReport.worst) {
    console.log('  최대 유사 예) U' + mbtiReport.worst.uid + ' ' + mbtiReport.worst.mine +
      ' → ' + mbtiReport.worst.a + '/' + mbtiReport.worst.b);
  }
  console.log('16×16 전수 검사 ' + pairMatrix.tested + '건 · 문장 중복 ' + (mbtiReport.dup + pairMatrix.dupWhy) +
    '건 · T/F 뒤바뀜 ' + mbtiReport.tfBad + '건 · T/F 방향 오류 ' + mbtiReport.modeBad +
    '건 · 축/세트 오류 ' + (mbtiReport.axisBad + mbtiReport.setBad + pairMatrix.bad) + '건');

  console.log('\n=== ⑧ 현재 상황 반영 ===');
  console.log('상황 넣은 풀이 ' + sitReport.tested + '건 중 반영 실패 ' + sitReport.miss + '건');
  console.log('상황 비운 풀이에 상황 문장 누출 ' + sitReport.noSitLeak + '건');

  const relNames = Object.keys(rep.rel);
  const cAvg = rep.compatScores.length ? rep.compatScores.reduce((a, b) => a + b, 0) / rep.compatScores.length : 0;
  console.log('\n=== ⑨ 크로스 · 올인원 · 월운 · 추천 · 궁합 ===');
  console.log('크로스 시그니처 제목 ' + rep.titles.size + '종 · 관계형 ' + relNames.length + '종 (' +
    relNames.map((k) => k + ' ' + rep.rel[k]).join(', ') + ') · MBTI 변경 반영 오류 ' + rep.mbtiChangeBad + '건');
  console.log('올인원 시너지 · 별자리 · 혈액형 · 타로 계산 문제 ' + (rep.allinBad + rep.zodiacBad + rep.tarotBad) + '건');
  console.log('월운 12달 · 행운일 계산 문제 ' + (rep.monthBad + rep.luckyBad) + '건 · 월별 운세 문제 ' + rep.monthFortuneBad + '건');
  console.log('연간 운세 문제 ' + rep.annualBad + '건 · 오늘의 기운 문제 ' + rep.todayBad + '건');
  console.log('추천 카드 · 근거 태그 문제 ' + (rep.lifeBad + rep.tagBad) + '건');
  console.log('궁합 계산 문제 ' + rep.compatBad + '건 · 평균 궁합 ' + cAvg.toFixed(1) + '점 (' + rep.compatScores.length + '쌍, 7종 관계)');

  if (SHOW_SAMPLE) {
    console.log('\n=== 대표 샘플 4명 ===');
    rows.slice(0, 4).forEach(({ u, saju }) => {
      const theme = C.themes.find((t) => t.id === 'reunion');
      const reading = C.buildReading(saju, theme, { currentYear: 2026 });
      console.log('\n--- U' + u.id + ' ' + u.year + '-' + u.month + '-' + u.day + ' ' + (u.timeUnknown ? '시간모름' : u.hour + ':' + u.minute) + ' ' + u.gender + ' ' + u.calendar + (u.lunarLeap ? '(윤달)' : '') + ' ' + u.city + ' MBTI ' + u.mbti);
      console.log('원국 ' + [saju.ganzhi.year, saju.ganzhi.month, saju.ganzhi.day, saju.ganzhi.hour || '-'].join(' ') + ' · ' + saju.strength.label + ' · 용신 ' + saju.yongsin.yongsin);
      console.log('한 줄: ' + reading.summary.oneLine);
      reading.chapters.slice(0, 2).forEach((ch) => {
        console.log('[' + ch.no + '장 ' + ch.title + ']');
        ch.body.forEach((p) => console.log('  ' + ((p && p.voice) ? p.voice : p)));
      });
    });
  }

  /* ---------- 판정 ---------- */
  const FAILS = [];
  if (errors.length) FAILS.push('생성 오류 ' + errors.length + '건');
  if (users.length < 100) FAILS.push('가상 사용자 ' + users.length + '명 < 100명');
  if (readings !== users.length * C.themes.length) FAILS.push('풀이 건수 ' + readings + ' ≠ ' + (users.length * C.themes.length));
  if (avgSimAll > 0.24) FAILS.push('평균 유사도 ' + avgSimAll.toFixed(3) + ' > 0.24');
  dupReport.forEach((r) => {
    if (r.oneLineRate < 0.85) FAILS.push(r.theme + ' 한 줄 결론 고유율 ' + r.oneLineRate);
    if (r.dupRate > 0.42) FAILS.push(r.theme + ' 중복 문단율 ' + r.dupRate + ' > 0.42');
    if (r.p95Sim > 0.38) FAILS.push(r.theme + ' 상위 5% 유사도 ' + r.p95Sim + ' > 0.38');
  });
  if (textIssues.length > 0) FAILS.push('문자열·문장 스타일 문제 ' + textIssues.length + '건');
  if (particleHits.length > 0) FAILS.push('조사 오류 ' + particleHits.length + '건');
  if (jargonHits.length > 0) FAILS.push('설명 없는 명리 용어 ' + jargonHits.length + '건');
  if (lunarSame < lunarTested || lunarTested === 0) FAILS.push('음력 왕복 불일치 ' + (lunarTested - lunarSame) + '건');
  if (cityDiff === 0) FAILS.push('출생지 보정이 시주에 반영되지 않음');
  if (genderDiff < 10) FAILS.push('성별 대운 방향 반영 ' + genderDiff + '/10');
  if (leapReject < 6) FAILS.push('없는 윤달이 거절되지 않음');
  if (codes.length < 16) FAILS.push('사용자 MBTI 유형이 ' + codes.length + '종뿐');
  if (pairMax >= 0.5) FAILS.push('MBTI 궁합 문장 최대 유사도 ' + pairMax.toFixed(3) + ' ≥ 0.5');
  if (mbtiReport.dup + pairMatrix.dupWhy) FAILS.push('MBTI 궁합 문장 중복 ' + (mbtiReport.dup + pairMatrix.dupWhy) + '건');
  if (mbtiReport.tfBad) FAILS.push('T/F 설명 뒤바뀜 ' + mbtiReport.tfBad + '건');
  if (mbtiReport.modeBad) FAILS.push('T/F 문장 방향 오류 ' + mbtiReport.modeBad + '건');
  if (mbtiReport.axisBad + mbtiReport.setBad + pairMatrix.bad) FAILS.push('MBTI 축/세트 오류 ' + (mbtiReport.axisBad + mbtiReport.setBad + pairMatrix.bad) + '건');
  if (rep.crossBad) FAILS.push('크로스 카드 계산 문제 ' + rep.crossBad + '건');
  if (rep.mbtiChangeBad) FAILS.push('MBTI 입력 변경 미반영 ' + rep.mbtiChangeBad + '건');
  if (relNames.length < 5) FAILS.push('크로스 관계형이 ' + relNames.length + '종뿐');
  if (rep.titles.size < 20) FAILS.push('크로스 제목이 ' + rep.titles.size + '종뿐');
  if (rep.lifeBad) FAILS.push('추천 카드 문제 ' + rep.lifeBad + '건');
  if (rep.tagBad) FAILS.push('추천 근거 태그 문제 ' + rep.tagBad + '건');
  if (rep.monthBad) FAILS.push('월운 계산 문제 ' + rep.monthBad + '건');
  if (rep.luckyBad) FAILS.push('행운일 날짜 오류 ' + rep.luckyBad + '건');
  if (rep.allinBad) FAILS.push('올인원 계산 문제 ' + rep.allinBad + '건');
  if (rep.zodiacBad) FAILS.push('별자리 계산 불일치 ' + rep.zodiacBad + '건');
  if (rep.tarotBad) FAILS.push('타로 추첨 오류 ' + rep.tarotBad + '건');
  if (rep.annualBad) FAILS.push('연간 운세 문제 ' + rep.annualBad + '건');
  if (rep.todayBad) FAILS.push('오늘의 기운 문제 ' + rep.todayBad + '건');
  if (rep.monthFortuneBad) FAILS.push('월별 운세 문제 ' + rep.monthFortuneBad + '건');
  if (rep.compatBad) FAILS.push('궁합 계산 문제 ' + rep.compatBad + '건');
  if (Object.keys(bloodSeen).length < 4) FAILS.push('혈액형 ' + Object.keys(bloodSeen).length + '종만 검사');
  if (Object.keys(tarotSeen).length < 22) FAILS.push('타로 ' + Object.keys(tarotSeen).length + '장만 검사');
  if (sitReport.miss) FAILS.push('현재 상황 반영 실패 ' + sitReport.miss + '건');
  if (sitReport.noSitLeak) FAILS.push('상황 문장 누출 ' + sitReport.noSitLeak + '건');

  console.log('\n=== 판정 ===');
  if (FAILS.length) {
    FAILS.forEach((f) => console.log('  ✗ ' + f));
    console.log('실패 ' + FAILS.length + '건');
    process.exit(1);
  }
  console.log('모든 기준 통과');
}

/** MBTI 결과 세트·축 일관성 검사 — 모든 호출에서 공용 */
function checkMbtiResult(mb, report, tag) {
  const mine = mb.mine.code;
  const bestCodes = mb.best.map((b) => b.code);
  const careCodes = mb.care.map((c) => c.code);
  if (mb.best.length !== 3 || new Set(bestCodes).size !== 3) report.setBad++;
  if (mb.care.length !== 2 || new Set(careCodes).size !== 2) report.setBad++;
  if (bestCodes.indexOf(mine) >= 0 || careCodes.indexOf(mine) >= 0) report.setBad++;
  if (careCodes.some((c) => bestCodes.indexOf(c) >= 0)) report.setBad++;
  mb.best.concat(mb.care).forEach((x) => { if (MBTI.indexOf(x.code) < 0) report.setBad++; });

  const bestTxt = mb.best.map((b) => b.why + ' ' + b.tip);
  const careTxt = mb.care.map((b) => b.why + ' ' + b.tip);
  if (new Set(bestTxt).size !== bestTxt.length) report.dup++;
  if (new Set(careTxt).size !== careTxt.length) report.dup++;
  bestTxt.forEach((a, i) => {
    bestTxt.slice(i + 1).forEach((b) => {
      const v = jaccard(a, b);
      report.pairs.push(v);
      if (!report.worst || v > report.worst.v) {
        report.worst = { v, uid: tag, mine, a: mb.best[i].code, b: mb.best[i + 1] ? mb.best[i + 1].code : '' };
      }
    });
  });

  const myT = mine.charAt(2) === 'T';
  mb.best.forEach((b) => {
    if (b.code.charAt(2) !== b.theirTF || b.myTF !== mine.charAt(2)) report.axisBad++;
    if (b.code.charAt(0) === 'N' && /N를/.test(b.why || '')) report.tfBad++;
    // 찰떡 문장의 보완 문구가 상대 유형의 실제 글자와 맞는지
    const m = (b.why || '').match(/그중 ([EI|SNTFJP·]+?)(?:을|를) 갖고 있습니다/);
    if (m) {
      const letters = m[1].split('·');
      if (!letters.every((ch) => b.code.indexOf(ch) >= 0)) report.axisBad++;
    }
  });
  mb.care.forEach((c) => {
    if (c.code.charAt(2) !== c.theirTF || c.myTF !== mine.charAt(2)) report.axisBad++;
    const theirT = c.code.charAt(2) === 'T';
    const why = c.why || '';
    if (theirT && why.indexOf('맞는 말보다 마음이 먼저') >= 0) report.tfBad++;
    if (!theirT && why.indexOf('마음보다 결론이 먼저') >= 0) report.tfBad++;
    if (myT !== theirT) {
      const need = myT
        ? ['나는 결론과 사실이 먼저', '맞는 말보다 마음이 먼저']
        : ['나는 그 사람 기분이 먼저', '마음보다 결론이 먼저'];
      if (why.indexOf(need[0]) < 0 || why.indexOf(need[1]) < 0) report.modeBad++;
      if (/결론을 보는 눈\(T\/F\)은 비슷/.test(why)) report.axisBad++;
    } else {
      if (why.indexOf('나는 결론과 사실이 먼저') >= 0 || why.indexOf('나는 그 사람 기분이 먼저') >= 0) report.modeBad++;
      if (!/결론을 보는 눈\(T\/F\)은 비슷/.test(why)) report.axisBad++;
    }
  });
}

main();
