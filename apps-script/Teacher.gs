/**
 * 강사 페이지 (사이트 /teacher/) 의 강의자료 · 강사 공지 · 내 정보
 *  · 로그인은 강사 일정 조율과 같은 접속 코드(강사조율 시트)를 쓴다
 *  · 강의자료: 강사자료 시트. 1) 강의 초안 2) 강의안 3) 강의 참고자료. 강사끼리는 서로 볼 수 있고,
 *    강의안·참고자료 중 강사님이 허락한 것만 연수자료 시트에 공개(Y)=N 으로 들어가 운영자가 확인한 뒤 연수생에게 열린다
 *  · 강사 공지: 강사공지 시트 (운영자 페이지 > 소통 > 강사 공지에서 고친다)
 *  · 내 정보: 비공개 파일의 강사정보 시트. 주민등록번호·계좌번호는 받기만 하고 화면으로 다시 내보내지 않는다
 *  · 파일 올리기는 TeacherFiles.gs 가 있을 때만 열린다(드라이브 권한이 필요해서 따로 둔다). 없으면 링크로만 받는다
 * Sched.gs 의 teacherApi_ 가 teacherHub·teacherInfo*·teacherMat*·teacherFile* 요청을 teacherHub_ 로 넘긴다.
 */
var TC_INFO_EXTRA = ['약력', '참여·주차', '사진', '동의시각', '제출시각', '학위', '연구·입상 경력', '공문용 이력'];
var TC_STAGES = ['초안', '강의안', '참고자료'];

// 처음 한 번 들어가는 공지. 2026 운영 시트 '강사확인' 탭과 킥오프 회의 내용을 2027에 맞게 옮긴 것
var TC_NOTICE_SEED = [
  ['안내', '강사 페이지에서 해 주실 일 3가지', '① 일정 조율: 내 강의 시간이 가능한지 알려 주세요.\n② 내 정보: 위촉 공문과 강사비 지급에 필요한 정보를 넣어 주세요.\n③ 강의자료: 강의 초안 → 강의안 → 참고자료 순서로 올려 주세요.\n\n궁금한 점은 페이지 맨 아래 문의 메일로 보내 주세요.', 'Y', 'Y'],
  ['강의 준비', '강의 구성에서 꼭 지켜 주실 것', '· 강의마다 5~10분은 연수생과 주고받는 시간을 넣어 주세요. 형식은 자유예요(실시간 질문, 설문, 화면 공유 등).\n· 앞뒤 강의와 이어지는 말을 넣어 주세요. 예: "앞 시간에 다룬 내용과 이어집니다.", "이 부분은 다음 시간에 자세히 다룹니다."\n· 내용은 전부가 아니라 핵심만 골라 주세요. 연수생의 디지털 활용 수준 차이가 커서 단계별 시연이 도움이 돼요.\n· 강의 제목(메인)은 공문에 실린 그대로 쓰고, 강사님만의 부제를 붙여 주세요.\n· 15시간 전체가 하나의 교육과정으로 읽히도록, 다른 강사님 초안을 강의자료 탭에서 서로 확인해 주세요.', '', 'Y'],
  ['강의자료', '강의자료는 3단계로 올려 주세요', '1) 강의 초안(10쪽 이내): 완성본이 아니어도 괜찮아요. 강사님들끼리 겹치거나 빠진 내용을 맞추는 데 써요.\n2) 강의안: 실제 강의에 쓸 최종본이에요.\n3) 강의 참고자료: 패들렛, 웹앱, 노션, 영상 등 연수생과 나눌 링크예요.\n\n강의안과 참고자료는 "연수생에게 공개"를 허락하신 것만 운영팀 확인 뒤 연수자료 페이지에 올라가요. 단계별 제출 기한은 이 공지에 따로 알려 드릴게요.', '', 'Y'],
  ['강의 당일', '강의 당일 안내', '· 내 강의 15분 전까지 들어와 주세요. 앞 강의가 진행 중이어도 들어와서 미리 준비하실 수 있어요.\n· 준비물: 노트북, 쓰실 기기, 충전기, 노트북에 꽂는 이어폰(소리가 밖으로 새지 않게).\n· 강의 장소, Zoom 주소, 주차 안내는 연수 전에 이 공지에 따로 올릴게요.', '', 'Y'],
  ['강의 당일', '종합 질의응답 참여 안내', '기수 마지막 날 17:00~18:00 종합 질의응답에는 강사진이 함께 참여해요. 참석이 어려우면 일정 조율 탭에서 "참석이 어려워요"로 알려 주세요.', '', 'Y'],
  ['서류', '위촉 공문과 강사비 지급에 필요한 정보', '내 정보 탭에서 한 번만 입력해 주세요.\n· 위촉 공문: 성명, 소속(지역명까지), 직위, 생년월일, 연락처, 이메일\n· 강사비 지급: 주민등록번호, 은행·계좌번호, 예금주\n\n주민등록번호와 계좌번호는 운영 책임자만 보는 비공개 파일에 저장되고, 강사비 지급(원천징수 신고)에만 써요.', '', 'Y'],
  ['보조강사', '보조강사가 해 주실 일', '1) Zoom 채팅 확인: 연수생 질문과 요청을 강사님께 전달\n2) 연수 시작·종료 때 출석체크·퇴실체크 안내\n3) 강의가 끝나면 Q&A 게시판 안내', '', 'N']
];

function tcNoticeSheet_() {
  var sh = sheet_('강사공지'), props = PropertiesService.getScriptProperties();
  if (sh.getLastRow() < 2 && !props.getProperty('TC_NOTICE_SEEDED')) {
    var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
    sh.getRange(2, 1, TC_NOTICE_SEED.length, SHEETS['강사공지'].length).setValues(TC_NOTICE_SEED.map(function (r) { return [today].concat(r); }));
    props.setProperty('TC_NOTICE_SEEDED', '1');
  }
  return sh;
}
function tcNotices_() {
  var v = tcNoticeSheet_().getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i++) {
    if (!clean_(v[i][2]) || !yes_(v[i][5], true)) continue;
    out.push({ id: i + 1, date: v[i][0] instanceof Date ? Utilities.formatDate(v[i][0], 'Asia/Seoul', 'yyyy-MM-dd') : clean_(v[i][0]), cat: clean_(v[i][1]), title: clean_(v[i][2]), body: String(v[i][3] || ''), pin: yes_(v[i][4]) });
  }
  out.sort(function (a, b) { return (b.pin - a.pin) || 0; });
  return out;
}

// ───────── 내 정보 (비공개 파일) ─────────
function tcInfoSheet_() {
  var sh = targetSheet_('강사정보'), h = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
  INSTRUCTOR_HEADERS.concat(TC_INFO_EXTRA).forEach(function (k) {
    if (h.indexOf(k) < 0) { h.push(k); sh.getRange(1, h.length).setValue(k).setFontWeight('bold'); }
  });
  return { sh: sh, h: h };
}
function tcInfoRow_(name) {
  var I = tcInfoSheet_(), v = I.sh.getDataRange().getValues(), c = I.h.indexOf('성명');
  for (var i = 1; i < v.length; i++) if (clean_(v[i][c]).replace(/\s/g, '') === name) { I.row = i + 1; I.cur = v[i]; break; }
  return I;
}
function tcInfo_(name) {
  var I = tcInfoRow_(name), g = function (k) { var j = I.h.indexOf(k); return I.cur && j >= 0 ? cellOut_(I.cur[j]) : ''; };
  var attend = {};
  g('참여·주차').split(' / ').forEach(function (x) { var m = x.match(/^(\d{4}-\d{2}-\d{2}):([^:]+)(:주차)?$/); if (m) attend[m[1]] = { mode: m[2], park: !!m[3] }; });
  var acct = g('계좌번호');
  return { org: g('소속'), pos: g('직위'), phone: g('전화'), email: g('이메일'), birth: g('생년월일'), bio: g('약력'), degree: g('학위'), awards: g('연구·입상 경력'), docbio: g('공문용 이력'), memo: g('비고'), attend: attend, photo: !!g('사진'),
    hasRrn: !!g('주민등록번호'), hasAcct: !!acct, bank: g('은행'), holder: g('예금주'), acctTail: acct ? acct.replace(/\D/g, '').slice(-3) : '', agreed: !!g('동의시각'), at: g('제출시각') };
}
function tcInfoSave_(me, d) {
  var org = clean_(d.org).slice(0, 80), phone = normPhone_(d.phone), email = clean_(d.email).slice(0, 80), birth = clean_(d.birth).replace(/\D/g, '');
  if (!org || !phone || !email || birth.length !== 8) return { ok: false, error: '소속, 연락처, 이메일, 생년월일(8자리)을 모두 넣어 주세요.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: '이메일 주소를 다시 확인해 주세요.' };
  if (!d.agree) return { ok: false, error: '개인정보 수집·이용에 동의해 주세요.' };
  var rrn = clean_(d.rrn).replace(/\D/g, ''), acct = clean_(d.acct).replace(/[^\d-]/g, '').slice(0, 30), bank = clean_(d.bank).slice(0, 20);
  if (rrn && rrn.length !== 13) return { ok: false, error: '주민등록번호 13자리를 확인해 주세요.' };
  if (acct && !bank) return { ok: false, error: '은행 이름을 넣어 주세요.' };
  var I = tcInfoRow_(me.name), now = scTime_(new Date()), attend = [];
  Object.keys(d.attend || {}).sort().forEach(function (k) {
    var a = d.attend[k] || {}, mode = clean_(a.mode);
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && ['대면', '원격', '미정'].indexOf(mode) >= 0) attend.push(k + ':' + mode + (a.park && mode === '대면' ? ':주차' : ''));
  });
  var set = { '성명': me.name, '소속': org, '직위': clean_(d.pos).slice(0, 30), '전화': phone, '이메일': email, '생년월일': birth.slice(0, 4) + '.' + birth.slice(4, 6) + '.' + birth.slice(6),
    '약력': String(d.bio || '').trim().slice(0, 1200), '학위': clean_(d.degree).slice(0, 100), '연구·입상 경력': String(d.awards || '').trim().slice(0, 1500), '공문용 이력': String(d.docbio || '').trim().slice(0, 1500), '참여·주차': attend.join(' / '), '비고': clean_(d.memo).slice(0, 300), '제출시각': now };
  if (rrn) set['주민등록번호'] = rrn.slice(0, 6) + '-' + rrn.slice(6);
  if (acct) { set['은행'] = bank; set['계좌번호'] = acct; set['예금주'] = clean_(d.holder).slice(0, 20) || me.name; }
  var first = !(I.cur && I.cur[I.h.indexOf('동의시각')]);
  if (first) set['동의시각'] = now;
  var row = I.h.map(function (k, j) { return k in set ? set[k] : (I.cur ? I.cur[j] : ''); });
  var rg = I.sh.getRange(I.row || I.sh.getLastRow() + 1, 1, 1, I.h.length);
  rg.setNumberFormat('@'); rg.setValues([row]);
  scLog_(me.name, '내 정보를 ' + (I.row ? '고쳤어요.' : '입력했어요.'));
  bust_();   // 연수생 사이트 강사 소개에 바로 반영
  try {
    MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: '[연수알림] 강사 정보 입력: ' + me.name + ' 강사님',
      body: me.name + ' 강사님이 강사 페이지에서 내 정보를 ' + (I.row ? '고쳤어요.' : '입력했어요.') + '\n운영자 페이지 > 설정 > 강사 정보에서 확인해 주세요.\n\n— 연구하는 교사되기 2027 (자동 발송)' });
  } catch (e) {}
  return null;
}

// ───────── 강의자료 ─────────
function tcMatSheet_() { return sheet_('강사자료'); }
function tcMats_(name) {
  var v = tcMatSheet_().getDataRange().getValues(), mine = [], others = [];
  for (var i = 1; i < v.length; i++) {
    var who = clean_(v[i][1]); if (!who || !clean_(v[i][6])) continue;
    var o = { id: v[i][0] instanceof Date ? v[i][0].getTime() : 0, at: scTime_(v[i][0]), who: who, stage: clean_(v[i][2]), lec: clean_(v[i][3]), title: clean_(v[i][4]), kind: clean_(v[i][5]), link: clean_(v[i][6]), desc: clean_(v[i][7]), open: clean_(v[i][8]) === '허락', pages: clean_(v[i][10]) };
    if (who === name) mine.push(o); else if (o.stage !== '참고자료' || o.open) others.push(o);
  }
  return { mine: mine, others: others };
}
// 자료 한 줄을 남긴다. 강의안·참고자료 중 공개를 허락한 것은 연수자료 시트에도 대기(N)로 넣는다
function tcMatAppend_(me, x) {
  var now = new Date();
  tcMatSheet_().appendRow([now, me.name, x.stage, x.lec, x.title, x.kind, x.link, x.desc, x.open ? '허락' : '강사만', x.fileId || '', x.pages || '']);
  if (x.open && x.stage !== '초안') sheet_('연수자료').appendRow([now, '', '공통', x.lec.slice(0, 80), me.name, x.title, x.kind === '파일' ? kindOfLink_(x.link) : x.kind, x.link, x.desc, 'N', '강사:' + me.name]);
  scLog_(me.name, '강의자료를 올렸어요: [' + x.stage + '] ' + x.title);
}
function tcMatClean_(d) {
  var stage = clean_(d.stage), title = clean_(d.title).slice(0, 100);
  if (TC_STAGES.indexOf(stage) < 0) return { error: '자료 단계를 골라 주세요.' };
  if (!title) return { error: '자료 제목을 넣어 주세요.' };
  var pages = Number(d.pages) || '';
  if (stage === '초안' && pages > 10) return { error: '강의 초안은 10쪽 이내로 올려 주세요. (지금 ' + pages + '쪽)' };
  return { stage: stage, title: title, lec: clean_(d.lec).slice(0, 80), desc: clean_(d.desc).slice(0, 300), open: stage !== '초안' && !!d.open, pages: pages };
}
function tcMatAdd_(me, d) {
  var x = tcMatClean_(d); if (x.error) return { ok: false, error: x.error };
  x.link = clean_(d.link);
  if (!/^https:\/\/\S+$/.test(x.link)) return { ok: false, error: 'https:// 로 시작하는 공유 링크를 넣어 주세요.' };
  x.kind = kindOfLink_(x.link);
  tcMatAppend_(me, x);
  return null;
}
function tcMatDel_(me, d) {
  var sh = tcMatSheet_(), v = sh.getDataRange().getValues(), id = Number(d.id);
  for (var i = v.length - 1; i >= 1; i--) {
    if (!(v[i][0] instanceof Date) || v[i][0].getTime() !== id || clean_(v[i][1]) !== me.name) continue;
    var link = clean_(v[i][6]), fid = clean_(v[i][9]);
    var ms = sheet_('연수자료'), mv = ms.getDataRange().getValues(), mh = mv[0].map(String), cl = mh.indexOf('링크'), cw = mh.indexOf('올린사람'), cp = mh.indexOf('공개(Y)');
    for (var j = mv.length - 1; j >= 1; j--) {
      if (clean_(mv[j][cl]) !== link || clean_(mv[j][cw]) !== '강사:' + me.name) continue;
      if (yes_(mv[j][cp])) return { ok: false, error: '이미 연수생에게 공개된 자료예요. 내리려면 운영팀에 알려 주세요.' };
      ms.deleteRow(j + 1);
    }
    sh.deleteRow(i + 1);
    if (fid && typeof tcFileTrash_ === 'function') tcFileTrash_(fid);
    scLog_(me.name, '강의자료를 지웠어요: ' + clean_(v[i][4]));
    return null;
  }
  return { ok: false, error: '자료를 찾지 못했어요. 화면을 새로 고쳐 주세요.' };
}

// ───────── 강사 페이지 요청 ─────────
function teacherHub_(action, d) {
  var cache = CacheService.getScriptCache(), fails = Number(cache.get('scFail') || 0);
  if (fails > 40) return { ok: false, error: '잠시 뒤에 다시 시도해 주세요.' };
  var key = clean_(d.key).toLowerCase();
  var me = key ? scPeople_().filter(function (p) { return p.code && p.code.toLowerCase() === key; })[0] : null;
  if (!me) { cache.put('scFail', String(fails + 1), 600); return { ok: false, error: '접속 코드가 맞지 않아요. 운영팀이 보내 드린 링크로 다시 들어와 주세요.' }; }
  var files = typeof tcFileStart_ === 'function';
  if (action === 'teacherFileStart' || action === 'teacherFileChunk') {
    if (!files) return { ok: false, error: '파일 올리기는 아직 준비 중이에요. 공유 링크로 올려 주세요.' };
    return action === 'teacherFileStart' ? tcFileStart_(me, d) : tcFileChunk_(me, d);
  }
  if (action !== 'teacherHub') {
    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      var err = action === 'teacherInfoSave' ? tcInfoSave_(me, d) : action === 'teacherMatAdd' ? tcMatAdd_(me, d) : action === 'teacherMatDel' ? tcMatDel_(me, d) : { ok: false, error: '알 수 없는 요청입니다.' };
      if (err) return err;
    } finally { try { lock.releaseLock(); } catch (e) {} }
  }
  var m = tcMats_(me.name);
  return { ok: true, notices: tcNotices_(), info: tcInfo_(me.name), mats: m.mine, shared: m.others, files: files };
}

// ───────── 연수생 사이트 강사 소개 (공개) ─────────
// 동의한 강사의 소속·학위·약력·연구 입상 경력·사진만 내보낸다. 연락처·생년월일·주민등록번호·계좌·공문용 이력은 내보내지 않는다
function tcPublicRows_() {
  var out = [];
  try {
    var I = tcInfoSheet_(), v = I.sh.getDataRange().getValues(), g = function (r, k) { var j = I.h.indexOf(k); return j >= 0 ? String(cellOut_(r[j]) || '').trim() : ''; };
    for (var i = 1; i < v.length; i++) {
      var name = g(v[i], '성명').replace(/\s/g, '');
      if (!name || !g(v[i], '동의시각')) continue;
      out.push({ name: name, org: g(v[i], '소속'), pos: g(v[i], '직위'), degree: g(v[i], '학위'), bio: g(v[i], '약력'), awards: g(v[i], '연구·입상 경력'), pid: (g(v[i], '사진').match(/[-\w]{25,}/) || [''])[0] });
    }
  } catch (e) {}
  return out;
}
function tcPublicPeople_() {
  return tcPublicRows_().map(function (p) { return { name: p.name, org: p.org, pos: p.pos, degree: p.degree, bio: p.bio, awards: p.awards, photo: p.pid ? p.pid.slice(-6) : '' }; });
}
// 사진은 드라이브 비공개 파일이라 줄인 그림(긴 변 480px)을 글자로 바꿔 보낸다. 6시간 동안 기억해 둔다
function tcPublicPhotos_() {
  var cache = CacheService.getScriptCache(), out = {};
  tcPublicRows_().forEach(function (p) {
    if (!p.pid) return;
    var key = 'tcPh_' + p.pid, hit = cache.get(key);
    if (!hit) { hit = tcThumb_(p.pid, 480); if (hit.length > 95000) hit = tcThumb_(p.pid, 320); if (hit && hit.length <= 95000) { try { cache.put(key, hit, 21600); } catch (e) {} } }
    if (hit) out[p.name] = hit;
  });
  return { ok: true, photos: out };
}
function tcThumb_(id, px) {
  var uri = function (b) { return b && /^image\//.test(String(b.getContentType())) ? 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) : ''; };
  try {
    var hd = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
    var meta = JSON.parse(UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '?fields=thumbnailLink', { headers: hd, muteHttpExceptions: true }).getContentText());
    if (meta.thumbnailLink) {
      var r = UrlFetchApp.fetch(String(meta.thumbnailLink).replace(/=s\d+$/, '=s' + px), { headers: hd, muteHttpExceptions: true });
      if (r.getResponseCode() === 200) { var u = uri(r.getBlob()); if (u) return u; }
    }
  } catch (e) {}
  try { return uri(DriveApp.getFileById(id).getThumbnail()); } catch (e) { return ''; }
}

