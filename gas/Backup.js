// 매일 예약 백업: 예약 탭을 같은 시트 안의 '백업-날짜' 탭으로 복사하고, 30일 지난 백업 탭은 지운다.
// Apps Script에서 dailyBackup 함수에 '시간 기반 · 일 단위' 트리거를 걸어 두면 매일 자동 실행된다.
var BACKUP_PREFIX = '백업-';
var BACKUP_KEEP_DAYS = 30;

function backupName_(ymd) { return BACKUP_PREFIX + ymd; }

// 지울 백업 탭 이름들: '백업-YYYY-MM-DD' 중 today로부터 keepDays일보다 오래된 것
function oldBackups_(names, today, keepDays) {
  var t = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  return names.filter(function (n) {
    var m = /^백업-(\d{4})-(\d{2})-(\d{2})$/.exec(n);
    if (!m) return false;
    return (t - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400000 > keepDays;
  });
}

function dailyBackup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var src = ss.getSheetByName('reservations');
  if (!src) return;
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  var name = backupName_(today);
  var old = ss.getSheetByName(name);
  if (old) ss.deleteSheet(old);
  src.copyTo(ss).setName(name);
  oldBackups_(ss.getSheets().map(function (s) { return s.getName(); }), today, BACKUP_KEEP_DAYS)
    .forEach(function (n) { ss.deleteSheet(ss.getSheetByName(n)); });
}
