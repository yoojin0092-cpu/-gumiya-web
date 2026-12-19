/**
 * 서버리스 함수 단위 테스트 (네트워크 없음)
 *  - functions/api/interpret.js (Cloudflare) 와 api/interpret.js (Vercel) 가 같은 규칙으로 동작하는지
 *  - GEMINI_API_KEY 없을 때 503 no_key, 있을 때 프롬프트·모델·thinkingBudget 확인
 *  - verify-payment: 가격표 일치, 결제 상태·금액 검증
 * 실행: node tools/test-api.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; return; }
  fail++; fails.push(name + (detail ? ' — ' + detail : ''));
}

/* ---------- 로더 ---------- */
function loadCjs(rel, extra) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8') + '\n' + (extra || '');
  const m = { exports: {} };
  new Function('module', 'exports', 'require', src)(m, m.exports, require);
  return m.exports;
}

function loadCf(rel, extra) {
  let src = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/^export /gm, '');
  src += '\n' + (extra || '');
  const m = { exports: {} };
  new Function('module', 'exports', 'require', src)(m, m.exports, require);
  return m.exports;
}

/* ---------- fetch 스텁 ---------- */
let calls = [];
const realFetch = global.fetch;
function stubFetch(handler) {
  calls = [];
  global.fetch = async function (url, opts) {
    calls.push({ url: String(url), opts: opts || {} });
    return handler(String(url), opts || {});
  };
}
function resp(obj, status) {
  const s = status || 200;
  return {
    ok: s >= 200 && s < 300,
    status: s,
    json: async () => obj,
    text: async () => JSON.stringify(obj)
  };
}

/* ---------- Vercel 응답 목 ---------- */
function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    status(c) { this.statusCode = c; return this; },
    setHeader(k, v) { this.headers[k] = v; return this; },
    send(b) { this.body = b; return this; },
    json(o) { this.body = JSON.stringify(o); return this; },
    end() { this.body = ''; }
  };
}

const PAYLOAD = {
  mode: 'answer',
  question: '이번 달에 이사해도 될까요?',
  situation: { relation: '솔로', job: '직장인', concern: '이직을 해야 할지 고민이에요' },
  sajuSummary: {
    gender: '여', age: 33, ageMan: 32,
    keyPoints: ['지금의 나: 불 기운이 강하고 나무 기운이 비어 있습니다.', '중요한 시기 2개: 2027년 2월(만 33세) 압박을 힘으로 바꾸는 달 / 2027년 5월(만 33세) 관계가 움직이는 달'],
    pillars: { year: '계유', month: '임술', day: '병자', hour: '임진' },
    pillarsKo: '계유 · 임술 · 병자 · 임진',
    dayMaster: '병화(丙)', strength: '태약 13.1%',
    elements: '목 0개(0%) · 화 2개(25%) · 토 3개(37.5%) · 금 2개(25%) · 수 1개(12.5%)',
    dominant: '토', missing: ['목'],
    yongsin: '목(인성)', heesin: '수', gisin: '토',
    daeunNow: '25세 시작 을축 대운(정인)',
    seunThis: '2026 병오년(비견)', seunNext: '2027 정미년(겁재)',
    shinsal: ['천을귀인(년)'], relations: ['지지충 자오'],
    today: { ganZhi: '갑자', score: 78, grade: '좋음', luckColor: '초록·연두', luckNumber: '3 · 8', luckDir: '동쪽', headline: '흐름을 타기 좋은 날' },
    sajuMbti: {
      estimated: 'ENTJ', estimatedName: '통솔자', alternate: 'INTJ', known: null,
      keywords: '목표·결단·추진', line: '문제를 발견하면 바로 해결로 밀고 가는 사람',
      self: '목표가 정해지면 사람과 자원을 끌어모아 끝까지 갑니다.',
      love: '관계도 함께 키우는 일이라고 생각합니다.', comm: '결론과 기한을 정해서 말하세요.',
      trigger: '우물쭈물하는 결정, 비효율',
      axes: ['에너지 방향(E/I): E', '보는 방식(S/N): N', '판단 기준(T/F): T', '생활 방식(J/P): J'],
      best: ['INTP(논리술사)'], bestDetail: ['INTP: 내 계획의 전제를 흔들어 줍니다. / 대처: 설명을 끝까지 들어보세요.'],
      care: ['ESFP(연예인)'], careDetail: ['ESFP: 나는 결론이 먼저, 상대는 마음이 먼저입니다.'],
      careTip: '싸우는 자리에서 결론을 내지 마세요.'
    }
  },
  theme: { id: 'shaman-m', title: '계약 · 이사 · 문서운', question: '집·땅·계약 언제 잡을까?', focus: 'work', ask: ['등기부 확인', '절입 이후 날짜'] },
  character: { key: 'taesan', name: '박수무당 태산', label: '남자 무당', tagline: '집과 땅과 문서는 부지런한 사람이 이긴다', tone: '호탕한 반말', greet: ['야, 부동산부터 볼까?'], bridge: ['문서로 넘어가자.'], sign: ['도장은 세 번 확인하고 찍어라.'] },
  partner: null,
  historyContext: { qa: [{ q: '이사 시기는?', a: '가을이 좋습니다.' }], readings: [{ title: '계약운', oneLine: '문서가 사람을 만든다.' }] }
};

function geminiOk(text) {
  const body = text === undefined
    ? '```\n일간 병화라 문서를 먼저 보게.\n\n을축 대운이니 계약서를 천천히 읽어.\n```'
    : text;
  return resp({ candidates: [{ content: { parts: [{ text: body }] } }] });
}

(async function main() {
  const vercel = loadCjs('api/interpret.js', 'module.exports.RULES = RULES;');
  const cf = loadCf('functions/api/interpret.js', 'module.exports = { onRequestPost, onRequestGet, onRequestOptions, RULES };');

  /* ---------- 1. 키 없음 ---------- */
  delete process.env.GEMINI_API_KEY;
  {
    const res = mockRes();
    await vercel({ method: 'POST', body: PAYLOAD }, res);
    const body = JSON.parse(res.body);
    ok('Vercel: 키 없으면 503 no_key', res.statusCode === 503 && body.error === 'no_key', res.body);
  }
  {
    const r = await cf.onRequestPost({ env: {}, request: { json: async () => PAYLOAD } });
    const body = await r.json();
    ok('Cloudflare: 키 없으면 503 no_key', r.status === 503 && body.error === 'no_key', JSON.stringify(body));
  }

  /* ---------- 2. 정상 호출 (Vercel) ---------- */
  process.env.GEMINI_API_KEY = 'test-key';
  delete process.env.GEMINI_MODEL;
  stubFetch(() => geminiOk());
  {
    const res = mockRes();
    await vercel({ method: 'POST', body: PAYLOAD }, res);
    const body = JSON.parse(res.body);
    ok('Vercel: 200 ok', res.statusCode === 200 && body.ok === true, res.body.slice(0, 120));
    ok('Vercel: 코드펜스 제거', body.text && body.text.indexOf('```') < 0 && body.text.indexOf('일간 병화') >= 0, body.text);
    ok('Vercel: 모델 표기', body.model === 'gemini-3.5-flash-lite', body.model);

    const sent = JSON.parse(calls[0].opts.body);
    ok('Gemini 엔드포인트', calls[0].url.indexOf('models/gemini-3.5-flash-lite:generateContent') >= 0, calls[0].url);
    ok('API 키는 헤더로', calls[0].opts.headers['x-goog-api-key'] === 'test-key');
    ok('thinkingBudget 미전송 (3.5-flash-lite 400 방지)', sent.generationConfig.thinkingConfig === undefined && JSON.stringify(sent).indexOf('thinkingBudget') < 0, JSON.stringify(sent.generationConfig));
    ok('시스템 프롬프트에 재계산 금지', sent.systemInstruction.parts[0].text.indexOf('절대 사주를 다시 계산하지 말고') >= 0);
    const prompt = sent.contents[0].parts[0].text;
    ok('프롬프트에 여덟 글자', prompt.indexOf('계유') >= 0 && prompt.indexOf('병자') >= 0);
    ok('프롬프트에 대운·신살', prompt.indexOf('을축 대운') >= 0 && prompt.indexOf('천을귀인') >= 0);
    ok('프롬프트에 캐릭터 말투', prompt.indexOf('호탕한 반말') >= 0);
    ok('프롬프트에 지난 대화', prompt.indexOf('이사 시기는?') >= 0);
    ok('프롬프트에 질문', prompt.indexOf('이번 달에 이사해도 될까요?') >= 0);
    ok('프롬프트에 생년월일 원문 없음', prompt.indexOf('1993-10-22') < 0 && prompt.indexOf('1993.10.22') < 0);
    ok('프롬프트에 현재 상황(연애 상태만)', prompt.indexOf('[현재 상황]') >= 0 && prompt.indexOf('연애 상태: 솔로') >= 0 &&
      prompt.indexOf('현재 직업') < 0 && prompt.indexOf('가장 궁금한 고민') < 0, prompt.slice(0, 60));
    ok('프롬프트에 MBTI 유형 설명', prompt.indexOf('유형 설명:') >= 0 && prompt.indexOf('목표·결단·추진') >= 0);
    ok('프롬프트에 찰떡/주의 근거', prompt.indexOf('INTP: 내 계획의 전제를') >= 0 && prompt.indexOf('ESFP: 나는 결론이 먼저') >= 0);
    ok('이름은 프롬프트에 없음', prompt.indexOf('유진') < 0);
    ok('프롬프트에 만 나이·30초 요약 카드', prompt.indexOf('만 나이: 32세') >= 0 && prompt.indexOf('30초 요약 카드') >= 0 &&
      prompt.indexOf('2027년 2월(만 33세)') >= 0 && prompt.indexOf('일간(나를 나타내는 기운)') >= 0);
    ok('출력 지시가 [핵심 결론 → 쉬운 풀이 → 실천 한 줄]', prompt.indexOf('핵심 결론') >= 0 && prompt.indexOf('쉬운 풀이') >= 0 &&
      prompt.indexOf('실천 한 줄') >= 0 && prompt.indexOf('만 나이와 양력 연·월') >= 0);
    ok('시스템 프롬프트에 3단 구조·생활어·시기 규칙', sent.systemInstruction.parts[0].text.indexOf('[핵심 결론 1~2문장]') >= 0 &&
      sent.systemInstruction.parts[0].text.indexOf('십성 이름') >= 0 && sent.systemInstruction.parts[0].text.indexOf('만 나이와 양력 연·월') >= 0);
  }

  /* ---------- 2-b. 맛보기(teaser) 모드 — 160자·3문장 절단 ---------- */
  {
    const longText = '첫째 문장은 맛보기 도입부입니다. 둘째 문장도 맛보기 안에서 이어집니다. 셋째 문장까지는 보여 주고요. 넷째 문장부터는 잠긴 본문이라 노출되면 안 됩니다. 다섯째 문장도 마찬가지입니다.';
    stubFetch(() => geminiOk(longText));
    const res = mockRes();
    await vercel({ method: 'POST', body: Object.assign({}, PAYLOAD, { mode: 'teaser' }) }, res);
    const body = JSON.parse(res.body);
    ok('teaser 모드 200 ok', res.statusCode === 200 && body.ok === true, res.body.slice(0, 120));
    ok('teaser 응답 160자 이내', typeof body.text === 'string' && body.text.length <= 160, String(body.text && body.text.length));
    ok('teaser 응답 3문장 이내', (body.text.match(/[.!?…]/g) || []).length <= 3, body.text);
    ok('teaser 응답에 4번째 문장 미노출', body.text.indexOf('넷째 문장') < 0 && body.text.indexOf('첫째 문장') >= 0, body.text);
    const sentT = JSON.parse(calls[0].opts.body);
    ok('teaser 프롬프트에 맛보기 출력 지시', sentT.contents[0].parts[0].text.indexOf('맛보기 티저만 2~3문장') >= 0);

    const r2 = await cf.onRequestPost({ env: { GEMINI_API_KEY: 'test-key' }, request: { json: async () => Object.assign({}, PAYLOAD, { mode: 'teaser' }) } });
    const b2 = await r2.json();
    ok('Cloudflare teaser 모드 동일 절단', r2.status === 200 && b2.ok === true && b2.text === body.text, JSON.stringify(b2));

    stubFetch(() => geminiOk('일간 병화 기준으로 답합니다.'));
    const res3 = mockRes();
    await vercel({ method: 'POST', body: Object.assign({}, PAYLOAD, { mode: 'weird' }) }, res3);
    const sent3 = JSON.parse(calls[0].opts.body);
    ok('알 수 없는 mode는 answer로 정규화', res3.statusCode === 200 && sent3.contents[0].parts[0].text.indexOf('2~4문단') >= 0);
  }

  /* ---------- 3. Cloudflare 동일 결과 ---------- */
  stubFetch(() => geminiOk('일간 병화 기준으로 답합니다.'));
  {
    const r = await cf.onRequestPost({ env: { GEMINI_API_KEY: 'test-key' }, request: { json: async () => PAYLOAD } });
    const body = await r.json();
    ok('Cloudflare: 200 ok', r.status === 200 && body.ok === true, JSON.stringify(body));
    const sent = JSON.parse(calls[0].opts.body);
    ok('Cloudflare: 같은 프롬프트 규칙', sent.systemInstruction.parts[0].text.indexOf('절대 사주를 다시 계산하지 말고') >= 0);
    ok('Cloudflare: 같은 모델', calls[0].url.indexOf('gemini-3.5-flash-lite') >= 0, calls[0].url);
  }
  {
    stubFetch(() => geminiOk('일간 병화 기준으로 답합니다.'));
    const r = await cf.onRequestPost({ env: { GEMINI_API_KEY: 'test-key' }, request: {
      headers: { get: (k) => ({ host: 'gumiya.kr', origin: 'https://evil.example' }[k] || null) },
      json: async () => PAYLOAD
    } });
    const body = await r.json();
    ok('Cloudflare: 교차 출처 403', r.status === 403 && body.error === 'forbidden_origin', JSON.stringify(body));
  }
  {
    const r = await cf.onRequestGet({ env: { GEMINI_API_KEY: 'test-key' } });
    const body = await r.json();
    ok('Cloudflare: GET 405', r.status === 405 && body.error === 'method_not_allowed' && body.configured === undefined, JSON.stringify(body));
  }
  {
    const r = await cf.onRequestPost({ env: { GEMINI_API_KEY: 'test-key' }, request: {
      headers: { get: () => null },
      json: async () => Object.assign({}, PAYLOAD, { question: '가'.repeat(30000) })
    } });
    const body = await r.json();
    ok('Cloudflare: 과대 본문 413', r.status === 413 && body.error === 'payload_too_large', JSON.stringify(body));
  }

  /* ---------- 4. 오류 처리 ---------- */
  {
    const res = mockRes();
    await vercel({ method: 'POST', body: { question: '' } }, res);
    ok('빈 질문 400', res.statusCode === 400 && JSON.parse(res.body).error === 'bad_request', res.body);
  }
  {
    const res = mockRes();
    await vercel({ method: 'POST', body: '{not-json' }, res);
    ok('깨진 JSON 400', res.statusCode === 400, res.body);
  }
  {
    stubFetch(() => resp({ error: 'quota' }, 429));
    const res = mockRes();
    await vercel({ method: 'POST', body: PAYLOAD }, res);
    ok('레이트리밋 429 전달', res.statusCode === 429 && JSON.parse(res.body).error === 'rate_limited', res.body);
  }
  {
    stubFetch(() => geminiOk(''));
    const res = mockRes();
    await vercel({ method: 'POST', body: PAYLOAD }, res);
    ok('빈 응답은 502', res.statusCode === 502, res.body);
  }
  {
    const res = mockRes();
    await vercel({ method: 'GET' }, res);
    const body = JSON.parse(res.body);
    ok('GET 은 405 (설정 정보 비노출)', res.statusCode === 405 && body.error === 'method_not_allowed' && body.configured === undefined, res.body);
  }
  {
    stubFetch(() => geminiOk('일간 병화 기준으로 답합니다.'));
    const res = mockRes();
    await vercel({ method: 'POST', headers: { host: 'gumiya.kr', origin: 'https://evil.example' }, body: PAYLOAD }, res);
    ok('교차 출처 POST 403', res.statusCode === 403 && JSON.parse(res.body).error === 'forbidden_origin', res.body);
  }
  {
    stubFetch(() => geminiOk('일간 병화 기준으로 답합니다.'));
    const res = mockRes();
    await vercel({ method: 'POST', headers: { host: 'gumiya.kr', origin: 'https://gumiya.kr' }, body: PAYLOAD }, res);
    ok('같은 출처 POST 허용', res.statusCode === 200, res.body.slice(0, 100));
  }
  {
    stubFetch(() => geminiOk('일간 병화 기준으로 답합니다.'));
    const big = Object.assign({}, PAYLOAD, { question: '가'.repeat(30000) });
    const res = mockRes();
    await vercel({ method: 'POST', body: big }, res);
    ok('과대 본문 413', res.statusCode === 413 && JSON.parse(res.body).error === 'payload_too_large', res.body);
  }
  {
    // 개인정보가 질문에 섞여도 프롬프트로 나가기 전에 지워진다
    stubFetch(() => geminiOk('일간 병화 기준으로 답합니다.'));
    const dirty = JSON.parse(JSON.stringify(PAYLOAD));
    dirty.question = '유진 test@example.com 010-1234-5678 주민번호 900101-1234567 카드 4111-1111-1111-1111 https://secret.example/a 확인해줘';
    dirty.sajuSummary.city = '부산'; dirty.sajuSummary.calendar = '음력 입력'; dirty.sajuSummary.zodiac = { ko: '물병자리', el: '공기', ruler: '천왕성' };
    dirty.sajuSummary.blood = 'A'; dirty.sajuSummary.tarot = { no: 3, ko: '여황제', kw: '풍요' }; dirty.sajuSummary.age = 33;
    delete dirty.sajuSummary.ageMan; delete dirty.sajuSummary.keyPoints;
    dirty.situation = { relation: '솔로', job: '직장인', concern: '이직을 해야 할지 고민이에요' };
    const res = mockRes();
    await vercel({ method: 'POST', body: dirty }, res);
    const prompt = JSON.parse(calls[0].opts.body).contents[0].parts[0].text;
    ok('프롬프트에서 이메일·전화·주민번호·카드·URL 제거', prompt.indexOf('test@example.com') < 0 && prompt.indexOf('010-1234-5678') < 0 &&
      prompt.indexOf('900101-1234567') < 0 && prompt.indexOf('4111-1111-1111-1111') < 0 && prompt.indexOf('secret.example') < 0, prompt.slice(-400));
    ok('프롬프트에 출생지·달력·별자리·혈액형·타로·나이·직업·고민 미전송', prompt.indexOf('출생지 보정') < 0 && prompt.indexOf('달력:') < 0 &&
      prompt.indexOf('별자리:') < 0 && prompt.indexOf('혈액형') < 0 && prompt.indexOf('타로 카드') < 0 && prompt.indexOf('나이:') < 0 &&
      prompt.indexOf('현재 직업') < 0 && prompt.indexOf('가장 궁금한 고민') < 0 && prompt.indexOf('직장인') < 0);
    ok('마스킹 자리표시가 남는다', prompt.indexOf('[이메일]') >= 0 && prompt.indexOf('[연락처]') >= 0 && prompt.indexOf('[주민번호]') >= 0);
  }
  {
    // 같은 IP로 분당 한도를 넘으면 429
    stubFetch(() => geminiOk('일간 병화 기준으로 답합니다.'));
    let got429 = false;
    for (let i = 0; i < 22; i++) {
      const res = mockRes();
      await vercel({ method: 'POST', headers: { 'x-real-ip': '203.0.113.77' }, body: Object.assign({}, PAYLOAD, { question: '이번 달 질문 ' + i }) }, res);
      if (res.statusCode === 429) { got429 = true; break; }
    }
    ok('IP별 레이트 리밋 429', got429);
  }

  /* ---------- 5. verify-payment ---------- */
  const vp = loadCjs('api/verify-payment.js', 'module.exports.PRICES = PRICES;');
  const vpCf = loadCf('functions/api/verify-payment.js', 'module.exports = { onRequestPost, onRequestGet, onRequestOptions, PRICES };');

  {
    delete process.env.PORTONE_API_SECRET;
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-1', themeId: 'life' } }, res);
    ok('결제검증: 시크릿 없으면 503', res.statusCode === 503 && JSON.parse(res.body).error === 'not_configured', res.body);
  }
  {
    const r = await vpCf.onRequestPost({ env: {}, request: { json: async () => ({ paymentId: 'pay-1', themeId: 'life' }) } });
    const body = await r.json();
    ok('Cloudflare 결제검증: 시크릿 없으면 503', r.status === 503 && body.error === 'not_configured');
  }

  process.env.PORTONE_API_SECRET = 'secret';
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 8900 } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-1', themeId: 'life' } }, res);
    const body = JSON.parse(res.body);
    ok('결제검증: PAID + 금액 충족', res.statusCode === 200 && body.ok === true && body.amount === 8900 && body.productId === 'life', res.body);
    ok('PortOne 조회 URL', calls[0].url === 'https://api.portone.io/payments/pay-1', calls[0].url);
    ok('PortOne 인증 헤더', calls[0].opts.headers.Authorization === 'PortOne secret');
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 1000 } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-2', themeId: 'life' } }, res);
    ok('결제검증: 금액 부족 거절', res.statusCode === 402 && JSON.parse(res.body).error === 'amount_mismatch', res.body);
  }
  {
    stubFetch(() => resp({ status: 'READY', amount: { total: 8900 } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-3', themeId: 'life' } }, res);
    ok('결제검증: 미결제 거절', res.statusCode === 402 && JSON.parse(res.body).error === 'not_paid', res.body);
  }
  {
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-4', themeId: 'today' } }, res);
    ok('결제검증: 무료 테마 거절', res.statusCode === 400, res.body);
  }
  {
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: '', themeId: 'life' } }, res);
    ok('결제검증: 결제ID 없으면 400', res.statusCode === 400, res.body);
  }

  {
    const res = mockRes();
    await vp({ method: 'GET' }, res);
    ok('결제검증: GET 405', res.statusCode === 405 && JSON.parse(res.body).error === 'method_not_allowed', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 8900 } }));
    const res = mockRes();
    await vp({ method: 'POST', headers: { host: 'gumiya.kr', origin: 'https://evil.example' }, body: { paymentId: 'pay-x1', themeId: 'life' } }, res);
    ok('결제검증: 교차 출처 403', res.statusCode === 403 && JSON.parse(res.body).error === 'forbidden_origin', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 8900 } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-1', themeId: 'life' } }, res);
    ok('결제검증: 결제번호 재사용 409', res.statusCode === 409 && JSON.parse(res.body).error === 'already_used', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 9900 } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-over', themeId: 'life' } }, res);
    ok('결제검증: 다른 금액(초과) 결제 거절', res.statusCode === 402 && JSON.parse(res.body).error === 'amount_mismatch', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 8900 }, customData: { themeId: 'yeomra' } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-theme', themeId: 'life' } }, res);
    ok('결제검증: 상품 ID 불일치 거절', res.statusCode === 402 && JSON.parse(res.body).error === 'theme_mismatch', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 8900, paid: 8900 }, currency: 'KRW', customData: { themeId: 'life' } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-good2', themeId: 'life' } }, res);
    ok('결제검증: customData 일치 + KRW 통과', res.statusCode === 200 && JSON.parse(res.body).ok === true, res.body);
  }
  /* ---------- 5-b. 첫 체험 990원 · 묶음 패스 검증 ---------- */
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 990 }, customData: { productId: 'first_990', themeId: 'reunion' } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-first1', productId: 'first_990', themeId: 'reunion' } }, res);
    const body = JSON.parse(res.body);
    ok('첫 체험 990원: PAID 통과', res.statusCode === 200 && body.ok === true && body.amount === 990 && body.productId === 'first_990' && body.themeId === 'reunion', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 990 } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-first2', productId: 'first_990' } }, res);
    ok('첫 체험 990원: 테마 ID 없으면 400', res.statusCode === 400 && JSON.parse(res.body).error === 'bad_request', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 990 } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-first3', productId: 'first_990', themeId: 'today' } }, res);
    ok('첫 체험 990원: 무료 테마는 400', res.statusCode === 400 && JSON.parse(res.body).error === 'bad_request', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 8900 } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-first4', productId: 'first_990', themeId: 'reunion' } }, res);
    ok('첫 체험 990원: 정가 결제는 금액 불일치', res.statusCode === 402 && JSON.parse(res.body).error === 'amount_mismatch', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 14900 }, customData: { productId: 'pass_5', themeId: 'pass_5' } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-pass5', productId: 'pass_5' } }, res);
    const body = JSON.parse(res.body);
    ok('5테마 패스 14,900원: PAID 통과', res.statusCode === 200 && body.ok === true && body.amount === 14900 && body.productId === 'pass_5', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 1490 } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-pass5-bad', productId: 'pass_5' } }, res);
    ok('5테마 패스: 금액 불일치 거절', res.statusCode === 402 && JSON.parse(res.body).error === 'amount_mismatch', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 29900 } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-passall', productId: 'pass_all' } }, res);
    const body = JSON.parse(res.body);
    ok('전체 자유 패스 29,900원: PAID 통과', res.statusCode === 200 && body.ok === true && body.amount === 29900 && body.productId === 'pass_all', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 29900 }, customData: { productId: 'pass_5' } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-passall-bad', productId: 'pass_all' } }, res);
    ok('패스 종류 불일치 거절', res.statusCode === 402 && JSON.parse(res.body).error === 'product_mismatch', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 990 }, customData: { productId: 'first_990', themeId: 'life' } }));
    const r = await vpCf.onRequestPost({ env: { PORTONE_API_SECRET: 'secret' }, request: { json: async () => ({ paymentId: 'pay-cf-first', productId: 'first_990', themeId: 'life' }) } });
    const body = await r.json();
    ok('Cloudflare 첫 체험 검증도 같은 규칙', r.status === 200 && body.ok === true && body.productId === 'first_990' && body.amount === 990, JSON.stringify(body));
  }

  /* ---------- 5-c. 구매 복원 · 990원 연락처 중복 차단 · KV ---------- */
  const rp = loadCjs('api/restore-purchase.js', 'module.exports.PRICES = PRICES;');
  const rpCf = loadCf('functions/api/restore-purchase.js', 'module.exports = { onRequestPost, onRequestGet, onRequestOptions, PRICES };');
  let firstBody = null;
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 990 }, customData: { productId: 'first_990', themeId: 'reunion' } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-restore-1', productId: 'first_990', themeId: 'reunion', buyerContact: 'restore@example.com' } }, res);
    firstBody = JSON.parse(res.body);
    ok('결제검증: 복원 코드(GMY-)·주문번호 발급', res.statusCode === 200 && firstBody.ok === true && /^GMY-/.test(firstBody.restoreCode || '') && firstBody.orderNo === 'pay-restore-1', res.body.slice(0, 200));
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 990 }, customData: { productId: 'first_990', themeId: 'crush' } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-restore-2', productId: 'first_990', themeId: 'crush', buyerContact: '  RESTORE@Example.com ' } }, res);
    ok('같은 연락처 첫 체험 990원 재사용 409', res.statusCode === 409 && JSON.parse(res.body).error === 'already_used_first_990', res.body);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 990 }, customData: { productId: 'first_990', themeId: 'crush' } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-restore-3', productId: 'first_990', themeId: 'crush', buyerContact: 'other@example.com' } }, res);
    ok('다른 연락처 990원 첫 체험은 허용', res.statusCode === 200 && JSON.parse(res.body).ok === true, res.body.slice(0, 120));
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 990 }, customData: { productId: 'first_990', themeId: 'crush' } }));
    const res = mockRes();
    await vp({ method: 'POST', body: { paymentId: 'pay-restore-4', productId: 'first_990', themeId: 'crush', buyerContact: 'not-an-email' } }, res);
    ok('잘못된 연락처 형식 400', res.statusCode === 400 && JSON.parse(res.body).error === 'bad_contact', res.body);
  }
  {
    const r = await rpCf.onRequestPost({ env: {}, request: { json: async () => ({ action: 'restore', code: firstBody.restoreCode }) } });
    const body = await r.json();
    ok('Cloudflare 복원 코드 검증 통과', r.status === 200 && body.ok === true && body.restored === true && body.purchase.productId === 'first_990' && body.purchase.themeId === 'reunion' && body.purchase.amount === 990, JSON.stringify(body));
    const bad = await rpCf.onRequestPost({ env: {}, request: { json: async () => ({ action: 'restore', code: firstBody.restoreCode.replace(/.$/, 'x') }) } });
    const badBody = await bad.json();
    ok('변조된 복원 코드 400 invalid_code', bad.status === 400 && badBody.error === 'invalid_code', JSON.stringify(badBody));
  }
  {
    const r = await rpCf.onRequestPost({ env: {}, request: { json: async () => ({ action: 'lookup', contact: 'restore@example.com', orderNo: 'pay-restore-1' }) } });
    const body = await r.json();
    ok('이메일+주문번호 구매 조회', r.status === 200 && body.ok === true && body.restoreCode === firstBody.restoreCode && body.purchase.orderNo === 'pay-restore-1', JSON.stringify(body).slice(0, 200));
    const r2 = await rpCf.onRequestPost({ env: {}, request: { json: async () => ({ action: 'lookup', contact: 'wrong@example.com', orderNo: 'pay-restore-1' }) } });
    ok('다른 이메일 조회는 404 not_found', r2.status === 404 && (await r2.json()).error === 'not_found');
    const r3 = await rpCf.onRequestPost({ env: {}, request: { json: async () => ({ action: 'lookup', contact: 'restore@example.com', orderNo: 'pay-nope' }) } });
    ok('없는 주문번호 조회 404 not_found', r3.status === 404);
  }
  {
    const res = mockRes();
    await rp({ method: 'POST', body: { action: 'restore', code: firstBody.restoreCode } }, res);
    const body = JSON.parse(res.body);
    ok('Vercel 복원 코드 검증 동일', res.statusCode === 200 && body.ok === true && body.purchase.themeId === 'reunion', res.body.slice(0, 160));
    const g = mockRes(); await rp({ method: 'GET' }, g);
    ok('복원 API GET 405', g.statusCode === 405 && JSON.parse(g.body).error === 'method_not_allowed');
    const x = mockRes(); await rp({ method: 'POST', headers: { host: 'gumiya.kr', origin: 'https://evil.example' }, body: { action: 'restore', code: firstBody.restoreCode } }, x);
    ok('복원 API 교차 출처 403', x.statusCode === 403 && JSON.parse(x.body).error === 'forbidden_origin');
    const cfr = await rpCf.onRequestGet({});
    ok('Cloudflare 복원 API GET 405', cfr.status === 405);
    const cfo = await rpCf.onRequestOptions({ env: {}, request: { headers: { get: () => null } } });
    ok('Cloudflare 복원 API OPTIONS 204', cfo.status === 204);
  }
  {
    stubFetch(() => resp({ status: 'PAID', amount: { total: 14900 }, customData: { productId: 'pass_5', themeId: 'pass_5' } }));
    const res = mockRes();
    const themes = ['reunion', 'compat', 'skinship', 'wealth', 'tojeong'];
    await vp({ method: 'POST', body: { paymentId: 'pay-pass-code', productId: 'pass_5', themes } }, res);
    const body = JSON.parse(res.body);
    ok('5테마 패스 복원 코드에 선택 테마 5개', res.statusCode === 200 && Array.isArray(body.themes) && body.themes.length === 5, res.body.slice(0, 160));
    const r = await rpCf.onRequestPost({ env: {}, request: { json: async () => ({ action: 'restore', code: body.restoreCode }) } });
    const rb = await r.json();
    ok('5테마 패스 복원 시 테마 5개 복원', r.status === 200 && rb.purchase.productId === 'pass_5' && rb.purchase.themes.length === 5 && rb.purchase.themes.indexOf('reunion') >= 0, JSON.stringify(rb).slice(0, 200));
  }
  {
    const payload = { v: 1, p: 'demo-1234567890-abc123', k: 'first_990', t: 'wealth', a: 990, i: Date.now(), d: 1 };
    const bodyPart = 'GMY-' + Buffer.from(JSON.stringify(payload), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    let h = 0x811c9dc5; const s = 'GMY-CHK1:' + bodyPart;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; }
    const code = bodyPart + '.' + (h >>> 0).toString(16).padStart(8, '0');
    const r = await rpCf.onRequestPost({ env: {}, request: { json: async () => ({ action: 'restore', code }) } });
    const rb = await r.json();
    ok('데모 체크섬 복원 코드 검증(비밀 없음)', r.status === 200 && rb.ok === true && rb.purchase.themeId === 'wealth', JSON.stringify(rb).slice(0, 180));
    const r2 = await rpCf.onRequestPost({ env: { RESTORE_SECRET: 'prod-secret' }, request: { json: async () => ({ action: 'restore', code }) } });
    const rb2 = await r2.json();
    ok('RESTORE_SECRET 설정 시 데모 체크섬 코드 거절', r2.status === 400 && rb2.error === 'invalid_code', JSON.stringify(rb2));
    const r3 = await rpCf.onRequestPost({ env: {}, request: { json: async () => ({ action: 'save', orderNo: 'demo-1234567890-abc123', productId: 'first_990', themeId: 'wealth', buyerContact: 'demo@example.com', restoreCode: code }) } });
    const rb3 = await r3.json();
    ok('데모 구매 기록 저장(복원 코드)', r3.status === 200 && rb3.saved === true && rb3.purchase.orderNo === 'demo-1234567890-abc123', JSON.stringify(rb3).slice(0, 160));
  }
  {
    const kvMap = new Map();
    const kv = { async get(k) { return kvMap.has(k) ? kvMap.get(k) : null; }, async put(k, v) { kvMap.set(k, v); } };
    stubFetch(() => resp({ status: 'PAID', amount: { total: 990 }, customData: { productId: 'first_990', themeId: 'life' } }));
    const r = await vpCf.onRequestPost({ env: { PORTONE_API_SECRET: 'secret', GUMIYA_KV: kv }, request: { json: async () => ({ paymentId: 'pay-kv-1', productId: 'first_990', themeId: 'life', buyerContact: 'kv@example.com' }) } });
    const rb = await r.json();
    ok('KV: 결제검증 후 영속 저장', r.status === 200 && rb.ok === true && /^GMY-/.test(rb.restoreCode || '') && kvMap.has('used:pay-kv-1') && kvMap.has('purchase:pay-kv-1'), [...kvMap.keys()].join(', '));
    ok('KV: 연락처 원문 대신 해시 키 저장', [...kvMap.keys()].some(k => k.indexOf('first990:') === 0 && k.length > 20) && [...kvMap.keys()].every(k => k.indexOf('kv@example.com') < 0), [...kvMap.keys()].join(', '));
    delete globalThis.__GUMIYA_PAY_STORE__;
    const rpCf2 = loadCf('functions/api/restore-purchase.js', 'module.exports = { onRequestPost, onRequestGet, onRequestOptions, PRICES };');
    const lk = await rpCf2.onRequestPost({ env: { GUMIYA_KV: kv }, request: { json: async () => ({ action: 'lookup', contact: 'KV@example.com', orderNo: 'pay-kv-1' }) } });
    const lkb = await lk.json();
    ok('KV: 새 인스턴스에서 이메일+주문번호 조회', lk.status === 200 && lkb.ok === true && lkb.restoreCode === rb.restoreCode, JSON.stringify(lkb).slice(0, 180));
    const rr = await rpCf2.onRequestPost({ env: { GUMIYA_KV: kv }, request: { json: async () => ({ action: 'restore', code: rb.restoreCode }) } });
    ok('KV: 새 인스턴스에서 복원 코드 검증', rr.status === 200 && (await rr.json()).purchase.themeId === 'life');
    const vpCf2 = loadCf('functions/api/verify-payment.js', 'module.exports = { onRequestPost, onRequestGet, onRequestOptions, PRICES };');
    stubFetch(() => resp({ status: 'PAID', amount: { total: 990 }, customData: { productId: 'first_990', themeId: 'wealth' } }));
    const dup = await vpCf2.onRequestPost({ env: { PORTONE_API_SECRET: 'secret', GUMIYA_KV: kv }, request: { json: async () => ({ paymentId: 'pay-kv-2', productId: 'first_990', themeId: 'wealth', buyerContact: 'kv@example.com' }) } });
    ok('KV: 다른 인스턴스에서도 같은 연락처 990 차단', dup.status === 409 && (await dup.json()).error === 'already_used_first_990');
    const dupPay = await vpCf2.onRequestPost({ env: { PORTONE_API_SECRET: 'secret', GUMIYA_KV: kv }, request: { json: async () => ({ paymentId: 'pay-kv-1', productId: 'life' }) } });
    ok('KV: 결제번호 재사용도 KV로 차단', dupPay.status === 409 && (await dupPay.json()).error === 'already_used');
  }

  /* ---------- 6. 두 호스팅 규칙 동일 ---------- */
  ok('Cloudflare/Vercel 시스템 프롬프트 동일', cf.RULES === vercel.RULES, 'rule text differs');

  /* ---------- 6. 가격표 = 콘텐츠 가격 ---------- */
  {
    const themes = require(path.join(ROOT, 'js', 'content.js')).themes;
    const mismatches = [];
    themes.forEach((t) => {
      const n = parseInt(String(t.price || '').replace(/[^0-9]/g, ''), 10) || 0;
      const server = vp.PRICES[t.id] || 0;
      if (n !== server) mismatches.push(t.id + ': ' + n + ' vs ' + server);
    });
    ok('서버 가격표 = 화면 가격', mismatches.length === 0, mismatches.join(', '));
    const themeKeys = themes.filter((t) => !t.free).map((t) => t.id);
    ok('유료 테마 상품 19개', themeKeys.length === 19 && themeKeys.every((id) => vp.PRICES[id] > 0), String(themeKeys.length));
    ok('서버 단건 가격 6,900~9,900원', themeKeys.every((id) => vp.PRICES[id] >= 6900 && vp.PRICES[id] <= 9900));
    ok('서버 신규 테마 가격', vp.PRICES.skinship === 9900 && vp.PRICES.tojeong === 8900 && vp.PRICES.reunion === 8900 && vp.PRICES.crush === 6900,
      [vp.PRICES.skinship, vp.PRICES.tojeong, vp.PRICES.reunion, vp.PRICES.crush].join(','));
    ok('첫 체험·패스 가격 맵', vp.PRICES.first_990 === 990 && vp.PRICES.pass_5 === 14900 && vp.PRICES.pass_all === 29900 && Object.keys(vp.PRICES).length === 22,
      JSON.stringify(vp.PRICES));
    ok('Cloudflare 가격포 동일', JSON.stringify(vpCf.PRICES) === JSON.stringify(vp.PRICES));
    ok('복원 API 가격표도 동일', JSON.stringify(rp.PRICES) === JSON.stringify(vp.PRICES) && JSON.stringify(rpCf.PRICES) === JSON.stringify(vp.PRICES));
  }

  global.fetch = realFetch;

  console.log('');
  if (fails.length) { console.log('실패:'); fails.forEach(f => console.log('  ✗ ' + f)); }
  console.log(`결과: ${pass} 통과 / ${fail} 실패`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
