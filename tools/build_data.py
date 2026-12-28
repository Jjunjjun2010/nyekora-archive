#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""data/*.json 기준 파일을 검사한 뒤 nyekora-data.js 와 priority-reference.js 를 다시 만든다.

사용법:
    python tools/build_data.py

- data/entries.json   : 항목 배열 (id, t, c, s, v, claim, src, tags ...)
- data/sources.json   : 출처 배열
- data/categories.json: 분야(id, name, note)
- data/priority-ref-*.json 이 있으면 priority-reference.js 도 갱신한다.

검사에서 문제가 생기면 파일을 바꾸지 않고 종료한다(중복 id 등).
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

    if problems:
        print("검사 실패 — 파일을 바꾸지 않고 종료합니다.")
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
             "// 검토 우선순위 '정리 기준' 데이터 (" + str(ref.get("date", "")) + ") — priority-analyzer.js 의 #priority 화면 상단에 표시\n"
             "// 원본: data/" + newest + " · 데이터를 바꾸려면 이 파일과 " + newest + " 을 함께 갱신\n"
             "window.NYEKORA_PRIORITY_REF=" + j(ref) + ";\n")
        print("priority-reference.js 갱신 (" + newest + ")")

    n_st = {}
    for e in entries:
        n_st[e["s"]] = n_st.get(e["s"], 0) + 1
    print("nyekora-data.js 갱신: 항목 " + str(len(entries)) + "개 (" +
          ", ".join(k + " " + str(v) for k, v in sorted(n_st.items())) + ")")

if __name__ == "__main__":
    main()
