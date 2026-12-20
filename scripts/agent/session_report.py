#!/usr/bin/env python3
"""Deterministic report of ONE Claude Code session that ran a multi-agent workflow (no LLM).

  session_report.py list    [--project-dir DIR]
  session_report.py report  [--session ID|PATH] [--feature NAME] [--out DIR] [--feature-dir DIR] [--tariffs T.json] [--brief]

Finds the subagents of a session by itself (no manifest): the main transcript's `Agent` tool calls give the
launch order, description and `agentId`; `<session>/subagents/agent-<id>.jsonl` give the numbers. Token counting is
reused from metrics.py (dedup by message.id). Cost is an estimate only when scripts/agent/tariffs.json has a tariff.

Writes `retro.json` and a `retro.md` skeleton (the deterministic tables) into --out (default
~/.claude/plans/<feature>/runs/<session-id>/) and prints the same markdown: summary, launch order, tokens by role,
efficiency, duplicated reads, verification, anomaly flags, vs previous run.
--brief prints a one-line summary and a verdict: `CLEAN` (no flags, no fix rounds: nothing for the LLM step to
analyse), `NEEDS_ANALYSIS`, or `ALREADY_ANALYSED` (retro.md already has an Interpretation: do nothing more).
Everything qualitative (difficulties, what was easy, gaps) is left to the skill's analysis step: `digest` holds a
short prompt/result/error extract per agent for it.
"""
from __future__ import annotations

import argparse
import collections
import glob
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import metrics  # noqa: E402

ROOT = HERE.parent.parent
TOKEN_KEYS = metrics.TOKEN_KEYS
EDIT_TOOLS = {"Edit", "Write", "MultiEdit", "NotebookEdit"}
TURN_LIMIT_RATIO = 0.9
HARNESS_TOOLS = {"SubagentHandback"}  # injected by the platform into every subagent; not part of its contract


def project_dir(cwd: Path = ROOT) -> Path:
    return Path.home() / ".claude" / "projects" / str(cwd).replace("/", "-")


def resolve_session(arg: str | None, pdir: Path) -> Path:
    if arg and Path(arg).is_file():
        return Path(arg)
    if arg:
        p = pdir / f"{arg}.jsonl"
        if p.is_file():
            return p
        raise SystemExit(f"session not found: {arg} (in {pdir})")
    files = sorted(pdir.glob("*.jsonl"), key=lambda f: f.stat().st_mtime, reverse=True)
    if not files:
        raise SystemExit(f"no sessions in {pdir}")
    return files[0]


def _lines(path: Path):
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        try:
            o = json.loads(line)
        except ValueError:
            continue
        if isinstance(o, dict):
            yield o


def _blocks(o: dict):
    c = (o.get("message") or {}).get("content")
    return [b for b in c if isinstance(b, dict)] if isinstance(c, list) else []


def _text(o: dict) -> str:
    c = (o.get("message") or {}).get("content")
    if isinstance(c, str):
        return c
    return "\n".join(b.get("text", "") for b in _blocks(o) if b.get("type") == "text")


def _clip(s: str, n: int) -> str:
    s = " ".join((s or "").split())
    return s if len(s) <= n else s[: n - 1] + "…"


def frontmatter(agent_type: str) -> dict:
    """tools / disallowedTools / model / maxTurns from .claude/agents/<type>.md (empty when not a project agent)."""
    p = ROOT / ".claude" / "agents" / f"{agent_type}.md"
    if not p.is_file():
        return {}
    m = re.match(r"(?s)---\n(.*?)\n---", p.read_text(encoding="utf-8"))
    out = {}
    for line in (m[1] if m else "").splitlines():
        k, _, v = line.partition(":")
        if k.strip() in {"tools", "disallowedTools", "model", "maxTurns"}:
            out[k.strip()] = v.strip()
    if "maxTurns" in out and out["maxTurns"].isdigit():
        out["maxTurns"] = int(out["maxTurns"])
    for k in ("tools", "disallowedTools"):
        if k in out:
            out[k] = [t.strip() for t in out[k].split(",") if t.strip()]
    return out


def scan(path: Path) -> dict:
    """What metrics.parse_transcript does not give: prompt, final text, errors, edited files, reads, tool names."""
    first_prompt, final, errors, edits, tool_names, reads = "", "", [], set(), collections.Counter(), []
    seen: set[str] = set()  # streamed assistant messages can repeat a tool_use; count each id once (as metrics.py does)
    for o in _lines(path):
        if o.get("type") == "user" and not first_prompt:
            first_prompt = _text(o)
        if o.get("type") == "assistant":
            t = _text(o)
            if t.strip():
                final = t
        for b in _blocks(o):
            if b.get("type") == "tool_use":
                if b.get("id") in seen:
                    continue
                seen.add(b.get("id"))
                tool_names[b.get("name", "?")] += 1
                inp = b.get("input") if isinstance(b.get("input"), dict) else {}
                if b.get("name") == "SubagentHandback" and isinstance(inp.get("message"), str):
                    final = inp["message"]  # the agent's real report: it goes to the parent through this call
                fp = inp.get("file_path") or inp.get("notebook_path")
                if b.get("name") in EDIT_TOOLS and fp:
                    edits.add(fp)
                if b.get("name") == "Read" and fp:
                    reads.append(fp)
            if b.get("type") == "tool_result" and b.get("is_error"):
                c = b.get("content")
                errors.append(_clip(c if isinstance(c, str) else json.dumps(c), 160))
    return {"prompt": first_prompt, "final": final, "errors": errors, "edits": sorted(edits),
            "tool_names": dict(tool_names), "reads": reads}


def launches(main: Path) -> list[dict]:
    """Agent tool calls of the main session in launch order, joined with their agentId."""
    calls, order = {}, []
    for o in _lines(main):
        for b in _blocks(o):
            if b.get("type") == "tool_use" and b.get("name") in ("Agent", "Task") and b.get("id") not in calls:
                inp = b.get("input") or {}
                calls[b["id"]] = {"tool_use_id": b["id"], "description": inp.get("description") or "",
                                  "subagent_type": inp.get("subagent_type") or "general-purpose",
                                  "background": bool(inp.get("run_in_background")), "agent_id": None, "status": None}
                order.append(b["id"])
        res = o.get("toolUseResult")
        if o.get("type") == "user" and isinstance(res, dict) and res.get("agentId"):
            for b in _blocks(o):
                cid = b.get("tool_use_id")
                if b.get("type") == "tool_result" and cid in calls:
                    calls[cid]["agent_id"] = res["agentId"]
                    calls[cid]["status"] = res.get("status")
    return [calls[i] for i in order]


def build(session: Path, tariffs: dict, feature_dir: Path | None) -> dict:
    sub_dir = session.with_suffix("") / "subagents"
    agents = []
    for i, ln in enumerate(launches(session), 1):
        aid = ln["agent_id"]
        tp = sub_dir / f"agent-{aid}.jsonl" if aid else None
        meta_p = sub_dir / f"agent-{aid}.meta.json" if aid else None
        meta = json.loads(meta_p.read_text()) if meta_p and meta_p.is_file() else {}
        pr = metrics.parse_transcript(tp) if tp and tp.is_file() else None
        sc = scan(tp) if pr else {"prompt": "", "final": "", "errors": [], "edits": [], "tool_names": {}, "reads": []}
        fm = frontmatter(ln["subagent_type"])
        raw = pr["raw"] if pr else None
        new = None if not raw or any(raw[k] is None for k in TOKEN_KEYS[:2] + TOKEN_KEYS[2:3]) else \
            raw["input_tokens"] + raw["output_tokens"] + raw["cache_creation_input_tokens"]
        agents.append({
            "n": i, **ln, "model": (raw or {}).get("models_observed") or [meta.get("model")], "defined_model": fm.get("model"),
            "max_turns": fm.get("maxTurns"), "tools": fm.get("tools"), "disallowed": fm.get("disallowedTools"),
            "raw": raw, "new_tokens": new, "estimate": metrics.estimate(raw, tariffs) if raw else None,
            "edits": sc["edits"], "reads": sc["reads"], "tool_names": sc["tool_names"], "errors": sc["errors"],
            "digest": {"prompt": _clip(sc["prompt"], 300), "final": _clip(sc["final"], 600), "errors": sc["errors"][:3]},
        })
    main_pr = metrics.parse_transcript(session)
    main_sc = scan(session)
    spec_acs = None
    spec_file = feature_dir / "spec.md" if feature_dir else None
    if spec_file and spec_file.is_file():
        spec_acs = len(set(re.findall(r"(?m)^\s*(?:[-*]\s+)?\*{0,2}(AC-\d+)\b", spec_file.read_text(encoding="utf-8"))))
    return {"session": session.stem, "main": {"raw": main_pr["raw"], "reads": main_sc["reads"], "edits": main_sc["edits"]},
            "agents": agents, "spec_acs": spec_acs}


def by_role(agents: list[dict]) -> dict:
    out = collections.defaultdict(lambda: {"runs": 0, "turns": 0, "tool_calls": 0, **{k: 0 for k in TOKEN_KEYS}, "new_tokens": 0})
    for a in agents:
        r = a["raw"]
        if not r:
            continue
        o = out[a["subagent_type"]]
        o["runs"] += 1
        o["turns"] += r["turns"] or 0
        o["tool_calls"] += r["tool_calls"]
        for k in TOKEN_KEYS:
            o[k] += r[k] or 0
        o["new_tokens"] += a["new_tokens"] or 0
        if a.get("estimate"):
            o["usd"] = round(o.get("usd", 0) + a["estimate"]["usd"], 4)
    return dict(out)


def duplicate_reads(data: dict) -> dict:
    per = collections.defaultdict(collections.Counter)  # path -> {who: count}
    for who, reads in [("main", data["main"]["reads"])] + [(f"{a['subagent_type']}#{a['n']}", a["reads"]) for a in data["agents"]]:
        for p in reads:
            per[p][who] += 1
    multi = {p: dict(c) for p, c in per.items() if len(c) >= 2 or max(c.values()) >= 3}
    top = sorted(multi.items(), key=lambda kv: -sum(kv[1].values()))[:10]
    return {"files_read_by_2plus_or_3plus_times": len(multi), "top": [{"path": p, "reads": r} for p, r in top]}


def flags(agents: list[dict]) -> list[dict]:
    out = []

    def add(kind, a, detail):
        out.append({"flag": kind, "agent": f"{a['subagent_type']}#{a['n']} ({a['description']})", "detail": detail})

    seen = collections.defaultdict(list)
    for a in agents:
        r = a["raw"]
        seen[(a["subagent_type"], a["description"])].append(a)
        # A subagent transcript often ends on a tool call (the report goes to the parent), so an empty final text is not a signal.
        if (a["status"] and a["status"] not in ("completed", "async_launched")) or not r:
            add("no_result", a, f"status={a['status']}, transcript={'yes' if r else 'missing'}")
        if r and a["max_turns"] and (r["turns"] or 0) >= TURN_LIMIT_RATIO * a["max_turns"]:
            add("turn_limit", a, f"{r['turns']} of maxTurns {a['max_turns']}")
        obs = " ".join(m or "" for m in a["model"])
        if a["defined_model"] and a["defined_model"] != "inherit" and "opus" in obs and "opus" not in a["defined_model"]:
            add("expensive_model", a, f"defined {a['defined_model']}, observed {obs}")
        allowed = set(a["tools"] or [])
        banned = set(a["disallowed"] or [])
        used = set(a["tool_names"]) - HARNESS_TOOLS
        bad = sorted((used & banned) | ((used - allowed) if allowed else set()))
        if bad:
            add("tool_outside_contract", a, ", ".join(bad))
    for (t, d), runs in seen.items():
        if len(runs) >= 2:
            add("repeated_launch", runs[-1], f"{len(runs)} launches of the same agent+description")
    timed = [a for a in agents if a["raw"] and a["raw"]["start"] and a["edits"]]
    for i, a in enumerate(timed):
        for b in timed[i + 1:]:
            if a["raw"]["start"] < b["raw"]["end"] and b["raw"]["start"] < a["raw"]["end"]:
                both = sorted(set(a["edits"]) & set(b["edits"]))
                if both:
                    add("file_overlap", b, f"edited with #{a['n']} in parallel: {', '.join(both[:3])}")
    return out


def verification(agents: list[dict]) -> dict:
    pv = [a for a in agents if a["subagent_type"] == "plan-verifier"]
    last = pv[-1]["digest"]["final"] if pv else ""
    verdicts = collections.Counter(re.findall(r"\b(PASS|PARTIAL|FAIL|UNVERIFIED)\b", last))
    return {"plan_verifier_runs": len(pv), "architecture_reviewer_runs": sum(a["subagent_type"] == "architecture-reviewer" for a in agents),
            "fix_rounds": max(len(pv) - 1, 0), "last_verifier_verdict_words(heuristic)": dict(verdicts)}


def summary(data: dict) -> dict:
    ag = data["agents"]
    new = sum(a["new_tokens"] or 0 for a in ag)
    main_raw = data["main"]["raw"]
    main_new = sum((main_raw[k] or 0) for k in TOKEN_KEYS[:2] + TOKEN_KEYS[2:3])
    edits = {f for a in ag for f in a["edits"]}
    fl = flags(ag)
    return {"agents": len(ag), "agent_new_tokens": new, "main_new_tokens": main_new,
            "cache_read_tokens": sum((a["raw"] or {}).get("cache_read_input_tokens") or 0 for a in ag) + (main_raw["cache_read_input_tokens"] or 0),
            "files_edited_by_agents": len(edits), "tokens_per_edited_file": round(new / len(edits)) if edits else None,
            "tokens_per_ac": round((new + main_new) / data["spec_acs"]) if data.get("spec_acs") else None,
            "fix_rounds": verification(ag)["fix_rounds"], "flags": len(fl)}


def previous_summary(current_out: Path) -> tuple[str, dict] | None:
    files = [Path(p) for p in glob.glob(str(Path.home() / ".claude" / "plans" / "*" / "runs" / "*" / "retro.json"))]
    files = [f for f in files if f.parent != current_out]
    if not files:
        return None
    f = max(files, key=lambda p: p.stat().st_mtime)
    try:
        return f.parent.parent.parent.name, json.loads(f.read_text())["summary"]
    except (ValueError, KeyError, OSError):
        return None


def n(v):
    return "–" if v is None else f"{v:,}"


def render(data: dict, rep: dict, prev) -> str:
    s, ag = rep["summary"], data["agents"]
    L = ["# Workflow retro (deterministic part)", "",
         f"**Summary:** {s['agents']} agents · agents' new tokens {n(s['agent_new_tokens'])} · main session {n(s['main_new_tokens'])} · "
         f"cache read {n(s['cache_read_tokens'])} · {s['flags']} flags · {s['fix_rounds']} fix rounds", "",
         "## Launch order", "", "| # | Agent | Task | Model | Turns | Tools | New tok | Cache read | Min | Edited |", "|--:|---|---|---|--:|--:|--:|--:|--:|--:|"]
    for a in ag:
        r = a["raw"] or {}
        L.append(f"| {a['n']} | {a['subagent_type']} | {_clip(a['description'], 40)} | {','.join(m or '?' for m in a['model']).replace('claude-', '')} | "
                 f"{n(r.get('turns'))} | {n(r.get('tool_calls'))} | {n(a['new_tokens'])} | {n(r.get('cache_read_input_tokens'))} | "
                 f"{'–' if not r.get('duration_s') else round(r['duration_s'] / 60, 1)} | {len(a['edits'])} |")
    L += ["", "## Tokens by role", "", "| Role | Runs | Turns | Input (uncached) | Output | Cache write | Cache read | Share of new | Cost est. |", "|---|--:|--:|--:|--:|--:|--:|--:|--:|"]
    tot = sum(o["new_tokens"] for o in rep["by_role"].values()) or 1
    for role, o in sorted(rep["by_role"].items(), key=lambda kv: -kv[1]["new_tokens"]):
        usd = f"${o['usd']}" if "usd" in o else "null"
        L.append(f"| {role} | {o['runs']} | {o['turns']} | {n(o['input_tokens'])} | {n(o['output_tokens'])} | {n(o['cache_creation_input_tokens'])} | {n(o['cache_read_input_tokens'])} | {round(100 * o['new_tokens'] / tot)}% | {usd} |")
    L += ["", "New = uncached input + output + cache write; cache read is billed at a lower rate and listed apart (never summed into New)."]
    est = [a["estimate"]["usd"] for a in ag if a["estimate"]]
    L += ["", f"Cost estimate: {'$' + str(round(sum(est), 2)) + f' ({len(est)} agents with a tariff)' if est else 'null (no tariff in scripts/agent/tariffs.json)'}", "",
          "## Efficiency", "",
          f"- tokens per file edited by agents: {n(s['tokens_per_edited_file'])} ({s['files_edited_by_agents']} files)",
          f"- tokens per spec AC: {n(s['tokens_per_ac'])}" + ("" if s["tokens_per_ac"] else " (pass --feature-dir to count ACs)"), "",
          "## Duplicated reads", "", f"{rep['duplicate_reads']['files_read_by_2plus_or_3plus_times']} files read by ≥2 agents or ≥3 times by one:"]
    L += [f"- `{d['path']}` — " + ", ".join(f"{w}×{c}" for w, c in d["reads"].items()) for d in rep["duplicate_reads"]["top"]]
    v = rep["verification"]
    L += ["", "## Verification", "", *[f"- {k}: {val}" for k, val in v.items()], "", "## Anomaly flags", ""]
    L += [f"- **{f['flag']}** — {f['agent']}: {f['detail']}" for f in rep["flags"]] or ["- none"]
    if prev:
        name, p = prev
        L += ["", f"## vs previous run ({name})", ""]
        for k, label in (("agents", "agents"), ("agent_new_tokens", "agents' new tokens"), ("fix_rounds", "fix rounds"), ("flags", "flags")):
            L.append(f"- {label}: {n(p.get(k))} → {n(s.get(k))}")
    return "\n".join(L) + "\n"


def cmd_report(args) -> int:
    pdir = Path(args.project_dir) if args.project_dir else project_dir()
    session = resolve_session(args.session, pdir)
    tariffs = json.loads(Path(args.tariffs).read_text()) if Path(args.tariffs).is_file() else {"tariffs": []}
    data = build(session, tariffs, Path(args.feature_dir) if args.feature_dir else None)
    out = Path(args.out) if args.out else Path.home() / ".claude" / "plans" / args.feature / "runs" / session.stem
    rep = {"summary": summary(data), "by_role": by_role(data["agents"]), "duplicate_reads": duplicate_reads(data),
           "verification": verification(data["agents"]), "flags": flags(data["agents"])}
    prev = previous_summary(out)
    out.mkdir(parents=True, exist_ok=True)
    slim = [{k: v for k, v in a.items() if k not in ("reads",)} for a in data["agents"]]
    (out / "retro.json").write_text(json.dumps({"session": data["session"], **rep, "agents": slim}, indent=2, ensure_ascii=False), encoding="utf-8")
    md = render(data, rep, prev)
    md_path = out / "retro.md"
    analysed = md_path.is_file() and "## Interpretation" in md_path.read_text(encoding="utf-8")
    if analysed:
        md_path = out / "retro.tables.md"  # never overwrite a retro that already has the analysis
    md_path.write_text(md, encoding="utf-8")
    sm = rep["summary"]
    if args.brief:
        verdict = "ALREADY_ANALYSED" if analysed else "CLEAN" if not rep["flags"] and not sm["fix_rounds"] else "NEEDS_ANALYSIS"
        print(f"{verdict}: {sm['agents']} agents, agents' new tokens {n(sm['agent_new_tokens'])}, main {n(sm['main_new_tokens'])}, "
              f"{sm['flags']} flags, {sm['fix_rounds']} fix rounds. Report: {md_path}")
    else:
        print(md)
    print(f"(data for the analysis step: {out / 'retro.json'})", file=sys.stderr)
    return 0


def cmd_list(args) -> int:
    pdir = Path(args.project_dir) if args.project_dir else project_dir()
    for f in sorted(pdir.glob("*.jsonl"), key=lambda f: f.stat().st_mtime, reverse=True)[:15]:
        subs = len(list((f.with_suffix("") / "subagents").glob("agent-*.jsonl")))
        print(f"{f.stem}  {subs:>3} subagents")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    sp = ap.add_subparsers(dest="cmd", required=True)
    for name in ("list", "report"):
        p = sp.add_parser(name)
        p.add_argument("--project-dir")
    r = sp.choices["report"]
    r.add_argument("--session")
    r.add_argument("--feature", default="adhoc")
    r.add_argument("--out")
    r.add_argument("--feature-dir")
    r.add_argument("--tariffs", default=str(HERE / "tariffs.json"))
    r.add_argument("--brief", action="store_true")
    args = ap.parse_args()
    return cmd_report(args) if args.cmd == "report" else cmd_list(args)


if __name__ == "__main__":
    raise SystemExit(main())
