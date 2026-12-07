'use strict';

const fs = require('fs');
const path = require('path');

const {
  isEnabled, safeParseStdin, loadSessionState,
  log, readTsvTail, findRecentTsv, findActiveRun, inject, failOpen
} = require('./lib/ar-hook-utils.cjs');

const HOOK_NAME = 'subagent-context';

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function relativePath(cwd, absPath) {
  try {
    return path.relative(cwd, absPath);
  } catch {
    return absPath;
  }
}

function summarizeLastRow(header, row) {
  if (!row) return 'none';
  // Try to extract status + first numeric metric from the row
  const headerCols = header ? header.split(/\t|\|/) : [];
  const rowCols = row.split(/\t|\|/);
  const parts = [];
  rowCols.forEach((val, i) => {
    const col = (headerCols[i] || '').toLowerCase();
    if (col.includes('status') || col.includes('result') || col.includes('pass') || col.includes('fail')) {
      parts.push(val.trim());
    } else if (/^-?\d+(\.\d+)?$/.test(val.trim()) && parts.length < 3) {
      const label = headerCols[i] ? headerCols[i].trim() + '=' : '';
      parts.push(label + val.trim());
    }
  });
  return parts.length > 0 ? parts.join(', ') : rowCols.slice(0, 3).join(', ');
}

try {
  if (!isEnabled(HOOK_NAME)) process.exit(0);

  const stdin = safeParseStdin(HOOK_NAME);
  if (!stdin) process.exit(0);

  const state = loadSessionState(stdin);
  const cwd = stdin.cwd || process.cwd();
  const recentTsvPath = findRecentTsv(cwd, 30);
  const active = findActiveRun(cwd);
  const tsvPath = recentTsvPath || (active && active.tsvFile) || null;

  const manifestPath = active && active.dir ? path.join(active.dir, 'rsi-manifest.json') : null;
  const rawManifest = manifestPath ? readJsonSafe(manifestPath) : null;
  const openManifest =
    rawManifest && rawManifest.status !== 'closed' && !rawManifest.closed_at ? rawManifest : null;

  const swarmStatePath = active && active.dir ? path.join(active.dir, 'swarm-state.json') : null;
  const rawSwarm = swarmStatePath ? readJsonSafe(swarmStatePath) : null;
  const activeSwarm = rawSwarm && rawSwarm.status === 'active' ? rawSwarm : null;

  if (!tsvPath && !openManifest && !activeSwarm) {
    log('subagent-context', { action: 'skip', reason: 'no-active-tsv' });
    process.exit(0);
  }

  const tsv = tsvPath ? readTsvTail(tsvPath, 1) : null;
  const relTsv = tsvPath ? relativePath(cwd, tsvPath) : 'none';
  const latestSummary = tsv ? summarizeLastRow(tsv.header, tsv.rows[0]) : 'none';

  const lines = [
    '## Autoresearch context (for subagent)',
    `- Project: ${stdin.cwd ? cwd : (state.projectRoot || cwd)}`,
    `- Branch: ${state.gitBranch || (openManifest && openManifest.branch) || 'unknown'}`,
    `- Plans: ${state.plansPath || path.join(cwd, 'plans')}`,
    `- Reports: ${state.reportsPath || path.join(cwd, 'plans', 'reports')}`,
    `- Active TSV: ${relTsv}`,
    `- Iteration: ${state.iterationCount || 0}`,
    `- Latest: ${latestSummary}`
  ];

  if (openManifest) {
    const incumbentSha =
      (activeSwarm && activeSwarm.incumbent_sha) ||
      (openManifest.incumbent && openManifest.incumbent.sha) ||
      openManifest.baseline_sha ||
      'unknown';
    const scopeText =
      Array.isArray(openManifest.scope) && openManifest.scope.length > 0
        ? openManifest.scope.join(', ')
        : 'unrestricted';
    lines.push(`- RSI Manifest: ${relativePath(cwd, manifestPath)}`);
    lines.push(`- Incumbent SHA: ${incumbentSha}`);
    lines.push(`- Allowed Scope: ${scopeText}`);
  }

  if (activeSwarm) {
    const used = typeof activeSwarm.evaluations_used === 'number' ? activeSwarm.evaluations_used : 0;
    const budget = typeof activeSwarm.budget === 'number' ? activeSwarm.budget : '?';
    const cap = typeof activeSwarm.critique_cap === 'number' ? activeSwarm.critique_cap : 1;
    lines.push(`- Swarm State: ${relativePath(cwd, swarmStatePath)}`);
    lines.push(`- Mode: ${activeSwarm.mode || 'unknown'}`);
    lines.push(`- Evaluations: ${used}/${budget}`);
    lines.push(`- Critique Cap: ${cap}`);
    lines.push(
      '- Swarm Rules: Wildcard workers must not read #debate (use --exclude-channel debate); only Coordinator runs rsi-gate.mjs evaluate.'
    );
  }

  const text = lines.join('\n');

  log('subagent-context', { action: 'inject', subagentType: stdin.subagent_type || 'unknown' });
  inject(text);
} catch {
  failOpen(HOOK_NAME, 'internal-error');
}
