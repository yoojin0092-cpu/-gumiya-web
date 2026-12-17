/*!
 * manseryeok.js — 한국 만세력(四柱) 계산 엔진 · 구미야
 * ---------------------------------------------------------------------------
 * 계산 규칙
 *  · 년주: 입춘(황경 315°) 절입 시각 기준. 입춘 전 출생은 전년도 간지.
 *  · 월주: 24절기 중 12절(節) 절입 시각 기준. 입춘→인월, 경칩→묘월 … 소한→축월.
 *  · 일주: 율리우스일(JDN) 기반 60갑자. (JDN + 49) mod 60, 0 = 갑자.
 *  · 시주: 시두법(時頭法). 자시 23:00~00:59 … 해시 21:00~22:59, 2시간 단위.
 *  · 자시 처리(3관법): jaMode 옵션으로 고른다. 기본값 'jasi'.
 *      'jasi'(정자시설, 기본) — 밤 11시부터 일주·시주가 모두 다음 날.
 *      'midnight'(자정 기준)   — 자정에 일주가 바뀌고, 밤 11시대 시주는 그날 일간으로 세운다.
 *      'splitJasi'(야자시설)   — 일주는 그날 그대로 두고, 밤 11시대 시주만 다음 날 일간으로 세운다.
 *    옛 저장값 호환: 'josi' → 'jasi', 'yaja' → 'midnight'.
 *  · 표준시: 한국 표준시 이력(1908-04-01 이전 지방평균시 +8:27:52, 1908~1911 +8:30,
 *    1912-01-01~1954-03-20 +9:00, 1954-03-21~1961-08-09 +8:30, 1961-08-10~ +9:00)와
 *    서머타임 기간을 반영. 1987·1988년 서머타임은 시작 02:00·종료 03:00으로 시각까지 본다.
 *    (IANA tzdata Asia/Seoul의 1908~1988년 전이 시각과 그 앞뒤 대조, tools/test-kasi-cross.js)
 *  · 절기 시각: js/jeolgi-table.js 표(1940~2035, 한국표준시)를 우선 사용하고,
 *    표 범위 밖 연도는 VSOP87D 태양 겉보기 황경으로 직접 계산한다.
 *
 * 정밀도: 한국천문연구원(KASI) 「24기 입기 시각(1920~2100)」 중 1970~2035년 1,584개와
 *    날짜 불일치 0건 · 시각 최대 오차 0.8분(KASI 분 단위 반올림 포함). 음양력·일진·세차는
 *    KASI 음양력 조회 표본(양력 49일·음력 28일)과 100% 일치(tools/test-kasi-cross.js).
 * 의존성: 없음. 브라우저에서는 window.Manseryeok, Node에서는 module.exports.
 *
 * 라이선스: 이 파일의 계산 코드는 구미야 자체 구현이다. 참고·응용한 오픈소스는
 *    terms.html 「오픈소스 라이선스 고지」에 저작권자와 MIT 허가 문구를 함께 적었다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    var vsop = null, table = null, lunar = null;
    try { vsop = require('./vsop87-data.js'); } catch (e) {}
    try { table = require('./jeolgi-table.js'); } catch (e) {}
    try { lunar = require('./lunar.js'); } catch (e) {}
    module.exports = factory(vsop, table, lunar);
  } else {
    root.Manseryeok = factory(root.VSOP87_EARTH, root.JEOLGI_TABLE, root.KoreanLunar);
  }
})(typeof self !== 'undefined' ? self : this, function (VSOP, TABLE, LUNAR) {
  'use strict';

  /* ------------------------------------------------------------------ *
   * 1. 기본 상수
   * ------------------------------------------------------------------ */

  var ELEM_KO = ['목', '화', '토', '금', '수'];
  var ELEM_HAN = ['木', '火', '土', '金', '水'];
  var ELEM_CLASS = ['wood', 'fire', 'earth', 'metal', 'water'];
  var ELEM_ORDER = { wood: 0, fire: 1, earth: 2, metal: 3, water: 4 };

  // 천간: element 0목 1화 2토 3금 4수 / yang 양
  var STEMS = [
    { ko: '갑', han: '甲', elem: 0, yang: true,  read: '갑목' },
    { ko: '을', han: '乙', elem: 0, yang: false, read: '을목' },
    { ko: '병', han: '丙', elem: 1, yang: true,  read: '병화' },
    { ko: '정', han: '丁', elem: 1, yang: false, read: '정화' },
    { ko: '무', han: '戊', elem: 2, yang: true,  read: '무토' },
    { ko: '기', han: '己', elem: 2, yang: false, read: '기토' },
    { ko: '경', han: '庚', elem: 3, yang: true,  read: '경금' },
    { ko: '신', han: '辛', elem: 3, yang: false, read: '신금' },
    { ko: '임', han: '壬', elem: 4, yang: true,  read: '임수' },
    { ko: '계', han: '癸', elem: 4, yang: false, read: '계수' }
  ];

  // 지지: 짝수 인덱스 = 양. 동물·지장간(본기·중기·여기 순)
  var BRANCHES = [
    { ko: '자', han: '子', elem: 4, animal: '쥐',     hidden: [9] },
    { ko: '축', han: '丑', elem: 2, animal: '소',     hidden: [5, 9, 7] },
    { ko: '인', han: '寅', elem: 0, animal: '호랑이', hidden: [0, 2, 4] },
    { ko: '묘', han: '卯', elem: 0, animal: '토끼',   hidden: [1] },
    { ko: '진', han: '辰', elem: 2, animal: '용',     hidden: [4, 1, 9] },
    { ko: '사', han: '巳', elem: 1, animal: '뱀',     hidden: [2, 4, 6] },
    { ko: '오', han: '午', elem: 1, animal: '말',     hidden: [3, 5] },
    { ko: '미', han: '未', elem: 2, animal: '양',     hidden: [5, 3, 1] },
    { ko: '신', han: '申', elem: 3, animal: '원숭이', hidden: [6, 8, 4] },
    { ko: '유', han: '酉', elem: 3, animal: '닭',     hidden: [7] },
    { ko: '술', han: '戌', elem: 2, animal: '개',     hidden: [4, 7, 3] },
    { ko: '해', han: '亥', elem: 4, animal: '돼지',   hidden: [8, 0] }
  ];

  // 지장간 비중 (본기·중기·여기)
  var HIDDEN_WEIGHT = {
    0: [1],        1: [0.6, 0.28, 0.12], 2: [0.6, 0.25, 0.15], 3: [1],
    4: [0.55, 0.3, 0.15], 5: [0.6, 0.25, 0.15], 6: [0.7, 0.3], 7: [0.55, 0.3, 0.15],
    8: [0.6, 0.25, 0.15], 9: [1], 10: [0.55, 0.3, 0.15], 11: [0.7, 0.3]
  };

  // 십성
  var TEN_GODS = {
    bigyeon:  { ko: '비견', han: '比肩' },
    geobjae:  { ko: '겁재', han: '劫財' },
    siksin:   { ko: '식신', han: '食神' },
    sanggwan: { ko: '상관', han: '傷官' },
    pyeonjae: { ko: '편재', han: '偏財' },
    jeongjae: { ko: '정재', han: '正財' },
    pyeongwan:{ ko: '편관', han: '偏官' },
    jeonggwan:{ ko: '정관', han: '正官' },
    pyeonin:  { ko: '편인', han: '偏印' },
    jeongin:  { ko: '정인', han: '正印' }
  };

  var TERM_NAMES = ['소한', '대한', '입춘', '우수', '경칩', '춘분', '청명', '곡우',
    '입하', '소만', '망종', '하지', '소서', '대서', '입추', '처서',
    '백로', '추분', '한로', '상강', '입동', '소설', '대설', '동지'];
  var TERM_HAN = ['小寒', '大寒', '立春', '雨水', '驚蟄', '春分', '清明', '穀雨',
    '立夏', '小滿', '芒種', '夏至', '小暑', '大暑', '立秋', '處暑',
    '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'];
  // 12절(월주가 바뀌는 절기) → 월지 인덱스
  var JEOL_TO_MONTH_BRANCH = { 2: 2, 4: 3, 6: 4, 8: 5, 10: 6, 12: 7, 14: 8, 16: 9, 18: 10, 20: 11, 22: 0, 0: 1 };

  var MS_DAY = 86400000;

  // 출생지 경도 보정 — 한국 표준시 기준 자오선 135°E 에서의 차이를 분으로 환산
  //  minutes = round((경도 − 135) × 4)
  //  경도: 공개된 행정구역 표준 좌표(시·군 중심점)를 바탕으로 자체 정리한 표.
  //  전국 17개 시·도 · 167개 시·군·특별시·광역시·특별자치시. 기존 12개 도시 key는 값을 그대로 둔다.
  //  전남·광주는 2026-07-01 출범한 전남광주통합특별시로 묶었다.
  var CITIES = [
    { key: 'seoul', name: '서울', province: '서울특별시', longitude: 126.98, minutes: -32 },
    { key: 'gijang', name: '기장', province: '부산광역시', longitude: 129.22, minutes: -23 },
    { key: 'busan', name: '부산', province: '부산광역시', longitude: 129.08, minutes: -24 },
    { key: 'gunwi', name: '군위', province: '대구광역시', longitude: 128.57, minutes: -26 },
    { key: 'dalseong', name: '달성', province: '대구광역시', longitude: 128.43, minutes: -26 },
    { key: 'daegu', name: '대구', province: '대구광역시', longitude: 128.60, minutes: -26 },
    { key: 'ganghwa', name: '강화', province: '인천광역시', longitude: 126.49, minutes: -34 },
    { key: 'ongjin', name: '옹진', province: '인천광역시', longitude: 126.18, minutes: -35 },
    { key: 'incheon', name: '인천', province: '인천광역시', longitude: 126.71, minutes: -33 },
    { key: 'daejeon', name: '대전', province: '대전광역시', longitude: 127.38, minutes: -30 },
    { key: 'ulsan', name: '울산', province: '울산광역시', longitude: 129.31, minutes: -23 },
    { key: 'ulju', name: '울주', province: '울산광역시', longitude: 129.20, minutes: -23 },
    { key: 'sejong', name: '세종', province: '세종특별자치시', longitude: 127.28, minutes: -31 },
    { key: 'gapyeong', name: '가평', province: '경기도', longitude: 127.51, minutes: -30 },
    { key: 'goyang', name: '고양', province: '경기도', longitude: 126.83, minutes: -33 },
    { key: 'gwacheon', name: '과천', province: '경기도', longitude: 126.99, minutes: -32 },
    { key: 'gwangmyeong', name: '광명', province: '경기도', longitude: 126.87, minutes: -33 },
    { key: 'gwangju-gg', name: '광주', province: '경기도', longitude: 127.26, minutes: -31 },
    { key: 'guri', name: '구리', province: '경기도', longitude: 127.14, minutes: -31 },
    { key: 'gunpo', name: '군포', province: '경기도', longitude: 126.95, minutes: -32 },
    { key: 'gimpo', name: '김포', province: '경기도', longitude: 126.71, minutes: -33 },
    { key: 'namyangju', name: '남양주', province: '경기도', longitude: 127.21, minutes: -31 },
    { key: 'dongducheon', name: '동두천', province: '경기도', longitude: 127.06, minutes: -32 },
    { key: 'bucheon', name: '부천', province: '경기도', longitude: 126.78, minutes: -33 },
    { key: 'seongnam', name: '성남', province: '경기도', longitude: 127.14, minutes: -31 },
    { key: 'suwon', name: '수원', province: '경기도', longitude: 127.01, minutes: -32 },
    { key: 'siheung', name: '시흥', province: '경기도', longitude: 126.80, minutes: -33 },
    { key: 'ansan', name: '안산', province: '경기도', longitude: 126.82, minutes: -33 },
    { key: 'anseong', name: '안성', province: '경기도', longitude: 127.28, minutes: -31 },
    { key: 'anyang', name: '안양', province: '경기도', longitude: 126.93, minutes: -32 },
    { key: 'yangju', name: '양주', province: '경기도', longitude: 127.05, minutes: -32 },
    { key: 'yangpyeong', name: '양평', province: '경기도', longitude: 127.49, minutes: -30 },
    { key: 'yeoju', name: '여주', province: '경기도', longitude: 127.64, minutes: -29 },
    { key: 'yeoncheon', name: '연천', province: '경기도', longitude: 127.08, minutes: -32 },
    { key: 'osan', name: '오산', province: '경기도', longitude: 127.07, minutes: -32 },
    { key: 'yongin', name: '용인', province: '경기도', longitude: 127.20, minutes: -31 },
    { key: 'uiwang', name: '의왕', province: '경기도', longitude: 126.97, minutes: -32 },
    { key: 'uijeongbu', name: '의정부', province: '경기도', longitude: 127.04, minutes: -32 },
    { key: 'icheon', name: '이천', province: '경기도', longitude: 127.44, minutes: -30 },
    { key: 'paju', name: '파주', province: '경기도', longitude: 126.82, minutes: -33 },
    { key: 'pyeongtaek', name: '평택', province: '경기도', longitude: 127.09, minutes: -32 },
    { key: 'pocheon', name: '포천', province: '경기도', longitude: 127.20, minutes: -31 },
    { key: 'hanam', name: '하남', province: '경기도', longitude: 127.21, minutes: -31 },
    { key: 'hwaseong', name: '화성', province: '경기도', longitude: 126.77, minutes: -33 },
    { key: 'gangneung', name: '강릉', province: '강원특별자치도', longitude: 128.88, minutes: -24 },
    { key: 'goseong', name: '고성', province: '강원특별자치도', longitude: 128.47, minutes: -26 },
    { key: 'donghae', name: '동해', province: '강원특별자치도', longitude: 129.11, minutes: -24 },
    { key: 'samcheok', name: '삼척', province: '강원특별자치도', longitude: 129.17, minutes: -23 },
    { key: 'sokcho', name: '속초', province: '강원특별자치도', longitude: 128.59, minutes: -26 },
    { key: 'yanggu', name: '양구', province: '강원특별자치도', longitude: 127.99, minutes: -28 },
    { key: 'yangyang', name: '양양', province: '강원특별자치도', longitude: 128.62, minutes: -26 },
    { key: 'yeongwol', name: '영월', province: '강원특별자치도', longitude: 128.47, minutes: -26 },
    { key: 'wonju', name: '원주', province: '강원특별자치도', longitude: 127.92, minutes: -28 },
    { key: 'inje', name: '인제', province: '강원특별자치도', longitude: 128.18, minutes: -27 },
    { key: 'jeongseon', name: '정선', province: '강원특별자치도', longitude: 128.66, minutes: -25 },
    { key: 'cheorwon', name: '철원', province: '강원특별자치도', longitude: 127.22, minutes: -31 },
    { key: 'chuncheon', name: '춘천', province: '강원특별자치도', longitude: 127.73, minutes: -29 },
    { key: 'taebaek', name: '태백', province: '강원특별자치도', longitude: 128.99, minutes: -24 },
    { key: 'pyeongchang', name: '평창', province: '강원특별자치도', longitude: 128.39, minutes: -26 },
    { key: 'hongcheon', name: '홍천', province: '강원특별자치도', longitude: 127.88, minutes: -28 },
    { key: 'hwacheon', name: '화천', province: '강원특별자치도', longitude: 127.71, minutes: -29 },
    { key: 'hoengseong', name: '횡성', province: '강원특별자치도', longitude: 127.99, minutes: -28 },
    { key: 'goesan', name: '괴산', province: '충청북도', longitude: 127.79, minutes: -29 },
    { key: 'danyang', name: '단양', province: '충청북도', longitude: 128.36, minutes: -27 },
    { key: 'boeun', name: '보은', province: '충청북도', longitude: 127.72, minutes: -29 },
    { key: 'yeongdong', name: '영동', province: '충청북도', longitude: 127.78, minutes: -29 },
    { key: 'okcheon', name: '옥천', province: '충청북도', longitude: 127.57, minutes: -30 },
    { key: 'eumseong', name: '음성', province: '충청북도', longitude: 127.69, minutes: -29 },
    { key: 'jecheon', name: '제천', province: '충청북도', longitude: 128.21, minutes: -27 },
    { key: 'jeungpyeong', name: '증평', province: '충청북도', longitude: 127.58, minutes: -30 },
    { key: 'jincheon', name: '진천', province: '충청북도', longitude: 127.44, minutes: -30 },
    { key: 'cheongju', name: '청주', province: '충청북도', longitude: 127.49, minutes: -30 },
    { key: 'chungju', name: '충주', province: '충청북도', longitude: 127.88, minutes: -28 },
    { key: 'gyeryong', name: '계룡', province: '충청남도', longitude: 127.25, minutes: -31 },
    { key: 'gongju', name: '공주', province: '충청남도', longitude: 127.12, minutes: -32 },
    { key: 'geumsan', name: '금산', province: '충청남도', longitude: 127.49, minutes: -30 },
    { key: 'nonsan', name: '논산', province: '충청남도', longitude: 127.08, minutes: -32 },
    { key: 'dangjin', name: '당진', province: '충청남도', longitude: 126.63, minutes: -33 },
    { key: 'boryeong', name: '보령', province: '충청남도', longitude: 126.62, minutes: -34 },
    { key: 'buyeo', name: '부여', province: '충청남도', longitude: 126.86, minutes: -33 },
    { key: 'seosan', name: '서산', province: '충청남도', longitude: 126.45, minutes: -34 },
    { key: 'seocheon', name: '서천', province: '충청남도', longitude: 126.69, minutes: -33 },
    { key: 'asan', name: '아산', province: '충청남도', longitude: 126.92, minutes: -32 },
    { key: 'yesan', name: '예산', province: '충청남도', longitude: 126.84, minutes: -33 },
    { key: 'cheonan', name: '천안', province: '충청남도', longitude: 127.15, minutes: -31 },
    { key: 'cheongyang', name: '청양', province: '충청남도', longitude: 126.80, minutes: -33 },
    { key: 'taean', name: '태안', province: '충청남도', longitude: 126.30, minutes: -35 },
    { key: 'hongseong', name: '홍성', province: '충청남도', longitude: 126.66, minutes: -33 },
    { key: 'gochang', name: '고창', province: '전북특별자치도', longitude: 126.70, minutes: -33 },
    { key: 'gunsan', name: '군산', province: '전북특별자치도', longitude: 126.71, minutes: -33 },
    { key: 'gimje', name: '김제', province: '전북특별자치도', longitude: 126.89, minutes: -32 },
    { key: 'namwon', name: '남원', province: '전북특별자치도', longitude: 127.39, minutes: -30 },
    { key: 'muju', name: '무주', province: '전북특별자치도', longitude: 127.66, minutes: -29 },
    { key: 'buan', name: '부안', province: '전북특별자치도', longitude: 126.73, minutes: -33 },
    { key: 'sunchang', name: '순창', province: '전북특별자치도', longitude: 127.14, minutes: -31 },
    { key: 'wanju', name: '완주', province: '전북특별자치도', longitude: 127.15, minutes: -31 },
    { key: 'iksan', name: '익산', province: '전북특별자치도', longitude: 126.95, minutes: -32 },
    { key: 'imsil', name: '임실', province: '전북특별자치도', longitude: 127.28, minutes: -31 },
    { key: 'jangsu', name: '장수', province: '전북특별자치도', longitude: 127.52, minutes: -30 },
    { key: 'jeonju', name: '전주', province: '전북특별자치도', longitude: 127.15, minutes: -31 },
    { key: 'jeongeup', name: '정읍', province: '전북특별자치도', longitude: 126.86, minutes: -33 },
    { key: 'jinan', name: '진안', province: '전북특별자치도', longitude: 127.43, minutes: -30 },
    { key: 'gangjin', name: '강진', province: '전남광주통합특별시', longitude: 126.77, minutes: -33 },
    { key: 'goheung', name: '고흥', province: '전남광주통합특별시', longitude: 127.29, minutes: -31 },
    { key: 'gokseong', name: '곡성', province: '전남광주통합특별시', longitude: 127.26, minutes: -31 },
    { key: 'gwangyang', name: '광양', province: '전남광주통합특별시', longitude: 127.70, minutes: -29 },
    { key: 'gwangju', name: '광주', province: '전남광주통합특별시', longitude: 126.85, minutes: -33 },
    { key: 'gurye', name: '구례', province: '전남광주통합특별시', longitude: 127.46, minutes: -30 },
    { key: 'naju', name: '나주', province: '전남광주통합특별시', longitude: 126.72, minutes: -33 },
    { key: 'damyang', name: '담양', province: '전남광주통합특별시', longitude: 126.99, minutes: -32 },
    { key: 'mokpo', name: '목포', province: '전남광주통합특별시', longitude: 126.39, minutes: -34 },
    { key: 'muan', name: '무안', province: '전남광주통합특별시', longitude: 126.44, minutes: -34 },
    { key: 'boseong', name: '보성', province: '전남광주통합특별시', longitude: 127.08, minutes: -32 },
    { key: 'suncheon', name: '순천', province: '전남광주통합특별시', longitude: 127.49, minutes: -30 },
    { key: 'sinan', name: '신안', province: '전남광주통합특별시', longitude: 126.10, minutes: -36 },
    { key: 'yeosu', name: '여수', province: '전남광주통합특별시', longitude: 127.66, minutes: -29 },
    { key: 'yeonggwang', name: '영광', province: '전남광주통합특별시', longitude: 126.29, minutes: -35 },
    { key: 'yeongam', name: '영암', province: '전남광주통합특별시', longitude: 126.63, minutes: -33 },
    { key: 'wando', name: '완도', province: '전남광주통합특별시', longitude: 126.81, minutes: -33 },
    { key: 'jangseong', name: '장성', province: '전남광주통합특별시', longitude: 126.78, minutes: -33 },
    { key: 'jangheung', name: '장흥', province: '전남광주통합특별시', longitude: 126.92, minutes: -32 },
    { key: 'jindo', name: '진도', province: '전남광주통합특별시', longitude: 126.26, minutes: -35 },
    { key: 'hampyeong', name: '함평', province: '전남광주통합특별시', longitude: 126.52, minutes: -34 },
    { key: 'haenam', name: '해남', province: '전남광주통합특별시', longitude: 126.60, minutes: -34 },
    { key: 'hwasun', name: '화순', province: '전남광주통합특별시', longitude: 126.98, minutes: -32 },
    { key: 'gyeongsan', name: '경산', province: '경상북도', longitude: 128.73, minutes: -25 },
    { key: 'gyeongju', name: '경주', province: '경상북도', longitude: 129.22, minutes: -23 },
    { key: 'goryeong', name: '고령', province: '경상북도', longitude: 128.27, minutes: -27 },
    { key: 'gumi', name: '구미', province: '경상북도', longitude: 128.35, minutes: -27 },
    { key: 'gimcheon', name: '김천', province: '경상북도', longitude: 128.12, minutes: -28 },
    { key: 'mungyeong', name: '문경', province: '경상북도', longitude: 128.20, minutes: -27 },
    { key: 'bonghwa', name: '봉화', province: '경상북도', longitude: 128.75, minutes: -25 },
    { key: 'sangju', name: '상주', province: '경상북도', longitude: 128.16, minutes: -27 },
    { key: 'seongju', name: '성주', province: '경상북도', longitude: 128.29, minutes: -27 },
    { key: 'andong', name: '안동', province: '경상북도', longitude: 128.72, minutes: -25 },
    { key: 'yeongdeok', name: '영덕', province: '경상북도', longitude: 129.38, minutes: -22 },
    { key: 'yeongyang', name: '영양', province: '경상북도', longitude: 129.12, minutes: -24 },
    { key: 'yeongju', name: '영주', province: '경상북도', longitude: 128.63, minutes: -25 },
    { key: 'yeongcheon', name: '영천', province: '경상북도', longitude: 128.94, minutes: -24 },
    { key: 'yecheon', name: '예천', province: '경상북도', longitude: 128.43, minutes: -26 },
    { key: 'ulreung', name: '울릉', province: '경상북도', longitude: 130.90, minutes: -16 },
    { key: 'uljin', name: '울진', province: '경상북도', longitude: 129.38, minutes: -22 },
    { key: 'uiseong', name: '의성', province: '경상북도', longitude: 128.68, minutes: -25 },
    { key: 'cheongdo', name: '청도', province: '경상북도', longitude: 128.74, minutes: -25 },
    { key: 'cheongsong', name: '청송', province: '경상북도', longitude: 129.06, minutes: -24 },
    { key: 'chilgok', name: '칠곡', province: '경상북도', longitude: 128.40, minutes: -26 },
    { key: 'pohang', name: '포항', province: '경상북도', longitude: 129.37, minutes: -23 },
    { key: 'geoje', name: '거제', province: '경상남도', longitude: 128.59, minutes: -26 },
    { key: 'geochang', name: '거창', province: '경상남도', longitude: 127.91, minutes: -28 },
    { key: 'goseong-gn', name: '고성', province: '경상남도', longitude: 128.28, minutes: -27 },
    { key: 'gimhae', name: '김해', province: '경상남도', longitude: 128.88, minutes: -24 },
    { key: 'namhae', name: '남해', province: '경상남도', longitude: 127.89, minutes: -28 },
    { key: 'miryang', name: '밀양', province: '경상남도', longitude: 128.75, minutes: -25 },
    { key: 'sacheon', name: '사천', province: '경상남도', longitude: 128.36, minutes: -27 },
    { key: 'sancheong', name: '산청', province: '경상남도', longitude: 127.87, minutes: -29 },
    { key: 'yangsan', name: '양산', province: '경상남도', longitude: 129.04, minutes: -24 },
    { key: 'uiryeong', name: '의령', province: '경상남도', longitude: 128.26, minutes: -27 },
    { key: 'jinju', name: '진주', province: '경상남도', longitude: 128.08, minutes: -28 },
    { key: 'changnyeong', name: '창녕', province: '경상남도', longitude: 128.50, minutes: -26 },
    { key: 'changwon', name: '창원', province: '경상남도', longitude: 128.68, minutes: -25 },
    { key: 'tongyeong', name: '통영', province: '경상남도', longitude: 128.42, minutes: -26 },
    { key: 'hadong', name: '하동', province: '경상남도', longitude: 127.75, minutes: -29 },
    { key: 'haman', name: '함안', province: '경상남도', longitude: 128.42, minutes: -26 },
    { key: 'hamyang', name: '함양', province: '경상남도', longitude: 127.73, minutes: -29 },
    { key: 'hapcheon', name: '합천', province: '경상남도', longitude: 128.16, minutes: -27 },
    { key: 'seogwipo', name: '서귀포', province: '제주특별자치도', longitude: 126.56, minutes: -34 },
    { key: 'jeju', name: '제주', province: '제주특별자치도', longitude: 126.53, minutes: -34 },
    { key: 'none', name: '보정 안 함', province: '', longitude: 135, minutes: 0 }
  ];

  var PROVINCES = [
    '서울특별시', '부산광역시', '대구광역시', '인천광역시', '대전광역시', '울산광역시', '세종특별자치시',
    '경기도', '강원특별자치도', '충청북도', '충청남도', '전북특별자치도', '전남광주통합특별시',
    '경상북도', '경상남도', '제주특별자치도'
  ];

  function cityByKey(key) {
    for (var i = 0; i < CITIES.length; i++) if (CITIES[i].key === key) return CITIES[i];
    return null;
  }

  /** 시·도별로 묶은 출생지 목록 — 선택 상자의 optgroup에 쓴다 */
  function cityGroups() {
    var out = [];
    for (var p = 0; p < PROVINCES.length; p++) {
      var list = [];
      for (var i = 0; i < CITIES.length; i++) if (CITIES[i].province === PROVINCES[p]) list.push(CITIES[i]);
      if (list.length) out.push({ province: PROVINCES[p], cities: list });
    }
    return out;
  }

  /* ------------------------------------------------------------------ *
   * 2. 율리우스일 · 날짜 변환
   * ------------------------------------------------------------------ */

  /** 그레고리력 연월일 + 0~1 사이 하루 비율 → 율리우스일 (UTC 기준) */
  function jdFromCivil(y, m, d, frac) {
    var yy = y, mm = m;
    if (mm <= 2) { yy -= 1; mm += 12; }
    var a = Math.floor(yy / 100);
    var b = 2 - a + Math.floor(a / 4);
    return Math.floor(365.25 * (yy + 4716)) + Math.floor(30.6001 * (mm + 1)) + d + b - 1524.5 + (frac || 0);
  }

  /** 율리우스일 → 연월일시분초 (UTC) */
  function civilFromJD(jd) {
    var z = Math.floor(jd + 0.5);
    var f = jd + 0.5 - z;
    var a = z;
    if (z >= 2299161) {
      var alpha = Math.floor((z - 1867216.25) / 36524.25);
      a = z + 1 + alpha - Math.floor(alpha / 4);
    }
    var b = a + 1524;
    var c = Math.floor((b - 122.1) / 365.25);
    var dd = Math.floor(365.25 * c);
    var e = Math.floor((b - dd) / 30.6001);
    var day = b - dd - Math.floor(30.6001 * e) + f;
    var month = e < 14 ? e - 1 : e - 13;
    var year = month > 2 ? c - 4716 : c - 4715;
    var di = Math.floor(day);
    var secOfDay = Math.round((day - di) * 86400);
    var hour = Math.floor(secOfDay / 3600);
    var minute = Math.floor((secOfDay % 3600) / 60);
    var second = secOfDay % 60;
    return { y: year, m: month, d: di, h: hour, mi: minute, s: second };
  }

  /** 그 날의 일수(정수). 1993-10-22 → 2449283 */
  function dayNumber(y, m, d) {
    return jdFromCivil(y, m, d, 0) + 0.5;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* ------------------------------------------------------------------ *
   * 3. 한국 표준시 이력 · 서머타임
   * ------------------------------------------------------------------ */

  // 서머타임 기간 — [연, 시작월, 시작일, 종료월, 종료일, 시작시, 종료시]
  //  시작시·종료시는 그날 그 시각에 시계가 바뀐다는 뜻(1948~1960년은 00:00, 1987·1988년은 02:00 → 03:00).
  //  출처: IANA tzdata Asia/Seoul. 1959년 시작(5/3)·1960년 종료(9/18)를 바로잡았다.
  var DST = [
    [1948, 6, 1, 9, 13, 0, 0], [1949, 4, 3, 9, 11, 0, 0], [1950, 4, 1, 9, 10, 0, 0],
    [1951, 5, 6, 9, 9, 0, 0], [1955, 5, 5, 9, 9, 0, 0], [1956, 5, 20, 9, 30, 0, 0],
    [1957, 5, 5, 9, 22, 0, 0], [1958, 5, 4, 9, 21, 0, 0], [1959, 5, 3, 9, 20, 0, 0],
    [1960, 5, 1, 9, 18, 0, 0], [1987, 5, 10, 10, 11, 2, 3], [1988, 5, 8, 10, 9, 2, 3]
  ];

  /** 당시 표준 자오선 오프셋(시간). 서머타임 제외. */
  function baseOffsetHours(y, m, d) {
    if (y < 1908 || (y === 1908 && m < 4)) return 8 + 27 / 60 + 52 / 3600;  // 1908-04-01 이전 지방평균시(서울)
    if (y < 1912) return 8.5;                        // 1908-04-01 ~ 1911-12-31 대한제국 표준시
    if (y < 1954 || (y === 1954 && (m < 3 || (m === 3 && d < 21)))) return 9;
    if (y < 1961 || (y === 1961 && (m < 8 || (m === 8 && d < 10)))) return 8.5;
    return 9;
  }

  /** 그 달·날·시각을 한 줄로 비교하는 값(분) */
  function wallMinutes(m, d, h, mi) {
    return ((m - 1) * 31 + (d - 1)) * 1440 + (h || 0) * 60 + (mi || 0);
  }

  /** 서머타임이 시행 중인 시각인가 (당시 시계 기준) */
  function isDstAt(y, m, d, h, mi) {
    var cur = wallMinutes(m, d, h, mi);
    for (var i = 0; i < DST.length; i++) {
      var r = DST[i];
      if (y !== r[0]) continue;
      if (cur >= wallMinutes(r[1], r[2], r[5], 0) && cur < wallMinutes(r[3], r[4], r[6], 0)) return true;
    }
    return false;
  }

  /** 그 날짜가 서머타임 기간에 드는가 (정오 기준) */
  function isDstDate(y, m, d) { return isDstAt(y, m, d, 12, 0); }

  /** 그 날짜·시각에 시계가 가리키던 표준시 오프셋(시간). 서머타임 포함. h·mi를 빼면 정오로 본다. */
  function koreaOffsetHours(y, m, d, h, mi) {
    var hh = typeof h === 'number' ? h : 12;
    var mm = typeof mi === 'number' ? mi : 0;
    return baseOffsetHours(y, m, d) + (isDstAt(y, m, d, hh, mm) ? 1 : 0);
  }

  /* ------------------------------------------------------------------ *
   * 4. 절기 계산 (VSOP87D 태양 겉보기 황경)
   * ------------------------------------------------------------------ */

  var seriesCache = null;
  function parseSeries() {
    if (seriesCache || !VSOP) return seriesCache;
    seriesCache = { L: [], R: [] };
    ['L', 'R'].forEach(function (k) {
      for (var p = 0; p < 6; p++) {
        var arr = [];
        var block = VSOP[k][p];
        if (!block) continue;
        var items = block.split(';');
        for (var i = 0; i < items.length; i++) {
          var f = items[i].split(',');
          arr.push([parseFloat(f[0]), parseFloat(f[1]) * Math.PI / 180, parseFloat(f[2])]);
        }
        seriesCache[k][p] = arr;
      }
    });
    return seriesCache;
  }

  function evalSeries(series, tau) {
    var total = 0;
    for (var p = 0; p < series.length; p++) {
      var terms = series[p], s = 0;
      if (!terms) continue;
      for (var i = 0; i < terms.length; i++) {
        s += terms[i][0] * Math.cos(terms[i][1] + terms[i][2] * tau);
      }
      total += s * Math.pow(tau, p);
    }
    return total;
  }

  /** ΔT = TT − UT (초). Espenak–Meeus 다항식. */
  function deltaTSeconds(year) {
    var t = year;
    if (t < 1941) { var u0 = t - 1950; return 29.07 + 0.407 * u0 - u0 * u0 / 233 + u0 * u0 * u0 / 2547; }
    if (t < 1961) { var u1 = t - 1950; return 29.07 + 0.407 * u1 - u1 * u1 / 233 + u1 * u1 * u1 / 2547; }
    if (t < 1986) { var u2 = t - 1975; return 45.45 + 1.067 * u2 - u2 * u2 / 260 - u2 * u2 * u2 / 718; }
    if (t < 2005) {
      var u3 = t - 2000;
      return 63.86 + 0.3345 * u3 - 0.060374 * Math.pow(u3, 2) + 0.0017275 * Math.pow(u3, 3)
        + 0.000651814 * Math.pow(u3, 4) + 0.00002373599 * Math.pow(u3, 5);
    }
    if (t < 2050) { var u4 = t - 2000; return 62.92 + 0.32217 * u4 + 0.005589 * u4 * u4; }
    return 62.92 + 0.32217 * (t - 2000) + 0.005589 * Math.pow(t - 2000, 2);
  }

  function nutationLongitude(T) {
    var d2r = Math.PI / 180;
    var om = (125.04452 - 1934.136261 * T + 0.0020708 * T * T) * d2r;
    var ls = (280.4665 + 36000.7698 * T) * d2r;
    var lm = (218.3165 + 481267.8813 * T) * d2r;
    return (-17.20 * Math.sin(om) - 1.32 * Math.sin(2 * ls) - 0.23 * Math.sin(2 * lm) + 0.21 * Math.sin(2 * om)) / 3600;
  }

  /** 태양 겉보기 황경(도). 입력은 UTC 율리우스일. */
  function sunApparentLongitude(jdUT) {
    var s = parseSeries();
    if (!s) throw new Error('VSOP87 데이터가 없어 절기를 계산할 수 없습니다.');
    var y = 2000 + (jdUT - 2451545.0) / 365.25;
    var jdTT = jdUT + deltaTSeconds(y) / 86400;
    var tau = (jdTT - 2451545.0) / 365250.0;
    var T = (jdTT - 2451545.0) / 36525.0;
    var lam = evalSeries(s.L, tau) * 180 / Math.PI + 180;
    var R = evalSeries(s.R, tau);
    lam = lam - (20.4898 / 3600) / R + nutationLongitude(T);
    return ((lam % 360) + 360) % 360;
  }

  /** 목표 황경에 태양이 도달하는 UTC 율리우스일 (뉴턴 반복) */
  function findTermJD(angle, approxJD) {
    var jd = approxJD;
    for (var i = 0; i < 80; i++) {
      var lam = sunApparentLongitude(jd);
      var diff = ((angle - lam + 180) % 360 + 360) % 360 - 180;
      var step = diff * 365.2422 / 360;
      jd += step;
      if (Math.abs(step) < 1e-8) break;
    }
    return jd;
  }

  var TABLE_MIN = 1940, TABLE_MAX = 2035;

  /** 절기 입기 시각(한국표준시) {y,m,d,h,mi,s} */
  function termKST(year, index) {
    var cell = null;
    if (TABLE && TABLE[year]) cell = TABLE[year].substr(index * 10, 10);
    if (cell && cell.length === 10) {
      return {
        y: year, m: +cell.substr(0, 2), d: +cell.substr(2, 2),
        h: +cell.substr(4, 2), mi: +cell.substr(6, 2), s: +cell.substr(8, 2), source: 'table'
      };
    }
    var angle = (285 + 15 * index) % 360;
    var approx = jdFromCivil(year, 1, 5, 0.5) + index * 15.2184;
    var jd = findTermJD(angle, approx) + 9 / 24;
    var c = civilFromJD(jd);
    c.source = 'vsop';
    return c;
  }

  /** 절기 입기 시각의 UTC 율리우스일 */
  function termJD(year, index) {
    var t = termKST(year, index);
    return jdFromCivil(t.y, t.m, t.d, (t.h * 3600 + t.mi * 60 + t.s) / 86400) - 9 / 24;
  }

  /* ------------------------------------------------------------------ *
   * 5. 간지 · 십성
   * ------------------------------------------------------------------ */

  function stemOf(i) { return STEMS[((i % 10) + 10) % 10]; }
  function branchOf(i) { return BRANCHES[((i % 12) + 12) % 12]; }
  function ganZhiName(stemIdx, branchIdx) {
    return STEMS[((stemIdx % 10) + 10) % 10].ko + BRANCHES[((branchIdx % 12) + 12) % 12].ko;
  }
  function ganZhiHanja(stemIdx, branchIdx) {
    return STEMS[((stemIdx % 10) + 10) % 10].han + BRANCHES[((branchIdx % 12) + 12) % 12].han;
  }

  /** 오행 상생: a가 b를 생한다 */
  function produces(a, b) { return (a + 1) % 5 === b; }
  /** 오행 상극: a가 b를 극한다 */
  function controls(a, b) { return (a + 2) % 5 === b; }

  /** 일간 대비 대상 천간의 십성 */
  function tenGodOf(dayStemIdx, targetStemIdx) {
    var me = STEMS[((dayStemIdx % 10) + 10) % 10];
    var you = STEMS[((targetStemIdx % 10) + 10) % 10];
    var samePolarity = me.yang === you.yang;
    if (me.elem === you.elem) return samePolarity ? 'bigyeon' : 'geobjae';
    if (produces(me.elem, you.elem)) return samePolarity ? 'siksin' : 'sanggwan';
    if (controls(me.elem, you.elem)) return samePolarity ? 'pyeonjae' : 'jeongjae';
    if (controls(you.elem, me.elem)) return samePolarity ? 'pyeongwan' : 'jeonggwan';
    return samePolarity ? 'pyeonin' : 'jeongin';
  }

  function tenGodKo(key) { return TEN_GODS[key].ko; }

  /* ------------------------------------------------------------------ *
   * 5-b. 12운성 · 신살 · 귀인 · 원국 합충
   * ------------------------------------------------------------------ */

  // 12운성: 장생 → 양 (일간 기준, 양간 순행 · 음간 역행)
  var STAGE_NAMES = ['장생', '목욕', '관대', '임관', '제왕', '쇠', '병', '사', '묘', '절', '태', '양'];
  var STAGE_HANJA = ['長生', '沐浴', '冠帶', '臨官', '帝旺', '衰', '病', '死', '墓', '絶', '胎', '養'];
  var STAGE_KEYS = ['jangsaeng', 'mogyok', 'gwandae', 'imgwan', 'jewang', 'soe', 'byeong', 'sa', 'myo', 'jeol', 'tae', 'yang'];
  // 일간별 장생지: 갑해 · 을오 · 병인 · 정유 · 무인 · 기유 · 경사 · 신자 · 임신 · 계묘
  var STAGE_START = [11, 6, 2, 9, 2, 9, 5, 0, 8, 3];

  /** 특정 지지가 일간 기준으로 몇 번째 12운성인지 */
  function twelveStage(dayStemIdx, branchIdx) {
    var s = ((dayStemIdx % 10) + 10) % 10;
    var b = ((branchIdx % 12) + 12) % 12;
    var start = STAGE_START[s];
    var i = STEMS[s].yang ? ((b - start) % 12 + 12) % 12 : ((start - b) % 12 + 12) % 12;
    return {
      key: STAGE_KEYS[i], ko: STAGE_NAMES[i], hanja: STAGE_HANJA[i], idx: i,
      strong: i <= 4 || i === 11        // 장생~제왕, 양 = 힘이 실리는 구간
    };
  }

  // 천을귀인 (일간 기준): 갑무축미 · 을기자신 · 병정해유 · 경신인오 · 임계묘사
  var CHEONEUL = {
    0: [1, 7], 1: [0, 8], 2: [11, 9], 3: [11, 9], 4: [1, 7],
    5: [0, 8], 6: [2, 6], 7: [2, 6], 8: [3, 5], 9: [3, 5]
  };

  // 삼합 무리 (신살의 기준): 도화·역마·화개는 삼합의 위치로 정해진다
  var SAMHAP_GROUPS = [
    { branches: [8, 0, 4], elem: '수', label: '신자진', dohwa: 9, yeokma: 2, hwagae: 4 },
    { branches: [11, 3, 7], elem: '목', label: '해묘미', dohwa: 0, yeokma: 5, hwagae: 7 },
    { branches: [2, 6, 10], elem: '화', label: '인오술', dohwa: 3, yeokma: 8, hwagae: 10 },
    { branches: [5, 9, 1], elem: '금', label: '사유축', dohwa: 6, yeokma: 11, hwagae: 1 }
  ];

  // 양인살 (일간의 제왕지): 갑묘 · 을인 · 병오 · 정사 · 무오 · 기사 · 경유 · 신신 · 임자 · 계해
  var YANGIN = { 0: 3, 1: 2, 2: 6, 3: 5, 4: 6, 5: 5, 6: 9, 7: 8, 8: 0, 9: 11 };
  // 백호대살: 갑진 · 을미 · 병술 · 정축 · 무진 · 기미 · 경술 · 신축 · 임진 · 계미
  var BAEGHO = { 0: 4, 1: 7, 2: 10, 3: 1, 4: 4, 5: 7, 6: 10, 7: 1, 8: 4, 9: 7 };
  // 괴강살: 경진 · 경술 · 임진 · 임술 (학파에 따라 무술 포함)
  var GOEGANG = [[6, 4], [6, 10], [8, 4], [8, 10], [4, 10]];

  var SHINSAL_KIND = { cheoneul: '귀인', dohwa: '살', yeokma: '살', hwagae: '살', yangin: '살', baekho: '살', goegang: '살' };
  var SHINSAL_HANJA = {
    cheoneul: '天乙貴人', dohwa: '桃花殺', yeokma: '驛馬殺', hwagae: '華蓋殺',
    yangin: '羊刃殺', baekho: '白虎大殺', goegang: '魁罡殺'
  };
  var SHINSAL_KO = {
    cheoneul: '천을귀인', dohwa: '도화살', yeokma: '역마살', hwagae: '화개살',
    yangin: '양인살', baekho: '백호대살', goegang: '괴강살'
  };

  function groupOf(branchIdx) {
    for (var i = 0; i < SAMHAP_GROUPS.length; i++) {
      if (SAMHAP_GROUPS[i].branches.indexOf(branchIdx) >= 0) return SAMHAP_GROUPS[i];
    }
    return null;
  }

  /** 원국 4기둥에서 신살·귀인을 판별한다 */
  function analyzeShinsal(pillars, dayStemIdx) {
    var list = [pillars.year, pillars.month, pillars.day, pillars.hour].filter(Boolean);
    var out = [], byKey = {};

    function add(key, basis, label) {
      var item = byKey[key];
      if (!item) {
        item = byKey[key] = {
          key: key, ko: SHINSAL_KO[key], hanja: SHINSAL_HANJA[key],
          kind: SHINSAL_KIND[key], basis: basis, where: []
        };
        out.push(item);
      }
      if (item.where.indexOf(label) < 0) item.where.push(label);
    }

    var s = ((dayStemIdx % 10) + 10) % 10;
    var cheoneulTargets = CHEONEUL[s] || [];
    var yanginTarget = YANGIN[s];

    list.forEach(function (p) {
      // 천을귀인 · 양인살: 일간 기준, 어느 기둥의 지지든 해당하면 성립
      if (cheoneulTargets.indexOf(p.branchIdx) >= 0) add('cheoneul', '일간 기준', p.label);
      if (yanginTarget === p.branchIdx) add('yangin', '일간 기준', p.label);
      // 백호대살 · 괴강살: 기둥 자체의 간지가 해당 조합일 때
      if (BAEGHO[p.stemIdx] === p.branchIdx) add('baekho', '간지 조합', p.label);
      for (var g = 0; g < GOEGANG.length; g++) {
        if (GOEGANG[g][0] === p.stemIdx && GOEGANG[g][1] === p.branchIdx) { add('goegang', '간지 조합', p.label); break; }
      }
    });

    // 도화 · 역마 · 화개: 년지와 일지의 삼합을 기준으로 삼는다
    var bases = [];
    if (pillars.year) bases.push({ label: '년지', branch: pillars.year.branchIdx });
    if (pillars.day) bases.push({ label: '일지', branch: pillars.day.branchIdx });
    var basisNames = { dohwa: [], yeokma: [], hwagae: [] };
    bases.forEach(function (base) {
      var g = groupOf(base.branch);
      if (!g) return;
      [['dohwa', g.dohwa], ['yeokma', g.yeokma], ['hwagae', g.hwagae]].forEach(function (pair) {
        var key = pair[0], target = pair[1];
        list.forEach(function (p) {
          if (p.branchIdx !== target) return;
          if (basisNames[key].indexOf(base.label) < 0) basisNames[key].push(base.label);
          add(key, (basisNames[key].join('·') || base.label) + ' 기준', p.label);
        });
      });
    });

    return out;
  }

  // 천간합 · 천간충 (6) — 지지 육합 · 충 · 삼합 · 반합
  var STEM_HAP = [
    { a: 0, b: 5, name: '갑기합', elem: '토' },
    { a: 1, b: 6, name: '을경합', elem: '금' },
    { a: 2, b: 7, name: '병신합', elem: '수' },
    { a: 3, b: 8, name: '정임합', elem: '목' },
    { a: 4, b: 9, name: '무계합', elem: '화' }
  ];
  var STEM_CHUNG = [
    { a: 0, b: 6, name: '갑경충' }, { a: 1, b: 7, name: '을신충' },
    { a: 2, b: 8, name: '병임충' }, { a: 3, b: 9, name: '정계충' }
  ];
  var BRANCH_HAP = [
    { a: 0, b: 1, name: '자축합', elem: '토' }, { a: 2, b: 11, name: '인해합', elem: '목' },
    { a: 3, b: 10, name: '묘술합', elem: '화' }, { a: 4, b: 9, name: '진유합', elem: '금' },
    { a: 5, b: 8, name: '사신합', elem: '수' }, { a: 6, b: 7, name: '오미합', elem: '토' }
  ];
  var BRANCH_CHUNG = [
    { a: 0, b: 6, name: '자오충' }, { a: 1, b: 7, name: '축미충' },
    { a: 2, b: 8, name: '인신충' }, { a: 3, b: 9, name: '묘유충' },
    { a: 4, b: 10, name: '진술충' }, { a: 5, b: 11, name: '사해충' }
  ];
  // 형(刑): 인사신 삼형 · 축술미 삼형 · 자묘 상형 · 진진/오오/유유/해해 자형
  var BRANCH_HYEONG = [
    { a: 2, b: 5, name: '인사형' }, { a: 5, b: 8, name: '사신형' }, { a: 2, b: 8, name: '인신형' },
    { a: 1, b: 10, name: '축술형' }, { a: 10, b: 7, name: '술미형' }, { a: 1, b: 7, name: '축미형' },
    { a: 0, b: 3, name: '자묘형' }
  ];
  var BRANCH_HYEONG_SELF = [4, 6, 9, 11];   // 진·오·유·해
  // 파(破)
  var BRANCH_PA = [
    { a: 0, b: 9, name: '자유파' }, { a: 6, b: 3, name: '오묘파' },
    { a: 2, b: 11, name: '인해파' }, { a: 5, b: 8, name: '사신파' },
    { a: 4, b: 1, name: '진축파' }, { a: 10, b: 7, name: '술미파' }
  ];
  // 해(害)
  var BRANCH_HAE = [
    { a: 0, b: 7, name: '자미해' }, { a: 1, b: 6, name: '축오해' },
    { a: 2, b: 5, name: '인사해' }, { a: 3, b: 4, name: '묘진해' },
    { a: 9, b: 10, name: '유술해' }, { a: 8, b: 11, name: '신해해' }
  ];
  var SAMHAP_SETS = [
    { set: [8, 0, 4], name: '신자진', elem: '수국' },
    { set: [11, 3, 7], name: '해묘미', elem: '목국' },
    { set: [2, 6, 10], name: '인오술', elem: '화국' },
    { set: [5, 9, 1], name: '사유축', elem: '금국' }
  ];
  var WANGJI = [0, 6, 3, 9];   // 자·오·묘·유 (삼합의 왕지)

  function pairMatch(defs, x, y) {
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      if ((d.a === x && d.b === y) || (d.a === y && d.b === x)) return d;
    }
    return null;
  }

  function emptyRelations() {
    return {
      stemHap: [], stemChung: [], branchHap: [], branchChung: [],
      branchSamhap: [], branchBanhap: [],
      branchHyeong: [], branchPa: [], branchHae: []
    };
  }

  /** 자형(같은 지지 두 개, 진·오·유·해) */
  function isSelfHyeong(branchIdx) {
    return BRANCH_HYEONG_SELF.indexOf(branchIdx) >= 0;
  }

  /** 두 기둥 사이의 합·충만 계산 (세운·대운과 원국의 관계에 쓴다) */
  function crossRelations(a, b) {
    var out = emptyRelations();
    var h = pairMatch(STEM_HAP, a.stemIdx, b.stemIdx);
    if (h) out.stemHap.push({ name: h.name, elem: h.elem, pairs: [[a.label, b.label]] });
    var sc = pairMatch(STEM_CHUNG, a.stemIdx, b.stemIdx);
    if (sc) out.stemChung.push({ name: sc.name, pairs: [[a.label, b.label]] });
    var bh = pairMatch(BRANCH_HAP, a.branchIdx, b.branchIdx);
    if (bh) out.branchHap.push({ name: bh.name, elem: bh.elem, pairs: [[a.label, b.label]] });
    var bc = pairMatch(BRANCH_CHUNG, a.branchIdx, b.branchIdx);
    if (bc) out.branchChung.push({ name: bc.name, pairs: [[a.label, b.label]] });
    if (a.branchIdx === b.branchIdx && isSelfHyeong(a.branchIdx)) {
      out.branchHyeong.push({
        name: BRANCHES[a.branchIdx].ko + BRANCHES[a.branchIdx].ko + '형',
        pairs: [[a.label, b.label]]
      });
    } else {
      var hy = pairMatch(BRANCH_HYEONG, a.branchIdx, b.branchIdx);
      if (hy) out.branchHyeong.push({ name: hy.name, pairs: [[a.label, b.label]] });
    }
    var pa = pairMatch(BRANCH_PA, a.branchIdx, b.branchIdx);
    if (pa) out.branchPa.push({ name: pa.name, pairs: [[a.label, b.label]] });
    var hae = pairMatch(BRANCH_HAE, a.branchIdx, b.branchIdx);
    if (hae) out.branchHae.push({ name: hae.name, pairs: [[a.label, b.label]] });
    return out;
  }

  /** 결과 목록에 같은 이름의 항목을 모아 담는다 */
  function pushRelation(list, name, extra, pair) {
    var found = null;
    for (var i = 0; i < list.length; i++) if (list[i].name === name) found = list[i];
    if (!found) { found = { name: name, pairs: [] }; if (extra) for (var k in extra) found[k] = extra[k]; list.push(found); }
    found.pairs.push(pair);
  }

  /** 원국(또는 임의 기둥 목록) 안의 합·충·삼합을 모두 찾는다 */
  function pairRelations(list) {
    var out = emptyRelations();
    var items = (list || []).filter(Boolean);
    for (var i = 0; i < items.length; i++) {
      for (var j = i + 1; j < items.length; j++) {
        var a = items[i], b = items[j];
        var h = pairMatch(STEM_HAP, a.stemIdx, b.stemIdx);
        if (h) {
          var found = null;
          for (var k = 0; k < out.stemHap.length; k++) if (out.stemHap[k].name === h.name) found = out.stemHap[k];
          if (!found) { found = { name: h.name, elem: h.elem, pairs: [] }; out.stemHap.push(found); }
          found.pairs.push([a.label, b.label]);
        }
        var sc = pairMatch(STEM_CHUNG, a.stemIdx, b.stemIdx);
        if (sc) {
          var f2 = null;
          for (var k2 = 0; k2 < out.stemChung.length; k2++) if (out.stemChung[k2].name === sc.name) f2 = out.stemChung[k2];
          if (!f2) { f2 = { name: sc.name, pairs: [] }; out.stemChung.push(f2); }
          f2.pairs.push([a.label, b.label]);
        }
        var bh = pairMatch(BRANCH_HAP, a.branchIdx, b.branchIdx);
        if (bh) {
          var f3 = null;
          for (var k3 = 0; k3 < out.branchHap.length; k3++) if (out.branchHap[k3].name === bh.name) f3 = out.branchHap[k3];
          if (!f3) { f3 = { name: bh.name, elem: bh.elem, pairs: [] }; out.branchHap.push(f3); }
          f3.pairs.push([a.label, b.label]);
        }
        var bc = pairMatch(BRANCH_CHUNG, a.branchIdx, b.branchIdx);
        if (bc) {
          var f4 = null;
          for (var k4 = 0; k4 < out.branchChung.length; k4++) if (out.branchChung[k4].name === bc.name) f4 = out.branchChung[k4];
          if (!f4) { f4 = { name: bc.name, pairs: [] }; out.branchChung.push(f4); }
          f4.pairs.push([a.label, b.label]);
        }
        // 형(자형 포함) · 파 · 해
        if (a.branchIdx === b.branchIdx && isSelfHyeong(a.branchIdx)) {
          pushRelation(out.branchHyeong, BRANCHES[a.branchIdx].ko + BRANCHES[a.branchIdx].ko + '형', null, [a.label, b.label]);
        } else {
          var hy = pairMatch(BRANCH_HYEONG, a.branchIdx, b.branchIdx);
          if (hy) pushRelation(out.branchHyeong, hy.name, null, [a.label, b.label]);
        }
        var pa = pairMatch(BRANCH_PA, a.branchIdx, b.branchIdx);
        if (pa) pushRelation(out.branchPa, pa.name, null, [a.label, b.label]);
        var hae = pairMatch(BRANCH_HAE, a.branchIdx, b.branchIdx);
        if (hae) pushRelation(out.branchHae, hae.name, null, [a.label, b.label]);
      }
    }

    // 삼합(세 글자 완성)과 반합(두 글자, 왕지 포함)
    var have = {};
    items.forEach(function (p) { have[p.branchIdx] = p.label; });
    SAMHAP_SETS.forEach(function (set) {
      var present = set.set.filter(function (b) { return have[b] !== undefined; });
      if (present.length === 3) {
        out.branchSamhap.push({
          name: set.name, elem: set.elem,
          positions: set.set.map(function (b) { return have[b]; })
        });
      } else if (present.length === 2) {
        var hasWang = present.some(function (b) { return WANGJI.indexOf(b) >= 0; });
        if (hasWang) {
          out.branchBanhap.push({
            name: set.name, elem: set.elem,
            positions: present.map(function (b) { return have[b]; })
          });
        }
      }
    });

    return out;
  }

  /** 합충 결과를 사람이 읽는 한 줄 목록으로 */
  function relationLines(rel) {
    var lines = [];
    (rel.stemHap || []).forEach(function (x) { lines.push('천간합 ' + x.name + '(' + x.elem + ') ' + x.pairs.map(function (p) { return p.join('·'); }).join(', ')); });
    (rel.stemChung || []).forEach(function (x) { lines.push('천간충 ' + x.name + ' ' + x.pairs.map(function (p) { return p.join('·'); }).join(', ')); });
    (rel.branchHap || []).forEach(function (x) { lines.push('육합 ' + x.name + '(' + x.elem + ') ' + x.pairs.map(function (p) { return p.join('·'); }).join(', ')); });
    (rel.branchSamhap || []).forEach(function (x) { lines.push('삼합 ' + x.name + ' ' + x.elem + ' ' + x.positions.join('·')); });
    (rel.branchBanhap || []).forEach(function (x) { lines.push('반합 ' + x.name + ' ' + x.elem + ' ' + x.positions.join('·')); });
    (rel.branchChung || []).forEach(function (x) { lines.push('지지충 ' + x.name + ' ' + x.pairs.map(function (p) { return p.join('·'); }).join(', ')); });
    (rel.branchHyeong || []).forEach(function (x) { lines.push('지지형 ' + x.name + ' ' + x.pairs.map(function (p) { return p.join('·'); }).join(', ')); });
    (rel.branchPa || []).forEach(function (x) { lines.push('지지파 ' + x.name + ' ' + x.pairs.map(function (p) { return p.join('·'); }).join(', ')); });
    (rel.branchHae || []).forEach(function (x) { lines.push('지지해 ' + x.name + ' ' + x.pairs.map(function (p) { return p.join('·'); }).join(', ')); });
    return lines;
  }

  /* ------------------------------------------------------------------ *
   * 6. 사주 계산
   * ------------------------------------------------------------------ */

  // 자시 처리 3관법 — 밤 11시~자정 사이 子時를 어느 날로 보느냐
  var JA_MODES = [
    { key: 'jasi', label: '정자시설', short: '정자시', note: '밤 11시부터 일주·시주가 모두 다음 날로 바뀝니다(기본).' },
    { key: 'midnight', label: '자정 기준', short: '자정', note: '자정에 일주가 바뀌고, 밤 11시대 시주는 그날 일간으로 세옵니다.' },
    { key: 'splitJasi', label: '야자시설', short: '야자시', note: '밤 11시대는 일주를 그날로 두고 시주만 다음 날 일간으로 세옵니다.' }
  ];
  var JA_MODE_ALIAS = { josi: 'jasi', yaja: 'midnight', jasi: 'jasi', midnight: 'midnight', splitJasi: 'splitJasi' };

  /** 옛 저장값('josi'·'yaja')까지 받아 표준 이름으로 돌려준다 */
  function normalizeJaMode(v) { return JA_MODE_ALIAS[v] || 'jasi'; }

  function jaModeInfo(v) {
    var key = normalizeJaMode(v);
    for (var i = 0; i < JA_MODES.length; i++) if (JA_MODES[i].key === key) return JA_MODES[i];
    return JA_MODES[0];
  }

  /**
   * @param {Object} input {year, month, day, hour, minute, timeUnknown, gender:'여'|'남'}
   * @param {Object} opts  {jaMode:'jasi'|'midnight'|'splitJasi', longitudeMin:number, applyDst:boolean, useTable:boolean}
   *   jaMode 옛 이름도 받는다 — 'josi' = 'jasi', 'yaja' = 'midnight'
   */
  function compute(input, opts) {
    opts = opts || {};
    var jaMode = normalizeJaMode(opts.jaMode);
    var applyDst = opts.applyDst !== false;
    var longitudeMin = typeof opts.longitudeMin === 'number' ? opts.longitudeMin : 0;

    var calendar = (input.calendar === 'lunar' || input.lunar === true) ? 'lunar' : 'solar';
    var inputLunarLeap = !!input.lunarLeap;
    var rawY = +input.year, rawM = +input.month, rawD = +input.day;
    var y = rawY, m = rawM, d = rawD;
    var lunarOrigin = null, solarOrigin = null, converted = false;

    if (!y || !m || !d) throw new Error('생년월일을 확인해 주세요.');
    if (m < 1 || m > 12 || d < 1 || d > 31) throw new Error('날짜가 올바르지 않습니다.');

    if (calendar === 'lunar') {
      if (!LUNAR) throw new Error('음력 변환 모듈을 불러오지 못했습니다.');
      var conv = LUNAR.lunarToSolar(y, m, d, inputLunarLeap);
      if (!conv.ok) throw new Error(conv.error);
      lunarOrigin = { y: y, m: m, d: d, isLeap: inputLunarLeap };
      solarOrigin = { y: conv.y, m: conv.m, d: conv.d };
      y = conv.y; m = conv.m; d = conv.d;
      converted = true;
    }

    if (y < 1900 || y > 2100) throw new Error('1900~2100년 사이 생년월일만 계산할 수 있습니다.');
    if (d > 31) throw new Error('날짜가 올바르지 않습니다.');
    var hour = input.timeUnknown ? 12 : (+input.hour || 0);
    var minute = input.timeUnknown ? 0 : (+input.minute || 0);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) throw new Error('시각이 올바르지 않습니다.');

    // 1) 기록된 시계 시각 → 절대 시각(UTC)
    var offsetThen = koreaOffsetHours(y, m, d, hour, minute);
    var dstWas = isDstAt(y, m, d, hour, minute);
    var jdInstant = jdFromCivil(y, m, d, (hour * 60 + minute) / 1440) - offsetThen / 24;

    // 2) 사주 기준 '지방 태양시' 시계 (일주·시주 경계 판정용)
    var solarShift = longitudeMin - (applyDst && dstWas ? 60 : 0);
    var totalMin = hour * 60 + minute + solarShift;
    var sy = y, sm = m, sd = d;
    while (totalMin < 0) { totalMin += 1440; var prev = addDays(sy, sm, sd, -1); sy = prev.y; sm = prev.m; sd = prev.d; }
    while (totalMin >= 1440) { totalMin -= 1440; var next = addDays(sy, sm, sd, 1); sy = next.y; sm = next.m; sd = next.d; }
    var solarHour = Math.floor(totalMin / 60);
    var solarMinute = totalMin % 60;

    // 3) 일주 — 기본(jasi)은 밤 11시부터 다음 날 일진, midnight·splitJasi는 자정에 바뀐다
    var dayY = sy, dayM = sm, dayD = sd;
    if (jaMode === 'jasi' && solarHour >= 23) {
      var nx = addDays(dayY, dayM, dayD, 1);
      dayY = nx.y; dayM = nx.m; dayD = nx.d;
    }
    var dn = dayNumber(dayY, dayM, dayD);
    var dayGZ = ((dn + 49) % 60 + 60) % 60;              // 0 = 갑자
    var dayStemIdx = dayGZ % 10, dayBranchIdx = dayGZ % 12;

    // 3-b) 시주 천간의 기준 일간 — splitJasi(야자시설)만 밤 11시대에 다음 날 일간을 쓴다
    var hourStemBaseIdx = dayStemIdx;
    if (jaMode === 'splitJasi' && solarHour >= 23) hourStemBaseIdx = (dayGZ + 1) % 10;

    // 4) 년주 (입춘 기준)
    var ipchunJD = termJD(y, 2);
    var sajuYear = jdInstant < ipchunJD ? y - 1 : y;
    var yearStemIdx = ((sajuYear - 4) % 10 + 10) % 10;
    var yearBranchIdx = ((sajuYear - 4) % 12 + 12) % 12;

    // 5) 월주 (12절 기준)
    var monthIdx = -1, prevTerm = null, nextTerm = null;
    for (var mi = 0; mi < 12; mi++) {
      // 사주년도 기준 절기 순서: 입춘(2) … 대설(22), 소한(다음 해 0)
      var termIndex = (2 + mi * 2) % 24;
      var termYear = sajuYear + (termIndex < 2 ? 1 : 0);
      var tj = termJD(termYear, termIndex);
      if (jdInstant >= tj) {
        monthIdx = mi;
        prevTerm = { index: termIndex, year: termYear, jd: tj };
      } else if (!nextTerm) {
        nextTerm = { index: termIndex, year: termYear, jd: tj };
      }
    }
    if (monthIdx < 0) { // 이론상 도달하지 않음(입춘 이전은 sajuYear가 이미 조정됨)
      monthIdx = 11;
      prevTerm = { index: 0, year: sajuYear + 1, jd: termJD(sajuYear + 1, 0) };
    }
    var monthBranchIdx = (2 + monthIdx) % 12;            // 인월부터
    var monthStemIdx = ((yearStemIdx * 2 + 2 + monthIdx) % 10 + 10) % 10;

    // 6) 시주
    var hourBranchIdx = Math.floor(((solarHour * 60 + solarMinute + 60) % 1440) / 120);
    var hourStemIdx = ((hourStemBaseIdx % 5) * 2 + hourBranchIdx) % 10;

    var pillars = {
      year: makePillar('년', yearStemIdx, yearBranchIdx, dayStemIdx),
      month: makePillar('월', monthStemIdx, monthBranchIdx, dayStemIdx),
      day: makePillar('일', dayStemIdx, dayBranchIdx, dayStemIdx),
      hour: input.timeUnknown ? null : makePillar('시', hourStemIdx, hourBranchIdx, dayStemIdx)
    };

    // 7) 오행 분포
    var elements = countElements(pillars);

    // 8) 신강·신약 · 용신
    var strength = analyzeStrength(pillars, elements, monthBranchIdx);
    var yongsin = pickYongsin(strength, elements);

    // 9) 대운
    var daeun = computeDaeun({
      instantJD: jdInstant, sajuYear: sajuYear, yearStemIdx: yearStemIdx,
      monthStemIdx: monthStemIdx, monthBranchIdx: monthBranchIdx,
      gender: input.gender === '남' ? '남' : '여', dayStemIdx: dayStemIdx, birthY: y
    });

    var currentTermInfo = describeTerms(jdInstant);
    var pillarList = [pillars.year, pillars.month, pillars.day, pillars.hour].filter(Boolean);
    var stages = {};
    ['year', 'month', 'day', 'hour'].forEach(function (k) {
      stages[k] = pillars[k] ? twelveStage(dayStemIdx, pillars[k].branchIdx) : null;
    });

    return {
      input: {
        year: y, month: m, day: d, hour: hour, minute: minute,
        timeUnknown: !!input.timeUnknown, gender: input.gender === '남' ? '남' : '여',
        calendar: calendar, lunarLeap: inputLunarLeap,
        inputYear: rawY, inputMonth: rawM, inputDay: rawD,
        lunar: lunarOrigin, solar: solarOrigin, converted: converted,
        solarToLunar: (function () {
          if (!LUNAR) return null;
          try {
            var back = LUNAR.solarToLunar(y, m, d);
            return back.ok ? { y: back.y, m: back.m, d: back.d, isLeap: back.isLeap } : null;
          } catch (e2) { return null; }
        })()
      },
      solar: { y: sy, m: sm, d: sd, h: solarHour, mi: solarMinute },
      jaMode: jaMode,
      dayPillarSource: { y: dayY, m: dayM, d: dayD },
      pillars: pillars,
      ganzhi: {
        year: ganZhiName(yearStemIdx, yearBranchIdx),
        month: ganZhiName(monthStemIdx, monthBranchIdx),
        day: ganZhiName(dayStemIdx, dayBranchIdx),
        hour: input.timeUnknown ? null : ganZhiName(hourStemIdx, hourBranchIdx)
      },
      sajuYear: sajuYear,
      monthIdx: monthIdx,
      dayMaster: {
        stemIdx: dayStemIdx, ko: STEMS[dayStemIdx].ko, han: STEMS[dayStemIdx].han,
        elem: STEMS[dayStemIdx].elem, elemKo: ELEM_KO[STEMS[dayStemIdx].elem],
        yin: !STEMS[dayStemIdx].yang, read: STEMS[dayStemIdx].read
      },
      elements: elements,
      strength: strength,
      yongsin: yongsin,
      stages: stages,
      shinsal: analyzeShinsal(pillars, dayStemIdx),
      relations: pairRelations(pillarList),
      daeun: daeun,
      terms: currentTermInfo,
      flags: {
        dstApplied: applyDst && dstWas,
        dstPeriod: dstWas,
        offsetHours: offsetThen,
        longitudeMin: longitudeMin,
        nearTermBoundary: currentTermInfo.nearBoundary,
        nearIpchun: Math.abs(jdInstant - ipchunJD) * 1440 < 90
      }
    };
  }

  function makePillar(label, stemIdx, branchIdx, dayStemIdx) {
    var s = STEMS[stemIdx], b = BRANCHES[branchIdx];
    var hidden = (b.hidden || []).map(function (h, i) {
      return { stemIdx: h, ko: STEMS[h].ko, tenGod: tenGodOf(dayStemIdx, h), weight: (HIDDEN_WEIGHT[branchIdx] || [1])[i] || 0 };
    });
    return {
      label: label,
      stemIdx: stemIdx, branchIdx: branchIdx,
      stemKo: s.ko, branchKo: b.ko,
      hanja: s.han + b.han,
      ko: s.ko + b.ko,
      stemElem: s.elem, branchElem: b.elem,
      stemElemKo: ELEM_KO[s.elem], branchElemKo: ELEM_KO[b.elem],
      stemElemClass: ELEM_CLASS[s.elem], branchElemClass: ELEM_CLASS[b.elem],
      stemYang: s.yang, branchYang: branchIdx % 2 === 0,
      animal: b.animal,
      stemTenGod: label === '일' ? '일간' : tenGodOf(dayStemIdx, stemIdx),
      branchTenGod: tenGodOf(dayStemIdx, b.hidden[0]),
      hidden: hidden
    };
  }

  /** 오행 개수·비율 (표면 8글자 + 지장간 가중치) */
  function countElements(pillars) {
    var visible = [0, 0, 0, 0, 0];
    var weighted = [0, 0, 0, 0, 0];
    var list = [pillars.year, pillars.month, pillars.day, pillars.hour].filter(Boolean);
    list.forEach(function (p) {
      visible[p.stemElem] += 1;
      visible[p.branchElem] += 1;
      weighted[p.stemElem] += 1;
      var hs = BRANCHES[p.branchIdx].hidden;
      var ws = HIDDEN_WEIGHT[p.branchIdx] || [1];
      for (var i = 0; i < hs.length; i++) weighted[STEMS[hs[i]].elem] += ws[i] || 0;
    });
    var totalVisible = visible.reduce(function (a, b) { return a + b; }, 0) || 1;
    var totalWeighted = weighted.reduce(function (a, b) { return a + b; }, 0) || 1;
    var percent = visible.map(function (n) { return Math.round(n / totalVisible * 1000) / 10; });
    var weightedPercent = weighted.map(function (n) { return Math.round(n / totalWeighted * 1000) / 10; });
    var missing = [];
    for (var i = 0; i < 5; i++) if (visible[i] === 0) missing.push(ELEM_KO[i]);
    var maxIdx = 0, minIdx = 0;
    for (var j = 1; j < 5; j++) {
      if (weighted[j] > weighted[maxIdx]) maxIdx = j;
      if (weighted[j] < weighted[minIdx]) minIdx = j;
    }
    return {
      visible: visible, weighted: weighted.map(function (n) { return Math.round(n * 100) / 100; }),
      percent: percent, weightedPercent: weightedPercent,
      total: totalVisible,
      missing: missing,
      dominant: ELEM_KO[maxIdx], dominantIdx: maxIdx,
      weakest: ELEM_KO[minIdx], weakestIdx: minIdx,
      byElem: ELEM_KO.map(function (ko, i) {
        return { ko: ko, han: ELEM_HAN[i], cls: ELEM_CLASS[i], count: visible[i], percent: percent[i], weighted: weightedPercent[i] };
      })
    };
  }

  /** 신강·신약 추정: 일간과 같은 오행(비겁) + 나를 생하는 오행(인성)의 비중 */
  function analyzeStrength(pillars, elements, monthBranchIdx) {
    var me = pillars.day.stemElem;
    var genMe = (me + 4) % 5;
    var support = elements.weighted[me] + elements.weighted[genMe];
    var total = elements.weighted.reduce(function (a, b) { return a + b; }, 0) || 1;
    // 월령 가산: 월지 본기가 일간을 돕는가
    var monthMain = BRANCHES[monthBranchIdx].hidden[0];
    var monthElem = STEMS[monthMain].elem;
    var monthBonus = (monthElem === me || monthElem === genMe) ? 0.06
      : (monthElem === (me + 1) % 5 || monthElem === (me + 3) % 5 ? -0.05 : 0);
    var ratio = support / total + monthBonus;
    var label, key;
    if (ratio >= 0.60) { label = '태강'; key = 'veryStrong'; }
    else if (ratio >= 0.52) { label = '신강'; key = 'strong'; }
    else if (ratio >= 0.46) { label = '중화'; key = 'balanced'; }
    else if (ratio >= 0.38) { label = '신약'; key = 'weak'; }
    else { label = '태약'; key = 'veryWeak'; }
    return {
      support: Math.round(support * 100) / 100,
      drain: Math.round((total - support) * 100) / 100,
      ratio: Math.round(ratio * 1000) / 1000,
      percent: Math.round(ratio * 1000) / 10,
      label: label, key: key,
      monthElement: ELEM_KO[monthElem],
      meElem: ELEM_KO[me], genMeElem: ELEM_KO[genMe]
    };
  }

  /** 용신·희신 힌트 */
  function pickYongsin(strength, elements) {
    var me = ELEM_KO.indexOf(strength.meElem);
    var out = (me + 1) % 5;        // 식상
    var wealth = (me + 2) % 5;     // 재성
    var officer = (me + 3) % 5;    // 관성
    var resource = (me + 4) % 5;   // 인성
    var yong, role;
    if (strength.key === 'veryStrong' || strength.key === 'strong') {
      var cands = [[wealth, '재성'], [officer, '관성'], [out, '식상']];
      cands.sort(function (a, b) { return elements.weighted[a[0]] - elements.weighted[b[0]]; });
      yong = cands[0][0]; role = cands[0][1];
    } else if (strength.key === 'veryWeak' || strength.key === 'weak') {
      if (elements.weighted[resource] <= elements.weighted[me]) { yong = resource; role = '인성'; }
      else { yong = me; role = '비겁'; }
    } else {
      var minI = 0;
      for (var i = 1; i < 5; i++) if (elements.weighted[i] < elements.weighted[minI]) minI = i;
      yong = minI; role = '부족한 기운';
    }
    var hee = (yong + 4) % 5;
    return {
      yongsinIdx: yong, yongsin: ELEM_KO[yong], yongsinHan: ELEM_HAN[yong], yongsinClass: ELEM_CLASS[yong],
      role: role,
      heesinIdx: hee, heesin: ELEM_KO[hee], heesinHan: ELEM_HAN[hee], heesinClass: ELEM_CLASS[hee],
      gisinIdx: (yong + 2) % 5, gisin: ELEM_KO[(yong + 2) % 5]
    };
  }

  /* ------------------------------------------------------------------ *
   * 7. 대운 · 월운
   * ------------------------------------------------------------------ */

  function computeDaeun(ctx) {
    var yangYear = STEMS[ctx.yearStemIdx].yang;
    var male = ctx.gender === '남';
    var forward = (yangYear && male) || (!yangYear && !male);

    // 다음(또는 이전) 절까지의 일수
    var bounds = [];
    for (var yy = ctx.sajuYear - 1; yy <= ctx.sajuYear + 1; yy++) {
      for (var mi = 0; mi < 12; mi++) {
        var tIdx = (2 + mi * 2) % 24;
        bounds.push(termJD(yy, tIdx));
      }
    }
    bounds.sort(function (a, b) { return a - b; });
    var targetJD = null;
    if (forward) {
      for (var i = 0; i < bounds.length; i++) {
        if (bounds[i] > ctx.instantJD + 1e-9) { targetJD = bounds[i]; break; }
      }
    } else {
      for (var j = bounds.length - 1; j >= 0; j--) {
        if (bounds[j] < ctx.instantJD - 1e-9) { targetJD = bounds[j]; break; }
      }
    }
    var days = targetJD ? Math.abs(targetJD - ctx.instantJD) : 0;
    var yearsExact = days / 3.0;                   // 3일 = 1년
    var startYears = Math.floor(yearsExact);
    var startMonths = Math.round((yearsExact - startYears) * 12);
    if (startMonths === 12) { startYears += 1; startMonths = 0; }

    var list = [];
    var baseIdx = 0; // 월주 60갑자 인덱스
    baseIdx = ganZhiIndex(ctx.monthStemIdx, ctx.monthBranchIdx);
    for (var i = 0; i < 8; i++) {
      var gz = ((baseIdx + (forward ? i + 1 : -(i + 1))) % 60 + 60) % 60;
      var stemIdx = gz % 10, branchIdx = gz % 12;
      list.push({
        index: i,
        ganZhi: ganZhiName(stemIdx, branchIdx),
        hanja: ganZhiHanja(stemIdx, branchIdx),
        stemIdx: stemIdx, branchIdx: branchIdx,
        startAge: startYears + i * 10,
        startYear: ctx.birthY + startYears + i * 10,
        stemTenGod: tenGodOf(ctx.dayStemIdx, stemIdx),
        branchTenGod: tenGodOf(ctx.dayStemIdx, BRANCHES[branchIdx].hidden[0])
      });
    }
    return {
      forward: forward, startYears: startYears, startMonths: startMonths,
      startAgeText: startYears + '세 ' + (startMonths ? startMonths + '개월' : ''),
      list: list
    };
  }

  function ganZhiIndex(stemIdx, branchIdx) {
    var s = ((stemIdx % 10) + 10) % 10, b = ((branchIdx % 12) + 12) % 12;
    for (var i = 0; i < 60; i++) if (i % 10 === s && i % 12 === b) return i;
    return 0;
  }

  /** 특정 연도의 세운 */
  function seunOf(year, dayStemIdx) {
    var s = ((year - 4) % 10 + 10) % 10, b = ((year - 4) % 12 + 12) % 12;
    return {
      year: year, ganZhi: ganZhiName(s, b), hanja: ganZhiHanja(s, b),
      stemIdx: s, branchIdx: b,
      stemTenGod: tenGodOf(dayStemIdx, s),
      branchTenGod: tenGodOf(dayStemIdx, BRANCHES[b].hidden[0]),
      animal: BRANCHES[b].animal
    };
  }

  /** 월운: 특정 연도 12개월 (절입 기준) */
  function monthLuckOf(year, dayStemIdx) {
    var ys = ((year - 4) % 10 + 10) % 10;
    var out = [];
    for (var i = 0; i < 12; i++) {
      var termIndex = (2 + i * 2) % 24;
      var termYear = year + (termIndex < 2 ? 1 : 0);
      var start = termKST(termYear, termIndex);
      var stemIdx = ((ys * 2 + 2 + i) % 10 + 10) % 10;
      var branchIdx = (2 + i) % 12;
      out.push({
        idx: i,
        termName: TERM_NAMES[termIndex],
        start: start,
        startText: pad2(start.m) + '/' + pad2(start.d),
        ganZhi: ganZhiName(stemIdx, branchIdx),
        stemIdx: stemIdx, branchIdx: branchIdx,
        stemElem: STEMS[stemIdx].elem, branchElem: BRANCHES[branchIdx].elem,
        stemElemKo: ELEM_KO[STEMS[stemIdx].elem], branchElemKo: ELEM_KO[BRANCHES[branchIdx].elem],
        stemTenGod: tenGodOf(dayStemIdx, stemIdx),
        branchTenGod: tenGodOf(dayStemIdx, BRANCHES[branchIdx].hidden[0])
      });
    }
    return out;
  }

  /* ------------------------------------------------------------------ *
   * 8. 절기 위치 설명
   * ------------------------------------------------------------------ */

  function describeTerms(jdInstant) {
    var k = civilFromJD(jdInstant + 9 / 24);
    var yy = k.y;
    var prev = null, next = null;
    for (var yOff = -1; yOff <= 1; yOff++) {
      for (var i = 0; i < 24; i++) {
        var jd = termJD(yy + yOff, i);
        var obj = { index: i, name: TERM_NAMES[i], hanja: TERM_HAN[i], jd: jd, kst: termKST(yy + yOff, i) };
        if (jd <= jdInstant && (!prev || jd > prev.jd)) prev = obj;
        if (jd > jdInstant && (!next || jd < next.jd)) next = obj;
      }
    }
    var minutesSince = (jdInstant - prev.jd) * 1440;
    var minutesUntil = (next.jd - jdInstant) * 1440;
    return {
      current: { name: prev.name, hanja: prev.hanja, kst: prev.kst, days: Math.floor(minutesSince / 1440) },
      next: { name: next.name, hanja: next.hanja, kst: next.kst, days: Math.ceil(minutesUntil / 1440) },
      nearBoundary: minutesSince < 120 || minutesUntil < 120
    };
  }

  /** 오늘의 일진 정보 */
  function today(now) {
    var d = now || new Date();
    var kst = new Date(d.getTime() + (9 * 60 + d.getTimezoneOffset()) * 60000);
    var y = kst.getFullYear(), m = kst.getMonth() + 1, day = kst.getDate();
    var jdInstant = jdFromCivil(y, m, day, 12 / 24) - 9 / 24;
    var ipchun = termJD(y, 2);
    var sajuYear = jdInstant < ipchun ? y - 1 : y;
    var ys = ((sajuYear - 4) % 10 + 10) % 10, yb = ((sajuYear - 4) % 12 + 12) % 12;
    var dn = dayNumber(y, m, day);
    var dayGZ = ((dn + 49) % 60 + 60) % 60;
    var monthIdx = -1;
    for (var mi = 0; mi < 12; mi++) {
      var ti = (2 + mi * 2) % 24;
      var ty = sajuYear + (ti < 2 ? 1 : 0);
      if (jdInstant >= termJD(ty, ti)) monthIdx = mi;
    }
    if (monthIdx < 0) monthIdx = 11;
    var ms = ((ys * 2 + 2 + monthIdx) % 10 + 10) % 10;
    var mb = (2 + monthIdx) % 12;
    var terms = describeTerms(jdInstant);
    return {
      date: { y: y, m: m, d: day },
      yearGanZhi: ganZhiName(ys, yb),
      monthGanZhi: ganZhiName(ms, mb),
      dayGanZhi: ganZhiName(dayGZ % 10, dayGZ % 12),
      dayStemIdx: dayGZ % 10, dayBranchIdx: dayGZ % 12,
      dayAnimal: BRANCHES[dayGZ % 12].animal,
      term: terms.current, nextTerm: terms.next
    };
  }


  /* ------------------------------------------------------------------ *
   * 7-b. 별자리 (양력 생일 → 12성좌 · 서양 4원소)
   * ------------------------------------------------------------------ */

  var ZODIAC = [
    { key: 'aries', ko: '양자리', en: 'Aries', icon: '♈', el: '불', ruler: '화성', from: [3, 21], to: [4, 19] },
    { key: 'taurus', ko: '황소자리', en: 'Taurus', icon: '♉', el: '땅', ruler: '금성', from: [4, 20], to: [5, 20] },
    { key: 'gemini', ko: '쌍둥이자리', en: 'Gemini', icon: '♊', el: '공기', ruler: '수성', from: [5, 21], to: [6, 21] },
    { key: 'cancer', ko: '게자리', en: 'Cancer', icon: '♋', el: '물', ruler: '달', from: [6, 22], to: [7, 22] },
    { key: 'leo', ko: '사자자리', en: 'Leo', icon: '♌', el: '불', ruler: '태양', from: [7, 23], to: [8, 22] },
    { key: 'virgo', ko: '처녀자리', en: 'Virgo', icon: '♍', el: '땅', ruler: '수성', from: [8, 23], to: [9, 22] },
    { key: 'libra', ko: '천칭자리', en: 'Libra', icon: '♎', el: '공기', ruler: '금성', from: [9, 23], to: [10, 22] },
    { key: 'scorpio', ko: '전갈자리', en: 'Scorpio', icon: '♏', el: '물', ruler: '명왕성', from: [10, 23], to: [11, 22] },
    { key: 'sagittarius', ko: '사수자리', en: 'Sagittarius', icon: '♐', el: '불', ruler: '목성', from: [11, 23], to: [12, 21] },
    { key: 'capricorn', ko: '염소자리', en: 'Capricorn', icon: '♑', el: '땅', ruler: '토성', from: [12, 22], to: [1, 19] },
    { key: 'aquarius', ko: '물병자리', en: 'Aquarius', icon: '♒', el: '공기', ruler: '천왕성', from: [1, 20], to: [2, 18] },
    { key: 'pisces', ko: '물고기자리', en: 'Pisces', icon: '♓', el: '물', ruler: '해왕성', from: [2, 19], to: [3, 20] }
  ];

  /** 양력 (y, m, d) → 별자리. 경계일은 그 날 포함. */
  function zodiacOf(y, m, d) {
    var md = m * 100 + d;
    for (var i = 0; i < ZODIAC.length; i++) {
      var z = ZODIAC[i];
      var a = z.from[0] * 100 + z.from[1];
      var b = z.to[0] * 100 + z.to[1];
      var hit = a <= b ? (md >= a && md <= b) : (md >= a || md <= b);
      if (hit) {
        return {
          key: z.key, ko: z.ko, en: z.en, icon: z.icon, el: z.el, ruler: z.ruler,
          from: z.from, to: z.to,
          rangeText: z.from[0] + '월 ' + z.from[1] + '일 ~ ' + z.to[0] + '월 ' + z.to[1] + '일'
        };
      }
    }
    return { key: 'capricorn', ko: '염소자리', en: 'Capricorn', icon: '♑', el: '땅', ruler: '토성', from: [12, 22], to: [1, 19], rangeText: '12월 22일 ~ 1월 19일' };
  }

  /** 특정 양력 날짜의 일진 (행운의 날 계산에 쓴다) */
  function dayGanzhi(y, m, d) {
    var dn = dayNumber(y, m, d);
    var gz = ((dn + 49) % 60 + 60) % 60;
    var s = gz % 10, b = gz % 12;
    return {
      ganZhi: ganZhiName(s, b), hanja: ganZhiHanja(s, b),
      stemIdx: s, branchIdx: b,
      stemElem: STEMS[s].elem, branchElem: BRANCHES[b].elem,
      stemElemKo: ELEM_KO[STEMS[s].elem], branchElemKo: ELEM_KO[BRANCHES[b].elem],
      animal: BRANCHES[b].animal
    };
  }

  function addDays(y, m, d, delta) {
    var jdn = Math.floor(jdFromCivil(y, m, d, 0) + 0.5) + delta;
    var c = civilFromJD(jdn - 0.5);
    return { y: c.y, m: c.m, d: c.d };
  }

  /* ------------------------------------------------------------------ *
   * 9. 공개 API
   * ------------------------------------------------------------------ */
  return {
    compute: compute,
    today: today,
    seunOf: seunOf,
    monthLuckOf: monthLuckOf,
    termKST: termKST,
    termJD: termJD,
    termNames: TERM_NAMES,
    termHanja: TERM_HAN,
    jeolToMonthBranch: JEOL_TO_MONTH_BRANCH,
    ganZhiName: ganZhiName,
    ganZhiHanja: ganZhiHanja,
    tenGodOf: tenGodOf,
    tenGods: TEN_GODS,
    twelveStage: twelveStage,
    stageNames: STAGE_NAMES,
    stageHanja: STAGE_HANJA,
    analyzeShinsal: analyzeShinsal,
    pairRelations: pairRelations,
    crossRelations: crossRelations,
    branchRelations: { hap: BRANCH_HAP, chung: BRANCH_CHUNG, hyeong: BRANCH_HYEONG, hyeongSelf: BRANCH_HYEONG_SELF, pa: BRANCH_PA, hae: BRANCH_HAE },
    relationLines: relationLines,
    stems: STEMS,
    branches: BRANCHES,
    elements: ELEM_KO,
    elementHanja: ELEM_HAN,
    elementClass: ELEM_CLASS,
    jdFromCivil: jdFromCivil,
    civilFromJD: civilFromJD,
    dayNumber: dayNumber,
    dayGanzhi: dayGanzhi,
    zodiacOf: zodiacOf,
    zodiacs: ZODIAC,
    koreaOffsetHours: koreaOffsetHours,
    deltaTSeconds: deltaTSeconds,
    sunApparentLongitude: sunApparentLongitude,
    addDays: addDays,
    cities: CITIES,
    cityByKey: cityByKey,
    cityGroups: cityGroups,
    provinces: PROVINCES,
    jaModes: JA_MODES,
    jaModeInfo: jaModeInfo,
    normalizeJaMode: normalizeJaMode,
    isDstAt: isDstAt,
    isDstDate: isDstDate,
    tableRange: [TABLE_MIN, TABLE_MAX]
  };
});
