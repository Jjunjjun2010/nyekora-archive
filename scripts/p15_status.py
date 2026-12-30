# -*- coding: utf-8 -*-
"""P1-5 백필 현황 집계 (메타 필드만 읽음)."""
import json, io, sys
from collections import Counter

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

ENTRIES = "data/entries.json"
entries = json.load(open(ENTRIES, encoding="utf-8"))
total = len(entries)

impl = Counter()
era = Counter()
ent = Counter()
n_rel = n_alias = n_era = n_imp = 0
missing_impl = []
for e in entries:
    ent[e.get("entityType", "-")] += 1
    impl[e.get("impl", "(blank)")] += 1
    if e.get("relations"):
        n_rel += 1
    if e.get("aliases"):
        n_alias += 1
    if e.get("era"):
        n_era += 1
        for x in e["era"]:
            era[x] += 1
    if e.get("importance"):
        n_imp += 1
    if "impl" not in e:
        missing_impl.append(e["id"])

print(f"total={total}")
print(f"entityType: {dict(ent)}")
print(f"impl: {dict(impl)}")
print(f"era filled={n_era} values={dict(era)}")
print(f"relations={n_rel} aliases={n_alias} importance={n_imp}")
print(f"missing_impl({len(missing_impl)}): {missing_impl[:20]}")

# impl 미기재 목록을 파일로 저장 (다음 배치용)
json.dump(missing_impl, open("scripts/_missing_impl.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)

# relations 없는 항목 id+제목+분야 요약
no_rel = [(e["id"], e.get("c"), e.get("entityType"), e.get("t")) for e in entries if not e.get("relations")]
json.dump(no_rel, open("scripts/_no_relations.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
no_alias = [(e["id"], e.get("entityType"), e.get("t")) for e in entries if not e.get("aliases")]
json.dump(no_alias, open("scripts/_no_aliases.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
no_era = [(e["id"], e.get("entityType"), e.get("t")) for e in entries if not e.get("era")]
json.dump(no_era, open("scripts/_no_era.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("dumped: _missing_impl/_no_relations/_no_aliases/_no_era .json")
