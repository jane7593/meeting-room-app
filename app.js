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
    room: ROOMS[0].id, // 항상 대회의실로 시작
    date: Lib.workday(Lib.nowSeoul().date), // 주말이면 다음 월요일
    items: [],       // 현재 주의 예약 (전체 회의실)
    todayItems: [],  // 오늘 예약 (상태 문구용)
    calOpen: false,
    mineView: 'me',  // 예약 탭: 'me' 내 예약 / 'dept' 우리 부서
    deptItems: null, // 우리 부서 목록용 예약 (불러오기 전 null)
    viewDept: null,  // 우리 부서 화면에서 고른 부서 (처음엔 마지막 예약 부서)
    busy: false,
  };

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function roomName(id) { var r = ROOMS.find(function (x) { return x.id === id; }); return r ? r.name : id; }
  function dateLabel(s) { var p = s.split('-'); return (+p[1]) + '월 ' + (+p[2]) + '일 (' + WD[new Date(+p[0], p[1] - 1, +p[2]).getDay()] + ')'; }
  function mineLocal() { return store.get('mr.mine', []); }
  function profile() { return store.get('mr.profile', { dept: '', name: '', pin: '' }); }
  function purposeText(b) { return b.purpose ? b.purpose + (b.title ? ' · ' + b.title : '') : (b.title || '(내용 없음)'); }
  function whoText(b) { return 'by ' + (b.dept ? b.dept + ' ' : '') + b.name; }
  function deptClass(b) { var i = DEPTS.indexOf(b.dept); return i >= 0 ? ' dept' + i : ''; }
  function opts(list, blank) { return (blank ? '<option value="">' + blank + '</option>' : '') + list.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join(''); }
  function ymdLabel(s) { var p = s.split('-'); return p[0] + '년 ' + (+p[1]) + '월'; }

  var toastTimer;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2500);
  }

  // ---------- 현황 ----------
  // 주별 예약 캐시 { 월요일: [예약…] }. 앱을 열면 지난번 내용을 먼저 보여 주고 뒤에서 최신으로 바꾼다.
  var weekCache = store.get('mr.weeks', {});

  // 캐시에 있는 주를 화면에 적용. 현재 주가 캐시에 있으면 true
  function applyCache() {
    var mon = Lib.mondayOf(state.date), today = Lib.nowSeoul().date, tw = weekCache[Lib.mondayOf(today)];
    if (!weekCache[mon]) return false;
    state.items = weekCache[mon];
    if (tw) state.todayItems = tw.filter(function (b) { return b.date === today; });
    return true;
  }

  function loadWeek() {
    if (applyCache()) renderStatus();
    // 지난주·이번 주·다음 주를 한 번에 받아 둔다
    var mon = Lib.mondayOf(state.date), from = Lib.addDays(mon, -7), to = Lib.addDays(mon, 13);
    var today = Lib.nowSeoul().date, inRange = today >= from && today <= to;
    return Promise.all([Api.list(from, to), inRange ? null : Api.list(today, today)]).then(function (rs) {
      var r = rs[0];
      if (!r.ok) { toast(r.error); return; }
      var groups = Lib.groupByWeek(r.items, from, to);
      Object.keys(groups).forEach(function (k) { weekCache[k] = groups[k]; });
      if (!inRange && rs[1] && rs[1].ok) weekCache[Lib.mondayOf(today)] = null; // 오늘이 범위 밖이면 오늘 목록만 따로
      // 캐시는 지금 보는 주 앞뒤 8주까지만 보관
      Object.keys(weekCache).forEach(function (k) { if (k < Lib.addDays(mon, -56) || k > Lib.addDays(mon, 56) || !weekCache[k]) delete weekCache[k]; });
      store.set('mr.weeks', weekCache);
      if (!inRange && rs[1] && rs[1].ok) state.todayItems = rs[1].items;
      var ids = r.items.map(function (x) { return x.id; });
      store.set('mr.mine', Lib.pruneLocal(mineLocal(), ids, from, to));
      if (applyCache()) renderStatus();
    });
  }

  function roomDay() {
    return state.items.filter(function (b) { return b.room === state.room && b.date === state.date; });
  }

  function renderStatus() {
    var other = ROOMS.find(function (r) { return r.id !== state.room; });
    $('roomBtn').textContent = roomName(state.room) + ' ⇄';
    $('roomBtn').setAttribute('aria-label', other.name + '로 바꾸기');
    document.body.classList.toggle('small-room', state.room !== ROOMS[0].id);

    var today = Lib.nowSeoul().date;
    $('days').innerHTML = Lib.weekDays(state.date).slice(0, 5).map(function (d) { // 월~금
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
      var h = Math.max((b.end - b.start) * PX - 2, 16);
      html += '<button class="block' + deptClass(b) + (mineIds.indexOf(b.id) >= 0 ? ' mine' : '') + (h < 44 ? ' short' : '') + (h < 26 ? ' tiny' : '') + '" data-id="' + esc(b.id) + '" style="top:' +
        (b.start - OPEN) * PX + 'px;height:' + h + 'px"><b class="bt">' + Lib.hm(b.start) + '–' + Lib.hm(b.end) +
        '</b><span class="bn">' + esc(b.name) + '</span><span class="bl">' + esc(Lib.blockLabel(b)) + '</span></button>';
    });
    tl.innerHTML = html;
  }

  // ---------- 예약 폼 (새 예약 / 수정) ----------
  var form = null; // { room, date, day: 같은 회의실·날짜의 다른 예약들, item: 수정 중인 예약 }

  function openForm(start) {
    showForm({ room: state.room, date: state.date, day: roomDay(), item: null }, start);
  }

  function openEdit(item) {
    Api.list(item.date, item.date).then(function (r) {
      if (!r.ok) { toast(r.error); return; }
      var day = r.items.filter(function (b) { return b.room === item.room && b.id !== item.id; });
      showForm({ room: item.room, date: item.date, day: day, item: item }, item.start);
    });
  }

  function showForm(ctx, start) {
    var now = Lib.nowSeoul(), free = Lib.freeStarts(ctx.day, ctx.date, now), rg = bookingRange(now.date);
    if (!free.length) {
      toast(ctx.date < rg.min ? '2주 전까지만 예약할 수 있습니다' : ctx.date > rg.max ? lateMessage(rg.max) : '이 날은 예약할 수 있는 시간이 없습니다');
      return;
    }
    if (free.indexOf(start) < 0) {
      // 오늘이면 지금 이후 첫 빈 시간, 없으면 첫 빈 시간
      var next = ctx.date === now.date ? free.find(function (m) { return m > now.min; }) : undefined;
      start = next !== undefined ? next : free[0];
    }
    form = ctx;
    var it = ctx.item, p = profile();
    var known = it && mineLocal().find(function (x) { return x.id === it.id; });
    $('formTitle').textContent = (it ? '예약 수정 · ' : '') + roomName(ctx.room) + ' · ' + dateLabel(ctx.date);
    setDept(it ? it.dept : (DEPTS.indexOf(p.dept) >= 0 ? p.dept : ''));
    $('fName').value = it ? it.name : p.name;
    setPurpose(it && it.purpose ? it.purpose : PURPOSES[0]);
    $('fTitle').value = it ? it.title : '';
    $('fPin').value = it ? (known ? known.pin : '') : p.pin;
    $('pinLabel').textContent = it ? '예약할 때 정한 숫자 4자리' : '취소용 숫자 4자리';
    $('repeatRow').hidden = !!it;
    $('fRepeat').value = '1';
    $('bookBtn').textContent = it ? '저장' : '예약';
    $('fStart').innerHTML = free.map(function (m) { return '<option value="' + m + '">' + Lib.hm(m) + '</option>'; }).join('');
    $('fStart').value = String(start);
    fillEnd(it ? it.end : start + 60);
    $('formDlg').showModal();
  }

  // 부서 선택 (직접 만든 드롭다운: 펼친 목록도 가운데 정렬)
  function setDept(v) {
    $('fDept').value = v;
    $('fDeptBtn').textContent = v || '선택';
    $('fDeptBtn').classList.toggle('placeholder', !v);
    $('fDeptList').innerHTML = DEPTS.map(function (d) {
      return '<button type="button" role="option" aria-selected="' + (d === v) + '" class="ddItem' + (d === v ? ' on' : '') + '" data-dept="' + esc(d) + '">' + esc(d) + '</button>';
    }).join('');
    toggleDept(false);
  }
  function toggleDept(open) {
    $('fDeptList').hidden = !open;
    $('fDeptBtn').setAttribute('aria-expanded', String(open));
  }

  function setPurpose(v) {
    $('fPurpose').value = v;
    $('fPurposeChips').innerHTML = PURPOSES.map(function (p) {
      var on = p === v;
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-purpose="' + esc(p) + '">' + esc(p) + '</button>';
    }).join('');
  }

  function fillEnd(prefer) {
    var s = +$('fStart').value, opts = Lib.endOptions(form.day, s);
    $('fEnd').innerHTML = opts.map(function (m) { return '<option value="' + m + '">' + Lib.hm(m) + '</option>'; }).join('');
    $('fEnd').value = String(opts.indexOf(prefer) >= 0 ? prefer : opts[opts.length - 1]);
  }

  function rememberMine(items, pin) {
    var ids = items.map(function (x) { return x.id; });
    var mine = mineLocal().filter(function (x) { return ids.indexOf(x.id) < 0; });
    items.forEach(function (x) { mine.push(Object.assign({}, x, { pin: pin })); });
    store.set('mr.mine', mine);
  }

  function submitBooking(ev) {
    ev.preventDefault();
    if (state.busy || !form) return;
    if (!$('fDept').value) { toast('부서를 선택하세요'); toggleDept(true); return; }
    var b = { start: +$('fStart').value, end: +$('fEnd').value, dept: $('fDept').value, name: $('fName').value,
      purpose: $('fPurpose').value, title: $('fTitle').value, pin: $('fPin').value };
    var call = form.item
      ? Api.update(Object.assign({ id: form.item.id }, b))
      : Api.create(Object.assign({ room: form.room, date: form.date, repeat: +$('fRepeat').value }, b));
    state.busy = true; $('bookBtn').disabled = true;
    call.then(function (r) {
      state.busy = false; $('bookBtn').disabled = false;
      if (!r.ok) { toast(r.error); return; }
      rememberMine(r.items || [r.item], b.pin);
      store.set('mr.profile', { dept: b.dept, name: b.name.trim(), pin: b.pin });
      $('formDlg').close();
      toast(form.item ? '수정되었습니다' : (r.items && r.items.length > 1 ? r.items.length + '건 예약되었습니다' : '예약되었습니다'));
      loadWeek(); if (state.tab === 'mine') refreshMine();
    });
  }

  // ---------- 예약 상세·취소 ----------
  var cancelTarget = null;
  function openInfo(item) {
    cancelTarget = item;
    $('infoTitle').textContent = purposeText(item);
    $('infoBody').textContent = roomName(item.room) + ' · ' + dateLabel(item.date) + ' ' + Lib.hm(item.start) + '–' + Lib.hm(item.end) + ' · ' + whoText(item);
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
      loadWeek(); if (state.tab === 'mine') refreshMine();
    });
  }

  // ---------- 내 예약 ----------
  function renderMine() {
    document.querySelectorAll('[data-mineview]').forEach(function (b) {
      var on = b.dataset.mineview === state.mineView;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
    });
    if (state.mineView === 'dept') { renderDept(); return; }
    var today = Lib.nowSeoul().date;
    var list = Lib.mergeMine(mineLocal(), [], today);
    $('mineList').innerHTML = list.length ? list.map(function (x) {
      return '<div class="card"><div><div class="when">' + dateLabel(x.date) + ' ' + Lib.hm(x.start) + '–' + Lib.hm(x.end) +
        '</div><div class="what">' + esc(roomName(x.room)) + ' · ' + esc(purposeText(x)) +
        '</div></div><button class="ghost" data-edit="' + esc(x.id) + '">수정</button><button class="ghost" data-cancel="' + esc(x.id) + '">취소</button></div>';
    }).join('') : '<p class="empty">예정된 내 예약이 없습니다</p>';
  }

  function renderDept() {
    if (state.viewDept === null) state.viewDept = DEPTS.indexOf(profile().dept) >= 0 ? profile().dept : '';
    var dept = state.viewDept;
    var picker = '<div class="chips deptpick" role="radiogroup" aria-label="부서 선택">' + DEPTS.map(function (d) {
      return '<button type="button" class="chip' + (d === dept ? ' on' : '') + '" role="radio" aria-checked="' + (d === dept) + '" data-viewdept="' + esc(d) + '">' + esc(d) + '</button>';
    }).join('') + '</div>';
    if (!dept) { $('mineList').innerHTML = picker + '<p class="empty">볼 부서를 고르세요</p>'; return; }
    if (!state.deptItems) { $('mineList').innerHTML = picker + '<p class="empty">불러오는 중…</p>'; return; }
    var list = Lib.deptBookings(state.deptItems, dept, Lib.nowSeoul().date);
    $('mineList').innerHTML = picker + '<p class="seghead">' + esc(dept) + ' 예약 ' + list.length + '건</p>' + (list.length ? list.map(function (x) {
      return '<div class="card"><div><div class="when">' + dateLabel(x.date) + ' ' + Lib.hm(x.start) + '–' + Lib.hm(x.end) +
        '</div><div class="what">' + esc(roomName(x.room)) + ' · ' + esc(purposeText(x)) + ' · ' + esc(whoText(x)) + '</div></div></div>';
    }).join('') : '<p class="empty">예정된 ' + esc(dept) + ' 예약이 없습니다</p>');
  }

  function loadDept() {
    var today = Lib.nowSeoul().date;
    Api.list(today, bookingRange(today).max).then(function (r) {
      if (!r.ok) { toast(r.error); return; }
      state.deptItems = r.items;
      if (state.tab === 'mine' && state.mineView === 'dept') renderMine();
    });
  }

  function refreshMine() {
    if (state.mineView === 'dept') { state.deptItems = null; renderMine(); loadDept(); return; }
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
          var off = Lib.isWeekend(d);
          var cls = 'md' + (d === state.date ? ' on' : '') + (d === today ? ' today' : '') + (d < today ? ' mpast' : '') + (off ? ' mwe' : '');
          return '<button class="' + cls + '" data-date="' + d + '"' + (off ? ' disabled' : '') + '>' + (+d.slice(8)) + '</button>';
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
    var b = e.target.closest('[data-date]'); if (!b || b.disabled) return;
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
  $('roomBtn').addEventListener('click', function () {
    state.room = ROOMS.find(function (r) { return r.id !== state.room; }).id;
    renderStatus();
  });
  $('days').addEventListener('click', function (e) { var b = e.target.closest('[data-date]'); if (b) { state.date = b.dataset.date; renderStatus(); } });
  $('prevWeek').addEventListener('click', function () { state.date = Lib.addDays(state.date, -7); loadWeek(); });
  $('nextWeek').addEventListener('click', function () { state.date = Lib.addDays(state.date, 7); loadWeek(); });
  $('newBtn').addEventListener('click', function () { openForm(-1); });
  $('timeline').addEventListener('click', function (e) {
    var blk = e.target.closest('[data-id]');
    if (blk) { var it = state.items.find(function (x) { return x.id === blk.dataset.id; }); if (it) openInfo(it); return; }
    var y = e.clientY - $('timeline').getBoundingClientRect().top;
    var m = OPEN + Math.floor(y / PX / 30) * 30;
    openForm(m);
  });
  $('mineList').addEventListener('click', function (e) {
    var c = e.target.closest('[data-viewdept]'); if (c) { state.viewDept = c.dataset.viewdept; renderMine(); }
  });
  document.querySelector('.seg').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mineview]'); if (!b || b.dataset.mineview === state.mineView) return;
    state.mineView = b.dataset.mineview;
    refreshMine();
  });
  $('fDeptBtn').addEventListener('click', function () { toggleDept($('fDeptList').hidden); });
  $('fDeptList').addEventListener('click', function (e) {
    var it = e.target.closest('[data-dept]'); if (it) { setDept(it.dataset.dept); $('fDeptBtn').focus(); }
  });
  $('formDlg').addEventListener('click', function (e) { if (!e.target.closest('.dd')) toggleDept(false); });
  $('formDlg').addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('fDeptList').hidden) { e.preventDefault(); toggleDept(false); $('fDeptBtn').focus(); }
  });
  $('fPurposeChips').addEventListener('click', function (e) {
    var c = e.target.closest('[data-purpose]'); if (c) setPurpose(c.dataset.purpose);
  });
  $('fStart').addEventListener('change', function () { fillEnd(+$('fStart').value + 60); });
  $('bookForm').addEventListener('submit', submitBooking);
  $('cancelForm').addEventListener('submit', submitCancel);
  $('editBtn').addEventListener('click', function () {
    if (!cancelTarget) return;
    var it = cancelTarget; $('infoDlg').close(); openEdit(it);
  });
  $('mineList').addEventListener('click', function (e) {
    var ed = e.target.closest('[data-edit]');
    if (ed) { var it = mineLocal().find(function (x) { return x.id === ed.dataset.edit; }); if (it) openEdit(it); return; }
    var b = e.target.closest('[data-cancel]'); if (!b) return;
    var item = mineLocal().find(function (x) { return x.id === b.dataset.cancel; });
    if (!item) return;
    if (!item.pin) { openInfo(item); return; }
    b.disabled = true;
    doCancel(item, item.pin).then(function (done) { b.disabled = false; if (done) renderMine(); });
  });
  document.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', function () { b.closest('dialog').close(); }); });

  setTab('status');
})();
