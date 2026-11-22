// 연구하는 교사되기 2027 · Cloudflare 앞단
//  · 안내·시간표·공지(content)는 여기서 바로 답한다(구글 시트는 1분마다 뒤에서 다시 읽는다)
//  · 출석체크는 여기서 받아 D1에 적고, 앱스 스크립트가 1분마다 가져가 시트에 옮긴다
//  · 명단은 이름·번호 대신 암호화한 값(HMAC)만 받는다. 이름과 번호는 저장하지 않는다
//  · 내 현황은 앱스 스크립트가 사람마다 따로 잠가서 보낸 묶음을 여기서 풀어 답한다(그 사람의 이름+번호가 있어야만 풀린다)
//  · 그 밖의 요청(게시판·자료 등)과 여기서 판단하기 애매한 것은 앱스 스크립트로 그대로 넘긴다
const GAS = 'https://script.google.com/macros/s/AKfycbyFz10xZl-ZNEJhCafs6uVA_dZWz7NE_E9RIn8fLzy4NncP9zKA3RyCMNohywviDde7nQ/exec';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const mem = {};

const reply = (body, status) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CORS) });
const kvGet = (env, k) => env.DB.prepare('SELECT v, at FROM kv WHERE k = ?').bind(k).first();
const kvPut = (env, k, v) => env.DB.prepare('INSERT INTO kv (k, v, at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, at = excluded.at').bind(k, v, Date.now()).run();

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

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    try {
      // 앱스 스크립트 전용(열쇠 필요): 명단 올리기, 출석 줄 가져가기
      if (url.pathname === '/push' || url.pathname === '/pull') {
        if (!env.KEY || req.headers.get('X-Key') !== env.KEY) return reply({ ok: false, error: 'forbidden' }, 403);
        const p = await req.json();
        if (url.pathname === '/push') {
          if (p.ctx) { await kvPut(env, 'ctx', JSON.stringify(p.ctx)); delete mem.ctx; }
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
          if (p.assets) { await kvPut(env, 'assets', p.assets); delete mem.assets; }
          return reply({ ok: true });
        }
        const rows = await env.DB.prepare('SELECT id, ts, term, date, kind, h, memo FROM attend WHERE id > ? ORDER BY id LIMIT 1000').bind(Number(p.after) || 0).all();
        return reply({ ok: true, rows: rows.results });
      }
      if (req.method === 'GET') return reply(await content(env, ctx));
      const body = await req.text();
      let p = {}; try { p = JSON.parse(body); } catch (e) {}
      if (p.action === 'attend') {
        let out = null;
        try { out = await attend(env, p.data || {}); } catch (e) { out = null; }
        if (out) return reply(out);
      }
      if (p.action === 'status') {
        let st = null;
        try { st = await status(env, p.data || {}); } catch (e) { st = null; }
        if (st) return reply(st);
      }
      const res = await toGas(body);
      if (p.action && READS.indexOf(p.action) < 0 && p.data) ctx.waitUntil(markStale(env, p.data).catch(() => {}));
      return reply(res);
    } catch (e) {
      return new Response('busy', { status: 503, headers: CORS });   // 사이트가 알아서 앱스 스크립트로 다시 보낸다
    }
  }
};
