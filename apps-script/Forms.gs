/**
 * 연수원 제출 서류 (서울대 사범대 교육연수원 표준 양식)
 *  · 양식 원본 파일(한글·엑셀)은 공개 저장소가 아니라 운영 시트 '양식파일' 탭에만 둔다
 *  · 엑셀 양식에 들어갈 내용은 운영 시트의 '제출_…' 탭에 만들고, 운영자 페이지가 그 탭을 읽어 연수원 원본 양식 파일에 값만 넣는다
 *  · 한글 양식은 운영자 페이지에서 글자만 고치고, 고친 내용은 '양식작성' 탭에 남긴다
 * Code.gs의 adminApi가 모르는 요청을 formsApi_로 넘긴다.
 */
var FORM_FILE_HEAD = ['ID', '파일명', '순번', '내용'];
var FORM_DOC_HEAD = ['ID', '양식', '제목', '수정시각', '순번', '내용'];
var FORM_CHUNK = 40000;
var SUBMIT_KEYS = ['plan_1기', 'plan_2기', 'planp', 'result', 'roster_1기', 'roster_2기', 'photo', 'targets', 'appoint', 'gongmun'];

function formsApi_(action, p) {
  switch (action) {
    case 'snuBoot': return snuBoot_();
    case 'snuSheet': return snuSheet_(String(p.kind || ''), String(p.term || '').trim(), !!p.refresh);
    case 'snuMark': return snuMark_(String(p.key || ''), String(p.value || ''));
    case 'snuMeta': return snuMeta_(p);
    case 'formFile': return { ok: true, b64: formFile_(String(p.id || '')) };
    case 'formPut': return formPut_(String(p.id || ''), String(p.name || ''), String(p.b64 || ''));
    case 'formDocGet': return formDocGet_(String(p.id || ''));
    case 'formDocSave': return formDocSave_(p);
    case 'formDocDel': return formDocDel_(String(p.id || ''));
  }
  return undefined;
}

function fSheet_(name, head) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name, ss.getNumSheets());
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#001871').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}
// 목록만 볼 때는 파일 내용이 든 마지막 열을 읽지 않는다(내용이 커서 느려짐)
function headCols_(sh, n) { var last = sh.getLastRow(); return last < 2 ? [] : sh.getRange(2, 1, last - 1, n).getValues(); }
function chunks_(text) { var out = []; for (var i = 0; i < text.length; i += FORM_CHUNK) out.push(text.slice(i, i + FORM_CHUNK)); return out.length ? out : ['']; }

// ───── 양식 원본 파일 ─────
function formFiles_() {
  var seen = {}, out = [];
  headCols_(fSheet_('양식파일', FORM_FILE_HEAD), 2).forEach(function (r) { var id = String(r[0]); if (id && !seen[id]) { seen[id] = 1; out.push({ id: id, name: String(r[1]) }); } });
  return out;
}
function formFile_(id) {
  var rows = fSheet_('양식파일', FORM_FILE_HEAD).getDataRange().getValues().slice(1).filter(function (r) { return String(r[0]) === id; });
  if (!rows.length) throw new Error('양식 파일이 아직 없어요: ' + id);
  return rows.sort(function (a, b) { return a[2] - b[2]; }).map(function (r) { return String(r[3]); }).join('');
}
function delRows_(sh, id) {
  var v = sh.getDataRange().getValues();
  for (var i = v.length - 1; i >= 1; i--) if (String(v[i][0]) === id) sh.deleteRow(i + 1);
}
function formPut_(id, name, b64) {
  if (!/^[a-z0-9_]{2,20}$/.test(id) || !b64) throw new Error('양식 파일을 저장하지 못했어요.');
  var sh = fSheet_('양식파일', FORM_FILE_HEAD);
  delRows_(sh, id);
  var rows = chunks_(b64).map(function (c, i) { return [id, name, i, c]; });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, 4).setNumberFormat('@').setValues(rows);
  return { ok: true, id: id, parts: rows.length };
}
// 다른 시트 파일(Drive에 올려 둔 표)에서 양식 파일을 한꺼번에 가져온다. 편집기에서 한 번만 실행
function formImport(sheetId) {
  var v = SpreadsheetApp.openById(sheetId).getSheets()[0].getDataRange().getDisplayValues().slice(1), by = {}, names = {};
  v.forEach(function (r) { if (!r[0]) return; (by[r[0]] = by[r[0]] || [])[+r[2]] = String(r[3]).replace(/^~/, ''); names[r[0]] = r[1]; });   // 조각 앞의 ~ 는 시트가 수식으로 읽지 않게 붙인 표시
  return Object.keys(by).map(function (id) { return id + ':' + formPut_(id, names[id], by[id].join('')).parts; }).join(', ');
}

// ───── 한글 양식으로 쓴 문서 ─────
function formDocs_() {
  return headCols_(fSheet_('양식작성', FORM_DOC_HEAD), 5).filter(function (r) { return r[0] && +r[4] === 0; })
    .map(function (r) { return { id: String(r[0]), tpl: String(r[1]), title: String(r[2]), at: cellOut_(r[3]) }; }).reverse();
}
function formDocGet_(id) {
  var rows = fSheet_('양식작성', FORM_DOC_HEAD).getDataRange().getValues().slice(1).filter(function (r) { return String(r[0]) === id; }).sort(function (a, b) { return a[4] - b[4]; });
  if (!rows.length) throw new Error('문서를 찾지 못했어요.');
  return { id: id, tpl: String(rows[0][1]), title: String(rows[0][2]), b64: rows.map(function (r) { return String(r[5]); }).join('') };
}
function formDocSave_(p) {
  var sh = fSheet_('양식작성', FORM_DOC_HEAD), id = clean_(p.id) || 'H' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHHmmss');
  if (!p.b64 || !p.tpl) throw new Error('저장할 내용이 없어요.');
  delRows_(sh, id);
  var now = new Date(), rows = chunks_(String(p.b64)).map(function (c, i) { return [id, p.tpl, clean_(p.title) || '제목 없는 문서', now, i, c]; });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, 6).setValues(rows);
  return { ok: true, id: id };
}
function formDocDel_(id) { delRows_(fSheet_('양식작성', FORM_DOC_HEAD), id); return { ok: true }; }

// ───── 제출 현황 · 자동 채우기에 쓰는 값 ─────
function fSet_(key, value) {
  var st = sheet_('설정'), v = st.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (String(v[i][0]).trim() === key) { st.getRange(i + 1, 2).setNumberFormat('@').setValue(value); return; }
  st.appendRow([key, value, '']);
  st.getRange(st.getLastRow(), 2).setNumberFormat('@').setValue(value);
}
function snuMark_(key, value) {
  if (SUBMIT_KEYS.indexOf(key) < 0) throw new Error('알 수 없는 서류예요.');
  fSet_('제출_' + key, value); try { CacheService.getScriptCache().remove('settings'); } catch (e) {}
  return { ok: true };
}
function snuMeta_(p) {
  if (p.manager !== undefined) fSet_('담당자', clean_(p.manager));
  if (p.term && p.confirm !== undefined) fSet_('이수확인기간_' + clean_(p.term), clean_(p.confirm));
  try { CacheService.getScriptCache().remove('settings'); } catch (e) {}
  return { ok: true };
}
function dotDate_(v) { var m = /(\d{4})\D?(\d{2})\D?(\d{2})/.exec(String(v || '')); return m ? m[1] + '.' + m[2] + '.' + m[3] + '.' : ''; }
function snuBoot_() {
  var s = settings_(), terms = termList_(), marks = {}, periods = {}, confirm = {}, sched = {};
  SUBMIT_KEYS.forEach(function (k) { marks[k] = clean_(s['제출_' + k]); });
  terms.forEach(function (t) {
    periods[t] = clean_(s['연수기간_' + t]); confirm[t] = clean_(s['이수확인기간_' + t]);
    sched[t] = rows_('연수일정').filter(function (r) { return clean_(r['기수']) === t; }).map(function (r) { return { date: fmtDate_(r['날짜']), dow: clean_(r['요일']), from: fmtTime_(r['시작']), to: fmtTime_(r['종료']), h: clean_(r['시간(h)']), title: clean_(r['내용']), who: clean_(r['강사']) }; });
  });
  return {
    files: formFiles_(), docs: formDocs_(), marks: marks, terms: terms, periods: periods, confirm: confirm, sched: sched, report: report_(),
    course: clean_(s['이수대장_연수과정명']) || clean_(s['연수명']), org: clean_(s['발급처_상호']), manager: clean_(s['담당자']), mail: clean_(s['문의메일']),
    minutes: clean_(s['이수대장_연수시간(분)']), fee: Number(s['연수비'] || 0), ssUrl: SpreadsheetApp.getActive().getUrl()
  };
}

// ───── 엑셀 양식에 들어갈 표: 운영 시트의 '제출_…' 탭 ─────
// kind: confirm(이수정보확인서) · ledger(이수대장) · targets(연수대상자명단). refresh면 신청자 명단에서 다시 만든다(탭에서 손으로 고친 내용은 덮어씀)
function snuSheet_(kind, term, refresh) {
  var NAMES = { confirm: '제출_이수정보확인서_', ledger: '제출_이수대장_', targets: '제출_연수대상자명단_' };
  if (!NAMES[kind] || termList_().indexOf(term) < 0) throw new Error('기수를 골라 주세요.');
  var ss = SpreadsheetApp.getActive(), name = NAMES[kind] + term, sh = ss.getSheetByName(name), s = settings_(), info = {};
  if (refresh || !sh) {
    var data;
    if (kind === 'targets') data = targetRows_(term);
    else { var r = rosterData_(term); data = kind === 'confirm' ? r.a : r.b; info.dups = r.dups; }
    if (!sh) sh = ss.insertSheet(name, ss.getNumSheets()); else sh.clearContents();
    sh.getRange(1, 1, Math.max(data.length, 2), data[0].length).setNumberFormat('@');
    sh.getRange(1, 1, data.length, data[0].length).setValues(data.map(function (row) { return row.map(String); }));
    sh.getRange(1, 1, 1, data[0].length).setFontWeight('bold').setBackground('#001871').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  var v = sh.getDataRange().getDisplayValues().filter(function (r, i) { return i === 0 || r.join('') !== ''; });
  var per = String(s['연수기간_' + term] || '').split('~'), period = dotDate_(per[0]) && dotDate_(per[1]) ? dotDate_(per[0]) + '~' + dotDate_(per[1]) : '';
  info.rows = v; info.count = v.length - 1; info.url = ss.getUrl() + '#gid=' + sh.getSheetId(); info.tab = name;
  info.meta = { course: clean_(s['이수대장_연수과정명']) || clean_(s['연수명']), term: term, period: period, manager: clean_(s['담당자']), confirm: clean_(s['이수확인기간_' + term]) || period };
  return info;
}
// 연수대상자명단: 입금까지 확인된 확정자. 동명이인은 비고에 생년월일을 적는다(연수원 양식의 예시와 같은 방식)
function targetRows_(term) {
  var list = apps_().filter(function (r) { return clean_(r['기수']) === term && (r['상태'] || '신청') === '신청' && clean_(r['입금일']); })
    .map(function (r) { return { name: clean_(r['성명']).replace(/\s/g, ''), sido: normSido_(r['소속청']), school: clean_(r['소속학교']), birth: normBirth_(r['생년월일']) }; })
    .sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
  var cnt = {}; list.forEach(function (x) { cnt[x.name] = (cnt[x.name] || 0) + 1; });
  return [['연번', '소속청(지역명)', '이름', '소속기관명', '비고(기타)']].concat(list.map(function (x, i) {
    return [i + 1, x.sido, x.name, x.school, cnt[x.name] > 1 && x.birth ? x.birth.replace(/-/g, '.') + '.생' : ''];
  }));
}
