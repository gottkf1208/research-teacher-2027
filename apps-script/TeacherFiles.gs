/**
 * 강사 페이지 파일 올리기 (구글 드라이브)
 *  · 브라우저가 파일을 5MB씩 잘라 보내면 드라이브 이어 올리기(resumable upload)로 한 파일로 모은다. 큰 강의안(수십 MB)도 받을 수 있다
 *  · 폴더: 내 드라이브 '연구하는교사되기2027_강사자료'. 강의자료는 링크가 있는 사람만 보기, 프로필 사진은 비공개
 *  · 드라이브 권한이 필요하다. 편집기에서 tcAuthorize 를 한 번 실행해 권한을 허용한 뒤에 배포한다
 */
// 한 번에 5MB씩 보내면 한 조각에 2분 가까이 걸려(실측) 2MB로 나눈다. 드라이브 이어 올리기는 256KB의 배수여야 한다
var TC_CHUNK = 2 * 1024 * 1024, TC_MAX = 300 * 1024 * 1024;
function tcAuthorize() { return tcFolder_().getName(); }
function tcFolder_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('TC_FOLDER_ID'), f = null;
  if (id) { try { f = DriveApp.getFolderById(id); } catch (e) { f = null; } }
  if (!f) { f = DriveApp.createFolder('연구하는교사되기2027_강사자료'); props.setProperty('TC_FOLDER_ID', f.getId()); }
  return f;
}
function tcFileTrash_(id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) {} }
function tcFileStart_(me, d) {
  var size = Number(d.size) || 0, fname = clean_(d.fname).replace(/[\\\/:*?"<>|]/g, ' ').slice(0, 120), photo = d.kind === 'photo', x = null;
  if (!fname || size <= 0) return { ok: false, error: '파일을 다시 골라 주세요.' };
  if (size > (photo ? 20 * 1024 * 1024 : TC_MAX)) return { ok: false, error: photo ? '사진은 20MB까지 올릴 수 있어요.' : '파일은 300MB까지 올릴 수 있어요. 더 크면 공유 링크로 올려 주세요.' };
  if (photo) { if (!/^image\//.test(String(d.mime))) return { ok: false, error: '사진 파일(JPG, PNG)을 골라 주세요.' }; }
  else { x = tcMatClean_(d); if (x.error) return { ok: false, error: x.error }; }
  var mime = clean_(d.mime) || 'application/octet-stream';
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) },
    payload: JSON.stringify({ name: (photo ? '[사진] ' : '[' + x.stage + '] ') + me.name + '_' + fname, parents: [tcFolder_().getId()] }) });
  var h = res.getHeaders(), url = h['Location'] || h['location'];
  if (res.getResponseCode() !== 200 || !url) return { ok: false, error: '파일 올리기를 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.' };
  var up = Utilities.getUuid();
  CacheService.getScriptCache().put('tcUp_' + up, JSON.stringify({ url: url, size: size, who: me.name, photo: photo, x: x }), 21600);
  return { ok: true, up: up, chunk: TC_CHUNK };
}
function tcFileChunk_(me, d) {
  var cache = CacheService.getScriptCache(), s = null;
  try { s = JSON.parse(cache.get('tcUp_' + clean_(d.up))); } catch (e) {}
  if (!s || s.who !== me.name) return { ok: false, error: '올리던 파일을 찾지 못했어요. 처음부터 다시 올려 주세요.' };
  var bytes = Utilities.base64Decode(String(d.b64 || '')), off = Number(d.off) || 0, end = off + bytes.length - 1;
  var res = UrlFetchApp.fetch(s.url, { method: 'put', muteHttpExceptions: true, headers: { 'Content-Range': 'bytes ' + off + '-' + end + '/' + s.size }, payload: bytes });
  var code = res.getResponseCode();
  if (code !== 200 && code !== 201 && code !== 308) {   // 어긋났으면 드라이브가 어디까지 받았는지 물어 그 자리부터 다시 받는다
    res = UrlFetchApp.fetch(s.url, { method: 'put', muteHttpExceptions: true, headers: { 'Content-Range': 'bytes */' + s.size } });
    code = res.getResponseCode();
    if (code !== 200 && code !== 201 && code !== 308) return { ok: false, error: '파일을 올리다 끊겼어요. 처음부터 다시 올려 주세요.' };
  }
  if (code === 308) {
    var h = res.getHeaders(), m = String(h['Range'] || h['range'] || '').match(/-(\d+)$/);
    return { ok: true, next: m ? Number(m[1]) + 1 : 0 };
  }
  var id = JSON.parse(res.getContentText()).id, file = DriveApp.getFileById(id);
  cache.remove('tcUp_' + clean_(d.up));
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (s.photo) {
      var I = tcInfoRow_(me.name), c = I.h.indexOf('사진') + 1;
      if (I.row) I.sh.getRange(I.row, c).setValue(file.getUrl());
      else { var row = I.h.map(function (k) { return k === '성명' ? me.name : k === '사진' ? file.getUrl() : ''; }); I.sh.appendRow(row); }
      scLog_(me.name, '프로필 사진을 올렸어요.');
      bust_();
    } else {
      try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
      s.x.link = file.getUrl(); s.x.kind = '파일'; s.x.fileId = id;
      tcMatAppend_(me, s.x);
    }
  } finally { try { lock.releaseLock(); } catch (e) {} }
  var mm = tcMats_(me.name);
  return { ok: true, done: true, notices: tcNotices_(), info: tcInfo_(me.name), mats: mm.mine, shared: mm.others, files: true };
}
