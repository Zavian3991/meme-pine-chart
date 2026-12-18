#!/usr/bin/env python3
"""List every relative link and input path that does not resolve. Exit 1 if there are any.

Copy to _tools/ in a workspace and run from anywhere:
    python3 -I _tools/links.py [ROOT] [--skip FOLDER ...] [--graph FILE] [--citations]
ROOT defaults to the folder that holds _tools/. Standard library only.

Checks every .md file outside dot-folders, node_modules/, _archive/, _templates/, assets/templates/,
raw/ and any folder named with --skip:
  - markdown links [text](path), .md paths in consumes: / produces: frontmatter (inline or block
    YAML lists), and import lines such as @AGENTS.md (pointers CLAUDE.md and GEMINI.md hold).
    Web links, #anchors, {placeholders} and [[wikilinks]] are not checked.
  - backticked paths in list items under an Inputs heading, relative to the file or to ROOT.
    A reference (every-run) input must exist; any other input passes if its folder exists,
    since this run's output may not be made yet.
  - with --citations, also checks `entity:` frontmatter paths and backticked `path` or `path:line`
    source citations under Shape / Steps / See headings (including line-range bounds).
Fenced code blocks are skipped.

--graph FILE also writes the graph it walked, one JSON object per line: first the root (relative
to FILE), then each file (path, type, title, description, tags) and each link between .md files.
viz.py draws it.
"""
import argparse
import json
import os
import re
import sys
import urllib.parse
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

SKIP = {"node_modules", "_archive", "_templates", "raw"}
LINK = re.compile(r"\[[^\]]*\]\((<[^>]+>|[^)\s]+)\)")
TICK = re.compile(r"`([^`\s]+)`")
HEADING = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")
IMPORT = re.compile(r"^@(\S+\.md)\s*$")
LINE_REF = re.compile(r"^(.+?):(\d+)(?:-(\d+))?$")
CITATION_SECTIONS = {"shape", "steps", "see"}


def front_matter(text):
    if text.startswith("---"):
        end = text.find("\n---", 3)
        if end != -1:
            return text[3:end], text[end + 4:]
    return "", text


def unquote_yaml(v):
    v = v.strip()
    if not v:
        return ""
    if v[:1] not in "\"'":
        v = re.split(r"\s+#", v, maxsplit=1)[0].strip()
    if len(v) > 1 and v[0] == v[-1] == '"':
        try:
            return json.loads(v)
        except ValueError:
            return v[1:-1]
    return v[1:-1] if len(v) > 1 and v[0] == v[-1] == "'" else v


def field(front, name):
    m = re.search(rf"^{re.escape(name)}:\s*(.+)$", front, re.M)
    if not m:
        return ""
    val = m.group(1).strip()
    if val.startswith("["):
        return ""
    return unquote_yaml(val)


def yaml_list(front, name):
    """Extract list values from either inline `key: [a, b]` / `key: a` or multi-line `- item` YAML."""
    lines = front.splitlines()
    items = []
    for idx, line in enumerate(lines):
        m = re.match(rf"^{re.escape(name)}:\s*(.*)$", line)
        if not m:
            continue
        rest = m.group(1).strip()
        if rest and not rest.startswith("#"):
            if rest.startswith("[") and rest.endswith("]"):
                inner = rest[1:-1].strip()
                if inner:
                    for part in inner.split(","):
                        cleaned = unquote_yaml(part)
                        if cleaned:
                            items.append(cleaned)
            elif rest != "[]":
                cleaned = unquote_yaml(rest)
                if cleaned:
                    items.append(cleaned)
        else:
            for sub in lines[idx + 1:]:
                if not sub.strip() or sub.lstrip().startswith("#"):
                    continue
                bm = re.match(r"^[ \t]+-\s*(.+)$", sub)
                if bm:
                    cleaned = unquote_yaml(bm.group(1))
                    if cleaned:
                        items.append(cleaned)
                elif re.match(r"^\S", sub):
                    break
                else:
                    break
    return items


def lines_outside_fences(body):
    fence = None
    for line in body.splitlines():
        s = line.lstrip()
        if s.startswith("```") or s.startswith("~~~"):
            mark = s[:3]
            fence = None if fence == mark else (fence or mark)
            continue
        if fence is None:
            yield line


def strip_inline_code(line):
    return re.sub(r"`[^`]*`", "", line)


def looks_like_path(s):
    if any(c in s for c in "{}<>*?|") or re.match(r"^[a-z]+://", s) or s.startswith(("http:", "mailto:")):
        return False
    base = LINE_REF.match(s).group(1) if LINE_REF.match(s) else s
    return "/" in base or bool(re.search(r"\.\w{1,6}$", base))


def should_skip(rel_parts, skip):
    dir_parts = rel_parts[:-1]
    if any(p.startswith(".") or p in skip for p in dir_parts):
        return True
    for i in range(len(dir_parts) - 1):
        if dir_parts[i] == "assets" and dir_parts[i + 1] == "templates":
            return True
    return False


def main():
    parser = argparse.ArgumentParser(description="Verify relative markdown links and ICM contract inputs.")
    parser.add_argument("root", nargs="?", default=None, help="Workspace root (defaults to parent of _tools/)")
    parser.add_argument("--skip", nargs="+", action="extend", default=[], metavar="FOLDER", help="Folder names to skip")
    parser.add_argument("--graph", default=None, metavar="FILE", help="Write walked JSONL graph to FILE")
    parser.add_argument("--citations", action="store_true", help="Also verify entity: and Shape/Steps/See code citations")
    parsed = parser.parse_args()

    skip = set(SKIP) | set(parsed.skip)
    graph_out = Path(parsed.graph).resolve() if parsed.graph else None
    root = Path(parsed.root).resolve() if parsed.root else Path(__file__).resolve().parent.parent

    files = sorted(f for f in root.rglob("*.md") if not should_skip(f.relative_to(root).parts, skip))
    broken, nodes, edges, checked = [], [], [], 0
    line_count_cache = {}

    def file_lines(p):
        if p not in line_count_cache:
            try:
                line_count_cache[p] = len(p.read_text(encoding="utf-8-sig", errors="replace").splitlines())
            except OSError:
                line_count_cache[p] = 0
        return line_count_cache[p]

    def link(f, rel, target):
        nonlocal checked
        if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", target) or target.startswith("#") or "{" in target:
            return  # web link, scheme, anchor, or a template's {placeholder}
        checked += 1
        path = (f.parent / urllib.parse.unquote(target.split("#")[0])).resolve()
        if not path.exists():
            broken.append(f"{rel}: {target}")
        elif path.suffix == ".md" and path != f.resolve():
            try:
                edges.append((rel, Path(os.path.relpath(path, root)).as_posix()))
            except ValueError:  # another drive
                pass

    def check_citation(f, rel, raw):
        nonlocal checked
        if "{" in raw or not looks_like_path(raw):
            return
        m = LINE_REF.match(raw)
        path_part = m.group(1) if m else raw
        start_ln = int(m.group(2)) if m else None
        end_ln = int(m.group(3)) if (m and m.group(3)) else start_ln
        candidates = [(root / path_part).resolve(), (f.parent / path_part).resolve()]
        checked += 1
        existing = next((c for c in candidates if c.exists()), None)
        if existing is None:
            broken.append(f"{rel}: citation `{raw}`")
            return
        if start_ln is not None and existing.is_file():
            total = file_lines(existing)
            if start_ln < 1 or (end_ln and end_ln > total):
                broken.append(f"{rel}: citation `{raw}` out of range (file has {total} lines)")

    for f in files:
        rel = f.relative_to(root).as_posix()
        front, body = front_matter(f.read_text(encoding="utf-8-sig", errors="replace"))
        for key in ("consumes", "produces"):
            for item in yaml_list(front, key):
                for target in re.findall(r"[^\s\[\],\"']+\.md\b", item):
                    link(f, rel, target)
        if parsed.citations:
            entity = field(front, "entity")
            if entity:
                check_citation(f, rel, entity)

        title = field(front, "title")
        section = ""
        for line in lines_outside_fences(body):
            h = HEADING.match(line)
            if h:
                section = h.group(2).strip().lower()
                title = title or (h.group(2) if h.group(1) == "#" else "")
                continue
            imp = IMPORT.match(line.strip())
            if imp and not re.match(r"^(~|/|[A-Za-z]:)", imp.group(1)):
                link(f, rel, imp.group(1))
            for m in LINK.finditer(strip_inline_code(line)):
                link(f, rel, m.group(1)[1:-1] if m.group(1).startswith("<") else m.group(1))
            if section == "inputs" and re.match(r"\s*[-*]\s", line):
                low = line.lower()
                if "optional" in low:
                    continue
                strict = "reference" in low or "factory" in low
                for m in TICK.finditer(line):
                    p = m.group(1)
                    if not looks_like_path(p):
                        continue
                    checked += 1
                    hits = [(f.parent / p).resolve(), (root / p).resolve()]
                    if not any(h.exists() or (not strict and h.parent.is_dir()) for h in hits):
                        broken.append(f"{rel}: input `{p}`")
            elif parsed.citations and section in CITATION_SECTIONS and "does not hit:" not in line.lower():
                for m in TICK.finditer(line):
                    check_citation(f, rel, m.group(1))

        tags_list = yaml_list(front, "tags")
        nodes.append({
            "node": rel,
            "type": field(front, "type"),
            "title": title or f.stem,
            "description": field(front, "description"),
            "tags": tags_list,
        })

    if graph_out:
        try:
            where = Path(os.path.relpath(root, graph_out.parent)).as_posix()
        except ValueError:  # another drive
            where = root.as_posix()
        with graph_out.open("w", encoding="utf-8", newline="\n") as out:
            out.write(json.dumps({"root": where}) + "\n")
            for n in nodes:
                out.write(json.dumps(n, ensure_ascii=False) + "\n")
            for a, b in dict.fromkeys(edges):
                out.write(json.dumps({"edge": [a, b]}, ensure_ascii=False) + "\n")

    for b in broken:
        print(b)
    print(f"{len(files)} files, {checked} links and inputs checked, {len(broken)} broken")
    sys.exit(1 if broken else 0)


if __name__ == "__main__":
    main()
