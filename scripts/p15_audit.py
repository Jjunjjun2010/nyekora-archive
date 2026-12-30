# -*- coding: utf-8 -*-
"""두 entries.json 스냅샷을 비교해 '메타 필드' 외 차이가 없는지 검사한다.

사용법: python scripts/p15_audit.py <before.json> <after.json>
"""
import json, io, sys

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
META = {"entityType", "impl", "era", "aliases", "importance", "relations"}

before = json.load(io.open(sys.argv[1], encoding="utf-8"))
after = json.load(io.open(sys.argv[2], encoding="utf-8"))

problems = []
if len(before) != len(after):
    problems.append("항목 수 변경: %d -> %d" % (len(before), len(after)))

bmap = {e["id"]: e for e in before}
amap = {e["id"]: e for e in after}
if set(bmap) != set(amap):
    problems.append("id 집합 변경: " + str(set(bmap) ^ set(amap)))

for eid, b in bmap.items():
    a = amap.get(eid)
    if a is None:
        continue
    keys = (set(b) | set(a)) - META
    for k in sorted(keys):
        if b.get(k) != a.get(k):
            problems.append("%s: 비메타 필드 '%s' 변경!" % (eid, k))
    for m in sorted(META & (set(b) | set(a))):
        if b.get(m) != a.get(m):
            print("  [meta] %s: %s %s -> %s" % (eid, m, str(b.get(m))[:60], str(a.get(m))[:60]))

if problems:
    print("감사 실패:")
    for p in problems:
        print("  - " + p)
    sys.exit(1)
print("감사 통과: 비메타 필드 불변 (항목 %d개)" % len(before))
