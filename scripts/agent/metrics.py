#!/usr/bin/env python3
"""Deterministic agent-run metrics from subagent transcripts (no LLM).

  metrics.py collect --manifest M.jsonl --transcripts DIR [--ledger OUT.jsonl] [--tariffs T.json]
  metrics.py report  --ledger L.jsonl

Manifest (JSONL, one line per agent run; this is how runs are separated, never by directory scan):
  {"run_id","agent_id","label","role","wave","tasks":[...],"purpose",
   "status":"ok|failed|no_result|partial","invocations":1,"failed_invocations":0,"rerun_of":null}
Transcript for an agent is found as DIR/<agent_id>.output, DIR/agent-<agent_id>.jsonl, or DIR/**/agent-<agent_id>.jsonl.

Ledger record sections are kept apart: `raw` (counted from the transcript), `derived` (computed from raw
and the manifest), `estimate` (API cost, only when a tariff for the model exists in the tariffs file; else null).
Unavailable values are null. Dedup: usage by message.id (last occurrence wins), tool calls by tool_use id.
"""
from __future__ import annotations

import argparse
import collections
import json
import sys
from datetime import datetime
from pathlib import Path

TOKEN_KEYS = ("input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")


def find_transcript(directory: Path, agent_id: str) -> Path | None:
    for name in (f"{agent_id}.output", f"agent-{agent_id}.jsonl"):
        p = directory / name
        if p.is_file():
            return p
    hits = sorted(directory.rglob(f"agent-{agent_id}.jsonl"))
    return hits[0] if hits else None


def _ts(s):
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except (AttributeError, ValueError):
        return None


def parse_transcript(path: Path) -> dict:
    usage: dict[str, dict] = {}
    models = collections.Counter()
    tools: dict[str, str] = {}
    reads: list[str] = []
    stamps = []
    for i, line in enumerate(path.read_text(encoding="utf-8", errors="replace").splitlines()):
        try:
            o = json.loads(line)
        except ValueError:
            continue
        if not isinstance(o, dict):
            continue
        t = _ts(o.get("timestamp"))
        if t:
            stamps.append(t)
        m = o.get("message") if isinstance(o.get("message"), dict) else {}
        u = m.get("usage")
        if isinstance(u, dict):
            mid = m.get("id") or f"line{i}"
            usage[mid] = {k: u.get(k) for k in TOKEN_KEYS}
            if m.get("model"):
                models[m["model"]] = 1
        c = m.get("content")
        if isinstance(c, list):
            for b in c:
                if isinstance(b, dict) and b.get("type") == "tool_use":
                    bid = b.get("id") or f"blk{i}-{len(tools)}"
                    if bid not in tools:
                        tools[bid] = b.get("name") or "?"
                        inp = b.get("input")
                        if b.get("name") == "Read" and isinstance(inp, dict) and inp.get("file_path"):
                            reads.append(inp["file_path"])
    sums = {k: None for k in TOKEN_KEYS}
    if usage:
        for k in TOKEN_KEYS:
            vals = [u[k] for u in usage.values() if isinstance(u.get(k), (int, float))]
            sums[k] = int(sum(vals)) if vals else None
    ctx = [sum((u.get(k) or 0) for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
           for u in usage.values()]
    dur = (max(stamps) - min(stamps)).total_seconds() if len(stamps) > 1 else None
    return {
        "raw": {**sums, "turns": len(usage) or None, "tool_calls": len(tools),
                "tool_calls_by_name": dict(collections.Counter(tools.values())),
                "duration_s": dur, "models_observed": sorted(models),
                "start": min(stamps).isoformat() if stamps else None, "end": max(stamps).isoformat() if stamps else None},
        "ctx_per_turn": ctx, "reads": reads,
    }


def estimate(raw: dict, tariffs: dict) -> dict | None:
    """Cost estimate only from an explicit tariff entry (model, source, as_of recorded there); never guessed."""
    for model in raw.get("models_observed") or []:
        for t in tariffs.get("tariffs", []):
            if t.get("model") == model and all(t.get(k) is not None for k in ("input", "output", "cache_write", "cache_read")):
                if any(raw.get(k) is None for k in TOKEN_KEYS):
                    return None
                usd = (raw["input_tokens"] * t["input"] + raw["output_tokens"] * t["output"]
                       + raw["cache_creation_input_tokens"] * t["cache_write"] + raw["cache_read_input_tokens"] * t["cache_read"]) / 1e6
                return {"usd": round(usd, 4), "model": model, "tariff_source": t.get("source"), "tariff_as_of": t.get("as_of"),
                        "unit": t.get("unit", "usd_per_million_tokens")}
    return None


def collect(args) -> int:
    directory = Path(args.transcripts)
    tariffs = json.loads(Path(args.tariffs).read_text()) if args.tariffs and Path(args.tariffs).is_file() else {"tariffs": []}
    manifest = [json.loads(l) for l in Path(args.manifest).read_text().splitlines() if l.strip()]
    parsed = {}
    for e in manifest:
        p = find_transcript(directory, e["agent_id"])
        parsed[e["agent_id"]] = parse_transcript(p) if p else None
    readers = collections.defaultdict(set)
    for aid, pr in parsed.items():
        for path in (pr or {}).get("reads", []):
            readers[path].add(aid)
    cross_dup = sum(len(a) - 1 for a in readers.values() if len(a) > 1)
    out = []
    for e in manifest:
        pr = parsed[e["agent_id"]]
        n_tasks = max(len(e.get("tasks") or []), 1)
        if pr is None:
            raw = None
            derived = None
            est = None
        else:
            raw = pr["raw"]
            billed_new = None if any(raw[k] is None for k in ("input_tokens", "output_tokens", "cache_creation_input_tokens")) else \
                raw["input_tokens"] + raw["output_tokens"] + raw["cache_creation_input_tokens"]
            reads = pr["reads"]
            derived = {
                "new_tokens_total": billed_new,  # input + output + cache_creation (cache reads excluded)
                "new_tokens_per_task": None if billed_new is None else round(billed_new / n_tasks),
                "avg_input_context_per_turn": round(sum(pr["ctx_per_turn"]) / len(pr["ctx_per_turn"])) if pr["ctx_per_turn"] else None,
                "reads_total": len(reads), "reads_distinct_paths": len(set(reads)),
                "reads_repeated_same_agent": len(reads) - len(set(reads)),
                "invocations": e.get("invocations", 1), "failed_invocations": e.get("failed_invocations", 0),
                "is_rerun": bool(e.get("rerun_of")),
            }
            est = estimate(raw, tariffs)
        out.append({"record": "agent_run", **{k: e.get(k) for k in ("run_id", "agent_id", "label", "role", "wave", "tasks", "purpose", "status", "rerun_of")},
                    "raw": raw, "derived": derived, "estimate": est})
    out.append({"record": "run_summary", "run_id": manifest[0].get("run_id") if manifest else None, "agents": len(manifest),
                "transcripts_missing": [e["agent_id"] for e in manifest if parsed[e["agent_id"]] is None],
                "cross_agent_duplicate_reads": cross_dup,
                "paths_read_by_multiple_agents": sum(1 for a in readers.values() if len(a) > 1)})
    text = "\n".join(json.dumps(r, sort_keys=True) for r in out) + "\n"
    if args.ledger:
        Path(args.ledger).parent.mkdir(parents=True, exist_ok=True)
        Path(args.ledger).write_text(text)
    print(f"collected {len(manifest)} agent runs; missing transcripts: {out[-1]['transcripts_missing']}")
    return 0


def _n(v):
    return "null" if v is None else f"{v:,}"


def report(args) -> int:
    recs = [json.loads(l) for l in Path(args.ledger).read_text().splitlines() if l.strip()]
    runs = [r for r in recs if r["record"] == "agent_run"]
    print(f"{'label':<16}{'role':<22}{'turns':>6}{'tools':>6}{'input':>8}{'output':>9}{'cc':>10}{'cread':>12}{'ctx/turn':>10}{'dur_s':>7}")
    by_role = collections.defaultdict(lambda: collections.Counter())
    for r in runs:
        raw, d = r["raw"], r["derived"]
        if not raw:
            print(f"{r['label']:<16}{r['role']:<22}  (no transcript)")
            continue
        print(f"{r['label']:<16}{r['role']:<22}{_n(raw['turns']):>6}{raw['tool_calls']:>6}{_n(raw['input_tokens']):>8}{_n(raw['output_tokens']):>9}"
              f"{_n(raw['cache_creation_input_tokens']):>10}{_n(raw['cache_read_input_tokens']):>12}{_n(d['avg_input_context_per_turn']):>10}{_n(None if raw['duration_s'] is None else round(raw['duration_s'])):>7}")
        for k in TOKEN_KEYS + ("turns", "tool_calls"):
            by_role[r["role"]][k] += raw[k] or 0
        by_role[r["role"]]["failed_invocations"] += d["failed_invocations"]
        by_role[r["role"]]["runs"] += 1
    print("\nby role (sums):")
    tot = collections.Counter()
    for role, c in sorted(by_role.items()):
        tot.update(c)
        print(f"  {role:<22} runs={c['runs']} turns={c['turns']:,} in={c['input_tokens']:,} out={c['output_tokens']:,} cc={c['cache_creation_input_tokens']:,} cread={c['cache_read_input_tokens']:,} failed_invocations={c['failed_invocations']}")
    print(f"  {'TOTAL':<22} runs={tot['runs']} turns={tot['turns']:,} in={tot['input_tokens']:,} out={tot['output_tokens']:,} cc={tot['cache_creation_input_tokens']:,} cread={tot['cache_read_input_tokens']:,} failed_invocations={tot['failed_invocations']}")
    summ = [r for r in recs if r["record"] == "run_summary"]
    for s in summ:
        print(f"run {s['run_id']}: cross-agent duplicate reads={s['cross_agent_duplicate_reads']} (paths read by >1 agent: {s['paths_read_by_multiple_agents']}); missing transcripts={s['transcripts_missing']}")
    est = [r["estimate"] for r in runs if r["estimate"]]
    print(f"estimated cost: {'sum $' + str(round(sum(e['usd'] for e in est), 2)) + f' over {len(est)} runs with a tariff' if est else 'null (no tariff entries; add scripts/agent/tariffs.json with model, source, as_of)'}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("collect")
    c.add_argument("--manifest", required=True)
    c.add_argument("--transcripts", required=True)
    c.add_argument("--ledger")
    c.add_argument("--tariffs")
    r = sub.add_parser("report")
    r.add_argument("--ledger", required=True)
    a = ap.parse_args()
    return collect(a) if a.cmd == "collect" else report(a)


if __name__ == "__main__":
    sys.exit(main())
