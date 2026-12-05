/* 연구하는 교사되기 2027 · 키인컨설팅 페이지 (입금내역 올리기 · 운영팀에 요청하기) */
(function () {
  'use strict';
  var CFG = window.SITE_CONFIG || {}, API = (CFG.API_URL || '').trim(), API2 = (CFG.API_FALLBACK || '').trim();
  var DEMO = /[?&]demo/.test(location.search) || !API;
  var KEY = 'snu27_kien', CODE = '', H = null, LAST = null;
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];

  function $(s, el) { return (el || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(msg, ms) { var t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, ms || 2800); }
  function won(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  // 2026-12-08 → 12.8.(화), 2026-12-08 14:20 → 12.8.(화) 14:20
  function day(v) {
    var m = String(v || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}:\d{2}))?/); if (!m) return String(v || '');
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return +m[2] + '.' + +m[3] + '.(' + DOW[d.getDay()] + ')' + (m[4] ? ' ' + m[4] : '');
  }

  function post(base, action, data) {
    return fetch(base, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: action, data: data }) })
      .then(function (r) { return r.text(); }).then(function (t) { try { return JSON.parse(t); } catch (e) { throw new Error('busy'); } });
  }
  function api(action, data) {
    data = data || {}; data.code = CODE;
    if (DEMO) return demoApi(action, data);
    return post(API, action, data).catch(function (e) { if (!API2) throw e; return post(API2, action, data); });
  }

  // ───────── 입장 ─────────
  function renderLogin(err) {
    $('#logout').hidden = true;
    $('#app').innerHTML = '<form class="login" id="lf"><img src="../assets/img/qk-snu.webp" alt="">' +
      '<h1>키인컨설팅 페이지</h1><p>입금내역을 올리고, 운영팀에 맡길 일을 남기는 곳이에요.</p>' +
      '<label for="lk">입장코드</label><input id="lk" type="password" autocomplete="off" autocapitalize="none" placeholder="입장코드">' +
      '<p class="err" id="le">' + esc(err || '') + '</p><button class="btn" type="submit">들어가기</button></form>';
    $('#lf').onsubmit = function (e) {
      e.preventDefault();
      var c = $('#lk').value.trim();
      if (!c) { $('#le').textContent = '입장코드를 넣어 주세요.'; return; }
      enter(c, this.querySelector('button'));
    };
  }
  function enter(code, btn) {
    CODE = code;
    if (btn) btn.disabled = true; else $('#app').innerHTML = '<div class="loading">불러오는 중…</div>';
    api('kienHome').then(function (r) {
      if (!r.ok) { CODE = ''; try { localStorage.removeItem(KEY); } catch (e) {} return renderLogin(r.error); }
      try { localStorage.setItem(KEY, code); } catch (e) {}
      H = r; render();
    }).catch(function () { CODE = ''; renderLogin('지금 연결이 원활하지 않아요. 잠시 뒤 다시 시도해 주세요.'); });
  }

  // ───────── 입금내역 읽기 (엑셀은 이 브라우저 안에서만 읽고, 거래 날짜·입금자 표시·금액만 보낸다) ─────────
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise(function (ok, no) {
      var sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
      sc.onload = function () { ok(); }; sc.onerror = function () { no(new Error('엑셀 읽기 도구를 불러오지 못했어요. 아래 "파일이 안 열릴 때"에 붙여넣어 주세요.')); };
      document.head.appendChild(sc);
    });
  }
  function parseDelim(txt) {
    var d = txt.split('\n')[0].indexOf('\t') >= 0 ? '\t' : ',', rows = [], row = [], cur = '', q = false;
    for (var i = 0; i < txt.length; i++) {
      var ch = txt[i];
      if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === d) { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (ch !== '\r') cur += ch;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  function readFile(f) {
    return new Promise(function (ok, no) {
      var ext = f.name.split('.').pop().toLowerCase(), fr = new FileReader();
      fr.onerror = function () { no(new Error('파일을 읽지 못했어요.')); };
      if (ext === 'csv' || ext === 'txt' || ext === 'tsv') {
        fr.onload = function () { var buf = new Uint8Array(fr.result), txt; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { txt = new TextDecoder('euc-kr').decode(buf); } ok(parseDelim(txt.replace(/^﻿/, ''))); };
        return fr.readAsArrayBuffer(f);
      }
      loadXlsx().then(function () {
        fr.onload = function () {
          try {
            var wb = XLSX.read(new Uint8Array(fr.result), { type: 'array' }), best = null;
            wb.SheetNames.some(function (n) {
              var rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' });
              if (rows.slice(0, 20).some(function (r) { return r.join('|').indexOf('입금액') >= 0; })) { best = rows; return true; }
              if (!best) best = rows;
            });
            ok(best || []);
          } catch (e) { no(new Error('엑셀 파일을 열지 못했어요. 암호가 걸린 파일이면 암호를 풀어 다시 저장하거나, 아래 "파일이 안 열릴 때"에 붙여넣어 주세요.')); }
        };
        fr.readAsArrayBuffer(f);
      }, no);
    });
  }
  // 통장 내역 표 → 입금·출금 줄. 은행 엑셀의 제목줄(거래일시·입금액·출금액·내용)을 찾아 그 열을 쓴다 (운영자 페이지 입금 대조와 같은 규칙)
  function records(lines) {
    lines = lines.map(function (c) { return c.map(function (x) { return String(x == null ? '' : x); }); }).filter(function (c) { return c.join('').trim(); });
    var hi = -1; lines.slice(0, 20).some(function (c, i) { if (c.join('|').indexOf('입금액') >= 0 || c.join('|').indexOf('거래일') >= 0) { hi = i; return true; } });
    var Hd = hi >= 0 ? lines[hi].map(function (x) { return x.replace(/\s/g, ''); }) : [];
    var ix = function (ns, d) { for (var k = 0; k < ns.length; k++) { var i = Hd.indexOf(ns[k]); if (i >= 0) return i; } return d; };
    var cDate = ix(['거래일시', '거래일자', '거래일'], 2), cIn = ix(['입금액', '입금금액', '입금'], 4), cOut = ix(['출금액', '출금금액', '출금'], 5), cWho = ix(['내용', '기재내용', '적요내용', '입금자', '보낸분', '받는분/보낸분'], 6);
    var num = function (v) { return Number(String(v || '').replace(/[^\d]/g, '')) || 0; };
    return lines.slice(hi + 1).map(function (c) {
      return { date: String(c[cDate] || '').trim().slice(0, 10).replace(/[./]/g, '-'), inn: num(c[cIn]), out: num(c[cOut]), who: String(c[cWho] || '').replace(/\s/g, '') };
    }).filter(function (x) { return x.inn || x.out; });
  }
  function send(lines, label) {
    var recs = records(lines), dz = $('#drop');
    if (!recs.length) { $('#fn').textContent = '입금·출금 줄을 찾지 못했어요. 제목줄(거래일시·입금액·내용)이 있는 통장 내역인지 확인해 주세요.'; return; }
    dz.classList.add('busy'); $('#fn').textContent = label + ' · 거래 ' + recs.length + '줄을 명단과 맞춰 보는 중…';
    api('kienUpload', { recs: recs, file: label }).then(function (r) {
      dz.classList.remove('busy');
      if (!r.ok) { if (r.auth) return renderLogin(r.error); $('#fn').textContent = r.error; return toast(r.error, 5000); }
      LAST = r; LAST.label = label; H = r.home; render();
      toast(r.fresh ? r.fresh + '명 입금 확인을 반영했어요.' : '새로 반영할 입금은 없었어요.', 4000);
    }).catch(function () { dz.classList.remove('busy'); $('#fn').textContent = '지금 연결이 원활하지 않아요. 잠시 뒤 다시 올려 주세요.'; });
  }
  function take(f) {
    if (!f) return;
    $('#fn').textContent = f.name + ' 읽는 중…';
    readFile(f).then(function (rows) { send(rows, f.name); }, function (e) { $('#fn').textContent = e.message; toast(e.message, 6000); });
  }

  // ───────── 화면 ─────────
  function resultHtml() {
    var r = LAST; if (!r) return '';
    return '<div class="result"><h3>방금 올린 내역 <span style="font-weight:500;color:var(--gray-2);font-size:13.5px">' + esc(r.label) + ' · 거래 ' + r.lines + '줄</span></h3>' +
      '<div class="nums"><div class="num good"><small>새로 입금 확인</small><b>' + r.fresh + '<span>명</span></b></div>' +
      '<div class="num"><small>이미 확인된 입금</small><b>' + r.already + '<span>건</span></b></div>' +
      '<div class="num' + (r.review.length ? ' pk' : '') + '"><small>확인 필요</small><b>' + r.review.length + '<span>건</span></b></div>' +
      '<div class="num"><small>아직 미입금</small><b>' + r.still + '<span>명</span></b></div></div>' +
      '<p class="sum">입금 합계 ' + won(r.sumIn) + '원 · 환불 출금 ' + r.refund.n + '건 ' + won(r.refund.sum) + '원</p>' +
      (r.review.length ? '<h3 class="review-h">확인이 필요한 입금 ' + r.review.length + '건</h3><p class="review-p">명단에 바로 반영하지 않고 운영팀에 넘겼어요. 운영팀이 확인해서 처리하니 따로 연락하지 않으셔도 돼요.</p>' +
        '<div class="tblw"><table><thead><tr><th>입금자 표시</th><th>금액</th><th>날짜</th><th>이유</th></tr></thead><tbody>' + r.review.map(function (x) {
          return '<tr><td><b>' + esc(x.who) + '</b></td><td class="n">' + won(x.amount) + '원</td><td class="d">' + esc(day(x.date)) + '</td><td>' + esc(x.why) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '') + '</div>';
  }
  function render() {
    $('#logout').hidden = false;
    var terms = H.terms.map(function (t) {
      var x = H.by[t] || { apply: 0, paid: 0 }, pct = x.apply ? Math.round(x.paid / x.apply * 100) : 0;
      return '<div class="termbox"><span class="term">' + esc(t) + '</span><p><b>' + x.paid + '</b>명 입금 확인 / 신청 ' + x.apply + '명</p><div class="prog"><i style="width:' + pct + '%"></i></div>' +
        '<small>' + (H.due[t] ? '입금 마감 ' + esc(day(H.due[t])) + ' · ' : '') + '미입금 ' + (x.apply - x.paid) + '명</small></div>';
    }).join('');
    var ST = { '새 요청': 'new', '확인함': 'seen', '완료': 'ok' };
    $('#app').innerHTML =
      '<section class="hello"><img src="../assets/img/qk-snu.webp" alt=""><div><h1>박성춘 교수님, <span style="white-space:nowrap">안녕하세요 : )</span></h1><p>입금내역 엑셀을 올리시면 신청자 명단과 자동으로 맞춰지고, 운영팀에 맡기실 일도 여기에 남기시면 돼요.</p></div></section>' +
      '<section class="sec"><h2><i>1</i>입금내역 올리기<small>연수비 ' + won(H.fee) + '원</small></h2><p class="lead">은행에서 내려받은 통장 내역 엑셀을 그대로 올려 주세요. 입금자 표시의 이름과 휴대폰 뒷 4자리, 금액이 맞으면 바로 입금 확인으로 바뀌어요. 같은 내역이 겹쳐도 한 번만 반영되니 매일 전체 내역을 올리셔도 괜찮아요.</p>' +
      '<div class="terms">' + terms + '</div>' +
      '<label class="drop" id="drop"><input type="file" id="file" accept=".xlsx,.xls,.csv,.txt,.tsv"><b>입금내역 파일 올리기</b><span>xlsx · xls · csv 파일을 여기에 끌어다 놓거나 눌러서 고르세요</span><small id="fn">파일은 이 컴퓨터에서만 읽고, 거래 날짜 · 입금자 표시 · 금액만 대조에 써요.</small></label>' +
      '<details class="paste"><summary>파일이 안 열릴 때 (붙여넣기)</summary><textarea id="pin" placeholder="엑셀에서 제목줄(거래일시 · 입금액 · 출금액 · 내용)부터 끝까지 복사해 붙여넣어 주세요."></textarea><button type="button" class="btn line" id="pgo">붙여넣은 내용으로 올리기</button></details>' +
      resultHtml() +
      (H.uploads.length ? '<div class="hist"><h3>최근 올린 기록</h3><ul>' + H.uploads.map(function (u) {
        return '<li><b>' + esc(day(u.at)) + '</b><span>거래 ' + u.lines + '줄</span><span>새로 확인 ' + u.fresh + '명</span><span>확인 필요 ' + u.review + '건</span></li>';
      }).join('') + '</ul></div>' : '') + '</section>' +
      '<section class="sec"><h2><i class="pk">2</i>운영팀에 요청하기</h2><p class="lead">PM에게 맡기실 일이나 확인이 필요한 일을 적어 주세요. 남기시면 PM에게 바로 알림이 가고, 처리 상황과 답변은 아래에서 보실 수 있어요.</p>' +
      '<form class="askf" id="af"><textarea id="at" maxlength="2000" placeholder="예) 12월 30일 입금분까지 환불 대상자 명단을 정리해 주세요."></textarea>' +
      '<div class="row"><label>언제까지 <span>(없으면 비워 두세요)</span><input type="date" id="ad"></label><button class="btn" type="submit">요청 남기기</button></div></form>' +
      '<div class="asks"><h3>남긴 요청</h3>' + (H.asks.length ? H.asks.map(function (a) {
        return '<article class="askit"><header><span class="pill ' + (ST[a.state] || 'new') + '">' + esc(a.state) + '</span><span>' + esc(day(a.at)) + '</span>' + (a.due ? '<span>· 기한 ' + esc(day(a.due)) + '</span>' : '') + '</header><p>' + esc(a.text) + '</p>' +
          (a.answer ? '<div class="ans"><b>운영팀 답변</b>' + esc(a.answer) + '</div>' : '') + '</article>';
      }).join('') : '<p class="empty">아직 남긴 요청이 없어요.</p>') + '</div></section>';

    $('#file').onchange = function () { take(this.files[0]); this.value = ''; };
    var dz = $('#drop');
    dz.ondragover = function (e) { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = function () { dz.classList.remove('over'); };
    dz.ondrop = function (e) { e.preventDefault(); dz.classList.remove('over'); take(e.dataTransfer.files[0]); };
    $('#pgo').onclick = function () { var v = $('#pin').value; if (!v.trim()) return toast('붙여넣은 내용이 없어요.'); send(v.split('\n').map(function (l) { return l.split('\t'); }), '붙여넣은 내용'); };
    $('#af').onsubmit = function (e) {
      e.preventDefault();
      var text = $('#at').value.trim(), b = this.querySelector('button');
      if (text.length < 2) return toast('요청 내용을 적어 주세요.');
      b.disabled = true;
      api('kienAsk', { text: text, due: $('#ad').value }).then(function (r) {
        b.disabled = false;
        if (!r.ok) { if (r.auth) return renderLogin(r.error); return toast(r.error, 5000); }
        H = r.home; render(); toast('요청을 남겼어요. PM에게 알림이 갔어요.', 4000);
      }).catch(function () { b.disabled = false; toast('지금 연결이 원활하지 않아요. 잠시 뒤 다시 시도해 주세요.', 5000); });
    };
  }

  // ───────── 미리보기(?demo): 서버 없이 화면만 확인 ─────────
  var DH = { ok: true, terms: ['1기', '2기'], by: { '1기': { apply: 400, paid: 318 }, '2기': { apply: 362, paid: 41 } }, fee: 100000, due: { '1기': '2026-12-30', '2기': '2027-01-12' },
    uploads: [{ at: '2026-12-22 09:12', lines: 97, fresh: 88, review: 3 }, { at: '2026-12-21 09:05', lines: 141, fresh: 132, review: 4 }],
    asks: [{ no: 2, at: '2026-12-21 10:30', text: '2기 확정 문자에 계좌 예금주가 (주)키인컨설팅으로 나가는지 확인 부탁드립니다.', due: '2026-12-24', state: '확인함', answer: '' },
      { no: 1, at: '2026-12-18 16:02', text: '강사비 지급용 엑셀을 1월 둘째 주까지 받아 볼 수 있을까요?', due: '', state: '완료', answer: '운영자 페이지에서 내려받아 12월 19일(토)에 메일로 보내 드렸습니다.' }] };
  function demoApi(action, d) {
    return new Promise(function (ok) { setTimeout(function () {
      if (d.code !== 'demo') return ok({ ok: false, auth: true, error: '입장코드가 맞지 않아요. (미리보기에서는 demo)' });
      if (action === 'kienAsk') DH.asks.unshift({ no: DH.asks.length + 1, at: '2026-12-22 11:00', text: d.text, due: d.due, state: '새 요청', answer: '' });
      if (action === 'kienUpload') return ok({ ok: true, lines: d.recs.length, sumIn: 9700000, refund: { n: 2, sum: 200000 }, fresh: 88, already: 4, still: 82, open: 3, home: DH,
        review: [{ who: '김민지', amount: 100000, date: '2026-12-21', why: '동명이인이 있는데 뒷 4자리가 없거나 맞지 않아요' }, { who: '박서준5521', amount: 90000, date: '2026-12-21', why: '금액이 연수비(100,000원)와 달라요' }, { who: '종덕초행정실', amount: 100000, date: '2026-12-22', why: '명단에 없는 입금' }] });
      ok(DH);
    }, 300); });
  }

  $('#logout').onclick = function () { try { localStorage.removeItem(KEY); } catch (e) {} CODE = ''; LAST = null; renderLogin(); };
  var saved = ''; try { saved = localStorage.getItem(KEY) || ''; } catch (e) {}
  if (saved) enter(saved); else renderLogin();
})();
