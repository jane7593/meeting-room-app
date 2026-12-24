const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGs } = require('./load');

const { Lib } = loadGs(['gas/Logic.js', 'lib.js']);
const arr = (x) => JSON.parse(JSON.stringify(x)); // vm 영역 배열을 일반 배열로

test('날짜 계산', () => {
  assert.equal(Lib.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(Lib.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(Lib.mondayOf('2026-12-27'), '2026-12-21'); // 일요일
  assert.equal(Lib.mondayOf('2026-12-21'), '2026-12-21'); // 월요일
  assert.deepEqual(arr(Lib.weekDays('2026-12-24')), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
  assert.equal(Lib.ymd(new Date(2026, 0, 5)), '2026-01-05');
});

test('시각 표기', () => {
  assert.equal(Lib.hm(485), '08:05');
  assert.equal(Lib.hm(1200), '20:00');
});

test('서울 기준 현재', () => {
  const n = Lib.nowSeoul(new Date('2026-12-24T15:30:00Z')); // 서울 12/25 00:30
  assert.deepEqual(arr(n), { date: '2026-12-25', min: 30 });
});

const bk = [{ id: 'a', room: 'room1', date: '2027-01-05', start: 600, end: 660 }];

test('빈 시작 시간: 예약된 구간 제외, 예약 기간(2주 전~3달 후) 밖이면 없음', () => {
  const f = arr(Lib.freeStarts(bk, '2027-01-05', { date: '2026-12-24', min: 0 }));
  assert.equal(f[0], 480);
  assert.equal(f.includes(600), false);
  assert.equal(f.includes(630), false);
  assert.equal(f.includes(650), false);
  assert.equal(f.includes(615), false); // 10분 단위만
  assert.equal(f.includes(660), true);
  assert.equal(f.includes(670), true);
  assert.equal(f[f.length - 1], 1190);
  const now = { date: '2026-12-24', min: 9 * 60 };
  assert.equal(arr(Lib.freeStarts([], '2026-12-24', now))[0], 480);
  assert.equal(arr(Lib.freeStarts([], '2026-12-10', now))[0], 480);
  assert.deepEqual(arr(Lib.freeStarts([], '2026-12-09', now)), []);
  assert.equal(arr(Lib.freeStarts([], '2027-12-31', now))[0], 480);
  assert.deepEqual(arr(Lib.freeStarts([], '2028-01-01', now)), []);
});

test('종료 선택지는 다음 예약 시작까지', () => {
  assert.deepEqual(arr(Lib.endOptions(bk, 560)), [570, 580, 590, 600]);
  const e = arr(Lib.endOptions([], 1170));
  assert.deepEqual(e, [1180, 1190, 1200]);
});

test('내 예약 합치기: 중복 제거, 지난 날 제외, 정렬', () => {
  const local = [
    { id: '1', date: '2099-01-06', start: 600 },
    { id: '2', date: '2020-01-01', start: 600 },
  ];
  const server = [
    { id: '1', date: '2099-01-06', start: 600 },
    { id: '3', date: '2099-01-05', start: 700 },
  ];
  assert.deepEqual(arr(Lib.mergeMine(local, server, '2026-12-24')).map(x => x.id), ['3', '1']);
});

test('다른 곳에서 취소된 로컬 예약 정리', () => {
  const local = [
    { id: '1', date: '2099-01-05' },
    { id: '2', date: '2099-01-06' },
    { id: '3', date: '2099-02-01' },
  ];
  const kept = arr(Lib.pruneLocal(local, ['1'], '2099-01-05', '2099-01-11')).map(x => x.id);
  assert.deepEqual(kept, ['1', '3']);
});

test('점심 시간은 빈 시작 시간과 종료 선택지에서 빠진다', () => {
  const f = arr(Lib.freeStarts([], '2027-01-05', { date: '2026-12-24', min: 0 }));
  assert.equal(f.includes(690), true);
  assert.equal(f.includes(720), false);
  assert.equal(f.includes(750), false);
  assert.equal(f.includes(780), true);
  assert.deepEqual(arr(Lib.endOptions([], 690)), [700, 710, 720]);
});

test('지금 상태: 비어 있음 / 사용 중 / 점심 시간과 다시 비는 시각', () => {
  const day = [
    { start: 600, end: 660 },
    { start: 660, end: 690 },   // 이어진 예약
    { start: 690, end: 720 },   // 점심 직전까지 이어짐
    { start: 900, end: 960 },
  ];
  const st = (m) => arr(Lib.statusInfo(day, m));
  assert.deepEqual(st(540), { kind: 'free', main: '지금 비어 있음', sub: '10:00부터 예약' });
  assert.deepEqual(st(600), { kind: 'busy', main: '지금 사용 중', sub: '13:00부터 가능' });
  assert.deepEqual(st(730), { kind: 'lunch', main: '점심 시간', sub: '13:00부터 가능' });
  assert.deepEqual(st(800), { kind: 'free', main: '지금 비어 있음', sub: '15:00부터 예약' });
  assert.deepEqual(st(920), { kind: 'busy', main: '지금 사용 중', sub: '16:00부터 가능' });
  assert.deepEqual(st(1000), { kind: 'free', main: '지금 비어 있음', sub: '' });
  const late = [{ start: 1140, end: 1200 }];
  assert.deepEqual(arr(Lib.statusInfo(late, 1150)), { kind: 'busy', main: '지금 사용 중', sub: '오늘은 더 이상 비지 않습니다' });
});

test('달력 칸: 일요일 시작, 앞쪽 빈칸은 null', () => {
  // 일요일 시작
  const g = arr(Lib.monthGrid('2026-12-24'));   // 2026-12-01은 화요일 → 앞에 일·월 빈칸 2개
  assert.equal(g[0], null);
  assert.equal(g[1], null);
  assert.equal(g[2], '2026-12-01');
  assert.equal(g[g.length - 1], '2026-12-31');
  assert.equal(g.length, 2 + 31);
  const f = arr(Lib.monthGrid('2027-02-10'));   // 2027-02-01은 월요일 → 빈칸 1개
  assert.equal(f[0], null);
  assert.equal(f[1], '2027-02-01');
  assert.equal(f.length, 1 + 28);
  const a = arr(Lib.monthGrid('2027-08-10'));   // 2027-08-01은 일요일 → 빈칸 없음
  assert.equal(a[0], '2027-08-01');
});

test('달 이동', () => {
  assert.equal(Lib.addMonths('2026-12-24', 1), '2027-01-01');
  assert.equal(Lib.addMonths('2026-12-24', -12), '2025-12-01');
});

test('우리 부서 예약: 같은 부서, 오늘 이후만, 시간순', () => {
  const items = [
    { id: 'a', dept: '퇴직', date: '2026-12-26', start: 600 },
    { id: 'b', dept: '솔루션', date: '2026-12-25', start: 600 },
    { id: 'c', dept: '퇴직', date: '2026-12-23', start: 600 },
    { id: 'd', dept: '퇴직', date: '2026-12-25', start: 900 },
    { id: 'e', dept: '퇴직', date: '2026-12-25', start: 540 },
  ];
  assert.deepEqual(arr(Lib.deptBookings(items, '퇴직', '2026-12-24')).map(x => x.id), ['e', 'd', 'a']);
  assert.deepEqual(arr(Lib.deptBookings(items, '', '2026-12-24')), []);
});

test('평일: 주말이면 다음 월요일로, 평일은 그대로', () => {
  assert.equal(Lib.isWeekend('2026-12-26'), true);  // 토
  assert.equal(Lib.isWeekend('2026-12-27'), true);  // 일
  assert.equal(Lib.isWeekend('2026-12-25'), false); // 금
  assert.equal(Lib.workday('2026-12-26'), '2026-12-28');
  assert.equal(Lib.workday('2026-12-27'), '2026-12-28');
  assert.equal(Lib.workday('2026-12-24'), '2026-12-24');
});

test('주별로 나누기: 범위 안 모든 월요일 키, 빈 주는 빈 배열', () => {
  const items = [
    { id: 'a', date: '2026-12-15', start: 600 },
    { id: 'b', date: '2026-12-28', start: 600 },
    { id: 'c', date: '2026-12-29', start: 540 },
  ];
  const g = JSON.parse(JSON.stringify(Lib.groupByWeek(items, '2026-12-14', '2027-01-03')));
  assert.deepEqual(Object.keys(g).sort(), ['2026-12-14', '2026-12-21', '2026-12-28']);
  assert.deepEqual(g['2026-12-14'].map(x => x.id), ['a']);
  assert.deepEqual(g['2026-12-21'], []);
  assert.deepEqual(g['2026-12-28'].map(x => x.id), ['b', 'c']);
});

test('블록 가운데 글자: 세부사항, 없으면 회의 목적', () => {
  assert.equal(Lib.blockLabel({ purpose: '부서 회의', title: '부서장 면담' }), '부서장 면담');
  assert.equal(Lib.blockLabel({ purpose: '외부 미팅', title: '  ' }), '외부 미팅');
  assert.equal(Lib.blockLabel({ purpose: '세미나', title: '' }), '세미나');
  assert.equal(Lib.blockLabel({ purpose: '', title: '' }), '');
});
