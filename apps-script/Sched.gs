/**
 * 강사 일정 조율
 *  · 기준안: 연수일정 시트의 시간표. 강사님이 강사 페이지(사이트 /teacher/)에서 그대로 가능한지, 어려우면 어디로 옮기고 싶은지와 사유를 낸다
 *  · 운영자 페이지 '강사 일정 조율'에서 응답을 모아 보고, 조정안을 짜고, 최종 확정하면 연수일정·강사일정 시트에 그대로 들어간다
 *  · 시트: 시간표조율(기준안·조정안·확정안), 강사조율(강사별 접속코드·응답), 조율기록
 *  · 강사 페이지에는 이름·가능 시간·희망 자리만 나가고, 사유와 운영 메모는 운영자 페이지에만 보인다
 * Code.gs: doPost가 teacher* 요청을 teacherApi_로, adminApi가 sched* 요청을 schedApi_로 넘긴다.
 */
var SC_KV = ['항목', '값', '수정시각'];
var SC_RESP = ['성명', '접속코드', '응답시각', '응답', '운영메모', '마지막접속'];
var SC_LOG = ['시각', '누가', '내용'];

function scSheet_(name, head) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name, ss.getNumSheets());
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#001871').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}
function scAll_() {
  var v = scSheet_('시간표조율', SC_KV).getDataRange().getValues(), o = {};
  for (var i = 1; i < v.length; i++) { try { o[String(v[i][0])] = JSON.parse(v[i][1]); } catch (e) {} }
  return o;
}
function scPut_(key, val) {
  var sh = scSheet_('시간표조율', SC_KV), v = sh.getDataRange().getValues(), text = JSON.stringify(val);
  for (var i = 1; i < v.length; i++) if (String(v[i][0]) === key) { sh.getRange(i + 1, 2, 1, 2).setValues([[text, new Date()]]); return; }
  sh.appendRow([key, text, new Date()]);
}
function scLog_(who, what) { try { scSheet_('조율기록', SC_LOG).appendRow([new Date(), who, String(what).slice(0, 500)]); } catch (e) {} }
function scCode_() { var c = 'abcdefghjkmnpqrstuvwxyz23456789', s = ''; for (var i = 0; i < 8; i++) s += c.charAt(Math.floor(Math.random() * c.length)); return s; }
function scTime_(d) { return d instanceof Date ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : clean_(d); }

// 연수일정 시트 → 기준안
function scBuild_() {
  var SC = schedCore_(), by = {}, lecs = [], days = {}, arr = {};
  rows_('연수일정').filter(function (r) { return r['날짜'] && clean_(r['기수']); }).forEach(function (r) {
    var t = clean_(r['기수']), d = fmtDate_(r['날짜']);
    ((by[t] = by[t] || {})[d] = by[t][d] || []).push({ start: fmtTime_(r['시작']), hours: Number(r['시간(h)']) || 0, title: clean_(r['내용']), who: clean_(r['강사']) });
  });
  termList_().forEach(function (t) {
    if (!by[t]) return;
    var n = 0; days[t] = []; arr[t] = [];
    Object.keys(by[t]).sort().forEach(function (d) {
      var x = toDate_(d), row = [];
      days[t].push({ date: d, dow: x ? DOW[x.getDay()] : '' });
      by[t][d].sort(function (a, b) { return String(a.start).localeCompare(String(b.start)); }).forEach(function (s) {
        var id = t + '-' + (++n), name = SC.bare(s.who);
        lecs.push({ id: id, term: t, title: s.title, who: s.who, name: /미정|섭외/.test(name) ? '' : name, hours: s.hours, all: /외\s*강사/.test(s.who) || /종합\s*질의응답/.test(s.title) });
        row.push(id);
      });
      arr[t].push(row);
    });
  });
  return { lecs: lecs, days: days, arr: arr, at: scTime_(new Date()) };
}
// PM(운영 책임자)은 3일 내내 참석하므로 가능 여부를 묻지 않는다. 설정 'PM상시참석'에 이름을 쉼표로 적는다
function scPm_() { return String(settings_()['PM상시참석'] || '박성춘,김햇살').split(',').map(function (x) { return x.trim(); }).filter(String); }
function scPeople_() {
  var sh = scSheet_('강사조율', SC_RESP), v = sh.getDataRange().getValues(), out = [];
  var pm = scPm_(), lecs = (scAll_().base || {}).lecs || [];
  for (var i = 1; i < v.length; i++) {
    if (!clean_(v[i][0])) continue;
    var r = null; try { r = v[i][3] ? JSON.parse(v[i][3]) : null; } catch (e) {}
    var p = { row: i + 1, name: clean_(v[i][0]), code: clean_(v[i][1]), at: scTime_(v[i][2]), resp: r, memo: clean_(v[i][4]), seen: scTime_(v[i][5]) };
    if (pm.indexOf(p.name) >= 0) {
      p.pm = true; p.resp = { at: 'PM', pm: true, items: {}, avail: {}, reason: '', note: 'PM이라 1·2기 모두 3일 내내 참석해요.' };
      lecs.forEach(function (l) { if (l.name === p.name || l.all) p.resp.items[l.id] = { ok: true }; });
    }
    out.push(p);
  }
  return out;
}
// 기준안에 나오는 강사마다 접속코드 한 줄. 이미 있는 줄은 그대로 둔다
function scEnsure_(base) {
  var have = {}, sh = scSheet_('강사조율', SC_RESP), add = [];
  scPeople_().forEach(function (p) { have[p.name] = 1; });
  base.lecs.forEach(function (l) { if (l.name && !have[l.name]) { have[l.name] = 1; add.push([l.name, scCode_(), '', '', '', '']); } });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, SC_RESP.length).setValues(add);
}
function scState_() {
  var st = scAll_();
  if (!st.base) {
    st.base = scBuild_(); scPut_('base', st.base);
    st.draft = { arr: st.base.arr, at: st.base.at }; scPut_('draft', st.draft);
    scLog_('시스템', '연수 일정표로 기준안을 만들었어요.');
  }
  scEnsure_(st.base);
  return st;
}
function scSameIds_(a, b) {
  var flat = function (x) { var o = []; Object.keys(x).sort().forEach(function (t) { x[t].forEach(function (r) { o = o.concat(r); }); }); return o.sort().join(','); };
  return flat(a) === flat(b);
}
function scMine_(base, name) { return base.lecs.filter(function (l) { return l.name === name; }).map(function (l) { return l.id; }); }

// ───────────────────────── 강사 페이지 (공개 API) ─────────────────────────
function teacherApi_(action, d) {
  if (/^teacher(Hub|Info|Mat|File)/.test(action)) return teacherHub_(action, d);   // 강의자료 · 공지 · 내 정보 (Teacher.gs)
  var cache = CacheService.getScriptCache(), fails = Number(cache.get('scFail') || 0);
  if (fails > 40) return { ok: false, error: '잠시 뒤에 다시 시도해 주세요.' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var st = scState_(), SC = schedCore_(), people = scPeople_();
    var key = clean_(d.key).toLowerCase(), nm = SC.bare(clean_(d.name)).replace(/\s/g, '');
    var me = key ? people.filter(function (p) { return p.code && p.code.toLowerCase() === key && (!nm || p.name.replace(/\s/g, '') === nm); })[0] : null;
    if (!me) { cache.put('scFail', String(fails + 1), 600); return { ok: false, error: '이름이나 접속 코드가 맞지 않아요. 운영팀이 보내 드린 링크로 다시 들어와 주세요.' }; }
    var sh = scSheet_('강사조율', SC_RESP), mine = scMine_(st.base, me.name);
    if (action === 'teacherSave') {
      if (st.final) return { ok: false, error: '일정이 이미 확정됐어요. 바꿔야 하면 운영팀에 알려 주세요.' };
      var items = {}, need = false, src = d.items || {};
      st.base.lecs.forEach(function (l) {
        var it = src[l.id]; if (!it || (l.name !== me.name && !l.all)) return;
        var o = { ok: it.ok !== false };
        if (!o.ok && l.name === me.name) {
          need = true;
          o.wishes = (it.wishes || []).slice(0, 3).filter(function (op) { return op && (op.t === 'day' || op.a === l.id) && SC.apply(st.base.arr, st.base.lecs, op); })
            .map(function (op) { return op.t === 'day' ? { t: 'day', term: l.term, d1: Number(op.d1), d2: Number(op.d2) } : op.t === 'pos' ? { t: 'pos', a: l.id, i: Number(op.i) } : { t: 'swap', a: l.id, b: (op.b || []).map(String) }; });
        }
        items[l.id] = o;
      });
      var reason = clean_(d.reason).slice(0, 1000);
      if (need && !reason) return { ok: false, error: '조정이 필요한 이유를 적어 주세요.' };
      var avail = {};
      Object.keys(st.base.days).forEach(function (t) { st.base.days[t].forEach(function (x, i) { var s = String((d.avail || {})[t + ':' + i] || ''); if (/^[012]{5}$/.test(s) && s !== '00000') avail[t + ':' + i] = s; }); });
      var assist = [];
      Object.keys(st.base.days).forEach(function (t) { st.base.days[t].forEach(function (x, i) { if ((d.assist || []).indexOf(t + ':' + i) >= 0) assist.push(t + ':' + i); }); });
      var resp = { at: scTime_(new Date()), items: items, avail: avail, reason: reason, note: clean_(d.note).slice(0, 500), assist: assist, replies: (me.resp && me.resp.replies) || {} };
      sh.getRange(me.row, 3, 1, 2).setValues([[new Date(), JSON.stringify(resp)]]);
      me.resp = resp; me.at = resp.at;
      scLog_(me.name, (need ? '조정을 요청했어요: ' + reason : '기존 일정대로 가능하다고 답했어요.') + (assist.length ? ' (보조강사 희망 ' + assist.length + '일)' : ''));
      scNotify_(me.name, need, reason);
    } else if (action === 'teacherReply') {
      var r0 = me.resp || { at: '', items: {}, avail: {}, reason: '', replies: {} };
      r0.replies = r0.replies || {};
      var k = clean_(d.from) + '|' + clean_(d.lec) + '|' + Number(d.n || 0);
      r0.replies[k] = { ok: d.ok !== false, memo: clean_(d.memo).slice(0, 300), at: scTime_(new Date()) };
      sh.getRange(me.row, 4).setValue(JSON.stringify(r0));
      me.resp = r0;
      scLog_(me.name, clean_(d.from) + ' 강사님의 교환 희망에 ' + (d.ok !== false ? '괜찮다고' : '어렵다고') + ' 답했어요.' + (d.memo ? ' (' + clean_(d.memo).slice(0, 100) + ')' : ''));
    } else if (action !== 'teacherLogin') {
      return { ok: false, error: '알 수 없는 요청입니다.' };
    }
    sh.getRange(me.row, 6).setValue(new Date());
    var s = settings_();
    return {
      ok: true, me: me.name, mine: mine, state: st.final ? 'final' : 'open', due: clean_(st.due), notice: clean_(st.notice),
      lecs: st.base.lecs, days: st.base.days, base: st.base.arr, final: st.final ? st.final.arr : null, finalAt: st.final ? st.final.at : '',
      my: me.resp, mail: s['문의메일'] || '',
      people: people.map(function (p) {
        var r = p.resp || {}, its = {};
        Object.keys(r.items || {}).forEach(function (id) { its[id] = { ok: r.items[id].ok, wishes: r.items[id].wishes || [] }; });
        return { name: p.name, status: SC.statusOf(p.resp, scMine_(st.base, p.name)), at: p.at, avail: r.avail || {}, items: its, replies: r.replies || {}, pm: !!p.pm };
      })
    };
  } finally { try { lock.releaseLock(); } catch (e) {} }
}
// 강사 응답이 오면 운영자에게 메일 한 통 (사유는 메일에 싣지 않는다)
function scNotify_(name, need, reason) {
  try {
    MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: '[연수알림] 강사 일정 응답: ' + name + ' 강사님 (' + (need ? '조정 요청' : '그대로 가능') + ')',
      body: name + ' 강사님이 강사 일정 조율에 응답했어요.\n' + (need ? '조정 요청이 있어요. 운영자 페이지 > 오늘 > 강사 일정 조율에서 사유와 희망 자리를 확인해 주세요.' : '기존 일정 그대로 가능하다고 답했어요.') + '\n\n— 연구하는 교사되기 2027 (자동 발송)' });
  } catch (e) {}
}

// ───────────────────────── 운영자 페이지 ─────────────────────────
function schedApi_(action, p) {
  if (!/^sched/.test(action)) return undefined;
  p = p || {};
  if (action === 'schedHtml') return { html: HtmlService.createHtmlOutputFromFile('Sched').getContent(), core: schedCore_.toString() };
  var st = scState_(), SC = schedCore_();
  switch (action) {
    case 'schedGet': break;
    case 'schedDraft':
      scCheckArr_(st, p.arr, SC);
      scPut_('draft', { arr: p.arr, at: scTime_(new Date()) });
      if (p.pins) scPut_('pins', p.pins);
      break;
    case 'schedConfirm':
      scCheckArr_(st, p.arr, SC);
      var n = scWrite_(st.base, p.arr, SC), ver = ((st.final && st.final.ver) || (st.lastVer || 0)) + 1;
      scPut_('draft', { arr: p.arr, at: scTime_(new Date()) });
      scPut_('final', { arr: p.arr, at: scTime_(new Date()), ver: ver }); scPut_('lastVer', ver);
      if (p.pins) scPut_('pins', p.pins);
      scLog_('운영자', '최종 일정표를 확정했어요(' + ver + '번째). 기준안에서 옮겨진 강의 ' + SC.moved(st.base.arr, p.arr, st.base.lecs).length + '개, 시간표 ' + n + '줄 반영.');
      break;
    case 'schedReopen':
      scPut_('final', null); scLog_('운영자', '확정을 풀고 다시 조율을 열었어요.');
      break;
    case 'schedMeta':
      if (p.due !== undefined) scPut_('due', clean_(p.due).slice(0, 40));
      if (p.notice !== undefined) scPut_('notice', clean_(p.notice).slice(0, 600));
      break;
    case 'schedMemo':
      scPeople_().forEach(function (x) { if (x.name === clean_(p.name)) scSheet_('강사조율', SC_RESP).getRange(x.row, 5).setValue(clean_(p.memo).slice(0, 500)); });
      break;
    case 'schedCode':
      scPeople_().forEach(function (x) { if (x.name === clean_(p.name)) scSheet_('강사조율', SC_RESP).getRange(x.row, 2).setValue(scCode_()); });
      scLog_('운영자', clean_(p.name) + ' 강사님의 접속 코드를 새로 만들었어요.');
      break;
    case 'schedClear':
      scPeople_().forEach(function (x) { if (x.name === clean_(p.name)) scSheet_('강사조율', SC_RESP).getRange(x.row, 3, 1, 2).setValues([['', '']]); });
      scLog_('운영자', clean_(p.name) + ' 강사님의 응답을 지웠어요.');
      break;
    case 'schedRebase':
      var base = scBuild_();
      scPut_('base', base); scPut_('draft', { arr: base.arr, at: base.at }); scPut_('final', null); scPut_('pins', {});
      scEnsure_(base);
      scLog_('운영자', '지금 연수 일정표로 기준안을 다시 만들었어요.');
      break;
    default: return undefined;
  }
  st = scAll_();
  var log = scSheet_('조율기록', SC_LOG).getDataRange().getValues().slice(1).slice(-60).reverse().map(function (r) { return { at: scTime_(r[0]), who: clean_(r[1]), what: clean_(r[2]) }; });
  var s = settings_();
  return { ok: true, base: st.base, draft: st.draft || { arr: st.base.arr }, final: st.final || null, pins: st.pins || {}, due: clean_(st.due), notice: clean_(st.notice),
    people: scPeople_().map(function (x) { return { name: x.name, code: x.code, at: x.at, resp: x.resp, memo: x.memo, seen: x.seen, pm: !!x.pm }; }), log: log, site: s['사이트주소'] || '' };
}
function scCheckArr_(st, arr, SC) {
  if (!arr || !scSameIds_(arr, st.base.arr)) throw new Error('시간표의 강의 구성이 기준안과 달라요. 화면을 새로 고친 뒤 다시 해 주세요.');
  Object.keys(arr).forEach(function (t) { if (arr[t].length !== st.base.arr[t].length) throw new Error(t + ' 날짜 수가 달라요.'); });
  var bad = SC.valid(arr, st.base.lecs);
  if (bad.length) throw new Error(bad[0].term + ' ' + (bad[0].day + 1) + '일차 강의가 ' + bad[0].hours + '시간이에요. 하루 5시간이 되도록 맞춰 주세요.');
}
// 확정안을 연수일정(연수생 시간표)과 강사일정에 쓴다. 보조강사 줄은 강의를 따라 옮기고, 소속·역할·비고는 그대로 둔다
function scWrite_(base, arr, SC) {
  var L = SC.byId(base.lecs), P = SC.place(arr, base.lecs), terms = Object.keys(arr);
  var sh = sheet_('연수일정'), v = sh.getDataRange().getValues(), head = SHEETS['연수일정'], keep = [], slotTitle = {};
  for (var i = 1; i < v.length; i++) {
    var r = {}; v[0].forEach(function (k, c) { r[String(k)] = v[i][c]; });
    if (!r['날짜'] && !clean_(r['내용'])) continue;
    if (terms.indexOf(clean_(r['기수'])) >= 0) { slotTitle[clean_(r['기수']) + '|' + fmtDate_(r['날짜']) + '|' + fmtTime_(r['시작'])] = clean_(r['내용']); continue; }
    keep.push(head.map(function (k) { var x = r[k]; return k === '시작' || k === '종료' ? "'" + fmtTime_(x) : (k === '날짜' ? fmtDate_(x) : (x == null ? '' : x)); }));
  }
  var rows = [], at = {};   // at: 기수|강의명 → 새 자리
  terms.forEach(function (t) {
    arr[t].forEach(function (ids, d) {
      var day = base.days[t][d];
      ids.forEach(function (id) {
        var l = L[id], p = P[id];
        rows.push([t, day.date, day.dow, "'" + p.start, "'" + p.end, l.hours, l.title, l.who]);
        at[t + '|' + l.title] = { date: day.date, dow: day.dow, start: p.start, end: p.end, hours: l.hours, lec: l };
      });
    });
  });
  var all = keep.concat(rows);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(sh.getLastColumn(), head.length)).clearContent();
  if (all.length) sh.getRange(2, 1, all.length, head.length).setValues(all);

  var t2 = sheet_('강사일정'), tv = t2.getDataRange().getValues(), th = SHEETS['강사일정'], keep2 = [], mainOld = {}, assts = [];
  for (var j = 1; j < tv.length; j++) {
    var q = {}; tv[0].forEach(function (k, c) { q[String(k)] = tv[j][c]; });
    if (!q['날짜'] && !clean_(q['강사명'])) continue;
    var term = clean_(q['기수']);
    if (terms.indexOf(term) < 0) { keep2.push(th.map(function (k) { var x = q[k]; return k === '시작' || k === '종료' ? "'" + fmtTime_(x) : (k === '날짜' ? fmtDate_(x) : (x == null ? '' : x)); })); continue; }
    var title = clean_(q['강의주제']) || slotTitle[term + '|' + fmtDate_(q['날짜']) + '|' + fmtTime_(q['시작'])] || '';
    if (/보조/.test(clean_(q['역할']))) assts.push({ term: term, title: title, q: q });
    else mainOld[term + '|' + title] = q;
  }
  var add = [];
  Object.keys(at).forEach(function (k) {
    var x = at[k], o = mainOld[k] || {}, term = k.split('|')[0], nm = x.lec.name || '미정';
    add.push([x.date, x.dow, "'" + x.start, "'" + x.end, x.hours, term, clean_(o['강사명']) && SC.bare(o['강사명']) === nm ? clean_(o['강사명']) : nm, clean_(o['소속']), clean_(o['역할']) || '주강사', x.lec.title, clean_(o['비고'])]);
  });
  assts.forEach(function (a) {
    var x = at[a.term + '|' + a.title]; if (!x) return;
    add.push([x.date, x.dow, "'" + x.start, "'" + x.end, x.hours, a.term, clean_(a.q['강사명']), clean_(a.q['소속']), '보조강사', x.lec.title, clean_(a.q['비고'])]);
  });
  var all2 = keep2.concat(add);
  all2.sort(function (a, b) { return String(a[0]).localeCompare(String(b[0])) || String(a[2]).localeCompare(String(b[2])) || (/보조/.test(a[8]) ? 1 : 0) - (/보조/.test(b[8]) ? 1 : 0); });
  if (t2.getLastRow() > 1) t2.getRange(2, 1, t2.getLastRow() - 1, Math.max(t2.getLastColumn(), th.length)).clearContent();
  if (all2.length) t2.getRange(2, 1, all2.length, th.length).setValues(all2);
  bust_();
  return rows.length;
}

/* ── 공통 계산: assets/sched-core.js와 같은 내용 (tools/sync-core.py가 맞춰 준다) ── */
/*CORE-START*/
function schedCore_() {
  var START = 13 * 60, DAY = 300;
  function two(n) { return ('0' + n).slice(-2); }
  function hm(min) { return two(Math.floor(min / 60)) + ':' + two(min % 60); }
  function bare(n) { return String(n || '').replace(/\(.*?\)/g, '').replace(/\s*외\s*강사(진|들)?\s*$/, '').replace(/\s*(교수님|선생님|교수|교사|박사|님)\s*$/, '').trim(); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function byId(lecs) { var m = {}; lecs.forEach(function (l) { m[l.id] = l; }); return m; }
  // 강의마다 놓인 자리: { term, day, idx, start, end, s(분), hours }
  function place(arr, lecs) {
    var L = byId(lecs), out = {};
    Object.keys(arr).forEach(function (term) {
      arr[term].forEach(function (ids, d) {
        var t = START;
        ids.forEach(function (id, i) {
          var h = L[id] ? Number(L[id].hours) || 0 : 0;
          out[id] = { term: term, day: d, idx: i, s: t, start: hm(t), end: hm(t + h * 60), hours: h };
          t += h * 60;
        });
      });
    });
    return out;
  }
  function dayHours(arr, lecs, term, d) { var L = byId(lecs), n = 0; arr[term][d].forEach(function (id) { n += Number(L[id].hours) || 0; }); return n; }
  function valid(arr, lecs) {
    var bad = [];
    Object.keys(arr).forEach(function (term) { arr[term].forEach(function (ids, d) { var h = dayHours(arr, lecs, term, d); if (h * 60 !== DAY) bad.push({ term: term, day: d, hours: h }); }); });
    return bad;
  }
  function find(arr, id) {
    var hit = null;
    Object.keys(arr).forEach(function (term) { arr[term].forEach(function (ids, d) { var i = ids.indexOf(id); if (i >= 0) hit = { term: term, day: d, idx: i }; }); });
    return hit;
  }
  // 조정 한 가지를 적용한 새 배치. 할 수 없는 조정이면 null
  function apply(arr, lecs, op) {
    var L = byId(lecs), a = clone(arr), p, q, i;
    if (op.t === 'day') {
      if (!a[op.term] || !a[op.term][op.d1] || !a[op.term][op.d2] || op.d1 === op.d2) return null;
      var tmp = a[op.term][op.d1]; a[op.term][op.d1] = a[op.term][op.d2]; a[op.term][op.d2] = tmp;
      return a;
    }
    p = find(a, op.a); if (!p) return null;
    if (op.t === 'pos') {
      var row = a[p.term][p.day]; if (op.i < 0 || op.i >= row.length || op.i === p.idx) return null;
      row.splice(p.idx, 1); row.splice(op.i, 0, op.a);
      return a;
    }
    if (op.t === 'swap') {
      var b = op.b || []; if (!b.length || b.indexOf(op.a) >= 0) return null;
      q = find(a, b[0]); if (!q || q.term !== p.term) return null;
      var rowB = a[q.term][q.day], sum = 0;
      for (i = 0; i < b.length; i++) { if (rowB[q.idx + i] !== b[i]) return null; sum += Number(L[b[i]].hours) || 0; }
      if (sum !== (Number(L[op.a].hours) || 0)) return null;
      if (q.day === p.day) {   // 같은 날이면 순서 바꾸기와 같다
        var rest = a[p.term][p.day].filter(function (x) { return x !== op.a && b.indexOf(x) < 0; }), all = a[p.term][p.day].slice(), out = [];
        all.forEach(function (x) { if (x === op.a) out = out.concat(b); else if (x === b[0]) out.push(op.a); else if (b.indexOf(x) < 0) out.push(x); });
        a[p.term][p.day] = out; return rest.length + b.length + 1 === all.length ? a : null;
      }
      rowB.splice(q.idx, b.length, op.a);
      var rowA = a[p.term][p.day]; rowA.splice.apply(rowA, [p.idx, 1].concat(b));
      return a;
    }
    return null;
  }
  // 두 배치에서 자리가 달라진 강의 목록
  function moved(from, to, lecs) {
    var A = place(from, lecs), B = place(to, lecs), out = [];
    lecs.forEach(function (l) { var x = A[l.id], y = B[l.id]; if (x && y && (x.day !== y.day || x.s !== y.s)) out.push(l.id); });
    return out;
  }
  // 한 강의를 옮길 수 있는 모든 방법(기준 배치에서)
  function options(arr, lecs, id) {
    var L = byId(lecs), me = L[id], p = find(arr, id), out = [], seen = {};
    if (!me || !p) return out;
    var h = Number(me.hours) || 0, days = arr[p.term];
    function push(op) {
      var to = apply(arr, lecs, op); if (!to || valid(to, lecs).length) return;
      var P = place(to, lecs)[id], key = P.day + '|' + P.s + '|' + moved(arr, to, lecs).sort().join(',');
      if (seen[key]) return; seen[key] = 1;
      out.push({ op: op, to: to, at: P, moved: moved(arr, to, lecs) });
    }
    days[p.day].forEach(function (x, i) { if (i !== p.idx) push({ t: 'pos', a: id, i: i }); });
    days.forEach(function (ids, d) {
      if (d === p.day) return;
      for (var i = 0; i < ids.length; i++) {
        var sum = 0, run = [];
        for (var j = i; j < ids.length && sum < h; j++) { sum += Number(L[ids[j]].hours) || 0; run.push(ids[j]); }
        if (sum === h) push({ t: 'swap', a: id, b: run });
      }
      push({ t: 'day', term: p.term, d1: p.day, d2: d });
    });
    return out;
  }
  function availAt(avail, term, day, s, hours) {   // 그 자리에서 불가·어려움인 시간 수
    var str = (avail || {})[term + ':' + day] || '', no = 0, hard = 0, from = Math.round((s - START) / 60);
    for (var k = from; k < from + hours; k++) { var c = str.charAt(k); if (c === '2') no++; else if (c === '1') hard++; }
    return { no: no, hard: hard };
  }
  function statusOf(r, mine) {   // 응답 상태: none 미응답, ok 그대로 가능, adjust 조정 요청
    if (!r || !r.at) return 'none';
    var adj = false; (mine || []).forEach(function (id) { var it = (r.items || {})[id]; if (it && it.ok === false) adj = true; });
    return adj ? 'adjust' : 'ok';
  }
  // 배치의 문제 찾기. resp: { 이름: 응답 }
  function check(arr, lecs, resp, base) {
    var P = place(arr, lecs), B = base ? place(base, lecs) : P, out = [];
    valid(arr, lecs).forEach(function (b) { out.push({ lv: 3, term: b.term, day: b.day, msg: (b.day + 1) + '일차 강의 시간이 ' + b.hours + '시간이에요. 하루 5시간이어야 해요.' }); });
    lecs.forEach(function (l) {
      var p = P[l.id]; if (!p) return;
      var r = (resp || {})[l.name], it = r && r.items ? r.items[l.id] : null;
      if (r) {
        var a = availAt(r.avail, p.term, p.day, p.s, p.hours);
        if (a.no) out.push({ lv: 2, id: l.id, name: l.name, msg: l.name + ' 강사님이 이 시간 중 ' + a.no + '시간을 불가로 표시했어요.' });
        else if (a.hard) out.push({ lv: 1, id: l.id, name: l.name, msg: l.name + ' 강사님이 이 시간 중 ' + a.hard + '시간을 어려움으로 표시했어요.' });
        if (it && it.ok === false && B[l.id] && B[l.id].day === p.day && B[l.id].s === p.s && !a.no) out.push({ lv: 2, id: l.id, name: l.name, msg: l.name + ' 강사님이 기존 시간은 어렵다고 했는데 아직 그대로예요.' });
      }
      if (l.all) Object.keys(resp || {}).forEach(function (n) {
        if (n === l.name) return;
        var x = availAt(resp[n].avail, p.term, p.day, p.s, p.hours), jt = (resp[n].items || {})[l.id];
        if (x.no || (jt && jt.ok === false)) out.push({ lv: 1, id: l.id, name: n, msg: n + ' 강사님은 종합 질의응답 시간 참석이 어려워요.' });
      });
    });
    return out;
  }
  // 한 기수의 가능한 배치를 모두 살펴 가장 좋은 것부터 돌려준다
  function solve(base, lecs, resp, pins, term, limit) {
    var L = byId(lecs), ids = base[term].reduce(function (a, b) { return a.concat(b); }, []), nd = base[term].length;
    var B = place(base, lecs), found = [];
    var wishAt = {};   // 강의별 희망 자리(순위 점수)
    lecs.forEach(function (l) {
      if (l.term !== term) return;
      var r = (resp || {})[l.name], it = r && r.items ? r.items[l.id] : null;
      ((it && it.wishes) || []).forEach(function (op, k) {
        var to = apply(base, lecs, op); if (!to) return; var p = place(to, lecs)[l.id];
        (wishAt[l.id] = wishAt[l.id] || {})[p.day + '|' + p.s] = [60, 40, 25][k] || 15;
      });
    });
    function cost(days) {
      var c = 0, why = { no: 0, hard: 0, stay: 0, move: 0, wish: 0 };
      for (var d = 0; d < days.length; d++) {
        var t = START;
        for (var i = 0; i < days[d].length; i++) {
          var l = L[days[d][i]], h = Number(l.hours) || 0, b = B[l.id], same = b.day === d && b.s === t;
          if (pins && pins[l.id] && !same) return null;
          var r = (resp || {})[l.name];
          if (r) {
            var a = availAt(r.avail, term, d, t, h); c += a.no * 1000 + a.hard * 30; why.no += a.no; why.hard += a.hard;
            var it = (r.items || {})[l.id];
            if (it && it.ok === false && same && !a.no) { c += 800; why.stay++; }
          }
          if (l.all) Object.keys(resp || {}).forEach(function (n) { if (n === l.name) return; var x = availAt(resp[n].avail, term, d, t, h); c += x.no * 40 + x.hard * 5; });
          if (!same) { c += 10 + (b.day !== d ? 5 : 0); why.move++; }
          var w = (wishAt[l.id] || {})[d + '|' + t]; if (w) { c -= w; why.wish++; }
          t += h * 60;
        }
      }
      return { c: c, why: why };
    }
    function fill(d, left, days) {
      if (d === nd) { if (!left.length) { var r = cost(days); if (r) found.push({ days: days.map(function (x) { return x.slice(); }), cost: r.c, why: r.why }); } return; }
      (function pick(row, sum, rest) {
        if (sum === 5) { fill(d + 1, rest, days.concat([row])); return; }
        for (var i = 0; i < rest.length; i++) {
          var h = Number(L[rest[i]].hours) || 0; if (sum + h > 5) continue;
          pick(row.concat([rest[i]]), sum + h, rest.slice(0, i).concat(rest.slice(i + 1)));
        }
      })([], 0, left);
    }
    fill(0, ids, []);
    found.sort(function (a, b) { return a.cost - b.cost; });
    return found.slice(0, limit || 3);
  }
  return { START: START, hm: hm, bare: bare, clone: clone, byId: byId, place: place, valid: valid, find: find, apply: apply, moved: moved, options: options, availAt: availAt, statusOf: statusOf, check: check, solve: solve };
}
/*CORE-END*/
