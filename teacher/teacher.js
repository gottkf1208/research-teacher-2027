/* 연구하는 교사되기 2027 · 강사 페이지 (강사 일정 조율) */
(function () {
  'use strict';
  var CFG = window.SITE_CONFIG || {}, API = (CFG.API_URL || '').trim(), API2 = (CFG.API_FALLBACK || '').trim();
  var DEMO = /[?&]demo/.test(location.search) || !API;
  var KEY = 'snu27_teacher';
  var D = null, L = {}, UI = null, VIEW = {}, TERM = null;
  var NUM = ['①', '②', '③'];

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
    UI = { items: items, avail: {}, reason: my.reason || '', note: my.note || '', dirty: false };
    Object.keys(D.days).forEach(function (t) { D.days[t].forEach(function (x, i) { UI.avail[t + ':' + i] = (my.avail || {})[t + ':' + i] || '00000'; }); });
    TERM = TERM || Object.keys(D.days)[0];
    $('#who').textContent = sir(D.me); $('#logout').hidden = false;
    $('#mail').textContent = D.mail || ''; $('#mail').href = 'mailto:' + (D.mail || '');
    render();
  }
  function myLecs() { return D.lecs.filter(function (l) { return l.name === D.me; }); }
  function joinLecs() { return D.lecs.filter(function (l) { return l.all && l.name !== D.me; }); }
  function myStatus() {
    if (D.state === 'final') return 'final';
    return SC.statusOf(D.my, D.mine);
  }

  function render() {
    var st = myStatus(), fin = D.state === 'final';
    var h = '<section class="hello"><img src="../assets/img/qk-teacher.webp" alt=""><div><h1>' + esc(D.me) + ' 강사님, 반갑습니다 : )</h1>' +
      '<p>' + (fin ? '강사 일정이 최종 확정됐어요. 아래에서 내 강의 시간을 확인해 주세요.' : '기존 일정표대로 가능한지 알려 주세요. 어려운 시간이 있으면 옮기고 싶은 자리와 이유를 함께 적어 주시면 돼요.') + '</p><div class="meta">' +
      '<span class="pill ' + st + '">' + (fin ? '최종 확정 ' + esc(D.finalAt) : st === 'none' ? '아직 응답 전' : '내 응답: ' + ST[st] + (D.my && D.my.at ? ' · ' + esc(D.my.at) : '')) + '</span>' +
      (!fin && D.due ? '<span class="pill">응답 기한 ' + esc(D.due) + '</span>' : '') + '</div></div></section>' +
      (D.notice ? '<div class="notice">' + esc(D.notice) + '</div>' : '');
    if (fin) h += finalSec();
    else h += asksSec() + '<section class="sec" id="s1"></section><section class="sec" id="s2"></section><section class="sec" id="s3" hidden></section><section class="sec" id="s4"></section>';
    h += '<section class="sec" id="s5"></section>';
    $('#app').innerHTML = h;
    if (!fin) { drawLecs(); drawAvail(); drawWish(); drawReason(); drawBar(); bindAsks(); }
    else { var b = $('.bar'); if (b) b.remove(); }
    drawAll();
  }

  // ① 내 강의
  function drawLecs() {
    var P = SC.place(D.base, D.lecs);
    var row = function (l, join) {
      var it = UI.items[l.id], p = P[l.id];
      return '<div class="lec ' + (it.ok === true ? 'ok' : it.ok === false ? 'adjust' : '') + '" data-id="' + esc(l.id) + '"><div><div class="when"><span class="term">' + esc(l.term) + '</span>' + esc(slotText(p)) + '<small>' + l.hours + '시간</small></div>' +
        '<h3>' + esc(title(l)) + (join ? '<span class="tag">강사진 함께 참여</span>' : /실습/.test(l.title) ? '<span class="tag">실습</span>' : '') + '</h3></div>' +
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
      api('teacherSave', { key: load().key, items: items, avail: UI.avail, reason: UI.reason.trim(), note: UI.note.trim() }).then(function (r) {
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

  // ───────── 미리보기(예시 데이터) ─────────
  var DEMO_DB = null;
  function demoApi(action, d) {
    if (!DEMO_DB) {
      var H = [2, 3, 2, 2, 1, 2, 2, 1], N = ['박성춘', '이대형', '변은정', '한세웅', '김햇살', '방정은', '이영균', '박성춘'];
      var T = ['교사 주도 현장 연구의 가치와 연구윤리', '디지털교육연구대회의 실제', '수업혁신사례연구대회의 실제(초등)', '수업혁신사례연구대회의 실제(중등)', '[실습] 현장 맞춤 연구 주제 선정', '인성교육실천사례연구대회의 실제', '수업 영상 촬영 및 편집 방법(영상·방송연구대회)', '연구하는 교사되기 로드맵(종합 질의응답)'];
      var lecs = [], base = {}, days = { '1기': [['2027-01-25', '월'], ['2027-01-26', '화'], ['2027-01-27', '수']], '2기': [['2027-02-15', '월'], ['2027-02-16', '화'], ['2027-02-17', '수']] };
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
    if (action === 'teacherSave') db.resp[db.me] = { at: '방금', items: d.items, avail: d.avail, reason: d.reason, note: d.note, replies: (db.resp[db.me] || {}).replies || {} };
    if (action === 'teacherReply') { var r = db.resp[db.me] = db.resp[db.me] || { at: '', items: {}, avail: {}, replies: {} }; r.replies[d.from + '|' + d.lec + '|' + d.n] = { ok: d.ok, memo: d.memo, at: '방금' }; }
    var names = {}; db.lecs.forEach(function (l) { if (l.name) names[l.name] = 1; });
    var mineOf = function (n) { return db.lecs.filter(function (l) { return l.name === n; }).map(function (l) { return l.id; }); };
    return Promise.resolve(JSON.parse(JSON.stringify({ ok: true, me: db.me, mine: mineOf(db.me), state: db.final ? 'final' : 'open', due: '12월 8일(화)까지', notice: '', lecs: db.lecs, days: db.days, base: db.base, final: db.final, finalAt: db.final ? '2026-12-10 18:00' : '',
      my: db.resp[db.me] || null, mail: 'gottkf1208@snu.ac.kr',
      people: Object.keys(names).map(function (n) { var r = db.resp[n] || {}; return { name: n, status: SC.statusOf(db.resp[n], mineOf(n)), at: r.at || '', avail: r.avail || {}, items: r.items || {}, replies: r.replies || {} }; }) })));
  }

  // ───────── 시작 ─────────
  $('#logout').onclick = function () { save(null); var b = $('.bar'); if (b) b.remove(); D = null; history.replaceState(null, '', location.pathname + location.search); renderLogin(); };
  window.addEventListener('beforeunload', function (e) { if (UI && UI.dirty && D && D.state !== 'final') { e.preventDefault(); e.returnValue = ''; } });
  var hk = (location.hash.match(/[#&]k=([^&]+)/) || [])[1], saved = load();
  if (hk) { history.replaceState(null, '', location.pathname + location.search); enter({ key: decodeURIComponent(hk) }); }
  else if (DEMO) enter({ key: 'demo' });
  else if (saved && saved.key) enter({ key: saved.key });
  else renderLogin();
})();
