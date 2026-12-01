/* 강사 일정 조율 · 공통 계산 (강사 페이지, 운영자 페이지, 앱스 스크립트가 같은 코드를 쓴다)
 *  - lecs: [{ id, term, title, who, name, hours, all }]   all = 강사진 전체가 함께하는 시간(종합 질의응답)
 *  - arr:  { '1기': [[id, id], [id, id, id], [id, id, id]], '2기': ... }   날짜별 강의 순서. 시각은 13:00부터 차례로 계산
 *  - avail: { '1기:0': '00120', ... }   기수:일차 → 시간 칸 5개(13~18시). 0 가능, 1 가능하지만 어려움, 2 불가
 *  - op:   { t: 'swap', a: id, b: [id, ...] }  내 강의와 같은 길이의 강의(묶음)를 맞바꿈
 *          { t: 'pos',  a: id, i: n }          같은 날 안에서 순서만 바꿈
 *          { t: 'day',  term: '1기', d1: 0, d2: 1 }  두 날의 강의를 통째로 맞바꿈
 */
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
if (typeof window !== 'undefined') window.SC = schedCore_();
