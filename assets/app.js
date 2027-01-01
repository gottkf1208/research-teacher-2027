/* 연구하는 교사되기 2027 · 연수 운영 사이트 */
(function () {
  'use strict';

  var API = (window.SITE_CONFIG && window.SITE_CONFIG.API_URL || '').trim();
  var API2 = (window.SITE_CONFIG && window.SITE_CONFIG.API_FALLBACK || '').trim();   // 앞단이 답하지 못할 때 쓰는 구글 서버 주소
  var DEMO = !API;
  var C = null; // 공개 콘텐츠 캐시

  var SIDO = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];

  // ───────── 페이지 정의 ─────────
  var GROUPS = {
    guide: { name: '연수 안내', en: '일정과 시간표, 접속 방법을 한 곳에서 확인하세요.', qk: 'snu', tabs: [['guide', '연수 개요'], ['schedule', '일정·시간표'], ['access', '접속 안내']] },
    attend: { name: '출석체크', en: '연수 당일, 출석체크만 누르고 강의실에 들어가요.', qk: 'teacher', tabs: [] },
    materials: { name: '연수자료', en: '강의 자료를 내려받고 바로 볼 수 있어요.', qk: 'researcher', tabs: [] },
    talk: { name: '공지·FAQ', en: '새 소식과 자주 묻는 질문을 먼저 확인해 보세요.', qk: 'researcher', tabs: [['notice', '공지사항'], ['faq', '자주 묻는 질문']] },
    board: { name: '게시판', en: '궁금한 점과 환불 요청을 남기면 운영팀이 답해 드려요.', qk: 'teacher', tabs: [['qna', 'Q&A'], ['refund', '환불 요청']] },
    self: { name: '셀프 서비스', en: '현금영수증 번호, 이수정보, 내 현황을 메일 없이 바로 처리하세요.', qk: 'snu', tabs: [['request', '셀프 신청'], ['info', '이수정보 입력'], ['status', '내 현황 조회']] }
  };
  var PAGES = {
    guide: { g: 'guide', t: '연수 개요', r: renderGuide },
    schedule: { g: 'guide', t: '일정·시간표', r: renderSchedule },
    access: { g: 'guide', t: '접속 안내', r: renderAccess },
    notice: { g: 'talk', t: '공지사항', r: renderNotice },
    faq: { g: 'talk', t: '자주 묻는 질문', r: renderFaq },
    attend: { g: 'attend', t: '출석체크', r: renderAttend },
    materials: { g: 'materials', t: '연수자료', r: renderMaterials },
    qna: { g: 'board', t: 'Q&A', r: function (v) { renderBoard(v, 'Q&A'); } },
    refund: { g: 'board', t: '환불 요청', r: function (v) { renderBoard(v, '환불요청'); } },
    request: { g: 'self', t: '셀프 신청', r: renderRequest },
    info: { g: 'self', t: '이수정보 입력', r: renderInfo },
    status: { g: 'self', t: '내 현황 조회', r: renderStatus },
    privacy: { g: null, t: '개인정보 처리 안내', r: renderPrivacy }
  };

  // ───────── 공통 ─────────
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function linkify(s) { return esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener" style="color:var(--accent-blue);text-decoration:underline">$1</a>'); }
  function won(n) { return Number(n || 0).toLocaleString('ko-KR') + '원'; }

  // 몰릴 때를 대비: 시간 제한을 두고, 다시 보내도 안전한 요청만 간격을 벌려 자동으로 다시 보낸다
  var RETRY = { content: 3, attend: 5, status: 3, boardList: 3, boardView: 3, materials: 3 };
  function once(action, data, ms, base) {
    base = base || API;
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, ms);
    var opt = action === 'content' ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 프리플라이트 없이 앱스 스크립트로 전송
      body: JSON.stringify({ action: action, data: data })
    };
    if (ctl) opt.signal = ctl.signal;
    return fetch(action === 'content' ? base + '?action=content' : base, opt).then(function (r) { return r.text(); }).then(function (t) {
      clearTimeout(timer);
      try { return JSON.parse(t); } catch (e) { throw new Error('busy'); } // 접속이 몰리면 JSON 대신 안내 페이지가 온다
    }, function (e) { clearTimeout(timer); throw e; });
  }
  function api(action, data, onRetry) {
    if (DEMO) return demoApi(action, data);
    var max = RETRY[action] || 1, n = 0, down = false;
    function attempt() {
      n++;
      // 앞단(Cloudflare)이 바쁘다고 답하면 앞단에 한 번 더 묻고, 그래도 안 되거나 아예 닿지 못하면 구글 서버로 보낸다
      //  (몰릴 때 모두가 한꺼번에 구글 서버로 넘어가 그쪽까지 막히지 않게)
      return once(action, data, 25000, API2 && (down || n > 2) ? API2 : API).catch(function (e) {
        if (e instanceof TypeError) down = true;
        if (n >= max && !(API2 && n === 1 && e instanceof TypeError)) throw e;   // 앞단에 아예 닿지 못했으면 글쓰기도 구글 서버로 한 번 더 보낸다
        var waitMs = Math.min(1200 * Math.pow(1.8, n - 1), 9000) * (0.6 + Math.random() * 0.8);
        if (onRetry) onRetry(n, max);
        return new Promise(function (ok) { setTimeout(ok, waitMs); }).then(attempt);
      });
    }
    return attempt();
  }

  // 안내 내용은 지난번에 받아 둔 것으로 화면을 바로 그리고, 새 내용은 뒤에서 받아 달라졌을 때만 다시 그린다
  var C_KEY = 'snu27_content', cText = '', cBusy = null, touched = false;
  function fetchContent() {
    if (!cBusy) cBusy = api('content').then(function (res) {
      if (!res.ok) throw new Error(res.error || '불러오기 실패');
      var t = JSON.stringify(res), changed = t !== cText;
      C = res; cText = t; try { localStorage.setItem(C_KEY, t); } catch (e) {}
      fillFooter(); return changed;
    });
    return cBusy;
  }
  function refreshContent() {
    fetchContent().then(function (changed) { if (changed && !touched) redraw(); }, function () {
      cBusy = null; setTimeout(refreshContent, 60000);   // 서버가 잠깐 답하지 못하면 받아 둔 안내로 버티고 1분 뒤 다시
    });
  }
  function loadContent() {
    if (C) return Promise.resolve(C);
    var t = null, old = null;
    try { t = localStorage.getItem(C_KEY); old = JSON.parse(t || 'null'); } catch (x) {}
    if (old && old.ok) { C = old; cText = t; fillFooter(); refreshContent(); return Promise.resolve(C); }
    return fetchContent().then(function () { return C; }, function (e) { cBusy = null; throw e; });
  }
  function redraw() {
    var key = (location.hash.replace(/^#\/?/, '').split('?')[0]) || '';
    if (!key) return renderHome();
    if (PAGES[key]) PAGES[key].r($('#view'));
  }

  function fillFooter() {
    $('#ftTitle').textContent = C.site.title || '연구하는 교사되기 2027';
    $('#ftOrg').textContent = '연수기관 : ' + (C.site.org || '') + '  ·  운영 : ' + (C.site.operator || '');
    $('#ftMail').textContent = C.site.email || '';
    $('#mailLink').href = 'mailto:' + (C.site.email || '');
  }

  // ───────── 라우터 ─────────
  function route() {
    var key = (location.hash.replace(/^#\/?/, '').split('?')[0]) || '';
    $('#gnb').classList.remove('open');
    touched = false;
    if (!key) return renderHome();
    var p = PAGES[key];
    if (!p) { location.hash = '#/'; return; }
    renderChrome(key, p);
    $('#view').innerHTML = '<div class="loading">불러오는 중…</div>';
    loadContent().then(function () { p.r($('#view')); }).catch(showLoadError);
    window.scrollTo(0, 0);
  }

  var QK_EYES = { snu: [27.4, 60.5, 50.2, 12.1, 12.5], researcher: [27, 60.3, 41.6, 12.4, 14.8], teacher: [27.2, 60.4, 45.4, 12.2, 13.8] };
  function qkHead(kind, cls, label) {
    var e = QK_EYES[kind], lid = function (x) { return '<i class="lid" style="left:' + x + '%;top:' + e[2] + '%;width:' + e[3] + '%;height:' + e[4] + '%"></i>'; };
    return '<button type="button" class="qk ' + cls + '" aria-label="' + label + '"><span><img src="assets/img/qk-' + kind + '.webp" alt="">' + lid(e[0]) + lid(e[1]) + '</span></button>';
  }
  var ORBS = '<span class="orb o1"></span><span class="orb o2"></span><span class="orb o3"></span>';
  function renderChrome(key, p) {
    document.body.classList.remove('is-home');
    var g = p.g ? GROUPS[p.g] : { name: p.t, en: '', tabs: [] };
    $('#hero').innerHTML = '<section class="hero sub">' + ORBS + '<div class="wrap"><div><h1>' + esc(g.name) + '</h1><p>' + esc(g.en) + '</p></div>' + (g.qk ? qkHead(g.qk, 'solo', '쿼카') : '') + '</div></section>';
    qkBind($('#hero'));
    $('#subtabs').innerHTML = g.tabs.length ? '<div class="subtabs"><div class="wrap"><ul>' + g.tabs.map(function (t) {
      var on = t[0] === key;
      return '<li class="' + (on ? 'on' : '') + '"><a class="' + (on ? 'on' : '') + '" href="#/' + t[0] + '">' + (on ? '<small>' + esc(g.name) + '</small>' : '') + esc(t[1]) + '</a></li>';
    }).join('') + '</ul></div></div>' : '';
    $('#ptitle').innerHTML = !g.tabs.length ? '' : '<div class="ptitle"><div class="wrap"><h2>' + esc(p.t) + '</h2><div class="crumb"><a class="home" href="#/" aria-label="홈"><i class="xi-home"></i></a><span>' + esc(g.name) + '</span><span>' + esc(p.t) + '</span></div></div></div>';
    $$('#gnb a').forEach(function (a) {
      var on = a.dataset.page ? a.dataset.page === key : a.dataset.group === p.g;
      a.classList.toggle('on', on);
    });
  }

  function showLoadError(e) {
    $('#view').innerHTML = '<div class="result fail"><i class="xi-error-o"></i><h4>정보를 불러오지 못했어요</h4><p class="note">잠시 후 새로고침해 주세요. 계속 안 되면 문의 메일로 알려 주세요.<br>(' + esc(e && e.message) + ')</p></div>';
  }

  // ───────── 홈 ─────────
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function dayDiff(a, b) { var x = a.split('-'), y = b.split('-'); return Math.round((new Date(+y[0], +y[1] - 1, +y[2]) - new Date(+x[0], +x[1] - 1, +x[2])) / 86400000); }
  function termDays(t) { var seen = {}, out = []; C.schedule.forEach(function (x) { if (x.term === t && !seen[x.date]) { seen[x.date] = 1; out.push(x); } }); return out.sort(function (x, y) { return x.date < y.date ? -1 : 1; }); }
  function termRange(t) { var d = termDays(t); return d.length ? md(d[0].date) + '(' + d[0].dow + ') ~ ' + md(d[d.length - 1].date) + '(' + d[d.length - 1].dow + ')' : '일정 안내 예정'; }

  // ───────── 쿼카 움직임: 숨쉬기·깡충·눌렀을 때 반응·말풍선 ─────────
  var sayTimer = null, sayLoop = null;
  function qkSay(text) {
    var el = $('#hhSay'); if (!el) return;
    clearInterval(sayTimer); el.classList.add('on');
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, i = 0;
    if (reduce) { el.textContent = text; return; }
    el.textContent = '';
    sayTimer = setInterval(function () { i++; el.textContent = text.slice(0, i); if (i >= text.length) clearInterval(sayTimer); }, 38);
  }
  function qkBind(root) {
    $$('.qk', root).forEach(function (q) {
      q.onclick = function () {
        q.classList.remove('boing'); void q.offsetWidth; q.classList.add('boing');
        if (q.dataset.say) { clearInterval(sayLoop); qkSay(q.dataset.say); }
      };
      q.addEventListener('animationend', function (e) { if (e.animationName === 'qk-boing') q.classList.remove('boing'); });
    });
    var stage = $('.hh-stage', root); if (!stage || !window.matchMedia) return;
    var sec = stage.closest('section'), tick = 0;
    // 스크롤하면 배경과 캐릭터가 살짝 따라 움직인다
    window.onscroll = function () {
      if (tick || !document.body.contains(sec)) return;
      tick = requestAnimationFrame(function () { tick = 0; sec.style.setProperty('--sy', Math.min(1, window.scrollY / 480).toFixed(3)); });
    };
    if (!matchMedia('(hover: hover)').matches) return;
    var cl = function (n) { return Math.max(-1.5, Math.min(1.5, n)).toFixed(2); };
    sec.onmousemove = function (e) { var r = stage.getBoundingClientRect(); sec.style.setProperty('--lx', cl((e.clientX - (r.left + r.width / 2)) / (r.width / 2))); sec.style.setProperty('--ly', cl((e.clientY - (r.top + r.height / 2)) / (r.height / 2))); };
    sec.onmouseleave = function () { sec.style.setProperty('--lx', 0); sec.style.setProperty('--ly', 0); };
  }

  // ───────── 홈 ─────────
  function renderHome() {
    document.body.classList.add('is-home');
    $('#hero').innerHTML = '<section class="home-hero">' + ORBS + '<div class="wrap"><div class="hh-text"><p class="eyebrow"><span class="chip">교원 직무연수</span>서울대학교 사범대학 교육연수원</p><h1>연구하는 교사되기 <em>2027</em></h1><p class="lead">교사를 위한 현장 교육 연구 실천의 방법과 실제</p><div class="hh-tags" id="hhTags"></div><div class="hh-btns"><a class="btn navy" href="#/attend"><i class="xi-check-circle-o"></i>출석체크</a><a class="btn line" href="#/schedule"><i class="xi-calendar-check"></i>강의 시간표</a><button type="button" class="btn line" id="hbNotice"><i class="xi-bell-o"></i>공지사항</button><button type="button" class="btn line" id="hbGlance"><i class="xi-list"></i>한눈에 보기</button><button type="button" class="btn kakao" id="hbAdd" hidden><i class="xi-kakaotalk"></i>추가 신청</button></div></div>' +
      '<div class="hh-stage"><i class="spk s1"></i><i class="spk s2"></i><i class="spk s3"></i><i class="spk s4"></i><div class="hh-say" id="hhSay" aria-live="polite"></div>' +
      qkHead('snu', 'q1', '서울대 쿼카') + '' +
      qkHead('researcher', 'q2', '연구원 쿼카') + '' +
      qkHead('teacher', 'q3', '선생님 쿼카') + '</div></div></section>';
    $('#subtabs').innerHTML = '';
    $('#ptitle').innerHTML = '';
    $$('#gnb a').forEach(function (a) { a.classList.remove('on'); });
    qkBind($('#hero'));
    $('#hbNotice').onclick = function () { loadContent().then(popNotice); };
    $('#hbGlance').onclick = function () { loadContent().then(popGlance); };
    $('#hbAdd').onclick = function () { loadContent().then(function () { popAdd(); }); };
    var v = $('#view');
    v.innerHTML = '<div class="loading">불러오는 중…</div>';
    loadContent().then(function () {
      if (!document.body.classList.contains('is-home')) return;
      var ts = ymd(new Date());
      var all = C.schedule.slice().sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : hm(x.start) - hm(y.start); });
      var up = all.filter(function (x) { return x.date >= ts; })[0];
      var first = all[0], last = all[all.length - 1];
      var timeTxt = first ? first.start + '~' + all.filter(function (x) { return x.date === first.date; }).slice(-1)[0].end : '';

      // 첫 화면: 기수별 날짜 꼬리표
      $('#hhTags').innerHTML = C.terms.map(function (t) { return '<span class="tag"><b>' + esc(t) + '</b>' + esc(termRange(t)) + '</span>'; }).join('') + (timeTxt ? '<span class="tag soft">매일 ' + esc(timeTxt) + ' · Zoom</span>' : '');

      // 다가오는 연수 카드
      var next, msg;
      if (up) {
        var td = termDays(up.term), d0 = dayDiff(ts, td[0].date), nth = td.map(function (x) { return x.date; }).indexOf(ts) + 1;
        var badge = nth ? '오늘 ' + nth + '일차' : d0 > 0 ? 'D-' + d0 : '진행 중';
        next = '<small>' + (nth || d0 <= 0 ? '지금 진행 중인 연수' : '다가오는 연수') + '</small><strong>' + esc(up.term) + '<em>' + esc(badge) + '</em></strong><p>' + esc(termRange(up.term)) + '<br>매일 ' + esc(timeTxt) + ' · 실시간 원격(Zoom)</p>' +
          (nth ? '<a class="btn white" href="#/attend">출석체크 하러 가기<i class="xi-arrow-right"></i></a>' : '<a class="btn white" href="#/schedule">시간표 확인하기<i class="xi-arrow-right"></i></a>');
        msg = nth ? '오늘은 ' + up.term + ' ' + nth + '일차예요. 출석체크 잊지 마세요!' : d0 > 0 ? up.term + ' 시작까지 ' + d0 + '일 남았어요 : )' : up.term + ' 연수가 진행 중이에요.';
      } else {
        next = '<small>연수 일정</small><strong>' + (last ? '모든 기수 종료' : '일정 안내 예정') + '</strong><p>' + (last ? '함께해 주셔서 고맙습니다.<br>이수정보와 내 현황을 확인해 주세요.' : '일정이 정해지면 여기에 가장 먼저 알려 드릴게요.') + '</p><a class="btn white" href="#/status">내 현황 보기<i class="xi-arrow-right"></i></a>';
        msg = last ? '함께 연구해 주셔서 고맙습니다 : )' : '일정은 곧 알려 드릴게요!';
      }
      var says = [msg, '강의 시간표는 바로 아래에 있어요.', '궁금한 건 오른쪽 아래 쿼카에게 물어보세요.'];
      var q = $$('.hh-stage .qk');
      if (q[0]) q[0].dataset.say = '이수 기준: ' + (C.site.criteria || '공지사항을 확인해 주세요');
      if (q[1]) q[1].dataset.say = '오늘도 같이 연구해요. 궁금한 건 언제든 물어보세요!';
      if (q[2]) q[2].dataset.say = '선생님, 오늘도 정말 수고 많으셨어요 : )';
      clearInterval(sayLoop); var si = 0; qkSay(says[0]);
      sayLoop = setInterval(function () { if (!$('#hhSay')) return clearInterval(sayLoop); si = (si + 1) % says.length; qkSay(says[si]); }, 7000);

      var notices = C.notices.slice(0, 5);
      v.innerHTML =
        '<div class="dock"><div class="tiles">' +
        tile('#/attend', 'xi-check-circle-o', '출석체크', '출석하고 강의실 입장') +
        tile('#/schedule', 'xi-calendar-check', '강의 시간표', '기수별 일정과 강사') +
        tile('#/materials', 'xi-presentation', '연수자료', '강의 자료 내려받기') +
        tile('#/info', 'xi-pen-o', '이수정보 입력', '이수증 발급에 필요') +
        tile('#/request', 'xi-exchange', '취소 · 현금영수증', '메일 없이 바로 신청') +
        tile('#/qna', 'xi-forum', 'Q&A·환불', '게시판에 남기기') +
        tile('#/status', 'xi-search', '내 현황', '신청·출석·이수 조회') +
        tile('#/faq', 'xi-help-o', '자주 묻는 질문', '먼저 찾아보기') +
        '</div><aside class="next">' + next + '</aside></div>' +
        '<section class="hcard"><header><h3><i class="xi-calendar-check"></i>강의 시간표</h3><a href="#/schedule">크게 보기<i class="xi-angle-right-min"></i></a></header><div class="hcard-b" id="homeTT"></div></section>' +
        '<section class="poster-sec">' + posterHtml() + '</section>';
      renderSchedule($('#homeTT'), true);
      if (addOpen().length) { $('#hbAdd').hidden = false; popAdd(true); }
    }).catch(showLoadError);
    window.scrollTo(0, 0);
  }
  // 첫 화면 팝업: 공지사항, 한눈에 보기
  function homePop(title, html) {
    var d = document.createElement('dialog'); d.className = 'hpop';
    d.innerHTML = '<header><h3>' + esc(title) + '</h3><button type="button" class="hpop-x" aria-label="닫기">×</button></header><div class="hpop-b">' + html + '</div><footer><button type="button" class="btn navy hpop-ok">확인</button></footer>';
    document.body.appendChild(d);
    var close = function () { if (d.open) d.close(); d.remove(); };
    $('.hpop-x', d).onclick = close; $('.hpop-ok', d).onclick = close;
    d.addEventListener('click', function (e) { if (e.target === d) close(); });
    d.addEventListener('close', function () { d.remove(); });
    $$('a', d).forEach(function (a) { a.addEventListener('click', close); });
    d.showModal();
  }
  // 추가 신청 안내 팝업 (2026-12-26): 연수원 신청은 끝났고, 미입금·취소로 남은 자리를 카카오톡 채널로 받는다.
  // 기수별로 연수 시작 전날까지만 보이고, 두 기수 모두 지나면 팝업과 버튼이 사라진다.
  var KAKAO_CH = 'https://pf.kakao.com/_fxgxaeX', ADD_KEY = 'snu27_addpop', addShown = false;
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function addOpen() { var today = ymd(new Date()); return C.terms.filter(function (t) { var d = termDays(t); return d.length && today < d[0].date; }); }
  function popAdd(auto) {
    var terms = addOpen(); if (!terms.length) return;
    if (auto) { if (addShown || document.querySelector('dialog[open]')) return; try { if (localStorage.getItem(ADD_KEY) === ymd(new Date())) return; } catch (e) {} }
    addShown = true;
    var d = document.createElement('dialog'); d.className = 'hpop apop';
    d.innerHTML = '<button type="button" class="hpop-x" aria-label="닫기">×</button>' +
      '<div class="apop-top" tabindex="-1" autofocus><img src="assets/img/qk-snu.webp" alt="" width="640" height="682"><div><span class="chip">추가 신청</span><h3>남은 자리,<br>카카오톡 채널로 신청 받아요</h3></div></div>' +
      '<div class="hpop-b"><p class="apop-lead">연수원 홈페이지 신청은 끝났지만, 미입금·취소로 생긴 자리에 추가 신청을 받고 있어요.</p><div class="hpop-g">' +
      '<dl><dt>연수 기간</dt><dd>' + terms.map(function (t) { return '<span><em>' + esc(t) + '</em>2027. ' + esc(termRange(t)) + '</span>'; }).join('') + '<span class="sub">매일 13:00~18:00 · 실시간 Zoom · 15시간 직무연수</span></dd></dl>' +
      '<dl><dt>연수비</dt><dd>100,000원</dd></dl>' +
      '<dl class="apop-how"><dt>신청 방법</dt><dd><p>카카오톡 채널 <strong>27연구하는교사되기</strong> 1:1 채팅으로 신청해 주세요.<span class="sub">QR을 휴대폰 카메라로 찍으면 채널이 바로 열려요.</span></p><img class="apop-qr" src="assets/img/qr-kakao.webp" alt="카카오톡 채널 27연구하는교사되기 QR 코드" width="520" height="520"></dd></dl>' +
      '</div><p class="apop-note">신청을 확인한 뒤 입금 계좌와 기한을 채널로 안내해 드려요. 남은 자리가 차면 마감돼요.</p></div>' +
      '<footer><button type="button" class="apop-today">오늘 하루 보지 않기</button><a class="btn kakao" href="' + KAKAO_CH + '" target="_blank" rel="noopener"><i class="xi-kakaotalk"></i>카카오톡 채널로 신청하기</a></footer>';
    document.body.appendChild(d);
    var close = function () { if (d.open) d.close(); d.remove(); };
    $('.hpop-x', d).onclick = close;
    $('.apop-today', d).onclick = function () { try { localStorage.setItem(ADD_KEY, ymd(new Date())); } catch (e) {} close(); };
    d.addEventListener('click', function (e) { if (e.target === d) close(); });
    d.addEventListener('close', function () { d.remove(); });
    d.showModal();
  }
  function popNotice() {
    var ns = C.notices.slice(0, 6);
    homePop('공지사항', (ns.length ? '<ul class="hpop-n">' + ns.map(function (n) {
      return '<li><a href="#/notice?i=' + C.notices.indexOf(n) + '"><b>' + (n.pinned ? '<span class="chip sm">공지</span>' : '') + esc(n.title) + '</b><time>' + esc(wd(n.date)) + '</time></a></li>';
    }).join('') + '</ul>' : '<p class="hpop-e">등록된 공지가 없어요.</p>') + '<p class="hpop-more"><a href="#/notice">공지사항 전체 보기</a></p>');
  }
  function popGlance() {
    var row = function (k, v) { return '<dl><dt>' + k + '</dt><dd>' + v + '</dd></dl>'; };
    var step = function (i) { return C.terms.map(function (t) { var x = (TERM_INFO[t] || [])[i]; return x ? '<span><em>' + esc(t) + '</em>' + esc(x[1]) + '</span>' : ''; }).join(''); };
    homePop('한눈에 보기', '<div class="hpop-g">' +
      row('연수 기간', C.terms.map(function (t) { return '<span><em>' + esc(t) + '</em>' + esc(termRange(t)) + '</span>'; }).join('') + '<span class="sub">매일 13:00~18:00 · 실시간 원격(Zoom)</span>') +
      row('신청 기간', step(0)) + (addOpen().length ? row('추가 신청', '미입금·취소로 생긴 자리는 카카오톡 채널로 받아요. <a href="' + KAKAO_CH + '" target="_blank" rel="noopener">채널 열기</a>') : '') + row('확정 문자', step(1)) + row('입금 마감', step(2)) +
      row('이수 기준', esc(C.site.criteria)) +
      row('이수정보 마감', '<b>' + esc(infoDue()) + '</b>') +
      row('꼭 확인', '신청한 뒤에는 기수(1기↔2기)를 바꿀 수 없어요.') +
      row('문의', 'Q&A 게시판이 가장 빨라요. <a href="#/qna">글 남기기</a>') + '</div>');
  }
  function tile(href, icon, title, desc) { return '<a class="tile" href="' + href + '"><span class="ic"><i class="' + icon + '"></i></span><b>' + esc(title) + '</b><small>' + esc(desc) + '</small></a>'; }
  function quick(href, icon, title, desc) { return '<a href="' + href + '"><i class="' + icon + '"></i><b>' + esc(title) + '</b><span>' + esc(desc) + '</span></a>'; }

  // ───────── 연수 안내 ─────────
  // 홍보 포스터 2장: 화면에는 1400px, 누르면 원본 크기
  function posterHtml() {
    var one = function (n, cap) {
      var version = n === 1 ? '?p=20261210' : '?p=2';
      return '<figure><a href="assets/poster/poster' + n + '_full.jpg' + version + '" target="_blank" rel="noopener"><img src="assets/poster/poster' + n + '.jpg' + version + '" alt="' + cap + (n === 1 ? ' · 1기 12.14.~12.18., 2기 12.21.~12.25., 입금 마감 12.31.' : '') + '" width="1400" height="' + (n === 1 ? 1979 : 1978) + '" loading="lazy"></a>' +
        '<figcaption><b>' + cap + '</b><span><a href="assets/poster/poster' + n + '_full.jpg' + version + '" target="_blank" rel="noopener">크게 보기</a><a href="assets/poster/poster' + n + '_full.jpg' + version + '" download="2027_연구하는교사되기_포스터' + n + '.jpg">내려받기</a></span></figcaption></figure>';
    };
    return '<h3 class="sec">홍보 포스터</h3><div class="posters">' + one(1, '연수 안내 · 강사진') + one(2, '2026 수강생 찐 후기') + '</div><p style="margin-top:10px;font-size:14px"><a href="assets/poster/2027_research_teacher_poster.pdf?p=20261210" download="2027_연구하는교사되기_홍보포스터.pdf">포스터 2장을 PDF 한 파일로 받기</a></p>';
  }
  function renderGuide(v) {
    var s = C.site;
    v.innerHTML = '<div class="narrow"><h3 class="sec">연수 개요</h3><table class="info-table">' +
      row('연수명', s.title) + row('연수기관', s.org) + row('운영', s.operator) +
      row('기수', C.terms.join(' / ')) + row('연수 방식', '실시간 원격(Zoom), 기수별 15시간') +
      row('이수 기준', s.criteria) + (s.fee ? row('연수비', won(s.fee)) : '') +
      '</table><h3 class="sec">이렇게 진행돼요</h3><div class="steps">' +
      '<div><b>STEP 1</b><strong>연수원 신청·입금</strong>교육연수원 홈페이지에서 신청해요. 1기 12.14.(월) 10:00~12.18.(금) 18:00, 2기 12.21.(월) 10:00~12.25.(금) 18:00. 확정 문자를 받은 뒤 두 기수 모두 12.31.(목)까지 입금해 주세요. 연수원 홈페이지 신청은 마감됐고, 남은 자리는 <a href="' + KAKAO_CH + '" target="_blank" rel="noopener" style="text-decoration:underline;font-weight:700">카카오톡 채널</a>로 추가 신청을 받아요.</div>' +
      '<div><b>STEP 2</b><strong>이수정보 입력</strong>이 사이트에서 마감 전까지 입력</div>' +
      '<div><b>STEP 3</b><strong>연수 참여·이수</strong>Zoom 출석 80% 이상 → 이수증·나이스 등재(연수원)</div>' +
      '</div><h3 class="sec">꼭 확인해 주세요</h3><table class="info-table">' +
      row('기수 변경', '2027년에는 기수 변경을 받지 않습니다. 신청한 기수 그대로 참여해 주세요. 다른 기수 날짜로 대신 듣는 것도 안 돼요.') +
      row('취소·환불', '참여가 어려우면 연수 시작 전날까지 Q&A·환불 > 환불 요청으로 취소해 주세요.') +
      row('연수원 처리', '신청 접수, 이수증 발급, 나이스 등재는 교육연수원에서 처리해요.') +
      row('이 사이트', '현금영수증 번호와 이수정보는 셀프 서비스에서 입력해요.') +
      row('협조 공문', '소속 학교 수강 협조 공문은 발급하지 않아요.') +
      '</table></div><div class="poster-sec">' + posterHtml() + '</div>';
  }
  function infoDue() {
    if (C.deadlines.info) return C.deadlines.info;
    var last = {}; (C.schedule || []).forEach(function (x) { if (!last[x.term] || x.date > last[x.term]) last[x.term] = x.date; });
    var t = C.terms.filter(function (k) { return last[k]; }).map(function (k) { return k + ' ' + wd(last[k]).replace(/^\d+-0?(\d+)-0?(\d+)/, '$1.$2'); });
    return '기수별 연수 마지막 날 19:00' + (t.length ? ' (' + t.join(', ') + ')' : '');
  }
  function row(k, val) { return '<tr><th>' + esc(k) + '</th><td>' + esc(val) + '</td></tr>'; }

  var curTerm = null;
  function hm(t) { var m = String(t || '').match(/(\d+):(\d+)/); return m ? +m[1] * 60 + +m[2] : 0; }
  // 날짜 뒤에 요일 붙이기: '2027-01-25 13:00' → '2027-01-25(월) 13:00'
  function wd(v) {
    return String(v == null ? '' : v).replace(/(\d{4})[-.](\d{1,2})[-.](\d{1,2})(?!\.?\s?\()/, function (m, y, mo, d) { var t = new Date(+y, +mo - 1, +d); return isNaN(t) ? m : m + '(' + DOW[t.getDay()] + ')'; });
  }
  function md(d) { var m = String(d).match(/\d+-(\d+)-(\d+)/); return m ? +m[1] + '.' + +m[2] : d; }
  // 신청·확정·입금 일정 (2026-12-09 교육연수원 확정). 바뀌면 여기와 FAQ를 같이 고친다.
  var termSteps = function (apply, sms, due) { return [['신청 기간', apply, '교육연수원 홈페이지 신청은 마감됐어요. 남은 자리는 카카오톡 채널로 추가 신청을 받아요'], ['확정 문자', sms, '신청한 휴대폰 번호로 입금 안내와 함께 보내 드려요'], ['입금 마감', due, '입금자명은 이름+휴대폰 뒷 4자리, 개인 계좌이체만 받아요']]; };
  var TERM_INFO = { '1기': termSteps('2026.12.14.(월) 10:00 ~ 12.18.(금) 18:00', '2026.12.18.(금) 18:00 이후', '2026.12.31.(목)까지'), '2기': termSteps('2026.12.21.(월) 10:00 ~ 12.25.(금) 18:00', '2026.12.25.(금) 18:00 이후', '2026.12.31.(목)까지') };
  function hmTxt(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }
  // 강사 사진: 지난번에 받아 둔 것으로 먼저 그리고, 한 번만 새로 받아 바뀐 것을 채운다
  var PH_KEY = 'snu27_photos', PH = null, phBusy = null;
  function paintPhotos(v) {
    var els = $$('.pp-ph[data-ph]', v); if (!els.length) return;
    var draw = function () { els.forEach(function (el) { var src = PH && PH[el.dataset.ph]; if (src && !el.querySelector('img')) { var im = new Image(); im.alt = ''; im.src = src; el.innerHTML = ''; el.appendChild(im); } }); };
    var tag = (C.people || []).map(function (p) { return p.name + p.photo; }).join('|');
    if (!PH) { try { var s = JSON.parse(localStorage.getItem(PH_KEY) || 'null'); if (s && s.tag === tag) PH = s.photos; } catch (e) {} }
    if (PH) return draw();
    phBusy = phBusy || api('people').then(function (r) { if (r && r.ok && r.photos) { PH = r.photos; try { localStorage.setItem(PH_KEY, JSON.stringify({ tag: tag, photos: PH })); } catch (e) {} } }, function () {});
    phBusy.then(function () { phBusy = null; draw(); });
  }
  function renderSchedule(v, brief) {
    var today = new Date(), ts = today.getFullYear() + '-' + ('0' + (today.getMonth() + 1)).slice(-2) + '-' + ('0' + today.getDate()).slice(-2);
    if (!curTerm) {
      // 오늘이 속한 기수, 없으면 다가오는 기수부터 보여준다
      var next = C.schedule.filter(function (x) { return x.date >= ts; })[0];
      curTerm = next ? next.term : C.terms[0];
    }
    var at = C.attend || { before: 30, outBefore: 20, need: 12 };
    var list = C.schedule.filter(function (x) { return x.term === curTerm; });
    var days = [], byDate = {};
    list.forEach(function (x) { if (!byDate[x.date]) { byDate[x.date] = { date: x.date, dow: x.dow, rows: [] }; days.push(byDate[x.date]); } byDate[x.date].rows.push(x); });
    var n = 0, total = 0, people = [], seen = {};
    var bare = function (s) { return String(s || '').replace(/\s*(교수님|선생님)\s*$/, '').replace(/\s/g, ''); };
    var PI = {}; (C.people || []).forEach(function (p) { PI[p.name] = p; });
    var FB = { '박성춘': { img: 'assets/people/park.jpg', org: '전 서울대학교 교수 · 서울대 교육연수원 부원장 · 현 ㈜키인컨설팅 대표', bio: '2023 교육부 장관 표창 · 2021 국회교육위원장 표창 · 2007 미국 사회과교육학회 최우수논문상' }, '이대형': { img: 'assets/people/lee.jpg' } };   // 아직 내지 않은 자료는 포스터에 실린 것으로
    Object.keys(FB).forEach(function (k) { var p = PI[k] = PI[k] || { name: k }; if (!p.photo) p.img = FB[k].img; if (!p.org && FB[k].org) p.org = FB[k].org; if (!p.bio && !p.awards && FB[k].bio) p.bio = FB[k].bio; });
    var shortOrg = function (o) { return String(o || '').trim().split(/\s+/).pop(); };
    var cards = days.map(function (d, i) {
      d.rows.sort(function (x, y) { return hm(x.start) - hm(y.start); });
      var first = d.rows[0], last = d.rows[d.rows.length - 1], dh = 0;
      var lis = d.rows.map(function (x) {
        var h = Math.max(1, Math.round((hm(x.end) - hm(x.start)) / 60)) || 1, from = n + 1; n += h; total += h; dh += h;
        var who = String(x.who || '').trim(), tbd = !who || /미정|섭외/.test(who);
        var m = who.match(/^(.*?)\s*\((.*)\)\s*$/), name = m ? m[1] : who, org = m ? m[2] : '';
        if (!org && PI[bare(name)]) org = shortOrg(PI[bare(name)].org);
        var title = String(x.title || ''), lab = /^\[실습\]/.test(title) ? '실습' : /강의\s*\+.*실습/.test(title) ? '강의+실습' : '', t2 = title.replace(/^\[실습\]\s*/, '');
        if (!tbd && !seen[name]) { seen[name] = 1; people.push({ name: name, org: org, titles: [] }); }
        if (!tbd) people.filter(function (q) { return q.name === name; })[0].titles.push(t2);
        var sp = t2.match(/^(.*?)\s*\((\d+시간 강의)\s*\+\s*(\d+시간 .*실습)\)\s*$/), subs = sp ? [sp[2], sp[3].replace('디지털도구실습', '디지털 도구 실습')] : [];
        return '<li style="flex-grow:' + h + '"><div class="tt-time"><b>' + esc(x.start) + '</b><span>~' + esc(x.end) + '</span></div><div class="tt-body"><small>' + (h > 1 ? from + '~' + n : n) + '차시 · ' + h + '시간<em class="' + (lab ? 'lab' : '') + '">' + (lab || '강의') + '</em></small><strong>' + esc(sp ? sp[1] : t2) + '</strong>' +
          subs.map(function (t) { return '<span class="tt-sub">' + esc(t) + '</span>'; }).join('') +
          (tbd ? '<span class="tt-who tbd">강사 확정 후 안내</span>' : '<span class="tt-who"><i class="xi-user-o"></i><b>' + esc(name) + '</b>' + (org ? '<span>' + esc(org) + '</span>' : '') + '</span>') + '</div></li>';
      }).join('');
      var s0 = hm(first.start), e0 = hm(last.end);
      return '<section class="tt-day' + (d.date === ts ? ' today' : '') + '"><header><b>' + (i + 1) + '일차</b><span>' + esc(md(d.date)) + ' (' + esc(d.dow) + ')</span><em>' + esc(first.start) + '~' + esc(last.end) + ' · ' + dh + '시간</em>' + (d.date === ts ? '<i>오늘</i>' : '') + '</header>' +
        '<p class="tt-flow"><span><b>' + hmTxt(s0 - at.before) + '</b>출석체크 열림</span><span><b>' + esc(first.start) + '</b>강의 시작</span><span><b>' + esc(last.end) + '</b>종료</span></p><ol>' + lis + '</ol></section>';
    }).join('');
    var info = TERM_INFO[curTerm] || [];
    v.innerHTML = '<div class="tt-tabs">' + C.terms.map(function (t) {
      return '<button class="' + (t === curTerm ? 'on' : '') + '" data-t="' + esc(t) + '"><span class="in"><b>' + esc(t) + '</b><span>' + esc(termRange(t)) + '</span></span></button>';
    }).join('') + '</div>' +
      (days.length ? '<p class="tt-sum">매일 <b>' + esc(days[0].rows[0].start) + '~' + esc(days[0].rows[days[0].rows.length - 1].end) + '</b> · 실시간 원격(Zoom) · 총 <b>' + total + '시간(' + n + '차시)</b> · ' + esc(C.site.criteria) + '</p><div class="tt-grid n' + Math.min(days.length, 3) + '">' + cards + '</div>' : '<div class="empty">' + esc(curTerm) + ' 시간표는 곧 안내할게요.</div>') +
      (brief ? '' :
        (info.length ? '<h3 class="sec" style="margin-top:44px">' + esc(curTerm) + ' 신청부터 연수까지</h3><ol class="tt-steps">' + info.map(function (r) { return '<li><small>' + esc(r[0]) + '</small><b>' + esc(r[1]) + '</b><span>' + esc(r[2]) + '</span></li>'; }).join('') +
          '<li class="on"><small>연수</small><b>' + esc(termRange(curTerm)) + '</b><span>매일 ' + (days.length ? esc(days[0].rows[0].start) + '~' + esc(days[0].rows[days[0].rows.length - 1].end) : '') + ' · Zoom</span></li></ol>' : '') +
        (days.length ? '<h3 class="sec" style="margin-top:44px">연수 당일 이렇게 해요</h3><ol class="tt-how">' +
          '<li><b>출석체크</b><span>강의 시작 ' + at.before + '분 전부터 이 사이트 <a href="#/attend">출석체크</a>에서 이름과 휴대폰 번호로 눌러요.</span></li>' +
          '<li><b>강의실 입장</b><span>출석체크를 하면 Zoom 강의실 버튼이 나와요. Zoom 이름은 기수_성명_휴대폰 뒷 4자리(예: 1기_홍길동_1234)로 바꿔 주세요.</span></li>' +
          '<li><b>출석 인정</b><span>출석체크만 눌러 주시면 그날은 출석이에요. 퇴실체크는 누르지 않아도 괜찮아요. 깜빡 놓쳤다면 Q&A 게시판에 남겨 주세요. 챙겨 드릴게요.</span></li>' +
          '<li><b>이수</b><span>' + esc(C.site.criteria) + '이면 이수예요. 다른 기수 날짜로 대신 들을 수는 없어요.</span></li></ol>' : '') +
        (people.length ? '<h3 class="sec" style="margin-top:44px">강사진</h3><ul class="tt-people">' + people.map(function (q) {
          var p = PI[bare(q.name)] || {}, lines = function (s) { return String(s || '').split(/\n+/).map(function (x) { return x.replace(/^[\s·•\-–*]+/, '').trim(); }).filter(String); };
          var bio = lines(p.bio), aw = lines(p.awards), main = bio.length ? bio : aw, more = bio.length ? aw.filter(function (x) { return bio.indexOf(x) < 0; }) : [];
          var ul = function (a) { return '<ul>' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; };
          var has = p.degree || main.length || more.length;
          return '<li>' + (has ? '<details><summary>' : '') + '<div class="pp-top"><span class="pp-ph"' + (p.photo ? ' data-ph="' + esc(p.name) + '"' : '') + '>' + (p.img && !/외 강사진/.test(q.name) ? '<img src="' + p.img + '" alt="">' : '<i class="' + (/외 강사진/.test(q.name) ? 'xi-users' : 'xi-user-o') + '"></i>') + '</span><div><b>' + esc(q.name) + '</b>' + ((p.org || q.org) ? '<em>' + esc(p.org || q.org) + '</em>' : '') + '<span>' + q.titles.map(esc).join('<br>') + '</span></div></div>' +
            (has ? '<span class="pp-more"><i class="pp-closed">약력·경력 보기</i><i class="pp-open">접기</i></span></summary><div class="pp-bio">' + (p.degree ? '<p>' + esc(p.degree) + '</p>' : '') + (main.length ? ul(main) : '') + (more.length ? ul(more) : '') + '</div></details>' : '') + '</li>';
        }).join('') + '</ul>' : '')) +
      '<p class="note" style="margin-top:20px">강사와 강의 순서는 사정에 따라 일부 바뀔 수 있어요. 바뀌면 이 화면에 가장 먼저 반영돼요. 강의 사이 쉬는 시간은 확정되면 안내할게요.</p>';
    $$('.tt-tabs button', v).forEach(function (b) { b.onclick = function () { curTerm = b.dataset.t; renderSchedule(v, brief); }; });
    if (!brief) paintPhotos(v);
  }

  function renderAccess(v) {
    v.innerHTML = '<div class="narrow"><h3 class="sec">기수별 접속 링크</h3><table class="info-table">' +
      C.terms.map(function (t) {
        return '<tr><th>' + esc(t) + '</th><td><span class="note"><i class="xi-lock-o"></i> Zoom 링크와 오픈채팅방 주소는 입금 확인 후 열려요.</span> <a class="btn line" style="height:40px;padding:0 18px" href="#/status">내 현황에서 보기</a></td></tr>';
      }).join('') +
      ('<tr><th>연수자료</th><td><a class="btn line" style="height:40px;padding:0 18px" href="#/materials">연수자료 보기</a></td></tr>' + '') +
      '</table><h3 class="sec">출석이 인정되려면</h3><div class="box"><ul style="margin:0;padding-left:20px">' +
      '<li>연수 당일 <a href="#/attend" style="text-decoration:underline"><b>출석체크</b></a>만 눌러 주시면 그날은 출석이에요. 누르면 강의실(Zoom) 버튼이 바로 나와요.</li>' +
      '<li>Zoom 이름은 <b>기수_성명_휴대폰 뒷 4자리</b>(예: 1기_홍길동_1234)로 바꿔 주세요.</li>' +
      '<li>출석체크를 놓쳤다면 <a href="#/qna?w=1" style="text-decoration:underline">Q&A 게시판</a>에 남겨 주세요. 확인해서 챙겨 드릴게요.</li>' +
      '<li>' + esc(C.site.criteria) + '이어야 이수돼요.</li></ul></div></div>';
  }

  // ───────── 공지·FAQ ─────────
  function renderNotice(v) {
    var m = location.hash.match(/[?&]i=(\d+)/);
    if (m && C.notices[+m[1]]) {
      var n = C.notices[+m[1]];
      v.innerHTML = '<div class="view"><p class="vTit">' + esc(n.title) + '</p><div class="meta"><span><i class="xi-user-o"></i> 운영팀</span><span><i class="xi-calendar"></i> ' + esc(wd(n.date)) + '</span></div><div class="body">' + linkify(n.body) + '</div></div><div class="btns"><a class="btn" href="#/notice">목록</a></div>';
      return;
    }
    v.innerHTML = C.notices.length ? '<table class="board"><thead><tr><th style="width:90px">번호</th><th>제목</th><th style="width:140px">등록일</th></tr></thead><tbody>' +
      C.notices.map(function (n, i) {
        return '<tr class="click" data-i="' + i + '"><td class="c">' + (n.pinned ? '<span class="badge navy">공지</span>' : (C.notices.length - i)) + '</td><td>' + esc(n.title) + '</td><td class="c">' + esc(n.date) + '</td></tr>';
      }).join('') + '</tbody></table>' : '<div class="empty">등록된 공지가 없어요.</div>';
    $$('tr.click', v).forEach(function (tr) { tr.onclick = function () { location.hash = '#/notice?i=' + tr.dataset.i; }; });
  }

  var faqCat = '전체';
  function renderFaq(v) {
    var cats = ['전체'].concat(C.faq.map(function (f) { return f.cat; }).filter(function (c, i, a) { return a.indexOf(c) === i; }));
    var list = C.faq.filter(function (f) { return faqCat === '전체' || f.cat === faqCat; });
    v.innerHTML = '<div class="faq-cats">' + cats.map(function (c) { return '<button class="' + (c === faqCat ? 'on' : '') + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
      '<div class="faq">' + list.map(function (f) {
        return '<details><summary><span class="q">Q</span><span>' + esc(f.q) + '</span></summary><div class="ans"><span class="a">A</span><div>' + linkify(f.a) + '</div></div></details>';
      }).join('') + '</div>' +
      '<div class="faq-cta"><p class="note">찾는 답이 없나요? 현금영수증 번호는 셀프 신청, 취소는 환불 요청이 메일보다 빨라요. (기수 변경은 받지 않아요)</p><a class="btn navy" href="#/request">셀프 신청하기</a></div>';
    $$('.faq-cats button', v).forEach(function (b) { b.onclick = function () { faqCat = b.textContent; renderFaq(v); }; });
  }

  // ───────── 셀프 신청 ─────────
  function renderRequest(v) {
    var termOpts = C.terms.map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('');
    v.innerHTML = '<div class="narrow">' +
      (C.deadlines.request ? '<p class="note" style="text-align:right">셀프 신청 마감 : <b style="color:var(--danger)">' + esc(C.deadlines.request) + '</b></p>' : '') +
      '<h3 class="sec">접수 없이 바로 되는 것</h3>' +
      '<table class="info-table"><tbody>' +
      '<tr><th>증명서 출력</th><td>납입증명서와 수강 신청 확인서는 <a href="#/status" style="text-decoration:underline;font-weight:700">내 현황 조회</a>에서 바로 PDF로 저장하고 인쇄할 수 있어요. 입금이 확인된 뒤부터 열려요.</td></tr>' +
      '<tr><th>이수증</th><td>연수가 끝난 뒤 2027년 3월쯤 서울대학교 사범대학 교육연수원 홈페이지에서 출력해요.</td></tr>' +
      '<tr><th>현금영수증</th><td>따로 신청하지 않아도 신청할 때 쓴 휴대폰 번호로 발급돼요. <b>다른 번호로 받고 싶을 때만</b> 아래에서 접수해 주세요.</td></tr>' +
      '<tr><th>취소 · 환불</th><td><a href="#/refund" style="text-decoration:underline;font-weight:700">환불 요청</a>에서 받아요. 기수 변경은 받지 않아요.</td></tr>' +
      '</tbody></table>' +
      '<h3 class="sec">접수하기</h3>' +
      '<form class="form" id="reqForm" novalidate>' +
      field('신청 유형', true, '<div class="radios">' + [['현금영수증 수정', '현금영수증 번호 바꾸기'], ['기타 문의', '그 밖의 문의']].map(function (t, i) {
        return '<label><input type="radio" name="type" value="' + t[0] + '"' + (i === 0 ? ' checked' : '') + '>' + t[1] + '</label>';
      }).join('') + '</div>', 'type') +
      field('성명', true, '<input type="text" name="name" autocomplete="name" placeholder="연수 신청할 때 쓴 이름">', 'name') +
      field('휴대폰', true, '<input type="tel" name="phone" inputmode="numeric" autocomplete="tel" placeholder="010-0000-0000">', 'phone', '신청할 때 쓴 번호로 본인을 확인해요.') +
      field('수강 기수', false, '<select name="fromTerm"><option value="">선택</option>' + termOpts + '</select>', 'fromTerm') +
      '<div data-show="현금영수증 수정">' + field('현금영수증 번호', true, '<input type="text" name="receipt" inputmode="numeric" placeholder="현금영수증을 받을 휴대폰 번호">', 'receipt', '연수 마지막 날까지 접수한 번호로 발급돼요. 1기·2기 모두 2027년 2월 둘째 주에 한꺼번에 발급해요. 사업자 지출증빙용은 발급하지 않아요.') + '</div>' +
      '<div data-show="기타 문의">' + field('문의 내용', true, '<textarea name="memo" placeholder="무엇을 도와드리면 될지 적어 주세요."></textarea>', 'memo') + '</div>' +
      '</form>' + agreeBox() +
      '<div class="btns"><button class="btn navy" id="reqSubmit"><i class="xi-check"></i>신청하기</button></div></div>';
    var f = $('#reqForm');
    function toggle() {
      var t = f.type.value;
      $$('[data-show]', f).forEach(function (d) { d.hidden = d.dataset.show !== t; });
    }
    $$('input[name=type]', f).forEach(function (r) { r.onchange = toggle; });
    toggle();
    autoPhone(f.phone);
    $('#reqSubmit').onclick = function () {
      clearErrs(f);
      var other = f.type.value === '기타 문의';
      var d = { type: f.type.value, name: f.name.value.trim(), phone: f.phone.value, fromTerm: f.fromTerm.value, receipt: other ? '' : f.receipt.value.trim(), memo: other ? f.memo.value.trim() : '' };
      var bad = false;
      if (!d.name) bad = setErr(f, 'name', '성명을 입력해 주세요.') || true;
      if (!normPhone(d.phone)) bad = setErr(f, 'phone', '010-0000-0000 형식으로 입력해 주세요.') || true;
      if (d.type === '현금영수증 수정' && !d.receipt) bad = setErr(f, 'receipt', '현금영수증 번호를 입력해 주세요.') || true;
      if (other && d.memo.length < 5) bad = setErr(f, 'memo', '문의 내용을 5자 이상 적어 주세요.') || true;
      if (!$('#agree').checked) { alertBox('개인정보 수집·이용에 동의해 주세요.'); bad = true; }
      if (bad) return focusErr(f);
      submit(this, 'request', d, function (res) {
        v.innerHTML = '<div class="narrow"><div class="result"><i class="xi-check-circle-o"></i><h4>' + (other ? '문의가' : '현금영수증 번호 변경이') + ' 접수됐어요</h4>' +
          '<p>접수번호 <b style="color:var(--navy);font-size:20px">' + esc(res.no) + '</b></p>' +
          '<p class="note">처리 결과는 <a href="#/status" style="text-decoration:underline">내 현황 조회</a>에서 확인할 수 있어요. 같은 내용으로 메일을 다시 보내지 않으셔도 돼요.' +
          (res.matched ? '' : '<br><b style="color:var(--danger)">신청자 명단에서 이름·번호를 바로 찾지 못했어요. 운영팀이 직접 확인할게요.</b>') + '</p></div>' +
          '<div class="btns"><a class="btn line" href="#/">처음으로</a><a class="btn" href="#/status">내 현황 조회</a></div></div>';
      });
    };
  }

  // ───────── 이수정보 입력 ─────────
  function infoCheck(d) {
    var e = {};
    if (!d.term) e.term = '수강 기수를 골라 주세요.';
    if (!d.name || d.name.length < 2) e.name = '성명을 정확히 입력해 주세요.';
    if (!d.birth) e.birth = '생년월일 8자리를 확인해 주세요. (예: 19850315)';
    if (!d.phone) e.phone = '010-0000-0000 형식으로 입력해 주세요.';
    if (!d.sido) e.sido = '시도교육청을 골라 주세요.';
    if (!/(학교|유치원|교육청|교육지원청|연구원|센터)$/.test(d.school || '')) e.school = '정식 학교명으로 입력해 주세요. (예: OO초등학교)';
    if (!/^[A-Z][0-9]{9}$/.test(d.neis || '')) e.neis = '나이스 개인번호는 영문 1자 + 숫자 9자예요. (예: J123456789)';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email || '')) e.email = '이메일 형식을 확인해 주세요.';
    return e;
  }
  function infoSend(v, btn, d) {
    submit(btn, 'info', d, function (res) {
      v.innerHTML = '<div class="narrow"><div class="result"><i class="xi-check-circle-o"></i><h4>' + (res.updated ? '이수정보가 수정됐어요' : '이수정보가 제출됐어요') + '</h4>' +
        '<table class="info-table" style="text-align:left;margin:24px 0 8px">' + row('기수', d.term) + row('성명', d.name) + row('생년월일', d.birth) + row('시도교육청', d.sido) + row('학교명', d.school) + '</table>' +
        '<p class="note">틀린 곳이 있으면 같은 이름·휴대폰으로 다시 제출하면 돼요.' +
        (res.matched ? '' : '<br><b style="color:var(--danger)">신청자 명단에서 이름·번호를 바로 찾지 못했어요. 연수 신청할 때 쓴 휴대폰 번호인지 확인해 주세요. 입금 확인 전이라면 명단에 아직 없을 수 있어요.</b>') + '</p></div>' +
        '<div class="btns"><a class="btn line" href="#/info">다시 입력</a><a class="btn" href="#/status">내 현황 조회</a></div></div>';
      window.scrollTo(0, 0);
    });
  }
  var INFO_HEAD = '<p class="note" style="margin:0 0 6px;word-break:keep-all;line-height:1.75"><b style="color:var(--navy);font-size:16px">이수증과 나이스 연수 이력에 그대로 들어가는 정보예요.</b><br>';
  // 1단계: 이름·휴대폰으로 연수원 신청 때 적은 정보를 불러온다. 맞으면 확인 한 번으로 끝난다
  function renderInfo(v) {
    var me = loadMe() || {};
    v.innerHTML = '<div class="narrow">' + INFO_HEAD + '연수 신청할 때 적은 정보를 불러와 드려요. 맞는지 확인만 하면 끝나요.<br>마감 <b style="color:var(--danger)">' + esc(infoDue()) + '</b></p>' +
      '<form class="form" id="inForm" novalidate style="margin-top:24px">' +
      field('성명', true, '<input type="text" name="name" autocomplete="name" placeholder="홍길동" value="' + esc(me.name || '') + '">', 'name') +
      field('휴대폰', true, '<input type="tel" name="phone" inputmode="numeric" autocomplete="tel" placeholder="010-0000-0000" value="' + esc(me.phone || '') + '">', 'phone', '연수 신청할 때 쓴 번호를 입력해 주세요.') +
      '</form><div class="btns"><button class="btn navy" id="inLoad"><i class="xi-search"></i>내 정보 불러오기</button></div><div id="inOut"></div></div>';
    var f = $('#inForm');
    autoPhone(f.phone);
    $('#inLoad').onclick = function () {
      clearErrs(f);
      var d = { name: f.name.value.replace(/\s/g, ''), phone: normPhone(f.phone.value) };
      var bad = false;
      if (d.name.length < 2) bad = setErr(f, 'name', '성명을 입력해 주세요.') || true;
      if (!d.phone) bad = setErr(f, 'phone', '010-0000-0000 형식으로 입력해 주세요.') || true;
      if (bad) return focusErr(f);
      submit(this, 'status', d, function (res) { infoConfirm(v, d, res); }, function () {
        infoForm(v, d, '신청자 명단에서 이름·번호를 찾지 못했어요. 입금 확인 전이라면 명단에 아직 없을 수 있어요. 아래에 직접 입력해 주셔도 돼요.');
      });
    };
  }
  // 2단계: 불러온 정보를 그대로 보여 주고, 맞으면 바로 제출·틀리면 고쳐서 제출
  function infoConfirm(v, who, res) {
    var r = res.roster, a = res.applicant;
    if (res.info) {
      v.innerHTML = '<div class="narrow"><div class="result"><i class="xi-check-circle-o"></i><h4>이미 제출하셨어요</h4>' +
        '<p class="note">' + esc(wd(res.info.at)) + ' 제출 · ' + esc(res.info.term) + ' · ' + esc(res.info.sido) + ' ' + esc(res.info.school) + '</p></div>' +
        '<div class="btns"><button class="btn line" id="inEdit">고쳐서 다시 제출</button><a class="btn" href="#/status">내 현황 조회</a></div></div>';
      $('#inEdit').onclick = function () { infoForm(v, { name: who.name, phone: who.phone, term: res.info.term }, ''); };
      return;
    }
    if (!r) return infoForm(v, { name: who.name, phone: who.phone, term: a ? a.term : '' }, '');
    var d = { term: r.term, name: who.name, birth: r.birth || '', phone: who.phone, sido: r.sido || '', school: r.school || '', neis: r.neis || '', email: r.email || '' };
    var e = infoCheck(d), n = Object.keys(e).length;
    var line = function (k, key, val) { return '<tr><th>' + esc(k) + '</th><td>' + (val ? esc(val) : '<span class="note">비어 있어요</span>') + (e[key] ? '<div style="color:var(--danger);font-weight:700;font-size:14px;margin-top:4px">' + esc(e[key]) + '</div>' : '') + '</td></tr>'; };
    v.innerHTML = '<div class="narrow">' + INFO_HEAD + '아래는 <b>연수 신청할 때 적으신 정보</b>예요. 한 글자씩 꼭 확인해 주세요.</p>' +
      '<table class="info-table" style="margin:20px 0 28px"><tbody>' + line('수강 기수', 'term', d.term) + line('성명', 'name', d.name) + line('생년월일', 'birth', d.birth) + line('휴대폰', 'phone', d.phone) +
      line('시도교육청', 'sido', d.sido) + line('학교명', 'school', d.school) + line('나이스 개인번호', 'neis', d.neis) + line('이메일', 'email', d.email) + '</tbody></table>' +
      (n ? '<p class="note" style="text-align:center"><b style="color:var(--danger)">빨간 글씨가 있는 칸은 고쳐야 제출할 수 있어요.</b></p><div class="btns"><button class="btn navy" id="inFix"><i class="xi-pen-o"></i>고쳐서 제출하기</button></div>'
        : agreeBox() + '<div class="btns"><button class="btn line" id="inFix">틀린 곳이 있어요</button><button class="btn navy" id="inOk"><i class="xi-check"></i>모두 맞아요, 제출</button></div>') + '</div>';
    $('#inFix').onclick = function () { infoForm(v, d, '', n ? e : null); };
    if (!n) {
      $('.agree', v).insertAdjacentHTML('beforeend', '<label><input type="checkbox" id="selfok"> 본인이 직접 확인했고, 위 정보가 정확함을 확인합니다.</label>');
      $('#inOk').onclick = function () {
        if (!$('#agree').checked) return alertBox('개인정보 수집·이용에 동의해 주세요.');
        if (!$('#selfok').checked) return alertBox('본인이 직접 정확하게 확인했는지 확인란에 체크해 주세요.');
        infoSend(v, this, d);
      };
    }
    window.scrollTo(0, 0);
  }
  // 직접 입력·고치기: pre에 든 값은 미리 채워 둔다
  function infoForm(v, pre, msg, errs) {
    pre = pre || {};
    var val = function (k) { return ' value="' + esc(pre[k] || '') + '"'; };
    var termOpts = C.terms.map(function (t) { return '<option' + (t === pre.term ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('');
    v.innerHTML = '<div class="narrow">' + INFO_HEAD + '생년월일, 나이스 개인번호, 소속 학교, 소속 교육청이 맞는지 꼭 본인이 직접 확인해 주세요.<br>정확히 적지 않아 이수 등재에 문제가 생기면 본인 책임이 될 수 있어요.<br>잘못 넣었다면 같은 이름·휴대폰으로 다시 제출하면 최신 내용으로 바뀌어요.<br>마감 <b style="color:var(--danger)">' + esc(infoDue()) + '</b></p>' +
      (msg ? '<p class="note" style="margin:16px 0 0"><b style="color:var(--danger)">' + esc(msg) + '</b></p>' : '') +
      '<form class="form" id="infoForm" novalidate style="margin-top:24px">' +
      field('수강 기수', true, '<select name="term"><option value="">선택</option>' + termOpts + '</select>', 'term') +
      field('성명', true, '<input type="text" name="name" autocomplete="name" placeholder="홍길동"' + val('name') + '>', 'name', '띄어쓰기 없이 실명으로 입력해 주세요.') +
      field('생년월일', true, '<input type="text" name="birth" inputmode="numeric" maxlength="10" placeholder="19850315"' + val('birth') + '>', 'birth', '숫자 8자리로 입력하면 자동으로 정리돼요.') +
      field('휴대폰', true, '<input type="tel" name="phone" inputmode="numeric" autocomplete="tel" placeholder="010-0000-0000"' + val('phone') + '>', 'phone') +
      field('시도교육청', true, '<select name="sido"><option value="">선택</option>' + SIDO.map(function (s) { return '<option' + (s === pre.sido ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>', 'sido', '근무하는 학교가 속한 교육청을 골라 주세요.') +
      field('학교명', true, '<input type="text" name="school" placeholder="OO초등학교"' + val('school') + '>', 'school', '"OO초", "OO중"처럼 줄이지 말고 정식 명칭으로 적어 주세요. 파견 중이라면 원래 소속 학교를 적어 주세요.') +
      field('나이스 개인번호', true, '<input type="text" name="neis" autocapitalize="characters" placeholder="J123456789" maxlength="10"' + val('neis') + '>', 'neis', '영문 1자 + 숫자 9자. 나이스 > 나의 메뉴 > 인사기록에서 확인할 수 있어요.') +
      field('이메일', true, '<input type="email" name="email" autocomplete="email" placeholder="name@example.com"' + val('email') + '>', 'email', '환불·이수 안내를 이메일로 보내 드려요.') +
      '</form>' + agreeBox() +
      '<div class="btns"><button class="btn navy" id="infoSubmit"><i class="xi-check"></i>이수정보 제출</button></div></div>';
    var f = $('#infoForm');
    $('.agree', v).insertAdjacentHTML('beforeend', '<label><input type="checkbox" id="selfok"> 본인이 직접 작성했고, 이수정보를 정확하게 적었음을 확인합니다.</label>');
    autoPhone(f.phone);
    f.birth.addEventListener('blur', function () {
      var b = normBirth(f.birth.value);
      if (b) { f.birth.value = b; showOk(f, 'birth', b.slice(0, 4) + '년 ' + (+b.slice(5, 7)) + '월 ' + (+b.slice(8)) + '일 맞나요?'); }
    });
    f.school.addEventListener('blur', function () {
      f.school.value = f.school.value.trim().replace(/초$/, '초등학교').replace(/중$/, '중학교').replace(/고$/, '고등학교');
    });
    var mark = function (e) { Object.keys(e).forEach(function (k) { setErr(f, k, e[k]); }); };
    if (errs) mark(errs);
    $('#infoSubmit').onclick = function () {
      clearErrs(f);
      var d = { term: f.term.value, name: f.name.value.replace(/\s/g, ''), birth: normBirth(f.birth.value), phone: normPhone(f.phone.value), sido: f.sido.value, school: f.school.value.trim(), neis: f.neis.value.replace(/\s/g, '').toUpperCase(), email: f.email.value.trim() };
      var e = infoCheck(d), bad = Object.keys(e).length > 0;
      mark(e);
      if (!$('#agree').checked) { alertBox('개인정보 수집·이용에 동의해 주세요.'); bad = true; }
      else if (!$('#selfok').checked) { alertBox('본인이 직접 정확하게 적었는지 확인란에 체크해 주세요.'); bad = true; }
      if (bad) return focusErr(f);
      infoSend(v, this, d);
    };
    window.scrollTo(0, 0);
  }

  // ───────── 출석체크: 출석 → 강의실 입장 → 퇴실 ─────────
  var ME_KEY = 'snu27_me';
  // Zoom 입장 링크에 이름(기수_성명_뒷4자리)을 실어 보낸다. Zoom에 로그인한 분이나 일부 휴대폰 앱에서는 적용되지 않을 수 있다
  var WHO = null;
  function zoomUrl(u, term) {
    if (!u || !WHO || !term || /[?&]uname=/.test(u)) return u;
    return u + (u.indexOf('?') < 0 ? '?' : '&') + 'uname=' + encodeURIComponent(term + '_' + WHO.name + '_' + WHO.phone.slice(-4));
  }
  function loadMe() { try { return JSON.parse(localStorage.getItem(ME_KEY) || 'null'); } catch (e) { return null; } }
  function saveMe(me) { try { if (me) localStorage.setItem(ME_KEY, JSON.stringify(me)); else localStorage.removeItem(ME_KEY); } catch (e) {} }
  function renderAttend(v) {
    var me = loadMe() || {};
    var a = C.attend || { before: 30, outBefore: 20, need: 12 };
    v.innerHTML = '<div class="narrow">' +
      '<ol class="att-steps"><li id="st1" class="on"><b>1</b>출석체크</li><li id="st2"><b>2</b>강의실 입장</li><li id="st3"><b>3</b>수강</li></ol>' +
      '<form class="form" id="atForm" novalidate>' +
      field('성명', true, '<input type="text" name="name" autocomplete="name" placeholder="연수 신청할 때 쓴 이름" value="' + esc(me.name || '') + '">', 'name') +
      field('휴대폰', true, '<input type="tel" name="phone" inputmode="numeric" autocomplete="tel" placeholder="010-0000-0000" value="' + esc(me.phone || '') + '">', 'phone', '같은 이름이 여러 분 계셔서 휴대폰 번호로 본인을 확인해요.') +
      '<label class="remember"><input type="checkbox" id="atRemember"' + (me.name ? ' checked' : '') + '> 이 기기에 기억하기 (다음에 다시 안 써도 돼요)</label>' +
      '</form>' +
      '<div class="att-actions"><button class="btn navy big" id="atIn"><i class="xi-check-circle-o"></i>출석체크하고 강의실 입장</button><button class="btn line big" id="atOut"><i class="xi-log-out"></i>퇴실체크</button></div>' +
      '<div id="atOut2"></div>' +
      '<div class="box" style="margin-top:32px"><b>출석 인정 방법</b><ul style="margin:8px 0 0;padding-left:20px" class="note">' +
      '<li>출석체크는 연수 시작 <b>' + a.before + '분 전</b>부터 누를 수 있어요. 출석체크만 눌러 주시면 그날은 출석이에요.</li>' +
      '<li>퇴실체크는 누르지 않아도 괜찮아요. Zoom이 끊겨서 다시 들어올 때는 출석체크를 다시 누르면 강의실 링크가 나와요.</li>' +
      '<li>' + esc(C.site.criteria) + '이어야 이수돼요. (인정 ' + a.need + '시간 이상)</li>' +
      '<li>Zoom 이름은 <b>기수_성명_휴대폰 뒷 4자리</b>(예: 1기_홍길동_1234)로 바꿔 주세요.</li>' +
      '<li>깜빡했거나 오류가 났다면 <a href="#/qna" style="text-decoration:underline">Q&A 게시판</a>에 남겨 주세요. 운영팀이 확인해요.</li></ul></div></div>';
    var f = $('#atForm');
    autoPhone(f.phone);
    function go(kind, btn) {
      clearErrs(f);
      var d = { name: f.name.value.replace(/\s/g, ''), phone: normPhone(f.phone.value), kind: kind };
      var bad = false;
      if (d.name.length < 2) bad = setErr(f, 'name', '성명을 입력해 주세요.') || true;
      if (!d.phone) bad = setErr(f, 'phone', '010-0000-0000 형식으로 입력해 주세요.') || true;
      if (bad) return focusErr(f);
      saveMe($('#atRemember').checked ? { name: d.name, phone: d.phone } : null);
      WHO = { name: d.name, phone: d.phone };
      submit(btn, 'attend', d, function (res) { attendDone($('#atOut2'), res); }, function (msg) {
        $('#atOut2').innerHTML = '<div class="result fail" style="margin-top:28px"><i class="xi-error-o"></i><h4>' + (kind === 'in' ? '출석체크가 안 됐어요' : '퇴실체크가 안 됐어요') + '</h4><p class="note" style="white-space:pre-line">' + esc(msg) + '</p></div>';
      });
    }
    $('#atIn').onclick = function () { go('in', this); };
    $('#atOut').onclick = function () { go('out', this); };
  }
  function attendDone(out, r) {
    var test = r.test ? ' <span class="badge gray">리허설</span>' : '';
    if (r.kind === 'in') {
      $('#st1').className = 'done'; $('#st2').className = 'on';
      out.innerHTML = '<div class="result" style="margin-top:28px"><i class="xi-check-circle-o"></i><h4>' + esc(r.time) + ' 출석 완료' + test + '</h4>' +
        '<p class="note">' + esc(r.term) + ' · ' + esc(wd(r.date)) + ' (' + esc(r.start) + '~' + esc(r.end) + ')' + (r.late > 0 ? '<br>시작 시각보다 ' + r.late + '분 늦게 출석했어요.' : '') + '</p>' +
        (r.zoom ? '<a class="btn navy big" id="zoomGo" href="' + esc(zoomUrl(r.zoom, r.term)) + '" target="_blank" rel="noopener" style="margin-top:12px"><i class="xi-video-camera"></i>강의실(Zoom) 입장</a>' : '<p class="note"><b>강의실 링크가 아직 등록되지 않았어요.</b> 오픈채팅 공지를 확인해 주세요.</p>') +
        '<p class="note" style="margin-top:16px">오늘 출석은 이걸로 끝이에요. 강의실에서 만나요 : )</p></div>';
      var z = $('#zoomGo'); if (z) z.onclick = function () { $('#st2').className = 'done'; $('#st3').className = 'on'; };
    } else {
      $('#st1').className = 'done'; $('#st2').className = 'done'; $('#st3').className = 'done';
      out.innerHTML = '<div class="result" style="margin-top:28px"><i class="xi-check-circle-o"></i><h4>' + esc(r.time) + ' 퇴실 완료' + test + '</h4><p class="note">오늘도 함께해 주셔서 고마워요. 출석 현황은 <a href="#/status" style="text-decoration:underline">내 현황 조회</a>에서 볼 수 있어요.</p></div>';
    }
    out.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function attSummary(at) {
    if (!at) return '<span class="note">연수가 시작되면 날짜별 출석이 보여요.</span>';
    var j = at.judge === 'Y' ? '<span class="badge ok">이수 기준 충족</span>' : at.judge === 'N' ? '<span class="badge red">이수 기준 미달</span>' : '<span class="badge navy">' + esc(at.judge) + '</span>';
    return '<div style="margin-bottom:6px">' + j + ' <span class="note">인정 ' + at.total + '시간 / 기준 ' + at.need + '시간</span></div>' +
      at.days.map(function (d) {
        return '<div class="note" style="padding:2px 0">' + esc(d.date) + '(' + esc(d.dow) + ') · 입실 ' + esc(d.in || '-') + ' · 퇴실 ' + esc(d.out || '-') + ' · <b>' + esc(d.status) + '</b>' + (d.got ? ' (' + d.got + 'h)' : '') + '</div>';
      }).join('');
  }

  // ───────── 게시판: Q&A · 환불 요청 (내용은 본인만) ─────────
  var REFUND_REASONS = ['개인 사정(일정 충돌 등)', '중복 입금', '건강·가족 사유', '연수 내용이 기대와 다름', '기타'];
  function stateBadge2(st) {
    var cls = /완료/.test(st) ? 'ok' : st === '반려' ? 'red' : st === '접수' ? 'gray' : 'navy';
    return '<span class="badge ' + cls + '">' + esc(st) + '</span>';
  }
  function renderBoard(v, board) {
    var q = location.hash.split('?')[1] || '';
    if (/(^|&)w=1/.test(q)) return boardWrite(v, board);
    var no = (q.match(/(?:^|&)no=([A-Z0-9]+)/) || [])[1];
    if (no) return boardView(v, board, no);
    var page = board === '환불요청' ? 'refund' : 'qna';
    v.innerHTML = '<div class="loading">불러오는 중…</div>';
    api('boardList', { board: board }).then(function (res) {
      var items = res.items || [];
      v.innerHTML = (board === '환불요청' ? refundNotice(true) : '<p class="note" style="margin:0 0 16px">비공개로 쓴 글은 작성자 본인(이름+휴대폰)만 볼 수 있어요. 출결·이수·연수 내용 무엇이든 남겨 주세요.</p>') +
        '<div class="board-top"><span class="note">전체 ' + items.length + '건</span><a class="btn navy" href="#/' + page + '?w=1"><i class="xi-pen-o"></i>' + (board === '환불요청' ? '환불 요청하기' : '글쓰기') + '</a></div>' +
        (items.length ? '<table class="board"><thead><tr><th style="width:90px">번호</th><th>제목</th><th style="width:100px" class="hide-m">작성자</th><th style="width:120px" class="hide-m">작성일</th><th style="width:110px">상태</th></tr></thead><tbody>' +
          items.map(function (x) {
            return '<tr class="click" data-no="' + esc(x.no) + '"><td class="c">' + esc(x.no) + '</td><td>' + (x.pub ? '' : '<i class="xi-lock" style="color:var(--gray-2)"></i> ') + esc(x.title) + '</td><td class="c hide-m">' + esc(x.author) + '</td><td class="c hide-m">' + esc(wd(x.at)) + '</td><td class="c">' + stateBadge2(x.state) + '</td></tr>';
          }).join('') + '</tbody></table>' : '<div class="empty">아직 글이 없어요.</div>');
      $$('tr.click', v).forEach(function (tr) { tr.onclick = function () { location.hash = '#/' + page + '?no=' + tr.dataset.no; }; });
    }).catch(showLoadError);
  }
  function refundNotice(short) {
    var r = C.refund || { wait: '접수 후 7일 이내', rule: '' };
    return '<div class="refund-note"><b><i class="xi-time-o"></i> 환불은 실시간으로 처리되지 않아요</b>' +
      '<ol class="refund-flow"><li>접수</li><li>운영팀 확인</li><li>환불 송금</li><li>완료 안내</li></ol>' +
      '<p>확인을 거쳐 <b>' + esc(r.wait) + '</b>에 적어 주신 계좌로 환불해 드려요. 접수되면 확인 메일을, <b>최종 환불이 완료되면 이메일로</b> 알려 드려요. 진행 단계는 이 게시판과 내 현황 조회에서 언제든 확인할 수 있어요.' +
      (short ? '' : ' 같은 내용으로 메일이나 전화를 다시 주시지 않아도 순서대로 처리돼요.') + '</p>' +
      (r.rule ? '<p class="note" style="margin:6px 0 0">' + esc(r.rule) + '</p>' : '') + '</div>';
  }
  function boardWrite(v, board) {
    var refund = board === '환불요청', page = refund ? 'refund' : 'qna';
    var me = loadMe() || {};
    v.innerHTML = '<div class="narrow">' + (refund ? refundNotice(false) : '') + '<form class="form" id="bForm" novalidate>' +
      field('성명', true, '<input type="text" name="name" autocomplete="name" value="' + esc(me.name || '') + '" placeholder="연수 신청할 때 쓴 이름">', 'name') +
      field('휴대폰', true, '<input type="tel" name="phone" inputmode="numeric" autocomplete="tel" value="' + esc(me.phone || '') + '" placeholder="010-0000-0000">', 'phone', '답변 확인과 본인 확인에 써요. 목록에는 이름 가운데가 가려져 보여요.') +
      field('이메일', refund, '<input type="email" name="email" autocomplete="email" value="' + esc(me.email || '') + '" placeholder="' + (refund ? '환불 완료 안내를 받을 이메일' : '답변 알림 (선택)') + '">', 'email', refund ? '최종 환불이 완료되면 이 주소로 알려 드려요.' : '') +
      (refund
        ? field('환불 사유', true, '<select name="reason"><option value="">선택</option>' + REFUND_REASONS.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('') + '</select>', 'reason') +
          field('자세한 사유', true, '<textarea name="content" placeholder="예: 학교 업무 일정과 겹쳐 참여가 어려워 환불을 요청드립니다."></textarea>', 'content', '10자 이상 적어 주세요.') +
          '<div class="field"><div class="lbl">환불받을 계좌 <em>*</em></div><div class="note">환불 요청 글은 본인과 운영자만 볼 수 있어요.</div></div>' +
          field('은행', true, '<input type="text" name="bank" maxlength="20" placeholder="예: 신한은행">', 'bank') +
          field('계좌번호', true, '<input type="text" name="acct" inputmode="numeric" maxlength="30" placeholder="숫자만">', 'acct') +
          field('예금주', true, '<input type="text" name="holder" maxlength="20" placeholder="본인 이름">', 'holder')
        : field('분류', false, '<select name="cat"><option>일반 문의</option><option>연수 내용</option></select>', 'cat', '강의 내용 질문은 "연수 내용"으로 올려 주세요. 3일차 종합 질의응답에서 모아 답변해요.') +
          field('제목', true, '<input type="text" name="title" maxlength="70">', 'title') +
          field('내용', true, '<textarea name="content" placeholder="궁금한 점을 적어 주세요. 주민번호·계좌번호 같은 정보는 쓰지 마세요."></textarea>', 'content') +
          '<div class="field" data-f="pub"><div class="lbl">공개 여부</div><div><label class="remember" style="margin:0"><input type="checkbox" name="pub"> 다른 선생님들도 볼 수 있게 공개 (이름·번호는 보이지 않아요)</label></div></div>') +
      '</form>' + agreeBox() +
      (refund ? '<label class="remember strong"><input type="checkbox" id="waitOk"> 연수 시작 전날까지 요청해야 전액 환불되고, 환불까지 며칠 걸릴 수 있다는 점을 확인했어요.</label>' : '') +
      '<div class="btns"><a class="btn line" href="#/' + page + '">목록</a><button class="btn navy" id="bSubmit"><i class="xi-check"></i>' + (refund ? '환불 요청 접수' : '등록하기') + '</button></div></div>';
    var f = $('#bForm');
    autoPhone(f.phone);
    $('#bSubmit').onclick = function () {
      clearErrs(f);
      var d = { board: board, name: f.name.value.replace(/\s/g, ''), phone: normPhone(f.phone.value), content: f.content.value.trim(), email: f.email.value.trim() };
      var bad = false;
      if (d.name.length < 2) bad = setErr(f, 'name', '성명을 입력해 주세요.') || true;
      if (!d.phone) bad = setErr(f, 'phone', '010-0000-0000 형식으로 입력해 주세요.') || true;
      if ((refund || d.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) bad = setErr(f, 'email', '이메일을 정확히 입력해 주세요.') || true;
      if (refund) {
        d.reason = f.reason.value; d.agree = $('#waitOk').checked;
        if (!d.reason) bad = setErr(f, 'reason', '환불 사유를 골라 주세요.') || true;
        if (d.content.length < 10) bad = setErr(f, 'content', '사유를 10자 이상 적어 주세요.') || true;
        d.bank = f.bank.value.trim(); d.acct = f.acct.value.replace(/[^0-9-]/g, ''); d.holder = f.holder.value.trim();
        if (!d.bank) bad = setErr(f, 'bank', '은행을 적어 주세요.') || true;
        if (d.acct.replace(/-/g, '').length < 8) bad = setErr(f, 'acct', '계좌번호를 확인해 주세요.') || true;
        if (!d.holder) bad = setErr(f, 'holder', '예금주를 적어 주세요.') || true;
      } else {
        d.title = f.title.value.trim(); d.public = f.pub.checked;
        if (d.title && f.cat.value === '연수 내용') d.title = '[연수 내용] ' + d.title;
        if (!d.title) bad = setErr(f, 'title', '제목을 입력해 주세요.') || true;
        if (d.content.length < 5) bad = setErr(f, 'content', '내용을 5자 이상 적어 주세요.') || true;
      }
      if (!$('#agree').checked) { alertBox('개인정보 수집·이용에 동의해 주세요.'); bad = true; }
      else if (refund && !d.agree) { alertBox('처리 기간 안내를 확인했다고 체크해 주세요.'); bad = true; }
      if (bad) return focusErr(f);
      submit(this, 'boardWrite', d, function (res) {
        v.innerHTML = '<div class="narrow"><div class="result"><i class="xi-check-circle-o"></i><h4>' + (refund ? '환불 요청이 접수됐어요' : '글이 등록됐어요') + '</h4>' +
          '<p>글번호 <b style="color:var(--navy);font-size:20px">' + esc(res.no) + '</b></p>' +
          '<p class="note">' + (refund ? '운영팀 확인 뒤 <b>' + esc((C.refund || {}).wait || '') + '</b>에 환불해 드려요. 환불이 완료되면 이메일로 알려 드릴게요. 접수 확인 메일도 곧 보내 드려요.' : '답변이 달리면 ' + (d.email ? '이메일로 알려 드리고, ' : '') + '이 게시판에서 이름과 휴대폰 번호로 확인할 수 있어요.') +
          (res.matched ? '' : '<br><b style="color:var(--danger)">신청자 명단에서 이름·번호를 바로 찾지 못했어요. 운영팀이 직접 확인할게요.</b>') + '</p></div>' +
          '<div class="btns"><a class="btn line" href="#/' + page + '">목록</a><a class="btn" href="#/status">내 현황 조회</a></div></div>';
      });
    };
  }
  function boardView(v, board, no) {
    var page = board === '환불요청' ? 'refund' : 'qna';
    var me = loadMe() || {};
    function show(res) {
      v.innerHTML = '<div class="view"><p class="vTit">' + (res.pub ? '' : '<i class="xi-lock"></i> ') + esc(res.board === '환불요청' ? '환불 요청' : res.title) + ' ' + stateBadge2(res.state) + '</p>' +
        '<div class="meta"><span><i class="xi-user-o"></i> ' + esc(res.author) + '</span><span><i class="xi-calendar"></i> ' + esc(wd(res.at)) + '</span><span>' + esc(res.no) + '</span></div>' +
        '<div class="body">' + (res.reason ? '<p><b>환불 사유 :</b> ' + esc(res.reason) + '</p>' : '') + linkify(res.content) + '</div></div>' +
        (res.answer ? '<div class="answer"><b><i class="xi-forum"></i> 운영팀 답변</b> <span class="note">' + esc(res.answeredAt) + '</span><div>' + linkify(res.answer) + '</div></div>' : '<div class="answer wait"><span class="note">' + (res.board === '환불요청' ? '현재 단계: <b>' + esc(res.state) + '</b>. 단계가 바뀌면 문자로 알려 드려요.' : '아직 답변 전이에요. 조금만 기다려 주세요.') + '</span></div>') +
        '<div class="btns"><a class="btn" href="#/' + page + '">목록</a></div>';
    }
    function ask(msg) {
      v.innerHTML = '<div class="narrow"><div class="box" style="margin-bottom:20px"><i class="xi-lock"></i> <b>' + esc(no) + '</b> · ' + esc(msg) + '</div><form class="form" id="vForm" novalidate>' +
        field('성명', true, '<input type="text" name="name" value="' + esc(me.name || '') + '">', 'name') +
        field('휴대폰', true, '<input type="tel" name="phone" inputmode="numeric" value="' + esc(me.phone || '') + '" placeholder="010-0000-0000">', 'phone') +
        '</form><div class="btns"><a class="btn line" href="#/' + page + '">목록</a><button class="btn navy" id="vGo">확인</button></div></div>';
      var f = $('#vForm'); autoPhone(f.phone);
      $('#vGo').onclick = function () {
        var d = { no: no, name: f.name.value.replace(/\s/g, ''), phone: normPhone(f.phone.value) };
        submit(this, 'boardView', d, show, function (m) { ask(m); });
      };
    }
    v.innerHTML = '<div class="loading">불러오는 중…</div>';
    api('boardView', { no: no, name: me.name || '', phone: me.phone || '' }).then(function (res) {
      if (res.ok) show(res); else ask(res.error || '본인 글만 볼 수 있어요.');
    }).catch(showLoadError);
  }

  // ───────── 내 현황 조회 ─────────
  function renderStatus(v) {
    v.innerHTML = '<div class="narrow"><form class="form" id="stForm" novalidate>' +
      field('성명', true, '<input type="text" name="name" autocomplete="name">', 'name') +
      field('휴대폰', true, '<input type="tel" name="phone" inputmode="numeric" autocomplete="tel" placeholder="010-0000-0000">', 'phone', '연수 신청할 때 쓴 번호를 입력해 주세요. 입금이 확인된 뒤부터 조회할 수 있어요.') +
      '</form><div class="btns"><button class="btn navy" id="stSubmit"><i class="xi-search"></i>조회하기</button></div><div id="stOut"></div></div>';
    var f = $('#stForm');
    autoPhone(f.phone);
    $('#stSubmit').onclick = function () {
      clearErrs(f);
      var d = { name: f.name.value.replace(/\s/g, ''), phone: normPhone(f.phone.value) };
      var bad = false;
      if (!d.name) bad = setErr(f, 'name', '성명을 입력해 주세요.') || true;
      if (!d.phone) bad = setErr(f, 'phone', '010-0000-0000 형식으로 입력해 주세요.') || true;
      if (bad) return focusErr(f);
      WHO = { name: d.name, phone: d.phone };
      submit(this, 'status', d, function (res) { showStatus($('#stOut'), res); }, function (msg) {
        $('#stOut').innerHTML = '<div class="result fail" style="margin-top:32px"><i class="xi-error-o"></i><h4>조회 결과가 없어요</h4><p class="note">' + esc(msg) + '</p></div>';
      });
    };
  }

  function showStatus(out, r) {
    var a = r.applicant, info = r.info, L = r.links || {}, open = !!(a && a.paid && r.links);
    var lock = '<span class="note"><i class="xi-lock-o"></i> 입금 확인 후 열려요.</span>';
    var stateBadge = a ? (a.state === '취소' ? '<span class="badge red">취소</span>' : a.state === '대기' ? '<span class="badge gray">대기</span>' : '<span class="badge ok">신청 완료</span>') : '<span class="badge gray">명단 확인 중</span>';
    var reqs = r.requests.length ? r.requests.map(function (q) {
      var cls = q.state === '완료' ? 'ok' : q.state === '반려' ? 'red' : 'navy';
      return '<div style="padding:6px 0"><span class="badge ' + cls + '">' + esc(q.state) + '</span> ' + esc(q.type) + ' <span class="note">(' + esc(q.no) + ', ' + esc(wd(q.at)) + ')</span>' + (q.memo ? '<div class="note">↳ ' + esc(q.memo) + '</div>' : '') + '</div>';
    }).join('') : '<span class="note">셀프 신청 내역이 없어요.</span>';
    out.innerHTML = '<div style="margin-top:40px"><h3 class="sec">' + esc(r.name) + ' 선생님 현황</h3><div class="status-card">' +
      '<div class="status-row"><div>신청 상태</div><div>' + stateBadge + (a ? ' ' + esc(a.term) : '') + '</div></div>' +
      (a && a.state !== '취소' ? '<div class="status-row"><div>연수비 입금</div><div>' + (a.paid ? '<span class="badge ok">입금 확인</span>' : '<span class="badge red">미입금</span> <span class="note">' + (C.pay && C.pay.account ? esc(C.pay.account) + ((C.pay.dues && C.pay.dues[a.term]) || C.pay.due ? ' · ' + esc((C.pay.dues && C.pay.dues[a.term]) || C.pay.due) + '까지' : '') + ' · 입금자명은 이름+휴대폰 뒷 4자리. ' : '') + '입금 확인은 반영까지 하루 이틀 걸릴 수 있어요.</span>') + '</div></div>' : '') +
      '<div class="status-row"><div>이수정보</div><div>' + (info ? '<span class="badge ok">제출 완료</span> <span class="note">' + esc(wd(info.at)) + ' · ' + esc(info.term) + ' · ' + esc(info.sido) + ' ' + esc(info.school) + ' · ' + esc(info.birthMasked) + '</span>' : '<span class="badge red">미제출</span> <a href="#/info" style="text-decoration:underline;margin-left:6px">지금 입력하기</a>') + '</div></div>' +
      '<div class="status-row"><div>셀프 신청 처리</div><div>' + reqs + '</div></div>' +
      '<div class="status-row"><div>출석</div><div>' + attSummary(r.attendance) + '</div></div>' +
      '<div class="status-row"><div>게시판 글</div><div>' + ((r.posts || []).length ? r.posts.map(function (q) {
        return '<div style="padding:6px 0">' + stateBadge2(q.state) + ' ' + esc(q.board === '환불요청' ? '환불 요청' : q.title) + ' <span class="note">(' + esc(q.no) + ', ' + esc(wd(q.at)) + ')</span></div>';
      }).join('') : '<span class="note">남긴 글이 없어요.</span>') + '</div></div>' +
      (a && a.state !== '취소' ? '<div class="status-row"><div>Zoom 강의실</div><div>' + (open ? (L.zoom ? '<a class="btn navy" style="height:40px;padding:0 18px" href="' + esc(zoomUrl(L.zoom, a.term)) + '" target="_blank" rel="noopener"><i class="xi-video-camera"></i>Zoom 입장</a> <span class="note">출석은 <a href="#/attend" style="text-decoration:underline">출석체크</a>를 먼저 눌러 주세요.</span>' : '<span class="note">Zoom 링크는 연수 전날 여기에 올라와요.</span>') : lock) + '</div></div>' +
        '<div class="status-row"><div>오픈채팅방</div><div>' + (open ? (L.kakao ? '<a class="btn line" style="height:40px;padding:0 18px" href="' + esc(String(L.kakao).split('#')[0]) + '" target="_blank" rel="noopener"><i class="xi-kakaotalk"></i>' + esc(a.term) + ' 오픈채팅 들어가기</a>' + (String(L.kakao).split('#')[1] ? ' <span class="note">입장코드 <b>' + esc(String(L.kakao).split('#')[1]) + '</b></span>' : '') : '<span class="note">오픈채팅방 주소는 준비되는 대로 여기에 올라와요.</span>') : lock) + '</div></div>' +
        '<div class="status-row"><div>연수자료 · 출석</div><div>' + (open ? '<a class="btn line" style="height:40px;padding:0 18px" href="#/materials">연수자료 보기</a> <a class="btn line" style="height:40px;padding:0 18px" href="#/attend">출석체크</a>' : lock) + '</div></div>' : '') +
      '<div class="status-row"><div>연수비 납입증명서</div><div>' + (r.certificate ? '<button class="btn line" style="height:40px;padding:0 18px" id="certBtn"><i class="xi-print"></i>증명서 보기 · PDF 저장</button>' : '<span class="note"><i class="xi-lock-o"></i> 입금 확인 후 발급할 수 있어요.</span>') + '</div></div>' +
      '<div class="status-row"><div>수강 신청(수강 예정) 확인서</div><div>' + (r.certificate ? '<button class="btn line" style="height:40px;padding:0 18px" id="enrollBtn"><i class="xi-print"></i>확인서 보기 · PDF 저장</button> <span class="note">이수증은 연수가 끝난 뒤 연수원에서 발급해요.</span>' : '<span class="note"><i class="xi-lock-o"></i> 입금 확인 후 발급할 수 있어요.</span>') + '</div></div>' +
      '</div><div id="certOut"></div></div>';
    if (r.certificate) { $('#certBtn').onclick = function () { showCert($('#certOut'), r.certificate); }; $('#enrollBtn').onclick = function () { showCert($('#certOut'), r.certificate, true); }; }
  }

  // 연수비 납입증명서: 작년 실제 서식(A4 794×1123) 그대로. 운영자 페이지에도 같은 함수가 있다
  function certSheet(c) {
    var G = "font-family:'Nanum Gothic','Malgun Gothic',sans-serif;color:#000;", M = "font-family:'Nanum Myeongjo','Batang',serif;font-weight:700;color:#000;";
    var T = function (l, t, fs, txt, st) { return '<div style="position:absolute;left:' + l + 'px;top:' + t + 'px;font-size:' + fs + 'px;line-height:1;white-space:nowrap;' + (st || G) + '">' + txt + '</div>'; };
    var X = [117, 210.5, 397, 490, 677], Y = [481.5, 514, 546, 592.5, 639.5];
    var cell = function (a, b, r, txt) { return '<div style="position:absolute;left:' + X[a] + 'px;width:' + (X[b] - X[a]) + 'px;top:' + Y[r] + 'px;height:' + (Y[r + 1] - Y[r]) + 'px;display:flex;align-items:center;justify-content:center;font-size:13.3px;white-space:nowrap;' + G + '">' + txt + '</div>'; };
    var hl = function (y) { return '<div style="position:absolute;left:' + X[0] + 'px;width:' + (X[4] - X[0]) + 'px;top:' + (y - 0.5) + 'px;height:1px;background:#9a9a9a"></div>'; };
    var vl = function (x, r0) { return '<div style="position:absolute;left:' + (x - 0.5) + 'px;width:1px;top:' + Y[r0] + 'px;height:' + (Y[4] - Y[r0]) + 'px;background:#9a9a9a"></div>'; };
    var b = String(c.birth || '').replace(/\D/g, ''), per = String(c.period || '').split('~');
    var dot = function (v) { return String(v || '').trim().replace(/-/g, '.'); };
    var year = (per[0] || '').trim().slice(0, 4), course = String(c.course || '').replace(/\s*\d{4}년?\s*/, ' ').trim();
    var d = String(c.issuedAt || '').match(/(\d{4})-(\d{2})-(\d{2})/) || ['', '', '', ''];
    return '<div class="cert-sheet" style="position:relative;width:794px;height:1123px;background:#fff;overflow:hidden;text-align:left">' +
      T(113.4, 132, 14.7, '제 ' + esc(c.no) + '호', G + 'letter-spacing:.38px;word-spacing:3px') +
      '<div style="position:absolute;left:0;width:794px;top:219px;text-align:center;font-size:34.7px;line-height:1;white-space:nowrap;letter-spacing:7px;text-indent:7px;' + M + '">연 수 비 납 입 증 명 서</div>' +
      T(113.4, 343.5, 14.7, '성&emsp;&emsp;명 :') + T(191.4, 343.5, 14.7, esc(c.name)) +
      T(113.4, 367, 14.7, '생년월일 :') + T(191.4, 367, 14.7, b.length === 8 ? b.slice(2, 4) + '.' + b.slice(4, 6) + '.' + b.slice(6) : '') +
      T(113.4, 454, 14.7, '연수내용', G + 'letter-spacing:2.4px') +
      '<div style="position:absolute;left:' + (X[0] - 1) + 'px;top:' + (Y[0] - 1) + 'px;width:' + (X[4] - X[0] + 2) + 'px;height:' + (Y[4] - Y[0] + 2) + 'px;border:2px solid #000;box-sizing:border-box"></div>' +
      hl(Y[1]) + hl(Y[2]) + hl(Y[3]) + vl(X[1], 0) + vl(X[2], 2) + vl(X[3], 2) +
      cell(0, 1, 0, '연수과정') + cell(1, 4, 0, esc((year ? year + '년 ' : '') + course + ' (' + c.term + ')')) +
      cell(0, 1, 1, '연수기간') + cell(1, 4, 1, esc(per[0] ? dot(per[0]) + '.-' + dot(per[1] || per[0]) : '')) +
      cell(0, 1, 2, '연수종별') + cell(1, 2, 2, esc(c.kind || '')) + cell(2, 3, 2, '금 액') + cell(3, 4, 2, Number(c.amount || 0).toLocaleString('ko-KR') + '원') +
      cell(0, 1, 3, '용 도') + cell(1, 2, 3, esc(c.use || '')) + cell(2, 3, 3, '발급담당자') + cell(3, 4, 3, esc(c.issuerName || '') + ' (인)') +
      (c.seal ? '<img src="' + esc(c.seal) + '" alt="" style="position:absolute;left:588.6px;top:597.6px;width:34.5px;height:35.3px">' : '') +
      '<div style="position:absolute;left:0;width:794px;top:664px;text-align:center;font-size:18.7px;line-height:1;letter-spacing:3.4px;text-indent:3.4px;' + M + '">위 사실을 증명합니다.</div>' +
      T(304.5, 800.5, 14.7, d[1] + '년') + T(389.4, 800.5, 14.7, (+d[2] || '') + '월') + T(457.4, 800.5, 14.7, (+d[3] || '') + '일') +
      (c.logo ? '<img src="' + esc(c.logo) + '" alt="" style="position:absolute;left:228.2px;top:888px;width:336.9px;height:111.2px">' : '') +
      '</div>';
  }
  // 수강 신청(수강 예정) 확인서: 납입증명서와 같은 서식 결. 신청·납입 사실과 수강 예정만 적는다(이수 여부는 연수원 소관)
  function enrollSheet(c) {
    var G = "font-family:'Nanum Gothic','Malgun Gothic',sans-serif;color:#000;", M = "font-family:'Nanum Myeongjo','Batang',serif;font-weight:700;color:#000;";
    var T = function (l, t, fs, txt, st) { return '<div style="position:absolute;left:' + l + 'px;top:' + t + 'px;font-size:' + fs + 'px;line-height:1;white-space:nowrap;' + (st || G) + '">' + txt + '</div>'; };
    var X = [117, 210.5, 397, 490, 677], Y = [481.5, 514, 546, 578, 624.5, 671.5];
    var cell = function (a, b, r, txt) { return '<div style="position:absolute;left:' + X[a] + 'px;width:' + (X[b] - X[a]) + 'px;top:' + Y[r] + 'px;height:' + (Y[r + 1] - Y[r]) + 'px;display:flex;align-items:center;justify-content:center;font-size:13.3px;white-space:nowrap;' + G + '">' + txt + '</div>'; };
    var hl = function (y) { return '<div style="position:absolute;left:' + X[0] + 'px;width:' + (X[4] - X[0]) + 'px;top:' + (y - 0.5) + 'px;height:1px;background:#9a9a9a"></div>'; };
    var vl = function (x, r0) { return '<div style="position:absolute;left:' + (x - 0.5) + 'px;width:1px;top:' + Y[r0] + 'px;height:' + (Y[5] - Y[r0]) + 'px;background:#9a9a9a"></div>'; };
    var C2 = function (t, txt, fs, st) { return '<div style="position:absolute;left:0;width:794px;top:' + t + 'px;text-align:center;font-size:' + fs + 'px;line-height:1;white-space:nowrap;' + st + '">' + txt + '</div>'; };
    var b = String(c.birth || '').replace(/\D/g, ''), per = String(c.period || '').split('~');
    var dot = function (v) { return String(v || '').trim().replace(/-/g, '.'); };
    var year = (per[0] || '').trim().slice(0, 4), course = String(c.course || '').replace(/\s*\d{4}년?\s*/, ' ').trim();
    var d = String(c.issuedAt || '').match(/(\d{4})-(\d{2})-(\d{2})/) || ['', '', '', ''];
    return '<div class="cert-sheet" style="position:relative;width:794px;height:1123px;background:#fff;overflow:hidden;text-align:left">' +
      T(113.4, 132, 14.7, '제 ' + esc(c.no) + '호', G + 'letter-spacing:.38px;word-spacing:3px') +
      C2(213, '수 강 신 청 확 인 서', 34.7, 'letter-spacing:7px;text-indent:7px;' + M) +
      C2(263, '(수강 예정 확인)', 17.3, 'letter-spacing:2px;text-indent:2px;' + M) +
      T(113.4, 343.5, 14.7, '성&emsp;&emsp;명 :') + T(191.4, 343.5, 14.7, esc(c.name)) +
      T(113.4, 367, 14.7, '생년월일 :') + T(191.4, 367, 14.7, b.length === 8 ? b.slice(2, 4) + '.' + b.slice(4, 6) + '.' + b.slice(6) : '') +
      T(113.4, 454, 14.7, '연수내용', G + 'letter-spacing:2.4px') +
      '<div style="position:absolute;left:' + (X[0] - 1) + 'px;top:' + (Y[0] - 1) + 'px;width:' + (X[4] - X[0] + 2) + 'px;height:' + (Y[5] - Y[0] + 2) + 'px;border:2px solid #000;box-sizing:border-box"></div>' +
      hl(Y[1]) + hl(Y[2]) + hl(Y[3]) + hl(Y[4]) + vl(X[1], 0) + vl(X[2], 3) + vl(X[3], 3) +
      cell(0, 1, 0, '연수과정') + cell(1, 4, 0, esc((year ? year + '년 ' : '') + course + ' (' + c.term + ')')) +
      cell(0, 1, 1, '연수기간') + cell(1, 4, 1, esc(per[0] ? dot(per[0]) + '.-' + dot(per[1] || per[0]) + '.' : '') + ' (3일, 매일 13:00~18:00)') +
      cell(0, 1, 2, '연수시간') + cell(1, 4, 2, '15시간 (실시간 원격연수, Zoom)') +
      cell(0, 1, 3, '연수종별') + cell(1, 2, 3, esc(c.kind || '')) + cell(2, 3, 3, '연수비') + cell(3, 4, 3, Number(c.amount || 0).toLocaleString('ko-KR') + '원 (납입 완료)') +
      cell(0, 1, 4, '용 도') + cell(1, 2, 4, '수강 신청 확인') + cell(2, 3, 4, '발급기관') + cell(3, 4, 4, '㈜키인컨설팅') +
      C2(700, '위 사람은 위 연수 과정에 수강을 신청하고 연수비를 납입하였으며,', 16, 'letter-spacing:1px;' + M) +
      C2(727, '위 기간에 수강할 예정임을 확인합니다.', 16, 'letter-spacing:1px;' + M) +
      T(304.5, 790.5, 14.7, d[1] + '년') + T(389.4, 790.5, 14.7, (+d[2] || '') + '월') + T(457.4, 790.5, 14.7, (+d[3] || '') + '일') +
      C2(868, '주식회사 키인컨설팅', 23, 'letter-spacing:2px;text-indent:2px;' + M) +
      C2(912, '대표이사&ensp;' + esc(String(c.issuerName || '').split('').join(' ')) + '&emsp;&emsp;', 23, 'letter-spacing:2px;' + M) +
      (c.seal ? '<img src="' + esc(c.seal) + '" alt="" style="position:absolute;left:474px;top:893px;width:72px;height:74px">' : '') +
      (c.logo ? '<img src="' + esc(c.logo) + '" alt="" style="position:absolute;left:322px;top:972px;width:150px;height:49.5px;opacity:.9">' : '') +
      C2(1050, '※ 이 확인서는 수강 신청과 연수비 납입 사실을 확인하는 문서입니다.', 11.5, G + 'color:#444;') +
      C2(1068, '연수 이수 여부 확인과 이수증 발급은 연수가 끝난 뒤 서울대학교 사범대학 교육연수원에서 합니다.', 11.5, G + 'color:#444;') +
      '</div>';
  }
  function certFonts() {
    var id = 'certFonts';
    if (!document.getElementById(id)) { var l = document.createElement('link'); l.id = id; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Nanum+Gothic:wght@400;700&family=Nanum+Myeongjo:wght@700&display=swap'; l.ready = new Promise(function (ok) { l.onload = l.onerror = ok; }); document.head.appendChild(l); }
    return document.getElementById(id).ready.then(function () { return document.fonts ? Promise.all([document.fonts.load("700 20px 'Nanum Myeongjo'", '연수비'), document.fonts.load("14px 'Nanum Gothic'", '연수비')]) : 0; });
  }
  function loadJs(src) { return new Promise(function (ok, no) { if (document.querySelector('script[src="' + src + '"]')) return ok(); var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  // 서식 여러 장을 A4 PDF 한 파일로 내려받는다(화면 그대로 그려서 넣으므로 서식이 틀어지지 않는다)
  function certPdf(list, fileName, sheet) {
    sheet = sheet || certSheet;
    return Promise.all([loadJs('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'), loadJs('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'), certFonts()]).then(function () {
      var box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-9999px;top:0;width:794px'; document.body.appendChild(box);
      var pdf = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' }), chain = Promise.resolve();
      list.forEach(function (c, i) {
        chain = chain.then(function () { box.innerHTML = sheet(c); return Promise.all([].map.call(box.querySelectorAll('img'), function (im) { return im.decode ? im.decode().catch(function () {}) : 0; })); })
          .then(function () { return window.html2canvas(box.firstChild, { scale: 2, backgroundColor: '#fff', logging: false }); })
          .then(function (cv) { if (i) pdf.addPage(); pdf.addImage(cv.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 595.28, 841.89); });
      });
      return chain.then(function () { box.remove(); pdf.save(fileName + '.pdf'); });
    });
  }
  function showCert(out, c, enroll) {
    var sheet = enroll ? enrollSheet : certSheet, fname = enroll ? '수강신청확인서_' : '연수비납입증명서_';
    if (!DEMO) api('log', { e: enroll ? 'enroll' : 'cert' }).catch(function () {});
    certFonts();
    out.innerHTML = '<div class="cert-view"><div class="cert-fit">' + sheet(c) + '</div></div>' +
      '<div class="btns cert-btns"><button class="btn" id="certPdf"><i class="xi-download"></i>PDF 저장</button><button class="btn line" onclick="window.print()"><i class="xi-print"></i>인쇄</button></div>';
    var fit = out.querySelector('.cert-fit'), sh = fit.firstChild;
    var size = function () { var k = Math.min(1, fit.parentNode.clientWidth / 794); sh.style.transform = 'scale(' + k + ')'; sh.style.transformOrigin = '0 0'; fit.style.width = 794 * k + 'px'; fit.style.height = 1123 * k + 'px'; };
    size(); window.addEventListener('resize', size);
    $('#certPdf').onclick = function () { var bt = this, t = bt.innerHTML; bt.disabled = true; bt.textContent = 'PDF 만드는 중…'; certPdf([c], fname + c.name, sheet).catch(function () { out.querySelector('.cert-btns').insertAdjacentHTML('afterend', '<p class="note" style="text-align:center">PDF를 만들지 못했어요. [인쇄]를 눌러 PDF로 저장해 주세요.</p>'); }).then(function () { bt.disabled = false; bt.innerHTML = t; }); };
    out.scrollIntoView({ behavior: 'smooth' });
  }

  function renderPrivacy(v) {
    v.innerHTML = '<div class="narrow"><table class="info-table">' +
      row('수집 항목', '성명, 휴대폰, 생년월일, 시도교육청, 학교명, 나이스 개인번호, 이메일(선택), 현금영수증 번호(해당 시)') +
      row('이용 목적', '직무연수 이수 처리(이수증 발급·나이스 등재), 신청 변경 처리, 연수 운영 안내') +
      row('보관 기간', '연수 종료 후 이수 처리 완료 시점부터 1년 (이후 파기)') +
      row('제공', '이수 처리를 위해 교육연수원에 제공') +
      row('보관 위치', '운영팀 구글 계정의 비공개 시트 (운영 담당자만 열람). 빠른 조회를 위해 사이트 요청은 Cloudflare를 거쳐요. 내 현황은 본인 이름·번호로만 풀리게 암호화한 사본을 Cloudflare에 두고, 출석체크 기록은 이름·번호 대신 암호화한 값으로만 잠시 보관한 뒤 시트로 옮겨요.') +
      '</table><p class="note">동의하지 않을 수 있지만, 이 경우 이수 처리가 어려울 수 있어요.</p></div>';
  }

  // ───────── 폼 도우미 ─────────
  function field(label, req, inner, name, hint) {
    return '<div class="field" data-f="' + name + '"><' + (inner.indexOf('radios') > -1 ? 'div class="lbl"' : 'label for="f_' + name + '"') + '>' + esc(label) + (req ? '<span class="req">*</span>' : '') + '</' + (inner.indexOf('radios') > -1 ? 'div' : 'label') + '><div>' +
      inner.replace(/name="([a-zA-Z]+)"/, function (m, n) { return n === name && inner.indexOf('radio') < 0 ? 'id="f_' + n + '" name="' + n + '"' : m; }) +
      (hint ? '<div class="hint">' + esc(hint) + '</div>' : '') + '</div></div>';
  }
  function agreeBox() {
    return '<div class="agree">입력한 정보는 연수 이수 처리와 신청 변경·환불 처리에만 쓰고, 이수 처리를 위해 교육연수원에 제공돼요. 보관 기간 등 자세한 내용은 <a href="#/privacy" style="text-decoration:underline" target="_blank">개인정보 처리 안내</a>를 확인해 주세요.<label><input type="checkbox" id="agree"> 개인정보 수집·이용에 동의합니다.</label></div>';
  }
  function setErr(f, name, msg) {
    var box = $('[data-f="' + name + '"]', f);
    if (!box) return;
    box.classList.add('invalid');
    var e = document.createElement('div'); e.className = 'err'; e.textContent = msg;
    box.lastElementChild.appendChild(e);
  }
  function showOk(f, name, msg) {
    var box = $('[data-f="' + name + '"]', f);
    $$('.ok-msg', box).forEach(function (x) { x.remove(); });
    var e = document.createElement('div'); e.className = 'ok-msg'; e.textContent = msg;
    box.lastElementChild.appendChild(e);
  }
  function clearErrs(f) {
    $$('.invalid', f).forEach(function (x) { x.classList.remove('invalid'); });
    $$('.err', f).forEach(function (x) { x.remove(); });
  }
  function focusErr(f) {
    var el = $('.invalid input, .invalid select', f);
    if (el) { el.focus(); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
  function alertBox(msg) {
    var a = $('.agree'); if (!a) return;
    $$('.err', a).forEach(function (x) { x.remove(); });
    var e = document.createElement('div'); e.className = 'err'; e.style.cssText = 'color:var(--danger);font-weight:700;margin-top:6px'; e.textContent = msg; a.appendChild(e);
  }
  function autoPhone(el) {
    el.addEventListener('input', function () {
      var d = el.value.replace(/\D/g, '').slice(0, 11);
      el.value = d.length < 4 ? d : d.length < 8 ? d.slice(0, 3) + '-' + d.slice(3) : d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    });
  }
  // 운영 사이트 명단에는 입금이 확인된 분만 올라간다. 명단에 없다는 답에는 그 안내를 덧붙인다
  function paidNote(e) {
    return /명단에서 찾지 못했어요|일치하는 정보가 없어요/.test(e || '') ? e + ' 입금이 확인된 분부터 명단에 올라가요. 입금하셨다면 반영까지 하루 이틀 걸릴 수 있어요.' : e;
  }
  function submit(btn, action, data, ok, fail) {
    btn.disabled = true;
    var label = btn.innerHTML;
    btn.innerHTML = '보내는 중…';
    api(action, data, function (n, max) { btn.innerHTML = '접속이 몰려 다시 보내는 중… (' + (n + 1) + '/' + max + ')'; }).then(function (res) {
      if (res.ok) ok(res);
      else if (fail) fail(paidNote(res.error));
      else window.alert(paidNote(res.error) || '처리하지 못했어요.');
    }).catch(function () {
      var at = action === 'attend';
      var msg = at ? '지금 접속이 몰려 기록하지 못했어요.\n30초쯤 뒤에 버튼을 한 번 더 눌러 주세요.\n계속 안 되면 이 화면을 캡처해 오픈채팅방이나 Q&A 게시판에 남겨 주세요. Zoom 접속 기록으로 출석을 확인해 드리니 걱정하지 않으셔도 돼요.' : '연결이 불안정해요. 잠시 후 다시 시도해 주세요.';
      if (at && fail) fail(msg); else window.alert(msg);
    }).then(function () { btn.disabled = false; btn.innerHTML = label; });
  }

  function normPhone(v) {
    var d = String(v || '').replace(/\D/g, '');
    if (!/^01[016789]\d{7,8}$/.test(d)) return '';
    return d.length === 11 ? d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7) : d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
  }
  function normBirth(v) {
    var d = String(v || '').replace(/\D/g, '');
    if (d.length === 6) d = (+d.slice(0, 2) > 30 ? '19' : '20') + d;
    if (d.length !== 8) return '';
    var y = +d.slice(0, 4), m = +d.slice(4, 6), day = +d.slice(6);
    var dt = new Date(y, m - 1, day);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== day || y < 1940 || y > 2008) return '';
    return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6);
  }

  // ───────── 연수자료: 수강생 확인 → 차시별 자료 덱 ─────────
  function hashParam(k) { var q = (location.hash.split('?')[1] || '').split('&'); for (var i = 0; i < q.length; i++) { var p = q[i].split('='); if (p[0] === k) return decodeURIComponent(p[1] || ''); } return ''; }
  function embedUrl(u) {
    var m;
    if ((m = u.match(/docs\.google\.com\/presentation\/d\/([\w-]+)/))) return 'https://docs.google.com/presentation/d/' + m[1] + '/embed?start=false&loop=false';
    if ((m = u.match(/docs\.google\.com\/(document|spreadsheets)\/d\/([\w-]+)/))) return 'https://docs.google.com/' + m[1] + '/d/' + m[2] + '/preview';
    if ((m = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/)) || (m = u.match(/drive\.google\.com\/open\?id=([\w-]+)/))) return 'https://drive.google.com/file/d/' + m[1] + '/preview';
    if ((m = u.match(/canva\.com\/design\/([\w-]+)\/([\w-]+)/))) return 'https://www.canva.com/design/' + m[1] + '/' + m[2] + '/view?embed';
    if ((m = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/))) return 'https://www.youtube.com/embed/' + m[1];
    if ((m = u.match(/gamma\.app\/(?:docs|public)\/([\w-]+)/))) return 'https://gamma.app/embed/' + m[1];
    if (/\.pdf(\?|$)/i.test(u) || /github\.io|dumokquoka\.com/.test(u)) return u;
    return '';
  }
  var KIND_ICON = { '슬라이드': 'xi-presentation', '문서': 'xi-document', '영상': 'xi-youtube-play', 'PDF·파일': 'xi-file-text-o', '링크': 'xi-link' };
  function renderMaterials(v) {
    if (hashParam('upload')) return renderUpload(v);
    var me = loadMe() || {};
    v.innerHTML = '<div class="narrow"><p class="lead-note">연수자료는 <b>수강생만</b> 볼 수 있어요. 출석체크와 같은 이름·휴대폰으로 확인해요.</p>' +
      '<form class="form" id="mtForm" novalidate>' +
      field('성명', true, '<input type="text" name="name" autocomplete="name" placeholder="연수 신청할 때 쓴 이름" value="' + esc(me.name || '') + '">', 'name') +
      field('휴대폰', true, '<input type="tel" name="phone" inputmode="numeric" autocomplete="tel" placeholder="010-0000-0000" value="' + esc(me.phone || '') + '">', 'phone') +
      '<label class="remember"><input type="checkbox" id="mtRemember"' + (me.name ? ' checked' : '') + '> 이 기기에 기억하기</label>' +
      '<div class="actions"><button type="submit" class="btn navy big"><i class="xi-lock-open"></i>자료 열기</button></div></form>' +
      '<p class="note" style="margin-top:20px">강사님이신가요? <a href="#/materials?upload=1" style="text-decoration:underline">강의 자료 올리기</a></p></div><div id="mtOut"></div>';
    var f = $('#mtForm'); autoPhone(f.phone);
    function open(d, btn) {
      var done = function (res) { saveMe($('#mtRemember') && $('#mtRemember').checked ? { name: d.name, phone: d.phone } : loadMe()); drawDecks(res); };
      if (btn) submit(btn, 'materials', d, done, function (msg) { $('#mtOut').innerHTML = '<div class="result fail"><i class="xi-error-o"></i><h4>자료를 열지 못했어요</h4><p class="note">' + esc(msg) + '</p></div>'; });
      else api('materials', d).then(function (res) { if (res.ok) done(res); });
    }
    f.onsubmit = function (e) {
      e.preventDefault(); clearErrs(f);
      var d = { name: f.name.value.replace(/\s/g, ''), phone: normPhone(f.phone.value) }, bad = false;
      if (d.name.length < 2) bad = setErr(f, 'name', '성명을 입력해 주세요.') || true;
      if (!d.phone) bad = setErr(f, 'phone', '010-0000-0000 형식으로 입력해 주세요.') || true;
      if (bad) return focusErr(f);
      open(d, $('button[type=submit]', f));
    };
    if (me.name && me.phone) open({ name: me.name, phone: me.phone });
  }
  function drawDecks(res) {
    var v = $('#view'), items = res.items || [];
    var groups = [], by = {};
    items.forEach(function (x) { var g = x.session || '공통 자료'; if (!by[g]) { by[g] = []; groups.push(g); } by[g].push(x); });
    var sched = (C.schedule || []).filter(function (s) { return s.term === res.term; });
    var when = function (g) { var s = sched.filter(function (x) { return g.indexOf(x.title) >= 0 || x.title.indexOf(g) >= 0; })[0]; return s ? s.date.slice(5).replace('-', '.') + ' (' + s.dow + ') ' + s.start + '~' + s.end : ''; };
    v.innerHTML = '<div class="mt-head"><div><b>' + esc(res.term) + '</b> 수강생 확인됨 · 자료 ' + items.length + '개</div><button class="btn line sm" id="mtOff">다른 사람으로 보기</button></div>' +
      (items.length ? groups.map(function (g) {
        return '<section class="mt-group"><h3>' + esc(g) + (when(g) ? '<small>' + esc(when(g)) + '</small>' : '') + '</h3><div class="deck-grid">' + by[g].map(function (x, i) {
          var idx = items.indexOf(x);
          return '<button class="deck" data-i="' + idx + '"><span class="deck-cover k' + (idx % 4) + '"><i class="' + (KIND_ICON[x.kind] || 'xi-link') + '"></i><em>' + esc(x.kind || '자료') + '</em></span><span class="deck-body"><b>' + esc(x.title) + '</b><small>' + esc(x.who) + '</small>' + (x.desc ? '<span>' + esc(x.desc) + '</span>' : '') + '</span></button>';
        }).join('') + '</div></section>';
      }).join('') : '<div class="result"><i class="xi-folder-open"></i><h4>아직 공개된 자료가 없어요</h4><p class="note">강사님 자료가 올라오면 이곳에 차시별로 보여요.</p></div>');
    $('#mtOff').onclick = function () { saveMe(null); renderMaterials(v); };
    $$('.deck', v).forEach(function (b) { b.onclick = function () { viewer(items[+b.dataset.i]); }; });
  }
  function viewer(x) {
    var src = embedUrl(x.link);
    var el = document.createElement('div'); el.className = 'viewer';
    el.innerHTML = '<div class="viewer-bar"><b>' + esc(x.title) + '</b><span>' + esc(x.who) + '</span><a class="btn line sm" href="' + esc(x.link) + '" target="_blank" rel="noopener"><i class="xi-external-link"></i>새 창</a><button class="btn navy sm" id="vClose">닫기</button></div>' +
      (src ? '<div class="viewer-frame"><iframe src="' + esc(src) + '" allowfullscreen allow="fullscreen; autoplay" loading="lazy"></iframe></div>' : '<div class="viewer-frame empty"><p>이 자료는 사이트 안에서 미리 보기가 안 돼요.</p><a class="btn navy big" href="' + esc(x.link) + '" target="_blank" rel="noopener">새 창으로 열기</a></div>');
    document.body.appendChild(el); document.body.style.overflow = 'hidden';
    var close = function () { el.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', esc1); };
    var esc1 = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc1);
    $('#vClose', el).onclick = close;
  }
  function renderUpload(v) {
    var titles = []; (C.schedule || []).forEach(function (s) { if (titles.indexOf(s.title) < 0) titles.push(s.title); });
    v.innerHTML = '<div class="narrow"><p class="lead-note">강사님 전용이에요. 자료 <b>공유 링크</b>를 올려 주시면 운영팀 확인 후 <b>수강생에게만</b> 공개돼요.</p>' +
      '<form class="form" id="upForm" novalidate>' +
      field('강사용 코드', true, '<input type="text" name="code" placeholder="운영팀이 보내 드린 코드">', 'code') +
      field('강사명', true, '<input type="text" name="who" placeholder="예: 홍길동">', 'who') +
      field('차시', true, '<select name="session">' + titles.map(function (t, i) { return '<option value="' + esc(t) + '" data-o="' + (i + 1) + '">' + esc(t) + '</option>'; }).join('') + '<option value="공통 자료" data-o="99">공통 자료</option></select>', 'session') +
      field('자료 제목', true, '<input type="text" name="title" placeholder="예: 연구 주제 선정 실습 슬라이드">', 'title') +
      field('공유 링크', true, '<input type="url" name="link" placeholder="https://docs.google.com/presentation/…">', 'link', '구글 슬라이드·드라이브·Canva·유튜브 링크는 사이트 안에서 바로 열려요. 공유는 \'링크가 있는 모든 사용자(뷰어)\'로 해 주세요.') +
      field('설명 (선택)', false, '<input type="text" name="desc" placeholder="한 줄 소개">', 'desc') +
      '<div class="actions"><button type="submit" class="btn navy big">자료 올리기</button></div></form><div id="upOut"></div></div>';
    var f = $('#upForm');
    f.onsubmit = function (e) {
      e.preventDefault(); clearErrs(f);
      var o = f.session.options[f.session.selectedIndex];
      var d = { code: f.code.value.trim(), who: f.who.value.trim(), session: f.session.value, order: o ? o.dataset.o : 99, title: f.title.value.trim(), link: f.link.value.trim(), desc: f.desc.value.trim() }, bad = false;
      ['code', 'who', 'title'].forEach(function (k) { if (!d[k]) bad = setErr(f, k, '입력해 주세요.') || true; });
      if (!/^https:\/\/\S+$/.test(d.link)) bad = setErr(f, 'link', 'https:// 로 시작하는 링크를 넣어 주세요.') || true;
      if (bad) return focusErr(f);
      submit($('button[type=submit]', f), 'materialUpload', d, function () {
        $('#upOut').innerHTML = '<div class="result"><i class="xi-check-circle-o"></i><h4>올렸어요. 고맙습니다!</h4><p class="note">운영팀이 확인하면 수강생 연수자료에 공개돼요. 자료를 더 올리려면 제목과 링크만 바꿔 다시 눌러 주세요.</p></div>';
        f.title.value = ''; f.link.value = ''; f.desc.value = '';
      });
    };
  }

  // ───────── 쿼카 챗봇: FAQ 검색형 (API 키·비용 없음) ─────────
  var BOT_ROUTES = [[/셀프 신청|현금영수증 수정/, '#/request', '셀프 신청'], [/환불 요청/, '#/refund', '환불 요청'], [/Q&A/, '#/qna', 'Q&A 게시판'], [/내 현황/, '#/status', '내 현황 조회'], [/출석체크/, '#/attend', '출석체크'], [/연수자료/, '#/materials', '연수자료'], [/이수정보/, '#/info', '이수정보 입력'], [/일정·시간표/, '#/schedule', '일정·시간표'], [/접속 안내/, '#/access', '접속 안내']];
  var BOT_CHIPS = ['납입증명서가 필요해요', '기수 바꿀 수 있어요?', '환불은 언제 돼요?', '출석은 어떻게 해요?', '이수증은 어디서 받아요?', '나이스에는 언제 올라가요?'];
  var botOpen = false;
  function botNorm(s) { return String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, ''); }
  var BOT_SB = '어디 디서 어떻 떻게 나요 하나 있나 싶어 해요 돼요 되나 하면 는데 에서 으로 할수 수있 언제'.split(' ');
  var BOT_STOP = '요나있수어해게는은이가을를에도할하좀돼되고면데서와과의로까지어떻게뭐예언제디서받보싶';
  function botGrams(s) { var n = botNorm(s), g = {}; for (var i = 0; i < n.length - 1; i++) { var k = n.substr(i, 2); if (BOT_SB.indexOf(k) < 0) g[k] = 1; } return g; }
  function botSylls(s) { var g = {}; botNorm(s).split('').forEach(function (c) { if (BOT_STOP.indexOf(c) < 0) g[c] = 1; }); return g; }
  // 질문 끝의 부탁·물음 말투는 걷어 내고, 어느 질문에나 붙는 낱말은 키워드 가산점을 주지 않는다 (카카오 챗봇 cloudflare/worker.js kkSearch와 같은 방식)
  var BOT_ASK = /(좀\s*)?(알려\s*주(세요|실\s*수\s*있(나요|을까요))|알려\s*줘요?|알고\s*싶(어요|습니다)|궁금(해요|합니다)|문의\s*(드려요|드립니다|합니다)|부탁\s*(드려요|드립니다)|해\s*주세요|주세요|인가요|일까요|(할|될)\s*수\s*있(나요|을까요)|가능(한가요|할까요|해요)|뭐예요|뭔가요)/g;
  var BOT_GENERIC = '어디 언제 어떻게 방법 확인 안 못 다른 또 꼭 시간 번호 이름 했는데 어디서 연수'.split(' ');
  function botSearch(q0) {
    var q = String(q0 || '').replace(BOT_ASK, ' ');
    var qg = Object.keys(botGrams(q)), qs = Object.keys(botSylls(q)), qn = botNorm(q);
    if (!qg.length && !qs.length) return [];
    return (C.faq || []).map(function (f) {
      var t = f.q + ' ' + (f.kw || '') + ' ' + f.cat, tg = botGrams(t), ts = botSylls(t), ag = botGrams(f.a), h = 0, ah = 0, sh = 0;
      qg.forEach(function (k) { if (tg[k]) h++; else if (ag[k]) ah++; });
      qs.forEach(function (c) { if (ts[c]) sh++; });
      var hits = String(f.kw || '').split(/\s+/).filter(function (k) { return k.length > 1 && BOT_GENERIC.indexOf(k) < 0 && qn.indexOf(botNorm(k)) >= 0; });
      hits = hits.filter(function (k) { return !hits.some(function (o) { return o !== k && o.indexOf(k) >= 0; }); });
      var kwb = hits.reduce(function (n, k) { return n + (botNorm(k).length >= 4 ? 1.5 : 1); }, 0);
      return { f: f, k: hits.length, s: (qg.length ? (h + 0.25 * ah) / qg.length : 0) * 0.6 + (qs.length ? sh / qs.length : 0) * 0.4 + 0.3 * kwb };
    }).filter(function (x) { return x.s >= (x.k ? 0.5 : 0.72); }).sort(function (a, b) { return b.s - a.s; });
  }
  function botInit() {
    if ($('#qbotBtn')) return;
    var top = document.createElement('button'); top.id = 'toTop'; top.className = 'to-top'; top.setAttribute('aria-label', '맨 위로'); top.innerHTML = '<i class="xi-angle-up"></i><span>TOP</span>';
    top.onclick = function () { window.scrollTo({ top: 0, behavior: 'smooth' }); };
    document.body.appendChild(top);
    window.addEventListener('scroll', function () { top.classList.toggle('on', window.scrollY > 500); }, { passive: true });
    var btn = document.createElement('button'); btn.id = 'qbotBtn'; btn.className = 'qbot-btn'; btn.setAttribute('aria-label', '쿼카에게 물어보기');
    btn.innerHTML = '<span class="qbot-face img"><img src="assets/img/qk-researcher.webp" alt=""></span><span class="qbot-label">쿼카에게 물어보기</span>';
    var panel = document.createElement('section'); panel.id = 'qbot'; panel.className = 'qbot'; panel.hidden = true;
    panel.innerHTML = '<header><span class="qbot-face sm img"><img src="assets/img/qk-researcher.webp" alt=""></span><div><b>쿼카 도우미</b><small>자주 묻는 질문에 바로 답해요</small></div><button id="qbotX" aria-label="닫기">×</button></header>' +
      '<div class="qbot-log" id="qbotLog"></div><div class="qbot-chips" id="qbotChips"></div>' +
      '<form id="qbotForm"><input id="qbotIn" autocomplete="off" placeholder="궁금한 걸 적어 주세요" maxlength="120"><button aria-label="보내기"><i class="xi-arrow-up"></i></button></form>';
    document.body.appendChild(btn); document.body.appendChild(panel);
    btn.onclick = function () { botOpen = !botOpen; panel.hidden = !botOpen; btn.classList.toggle('on', botOpen); if (botOpen) { if (!$('#qbotLog').children.length) botHello(); $('#qbotIn').focus(); } };
    $('#qbotX').onclick = function () { botOpen = false; panel.hidden = true; btn.classList.remove('on'); };
    $('#qbotForm').onsubmit = function (e) { e.preventDefault(); var q = $('#qbotIn').value.trim(); if (!q) return; $('#qbotIn').value = ''; botAsk(q); };
  }
  function botSay(html, who) {
    var log = $('#qbotLog'), d = document.createElement('div');
    d.className = 'qbot-msg ' + (who || 'bot'); d.innerHTML = html; log.appendChild(d); log.scrollTop = log.scrollHeight;
  }
  function botChips(list) {
    $('#qbotChips').innerHTML = list.map(function (c) { return '<button>' + esc(c) + '</button>'; }).join('');
    $$('#qbotChips button').forEach(function (b) { b.onclick = function () { botAsk(b.textContent); }; });
  }
  function botHello() {
    botSay('안녕하세요, 쿼카예요 : )<br>출석, 환불, 이수, 자료처럼 자주 묻는 것은 바로 답해 드려요. 개인 기록 확인이 필요한 일은 게시판으로 안내할게요.');
    botChips(BOT_CHIPS);
  }
  function botAsk(q) {
    botSay(esc(q), 'me');
    loadContent().then(function () {
      var r = botSearch(q);
      var personal = /(제\s|저는|저의|제가|내\s|확인\s?(해|좀)|누락|오류|틀렸|안\s?(돼|되|나와)|처리\s?해)/.test(q);
      if (!r.length) {
        botSay('음… 이건 제가 정확히 모르는 질문이에요. 잘못 안내하면 안 되니까 <b>Q&A 게시판</b>에 남겨 주세요. 운영팀이 직접 답해 드려요.' +
          '<div class="qbot-acts"><a href="#/qna?w=1">Q&A 글쓰기</a><a href="#/refund?w=1">환불 요청</a></div>');
        botChips(BOT_CHIPS.slice(0, 4)); return;
      }
      var top = r[0].f, acts = [];
      BOT_ROUTES.forEach(function (x) { if (acts.length < 2 && x[0].test(top.a)) acts.push('<a href="' + x[1] + '">' + esc(x[2]) + '</a>'); });
      if (personal && acts.join('').indexOf('#/qna') < 0) acts.push('<a href="#/qna?w=1">내 경우 문의하기</a>');
      botSay('<b>' + esc(top.q) + '</b><br>' + linkify(top.a) + (acts.length ? '<div class="qbot-acts">' + acts.join('') + '</div>' : ''));
      botChips(r.slice(1, 4).map(function (x) { return x.f.q; }).concat(r.length < 2 ? BOT_CHIPS.slice(0, 3) : []));
    });
  }

  // ───────── 미리보기(예시 데이터) ─────────
  function demoApi(action, data) {
    var wait = function (x) { return new Promise(function (r) { setTimeout(function () { r(x); }, 350); }); };
    if (action === 'content') {
      var sch = [];
      var CUR = [[0, '13:00', '15:00', '교사 주도 현장 연구의 가치와 연구윤리', '박성춘 교수님 (전 서울대학교 교수)'], [0, '15:00', '18:00', '디지털교육연구대회의 실제(1시간 강의 + 2시간 디지털도구실습)', '이대형 선생님 (미림마이스터고)'],
        [1, '13:00', '15:00', '수업혁신사례연구대회의 실제(초등)', '변은정 선생님'], [1, '15:00', '17:00', '수업혁신사례연구대회의 실제(중등)', '한세웅 선생님'], [1, '17:00', '18:00', '[실습] 현장 맞춤 연구 주제 선정', '김햇살 선생님 (종덕초)'],
        [2, '13:00', '15:00', '인성교육실천사례연구대회의 실제', '방정은 선생님'], [2, '15:00', '17:00', '수업 영상 촬영 및 편집 방법(영상·방송연구대회)', '이영균 선생님'], [2, '17:00', '18:00', '연구하는 교사되기 로드맵(종합 질의응답)', '박성춘 교수님 외 강사진']];
      [['1기', '2027-01-25'], ['2기', '2027-02-02']].forEach(function (t) {
        CUR.forEach(function (c) {
          var d = new Date(t[1] + 'T00:00:00'); d.setDate(d.getDate() + c[0]);
          var ds = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
          sch.push({ term: t[0], date: ds, dow: DOW[d.getDay()], start: c[1], end: c[2], title: c[3], who: c[4] });
        });
      });
      return wait({
        ok: true,
        site: { title: '연구하는 교사되기 2027', org: '서울대학교 사범대학 교육연수원', operator: '연구하는 교사되기 운영팀', email: 'gottkf1208@snu.ac.kr', criteria: '총 15시간 중 12시간(80%) 이상 출석', fee: 0 },
        terms: ['1기', '2기'], links: { '1기': { zoom: '', kakao: '' }, '2기': { zoom: '', kakao: '' } }, padlet: '',
        deadlines: { request: '', info: '' }, certificate: true, sido: SIDO,
        refund: { wait: '접수 후 7일 이내', rule: '연수 시작 전날까지 요청하면 전액 환불돼요. 연수가 시작된 뒤에는 환불되지 않아요(부득이한 사유만 예외로 검토).' }, attend: { before: 30, outBefore: 20, need: 12 }, pay: { account: '(예시) ○○은행 000-000-000000 (예금주: ○○○)', due: '1기 12월 30일 · 2기 1월 12일', dues: { '1기': '12월 30일', '2기': '1월 12일' } },
        notices: [
          { date: '2027-01-05', title: '[필독] 이수정보 입력 안내 (기수 마지막 날 19:00 마감)', body: '이수증 발급과 나이스 등재를 위해 이수정보를 꼭 입력해 주세요.\n생년월일은 8자리, 시도교육청은 목록에서 골라 주세요.', pinned: true },
          { date: '2027-01-04', title: '[필독] 2027년에는 기수 변경을 받지 않습니다', body: '신청한 기수 그대로 참여해 주세요. 참여가 어려우면 연수 시작 전날까지 Q&A·환불 > 환불 요청으로 취소해 주세요.', pinned: true },
          { date: '2027-01-03', title: '취소는 환불 요청, 현금영수증 번호는 셀프 신청으로 접수해 주세요', body: '메일 대신 사이트 메뉴를 이용하면 바로 접수되고, 처리 결과도 내 현황에서 확인할 수 있어요.', pinned: true },
          { date: '2026-12-20', title: '2027 연구하는 교사되기 일정 안내', body: '1기 1/25~1/27, 2기 2/2~2/4, 매일 13:00~18:00 (예시 일정입니다)', pinned: false }
        ],
        faq: [
          { cat: '신청·변경', q: '기수를 바꾸고 싶어요.', a: '2027년에는 기수 변경을 받지 않아요. 신청한 기수 그대로 참여해 주세요. 참여가 어려우면 Q&A·환불 > 환불 요청에 사유와 함께 취소를 접수해 주세요.' },
          { cat: '신청·변경', q: '수강을 취소하고 환불받고 싶어요.', a: 'Q&A·환불 > 환불 요청에 사유를 적어 접수해 주세요. 연수 시작 전날까지 요청하면 전액 환불돼요.' },
          { cat: '영수증·증빙', q: '현금영수증 번호를 잘못 넣었어요.', a: '셀프 신청 > 현금영수증 수정으로 올바른 번호를 접수해 주세요.' },
          { cat: '영수증·증빙', q: '이수(예정) 증명서나 수강 확인서를 받을 수 있나요?', a: '내 현황 조회에서 입금이 확인된 분은 수강 신청(수강 예정) 확인서를 바로 인쇄하거나 PDF로 저장할 수 있어요. 이수 여부 확인과 이수증은 연수가 끝난 뒤 서울대학교 사범대학 교육연수원에서 발급해요.' },
          { cat: '영수증·증빙', q: '연수비 납입증명서가 필요해요.', a: '내 현황 조회에서 입금이 확인된 분은 납입증명서를 바로 인쇄하거나 PDF로 저장할 수 있어요.' },
          { cat: '이수', q: '이수 기준이 어떻게 되나요?', a: '총 15시간 중 12시간(80%) 이상 출석하면 이수돼요. Zoom 이름은 기수_성명_휴대폰 뒷 4자리(예: 1기_홍길동_1234)로 바꿔 주세요.' },
          { cat: '이수', q: '이수정보를 잘못 입력했어요.', a: '같은 이름과 휴대폰 번호로 이수정보를 다시 제출하면 최신 내용으로 바뀌어요. 메일을 따로 보내지 않으셔도 돼요.' },
          { cat: '이수', q: '이수증은 언제 나오나요?', a: '연수가 끝나고 교육연수원에서 이수 처리를 마치면 발급돼요. 나이스 등재도 연수원에서 진행해요.' }
        ],
        schedule: sch,
        people: [{ name: '이대형', org: '서울시 관악구 미림마이스터고등학교', pos: '교사', degree: '○○대학교 교육학 석사', bio: '2025 디지털교육연구대회 전국 1등급\n○○교육청 연구대회 컨설턴트', awards: '2025 디지털교육연구대회 전국 1등급\n2023 수업혁신사례연구대회 서울 1등급', photo: '' },
          { name: '변은정', org: '경기도 용인시 ○○초등학교', pos: '교사', degree: '', bio: '', awards: '2025 수업혁신사례연구대회 전국 1등급', photo: '' }]
      });
    }
    if (action === 'attend') {
      var t = new Date(), hm = ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
      return wait(data.kind === 'in' ? { ok: true, kind: 'in', time: hm, term: '1기', date: t.toISOString().slice(0, 10), start: '13:00', end: '18:00', zoom: 'https://zoom.us/', late: 0, test: true } : { ok: true, kind: 'out', time: hm, test: true });
    }
    if (action === 'people') return wait({ ok: true, photos: window.DEMO_PHOTOS || {} });
    if (action === 'materials') {
      if (!data.name || !data.phone) return wait({ ok: false, error: '성명과 휴대폰을 입력해 주세요.' });
      return wait({ ok: true, term: '1기', items: [
        { order: 1, session: '연구하는 교사의 길', who: '박성춘 교수님', title: '연구하는 교사의 길 (강의 슬라이드)', kind: '슬라이드', link: 'https://docs.google.com/presentation/d/EXAMPLE/edit', desc: '1일차 여는 강의' },
        { order: 2, session: '디지털교육 연구대회의 실제', who: '이대형', title: '디지털교육 연구대회 보고서 구조', kind: 'PDF·파일', link: 'https://example.com/sample.pdf', desc: '' },
        { order: 5, session: '연구 주제 선정 (실습)', who: '김햇살', title: '연구 주제 선정 워크시트', kind: '문서', link: 'https://docs.google.com/document/d/EXAMPLE/edit', desc: '실습 시간에 같이 써요' },
        { order: 5, session: '연구 주제 선정 (실습)', who: '김햇살', title: '실습 안내 영상', kind: '영상', link: 'https://youtu.be/dQw4w9WgXcQ', desc: '' }] });
    }
    if (action === 'materialUpload') return wait(data.code === 'quoka' ? { ok: true } : { ok: false, error: '강사용 코드가 맞지 않아요. (미리보기 코드: quoka)' });
    if (action === 'boardList') {
      return wait({ ok: true, items: data.board === '환불요청'
        ? [{ no: 'F0002', title: '환불 요청', pub: false, author: '김*늘', at: '2027-01-14', state: '환불 진행' }, { no: 'F0001', title: '환불 요청', pub: false, author: '이*', at: '2027-01-10', state: '환불 완료' }]
        : [{ no: 'Q0003', title: '비공개 문의', pub: false, author: '박*연', at: '2027-01-15', state: '접수' }, { no: 'Q0002', title: 'Zoom이 끊겼는데 출석은 어떻게 되나요?', pub: true, author: '최*우', at: '2027-01-26', state: '답변 완료' }] });
    }
    if (action === 'boardView') {
      if (data.no === 'Q0002') return wait({ ok: true, no: 'Q0002', board: 'Q&A', title: 'Zoom이 끊겼는데 출석은 어떻게 되나요?', content: '중간에 인터넷이 끊겨서 10분 정도 나갔다 들어왔어요.', state: '답변 완료', answer: '출석체크를 다시 누르면 강의실 링크가 다시 나와요. 잠깐 끊긴 건 출석에 영향이 없어요 : )', answeredAt: '2027-01-26 14:10', at: '2027-01-26 09:30', author: '최*우', pub: true });
      if (!data.name || !data.phone) return wait({ ok: false, needAuth: true, error: '본인 글만 볼 수 있어요. 작성할 때 쓴 이름과 휴대폰 번호를 넣어 주세요.' });
      return wait({ ok: true, no: data.no, board: data.no[0] === 'F' ? '환불요청' : 'Q&A', title: data.no[0] === 'F' ? '환불 요청' : '문의', content: '예시 내용이에요.', reason: data.no[0] === 'F' ? '개인 사정(일정 충돌 등)' : '', state: '검토 중', answer: '', at: '2027-01-14 10:00', author: '김*늘', pub: false });
    }
    if (action === 'boardWrite') return wait({ ok: true, no: (data.board === '환불요청' ? 'F' : 'Q') + '0004', matched: true });
    if (action === 'request') return wait({ ok: true, no: 'R0105-' + (1000 + Math.floor(Math.random() * 9000)), matched: true });
    if (action === 'info') return wait({ ok: true, updated: false, matched: true });
    if (action === 'status') {
      return wait({
        ok: true, name: data.name,
        applicant: { term: '1기', state: '신청', paid: true },
        info: { at: '2027-01-08', term: '1기', sido: '경기', school: '예시초등학교', birthMasked: '1985-**-**' },
        posts: [{ no: 'Q0003', board: 'Q&A', title: '출석 문의', at: '2027-01-15', state: '답변 완료' }],
        attendance: { term: '1기', need: 12, total: 10, judge: '진행 중', days: [{ date: '2027-02-15', dow: '월', in: '08:52', out: '15:02', got: 5, status: '정상' }, { date: '2027-02-16', dow: '화', in: '09:24', out: '15:01', got: 4, status: '지각 24분' }, { date: '2027-02-17', dow: '수', in: '', out: '', got: 0, status: '예정' }] },
        requests: [{ no: 'R0104-2381', type: '현금영수증 수정', at: '2027-01-04', state: '완료', memo: '수정한 번호로 재발행했어요.' }],
        links: { zoom: '', kakao: '' },
        certificate: { no: 1, birth: '19900101', period: '2027-01-25~2027-01-27', name: data.name, term: '1기', amount: 100000, course: '연구하는 교사되기 2027', kind: '원격직무연수', use: '연수비 납입 증명 서류', issuerName: '○○○', seal: '', logo: '', issuedAt: new Date().toISOString().slice(0, 10) }
      });
    }
    return wait({ ok: false, error: '알 수 없는 요청' });
  }

  // ───────── 시작 ─────────
  if (DEMO) $('#demo').hidden = false;
  var ADMIN = (window.SITE_CONFIG && window.SITE_CONFIG.ADMIN_URL || '').trim();
  if (ADMIN) { var al = $('#adminLink'); al.href = ADMIN; al.hidden = false; }
  $('#menuBtn').onclick = function () { $('#gnb').classList.toggle('open'); };
  ['pointerdown', 'keydown'].forEach(function (ev) { $('#view').addEventListener(ev, function () { touched = true; }, true); });
  window.addEventListener('hashchange', route);
  route();
  botInit();
})();
