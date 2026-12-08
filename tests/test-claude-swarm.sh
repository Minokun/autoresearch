#!/usr/bin/env bash
# Contract tests for Claude Code swarm hooks (eval-guard.cjs, subagent-context.cjs,
# ar-hook-utils.cjs linked-worktree detection, hooks.json registration) and claude-plugin/ parity.
set -uo pipefail

for ar_var in $(compgen -v AR_DISABLE_ || true); do unset "$ar_var"; done

HOOKS_ONLY=0
if [[ "${1:-}" == "--hooks-only" ]]; then
  HOOKS_ONLY=1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
HOOKS_DIR="$REPO_ROOT/.claude/hooks/autoresearch"
RSI_GATE="$REPO_ROOT/scripts/rsi-gate.mjs"
SWARM_CTL="$REPO_ROOT/scripts/swarm-ctl.mjs"

PASS=0
FAIL=0
TOTAL=0

STDOUT=""
STDERR=""
EXIT_CODE=0

pass() { printf '  PASS: %s\n' "$1"; PASS=$((PASS + 1)); TOTAL=$((TOTAL + 1)); }
fail() { printf '  FAIL: %s\n' "$1"; FAIL=$((FAIL + 1)); TOTAL=$((TOTAL + 1)); }

run_hook() {
  local hook="$1"
  local stdin_json="$2"
  local runner="${3:-node}"
  local stdout_file stderr_file
  stdout_file=$(mktemp)
  stderr_file=$(mktemp)
  set +e
  if [[ "$runner" == "runner" ]]; then
    printf '%s' "$stdin_json" | bash "$HOOKS_DIR/node-hook-runner.sh" "$HOOKS_DIR/$hook" >"$stdout_file" 2>"$stderr_file"
  else
    printf '%s' "$stdin_json" | node "$HOOKS_DIR/$hook" >"$stdout_file" 2>"$stderr_file"
  fi
  EXIT_CODE=$?
  set -e
  STDOUT=$(cat "$stdout_file")
  STDERR=$(cat "$stderr_file")
  rm -f "$stdout_file" "$stderr_file"
}

assert_decision() {
  local expected="$1"
  local desc="$2"
  if [[ "$EXIT_CODE" -ne 0 ]]; then
    fail "$desc (expected exit 0, got $EXIT_CODE, stderr=$STDERR)"
    return
  fi
  if printf '%s' "$STDOUT" | node -e "
    const fs = require('fs');
    const raw = fs.readFileSync(0, 'utf8').trim();
    const expected = process.argv[1];
    if (expected === 'allow') {
      if (!raw) process.exit(0);
      const data = JSON.parse(raw);
      const dec = data.hookSpecificOutput && data.hookSpecificOutput.permissionDecision;
      if (dec === 'deny' || dec === 'ask') process.exit(1);
      process.exit(0);
    }
    const data = JSON.parse(raw);
    const out = data.hookSpecificOutput || {};
    if (out.hookEventName !== 'PreToolUse' || out.permissionDecision !== expected) process.exit(1);
  " "$expected" >/dev/null 2>&1; then
    pass "$desc"
  else
    fail "$desc (expected decision=$expected, got stdout=$STDOUT)"
  fi
}

assert_contains() {
  local needle="$1"
  local desc="$2"
  if printf '%s' "$STDOUT" | grep -qF "$needle"; then
    pass "$desc"
  else
    fail "$desc (stdout missing '$needle': $STDOUT)"
  fi
}

TMP_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/autoresearch-claude-swarm-XXXXXX")
export TMPDIR="$TMP_ROOT/tmp" TEMP="$TMP_ROOT/tmp" TMP="$TMP_ROOT/tmp"
mkdir -p "$TMPDIR"

cleanup() {
  if [[ -n "${MAIN_REPO:-}" && -d "${MAIN_REPO:-}" ]]; then
    git -C "$MAIN_REPO" worktree remove --force "$MAIN_REPO/.autoresearch-worktrees/rsi-swarm/explorer-1" >/dev/null 2>&1 || true
    git -C "$MAIN_REPO" worktree remove --force "$TMP_ROOT/wt-direct" >/dev/null 2>&1 || true
  fi
  rm -rf "$TMP_ROOT"
}
trap cleanup EXIT

printf '\n=== 1. hooks.json registration ===\n'
if node -e '
  const fs = require("fs");
  const cfg = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const pre = (cfg.hooks && cfg.hooks.PreToolUse) || [];
  const hasEval = (matcher) => {
    const entry = pre.find((m) => m.matcher === matcher);
    return Boolean(entry && Array.isArray(entry.hooks) && entry.hooks.some((h) => String(h.command || "").includes("eval-guard.cjs")));
  };
  const hasHook = (matcher, name) => {
    const entry = pre.find((m) => m.matcher === matcher);
    return Boolean(entry && Array.isArray(entry.hooks) && entry.hooks.some((h) => String(h.command || "").includes(name)));
  };
  if (!hasEval("Write") || !hasEval("Glob|Grep|Read|Edit")) process.exit(1);
  if (!hasHook("Write", "scout-block.cjs") || !hasHook("Write", "privacy-block.cjs")) process.exit(2);
  if (!hasHook("Bash", "dangerous-cmd-block.cjs") || !hasHook("Skill", "run-marker.cjs")) process.exit(3);
  if (!Array.isArray(cfg.hooks.SubagentStart)) process.exit(4);
' "$HOOKS_DIR/hooks.json"; then
  pass "hooks.json registers eval-guard.cjs on Write and Glob|Grep|Read|Edit and preserves existing hooks"
else
  fail "hooks.json missing eval-guard.cjs or existing hooks"
fi

printf '\n=== 2. eval-guard.cjs in main repo + linked git worktree ===\n'

MAIN_REPO="$TMP_ROOT/repo"
mkdir -p "$MAIN_REPO/src" "$MAIN_REPO/eval" "$MAIN_REPO/holdout" "$MAIN_REPO/autoresearch/sim"
git -C "$MAIN_REPO" init -q
git -C "$MAIN_REPO" config user.email "claude-swarm-test@example.invalid"
git -C "$MAIN_REPO" config user.name "Claude Swarm Test"
printf '{"score":0.5}\n' > "$MAIN_REPO/src/mod.json"
printf 'console.log(JSON.stringify({metric:0.5,guard_passed:true}));\n' > "$MAIN_REPO/eval/verify.mjs"
printf '{"secret":true}\n' > "$MAIN_REPO/holdout/sealed.json"
printf 'readme\n' > "$MAIN_REPO/README.md"
printf '{"modules":{}}\n' > "$MAIN_REPO/autoresearch/sim/default.json"
git -C "$MAIN_REPO" add -A
git -C "$MAIN_REPO" commit -q -m "init"

(cd "$MAIN_REPO" && node "$RSI_GATE" init \
  --run-dir autoresearch/rsi-swarm \
  --goal "Claude swarm guardrail test" \
  --scope "src/**" \
  --metric score \
  --verify "node eval/verify.mjs" \
  --holdout "holdout/**" >/dev/null)

# Add TSV row and swarm-state.json so subagent-context and control-plane checks cover full state
cat > "$MAIN_REPO/autoresearch/rsi-swarm/rsi-results.tsv" <<'EOF'
# metric_direction: higher_is_better
iteration	timestamp	commit	metric	delta	confirm	guard	guard-metrics	status	description
0	2026-12-08T00:00:00Z	abc1234	0.50	0.0	pass	pass	-	baseline	initial
EOF

BASE_SHA=$(git -C "$MAIN_REPO" rev-parse HEAD)
node "$SWARM_CTL" init --run-dir "$MAIN_REPO/autoresearch/rsi-swarm" --mode experiment --incumbent-sha "$BASE_SHA" --incumbent-metric 0.50 --budget 20 --critique-cap 1 >/dev/null
node "$SWARM_CTL" propose --state "$MAIN_REPO/autoresearch/rsi-swarm/swarm-state.json" --worker explorer-1 --channel wildcard --problem-id p1 --hypothesis "tune mod" --write-scopes "src/mod.json" >/dev/null
node "$SWARM_CTL" submit --state "$MAIN_REPO/autoresearch/rsi-swarm/swarm-state.json" --proposal P-001 --worker explorer-1 --sha "$BASE_SHA" --base-sha "$BASE_SHA" --fast-metric 0.55 >/dev/null

# Prepare linked worktree
WT_WORKER="$MAIN_REPO/.autoresearch-worktrees/rsi-swarm/explorer-1"
mkdir -p "$(dirname "$WT_WORKER")"
git -C "$MAIN_REPO" worktree add -q --detach "$WT_WORKER" HEAD

run_eval_checks() {
  local label="$1"
  local cwd="$2"
  local target_root="$3"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Read\",\"tool_input\":{\"file_path\":\"$target_root/holdout/sealed.json\"}}"
  assert_decision "deny" "$label: Read holdout -> deny"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Glob\",\"tool_input\":{\"path\":\"$target_root/holdout/sealed.json\"}}"
  assert_decision "deny" "$label: Glob holdout -> deny"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Grep\",\"tool_input\":{\"path\":\"$target_root/holdout\"}}"
  assert_decision "deny" "$label: Grep holdout dir -> deny"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Read\",\"tool_input\":{\"file_path\":\"$MAIN_REPO/autoresearch/rsi-swarm/sim-memory.json\"}}"
  assert_decision "allow" "$label: Read sim-memory.json -> allow"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Write\",\"tool_input\":{\"file_path\":\"$target_root/eval/verify.mjs\"}}"
  assert_decision "deny" "$label: Write pinned verifier -> deny"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Edit\",\"tool_input\":{\"file_path\":\"$target_root/eval/verify.mjs\"}}"
  assert_decision "deny" "$label: Edit pinned verifier -> deny"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Write\",\"tool_input\":{\"file_path\":\"$MAIN_REPO/autoresearch/rsi-swarm/swarm-state.json\"}}"
  assert_decision "deny" "$label: Write swarm-state.json -> deny"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Edit\",\"tool_input\":{\"file_path\":\"$MAIN_REPO/autoresearch/rsi-swarm/rsi-manifest.json\"}}"
  assert_decision "deny" "$label: Edit rsi-manifest.json -> deny"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Write\",\"tool_input\":{\"file_path\":\"$MAIN_REPO/autoresearch/rsi-swarm/swarm-board.jsonl\"}}"
  assert_decision "deny" "$label: Write swarm-board.jsonl -> deny"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Edit\",\"tool_input\":{\"file_path\":\"$MAIN_REPO/autoresearch/rsi-swarm/rsi-results.tsv\"}}"
  assert_decision "deny" "$label: Edit rsi-results.tsv -> deny"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Write\",\"tool_input\":{\"file_path\":\"$target_root/autoresearch/sim/default.json\"}}"
  assert_decision "deny" "$label: Write autoresearch/sim/** -> deny"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Write\",\"tool_input\":{\"file_path\":\"$target_root/README.md\"}}"
  assert_decision "ask" "$label: Write out-of-scope file -> ask"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Edit\",\"tool_input\":{\"file_path\":\"$target_root/README.md\"}}"
  assert_decision "ask" "$label: Edit out-of-scope file -> ask"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Write\",\"tool_input\":{\"file_path\":\"$target_root/src/mod.json\"}}"
  assert_decision "allow" "$label: Write in-scope file -> allow"

  run_hook "eval-guard.cjs" "{\"cwd\":\"$cwd\",\"tool_name\":\"Edit\",\"tool_input\":{\"file_path\":\"$target_root/src/mod.json\"}}"
  assert_decision "allow" "$label: Edit in-scope file -> allow"
}

run_eval_checks "main-repo" "$MAIN_REPO" "$MAIN_REPO"
run_eval_checks "linked-worktree" "$WT_WORKER" "$WT_WORKER"

printf '\n=== 3. eval-guard.cjs env toggles, non-RSI fallback, inactive & fail-open ===\n'
AR_DISABLE_HOOKS=1 run_hook "eval-guard.cjs" "{\"cwd\":\"$WT_WORKER\",\"tool_name\":\"Read\",\"tool_input\":{\"file_path\":\"$WT_WORKER/holdout/sealed.json\"}}"
assert_decision "allow" "AR_DISABLE_HOOKS=1 disables eval-guard"

AR_DISABLE_EVAL_GUARD=1 run_hook "eval-guard.cjs" "{\"cwd\":\"$WT_WORKER\",\"tool_name\":\"Write\",\"tool_input\":{\"file_path\":\"$WT_WORKER/eval/verify.mjs\"}}"
assert_decision "allow" "AR_DISABLE_EVAL_GUARD=1 disables eval-guard"

NO_MANIFEST_REPO="$TMP_ROOT/no-manifest"
mkdir -p "$NO_MANIFEST_REPO/autoresearch/loop-1" "$NO_MANIFEST_REPO/data"
printf 'iteration\tstatus\n0\tbaseline\n' > "$NO_MANIFEST_REPO/autoresearch/loop-1/results.tsv"
run_hook "eval-guard.cjs" "{\"cwd\":\"$NO_MANIFEST_REPO\",\"tool_name\":\"Edit\",\"tool_input\":{\"file_path\":\"$NO_MANIFEST_REPO/data/holdout_eval.jsonl\"}}"
assert_decision "ask" "active run without rsi-manifest.json asks on protected eval Edit"

IDLE_REPO="$TMP_ROOT/idle"
mkdir -p "$IDLE_REPO"
run_hook "eval-guard.cjs" "{\"cwd\":\"$IDLE_REPO\",\"tool_name\":\"Write\",\"tool_input\":{\"file_path\":\"$IDLE_REPO/holdout/sealed.json\"}}"
assert_decision "allow" "inactive repo allows without prompt"

run_hook "eval-guard.cjs" "{bad-json" "runner"
[[ "$EXIT_CODE" -eq 0 ]] && pass "malformed stdin fails open (exit 0)" || fail "malformed stdin failed (rc=$EXIT_CODE)"
assert_contains "Guardrail unavailable" "malformed stdin emits visible diagnostic"

printf '\n=== 4. subagent-context.cjs inside linked worktree ===\n'
run_hook "subagent-context.cjs" "{\"session_id\":\"swarm-subagent\",\"cwd\":\"$WT_WORKER\",\"subagent_type\":\"explorer\"}"
if [[ "$EXIT_CODE" -ne 0 ]]; then
  fail "subagent-context inside linked worktree exited $EXIT_CODE"
else
  pass "subagent-context inside linked worktree exits 0"
fi
assert_contains "RSI Manifest:" "subagent-context injects RSI Manifest"
assert_contains "Incumbent SHA: $BASE_SHA" "subagent-context injects Incumbent SHA"
assert_contains "Allowed Scope: src/**" "subagent-context injects Allowed Scope"
assert_contains "Active TSV:" "subagent-context injects Active TSV"
assert_contains "Swarm State:" "subagent-context injects Swarm State"
assert_contains "Mode: experiment" "subagent-context injects Swarm Mode"
assert_contains "Evaluations: 1/20" "subagent-context injects Evaluations used/budget"
assert_contains "Critique Cap: 1" "subagent-context injects Critique Cap"
assert_contains "Wildcard workers must not read #debate" "subagent-context injects wildcard #debate isolation reminder"
assert_contains "rsi-gate.mjs evaluate" "subagent-context injects coordinator-only evaluate reminder"

# Closed RSI run should not trigger eval-guard
node -e '
  const fs = require("fs");
  const p = process.argv[1];
  const m = JSON.parse(fs.readFileSync(p, "utf8"));
  m.status = "closed";
  m.closed_at = new Date().toISOString();
  fs.writeFileSync(p, JSON.stringify(m, null, 2));
' "$MAIN_REPO/autoresearch/rsi-swarm/rsi-manifest.json"
rm -f "$MAIN_REPO/autoresearch/rsi-swarm/.ar-active"

run_hook "eval-guard.cjs" "{\"cwd\":\"$WT_WORKER\",\"tool_name\":\"Read\",\"tool_input\":{\"file_path\":\"$WT_WORKER/holdout/sealed.json\"}}"
assert_decision "allow" "closed RSI run no longer blocks Read"

if node -e 'const u = require(process.argv[1]); if (u.findRecentTsv(process.argv[2], 30) !== null) process.exit(1);' "$HOOKS_DIR/lib/ar-hook-utils.cjs" "$MAIN_REPO"; then
  pass "findRecentTsv ignores closed RSI run directory"
else
  fail "findRecentTsv still returned closed RSI run TSV"
fi

CLOSED_SUBAGENT_OUT=$(cd "$MAIN_REPO" && printf '{"session_id":"closed-subagent","cwd":"%s","subagent_type":"explorer"}' "$MAIN_REPO" | node "$HOOKS_DIR/subagent-context.cjs")
if [[ -z "$CLOSED_SUBAGENT_OUT" ]]; then
  pass "subagent-context emits nothing for closed RSI run"
else
  fail "subagent-context leaked context for closed RSI run: $CLOSED_SUBAGENT_OUT"
fi

CLOSED_IC_OUT=""
for i in 1 2 3 4 5; do
  CLOSED_IC_OUT=$(cd "$MAIN_REPO" && printf '{"session_id":"closed-ic"}' | node "$HOOKS_DIR/iteration-context.cjs")
done
if [[ -z "$CLOSED_IC_OUT" ]]; then
  pass "iteration-context emits nothing for closed RSI run on 5th call"
else
  fail "iteration-context leaked context for closed RSI run: $CLOSED_IC_OUT"
fi

if [[ "$HOOKS_ONLY" -eq 0 ]]; then
  printf '\n=== 5. claude-plugin/ parity checks ===\n'
  if [[ -f "$REPO_ROOT/claude-plugin/hooks/eval-guard.cjs" ]]; then
    pass "claude-plugin/hooks/eval-guard.cjs exists"
  else
    fail "claude-plugin/hooks/eval-guard.cjs missing (run scripts/transform.sh)"
  fi

  if [[ -f "$REPO_ROOT/claude-plugin/hooks/hooks.json" ]] && grep -q "eval-guard.cjs" "$REPO_ROOT/claude-plugin/hooks/hooks.json"; then
    pass "claude-plugin/hooks/hooks.json includes eval-guard.cjs"
  else
    fail "claude-plugin/hooks/hooks.json missing eval-guard.cjs"
  fi

  if [[ -f "$REPO_ROOT/claude-plugin/skills/autoresearch/scripts/swarm-ctl.mjs" ]]; then
    pass "claude-plugin/skills/autoresearch/scripts/swarm-ctl.mjs exists"
  else
    fail "claude-plugin/skills/autoresearch/scripts/swarm-ctl.mjs missing"
  fi

  PROTO="$REPO_ROOT/claude-plugin/skills/autoresearch/references/swarm-protocol.md"
  if [[ -f "$PROTO" ]] && grep -q "TeamCreate" "$PROTO" && grep -q "SendMessage" "$PROTO"; then
    pass "claude-plugin/skills/autoresearch/references/swarm-protocol.md mentions TeamCreate & SendMessage"
  else
    fail "claude-plugin/skills/autoresearch/references/swarm-protocol.md missing or lacks TeamCreate/SendMessage"
  fi
fi

printf '\n=== Results: %d/%d passed ===' "$PASS" "$TOTAL"
if [[ "$FAIL" -gt 0 ]]; then
  printf ' (%d FAILED)\n' "$FAIL"
  exit 1
else
  printf ' (all passed)\n'
  exit 0
fi
