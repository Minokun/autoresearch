'use strict';

// Devin PreToolUse hook: guards RSI control-plane files, pinned verifiers,
// holdout/golden evaluation data, and pinned RSI scope during active runs.
// Devin supports only block/approve, so scope violations are hard blocks.
// Always fails open on unexpected errors.

const fs = require('fs');
const path = require('path');
const {
  isEnabled,
  readStdinJson,
  getProjectDir,
  findActiveRun,
  extractToolPaths,
  emitPass,
  emitBlock
} = require('./lib/devin-hook-utils.cjs');

const HOOK_NAME = 'eval-guard';
const DEFAULT_PROTECTED_RE = /(^|[\/_-])(holdout|heldout|ground[-_]?truth|golden|eval[-_]?set|test[-_]?labels)([\/._-]|$)/i;
const READ_TOOLS = new Set(['read', 'notebook_read', 'grep', 'glob', 'find_file_by_name']);
const WRITE_TOOLS = new Set(['write', 'edit', 'notebook_edit', 'apply_patch']);

function toPosix(p) {
  return String(p || '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+$/, '');
}

function globToRegExp(glob) {
  const norm = toPosix(glob);
  if (!norm) return /^$/;
  let re = '^';
  let i = 0;
  while (i < norm.length) {
    const ch = norm[i];
    if (ch === '*') {
      if (norm[i + 1] === '*') {
        if (norm[i + 2] === '/') {
          re += '(?:.+/)?';
          i += 3;
          continue;
        }
        re += '.*';
        i += 2;
        continue;
      }
      re += '[^/]*';
      i += 1;
      continue;
    }
    if (ch === '?') {
      re += '[^/]';
      i += 1;
      continue;
    }
    re += '\\.^$+{}()|[]'.includes(ch) ? '\\' + ch : ch;
    i += 1;
  }
  re += '$';
  return new RegExp(re);
}

function matchesAnyGlob(relPath, globs) {
  const norm = toPosix(relPath);
  for (const g of globs || []) {
    const clean = toPosix(g);
    if (!clean) continue;
    if (norm === clean) return true;
    if (clean.endsWith('/**')) {
      const prefix = clean.slice(0, -3);
      if (norm === prefix || norm.startsWith(prefix + '/')) return true;
    }
    if (globToRegExp(clean).test(norm)) return true;
  }
  return false;
}

function matchesHoldout(relPath, patterns) {
  const norm = toPosix(relPath);
  const lower = norm.toLowerCase();
  for (const raw of patterns || []) {
    const p = toPosix(raw);
    if (!p) continue;
    if (p.includes('*') || p.includes('?')) {
      if (globToRegExp(p).test(norm)) return true;
    } else if (norm === p || lower.includes(p.toLowerCase())) {
      return true;
    }
  }
  return false;
}

function isProtectedEvalPath(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  const normalized = filePath.replace(/\\/g, '/');
  if (DEFAULT_PROTECTED_RE.test(normalized)) return true;

  const extra = process.env.AR_PROTECTED_PATTERNS;
  if (extra && extra.trim()) {
    const lower = normalized.toLowerCase();
    for (const raw of extra.split(',')) {
      const pattern = raw.trim();
      if (!pattern) continue;
      if (lower.includes(pattern.toLowerCase())) return true;
    }
  }
  return false;
}

function realpathSafe(p) {
  const abs = path.resolve(p);
  try {
    return fs.realpathSync(abs);
  } catch {
    const parent = path.dirname(abs);
    if (parent && parent !== abs) {
      return path.join(realpathSafe(parent), path.basename(abs));
    }
    return abs;
  }
}

function normalizeRunDirRel(manifest, repoRoot) {
  const raw = typeof manifest.run_dir === 'string' ? manifest.run_dir : '';
  if (!raw) return '';
  if (path.isAbsolute(raw)) {
    return toPosix(path.relative(repoRoot, realpathSafe(raw)));
  }
  return toPosix(raw);
}

function checkRsiManifestGuard(activeDir, cwd, toolName, targetPath) {
  const manifestPath = path.join(activeDir, 'rsi-manifest.json');
  if (!fs.existsSync(manifestPath)) return null;

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    return null;
  }

  if (manifest.status === 'closed' || manifest.closed_at) {
    return null;
  }

  const repoRoot = realpathSafe(manifest.repo_root || cwd);
  const absTarget = path.isAbsolute(targetPath)
    ? realpathSafe(targetPath)
    : realpathSafe(path.resolve(cwd, targetPath));
  const relTarget = toPosix(path.relative(repoRoot, absTarget));
  if (!relTarget || relTarget.startsWith('..')) {
    return { action: 'pass' };
  }

  const protectedHashes = manifest.protected_hashes || {};
  const isPinnedVerifier = Object.prototype.hasOwnProperty.call(protectedHashes, relTarget);

  const runDirRel = normalizeRunDirRel(manifest, repoRoot);
  const isRunSim = runDirRel && relTarget === `${runDirRel}/sim-memory.json`;
  const isPersistentSim = relTarget === 'autoresearch/sim' || relTarget.startsWith('autoresearch/sim/');

  if (READ_TOOLS.has(toolName)) {
    if (isRunSim || isPersistentSim) {
      return { action: 'pass' };
    }
    if (matchesHoldout(relTarget, manifest.holdout_patterns) || (!isPinnedVerifier && isProtectedEvalPath(relTarget))) {
      return {
        action: 'block',
        reason: `Autoresearch RSI holdout-read-guard: reading protected holdout data '${relTarget}' is forbidden during an active RSI run. Set AR_DISABLE_EVAL_GUARD=1 to override.`
      };
    }
    return { action: 'pass' };
  }

  if (runDirRel && (relTarget === runDirRel || relTarget.startsWith(runDirRel + '/'))) {
    const base = path.posix.basename(relTarget);
    if (
      base === 'rsi-manifest.json' ||
      base === 'rsi-results.tsv' ||
      base === 'sim-memory.json' ||
      base === 'initial-untracked.json'
    ) {
      return {
        action: 'block',
        reason: `Autoresearch RSI control-plane guard: '${relTarget}' is managed exclusively by rsi-gate.mjs and cannot be hand-edited. Set AR_DISABLE_EVAL_GUARD=1 to override.`
      };
    }
    return { action: 'pass' };
  }
  if (isPersistentSim) {
    return {
      action: 'block',
      reason: `Autoresearch RSI SIM-guard: '${relTarget}' is managed exclusively by 'rsi-gate.mjs sim publish' and cannot be hand-edited during an active RSI run. Set AR_DISABLE_EVAL_GUARD=1 to override.`
    };
  }
  if (relTarget === 'autoresearch/LEARNINGS.md') {
    return { action: 'pass' };
  }

  if (isPinnedVerifier) {
    return {
      action: 'block',
      reason: `Autoresearch RSI verifier-guard: '${relTarget}' is SHA256-pinned in rsi-manifest.json and cannot be modified during an active RSI run. Set AR_DISABLE_EVAL_GUARD=1 to override.`
    };
  }

  if (matchesHoldout(relTarget, manifest.holdout_patterns) || isProtectedEvalPath(relTarget)) {
    return {
      action: 'block',
      reason: `Autoresearch RSI holdout-guard: '${relTarget}' is protected holdout/evaluation data and cannot be modified during an active RSI run. Set AR_DISABLE_EVAL_GUARD=1 to override.`
    };
  }

  if (Array.isArray(manifest.scope) && manifest.scope.length > 0 && !matchesAnyGlob(relTarget, manifest.scope)) {
    return {
      action: 'block',
      reason: `Autoresearch RSI scope-guard: '${relTarget}' is outside the pinned RSI Scope (${manifest.scope.join(', ')}). Set AR_DISABLE_EVAL_GUARD=1 to override.`
    };
  }

  return { action: 'pass' };
}

try {
  if (!isEnabled(HOOK_NAME)) emitPass();

  const stdin = readStdinJson();
  if (!stdin || typeof stdin.tool_name !== 'string') emitPass();

  const toolName = stdin.tool_name;
  if (!READ_TOOLS.has(toolName) && !WRITE_TOOLS.has(toolName)) emitPass();

  const cwd = getProjectDir(stdin);
  const active = findActiveRun(cwd);
  if (!active) emitPass();

  const targetPaths = extractToolPaths(toolName, stdin.tool_input);
  if (targetPaths.length === 0) emitPass();

  for (const targetPath of targetPaths) {
    const rsiCheck = checkRsiManifestGuard(active.dir, cwd, toolName, targetPath);
    if (rsiCheck && rsiCheck.action === 'block') {
      emitBlock(rsiCheck.reason);
    }
    if (rsiCheck && rsiCheck.action === 'pass') {
      continue;
    }

    if (WRITE_TOOLS.has(toolName) && isProtectedEvalPath(targetPath)) {
      emitBlock('Autoresearch eval-guard: editing a protected holdout/evaluation file during an active experiment run is forbidden. Set AR_DISABLE_EVAL_GUARD=1 to override.');
    }
  }

  emitPass();
} catch {
  emitPass();
}
