// 회의실 예약 - 검증 규칙 (Apps Script와 브라우저 연습 모드에서 함께 사용)
var ROOMS = [
  { id: 'room1', name: '대회의실' },
  { id: 'room2', name: '소회의실' },
];
var OPEN = 8 * 60;   // 08:00
var CLOSE = 20 * 60; // 20:00
var STEP = 10;       // 분
var LUNCH = [12 * 60, 13 * 60]; // 점심 시간 12:00~13:00 (예약 불가)
var DEPTS = ['지원P', '퇴직', '솔루션', '운용부'];
var PURPOSES = ['부서 회의', '외부 미팅', '세미나', '기타'];

function overlaps(a, b) {
  return a.room === b.room && a.date === b.date && a.start < b.end && b.start < a.end;
}

// 문제가 있으면 한국어 오류 메시지, 없으면 null
function validateBooking(b, existing, now) {
  if (!ROOMS.some(function (r) { return r.id === b.room; })) return '없는 회의실입니다';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date))) return '날짜가 올바르지 않습니다';
  var s = Number(b.start), e = Number(b.end);
  if (!isFinite(s) || !isFinite(e) || s < OPEN || e > CLOSE) return '운영 시간(08:00~20:00) 안에서 예약하세요';
  if (s % STEP || e % STEP) return '10분 단위로 예약하세요';
  if (s >= e) return '종료 시간이 시작 시간보다 늦어야 합니다';
  if (b.date < now.date || (b.date === now.date && s <= now.min)) return '지난 시간은 예약할 수 없습니다';
  var name = String(b.name || '').trim();
  if (!name) return '예약자를 입력하세요';
  if (name.length > 20) return '예약자는 20자 이내로 입력하세요';
  if (!/^[0-9]{4}$/.test(String(b.pin))) return '숫자 4자리를 입력하세요';
  if (DEPTS.indexOf(b.dept) < 0) return '부서를 선택하세요';
  if (PURPOSES.indexOf(b.purpose) < 0) return '회의 목적을 선택하세요';
  if (s < LUNCH[1] && LUNCH[0] < e) return '점심 시간(12:00~13:00)에는 예약할 수 없습니다';
  var me = { room: b.room, date: b.date, start: s, end: e };
  if ((existing || []).some(function (x) { return overlaps(me, x); })) return '이미 예약된 시간입니다';
  return null;
}

function publicView(row) {
  return { id: row.id, room: row.room, date: row.date, start: row.start, end: row.end, title: row.title, name: row.name,
    dept: row.dept || '', purpose: row.purpose || '' };
}

// date부터 매주 같은 요일로 n개 날짜
function repeatDates(date, n) {
  var p = String(date).split('-'), out = [];
  for (var i = 0; i < n; i++) {
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + 7 * i));
    out.push(d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2));
  }
  return out;
}
