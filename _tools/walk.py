#!/usr/bin/env python3
"""Run automated ICM walk-test and drift checks on a workspace.

Copy to _tools/ in a workspace and run from anywhere:
    python3 -I _tools/walk.py [ROOT] [--max-tokens 8000] [--max-entry-lines 65] [--no-stubs] [--strict]
ROOT defaults to the folder that holds _tools/. Standard library only.

Enforces ICM's structural invariants without framework-specific assumptions:
  1. Entry catalog: AGENTS.md exists and stays compact; pointer files (CLAUDE.md, GEMINI.md) stay
     one-line pointers rather than second copies.
  2. Stage contracts: numbered stage folders (NN_*) carry a CONTEXT.md with Inputs, Process,
     Outputs, and Check headings, and each stage's full load stays under --max-tokens.
  3. Pipeline run-state integrity: flags downstream stages whose outputs are older than upstream
     outputs or sit downstream of a failed check.md (the Run #2 stale-slot bug).
  4. Filesystem hygiene: flags case-folded filename collisions (e.g. CONTEXT.md vs context.md) and
     notes missing a top-level `# ` heading.
  5. Map & bundle readiness: lists remaining `status: stub` cards (--no-stubs fails on them) and,
     in git repos, warns when a `status: verified` card's cited files changed after the card.

Exits 1 on hard structural errors (or on warnings too when --strict is passed).
"""
import argparse
import math
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

SKIP_DIRS = {"node_modules", "_archive", "_templates", "raw", ".git", ".next", "dist", "build", "__pycache__"}
STAGE_DIR = re.compile(r"^\d{2,}_.+")
HEADING = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")
TICK = re.compile(r"`([^`\s]+)`")
LINE_REF = re.compile(r"^(.+?):(\d+)(?:-(\d+))?$")
REQUIRED_STAGE_SECTIONS = ("inputs", "process", "outputs", "check")
POINTER_FILES = ("CLAUDE.md", "GEMINI.md")


def split_front(text):
    if text.startswith("---"):
        end = text.find("\n---", 3)
        if end != -1:
            return text[3:end], text[end + 4:]
    return "", text


def field(front, name):
    m = re.search(rf"^{re.escape(name)}:\s*(.+)$", front, re.M)
    if not m:
        return ""
    v = m.group(1).strip()
    if v[:1] not in "\"'":
        v = re.split(r"\s+#", v, maxsplit=1)[0].strip()
    return v[1:-1] if len(v) > 1 and v[0] == v[-1] and v[0] in "\"'" else v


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


def should_skip(rel_parts):
    if any(p.startswith(".") or p in SKIP_DIRS for p in rel_parts):
        return True
    for i in range(len(rel_parts) - 1):
        if rel_parts[i] == "assets" and rel_parts[i + 1] == "templates":
            return True
    return False


def est_tokens(text):
    return math.ceil(len(text) / 4)


def clean_path_token(raw):
    if any(c in raw for c in "{}<>*?|") or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", raw):
        return None
    m = LINE_REF.match(raw)
    base = m.group(1) if m else raw
    base = base.rstrip("/")
    if "/" in base or re.search(r"\.\w{1,6}$", base):
        return base
    return None


def git_last_ts(root, rel_path):
    try:
        out = subprocess.check_output(
            ["git", "log", "-1", "--format=%ct", "--", rel_path],
            cwd=root,
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        return int(out) if out else None
    except Exception:
        return None


def git_commit_ts(root, rev):
    try:
        out = subprocess.check_output(
            ["git", "show", "-s", "--format=%ct", rev],
            cwd=root,
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        return int(out) if out else None
    except Exception:
        return None


def fmt_date(ts):
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d")


def check_pipeline_sequence(seq_parent, stage_dirs, root, warnings, errors):
    """Detect Run #2 stale downstream outputs or downstream artifacts past a failed check.md."""
    stage_states = []
    for sdir in sorted(stage_dirs, key=lambda d: d.name):
        out_dir = sdir / "output"
        artifacts = []
        verdict = None
        if out_dir.is_dir():
            for item in out_dir.iterdir():
                if item.name.startswith("."):
                    continue
                if item.name.lower() == "check.md" and item.is_file():
                    first = (item.read_text(encoding="utf-8-sig", errors="replace").splitlines() or [""])[0].strip().lower()
                    verdict = "fail" if first.startswith("fail") else ("pass" if first.startswith("pass") else "other")
                elif item.is_file():
                    artifacts.append(item)
        newest_mtime = max((a.stat().st_mtime for a in artifacts), default=None)
        stage_states.append((sdir, artifacts, newest_mtime, verdict))

    prior_failed = None
    newest_upstream = None
    for sdir, artifacts, mtime, verdict in stage_states:
        rel_stage = sdir.relative_to(root).as_posix()
        if artifacts and prior_failed is not None:
            errors.append(
                f"{rel_stage}/output: holds artifacts downstream of failed check in {prior_failed}"
            )
        if mtime is not None and newest_upstream is not None and mtime + 2.0 < newest_upstream[1]:
            warnings.append(
                f"{rel_stage}/output: older than upstream {newest_upstream[0]} (possible stale prior-run output)"
            )
        if verdict == "fail" and prior_failed is None:
            prior_failed = rel_stage
        if mtime is not None and (newest_upstream is None or mtime > newest_upstream[1]):
            newest_upstream = (rel_stage, mtime)


def main():
    parser = argparse.ArgumentParser(description="Enforce ICM walk-test invariants, token budgets, and staleness.")
    parser.add_argument("root", nargs="?", default=None, help="Workspace root (defaults to parent of _tools/)")
    parser.add_argument("--max-tokens", type=int, default=8000, help="Max estimated tokens per stage load (default: 8000)")
    parser.add_argument("--max-entry-lines", type=int, default=65, help="Max lines for AGENTS.md (default: 65)")
    parser.add_argument("--no-stubs", action="store_true", help="Treat remaining `status: stub` files as errors")
    parser.add_argument("--strict", action="store_true", help="Exit 1 on warnings as well as errors")
    parsed = parser.parse_args()

    root = Path(parsed.root).resolve() if parsed.root else Path(__file__).resolve().parent.parent
    errors, warnings = [], []

    # 1. Entry file & pointer checks
    entry = root / "AGENTS.md"
    entry_tokens = 0
    if not entry.is_file():
        errors.append("AGENTS.md: missing root entry file")
    else:
        entry_text = entry.read_text(encoding="utf-8-sig", errors="replace")
        entry_lines = len(entry_text.splitlines())
        entry_tokens = est_tokens(entry_text)
        if entry_lines > parsed.max_entry_lines:
            warnings.append(f"AGENTS.md: {entry_lines} lines (target <= {parsed.max_entry_lines}; move payload to a shelf)")

    for pname in POINTER_FILES:
        pfile = root / pname
        if pfile.is_file():
            plines = [ln for ln in pfile.read_text(encoding="utf-8-sig", errors="replace").splitlines() if ln.strip()]
            if len(plines) > 5:
                warnings.append(f"{pname}: {len(plines)} non-empty lines (should be a one-line pointer to AGENTS.md)")

    # 2. Case-folded path collisions across workspace
    seen_dirs = [root] + [d for d in root.rglob("*") if d.is_dir() and not should_skip(d.relative_to(root).parts)]
    stage_parents = {}
    for d in seen_dirs:
        by_lower = {}
        for child in d.iterdir():
            if child.name.startswith(".") or child.name in SKIP_DIRS:
                continue
            by_lower.setdefault(child.name.lower(), []).append(child.name)
            if child.is_dir() and STAGE_DIR.match(child.name):
                stage_parents.setdefault(d, []).append(child)
        for low, names in by_lower.items():
            if len(names) > 1:
                rel_d = "." if d == root else d.relative_to(root).as_posix()
                errors.append(f"{rel_d}: case-folded filename collision: {', '.join(sorted(names))}")

    # 3. Stage contract & token-budget checks + pipeline run-slot skew
    for parent, sdirs in sorted(stage_parents.items(), key=lambda item: item[0].as_posix()):
        check_pipeline_sequence(parent, sdirs, root, warnings, errors)
        for sdir in sorted(sdirs, key=lambda x: x.name):
            rel_sdir = sdir.relative_to(root).as_posix()
            ctx = sdir / "CONTEXT.md"
            if not ctx.is_file():
                errors.append(f"{rel_sdir}: numbered stage folder has no CONTEXT.md contract")
                continue
            text = ctx.read_text(encoding="utf-8-sig", errors="replace")
            _, body = split_front(text)
            sections = set()
            input_paths = []
            cur_sec = ""
            for line in lines_outside_fences(body):
                hm = HEADING.match(line)
                if hm:
                    cur_sec = hm.group(2).strip().lower()
                    sections.add(cur_sec)
                    continue
                if cur_sec == "inputs" and re.match(r"\s*[-*]\s", line) and "optional" not in line.lower():
                    for tm in TICK.finditer(line):
                        cleaned = clean_path_token(tm.group(1))
                        if cleaned:
                            input_paths.append(cleaned)

            missing_secs = [s for s in REQUIRED_STAGE_SECTIONS if s not in sections]
            if missing_secs:
                errors.append(f"{rel_sdir}/CONTEXT.md: missing contract section(s): {', '.join(missing_secs)}")

            step_tokens = entry_tokens + est_tokens(text)
            seen_inputs = set()
            for ip in input_paths:
                candidates = [(ctx.parent / ip).resolve(), (root / ip).resolve()]
                hit = next((c for c in candidates if c.is_file()), None)
                if hit and hit not in seen_inputs:
                    seen_inputs.add(hit)
                    try:
                        step_tokens += est_tokens(hit.read_text(encoding="utf-8-sig", errors="replace"))
                    except OSError:
                        pass
            if step_tokens > parsed.max_tokens:
                warnings.append(
                    f"{rel_sdir}/CONTEXT.md: estimated step load ~{step_tokens} tokens ( exceeds {parsed.max_tokens})"
                )

    # 4. Markdown headings, stubs, and git staleness on verified cards
    md_files = sorted(f for f in root.rglob("*.md") if not should_skip(f.relative_to(root).parts[:-1]))
    stubs = []
    verified_cards = []

    for f in md_files:
        rel = f.relative_to(root).as_posix()
        if f.name in POINTER_FILES or f.name.lower() == "check.md":
            continue
        text = f.read_text(encoding="utf-8-sig", errors="replace")
        front, body = split_front(text)
        has_h1 = any(line.startswith("# ") for line in lines_outside_fences(body))
        if not has_h1:
            warnings.append(f"{rel}: missing top-level `# ` heading (Invariant 8)")

        status = field(front, "status").lower()
        if status == "stub":
            stubs.append(rel)
        elif status == "verified":
            refs = set()
            ent = clean_path_token(field(front, "entity"))
            if ent:
                refs.add(ent)
            sec = ""
            for line in lines_outside_fences(body):
                hm = HEADING.match(line)
                if hm:
                    sec = hm.group(2).strip().lower()
                    continue
                if sec in ("shape", "steps", "see") and "does not hit:" not in line.lower():
                    for tm in TICK.finditer(line):
                        cp = clean_path_token(tm.group(1))
                        if cp:
                            refs.add(cp)
            verified_cards.append((rel, front, refs))

    if stubs:
        msg = f"{len(stubs)} stub(s) remaining: {', '.join(stubs[:5])}" + ("..." if len(stubs) > 5 else "")
        if parsed.no_stubs:
            errors.append(msg)
        else:
            warnings.append(msg)

    has_git = (root / ".git").exists()
    ts_cache = {}

    def cached_ts(rel_p):
        if rel_p not in ts_cache:
            ts_cache[rel_p] = git_last_ts(root, rel_p)
        return ts_cache[rel_p]

    for rel, front, refs in verified_cards:
        if not refs:
            warnings.append(f"{rel}: marked `status: verified` with no cited source paths")
            continue
        if not has_git:
            continue
        vref = field(front, "verified_ref")
        baseline_ts = git_commit_ts(root, vref) if vref else cached_ts(rel)
        if baseline_ts is None:
            continue
        newer = []
        for r in sorted(refs):
            resolved = (root / r).resolve()
            if not resolved.exists():
                resolved = ((root / rel).parent / r).resolve()
            if not resolved.exists():
                continue
            try:
                repo_rel = resolved.relative_to(root).as_posix()
            except ValueError:
                continue
            rts = cached_ts(repo_rel)
            if rts is not None and rts > baseline_ts + 60:
                newer.append((rts, repo_rel))
        if newer:
            nts, npath = max(newer)
            warnings.append(f"STALE: {rel} (verified {fmt_date(baseline_ts)}; `{npath}` changed {fmt_date(nts)})")

    for e in errors:
        print(f"ERROR: {e}")
    for w in warnings:
        print(f"WARN:  {w}")
    print(f"{len(md_files)} markdown files walked, {len(errors)} error(s), {len(warnings)} warning(s)")
    sys.exit(1 if (errors or (parsed.strict and warnings)) else 0)


if __name__ == "__main__":
    main()
