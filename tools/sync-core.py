#!/usr/bin/env python3
"""assets/sched-core.js의 schedCore_ 함수를 apps-script/Sched.gs 안에 그대로 넣는다. 공통 계산을 고치면 한 번 실행."""
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
core = (root / 'assets/sched-core.js').read_text(encoding='utf-8')
fn = core[core.index('function schedCore_()'):core.index("if (typeof window !== 'undefined')")].rstrip() + '\n'
gs = root / 'apps-script/Sched.gs'
text = gs.read_text(encoding='utf-8')
text = re.sub(r'/\*CORE-START\*/.*?/\*CORE-END\*/', lambda m: '/*CORE-START*/\n' + fn + '/*CORE-END*/', text, flags=re.S)
gs.write_text(text, encoding='utf-8')
print('ok', len(fn))
