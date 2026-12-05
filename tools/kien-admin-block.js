// ══════════ 키인컨설팅 (교수님 요청 · 교수님이 올린 입금내역) ══════════
// 서버는 Kien.gs의 kienAdmin. 사이트 /kien/ 에서 교수님이 남긴 요청과, 자동으로 반영하지 못한 입금을 여기서 처리한다
function krun(action, p) {
  return new Promise(function (ok, no) {
    if (typeof google === 'undefined' || !google.script) return ok(action === 'count' ? { n: 3 } : { ok: true,
      asks: [{ no: 2, at: '2026-12-21 10:30', text: '2기 확정 문자에 계좌 예금주가 (주)키인컨설팅으로 나가는지 확인 부탁드립니다.', due: '2026-12-24', state: '새 요청', answer: '' }, { no: 1, at: '2026-12-18 16:02', text: '강사비 지급용 엑셀을 1월 둘째 주까지 받아 볼 수 있을까요?', due: '', state: '완료', answer: '12월 19일(토)에 메일로 보내 드렸습니다.' }],
      review: [{ row: 2, at: '2026-12-22 09:12', who: '김민지', amount: 100000, date: '2026-12-21', why: '동명이인이 있는데 뒷 4자리가 없거나 맞지 않아요', line: 0, name: '', term: '', tail: '' }, { row: 3, at: '2026-12-22 09:12', who: '박서준5521', amount: 90000, date: '2026-12-21', why: '금액이 연수비(100,000원)와 달라요', line: 14, name: '박서준', term: '1기', tail: '5521' }],
      uploads: [{ at: '2026-12-22 09:12', file: '거래내역조회_1222.xlsx', lines: 97, sumIn: 9700000, refundN: 2, refundSum: 200000, fresh: 88, already: 4, review: 3, still: 82 }] });
    google.script.run.withSuccessHandler(ok).withFailureHandler(function (e) { toast('오류: ' + (e && e.message || e), 5000); no(e); }).kienAdmin(action, p || {});
  });
}
function kienCount() { krun('count').then(function (r) { CNT.kien = r.n || 0; drawNav(); }, function () {}); }
function renderKien() { krun('list').then(drawKien); }
function drawKien(R) {
  if (TAB !== 'kien') return;
  var won = function (n) { return Number(n || 0).toLocaleString('ko-KR'); };
  var stamp = function (v) { var m = String(v || '').match(/^(\d{4}-\d{2}-\d{2})(.*)$/); return m ? koDate(m[1]) + m[2] : String(v || ''); };
  var open = R.asks.filter(function (a) { return a.state !== '완료'; });
  CNT.kien = open.length + R.review.length; drawNav();
  var site = String((BOOT && BOOT.site) || '').replace(/\/$/, '');
  $('#main').innerHTML = '<h2>키인컨설팅</h2><p class="sub">박성춘 교수님이 사이트의 키인컨설팅 페이지' + (site ? '(<a href="' + esc(site) + '/kien/" target="_blank" rel="noopener">' + esc(site.replace(/^https?:\/\//, '')) + '/kien/</a>)' : '') + '에서 남긴 요청과 올린 입금내역이에요. 이름·뒷 4자리·금액이 모두 맞는 입금은 올리는 순간 자동으로 반영돼요.</p>' +
    '<h3 class="h3" style="margin-top:0">교수님 요청 <span class="muted" style="font-weight:400">처리 전 ' + open.length + '건</span></h3>' +
    (R.asks.length ? R.asks.map(function (a) {
      return '<div class="card kien-ask" data-no="' + esc(a.no) + '"><div class="kien-meta"><span class="badge ' + (a.state === '완료' ? 'b-gray' : a.state === '확인함' ? 'b-navy' : 'b-red') + '">' + esc(a.state) + '</span><span>' + esc(stamp(a.at)) + '</span>' + (a.due ? '<b>기한 ' + esc(koDate(a.due)) + '</b>' : '') + '</div>' +
        '<p class="kien-text">' + esc(a.text) + '</p>' +
        '<div class="kien-ctl"><textarea class="kAns" rows="2" placeholder="교수님께 보일 답변 (비워 둬도 돼요)">' + esc(a.answer) + '</textarea><select class="kSt">' + ['새 요청', '확인함', '완료'].map(function (s) { return '<option' + (s === a.state ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select><button class="btn navy kSave">저장</button></div></div>';
    }).join('') : '<div class="card empty">아직 들어온 요청이 없어요.</div>') +
    '<h3 class="h3">확인이 필요한 입금 <span class="muted" style="font-weight:400">' + R.review.length + '건</span></h3>' +
    (R.review.length ? '<p class="muted" style="margin:-4px 0 8px">자동으로 반영하지 못한 입금이에요. 맞는 사람이 확인된 줄은 체크해서 반영하고, 환불하거나 따로 처리한 줄은 넘기면 목록에서 빠져요. 명단의 사람이 비어 있는 줄은 신청자 명단에서 직접 입금일을 적어 주세요.</p>' +
      '<div class="tbl-wrap" style="max-height:420px"><table class="tbl"><thead><tr><th style="width:36px"></th><th>입금자 표시</th><th>금액</th><th>입금일</th><th>이유</th><th>명단의 사람</th><th>올린 때</th></tr></thead><tbody>' + R.review.map(function (x) {
        return '<tr><td><input type="checkbox" class="kPick" data-row="' + x.row + '" data-line="' + (x.line || 0) + '"></td><td><b>' + esc(x.who) + '</b></td><td>' + won(x.amount) + '</td><td>' + esc(koDate(x.date)) + '</td><td style="white-space:normal">' + esc(x.why) + '</td><td>' +
          (x.name ? esc(x.name) + ' <span class="muted">' + esc(x.term) + ' · ' + esc(x.tail) + '</span>' + (x.paid ? ' <span class="badge b-ok">입금 확인됨</span>' : '') : '—') + '</td><td class="muted">' + esc(stamp(x.at)) + '</td></tr>';
      }).join('') + '</tbody></table></div><div class="toolbar" style="margin-top:10px"><button class="btn navy" id="kApply" disabled>체크한 입금 반영</button><button class="btn line" id="kSkip" disabled>체크한 줄 넘기기 (반영 안 함)</button></div>'
      : '<div class="card empty">확인할 입금이 없어요.</div>') +
    '<h3 class="h3">교수님이 올린 기록</h3>' +
    (R.uploads.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>올린 때</th><th>파일</th><th>거래</th><th>새로 반영</th><th>이미 반영</th><th>확인 필요</th><th>미입금</th><th>입금 합계</th><th>환불 출금</th></tr></thead><tbody>' + R.uploads.map(function (u) {
      return '<tr><td>' + esc(stamp(u.at)) + '</td><td>' + esc(u.file) + '</td><td>' + u.lines + '줄</td><td><b>' + u.fresh + '명</b></td><td>' + u.already + '건</td><td>' + u.review + '건</td><td>' + u.still + '명</td><td>' + won(u.sumIn) + '원</td><td>' + u.refundN + '건 · ' + won(u.refundSum) + '원</td></tr>';
    }).join('') + '</tbody></table></div>' : '<div class="card empty">아직 올린 입금내역이 없어요.</div>');
  $$('.kien-ask').forEach(function (el) {
    $('.kSave', el).onclick = function () {
      var b = this; b.disabled = true;
      krun('askSave', { no: el.dataset.no, state: $('.kSt', el).value, answer: $('.kAns', el).value }).then(function (r) { toast('저장했어요. 교수님 화면에도 바로 보여요.'); drawKien(r); }, function () { b.disabled = false; });
    };
  });
  var picks = function () { return $$('.kPick').filter(function (c) { return c.checked; }); };
  function label() {
    var p = picks(), can = p.filter(function (c) { return +c.dataset.line; }).length;
    if ($('#kApply')) { $('#kApply').disabled = !can; $('#kApply').textContent = can ? can + '건 입금 반영' : '체크한 입금 반영'; $('#kSkip').disabled = !p.length; }
  }
  $$('.kPick').forEach(function (c) { c.onchange = label; });
  function act(kind) {
    var items = picks().filter(function (c) { return kind === 'skip' || +c.dataset.line; }).map(function (c) { return { row: +c.dataset.row, act: kind }; });
    if (!items.length || !confirm(kind === 'apply' ? items.length + '건의 입금일과 금액을 신청자 명단에 반영할까요?' : items.length + '건을 반영하지 않고 목록에서 뺄까요?')) return;
    krun('review', { items: items }).then(function (r) { toast(kind === 'apply' ? items.length + '건 입금을 반영했어요.' : items.length + '건을 넘겼어요.'); PEOPLE = null; drawKien(r); });
  }
  if ($('#kApply')) { $('#kApply').onclick = function () { act('apply'); }; $('#kSkip').onclick = function () { act('skip'); }; }
}
setTimeout(kienCount, 1500);

