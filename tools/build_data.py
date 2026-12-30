#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""data/*.json 기준으로 일관성 검증한 뒤 nyekora-data.js 와 priority-reference.js 를 다시 만든다.

사용법:
    python tools/build_data.py

- data/entries.json   : 항목 배열 (id, t, c, s, v, claim, src, tags ...)
- data/sources.json   : 출처 배열
- data/categories.json: 분야(id, name, note)
- data/priority-ref-*.json → 우선순위 priority-reference.js 도 갱신한다.

검증에서 문제가 생기면 파일을 바꾸지 않고 종료한다(중복 id 등).
"""
import json, io, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def load(name):
    p = os.path.join(ROOT, "data", name)
    with io.open(p, "r", encoding="utf-8") as f:
        return json.load(f)

def save(path, text):
    with io.open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)

def j(o):
    return json.dumps(o, ensure_ascii=False, separators=(",", ":"))

ENTITY_TYPES = {"concept", "person", "place", "event", "item", "language", "organization"}
IMPL_LEVELS = {"none", "visual", "rules", "simulation", "verified"}
ERA_VALUES = {"pre", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "modern", "post", "unknown"}
IMPORTANCE = {"core", "normal", "minor"}
RELATION_TYPES = {"related", "prerequisite", "conflict", "uses", "mentions"}

def is_nonempty_string(v):
    return isinstance(v, str) and v.strip() != ""

def main():
    entries = load("entries.json")
    sources = load("sources.json")
    cats_file = load("categories.json")

    CATS = {c["id"]: c["name"] for c in cats_file["categories"]}
    CATNOTE = {c["id"]: c["note"] for c in cats_file["categories"] if c.get("note")}
    ST = ["Canon", "Proposal", "Unknown", "Conflict", "Rejected"]
    src_ids = {s["id"] for s in sources}

    problems = []
    seen = set()
    entry_ids = set()
    for e in entries:
        eid = e.get("id")
        if is_nonempty_string(eid):
            entry_ids.add(eid)

    for e in entries:
        eid = e.get("id") or "(id 없음)"
        if eid == "(id 없음)":
            problems.append(eid + ": id가 비어 있음 (" + str(e.get("t")) + ")")
        if eid in seen:
            problems.append(eid + ": id 중복")
        seen.add(eid)
        if e.get("s") not in ST:
            problems.append(eid + ": 알 수 없는 상태 " + str(e.get("s")))
        if e.get("c") not in CATS:
            problems.append(eid + ": 알 수 없는 분야 " + str(e.get("c")))
        v_field = e.get("v")
        if not (isinstance(v_field, int) and not isinstance(v_field, bool) and v_field >= 1):
            problems.append(eid + ": v는 1 이상의 정수(1=1차 자료, 2=2차 자료 권장)")
        for s in e.get("src") or []:
            if not s or not s[0]:
                problems.append(eid + ": 출처가 비어 있음")
            elif not str(s[0]).startswith("custom:") and s[0] not in src_ids:
                problems.append(eid + ": sources.json에 없는 출처 '" + str(s[0]) + "'")
        if not str(e.get("claim", "")).strip():
            problems.append(eid + ": claim(설명)이 비어 있음")
        if not isinstance(e.get("tags"), list):
            problems.append(eid + ": tags는 배열")

        # Optional metadata (P1-1). Validate only when present.
        if "entityType" in e and e["entityType"] not in ENTITY_TYPES:
            problems.append(eid + ": entityType 값이 올바르지 않음 " + str(e.get("entityType")))
        if "impl" in e and e["impl"] not in IMPL_LEVELS:
            problems.append(eid + ": impl 값이 올바르지 않음 " + str(e.get("impl")))
        if "importance" in e and e["importance"] not in IMPORTANCE:
            problems.append(eid + ": importance 값이 올바르지 않음 " + str(e.get("importance")))
        if "era" in e:
            era = e["era"]
            if not isinstance(era, list):
                problems.append(eid + ": era는 배열")
            else:
                seen_era = set()
                for ev in era:
                    if ev not in ERA_VALUES:
                        problems.append(eid + ": era 값이 올바르지 않음 " + str(ev))
                    if ev in seen_era:
                        problems.append(eid + ": era 중복 " + str(ev))
                    seen_era.add(ev)
        if "aliases" in e:
            aliases = e["aliases"]
            if not isinstance(aliases, list):
                problems.append(eid + ": aliases는 배열")
            else:
                seen_alias = set()
                for a in aliases:
                    if not is_nonempty_string(a):
                        problems.append(eid + ": aliases 항목은 비어 있지 않은 문자열")
                        continue
                    key = a.strip()
                    if key in seen_alias:
                        problems.append(eid + ": aliases 중복 " + str(a))
                    seen_alias.add(key)
        if "relations" in e:
            rels = e["relations"]
            if not isinstance(rels, list):
                problems.append(eid + ": relations는 배열")
            else:
                for i, r in enumerate(rels):
                    if not isinstance(r, dict):
                        problems.append(eid + ": relations[" + str(i) + "]는 객체")
                        continue
                    rtype = r.get("type")
                    target = r.get("target")
                    if rtype not in RELATION_TYPES:
                        problems.append(eid + ": relations[" + str(i) + "].type 값이 올바르지 않음 " + str(rtype))
                    if not is_nonempty_string(target):
                        problems.append(eid + ": relations[" + str(i) + "].target이 비어 있음")
                    else:
                        if target == e.get("id"):
                            problems.append(eid + ": relations[" + str(i) + "] 자기참조")
                        elif target not in entry_ids:
                            problems.append(eid + ": relations[" + str(i) + "].target이 존재하지 않는 id " + str(target))
                    if "note" in r and not isinstance(r["note"], str):
                        problems.append(eid + ": relations[" + str(i) + "].note는 문자열")
                    extra = set(r.keys()) - {"type", "target", "note"}
                    if extra:
                        problems.append(eid + ": relations[" + str(i) + "] 알 수 없는 키 " + ",".join(sorted(extra)))

    if problems:
        print("검증 실패 — 파일을 바꾸지 않고 종료합니다.")
        for p in problems:
            print("  - " + p)
        sys.exit(1)

    lines = [
        "// 자동 생성 파일입니다. 직접 고치지 말고 data/*.json 을 고친 뒤 tools/build_data.py 를 실행하세요.",
        "const CATS=" + j(CATS) + ";",
        "const CATNOTE=" + j(CATNOTE) + ";",
        "const SRC=" + j(sources) + ";",
        "const SEED=[",
    ]
    for i, e in enumerate(entries):
        lines.append(j(e) + ("," if i + 1 < len(entries) else ""))
    lines.append("];")
    save(os.path.join(ROOT, "nyekora-data.js"), "\n".join(lines) + "\n")

    ref_files = [f for f in os.listdir(os.path.join(ROOT, "data")) if f.startswith("priority-ref-") and f.endswith(".json")]
    newest = sorted(ref_files)[-1] if ref_files else None
    if newest:
        ref = load(newest)
        save(os.path.join(ROOT, "priority-reference.js"),
             "// 검토 우선순위 '정리 기준' 데이터 (" + str(ref.get("date", "")) + ") — priority-analyzer.js 의 #priority 화면 하단에 표시\n"
             "// 원본: data/" + newest + " · 데이터가 바뀌면 이 파일도 " + newest + " 과 함께 갱신\n"
             "window.NYEKORA_PRIORITY_REF=" + j(ref) + ";\n")
        print("priority-reference.js 갱신 (" + newest + ")")

    n_st = {}
    for e in entries:
        n_st[e["s"]] = n_st.get(e["s"], 0) + 1
    print("nyekora-data.js 갱신: 항목 " + str(len(entries)) + "개 (" +
          ", ".join(k + " " + str(v) for k, v in sorted(n_st.items())) + ")")

if __name__ == "__main__":
    main()
