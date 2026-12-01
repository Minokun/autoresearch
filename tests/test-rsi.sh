#!/usr/bin/env bash
# Verification suite for RSI control-plane + Self-Improvement Memory (SIM / CRSI)
# in antigravity-plugin/.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PLUGIN_DIR="$REPO_ROOT/antigravity-plugin"
SKILL_DIR="$PLUGIN_DIR/skills/autoresearch"
RSI_GATE="$SKILL_DIR/scripts/rsi-gate.mjs"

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

grep -q 'type_name="research"' "$SKILL_DIR/workflows/rsi-critic.py" \
  && grep -q 'causal_and_sim_consistency' "$SKILL_DIR/workflows/rsi-critic.py" \
  && pass "rsi-critic.py uses read-only type_name=research and checks causal_and_sim_consistency" \
  || fail "rsi-critic.py missing type_name=research or causal_and_sim_consistency"

printf '\n=== Results: %d/%d passed ===' "$PASS" "$TOTAL"
if [[ "$FAIL" -gt 0 ]]; then printf ' (%d FAILED)\n' "$FAIL"; exit 1; else printf ' (all passed)\n'; exit 0; fi
