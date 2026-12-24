/** @OnlyCurrentDoc */
// 회의실 예약 - 웹 API (구글 시트 저장)
// 배포 전에 SALT를 아무 문자열로 바꾸세요. 한 번 정한 뒤에는 바꾸지 마세요(바꾸면 기존 예약을 취소할 수 없습니다).
var SALT = 'CHANGE-ME-TO-ANY-RANDOM-TEXT';
var TZ = 'Asia/Seoul';
var SHEET = 'reservations';
var HEADER = ['id', 'room', 'date', 'start', 'end', 'title', 'name', 'pinHash', 'createdAt'];

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'list') return json_(list_(String(p.from || ''), String(p.to || '')));
  return json_({ ok: false, error: '잘못된 요청입니다' });
}

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: '잘못된 요청입니다' }); }
  if (body.action === 'create') return json_(create_(body));
  if (body.action === 'cancel') return json_(cancel_(String(body.id || ''), String(body.pin || '')));
  if (body.action === 'mine') return json_(mine_(String(body.name || ''), String(body.pin || '')));
  return json_({ ok: false, error: '잘못된 요청입니다' });
}

function list_(from, to) {
  var items = rows_().filter(function (r) { return r.date >= from && r.date <= to; }).map(publicView);
  return { ok: true, items: items };
}

function create_(b) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var all = rows_();
    var err = validateBooking(b, all, nowSeoul_());
    if (err) return { ok: false, error: err };
    var row = {
      id: Utilities.getUuid(), room: b.room, date: b.date, start: Number(b.start), end: Number(b.end),
      title: String(b.title || '').trim().slice(0, 100), name: String(b.name).trim(),
      pinHash: hashPin(String(b.pin)), createdAt: new Date().toISOString(),
    };
    sheet_().appendRow(HEADER.map(function (k) { return k === 'title' || k === 'name' ? asText_(row[k]) : row[k]; }));
    return { ok: true, item: publicView(row) };
  } finally {
    lock.releaseLock();
  }
}

function cancel_(id, pin) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = sheet_();
    var values = sh.getDataRange().getValues();
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][0]) !== id) continue;
      if (String(values[i][7]) !== hashPin(pin)) return { ok: false, error: '숫자가 맞지 않습니다' };
      sh.deleteRow(i + 1);
      return { ok: true };
    }
    return { ok: false, error: '이미 취소된 예약입니다' };
  } finally {
    lock.releaseLock();
  }
}

function mine_(name, pin) {
  var n = name.trim(), h = hashPin(pin), today = nowSeoul_().date;
  var items = rows_()
    .filter(function (r) { return r.name === n && r.pinHash === h && r.date >= today; })
    .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.start - b.start; })
    .map(publicView);
  return { ok: true, items: items };
}

// =, +, -, @ 로 시작하면 시트가 수식으로 해석하므로 ' 를 붙여 텍스트로 저장
function asText_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function hashPin(pin) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, SALT + pin, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.getRange('C:C').setNumberFormat('@'); // 날짜를 문자열로 유지
    sh.getRange('H:H').setNumberFormat('@');
    sh.appendRow(HEADER);
    sh.setFrozenRows(1);
  }
  return sh;
}

function rows_() {
  var values = sheet_().getDataRange().getValues();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var v = values[i];
    var date = v[2] instanceof Date ? Utilities.formatDate(v[2], TZ, 'yyyy-MM-dd') : String(v[2]);
    out.push({ id: String(v[0]), room: String(v[1]), date: date, start: Number(v[3]), end: Number(v[4]),
      title: String(v[5]), name: String(v[6]), pinHash: String(v[7]), createdAt: String(v[8]) });
  }
  return out;
}

function nowSeoul_() {
  var d = new Date();
  var hm = Utilities.formatDate(d, TZ, 'HH:mm').split(':');
  return { date: Utilities.formatDate(d, TZ, 'yyyy-MM-dd'), min: Number(hm[0]) * 60 + Number(hm[1]) };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
