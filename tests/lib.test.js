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

const bk = [{ id: 'a', room: 'room1', date: '2099-01-05', start: 600, end: 660 }];

test('빈 시작 시간: 예약된 구간과 지난 시간 제외', () => {
  const f = arr(Lib.freeStarts(bk, '2099-01-05', { date: '2026-12-24', min: 0 }));
  assert.equal(f[0], 480);
  assert.equal(f.includes(600), false);
  assert.equal(f.includes(650), false);
  assert.equal(f.includes(660), true);
  assert.equal(f[f.length - 1], 1190);
  const today = arr(Lib.freeStarts([], '2026-12-24', { date: '2026-12-24', min: 9 * 60 }));
  assert.equal(today[0], 550);
  assert.deepEqual(arr(Lib.freeStarts([], '2026-12-23', { date: '2026-12-24', min: 0 })), []);
});

test('종료 선택지는 다음 예약 시작까지', () => {
  assert.deepEqual(arr(Lib.endOptions(bk, 600 - 30)), [580, 590, 600]);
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
  const f = arr(Lib.freeStarts([], '2099-01-05', { date: '2026-12-24', min: 0 }));
  assert.equal(f.includes(710), true);
  assert.equal(f.includes(720), false);
  assert.equal(f.includes(770), false);
  assert.equal(f.includes(780), true);
  assert.deepEqual(arr(Lib.endOptions([], 690)), [700, 710, 720]);
});

test('지금 상태 문구', () => {
  const day = [
    { start: 600, end: 660 },
    { start: 900, end: 960 },
  ];
  assert.equal(Lib.statusText(day, 540), '지금 비어 있음 · 10:00부터 예약');
  assert.equal(Lib.statusText(day, 600), '지금 사용 중 · 11:00까지');
  assert.equal(Lib.statusText(day, 659), '지금 사용 중 · 11:00까지');
  assert.equal(Lib.statusText(day, 730), '점심 시간 · 13:00까지');
  assert.equal(Lib.statusText(day, 800), '지금 비어 있음 · 15:00부터 예약');
  assert.equal(Lib.statusText(day, 1000), '지금 비어 있음');
});

test('달력 칸: 월요일 시작, 앞쪽 빈칸은 null', () => {
  const g = arr(Lib.monthGrid('2026-12-24'));   // 2026-12-01은 화요일
  assert.equal(g[0], null);
  assert.equal(g[1], '2026-12-01');
  assert.equal(g[g.length - 1], '2026-12-31');
  assert.equal(g.length, 1 + 31);
  const f = arr(Lib.monthGrid('2027-02-10'));   // 2027-02-01은 월요일
  assert.equal(f[0], '2027-02-01');
  assert.equal(f.length, 28);
});

test('달 이동', () => {
  assert.equal(Lib.addMonths('2026-12-24', 1), '2027-01-01');
  assert.equal(Lib.addMonths('2026-12-24', -12), '2025-12-01');
});
