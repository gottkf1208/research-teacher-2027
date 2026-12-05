// 문법 검사 + 대조 규칙 시험 (node tools/kien-check.js)
const fs = require('fs'), path = require('path'), root = path.dirname(__dirname);
const admin = fs.readFileSync(path.join(root, 'apps-script/Admin.html'), 'utf8');
[...admin.matchAll(/<script>([\s\S]*?)<\/script>/g)].forEach((x, i) => { new Function(x[1]); console.log('admin script', i, 'ok'); });
new Function(fs.readFileSync(path.join(root, 'kien/kien.js'), 'utf8'));
const gs = fs.readFileSync(path.join(root, 'apps-script/Kien.gs'), 'utf8');
const env = new Function('clean_', 'fmtDate_', gs + '; return { kienMatch_: kienMatch_ };')(
  v => v == null ? '' : String(v).trim(), v => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : '');
const apps = [
  { _row: 2, 성명: '김민지', 연락처: '010-1111-2222', 기수: '1기', 상태: '신청', 입금일: '' },
  { _row: 3, 성명: '김민지', 연락처: '010-3333-4444', 기수: '2기', 상태: '신청', 입금일: '' },
  { _row: 4, 성명: '박서준', 연락처: '010-0000-5521', 기수: '1기', 상태: '신청', 입금일: '' },
  { _row: 5, 성명: '이하늘', 연락처: '010-0000-7777', 기수: '1기', 상태: '신청', 입금일: '2026-12-20' },
  { _row: 6, 성명: '최바다', 연락처: '010-0000-8888', 기수: '1기', 상태: '신청', 입금일: '' },
  { _row: 7, 성명: '정가을', 연락처: '010-0000-9999', 기수: '2기', 상태: '신청', 입금일: '' }
];
const recs = [
  { date: '2026-12-21', inn: 100000, out: 0, who: '김민지2222' },      // 동명이인 + 뒷자리 → 일치
  { date: '2026-12-21', inn: 100000, out: 0, who: '김민지' },          // 동명이인, 뒷자리 없음 → 확인
  { date: '2026-12-21', inn: 90000, out: 0, who: '박서준5521' },       // 금액 다름 → 확인
  { date: '2026-12-20', inn: 100000, out: 0, who: '이하늘7777' },      // 이미 반영
  { date: '2026-12-22', inn: 100000, out: 0, who: '최바다8888' },      // 일치
  { date: '2026-12-22', inn: 100000, out: 0, who: '최바다8888' },      // 중복 → 확인
  { date: '2026-12-22', inn: 100000, out: 0, who: '종덕초행정실' },    // 명단에 없음 → 확인
  { date: '2026-12-22', inn: 0, out: 100000, who: '환불홍길동' }       // 환불 출금
];
const M = env.kienMatch_(recs, apps, 100000);
const got = { ok: M.ok.map(x => x.who + (x.already ? '(이미)' : '')), bad: M.bad.map(x => x.who + ': ' + x.why), still: M.still, refund: M.refund, sumIn: M.sumIn };
console.log(JSON.stringify(got, null, 1));
const assert = require('assert');
assert.deepStrictEqual(got.ok, ['김민지2222', '이하늘7777(이미)', '최바다8888']);
assert.strictEqual(M.bad.length, 4); assert.strictEqual(M.still, 2); assert.strictEqual(M.refund.n, 1);
// 다른 날 다시 들어온 입금(이미 확인된 사람) → 중복 의심
const M2 = env.kienMatch_([{ date: '2026-12-23', inn: 100000, out: 0, who: '이하늘7777' }], apps, 100000);
assert.ok(/중복/.test(M2.bad[0].why));
console.log('all ok');
