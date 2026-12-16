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
  realpathSafe,
  resolveGitWorktreeContext,
  findActiveRun,
  shellSegments,
  extractToolPaths,
  emitPass,
  emitBlock
} = require('./lib/devin-hook-utils.cjs');

const HOOK_NAME = 'eval-guard';
const CONTROL_PLANE_FILES = new Set([
  'rsi-manifest.json',
  'rsi-results.tsv',
  'sim-memory.json',
  'initial-untracked.json',
  'swarm-state.json',
  'swarm-board.jsonl',
  'stepping-stones.json',
  'probe-ledger.tsv',
  'discovery-state.json',
  'stage-ledger.json',
  'research-charter.md',
  'holdout-ledger.json',
  'incumbent_items.json',
  'eval-amendments.json'
]);
const DEFAULT_PROTECTED_RE = /(^|[\/_-])(holdout|heldout|ground[-_]?truth|golden|eval[-_]?set|test[-_]?labels)([\/._-]|$)/i;
const SIBLING_RUN_DIR_RE =
  /^autoresearch\/(?:discover|rsi|research|reason|plan|debug|fix|security|ship|scenario|predict|learn|probe|improve|evals|regression|orchestrator|classic|autoresearch|staged|swarm)-[a-zA-Z0-9._-]+(?:\/|$)/;
const SIBLING_CLI_CONTROL_FILES = new Set([
  'rsi-manifest.json',
  'rsi-results.tsv',
  'sim-memory.json',
  'initial-untracked.json',
  'swarm-state.json',
  'swarm-board.jsonl',
  'stage-ledger.json',
  'holdout-ledger.json',
  'incumbent_items.json',
  'eval-amendments.json'
]);
const SHELL_TOOLS = new Set(['exec']);
const READ_TOOLS = new Set(['read', 'notebook_read', 'grep', 'glob', 'find_file_by_name']);
const WRITE_TOOLS = new Set(['write', 'edit', 'notebook_edit', 'apply_patch']);
const INTERPRETER_EXES = new Set(['node', 'bun', 'deno', 'python', 'python3', 'ruby', 'perl']);

function hasPrivilegedRsiSubcommand(pos) {
  if (!Array.isArray(pos) || pos.length === 0) return false;
  if (pos.includes('sync-incumbent')) return true;
  const idx = pos.indexOf('amend');
  return idx !== -1 && pos.indexOf('apply', idx + 1) !== -1;
}

function simplePositionalArgs(args) {
  const pos = [];
  let endOfOpts = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!endOfOpts && a === '--') {
      endOfOpts = true;
      continue;
    }
    if (!endOfOpts && a.startsWith('-') && a.length > 1) {
      const eq = a.indexOf('=');
      if (eq !== -1 && a.slice(eq + 1)) pos.push(a.slice(eq + 1));
      continue;
    }
    pos.push(a);
  }
  return pos;
}

function extractInlineCodesFromArgs(args) {
  const inlineCodes = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const eq = a.indexOf('=');
    const opt = eq !== -1 ? a.slice(0, eq) : a;
    const eqVal = eq !== -1 ? a.slice(eq + 1) : null;
    if (['-e', '-c', '-p', '--eval', '--print', '--command'].includes(opt)) {
      const val = eqVal !== null ? eqVal : (i + 1 < args.length ? args[++i] : '');
      if (val) inlineCodes.push(val);
      continue;
    }
    if (['-r', '--require', '--import'].includes(opt)) {
      const val = eqVal !== null ? eqVal : (i + 1 < args.length ? args[++i] : '');
      if (val && val.startsWith('data:')) inlineCodes.push(val);
    }
  }
  return inlineCodes;
}

function readOpenManifest(activeDir) {
  const manifestPath = path.join(activeDir, 'rsi-manifest.json');
  if (!fs.existsSync(manifestPath)) return null;
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (!manifest || manifest.status === 'closed' || manifest.closed_at) return null;
    return manifest;
  } catch {
    return null;
  }
}

function checkDevinInlineScript(activeDir, cwd, code) {
  if (!code || typeof code !== 'string') return null;
  const manifest = readOpenManifest(activeDir);
  const execOrDynImport =
    /\b(?:child_process|spawnSync|execFileSync|execSync|execFile|subprocess|os\.system|os\.exec\w*|os\.popen|pty\.spawn|runpy)\b/.test(code) ||
    /\bimport\s*\(|\brequire\s*\(|(?:^|[;\n\r\s])import\s+[^;\n]*['"]/.test(code);
  const writeIntent =
    /\b(?:writeFile|writeFileSync|appendFile|appendFileSync|truncate|truncateSync|unlink|unlinkSync|rm|rmSync|rmdir|rename|renameSync|copyFile|copyFileSync|cpSync|write_text|write_bytes|remove|replace|rmtree|copyfile|copy2|chmod)\b/.test(code) ||
    /open\s*\([^)]*,\s*['"][wax+]/i.test(code) ||
    />\s*['"]?[^\s'"]+/.test(code);
  const targetsSensitive =
    /\b(?:rsi-gate|swarm-ctl|sync-incumbent)\b/.test(code) ||
    (/\bamend\b/.test(code) && /\bapply\b/.test(code)) ||
    Array.from(CONTROL_PLANE_FILES).some((cpName) => code.includes(cpName)) ||
    (manifest && Object.keys(manifest.protected_hashes || {}).some((p) => code.includes(p)));
  if ((execOrDynImport || writeIntent) && targetsSensitive) {
    return 'Autoresearch RSI guard: inline script targets protected control-plane files, verifiers, or privileged subcommands.';
  }
  const quotedRe = /(['"])((?:\\.|(?!\1).)+)\1/g;
  let m;
  while ((m = quotedRe.exec(code)) !== null) {
    const cand = m[2];
    if (!cand || cand.includes('\n')) continue;
    const rsi = checkRsiManifestGuard(activeDir, cwd, writeIntent ? 'edit' : 'read', cand);
    if (rsi && rsi.action === 'block') return rsi.reason;
  }
  return null;
}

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
    if (p.endsWith('/**')) {
      const prefix = p.slice(0, -3);
      if (norm === prefix || norm.startsWith(prefix + '/')) return true;
    }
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

function isInsideDir(absTarget, absRoot) {
  const rel = toPosix(path.relative(absRoot, absTarget));
  return Boolean(rel && rel !== '..' && !rel.startsWith('../') && !path.isAbsolute(rel));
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

  const manifestRepoRoot = realpathSafe(manifest.repo_root || cwd);
  const originRepoRoot = manifest.origin_repo_root ? realpathSafe(manifest.origin_repo_root) : null;
  const absActiveDir = realpathSafe(activeDir);
  const wtCtx = resolveGitWorktreeContext(cwd);
  const absTarget = path.isAbsolute(targetPath)
    ? realpathSafe(targetPath)
    : realpathSafe(path.resolve(cwd, targetPath));

  // Protect control-plane files under the active run directory even if effectiveRoot differs.
  if (WRITE_TOOLS.has(toolName) && isInsideDir(absTarget, absActiveDir)) {
    const base = path.basename(absTarget);
    if (CONTROL_PLANE_FILES.has(base)) {
      return {
        action: 'block',
        reason: `Autoresearch RSI control-plane guard: '${base}' is managed exclusively by rsi-gate.mjs / swarm-ctl.mjs and cannot be hand-edited. Set AR_DISABLE_EVAL_GUARD=1 to override.`
      };
    }
  }

  const wtMatchesOrigin = Boolean(
    wtCtx &&
      wtCtx.isLinkedWorktree &&
      (wtCtx.originRepoRoot === manifestRepoRoot ||
        (originRepoRoot && wtCtx.originRepoRoot === originRepoRoot))
  );

  // Check linked worktree root before manifestRepoRoot because swarm worktrees
  // reside under <manifestRepoRoot>/.autoresearch-worktrees/<run>/<worker>.
  let effectiveRoot = null;
  if (wtMatchesOrigin && isInsideDir(absTarget, wtCtx.worktreeRoot)) {
    effectiveRoot = wtCtx.worktreeRoot;
  } else if (isInsideDir(absTarget, manifestRepoRoot)) {
    effectiveRoot = manifestRepoRoot;
  } else if (originRepoRoot && isInsideDir(absTarget, originRepoRoot)) {
    effectiveRoot = originRepoRoot;
  } else {
    return { action: 'pass' };
  }

  const relTarget = toPosix(path.relative(effectiveRoot, absTarget));
  if (!relTarget || relTarget.startsWith('..')) {
    return { action: 'pass' };
  }

  const protectedHashes = manifest.protected_hashes || {};
  const isPinnedVerifier = Object.prototype.hasOwnProperty.call(protectedHashes, relTarget);

  const runDirRel = normalizeRunDirRel(manifest, manifestRepoRoot);
  const isRunSim = runDirRel && relTarget === `${runDirRel}/sim-memory.json`;
  const isPersistentSim = relTarget === 'autoresearch/sim' || relTarget.startsWith('autoresearch/sim/');
  const isHoldoutLedger =
    relTarget === 'autoresearch/holdout-ledger.json' ||
    (originRepoRoot && absTarget === path.join(originRepoRoot, 'autoresearch', 'holdout-ledger.json'));

  if (READ_TOOLS.has(toolName)) {
    if (isRunSim || isPersistentSim || isHoldoutLedger) {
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
    if (CONTROL_PLANE_FILES.has(base)) {
      return {
        action: 'block',
        reason: `Autoresearch RSI control-plane guard: '${relTarget}' is managed exclusively by rsi-gate.mjs / swarm-ctl.mjs and cannot be hand-edited. Set AR_DISABLE_EVAL_GUARD=1 to override.`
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
  if (isHoldoutLedger) {
    return {
      action: 'block',
      reason: `Autoresearch RSI control-plane guard: '${relTarget}' is managed exclusively by 'rsi-gate.mjs holdout' / 'finalize' and cannot be hand-edited during an active RSI run. Set AR_DISABLE_EVAL_GUARD=1 to override.`
    };
  }
  if (
    relTarget === 'autoresearch/LEARNINGS.md' ||
    relTarget === 'autoresearch/playbook.md' ||
    (originRepoRoot &&
      (absTarget === path.join(originRepoRoot, 'autoresearch', 'LEARNINGS.md') ||
        absTarget === path.join(originRepoRoot, 'autoresearch', 'playbook.md')))
  ) {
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

  if (SIBLING_RUN_DIR_RE.test(relTarget)) {
    const base = path.posix.basename(relTarget);
    if (SIBLING_CLI_CONTROL_FILES.has(base)) {
      return {
        action: 'block',
        reason: `Autoresearch RSI control-plane guard: '${relTarget}' is managed exclusively by rsi-gate.mjs / swarm-ctl.mjs and cannot be hand-edited. Set AR_DISABLE_EVAL_GUARD=1 to override.`
      };
    }
    return { action: 'pass' };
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
  const isShell = SHELL_TOOLS.has(toolName);
  if (!isShell && !READ_TOOLS.has(toolName) && !WRITE_TOOLS.has(toolName)) emitPass();

  const cwd = getProjectDir(stdin);
  const active = findActiveRun(cwd);
  if (!active) emitPass();

  if (isShell) {
    const command = typeof stdin.tool_input?.command === 'string' ? stdin.tool_input.command : '';
    if (!command) emitPass();
    for (const seg of shellSegments(command)) {
      if (!Array.isArray(seg) || seg.length === 0) continue;
      for (let i = 0; i < seg.length; i++) {
        const tok = seg[i];
        let redirTarget = null;
        if (/^(?:\d+)?(?:>>?|&>|&>>|>\|)$/.test(tok) && seg[i + 1]) {
          redirTarget = seg[i + 1];
        } else {
          const m = tok.match(/^(?:\d+)?(?:>>?|&>|&>>|>\|)(.+)$/);
          if (m && m[1]) redirTarget = m[1];
        }
        if (redirTarget) {
          const wCheck = checkRsiManifestGuard(active.dir, cwd, 'write', redirTarget);
          if (wCheck && wCheck.action === 'block') emitBlock(wCheck.reason);
          if (!wCheck && isProtectedEvalPath(redirTarget)) {
            emitBlock(`Autoresearch eval-guard: redirect writes protected path '${redirTarget}'.`);
          }
        }
      }
      const exe = path.basename(seg[0] || '').toLowerCase();
      const args = seg.slice(1);
      if (hasPrivilegedRsiSubcommand(simplePositionalArgs(args))) {
        emitBlock("Autoresearch RSI eval-guard: 'amend apply' and 'sync-incumbent' are blocked inside Devin exec; run out-of-band as the operator.");
      }
      if (INTERPRETER_EXES.has(exe)) {
        for (const code of extractInlineCodesFromArgs(args)) {
          const inlineErr = checkDevinInlineScript(active.dir, cwd, code);
          if (inlineErr) emitBlock(inlineErr);
        }
      }
    }
    emitPass();
  }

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
