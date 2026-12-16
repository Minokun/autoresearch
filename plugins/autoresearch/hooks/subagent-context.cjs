'use strict';

// Codex SubagentStart hook: resolves linked git worktrees and injects active
// RSI manifest, incumbent SHA, allowed scope, and Swarm coordination rules.
// Always fails open on unexpected errors.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const {
  isEnabled,
  readStdinJson,
  getProjectDir,
  findActiveRun,
  readTsvTail,
  emitPass,
  emitAdditionalContext
} = require('./lib/codex-hook-utils.cjs');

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

function currentBranch(cwd) {
  try {
    return execFileSync('git', ['branch', '--show-current'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
  } catch {
    return '';
  }
}

function summarizeLastRow(header, row) {
  if (!row) return 'none';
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
  if (!isEnabled(HOOK_NAME)) emitPass();

  const stdin = readStdinJson();
  if (!stdin) emitPass();

  const cwd = getProjectDir(stdin);
  const active = findActiveRun(cwd);
  if (!active) emitPass();

  const tsvPath = active.tsvFile || null;
  const manifestPath = active.dir ? path.join(active.dir, 'rsi-manifest.json') : null;
  const rawManifest = manifestPath ? readJsonSafe(manifestPath) : null;
  const openManifest =
    rawManifest && rawManifest.status !== 'closed' && !rawManifest.closed_at ? rawManifest : null;

  const swarmStatePath = active.dir ? path.join(active.dir, 'swarm-state.json') : null;
  const rawSwarm = swarmStatePath ? readJsonSafe(swarmStatePath) : null;
  const activeSwarm = rawSwarm && rawSwarm.status === 'active' ? rawSwarm : null;

  if (!tsvPath && !openManifest && !activeSwarm) {
    emitPass();
  }

  const tsv = tsvPath ? readTsvTail(tsvPath, 1) : null;
  const relTsv = tsvPath ? relativePath(cwd, tsvPath) : 'none';
  const latestSummary = tsv && tsv.rows.length > 0 ? summarizeLastRow(tsv.header, tsv.rows[tsv.rows.length - 1]) : 'none';
  const branch = currentBranch(cwd) || (openManifest && openManifest.branch) || 'unknown';

  const lines = [
    '## Autoresearch context (for Codex subagent)',
    `- Branch: ${branch}`,
    `- Active TSV: ${relTsv}`,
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

  emitAdditionalContext(stdin.hook_event_name || 'SubagentStart', lines.join('\n'));
} catch {
  emitPass();
}
