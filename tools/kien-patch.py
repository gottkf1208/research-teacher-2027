# 키인컨설팅 탭을 운영자 페이지(Admin.html)에 끼워 넣고, 앱스 스크립트 편집기에 넣을 조각(kien-editor-patch.json)을 만든다
import json, os
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
p = os.path.join(root, 'apps-script', 'Admin.html')
s = open(p, encoding='utf-8').read()
blk = open(os.path.join(here, 'kien-admin-block.js'), encoding='utf-8').read()
css = """.kien-ask { margin-bottom: 10px; } .kien-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 13px; color: var(--gray-2); } .kien-meta b { color: var(--danger); }
.kien-text { margin: 10px 0 12px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15px; }
.kien-ctl { display: grid; grid-template-columns: 1fr 120px auto; gap: 8px; align-items: start; } .kien-ctl textarea { height: 62px; }
@media (max-width: 700px) { .kien-ctl { grid-template-columns: 1fr 1fr; } .kien-ctl textarea { grid-column: 1 / -1; } }
"""
pairs = [
    ["mats: renderMats, kakao: renderKakao,", "mats: renderMats, kakao: renderKakao, kien: renderKien,"],
    ["['pay', '입금 대조'], ", "['pay', '입금 대조'], ['kien', '키인컨설팅'], "],
    ["var PAY_LAST = null;\n", "var PAY_LAST = null;\n\n" + blk],
    [".pay-paste, .pay-ok { margin-top: 10px; }", css + ".pay-paste, .pay-ok { margin-top: 10px; }"],
]
if 'renderKien' not in s:
    for a, b in pairs:
        assert s.count(a) == 1, a
        s = s.replace(a, b)
    open(p, 'w', encoding='utf-8').write(s)
t = "    if (/^teacher/.test(String(body.action))) return json_(teacherApi_(body.action, body.data || {}));   // 강사 페이지 (Sched.gs)\n"
code = [[t, t + "    if (/^kien/.test(String(body.action))) return json_(kienApi_(body.action, body.data || {}));   // 키인컨설팅 페이지 (Kien.gs)\n"]]
json.dump({"code": code, "admin": pairs}, open(os.path.join(here, 'kien-editor-patch.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('ok')
