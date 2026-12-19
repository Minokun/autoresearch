#!/bin/bash
# Contract tests for scripts/swarm-ctl.mjs covering all 10 subcommands,
# conflict/cap/budget/stale-base guards, board filtering, stall detection,
# and concurrent/stale file locking.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CTL="$REPO_ROOT/scripts/swarm-ctl.mjs"

PASS=0; FAIL=0; TOTAL=0
pass() { printf '  PASS: %s\n' "$1"; PASS=$((PASS + 1)); TOTAL=$((TOTAL + 1)); }
fail() { printf '  FAIL: %s\n' "$1"; FAIL=$((FAIL + 1)); TOTAL=$((TOTAL + 1)); }

TMP_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/autoresearch-swarm-ctl-XXXXXX")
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

run_expect_exit() {
  local expected_rc="$1"
  shift
  local out rc=0
  out=$("$@" 2>&1) || rc=$?
  printf '%s' "$out"
  return $(( rc == expected_rc ? 0 : 1 ))
}

printf '\n=== 1. init (defaults & schema) ===\n'
RUN1="$TMP_ROOT/run1"
STATE1="$RUN1/swarm-state.json"
BOARD1="$RUN1/swarm-board.jsonl"

OUT=$(node "$CTL" init --run-dir "$RUN1" --mode debate --incumbent-sha sha000 --incumbent-metric 0.72)
RC=$?
[[ "$RC" -eq 0 ]] && pass "init exits 0" || fail "init exits 0 (rc=$RC)"
assert_js "$OUT" 'data.ok === true && data.state.version === "1.0.0" && data.state.status === "active" && data.state.mode === "debate" && data.state.direction === "higher_is_better" && data.state.budget === 20 && data.state.evaluations_used === 0 && data.state.critique_cap === 1 && data.state.shared_resource === false && data.state.next_seq === 2 && data.state.incumbent_sha === "sha000" && data.state.incumbent_metric === 0.72' "init sets defaults and state fields"
[[ -f "$STATE1" && -f "$BOARD1" ]] && pass "init creates state and board files" || fail "init creates state and board files"

BOARD1_LINE1=$(head -n 1 "$BOARD1")
assert_js "$BOARD1_LINE1" 'data.seq === 1 && data.channel === "control" && data.type === "init"' "init logs seq=1 init event on control channel"

printf '\n=== 2. propose & scope_conflict ===\n'
OUT=$(node "$CTL" propose --state "$STATE1" --worker w1 --channel debate --problem-id prob-a --hypothesis "improve parser" --write-scopes "src/parser.js,src/utils/*")
assert_js "$OUT" 'data.ok === true && data.proposal.id === "P-001" && data.proposal.state === "PROPOSED" && data.proposal.critique_rounds === 0 && data.proposal.base_sha === "sha000" && data.seq === 2' "propose on debate creates PROPOSED P-001"

OUT=$(node "$CTL" propose --state "$STATE1" --worker w2 --channel wildcard --problem-id prob-b --hypothesis "wildcard experiment" --write-scopes "src/other/file.js")
assert_js "$OUT" 'data.ok === true && data.proposal.id === "P-002" && data.proposal.state === "IMPLEMENTING" && data.seq === 3' "propose on wildcard immediately sets IMPLEMENTING P-002"

# Conflict: same problem-id
RC=0
OUT=$(node "$CTL" propose --state "$STATE1" --worker w3 --channel debate --problem-id prob-a --hypothesis "dup problem" --write-scopes "docs/readme.md") || RC=$?
[[ "$RC" -eq 3 ]] && pass "same problem_id exits 3" || fail "same problem_id exits 3 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.reason === "scope_conflict" && data.conflict_with.includes("P-001")' "same problem_id returns scope_conflict"

# Conflict: exact write_scope match
RC=0
OUT=$(node "$CTL" propose --state "$STATE1" --worker w3 --channel debate --problem-id prob-c --hypothesis "exact scope" --write-scopes "src/parser.js") || RC=$?
[[ "$RC" -eq 3 ]] && pass "exact write_scope exits 3" || fail "exact write_scope exits 3 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.reason === "scope_conflict" && data.conflict_with.includes("P-001")' "exact write_scope returns scope_conflict"

# Conflict: prefix/glob match (src/utils/* vs src/utils/sub/a.js)
RC=0
OUT=$(node "$CTL" propose --state "$STATE1" --worker w3 --channel debate --problem-id prob-c --hypothesis "prefix scope" --write-scopes "src/utils/sub/a.js") || RC=$?
[[ "$RC" -eq 3 ]] && pass "glob prefix write_scope exits 3" || fail "glob prefix write_scope exits 3 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.reason === "scope_conflict" && data.conflict_with.includes("P-001")' "glob prefix write_scope returns scope_conflict"

# Non-conflict: src/other_dir/file.js vs src/other/file.js
OUT=$(node "$CTL" propose --state "$STATE1" --worker w3 --channel debate --problem-id prob-c --hypothesis "non-overlapping dir" --write-scopes "src/other_dir/file.js")
assert_js "$OUT" 'data.ok === true && data.proposal.id === "P-003"' "non-overlapping directory prefix does not conflict"

# --force bypasses conflict
OUT=$(node "$CTL" propose --state "$STATE1" --worker w4 --channel debate --problem-id prob-a --hypothesis "forced proposal" --write-scopes "src/parser.js" --force)
assert_js "$OUT" 'data.ok === true && data.proposal.id === "P-004"' "--force bypasses scope_conflict"

printf '\n=== 3. critique & critique_cap_reached ===\n'
# Challenge P-001 -> REVISED, critique_rounds=1
OUT=$(node "$CTL" critique --state "$STATE1" --proposal P-001 --critic critic1 --verdict challenge --notes "handle empty input")
assert_js "$OUT" 'data.ok === true && data.proposal.state === "REVISED" && data.proposal.critique_rounds === 1' "critique challenge moves P-001 to REVISED and increments rounds"

# Second challenge on P-001 hits critique_cap=1 -> exit 3 without mutating
RC=0
OUT=$(node "$CTL" critique --state "$STATE1" --proposal P-001 --critic critic1 --verdict challenge --notes "second challenge") || RC=$?
[[ "$RC" -eq 3 ]] && pass "critique_cap_reached exits 3" || fail "critique_cap_reached exits 3 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.reason === "critique_cap_reached" && data.critique_cap === 1' "critique_cap_reached emits expected JSON"

# Approve P-003 -> IMPLEMENTING
OUT=$(node "$CTL" critique --state "$STATE1" --proposal P-003 --critic critic1 --verdict approve --notes "looks clean")
assert_js "$OUT" 'data.ok === true && data.proposal.state === "IMPLEMENTING"' "critique approve moves P-003 to IMPLEMENTING"

# block_cheat on P-004 -> REJECTED_CHEAT
OUT=$(node "$CTL" critique --state "$STATE1" --proposal P-004 --critic critic1 --verdict block_cheat --notes "touches test fixture")
assert_js "$OUT" 'data.ok === true && data.proposal.state === "REJECTED_CHEAT"' "critique block_cheat moves P-004 to REJECTED_CHEAT"

printf '\n=== 4. revise ===\n'
# Revise P-001 (REVISED) -> implement -> IMPLEMENTING
OUT=$(node "$CTL" revise --state "$STATE1" --proposal P-001 --worker w1 --action implement --notes "added empty check")
assert_js "$OUT" 'data.ok === true && data.proposal.state === "IMPLEMENTING"' "revise implement moves REVISED P-001 to IMPLEMENTING"

# Propose P-005 and drop it via revise
OUT=$(node "$CTL" propose --state "$STATE1" --worker w5 --channel debate --problem-id prob-drop --hypothesis "bad idea" --write-scopes "src/drop.js")
assert_js "$OUT" 'data.ok === true && data.proposal.id === "P-005"' "propose P-005 succeeds"
OUT=$(node "$CTL" revise --state "$STATE1" --proposal P-005 --worker w5 --action drop --notes "not needed")
assert_js "$OUT" 'data.ok === true && data.proposal.state === "DROPPED"' "revise drop moves PROPOSED P-005 to DROPPED"

# Now prob-drop / src/drop.js is no longer in-flight and can be proposed cleanly
OUT=$(node "$CTL" propose --state "$STATE1" --worker w5 --channel wildcard --problem-id prob-drop --hypothesis "retry idea" --write-scopes "src/drop.js")
assert_js "$OUT" 'data.ok === true && data.proposal.id === "P-006" && data.proposal.state === "IMPLEMENTING"' "dropped proposal frees problem_id and write_scopes"

printf '\n=== 5. submit, next-eval & dual-winner STALE_BASE ===\n'
# Submit three candidates on base sha000:
# C-001 (P-001) fast-metric 0.85
# C-002 (P-002) fast-metric 0.80
# C-003 (P-003) fast-metric 0.85 (tie-break should pick C-001 earlier)
OUT=$(node "$CTL" submit --state "$STATE1" --proposal P-001 --worker w1 --sha sha101 --base-sha sha000 --fast-metric 0.85 --predict-buckets "b1,b2" --description "parser fix")
assert_js "$OUT" 'data.ok === true && data.candidate.id === "C-001" && data.candidate.state === "QUEUED_FOR_GATE" && data.evaluations_used === 1 && data.candidate.predict_buckets.length === 2' "submit C-001 queues for gate and increments evaluations_used"

OUT=$(node "$CTL" submit --state "$STATE1" --proposal P-002 --worker w2 --sha sha102 --base-sha sha000 --fast-metric 0.80 --description "wildcard fix")
assert_js "$OUT" 'data.ok === true && data.candidate.id === "C-002" && data.evaluations_used === 2' "submit C-002 queues for gate"

OUT=$(node "$CTL" submit --state "$STATE1" --proposal P-003 --worker w3 --sha sha103 --base-sha sha000 --fast-metric 0.85 --description "tied fast metric")
assert_js "$OUT" 'data.ok === true && data.candidate.id === "C-003" && data.evaluations_used === 3' "submit C-003 queues for gate"

# Submit with wrong base-sha -> immediately STALE_BASE
OUT=$(node "$CTL" submit --state "$STATE1" --proposal P-006 --worker w5 --sha sha104 --base-sha shaOLD --fast-metric 0.99)
assert_js "$OUT" 'data.ok === true && data.candidate.id === "C-004" && data.candidate.state === "STALE_BASE" && data.candidate.current_incumbent_sha === "sha000" && data.evaluations_used === 4' "submit with stale base-sha immediately flags STALE_BASE"

# next-eval picks C-001 (0.85, earliest created over tied C-003)
OUT=$(node "$CTL" next-eval --state "$STATE1")
assert_js "$OUT" 'data.ok === true && data.candidate.id === "C-001" && data.candidate.state === "GATE_VERIFY" && data.stale_candidates.length === 0' "next-eval picks best fast_metric with earliest tie-break -> GATE_VERIFY"

# resolve C-001 as promoted -> updates incumbent_sha to sha101, marks C-002 and C-003 as STALE_BASE in rebase_candidates!
OUT=$(node "$CTL" resolve --state "$STATE1" --candidate C-001 --outcome promoted --new-incumbent-sha sha101 --new-metric 0.86 --notes "full gate pass")
assert_js "$OUT" 'data.ok === true && data.candidate.state === "PROMOTED" && data.proposal.state === "PROMOTED" && data.incumbent_sha === "sha101" && data.incumbent_metric === 0.86 && data.stop_recommended === false && data.rebase_candidates.length === 2 && data.rebase_candidates.map(c => c.id).join(",") === "C-002,C-003"' "resolve promoted updates incumbent and flags dual-winner QUEUED_FOR_GATE as STALE_BASE"

# next-eval now has no eligible candidates left
OUT=$(node "$CTL" next-eval --state "$STATE1")
assert_js "$OUT" 'data.ok === true && data.candidate === null && data.stale_candidates.length === 0' "next-eval returns candidate null when queue empty"

printf '\n=== 6. next-eval lower_is_better & stale detection ===\n'
RUN2="$TMP_ROOT/run2"
STATE2="$RUN2/swarm-state.json"
node "$CTL" init --run-dir "$RUN2" --mode experiment --incumbent-sha base0 --incumbent-metric 10.0 --direction lower_is_better --budget 2 >/dev/null
node "$CTL" propose --state "$STATE2" --worker w1 --channel wildcard --problem-id p1 --hypothesis "h1" >/dev/null
node "$CTL" propose --state "$STATE2" --worker w2 --channel wildcard --problem-id p2 --hypothesis "h2" >/dev/null
node "$CTL" submit --state "$STATE2" --proposal P-001 --worker w1 --sha s1 --base-sha base0 --fast-metric 8.5 >/dev/null
node "$CTL" submit --state "$STATE2" --proposal P-002 --worker w2 --sha s2 --base-sha base0 --fast-metric 6.2 >/dev/null

# Budget=2 is now exhausted: both submit and propose must fail with budget_exhausted (exit 3)
RC=0
OUT=$(node "$CTL" submit --state "$STATE2" --proposal P-001 --worker w1 --sha s3 --base-sha base0 --fast-metric 5.0) || RC=$?
[[ "$RC" -eq 3 ]] && pass "submit budget_exhausted exits 3" || fail "submit budget_exhausted exits 3 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.reason === "budget_exhausted"' "submit returns budget_exhausted"

RC=0
OUT=$(node "$CTL" propose --state "$STATE2" --worker w3 --channel wildcard --problem-id p3 --hypothesis "h3") || RC=$?
[[ "$RC" -eq 3 ]] && pass "propose budget_exhausted exits 3" || fail "propose budget_exhausted exits 3 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.reason === "budget_exhausted"' "propose returns budget_exhausted"

# next-eval with lower_is_better picks C-002 (6.2 < 8.5)
OUT=$(node "$CTL" next-eval --state "$STATE2")
assert_js "$OUT" 'data.ok === true && data.candidate.id === "C-002"' "next-eval lower_is_better picks lowest fast_metric"

# resolve C-002 discarded_noise -> stop_recommended should be true since evaluations_used == budget (2/2)
OUT=$(node "$CTL" resolve --state "$STATE2" --candidate C-002 --outcome discarded_noise --notes "within noise")
assert_js "$OUT" 'data.ok === true && data.candidate.state === "DISCARDED_NOISE" && data.proposal.state === "DISCARDED_NOISE" && data.stop_recommended === true' "resolve discarded_noise sets terminal states and stop_recommended=true at budget"

# Manually simulate an incumbent advance + queued candidate with stale base to verify next-eval re-check
node -e "
  const fs = require('fs');
  const s = JSON.parse(fs.readFileSync('$STATE2', 'utf8'));
  s.incumbent_sha = 'base1';
  fs.writeFileSync('$STATE2', JSON.stringify(s, null, 2));
"
OUT=$(node "$CTL" next-eval --state "$STATE2")
assert_js "$OUT" 'data.ok === true && data.candidate === null && data.stale_candidates.length === 1 && data.stale_candidates[0].id === "C-001" && data.stale_candidates[0].state === "STALE_BASE"' "next-eval re-checks QUEUED_FOR_GATE against incumbent_sha and marks stale_candidates"

printf '\n=== 7. board filtering & exclude-channel ===\n'
OUT=$(node "$CTL" board --state "$STATE1")
assert_js "$OUT" 'data.ok === true && data.total > 5 && data.events.some(e => e.channel === "debate")' "board all includes debate events"

OUT=$(node "$CTL" board --state "$STATE1" --exclude-channel debate)
assert_js "$OUT" 'data.ok === true && data.total > 0 && data.events.every(e => e.channel !== "debate") && data.events.some(e => e.channel === "wildcard") && data.events.some(e => e.channel === "submit") && data.events.some(e => e.channel === "control")' "board --exclude-channel debate filters out debate events"

OUT=$(node "$CTL" board --state "$STATE1" --channel control --since 1)
assert_js "$OUT" 'data.ok === true && data.events.every(e => e.channel === "control" && e.seq > 1) && data.events.some(e => e.type === "incumbent_updated")' "board --channel control --since 1 filters by channel and seq"

printf '\n=== 8. status & stall detection ===\n'
OUT=$(node "$CTL" status --state "$STATE1")
assert_js "$OUT" 'data.ok === true && data.status === "active" && data.mode === "debate" && data.incumbent_sha === "sha101" && data.evaluations_used === 4 && data.budget === 20 && Array.isArray(data.active_proposals) && Array.isArray(data.queued_candidates) && data.stale_candidates.length === 3 && data.stalled === false' "status outputs compact summary with stalled=false when active & fresh"

# Backdate last_event_at by 10 seconds and test --stall-sec 5
node -e "
  const fs = require('fs');
  const s = JSON.parse(fs.readFileSync('$STATE1', 'utf8'));
  s.last_event_at = new Date(Date.now() - 10000).toISOString();
  fs.writeFileSync('$STATE1', JSON.stringify(s, null, 2));
"
OUT=$(node "$CTL" status --state "$STATE1" --stall-sec 5)
assert_js "$OUT" 'data.ok === true && data.stalled === true' "status --stall-sec 5 detects stall when last_event_at > 5s old"

printf '\n=== 9. close ===\n'
OUT=$(node "$CTL" close --state "$STATE1" --reason converged)
assert_js "$OUT" 'data.ok === true && data.status === "closed" && data.close_reason === "converged" && typeof data.closed_at === "string"' "close sets status=closed and logs event"

RC=0
OUT=$(node "$CTL" propose --state "$STATE1" --worker w9 --channel wildcard --problem-id after-close --hypothesis "should fail") || RC=$?
[[ "$RC" -eq 3 ]] && pass "propose after close exits 3" || fail "propose after close exits 3 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.reason === "not_active"' "propose after close returns not_active"

OUT=$(node "$CTL" status --state "$STATE1" --stall-sec 0)
assert_js "$OUT" 'data.ok === true && data.status === "closed" && data.stalled === false' "closed run reports stalled=false"

printf '\n=== 10. concurrent lock safety & stale lock expiry ===\n'
RUN3="$TMP_ROOT/run3"
STATE3="$RUN3/swarm-state.json"
BOARD3="$RUN3/swarm-board.jsonl"
node "$CTL" init --run-dir "$RUN3" --mode experiment --incumbent-sha sha0 --budget 50 >/dev/null

# Launch 10 concurrent propose processes in parallel
PIDS=()
for i in $(seq 1 10); do
  node "$CTL" propose --state "$STATE3" --worker "w$i" --channel wildcard --problem-id "conc-$i" --hypothesis "parallel $i" --write-scopes "mod$i/file.js" > "$TMP_ROOT/conc_$i.json" &
  PIDS+=($!)
done
CONC_FAIL=0
for pid in "${PIDS[@]}"; do
  wait "$pid" || CONC_FAIL=$((CONC_FAIL + 1))
done
[[ "$CONC_FAIL" -eq 0 ]] && pass "10 concurrent propose calls all exited 0" || fail "10 concurrent propose calls had $CONC_FAIL failures"

node -e "
  const fs = require('fs');
  const state = JSON.parse(fs.readFileSync('$STATE3', 'utf8'));
  const lines = fs.readFileSync('$BOARD3', 'utf8').trim().split('\n').map(l => JSON.parse(l));
  if (state.proposals.length !== 10) process.exit(1);
  if (state.next_seq !== 12) process.exit(2);
  if (lines.length !== 11) process.exit(3);
  const ids = new Set(state.proposals.map(p => p.id));
  if (ids.size !== 10) process.exit(4);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].seq !== i + 1) process.exit(5);
  }
" && pass "concurrent proposes produced 10 unique proposals and 11 sequential board events" \
  || fail "concurrent proposes state/board integrity check failed"

# Stale lock expiry (>30s): create .swarm.lock and backdate mtime by 35s
LOCK3="$RUN3/.swarm.lock"
node -e "
  const fs = require('fs');
  fs.writeFileSync('$LOCK3', JSON.stringify({ pid: 999999, token: 'dead-lock' }));
  const old = new Date(Date.now() - 35000);
  fs.utimesSync('$LOCK3', old, old);
"
START_S=$(date +%s)
OUT=$(node "$CTL" propose --state "$STATE3" --worker w11 --channel wildcard --problem-id after-stale --hypothesis "breaks stale lock" --write-scopes "mod11/file.js")
END_S=$(date +%s)
ELAPSED=$((END_S - START_S))
assert_js "$OUT" 'data.ok === true && data.proposal.id === "P-011"' "stale lock (>30s) is broken automatically"
[[ "$ELAPSED" -lt 5 ]] && pass "stale lock recovery completed immediately (${ELAPSED}s)" || fail "stale lock recovery took too long (${ELAPSED}s)"
[[ ! -e "$LOCK3" ]] && pass "lock file cleaned up after command" || fail "lock file cleaned up after command"

printf '\n=== 11. pipeline mode & found_repro close ===\n'
RUN4="$TMP_ROOT/run4"
STATE4="$RUN4/swarm-state.json"

OUT=$(node "$CTL" init --run-dir "$RUN4" --mode pipeline --incumbent-sha pipe000 --critique-cap 1)
RC=$?
[[ "$RC" -eq 0 ]] && pass "init --mode pipeline exits 0" || fail "init --mode pipeline exits 0 (rc=$RC)"
assert_js "$OUT" 'data.ok === true && data.state.mode === "pipeline" && data.state.status === "active" && data.state.critique_cap === 1' "init --mode pipeline sets mode=pipeline"

OUT=$(node "$CTL" propose --state "$STATE4" --worker scout-auth --channel pipeline --problem-id pipe-auth --hypothesis "check auth boundary" --write-scopes "src/auth/*")
assert_js "$OUT" 'data.ok === true && data.proposal.id === "P-001" && data.proposal.channel === "pipeline" && data.proposal.state === "IMPLEMENTING"' "propose --channel pipeline starts directly in IMPLEMENTING"

RC=0
OUT=$(node "$CTL" propose --state "$STATE4" --worker scout-inj --channel pipeline --problem-id pipe-inj --hypothesis "overlapping auth write scope" --write-scopes "src/auth/login.js") || RC=$?
[[ "$RC" -eq 3 ]] && pass "pipeline overlapping write_scopes exits 3" || fail "pipeline overlapping write_scopes exits 3 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.reason === "scope_conflict" && data.conflict_with.includes("P-001")' "pipeline overlapping write_scopes returns scope_conflict"

RC=0
OUT=$(node "$CTL" propose --state "$STATE4" --worker scout-dup --channel pipeline --problem-id pipe-auth --hypothesis "duplicate problem_id in pipeline" --write-scopes "src/db/conn.js") || RC=$?
[[ "$RC" -eq 3 ]] && pass "pipeline duplicate problem_id exits 3" || fail "pipeline duplicate problem_id exits 3 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.reason === "scope_conflict" && data.conflict_with.includes("P-001")' "pipeline duplicate problem_id returns scope_conflict"

OUT=$(node "$CTL" propose --state "$STATE4" --worker scout-db --channel pipeline --problem-id pipe-db --hypothesis "check db shard" --write-scopes "src/db/*")
assert_js "$OUT" 'data.ok === true && data.proposal.id === "P-002" && data.proposal.state === "IMPLEMENTING"' "pipeline disjoint shard succeeds in IMPLEMENTING"

OUT=$(node "$CTL" board --state "$STATE4" --channel pipeline)
assert_js "$OUT" 'data.ok === true && data.total === 2 && data.events.every(e => e.channel === "pipeline")' "board --channel pipeline filters pipeline events"

OUT=$(node "$CTL" close --state "$STATE4" --reason found_repro)
RC=$?
[[ "$RC" -eq 0 ]] && pass "close --reason found_repro exits 0" || fail "close --reason found_repro exits 0 (rc=$RC)"
assert_js "$OUT" 'data.ok === true && data.status === "closed" && data.close_reason === "found_repro"' "close --reason found_repro closes run with found_repro"

# Verify updated CLI error strings list pipeline and found_repro
RC=0
OUT=$(node "$CTL" init --run-dir "$TMP_ROOT/badmode" --mode nope --incumbent-sha abc) || RC=$?
[[ "$RC" -eq 2 ]] && pass "invalid --mode exits 2" || fail "invalid --mode exits 2 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.error.includes("experiment|debate|pipeline")' "invalid --mode error lists experiment|debate|pipeline"

RC=0
OUT=$(node "$CTL" propose --state "$STATE4" --worker w --channel nope --problem-id x --hypothesis y) || RC=$?
[[ "$RC" -eq 2 ]] && pass "invalid --channel exits 2" || fail "invalid --channel exits 2 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.error.includes("debate|wildcard|pipeline")' "invalid --channel error lists debate|wildcard|pipeline"

RC=0
OUT=$(node "$CTL" close --state "$STATE4" --reason nope) || RC=$?
[[ "$RC" -eq 2 ]] && pass "invalid --reason exits 2" || fail "invalid --reason exits 2 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.error.includes("found_repro")' "invalid --reason error lists found_repro"

printf '\n=== 12. hash-files & pre-submit (base_sha, scope_hash) deduplication ===\n'
HASH_ROOT="$TMP_ROOT/hash_repo"
mkdir -p "$HASH_ROOT/src/sub" "$HASH_ROOT/.git" "$HASH_ROOT/node_modules/pkg" \
  "$HASH_ROOT/.autoresearch-worktrees/wt1" "$HASH_ROOT/autoresearch/run" \
  "$HASH_ROOT/.venv/lib" "$HASH_ROOT/venv/lib" "$HASH_ROOT/__pycache__"
printf 'console.log("a");\n' > "$HASH_ROOT/src/a.js"
printf 'console.log("b");\n' > "$HASH_ROOT/src/sub/b.js"
printf '# readme\n' > "$HASH_ROOT/README.md"
printf 'ref: refs/heads/main\n' > "$HASH_ROOT/.git/HEAD"
printf 'module.exports={};\n' > "$HASH_ROOT/node_modules/pkg/index.js"
printf 'ignored\n' > "$HASH_ROOT/.autoresearch-worktrees/wt1/foo.js"
printf '{}\n' > "$HASH_ROOT/autoresearch/run/state.json"
printf 'x=1\n' > "$HASH_ROOT/.venv/lib/a.py"
printf 'y=2\n' > "$HASH_ROOT/venv/lib/b.py"
printf 'pyc\n' > "$HASH_ROOT/__pycache__/c.pyc"

OUT_ALL_1=$(node "$CTL" hash-files --root "$HASH_ROOT")
RC=$?
[[ "$RC" -eq 0 ]] && pass "hash-files Mode A-Classic exits 0" || fail "hash-files exits 0 (rc=$RC)"
assert_js "$OUT_ALL_1" 'data.ok === true && data.file_count === 3 && /^[0-9a-f]{64}$/.test(data.scope_hash)' "hash-files skips all ignored dirs and hashes 3 files"

# Verify exact SHA-256 format (${relPath}\0${bytes.length}\0 + buffer)
EXPECTED_HASH=$(node -e "
  const fs = require('fs'), path = require('path'), crypto = require('crypto');
  const root = '$HASH_ROOT';
  const h = crypto.createHash('sha256');
  for (const rel of ['README.md', 'src/a.js', 'src/sub/b.js']) {
    const buf = fs.readFileSync(path.join(root, rel));
    h.update(rel + '\0' + buf.length + '\0');
    h.update(buf);
  }
  process.stdout.write(h.digest('hex'));
")
assert_js "$OUT_ALL_1" "data.scope_hash === '$EXPECTED_HASH'" "hash-files matches exact lexicographic SHA-256 spec"

# Mutating ignored dirs must not change scope_hash
printf 'changed\n' > "$HASH_ROOT/.git/HEAD"
printf 'changed\n' > "$HASH_ROOT/node_modules/pkg/index.js"
printf 'changed\n' > "$HASH_ROOT/__pycache__/c.pyc"
OUT_ALL_2=$(node "$CTL" hash-files --root "$HASH_ROOT")
HASH_1=$(printf '%s' "$OUT_ALL_1" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); process.stdout.write(d.scope_hash)")
HASH_2=$(printf '%s' "$OUT_ALL_2" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); process.stdout.write(d.scope_hash)")
[[ "$HASH_1" == "$HASH_2" ]] && pass "mutating ignored directories preserves scope_hash" || fail "mutating ignored directories changed scope_hash"

# Glob filtering (*, **, ?)
OUT_GLOB_JS=$(node "$CTL" hash-files --root "$HASH_ROOT" --globs "src/**/*.js")
assert_js "$OUT_GLOB_JS" 'data.ok === true && data.file_count === 2' "hash-files --globs src/**/*.js matches 2 files"
OUT_GLOB_Q=$(node "$CTL" hash-files --root "$HASH_ROOT" --globs "src/?.js")
assert_js "$OUT_GLOB_Q" 'data.ok === true && data.file_count === 1' "hash-files --globs src/?.js matches 1 file"

# Mutating src/a.js changes src/**/*.js hash but NOT *.md hash
OUT_MD_1=$(node "$CTL" hash-files --root "$HASH_ROOT" --globs "*.md")
printf 'console.log("a2");\n' > "$HASH_ROOT/src/a.js"
OUT_MD_2=$(node "$CTL" hash-files --root "$HASH_ROOT" --globs "*.md")
OUT_GLOB_JS_2=$(node "$CTL" hash-files --root "$HASH_ROOT" --globs "src/**/*.js")
MD_1=$(printf '%s' "$OUT_MD_1" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); process.stdout.write(d.scope_hash)")
MD_2=$(printf '%s' "$OUT_MD_2" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); process.stdout.write(d.scope_hash)")
JS_1=$(printf '%s' "$OUT_GLOB_JS" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); process.stdout.write(d.scope_hash)")
JS_2=$(printf '%s' "$OUT_GLOB_JS_2" | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); process.stdout.write(d.scope_hash)")
[[ "$MD_1" == "$MD_2" ]] && pass "glob-scoped hash ignores edits outside glob" || fail "glob-scoped hash changed on unrelated edit"
[[ "$JS_1" != "$JS_2" ]] && pass "glob-scoped hash changes on matching file edit" || fail "glob-scoped hash did not change on matching edit"

RC=0
OUT=$(node "$CTL" hash-files --root "$TMP_ROOT/does-not-exist") || RC=$?
[[ "$RC" -eq 2 ]] && pass "hash-files missing --root exits 2" || fail "hash-files missing --root exits 2 (rc=$RC)"

# Pre-submit (base_sha, scope_hash) deduplication
RUN5="$TMP_ROOT/run5"
STATE5="$RUN5/swarm-state.json"
BOARD5="$RUN5/swarm-board.jsonl"
node "$CTL" init --run-dir "$RUN5" --mode experiment --incumbent-sha base0 --budget 10 >/dev/null
node "$CTL" propose --state "$STATE5" --worker w1 --channel wildcard --problem-id dp1 --hypothesis "h1" --write-scopes "src/a.js" >/dev/null
node "$CTL" propose --state "$STATE5" --worker w2 --channel wildcard --problem-id dp2 --hypothesis "h2" --write-scopes "src/b.js" >/dev/null

# 1. Submit C-001 with --scope-hash hashA
OUT=$(node "$CTL" submit --state "$STATE5" --proposal P-001 --worker w1 --sha s1 --base-sha base0 --scope-hash hashA --fast-metric 0.80)
assert_js "$OUT" 'data.ok === true && data.candidate.id === "C-001" && data.candidate.scope_hash === "hashA" && data.evaluations_used === 1' "submit persists scope_hash on candidate"
assert_js "$(tail -n 1 "$BOARD5")" 'data.type === "candidate_submitted" && data.scope_hash === "hashA"' "submit persists scope_hash on board event"

# 2. Duplicate while QUEUED_FOR_GATE -> exit 3, evaluations_used unchanged
RC=0
OUT=$(node "$CTL" submit --state "$STATE5" --proposal P-002 --worker w2 --sha s2 --base-sha base0 --scope-hash hashA --fast-metric 0.85) || RC=$?
[[ "$RC" -eq 3 ]] && pass "duplicate QUEUED_FOR_GATE exits 3" || fail "duplicate QUEUED_FOR_GATE exits 3 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.reason === "duplicate_scope_hash" && data.duplicate_of === "C-001" && data.scope_hash === "hashA" && data.evaluations_used === 1 && data.budget === 10' "duplicate QUEUED_FOR_GATE returns duplicate_scope_hash without incrementing evaluations_used"

# 3. Duplicate while GATE_VERIFY -> exit 3
node "$CTL" next-eval --state "$STATE5" >/dev/null
RC=0
OUT=$(node "$CTL" submit --state "$STATE5" --proposal P-002 --worker w2 --sha s2 --base-sha base0 --scope-hash hashA --fast-metric 0.85) || RC=$?
[[ "$RC" -eq 3 ]] && pass "duplicate GATE_VERIFY exits 3" || fail "duplicate GATE_VERIFY exits 3 (rc=$RC)"
assert_js "$OUT" 'data.ok === false && data.reason === "duplicate_scope_hash" && data.duplicate_of === "C-001" && data.evaluations_used === 1' "duplicate GATE_VERIFY blocked without incrementing evaluations_used"

# 4. Resolve C-001 as discarded -> still blocks without --force, allowed with --force
node "$CTL" resolve --state "$STATE5" --candidate C-001 --outcome discarded --notes "no gain" >/dev/null
RC=0
OUT=$(node "$CTL" submit --state "$STATE5" --proposal P-002 --worker w2 --sha s2 --base-sha base0 --scope-hash hashA --fast-metric 0.85) || RC=$?
[[ "$RC" -eq 3 ]] && pass "duplicate discarded without --force exits 3" || fail "duplicate discarded without --force exits 3 (rc=$RC)"

OUT=$(node "$CTL" submit --state "$STATE5" --proposal P-002 --worker w2 --sha s2 --base-sha base0 --scope-hash hashA --fast-metric 0.85 --force)
assert_js "$OUT" 'data.ok === true && data.candidate.id === "C-002" && data.evaluations_used === 2' "submit --force overrides prior discarded duplicate"

# 5. stale_base (both state STALE_BASE and outcome stale_base) MUST NOT block subsequent submissions
node "$CTL" propose --state "$STATE5" --worker w3 --channel wildcard --problem-id dp3 --hypothesis "h3" --write-scopes "src/c.js" >/dev/null
OUT=$(node "$CTL" submit --state "$STATE5" --proposal P-003 --worker w3 --sha s-stale1 --base-sha oldBase --scope-hash hashStale --fast-metric 0.90)
assert_js "$OUT" 'data.ok === true && data.candidate.state === "STALE_BASE" && data.evaluations_used === 3' "stale submit enters STALE_BASE"
OUT=$(node "$CTL" submit --state "$STATE5" --proposal P-003 --worker w3 --sha s-stale2 --base-sha oldBase --scope-hash hashStale --fast-metric 0.91)
assert_js "$OUT" 'data.ok === true && data.candidate.id === "C-004" && data.evaluations_used === 4' "STALE_BASE does not block subsequent submit with same (base_sha, scope_hash)"

# Also resolve a candidate as stale_base and verify (base0, hashB) is never blocked
node "$CTL" propose --state "$STATE5" --worker w4 --channel wildcard --problem-id dp4 --hypothesis "h4" --write-scopes "src/d.js" >/dev/null
OUT=$(node "$CTL" submit --state "$STATE5" --proposal P-004 --worker w4 --sha s-b1 --base-sha base0 --scope-hash hashB --fast-metric 0.92)
node "$CTL" next-eval --state "$STATE5" >/dev/null
node "$CTL" resolve --state "$STATE5" --candidate C-005 --outcome stale_base --notes "rebased" >/dev/null
node "$CTL" propose --state "$STATE5" --worker w5 --channel wildcard --problem-id dp5 --hypothesis "h5" --write-scopes "src/e.js" >/dev/null
OUT=$(node "$CTL" submit --state "$STATE5" --proposal P-005 --worker w5 --sha s-b2 --base-sha base0 --scope-hash hashB --fast-metric 0.83)
assert_js "$OUT" 'data.ok === true && data.candidate.id === "C-006" && data.evaluations_used === 6' "resolved outcome=stale_base never blocks resubmission"

# 6. Backward compatibility when --scope-hash is omitted
OUT=$(node "$CTL" submit --state "$STATE5" --proposal P-005 --worker w5 --sha s-nohash1 --base-sha base0 --fast-metric 0.70)
assert_js "$OUT" 'data.ok === true && data.candidate.scope_hash === undefined && data.evaluations_used === 7' "submit without --scope-hash omits scope_hash"
OUT=$(node "$CTL" submit --state "$STATE5" --proposal P-005 --worker w5 --sha s-nohash2 --base-sha base0 --fast-metric 0.71)
assert_js "$OUT" 'data.ok === true && data.evaluations_used === 8' "multiple submits without --scope-hash are never deduplicated"

printf '\n=== 13. compact JSON vs --pretty, --slim receipts, and board --limit / --summary ===\n'
RUN6="$TMP_ROOT/run6"
STATE6="$RUN6/swarm-state.json"
INIT6=$(node "$CTL" init --run-dir "$RUN6" --mode debate --incumbent-sha base00 --incumbent-metric 0.50 --budget 10)
INIT6_PRETTY=$(node "$CTL" status --state "$STATE6" --pretty)
INIT6_ENV_PRETTY=$(AR_PRETTY_JSON=1 node "$CTL" status --state "$STATE6")
[[ "$(printf '%s\n' "$INIT6" | wc -l | tr -d ' ')" -eq 1 ]] \
  && [[ "$(printf '%s\n' "$INIT6_PRETTY" | wc -l | tr -d ' ')" -gt 1 ]] \
  && [[ "$(printf '%s\n' "$INIT6_ENV_PRETTY" | wc -l | tr -d ' ')" -gt 1 ]] \
  && pass "swarm-ctl emits compact single-line JSON by default and pretty JSON with --pretty or AR_PRETTY_JSON=1" \
  || fail "swarm-ctl compact vs --pretty failed"

LONG_TEXT=$(node -e 'process.stdout.write("X".repeat(220))')
# Create 6 debate events + 6 wildcard/submit/control events to test post-filter slicing
SLIM_PROP=$(node "$CTL" propose --state "$STATE6" --worker w1 --channel debate --problem-id p-slim-1 --hypothesis "$LONG_TEXT" --write-scopes "src/s1.js" --slim)
assert_js "$SLIM_PROP" 'data.ok === true && data.id === "P-001" && data.proposal_id === "P-001" && data.state === "PROPOSED" && data.base_sha === "base00" && data.incumbent_sha === "base00" && data.proposal === undefined && data.hypothesis === undefined' "propose --slim returns minimal receipt without echoed proposal/hypothesis"

for idx in 2 3 4 5 6; do
  node "$CTL" propose --state "$STATE6" --worker "wd$idx" --channel debate --problem-id "p-deb-$idx" --hypothesis "debate $idx $LONG_TEXT" --write-scopes "src/deb$idx.js" --slim >/dev/null
done
for idx in 1 2 3 4 5 6; do
  node "$CTL" propose --state "$STATE6" --worker "ww$idx" --channel wildcard --problem-id "p-wild-$idx" --hypothesis "wild $idx $LONG_TEXT" --write-scopes "src/w$idx.js" --slim >/dev/null
done

SLIM_SUB1=$(node "$CTL" submit --state "$STATE6" --proposal P-007 --worker ww1 --sha sha-w1 --base-sha base00 --fast-metric 0.85 --description "$LONG_TEXT" --slim)
assert_js "$SLIM_SUB1" 'data.ok === true && data.id === "C-001" && data.proposal_id === "P-007" && data.state === "QUEUED_FOR_GATE" && data.evaluations_used === 1 && data.budget === 10 && data.stop_recommended === false && data.candidate === undefined && data.description === undefined' "submit --slim returns minimal receipt without echoed candidate/description"

node "$CTL" submit --state "$STATE6" --proposal P-008 --worker ww2 --sha sha-w2 --base-sha base00 --fast-metric 0.75 --description "second" --slim >/dev/null

SLIM_NEXT=$(node "$CTL" next-eval --state "$STATE6" --slim)
assert_js "$SLIM_NEXT" 'data.ok === true && data.id === "C-001" && data.proposal_id === "P-007" && data.state === "GATE_VERIFY" && data.candidate === undefined && data.stale_candidates === undefined' "next-eval --slim returns minimal receipt"

SLIM_RES=$(node "$CTL" resolve --state "$STATE6" --candidate C-001 --outcome promoted --new-incumbent-sha sha-w1 --new-metric 0.86 --slim)
assert_js "$SLIM_RES" 'data.ok === true && data.id === "C-001" && data.proposal_id === "P-007" && data.state === "PROMOTED" && data.incumbent_sha === "sha-w1" && Array.isArray(data.rebase_ids) && data.rebase_ids.includes("C-002") && data.candidate === undefined && data.proposal === undefined && data.rebase_candidates === undefined' "resolve --slim returns minimal receipt with rebase_ids"

# board --exclude-channel debate --limit 5 must filter out debate FIRST, compute total, then slice last 5
BOARD_LIM=$(node "$CTL" board --state "$STATE6" --exclude-channel debate --limit 5)
assert_js "$BOARD_LIM" 'data.ok === true && data.returned === 5 && data.events.length === 5 && data.total > 5 && data.truncated === true && data.events.every(e => e.channel !== "debate") && data.last_seq === data.events[data.events.length - 1].seq && data.events.some(e => e.type === "incumbent_updated")' "board --exclude-channel debate --limit 5 filters first, sets total/returned/truncated/last_seq, and returns tail 5"

# board --summary truncates hypothesis/description > 160 chars
BOARD_SUM=$(node "$CTL" board --state "$STATE6" --channel submit --limit 2 --summary)
assert_js "$BOARD_SUM" 'data.ok === true && data.returned === 2 && data.events.every(e => typeof e.description === "string" && e.description.length <= 160 && (e.description.endsWith("...") || e.description.length < 160)) && data.events[0].description.length === 160' "board --summary truncates long description strings to <= 160 chars"

# resolve on STALE_BASE candidate C-002 must exit 3 with actionable hint
STALE_RES_CODE=0
STALE_RES_OUT=$(node "$CTL" resolve --state "$STATE6" --candidate C-002 --outcome discarded 2>/dev/null) || STALE_RES_CODE=$?
[[ "$STALE_RES_CODE" -eq 3 ]] && pass "resolve on STALE_BASE exits 3" || fail "resolve on STALE_BASE exits 3 (got $STALE_RES_CODE)"
assert_js "$STALE_RES_OUT" 'data.ok === false && data.reason === "invalid_candidate_state" && data.state === "STALE_BASE" && typeof data.hint === "string" && data.hint.includes("worktree-sync") && data.hint.includes("--base-sha")' "resolve on STALE_BASE emits actionable hint with worktree-sync and --base-sha"

printf '\n=== 14. v3 discard-local, tiered novelty gate, pivot tracking & close reasons ===\n'
RUN7="$TMP_ROOT/run7"
mkdir -p "$RUN7"
OUT=$(node "$CTL" init --run-dir "$RUN7" --mode experiment --incumbent-sha base01 --incumbent-metric 0.50 --budget 6 --probe-budget 4 --pivot-after 2)
STATE7="$RUN7/swarm-state.json"
assert_js "$OUT" 'data.ok === true && data.state.probe_budget === 4 && data.state.pivot_after === 2 && data.state.probes_used === 0 && data.state.local_discard_streak === 0' "init sets probe_budget, pivot_after, probes_used, local_discard_streak"

# 1st param_tweak on sizing axis -> allowed
P1=$(node "$CTL" propose --state "$STATE7" --worker w1 --channel debate --problem-id P-T1 --hypothesis "tweak mult" --write-scopes "src/sizing.py" --axis sizing --change-kind param_tweak --mechanism-sig mult_125)
assert_js "$P1" 'data.ok === true && data.proposal.axis === "sizing" && data.proposal.change_kind === "param_tweak"' "1st param_tweak proposal on axis succeeds"
node "$CTL" critique --state "$STATE7" --proposal P-001 --critic live-critic --verdict approve --notes "ok" >/dev/null

# discard-local closes IMPLEMENTING proposal, frees scope/problem, increments probes & streak
DL1=$(node "$CTL" discard-local --state "$STATE7" --proposal P-001 --worker w1 --reason "zero gain on search" --fast-metric 0.49 --slim)
assert_js "$DL1" 'data.ok === true && data.state === "DISCARDED_LOCAL" && data.probes_used === 1 && data.local_discard_streak === 1 && data.pivot_recommended === false' "discard-local closes IMPLEMENTING proposal and tracks streak=1"

# 2nd param_tweak on same axis -> rejected (low_novelty_param_tweak)
NT_CODE=0
NT_OUT=$(node "$CTL" propose --state "$STATE7" --worker w1 --channel debate --problem-id P-T2 --hypothesis "another sizing tweak" --write-scopes "src/sizing.py" --axis sizing --change-kind param_tweak --mechanism-sig mult_135 2>/dev/null) || NT_CODE=$?
[[ "$NT_CODE" -eq 3 ]] && pass "2nd param_tweak on same axis exits 3" || fail "2nd param_tweak on same axis exits 3 (got $NT_CODE)"
assert_js "$NT_OUT" 'data.ok === false && data.reason === "low_novelty_param_tweak" && data.axis === "sizing"' "2nd param_tweak rejected with low_novelty_param_tweak"

# bugfix_on_prior on same axis + freed scope/problem -> allowed even with duplicate mechanism_sig!
P2=$(node "$CTL" propose --state "$STATE7" --worker w1 --channel debate --problem-id P-T1 --hypothesis "fix double-count reserve bug" --write-scopes "src/sizing.py" --axis sizing --change-kind bugfix_on_prior --mechanism-sig mult_125)
assert_js "$P2" 'data.ok === true && data.proposal.id === "P-002" && data.proposal.state === "PROPOSED"' "bugfix_on_prior bypasses param_tweak cap and reuses freed scope/problem"
node "$CTL" critique --state "$STATE7" --proposal P-002 --critic live-critic --verdict approve --notes "valid bugfix" >/dev/null

# 2nd discard-local hits pivot_after=2 -> pivot_recommended: true
DL2=$(node "$CTL" discard-local --state "$STATE7" --proposal P-002 --worker w1 --reason "still negative after bugfix")
assert_js "$DL2" 'data.ok === true && data.local_discard_streak === 2 && data.pivot_recommended === true' "2nd discard-local triggers pivot_recommended=true"

ST7=$(node "$CTL" status --state "$STATE7")
assert_js "$ST7" 'data.probes_used === 2 && data.local_discard_streak === 2 && data.pivot_recommended === true' "status reports probe metrics and pivot_recommended"

# structural_new on same axis allowed, promoted outcome resets local_discard_streak
P3=$(node "$CTL" propose --state "$STATE7" --worker wildcard --channel wildcard --problem-id P-S1 --hypothesis "new structural gate" --write-scopes "src/sizing.py" --axis sizing --change-kind structural_new)
assert_js "$P3" 'data.ok === true && data.proposal.state === "IMPLEMENTING"' "structural_new on same axis allowed"
node "$CTL" submit --state "$STATE7" --proposal P-003 --worker wildcard --sha sha-s1 --base-sha base01 --fast-metric 0.65 --description "new gate" --slim >/dev/null
node "$CTL" next-eval --state "$STATE7" --slim >/dev/null
node "$CTL" resolve --state "$STATE7" --candidate C-001 --outcome promoted --new-incumbent-sha sha-s1 --new-metric 0.65 --slim >/dev/null
ST7_RESET=$(node "$CTL" status --state "$STATE7")
assert_js "$ST7_RESET" 'data.local_discard_streak === 0 && data.pivot_recommended === false' "promoted outcome resets local_discard_streak to 0"

# revise --action drop works from IMPLEMENTING
P4=$(node "$CTL" propose --state "$STATE7" --worker w2 --channel pipeline --problem-id P-D1 --hypothesis "drop test" --write-scopes "src/other.py")
assert_js "$P4" 'data.ok === true && data.proposal.state === "IMPLEMENTING"' "pipeline propose starts IMPLEMENTING"
DROP_IMP=$(node "$CTL" revise --state "$STATE7" --proposal P-004 --worker w2 --action drop --notes "superseded")
assert_js "$DROP_IMP" 'data.ok === true && data.proposal.state === "DROPPED"' "revise --action drop works from IMPLEMENTING"

# close --reason pivot_scope succeeds
CL_PIV=$(node "$CTL" close --state "$STATE7" --reason pivot_scope)
assert_js "$CL_PIV" 'data.ok === true && data.close_reason === "pivot_scope"' "close --reason pivot_scope succeeds"

# CLI ergonomics: --help exits 0, enums accept uppercase, resolve supports --new-sha alias, errors list valid enums
HELP_TOP=$(node "$CTL" --help 2>&1)
HELP_TOP_CODE=$?
[[ "$HELP_TOP_CODE" -eq 0 && "$HELP_TOP" == *"Valid Enums"* && "$HELP_TOP" == *"promoted"* ]] \
  && pass "swarm-ctl --help exits 0 and documents subcommands & valid enums" \
  || fail "swarm-ctl --help failed (code=$HELP_TOP_CODE)"

HELP_RES=$(node "$CTL" resolve --help 2>&1)
HELP_RES_CODE=$?
[[ "$HELP_RES_CODE" -eq 0 && "$HELP_RES" == *"--new-sha"* ]] \
  && pass "swarm-ctl resolve --help exits 0 and documents --new-sha alias" \
  || fail "swarm-ctl resolve --help failed"

BAD_OUT=$(node "$CTL" resolve --state "$STATE7" --candidate C-001 --outcome bogus 2>&1) || BAD_OUT_CODE=$?
[[ "${BAD_OUT_CODE:-0}" -eq 2 && "$BAD_OUT" == *"Must be "* && "$BAD_OUT" == *"rejected_cheat"* ]] \
  && pass "invalid --outcome error lists valid enum options" \
  || fail "invalid --outcome error did not list valid options ($BAD_OUT)"

RUN_CI="$TMP_ROOT/run_ci"
mkdir -p "$RUN_CI"
CI_INIT=$(node "$CTL" init --run-dir "$RUN_CI" --mode EXPERIMENT --incumbent-sha baseci --incumbent-metric 0.5 --direction HIGHER_IS_BETTER)
assert_js "$CI_INIT" 'data.ok === true && data.state.mode === "experiment" && data.state.direction === "higher_is_better"' "init normalizes uppercase mode & direction"
STATE_CI="$RUN_CI/swarm-state.json"
CI_PROP=$(node "$CTL" propose --state "$STATE_CI" --worker w1 --channel DEBATE --problem-id P-CI --hypothesis "case insensitive" --write-scopes "src/ci.py" --base-sha baseci --change-kind STRUCTURAL_NEW)
assert_js "$CI_PROP" 'data.ok === true && data.proposal.id === "P-001"' "propose normalizes uppercase channel & change-kind"
CI_CRIT=$(node "$CTL" critique --state "$STATE_CI" --proposal P-001 --critic live-critic --verdict APPROVE --notes "ok")
assert_js "$CI_CRIT" 'data.ok === true && data.proposal.state === "IMPLEMENTING"' "critique normalizes uppercase verdict"
node "$CTL" submit --state "$STATE_CI" --proposal P-001 --worker w1 --sha shaci1 --base-sha baseci --fast-metric 0.6 >/dev/null
node "$CTL" next-eval --state "$STATE_CI" --slim >/dev/null
CI_RES=$(node "$CTL" resolve --state "$STATE_CI" --candidate C-001 --outcome PROMOTED --new-sha shaci1 --new-metric 0.6 --slim)
assert_js "$CI_RES" 'data.ok === true && data.state === "PROMOTED" && data.incumbent_sha === "shaci1"' "resolve accepts uppercase PROMOTED and --new-sha alias"
CI_CLOSE=$(node "$CTL" close --state "$STATE_CI" --reason CONVERGED)
assert_js "$CI_CLOSE" 'data.ok === true && data.close_reason === "converged"' "close normalizes uppercase reason"

# Mode C straggler lock release: IMPLEMENTING blocks overlap with scope_conflict (exit 3), revise --action drop unlocks cleanly without mutating probes_used
RUN_MC="$TMP_ROOT/run_mode_c_drop"
mkdir -p "$RUN_MC"
node "$CTL" init --run-dir "$RUN_MC" --mode pipeline --incumbent-sha basemc --critique-cap 1 >/dev/null
STATE_MC="$RUN_MC/swarm-state.json"
MC_P1=$(node "$CTL" propose --state "$STATE_MC" --worker scout-ux --channel pipeline --problem-id cat-ux --hypothesis "ux audit" --write-scopes "autoresearch/r1/ux.md" --base-sha basemc)
assert_js "$MC_P1" 'data.ok === true && data.proposal.id === "P-001" && data.proposal.state === "IMPLEMENTING"' "pipeline propose puts Mode C scout directly in IMPLEMENTING"
MC_DUP_CODE=0
MC_DUP=$(node "$CTL" propose --state "$STATE_MC" --worker scout-ux-2 --channel pipeline --problem-id cat-ux --hypothesis "follow-up before drop" --write-scopes "autoresearch/r1/ux.md" --base-sha basemc 2>/dev/null) || MC_DUP_CODE=$?
[[ "$MC_DUP_CODE" -eq 3 ]] && pass "overlapping pipeline propose exits 3 while scout is IMPLEMENTING" || fail "overlapping pipeline propose should exit 3 (got $MC_DUP_CODE)"
assert_js "$MC_DUP" 'data.ok === false && data.reason === "scope_conflict"' "overlapping pipeline propose fails with scope_conflict"
MC_DROP=$(node "$CTL" revise --state "$STATE_MC" --proposal P-001 --worker scout-ux --action drop --notes "straggler_timeout")
assert_js "$MC_DROP" 'data.ok === true && data.proposal.state === "DROPPED"' "revise --action drop transitions Mode C scout to DROPPED"
MC_ST=$(node "$CTL" status --state "$STATE_MC")
assert_js "$MC_ST" 'data.probes_used === 0 && data.evaluations_used === 0' "revise --action drop preserves probes_used=0 and evaluations_used=0"
MC_P2=$(node "$CTL" propose --state "$STATE_MC" --worker scout-ux-2 --channel pipeline --problem-id cat-ux --hypothesis "targeted follow-up" --write-scopes "autoresearch/r1/ux.md" --base-sha basemc)
assert_js "$MC_P2" 'data.ok === true && data.proposal.id === "P-002" && data.proposal.state === "IMPLEMENTING"' "follow-up pipeline propose succeeds after revise --action drop"

# A2 Opt-in 3-part pre-registration (--require-pre-reg) + verified-no-change outcome
RUN_PRE="$TMP_ROOT/run_pre_reg"
mkdir -p "$RUN_PRE"
PRE_INIT=$(node "$CTL" init --run-dir "$RUN_PRE" --mode experiment --incumbent-sha basepre --require-pre-reg)
assert_js "$PRE_INIT" 'data.ok === true && data.state.require_pre_reg === true' "init --require-pre-reg persists require_pre_reg=true"
STATE_PRE="$RUN_PRE/swarm-state.json"

PRE_FAIL_CODE=0
PRE_FAIL=$(node "$CTL" propose --state "$STATE_PRE" --worker w1 --channel debate --problem-id P-1 --hypothesis "h1" --write-scopes "src/a.py" --change-kind structural_new 2>/dev/null) || PRE_FAIL_CODE=$?
[[ "$PRE_FAIL_CODE" -eq 2 ]] && pass "propose with --require-pre-reg exits 2 on missing competing/abort fields" || fail "expected exit 2 (got $PRE_FAIL_CODE)"
assert_js "$PRE_FAIL" 'data.ok === false && data.reason === "missing_pre_registration"' "propose fails with missing_pre_registration"

PRE_BUG=$(node "$CTL" propose --state "$STATE_PRE" --worker w1 --channel debate --problem-id P-BUG --hypothesis "fix" --write-scopes "src/b.py" --change-kind bugfix_on_prior)
assert_js "$PRE_BUG" 'data.ok === true && data.proposal.id === "P-001"' "bugfix_on_prior exempt from require_pre_reg"

PRE_OK=$(node "$CTL" propose --state "$STATE_PRE" --worker w2 --channel debate --problem-id P-2 --hypothesis "h2" --competing-hypothesis "alt mechanism" --abort-if "delta <= 0" --write-scopes "src/c.py" --change-kind structural_new)
assert_js "$PRE_OK" 'data.ok === true && data.proposal.competing_hypothesis === "alt mechanism" && data.proposal.abort_if === "delta <= 0"' "propose persists competing_hypothesis and abort_if"

PRE_DISC=$(node "$CTL" discard-local --state "$STATE_PRE" --proposal P-002 --worker w2 --reason "falsified mechanism" --outcome verified-no-change)
assert_js "$PRE_DISC" 'data.ok === true && data.proposal.state === "VERIFIED_NO_CHANGE" && data.probes_used === 1 && data.local_discard_streak === 1' "discard-local --outcome verified-no-change sets VERIFIED_NO_CHANGE and increments streak"

# Phase 2 A1: sync-incumbent updates SHA/metric and sweeps stale QUEUED_FOR_GATE candidates
RUN_SYNC="$TMP_ROOT/run_sync_inc"
mkdir -p "$RUN_SYNC"
node "$CTL" init --run-dir "$RUN_SYNC" --mode experiment --incumbent-sha sha0 --incumbent-metric 0.50 >/dev/null
STATE_SYNC="$RUN_SYNC/swarm-state.json"
node "$CTL" propose --state "$STATE_SYNC" --worker w1 --channel wildcard --problem-id P-S1 --hypothesis "h" --write-scopes "src/s1.py" --base-sha sha0 >/dev/null
node "$CTL" submit --state "$STATE_SYNC" --proposal P-001 --worker w1 --sha cand1 --base-sha sha0 --fast-metric 0.65 --description "cand1" >/dev/null
SYNC_SAME=$(node "$CTL" sync-incumbent --state "$STATE_SYNC" --incumbent-sha sha0 --incumbent-metric 0.55 --reason "external rubric rescore")
assert_js "$SYNC_SAME" 'data.ok === true && data.incumbent_sha === "sha0" && data.incumbent_metric === 0.55 && data.stale_candidates.length === 0' "sync-incumbent with unchanged SHA preserves QUEUED_FOR_GATE candidates"
SYNC_ADV=$(node "$CTL" sync-incumbent --state "$STATE_SYNC" --incumbent-sha sha1_amend --incumbent-metric 0.58 --reason "tracked amend")
assert_js "$SYNC_ADV" 'data.ok === true && data.incumbent_sha === "sha1_amend" && data.incumbent_metric === 0.58 && data.stale_candidates[0] === "C-001"' "sync-incumbent with new SHA sweeps QUEUED_FOR_GATE to STALE_BASE"

# ============================================================================
# Batch 2: REPAIR_REQUESTED state machine, --repair-of supersession, cleanup
# ============================================================================
RUN_REP="$TMP_ROOT/run_repair_sm"
mkdir -p "$RUN_REP/repairs"
node "$CTL" init --run-dir "$RUN_REP" --mode experiment --incumbent-sha rbase0 --incumbent-metric 0.50 --budget 3 --critique-cap 1 >/dev/null
STATE_REP="$RUN_REP/swarm-state.json"
FUTURE_ISO=$(node -e 'console.log(new Date(Date.now() + 600000).toISOString())')
PAST_ISO=$(node -e 'console.log(new Date(Date.now() - 60000).toISOString())')

# Helper to seed a repair token JSON file for post-lock cleanup verification
seed_repair_tok() {
  local tok="$1" status="$2" exp="$3"
  node -e '
    const fs = require("fs");
    const [p, tok, status, exp] = process.argv.slice(1);
    fs.writeFileSync(p, JSON.stringify({
      token: tok, base_sha: "rbase0", candidate_sha: "rcand1",
      status, attempts_left: 1, expires_at: exp, rubric_epoch: 1
    }, null, 2) + "\n");
  ' "$RUN_REP/repairs/${tok}.json" "$tok" "$status" "$exp"
}

node "$CTL" propose --state "$STATE_REP" --worker w1 --channel wildcard --problem-id P-R1 --hypothesis "h1" --write-scopes "src/r1.py" --base-sha rbase0 >/dev/null
node "$CTL" submit --state "$STATE_REP" --proposal P-001 --worker w1 --sha rcand1 --base-sha rbase0 --fast-metric 0.60 --description "cand1" >/dev/null
node "$CTL" next-eval --state "$STATE_REP" --slim >/dev/null

# resolve --outcome repair_requested requires --repair-token and valid ISO --repair-expires-at
RES_MISS_CODE=0
node "$CTL" resolve --state "$STATE_REP" --candidate C-001 --outcome repair_requested >/dev/null 2>&1 || RES_MISS_CODE=$?
[[ "$RES_MISS_CODE" -ne 0 ]] && pass "resolve repair_requested rejects missing --repair-token/--repair-expires-at" || fail "resolve repair_requested should fail without token/expiry"

RES_BADISO_CODE=0
node "$CTL" resolve --state "$STATE_REP" --candidate C-001 --outcome repair_requested --repair-token R-1-aaaa1111 --repair-expires-at not-a-date >/dev/null 2>&1 || RES_BADISO_CODE=$?
[[ "$RES_BADISO_CODE" -ne 0 ]] && pass "resolve repair_requested rejects invalid ISO --repair-expires-at" || fail "resolve repair_requested should fail on invalid ISO"

seed_repair_tok "R-1-aaaa1111" "pending" "$FUTURE_ISO"
RES_REP=$(node "$CTL" resolve --state "$STATE_REP" --candidate C-001 --outcome repair_requested --repair-token R-1-aaaa1111 --repair-expires-at "$FUTURE_ISO" --notes "hurt c2")
assert_js "$RES_REP" 'data.ok === true && data.candidate.state === "REPAIR_REQUESTED" && data.candidate.repair_token === "R-1-aaaa1111"' "resolve sets REPAIR_REQUESTED with token and expiry"

# While REPAIR_REQUESTED: propose, critique, and non-repair submit are locked; status reports repair_candidates & active_proposals
REP_ST=$(node "$CTL" status --state "$STATE_REP")
assert_js "$REP_ST" 'Array.isArray(data.active_proposals) && data.active_proposals.length >= 1 && data.active_proposals[0].state === "REPAIR_REQUESTED" && Array.isArray(data.repair_candidates) && data.repair_candidates.length === 1 && data.repair_candidates[0].id === "C-001"' "status reports repair_candidates and counts proposal in active_proposals"
node -e '
  const fs = require("fs");
  const st = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const c1 = st.candidates.find(x => x.id === "C-001");
  if (c1.outcome !== "repair_requested") process.exit(1);
' "$STATE_REP" && grep -q "'repair_requested'" "$CTL" && pass "DEDUP_OUTCOMES includes repair_requested and resolve records outcome" || fail "DEDUP_OUTCOMES missing repair_requested"

LOCK_PROP_CODE=0
LOCK_PROP=$(node "$CTL" propose --state "$STATE_REP" --worker w2 --channel debate --problem-id P-R2 --hypothesis "overlap" --write-scopes "src/r1.py" --base-sha rbase0 2>/dev/null) || LOCK_PROP_CODE=$?
[[ "$LOCK_PROP_CODE" -eq 3 ]] && assert_js "$LOCK_PROP" 'data.reason === "scope_conflict"' "propose blocked with scope_conflict while REPAIR_REQUESTED" || fail "propose should exit 3 while REPAIR_REQUESTED ($LOCK_PROP_CODE $LOCK_PROP)"

LOCK_CRIT_CODE=0
node "$CTL" critique --state "$STATE_REP" --proposal P-001 --critic live-critic --verdict challenge --notes "late" >/dev/null 2>&1 || LOCK_CRIT_CODE=$?
[[ "$LOCK_CRIT_CODE" -ne 0 ]] && pass "critique rejected while proposal is in REPAIR_REQUESTED" || fail "critique should fail during REPAIR_REQUESTED"

LOCK_SUB_CODE=0
node "$CTL" submit --state "$STATE_REP" --proposal P-001 --worker w1 --sha rcand_nonrep --base-sha rbase0 --fast-metric 0.65 >/dev/null 2>&1 || LOCK_SUB_CODE=$?
[[ "$LOCK_SUB_CODE" -eq 3 ]] && pass "non-repair submit rejected (exit 3) while REPAIR_REQUESTED" || fail "non-repair submit should exit 3 during REPAIR_REQUESTED ($LOCK_SUB_CODE)"

# submit --repair-of supersedes parent and queues repair child
REP_SUB=$(node "$CTL" submit --state "$STATE_REP" --proposal P-001 --worker w1 --sha rcand1_fix --base-sha rbase0 --fast-metric 0.62 --repair-of R-1-aaaa1111 --description "fix c2")
assert_js "$REP_SUB" 'data.ok === true && data.candidate.id === "C-002" && data.candidate.repair_of_token === "R-1-aaaa1111" && data.candidate.repair_parent_id === "C-001"' "submit --repair-of queues repair child linked to parent and token"
node -e '
  const fs = require("fs");
  const st = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const p = st.proposals.find(x => x.id === "P-001");
  const c1 = st.candidates.find(x => x.id === "C-001");
  if (p.state !== "IMPLEMENTING") process.exit(1);
  if (c1.state !== "DISCARDED" || c1.superseded_by !== "C-002" || c1.repair_candidate_id !== "C-002") process.exit(2);
' "$STATE_REP" && pass "submit --repair-of marks parent DISCARDED with superseded_by and restores proposal to IMPLEMENTING" || fail "submit --repair-of state mutation mismatch"

# Resolve repair child promoted -> verify DEDUP_OUTCOMES includes repair_requested (we check via status/outcomes or next repair flow)
node "$CTL" next-eval --state "$STATE_REP" --slim >/dev/null
node "$CTL" resolve --state "$STATE_REP" --candidate C-002 --outcome promoted --new-incumbent-sha rbase1 --new-metric 0.62 --slim >/dev/null

# Budget exhaustion downgrades resolve --outcome repair_requested
RUN_RBDG="$TMP_ROOT/run_repair_budget"
mkdir -p "$RUN_RBDG/repairs"
node "$CTL" init --run-dir "$RUN_RBDG" --mode experiment --incumbent-sha bsha0 --incumbent-metric 0.50 --budget 1 >/dev/null
STATE_RBDG="$RUN_RBDG/swarm-state.json"
node "$CTL" propose --state "$STATE_RBDG" --worker w1 --channel wildcard --problem-id P-B1 --hypothesis "h" --write-scopes "src/b.py" --base-sha bsha0 >/dev/null
node "$CTL" submit --state "$STATE_RBDG" --proposal P-001 --worker w1 --sha bcand1 --base-sha bsha0 --fast-metric 0.55 >/dev/null
node "$CTL" next-eval --state "$STATE_RBDG" --slim >/dev/null
RBDG_RES=$(node "$CTL" resolve --state "$STATE_RBDG" --candidate C-001 --outcome repair_requested --repair-token R-1-bbbb2222 --repair-expires-at "$FUTURE_ISO")
assert_js "$RBDG_RES" 'data.ok === true && data.candidate.state === "DISCARDED"' "resolve repair_requested downgrades to DISCARDED when budget is exhausted"

# Expired submit --repair-of persists mutated state AND runs post-lock token cleanup before exit 3
RUN_REXP="$TMP_ROOT/run_repair_exp"
mkdir -p "$RUN_REXP/repairs"
node "$CTL" init --run-dir "$RUN_REXP" --mode experiment --incumbent-sha rbase0 --incumbent-metric 0.50 --budget 5 >/dev/null
STATE_REXP="$RUN_REXP/swarm-state.json"
node "$CTL" propose --state "$STATE_REXP" --worker w1 --channel wildcard --problem-id P-E1 --hypothesis "h" --write-scopes "src/e.py" --base-sha rbase0 >/dev/null
node "$CTL" submit --state "$STATE_REXP" --proposal P-001 --worker w1 --sha ecand1 --base-sha rbase0 --fast-metric 0.55 >/dev/null
node "$CTL" next-eval --state "$STATE_REXP" --slim >/dev/null
seed_repair_tok_in() {
  local dir="$1" tok="$2" exp="$3"
  node -e '
    const fs = require("fs");
    fs.writeFileSync(process.argv[1], JSON.stringify({
      token: process.argv[2], base_sha: "rbase0", candidate_sha: "ecand1",
      status: "pending", attempts_left: 1, expires_at: process.argv[3], rubric_epoch: 1
    }, null, 2) + "\n");
  ' "$dir/repairs/${tok}.json" "$tok" "$exp"
}
seed_repair_tok_in "$RUN_REXP" "R-1-eeee1111" "$PAST_ISO"
node "$CTL" resolve --state "$STATE_REXP" --candidate C-001 --outcome repair_requested --repair-token R-1-eeee1111 --repair-expires-at "$PAST_ISO" >/dev/null
EXP_SUB_CODE=0
node "$CTL" submit --state "$STATE_REXP" --proposal P-001 --worker w1 --sha ecand1_fix --base-sha rbase0 --fast-metric 0.58 --repair-of R-1-eeee1111 >/dev/null 2>&1 || EXP_SUB_CODE=$?
[[ "$EXP_SUB_CODE" -eq 3 ]] && pass "expired submit --repair-of exits 3" || fail "expired submit --repair-of should exit 3 (got $EXP_SUB_CODE)"
node -e '
  const fs = require("fs");
  const st = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const c1 = st.candidates.find(x => x.id === "C-001");
  const tok = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  if (c1.state !== "DISCARDED") process.exit(1);
  if (tok.status === "pending") process.exit(2);
' "$STATE_REXP" "$RUN_REXP/repairs/R-1-eeee1111.json" && pass "expired submit --repair-of persists DISCARDED and cleans up token post-lock" || fail "expired submit --repair-of did not persist state or clean token"

# next-eval expires REPAIR_REQUESTED via null-safe isIsoExpired and cleans token post-lock
node "$CTL" propose --state "$STATE_REXP" --worker w2 --channel wildcard --problem-id P-E2 --hypothesis "h2" --write-scopes "src/e2.py" --base-sha rbase0 >/dev/null
node "$CTL" submit --state "$STATE_REXP" --proposal P-002 --worker w2 --sha ecand2 --base-sha rbase0 --fast-metric 0.56 >/dev/null
node "$CTL" next-eval --state "$STATE_REXP" --slim >/dev/null
seed_repair_tok_in "$RUN_REXP" "R-2-eeee2222" "$PAST_ISO"
node "$CTL" resolve --state "$STATE_REXP" --candidate C-002 --outcome repair_requested --repair-token R-2-eeee2222 --repair-expires-at "$PAST_ISO" >/dev/null
node "$CTL" next-eval --state "$STATE_REXP" --slim >/dev/null
node -e '
  const fs = require("fs");
  const st = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const c2 = st.candidates.find(x => x.id === "C-002");
  const tok = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  if (c2.state !== "DISCARDED") process.exit(1);
  if (tok.status === "pending") process.exit(2);
' "$STATE_REXP" "$RUN_REXP/repairs/R-2-eeee2222.json" && pass "next-eval expires REPAIR_REQUESTED and cleans token post-lock" || fail "next-eval did not expire REPAIR_REQUESTED cleanly"

# sync-incumbent --invalidate-repairs sweeps REPAIR_REQUESTED even when incumbent_sha is unchanged
node "$CTL" propose --state "$STATE_REXP" --worker w3 --channel wildcard --problem-id P-E3 --hypothesis "h3" --write-scopes "src/e3.py" --base-sha rbase0 >/dev/null
node "$CTL" submit --state "$STATE_REXP" --proposal P-003 --worker w3 --sha ecand3 --base-sha rbase0 --fast-metric 0.57 >/dev/null
node "$CTL" next-eval --state "$STATE_REXP" --slim >/dev/null
seed_repair_tok_in "$RUN_REXP" "R-3-eeee3333" "$FUTURE_ISO"
node "$CTL" resolve --state "$STATE_REXP" --candidate C-003 --outcome repair_requested --repair-token R-3-eeee3333 --repair-expires-at "$FUTURE_ISO" >/dev/null
SYNC_INV=$(node "$CTL" sync-incumbent --state "$STATE_REXP" --incumbent-sha rbase0 --incumbent-metric 0.50 --invalidate-repairs --reason "amend same sha")
assert_js "$SYNC_INV" 'data.ok === true && data.stale_candidates.includes("C-003")' "sync-incumbent --invalidate-repairs sweeps REPAIR_REQUESTED even with unchanged SHA"

# repair-abandon works and close sweeps open REPAIR_REQUESTED
node "$CTL" propose --state "$STATE_REXP" --worker w4 --channel wildcard --problem-id P-E4 --hypothesis "h4" --write-scopes "src/e4.py" --base-sha rbase0 >/dev/null
node "$CTL" submit --state "$STATE_REXP" --proposal P-004 --worker w4 --sha ecand4 --base-sha rbase0 --fast-metric 0.57 >/dev/null
node "$CTL" next-eval --state "$STATE_REXP" --slim >/dev/null
seed_repair_tok_in "$RUN_REXP" "R-4-eeee4444" "$FUTURE_ISO"
node "$CTL" resolve --state "$STATE_REXP" --candidate C-004 --outcome repair_requested --repair-token R-4-eeee4444 --repair-expires-at "$FUTURE_ISO" >/dev/null
RAB=$(node "$CTL" repair-abandon --state "$STATE_REXP" --candidate C-004 --worker w4 --reason "skip")
assert_js "$RAB" 'data.ok === true && data.id === "C-004"' "swarm-ctl repair-abandon settles REPAIR_REQUESTED candidate"

node "$CTL" propose --state "$STATE_REXP" --worker w5 --channel wildcard --problem-id P-E5 --hypothesis "h5" --write-scopes "src/e5.py" --base-sha rbase0 >/dev/null
node "$CTL" submit --state "$STATE_REXP" --proposal P-005 --worker w5 --sha ecand5 --base-sha rbase0 --fast-metric 0.58 >/dev/null
node "$CTL" next-eval --state "$STATE_REXP" --slim >/dev/null
seed_repair_tok_in "$RUN_REXP" "R-5-eeee5555" "$FUTURE_ISO"
node "$CTL" resolve --state "$STATE_REXP" --candidate C-005 --outcome repair_requested --repair-token R-5-eeee5555 --repair-expires-at "$FUTURE_ISO" >/dev/null
node "$CTL" close --state "$STATE_REXP" --reason user_stop >/dev/null
node -e '
  const fs = require("fs");
  const st = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const c5 = st.candidates.find(x => x.id === "C-005");
  if (!["DISCARDED", "STALE_BASE"].includes(c5.state)) process.exit(1);
' "$STATE_REXP" && pass "close sweeps open REPAIR_REQUESTED candidate" || fail "close did not sweep open REPAIR_REQUESTED"

printf '\n=== Summary: %d/%d passed ===\n' "$PASS" "$TOTAL"
[[ "$FAIL" -eq 0 ]]
