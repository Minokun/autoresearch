'use strict';

// Antigravity PreInvocation hook: injects concise active-run context (latest
// iteration/metric and safety invariants) only when an autoresearch run is active.
// Always fails open on unexpected errors.

const fs = require('fs');
const path = require('path');
const {
  isEnabled,
  readStdinJson,
  getAgentCwd,
  findActiveRun,
  readTsvTail,
  emitInvocationNoop,
  emitInjectSystemMessage
} = require('./lib/agy-hook-utils.cjs');

const HOOK_NAME = 'iteration-context';

try {
  if (!isEnabled(HOOK_NAME)) emitInvocationNoop();

  const stdin = readStdinJson();
  if (!stdin) emitInvocationNoop();

  const cwd = getAgentCwd(stdin);
  const active = findActiveRun(cwd);
  if (!active) emitInvocationNoop();

  const relDir = path.relative(cwd, active.dir) || 'autoresearch';
  const parts = [`[autoresearch active: ${relDir}]`];

  if (active.stateFile) {
    try {
      const state = JSON.parse(fs.readFileSync(active.stateFile, 'utf8'));
      const cycle = Number.isInteger(state.cycle) ? state.cycle : '?';
      const unitsArr = Array.isArray(state.units_remaining) ? state.units_remaining : [];
      const latestUnits = unitsArr.length ? unitsArr[unitsArr.length - 1] : '?';
      parts.push(`cycle=${cycle}, units=${latestUnits}, pending_verify=${Boolean(state.pending_verify)}`);
    } catch { /* ignore unreadable state */ }
  }

  if (active.tsvFile) {
    const tail = readTsvTail(active.tsvFile, 1);
    if (tail && tail.rows.length > 0) {
      const cols = tail.rows[tail.rows.length - 1].split('\t');
      const iter = cols[0] || '?';
      const metric = cols[3] || '';
      const status = cols[7] || cols[4] || '';
      const summary = metric ? `last_iter=${iter} metric=${metric} status=${status}` : `last_iter=${iter} status=${status}`;
      parts.push(summary.trim());
    }
  }

  parts.push('Invariants: keep holdout sets untouched; never push/deploy without explicit approval.');
  emitInjectSystemMessage(parts.join(' | '));
} catch {
  emitInvocationNoop();
}
