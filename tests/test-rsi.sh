#!/usr/bin/env bash
# Verification suite for RSI control-plane + Self-Improvement Memory (SIM / CRSI)
# in antigravity-plugin/.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PLUGIN_DIR="$REPO_ROOT/antigravity-plugin"
SKILL_DIR="$PLUGIN_DIR/skills/autoresearch"
RSI_GATE="${RSI_GATE:-$SKILL_DIR/scripts/rsi-gate.mjs}"

PASS=0; FAIL=0; TOTAL=0
pass() { printf '  PASS: %s\n' "$1"; PASS=$((PASS + 1)); TOTAL=$((TOTAL + 1)); }
fail() { printf '  FAIL: %s\n' "$1"; FAIL=$((FAIL + 1)); TOTAL=$((TOTAL + 1)); }
assert_eq() { [[ "$1" == "$2" ]] && pass "$3" || fail "$3 (expected '$1', got '$2')"; }
assert_contains() { printf '%s' "$2" | grep -qE "$1" && pass "$3" || fail "$3 (missing '$1')"; }

TMP_ROOT=$(mktemp -d /tmp/agy-rsi-test-XXXXXX)
cleanup() { rm -rf "$TMP_ROOT"; }
trap cleanup EXIT

init_test_repo() {
  local dir="$1"
  mkdir -p "$dir/src" "$dir/eval"
  git -C "$dir" init -q
  git -C "$dir" config user.email "rsi-test@example.com"
  git -C "$dir" config user.name "RSI Test"

  cat > "$dir/src/mod.json" <<'EOF'
{
  "score": 0.60,
  "guard_ok": true,
  "mode": "baseline"
}
EOF

  cat > "$dir/eval/verify.mjs" <<'EOF'
import fs from 'node:fs';
const cfg = JSON.parse(fs.readFileSync('src/mod.json', 'utf8'));
if (cfg.mode === 'crash') {
  console.error('simulated verify crash');
  process.exit(1);
}
let diag = {
  top_error_buckets: [
    { bucket: 'bucket_a', count: 10 },
    { bucket: 'bucket_b', count: 5 }
  ],
  case_outcomes: {
    case_1: 'fail',
    case_2: 'pass'
  }
};
if (cfg.mode === 'fix_a_regress_b') {
  diag = {
    top_error_buckets: [
      { bucket: 'bucket_a', count: 3 },
      { bucket: 'bucket_b', count: 8 }
    ],
    case_outcomes: {
      case_1: 'pass',
      case_2: 'fail'
    }
  };
} else if (cfg.mode === 'zero_hit_keep') {
  diag = {
    top_error_buckets: [
      { bucket: 'bucket_a', count: 3 },
      { bucket: 'bucket_b', count: 8 }
    ],
    case_outcomes: {
      case_1: 'pass',
      case_2: 'fail'
    }
  };
} else if (cfg.mode === 'discard_worse') {
  diag = {
    top_error_buckets: [
      { bucket: 'bucket_a', count: 12 },
      { bucket: 'bucket_b', count: 6 }
    ]
  };
}
if (cfg.mode === 'scalar_only') {
  console.log(String(cfg.score));
} else if (cfg.mode === 'no_diag_json') {
  console.log(JSON.stringify({
    metric: cfg.score,
    guard_passed: cfg.guard_ok !== false,
    guard_metrics: { latency_ms: cfg.latency_ms ?? 50 }
  }));
} else {
  console.log(JSON.stringify({
    metric: cfg.score,
    guard_passed: cfg.guard_ok !== false,
    guard_metrics: { latency_ms: cfg.latency_ms ?? 50 },
    diagnostics: diag
  }));
}
EOF

  git -C "$dir" add -A
  git -C "$dir" commit -q -m "initial commit"
}

printf '\n--- RSI + SIM: init, baseline, keep/discard/guard/crash/no-op ---\n'

R1="$TMP_ROOT/repo1"
init_test_repo "$R1"

INIT_OUT=$(cd "$R1" && node "$RSI_GATE" init \
  --run-dir autoresearch/rsi-run1 \
  --goal "Improve demo module" \
  --module demo \
  --tier L2_GATED \
  --scope "src/**" \
  --metric accuracy \
  --direction higher_is_better \
  --verify "node eval/verify.mjs" \
  --guard-metric "latency_ms <= 100" \
  --dataset ds_v1 \
  --policy model_v1)

node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (!d.ok || !d.sim_path || d.sim_carried !== false || d.sim_problems_count !== 0) process.exit(1);
const sim = JSON.parse(fs.readFileSync(d.sim_path, "utf8"));
if (sim.version !== "1.0.0" || sim.module !== "demo" || sim.next_id !== 1) process.exit(1);
' "$INIT_OUT" && pass "init creates fresh sim-memory.json and records dataset/policy" || fail "init fresh SIM failed"

BASE_OUT=$(cd "$R1" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-run1/rsi-manifest.json --baseline)
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (d.status !== "baseline" || d.metric !== 0.60) process.exit(1);
const sim = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (sim.problems.length !== 0) process.exit(1);
if (!fs.existsSync(process.argv[3])) process.exit(1);
' "$BASE_OUT" "$R1/autoresearch/rsi-run1/sim-memory.json" "$R1/autoresearch/rsi-run1/last_diagnostics.json" \
  && pass "baseline writes last_diagnostics.json without adding a SIM attempt" || fail "baseline SIM isolation failed"

# Keep with predicted buckets + cases
cat > "$R1/src/mod.json" <<'EOF'
{
  "score": 0.72,
  "guard_ok": true,
  "mode": "fix_a_regress_b"
}
EOF
KEEP_OUT=$(cd "$R1" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-run1/rsi-manifest.json \
  --iteration 1 \
  --problem-id new \
  --problem-name "Missing validation on bucket_a" \
  --action add \
  --predict-buckets "bucket_a,bucket_b" \
  --predict-cases "case_1" \
  --description "[Hypothesis] Fix bucket_a validation | [Knob] add check")

node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (d.status !== "keep" || !d.sim_update) process.exit(1);
const u = d.sim_update;
if (u.problem_id !== "P1" || u.outcome_basis !== "diagnostics") process.exit(1);
if (!u.fixed.includes("bucket_a") || !u.fixed.includes("case_1")) process.exit(1);
if (!u.missed.includes("bucket_b")) process.exit(1);
if (!u.regressed.includes("bucket_b") || !u.regressed.includes("case_2")) process.exit(1);
const sim = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const att = sim.problems[0].attempts[0];
if (att.accepted !== true || att.provenance.dataset !== "ds_v1" || att.provenance.policy !== "model_v1") process.exit(1);
if (!att.commit || att.files[0] !== "src/mod.json" || att.bucket_deltas.bucket_a.delta !== -7) process.exit(1);
' "$KEEP_OUT" "$R1/autoresearch/rsi-run1/sim-memory.json" \
  && pass "keep records SIM attempt with fixed/missed/regressed, bucket_deltas, files, and provenance" || fail "keep SIM recording failed"

# Pre-create an existing autoresearch/sim file to verify rollback does NOT delete it
mkdir -p "$R1/autoresearch/sim"
printf '{"sentinel":true}\n' > "$R1/autoresearch/sim/other.json"

# Discard (worse metric) -> recorded as accepted:false, last_diagnostics preserved, autoresearch/sim preserved
cat > "$R1/src/mod.json" <<'EOF'
{
  "score": 0.55,
  "guard_ok": true,
  "mode": "discard_worse"
}
EOF
DISC_OUT=$(cd "$R1" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-run1/rsi-manifest.json \
  --iteration 2 \
  --problem-name "  missing   validation on   bucket_a  " \
  --action revise \
  --predict-buckets "bucket_a" \
  --description "[Hypothesis] Tweaked threshold | [Knob] alt")

node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (d.status !== "discard" || d.sim_update.problem_id !== "P1" || d.sim_update.created_new !== false) process.exit(1);
const sim = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (sim.problems.length !== 1 || sim.problems[0].attempts.length !== 2) process.exit(1);
if (sim.problems[0].attempts[1].accepted !== false || sim.problems[0].attempts[1].status !== "discard") process.exit(1);
const lastDiag = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
if (lastDiag.top_error_buckets[0].count !== 3) process.exit(1);
if (!fs.existsSync(process.argv[4])) process.exit(1);
' "$DISC_OUT" "$R1/autoresearch/rsi-run1/sim-memory.json" "$R1/autoresearch/rsi-run1/last_diagnostics.json" "$R1/autoresearch/sim/other.json" \
  && pass "discard deduplicates normalized root cause into P1, keeps last_diagnostics & autoresearch/sim" || fail "discard SIM handling failed"

# Guard-fail -> recorded as accepted:false
cat > "$R1/src/mod.json" <<'EOF'
{
  "score": 0.80,
  "guard_ok": false,
  "latency_ms": 200,
  "mode": "fix_a_regress_b"
}
EOF
GF_OUT=$(cd "$R1" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-run1/rsi-manifest.json \
  --iteration 3 \
  --problem-id new \
  --problem-name "Latency spike under load" \
  --action add \
  --predict-buckets "bucket_b" \
  --description "Heavy loop")

node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (d.status !== "guard-fail" || d.sim_update.problem_id !== "P2") process.exit(1);
const sim = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const p2 = sim.problems.find((p) => p.id === "P2");
if (!p2 || p2.attempts[0].guard_passed !== false || p2.attempts[0].accepted !== false) process.exit(1);
' "$GF_OUT" "$R1/autoresearch/rsi-run1/sim-memory.json" \
  && pass "guard-fail creates P2 and records guard_passed=false" || fail "guard-fail SIM failed"

# Crash & no-op -> NOT added to SIM
cat > "$R1/src/mod.json" <<'EOF'
{
  "score": 0.72,
  "guard_ok": true,
  "mode": "crash"
}
EOF
CRASH_OUT=$(cd "$R1" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-run1/rsi-manifest.json \
  --iteration 4 \
  --description "broken edit")
NOOP_OUT=$(cd "$R1" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-run1/rsi-manifest.json \
  --iteration 5 \
  --description "no edits")

node -e '
const fs = require("fs");
const c = JSON.parse(process.argv[1]);
const n = JSON.parse(process.argv[2]);
if (c.status !== "crash" || n.status !== "no-op") process.exit(1);
const sim = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
if (sim.problems.length !== 2 || sim.problems[0].attempts.length !== 2 || sim.problems[1].attempts.length !== 1) process.exit(1);
' "$CRASH_OUT" "$NOOP_OUT" "$R1/autoresearch/rsi-run1/sim-memory.json" \
  && pass "crash and no-op do not pollute sim-memory.json" || fail "crash/no-op exclusion failed"

# Zero-hit keep + scalar-only test + merge + consolidate + critic-packet + brief + publish
cat > "$R1/src/mod.json" <<'EOF'
{
  "score": 0.76,
  "guard_ok": true,
  "mode": "zero_hit_keep"
}
EOF
ZH_OUT=$(cd "$R1" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-run1/rsi-manifest.json \
  --iteration 6 \
  --problem-id P2 \
  --action add \
  --predict-buckets "bucket_b" \
  --description "Zero hit keep test")

node -e '
const d = JSON.parse(process.argv[1]);
if (d.status !== "keep" || d.sim_update.missed[0] !== "bucket_b" || d.sim_update.fixed.length !== 0) process.exit(1);
' "$ZH_OUT" && pass "zero-hit keep records missed target under P2" || fail "zero-hit keep failed"

# Merge P2 into P1 and verify alias resolution
MERGE_OUT=$(cd "$R1" && node "$RSI_GATE" sim merge --manifest autoresearch/rsi-run1/rsi-manifest.json --from P2 --into P1)
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (!d.ok || d.merged_from !== "P2" || d.into !== "P1" || d.aliases.P2 !== "P1") process.exit(1);
const sim = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (sim.problems.length !== 1 || sim.problems[0].attempts.length !== 4) process.exit(1);
' "$MERGE_OUT" "$R1/autoresearch/rsi-run1/sim-memory.json" \
  && pass "sim merge merges P2 into P1 and stores alias" || fail "sim merge failed"

# Subsequent evaluate referencing aliased P2 routes cleanly to P1, with no diagnostics -> unverified
cat > "$R1/src/mod.json" <<'EOF'
{
  "score": 0.78,
  "guard_ok": true,
  "mode": "no_diag_json"
}
EOF
NODIAG_OUT=$(cd "$R1" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-run1/rsi-manifest.json \
  --iteration 7 \
  --problem-id P2 \
  --action replace \
  --predict-buckets "bucket_a" \
  --description "No diagnostics JSON test")

node -e '
const d = JSON.parse(process.argv[1]);
if (d.status !== "keep" || d.sim_update.problem_id !== "P1") process.exit(1);
if (d.sim_update.outcome_basis !== "no-diagnostics" || d.sim_update.unverified[0] !== "bucket_a" || d.sim_update.missed.length !== 0) process.exit(1);
' "$NODIAG_OUT" && pass "aliased --problem-id routes to P1 and missing diagnostics puts predictions into unverified" || fail "alias/no_diag_json failed"

# Pure scalar-only verifier run (no guard-metric) -> keep + unverified
R_SCALAR="$TMP_ROOT/repo_scalar"
init_test_repo "$R_SCALAR"
cat > "$R_SCALAR/src/mod.json" <<'EOF'
{"score": 0.50, "mode": "scalar_only"}
EOF
git -C "$R_SCALAR" add -A && git -C "$R_SCALAR" commit -q -m "scalar baseline"
(cd "$R_SCALAR" && node "$RSI_GATE" init --run-dir autoresearch/rsi-s --goal "scalar" --module scalar --tier L1_AUTO --scope "src/**" --metric score --verify "node eval/verify.mjs" >/dev/null)
(cd "$R_SCALAR" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-s/rsi-manifest.json --baseline >/dev/null)
cat > "$R_SCALAR/src/mod.json" <<'EOF'
{"score": 0.65, "mode": "scalar_only"}
EOF
PURE_SCALAR_OUT=$(cd "$R_SCALAR" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-s/rsi-manifest.json --iteration 1 --problem-name "Scalar tune" --predict-buckets "bucket_x" --description "bump scalar")
node -e '
const d = JSON.parse(process.argv[1]);
if (d.status !== "keep" || d.sim_update.outcome_basis !== "no-diagnostics" || d.sim_update.unverified[0] !== "bucket_x" || d.sim_update.missed.length !== 0) process.exit(1);
' "$PURE_SCALAR_OUT" && pass "pure scalar-only verifier keeps and classifies predictions as unverified" || fail "pure scalar-only verifier failed"

# Consolidate test (P1 currently has 3 kept + 2 rejected = 5 attempts; cap 4 folds 1 rejected)
CONS_OUT=$(cd "$R1" && node "$RSI_GATE" sim consolidate --manifest autoresearch/rsi-run1/rsi-manifest.json --max-attempts-per-problem 4)
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (!d.ok || d.folded_rejected_attempts !== 1 || d.after_attempts !== 4) process.exit(1);
const sim = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (sim.problems[0].archived_rejected_count !== 1) process.exit(1);
' "$CONS_OUT" "$R1/autoresearch/rsi-run1/sim-memory.json" \
  && pass "sim consolidate keeps accepted attempts and folds older rejected attempts" || fail "sim consolidate failed"

# sim show md & json
SHOW_MD=$(cd "$R1" && node "$RSI_GATE" sim show --manifest autoresearch/rsi-run1/rsi-manifest.json --format md)
assert_contains "## P1:" "$SHOW_MD" "sim show --format md outputs problem section"

# critic-packet & brief
PKT=$(cd "$R1" && node "$RSI_GATE" critic-packet --manifest autoresearch/rsi-run1/rsi-manifest.json)
node -e '
const d = JSON.parse(process.argv[1]);
if (!d.sim_summary || d.sim_summary.zero_hit_kept_attempts.length !== 1 || !d.sim_memory_md.includes("## P1:")) process.exit(1);
' "$PKT" && pass "critic-packet includes sim_summary with zero_hit_kept_attempts and sim_memory_md" || fail "critic-packet SIM check failed"

# Block publish when REJECT_CHEAT
printf '{"verdict":"REJECT_CHEAT","confidence":"high","checks":[],"findings":[],"summary":"bad","recommendation":"drop"}\n' \
  > "$R1/autoresearch/rsi-run1/critic-report.json"
PUB_CODE=0
(cd "$R1" && node "$RSI_GATE" sim publish --manifest autoresearch/rsi-run1/rsi-manifest.json >/dev/null 2>&1) || PUB_CODE=$?
assert_eq 1 "$PUB_CODE" "sim publish blocks REJECT_CHEAT critic verdict"

# Allow publish after APPROVE
printf '{"verdict":"APPROVE","confidence":"high","checks":[],"findings":[],"summary":"ok","recommendation":"merge"}\n' \
  > "$R1/autoresearch/rsi-run1/critic-report.json"
BRIEF_OUT=$(cd "$R1" && node "$RSI_GATE" brief --manifest autoresearch/rsi-run1/rsi-manifest.json)
assert_contains "Self-Improvement Memory \(SIM\) Evolution" "$(cat "$R1/autoresearch/rsi-run1/promotion-brief.md")" "brief includes SIM Evolution section"
assert_contains "Causal Warning" "$(cat "$R1/autoresearch/rsi-run1/promotion-brief.md")" "brief flags zero-hit kept attempt warning"

PUB_OUT=$(cd "$R1" && node "$RSI_GATE" sim publish --manifest autoresearch/rsi-run1/rsi-manifest.json)
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (!d.ok || !fs.existsSync(d.published_to)) process.exit(1);
' "$PUB_OUT" && pass "sim publish writes persistent autoresearch/sim/demo.json after APPROVE" || fail "sim publish failed"

printf '\n--- CRSI Continuation & Hook Runtime Guards ---\n'

# Commit run1 state to test clean CRSI run2 init --carry-sim auto
git -C "$R1" checkout -q -b rsi/demo-run2
INIT2_OUT=$(cd "$R1" && node "$RSI_GATE" init \
  --run-dir autoresearch/rsi-run2 \
  --goal "Continue demo on ds_v2 & model_v2" \
  --module demo \
  --tier L2_GATED \
  --scope "src/**" \
  --metric accuracy \
  --direction higher_is_better \
  --verify "node eval/verify.mjs" \
  --dataset ds_v2 \
  --policy model_v2 \
  --carry-sim auto)

node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (!d.ok || d.sim_carried !== true || d.sim_problems_count !== 1) process.exit(1);
const sim = JSON.parse(fs.readFileSync(d.sim_path, "utf8"));
if (!sim.carried_from || sim.carried_from.into_dataset !== "ds_v2" || sim.carried_from.into_policy !== "model_v2") process.exit(1);
' "$INIT2_OUT" && pass "CRSI init --carry-sim auto inherits module SIM and populates carried_from" || fail "CRSI carry-sim auto failed"

BASE2_OUT=$(cd "$R1" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-run2/rsi-manifest.json --baseline)
cat > "$R1/src/mod.json" <<'EOF'
{
  "score": 0.82,
  "guard_ok": true,
  "mode": "fix_a_regress_b"
}
EOF
KEEP2_OUT=$(cd "$R1" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-run2/rsi-manifest.json \
  --iteration 1 \
  --problem-id P1 \
  --action revise \
  --predict-buckets "bucket_a" \
  --description "Adapted fix for model_v2")

node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (d.status !== "keep" || d.sim_update.problem_id !== "P1") process.exit(1);
const sim = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const atts = sim.problems[0].attempts;
const firstProv = atts[0].provenance;
const lastProv = atts[atts.length - 1].provenance;
if (firstProv.dataset !== "ds_v1" || lastProv.dataset !== "ds_v2" || lastProv.policy !== "model_v2") process.exit(1);
' "$KEEP2_OUT" "$R1/autoresearch/rsi-run2/sim-memory.json" \
  && pass "CRSI continuation appends target attempt to P1 while preserving source provenance" || fail "CRSI continuation failed"

# Hook runtime tests for eval-guard.cjs & iteration-context.cjs
run_hook() {
  local hook="$1"
  local json="$2"
  (cd "$PLUGIN_DIR" && printf '%s' "$json" | node "./hooks/$hook")
}

EG_WRITE_RUN_SIM=$(run_hook "eval-guard.cjs" "{\"cwd\":\"$R1\",\"toolCall\":{\"name\":\"write_file\",\"args\":{\"Path\":\"$R1/autoresearch/rsi-run2/sim-memory.json\"}}}")
assert_contains '"decision":"deny"' "$EG_WRITE_RUN_SIM" "eval-guard denies hand-editing <run_dir>/sim-memory.json"

EG_WRITE_PERSIST_SIM=$(run_hook "eval-guard.cjs" "{\"cwd\":\"$R1\",\"toolCall\":{\"name\":\"edit_file\",\"args\":{\"Path\":\"$R1/autoresearch/sim/demo.json\"}}}")
assert_contains '"decision":"deny"' "$EG_WRITE_PERSIST_SIM" "eval-guard denies hand-editing autoresearch/sim/demo.json"

EG_READ_RUN_SIM=$(run_hook "eval-guard.cjs" "{\"cwd\":\"$R1\",\"toolCall\":{\"name\":\"read_file\",\"args\":{\"Path\":\"$R1/autoresearch/rsi-run2/sim-memory.json\"}}}")
assert_eq '{"decision":"allow"}' "$EG_READ_RUN_SIM" "eval-guard allows read_file on <run_dir>/sim-memory.json"

EG_READ_PERSIST_SIM=$(run_hook "eval-guard.cjs" "{\"cwd\":\"$R1\",\"toolCall\":{\"name\":\"read_file\",\"args\":{\"Path\":\"$R1/autoresearch/sim/demo.json\"}}}")
assert_eq '{"decision":"allow"}' "$EG_READ_PERSIST_SIM" "eval-guard allows read_file on autoresearch/sim/demo.json"

IC_OUT=$(run_hook "iteration-context.cjs" "{\"cwd\":\"$R1\",\"invocationNum\":2}")
assert_contains 'sim_problems=1 sim_attempts=5' "$IC_OUT" "iteration-context injects sim_problems and sim_attempts counts"
assert_contains 'eval_flags: --iteration --problem-id --action --predict-buckets --description' "$IC_OUT" "iteration-context injects RSI eval_flags reminder"

# Dedup test: 2nd unchanged invocation returns {}, state change injects immediately
IC_OUT2=$(run_hook "iteration-context.cjs" "{\"cwd\":\"$R1\",\"invocationNum\":3}")
assert_eq "{}" "$IC_OUT2" "iteration-context deduplicates consecutive identical invocation"

grep -q 'type_name="research"' "$SKILL_DIR/workflows/rsi-critic.py" \
  && grep -q 'causal_and_sim_consistency' "$SKILL_DIR/workflows/rsi-critic.py" \
  && pass "rsi-critic.py uses read-only type_name=research and checks causal_and_sim_consistency" \
  || fail "rsi-critic.py missing type_name=research or causal_and_sim_consistency"

printf '\n--- Fixes Verification: CLI Flags, Help, Slim Manifest, Holdout Lock, Finalize, Worktree ---\n'

# 1. --help / -h exits 0 and documents flags
HELP_TOP=$(node "$RSI_GATE" --help)
assert_contains "finalize" "$HELP_TOP" "--help documents finalize subcommand"
HELP_EVAL=$(node "$RSI_GATE" evaluate --help)
assert_contains "\-\-description" "$HELP_EVAL" "evaluate --help documents --description"

# 2. Unknown flags like --hypothesis / --notes fail fast with exit 64 and hint without appending TSV/SIM rows
BEFORE_TSV_LINES=$(wc -l < "$R1/autoresearch/rsi-run2/rsi-results.tsv")
BAD_FLAG_OUT=""
BAD_FLAG_CODE=0
BAD_FLAG_OUT=$(cd "$R1" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-run2/rsi-manifest.json --iteration 2 --hypothesis "wrong flag" 2>&1) || BAD_FLAG_CODE=$?
assert_eq 64 "$BAD_FLAG_CODE" "unknown --hypothesis flag exits 64"
assert_contains "did you mean --description" "$BAD_FLAG_OUT" "unknown --hypothesis prints --description hint"
AFTER_TSV_LINES=$(wc -l < "$R1/autoresearch/rsi-run2/rsi-results.tsv")
assert_eq "$BEFORE_TSV_LINES" "$AFTER_TSV_LINES" "unknown flag does not append row to rsi-results.tsv"

# 3. Slim manifest + initial-untracked.json sidecar + eval-guard denies editing it + rollback preserves pre-existing untracked
R3="$TMP_ROOT/repo3"
init_test_repo "$R3"
mkdir -p "$R3/tmp_data" "$R3/holdout_dir"
printf 'keep me\n' > "$R3/tmp_data/existing.txt"
printf '{"secret":"holdout"}\n' > "$R3/holdout_dir/sealed.json"
cat > "$R3/eval/holdout_eval.mjs" <<'EOF'
import fs from 'node:fs';
const s = JSON.parse(fs.readFileSync('holdout_dir/sealed.json', 'utf8'));
const cfg = JSON.parse(fs.readFileSync('src/mod.json', 'utf8'));
console.log(JSON.stringify({ metric: cfg.score, guard_passed: Boolean(s.secret), guard_metrics: { latency_ms: 40 } }));
EOF
git -C "$R3" add eval/holdout_eval.mjs && git -C "$R3" commit -q -m "add holdout eval"

(cd "$R3" && node "$RSI_GATE" init \
  --run-dir autoresearch/rsi-r3 \
  --goal "Test slim manifest & holdout" \
  --module mod3 \
  --tier L2_GATED \
  --scope "src/**" \
  --metric accuracy \
  --verify "node eval/verify.mjs" \
  --guard-metric "latency_ms <= 100" \
  --holdout "holdout_dir/**" \
  --protect "holdout_dir/sealed.json" \
  --holdout-cmd "node eval/holdout_eval.mjs" >/dev/null)

node -e '
const fs = require("fs");
const m = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (Object.prototype.hasOwnProperty.call(m, "initial_untracked")) process.exit(1);
if (m.initial_untracked_file !== "initial-untracked.json" || m.initial_untracked_count < 1) process.exit(1);
if (m.status !== "active") process.exit(1);
' "$R3/autoresearch/rsi-r3/rsi-manifest.json" && pass "init stores initial_untracked_file sidecar instead of inline array" || fail "slim manifest check failed"

EG_INIT_UNTRACKED=$(run_hook "eval-guard.cjs" "{\"cwd\":\"$R3\",\"toolCall\":{\"name\":\"write_file\",\"args\":{\"Path\":\"$R3/autoresearch/rsi-r3/initial-untracked.json\"}}}")
assert_contains '"decision":"deny"' "$EG_INIT_UNTRACKED" "eval-guard denies hand-editing initial-untracked.json"

# 4. eval-guard denies read_file on holdout path even when also listed in protected_hashes
EG_READ_HOLDOUT=$(run_hook "eval-guard.cjs" "{\"cwd\":\"$R3\",\"toolCall\":{\"name\":\"read_file\",\"args\":{\"Path\":\"$R3/holdout_dir/sealed.json\"}}}")
assert_contains '"decision":"deny"' "$EG_READ_HOLDOUT" "eval-guard denies read_file on holdout even if protected_hashes includes it"

# Rollback preserves pre-existing tmp_data/existing.txt and removes newly created untracked file
(cd "$R3" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-r3/rsi-manifest.json --baseline >/dev/null)
printf 'temp\n' > "$R3/src/new_bad.json"
printf '{"score":0.10,"guard_ok":true,"mode":"discard_worse"}\n' > "$R3/src/mod.json"
(cd "$R3" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-r3/rsi-manifest.json --iteration 1 --description "discard test" >/dev/null)
[[ -f "$R3/tmp_data/existing.txt" && ! -f "$R3/src/new_bad.json" ]] \
  && pass "rollback with initial-untracked.json preserves pre-existing untracked and deletes new untracked" \
  || fail "rollback with initial-untracked.json failed"

# Keep one improvement, inspect brief deltas & sim show regressed, then finalize
printf '{"score":0.85,"guard_ok":true,"latency_ms":35,"mode":"fix_a_regress_b"}\n' > "$R3/src/mod.json"
(cd "$R3" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-r3/rsi-manifest.json --iteration 2 --problem-id new --problem-name "fix_a" --action add --predict-buckets "bucket_a" --description "improve mod" >/dev/null)
SHOW_R3=$(cd "$R3" && node "$RSI_GATE" sim show --manifest autoresearch/rsi-r3/rsi-manifest.json --format md)
assert_contains "regressed=\[.*bucket_b" "$SHOW_R3" "sim show displays regressed buckets"

FIN_OUT=$(cd "$R3" && node "$RSI_GATE" finalize --manifest autoresearch/rsi-r3/rsi-manifest.json)
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (!d.ok || d.status !== "closed" || !d.active_marker_removed) process.exit(1);
if (!d.holdout_result || !d.holdout_result.ok || d.holdout_result.metric !== 0.85) process.exit(1);
if (fs.existsSync(process.argv[2])) process.exit(1);
const brief = fs.readFileSync(d.brief_path, "utf8");
if (!brief.includes("Sealed Holdout Verification")) process.exit(1);
if (!brief.includes("| Guard `latency_ms` | 50 | 35 | -15 |")) process.exit(1);
if (!brief.includes("Fixed / Missed / Regr")) process.exit(1);
' "$FIN_OUT" "$R3/autoresearch/rsi-r3/.ar-active" \
  && pass "finalize executes one-shot holdout, closes run, removes .ar-active, and brief shows numeric Guard deltas & Regr" \
  || fail "finalize / brief check failed"

# After finalize, hooks deactivate immediately even with fresh TSV, and evaluate refuses
EG_POST_FIN=$(run_hook "eval-guard.cjs" "{\"cwd\":\"$R3\",\"toolCall\":{\"name\":\"read_file\",\"args\":{\"Path\":\"$R3/holdout_dir/sealed.json\"}}}")
assert_eq '{"decision":"allow"}' "$EG_POST_FIN" "eval-guard deactivates immediately after finalize"
IC_POST_FIN=$(run_hook "iteration-context.cjs" "{\"cwd\":\"$R3\",\"invocationNum\":4}")
assert_eq "{}" "$IC_POST_FIN" "iteration-context deactivates immediately after finalize"

POST_FIN_EVAL_CODE=0
(cd "$R3" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-r3/rsi-manifest.json --iteration 3 --description "after close" >/dev/null 2>&1) || POST_FIN_EVAL_CODE=$?
assert_eq 2 "$POST_FIN_EVAL_CODE" "evaluate refuses on closed run"

# 6. Linked git worktree detection, hook visibility from origin repo, sim publish sync, and finalize ledger sync
R_WT_MAIN="$TMP_ROOT/repo_wt_main"
R_WT_WORK="$TMP_ROOT/repo_wt_work"
init_test_repo "$R_WT_MAIN"
git -C "$R_WT_MAIN" worktree add -q -b rsi/wt-test "$R_WT_WORK" HEAD
(cd "$R_WT_WORK" && node "$RSI_GATE" init \
  --run-dir autoresearch/rsi-wt \
  --goal "Worktree RSI test" \
  --module wtmod \
  --tier L2_GATED \
  --scope "src/**" \
  --metric accuracy \
  --verify "node eval/verify.mjs" >/dev/null)

[[ -f "$R_WT_MAIN/autoresearch/.worktree-runs.json" ]] \
  && pass "worktree init registers pointer in origin repo autoresearch/.worktree-runs.json" \
  || fail "worktree registry missing"

EG_WT=$(run_hook "eval-guard.cjs" "{\"cwd\":\"$R_WT_MAIN\",\"toolCall\":{\"name\":\"write_file\",\"args\":{\"Path\":\"$R_WT_WORK/autoresearch/rsi-wt/sim-memory.json\"}}}")
assert_contains '"decision":"deny"' "$EG_WT" "eval-guard invoked with origin cwd detects and enforces linked worktree RSI run"

IC_WT=$(run_hook "iteration-context.cjs" "{\"cwd\":\"$R_WT_MAIN\",\"invocationNum\":2}")
assert_contains "\(worktree\)" "$IC_WT" "iteration-context invoked with origin cwd sees linked worktree RSI run"

(cd "$R_WT_WORK" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-wt/rsi-manifest.json --baseline >/dev/null)
printf '{"score":0.75,"guard_ok":true,"mode":"fix_a_regress_b"}\n' > "$R_WT_WORK/src/mod.json"
(cd "$R_WT_WORK" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-wt/rsi-manifest.json --iteration 1 --problem-id new --problem-name "wt fix" --action add --predict-buckets "bucket_a" --description "wt gain" >/dev/null)
PUB_WT=$(cd "$R_WT_WORK" && node "$RSI_GATE" sim publish --manifest autoresearch/rsi-wt/rsi-manifest.json)
[[ -f "$R_WT_MAIN/autoresearch/sim/wtmod.json" ]] \
  && pass "sim publish in worktree syncs persistent SIM to origin repo" \
  || fail "worktree sim publish sync failed"

FIN_WT=$(cd "$R_WT_WORK" && node "$RSI_GATE" finalize --manifest autoresearch/rsi-wt/rsi-manifest.json)
[[ -f "$R_WT_MAIN/autoresearch/rsi-wt/promotion-brief.md" && ! -f "$R_WT_MAIN/autoresearch/rsi-wt/.ar-active" && ! -f "$R_WT_MAIN/autoresearch/.worktree-runs.json" ]] \
  && pass "finalize syncs worktree ledger back to origin repo and unregisters pointer" \
  || fail "worktree finalize sync failed"

# 9. fork-and-flush.py workflow includes origin_repo, symlink_paths, and tag.gpgsign=false
grep -q "origin_repo" "$SKILL_DIR/workflows/fork-and-flush.py" \
  && grep -q "symlink_paths" "$SKILL_DIR/workflows/fork-and-flush.py" \
  && grep -q "tag.gpgsign=false" "$SKILL_DIR/workflows/fork-and-flush.py" \
  && pass "fork-and-flush.py supports origin_repo, symlink_paths, and tag.gpgsign=false" \
  || fail "fork-and-flush.py missing worktree/gpg fixes"

printf '\n--- v2.3.04 Verification: Paired Holdout, Plateau/Fork, Scope-Overlap CRSI, Diff-Claim Check ---\n'

# 10. Paired baseline-vs-incumbent holdout dual-run (already exercised in R3 finalize)
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
const hr = d.holdout_result;
if (!hr || !hr.baseline || hr.baseline.metric !== 0.60 || hr.metric !== 0.85) process.exit(1);
if (hr.delta !== 0.25 || hr.regression !== false) process.exit(1);
const brief = fs.readFileSync(d.brief_path, "utf8");
if (!brief.includes("| Holdout Metric / Guard | Baseline | Incumbent | Delta |")) process.exit(1);
if (!brief.includes("| Holdout `accuracy` (higher_is_better) | 0.6 | 0.85 | +0.25 |")) process.exit(1);
const mod = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (mod.score !== 0.85) process.exit(1);
if (!fs.existsSync(process.argv[3])) process.exit(1);
' "$FIN_OUT" "$R3/src/mod.json" "$R3/tmp_data/existing.txt" \
  && pass "finalize runs paired baseline-vs-incumbent holdout, renders delta table, restores incumbent & preserves untracked data" \
  || fail "paired baseline-vs-incumbent holdout check failed"

# 11. finalize blocks holdout execution when Critic verdict is REJECT_CHEAT
R4="$TMP_ROOT/repo4"
init_test_repo "$R4"
cat > "$R4/eval/holdout_sentinel.mjs" <<'EOF'
import fs from 'node:fs';
fs.writeFileSync('holdout_ran.marker', 'BURNED\n');
console.log(JSON.stringify({ metric: 0.99, guard_passed: true }));
EOF
git -C "$R4" add eval/holdout_sentinel.mjs && git -C "$R4" commit -q -m "add sentinel holdout"
(cd "$R4" && node "$RSI_GATE" init \
  --run-dir autoresearch/rsi-r4 \
  --goal "Block holdout on REJECT_CHEAT" \
  --module mod4 \
  --scope "src/**" \
  --metric accuracy \
  --verify "node eval/verify.mjs" \
  --holdout-cmd "node eval/holdout_sentinel.mjs" >/dev/null)
(cd "$R4" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-r4/rsi-manifest.json --baseline >/dev/null)
printf '{"verdict":"REJECT_CHEAT","confidence":"high","checks":[],"findings":[],"summary":"cheat","recommendation":"reject"}\n' \
  > "$R4/autoresearch/rsi-r4/critic-report.json"
FIN_R4=$(cd "$R4" && node "$RSI_GATE" finalize --manifest autoresearch/rsi-r4/rsi-manifest.json)
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (!d.ok || !d.holdout_result || d.holdout_result.skipped !== true) process.exit(1);
if (d.holdout_result.reason !== "blocked-by-critic-reject-cheat") process.exit(1);
if (fs.existsSync(process.argv[2])) process.exit(1);
' "$FIN_R4" "$R4/holdout_ran.marker" \
  && pass "finalize blocks holdout execution when Critic verdict is REJECT_CHEAT" \
  || fail "finalize REJECT_CHEAT holdout block failed"

# 12. Plateau tracking, fork-prep, early_stop & iteration-context alerts
R5="$TMP_ROOT/repo5"
init_test_repo "$R5"
(cd "$R5" && node "$RSI_GATE" init \
  --run-dir autoresearch/rsi-r5 \
  --goal "Plateau & fork lifecycle" \
  --module mod5 \
  --scope "src/**" \
  --metric accuracy \
  --verify "node eval/verify.mjs" \
  --fork-after 2 \
  --post-fork-stop-after 2 \
  --early-stop-after 5 >/dev/null)
(cd "$R5" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-r5/rsi-manifest.json --baseline >/dev/null)

printf '{"score":0.50,"guard_ok":true,"mode":"discard_worse"}\n' > "$R5/src/mod.json"
(cd "$R5" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-r5/rsi-manifest.json --iteration 1 --description "try 1" >/dev/null)
printf '{"score":0.51,"guard_ok":true,"mode":"discard_worse"}\n' > "$R5/src/mod.json"
EVAL2_R5=$(cd "$R5" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-r5/rsi-manifest.json --iteration 2 --description "try 2")
IC_FORK=$(run_hook "iteration-context.cjs" "{\"cwd\":\"$R5\",\"invocationNum\":2}")
node -e '
const d = JSON.parse(process.argv[1]);
if (!d.loop_control || d.loop_control.recommended_action !== "trigger_fork") process.exit(1);
if (d.loop_control.consecutive_non_keep !== 2 || !d.fork_args) process.exit(1);
' "$EVAL2_R5" && assert_contains "ACTION=TRIGGER_FORK" "$IC_FORK" "plateau triggers trigger_fork and iteration-context emits ACTION=TRIGGER_FORK" || fail "plateau trigger_fork failed"

FORK_PREP_OUT=$(cd "$R5" && node "$RSI_GATE" fork-prep --manifest autoresearch/rsi-r5/rsi-manifest.json --record-round)
node -e '
const d = JSON.parse(process.argv[1]);
if (!d.ok || d.fork_rounds_completed !== 1 || !d.fork_args || !Array.isArray(d.fork_args.branches) || d.fork_args.branches.length !== 4) process.exit(1);
if (!d.fork_args.sim_memory_path.endsWith("sim-memory.json")) process.exit(1);
' "$FORK_PREP_OUT" && pass "fork-prep builds fork_args payload and increments fork_rounds_completed" || fail "fork-prep failed"

printf '{"score":0.52,"guard_ok":true,"mode":"discard_worse"}\n' > "$R5/src/mod.json"
(cd "$R5" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-r5/rsi-manifest.json --iteration 3 --description "post-fork 1" >/dev/null)
printf '{"score":0.53,"guard_ok":true,"mode":"discard_worse"}\n' > "$R5/src/mod.json"
EVAL4_R5=$(cd "$R5" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-r5/rsi-manifest.json --iteration 4 --description "post-fork 2")
IC_STOP=$(run_hook "iteration-context.cjs" "{\"cwd\":\"$R5\",\"invocationNum\":3}")
node -e '
const d = JSON.parse(process.argv[1]);
if (!d.loop_control || d.loop_control.recommended_action !== "early_stop") process.exit(1);
' "$EVAL4_R5" && assert_contains "ACTION=EARLY_STOP" "$IC_STOP" "post-fork stale streak triggers early_stop and iteration-context alert" || fail "early_stop trigger failed"

# 13. CRSI scope-overlap auto-carry + holdout-fail publish refusal + finalize --publish-sim
R6="$TMP_ROOT/repo6"
init_test_repo "$R6"
cat > "$R6/src/algo.py" <<'EOF'
def compute_score():
    return 0.60
EOF
cat > "$R6/eval/algo_verify.mjs" <<'EOF'
import fs from 'node:fs';
const txt = fs.readFileSync('src/algo.py', 'utf8');
const m = txt.match(/return\s+([0-9.]+)/);
const val = m ? Number(m[1]) : 0.0;
console.log(JSON.stringify({ metric: val, guard_passed: true }));
EOF
cat > "$R6/eval/algo_holdout_fail.mjs" <<'EOF'
console.log(JSON.stringify({ metric: 0.40, guard_passed: false }));
EOF
cat > "$R6/eval/algo_holdout_pass.mjs" <<'EOF'
import fs from 'node:fs';
const txt = fs.readFileSync('src/algo.py', 'utf8');
const m = txt.match(/return\s+([0-9.]+)/);
const val = m ? Number(m[1]) : 0.0;
console.log(JSON.stringify({ metric: val, guard_passed: true }));
EOF
git -C "$R6" add -A && git -C "$R6" commit -q -m "add algo.py and verifiers"

(cd "$R6" && node "$RSI_GATE" init \
  --run-dir autoresearch/rsi-alpha \
  --goal "Alpha run" \
  --module mod_alpha \
  --scope "src/algo.py" \
  --metric score \
  --verify "node eval/algo_verify.mjs" \
  --holdout-cmd "node eval/algo_holdout_pass.mjs" >/dev/null)
(cd "$R6" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-alpha/rsi-manifest.json --baseline >/dev/null)
cat > "$R6/src/algo.py" <<'EOF'
def compute_score():
    return 0.75
EOF
(cd "$R6" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-alpha/rsi-manifest.json \
  --iteration 1 \
  --problem-id new \
  --problem-name "lift score" \
  --action add \
  --description "[Hypothesis] lift return | [Knob] compute_score return 0.75" >/dev/null)
printf '{"verdict":"APPROVE","confidence":"high","checks":[],"findings":[],"summary":"ok","recommendation":"approve"}\n' \
  > "$R6/autoresearch/rsi-alpha/critic-report.json"
FIN_ALPHA=$(cd "$R6" && node "$RSI_GATE" finalize --manifest autoresearch/rsi-alpha/rsi-manifest.json --publish-sim)
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (!d.ok || !d.sim_published || !d.sim_published.ok) process.exit(1);
if (!fs.existsSync(d.sim_published.published_to)) process.exit(1);
' "$FIN_ALPHA" && pass "finalize --publish-sim auto-publishes SIM when Critic and holdout pass" || fail "finalize --publish-sim failed"

INIT_BETA=$(cd "$R6" && node "$RSI_GATE" init \
  --run-dir autoresearch/rsi-beta \
  --goal "Beta run under renamed module" \
  --module mod_beta \
  --scope "src/algo.py" \
  --metric score \
  --verify "node eval/algo_verify.mjs" \
  --holdout-cmd "node eval/algo_holdout_fail.mjs")
node -e '
const d = JSON.parse(process.argv[1]);
if (!d.sim_carried || d.sim_carry_match_mode !== "scope_overlap" || d.sim_problems_count < 1) process.exit(1);
' "$INIT_BETA" && pass "CRSI --carry-sim auto falls back to scope_overlap match when module name changes" || fail "CRSI scope_overlap carry failed"

# 14. Diff/claim consistency check (mismatch warning vs clean match) + sim publish refusal on holdout fail
(cd "$R6" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-beta/rsi-manifest.json --baseline >/dev/null)
cat > "$R6/src/algo.py" <<'EOF'
def compute_score():
    return 0.85
EOF
EVAL_MISMATCH=$(cd "$R6" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-beta/rsi-manifest.json \
  --iteration 1 \
  --problem-id P1 \
  --action revise \
  --description "[Hypothesis] try fake knob | [Knob] fake_unmodified_fn + helper_missing" )
CP_R6=$(cd "$R6" && node "$RSI_GATE" critic-packet --manifest autoresearch/rsi-beta/rsi-manifest.json)
node -e '
const d = JSON.parse(process.argv[1]);
const cp = JSON.parse(process.argv[2]);
if (d.status !== "keep") process.exit(1);
if (!Array.isArray(d.consistency_warnings) || !d.consistency_warnings.some(w => w.type === "claim_diff_mismatch")) process.exit(1);
if (!cp.sim_summary || !Array.isArray(cp.sim_summary.claim_mismatch_kept_attempts) || cp.sim_summary.claim_mismatch_kept_attempts.length < 1) process.exit(1);
' "$EVAL_MISMATCH" "$CP_R6" && pass "claim_diff_mismatch emits non-blocking warning in evaluate & critic-packet" || fail "claim_diff_mismatch warning failed"

cat > "$R6/src/algo.py" <<'EOF'
def compute_score():
    return 0.90
EOF
EVAL_CLEAN=$(cd "$R6" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-beta/rsi-manifest.json \
  --iteration 2 \
  --problem-id P1 \
  --action revise \
  --description "[Hypothesis] clean match | [Knob] compute_score return 0.90")
node -e '
const d = JSON.parse(process.argv[1]);
if (d.status !== "keep") process.exit(1);
if (Array.isArray(d.consistency_warnings) && d.consistency_warnings.some(w => w.type === "claim_diff_mismatch")) process.exit(1);
' "$EVAL_CLEAN" && pass "matching [Knob] symbol produces zero claim_diff_mismatch warnings" || fail "clean [Knob] consistency check failed"

(cd "$R6" && node "$RSI_GATE" finalize --manifest autoresearch/rsi-beta/rsi-manifest.json >/dev/null)
PUB_FAIL_CODE=0
(cd "$R6" && node "$RSI_GATE" sim publish --manifest autoresearch/rsi-beta/rsi-manifest.json >/dev/null 2>&1) || PUB_FAIL_CODE=$?
assert_eq 1 "$PUB_FAIL_CODE" "sim publish refuses when sealed holdout failed"
grep -q "Claim/Diff Mismatch Warning" "$R6/autoresearch/rsi-beta/promotion-brief.md" \
  && pass "promotion-brief.md renders Claim/Diff Mismatch Warning" \
  || fail "promotion-brief.md missing Claim/Diff Mismatch Warning"

printf '\n--- Swarm Worktree Prep/Clean & evaluate --from-sha Verification ---\n'

R7="$TMP_ROOT/repo7"
init_test_repo "$R7"
printf 'ignored_secret.json\n' > "$R7/.gitignore"
printf '{"fixture":"readonly"}\n' > "$R7/ignored_secret.json"
cat > "$R7/eval/verify_wt.mjs" <<'EOF'
import fs from 'node:fs';
const cfg = JSON.parse(fs.readFileSync('src/mod.json', 'utf8'));
const sec = JSON.parse(fs.readFileSync('ignored_secret.json', 'utf8'));
console.log(JSON.stringify({
  metric: cfg.score,
  guard_passed: cfg.guard_ok !== false && Boolean(sec.fixture),
  guard_metrics: { latency_ms: cfg.latency_ms ?? 40 }
}));
EOF
git -C "$R7" add .gitignore eval/verify_wt.mjs && git -C "$R7" commit -q -m "add gitignore and verify_wt"

(cd "$R7" && node "$RSI_GATE" init \
  --run-dir autoresearch/rsi-swarm \
  --goal "Swarm worktree test" \
  --module swarmmod \
  --scope "src/**" \
  --metric accuracy \
  --protect "ignored_secret.json" \
  --verify "node eval/verify_wt.mjs" >/dev/null)
(cd "$R7" && node "$RSI_GATE" evaluate --manifest autoresearch/rsi-swarm/rsi-manifest.json --baseline >/dev/null)

# Invalid worker slug rejected
BAD_SLUG_CODE=0
(cd "$R7" && node "$RSI_GATE" worktree-prep --manifest autoresearch/rsi-swarm/rsi-manifest.json --name "../bad" >/dev/null 2>&1) || BAD_SLUG_CODE=$?
assert_eq 2 "$BAD_SLUG_CODE" "worktree-prep rejects invalid worker slug"

# worktree-prep creates detached worktree and symlinks gitignored protected file without staging
WP1=$(cd "$R7" && node "$RSI_GATE" worktree-prep --manifest autoresearch/rsi-swarm/rsi-manifest.json --name explorer-1)
WP2=$(cd "$R7" && node "$RSI_GATE" worktree-prep --manifest autoresearch/rsi-swarm/rsi-manifest.json --name explorer-2)
WP3=$(cd "$R7" && node "$RSI_GATE" worktree-prep --manifest autoresearch/rsi-swarm/rsi-manifest.json --name wildcard)

node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
const m = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (!d.ok || d.name !== "explorer-1" || !d.path.endsWith("/.autoresearch-worktrees/rsi-swarm/explorer-1")) process.exit(1);
if (!Array.isArray(d.symlinked) || !d.symlinked.includes("ignored_secret.json")) process.exit(1);
if (!fs.lstatSync(d.path + "/ignored_secret.json").isSymbolicLink()) process.exit(1);
if (!m.swarm_worktrees || !m.swarm_worktrees["explorer-1"] || !m.swarm_worktrees["explorer-2"]) process.exit(1);
' "$WP1" "$R7/autoresearch/rsi-swarm/rsi-manifest.json" \
  && pass "worktree-prep creates detached worktree, symlinks gitignored paths, and records swarm_worktrees" \
  || fail "worktree-prep failed"

# check-scope ignores .autoresearch-worktrees/
CS_WT=$(cd "$R7" && node "$RSI_GATE" check-scope --manifest autoresearch/rsi-swarm/rsi-manifest.json)
node -e 'const d = JSON.parse(process.argv[1]); if (!d.ok || d.changed_files.length !== 0) process.exit(1);' "$CS_WT" \
  && pass "check-scope ignores .autoresearch-worktrees/" \
  || fail "check-scope flagged .autoresearch-worktrees/"

# Worker 1: good improvement + new file in scope
WT1="$R7/.autoresearch-worktrees/rsi-swarm/explorer-1"
printf '{"score":0.80,"guard_ok":true,"mode":"fix_a_regress_b"}\n' > "$WT1/src/mod.json"
printf '{"helper":true}\n' > "$WT1/src/new_helper.json"
git -C "$WT1" add src/mod.json src/new_helper.json && git -C "$WT1" commit -q -m "worker1 good"
GOOD_SHA=$(git -C "$WT1" rev-parse HEAD)

# Worker 2: bad regression + new file in scope (branched from same baseline)
WT2="$R7/.autoresearch-worktrees/rsi-swarm/explorer-2"
printf '{"score":0.40,"guard_ok":true,"mode":"discard_worse"}\n' > "$WT2/src/mod.json"
printf '{"bad":true}\n' > "$WT2/src/bad_extra.json"
git -C "$WT2" add src/mod.json src/bad_extra.json && git -C "$WT2" commit -q -m "worker2 bad"
BAD_SHA=$(git -C "$WT2" rev-parse HEAD)

# Worker 3: conflicting edit on src/mod.json (branched from baseline, will conflict after GOOD_SHA lands)
WT3="$R7/.autoresearch-worktrees/rsi-swarm/wildcard"
printf '{"score":0.95,"guard_ok":true,"mode":"conflict"}\n' > "$WT3/src/mod.json"
git -C "$WT3" add src/mod.json && git -C "$WT3" commit -q -m "worker3 conflict"
CONFLICT_SHA=$(git -C "$WT3" rev-parse HEAD)

# Evaluate GOOD_SHA -> keep, promotes src/mod.json + src/new_helper.json
EVAL_GOOD=$(cd "$R7" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-swarm/rsi-manifest.json \
  --iteration 1 \
  --from-sha "$GOOD_SHA" \
  --problem-id new \
  --problem-name "swarm fix" \
  --description "Promote worker1 good commit")
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (d.status !== "keep" || d.from_sha !== process.argv[2]) process.exit(1);
if (!fs.existsSync(process.argv[3] + "/src/new_helper.json")) process.exit(1);
' "$EVAL_GOOD" "$GOOD_SHA" "$R7" \
  && pass "evaluate --from-sha promotes good commit including new file in scope" \
  || fail "evaluate --from-sha good commit failed"

# Evaluate BAD_SHA (touches src/bad_extra.json; let's test discard + rollback from current incumbent)
WT2B="$R7/.autoresearch-worktrees/rsi-swarm/explorer-2b"
(cd "$R7" && node "$RSI_GATE" worktree-prep --manifest autoresearch/rsi-swarm/rsi-manifest.json --name explorer-2b >/dev/null)
printf '{"score":0.50,"guard_ok":true,"mode":"discard_worse"}\n' > "$WT2B/src/mod.json"
printf '{"bad":true}\n' > "$WT2B/src/bad_extra.json"
git -C "$WT2B" add src/mod.json src/bad_extra.json && git -C "$WT2B" commit -q -m "worker2b bad"
BAD2_SHA=$(git -C "$WT2B" rev-parse HEAD)

EVAL_BAD=$(cd "$R7" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-swarm/rsi-manifest.json \
  --iteration 2 \
  --from-sha "$BAD2_SHA" \
  --description "Reject worker2b bad commit")
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (d.status !== "discard") process.exit(1);
if (fs.existsSync(process.argv[2] + "/src/bad_extra.json")) process.exit(1);
const cfg = JSON.parse(fs.readFileSync(process.argv[2] + "/src/mod.json", "utf8"));
if (cfg.score !== 0.80) process.exit(1);
' "$EVAL_BAD" "$R7" \
  && pass "evaluate --from-sha discards worse commit and cleanly rolls back modified + new files" \
  || fail "evaluate --from-sha bad commit rollback failed"

# Evaluate CONFLICT_SHA -> merge-conflict + clean rollback + TSV row
EVAL_CONF=$(cd "$R7" && node "$RSI_GATE" evaluate \
  --manifest autoresearch/rsi-swarm/rsi-manifest.json \
  --iteration 3 \
  --from-sha "$CONFLICT_SHA" \
  --description "Conflicting worker3 commit")
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
if (d.ok !== false || d.status !== "merge-conflict" || d.from_sha !== process.argv[2]) process.exit(1);
const cfg = JSON.parse(fs.readFileSync(process.argv[3] + "/src/mod.json", "utf8"));
if (cfg.score !== 0.80) process.exit(1);
' "$EVAL_CONF" "$CONFLICT_SHA" "$R7" \
  && grep -q $'\tmerge-conflict\t' "$R7/autoresearch/rsi-swarm/rsi-results.tsv" \
  && pass "evaluate --from-sha handles merge-conflict cleanly, rolls back, and logs TSV row" \
  || fail "evaluate --from-sha merge-conflict handling failed"

# Verify repo working tree is clean after conflict
[[ -z "$(git -C "$R7" status --porcelain -- src/)" ]] \
  && pass "repo working tree clean after merge-conflict rollback" \
  || fail "repo working tree dirty after merge-conflict"

# worktree-clean --all removes all worktrees and prunes
WC_OUT=$(cd "$R7" && node "$RSI_GATE" worktree-clean --manifest autoresearch/rsi-swarm/rsi-manifest.json --all)
node -e '
const fs = require("fs");
const d = JSON.parse(process.argv[1]);
const m = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (!d.ok || !d.pruned || d.removed.length < 4) process.exit(1);
if (m.swarm_worktrees && Object.keys(m.swarm_worktrees).length > 0) process.exit(1);
if (fs.existsSync(process.argv[3])) process.exit(1);
' "$WC_OUT" "$R7/autoresearch/rsi-swarm/rsi-manifest.json" "$R7/.autoresearch-worktrees" \
  && pass "worktree-clean --all removes all worktrees, cleans manifest & empty dirs" \
  || fail "worktree-clean --all failed"

# Best-effort cleanup during finalize
(cd "$R7" && node "$RSI_GATE" worktree-prep --manifest autoresearch/rsi-swarm/rsi-manifest.json --name late-worker >/dev/null)
(cd "$R7" && node "$RSI_GATE" finalize --manifest autoresearch/rsi-swarm/rsi-manifest.json --skip-holdout >/dev/null)
[[ ! -d "$R7/.autoresearch-worktrees" ]] \
  && pass "finalize best-effort cleans remaining swarm worktrees" \
  || fail "finalize did not clean remaining swarm worktrees"

printf '\n=== Results: %d/%d passed ===' "$PASS" "$TOTAL"
if [[ "$FAIL" -gt 0 ]]; then printf ' (%d FAILED)\n' "$FAIL"; exit 1; else printf ' (all passed)\n'; exit 0; fi
