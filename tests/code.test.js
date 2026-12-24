const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { loadGs } = require('./load');

// --- 가짜 Apps Script 서비스 ---
function fakes() {
  const sheets = {};
  const makeSheet = () => {
    const rows = [];
    return {
      rows,
      appendRow: (r) => rows.push(r.slice()),
      // 실제 시트처럼 맨 앞 ' 는 값을 읽을 때 빠진다
      getDataRange: () => ({ getValues: () => rows.map(r => r.map(v => (typeof v === 'string' && v[0] === "'" ? v.slice(1) : v))) }),
      deleteRow: (i) => rows.splice(i - 1, 1),
      getRange: (r, c, nr, nc) => ({
        setNumberFormat() { return this; },
        setValues(vals) { vals.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((v, j) => { rows[r - 1 + i][c - 1 + j] = v; }); }); return this; },
      }),
      setFrozenRows() {},
    };
  };
  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => (sheets[n] = makeSheet()),
  };
  let uuid = 0;
  const pad = (n) => String(n).padStart(2, '0');
  return {
    sheets,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, s) => [...crypto.createHash('sha256').update(s, 'utf8').digest()].map(b => (b > 127 ? b - 256 : b)),
      getUuid: () => 'id-' + ++uuid,
      formatDate: (d, tz, fmt) => {
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
        return fmt === 'HH:mm' ? `${p.hour}:${p.minute}` : `${p.year}-${p.month}-${p.day}`;
      },
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }),
    },
  };
}

// 서버 시계를 2098-12-24 09:00(서울)로 고정 → 2099-01~03월 날짜가 예약 기간 안
const FIXED_NOW = Date.parse('2098-12-24T00:00:00Z');
class FixedDate extends Date {
  constructor(...a) { if (a.length) super(...a); else super(FIXED_NOW); }
  static now() { return FIXED_NOW; }
}

function server() {
  const f = fakes();
  const ctx = loadGs(['gas/Logic.js', 'gas/Code.js'], { ...f, Date: FixedDate });
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  const get = (params) => JSON.parse(ctx.doGet({ parameter: params }).text);
  return { f, post, get };
}

const booking = (over = {}) => ({
  action: 'create', room: 'room1', date: '2099-01-05', start: 600, end: 660,
  title: '주간 회의', name: '홍길동', pin: '1234', dept: '지원P', purpose: '부서 회의', ...over,
});

test('예약 후 목록에 보이고 pinHash와 숫자는 응답에 없다', () => {
  const { post, get, f } = server();
  const r = post(booking());
  assert.equal(r.ok, true);
  assert.equal(r.item.name, '홍길동');
  const l = get({ action: 'list', from: '2099-01-05', to: '2099-01-11' });
  assert.equal(l.ok, true);
  assert.equal(l.items.length, 1);
  assert.equal('pinHash' in l.items[0], false);
  assert.equal('pin' in l.items[0], false);
  const row = f.sheets.reservations.rows[1];
  assert.equal(row.includes('1234'), false, '시트에 숫자 원문이 저장되면 안 됨');
});

test('목록은 기간 밖 예약을 빼고 돌려준다', () => {
  const { post, get } = server();
  post(booking({ date: '2099-01-05' }));
  post(booking({ date: '2099-01-20' }));
  assert.equal(get({ action: 'list', from: '2099-01-05', to: '2099-01-11' }).items.length, 1);
});

test('같은 시간 두 번째 예약은 거부', () => {
  const { post } = server();
  post(booking());
  assert.deepEqual(post(booking({ start: 630, end: 690 })), { ok: false, error: '이미 예약된 시간입니다' });
});

test('검증 오류는 메시지로 돌려준다', () => {
  const { post } = server();
  assert.deepEqual(post(booking({ pin: '12' })), { ok: false, error: '숫자 4자리를 입력하세요' });
});

test('취소: 틀린 숫자 거부, 맞는 숫자 삭제, 다시 취소하면 이미 취소됨', () => {
  const { post, get } = server();
  const id = post(booking()).item.id;
  assert.deepEqual(post({ action: 'cancel', id, pin: '9999' }), { ok: false, error: '숫자가 맞지 않습니다' });
  assert.deepEqual(post({ action: 'cancel', id, pin: '1234' }), { ok: true });
  assert.equal(get({ action: 'list', from: '2099-01-01', to: '2099-12-31' }).items.length, 0);
  assert.deepEqual(post({ action: 'cancel', id, pin: '1234' }), { ok: false, error: '이미 취소된 예약입니다' });
});

test('0으로 시작하는 숫자도 예약·취소된다', () => {
  const { post } = server();
  const id = post(booking({ pin: '0123' })).item.id;
  assert.deepEqual(post({ action: 'cancel', id, pin: '0123' }), { ok: true });
});

test('내 예약: 이름과 숫자가 맞는 예약만, 날짜·시작순', () => {
  const { post } = server();
  post(booking({ date: '2099-01-06', start: 600, end: 610 }));
  post(booking({ date: '2099-01-05', start: 700, end: 710 }));
  post(booking({ date: '2099-01-05', start: 600, end: 610 }));
  post(booking({ name: '김철수', start: 800, end: 810 }));
  post(booking({ pin: '5555', start: 900, end: 910 }));
  const r = post({ action: 'mine', name: ' 홍길동 ', pin: '1234' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.items.map(i => `${i.date} ${i.start}`), ['2099-01-05 600', '2099-01-05 700', '2099-01-06 600']);
});

test('잘못된 요청', () => {
  const { post, get } = server();
  assert.deepEqual(post({ action: 'hack' }), { ok: false, error: '잘못된 요청입니다' });
  assert.deepEqual(get({}), { ok: false, error: '잘못된 요청입니다' });
});

test('수식으로 해석될 수 있는 글자는 시트에 텍스트로 저장한다', () => {
  const { post, get, f } = server();
  post(booking({ title: '-주간회의', name: '=홍길동' }));
  const row = f.sheets.reservations.rows[1];
  assert.equal(row[5], "'-주간회의");
  assert.equal(row[6], "'=홍길동");
  const item = get({ action: 'list', from: '2099-01-05', to: '2099-01-05' }).items[0];
  assert.equal(item.title, '-주간회의');
});

test('부서·회의 목적이 저장되고 목록에 나온다', () => {
  const { post, get } = server();
  post(booking({ dept: '솔루션', purpose: '외부 미팅', title: '' }));
  const it = get({ action: 'list', from: '2099-01-05', to: '2099-01-05' }).items[0];
  assert.equal(it.dept, '솔루션');
  assert.equal(it.purpose, '외부 미팅');
  assert.equal(it.title, '');
});

test('예전 9열 헤더 시트는 새 열 이름이 채워지고 예전 행도 읽힌다', () => {
  const f = fakes();
  const ctx = loadGs(['gas/Logic.js', 'gas/Code.js'], { ...f, Date: FixedDate });
  const sh = f.SpreadsheetApp.getActiveSpreadsheet().insertSheet('reservations');
  sh.appendRow(['id', 'room', 'date', 'start', 'end', 'title', 'name', 'pinHash', 'createdAt']);
  sh.appendRow(['old1', 'room1', '2099-01-05', 600, 660, '옛 회의', '김', 'h', 'c']);
  const list = JSON.parse(ctx.doGet({ parameter: { action: 'list', from: '2099-01-05', to: '2099-01-05' } }).text);
  assert.equal(list.items[0].dept, '');
  ctx.doPost({ postData: { contents: JSON.stringify(booking({ start: 700, end: 710 })) } });
  assert.deepEqual(sh.rows[0].slice(9), ['dept', 'purpose']);
});

test('반복 예약: 4주 모두 비면 4건 저장', () => {
  const { post, get } = server();
  const r = post(booking({ date: '2099-01-05', repeat: 4 }));
  assert.equal(r.ok, true);
  assert.equal(r.items.length, 4);
  const dates = get({ action: 'list', from: '2099-01-01', to: '2099-02-28' }).items.map(i => i.date);
  assert.deepEqual(dates, ['2099-01-05', '2099-01-12', '2099-01-19', '2099-01-26']);
});

test('반복 예약: 하나라도 막히면 아무것도 저장하지 않고 막힌 날짜를 알려준다', () => {
  const { post, get } = server();
  post(booking({ date: '2099-01-19', name: '김철수', pin: '1111' }));
  const r = post(booking({ date: '2099-01-05', repeat: 4 }));
  assert.deepEqual(r, { ok: false, error: '1/19: 이미 예약된 시간입니다' });
  assert.equal(get({ action: 'list', from: '2099-01-01', to: '2099-02-28' }).items.length, 1);
});

test('반복 횟수는 1~4만', () => {
  const { post } = server();
  assert.deepEqual(post(booking({ repeat: 5 })), { ok: false, error: '반복은 최대 4주까지 가능합니다' });
});

test('수정: 같은 날 안에서 시간·내용 변경', () => {
  const { post, get } = server();
  const id = post(booking()).item.id;
  const r = post({ action: 'update', id, pin: '1234', start: 630, end: 700, dept: '변액운용', name: '이영희', purpose: '세미나', title: '교육' });
  assert.equal(r.ok, true);
  const it = get({ action: 'list', from: '2099-01-05', to: '2099-01-05' }).items[0];
  assert.deepEqual([it.id, it.start, it.end, it.dept, it.name, it.purpose, it.title], [id, 630, 700, '변액운용', '이영희', '세미나', '교육']);
});

test('수정: 자기 자신과는 겹쳐도 되고, 다른 예약과 겹치면 거부, 틀린 숫자 거부', () => {
  const { post } = server();
  const id = post(booking({ start: 780, end: 840 })).item.id;
  assert.equal(post(booking({ start: 900, end: 960, name: '김철수', pin: '1111' })).ok, true);
  const base = { action: 'update', id, pin: '1234', dept: '지원P', name: '홍길동', purpose: '부서 회의', title: '' };
  assert.equal(post({ ...base, start: 800, end: 860 }).ok, true);
  assert.deepEqual(post({ ...base, start: 880, end: 920 }), { ok: false, error: '이미 예약된 시간입니다' });
  assert.deepEqual(post({ ...base, pin: '9999', start: 780, end: 840 }), { ok: false, error: '숫자가 맞지 않습니다' });
  assert.deepEqual(post({ ...base, id: 'nope', start: 780, end: 840 }), { ok: false, error: '이미 취소된 예약입니다' });
});
