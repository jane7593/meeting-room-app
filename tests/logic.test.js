const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGs } = require('./load');

const L = loadGs(['gas/Logic.js']);
const now = { date: '2026-12-24', min: 9 * 60 };
const ok = (over = {}) => ({
  room: 'room1', date: '2026-12-25', start: 600, end: 660,
  title: '주간 회의', name: '홍길동', pin: '1234', dept: '지원P', purpose: '부서 회의', ...over,
});
const v = (over, existing = []) => L.validateBooking(ok(over), existing, now);

test('정상 예약은 통과', () => assert.equal(v({}), null));
test('없는 회의실 거부', () => assert.equal(v({ room: 'room9' }), '없는 회의실입니다'));
test('운영 시간 밖 거부', () => {
  assert.equal(v({ start: 470 }), '운영 시간(08:00~20:00) 안에서 예약하세요');
  assert.equal(v({ end: 1210 }), '운영 시간(08:00~20:00) 안에서 예약하세요');
});
test('10분 단위가 아니면 거부', () => assert.equal(v({ start: 605 }), '10분 단위로 예약하세요'));
test('시작이 종료보다 같거나 늦으면 거부', () => {
  assert.equal(v({ start: 660, end: 660 }), '종료 시간이 시작 시간보다 늦어야 합니다');
  assert.equal(v({ start: 700, end: 660 }), '종료 시간이 시작 시간보다 늦어야 합니다');
});
test('예약 기간: 2주 전 ~ 3달 후 (지난 시간도 2주 안이면 허용)', () => {
  assert.equal(v({ date: '2026-12-24', start: 540, end: 600 }), null);
  assert.equal(v({ date: '2026-12-10' }), null);
  assert.equal(v({ date: '2026-12-09' }), '2주 전까지만 예약할 수 있습니다');
  assert.equal(v({ date: '2027-12-31' }), null);
  assert.equal(v({ date: '2028-01-03' }), '2027년 12월 31일까지만 예약할 수 있습니다'); // 월
});
test('예약 기간 계산: 월말은 그 달 마지막 날로', () => {
  // 2027-12-31까지는 항상 열려 있고, 그 뒤로는 오늘부터 3개월 후까지
  assert.deepEqual({ ...L.bookingRange('2026-12-24') }, { min: '2026-12-10', max: '2027-12-31' });
  assert.deepEqual({ ...L.bookingRange('2027-09-30') }, { min: '2027-09-16', max: '2027-12-31' });
  assert.deepEqual({ ...L.bookingRange('2027-10-15') }, { min: '2027-10-01', max: '2028-01-15' });
  assert.deepEqual({ ...L.bookingRange('2027-11-30') }, { min: '2027-11-16', max: '2028-02-29' });
});
test('예약자 검사', () => {
  assert.equal(v({ name: '   ' }), '예약자를 입력하세요');
  assert.equal(v({ name: 'ㄱ'.repeat(21) }), '예약자는 20자 이내로 입력하세요');
});
test('숫자 4자리 검사', () => {
  assert.equal(v({ pin: '12a4' }), '숫자 4자리를 입력하세요');
  assert.equal(v({ pin: '123' }), '숫자 4자리를 입력하세요');
  assert.equal(v({ pin: '0123' }), null);
});
test('겹치면 거부, 맞닿으면 허용', () => {
  const ex = [{ id: 'a', room: 'room1', date: '2026-12-25', start: 600, end: 660 }];
  assert.equal(v({ start: 630, end: 690 }, ex), '이미 예약된 시간입니다');
  assert.equal(v({ start: 660, end: 720 }, ex), null);
  assert.equal(v({ room: 'room2', start: 630, end: 690 }, ex), null);
});
test('회의 내용은 비어도 됨', () => assert.equal(v({ title: '' }), null));
test('publicView는 pinHash를 뺀다', () => {
  const p = L.publicView({ id: 'x', room: 'room1', date: '2026-12-25', start: 600, end: 660, title: 't', name: 'n', pinHash: 'h', createdAt: 'c' });
  assert.deepEqual(Object.keys(p).sort(), ['date', 'dept', 'end', 'id', 'name', 'purpose', 'room', 'start', 'title']);
});
test('회의실 목록', () => assert.deepEqual([...L.ROOMS.map(r => r.name)], ['대회의실', '소회의실']));

test('점심 시간(12:00~13:00)과 겹치면 거부, 맞닿으면 허용', () => {
  assert.equal(v({ start: 690, end: 730 }), '점심 시간(12:00~13:00)에는 예약할 수 없습니다');
  assert.equal(v({ start: 720, end: 780 }), '점심 시간(12:00~13:00)에는 예약할 수 없습니다');
  assert.equal(v({ start: 660, end: 720 }), null);
  assert.equal(v({ start: 780, end: 840 }), null);
});

test('부서와 회의 목적은 정해진 값만', () => {
  assert.equal(v({ dept: '' }), '부서를 선택하세요');
  assert.equal(v({ dept: '영업' }), '부서를 선택하세요');
  assert.equal(v({ purpose: '' }), '회의 목적을 선택하세요');
  for (const d of ['지원P', '퇴직', '솔루션', '변액운용']) assert.equal(v({ dept: d }), null);
  for (const p of ['부서 회의', '외부 미팅', '세미나', '기타']) assert.equal(v({ purpose: p, title: '' }), null);
});

test('반복 날짜: 매주 같은 요일', () => {
  assert.deepEqual([...L.repeatDates('2026-12-29', 4)], ['2026-12-29', '2027-01-05', '2027-01-12', '2027-01-19']);
  assert.deepEqual([...L.repeatDates('2026-12-29', 1)], ['2026-12-29']);
});

test('publicView에 부서와 회의 목적 포함', () => {
  const p = L.publicView({ id: 'x', room: 'room1', date: 'd', start: 1, end: 2, title: 't', name: 'n', pinHash: 'h', dept: '퇴직', purpose: '세미나' });
  assert.equal(p.dept, '퇴직');
  assert.equal(p.purpose, '세미나');
  assert.equal('pinHash' in p, false);
});

test('주말(토·일)은 예약 불가', () => {
  assert.equal(v({ date: '2026-12-26' }), '주말에는 예약할 수 없습니다'); // 토
  assert.equal(v({ date: '2026-12-27' }), '주말에는 예약할 수 없습니다'); // 일
  assert.equal(v({ date: '2026-12-28' }), null);                         // 월
});
