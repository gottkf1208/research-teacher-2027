// ───────────────────────── 키인컨설팅 페이지 (사이트 /kien/) ─────────────────────────
// 박성춘 교수님(㈜키인컨설팅)이 쓰는 화면. 입금내역을 올리면 명단과 맞춰 입금 확인을 자동 반영하고, 운영팀(PM)에게 요청을 남긴다.
//  · 입장코드는 설정 시트 '키인코드'에만 둔다(공개 저장소·화면 코드에 적지 않는다)
//  · 이 화면으로는 수강생 명단을 내보내지 않는다. 교수님이 올린 입금 줄과 건수만 돌려준다
//  · 애매한 입금(이름만 맞음, 금액 다름, 동명이인, 중복)은 반영하지 않고 '입금확인' 시트에 쌓아 운영자 페이지에서 확인한다
var KIEN_SHEETS = {
  입금확인: ['올린시각', '키', '입금자표시', '금액', '날짜', '이유', '줄', '성명', '기수', '뒷자리', '처리', '처리시각'],
  입금업로드: ['올린시각', '파일', '거래줄', '입금합계', '환불건', '환불합계', '새반영', '이미반영', '확인필요', '미입금'],
  키인요청: ['번호', '등록시각', '내용', '기한', '상태', '답변', '처리시각']
};
function kienSheet_(n) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(n);
  if (!sh) {
    sh = ss.insertSheet(n);
    sh.getRange(1, 1, 1, KIEN_SHEETS[n].length).setValues([KIEN_SHEETS[n]]).setFontWeight('bold').setBackground('#001871').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}
function kienRows_(n) {
  var v = kienSheet_(n).getDataRange().getValues(), h = v.shift() || [];
  return v.map(function (r, i) { var o = { _row: i + 2 }; h.forEach(function (k, j) { o[k] = r[j]; }); return o; }).filter(function (o) { return clean_(o[h[0]]) !== ''; });
}
function kienStamp_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : clean_(v); }

// 입장코드 확인. 틀린 코드가 10분에 10번 넘게 들어오면 10분 동안 닫는다
function kienAuth_(d) {
  var code = clean_(settings_()['키인코드']), cache = CacheService.getScriptCache();
  if (!code) return '아직 입장코드가 정해지지 않았어요. 운영팀에 알려 주세요.';
  var fails = Number(cache.get('kienFail') || 0);
  if (fails >= 10) return '입장코드가 여러 번 틀려 잠시 닫혔어요. 10분 뒤에 다시 시도해 주세요.';
  if (clean_(d && d.code) !== code) { try { cache.put('kienFail', String(fails + 1), 600); } catch (e) {} return '입장코드가 맞지 않아요.'; }
  return '';
}

function kienApi_(action, d) {
  var err = kienAuth_(d);
  if (err) return { ok: false, error: err, auth: true };
  if (action === 'kienHome') return kienHome_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (action === 'kienUpload') return kienUpload_(d);
    if (action === 'kienAsk') return kienAsk_(d);
    return { ok: false, error: '알 수 없는 요청입니다.' };
  } finally { try { lock.releaseLock(); } catch (x) {} }
}

// 화면에 보여 줄 것: 기수별 신청·입금 확인 인원(숫자만), 최근 올린 기록, 남긴 요청
function kienHome_() {
  var terms = termList_(), by = {};
  terms.forEach(function (t) { by[t] = { apply: 0, paid: 0 }; });
  apps_().forEach(function (r) {
    if ((r['상태'] || '신청') !== '신청' || !clean_(r['성명'])) return;
    var t = by[clean_(r['기수'])]; if (!t) return;
    t.apply++; if (clean_(r['입금일'])) t.paid++;
  });
  var ups = kienRows_('입금업로드').slice(-5).reverse().map(function (r) {
    return { at: kienStamp_(r['올린시각']), file: clean_(r['파일']), lines: Number(r['거래줄'] || 0), fresh: Number(r['새반영'] || 0), review: Number(r['확인필요'] || 0) };
  });
  var asks = kienRows_('키인요청').reverse().slice(0, 30).map(function (r) {
    return { no: r['번호'], at: kienStamp_(r['등록시각']), text: clean_(r['내용']), due: fmtDate_(r['기한']), state: clean_(r['상태']) || '새 요청', answer: clean_(r['답변']), doneAt: kienStamp_(r['처리시각']) };
  });
  var s = settings_();
  return { ok: true, terms: terms, by: by, fee: Number(s['연수비'] || 0), uploads: ups, asks: asks,
    due: terms.reduce(function (o, t, i) { o[t] = fmtDate_(s['입금마감_' + t] || (i ? '' : s['입금마감'])) || fmtDate_(s['입금마감']); return o; }, {}) };
}

// 입금내역 대조. 규칙은 운영자 페이지 '입금 대조'(payMatch)와 같다: 입금자 표시에 든 이름 + 휴대폰 뒷 4자리, 금액은 연수비와 같아야 일치
function kienMatch_(recs, apps, fee) {
  var last4 = function (r) { return String(r['연락처'] || '').replace(/\D/g, '').slice(-4); };
  var byName = {}; apps.forEach(function (r) { var n = clean_(r['성명']).replace(/\s/g, ''); (byName[n] = byName[n] || []).push(r); });
  var names = Object.keys(byName).sort(function (a, b) { return b.length - a.length; });
  var linked = {}, ok = [], bad = [], refund = { n: 0, sum: 0 }, sumIn = 0;
  recs.forEach(function (c) {
    if (c.out && !c.inn) { refund.n++; refund.sum += c.out; return; }
    sumIn += c.inn;
    var dg = (c.who.match(/\d{4}(?!.*\d)/) || [''])[0], nm = names.filter(function (n) { return c.who.indexOf(n) >= 0; })[0];
    var base = { who: c.who, amount: c.inn, date: c.date };
    if (!nm) { base.why = '명단에 없는 입금'; return bad.push(base); }
    var cands = byName[nm], pick = null, how = '';
    if (dg) { var m = cands.filter(function (r) { return last4(r) === dg; }); if (m.length === 1) { pick = m[0]; how = 'full'; } }
    if (!pick) {
      if (cands.length > 1) { base.why = '동명이인이 있는데 뒷 4자리가 없거나 맞지 않아요'; return bad.push(base); }
      pick = cands[0]; how = dg ? 'diff' : 'name';
    }
    base.row = pick._row; base.name = nm; base.term = clean_(pick['기수']); base.tail = last4(pick);
    var paidAt = fmtDate_(pick['입금일']) || clean_(pick['입금일']); base.already = !!paidAt;
    if (linked[pick._row]) { base.why = '중복 입금 (같은 분 입금이 한 번 더 있어요)'; base.row = 0; return bad.push(base); }
    linked[pick._row] = 1;
    if (base.already && how === 'full' && c.date && paidAt !== c.date) { base.why = '이미 입금 확인된 분인데 다른 날짜 입금이 또 있어요 (중복 입금일 수 있어요)'; base.row = 0; return bad.push(base); }
    var why = [];
    if (how === 'name') why.push('이름만 맞음 (뒷 4자리 없음)');
    if (how === 'diff') why.push('뒷 4자리가 명단과 달라요');
    if (fee && c.inn !== fee) why.push('금액이 연수비(' + String(fee).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원)와 달라요');
    if (why.length && !base.already) { base.why = why.join(' · '); bad.push(base); } else ok.push(base);
  });
  var still = apps.filter(function (r) { return !linked[r._row] && !clean_(r['입금일']) && (r['상태'] || '신청') === '신청'; }).length;
  return { ok: ok, bad: bad, still: still, refund: refund, sumIn: sumIn };
}

function kienUpload_(d) {
  var recs = (d.recs || []).slice(0, 5000).map(function (c) {
    return { date: clean_(c.date).slice(0, 10), inn: Number(c.inn) || 0, out: Number(c.out) || 0, who: clean_(c.who).replace(/\s/g, '').slice(0, 60) };
  }).filter(function (c) { return c.inn || c.out; });
  if (!recs.length) return { ok: false, error: '입금·출금 줄을 찾지 못했어요. 제목줄(거래일시·입금액·내용)이 있는 통장 내역인지 확인해 주세요.' };
  var sh = sheet_('신청자'), v = sh.getDataRange().getValues(), h = v.shift().map(String);
  var apps = v.map(function (r, i) { var o = { _row: i + 2 }; h.forEach(function (k, j) { o[k] = r[j]; }); return o; })
    .filter(function (r) { return clean_(r['성명']) && r['상태'] !== '취소' && !isTest_(r); });
  var fee = Number(settings_()['연수비'] || 0), M = kienMatch_(recs, apps, fee);
  // 1) 딱 맞는 입금은 바로 반영
  var fresh = M.ok.filter(function (x) { return !x.already; });
  if (fresh.length) payApply_(fresh.map(function (x) { return { row: x.row, name: x.name, amount: x.amount, date: x.date }; }));
  // 2) 애매한 입금은 확인 목록에 (같은 줄을 다시 올려도 한 번만 쌓인다)
  var rv = kienSheet_('입금확인'), seen = {}, add = [], now = new Date();
  kienRows_('입금확인').forEach(function (r) { seen[clean_(r['키'])] = 1; });
  M.bad.forEach(function (x) {
    var key = x.who + '|' + x.amount + '|' + x.date + (/중복/.test(x.why) ? '|dup' : '');
    if (seen[key]) return; seen[key] = 1;
    add.push([now, key, x.who, x.amount, "'" + x.date, x.why, x.row || '', x.name || '', x.term || '', x.tail ? "'" + x.tail : '', '', '']);
  });
  if (add.length) rv.getRange(rv.getLastRow() + 1, 1, add.length, add[0].length).setValues(add);
  var open = kienRows_('입금확인').filter(function (r) { return !clean_(r['처리']); }).length;
  kienSheet_('입금업로드').appendRow([now, clean_(d.file).slice(0, 80), recs.length, M.sumIn, M.refund.n, M.refund.sum, fresh.length, M.ok.length - fresh.length, M.bad.length, M.still]);
  return { ok: true, lines: recs.length, sumIn: M.sumIn, refund: M.refund, fresh: fresh.length, already: M.ok.length - fresh.length, still: M.still, open: open,
    review: M.bad.map(function (x) { return { who: x.who, amount: x.amount, date: x.date, why: x.why }; }), home: kienHome_() };
}

function kienAsk_(d) {
  var text = clean_(d.text).slice(0, 2000), due = fmtDate_(d.due);
  if (text.length < 2) return { ok: false, error: '요청 내용을 적어 주세요.' };
  var sh = kienSheet_('키인요청'), no = Math.max(sh.getLastRow() - 1, 0) + 1;
  sh.appendRow([no, new Date(), text, due ? "'" + due : '', '새 요청', '', '']);
  try {
    var s = settings_();
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[연수알림] 박성춘 교수님 요청이 들어왔어요',
      text + (due ? '\n\n기한: ' + due : '') + '\n\n운영자 페이지 > 수강생 > 키인컨설팅에서 확인하고 답을 남겨 주세요.\n' + (s['사이트주소'] || ''));
  } catch (e) {}
  return { ok: true, home: kienHome_() };
}

// ───── 운영자 페이지 '키인컨설팅' 탭 (google.script.run.kienAdmin) ─────
function kienAdmin(action, p) {
  if (!isAdmin_()) throw new Error('운영자 계정이 아니에요.');
  p = p || {};
  if (action === 'count') {
    return { n: kienRows_('키인요청').filter(function (r) { return clean_(r['상태']) !== '완료'; }).length + kienRows_('입금확인').filter(function (r) { return !clean_(r['처리']); }).length };
  }
  if (action === 'list') return kienAdminList_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (action === 'askSave') {
      var sh = kienSheet_('키인요청'), r = kienRows_('키인요청').filter(function (x) { return String(x['번호']) === String(p.no); })[0];
      if (!r) throw new Error('요청을 찾지 못했어요.');
      var state = ['새 요청', '확인함', '완료'].indexOf(p.state) >= 0 ? p.state : '확인함';
      sh.getRange(r._row, 5, 1, 3).setValues([[state, clean_(p.answer).slice(0, 2000), state === '완료' ? new Date() : '']]);
    } else if (action === 'review') {
      // 확인 목록 처리: 반영(명단에 입금 기록) 또는 넘김(반영하지 않음)
      var rv = kienSheet_('입금확인'), rows = kienRows_('입금확인'), apply = [];
      (p.items || []).forEach(function (it) {
        var x = rows.filter(function (q) { return q._row === Number(it.row); })[0]; if (!x || clean_(x['처리'])) return;
        if (it.act === 'apply' && Number(x['줄'])) apply.push({ row: Number(x['줄']), name: clean_(x['성명']), amount: Number(x['금액'] || 0), date: clean_(x['날짜']) });
        rv.getRange(x._row, 11, 1, 2).setValues([[it.act === 'apply' && Number(x['줄']) ? '반영' : '넘김', new Date()]]);
      });
      if (apply.length) payApply_(apply);
    } else throw new Error('알 수 없는 요청입니다.');
    return kienAdminList_();
  } finally { try { lock.releaseLock(); } catch (x) {} }
}
function kienAdminList_() {
  var paid = {}; rows_('신청자').forEach(function (r, i) { if (clean_(r['입금일'])) paid[i + 2] = 1; });
  return {
    ok: true,
    asks: kienRows_('키인요청').reverse().map(function (r) { return { no: r['번호'], at: kienStamp_(r['등록시각']), text: clean_(r['내용']), due: fmtDate_(r['기한']), state: clean_(r['상태']) || '새 요청', answer: clean_(r['답변']) }; }),
    review: kienRows_('입금확인').filter(function (r) { return !clean_(r['처리']); }).map(function (r) {
      return { row: r._row, at: kienStamp_(r['올린시각']), who: clean_(r['입금자표시']), amount: Number(r['금액'] || 0), date: clean_(r['날짜']), why: clean_(r['이유']), line: Number(r['줄'] || 0), name: clean_(r['성명']), term: clean_(r['기수']), tail: clean_(r['뒷자리']), paid: !!paid[Number(r['줄'] || 0)] };
    }),
    uploads: kienRows_('입금업로드').slice(-10).reverse().map(function (r) {
      return { at: kienStamp_(r['올린시각']), file: clean_(r['파일']), lines: Number(r['거래줄'] || 0), sumIn: Number(r['입금합계'] || 0), refundN: Number(r['환불건'] || 0), refundSum: Number(r['환불합계'] || 0), fresh: Number(r['새반영'] || 0), already: Number(r['이미반영'] || 0), review: Number(r['확인필요'] || 0), still: Number(r['미입금'] || 0) };
    })
  };
}
