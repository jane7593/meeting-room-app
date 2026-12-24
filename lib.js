// 화면 계산용 함수 (gas/Logic.js의 OPEN, CLOSE, STEP 사용)
var Lib = (function () {
  var pad = function (n) { return String(n).padStart(2, '0'); };

  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  function toUTC(s) { var p = s.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function fromUTC(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }

  function addDays(s, n) { var d = toUTC(s); d.setUTCDate(d.getUTCDate() + n); return fromUTC(d); }
  function mondayOf(s) { var wd = toUTC(s).getUTCDay(); return addDays(s, wd === 0 ? -6 : 1 - wd); }
  function isWeekend(s) { var wd = toUTC(s).getUTCDay(); return wd === 0 || wd === 6; }
  // 주말이면 다음 월요일, 평일이면 그대로
  function workday(s) { var wd = toUTC(s).getUTCDay(); return wd === 6 ? addDays(s, 2) : wd === 0 ? addDays(s, 1) : s; }
  function weekDays(s) { var m = mondayOf(s), out = []; for (var i = 0; i < 7; i++) out.push(addDays(m, i)); return out; }

  // 그 달 1일로부터 n달 뒤의 1일
  function addMonths(s, n) {
    var d = toUTC(s); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); return fromUTC(d);
  }

  // 그 달의 달력 칸 (일요일 시작, 1일 앞 빈칸은 null)
  function monthGrid(s) {
    var first = addMonths(s, 0), d = toUTC(first), m = d.getUTCMonth(), out = [];
    var lead = d.getUTCDay();
    for (var i = 0; i < lead; i++) out.push(null);
    while (d.getUTCMonth() === m) { out.push(fromUTC(d)); d.setUTCDate(d.getUTCDate() + 1); }
    return out;
  }

  function hm(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }

  function nowSeoul(date) {
    var parts = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date || new Date())
      .forEach(function (p) { parts[p.type] = p.value; });
    return { date: parts.year + '-' + parts.month + '-' + parts.day, min: +parts.hour * 60 + +parts.minute };
  }

  // bookings: 같은 회의실의 예약들
  var PICK = 10; // 화면에서 고르는 시간 단위(분)

  function freeStarts(bookings, date, now) {
    var range = bookingRange(now.date);
    if (date < range.min || date > range.max) return [];
    var day = bookings.filter(function (b) { return b.date === date; });
    var out = [];
    for (var m = OPEN; m < CLOSE; m += PICK) {
      if (LUNCH[0] <= m && m < LUNCH[1]) continue;
      if (day.some(function (b) { return b.start <= m && m < b.end; })) continue;
      out.push(m);
    }
    return out;
  }

  // bookings: 같은 회의실·같은 날의 예약들
  function endOptions(bookings, start) {
    var limit = start < LUNCH[0] ? LUNCH[0] : CLOSE;
    bookings.forEach(function (b) { if (b.start > start && b.start < limit) limit = b.start; });
    var out = [];
    for (var m = start + PICK; m <= limit; m += PICK) out.push(m);
    return out;
  }

  // 선택한 회의실의 오늘 예약(day)과 현재 시각(분)으로 상태 표시
  // 반환: { kind: 'free'|'busy'|'lunch', main, sub }
  function statusInfo(day, nowMin) {
    var blocks = day.concat([{ start: LUNCH[0], end: LUNCH[1] }]);
    var inBlock = function (t) { return blocks.find(function (b) { return b.start <= t && t < b.end; }); };
    var cur = day.find(function (b) { return b.start <= nowMin && nowMin < b.end; });
    var lunch = !cur && LUNCH[0] <= nowMin && nowMin < LUNCH[1];
    if (cur || lunch) {
      var t = nowMin, b;
      while ((b = inBlock(t))) t = b.end; // 이어진 예약·점심 시간을 건너뛰어 실제로 비는 시각
      return { kind: cur ? 'busy' : 'lunch', main: cur ? '지금 사용 중' : '점심 시간',
        sub: t >= CLOSE ? '오늘은 더 이상 비지 않습니다' : hm(t) + '부터 가능' };
    }
    var next = day.filter(function (b) { return b.start > nowMin; })
      .sort(function (a, b) { return a.start - b.start; })[0];
    return { kind: 'free', main: '지금 비어 있음', sub: next ? hm(next.start) + '부터 예약' : '' };
  }

  function byTime(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.start - b.start; }

  function mergeMine(local, server, today) {
    var map = {};
    local.concat(server).forEach(function (x) { if (x.date >= today) map[x.id] = Object.assign({}, map[x.id], x); });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(byTime);
  }

  // from~to 사이 주(월요일 키)별로 예약 나누기. 예약 없는 주도 빈 배열로 포함
  function groupByWeek(items, from, to) {
    var out = {};
    for (var m = mondayOf(from); m <= to; m = addDays(m, 7)) out[m] = [];
    items.forEach(function (x) { var k = mondayOf(x.date); if (out[k]) out[k].push(x); });
    return out;
  }

  // 시간표 블록 가운데 글자: 세부사항, 없으면 회의 목적
  function blockLabel(b) { var t = String(b.title || '').trim(); return t || b.purpose || ''; }

  // 같은 부서의 오늘 이후 예약 (시간순)
  function deptBookings(items, dept, today) {
    if (!dept) return [];
    return items.filter(function (x) { return x.dept === dept && x.date >= today; }).sort(byTime);
  }

  function pruneLocal(local, listedIds, from, to) {
    return local.filter(function (x) { return x.date < from || x.date > to || listedIds.indexOf(x.id) >= 0; });
  }

  return { ymd: ymd, addDays: addDays, mondayOf: mondayOf, weekDays: weekDays, isWeekend: isWeekend, workday: workday, addMonths: addMonths, monthGrid: monthGrid, hm: hm, nowSeoul: nowSeoul,
    freeStarts: freeStarts, endOptions: endOptions, statusInfo: statusInfo, mergeMine: mergeMine, pruneLocal: pruneLocal, deptBookings: deptBookings, groupByWeek: groupByWeek, blockLabel: blockLabel };
})();
