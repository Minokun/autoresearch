# Antigravity run_workflow template for multi-seed confirmation (Confirm: stage).
# Launch via run_workflow(ScriptPath="<skill_dir>/workflows/multi-seed-confirm.py", Args={...}).
import asyncio
import json
import math
import re

verify_template = args["verify_template"]  # e.g. "python eval.py --seed {seed}"
seeds = args.get("seeds", [42, 123, 2026])
incumbent_metric = float(args["incumbent_metric"])
direction = args.get("direction", "higher_is_better")
min_delta = float(args.get("min_delta", 0.0))
shared_resource = bool(args.get("shared_resource", False))

SEED_SCHEMA = {
    "type": "object",
    "properties": {
        "seed": {"type": ["integer", "string"]},
        "status": {"type": "string"},
        "metric": {"type": ["number", "null"]},
        "notes": {"type": "string"},
    },
    "required": ["seed", "status", "metric", "notes"],
}

STATIC_SEED_RULES = (
    "Rules:\n"
    "1. Do NOT modify any files.\n"
    "2. Run the evaluation command in the current workspace (or parse the captured stdout if already produced) and extract its numeric scalar metric.\n"
    "3. Return seed, status ('ok' or 'error'), numeric metric (or null on failure), and concise notes via finish.\n"
)

_NUM_RE = re.compile(r"(?<![A-Za-z_])[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?(?![A-Za-z_])")


def _extract_json_metric(obj):
    if isinstance(obj, (int, float)) and not isinstance(obj, bool):
        val = float(obj)
        return val if math.isfinite(val) else None
    if isinstance(obj, dict) and "metric" in obj:
        raw = obj["metric"]
        if isinstance(raw, (int, float)) and not isinstance(raw, bool):
            val = float(raw)
            return val if math.isfinite(val) else None
    return None


def _parse_deterministic_metric(stdout_text):
    text = (stdout_text or "").strip()
    if not text:
        return None
    try:
        parsed = json.loads(text)
        val = _extract_json_metric(parsed)
        if val is not None:
            return val
    except Exception:
        pass
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    for ln in reversed(lines):
        if ln.startswith("{"):
            try:
                val = _extract_json_metric(json.loads(ln))
                if val is not None:
                    return val
            except Exception:
                pass
    # Only accept a trailing number when stdout is compact/scalar-like rather than multi-sentence prose.
    last_line = lines[-1] if lines else ""
    if len(last_line) <= 120:
        matches = _NUM_RE.findall(last_line)
        if matches and len(last_line.split()) <= 4:
            try:
                val = float(matches[-1])
                if math.isfinite(val):
                    return val
            except ValueError:
                pass
    matches = _NUM_RE.findall(text)
    if matches and len(text.splitlines()) <= 2 and len(text.split()) <= 4:
        try:
            val = float(matches[-1])
            if math.isfinite(val):
                return val
        except ValueError:
            pass
    return None


async def eval_seed(seed):
    cmd = verify_template.replace("{seed}", str(seed))
    try:
        proc = await asyncio.create_subprocess_shell(
            cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout_bytes, stderr_bytes = await proc.communicate()
        stdout_text = stdout_bytes.decode("utf-8", errors="replace")
        stderr_text = stderr_bytes.decode("utf-8", errors="replace")
        if proc.returncode != 0:
            err_msg = (stderr_text.strip() or stdout_text.strip() or f"exit code {proc.returncode}")[:300]
            return {"seed": seed, "status": "error", "metric": None, "notes": err_msg}
        parsed = _parse_deterministic_metric(stdout_text)
        if parsed is not None:
            return {"seed": seed, "status": "ok", "metric": parsed, "notes": "deterministic subprocess parse"}
        return await agent(
            STATIC_SEED_RULES + f"\nSeed: {seed}\nCommand: `{cmd}`\nCaptured stdout:\n{stdout_text[:2000]}",
            schema=SEED_SCHEMA,
            model="flash_lite",
            role=f"Confirm seed {seed}",
            workspace="inherit",
        )
    except Exception as exc:
        return {"seed": seed, "status": "error", "metric": None, "notes": str(exc)}


phase(f"Multi-seed confirmation ({len(seeds)} seeds)")
if shared_resource:
    results = await pipeline(seeds, eval_seed)
else:
    results = await parallel(seeds, eval_seed)

vals = [float(r["metric"]) for r in results if r.get("status") == "ok" and isinstance(r.get("metric"), (int, float))]
verdict = "DISCARD_NOISE"
mean = None
stddev = None
worst = None
mean_delta = None

if vals:
    mean = sum(vals) / len(vals)
    variance = sum((v - mean) ** 2 for v in vals) / len(vals)
    stddev = math.sqrt(variance)
    worst = max(vals) if direction == "lower_is_better" else min(vals)
    mean_delta = (incumbent_metric - mean) if direction == "lower_is_better" else (mean - incumbent_metric)
    passes_min = mean_delta > 0 and mean_delta >= min_delta
    passes_sigma = (mean_delta > 0) if stddev == 0 else (mean_delta >= 1.5 * stddev)
    if passes_min and passes_sigma:
        verdict = "CONFIRMED"

out = {
    "verdict": verdict,
    "direction": direction,
    "samples": len(vals),
    "incumbent_metric": incumbent_metric,
    "mean_metric": mean,
    "stddev_metric": stddev,
    "worst_seed_metric": worst,
    "mean_delta": mean_delta,
    "min_delta": min_delta,
    "results": results,
}
log(f"Multi-seed verdict: {verdict} (mean={mean}, std={stddev})")
print(json.dumps(out, separators=(",", ":")))
