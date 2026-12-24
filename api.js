// 서버(Apps Script) 호출. API_URL이 비어 있으면 메모리 연습 모드.
var Api = (function () {
  var FAIL = { ok: false, error: '연결에 실패했습니다. 잠시 후 다시 시도하세요' };

  function real() {
    var url = window.API_URL;
    var post = function (body) {
      return fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json(); }).catch(function () { return FAIL; });
    };
    return {
      list: function (from, to) {
        return fetch(url + '?action=list&from=' + from + '&to=' + to)
          .then(function (r) { return r.json(); }).catch(function () { return FAIL; });
      },
      create: function (b) { return post(Object.assign({ action: 'create' }, b)); },
      update: function (b) { return post(Object.assign({ action: 'update' }, b)); },
      cancel: function (id, pin) { return post({ action: 'cancel', id: id, pin: pin }); },
    };
  }

  function mock() {
    var db = [], seq = 0;
    var view = function (r) { return publicView(r); };
    var reply = function (x) { return Promise.resolve(JSON.parse(JSON.stringify(x))); };
    return {
      list: function (from, to) {
        return reply({ ok: true, items: db.filter(function (r) { return r.date >= from && r.date <= to; }).map(view) });
      },
      create: function (b) {
        var n = b.repeat === undefined ? 1 : +b.repeat, dates = repeatDates(b.date, n), now = Lib.nowSeoul();
        if (!(n >= 1 && n <= 4)) return reply({ ok: false, error: '반복은 최대 4주까지 가능합니다' });
        for (var i = 0; i < dates.length; i++) {
          var err = validateBooking(Object.assign({}, b, { date: dates[i] }), db, now);
          if (err) return reply({ ok: false, error: n > 1 ? (+dates[i].slice(5, 7)) + '/' + (+dates[i].slice(8)) + ': ' + err : err });
        }
        var items = dates.map(function (d) {
          var row = { id: 'mock-' + ++seq, room: b.room, date: d, start: +b.start, end: +b.end, title: String(b.title || '').trim(),
            name: String(b.name).trim(), pin: String(b.pin), dept: b.dept, purpose: b.purpose };
          db.push(row);
          return view(row);
        });
        return reply({ ok: true, item: items[0], items: items });
      },
      update: function (b) {
        var row = db.find(function (r) { return r.id === b.id; });
        if (!row) return reply({ ok: false, error: '이미 취소된 예약입니다' });
        if (row.pin !== String(b.pin)) return reply({ ok: false, error: '숫자가 맞지 않습니다' });
        var cand = Object.assign({}, b, { room: row.room, date: row.date });
        var err = validateBooking(cand, db.filter(function (r) { return r.id !== b.id; }), Lib.nowSeoul());
        if (err) return reply({ ok: false, error: err });
        Object.assign(row, { start: +b.start, end: +b.end, title: String(b.title || '').trim(), name: String(b.name).trim(), dept: b.dept, purpose: b.purpose });
        return reply({ ok: true, item: view(row) });
      },
      cancel: function (id, pin) {
        var i = db.findIndex(function (r) { return r.id === id; });
        if (i < 0) return reply({ ok: false, error: '이미 취소된 예약입니다' });
        if (db[i].pin !== String(pin)) return reply({ ok: false, error: '숫자가 맞지 않습니다' });
        db.splice(i, 1);
        return reply({ ok: true });
      },
    };
  }

  return window.API_URL ? real() : mock();
})();
