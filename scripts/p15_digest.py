# -*- coding: utf-8 -*-
"""entries.json -> compact digest for P1-5 meta backfill (read-only on entries)."""
import json, io, sys

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
entries = json.load(open("data/entries.json", encoding="utf-8"))
lines = []
for e in entries:
    claim = (e.get("claim") or "").replace("\n", " ")
    digest = {
        "id": e["id"],
        "c": e.get("c"),
        "s": e.get("s"),
        "et": e.get("entityType"),
        "t": e.get("t"),
        "tags": e.get("tags", []),
        "impl": e.get("impl"),
        "era": e.get("era", []),
        "aliases": e.get("aliases", []),
        "imp": e.get("importance"),
        "rels": [(r.get("type"), r.get("target")) for r in e.get("relations", [])],
        "claim": claim[:220],
    }
    lines.append(json.dumps(digest, ensure_ascii=False))
open("scripts/_digest.txt", "w", encoding="utf-8").write("\n".join(lines))
print("entries:", len(entries), "-> scripts/_digest.txt")
