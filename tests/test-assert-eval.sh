#!/bin/bash
# Contract & ReDoS security tests for scripts/assert-eval.mjs
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
EVAL="$REPO_ROOT/scripts/assert-eval.mjs"

PASS=0; FAIL=0; TOTAL=0
pass() { printf '  PASS: %s\n' "$1"; PASS=$((PASS + 1)); TOTAL=$((TOTAL + 1)); }
fail() { printf '  FAIL: %s\n' "$1"; FAIL=$((FAIL + 1)); TOTAL=$((TOTAL + 1)); }

TMP_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/autoresearch-assert-eval-XXXXXX")
trap 'rm -rf "$TMP_ROOT"' EXIT

assert_js() {
  local json="$1"
  local expr="$2"
  local desc="$3"
  if printf '%s' "$json" | node -e "
    const fs = require('fs');
    const data = JSON.parse(fs.readFileSync(0, 'utf8'));
    if (!($expr)) process.exit(1);
  " >/dev/null 2>&1; then
    pass "$desc"
  else
    fail "$desc (expr: $expr | json: $json)"
  fi
}

printf '\n=== 1. Stdin-only security & CLI validation ===\n'
if grep -q 'child_process' "$EVAL"; then
  fail "assert-eval.mjs must not reference or import child_process"
else
  pass "assert-eval.mjs has zero child_process imports/references"
fi

RC=0
OUT=$(node "$EVAL" --help) || RC=$?
[[ "$RC" -eq 0 ]] && pass "--help exits 0" || fail "--help exits 0 (rc=$RC)"

for bad_cmd in '--cmd "echo 1"' '--cmd=ls'; do
  RC=0
  OUT=$(eval "node \"$EVAL\" $bad_cmd" 2>&1) || RC=$?
  [[ "$RC" -eq 2 ]] && pass "$bad_cmd exits 2" || fail "$bad_cmd exits 2 (rc=$RC)"
  [[ "$OUT" == *"--cmd is forbidden; pipe command output to stdin"* ]] && pass "$bad_cmd emits forbidden message" || fail "$bad_cmd emits forbidden message ($OUT)"
done

RC=0
OUT=$(node "$EVAL" < /dev/null 2>&1) || RC=$?
[[ "$RC" -eq 2 ]] && pass "missing --config exits 2" || fail "missing --config exits 2 (rc=$RC)"

RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/missing.json" < /dev/null 2>&1) || RC=$?
[[ "$RC" -eq 2 ]] && pass "missing config file exits 2" || fail "missing config file exits 2 (rc=$RC)"

printf '{bad json' > "$TMP_ROOT/bad.json"
RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/bad.json" < /dev/null 2>&1) || RC=$?
[[ "$RC" -eq 2 ]] && pass "malformed config JSON exits 2" || fail "malformed config JSON exits 2 (rc=$RC)"

printf '{"rules":[]}' > "$TMP_ROOT/empty_rules.json"
RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/empty_rules.json" < /dev/null 2>&1) || RC=$?
[[ "$RC" -eq 2 ]] && pass "empty rules array exits 2" || fail "empty rules array exits 2 (rc=$RC)"

printf '\n=== 2. ReDoS defense-in-depth ===\n'
LONG_PAT=$(node -e "process.stdout.write('a'.repeat(257))")
cat > "$TMP_ROOT/redos_len.json" <<EOF
{"rules":[{"id":"r1","type":"regex_match","pattern":"$LONG_PAT"}]}
EOF
RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/redos_len.json" <<< "aaa" 2>&1) || RC=$?
[[ "$RC" -eq 2 ]] && pass "pattern > 256 chars exits 2" || fail "pattern > 256 chars exits 2 (rc=$RC)"

for pat in '(a+)+' '(a*)*' '([a-z]+)*' '(a+){2,}' '((a+)b)+' '(a+?)+' '(a+)\1+'; do
  node -e "
    const fs = require('fs');
    fs.writeFileSync('$TMP_ROOT/redos.json', JSON.stringify({rules:[{id:'r',type:'regex_match',pattern:process.argv[1]}]}));
  " "$pat"
  RC=0
  OUT=$(node "$EVAL" --config "$TMP_ROOT/redos.json" <<< "aaaaab" 2>&1) || RC=$?
  [[ "$RC" -eq 2 ]] && pass "ReDoS pattern '$pat' rejected with exit 2" || fail "ReDoS pattern '$pat' rejected with exit 2 (rc=$RC)"
done

printf '\n=== 3. numeric_regex & Exit-0 vs --strict-exit contract ===\n'
cat > "$TMP_ROOT/num.json" <<'EOF'
{
  "metric_name": "accuracy",
  "direction": "higher_is_better",
  "rules": [
    { "id": "acc", "type": "numeric_regex", "pattern": "acc(?:uracy)?:\\s*(\\d+(?:\\.\\d+)?)", "min": 0.85, "max": 1.0 }
  ]
}
EOF
RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/num.json" <<< "Epoch 1: accuracy: 0.925") || RC=$?
[[ "$RC" -eq 0 ]] && pass "passing numeric_regex exits 0" || fail "passing numeric_regex exits 0 (rc=$RC)"
assert_js "$OUT" 'data.ok === true && data.metric === 0.925 && data.metric_name === "accuracy" && data.guard_passed === true && data.guard_metrics.acc === 0.925 && data.diagnostics.failed_rules.length === 0' "single numeric_regex sets metric=0.925 and guard_passed=true"

RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/num.json" <<< "Epoch 1: accuracy: 0.60") || RC=$?
[[ "$RC" -eq 0 ]] && pass "failed assertion WITHOUT --strict-exit still exits 0 (prevents rsi-gate crash misclassification)" || fail "failed assertion WITHOUT --strict-exit exited $RC"
assert_js "$OUT" 'data.metric === 0.6 && data.guard_passed === false && data.guard_metrics.acc === 0.6 && data.diagnostics.failed_rules.length === 1 && data.diagnostics.top_error_buckets[0].bucket === "acc"' "failed assertion emits guard_passed=false and error bucket"

RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/num.json" --strict-exit <<< "Epoch 1: accuracy: 0.60") || RC=$?
[[ "$RC" -eq 1 ]] && pass "failed assertion WITH --strict-exit exits 1" || fail "failed assertion WITH --strict-exit exits 1 (rc=$RC)"

RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/num.json" --strict-exit <<< "Epoch 1: accuracy: 0.91") || RC=$?
[[ "$RC" -eq 0 ]] && pass "passing assertion WITH --strict-exit exits 0" || fail "passing assertion WITH --strict-exit exits 0 (rc=$RC)"

printf '\n=== 4. json_path (including noisy multi-line stdout) ===\n'
cat > "$TMP_ROOT/jp.json" <<'EOF'
{
  "rules": [
    { "id": "score", "type": "json_path", "path": "$.summary.results[1].score", "min": 80 }
  ]
}
EOF
NOISY_INPUT=$'Building project...\nWarning: cache miss\n{"ignored": true}\n{"summary": {"results": [{"score": 50}, {"score": 93.5}]}}\nDone.'
RC=0
OUT=$(printf '%s\n' "$NOISY_INPUT" | node "$EVAL" --config "$TMP_ROOT/jp.json") || RC=$?
[[ "$RC" -eq 0 ]] && pass "json_path extracts last JSON block cleanly" || fail "json_path exits 0 (rc=$RC)"
assert_js "$OUT" 'data.metric === 93.5 && data.guard_passed === true && data.guard_metrics.score === 93.5' "json_path resolves nested array/object path"

RC=0
OUT=$(printf 'not json at all\n' | node "$EVAL" --config "$TMP_ROOT/jp.json") || RC=$?
[[ "$RC" -eq 0 ]] && pass "missing JSON stdin exits 0 with guard_passed=false" || fail "missing JSON stdin exited $RC"
assert_js "$OUT" 'data.metric === 0 && data.guard_passed === false && data.diagnostics.failed_rules[0].reason === "invalid_json_stdin"' "missing JSON stdin reports invalid_json_stdin"

printf '\n=== 5. Multi-rule weighted aggregation, regex_match/absent, pass_threshold & guard:false ===\n'
cat > "$TMP_ROOT/multi.json" <<'EOF'
{
  "direction": "higher_is_better",
  "pass_threshold": 0.75,
  "rules": [
    { "id": "tests_ok", "type": "regex_match", "pattern": "ALL\\s+TESTS\\s+PASSED", "flags": "i", "weight": 2 },
    { "id": "no_panics", "type": "regex_absent", "pattern": "FATAL|PANIC", "weight": 1 },
    { "id": "soft_warn", "type": "regex_absent", "pattern": "DEPRECATION_WARN", "weight": 1, "guard": false }
  ]
}
EOF
# Pass tests_ok (w=2) + no_panics (w=1), fail soft_warn (w=1, guard:false) -> metric = 3/4 = 0.75 >= 0.75 -> guard_passed=true!
RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/multi.json" <<< $'DEPRECATION_WARN: old api\nall tests passed') || RC=$?
[[ "$RC" -eq 0 ]] && pass "multi-rule exits 0" || fail "multi-rule exits 0 (rc=$RC)"
assert_js "$OUT" 'data.metric === 0.75 && data.guard_passed === true && data.guard_metrics.tests_ok === true && data.guard_metrics.no_panics === true && data.guard_metrics.soft_warn === false && data.diagnostics.failed_rules.length === 1' "weighted ratio 0.75 passes threshold while non-guard soft_warn is recorded in failed_rules"

# Fail no_panics (guard:true) -> guard_passed=false even though metric=0.75
RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/multi.json" <<< $'PANIC in worker\nall tests passed') || RC=$?
[[ "$RC" -eq 0 ]] && pass "guard rule failure still exits 0 by default" || fail "guard rule failure exited $RC"
assert_js "$OUT" 'data.metric === 0.75 && data.guard_passed === false && data.diagnostics.top_error_buckets[0].bucket === "no_panics"' "guard:true rule failure sets guard_passed=false"

# Fail pass_threshold (0.25 < 0.75) even if only soft_warn failed or threshold missed
cat > "$TMP_ROOT/thresh.json" <<'EOF'
{
  "pass_threshold": 0.8,
  "rules": [
    { "id": "r1", "type": "regex_match", "pattern": "OK", "guard": false },
    { "id": "r2", "type": "regex_match", "pattern": "YES", "guard": false }
  ]
}
EOF
RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/thresh.json" <<< "OK only") || RC=$?
assert_js "$OUT" 'data.metric === 0.5 && data.guard_passed === false && data.diagnostics.failed_rules.some(r => r.id === "pass_threshold")' "pass_threshold failure flips guard_passed=false"

printf '\n=== 6. --expect-fail negative smoke mode & mutual exclusion ===\n'
RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/multi.json" --expect-fail <<< $'PANIC in worker\nall tests passed') || RC=$?
[[ "$RC" -eq 0 ]] && pass "--expect-fail exits 0 when failing input violates guard" || fail "--expect-fail expected 0 on fail input (got $RC)"

RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/multi.json" --expect-fail <<< "all tests passed") || RC=$?
[[ "$RC" -eq 1 ]] && pass "--expect-fail exits 1 when hollow check passes bad input" || fail "--expect-fail expected 1 on passing input (got $RC)"

RC=0
OUT=$(node "$EVAL" --config "$TMP_ROOT/multi.json" --expect-fail --strict-exit <<< "all tests passed" 2>&1) || RC=$?
[[ "$RC" -eq 2 && "$OUT" == *"invalid_args"* ]] && pass "--expect-fail + --strict-exit rejects with exit 2" || fail "expected exit 2 invalid_args (got rc=$RC)"

printf '\n=== Summary: %d/%d passed ===\n' "$PASS" "$TOTAL"
[[ "$FAIL" -eq 0 ]]
