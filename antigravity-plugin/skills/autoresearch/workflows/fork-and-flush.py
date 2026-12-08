# Antigravity run_workflow template for Fork-and-Flush parallel rounds.
# Launch via run_workflow(ScriptPath="<skill_dir>/workflows/fork-and-flush.py", Args={...}).
import json
import os

goal = args["goal"]
scope = args["scope"]
metric = args["metric"]
direction = args.get("direction", "higher_is_better")
verify_cmd = args["verify_cmd"]
guard_cmd = args.get("guard_cmd", "")
incumbent_sha = args["incumbent_sha"]
incumbent_metric = float(args["incumbent_metric"])
origin_repo = os.path.abspath(args.get("origin_repo") or os.getcwd())
raw_results_tsv = args["results_tsv"]
results_tsv = (
    raw_results_tsv
    if os.path.isabs(raw_results_tsv)
    else os.path.abspath(os.path.join(origin_repo, raw_results_tsv))
)
raw_sim_path = args.get("sim_memory_path", "")
sim_memory_path = (
    (raw_sim_path if os.path.isabs(raw_sim_path) else os.path.abspath(os.path.join(origin_repo, raw_sim_path)))
    if raw_sim_path
    else ""
)
symlink_paths = args.get("symlink_paths") or []
budget = int(args.get("budget", 2))
branches = args["branches"]
shared_resource = bool(args.get("shared_resource", False))
workspace_mode = args.get("workspace_mode", "share")

BRANCH_SCHEMA = {
    "type": "object",
    "properties": {
        "branch_id": {"type": "string"},
        "kind": {"type": "string"},
        "status": {"type": "string"},
        "best_metric": {"type": ["number", "null"]},
        "best_sha": {"type": ["string", "null"]},
        "kept_commits": {"type": "array", "items": {"type": "string"}},
        "summary": {"type": "string"},
    },
    "required": ["branch_id", "kind", "status", "best_metric", "best_sha", "kept_commits", "summary"],
}


def build_prompt(branch):
    kind = branch.get("kind", "random")
    assigned = branch.get("assigned_experiment", "")
    guided_block = (
        f"- Assigned first experiment (test this in iteration 1): {assigned}"
        if kind == "guided" and assigned
        else "- Instruction: You are a random fresh-context branch: inspect the code, git log, and TSV, then choose your own ideas."
    )
    sim_block = (
        f"SIM Memory (read-only historical artifact): {sim_memory_path}\n"
        "  - Check provenance (dataset/policy/metric) before trusting an entry; reuse root-cause rationale while reassessing implementation.\n"
        "  - Retain, revise, replace, or remove prior fixes based on evidence; avoid repeating documented dead-ends without new justification.\n"
        if sim_memory_path
        else ""
    )
    symlink_block = (
        f"Gitignored Verifier/Data Paths (symlink from Origin Repo if absent in share worktree, NEVER `git add`):\n"
        f"  - Origin Repo: {origin_repo}\n"
        f"  - Paths: {json.dumps(symlink_paths, separators=(',', ':'))}\n"
        if symlink_paths
        else f"Origin Repo (for read-only gitignored verifiers/data if needed): {origin_repo}\n"
    )
    return (
        "Autoresearch Fork-and-Flush Branch Worker\n"
        "Rules:\n"
        "1. Verify-before-Commit: only commit changes that improve the metric and pass Guard.\n"
        "2. Never reset, amend, or overwrite tag `autoresearch/incumbent` (if tagging locally, pass `git -c tag.gpgsign=false tag -f`).\n"
        "3. Do NOT push or deploy.\n"
        "4. Return your best metric, best SHA, kept commit SHAs, and a concise summary via finish.\n"
        "\nShared Run Context:\n"
        f"Goal: {goal}\n"
        f"Scope: {scope}\n"
        f"Metric ({direction}): {metric}\n"
        f"Verify: {verify_cmd}\n"
        f"Guard: {guard_cmd or 'none'}\n"
        f"Results TSV (read-only reference): {results_tsv}\n"
        f"{symlink_block}"
        f"{sim_block}"
        "\nBranch Assignment:\n"
        f"- Branch ID: {branch['branch_id']}\n"
        f"- Kind: {kind}\n"
        f"- Budget: up to {int(branch.get('budget', budget))} iterations\n"
        f"- Incumbent SHA: {incumbent_sha}\n"
        f"- Incumbent Metric: {incumbent_metric}\n"
        f"{guided_block}"
    )


async def run_branch(branch):
    try:
        return await agent(
            build_prompt(branch),
            schema=BRANCH_SCHEMA,
            role=f"Fork {branch['branch_id']} ({branch.get('kind', 'random')})",
            workspace=workspace_mode,
        )
    except Exception as exc:
        return {
            "branch_id": branch.get("branch_id", "unknown"),
            "kind": branch.get("kind", "random"),
            "status": "error",
            "best_metric": None,
            "best_sha": None,
            "kept_commits": [],
            "summary": f"Branch failed safely: {exc}",
        }


phase(f"Fork-and-Flush ({'sequential' if shared_resource else 'parallel'} x {len(branches)})")
if shared_resource:
    results = await pipeline(branches, run_branch)
else:
    results = await parallel(branches, run_branch)

valid = [
    r for r in results
    if r.get("status") not in ("crash", "error") and isinstance(r.get("best_metric"), (int, float))
]

winner = None
if valid:
    if direction == "lower_is_better":
        winner = min(valid, key=lambda r: r["best_metric"])
    else:
        winner = max(valid, key=lambda r: r["best_metric"])

beat_incumbent = False
if winner is not None:
    if direction == "lower_is_better":
        beat_incumbent = winner["best_metric"] < incumbent_metric
    else:
        beat_incumbent = winner["best_metric"] > incumbent_metric

summary = {
    "incumbent_sha": incumbent_sha,
    "incumbent_metric": incumbent_metric,
    "direction": direction,
    "winner": winner,
    "beat_incumbent": beat_incumbent,
    "results": results,
}
log(f"Winner: {winner['branch_id'] if winner else 'none'} | beat_incumbent={beat_incumbent}")
print(json.dumps(summary, separators=(",", ":")))
