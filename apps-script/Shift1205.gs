/** 2026-12-05 한 번 쓰는 함수: 수강신청 기간 1주일 연기 + 이대형 선생님 강의명 변경을 시트에 반영한다.
 *  · 신청 1기 12.14.(월) 10:00~12.24.(목) 18:00, 2기 12.28.(월) 10:00~2027.1.7.(목) 18:00
 *  · 확정 문자 1기 12.24.(목) 18:00 이후, 2기 1.7.(목) 18:00 이후 / 입금 마감 1기 12.30.(수), 2기 1.12.(화)
 *  shift1205scan(): 읽기만. 옛 날짜가 남은 칸을 적는다.   shift1205(): 실제로 고친다(여러 번 돌려도 같은 결과).
 */
var SHIFT1205 = {
  settings: { '입금마감': ['2026-12-23', '2026-12-30'], '입금마감_2기': ['2027-01-05', '2027-01-12'] },
  text: [
    ['12월 7일(월) 10:00부터 12월 18일(금) 18:00까지', '12월 14일(월) 10:00부터 12월 24일(목) 18:00까지'],
    ['12월 21일(월) 10:00부터 12월 31일(목) 18:00까지', '12월 28일(월) 10:00부터 2027년 1월 7일(목) 18:00까지'],
    ['1기 12월 23일, 2기 1월 5일', '1기 12월 30일(수), 2기 1월 12일(화)']
  ],
  title: ['디지털교육연구대회의 실제', '디지털교육연구대회의 실제(1시간 강의 + 2시간 디지털도구실습)'],
  // 업무표: ID → [D-day, 1기날짜, 2기날짜('' = 그대로)]
  tasks: {
    T07: ['D-42', '12.14.(월)', '12.28.(월)'], T08: ['D-32', '12.24.(목)', ''], T09: ['D-32', '12.24.(목)', '1.7.(목)'], T10: ['D-32', '12.24.(목)', '1.7.(목)'], T11: ['D-32', '12.24.(목)', '1.7.(목)'],
    T12: ['D-26', '12.30.(수)', '1.12.(화)'], T13: ['D-25', '12.31.(목)~1.4.(월)', '1.13.(수)~1.15.(금)'], T14: ['D-32', '12.24.(목)', ''], T15: ['D-32', '12.24.(목) 이후 상시', ''],
    T16: ['D-25', '12.31.(목)', ''], T19: ['D-25', '12.31.(목) 이후 상시', ''],
    T31: ['D-32', '12.24.(목)', ''], T47: ['D-32', '12.24.(목)', ''], T48: ['D-32', '12.24.(목)', '']
  },
  // 일정표: 옛날짜|대상|ID → 새 날짜
  sched: {
    '2026-12-07|1기|T07': '2026-12-14', '2026-12-18|공통|T08': '2026-12-24', '2026-12-18|1기|T09': '2026-12-24', '2026-12-18|1기|T10': '2026-12-24', '2026-12-18|1기|T11': '2026-12-24',
    '2026-12-18|공통|T14': '2026-12-24', '2026-12-18|공통|T15': '2026-12-24', '2026-12-23|1기|T12': '2026-12-30', '2026-12-24|1기|T13': '2026-12-31', '2026-12-28|1기|T13': '2027-01-04',
    '2026-12-24|공통|T16': '2026-12-31', '2026-12-24|공통|T19': '2026-12-31',
    '2026-12-18|공통|T31': '2026-12-24', '2026-12-18|공통|T47': '2026-12-24', '2026-12-18|공통|T48': '2026-12-24',
    '2026-12-21|2기|T07': '2026-12-28', '2026-12-31|2기|T09': '2027-01-07', '2026-12-31|2기|T10': '2027-01-07', '2026-12-31|2기|T11': '2027-01-07',
    '2027-01-05|2기|T12': '2027-01-12', '2027-01-06|2기|T13': '2027-01-13', '2027-01-08|2기|T13': '2027-01-15'
  },
  old: /12월\s?(?:7|18|21|23)일|(?:^|[^\d])1월\s?5일|12[.\/]\s?(?:7|18|21|23)(?![\d:])|(?:^|[^\d.\/~])1[.\/]5(?![\d:])|2026-12-(?:07|18|21|23)|2027-01-05/,
  skip: ['신청자', '이수정보', '셀프신청', '출석', '강사정보', '강사조율', '입금', '메일기록', '양식파일', '조율기록', '게시판', '문자기록', '강사자료']
};

function shift1205scan() {
  var out = [];
  SpreadsheetApp.getActive().getSheets().forEach(function (sh) {
    var name = sh.getName(); if (SHIFT1205.skip.indexOf(name) >= 0 || sh.getLastRow() < 2) return;
    var v = sh.getDataRange().getDisplayValues(), n = 0;
    for (var r = 1; r < v.length; r++) for (var c = 0; c < v[r].length; c++) {
      var s = v[r][c], m = SHIFT1205.old.exec(s), t = s.indexOf('디지털교육연구대회의 실제') >= 0 && s.indexOf(SHIFT1205.title[1]) < 0;
      if (!m && !t) continue;
      if (++n > 45) continue;
      var at = m ? m.index : s.indexOf('디지털교육연구대회의 실제');
      out.push(name + ' ' + (r + 1) + '행 [' + String(v[0][c]).slice(0, 8) + '|' + String(v[r][0]).slice(0, 12) + '] …' + s.slice(Math.max(0, at - 26), at + 44).replace(/\n/g, ' ') + '…');
    }
    if (n > 45) out.push(name + ' 그 밖에 ' + (n - 45) + '칸 더');
  });
  var txt = '남은 칸 ' + out.length + '곳\n' + out.join('\n');
  PropertiesService.getScriptProperties().setProperty('SHIFT1205_SCAN', txt.slice(0, 8900));
  Logger.log(txt);
  return txt;
}

function shift1205() {
  var ss = SpreadsheetApp.getActive(), log = [], S = SHIFT1205;
  var head = function (sh) { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (c) { return String(c).trim(); }); };

  // 1) 설정: 입금 마감
  var st = sheet_('설정'), sv = st.getDataRange().getValues(), n1 = 0;
  for (var i = 1; i < sv.length; i++) {
    var p = S.settings[String(sv[i][0]).trim()];
    if (p && fmtDate_(sv[i][1]) === p[0]) { st.getRange(i + 1, 2).setNumberFormat('@').setValue(p[1]); n1++; }
  }
  log.push('설정 ' + n1 + '칸');

  // 2) FAQ·공지 등 글 속 날짜 (개인정보 시트, 업무표·일정표는 건드리지 않음)
  var n2 = 0;
  ss.getSheets().forEach(function (sh) {
    var name = sh.getName(); if (S.skip.indexOf(name) >= 0 || name === '업무표' || name === '일정표' || sh.getLastRow() < 2) return;
    var v = sh.getDataRange().getValues();
    for (var r = 1; r < v.length; r++) for (var c = 0; c < v[r].length; c++) {
      var a = v[r][c]; if (typeof a !== 'string' || !a) continue;
      var b = a; S.text.forEach(function (x) { b = b.split(x[0]).join(x[1]); });
      if (b !== a) { sh.getRange(r + 1, c + 1).setValue(b); n2++; }
    }
  });
  log.push('글 속 날짜 ' + n2 + '칸');

  // 3) 강의명
  var n3 = 0;
  [['연수일정', '내용'], ['강사일정', '강의주제']].forEach(function (x) {
    var sh = sheet_(x[0]), v = sh.getDataRange().getValues(), c = head(sh).indexOf(x[1]); if (c < 0) return;
    for (var r = 1; r < v.length; r++) if (String(v[r][c]).trim() === S.title[0]) { sh.getRange(r + 1, c + 1).setValue(S.title[1]); n3++; }
  });
  log.push('강의명 ' + n3 + '칸');

  // 4) 업무표
  var tk = ss.getSheetByName('업무표'), n4 = 0;
  if (tk && tk.getLastRow() > 1) {
    var th = head(tk), tv = tk.getDataRange().getValues(), ci = th.indexOf('ID'), cD = th.indexOf('D-day'), c1 = th.indexOf('1기날짜'), c2 = th.indexOf('2기날짜');
    for (var r = 1; r < tv.length; r++) {
      var t = S.tasks[String(tv[r][ci]).trim()]; if (!t) continue;
      if (cD >= 0) tk.getRange(r + 1, cD + 1).setNumberFormat('@').setValue(t[0]);
      if (c1 >= 0) tk.getRange(r + 1, c1 + 1).setNumberFormat('@').setValue(t[1]);
      if (c2 >= 0 && t[2]) tk.getRange(r + 1, c2 + 1).setNumberFormat('@').setValue(t[2]);
      n4++;
    }
  }
  log.push('업무표 ' + n4 + '줄');

  // 5) 일정표: 날짜를 옮기고 요일·D-day를 다시 계산한 뒤 날짜순으로 정렬
  var sc = ss.getSheetByName('일정표'), n5 = 0;
  if (sc && sc.getLastRow() > 1) {
    var sh2 = head(sc), xv = sc.getDataRange().getValues(), cd = sh2.indexOf('날짜'), cw = sh2.indexOf('요일'), ca = sh2.indexOf('D_1기'), cb = sh2.indexOf('D_2기'), ct = sh2.indexOf('대상'), cid = sh2.indexOf('ID');
    var dd = function (d, start) { var k = Math.round((toDate_(d).getTime() - toDate_(start).getTime()) / 86400000); return k === 0 ? 'D-day' : k < 0 ? 'D' + k : 'D+' + k; };
    for (var r = 1; r < xv.length; r++) {
      var nd = S.sched[fmtDate_(xv[r][cd]) + '|' + String(xv[r][ct]).trim() + '|' + String(xv[r][cid]).trim()]; if (!nd) continue;
      sc.getRange(r + 1, cd + 1).setValue(xv[r][cd] instanceof Date ? toDate_(nd) : nd);
      if (cw >= 0) sc.getRange(r + 1, cw + 1).setValue(DOW[toDate_(nd).getDay()]);
      if (ca >= 0) sc.getRange(r + 1, ca + 1).setNumberFormat('@').setValue(dd(nd, '2027-01-25'));
      if (cb >= 0) sc.getRange(r + 1, cb + 1).setNumberFormat('@').setValue(dd(nd, '2027-02-02'));
      n5++;
    }
    SpreadsheetApp.flush();
    if (n5) sc.getRange(2, 1, sc.getLastRow() - 1, sc.getLastColumn()).sort({ column: cd + 1, ascending: true });
  }
  log.push('일정표 ' + n5 + '줄');

  SpreadsheetApp.flush();
  try { if (typeof MEMO_ !== 'undefined') MEMO_ = null; } catch (e) {}
  try { bust_(); } catch (e) {}
  var out = log.join(' / ') + '\n' + shift1205scan();
  PropertiesService.getScriptProperties().setProperty('SHIFT1205_LOG', out.slice(0, 8900));
  Logger.log(out);
  return out;
}

// 강사 사진이 실제로 만들어지는지 확인 (이름과 글자 수만 적는다)
function tcPhotoCheck() {
  var r = tcPublicPhotos_().photos, out = Object.keys(r).map(function (k) { return k + ' ' + r[k].slice(0, 22) + ' ' + r[k].length; }).join('\n');
  Logger.log(out + '\n' + tcPublicPeople_().map(function (p) { return p.name + ' | ' + p.org + ' | 학위 ' + (p.degree ? 'O' : 'X') + ' 약력 ' + p.bio.length + ' 입상 ' + p.awards.length + ' 사진 ' + (p.photo ? 'O' : 'X'); }).join('\n'));
}

// 강사 일정 조율에 저장된 기준안·응답 속 강의명도 같이 바꾼다 (강의 id는 순서로 매겨져 그대로)
function shift1205b() {
  var sh = SpreadsheetApp.getActive().getSheetByName('시간표조율'), n = 0; if (!sh) return 'no sheet';
  var v = sh.getDataRange().getValues(), a = '"' + SHIFT1205.title[0] + '"', b = '"' + SHIFT1205.title[1] + '"';
  for (var r = 0; r < v.length; r++) for (var c = 0; c < v[r].length; c++) {
    var s = v[r][c]; if (typeof s !== 'string' || s.indexOf(a) < 0) continue;
    sh.getRange(r + 1, c + 1).setValue(s.split(a).join(b)); n++;
  }
  try { if (typeof MEMO_ !== 'undefined') MEMO_ = null; } catch (e) {}
  try { bust_(); } catch (e) {}
  Logger.log('시간표조율 ' + n + '칸');
  return n;
}
