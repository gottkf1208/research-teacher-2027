/* 연구하는 교사되기 2027 · 강사 페이지 (일정 조율 · 강의자료 · 강사 공지 · 내 정보) */
(function () {
  'use strict';
  var CFG = window.SITE_CONFIG || {}, API = (CFG.API_URL || '').trim(), API2 = (CFG.API_FALLBACK || '').trim();
  var DEMO = /[?&]demo/.test(location.search) || !API;
  var KEY = 'snu27_teacher';
  var D = null, L = {}, UI = null, VIEW = {}, TERM = null;
  var H = null, TAB = 'sched', MAT = { open: null, mode: 'file' };
  var TABS = [['sched', '일정 조율'], ['mat', '강의자료'], ['notice', '강사 공지'], ['info', '내 정보']];

  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg, ms) { var t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, ms || 2800); }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function save(v) { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch (e) {} }

  function post(base, action, data) {
    return fetch(base, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: action, data: data }) })
      .then(function (r) { return r.text(); }).then(function (t) { try { return JSON.parse(t); } catch (e) { throw new Error('busy'); } });
  }
  function api(action, data) {
    if (DEMO) return demoApi(action, data);
    return post(API, action, data).catch(function (e) { if (!API2) throw e; return post(API2, action, data); });
  }

  // ───────── 표시 도우미 ─────────
  function md(date) { var m = String(date).match(/\d+-(\d+)-(\d+)/); return m ? +m[1] + '.' + +m[2] + '.' : date; }
  function dayText(term, d) { var x = D.days[term][d]; return (d + 1) + '일차 ' + md(x.date) + '(' + x.dow + ')'; }
  function slotText(p) { return dayText(p.term, p.day) + ' ' + p.start + '~' + p.end; }
  function title(l) { return String(l.title).replace(/^\[실습\]\s*/, ''); }
  function sir(name) { return name ? name + ' 강사님' : '강사 미정'; }
  function person(name) { return D.people.filter(function (p) { return p.name === name; })[0] || null; }
  var ST = { none: '미응답', ok: '그대로 가능', adjust: '조정 요청' };

  // ───────── 로그인 ─────────
  function renderLogin(err) {
    $('#who').textContent = ''; $('#logout').hidden = true;
    $('#app').innerHTML = '<form class="login" id="lf"><img src="../assets/img/qk-teacher.webp" alt="">' +
      '<h1>강사 로그인</h1><p>운영팀이 보내 드린 링크로 들어오시면 바로 열려요.<br>링크가 없다면 이름과 접속 코드를 넣어 주세요.</p>' +
      '<label for="ln">이름</label><input id="ln" autocomplete="name" placeholder="홍길동">' +
      '<label for="lk">접속 코드</label><input id="lk" autocomplete="off" autocapitalize="none" placeholder="운영팀이 보내 드린 8자리 코드">' +
      '<p class="err" id="le">' + esc(err || '') + '</p><button class="btn" type="submit">들어가기</button></form>';
    $('#lf').onsubmit = function (e) {
      e.preventDefault();
      var name = $('#ln').value.trim(), key = $('#lk').value.trim();
      if (!name || !key) { $('#le').textContent = '이름과 접속 코드를 모두 넣어 주세요.'; return; }
      enter({ name: name, key: key }, this.querySelector('button'));
    };
  }
  function enter(cred, btn) {
    if (btn) btn.disabled = true; else $('#app').innerHTML = '<div class="loading">불러오는 중…</div>';
    api('teacherLogin', cred).then(function (r) {
      if (!r.ok) { save(null); return renderLogin(r.error); }
      save({ key: cred.key }); boot(r);
    }).catch(function () { renderLogin('지금 연결이 원활하지 않아요. 잠시 뒤 다시 시도해 주세요.'); });
  }

  // ───────── 화면 ─────────
  function boot(r) {
    D = r; L = SC.byId(D.lecs);
    var my = D.my || {}, items = {};
    D.lecs.forEach(function (l) {
      if (l.name !== D.me && !l.all) return;
      var it = (my.items || {})[l.id];
      items[l.id] = it ? { ok: it.ok !== false, wishes: (it.wishes || []).slice() } : { ok: null, wishes: [] };
    });
    UI = { items: items, avail: {}, reason: my.reason || '', note: my.note || '', assist: {}, dirty: false };
    (my.assist || []).forEach(function (k) { UI.assist[k] = true; });
    Object.keys(D.days).forEach(function (t) { D.days[t].forEach(function (x, i) { UI.avail[t + ':' + i] = (my.avail || {})[t + ':' + i] || '00000'; }); });
    TERM = TERM || Object.keys(D.days)[0];
    $('#who').textContent = sir(D.me); $('#logout').hidden = false;
    $('#mail').textContent = D.mail || ''; $('#mail').href = 'mailto:' + (D.mail || '');
    render();
    if (!H) loadHub();
  }
  function myLecs() { return D.lecs.filter(function (l) { return l.name === D.me; }); }
  function joinLecs() { return D.lecs.filter(function (l) { return l.all && l.name !== D.me; }); }
  function myStatus() {
    if (D.state === 'final') return 'final';
    return SC.statusOf(D.my, D.mine);
  }

  // ───────── 탭 ─────────
  function loadHub() {
    api('teacherHub', { key: load().key }).then(function (r) { if (!r.ok) return; H = r; if (TAB === 'sched') drawTabs(); else render(); }).catch(function () {});
  }
  function tabsHtml() {
    var todo = { sched: myStatus() === 'none', mat: H && !H.mats.length, info: H && !H.info.at };
    return TABS.map(function (t) { return '<button type="button" class="' + (t[0] === TAB ? 'on' : '') + '" data-t="' + t[0] + '">' + t[1] + (todo[t[0]] ? '<i title="아직 하지 않았어요"></i>' : '') + '</button>'; }).join('');
  }
  function drawTabs() {
    var n = $('#tnav'); if (!n) return;
    n.innerHTML = tabsHtml();
    $$('button', n).forEach(function (b) { b.onclick = function () { TAB = b.dataset.t; MAT.open = null; render(); window.scrollTo(0, 0); }; });
  }
  function render() {
    if (TAB === 'sched') return renderSched();
    var b = $('.bar'); if (b) b.remove();
    $('#app').innerHTML = '<nav class="tnav" id="tnav"></nav><div id="view">' + (H ? '' : '<div class="loading">불러오는 중…</div>') + '</div>';
    drawTabs();
    if (H) ({ mat: drawMat, notice: drawNotice, info: drawInfo })[TAB]();
  }

  function renderSched() {
    var st = myStatus(), fin = D.state === 'final';
    var h = '<nav class="tnav" id="tnav"></nav><section class="hello"><img src="../assets/img/qk-teacher.webp" alt=""><div><h1>' + esc(D.me) + ' 강사님, 반갑습니다 : )</h1>' +
      '<p>' + (fin ? '강사 일정이 최종 확정됐어요. 아래에서 내 강의 시간을 확인해 주세요.' : '기존 일정표대로 가능한지 알려 주세요. 어려운 시간이 있으면 옮기고 싶은 자리와 이유를 함께 적어 주시면 돼요.') + '</p><div class="meta">' +
      '<span class="pill ' + st + '">' + (fin ? '최종 확정 ' + esc(D.finalAt) : st === 'none' ? '아직 응답 전' : '내 응답: ' + ST[st] + (D.my && D.my.at ? ' · ' + esc(D.my.at) : '')) + '</span>' +
      (!fin && D.due ? '<span class="pill">응답 기한 ' + esc(D.due) + '</span>' : '') + '</div></div></section>' +
      (D.notice ? '<div class="notice">' + esc(D.notice) + '</div>' : '');
    if (fin) h += finalSec();
    else h += asksSec() + '<section class="sec" id="s1"></section><section class="sec" id="s2"></section><section class="sec" id="s3" hidden></section><section class="sec" id="s4"></section><section class="sec" id="sa"></section>';
    h += '<section class="sec" id="s5"></section>';
    $('#app').innerHTML = h;
    drawTabs();
    if (!fin) { drawLecs(); drawAvail(); drawWish(); drawReason(); drawAssist(); drawBar(); bindAsks(); }
    else { var b = $('.bar'); if (b) b.remove(); }
    drawAll();
  }

  // ① 내 강의
  function drawLecs() {
    var P = SC.place(D.base, D.lecs);
    var row = function (l, join) {
      var it = UI.items[l.id], p = P[l.id];
      return '<div class="lec ' + (it.ok === true ? 'ok' : it.ok === false ? 'adjust' : '') + '" data-id="' + esc(l.id) + '"><div><div class="when"><span class="term">' + esc(l.term) + '</span>' + esc(slotText(p)) + '<small>' + l.hours + '시간</small></div>' +
        '<h3>' + esc(title(l)) + (join ? '<span class="tag">강사진 함께 참여</span>' : /^\[실습\]/.test(l.title) ? '<span class="tag">실습</span>' : /강의\s*\+.*실습/.test(l.title) ? '<span class="tag">강의+실습</span>' : '') + '</h3></div>' +
        '<div class="seg"><button type="button" class="yes' + (it.ok === true ? ' on' : '') + '" data-v="1">' + (join ? '참석 가능해요' : '그대로 가능해요') + '</button><button type="button" class="no' + (it.ok === false ? ' on' : '') + '" data-v="0">' + (join ? '참석이 어려워요' : '조정이 필요해요') + '</button></div></div>';
    };
    $('#s1').innerHTML = '<h2><i>1</i>내 강의 시간 확인</h2><p class="lead">기수마다 강의 시간이 있어요. 강의별로 가능한지 눌러 주세요.</p>' +
      myLecs().map(function (l) { return row(l, false); }).join('') + joinLecs().map(function (l) { return row(l, true); }).join('');
    $$('#s1 .lec').forEach(function (el) {
      $$('.seg button', el).forEach(function (b) {
        b.onclick = function () {
          var it = UI.items[el.dataset.id]; it.ok = b.dataset.v === '1'; if (it.ok) it.wishes = [];
          UI.dirty = true; drawLecs(); drawWish(); drawReason(); drawBar();
        };
      });
    });
  }

  // ② 가능한 시간
  function drawAvail() {
    var P = SC.place(D.base, D.lecs), terms = Object.keys(D.days), mine = {};
    myLecs().concat(joinLecs()).forEach(function (l) { var p = P[l.id], from = (p.s - SC.START) / 60; for (var k = 0; k < p.hours; k++) mine[p.term + ':' + p.day + ':' + (from + k)] = 1; });
    var h = '<h2><i>2</i>가능한 시간 표시</h2><p class="lead">연수 6일의 시간 칸이에요. 칸을 누를 때마다 가능 → 어려움 → 불가로 바뀌어요. 날짜를 누르면 그날 전체가 바뀌어요. 다른 강사님과 시간을 맞출 때 쓰여요.</p><div class="av-scroll"><div class="av"><div></div>' +
      terms.map(function (t) { return '<div class="term-hd">' + esc(t) + '</div>'; }).join('') + '<div></div>' +
      terms.map(function (t) { return D.days[t].map(function (x, i) { return '<button type="button" class="day-hd hd" data-k="' + esc(t + ':' + i) + '"><b>' + esc(md(x.date)) + '<span>(' + esc(x.dow) + ')</span></b><small>' + (i + 1) + '일차</small></button>'; }).join(''); }).join('');
    for (var k = 0; k < 5; k++) {
      h += '<div class="tm">' + (13 + k) + ':00</div>' + terms.map(function (t) {
        return D.days[t].map(function (x, i) {
          var s = +UI.avail[t + ':' + i].charAt(k);
          return '<button type="button" class="cell s' + s + (mine[t + ':' + i + ':' + k] ? ' mine' : '') + '" data-k="' + esc(t + ':' + i) + '" data-h="' + k + '" aria-label="' + esc(md(x.date) + ' ' + (13 + k) + '시 ' + ['가능', '어려움', '불가'][s]) + '">' + ['가능', '어려움', '불가'][s] + '</button>';
        }).join('');
      }).join('');
    }
    h += '</div></div><div class="legend"><span><i class="l0"></i>가능</span><span><i class="l1"></i>가능하지만 어려움</span><span><i class="l2"></i>불가</span></div>';
    $('#s2').innerHTML = h;
    var after = function () { UI.dirty = true; drawAvail(); drawWish(); drawBar(); };
    $$('#s2 .cell').forEach(function (c) {
      c.onclick = function () { var k = c.dataset.k, i = +c.dataset.h, s = UI.avail[k]; UI.avail[k] = s.slice(0, i) + ((+s.charAt(i) + 1) % 3) + s.slice(i + 1); after(); };
    });
    $$('#s2 .day-hd').forEach(function (b) {
      b.onclick = function () { var k = b.dataset.k, s = UI.avail[k], all = /^(.)\1{4}$/.test(s) ? +s.charAt(0) : -1, n = all < 0 ? 2 : (all + 1) % 3; UI.avail[k] = new Array(6).join(String(n)); after(); };
    });
  }

  // ③ 옮기고 싶은 자리
  function optInfo(l, o) {
    var P0 = SC.place(D.base, D.lecs), P1 = SC.place(o.to, D.lecs), how = '', others = [], self = SC.availAt(UI.avail, o.at.term, o.at.day, o.at.s, o.at.hours);
    if (o.op.t === 'pos') how = '같은 날 안에서 순서만 바꿔요';
    else if (o.op.t === 'day') how = (o.op.d1 + 1) + '일차와 ' + (o.op.d2 + 1) + '일차 강의를 통째로 맞바꿔요';
    else how = o.op.b.map(function (id) { return sir(L[id].name) + ' 「' + title(L[id]) + '」'; }).join(', ') + ' 시간과 맞바꿔요';
    o.moved.forEach(function (id) {
      if (id === l.id) return;
      var x = L[id], p = P1[id], pe = person(x.name), a = pe ? SC.availAt(pe.avail, p.term, p.day, p.s, p.hours) : { no: 0, hard: 0 };
      others.push({ id: id, name: x.name, all: x.all, to: p, lv: !x.name ? 'ask' : a.no ? 'no' : a.hard ? 'hard' : (pe && pe.status !== 'none' ? 'ok' : 'ask') });
    });
    return { how: how, others: others, selfNo: self.no, from: P0[l.id] };
  }
  function drawWish() {
    var list = myLecs().filter(function (l) { return UI.items[l.id].ok === false; }), el = $('#s3');
    el.hidden = !list.length;
    if (!list.length) return;
    var h = '<h2><i class="pk">3</i>옮기고 싶은 자리</h2><p class="lead">옮길 수 있는 자리를 모두 찾아 두었어요. 바라는 순서대로 최대 3개까지 눌러 주세요. 누르면 오른쪽 시간표에서 바뀐 모습을 미리 볼 수 있어요. 마땅한 자리가 없으면 고르지 않고 사유만 적으셔도 돼요.</p>';
    list.forEach(function (l) {
      var it = UI.items[l.id], opts = SC.options(D.base, D.lecs, l.id), P0 = SC.place(D.base, D.lecs)[l.id];
      var keyOf = function (op) { return JSON.stringify(op); }, picked = it.wishes.map(keyOf), view = VIEW[l.id];
      var vo = opts.filter(function (o) { return keyOf(o.op) === view; })[0] || null;
      h += '<div class="wish" data-id="' + esc(l.id) + '"><h3>' + esc(l.term) + ' · ' + esc(title(l)) + '</h3><p>지금 자리: ' + esc(slotText(P0)) + '</p><div class="wish-grid"><div class="opts">' +
        opts.map(function (o) {
          var k = keyOf(o.op), n = picked.indexOf(k), inf = optInfo(l, o);
          return '<button type="button" class="opt' + (n >= 0 ? ' on' : '') + (inf.selfNo ? ' off' : '') + (k === view ? ' view' : '') + '" data-k="' + esc(k) + '"><span class="n">' + (n >= 0 ? n + 1 : '') + '</span><b>' + esc(slotText(o.at)) + '</b><small>' + esc(inf.how) + '</small>' +
            (inf.selfNo ? '<span class="fz no">내가 불가로 표시한 시간</span>' : '') +
            inf.others.map(function (x) { return '<span class="fz ' + x.lv + '">' + esc(x.all ? '종합 질의응답' : x.name || '강사 미정') + ' ' + { ok: '가능', hard: '어려움', no: '불가', ask: '확인 필요' }[x.lv] + '</span>'; }).join('') + '</button>';
        }).join('') + '</div><div><p class="pv-cap">' + (vo ? '<b>바꾼 뒤</b> 시간표예요. 분홍은 내 강의의 새 자리, 노랑은 함께 움직이는 강의예요.' : '지금 시간표예요. 파랑이 내 강의예요.') + '</p>' +
        table(vo ? vo.to : D.base, l.term, { me: vo ? {} : one(l.id), to: vo ? one(l.id) : {}, shift: vo ? set(vo.moved.filter(function (x) { return x !== l.id; })) : {} }) + '</div></div></div>';
    });
    el.innerHTML = h;
    $$('#s3 .wish').forEach(function (w) {
      var it = UI.items[w.dataset.id];
      $$('.opt', w).forEach(function (b) {
        b.onclick = function () {
          var op = JSON.parse(b.dataset.k), keys = it.wishes.map(function (x) { return JSON.stringify(x); }), n = keys.indexOf(b.dataset.k);
          if (n >= 0) it.wishes.splice(n, 1);
          else if (it.wishes.length >= 3) { toast('희망 자리는 3개까지 고를 수 있어요. 고른 자리를 다시 누르면 빠져요.'); VIEW[w.dataset.id] = b.dataset.k; drawWish(); return; }
          else it.wishes.push(op);
          VIEW[w.dataset.id] = n >= 0 ? null : b.dataset.k; UI.dirty = true; drawWish(); drawBar();
        };
      });
    });
  }
  function one(id) { var o = {}; o[id] = 1; return o; }
  function set(a) { var o = {}; a.forEach(function (x) { o[x] = 1; }); return o; }
  // 한 기수 시간표(3일)
  function table(arr, term, mark, chips) {
    var P = SC.place(arr, D.lecs); mark = mark || {};
    return '<div class="tt">' + arr[term].map(function (ids, d) {
      var x = D.days[term][d];
      return '<div class="tt-col"><header><b>' + (d + 1) + '일차</b><span>' + esc(md(x.date)) + '(' + esc(x.dow) + ')</span></header>' + ids.map(function (id) {
        var l = L[id], p = P[id], cls = (mark.to && mark.to[id]) ? ' to' : (mark.shift && mark.shift[id]) ? ' shift' : (mark.me && mark.me[id]) ? ' me' : '';
        return '<div class="blk' + cls + '" style="min-height:' + (l.hours * 42 + 16) + 'px"><time>' + p.start + '~' + p.end + '</time><b>' + esc(title(l)) + '</b><span>' + esc(l.all ? (l.name ? l.name + ' 외 강사진' : '강사진') : (l.name || '강사 미정')) + '</span>' + (chips ? chips(l) : '') + '</div>';
      }).join('') + '</div>';
    }).join('') + '</div>';
  }

  // ④ 사유
  function drawReason() {
    var need = myLecs().some(function (l) { return UI.items[l.id].ok === false; });
    var n = need ? 4 : 3;
    $('#s4').innerHTML = '<h2><i' + (need ? ' class="pk"' : '') + '>' + n + '</i>' + (need ? '조정이 필요한 이유' : '운영팀에 전할 말') + '</h2>' +
      (need ? '<p class="lead">어떤 사정으로 어려운지 적어 주세요. 이 내용은 운영 책임자만 볼 수 있고, 다른 강사님께는 보이지 않아요.</p><label class="fl" for="rs">조정이 필요한 이유<em>필수</em></label><textarea id="rs" placeholder="예: 1월 25일은 학교 졸업식 준비 협의회가 15시까지 있어 15시 이후에만 강의할 수 있습니다.">' + esc(UI.reason) + '</textarea>' : '<p class="lead">남기실 말이 있으면 적어 주세요. 없으면 비워 두셔도 돼요.</p>') +
      '<label class="fl" for="nt">그 밖에 전할 말<small>선택</small></label><textarea id="nt" style="min-height:76px" placeholder="예: 원격으로 참여할 예정입니다.">' + esc(UI.note) + '</textarea>';
    if ($('#rs')) $('#rs').oninput = function () { UI.reason = this.value; UI.dirty = true; drawBar(); };
    $('#nt').oninput = function () { UI.note = this.value; UI.dirty = true; drawBar(); };
  }

  // 보조강사 참여 희망 (날짜별)
  function drawAssist() {
    $('#sa').innerHTML = '<h2><i>＋</i>보조강사 참여 희망</h2><p class="lead">보조강사는 다른 강사님 강의 시간에 Zoom 채팅을 살피고 출석체크 안내를 도와주시는 역할이에요. 운영 책임자가 3일 내내 상주하니 꼭 맡으셔야 하는 건 아니에요. 함께해 주실 수 있는 날이 있으면 눌러 주세요.</p>' +
      Object.keys(D.days).map(function (t) {
        return '<div class="as-row"><span class="term">' + esc(t) + '</span><div class="whos">' + D.days[t].map(function (x, i) {
          return '<button type="button" class="' + (UI.assist[t + ':' + i] ? 'on' : '') + '" data-k="' + esc(t + ':' + i) + '">' + (i + 1) + '일차 ' + esc(md(x.date)) + '(' + esc(x.dow) + ')</button>';
        }).join('') + '</div></div>';
      }).join('') + '<p class="hint">' + (Object.keys(UI.assist).some(function (k) { return UI.assist[k]; }) ? '고른 날에 보조강사로 함께하기를 희망한다고 전해져요. 배정은 운영팀이 정해서 알려 드려요.' : '고르지 않으면 "희망하지 않음"으로 전해져요.') + '</p>';
    $$('#sa .whos button').forEach(function (b) { b.onclick = function () { var k = b.dataset.k; UI.assist[k] = !UI.assist[k]; UI.dirty = true; drawAssist(); drawBar(); }; });
  }

  function pending() {
    var todo = Object.keys(UI.items).filter(function (id) { return UI.items[id].ok === null; }).length;
    var need = myLecs().some(function (l) { return UI.items[l.id].ok === false; });
    return { todo: todo, need: need, noReason: need && !UI.reason.trim() };
  }
  function drawBar() {
    var bar = $('.bar'); if (!bar) { bar = document.createElement('div'); bar.className = 'bar'; document.body.appendChild(bar); }
    var p = pending(), sent = D.my && D.my.at;
    var msg = p.todo ? '아직 답하지 않은 강의가 <b>' + p.todo + '개</b> 있어요.' : p.noReason ? '조정이 필요한 <b>이유</b>를 적어 주세요.' : UI.dirty ? (p.need ? '조정 요청으로 제출돼요.' : '모든 강의가 <b>그대로 가능</b>으로 제출돼요.') : sent ? '<b>' + esc(D.my.at) + '</b>에 제출했어요. 확정 전까지 다시 고칠 수 있어요.' : '강의별로 가능 여부를 눌러 주세요.';
    bar.innerHTML = '<div class="wrap"><p>' + msg + '</p><button type="button" class="btn" id="send">' + (sent ? '다시 제출하기' : '제출하기') + '</button></div>';
    $('#send').onclick = function () {
      var q = pending(), b = this;
      if (q.todo) { toast('아직 답하지 않은 강의가 있어요.'); $('#s1').scrollIntoView({ behavior: 'smooth' }); return; }
      if (q.noReason) { toast('조정이 필요한 이유를 적어 주세요.'); $('#rs').focus(); return; }
      b.disabled = true;
      var items = {}; Object.keys(UI.items).forEach(function (id) { items[id] = { ok: UI.items[id].ok, wishes: UI.items[id].wishes }; });
      api('teacherSave', { key: load().key, items: items, avail: UI.avail, reason: UI.reason.trim(), note: UI.note.trim(), assist: Object.keys(UI.assist).filter(function (k) { return UI.assist[k]; }) }).then(function (r) {
        if (!r.ok) { b.disabled = false; return toast(r.error || '제출하지 못했어요.', 4500); }
        boot(r); toast('제출했어요. 고맙습니다 : ) 확정되면 이 화면에서 바로 볼 수 있어요.', 4500); window.scrollTo({ top: 0, behavior: 'smooth' });
      }).catch(function () { b.disabled = false; toast('지금 연결이 원활하지 않아요. 잠시 뒤 다시 눌러 주세요.', 4500); });
    };
  }

  // 다른 강사님의 희망 중 내 강의가 움직이는 것
  function asks() {
    var P0 = SC.place(D.base, D.lecs), out = [];
    D.people.forEach(function (p) {
      if (p.name === D.me) return;
      Object.keys(p.items || {}).forEach(function (id) {
        if (p.items[id].ok !== false || !L[id] || L[id].name !== p.name) return;
        (p.items[id].wishes || []).forEach(function (op, n) {
          var to = SC.apply(D.base, D.lecs, op); if (!to) return;
          var P1 = SC.place(to, D.lecs), mine = SC.moved(D.base, to, D.lecs).filter(function (x) { return L[x].name === D.me; });
          if (mine.length) out.push({ from: p.name, lec: id, n: n, to: P1[id], mine: mine.map(function (x) { return { id: x, a: P0[x], b: P1[x] }; }) });
        });
      });
    });
    return out;
  }
  function asksSec() {
    var list = asks(); if (!list.length) return '';
    var rep = (D.my && D.my.replies) || {};
    return '<section class="sec" id="s0"><h2><i class="pk">!</i>다른 강사님의 교환 희망</h2><p class="lead">아래 희망이 받아들여지면 내 강의 시간이 바뀌어요. 괜찮은지 알려 주시면 운영팀이 참고해서 확정해요.</p>' + list.map(function (a) {
      var r = rep[a.from + '|' + a.lec + '|' + a.n];
      return '<div class="ask" data-f="' + esc(a.from) + '" data-l="' + esc(a.lec) + '" data-n="' + a.n + '"><b>' + esc(sir(a.from)) + '</b>이 「' + esc(title(L[a.lec])) + '」를 ' + esc(slotText(a.to)) + '로 옮기길 바라요 (' + (a.n + 1) + '순위).<ul>' +
        a.mine.map(function (m) { return '<li>내 강의 「' + esc(title(L[m.id])) + '」: ' + esc(slotText(m.a)) + ' → <b>' + esc(slotText(m.b)) + '</b></li>'; }).join('') + '</ul>' +
        '<div class="row"><div class="seg"><button type="button" class="yes' + (r && r.ok ? ' on' : '') + '" data-v="1">괜찮아요</button><button type="button" class="no' + (r && !r.ok ? ' on' : '') + '" data-v="0">어려워요</button></div><input placeholder="한마디 (선택)" value="' + esc(r ? r.memo : '') + '"></div></div>';
    }).join('') + '</section>';
  }
  function bindAsks() {
    $$('.ask').forEach(function (el) {
      $$('.seg button', el).forEach(function (b) {
        b.onclick = function () {
          $$('.seg button', el).forEach(function (x) { x.disabled = true; });
          api('teacherReply', { key: load().key, from: el.dataset.f, lec: el.dataset.l, n: +el.dataset.n, ok: b.dataset.v === '1', memo: $('input', el).value.trim() }).then(function (r) {
            if (!r.ok) return toast(r.error || '저장하지 못했어요.');
            var keep = UI; D = r; L = SC.byId(D.lecs); UI = keep;
            var s0 = $('#s0'); if (s0) { var t = document.createElement('div'); t.innerHTML = asksSec(); s0.replaceWith(t.firstChild); bindAsks(); }
            toast('답을 전했어요.');
          }).catch(function () { $$('.seg button', el).forEach(function (x) { x.disabled = false; }); toast('지금 연결이 원활하지 않아요.'); });
        };
      });
    });
  }

  // 전체 시간표
  function drawAll() {
    var fin = D.state === 'final', arr = fin ? D.final : D.base, terms = Object.keys(D.days), chg = fin ? set(SC.moved(D.base, D.final, D.lecs)) : {};
    if (terms.indexOf(TERM) < 0) TERM = terms[0];
    var st = {}, pms = {}; D.people.forEach(function (p) { st[p.name] = p.status; if (p.pm) pms[p.name] = 1; });
    $('#s5').innerHTML = '<h2><i>' + (fin ? '✓' : '□') + '</i>' + (fin ? '최종 확정 시간표' : '전체 시간표와 응답 현황') + '</h2><p class="lead">' + (fin ? '파랑은 내 강의예요. 기존 일정에서 바뀐 강의에는 변경 표시가 붙어 있어요.' : '지금은 기존 일정표(기준안)예요. 강사님들 응답을 모아 운영 책임자가 최종 확정해요.') + '</p>' +
      '<div class="tabs">' + terms.map(function (t) { var d = D.days[t]; return '<button type="button" class="' + (t === TERM ? 'on' : '') + '" data-t="' + esc(t) + '"><b>' + esc(t) + '</b><span>' + esc(md(d[0].date) + '(' + d[0].dow + ') ~ ' + md(d[d.length - 1].date) + '(' + d[d.length - 1].dow + ')') + '</span></button>'; }).join('') + '</div>' +
      table(arr, TERM, { me: set(D.mine) }, function (l) {
        if (fin) return chg[l.id] ? '<em class="chg">변경</em>' : '';
        var s = l.name ? st[l.name] || 'none' : 'none';
        return '<em class="' + s + '">' + (l.name ? (pms[l.name] ? 'PM 상시 참석' : ST[s]) : '강사 미정') + '</em>';
      });
    $$('#s5 .tabs button').forEach(function (b) { b.onclick = function () { TERM = b.dataset.t; drawAll(); }; });
  }
  function finalSec() {
    var P0 = SC.place(D.base, D.lecs), P1 = SC.place(D.final, D.lecs);
    return '<section class="sec"><h2><i>✓</i>내 확정 일정</h2><p class="lead">아래 시간으로 확정됐어요. 사정이 생기면 운영팀에 바로 알려 주세요.</p><ul class="final-list">' + myLecs().concat(joinLecs()).map(function (l) {
      var a = P0[l.id], b = P1[l.id], ch = a.day !== b.day || a.s !== b.s;
      return '<li><span class="term">' + esc(l.term) + '</span><b>' + esc(slotText(b)) + '</b><span>' + esc(title(l)) + '</span>' + (ch ? '<span class="chg">변경</span><small>기존: ' + esc(slotText(a)) + '</small>' : '') + '</li>';
    }).join('') + '</ul></section>';
  }


  // ───────── 강의자료 (초안 → 강의안 → 참고자료) ─────────
  var STAGES = [
    { k: '초안', t: '강의 초안', s: '10쪽 이내', d: '완성본이 아니어도 괜찮아요. 강사님들끼리 겹치거나 빠진 내용을 맞추는 데 써요.', ph: '예: 수업혁신(중등) 강의 초안' },
    { k: '강의안', t: '강의안', s: '최종본', d: '실제 강의에 쓰실 최종 강의안이에요. PDF로 올려 주시면 가장 좋아요.', ph: '예: 수업혁신사례연구대회의 실제(중등) 강의안' },
    { k: '참고자료', t: '강의 참고자료', s: '패들렛 · 웹앱 등', d: '연수생과 나눌 패들렛, 웹앱, 노션, 영상 같은 링크를 올려 주세요.', ph: '예: 연구 주제 찾기 패들렛' }
  ];
  function lecNames() { var o = []; myLecs().forEach(function (l) { var n = title(l); if (o.indexOf(n) < 0) o.push(n); }); return o; }
  function matItem(m, mine) {
    return '<li><a href="' + esc(m.link) + '" target="_blank" rel="noopener"><b>' + esc(m.title) + '</b></a><small>' + (mine ? '' : esc(sir(m.who)) + ' · ') + esc(m.kind || '링크') + (m.pages ? ' · ' + esc(m.pages) + '쪽' : '') + (m.lec ? ' · ' + esc(m.lec) : '') + ' · ' + esc(String(m.at).slice(5)) + '</small>' +
      (m.desc ? '<p>' + esc(m.desc) + '</p>' : '') +
      (mine ? '<div class="mrow">' + (m.stage === '초안' ? '<span class="chip">강사진만 봐요</span>' : m.open ? '<span class="chip ok">연수생 공개 허락</span>' : '<span class="chip">강사진만 봐요</span>') + '<button type="button" class="del" data-id="' + m.id + '">지우기</button></div>' : '') + '</li>';
  }
  function drawMat() {
    var names = lecNames(), done = STAGES.map(function (s) { return H.mats.filter(function (m) { return m.stage === s.k; }); });
    var h = '<section class="sec"><h2><i>↑</i>강의자료 올리기</h2><p class="lead">초안 → 강의안 → 참고자료 순서로 올려 주세요. 강의안과 참고자료는 공개를 허락하신 것만 운영팀 확인 뒤 연수생 연수자료 페이지에 올라가요.</p><div class="stages">';
    STAGES.forEach(function (s, i) {
      var open = MAT.open === s.k, file = MAT.mode === 'file' && H.files;
      h += '<div class="stage' + (done[i].length ? ' done' : '') + '" data-k="' + s.k + '"><header><i>' + (i + 1) + '</i><div><b>' + s.t + '</b><span>' + s.s + '</span></div>' + (done[i].length ? '<em>' + done[i].length + '건 올림</em>' : '<em class="no">아직 없음</em>') + '</header><p>' + s.d + '</p>' +
        (done[i].length ? '<ul class="mlist">' + done[i].map(function (m) { return matItem(m, true); }).join('') + '</ul>' : '');
      if (!open) h += '<button type="button" class="btn line add">' + (done[i].length ? '하나 더 올리기' : '올리기') + '</button>';
      else {
        h += '<form class="mform">' + (names.length > 1 ? '<label>어느 강의 자료인가요?</label><select name="lec">' + names.map(function (n) { return '<option>' + esc(n) + '</option>'; }).join('') + '</select>' : '') +
          '<label>자료 제목</label><input name="title" maxlength="100" placeholder="' + s.ph + '">' +
          (H.files ? '<div class="seg two"><button type="button" class="' + (file ? 'on yes' : '') + '" data-m="file">파일 올리기</button><button type="button" class="' + (file ? '' : 'on yes') + '" data-m="link">링크로 올리기</button></div>' : '') +
          (file ? '<label>파일 <small>PDF · PPT · 한글 등, 300MB까지</small></label><input type="file" name="file">' : '<label>공유 링크 <small>https:// 로 시작하는 주소</small></label><input name="link" inputmode="url" placeholder="https://">' + (H.files ? '' : '<p class="hint">파일은 구글 드라이브·캔바 등에 올린 뒤 "링크가 있는 모든 사용자 보기"로 공유한 주소를 넣어 주세요.</p>')) +
          (s.k === '초안' ? '<label>쪽수 <small>10쪽 이내</small></label><input name="pages" type="number" min="1" max="10" inputmode="numeric" placeholder="예: 8" style="max-width:140px">' : '') +
          '<label>설명 <small>선택</small></label><input name="desc" maxlength="300" placeholder="자료를 한 줄로 소개해 주세요">' +
          (s.k === '초안' ? '' : '<label class="ck"><input type="checkbox" name="open"' + (s.k === '참고자료' ? ' checked' : '') + '><span>연수생에게 공개해도 좋아요 <small>운영팀이 확인한 뒤 연수자료 페이지에 올라가요</small></span></label>') +
          '<div class="prog" hidden><i></i><span></span></div><div class="frow"><button type="button" class="btn line cancel">취소</button><button type="submit" class="btn">올리기</button></div></form>';
      }
      h += '</div>';
    });
    h += '</div></section>';
    var sh = H.shared || [], whos = [];
    sh.forEach(function (m) { if (whos.indexOf(m.who) < 0) whos.push(m.who); });
    if (whos.indexOf(MAT.who) < 0) MAT.who = null;
    var ws = sh.filter(function (m) { return m.who === MAT.who; });
    h += '<section class="sec"><h2><i>⇄</i>다른 강사님 자료</h2><p class="lead">15시간이 하나의 교육과정으로 이어지도록, 앞뒤 강의의 초안과 강의안을 서로 확인해 주세요. 강사님 이름을 누르면 올리신 자료가 보여요.</p>' +
      (sh.length ? '<div class="whos">' + whos.map(function (w) { return '<button type="button" class="' + (w === MAT.who ? 'on' : '') + '" data-w="' + esc(w) + '">' + esc(sir(w)) + '<em>' + sh.filter(function (m) { return m.who === w; }).length + '</em></button>'; }).join('') + '</div>' +
        STAGES.map(function (s) { var l = ws.filter(function (m) { return m.stage === s.k; }); return l.length ? '<h3 class="sub">' + s.t + '</h3><ul class="mlist">' + l.map(function (m) { return matItem(m, false); }).join('') + '</ul>' : ''; }).join('') : '<p class="empty">아직 올라온 자료가 없어요.</p>') + '</section>';
    $('#view').innerHTML = h;
    $$('.whos button').forEach(function (b) { b.onclick = function () { MAT.who = MAT.who === b.dataset.w ? null : b.dataset.w; drawMat(); }; });
    $$('.stage').forEach(function (el) {
      var k = el.dataset.k, add = $('.add', el), f = $('.mform', el);
      if (add) add.onclick = function () { MAT.open = k; MAT.mode = k === '참고자료' ? 'link' : 'file'; drawMat(); };
      $$('.del', el).forEach(function (b) {
        b.onclick = function () {
          if (!confirm('이 자료를 지울까요?')) return;
          b.disabled = true;
          api('teacherMatDel', { key: load().key, id: +b.dataset.id }).then(function (r) { if (!r.ok) { b.disabled = false; return toast(r.error || '지우지 못했어요.', 4500); } H = r; drawMat(); drawTabs(); toast('지웠어요.'); }).catch(function () { b.disabled = false; toast('지금 연결이 원활하지 않아요.'); });
        };
      });
      if (!f) return;
      $$('.seg button', f).forEach(function (b) { b.onclick = function () { MAT.mode = b.dataset.m; drawMat(); }; });
      $('.cancel', f).onclick = function () { MAT.open = null; drawMat(); };
      f.onsubmit = function (e) {
        e.preventDefault();
        var v = function (n) { return f.elements[n] ? f.elements[n].value.trim() : ''; };
        var meta = { key: load().key, stage: k, lec: v('lec') || lecNames()[0] || '', title: v('title'), desc: v('desc'), pages: v('pages'), open: !!(f.elements.open && f.elements.open.checked) };
        var file = f.elements.file && f.elements.file.files[0], link = v('link');
        if (!meta.title) return toast('자료 제목을 넣어 주세요.');
        if (k === '초안' && !(+meta.pages >= 1)) return toast('초안의 쪽수를 넣어 주세요.');
        if (k === '초안' && +meta.pages > 10) return toast('강의 초안은 10쪽 이내로 올려 주세요.');
        if (f.elements.file ? !file : !/^https:\/\/\S+$/.test(link)) return toast(f.elements.file ? '올릴 파일을 골라 주세요.' : 'https:// 로 시작하는 공유 링크를 넣어 주세요.');
        var btn = $('button[type=submit]', f), pg = $('.prog', f); btn.disabled = true;
        var ok = function (r) { H = r; MAT.open = null; drawMat(); drawTabs(); toast('올렸어요. 고맙습니다 : )', 3500); };
        var bad = function (e) { btn.disabled = false; pg.hidden = true; toast((e && e.message !== 'busy' && e.message) || '지금 연결이 원활하지 않아요. 잠시 뒤 다시 눌러 주세요.', 5000); };
        if (file) {
          pg.hidden = false;
          upload(file, meta, function (p) { $('i', pg).style.width = Math.round(p * 100) + '%'; $('span', pg).textContent = '올리는 중 ' + Math.round(p * 100) + '% · 창을 닫지 말아 주세요'; }).then(ok).catch(bad);
        } else api('teacherMatAdd', Object.assign(meta, { link: link })).then(function (r) { if (!r.ok) throw new Error(r.error); ok(r); }).catch(bad);
      };
    });
  }
  // 파일을 잘라서 보낸다. 서버가 다음에 받을 자리(next)를 알려 주므로 중간에 끊겨도 이어서 올라간다
  function b64(blob) { return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result).split(',')[1] || ''); }; fr.onerror = rej; fr.readAsDataURL(blob); }); }
  function upload(file, meta, onProg) {
    onProg(0);
    return api('teacherFileStart', Object.assign({ fname: file.name, mime: file.type, size: file.size }, meta)).then(function (r) {
      if (!r.ok) throw new Error(r.error);
      var off = 0, tries = 0;
      var step = function () {
        return b64(file.slice(off, off + r.chunk)).then(function (s) { return api('teacherFileChunk', { key: meta.key, up: r.up, off: off, b64: s }); }).then(function (x) {
          if (!x.ok) throw new Error(x.error);
          if (x.done) { onProg(1); return x; }
          if (x.next <= off && ++tries > 3) throw new Error('파일을 올리다 끊겼어요. 다시 올려 주세요.');
          off = x.next; onProg(off / file.size); return step();
        });
      };
      return step();
    });
  }

  // ───────── 강사 공지 ─────────
  var NOPEN = null;
  function drawNotice() {
    var list = H.notices || [];
    if (NOPEN === null && list.length) NOPEN = list[0].id;
    $('#view').innerHTML = '<section class="sec"><h2><i>!</i>강사 공지</h2><p class="lead">강의 준비와 당일 진행에 필요한 안내예요. 새 안내가 생기면 여기에 올릴게요.</p>' +
      (list.length ? '<div class="nlist">' + list.map(function (n) {
        return '<article class="nitem' + (n.id === NOPEN ? ' open' : '') + '"><button type="button" data-id="' + n.id + '">' + (n.pin ? '<span class="chip pk">꼭 확인</span>' : '') + (n.cat ? '<span class="chip">' + esc(n.cat) + '</span>' : '') + '<b>' + esc(n.title) + '</b><time>' + esc(String(n.date).slice(5).replace('-', '.')) + '</time></button><div class="nbody">' + esc(n.body).replace(/https:\/\/[^\s<]+/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener" style="text-decoration:underline">' + u + '</a>'; }) + '</div></article>';
      }).join('') + '</div>' : '<p class="empty">아직 공지가 없어요.</p>') + '</section>';
    $$('.nitem > button').forEach(function (b) { b.onclick = function () { NOPEN = NOPEN === +b.dataset.id ? 0 : +b.dataset.id; drawNotice(); }; });
  }

  // ───────── 내 정보 ─────────
  function myDays() {
    var arr = D.state === 'final' ? D.final : D.base, P = SC.place(arr, D.lecs), o = {}, pm = (person(D.me) || {}).pm;
    Object.keys(D.days).forEach(function (t) { D.days[t].forEach(function (x) { if (pm) o[x.date] = { term: t, dow: x.dow, lecs: [] }; }); });
    myLecs().concat(joinLecs()).forEach(function (l) { var p = P[l.id], x = D.days[p.term][p.day]; (o[x.date] = o[x.date] || { term: p.term, dow: x.dow, lecs: [] }).lecs.push(p.start + '~' + p.end + ' ' + title(l)); });
    return Object.keys(o).sort().map(function (d) { o[d].date = d; return o[d]; });
  }
  function drawInfo() {
    var I = H.info, days = myDays();
    var fld = function (n, label, val, attr, hint) { return '<div class="fld"><label for="i_' + n + '">' + label + (hint ? ' <small>' + hint + '</small>' : '') + '</label><input id="i_' + n + '" name="' + n + '" value="' + esc(val || '') + '" ' + (attr || '') + '></div>'; };
    var h = '<form id="inf"><section class="sec"><h2><i>1</i>위촉 공문에 들어가는 정보</h2><p class="lead">연수원에 내는 강사 위촉 공문에 그대로 실려요. 정확하게 적어 주세요.' + (I.at ? ' <b class="saved">' + esc(I.at) + ' 제출</b>' : '') + '</p><div class="grid2">' +
      fld('name', '성명', D.me, 'readonly') + fld('pos', '직위', I.pos, 'maxlength="30" placeholder="예: 교사, 수석교사"') +
      fld('org', '현 근무교(소속)', I.org, 'maxlength="80" placeholder="예: 경기도 ○○시 ○○초등학교"', '지역명까지') + fld('birth', '생년월일', String(I.birth || '').replace(/\D/g, ''), 'inputmode="numeric" maxlength="8" placeholder="예: 19900101"', '8자리') +
      fld('phone', '연락처', I.phone, 'inputmode="tel" maxlength="13" placeholder="010-0000-0000"') + fld('email', '이메일', I.email, 'type="email" maxlength="80" placeholder="자주 확인하시는 주소"') + '</div></section>' +
      '<section class="sec"><h2><i>2</i>강사 소개</h2><p class="lead">연수 계획서와 홍보물, 위촉 공문의 강사 소개에 써요. 적어 주신 그대로 실리니 공개돼도 괜찮은 내용으로 적어 주세요.</p>' +
      fld('degree', '학위', I.degree, 'maxlength="100" placeholder="예: ○○대학교 교육학 석사"', '선택 · 최종 학위와 전공') +
      '<div class="fld"><label for="i_awards">연구 경력 · 입상 경력 <small>선택 · 한 줄에 하나씩</small></label><textarea id="i_awards" name="awards" maxlength="1500" placeholder="예: 2025 수업혁신사례연구대회 전국 1등급&#10;2024 디지털교육연구대회 ○○도 1등급">' + esc(I.awards) + '</textarea></div>' +
      '<div class="fld"><label for="i_docbio">공문에 넣고 싶은 개인 이력 <small>선택 · 한 줄에 하나씩</small></label><textarea id="i_docbio" name="docbio" maxlength="1500" placeholder="예: ○○교육청 수업 컨설턴트(2023~)&#10;저서 「○○○」">' + esc(I.docbio) + '</textarea></div>' +
      '<div class="fld"><label for="i_bio">주요 약력 <small>홍보물·계획서에 실을 대표 이력, 6줄 이내</small></label><textarea id="i_bio" name="bio" maxlength="1200" placeholder="예: 2025 수업혁신사례연구대회 전국 1등급&#10;○○교육청 연구대회 컨설턴트">' + esc(I.bio) + '</textarea></div>' +
      (H.files ? '<div class="fld"><label>프로필 사진 <small>선택 · 홍보 포스터용, 20MB까지</small></label><div class="photo"><span class="chip' + (I.photo ? ' ok' : '') + '" id="phst">' + (I.photo ? '사진 올림' : '아직 없음') + '</span><input type="file" id="i_photo" accept="image/*"></div></div>' : '') + '</section>' +
      '<section class="sec"><h2><i>3</i>강의 날 참여 방법</h2><p class="lead">강의하시는 날마다 알려 주세요. 주차권은 강의실에 오시는 날만 준비해 드려요. 아직 모르시면 미정으로 두셔도 돼요.</p>' +
      days.map(function (x) {
        var a = (I.attend || {})[x.date] || { mode: '미정' };
        return '<div class="aday" data-d="' + esc(x.date) + '"><div><b><span class="term">' + esc(x.term) + '</span>' + esc(md(x.date)) + '(' + esc(x.dow) + ')</b><small>' + esc(x.lecs.join(' / ') || '3일 내내 참석') + '</small></div><div class="seg three">' +
          ['대면', '원격', '미정'].map(function (m) { return '<button type="button" class="' + (a.mode === m ? 'on yes' : '') + '" data-m="' + m + '">' + { '대면': '강의실에서', '원격': '원격(Zoom)', '미정': '미정' }[m] + '</button>'; }).join('') + '</div>' +
          '<label class="ck sm"' + (a.mode === '대면' ? '' : ' hidden') + '><input type="checkbox"' + (a.park ? ' checked' : '') + '><span>주차권 필요</span></label></div>';
      }).join('') + '</section>' +
      '<section class="sec"><h2><i class="pk">4</i>강사비 지급 정보</h2><p class="lead">강사비 지급과 원천징수 신고에만 써요. 운영 책임자만 보는 비공개 파일에 저장되고, 저장한 뒤에는 이 화면에도 다시 보이지 않아요.</p><div class="grid2">' +
      fld('rrn', '주민등록번호', '', 'inputmode="numeric" maxlength="14" autocomplete="off" placeholder="' + (I.hasRrn ? '입력 완료 · 바꿀 때만 다시 입력' : '숫자 13자리') + '"', I.hasRrn ? '<em class="okt">입력 완료</em>' : '') +
      fld('holder', '예금주', I.holder || D.me, 'maxlength="20"') +
      fld('bank', '은행', I.bank, 'maxlength="20" placeholder="예: 신한은행"') +
      fld('acct', '계좌번호', '', 'inputmode="numeric" maxlength="30" autocomplete="off" placeholder="' + (I.hasAcct ? '입력 완료(끝자리 ' + esc(I.acctTail) + ') · 바꿀 때만 다시 입력' : '숫자와 - 만') + '"', I.hasAcct ? '<em class="okt">입력 완료</em>' : '') + '</div>' +
      '<p class="hint">지금 바로 넣기 어려우면 비워 두고 저장하셔도 돼요. 연수가 끝나기 전까지만 넣어 주세요.</p></section>' +
      '<section class="sec"><h2><i>5</i>확인</h2><div class="fld"><label for="i_memo">운영팀에 전할 말 <small>선택</small></label><input id="i_memo" name="memo" maxlength="300" value="' + esc(I.memo) + '" placeholder="예: 소속이 3월에 바뀔 예정입니다."></div>' +
      '<div class="agree"><b>개인정보 수집·이용 동의</b><p>· 항목: 성명, 소속, 직위, 생년월일, 연락처, 이메일, 학위, 경력·이력, 약력, 사진, 주민등록번호, 계좌번호<br>· 목적: 강사 위촉 공문 작성, 연수 안내·홍보물의 강사 소개, 강사비 지급과 원천징수 신고<br>· 보관: 연수 정산이 끝날 때까지 보관하고, 법에 따라 보관해야 하는 자료 외에는 지워요.<br>· 동의하지 않으실 수 있지만, 그러면 위촉과 강사비 지급이 어려워요.</p>' +
      '<label class="ck"><input type="checkbox" name="agree"' + (I.agreed ? ' checked' : '') + '><span>위 내용을 확인했고 동의합니다.</span></label></div>' +
      '<div class="frow"><button type="submit" class="btn">' + (I.at ? '고친 내용 저장하기' : '저장하기') + '</button></div></section></form>';
    $('#view').innerHTML = h;
    var f = $('#inf');
    $$('.aday', f).forEach(function (el) {
      $$('.seg button', el).forEach(function (b) { b.onclick = function () { $$('.seg button', el).forEach(function (x) { x.className = x === b ? 'on yes' : ''; }); $('.ck', el).hidden = b.dataset.m !== '대면'; }; });
    });
    var ph = $('#i_photo');
    if (ph) ph.onchange = function () {
      var file = ph.files[0], st = $('#phst'); if (!file) return;
      ph.disabled = true; st.className = 'chip';
      upload(file, { key: load().key, kind: 'photo' }, function (p) { st.textContent = '올리는 중 ' + Math.round(p * 100) + '%'; }).then(function (r) { H.info.photo = true; st.textContent = '사진 올림'; st.className = 'chip ok'; ph.disabled = false; toast('사진을 올렸어요.'); })
        .catch(function (e) { ph.disabled = false; st.textContent = I.photo ? '사진 올림' : '아직 없음'; toast((e && e.message !== 'busy' && e.message) || '사진을 올리지 못했어요.', 4500); });
    };
    f.onsubmit = function (e) {
      e.preventDefault();
      var v = function (n) { return f.elements[n].value.trim(); }, attend = {};
      $$('.aday', f).forEach(function (el) { var on = $('.seg .on', el); attend[el.dataset.d] = { mode: on ? on.dataset.m : '미정', park: $('.ck input', el).checked }; });
      var d = { key: load().key, org: v('org'), pos: v('pos'), birth: v('birth').replace(/\D/g, ''), phone: v('phone'), email: v('email'), bio: f.elements.bio.value.trim(), degree: v('degree'), awards: f.elements.awards.value.trim(), docbio: f.elements.docbio.value.trim(), attend: attend, rrn: v('rrn').replace(/\D/g, ''), bank: v('bank'), acct: v('acct'), holder: v('holder'), memo: v('memo'), agree: f.elements.agree.checked };
      var need = !d.org ? 'org' : d.birth.length !== 8 ? 'birth' : !d.phone ? 'phone' : !d.email ? 'email' : '';
      if (need) { toast({ org: '현 근무교(소속)를 지역명까지 적어 주세요.', birth: '생년월일을 8자리로 적어 주세요.', phone: '연락처를 적어 주세요.', email: '이메일을 적어 주세요.' }[need]); return f.elements[need].focus(); }
      if (d.bio.split('\n').length > 6) return toast('약력은 6줄 이내로 적어 주세요.');
      if (d.rrn && d.rrn.length !== 13) { toast('주민등록번호 13자리를 확인해 주세요.'); return f.elements.rrn.focus(); }
      if (d.acct && !d.bank) { toast('은행 이름을 넣어 주세요.'); return f.elements.bank.focus(); }
      if (!d.agree) return toast('개인정보 수집·이용에 동의해 주세요.');
      var btn = $('button[type=submit]', f); btn.disabled = true;
      api('teacherInfoSave', d).then(function (r) {
        if (!r.ok) { btn.disabled = false; return toast(r.error || '저장하지 못했어요.', 4500); }
        H = r; drawInfo(); drawTabs(); toast('저장했어요. 고맙습니다 : )', 3500); window.scrollTo({ top: 0, behavior: 'smooth' });
      }).catch(function () { btn.disabled = false; toast('지금 연결이 원활하지 않아요. 잠시 뒤 다시 눌러 주세요.', 4500); });
    };
  }

  // ───────── 미리보기(예시 데이터) ─────────
  var DEMO_HUB = null;
  function demoHub(action, d) {
    if (!DEMO_HUB) DEMO_HUB = { ok: true, files: true, info: { org: '', pos: '', phone: '', email: '', birth: '', bio: '', memo: '', attend: {}, photo: false, hasRrn: false, hasAcct: false, bank: '', holder: '', acctTail: '', agreed: false, at: '' },
      notices: [{ id: 2, date: '2026-12-01', cat: '안내', title: '강사 페이지에서 해 주실 일 3가지', body: '① 일정 조율: 내 강의 시간이 가능한지 알려 주세요.\n② 내 정보: 위촉 공문과 강사비 지급에 필요한 정보를 넣어 주세요.\n③ 강의자료: 강의 초안 → 강의안 → 참고자료 순서로 올려 주세요.', pin: true },
        { id: 3, date: '2026-12-01', cat: '강의 준비', title: '강의 구성에서 꼭 지켜 주실 것', body: '· 강의마다 5~10분은 연수생과 주고받는 시간을 넣어 주세요.\n· 앞뒤 강의와 이어지는 말을 넣어 주세요.', pin: false },
        { id: 4, date: '2026-12-01', cat: '참고자료', title: '2026 킥오프 회의록 (이름 가림)', body: '1. 회의 개요\n* 일시: 2026년 1월 6일(화) 17:13\n* 참석자: 박○○ 교수님, 김○○, 박○○ …', pin: false }],
      mats: [], shared: [{ id: 1, at: '2026-12-20 21:10', who: '이대형', stage: '초안', lec: '디지털교육연구대회의 실제(1시간 강의 + 2시간 디지털도구실습)', title: '디지털교육연구대회의 실제 초안', kind: '파일', link: 'https://example.com', desc: '', open: false, pages: 9 }, { id: 2, at: '2026-12-22 09:30', who: '이대형', stage: '강의안', lec: '디지털교육연구대회의 실제(1시간 강의 + 2시간 디지털도구실습)', title: '디지털교육연구대회의 실제 강의안', kind: '파일', link: 'https://example.com', desc: '', open: true }, { id: 3, at: '2026-12-21 18:00', who: '방정은', stage: '초안', lec: '인성교육 실천사례연구대회의 실제', title: '인성교육 강의 초안', kind: '파일', link: 'https://example.com', desc: '', open: false, pages: 7 }] };
    var h = DEMO_HUB, at = '2026-12-22 20:15';
    if (action === 'teacherFileStart') return Promise.resolve({ ok: true, up: 'demo', chunk: 262144 });
    if (action === 'teacherFileChunk' && d._meta && d._meta.kind === 'photo') h.info.photo = true;
    if (action === 'teacherMatAdd' || (action === 'teacherFileChunk' && d._meta && d._meta.stage)) { var m = d._meta || d; h.mats.push({ id: Date.now(), at: at, who: D.me, stage: m.stage, lec: m.lec, title: m.title, kind: d._meta ? '파일' : '링크', link: m.link || 'https://example.com', desc: m.desc, open: m.open, pages: m.pages }); }
    if (action === 'teacherMatDel') h.mats = h.mats.filter(function (m) { return m.id !== d.id; });
    if (action === 'teacherInfoSave') h.info = { org: d.org, pos: d.pos, phone: d.phone, email: d.email, birth: d.birth, bio: d.bio, memo: d.memo, attend: d.attend, photo: h.info.photo, hasRrn: h.info.hasRrn || !!d.rrn, hasAcct: h.info.hasAcct || !!d.acct, bank: d.bank, holder: d.holder, acctTail: d.acct ? d.acct.replace(/\D/g, '').slice(-3) : h.info.acctTail, agreed: true, at: at };
    var out = JSON.parse(JSON.stringify(h)); if (action === 'teacherFileChunk') out.done = true;
    return new Promise(function (res) { setTimeout(function () { res(out); }, action === 'teacherFileChunk' ? 500 : 60); });
  }
  var DEMO_DB = null, DEMO_META = null;
  function demoApi(action, d) {
    if (action === 'teacherFileStart') DEMO_META = d;
    if (action === 'teacherFileChunk') d._meta = DEMO_META;
    if (/^teacher(Hub|Info|Mat|File)/.test(action)) return demoHub(action, d);
    if (!DEMO_DB) {
      var H = [2, 3, 2, 2, 1, 2, 2, 1], N = ['박성춘', '이대형', '변은정', '한세웅', '김햇살', '방정은', '이영균', '박성춘'];
      var T = ['교사 주도 현장 연구의 가치와 연구윤리', '디지털교육연구대회의 실제(1시간 강의 + 2시간 디지털도구실습)', '수업혁신사례연구대회의 실제(초등)', '수업혁신사례연구대회의 실제(중등)', '[실습] 현장 맞춤 연구 주제 선정', '인성교육실천사례연구대회의 실제', '수업 영상 촬영 및 편집 방법(영상·방송연구대회)', '연구하는 교사되기 로드맵(종합 질의응답)'];
      var lecs = [], base = {}, days = { '1기': [['2027-01-25', '월'], ['2027-01-26', '화'], ['2027-01-27', '수']], '2기': [['2027-02-02', '화'], ['2027-02-03', '수'], ['2027-02-04', '목']] };
      Object.keys(days).forEach(function (t) {
        days[t] = days[t].map(function (x) { return { date: x[0], dow: x[1] }; });
        H.forEach(function (h, i) { lecs.push({ id: t + '-' + (i + 1), term: t, title: T[i], who: N[i], name: N[i], hours: h, all: i === 7 }); });
        base[t] = [[t + '-1', t + '-2'], [t + '-3', t + '-4', t + '-5'], [t + '-6', t + '-7', t + '-8']];
      });
      var me = (location.search.match(/[?&]as=([^&]+)/) || [])[1]; me = me ? decodeURIComponent(me) : '한세웅';
      DEMO_DB = { me: me, lecs: lecs, days: days, base: base, final: /[?&]final/.test(location.search) ? { '1기': [['1기-1', '1기-4', '1기-5'], ['1기-3', '1기-2'], ['1기-6', '1기-7', '1기-8']], '2기': base['2기'] } : null,
        resp: { '이대형': { at: '2026-12-02 09:10', items: { '1기-2': { ok: false, wishes: [{ t: 'swap', a: '1기-2', b: ['1기-4', '1기-5'] }] }, '2기-2': { ok: true }, '1기-8': { ok: true }, '2기-8': { ok: true } }, avail: { '1기:0': '22222' }, replies: {} },
          '방정은': { at: '2026-12-02 10:02', items: { '1기-6': { ok: true }, '2기-6': { ok: true }, '1기-8': { ok: true }, '2기-8': { ok: true } }, avail: { '2기:0': '11111' }, replies: {} } } };
    }
    var db = DEMO_DB;
    if (action === 'teacherSave') db.resp[db.me] = { at: '방금', items: d.items, avail: d.avail, reason: d.reason, note: d.note, assist: d.assist || [], replies: (db.resp[db.me] || {}).replies || {} };
    if (action === 'teacherReply') { var r = db.resp[db.me] = db.resp[db.me] || { at: '', items: {}, avail: {}, replies: {} }; r.replies[d.from + '|' + d.lec + '|' + d.n] = { ok: d.ok, memo: d.memo, at: '방금' }; }
    var names = {}; db.lecs.forEach(function (l) { if (l.name) names[l.name] = 1; });
    var mineOf = function (n) { return db.lecs.filter(function (l) { return l.name === n; }).map(function (l) { return l.id; }); };
    return Promise.resolve(JSON.parse(JSON.stringify({ ok: true, me: db.me, mine: mineOf(db.me), state: db.final ? 'final' : 'open', due: '12월 8일(화)까지', notice: '', lecs: db.lecs, days: db.days, base: db.base, final: db.final, finalAt: db.final ? '2026-12-10 18:00' : '',
      my: db.resp[db.me] || null, mail: 'gottkf1208@snu.ac.kr',
      people: Object.keys(names).map(function (n) { var r = db.resp[n] || {}; return { name: n, status: SC.statusOf(db.resp[n], mineOf(n)), at: r.at || '', avail: r.avail || {}, items: r.items || {}, replies: r.replies || {} }; }) })));
  }

  // ───────── 시작 ─────────
  $('#logout').onclick = function () { save(null); var b = $('.bar'); if (b) b.remove(); D = null; H = null; TAB = 'sched'; history.replaceState(null, '', location.pathname + location.search); renderLogin(); };
  window.addEventListener('beforeunload', function (e) { if (UI && UI.dirty && D && D.state !== 'final') { e.preventDefault(); e.returnValue = ''; } });
  var ht = (location.hash.match(/[#&]t=(mat|notice|info)/) || [])[1]; if (ht) TAB = ht;
  var hk = (location.hash.match(/[#&]k=([^&]+)/) || [])[1], saved = load();
  if (hk) { history.replaceState(null, '', location.pathname + location.search); enter({ key: decodeURIComponent(hk) }); }
  else if (DEMO) enter({ key: 'demo' });
  else if (saved && saved.key) enter({ key: saved.key });
  else renderLogin();
})();
