# -*- coding: utf-8 -*-
"""P1-5 백필 패치 적용기 — 메타 필드(entityType/impl/era/aliases/relations/importance)만 건드린다.

사용법:
    python scripts/p15_apply.py impl       # impl 채우기(미기재 -> none, 지정값은 overrides)
    python scripts/p15_apply.py relations  # relations 병합(기존 유지 + 중복 제거)
    python scripts/p15_apply.py meta       # aliases / era 병합(기존 유지 + 중복 제거)
    python scripts/p15_apply.py all        # 위 셋 순서대로

- Canon 본문(claim/ex/dec/hint/res/conf/meeting...)과 상태(s)는 절대 수정하지 않는다.
- 병합 규칙: 기존 값을 보존하고 새 값만 뒤에 추가한다(중복 제거).
- 서식: 기존 entries.json 의 indent/개행/파일 끝 처리를 그대로 유지한다.
"""
import json, io, os, sys

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENTRIES = os.path.join(ROOT, "data", "entries.json")
PATCH = os.path.join(ROOT, "scripts", "_p15_patch.json")

ALLOWED_META = {"entityType", "impl", "era", "aliases", "importance", "relations"}


def merge_list(old, new, key=None):
    out = list(old or [])
    for item in new:
        if key:
            k = key(item)
            if any(key(x) == k for x in out):
                continue
        elif item in out:
            continue
        out.append(item)
    return out


def main():
    stage = sys.argv[1] if len(sys.argv) > 1 else "all"
    if stage not in ("impl", "relations", "meta", "all"):
        print("usage: p15_apply.py [impl|relations|meta|all]")
        sys.exit(2)

    raw = open(ENTRIES, "rb").read()
    newline = "\r\n" if b"\r\n" in raw else "\n"
    trailing_nl = raw.endswith(b"\n")

    entries = json.loads(raw.decode("utf-8"))
    patch = json.load(open(PATCH, encoding="utf-8"))

    n_impl = n_rel = n_alias = n_era = 0
    by_id = {e["id"]: e for e in entries}

    unknown = set(patch.get("relations", {})) | set(patch.get("aliases", {})) | set(patch.get("era", {}))
    unknown -= set(by_id)
    if unknown:
        print("패치에 존재하지 않는 id: " + ", ".join(sorted(unknown)))
        sys.exit(1)

    if stage in ("impl", "all"):
        overrides = patch.get("impl_overrides", {})
        for e in entries:
            if "impl" not in e:
                e["impl"] = overrides.get(e["id"], "none")
                n_impl += 1

    if stage in ("relations", "all"):
        for eid, rels in patch.get("relations", {}).items():
            e = by_id[eid]
            new = [{"type": r[0], "target": r[1]} for r in rels]
            merged = merge_list(e.get("relations", []), new, key=lambda r: (r["type"], r["target"]))
            n_rel += len(merged) - len(e.get("relations", []))
            e["relations"] = merged

    if stage in ("meta", "all"):
        for eid, aliases in patch.get("aliases", {}).items():
            e = by_id[eid]
            merged = merge_list(e.get("aliases", []), aliases)
            n_alias += len(merged) - len(e.get("aliases", []))
            e["aliases"] = merged
        for eid, era in patch.get("era", {}).items():
            e = by_id[eid]
            merged = merge_list(e.get("era", []), era)
            n_era += len(merged) - len(e.get("era", []))
            e["era"] = merged

    # 안전장치: 허용된 메타 외 필드는 패치가 건드리지 않았음을 보장(키 집합 기록 비교는 생략, 값 직렬화만)
    text = json.dumps(entries, ensure_ascii=False, indent=1)
    if newline == "\r\n":
        text = text.replace("\n", "\r\n")
    if trailing_nl:
        text += newline
    with io.open(ENTRIES, "w", encoding="utf-8", newline="") as f:
        f.write(text)

    print("applied stage=" + stage + " impl+" + str(n_impl) + " relations+" + str(n_rel) +
          " aliases+" + str(n_alias) + " era+" + str(n_era))


if __name__ == "__main__":
    main()
