/*!
 * launch-config.js — 구미야 오픈 단계 스위치 (예비창업자 안전 모드)
 * ------------------------------------------------------------------
 * 사업자등록·통신판매업 신고 전에는 유료 결제를 받지 않습니다.
 * 그동안 사이트는 "정식 오픈 준비 중 · 모든 핵심 운세·만세력 무료" 상태로 동작하고,
 * 결제창·데모 결제 버튼 대신 안내 배지가 표시됩니다.
 *
 * ■ 유료 판매를 시작할 때 (사업자등록·통신판매업 신고·PG 계약 완료 후)
 *   아래 preLaunchFreeMode 값을 true → false 로 한 줄만 바꾸면
 *   990원 첫 체험 · 6,900~9,900원 단건 · 14,900원 / 29,900원 패스 결제와
 *   구매 복원 코드가 그대로 되살아납니다. (결제 코드는 삭제하지 않고 스위치로만 가립니다)
 *
 * ■ 이 파일은 index.html 에서 analytics.js 보다 먼저 로드됩니다.
 *   js/app.js · js/payment.js 가 window.GUMIYA_LAUNCH_CONFIG 를 읽습니다.
 */
(function (root) {
  'use strict';

  var DEFAULTS = {
    preLaunchFreeMode: true,
    noticeText: '정식 오픈 준비 중 · 현재 모든 핵심 운세·만세력 무료 제공',
    noticeDetail: '사업자등록 전 준비 기간이라 결제를 받지 않습니다. 모든 풀이를 무료로 열어 두었습니다.',
    contactEmail: 'yoojin0092@gmail.com'
  };

  var given = (root && root.GUMIYA_LAUNCH_CONFIG && typeof root.GUMIYA_LAUNCH_CONFIG === 'object')
    ? root.GUMIYA_LAUNCH_CONFIG
    : {};
  var cfg = {};
  for (var k in DEFAULTS) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULTS, k)) continue;
    cfg[k] = Object.prototype.hasOwnProperty.call(given, k) ? given[k] : DEFAULTS[k];
  }
  cfg.preLaunchFreeMode = cfg.preLaunchFreeMode === true;
  cfg.noticeText = String(cfg.noticeText || DEFAULTS.noticeText);
  cfg.noticeDetail = String(cfg.noticeDetail || DEFAULTS.noticeDetail);
  cfg.contactEmail = String(cfg.contactEmail || DEFAULTS.contactEmail);

  root.GUMIYA_LAUNCH_CONFIG = cfg;
})(typeof window !== 'undefined' ? window : this);
