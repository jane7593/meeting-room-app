// 회의실 예약 앱 화면
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var PX = 1.2; // 1분당 픽셀
  var WD = ['일', '월', '화', '수', '목', '금', '토'];

  var store = {
    get: function (k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } },
    set: function (k, v) { localStorage.setItem(k, JSON.stringify(v)); },
  };

  var state = {
    tab: 'status',
    room: store.get('mr.room', ROOMS[0].id),
    date: Lib.nowSeoul().date,
    items: [],       // 현재 주의 예약 (전체 회의실)
    todayItems: [],  // 오늘 예약 (상태 문구용)
    calOpen: false,
    busy: false,
  };
  if (!ROOMS.some(function (r) { return r.id === state.room; })) state.room = ROOMS[0].id;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function roomName(id) { var r = ROOMS.find(function (x) { return x.id === id; }); return r ? r.name : id; }
  function dateLabel(s) { var p = s.split('-'); return (+p[1]) + '월 ' + (+p[2]) + '일 (' + WD[new Date(+p[0], p[1] - 1, +p[2]).getDay()] + ')'; }
  function mineLocal() { return store.get('mr.mine', []); }
  function profile() { return store.get('mr.profile', { name: '', pin: '' }); }
  function ymdLabel(s) { var p = s.split('-'); return p[0] + '년 ' + (+p[1]) + '월'; }

  var toastTimer;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2500);
  }

  // ---------- 현황 ----------
  function loadWeek() {
    var days = Lib.weekDays(state.date), from = days[0], to = days[6];
    var today = Lib.nowSeoul().date, inWeek = today >= from && today <= to;
    return Promise.all([Api.list(from, to), inWeek ? null : Api.list(today, today)]).then(function (rs) {
      var r = rs[0];
      if (!r.ok) { toast(r.error); return; }
      state.items = r.items;
      state.todayItems = inWeek ? r.items.filter(function (b) { return b.date === today; }) : (rs[1] && rs[1].ok ? rs[1].items : []);
      var ids = r.items.map(function (x) { return x.id; });
      store.set('mr.mine', Lib.pruneLocal(mineLocal(), ids, from, to));
      renderStatus();
    });
  }

  function roomDay() {
    return state.items.filter(function (b) { return b.room === state.room && b.date === state.date; });
  }

  function renderStatus() {
    $('rooms').innerHTML = ROOMS.map(function (r) {
      return '<button class="room' + (r.id === state.room ? ' on' : '') + '" data-room="' + r.id + '">' + esc(r.name) + '</button>';
    }).join('');

    var today = Lib.nowSeoul().date;
    $('days').innerHTML = Lib.weekDays(state.date).map(function (d) {
      var has = state.items.some(function (b) { return b.room === state.room && b.date === d; });
      var cls = 'day' + (d === state.date ? ' on' : '') + (d === today ? ' today' : '') + (has ? ' has' : '');
      var p = d.split('-');
      return '<button class="' + cls + '" data-date="' + d + '"><small>' + WD[new Date(+p[0], p[1] - 1, +p[2]).getDay()] +
        '</small><b>' + (+p[2]) + '</b><i></i></button>';
    }).join('');

    $('dayLabel').textContent = dateLabel(state.date);
    $('monthLabel').textContent = ymdLabel(state.date);
    var now = Lib.nowSeoul();
    var todayRoom = state.todayItems.filter(function (b) { return b.room === state.room; });
    var st = Lib.statusInfo(todayRoom, now.min);
    $('statusMain').textContent = st.main;
    $('statusSub').textContent = st.sub;
    $('statusSub').hidden = !st.sub;
    $('status').className = 'status ' + st.kind;
    if (state.calOpen) renderMonths();
    $('newBtn').disabled = Lib.freeStarts(roomDay(), state.date, now).length === 0;

    var tl = $('timeline'), html = '';
    tl.style.height = (CLOSE - OPEN) * PX + 'px';
    for (var m = OPEN; m < CLOSE; m += 60) html += '<div class="hour" style="top:' + (m - OPEN) * PX + 'px"><span>' + Lib.hm(m) + '</span></div>';
    var pastEnd = state.date < now.date ? CLOSE : state.date === now.date ? Math.min(Math.max(now.min, OPEN), CLOSE) : OPEN;
    if (pastEnd > OPEN) html += '<div class="past" style="height:' + (pastEnd - OPEN) * PX + 'px"></div>';
    html += '<div class="lunchband" style="top:' + (LUNCH[0] - OPEN) * PX + 'px;height:' + (LUNCH[1] - LUNCH[0]) * PX + 'px">점심 시간</div>';
    var mineIds = mineLocal().map(function (x) { return x.id; });
    roomDay().forEach(function (b) {
      html += '<button class="block' + (mineIds.indexOf(b.id) >= 0 ? ' mine' : '') + '" data-id="' + esc(b.id) + '" style="top:' +
        (b.start - OPEN) * PX + 'px;height:' + Math.max((b.end - b.start) * PX - 2, 16) + 'px"><b>' + Lib.hm(b.start) + '–' + Lib.hm(b.end) +
        '</b> · ' + esc(b.title || '(내용 없음)') + ' · ' + esc(b.name) + '</button>';
    });
    tl.innerHTML = html;
  }

  // ---------- 예약 폼 ----------
  function openForm(start) {
    var free = Lib.freeStarts(roomDay(), state.date, Lib.nowSeoul());
    if (!free.length) { toast('이 날은 예약할 수 있는 시간이 없습니다'); return; }
    if (free.indexOf(start) < 0) start = free[0];
    var p = profile();
    $('formTitle').textContent = roomName(state.room) + ' · ' + dateLabel(state.date);
    $('fName').value = p.name; $('fPin').value = p.pin; $('fTitle').value = '';
    $('fStart').innerHTML = free.map(function (m) { return '<option value="' + m + '">' + Lib.hm(m) + '</option>'; }).join('');
    $('fStart').value = String(start);
    fillEnd(start + 60);
    $('formDlg').showModal();
  }

  function fillEnd(prefer) {
    var s = +$('fStart').value, opts = Lib.endOptions(roomDay(), s);
    $('fEnd').innerHTML = opts.map(function (m) { return '<option value="' + m + '">' + Lib.hm(m) + '</option>'; }).join('');
    $('fEnd').value = String(opts.indexOf(prefer) >= 0 ? prefer : opts[opts.length - 1]);
  }

  function submitBooking(ev) {
    ev.preventDefault();
    if (state.busy) return;
    var b = { room: state.room, date: state.date, start: +$('fStart').value, end: +$('fEnd').value,
      title: $('fTitle').value, name: $('fName').value, pin: $('fPin').value };
    state.busy = true; $('bookBtn').disabled = true;
    Api.create(b).then(function (r) {
      state.busy = false; $('bookBtn').disabled = false;
      if (!r.ok) { toast(r.error); return loadWeek(); }
      var mine = mineLocal(); mine.push(Object.assign({}, r.item, { pin: b.pin })); store.set('mr.mine', mine);
      store.set('mr.profile', { name: b.name.trim(), pin: b.pin });
      $('formDlg').close();
      toast('예약되었습니다');
      return loadWeek();
    });
  }

  // ---------- 예약 상세·취소 ----------
  var cancelTarget = null;
  function openInfo(item) {
    cancelTarget = item;
    $('infoTitle').textContent = item.title || '(내용 없음)';
    $('infoBody').textContent = roomName(item.room) + ' · ' + dateLabel(item.date) + ' ' + Lib.hm(item.start) + '–' + Lib.hm(item.end) + ' · ' + item.name;
    var known = mineLocal().find(function (x) { return x.id === item.id; });
    $('cPin').value = known && known.pin ? known.pin : '';
    $('infoDlg').showModal();
  }

  function doCancel(item, pin) {
    return Api.cancel(item.id, pin).then(function (r) {
      if (!r.ok && r.error !== '이미 취소된 예약입니다') { toast(r.error); return false; }
      var drop = function (x) { return x.id !== item.id; };
      store.set('mr.mine', mineLocal().filter(drop));
      toast(r.ok ? '취소되었습니다' : r.error);
      return true;
    });
  }

  function submitCancel(ev) {
    ev.preventDefault();
    if (!cancelTarget) return;
    doCancel(cancelTarget, $('cPin').value).then(function (done) {
      if (!done) return;
      $('infoDlg').close();
      loadWeek(); if (state.tab === 'mine') renderMine();
    });
  }

  // ---------- 내 예약 ----------
  function renderMine() {
    var today = Lib.nowSeoul().date;
    var list = Lib.mergeMine(mineLocal(), [], today);
    $('mineList').innerHTML = list.length ? list.map(function (x) {
      return '<div class="card"><div><div class="when">' + dateLabel(x.date) + ' ' + Lib.hm(x.start) + '–' + Lib.hm(x.end) +
        '</div><div class="what">' + esc(roomName(x.room)) + ' · ' + esc(x.title || '(내용 없음)') + ' · ' + esc(x.name) +
        '</div></div><button class="ghost" data-cancel="' + esc(x.id) + '">취소</button></div>';
    }).join('') : '<p class="empty">예정된 내 예약이 없습니다</p>';
  }

  function refreshMine() {
    renderMine();
    var today = Lib.nowSeoul().date;
    var future = Lib.mergeMine(mineLocal(), [], today);
    if (!future.length) return;
    var to = future[future.length - 1].date;
    Api.list(today, to).then(function (r) {
      if (!r.ok) return;
      var ids = r.items.map(function (x) { return x.id; });
      store.set('mr.mine', Lib.pruneLocal(mineLocal(), ids, today, to));
      renderMine();
    });
  }

  // ---------- 달력 (날짜 줄을 아래로 끌면 펼침) ----------
  function renderMonths() {
    var today = Lib.nowSeoul().date, html = '';
    for (var i = -3; i <= 12; i++) {
      var first = Lib.addMonths(today, i);
      html += '<div class="mon" data-month="' + first.slice(0, 7) + '"><div class="mtitle">' + ymdLabel(first) + '</div><div class="mgrid">' +
        Lib.monthGrid(first).map(function (d) {
          if (!d) return '<span></span>';
          var cls = 'md' + (d === state.date ? ' on' : '') + (d === today ? ' today' : '') + (d < today ? ' mpast' : '');
          return '<button class="' + cls + '" data-date="' + d + '">' + (+d.slice(8)) + '</button>';
        }).join('') + '</div></div>';
    }
    $('months').innerHTML = html;
  }

  function setCal(open) {
    state.calOpen = open;
    $('cal').classList.toggle('open', open);
    $('month').hidden = !open;
    $('week').hidden = open;
    $('monthLabel').hidden = open;
    $('calHandle').setAttribute('aria-expanded', String(open));
    $('calHandle').setAttribute('aria-label', open ? '달력 접기' : '달력 펼치기');
    if (open) {
      renderMonths();
      var cur = $('months').querySelector('[data-month="' + state.date.slice(0, 7) + '"]');
      if (cur) $('months').scrollTop = cur.offsetTop - $('months').offsetTop;
    }
  }

  var drag = null, dragged = false;
  function onDown(e) {
    if (state.calOpen && !e.target.closest('#calHandle')) return; // 펼친 상태에서는 손잡이로만 접기
    drag = { y: e.clientY }; dragged = false;
  }
  function onMove(e) {
    if (!drag) return;
    var dy = e.clientY - drag.y;
    if (!state.calOpen && dy > 30) { dragged = true; drag = null; setCal(true); }
    else if (state.calOpen && dy < -30) { dragged = true; drag = null; setCal(false); }
  }
  $('cal').addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', function () { drag = null; });
  $('cal').addEventListener('click', function (e) { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
  $('calHandle').addEventListener('click', function () { setCal(!state.calOpen); });
  $('months').addEventListener('click', function (e) {
    var b = e.target.closest('[data-date]'); if (!b) return;
    var sameWeek = Lib.mondayOf(b.dataset.date) === Lib.mondayOf(state.date);
    state.date = b.dataset.date;
    setCal(false);
    if (sameWeek) renderStatus(); else loadWeek();
  });

  // ---------- 탭·이벤트 ----------
  function setTab(tab) {
    state.tab = tab;
    $('view-status').hidden = tab !== 'status';
    $('view-mine').hidden = tab !== 'mine';
    document.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
    if (tab === 'mine') refreshMine();
    else loadWeek();
  }

  document.querySelector('.tabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
  $('rooms').addEventListener('click', function (e) {
    var b = e.target.closest('[data-room]'); if (!b) return;
    state.room = b.dataset.room; store.set('mr.room', state.room); renderStatus();
  });
  $('days').addEventListener('click', function (e) { var b = e.target.closest('[data-date]'); if (b) { state.date = b.dataset.date; renderStatus(); } });
  $('prevWeek').addEventListener('click', function () { state.date = Lib.addDays(state.date, -7); loadWeek(); });
  $('nextWeek').addEventListener('click', function () { state.date = Lib.addDays(state.date, 7); loadWeek(); });
  $('todayBtn').addEventListener('click', function () { state.date = Lib.nowSeoul().date; loadWeek(); });
  $('newBtn').addEventListener('click', function () { openForm(-1); });
  $('timeline').addEventListener('click', function (e) {
    var blk = e.target.closest('[data-id]');
    if (blk) { var it = state.items.find(function (x) { return x.id === blk.dataset.id; }); if (it) openInfo(it); return; }
    var y = e.clientY - $('timeline').getBoundingClientRect().top;
    var m = OPEN + Math.floor(y / PX / STEP) * STEP;
    openForm(m);
  });
  $('fStart').addEventListener('change', function () { fillEnd(+$('fStart').value + 60); });
  $('bookForm').addEventListener('submit', submitBooking);
  $('cancelForm').addEventListener('submit', submitCancel);
  $('mineList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cancel]'); if (!b) return;
    var item = mineLocal().find(function (x) { return x.id === b.dataset.cancel; });
    if (!item) return;
    if (!item.pin) { openInfo(item); return; }
    b.disabled = true;
    doCancel(item, item.pin).then(function (done) { b.disabled = false; if (done) renderMine(); });
  });
  document.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', function () { b.closest('dialog').close(); }); });

  var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  $('installLink').hidden = standalone;

  setTab('status');
})();
