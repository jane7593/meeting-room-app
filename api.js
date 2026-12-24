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
      cancel: function (id, pin) { return post({ action: 'cancel', id: id, pin: pin }); },
      mine: function (name, pin) { return post({ action: 'mine', name: name, pin: pin }); },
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
        var err = validateBooking(b, db, Lib.nowSeoul());
        if (err) return reply({ ok: false, error: err });
        var row = { id: 'mock-' + ++seq, room: b.room, date: b.date, start: +b.start, end: +b.end,
          title: String(b.title || '').trim(), name: String(b.name).trim(), pin: String(b.pin) };
        db.push(row);
        return reply({ ok: true, item: view(row) });
      },
      cancel: function (id, pin) {
        var i = db.findIndex(function (r) { return r.id === id; });
        if (i < 0) return reply({ ok: false, error: '이미 취소된 예약입니다' });
        if (db[i].pin !== String(pin)) return reply({ ok: false, error: '숫자가 맞지 않습니다' });
        db.splice(i, 1);
        return reply({ ok: true });
      },
      mine: function (name, pin) {
        var today = Lib.nowSeoul().date;
        return reply({ ok: true, items: db.filter(function (r) {
          return r.name === name.trim() && r.pin === String(pin) && r.date >= today;
        }).map(view) });
      },
    };
  }

  return window.API_URL ? real() : mock();
})();
