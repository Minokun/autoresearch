/**
 * Pure ESM evaluation/holdout/control-plane/destructive-command guard core
 * for the DeepSeek Harness (DSH) `dsh-autoresearch-guard` Cordis plugin.
 *
 * Zero external dependencies. Fails open on unexpected errors.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DEFAULT_PROTECTED_RE =
  /(^|[\/_-])(holdout|heldout|ground[-_]?truth|golden|eval[-_]?set|test[-_]?labels)([\/._-]|$)/i;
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
  'eval-amendments.json',
]);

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
  'eval-amendments.json',
]);

const READ_TOOLS = new Set(['read', 'read_image', 'glob', 'grep']);
const WRITE_TOOLS = new Set(['write', 'edit']);
const REDIRECT_RE = /^&?[<>]+[&|]?$/;
const OUT_REDIRECT_RE = /^(?:\d+&?|&)?>(?:[>|&]?|>>)?$/;
const IN_REDIRECT_RE = /^(?:\d+)?<(?:&)?$/;

function toPosix(p) {
  return String(p || '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+$/, '');
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function realpathSafe(p) {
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

export function resolveGitWorktreeContext(cwd) {
  try {
    const out = execFileSync(
      'git',
      ['rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir'],
      { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    );
    const lines = String(out || '')
      .trim()
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 3) return null;

    const worktreeRoot = realpathSafe(lines[0]);
    const gitDirAbs = realpathSafe(path.resolve(cwd, lines[1]));
    const commonDirAbs = realpathSafe(path.resolve(cwd, lines[2]));
    const isLinkedWorktree = gitDirAbs !== commonDirAbs;
    const originRepoRoot = isLinkedWorktree
      ? realpathSafe(path.dirname(commonDirAbs))
      : worktreeRoot;

    return {
      worktreeRoot,
      gitDirAbs,
      commonDirAbs,
      originRepoRoot,
      isLinkedWorktree,
    };
  } catch {
    return null;
  }
}

function isClosedRsiDir(subdir) {
  const manifestPath = path.join(subdir, 'rsi-manifest.json');
  if (!fs.existsSync(manifestPath)) return false;
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (manifest.status === 'closed' || Boolean(manifest.closed_at)) return true;
  } catch {
    // ignore malformed manifest
  }
  if (!fs.existsSync(path.join(subdir, '.ar-active'))) return true;
  return false;
}

function scanCandidateDir(subdir, now, maxAge, isWorktree = false) {
  let stat;
  try {
    stat = fs.statSync(subdir);
  } catch {
    return null;
  }
  if (!stat.isDirectory()) return null;
  if (isClosedRsiDir(subdir)) return null;

  let files;
  try {
    files = fs.readdirSync(subdir);
  } catch {
    return null;
  }

  let stateFile = null;
  let tsvFile = null;
  let dirLatest = 0;

  for (const f of files) {
    if (
      f !== '.ar-active' &&
      f !== 'orchestrator-state.json' &&
      !f.endsWith('-results.tsv') &&
      !f.endsWith('.tsv')
    ) {
      continue;
    }
    const fp = path.join(subdir, f);
    let fstat;
    try {
      fstat = fs.statSync(fp);
    } catch {
      continue;
    }
    if (now - fstat.mtimeMs > maxAge) continue;
    if (fstat.mtimeMs > dirLatest) dirLatest = fstat.mtimeMs;
    if (f === 'orchestrator-state.json') stateFile = fp;
    if (f.endsWith('.tsv')) tsvFile = fp;
  }

  if (dirLatest <= 0) return null;
  return { dir: subdir, stateFile, tsvFile, mtime: dirLatest, isWorktree };
}

export function findActiveRun(cwd, ttlMs) {
  if (process.env.AR_ACTIVE === '1') {
    return { dir: path.join(cwd, 'autoresearch'), stateFile: null, tsvFile: null };
  }
  const maxAge =
    typeof ttlMs === 'number'
      ? ttlMs
      : Number(process.env.AR_ACTIVE_TTL_MS || 2 * 60 * 60 * 1000);
  const now = Date.now();

  let best = null;
  let bestMtime = 0;
  const seenDirs = new Set();

  const consider = (cand) => {
    if (!cand) return;
    const key = realpathSafe(cand.dir);
    if (seenDirs.has(key)) return;
    seenDirs.add(key);
    if (cand.mtime > bestMtime) {
      bestMtime = cand.mtime;
      best = {
        dir: cand.dir,
        stateFile: cand.stateFile,
        tsvFile: cand.tsvFile,
        ...(cand.isWorktree ? { isWorktree: true } : {}),
      };
    }
  };

  const scanArDir = (arDir, markAsWorktree) => {
    try {
      for (const name of fs.readdirSync(arDir)) {
        consider(scanCandidateDir(path.join(arDir, name), now, maxAge, markAsWorktree));
      }
    } catch {
      // arDir may not exist locally when running in a linked worktree
    }

    const regPath = path.join(arDir, '.worktree-runs.json');
    try {
      if (fs.existsSync(regPath)) {
        const entries = JSON.parse(fs.readFileSync(regPath, 'utf8'));
        if (Array.isArray(entries)) {
          for (const entry of entries) {
            if (entry && typeof entry.run_dir_abs === 'string') {
              consider(scanCandidateDir(entry.run_dir_abs, now, maxAge, true));
            }
          }
        }
      }
    } catch {
      // ignore unreadable worktree registry
    }
  };

  const localArDir = path.join(cwd, 'autoresearch');
  scanArDir(localArDir, false);

  const wtCtx = resolveGitWorktreeContext(cwd);
  if (wtCtx && wtCtx.isLinkedWorktree && wtCtx.originRepoRoot) {
    const originArDir = path.join(wtCtx.originRepoRoot, 'autoresearch');
    if (realpathSafe(originArDir) !== realpathSafe(localArDir)) {
      scanArDir(originArDir, true);
    }
  }

  return best;
}

export function extractApplyPatchPaths(patchText) {
  if (typeof patchText !== 'string' || !patchText) return [];
  const paths = [];
  const re = /^\*\*\* (?:Update|Add|Delete) File:\s*(.+)$|^\*\*\* Move to:\s*(.+)$/gm;
  let match;
  while ((match = re.exec(patchText)) !== null) {
    const target = (match[1] || match[2] || '').trim();
    if (target) paths.push(target);
  }
  return paths;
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

function readOpenManifest(activeDir) {
  const manifestPath = path.join(activeDir, 'rsi-manifest.json');
  if (!fs.existsSync(manifestPath)) return null;
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    return null;
  }
  if (!manifest || manifest.status === 'closed' || manifest.closed_at) {
    return null;
  }
  return manifest;
}

function normalizeRunDirRel(manifest, repoRoot) {
  const raw = typeof manifest.run_dir === 'string' ? manifest.run_dir : '';
  if (!raw) return '';
  if (path.isAbsolute(raw)) {
    return toPosix(path.relative(repoRoot, realpathSafe(raw)));
  }
  return toPosix(raw);
}

function checkRsiManifestGuard(activeDir, cwd, mode, targetPath) {
  const manifest = readOpenManifest(activeDir);
  if (!manifest) return null;

  const manifestRepoRoot = realpathSafe(manifest.repo_root || cwd);
  const originRepoRoot = manifest.origin_repo_root ? realpathSafe(manifest.origin_repo_root) : null;
  const absActiveDir = realpathSafe(activeDir);
  const wtCtx = resolveGitWorktreeContext(cwd);
  const absTarget = path.isAbsolute(targetPath)
    ? realpathSafe(targetPath)
    : realpathSafe(path.resolve(cwd, targetPath));

  // Protect control-plane files under the active run directory even if effectiveRoot differs.
  if (mode === 'write' && isInsideDir(absTarget, absActiveDir)) {
    const base = path.basename(absTarget);
    if (CONTROL_PLANE_FILES.has(base)) {
      return {
        decision: 'deny',
        reason: `Autoresearch RSI control-plane guard: '${base}' is managed exclusively by rsi-gate.mjs / swarm-ctl.mjs and cannot be hand-edited.`,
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
    return { decision: 'allow' };
  }

  const relTarget = toPosix(path.relative(effectiveRoot, absTarget));
  if (!relTarget || relTarget.startsWith('..')) {
    return { decision: 'allow' };
  }

  const protectedHashes = manifest.protected_hashes || {};
  const isPinnedVerifier = Object.prototype.hasOwnProperty.call(protectedHashes, relTarget);

  const runDirRel = normalizeRunDirRel(manifest, manifestRepoRoot);
  const isRunSim = runDirRel && relTarget === `${runDirRel}/sim-memory.json`;
  const isPersistentSim =
    relTarget === 'autoresearch/sim' || relTarget.startsWith('autoresearch/sim/');
  const isHoldoutLedger =
    relTarget === 'autoresearch/holdout-ledger.json' ||
    (originRepoRoot && absTarget === path.join(originRepoRoot, 'autoresearch', 'holdout-ledger.json'));

  if (mode === 'read') {
    if (isRunSim || isPersistentSim || isHoldoutLedger) {
      return { decision: 'allow' };
    }
    if (
      matchesHoldout(relTarget, manifest.holdout_patterns) ||
      (!isPinnedVerifier && isProtectedEvalPath(relTarget))
    ) {
      return {
        decision: 'deny',
        reason: `Autoresearch RSI holdout-read-guard: reading protected holdout data '${relTarget}' is forbidden during an active RSI run.`,
      };
    }
    return { decision: 'allow' };
  }

  if (runDirRel && (relTarget === runDirRel || relTarget.startsWith(runDirRel + '/'))) {
    const base = path.posix.basename(relTarget);
    if (CONTROL_PLANE_FILES.has(base)) {
      return {
        decision: 'deny',
        reason: `Autoresearch RSI control-plane guard: '${relTarget}' is managed exclusively by rsi-gate.mjs and cannot be hand-edited.`,
      };
    }
    return { decision: 'allow' };
  }
  if (isPersistentSim) {
    return {
      decision: 'deny',
      reason: `Autoresearch RSI SIM-guard: '${relTarget}' is managed exclusively by 'rsi-gate.mjs sim publish' and cannot be hand-edited during an active RSI run.`,
    };
  }
  if (isHoldoutLedger) {
    return {
      decision: 'deny',
      reason: `Autoresearch RSI control-plane guard: '${relTarget}' is managed exclusively by 'rsi-gate.mjs holdout' / 'finalize' and cannot be hand-edited during an active RSI run.`,
    };
  }
  if (
    relTarget === 'autoresearch/LEARNINGS.md' ||
    relTarget === 'autoresearch/playbook.md' ||
    (originRepoRoot &&
      (absTarget === path.join(originRepoRoot, 'autoresearch', 'LEARNINGS.md') ||
        absTarget === path.join(originRepoRoot, 'autoresearch', 'playbook.md')))
  ) {
    return { decision: 'allow' };
  }

  if (isPinnedVerifier) {
    return {
      decision: 'deny',
      reason: `Autoresearch RSI verifier-guard: '${relTarget}' is SHA256-pinned in rsi-manifest.json and cannot be modified during an active RSI run.`,
    };
  }

  if (matchesHoldout(relTarget, manifest.holdout_patterns) || isProtectedEvalPath(relTarget)) {
    return {
      decision: 'deny',
      reason: `Autoresearch RSI holdout-guard: '${relTarget}' is protected holdout/evaluation data and cannot be modified during an active RSI run.`,
    };
  }

  if (SIBLING_RUN_DIR_RE.test(relTarget)) {
    const base = path.posix.basename(relTarget);
    if (SIBLING_CLI_CONTROL_FILES.has(base)) {
      return {
        decision: 'deny',
        reason: `Autoresearch RSI control-plane guard: '${relTarget}' is managed exclusively by rsi-gate.mjs / swarm-ctl.mjs and cannot be hand-edited.`,
      };
    }
    return { decision: 'allow' };
  }

  if (
    Array.isArray(manifest.scope) &&
    manifest.scope.length > 0 &&
    !matchesAnyGlob(relTarget, manifest.scope)
  ) {
    return {
      decision: 'ask',
      reason: `Autoresearch RSI scope-guard: '${relTarget}' is outside the pinned RSI Scope (${manifest.scope.join(', ')}). Confirm if intentional.`,
    };
  }

  return { decision: 'allow' };
}

function evaluatePath(activeDir, cwd, mode, targetPath) {
  const rsiCheck = checkRsiManifestGuard(activeDir, cwd, mode, targetPath);
  if (rsiCheck) return rsiCheck;

  if (mode === 'write' && isProtectedEvalPath(targetPath)) {
    return {
      decision: 'ask',
      reason:
        'Autoresearch eval-guard: editing a protected holdout/evaluation file during an active experiment run. Confirm this is intentional (or set AR_DISABLE_EVAL_GUARD=1).',
    };
  }
  return { decision: 'allow' };
}

function worstDecision(results) {
  const rank = { allow: 0, ask: 1, deny: 2 };
  let best = { decision: 'allow' };
  for (const res of results) {
    if (!res) continue;
    if ((rank[res.decision] ?? 0) > (rank[best.decision] ?? 0)) {
      best = res;
      if (best.decision === 'deny') return best;
    }
  }
  return best;
}

// ── Shell parsing & bash guard ──────────────────────────────────────────────

function tokenizeShell(command) {
  const segments = [];
  const substitutions = [];
  let tokens = [];
  let token = '';
  let quote = '';
  let lineStart = true;
  const heredocs = [];
  let heredocBody = '';
  const forks = [];
  let ampRedirect = false;
  const shellFed = /(?:^|[\s|;&(/])(?:ba|z|da|k|fi)?sh(?=[\s;|&)<]|$)/.test(command);

  const pushToken = () => {
    if (token) tokens.push(token);
    token = '';
  };
  const pushSegment = () => {
    pushToken();
    if (tokens.length) segments.push(tokens);
    for (const at of forks) if (tokens.length > at) segments.push(tokens.slice(at));
    forks.length = 0;
    tokens = [];
  };

  for (let i = 0; i < command.length; i++) {
    const char = command[i];
    if (heredocs.length && lineStart) {
      const lineEnd = command.indexOf('\n', i);
      const end = lineEnd === -1 ? command.length : lineEnd;
      const line = command.slice(i, end);
      if ((heredocs[0].strip ? line.replace(/^\t+/, '') : line) === heredocs[0].word) {
        if (shellFed && heredocBody) substitutions.push(heredocBody);
        heredocs.shift();
        heredocBody = '';
      } else {
        heredocBody += line + '\n';
      }
      i = lineEnd === -1 ? command.length : lineEnd;
      lineStart = true;
      continue;
    }
    if (char === '\\' && quote !== "'") {
      if (i + 1 < command.length) token += command[++i];
      continue;
    }
    if (char === "'" || char === '"') {
      if (!quote) quote = char;
      else if (quote === char) quote = '';
      else token += char;
      continue;
    }
    if (char === '$' && command[i + 1] === '(' && quote !== "'") {
      let depth = 1;
      let inner = '';
      let innerQuote = '';
      i += 2;
      for (; i < command.length && depth > 0; i++) {
        const current = command[i];
        if (current === '\\' && innerQuote !== "'" && i + 1 < command.length) {
          inner += current + command[++i];
        } else if (current === "'" || current === '"') {
          if (!innerQuote) innerQuote = current;
          else if (innerQuote === current) innerQuote = '';
          inner += current;
        } else if (!innerQuote && current === '(') {
          depth += 1;
          inner += current;
        } else if (!innerQuote && current === ')' && --depth === 0) {
          break;
        } else {
          inner += current;
        }
      }
      i -= 1;
      substitutions.push(inner);
      token += '$()';
      continue;
    }
    if (char === '`' && quote !== "'") {
      let inner = '';
      for (i += 1; i < command.length && command[i] !== '`'; i++) {
        if (command[i] === '\\' && i + 1 < command.length) inner += command[i++] + command[i];
        else inner += command[i];
      }
      substitutions.push(inner);
      token += '``';
      continue;
    }
    if (!quote && /[\t ]/.test(char)) {
      pushToken();
      continue;
    }
    if (!quote && char === '#' && !token) {
      pushSegment();
      const lineEnd = command.indexOf('\n', i);
      if (lineEnd === -1) break;
      i = lineEnd - 1;
      lineStart = true;
      continue;
    }
    if (!quote && char === '&' && command[i + 1] === '>') {
      pushToken();
      if (tokens.length) segments.push([...tokens]);
      ampRedirect = true;
      continue;
    }
    if (
      !quote &&
      (char === '\n' || char === ';' || char === '|' || char === '&' || char === '(' || char === ')')
    ) {
      pushSegment();
      if (char === '|' && command[i + 1] === '|') i += 1;
      if (char === '&' && command[i + 1] === '&') i += 1;
      lineStart = char === '\n';
      continue;
    }
    if (!quote && (char === '<' || char === '>')) {
      pushToken();
      let redirect = (ampRedirect ? '&' : '') + char;
      if (ampRedirect) forks.push(tokens.length);
      ampRedirect = false;
      while (command[i + 1] === redirect.slice(-1)) redirect += command[++i];
      if (/^[<>]$/.test(redirect) && /[&|>]/.test(command[i + 1] || '')) redirect += command[++i];
      tokens.push(redirect);
      lineStart = false;
      if (redirect === '<<') {
        let next = i + 1;
        const strip = command[next] === '-';
        if (strip) next += 1;
        while (/[\t ]/.test(command[next] || '')) next += 1;
        const match = command
          .slice(next)
          .match(/^(?:'[^']*'|"(?:[^"\\]|\\.)*"|\\.|[^ \t\n;|&<>()'"\\])+/);
        const end = next + (match ? match[0].length : 0);
        if (
          (command[end] !== undefined && !/[ \t\n;|&<>)]/.test(command[end])) ||
          /[$`]/.test(match ? match[0] : '')
        ) {
          heredocs.push({ word: '\n', strip });
        } else if (match) {
          const word = match[0].replace(
            /'([^']*)'|"((?:[^"\\]|\\.)*)"|\\(.)/g,
            (_m, sq, dq, esc) =>
              sq ?? (dq !== undefined ? dq.replace(/\\([$`"\\])/g, '$1') : esc ?? '')
          );
          heredocs.push({ word, strip });
        }
      }
      continue;
    }
    token += char;
    lineStart = false;
  }
  pushSegment();
  if (heredocBody && (shellFed || heredocs.length)) substitutions.push(heredocBody);
  return { segments, substitutions };
}

function unwrapCommand(tokens) {
  let index = 0;
  const moved = [];
  while (index < tokens.length) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index])) {
      index += 1;
      continue;
    }
    const fd = /^\d+$/.test(tokens[index]) && REDIRECT_RE.test(tokens[index + 1] || '') ? 1 : 0;
    if (REDIRECT_RE.test(tokens[index + fd] || '')) {
      moved.push(...tokens.slice(index, index + fd + 2));
      index += fd + 2;
      continue;
    }
    const executable = path.basename(tokens[index]).toLowerCase();
    if (
      executable === 'command' ||
      executable === 'builtin' ||
      executable === 'nohup' ||
      executable === 'exec'
    ) {
      index += 1;
      while (tokens[index] && tokens[index].startsWith('-')) index += 1;
      continue;
    }
    if (executable === 'env') {
      index += 1;
      while (tokens[index]) {
        const option = tokens[index];
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(option)) index += 1;
        else if (option === '-S' || option === '--split-string') return [];
        else if (['-u', '--unset', '-C', '--chdir'].includes(option)) index += 2;
        else if (option.startsWith('-')) index += 1;
        else break;
      }
      continue;
    }
    if (executable === 'sudo') {
      index += 1;
      const optionsWithValue = new Set([
        '-C',
        '-D',
        '-g',
        '-h',
        '-p',
        '-R',
        '-r',
        '-T',
        '-t',
        '-U',
        '-u',
        '--chdir',
        '--close-from',
        '--group',
        '--host',
        '--prompt',
        '--role',
        '--type',
        '--user',
      ]);
      while (tokens[index] && tokens[index].startsWith('-')) {
        const option = tokens[index++];
        if (optionsWithValue.has(option)) index += 1;
      }
      continue;
    }
    break;
  }
  return tokens.slice(index).concat(moved);
}

function shellSegments(command, depth = 0) {
  if (depth > 8 || typeof command !== 'string') return [];
  const parsed = tokenizeShell(command);
  const segments = [];
  for (const original of parsed.segments) {
    if (path.basename(original[0] || '').toLowerCase() === 'env') {
      const splitIndex = original.findIndex(
        (item) => item === '-S' || item === '--split-string'
      );
      if (splitIndex >= 0 && original[splitIndex + 1]) {
        segments.push(...shellSegments(original[splitIndex + 1], depth + 1));
        continue;
      }
    }
    let tokens = unwrapCommand(original);
    if (!tokens.length) continue;
    while (
      tokens.length &&
      /^(?:if|then|elif|else|fi|while|until|do|done|for|case|esac|select|time|!|\{|\})$/.test(
        tokens[0]
      )
    ) {
      tokens = tokens.slice(1);
    }
    if (!tokens.length) continue;
    segments.push(tokens);
    const executable = path.basename(tokens[0]).toLowerCase();
    if (['sh', 'bash', 'dash', 'zsh', 'ksh'].includes(executable)) {
      const commandIndex = tokens.findIndex(
        (item, index) => index > 0 && (/^-[^-]*c/.test(item) || item === '--command')
      );
      if (commandIndex >= 0 && tokens[commandIndex + 1]) {
        segments.push(...shellSegments(tokens[commandIndex + 1], depth + 1));
      }
    }
    if (executable === 'xargs') {
      let commandIndex = 1;
      while (tokens[commandIndex] && tokens[commandIndex].startsWith('-')) {
        const option = tokens[commandIndex++];
        if (
          [
            '-a',
            '--arg-file',
            '-d',
            '--delimiter',
            '-E',
            '-I',
            '--replace',
            '-L',
            '--max-lines',
            '-n',
            '--max-args',
            '-P',
            '--max-procs',
            '-s',
            '--max-chars',
          ].includes(option)
        ) {
          commandIndex += 1;
        }
      }
      if (tokens[commandIndex]) segments.push(tokens.slice(commandIndex));
    }
    if (executable === 'find') {
      for (let i = 1; i < tokens.length; i++) {
        if ((tokens[i] === '-exec' || tokens[i] === '-execdir') && tokens[i + 1]) {
          const end = tokens.findIndex((item, index) => index > i && (item === ';' || item === '+'));
          segments.push(tokens.slice(i + 1, end === -1 ? undefined : end));
        }
      }
    }
    if (executable === 'eval' && tokens[1]) {
      segments.push(...shellSegments(tokens.slice(1).join(' '), depth + 1));
    }
  }
  for (const substitution of parsed.substitutions) {
    segments.push(...shellSegments(substitution, depth + 1));
  }
  return segments;
}

function stripRedirects(tokens) {
  const clean = [];
  const reads = [];
  const writes = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const isFd = /^\d+$/.test(tok) && REDIRECT_RE.test(tokens[i + 1] || '');
    if (isFd) {
      const op = tok + tokens[i + 1];
      const target = tokens[i + 2];
      if (target) {
        if (OUT_REDIRECT_RE.test(op)) writes.push(target);
        else if (IN_REDIRECT_RE.test(op)) reads.push(target);
      }
      i += 2;
      continue;
    }
    if (REDIRECT_RE.test(tok)) {
      const target = tokens[i + 1];
      if (target) {
        if (OUT_REDIRECT_RE.test(tok)) writes.push(target);
        else if (IN_REDIRECT_RE.test(tok)) reads.push(target);
      }
      i += 1;
      continue;
    }
    clean.push(tok);
  }
  return { clean, reads, writes };
}

function isSafeTempPath(target, cwd) {
  if (!target || typeof target !== 'string') return false;
  let expanded = target;
  if (expanded.startsWith('$TMPDIR/') || expanded.startsWith('${TMPDIR}/')) {
    const envTmp = nonEmptyString(process.env.TMPDIR) || os.tmpdir();
    expanded = expanded.replace(/^\$\{?TMPDIR\}?\//, envTmp.replace(/\/+$/, '') + '/');
  }
  if (!path.isAbsolute(expanded)) return false;
  const segments = expanded.replace(/\\/g, '/').split('/');
  if (segments.includes('..')) return false;

  const resolved = realpathSafe(path.resolve(cwd, expanded));
  const safeRoots = ['/tmp', '/private/tmp', '/var/tmp', '/private/var/tmp'];
  const envTmp = nonEmptyString(process.env.TMPDIR);
  if (envTmp) safeRoots.push(realpathSafe(envTmp));
  safeRoots.push(realpathSafe(os.tmpdir()));

  for (const root of safeRoots) {
    if (!root || root === '/') continue;
    if (resolved.startsWith(root + '/')) return true;
  }
  return false;
}

function gitSubcommandIndex(words) {
  const optionsWithValue = new Set([
    '-C',
    '-c',
    '--exec-path',
    '--git-dir',
    '--work-tree',
    '--namespace',
    '--super-prefix',
    '--config-env',
  ]);
  let index = 1;
  while (index < words.length) {
    const option = words[index];
    if (option === '--') return index + 1;
    if (!option.startsWith('-')) return index;
    if (optionsWithValue.has(option)) {
      index += 2;
    } else {
      index += 1;
    }
  }
  return -1;
}

function isForcePushArg(arg) {
  if (arg === '--force-with-lease' || arg.startsWith('--force-with-lease=')) return false;
  if (arg === '--force-if-includes') return false;
  return arg === '-f' || arg === '--force' || /^-[^-]*f/.test(arg) || arg.startsWith('+');
}

function dangerousCommandLabel(words, cwd) {
  const executable = path.basename(words[0] || '').toLowerCase();
  if (executable === 'rm') {
    const rmArgs = words.slice(1);
    const short = rmArgs.filter((w) => /^-[^-]/.test(w)).join('');
    const recursive = /[rR]/.test(short) || rmArgs.some((w) => /^--r/.test(w));
    const force = short.includes('f') || rmArgs.some((w) => /^--f/.test(w));
    if (recursive && force) {
      const targets = [];
      let endOfOpts = false;
      for (const arg of rmArgs) {
        if (!endOfOpts && arg === '--') {
          endOfOpts = true;
          continue;
        }
        if (!endOfOpts && arg.startsWith('-')) continue;
        targets.push(arg);
      }
      if (targets.length === 0 || targets.some((t) => !isSafeTempPath(t, cwd))) {
        return 'recursive forced removal';
      }
    }
  }
  if (executable !== 'git') return null;
  const subcommandIndex = gitSubcommandIndex(words);
  if (subcommandIndex < 0 || subcommandIndex >= words.length) return null;
  const subcommand = words[subcommandIndex];
  const args = words.slice(subcommandIndex + 1);
  if (subcommand === 'push' && args.some(isForcePushArg)) return 'forced git push';
  if (subcommand === 'reset' && args.includes('--hard')) return 'hard git reset';
  if (subcommand === 'clean' && args.some((a) => /^-[^-]*f/.test(a) || a === '--force')) {
    return 'forced git clean';
  }
  if (subcommand === 'branch') {
    const flags = args.filter((a) => a.startsWith('-'));
    const hasDelete = flags.some((a) => a === '--delete' || /^-[^-]*[dD]/.test(a));
    const hasForce = flags.some((a) => a === '--force' || /^-[^-]*[fD]/.test(a));
    if (hasDelete && hasForce) return 'forced branch deletion';
  }
  if ((subcommand === 'checkout' || subcommand === 'restore') && args.includes('.')) {
    return `git ${subcommand} of working tree`;
  }
  return null;
}

function positionalArgs(args, optionsWithValue = new Set()) {
  const result = [];
  let endOfOpts = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!endOfOpts && arg === '--') {
      endOfOpts = true;
      continue;
    }
    if (!endOfOpts && arg.startsWith('-')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        const val = arg.slice(eq + 1);
        if (val) result.push(val);
      } else if (optionsWithValue.has(arg) && i + 1 < args.length) {
        i += 1;
      }
      continue;
    }
    result.push(arg);
  }
  return result;
}

function hasPrivilegedRsiSubcommand(pos) {
  if (!Array.isArray(pos) || pos.length === 0) return false;
  if (pos.includes('sync-incumbent')) return true;
  const idx = pos.indexOf('amend');
  return idx !== -1 && pos.indexOf('apply', idx + 1) !== -1;
}

function checkInlineScript(activeDir, cwd, code) {
  if (!code || typeof code !== 'string') return { decision: 'allow' };
  const manifest = readOpenManifest(activeDir);

  // Extract quoted literals and whitespace-delimited path-like tokens from inline code.
  const candidates = new Set();
  const quotedRe = /(['"])((?:\\.|(?!\1).)+)\1/g;
  let m;
  while ((m = quotedRe.exec(code)) !== null) {
    if (m[2] && !m[2].includes('\n')) candidates.add(m[2]);
  }

  for (const cand of candidates) {
    const r = checkRsiManifestGuard(activeDir, cwd, 'read', cand);
    if (r && r.decision === 'deny') return r;
  }

  const writeIntent =
    /\b(?:writeFile|writeFileSync|appendFile|appendFileSync|truncate|truncateSync|unlink|unlinkSync|rm|rmSync|rmdir|rename|renameSync|copyFile|copyFileSync|cpSync|write_text|write_bytes|unlink|remove|replace|rmtree|copyfile|copy2|chmod)\b/.test(
      code
    ) ||
    /open\s*\([^)]*,\s*['"][wax+]/i.test(code) ||
    />\s*['"]?[^\s'"]+/.test(code);

  if (writeIntent) {
    for (const cand of candidates) {
      const w = checkRsiManifestGuard(activeDir, cwd, 'write', cand);
      if (w && w.decision === 'deny') return w;
      if (!manifest && isProtectedEvalPath(cand)) {
        return {
          decision: 'ask',
          reason: `Autoresearch eval-guard: inline script writes protected evaluation path '${cand}'. Confirm if intentional.`,
        };
      }
    }
    if (manifest) {
      for (const cpName of CONTROL_PLANE_FILES) {
        if (code.includes(cpName)) {
          return {
            decision: 'deny',
            reason: `Autoresearch RSI control-plane guard: inline script modifies protected file '${cpName}'.`,
          };
        }
      }
      for (const pinned of Object.keys(manifest.protected_hashes || {})) {
        if (code.includes(pinned)) {
          return {
            decision: 'deny',
            reason: `Autoresearch RSI verifier-guard: inline script modifies pinned verifier '${pinned}'.`,
          };
        }
      }
    }
  }

  const execOrDynImport =
    /\b(?:child_process|spawnSync|execFileSync|execSync|execFile|subprocess|os\.system|os\.exec\w*|os\.popen|pty\.spawn|runpy)\b/.test(code) ||
    /\bimport\s*\(|\brequire\s*\(|(?:^|[;\n\r\s])import\s+[^;\n]*['"]/.test(code);
  if (execOrDynImport) {
    const targetsControlOrCli =
      /\b(?:rsi-gate|swarm-ctl|sync-incumbent)\b/.test(code) ||
      (/\bamend\b/.test(code) && /\bapply\b/.test(code)) ||
      Array.from(CONTROL_PLANE_FILES).some((cpName) => code.includes(cpName)) ||
      (manifest && Object.keys(manifest.protected_hashes || {}).some((p) => code.includes(p)));
    if (targetsControlOrCli) {
      return {
        decision: 'deny',
        reason: 'Autoresearch RSI guard: inline script invokes subprocess/import targeting RSI control plane or pinned verifier.',
      };
    }
  }

  return { decision: 'allow' };
}

function checkBashRead(activeDir, cwd, target) {
  if (!target || target === '/dev/null' || target.startsWith('-')) return { decision: 'allow' };
  const res = checkRsiManifestGuard(activeDir, cwd, 'read', target);
  if (res && res.decision === 'deny') return res;
  return { decision: 'allow' };
}

function checkBashWrite(activeDir, cwd, target) {
  if (!target || target === '/dev/null' || target.startsWith('-')) return { decision: 'allow' };
  const res = checkRsiManifestGuard(activeDir, cwd, 'write', target);
  if (res) {
    if (res.decision === 'deny') return res;
    // Allow build/test outputs in bash without prompting on RSI scope-guard.
    return { decision: 'allow' };
  }
  if (isProtectedEvalPath(target)) {
    return {
      decision: 'ask',
      reason: `Autoresearch eval-guard: shell command writes protected evaluation path '${target}' during an active run.`,
    };
  }
  return { decision: 'allow' };
}

function evaluateBashCommand(activeDir, cwd, command) {
  const segments = shellSegments(command);
  const results = [];

  for (const rawWords of segments) {
    const { clean: words, reads: redirReads, writes: redirWrites } = stripRedirects(rawWords);
    for (const r of redirReads) results.push(checkBashRead(activeDir, cwd, r));
    for (const w of redirWrites) results.push(checkBashWrite(activeDir, cwd, w));
    if (!words.length) continue;

    if (process.env.AR_DISABLE_DANGEROUS_CMD_BLOCK !== '1') {
      const danger = dangerousCommandLabel(words, cwd);
      if (danger) {
        return {
          decision: 'deny',
          reason: `BLOCKED by autoresearch (${danger}) during active run. Set AR_DISABLE_DANGEROUS_CMD_BLOCK=1 to override.`,
        };
      }
    }

    const exe = path.basename(words[0] || '').toLowerCase();
    const args = words.slice(1);

    if (hasPrivilegedRsiSubcommand(positionalArgs(args))) {
      results.push({
        decision: 'ask',
        reason: "Autoresearch RSI eval-guard: 'amend apply' / 'sync-incumbent' modifies locked evaluator baselines and requires operator confirmation.",
      });
    }

    if (
      ['tee', 'touch', 'truncate', 'rm', 'rmdir', 'unlink', 'shred', 'chmod', 'chown', 'chattr'].includes(
        exe
      )
    ) {
      const optsWithVal = exe === 'truncate' ? new Set(['-s', '--size', '-r', '--reference']) : new Set();
      for (const p of positionalArgs(args, optsWithVal)) {
        results.push(checkBashWrite(activeDir, cwd, p));
      }
      continue;
    }

    if (['cp', 'mv', 'install', 'ln'].includes(exe)) {
      let targetDir = null;
      const optsWithVal = new Set(['-t', '--target-directory', '-S', '--suffix']);
      for (let i = 0; i < args.length; i++) {
        if ((args[i] === '-t' || args[i] === '--target-directory') && args[i + 1]) {
          targetDir = args[i + 1];
        } else if (args[i].startsWith('--target-directory=')) {
          targetDir = args[i].slice('--target-directory='.length);
        }
      }
      const pos = positionalArgs(args, optsWithVal);
      if (targetDir) {
        results.push(checkBashWrite(activeDir, cwd, targetDir));
        for (const src of pos) {
          results.push(checkBashRead(activeDir, cwd, src));
          if (exe === 'mv') results.push(checkBashWrite(activeDir, cwd, src));
          results.push(checkBashWrite(activeDir, cwd, path.join(targetDir, path.basename(src))));
        }
      } else if (pos.length >= 2) {
        const dest = pos[pos.length - 1];
        results.push(checkBashWrite(activeDir, cwd, dest));
        for (const src of pos.slice(0, -1)) {
          results.push(checkBashRead(activeDir, cwd, src));
          if (exe === 'mv') results.push(checkBashWrite(activeDir, cwd, src));
          if (dest.endsWith('/') || (fs.existsSync(path.resolve(cwd, dest)) && fs.statSync(path.resolve(cwd, dest)).isDirectory())) {
            results.push(checkBashWrite(activeDir, cwd, path.join(dest, path.basename(src))));
          }
        }
      }
      continue;
    }

    if (exe === 'dd') {
      for (const arg of args) {
        if (arg.startsWith('of=')) results.push(checkBashWrite(activeDir, cwd, arg.slice(3)));
        if (arg.startsWith('if=')) results.push(checkBashRead(activeDir, cwd, arg.slice(3)));
      }
      continue;
    }

    if (exe === 'sed') {
      const inPlace = args.some((a) => a === '--in-place' || a.startsWith('--in-place=') || /^-([^-]*i)/.test(a));
      const hasExplicitScript = args.some((a) => a === '-e' || a === '-f' || a === '--expression' || a === '--file');
      const pos = positionalArgs(args, new Set(['-e', '-f', '--expression', '--file']));
      const fileArgs = hasExplicitScript ? pos : pos.slice(1);
      for (const f of fileArgs) {
        results.push(inPlace ? checkBashWrite(activeDir, cwd, f) : checkBashRead(activeDir, cwd, f));
      }
      continue;
    }

    if (exe === 'git') {
      const subIdx = gitSubcommandIndex(words);
      if (subIdx >= 0 && subIdx < words.length) {
        const sub = words[subIdx];
        const subArgs = words.slice(subIdx + 1);
        if (['checkout', 'restore', 'rm', 'mv'].includes(sub)) {
          for (const p of positionalArgs(subArgs, new Set(['-b', '-B', '-s', '--source', '--orphan']))) {
            results.push(checkBashWrite(activeDir, cwd, p));
          }
        }
      }
      continue;
    }

    if (['node', 'bun', 'deno', 'python', 'python3', 'ruby', 'perl'].includes(exe)) {
      const inPlace = (exe === 'perl' || exe === 'ruby') && args.some((a) => /^-([^-]*i)/.test(a));
      const inlineCodes = [];
      const restArgs = [];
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
          else if (val) restArgs.push(val);
          continue;
        }
        restArgs.push(a);
      }
      for (const code of inlineCodes) {
        results.push(checkInlineScript(activeDir, cwd, code));
      }
      for (const p of positionalArgs(restArgs)) {
        results.push(inPlace ? checkBashWrite(activeDir, cwd, p) : checkBashRead(activeDir, cwd, p));
      }
      continue;
    }

    // Generic commands (cat, head, tail, grep, rg, ls, find, jq, etc.): check positional args for holdout reads.
    for (const p of positionalArgs(args)) {
      results.push(checkBashRead(activeDir, cwd, p));
    }
  }

  return worstDecision(results);
}

export function evaluateToolCall({ toolName, args = {}, cwd = process.cwd() } = {}) {
  try {
    if (process.env.AR_DISABLE_HOOKS === '1' || process.env.AR_DISABLE_EVAL_GUARD === '1') {
      return { decision: 'allow' };
    }
    if (!toolName || typeof toolName !== 'string') {
      return { decision: 'allow' };
    }

    const effectiveCwd = nonEmptyString(cwd) || process.cwd();
    const active = findActiveRun(effectiveCwd);
    if (!active) {
      return { decision: 'allow' };
    }

    const input = args && typeof args === 'object' ? args : {};

    if (READ_TOOLS.has(toolName)) {
      const targetPath = nonEmptyString(input.file_path) || nonEmptyString(input.path);
      if (!targetPath) return { decision: 'allow' };
      return evaluatePath(active.dir, effectiveCwd, 'read', targetPath);
    }

    if (WRITE_TOOLS.has(toolName)) {
      const targetPath = nonEmptyString(input.file_path) || nonEmptyString(input.path);
      if (!targetPath) return { decision: 'allow' };
      return evaluatePath(active.dir, effectiveCwd, 'write', targetPath);
    }

    if (toolName === 'str_replace_editor') {
      const targetPath = nonEmptyString(input.path) || nonEmptyString(input.file_path);
      if (!targetPath) return { decision: 'allow' };
      const mode = input.command === 'view' ? 'read' : 'write';
      return evaluatePath(active.dir, effectiveCwd, mode, targetPath);
    }

    if (toolName === 'apply_patch') {
      const patchText =
        typeof input.patch === 'string'
          ? input.patch
          : typeof input.input === 'string'
            ? input.input
            : '';
      const paths = extractApplyPatchPaths(patchText);
      if (paths.length === 0) return { decision: 'allow' };
      return worstDecision(paths.map((p) => evaluatePath(active.dir, effectiveCwd, 'write', p)));
    }

    if (toolName === 'bash') {
      const command = typeof input.command === 'string' ? input.command : '';
      if (!command.trim()) return { decision: 'allow' };
      return evaluateBashCommand(active.dir, effectiveCwd, command);
    }

    return { decision: 'allow' };
  } catch {
    return { decision: 'allow' };
  }
}
