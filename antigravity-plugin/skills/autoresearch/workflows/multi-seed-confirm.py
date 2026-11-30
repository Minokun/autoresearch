# Antigravity run_workflow template for multi-seed confirmation (Confirm: stage).
# Launch via run_workflow(ScriptPath="<skill_dir>/workflows/multi-seed-confirm.py", Args={...}).
import json
import math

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


async def eval_seed(seed):
    cmd = verify_template.replace("{seed}", str(seed))
    try:
        return await agent(
            f"Run exactly this evaluation command in the current workspace and parse its numeric scalar output:\n`{cmd}`\n"
            "Do NOT modify any files. Return seed, status ('ok' or 'error'), numeric metric (or null on failure), and notes via finish.",
            schema=SEED_SCHEMA,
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
print(json.dumps(out, indent=2))
