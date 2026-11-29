#!/usr/bin/env bash
# Verification suite for antigravity-plugin/ (manifest, skills, hooks.json, and hook runtime).
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PLUGIN_DIR="$REPO_ROOT/antigravity-plugin"
SKILL_DIR="$PLUGIN_DIR/skills/autoresearch"
HOOKS_DIR="$PLUGIN_DIR/hooks"

PASS=0; FAIL=0; TOTAL=0
pass() { printf '  PASS: %s\n' "$1"; PASS=$((PASS + 1)); TOTAL=$((TOTAL + 1)); }
fail() { printf '  FAIL: %s\n' "$1"; FAIL=$((FAIL + 1)); TOTAL=$((TOTAL + 1)); }
assert_eq() { [[ "$1" == "$2" ]] && pass "$3" || fail "$3 (expected '$1', got '$2')"; }
assert_contains() { printf '%s' "$2" | grep -qE "$1" && pass "$3" || fail "$3 (missing '$1')"; }

printf '\n--- antigravity-plugin: manifest & skill structure ---\n'

node -e '
const fs = require("fs");
const p = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (!p.name || !p.version) process.exit(1);
const h = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const g = h["autoresearch-guardrails"];
if (!g || !Array.isArray(g.PreToolUse) || !Array.isArray(g.PreInvocation)) process.exit(1);
' "$PLUGIN_DIR/plugin.json" "$PLUGIN_DIR/hooks.json" \
  && pass "plugin.json and hooks.json are valid JSON with expected structure" \
  || fail "plugin.json or hooks.json invalid"

for f in SKILL.md autoresearch.md plan.md debug.md fix.md security.md ship.md \
  scenario.md predict.md learn.md reason.md probe.md improve.md evals.md regression.md \
  references/algorithm-experiment-protocol.md references/product-optimization-zh.md \
  scripts/orchestrate.sh scripts/score-regression.sh; do
  [[ -f "$SKILL_DIR/$f" ]] && pass "skill file exists: $f" || fail "missing skill file: $f"
done

! grep -q "AskUserQuestion" "$SKILL_DIR/SKILL.md" "$SKILL_DIR"/*.md \
  && pass "AskUserQuestion fully adapted to ask_question" \
  || fail "AskUserQuestion leftover found in antigravity skill"

grep -q "ask_question" "$SKILL_DIR/SKILL.md" \
  && pass "SKILL.md references ask_question" \
  || fail "SKILL.md missing ask_question"

ORCH_OUT=$(bash "$SKILL_DIR/scripts/orchestrate.sh" classify "优化模型准确率")
assert_eq "optimize-metric" "$ORCH_OUT" "bundled orchestrate.sh classifies Chinese algorithm goal"

printf '\n--- antigravity-plugin: hook runtime contracts ---\n'

TMP_WS=$(mktemp -d /tmp/agy-hook-ws-XXXXXX)
mkdir -p "$TMP_WS/autoresearch/loop-261130-0001"
printf '# metric_direction: higher_is_better\niteration\ttimestamp\tcommit\tmetric\tdelta\tguard\tguard-metric\tstatus\tdescription\n0\t2026-11-30T00:00:00Z\tabc1234\t0.81\t0.0\tpass\t-\tbaseline\tinitial\n' \
  > "$TMP_WS/autoresearch/loop-261130-0001/loop-results.tsv"

TMP_INACTIVE=$(mktemp -d /tmp/agy-hook-idle-XXXXXX)

run_hook() {
  local hook="$1"
  local json="$2"
  (cd "$PLUGIN_DIR" && printf '%s' "$json" | node "./hooks/$hook")
}

# 1. dangerous-cmd-block: blocks rm -rf during active run, allows force-with-lease, allows when idle
OUT=$(run_hook "dangerous-cmd-block.cjs" "{\"cwd\":\"$TMP_WS\",\"toolCall\":{\"name\":\"run_command\",\"args\":{\"CommandLine\":\"rm -rf ./tmp\"}}}")
assert_contains '"decision":"deny"' "$OUT" "dangerous-cmd-block: denies rm -rf in active run"

OUT=$(run_hook "dangerous-cmd-block.cjs" "{\"cwd\":\"$TMP_WS\",\"toolCall\":{\"name\":\"run_command\",\"args\":{\"CommandLine\":\"git push --force-with-lease\"}}}")
assert_eq '{"decision":"allow"}' "$OUT" "dangerous-cmd-block: allows --force-with-lease"

OUT=$(run_hook "dangerous-cmd-block.cjs" "{\"cwd\":\"$TMP_INACTIVE\",\"toolCall\":{\"name\":\"run_command\",\"args\":{\"CommandLine\":\"rm -rf ./tmp\"}}}")
assert_eq '{"decision":"allow"}' "$OUT" "dangerous-cmd-block: allows when no active run"

# 2. privacy-block: asks on .env, allows .env.example, asks on cat .env
OUT=$(run_hook "privacy-block.cjs" "{\"cwd\":\"$TMP_WS\",\"toolCall\":{\"name\":\"read_file\",\"args\":{\"Path\":\"$TMP_WS/.env\"}}}")
assert_contains '"decision":"ask"' "$OUT" "privacy-block: asks on .env read"

OUT=$(run_hook "privacy-block.cjs" "{\"cwd\":\"$TMP_WS\",\"toolCall\":{\"name\":\"read_file\",\"args\":{\"Path\":\"$TMP_WS/.env.example\"}}}")
assert_eq '{"decision":"allow"}' "$OUT" "privacy-block: allows .env.example"

OUT=$(run_hook "privacy-block.cjs" "{\"cwd\":\"$TMP_WS\",\"toolCall\":{\"name\":\"run_command\",\"args\":{\"CommandLine\":\"cat .env.production\"}}}")
assert_contains '"decision":"ask"' "$OUT" "privacy-block: asks on cat .env.production"

# 3. eval-guard: asks on holdout edits during active run, allows regular source edit, allows when idle
OUT=$(run_hook "eval-guard.cjs" "{\"cwd\":\"$TMP_WS\",\"toolCall\":{\"name\":\"edit_file\",\"args\":{\"Path\":\"$TMP_WS/data/holdout_eval.jsonl\"}}}")
assert_contains '"decision":"ask"' "$OUT" "eval-guard: asks on holdout file edit in active run"

OUT=$(run_hook "eval-guard.cjs" "{\"cwd\":\"$TMP_WS\",\"toolCall\":{\"name\":\"edit_file\",\"args\":{\"Path\":\"$TMP_WS/src/ranker.py\"}}}")
assert_eq '{"decision":"allow"}' "$OUT" "eval-guard: allows non-holdout file edit"

OUT=$(run_hook "eval-guard.cjs" "{\"cwd\":\"$TMP_INACTIVE\",\"toolCall\":{\"name\":\"edit_file\",\"args\":{\"Path\":\"$TMP_INACTIVE/data/holdout_eval.jsonl\"}}}")
assert_eq '{"decision":"allow"}' "$OUT" "eval-guard: allows when no active run"

# 4. iteration-context: injects systemMessage when active, noop when idle, fail-open on bad JSON
OUT=$(run_hook "iteration-context.cjs" "{\"cwd\":\"$TMP_WS\",\"invocationNum\":2}")
assert_contains 'injectSteps.*autoresearch active.*last_iter=0 metric=0.81' "$OUT" "iteration-context: injects active run context"

OUT=$(run_hook "iteration-context.cjs" "{\"cwd\":\"$TMP_INACTIVE\",\"invocationNum\":2}")
assert_eq "{}" "$OUT" "iteration-context: noop when no active run"

OUT=$(run_hook "dangerous-cmd-block.cjs" "not-json")
assert_eq '{"decision":"allow"}' "$OUT" "PreToolUse hooks fail-open with decision=allow on malformed stdin"

OUT=$(run_hook "iteration-context.cjs" "not-json")
assert_eq "{}" "$OUT" "PreInvocation hooks fail-open with {} on malformed stdin"

rm -rf "$TMP_WS" "$TMP_INACTIVE"

printf '\n=== Results: %d/%d passed ===' "$PASS" "$TOTAL"
if [[ "$FAIL" -gt 0 ]]; then printf ' (%d FAILED)\n' "$FAIL"; exit 1; else printf ' (all passed)\n'; exit 0; fi
