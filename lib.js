// 화면 계산용 함수 (gas/Logic.js의 OPEN, CLOSE, STEP 사용)
var Lib = (function () {
  var pad = function (n) { return String(n).padStart(2, '0'); };

  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  function toUTC(s) { var p = s.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function fromUTC(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }

  function addDays(s, n) { var d = toUTC(s); d.setUTCDate(d.getUTCDate() + n); return fromUTC(d); }
  function mondayOf(s) { var wd = toUTC(s).getUTCDay(); return addDays(s, wd === 0 ? -6 : 1 - wd); }
  function weekDays(s) { var m = mondayOf(s), out = []; for (var i = 0; i < 7; i++) out.push(addDays(m, i)); return out; }

  function hm(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }

  function nowSeoul(date) {
    var parts = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date || new Date())
      .forEach(function (p) { parts[p.type] = p.value; });
    return { date: parts.year + '-' + parts.month + '-' + parts.day, min: +parts.hour * 60 + +parts.minute };
  }

  // bookings: 같은 회의실의 예약들
  function freeStarts(bookings, date, now) {
    if (date < now.date) return [];
    var day = bookings.filter(function (b) { return b.date === date; });
    var out = [];
    for (var m = OPEN; m < CLOSE; m += STEP) {
      if (date === now.date && m <= now.min) continue;
      if (day.some(function (b) { return b.start <= m && m < b.end; })) continue;
      out.push(m);
    }
    return out;
  }

  // bookings: 같은 회의실·같은 날의 예약들
  function endOptions(bookings, start) {
    var limit = CLOSE;
    bookings.forEach(function (b) { if (b.start > start && b.start < limit) limit = b.start; });
    var out = [];
    for (var m = start + STEP; m <= limit; m += STEP) out.push(m);
    return out;
  }

  function byTime(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.start - b.start; }

  function mergeMine(local, server, today) {
    var map = {};
    local.concat(server).forEach(function (x) { if (x.date >= today) map[x.id] = Object.assign({}, map[x.id], x); });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(byTime);
  }

  function pruneLocal(local, listedIds, from, to) {
    return local.filter(function (x) { return x.date < from || x.date > to || listedIds.indexOf(x.id) >= 0; });
  }

  return { ymd: ymd, addDays: addDays, mondayOf: mondayOf, weekDays: weekDays, hm: hm, nowSeoul: nowSeoul,
    freeStarts: freeStarts, endOptions: endOptions, mergeMine: mergeMine, pruneLocal: pruneLocal };
})();
