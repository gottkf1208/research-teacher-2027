// 연구하는 교사되기 2027 · Cloudflare 앞단
//  · 안내·시간표·공지(content)는 여기서 바로 답한다(구글 시트는 1분마다 뒤에서 다시 읽는다)
//  · 출석체크는 여기서 받아 D1에 적고, 앱스 스크립트가 1분마다 가져가 시트에 옮긴다
//  · 명단은 이름·번호 대신 암호화한 값(HMAC)만 받는다. 이름과 번호는 저장하지 않는다
//  · 내 현황은 앱스 스크립트가 사람마다 따로 잠가서 보낸 묶음을 여기서 풀어 답한다(그 사람의 이름+번호가 있어야만 풀린다)
//  · 이수정보 입력은 여기서 먼저 받아 암호문으로 잠깐 담아 두고, 앱스 스크립트가 가져가 시트에 옮기면 지운다(몰려도 줄 서지 않는다)
//  · 게시판 글·환불 요청·셀프신청도 같은 방식으로 여기서 먼저 받는다(글번호·접수번호도 여기서 매긴다)
//  · 내 현황을 틀린 이름·번호로 계속 조회하면 같은 접속지에서는 잠시 막는다
//  · 연수자료·글 목록·강사 사진은 앱스 스크립트가 답한 것을 잠깐 담아 두었다가 그대로 답한다(한꺼번에 몰려도 구글 쪽은 한 번만 읽는다)
//  · 기능별 이용 횟수를 날짜별로 센다(누가 썼는지는 적지 않는다)
//  · 그 밖의 요청(게시판·자료 등)과 여기서 판단하기 애매한 것은 앱스 스크립트로 그대로 넘긴다
const GAS = 'https://script.google.com/macros/s/AKfycbyFz10xZl-ZNEJhCafs6uVA_dZWz7NE_E9RIn8fLzy4NncP9zKA3RyCMNohywviDde7nQ/exec';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const mem = {};

const reply = (body, status) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CORS) });
const kvGet = (env, k) => env.DB.prepare('SELECT v, at FROM kv WHERE k = ?').bind(k).first();
const kvPut = (env, k, v, at) => env.DB.prepare('INSERT INTO kv (k, v, at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, at = excluded.at').bind(k, v, at || Date.now()).run();

async function gasContent() {
  const r = await fetch(GAS + '?action=content', { redirect: 'follow' });
  const t = await r.text(); const o = JSON.parse(t);
  if (!o || !o.ok) throw new Error('content');
  return t;
}
async function content(env, ctx) {
  let c = mem.content;
  if (!c || Date.now() - c.read > 10000) {
    const r = await kvGet(env, 'content');
    if (r) c = mem.content = { v: r.v, at: r.at, read: Date.now() };
  }
  if (!c) { const t = await gasContent(); await kvPut(env, 'content', t); mem.content = { v: t, at: Date.now(), read: Date.now() }; return t; }
  if (Date.now() - c.at > 60000) {
    const old = c.at; c.at = Date.now();
    ctx.waitUntil((async () => {
      // 여러 곳에서 한꺼번에 새로 읽지 않도록, 먼저 표시를 바꾼 한 곳만 구글 시트를 읽는다
      const m = await env.DB.prepare('UPDATE kv SET at = ? WHERE k = ? AND at = ?').bind(Date.now(), 'content', old).run();
      if (!m.meta.changes) return;
      try { const t = await gasContent(); await kvPut(env, 'content', t); mem.content = { v: t, at: Date.now(), read: Date.now() }; } catch (e) {}
    })());
  }
  return c.v;
}

async function getCtx(env) {
  let c = mem.ctx;
  if (!c || Date.now() - c.read > 15000) {
    const r = await kvGet(env, 'ctx');
    if (!r) return null;
    c = mem.ctx = { v: JSON.parse(r.v), read: Date.now() };
  }
  return c.v;
}
async function hmac(text, key) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text)));
  return Array.from(sig).map(b => ('0' + b.toString(16)).slice(-2)).join('').slice(0, 32);
}
function normPhone(v) {
  let d = String(v == null ? '' : v).trim().replace(/\D/g, '');
  if (d.length === 10 && d.indexOf('10') === 0) d = '0' + d;
  if (!/^01[016789]\d{7,8}$/.test(d)) return '';
  return d.length === 11 ? d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7) : d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
}
const two = n => ('0' + n).slice(-2);
const hmStr = min => { min = Math.max(0, Math.round(min)); return two(Math.floor(min / 60)) + ':' + two(min % 60); };
function kst(ts) {
  const d = new Date(ts + 9 * 3600000);
  const hm = two(d.getUTCHours()) + ':' + two(d.getUTCMinutes());
  return { date: d.getUTCFullYear() + '-' + two(d.getUTCMonth() + 1) + '-' + two(d.getUTCDate()), hm: hm, min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
// 내 현황 묶음 풀기: 열쇠 = HMAC-SHA512(비밀값, 'enc|이름|번호'), 64바이트씩 HMAC으로 만든 값과 XOR
async function unseal(b64, key, gen, secret) {
  const enc = new TextEncoder(), alg = { name: 'HMAC', hash: 'SHA-512' };
  const k0 = await crypto.subtle.importKey('raw', enc.encode(secret), alg, false, ['sign']);
  const k = await crypto.subtle.importKey('raw', await crypto.subtle.sign('HMAC', k0, enc.encode('enc|' + key)), alg, false, ['sign']);
  const data = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
  for (let i = 0, b = 0; i < data.length; i += 64, b++) {
    const ks = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(gen + '|' + b)));
    for (let j = 0; j < 64 && i + j < data.length; j++) data[i + j] ^= ks[j];
  }
  return new TextDecoder().decode(data);
}
async function seal(plain, key, gen, secret) {
  const enc = new TextEncoder(), alg = { name: 'HMAC', hash: 'SHA-512' };
  const k0 = await crypto.subtle.importKey('raw', enc.encode(secret), alg, false, ['sign']);
  const k = await crypto.subtle.importKey('raw', await crypto.subtle.sign('HMAC', k0, enc.encode('enc|' + key)), alg, false, ['sign']);
  const data = enc.encode(plain);
  for (let i = 0, b = 0; i < data.length; i += 64, b++) {
    const ks = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(gen + '|' + b)));
    for (let j = 0; j < 64 && i + j < data.length; j++) data[i + j] ^= ks[j];
  }
  let t = ''; for (let i = 0; i < data.length; i++) t += String.fromCharCode(data[i]);
  return btoa(t);
}

// ───── 이수정보 입력: 여기서 먼저 받는다 ─────
//  · 검사는 앱스 스크립트의 validateInfo_와 같다. 검사에 필요한 값(나이스번호 형식, 마감, 시도 목록, 명단 해시)은 앱스 스크립트가 보내 준다
//  · 받은 내용은 한 줄마다 다른 열쇠로 잠가 infoq에 담는다. 앱스 스크립트가 가져가 시트에 옮긴 뒤에는 지운다
async function ensureInfo(env) {
  if (mem.infoReady) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS infoq (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, h TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS infoq_h ON infoq (h)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS infodone (h TEXT PRIMARY KEY)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS fails (k TEXT PRIMARY KEY, n INTEGER NOT NULL, at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS subq (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, h TEXT NOT NULL, kind TEXT NOT NULL, no TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS subq_h ON subq (h)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS subq_no ON subq (no)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS seq (k TEXT PRIMARY KEY, n INTEGER NOT NULL)')
  ]);
  mem.infoReady = true;
}
async function getInfoCtx(env) {
  let c = mem.infoctx;
  if (!c || Date.now() - c.read > 15000) {
    const r = await kvGet(env, 'infoctx');
    if (!r) return null;
    c = mem.infoctx = { v: JSON.parse(r.v), read: Date.now() };
  }
  return c.v;
}
const cleanStr = v => (v === null || v === undefined ? '' : String(v).trim());
function normBirth(v) {
  let d = cleanStr(v).replace(/\D/g, '');
  if (d.length === 6) d = (Number(d.slice(0, 2)) > 30 ? '19' : '20') + d;
  if (d.length !== 8) return '';
  const y = +d.slice(0, 4), m = +d.slice(4, 6), day = +d.slice(6, 8);
  const dt = new Date(Date.UTC(y, m - 1, day));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== day) return '';
  if (y < 1940 || y > 2008) return '';
  return d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8);
}
function normSido(v, I) {
  const s = cleanStr(v).replace(/\s/g, '');
  if (!s) return '';
  const alias = I.alias || {}, full = Object.keys(alias).sort((a, b) => b.length - a.length);
  for (let i = 0; i < full.length; i++) if (s.indexOf(full[i]) === 0) return alias[full[i]];
  const two = s.slice(0, 2);
  return (I.sido || []).indexOf(two) >= 0 ? two : '';
}
function validateInfo(d, I) {
  const errors = [];
  const name = cleanStr(d.name).replace(/\s/g, ''), phone = normPhone(d.phone), birth = normBirth(d.birth), sido = normSido(d.sido, I);
  const school = cleanStr(d.school), neis = cleanStr(d.neis).replace(/\s/g, '').toUpperCase(), email = cleanStr(d.email), term = cleanStr(d.term);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('이메일을 정확히 입력해 주세요. (환불·이수 안내를 이메일로 보내 드려요)');
  if (!name || name.length < 2) errors.push('성명을 정확히 입력해 주세요.');
  if (!phone) errors.push('휴대폰 번호 형식이 맞지 않아요. (예: 010-1234-5678)');
  if (!birth) errors.push('생년월일은 8자리로 입력해 주세요. (예: 19850315)');
  if (!sido) errors.push('시도교육청을 목록에서 골라 주세요.');
  if (!school) errors.push('학교명을 입력해 주세요.');
  if (school && !/(학교|유치원|교육청|교육지원청|연구원|센터)$/.test(school)) errors.push('학교명은 "OO초등학교"처럼 정식 명칭으로 입력해 주세요.');
  if (!new RegExp(I.re || '^[A-Za-z0-9]{5,15}$').test(neis)) errors.push('나이스 개인번호 형식을 확인해 주세요.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('이메일 형식을 확인해 주세요.');
  if (!term) errors.push('수강 기수를 골라 주세요.');
  return { errors: errors, value: { name: name, phone: phone, birth: birth, sido: sido, school: school, neis: neis, email: email, term: term } };
}
// 받을 준비(검사 값)가 아직 없으면 null을 돌려 앱스 스크립트가 예전처럼 직접 처리하게 한다
async function info(env, d) {
  const I = await getInfoCtx(env);
  if (!I || !env.KEY) return null;
  if (I.close && Date.now() > I.close) return { ok: false, error: '이수정보 입력 기간이 끝났습니다. 문의메일로 연락해 주세요.' };
  const v = validateInfo(d, I);
  if (v.errors.length) return { ok: false, error: v.errors.join('\n') };
  const x = v.value, h = await hmac(x.name + '|' + x.phone, env.KEY), ts = Date.now();
  const k = 'infoq|' + ts + '|' + crypto.randomUUID().slice(0, 8);
  await ensureInfo(env);
  const r = await env.DB.batch([
    env.DB.prepare('INSERT INTO infoq (ts, h, k, v) VALUES (?, ?, ?, ?)').bind(ts, h, k, await seal(JSON.stringify(x), k, ts, env.KEY)),
    env.DB.prepare('INSERT OR IGNORE INTO infodone (h) VALUES (?)').bind(h)
  ]);
  return { ok: true, updated: !r[1].meta.changes || !!(I.had && I.had[h]), matched: !!(I.all && I.all[h]) };
}
// 방금 낸 이수정보가 아직 시트로 옮겨지기 전이어도 내 현황에는 바로 보이게 한다
async function pendingInfo(env, h, key) {
  try {
    await ensureInfo(env);
    const r = await env.DB.prepare('SELECT ts, k, v FROM infoq WHERE h = ? ORDER BY id DESC LIMIT 1').bind(h).first();
    if (!r) return null;
    const x = JSON.parse(await unseal(r.v, r.k, r.ts, env.KEY));
    return { at: kst(r.ts).date, term: x.term, sido: x.sido, school: x.school, birthMasked: String(x.birth).slice(0, 4) + '-**-**' };
  } catch (e) { return null; }
}
// ───── 게시판 글·환불 요청·셀프신청: 여기서 먼저 받는다 ─────
//  · 검사는 앱스 스크립트의 boardWrite_, submitRequest_와 같다. 받은 내용은 한 줄마다 다른 열쇠로 잠가 subq에 담는다
//  · 앱스 스크립트가 가져가 시트에 옮기기 전에도 글 목록·글 보기·내 현황에는 바로 보이게 덧입힌다
const maskName = n => { n = cleanStr(n); if (n.length <= 1) return n; if (n.length === 2) return n[0] + '*'; return n[0] + new Array(n.length - 1).join('*') + n[n.length - 1]; };
async function subPut(env, kind, no, x) {
  const h = await hmac(x.name.replace(/\s/g, '') + '|' + x.phone, env.KEY), ts = Date.now(), k = 'subq|' + ts + '|' + crypto.randomUUID().slice(0, 8);
  await env.DB.prepare('INSERT INTO subq (ts, h, kind, no, k, v) VALUES (?, ?, ?, ?, ?, ?)').bind(ts, h, kind, no, k, await seal(JSON.stringify(x), k, ts, env.KEY)).run();
  return h;
}
async function boardWrite(env, d) {
  const I = await getInfoCtx(env);
  if (!I || !I.seq || !env.KEY) return null;
  const board = d.board === '환불요청' ? '환불요청' : 'Q&A';
  const name = cleanStr(d.name).replace(/\s/g, ''), phone = normPhone(d.phone);
  let title = cleanStr(d.title).slice(0, 80), content = cleanStr(d.content).slice(0, 2000);
  const reason = cleanStr(d.reason), email = cleanStr(d.email), errs = [];
  if (!name || name.length < 2) errs.push('성명을 입력해 주세요.');
  if (!phone) errs.push('휴대폰 번호를 010-0000-0000 형식으로 입력해 주세요.');
  if (board === 'Q&A' && !title) errs.push('제목을 입력해 주세요.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.push('이메일 형식을 확인해 주세요.');
  if (board === '환불요청' && !email) errs.push('환불 완료 안내를 받을 이메일을 입력해 주세요.');
  if (board === '환불요청') {
    if ((I.reasons || []).indexOf(reason) < 0) errs.push('환불 사유를 골라 주세요.');
    if (content.length < 10) errs.push('환불 사유를 10자 이상 적어 주세요.');
    if (d.agree !== true) errs.push('처리 기간 안내를 확인했다고 체크해 주세요.');
    const bank = cleanStr(d.bank).slice(0, 20), acct = cleanStr(d.acct).replace(/[^0-9-]/g, '').slice(0, 30), holder = cleanStr(d.holder).slice(0, 20);
    if (!bank || acct.replace(/-/g, '').length < 8 || !holder) errs.push('환불받을 계좌(은행, 계좌번호, 예금주)를 적어 주세요.');
    else content += '\n\n[환불 계좌] ' + bank + ' ' + acct + ' (예금주: ' + holder + ')';
    title = '환불 요청';
  } else if (content.length < 5) errs.push('내용을 5자 이상 적어 주세요.');
  if (errs.length) return { ok: false, error: errs.join('\n') };
  await ensureInfo(env);
  // 글번호: 시트에 있는 글 수(앱스 스크립트가 알려 준 값)와 여기서 매긴 마지막 번호 중 큰 쪽의 다음 번호
  const sk = board === '환불요청' ? 'F' : 'Q', base = (Number(I.seq[sk]) || 0) + 1;
  const r = await env.DB.prepare('INSERT INTO seq (k, n) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET n = MAX(n + 1, excluded.n) RETURNING n').bind(sk, base).first();
  const no = sk + ('000' + r.n).slice(-4);
  const h = await subPut(env, 'board', no, { board: board, title: title, content: content, name: name, phone: phone, term: cleanStr(d.term), pub: board === 'Q&A' && d.public === true, reason: board === '환불요청' ? reason : '', email: email });
  return { ok: true, no: no, matched: !!(I.all && I.all[h]) };
}
async function request(env, d) {
  const I = await getInfoCtx(env);
  if (!I || !I.seq || !env.KEY) return null;
  if (I.reqClose && Date.now() > I.reqClose) return { ok: false, error: '셀프 신청 기간이 끝났습니다. 문의메일로 연락해 주세요.' };
  const type = cleanStr(d.type), name = cleanStr(d.name), phone = normPhone(d.phone), errs = [];
  if (type === '기수변경') return { ok: false, error: '2027년에는 기수 변경을 받지 않아요. 신청한 기수 그대로 참여하시거나, 어려우면 Q&A·환불 > 환불 요청으로 취소해 주세요.' };
  if (type === '수강취소') return { ok: false, error: '수강 취소는 Q&A·환불 > 환불 요청에서 접수해 주세요.' };
  if (['현금영수증 수정', '기타 문의'].indexOf(type) < 0) errs.push('신청 유형을 골라 주세요.');
  if (!name) errs.push('성명을 입력해 주세요.');
  if (!phone) errs.push('휴대폰 번호를 010-0000-0000 형식으로 입력해 주세요.');
  if (type === '현금영수증 수정' && !cleanStr(d.receipt)) errs.push('현금영수증 번호를 입력해 주세요.');
  if (errs.length) return { ok: false, error: errs.join('\n') };
  await ensureInfo(env);
  const no = 'R' + kst(Date.now()).date.slice(5).replace('-', '') + '-' + Math.floor(1000 + Math.random() * 9000);
  // 명단은 띄어쓰기를 뺀 이름으로 찾는다(앱스 스크립트의 findApplicant_와 같게)
  const hAll = await hmac(name.replace(/\s/g, '') + '|' + phone, env.KEY);
  await subPut(env, 'request', no, { type: type, name: name, phone: phone, fromTerm: cleanStr(d.fromTerm), receipt: cleanStr(d.receipt), memo: cleanStr(d.memo) });
  return { ok: true, no: no, matched: !!(I.all && I.all[hAll]) };
}
async function subDone(env) { const r = await kvGet(env, 'subDone'); return r ? Number(r.v) || 0 : 0; }
async function subOpen(env, r) { const x = JSON.parse(await unseal(r.v, r.k, r.ts, env.KEY)); x.no = r.no; x.ts = r.ts; x.kind = r.kind; return x; }
// 내 현황: 아직 묶음에 없는 내 글·요청을 덧입힌다
async function pendingSubs(env, o, name, phone) {
  try {
    await ensureInfo(env);
    const hs = [await hmac(name + '|' + phone, env.KEY)];
    const q = await env.DB.prepare('SELECT ts, kind, no, k, v FROM subq WHERE h = ? ORDER BY id LIMIT 50').bind(hs[0]).all();
    for (const r of q.results) {
      const x = await subOpen(env, r), at = kst(r.ts).date;
      if (r.kind === 'request') { o.requests = o.requests || []; if (!o.requests.some(y => y.no === r.no)) o.requests.push({ no: r.no, type: x.type, at: at, state: '접수', memo: '' }); }
      else { o.posts = o.posts || []; if (!o.posts.some(y => y.no === r.no)) o.posts.push({ no: r.no, board: x.board, title: x.title, at: at, state: '접수', answered: false }); }
    }
  } catch (e) {}
  return o;
}
// 글 목록: 아직 시트로 옮겨지지 않은 글을 맨 위에 덧붙인다
async function boardListAdd(env, d, res) {
  try {
    const o = JSON.parse(res);
    if (!o || !o.ok || !o.items) return res;
    await ensureInfo(env);
    const q = await env.DB.prepare("SELECT ts, kind, no, k, v FROM subq WHERE kind = 'board' AND (id > ? OR ts > ?) ORDER BY id LIMIT 100").bind(await subDone(env), Date.now() - 120000).all();
    if (!q.results.length) return res;
    const board = d.board === '환불요청' ? '환불요청' : 'Q&A';
    for (const r of q.results) {
      const x = await subOpen(env, r);
      if (x.board !== board || o.items.some(y => y.no === r.no)) continue;
      o.items.unshift({ no: r.no, title: board === '환불요청' ? '환불 요청' : (x.pub ? x.title : '비공개 문의'), pub: !!x.pub, author: maskName(x.name), at: kst(r.ts).date, state: '접수', answered: false });
    }
    return JSON.stringify(o);
  } catch (e) { return res; }
}
// 글 보기: 아직 시트로 옮겨지지 않은 글은 여기서 답한다(본인 확인은 앱스 스크립트와 같다)
async function boardViewPending(env, d) {
  const no = cleanStr(d.no);
  if (!no || !env.KEY) return null;
  await ensureInfo(env);
  const r = await env.DB.prepare("SELECT id, ts, kind, no, k, v FROM subq WHERE no = ? AND kind = 'board' ORDER BY id DESC LIMIT 1").bind(no).first();
  if (!r || r.id <= await subDone(env)) return null;
  const x = await subOpen(env, r);
  if (!x.pub) {
    const name = cleanStr(d.name).replace(/\s/g, ''), phone = normPhone(d.phone);
    if (!name || !phone) return { ok: false, needAuth: true, error: '본인 글만 볼 수 있어요. 작성할 때 쓴 이름과 휴대폰 번호를 넣어 주세요.' };
    if (x.name !== name || x.phone !== phone) return { ok: false, needAuth: true, error: '작성자 정보와 맞지 않아요. 작성할 때 쓴 이름과 휴대폰 번호를 확인해 주세요.' };
  }
  const t = kst(r.ts);
  return { ok: true, no: r.no, board: x.board, title: x.title, content: x.content, reason: x.reason, state: '접수', answer: '', answeredAt: '', at: t.date + ' ' + t.hm, author: maskName(x.name), pub: !!x.pub };
}
// 틀린 조회를 같은 접속지에서 10분에 30번 넘게 하면 그 10분 동안은 조회를 받지 않는다(접속지는 알아볼 수 없게 바꿔서만 적는다)
const FAIL_MAX = 30;
async function failKey(req, env) {
  const ip = req.headers.get('CF-Connecting-IP') || '';
  if (!ip || !env.KEY) return '';
  return await hmac('ip|' + ip + '|' + Math.floor(Date.now() / 600000), env.KEY);
}
async function failBlocked(env, fk) {
  if (!fk) return false;
  try { await ensureInfo(env); const r = await env.DB.prepare('SELECT n FROM fails WHERE k = ?').bind(fk).first(); return !!r && r.n >= FAIL_MAX; } catch (e) { return false; }
}
async function failAdd(env, fk) {
  if (!fk) return;
  await ensureInfo(env);
  await env.DB.prepare('INSERT INTO fails (k, n, at) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1').bind(fk, Date.now()).run();
  if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM fails WHERE at < ?').bind(Date.now() - 3600000).run();
}

const WAIT = ['예정', '미입실', '수강 중', '퇴실'];
// 내 현황: 받아 둔 묶음이 없거나, 본인이 방금 무언가 제출해서 묶음이 낡았으면 null(앱스 스크립트가 직접 답한다)
async function status(env, d) {
  const name = String(d.name == null ? '' : d.name).trim().replace(/\s/g, ''), phone = normPhone(d.phone);
  if (!name || !phone) return null;
  const key = name + '|' + phone, h = await hmac(key, env.KEY);
  const row = await env.DB.prepare('SELECT v, gen, stale FROM status WHERE h = ?').bind(h).first();
  if (!row) return null;
  if (row.stale && row.gen <= row.stale && Date.now() - row.stale < 600000) return null;
  const o = JSON.parse(await unseal(row.v, key, row.gen, env.KEY));
  // 방금 누른 출석·퇴실은 아직 묶음에 없을 수 있으니 오늘 기록을 덧입힌다
  const today = kst(Date.now()).date, day = o.attendance && (o.attendance.days || []).filter(x => x.date === today)[0];
  if (day && WAIT.indexOf(day.status) >= 0) {
    const r = await env.DB.prepare("SELECT MIN(CASE WHEN kind = 'in' THEN ts END) AS i, MAX(CASE WHEN kind = 'out' THEN ts END) AS o FROM attend WHERE h = ? AND date = ?").bind(h, today).first();
    if (r && r.i && (!day.in || kst(r.i).hm < day.in)) day.in = kst(r.i).hm;
    if (r && r.o && (!day.out || kst(r.o).hm > day.out)) day.out = kst(r.o).hm;
    if (day.in) day.status = day.out ? '퇴실' : '수강 중';
  }
  const pend = await pendingInfo(env, h, key);
  if (pend) { if (o.applicant && o.applicant.term) pend.term = o.applicant.term; o.info = pend; }
  await pendingSubs(env, o, name, phone);
  if (o.certificate) {
    let as = mem.assets;
    if (!as || Date.now() - as.read > 60000) { const r = await kvGet(env, 'assets'); as = mem.assets = { v: r ? JSON.parse(r.v) : {}, read: Date.now() }; }
    o.certificate.seal = as.v.seal || ''; o.certificate.logo = as.v.logo || '';
  }
  return o;
}
const READS = ['status', 'boardList', 'boardView', 'materials'];
// 본인이 무언가 제출하면(이수정보·셀프 신청·글쓰기·테스트 출석 등) 새 묶음이 올 때까지 내 현황은 앱스 스크립트가 직접 답하게 표시한다
async function markStale(env, d) {
  const name = String(d.name == null ? '' : d.name).trim().replace(/\s/g, ''), phone = normPhone(d.phone);
  if (!name || !phone) return;
  await env.DB.prepare('UPDATE status SET stale = ? WHERE h = ?').bind(Date.now(), await hmac(name + '|' + phone, env.KEY)).run();
}
const toGas = body => fetch(GAS, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body, redirect: 'follow' }).then(r => r.text());

// ───── 읽기만 하는 요청 담아 두기: 연수자료(기수별), 글 목록(게시판별), 강사 사진 ─────
//  · 담아 둔 것이 있으면 바로 답하고, 낡았으면 먼저 표시를 바꾼 한 곳만 뒤에서 구글 쪽을 다시 읽는다(안내와 같은 방식)
//  · 연수자료는 입금이 확인된 명단에 있는 사람에게만 여기서 답한다. 그 밖의 사람은 앱스 스크립트가 직접 판단한다
const TTL = { materials: 60000, boardList: 20000, people: 600000, boardView: 30000 };
const okJson = t => { try { return JSON.parse(t).ok === true; } catch (e) { return false; } };
// 담아 둬도 되는 답인지. 글 보기는 누구나 볼 수 있는 공개 글만 담는다(본인만 보는 글은 늘 구글 쪽에서 본인 확인)
const keep = (k, t) => { try { const o = JSON.parse(t); return o.ok === true && (k.indexOf('bv|') !== 0 || o.pub === true); } catch (e) { return false; } };
const isJson = t => { try { JSON.parse(t); return true; } catch (e) { return false; } };
async function cachePut(env, k, v) {
  if (v.length > 1800000) return;
  const at = Date.now();   // 여기 적은 시각과 기억해 둔 시각이 같아야 다음에 '내가 새로 읽겠다'는 표시가 먹는다
  await kvPut(env, k, v, at);
  mem[k] = { v: v, at: at, read: at };
}
async function cached(env, ctx, k, ttl, body) {
  let c = mem[k];
  if (!c || Date.now() - c.read > 10000) {
    const r = await kvGet(env, k);
    c = r && r.v ? (mem[k] = { v: r.v, at: r.at, read: Date.now() }) : null;
  }
  if (!c) return null;
  const age = Date.now() - c.at;
  if (age > ttl) {
    const old = c.at; c.at = Date.now();
    const again = async () => {
      const m = await env.DB.prepare('UPDATE kv SET at = ? WHERE k = ? AND at = ?').bind(Date.now(), k, old).run();
      if (!m.meta.changes) return null;
      try {
        const t = await toGas(body);
        if (keep(k, t)) { await cachePut(env, k, t); return t; }
        if (k.indexOf('bv|') === 0 && isJson(t)) { await env.DB.prepare('DELETE FROM kv WHERE k = ?').bind(k).run(); delete mem[k]; return t; }   // 비공개로 바뀌었거나 지워진 글은 담아 둔 것을 버린다
      } catch (e) {}
      return null;
    };
    // 한참 아무도 안 본 글은 그사이 답변이 달렸을 수 있으니, 낡은 것을 주지 않고 새로 읽어서 답한다(몰려도 새로 읽는 곳은 하나)
    if (k.indexOf('bv|') === 0 && age > 120000) { const t = await again(); if (t) return t; }
    else ctx.waitUntil(again());
  }
  return c.v;
}
// 담아 둔 것이 아직 없을 때 한꺼번에 몰리면, 먼저 자리를 잡은 한 곳만 구글 쪽을 읽고 나머지는 그 답을 잠깐(길어야 6초) 기다린다
async function coldWait(env, k) {
  const now = Date.now();
  let m = await env.DB.prepare("INSERT OR IGNORE INTO kv (k, v, at) VALUES (?, '', ?)").bind(k, now).run();
  if (!m.meta.changes) m = await env.DB.prepare("UPDATE kv SET at = ? WHERE k = ? AND v = '' AND at < ?").bind(now, k, now - 30000).run();
  if (m.meta.changes) return null;
  for (let i = 0; i < 20; i++) {
    await new Promise(ok => setTimeout(ok, 300));
    const r = await kvGet(env, k);
    if (!r) return null;
    if (r.v) return r.v;
  }
  return null;
}
// 무엇을 어느 이름으로 담아 둘지. 담아 두지 않는 요청은 null
async function cacheOf(env, p) {
  if (p.action === 'boardList') { const b = p.data && p.data.board === '환불요청' ? '환불요청' : 'Q&A'; return { k: 'bl|' + b, body: JSON.stringify({ action: 'boardList', data: { board: b } }) }; }
  if (p.action === 'people') return { k: 'people', body: '{"action":"people"}' };
  if (p.action === 'boardView') { const no = cleanStr(p.data && p.data.no); if (/^[A-Za-z0-9-]{1,20}$/.test(no)) return { k: 'bv|' + no, body: JSON.stringify({ action: 'boardView', data: { no: no } }), own: true }; }
  if (p.action === 'materials' && env.KEY) {
    const d = p.data || {}, name = cleanStr(d.name).replace(/\s/g, ''), phone = normPhone(d.phone), c = await getCtx(env);
    const term = name && phone && c ? c.people[await hmac(name + '|' + phone, env.KEY)] : '';
    if (term) return { k: 'mat|' + term, body: JSON.stringify(p) };
  }
  return null;
}

// ───── 이용 횟수: 날짜·기능별 숫자만 센다(이름·번호·접속지는 적지 않는다) ─────
//  · 몰릴 때 쓰기가 밀리지 않도록 3초씩 모아서 한 번에 적는다
const ACTS = ['attend', 'info', 'boardWrite', 'request', 'boardView', 'boardList', 'status', 'materials', 'materialUpload'];
const LOGS = ['cert', 'enroll', 'bot', 'faq'];
function count(env, ctx, a) {
  const c = mem.cnt = mem.cnt || {};
  c[a] = (c[a] || 0) + 1;
  if (mem.cntBusy) return;
  mem.cntBusy = true;
  // 3초 동안 들어온 것을 모아 한 번에 적는다(몰린 뒤 조용해져도 빠뜨리지 않게, 기다렸다가 적는 일을 이 요청이 맡는다)
  ctx.waitUntil((async () => {
    await new Promise(ok => setTimeout(ok, 3000));
    const day = kst(Date.now()).date, now = mem.cnt; mem.cnt = {}; mem.cntBusy = false;
    if (!mem.usageReady) { await env.DB.prepare('CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, a TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, a))').run(); mem.usageReady = true; }
    const up = env.DB.prepare('INSERT INTO usage (day, a, n) VALUES (?, ?, ?) ON CONFLICT(day, a) DO UPDATE SET n = n + excluded.n');
    await env.DB.batch(Object.keys(now).map(k => up.bind(day, k, now[k])));
  })().catch(() => { mem.cntBusy = false; }));
}

// 앱스 스크립트의 attend_와 같은 판단. 명단에 없거나 입금 전·대기·테스트 계정이면 null을 돌려 앱스 스크립트가 직접 처리하게 한다
async function attend(env, d) {
  const name = String(d.name == null ? '' : d.name).trim().replace(/\s/g, ''), phone = normPhone(d.phone), kind = d.kind === 'out' ? 'out' : 'in';
  const c = await getCtx(env);
  if (!c) return null;
  const ts = Date.now(), now = kst(ts);
  if (c.test && name.indexOf('부하테스트') === 0) {
    await env.DB.prepare('INSERT INTO attend (ts, term, date, kind, h, memo) VALUES (?, ?, ?, ?, ?, ?)').bind(ts, '부하테스트', now.date, 'lt-' + kind, 'LT' + ts + Math.random(), name).run();
    return { ok: true, kind: kind, time: now.hm, loadtest: true };
  }
  if (!name || !phone) return null;
  const h = await hmac(name + '|' + phone, env.KEY), term = c.people[h];
  if (!term) return null;
  const days = c.days[term] || [];
  let day = days.filter(x => x.date === now.date)[0];
  if (!day && c.test && days.length) day = { date: now.date, start: days[0].start, end: days[0].end, hours: days[0].hours, test: true };
  if (!day) {
    const next = days.filter(x => x.date > now.date)[0];
    return { ok: false, error: '오늘은 ' + term + ' 연수일이 아니에요.' + (next ? '\n다음 연수일: ' + next.date + '(' + next.dow + ') ' + next.startHm : '') };
  }
  if (!day.test) {
    if (kind === 'in') {
      if (now.min < day.start - c.before) return { ok: false, error: '출석체크는 ' + hmStr(day.start - c.before) + '부터 할 수 있어요.' };
      if (now.min > day.end) return { ok: false, error: '오늘 연수는 ' + hmStr(day.end) + '에 끝났어요. 출결 문의는 Q&A 게시판에 남겨 주세요.' };
    } else {
      if (now.min < day.start) return { ok: false, error: '퇴실체크는 연수가 시작된 뒤에 할 수 있어요.' };
      if (now.min > day.end + 120) return { ok: false, error: '퇴실체크 시간이 지났어요. Q&A 게시판에 남겨 주시면 확인해 드릴게요.' };
    }
  }
  const memo = day.test ? '테스트' : '';
  let time = now.hm, again = false;
  if (kind === 'in') {
    // 같은 사람이 연달아 누르거나 다시 들어와도 입실은 첫 기록 하나만 남긴다
    const r = await env.DB.prepare('INSERT OR IGNORE INTO attend (ts, term, date, kind, h, memo) VALUES (?, ?, ?, ?, ?, ?)').bind(ts, term, now.date, 'in', h, memo).run();
    if (!r.meta.changes) {
      const first = await env.DB.prepare("SELECT ts FROM attend WHERE h = ? AND date = ? AND kind = 'in'").bind(h, now.date).first();
      if (first) { time = kst(first.ts).hm; again = true; }
    }
  } else {
    await env.DB.prepare('INSERT INTO attend (ts, term, date, kind, h, memo) VALUES (?, ?, ?, ?, ?, ?)').bind(ts, term, now.date, 'out', h, memo).run();
  }
  const out = { ok: true, kind: kind, time: time, term: term, date: now.date, start: hmStr(day.start), end: hmStr(day.end), test: !!day.test, again: again };
  if (kind === 'in') { const m = /(\d{1,2}):(\d{2})/.exec(time); out.zoom = c.zoom[term] || ''; out.late = Math.max(0, (+m[1]) * 60 + (+m[2]) - day.start); }
  return out;
}

// ───── 카카오톡 채널 챗봇(스킬) ─────
//  · 채널로 들어온 질문을 사이트 쿼카 도우미와 같은 방식으로 FAQ에서 찾아 바로 답한다(답은 FAQ 시트 내용 그대로)
//  · 못 찾은 질문은 지어내지 않고 Q&A 게시판을 안내하고, 운영자 페이지 '카카오 채널'에 남긴다
//  · 카카오 사용자 키는 저장하지 않는다(같은 사람의 질문을 묶어 보기 위한 짧은 암호화 값만)
const SITE = 'https://snu27.dumokquoka.com';
const KK_ROUTES = [[/셀프 신청|현금영수증 수정/, '/#/request', '셀프 신청'], [/환불 요청/, '/#/refund', '환불 요청'], [/Q&A/, '/#/qna', 'Q&A 게시판'], [/내 현황/, '/#/status', '내 현황 조회'], [/출석체크/, '/#/attend', '출석체크'], [/연수자료/, '/#/materials', '연수자료'], [/이수정보/, '/#/info', '이수정보 입력'], [/일정·시간표/, '/#/schedule', '일정·시간표'], [/접속 안내/, '/#/access', '접속 안내']];
const KK_CHIPS = ['납입증명서가 필요해요', '환불은 언제 돼요?', '출석은 어떻게 해요?', '이수증은 어디서 받아요?', '입금은 어떻게 해요?'];
const KK_SB = '어디 디서 어떻 떻게 나요 하나 있나 싶어 해요 돼요 되나 하면 는데 에서 으로 할수 수있 언제'.split(' ');
const KK_STOP = '요나있수어해게는은이가을를에도할하좀돼되고면데서와과의로까지어떻게뭐예언제디서받보싶';
// 질문 끝에 붙는 부탁·물음 말투("알려주세요", "가능한가요")는 뜻이 없으니 먼저 걷어 낸다
const KK_ASK = /(좀\s*)?(알려\s*주(세요|실\s*수\s*있(나요|을까요))|알려\s*줘요?|알고\s*싶(어요|습니다)|궁금(해요|합니다)|문의\s*(드려요|드립니다|합니다)|부탁\s*(드려요|드립니다)|해\s*주세요|주세요|인가요|일까요|(할|될)\s*수\s*있(나요|을까요)|가능(한가요|할까요|해요)|뭐예요|뭔가요)/g;
// 어느 질문에나 붙는 낱말은 키워드 가산점을 주지 않는다
const KK_GENERIC = '어디 언제 어떻게 방법 확인 안 못 다른 또 꼭 시간 번호 이름 했는데 어디서 연수'.split(' ');
const kkNorm = s => String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
const kkGrams = s => { const n = kkNorm(s), g = {}; for (let i = 0; i < n.length - 1; i++) { const k = n.substr(i, 2); if (KK_SB.indexOf(k) < 0) g[k] = 1; } return g; };
const kkSylls = s => { const g = {}; kkNorm(s).split('').forEach(c => { if (KK_STOP.indexOf(c) < 0) g[c] = 1; }); return g; };
// 사이트 쿼카 도우미(assets/app.js botSearch)와 같은 방식. 한쪽을 고치면 다른 쪽도 같이 고친다
function kkSearch(faq, q0) {
  const q = String(q0 || '').replace(KK_ASK, ' ');
  const qg = Object.keys(kkGrams(q)), qs = Object.keys(kkSylls(q)), qn = kkNorm(q);
  if (!qg.length && !qs.length) return [];
  return (faq || []).map(f => {
    const t = f.q + ' ' + (f.kw || '') + ' ' + f.cat, tg = kkGrams(t), ts = kkSylls(t), ag = kkGrams(f.a);
    let h = 0, ah = 0, sh = 0;
    qg.forEach(k => { if (tg[k]) h++; else if (ag[k]) ah++; });
    qs.forEach(c => { if (ts[c]) sh++; });
    let hits = String(f.kw || '').split(/\s+/).filter(k => k.length > 1 && KK_GENERIC.indexOf(k) < 0 && qn.indexOf(kkNorm(k)) >= 0);
    hits = hits.filter(k => !hits.some(o => o !== k && o.indexOf(k) >= 0));   // '현금영수증'이 맞았으면 그 안의 '영수증'은 또 세지 않는다
    const kwb = hits.reduce((n, k) => n + (kkNorm(k).length >= 4 ? 1.5 : 1), 0);
    return { f: f, k: hits.length, s: (qg.length ? (h + 0.25 * ah) / qg.length : 0) * 0.6 + (qs.length ? sh / qs.length : 0) * 0.4 + 0.3 * kwb };
  }).filter(x => x.s >= (x.k ? 0.5 : 0.72)).sort((a, b) => b.s - a.s);   // 키워드가 하나도 안 맞으면 더 엄격하게
}
const kkChip = q => ({ action: 'message', label: q.length > 14 ? q.slice(0, 13) + '…' : q, messageText: q });
const kkOut = (text, chips) => ({ version: '2.0', template: { outputs: [{ simpleText: { text: text.slice(0, 1000) } }], quickReplies: chips.slice(0, 5).map(kkChip) } });
function kkAnswer(faq, q) {
  if (!q || /^(안녕|안녕하세요|하이|시작|처음으로|도움말|메뉴)[\s!.~?]*$/.test(q)) {
    return { hit: '-', s: 0, out: kkOut('안녕하세요, 연구하는 교사되기 2027 쿼카 도우미예요 : )\n입금, 환불, 출석, 이수처럼 자주 묻는 것은 바로 답해 드려요.\n\n내 입금 상태처럼 개인 기록 확인이 필요한 일은 연수 사이트에서 볼 수 있어요.\n' + SITE, KK_CHIPS) };
  }
  const r = kkSearch(faq, q);
  if (!r.length) {
    // 챗봇하고만 나눈 대화는 채널 관리자센터에 채팅방이 생기지 않아 사람이 답할 수 없다. 직접 상담 버튼을 눌러야 방이 열린다
    return { hit: '', s: 0, out: { version: '2.0', template: { outputs: [{ textCard: { description: '이건 제가 정확히 모르는 질문이에요. 잘못 안내하면 안 되니까 운영팀에 전달해 둘게요.\n\n아래 버튼을 누르고 한 번 더 남겨 주시면 햇살팀장님이 확인하고 직접 답해 드려요.', buttons: [{ label: '햇살팀장님께 직접 묻기', action: 'operator' }, { label: 'Q&A 게시판에 남기기', action: 'webLink', webLinkUrl: SITE + '/#/qna' }] } }], quickReplies: KK_CHIPS.slice(0, 5).map(kkChip) } } };
  }
  const top = r[0].f, links = [];
  KK_ROUTES.forEach(x => { if (links.length < 2 && x[0].test(top.a)) links.push('▶ ' + x[2] + ': ' + SITE + x[1]); });
  if (/(제\s|저는|저의|제가|내\s|확인\s?(해|좀)|누락|오류|틀렸|안\s?(돼|되|나와)|처리\s?해)/.test(q) && links.join('').indexOf('/#/qna') < 0) links.push('▶ 내 경우 문의하기: ' + SITE + '/#/qna');
  const tail = links.length ? '\n\n' + links.join('\n') : '';
  const head = '[' + top.q + ']\n';
  let body = String(top.a);
  if (head.length + body.length + tail.length > 1000) body = body.slice(0, 1000 - head.length - tail.length - 1) + '…';
  const more = r.slice(1, 4).map(x => x.f.q);
  return { hit: top.q, s: Math.round(r[0].s * 100) / 100, out: kkOut(head + body + tail, more.length ? more : KK_CHIPS.slice(0, 3)) };
}
async function kkTable(env) {
  if (mem.kk) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS kakao (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, u TEXT NOT NULL, q TEXT NOT NULL, hit TEXT NOT NULL, s REAL NOT NULL, done INTEGER NOT NULL DEFAULT 0)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS kreply (u TEXT PRIMARY KEY, text TEXT NOT NULL, ts INTEGER NOT NULL, sent INTEGER NOT NULL DEFAULT 0)').run();
  mem.kk = 1;
}
async function kakao(req, env, ctx) {
  let p = {}; try { p = await req.json(); } catch (e) {}
  const ur = p.userRequest || {}, q = String(ur.utterance || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  let faq = []; try { faq = JSON.parse(await content(env, ctx)).faq || []; } catch (e) {}
  const a = kkAnswer(faq, q);
  const u = (ur.user && ur.user.id && env.KEY) ? (await hmac('kakao|' + ur.user.id, env.KEY)).slice(0, 6) : '';
  // 운영자가 나중에 써 둔 답장이 있으면, 그분이 다시 말을 걸었을 때 맨 앞에 붙여 전한다(카카오는 먼저 보내는 길을 주지 않는다)
  if (u) try {
    await kkTable(env);
    const r = await env.DB.prepare('SELECT text FROM kreply WHERE u = ? AND sent = 0').bind(u).first();
    if (r && r.text) {
      await env.DB.prepare('UPDATE kreply SET sent = ? WHERE u = ? AND sent = 0').bind(Date.now(), u).run();
      a.out.template.outputs.unshift({ simpleText: { text: ('지난번 문의에 햇살팀장님이 남긴 답장이에요 : )\n\n' + r.text).slice(0, 1000) } });
    }
  } catch (e) {}
  if (q && a.hit !== '-') ctx.waitUntil((async () => {
    await kkTable(env);
    await env.DB.prepare('INSERT INTO kakao (ts, u, q, hit, s) VALUES (?, ?, ?, ?, ?)').bind(Date.now(), u, q, a.hit, a.s).run();
    await env.DB.prepare('DELETE FROM kakao WHERE id <= (SELECT MAX(id) FROM kakao) - 3000').run();
  })().catch(() => {}));
  return reply(a.out);
}
// 운영자 페이지용(열쇠 필요): 들어온 질문 목록, 확인 표시
async function kakaoLog(env, p) {
  await kkTable(env);
  const ids = (p.done || []).map(Number).filter(Boolean);
  for (let i = 0; i < ids.length; i += 50) await env.DB.batch(ids.slice(i, i + 50).map(id => env.DB.prepare('UPDATE kakao SET done = ? WHERE id = ?').bind(p.undo ? 0 : 1, id)));
  const rp = p.reply || null;
  if (rp && /^[0-9a-f]{6}$/.test(String(rp.u || ''))) {
    const text = String(rp.text || '').trim().slice(0, 900);
    if (text) await env.DB.prepare('INSERT INTO kreply (u, text, ts, sent) VALUES (?, ?, ?, 0) ON CONFLICT(u) DO UPDATE SET text = excluded.text, ts = excluded.ts, sent = 0').bind(rp.u, text, Date.now()).run();
    else await env.DB.prepare('DELETE FROM kreply WHERE u = ?').bind(rp.u).run();
  }
  const replies = await env.DB.prepare('SELECT u, text, ts, sent FROM kreply').all();
  const rows = await env.DB.prepare('SELECT id, ts, u, q, hit, s, done FROM kakao ORDER BY id DESC LIMIT 300').all();
  const n = await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN hit = '' THEN 1 ELSE 0 END) AS miss, SUM(CASE WHEN hit = '' AND done = 0 THEN 1 ELSE 0 END) AS open, MAX(CASE WHEN hit = '' THEN id ELSE 0 END) AS lastMiss FROM kakao").first();
  return { ok: true, rows: rows.results, replies: replies.results, total: n.total || 0, miss: n.miss || 0, open: n.open || 0, lastMiss: n.lastMiss || 0 };
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    try {
      // 앱스 스크립트 전용(열쇠 필요): 명단 올리기, 출석 줄 가져가기
      if (url.pathname === '/push' || url.pathname === '/pull' || url.pathname === '/pullinfo' || url.pathname === '/pullsub' || url.pathname === '/kakao/log' || url.pathname === '/stats') {
        if (!env.KEY || req.headers.get('X-Key') !== env.KEY) return reply({ ok: false, error: 'forbidden' }, 403);
        const p = await req.json();
        if (url.pathname === '/push') {
          if (p.ctx) { await kvPut(env, 'ctx', JSON.stringify(p.ctx)); delete mem.ctx; }
          if (p.info) { await kvPut(env, 'infoctx', JSON.stringify(p.info)); delete mem.infoctx; }
          if (p.stale) await env.DB.prepare("UPDATE kv SET at = 0 WHERE k = 'content'").run();
          if (p.status) {
            const hs = Object.keys(p.status), up = env.DB.prepare('INSERT INTO status (h, v, gen, stale) VALUES (?, ?, ?, 0) ON CONFLICT(h) DO UPDATE SET v = excluded.v, gen = excluded.gen');
            for (let i = 0; i < hs.length; i += 50) await env.DB.batch(hs.slice(i, i + 50).map(h => up.bind(h, p.status[h], p.gen)));
            const del = env.DB.prepare('DELETE FROM status WHERE h = ?'), gone = p.gone || [];
            for (let i = 0; i < gone.length; i += 50) await env.DB.batch(gone.slice(i, i + 50).map(h => del.bind(h)));
            if (p.full) await env.DB.prepare('DELETE FROM status WHERE gen < ?').bind(p.gen).run();
          }
          // 이 묶음은 gen 시각의 시트를 읽어 만든 것이라, 그보다 먼저 제출한 사람은 다시 여기서 답해도 된다
          if (p.gen) await env.DB.prepare('UPDATE status SET stale = 0 WHERE stale > 0 AND stale < ?').bind(p.gen - 2000).run();
          // 시트로 옮겨졌고 새 내 현황 묶음에도 담긴 이수정보 줄은 여기서 지운다
          if (p.gen && p.status) {
            try { await ensureInfo(env); const dn = await kvGet(env, 'infoDone'); if (dn) await env.DB.prepare('DELETE FROM infoq WHERE id <= ? AND ts < ?').bind(Number(dn.v) || 0, p.gen - 2000).run(); } catch (e) {}
            try { const sd = await subDone(env); if (sd) await env.DB.prepare('DELETE FROM subq WHERE id <= ? AND ts < ?').bind(sd, p.gen - 2000).run(); } catch (e) {}
          }
          if (p.assets) { await kvPut(env, 'assets', p.assets); delete mem.assets; }
          return reply({ ok: true });
        }
        if (url.pathname === '/kakao/log') return reply(await kakaoLog(env, p));
        if (url.pathname === '/stats') {
          let rows = [];
          try { rows = (await env.DB.prepare('SELECT day, a, n FROM usage WHERE day >= ? ORDER BY day, a').bind(cleanStr(p.since) || '2026-01-01').all()).results; } catch (e) {}
          return reply({ ok: true, rows: rows });
        }
        if (url.pathname === '/pullinfo') {
          // done = 시트에 옮겨 적은 마지막 줄 번호. 옮긴 지 30분이 지난 줄은 내 현황 묶음을 기다리지 않고 지운다
          await ensureInfo(env);
          const done = Number(p.done) || 0;
          if (done) {
            await kvPut(env, 'infoDone', String(done));
            await env.DB.prepare('DELETE FROM infoq WHERE id <= ? AND ts < ?').bind(done, Date.now() - 1800000).run();
          }
          const q = await env.DB.prepare('SELECT id, ts, k, v FROM infoq WHERE id > ? ORDER BY id LIMIT 300').bind(done).all();
          // 누군가 글·요청을 내서 내 현황 묶음을 새로 받아야 하면 알려 준다(앱스 스크립트가 다음 묶음을 바로 보낸다)
          const sc = await env.DB.prepare('SELECT COUNT(*) AS n FROM status WHERE stale > 0').first();
          return reply({ ok: true, rows: q.results, stale: (sc && sc.n) || 0 });
        }
        if (url.pathname === '/pullsub') {
          await ensureInfo(env);
          const done = Number(p.done) || 0;
          if (done) {
            await kvPut(env, 'subDone', String(done));
            await env.DB.prepare('DELETE FROM subq WHERE id <= ? AND ts < ?').bind(done, Date.now() - 1800000).run();
          }
          const q = await env.DB.prepare('SELECT id, ts, kind, no, k, v FROM subq WHERE id > ? ORDER BY id LIMIT 300').bind(done).all();
          return reply({ ok: true, rows: q.results });
        }
        const rows = await env.DB.prepare('SELECT id, ts, term, date, kind, h, memo FROM attend WHERE id > ? ORDER BY id LIMIT 1000').bind(Number(p.after) || 0).all();
        return reply({ ok: true, rows: rows.results });
      }
      if (url.pathname === '/kakao') return await kakao(req, env, ctx);
      if (req.method === 'GET') { count(env, ctx, 'visit'); return reply(await content(env, ctx)); }
      const body = await req.text();
      let p = {}; try { p = JSON.parse(body); } catch (e) {}
      if (p.action === 'log') { const e = cleanStr(p.data && p.data.e); if (LOGS.indexOf(e) >= 0) count(env, ctx, 'log:' + e); return reply({ ok: true }); }
      if (ACTS.indexOf(p.action) >= 0) count(env, ctx, p.action);
      if (p.action === 'attend') {
        let out = null;
        try { out = await attend(env, p.data || {}); } catch (e) { out = null; }
        if (out) return reply(out);
      }
      if (p.action === 'info') {
        let out = null;
        try { out = await info(env, p.data || {}); } catch (e) { out = null; }
        if (out) return reply(out);
      }
      if (p.action === 'boardWrite' || p.action === 'request') {
        let out = null;
        try { out = await (p.action === 'request' ? request : boardWrite)(env, p.data || {}); } catch (e) { out = null; }
        if (out) return reply(out);
      }
      if (p.action === 'boardView') {
        let out = null;
        try { out = await boardViewPending(env, p.data || {}); } catch (e) { out = null; }
        if (out) return reply(out);
      }
      let fk = '';
      if (p.action === 'status') {
        try { fk = await failKey(req, env); } catch (e) { fk = ''; }
        if (await failBlocked(env, fk)) return reply({ ok: false, error: '조회를 여러 번 틀려서 잠시 멈췄어요. 10분쯤 뒤에 다시 시도해 주세요.' });
        let st = null;
        try { st = await status(env, p.data || {}); } catch (e) { st = null; }
        if (st) return reply(st);
      }
      let ck = null, res = null;
      try { ck = await cacheOf(env, p); if (ck) res = await cached(env, ctx, ck.k, TTL[p.action], ck.body); } catch (e) { res = null; }
      if (res === null && ck) { try { res = await coldWait(env, ck.k); } catch (e) { res = null; } }
      if (res === null) {
        res = await toGas(ck && !ck.own ? ck.body : body);   // 글 보기는 본인 글일 수 있으니 받은 요청 그대로 보낸다
        if (ck) ctx.waitUntil((keep(ck.k, res) ? cachePut(env, ck.k, res) : env.DB.prepare("DELETE FROM kv WHERE k = ? AND v = ''").bind(ck.k).run()).catch(() => {}));
      }
      if (p.action === 'boardList') res = await boardListAdd(env, p.data || {}, res);
      if (p.action === 'status' && /"ok"\s*:\s*true/.test(res)) {
        try { const d0 = p.data || {}, nm = cleanStr(d0.name).replace(/\s/g, ''), ph = normPhone(d0.phone); if (nm && ph) res = JSON.stringify(await pendingSubs(env, JSON.parse(res), nm, ph)); } catch (e) {}
      }
      if (p.action === 'status' && /"ok"\s*:\s*false/.test(res) && res.indexOf('일치하는 정보가 없') >= 0) count(env, ctx, 'status:none');
      if (p.action === 'status' && fk && /"ok"\s*:\s*false/.test(res) && res.indexOf('일치하는 정보가 없') >= 0) ctx.waitUntil(failAdd(env, fk).catch(() => {}));
      if (p.action && READS.indexOf(p.action) < 0 && p.data) ctx.waitUntil(markStale(env, p.data).catch(() => {}));
      return reply(res);
    } catch (e) {
      return new Response('busy', { status: 503, headers: CORS });   // 사이트가 알아서 앱스 스크립트로 다시 보낸다
    }
  }
};
