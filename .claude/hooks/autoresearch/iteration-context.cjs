'use strict';

const fs = require('fs');
const path = require('path');

const {
  isEnabled, safeParseStdin, loadSessionState, saveSessionState,
  incrementCounter, markRunActiveFromPrompt, log, readTsvTail, findRecentTsv, inject, failOpen
} = require('./lib/ar-hook-utils.cjs');

const HOOK_NAME = 'iteration-context';

const AR_COMMANDS = [
  'autoresearch', '/autoresearch:', 'loop', 'debug', 'fix', 'scenario',
  'predict', 'learn', 'reason', 'probe', 'security', 'ship'
];

function hasArCommand(prompt) {
  if (!prompt || typeof prompt !== 'string') return false;
  const lower = prompt.toLowerCase();
  return AR_COMMANDS.some(cmd => lower.includes(cmd));
}

function formatRows(header, rows) {
  const lines = [];
  if (header) lines.push(header);
  rows.forEach(r => lines.push(r));
  return lines.join('\n');
}

function relativePath(cwd, absPath) {
  try {
    return path.relative(cwd, absPath);
  } catch {
    return absPath;
  }
}

function readRegretInfo(runDir) {
  try {
    const dp = path.join(runDir, 'regret-digest.json');
    if (!fs.existsSync(dp)) return null;
    const d = JSON.parse(fs.readFileSync(dp, 'utf8'));
    const c = d && typeof d.counts === 'object' ? d.counts : null;
    if (!c) return null;
    const r = Number(c.regressed) || 0;
    const g = (Number(c.bounded_count) > 0 || Number(c.unsolved_gap) > 0 || Number(c.mastered) > 0)
      ? String(Number(c.unsolved_gap) || 0)
      : 'na';
    const m = Number(c.mastered) || 0;
    const pin = Number(c.pinned) || 0;
    const src = String(d.source || 'none');
    return { r, tag: `regret=R:${r}(${src})/G:${g}/M:${m}(pin:${pin})` };
  } catch {
    return null;
  }
}

function isRunActiveForAlert(runDir) {
  try {
    const mp = path.join(runDir, 'rsi-manifest.json');
    if (!fs.existsSync(mp)) return false;
    const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
    return m?.status !== 'closed' && !m?.closed_at;
  } catch {
    return false;
  }
}

try {
  if (!isEnabled(HOOK_NAME)) process.exit(0);

  const stdin = safeParseStdin(HOOK_NAME);
  if (!stdin) process.exit(0);

  markRunActiveFromPrompt(stdin);

  const state = loadSessionState(stdin);
  const iterationCount = incrementCounter(stdin, 'iterationCount');

  const cwd = process.cwd();
  const earlyTsvPath = findRecentTsv(cwd, 30);
  const earlyRegret = earlyTsvPath ? readRegretInfo(path.dirname(earlyTsvPath)) : null;
  const bypassThrottle = Boolean(
    earlyTsvPath &&
    earlyRegret &&
    earlyRegret.r > 0 &&
    isRunActiveForAlert(path.dirname(earlyTsvPath))
  );

  // Throttle: only inject every 5th prompt (unless active run has R > 0 regressions)
  if (!bypassThrottle && iterationCount % 5 !== 0) {
    log('iteration-context', { action: 'skip', iterationCount });
    process.exit(0);
  }

  // Mark injection time so dev-rules-reminder can skip this turn
  const freshState = loadSessionState(stdin);
  freshState.lastContextInjection = Date.now();
  saveSessionState(stdin, freshState);

  const tsvPath = earlyTsvPath;

  if (!tsvPath) {
    log('iteration-context', { action: 'skip', iterationCount, reason: 'no-tsv' });
    process.exit(0);
  }

  const tsv = readTsvTail(tsvPath, 1);
  if (!tsv) {
    log('iteration-context', { action: 'skip', iterationCount, reason: 'tsv-unreadable' });
    process.exit(0);
  }

  const relTsv = relativePath(cwd, tsvPath);
  const rowBlock = formatRows(tsv.header, tsv.rows);

  let text = `## Active iteration state\n**TSV:** ${relTsv}\n**Iteration:** ${iterationCount} | **Rows:** ${tsv.total}\n\n${rowBlock}`;

  // Append loop state info when prompt contains autoresearch command content
  if (hasArCommand(stdin.prompt || '')) {
    text += `\n\n**Loop state:** active — ${tsv.total} iterations recorded, latest row above`;
  }

  const runDir = path.dirname(tsvPath);
  const swarmStatePath = path.join(runDir, 'swarm-state.json');
  if (fs.existsSync(swarmStatePath)) {
    try {
      const ss = JSON.parse(fs.readFileSync(swarmStatePath, 'utf8'));
      const probesUsed = Number(ss?.probes_used) || 0;
      const probeBudget = Number(ss?.probe_budget) || 0;
      const localStreak = Number(ss?.local_discard_streak) || 0;
      const pivotAfter = Number(ss?.pivot_after) || 5;
      const extras = [];
      if (probesUsed > 0) extras.push(probeBudget > 0 ? `probes=${probesUsed}/${probeBudget}` : `probes=${probesUsed}`);
      if (localStreak > 0) extras.push(`local_discard_streak=${localStreak}`);
      if (ss?.status === 'active' && (localStreak >= pivotAfter || (probeBudget > 0 && probesUsed >= probeBudget))) {
        extras.push('ACTION=PIVOT_RECOMMENDED (local exploration stalled; summarize failure mechanism and pivot scope/axis via discover)');
      }
      if (extras.length > 0) text += `\n${extras.join(' | ')}`;
    } catch { /* ignore */ }
  }
  const stonesPath = path.join(runDir, 'stepping-stones.json');
  if (fs.existsSync(stonesPath)) {
    try {
      const st = JSON.parse(fs.readFileSync(stonesPath, 'utf8'));
      const stones = Array.isArray(st?.stones) ? st.stones : [];
      if (stones.length > 0) text += `\nstepping_stones=${stones.length}`;
    } catch { /* ignore */ }
  }
  if (earlyRegret) {
    text += `\n${earlyRegret.tag}`;
    if (earlyRegret.r > 0) text += ' | ACTION=FIX_REGRESSIONS';
  }

  log('iteration-context', { action: 'inject', iterationCount, tsvRows: tsv.total });
  inject(text);
} catch {
  failOpen(HOOK_NAME, 'internal-error');
}
