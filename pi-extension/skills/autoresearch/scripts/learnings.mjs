#!/usr/bin/env node

// Cross-session knowledge compounding helper for autoresearch/LEARNINGS.md.
//
// Usage:
//   node scripts/learnings.mjs query <learnings.md> [--query <text>] [--scope <glob>] [--max-tokens 800] [--limit 5]
//   node scripts/learnings.mjs append <learnings.md> --type <VALIDATED|DEAD_END|DECISION|CORRECTION> --source <run-dir> --summary <text> [--scope <glob>] [--resolve-origin]
//   node scripts/learnings.mjs supersede <learnings.md> --id <L-xxx> --by <L-yyy> [--resolve-origin]
//   node scripts/learnings.mjs consolidate <learnings.md> [--apply] [--resolve-origin]
//   node scripts/learnings.mjs playbook <playbook.md> --category <PROBE|BASELINE|SEARCH|TRAP> --source <run-dir> --summary <text> [--scope <glob>] [--pin] [--prune] [--max-lines 80] [--resolve-origin]

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const VALID_TYPES = new Set(['VALIDATED', 'DEAD_END', 'DECISION', 'CORRECTION']);
const PINNED_TYPES = new Set(['CORRECTION', 'DEAD_END']);
const PLAYBOOK_CATEGORIES = new Set(['PROBE', 'BASELINE', 'SEARCH', 'TRAP']);
const BOOLEAN_FLAGS = new Set(['resolve-origin', 'apply', 'pin', 'prune', 'pretty', 'help']);
const STALE_LOCK_MS = 30_000;
const LOCK_TIMEOUT_MS = 45_000;
const DEFAULT_MAX_TOKENS = 800;
const DEFAULT_PLAYBOOK_MAX_LINES = 80;

const LINE_RE = /^-\s+\[(\d{4}-\d{2}-\d{2})\](?:\s+\[(L-\d+)\])?\s+\[(VALIDATED|DEAD_END|DECISION|CORRECTION)\](?:\s+\[scope:([^\s\]]+)\])?\s+\(([^)]+)\)\s+(.+)$/;
const PLAYBOOK_LINE_RE = /^-\s+\[(\d{4}-\d{2}-\d{2})\]\s+\[(PROBE|BASELINE|SEARCH|TRAP)\](?:\s+\[PIN\])?(?:\s+\[scope:([^\s\]]+)\])?\s+\(([^)]+)\)\s+(.+)$/;
const PLAYBOOK_PIN_RE = /^-\s+\[\d{4}-\d{2}-\d{2}\]\s+\[(?:PROBE|BASELINE|SEARCH|TRAP)\]\s+\[PIN\](?:\s|$)/;
const SUPERSEDED_RE = /\s*\[superseded_by:(L-\d+)\]\s*$/;
const NEXT_ID_RE = /<!--\s*next_id:\s*(\d+)\s*-->/;

function usage() {
  console.error(
    'Usage:\n' +
    '  learnings.mjs query <learnings.md> [--query <text>] [--scope <glob>] [--max-tokens 800] [--limit <N>] [--pretty]\n' +
    '  learnings.mjs append <learnings.md> --type <VALIDATED|DEAD_END|DECISION|CORRECTION> --source <run-dir> --summary <text> [--scope <glob>] [--resolve-origin] [--pretty]\n' +
    '  learnings.mjs supersede <learnings.md> --id <L-xxx> --by <L-yyy> [--resolve-origin] [--pretty]\n' +
    '  learnings.mjs consolidate <learnings.md> [--apply] [--resolve-origin] [--pretty]\n' +
    '  learnings.mjs playbook <playbook.md> --category <PROBE|BASELINE|SEARCH|TRAP> --source <run-dir> --summary <text> [--scope <glob>] [--pin] [--prune] [--max-lines 80] [--resolve-origin] [--pretty]'
  );
  process.exit(2);
}

function emitJson(obj, flags) {
  const pretty = Boolean(flags && flags.pretty) || process.env.AR_PRETTY_JSON === '1';
  process.stdout.write(JSON.stringify(obj, null, pretty ? 2 : undefined) + '\n');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseFlags(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const tok = args[i];
    if (!tok.startsWith('--')) {
      positional.push(tok);
      continue;
    }
    const eq = tok.indexOf('=');
    if (eq !== -1) {
      const key = tok.slice(2, eq);
      const raw = tok.slice(eq + 1);
      flags[key] = BOOLEAN_FLAGS.has(key) ? (raw === 'true' || raw === '1') : raw;
      continue;
    }
    const key = tok.slice(2);
    if (BOOLEAN_FLAGS.has(key)) {
      flags[key] = true;
      continue;
    }
    if (i + 1 >= args.length) {
      throw new Error(`Missing value for flag --${key}`);
    }
    flags[key] = args[++i];
  }
  return { flags, positional };
}

function realpathSafe(targetPath) {
  const abs = path.resolve(targetPath);
  try {
    return fs.realpathSync(abs);
  } catch {
    const missing = [];
    let cur = abs;
    while (true) {
      const parent = path.dirname(cur);
      if (parent === cur) break;
      missing.unshift(path.basename(cur));
      cur = parent;
      try {
        return path.join(fs.realpathSync(cur), ...missing);
      } catch {
        // Keep walking up until an existing ancestor is found.
      }
    }
    return abs;
  }
}

function existingAncestor(dirPath) {
  let cur = path.resolve(dirPath);
  while (!fs.existsSync(cur)) {
    const parent = path.dirname(cur);
    if (parent === cur) return null;
    cur = parent;
  }
  return cur;
}

function resolveOriginLearningsPath(filePath, targetRelPath = 'autoresearch/LEARNINGS.md') {
  if (targetRelPath === false) return filePath;
  const relPath =
    typeof targetRelPath === 'string' && targetRelPath.trim()
      ? targetRelPath.trim()
      : 'autoresearch/LEARNINGS.md';
  const relParts = relPath.split('/').filter(Boolean);

  const absTarget = path.resolve(filePath);
  const startCwd = existingAncestor(path.dirname(absTarget));
  if (!startCwd) return filePath;

  const topRes = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: startCwd,
    encoding: 'utf8',
  });
  if (topRes.status !== 0) return filePath;
  const gitTopLevel = topRes.stdout.trim();
  if (!gitTopLevel) return filePath;

  const expectedWorktreeTarget = path.join(gitTopLevel, ...relParts);
  if (realpathSafe(absTarget) !== realpathSafe(expectedWorktreeTarget)) {
    return filePath;
  }

  const gitDirRes = spawnSync('git', ['rev-parse', '--git-dir'], {
    cwd: gitTopLevel,
    encoding: 'utf8',
  });
  const commonDirRes = spawnSync('git', ['rev-parse', '--git-common-dir'], {
    cwd: gitTopLevel,
    encoding: 'utf8',
  });
  if (gitDirRes.status !== 0 || commonDirRes.status !== 0) return filePath;

  const gitDirAbs = realpathSafe(path.resolve(gitTopLevel, gitDirRes.stdout.trim()));
  const commonDirAbs = realpathSafe(path.resolve(gitTopLevel, commonDirRes.stdout.trim()));
  if (gitDirAbs === commonDirAbs) {
    return filePath;
  }

  const originRepoRoot = realpathSafe(path.dirname(commonDirAbs));
  return path.join(originRepoRoot, ...relParts);
}

function lockFilePathFor(targetPath) {
  const canonical = realpathSafe(targetPath);
  const hash = crypto.createHash('sha256').update(canonical).digest('hex');
  return path.join(os.tmpdir(), `ar-learnings-${hash}.lock`);
}

function isLockStale(lockPath) {
  try {
    const stat = fs.statSync(lockPath);
    if (Date.now() - stat.mtimeMs > STALE_LOCK_MS) {
      return true;
    }
    try {
      const payload = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
      if (payload && Number.isFinite(payload.timestamp) && Date.now() - payload.timestamp > STALE_LOCK_MS) {
        return true;
      }
    } catch {
      // Ignore malformed payload while mtime is still fresh.
    }
    return false;
  } catch (err) {
    if (err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

async function withLock(targetPath, fn) {
  const lockPath = lockFilePathFor(targetPath);
  const token = `${process.pid}-${crypto.randomUUID()}`;
  const startMs = Date.now();
  let attempt = 0;

  while (true) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      try {
        const now = Date.now();
        fs.writeFileSync(
          fd,
          JSON.stringify({
            pid: process.pid,
            token,
            timestamp: now,
            acquired_at: new Date(now).toISOString(),
          }) + '\n',
          'utf8'
        );
      } finally {
        fs.closeSync(fd);
      }
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;

      const stale = isLockStale(lockPath);
      if (stale === null) {
        continue;
      }
      if (stale) {
        try {
          fs.unlinkSync(lockPath);
        } catch (unlinkErr) {
          if (unlinkErr.code !== 'ENOENT') throw unlinkErr;
        }
        continue;
      }

      if (Date.now() - startMs > LOCK_TIMEOUT_MS) {
        throw new Error(`Timed out waiting for lock ${lockPath}`);
      }

      const baseDelay = Math.min(100, 10 * Math.pow(1.35, attempt));
      const jitter = Math.random() * 15;
      attempt += 1;
      await sleep(baseDelay + jitter);
    }
  }

  try {
    return await fn();
  } finally {
    try {
      const raw = fs.readFileSync(lockPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && parsed.token === token) {
        fs.unlinkSync(lockPath);
      }
    } catch {
      // Ignore if lock was already removed or replaced.
    }
  }
}

function writeAtomic(filePath, content) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.tmp-${process.pid}-${crypto.randomUUID()}`);
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup error.
    }
    throw err;
  }
}

function parseEntries(content) {
  const lines = content.split(/\r?\n/);
  const entries = [];
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    const m = trimmed.match(LINE_RE);
    if (!m) return;

    const rawSummary = m[6].trim();
    const supMatch = rawSummary.match(SUPERSEDED_RE);
    const supersededBy = supMatch ? supMatch[1] : null;
    const summary = supMatch ? rawSummary.slice(0, supMatch.index).trim() : rawSummary;

    entries.push({
      line: trimmed,
      date: m[1],
      id: m[2] || null,
      type: m[3],
      scope: m[4] || '*',
      source: m[5],
      summary,
      superseded_by: supersededBy,
      order: idx,
    });
  });
  return entries;
}

function parseNumericId(id) {
  if (!id) return 0;
  const m = String(id).match(/^L-(\d+)$/);
  return m ? Number(m[1]) : 0;
}

function formatId(n) {
  return `L-${String(n).padStart(3, '0')}`;
}

function computeNextId(content, entries) {
  let maxExisting = 0;
  for (const e of entries) {
    const n = parseNumericId(e.id);
    if (n > maxExisting) maxExisting = n;
  }
  const headerMatch = content.match(NEXT_ID_RE);
  if (headerMatch) {
    const declared = Number(headerMatch[1]);
    return Math.max(declared, maxExisting + 1, entries.length + 1);
  }
  return Math.max(maxExisting, entries.length) + 1;
}

function upsertNextIdHeader(content, nextId) {
  const comment = `<!-- next_id: ${nextId} -->`;
  if (NEXT_ID_RE.test(content)) {
    return content.replace(NEXT_ID_RE, comment);
  }
  const lines = content.split(/\r?\n/);
  if (lines.length > 0 && lines[0].startsWith('#')) {
    lines.splice(1, 0, comment);
    return lines.join('\n');
  }
  return `${comment}\n${content}`;
}

function normalizeSummary(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function normalizeScope(scope) {
  if (scope === undefined || scope === null) return '*';
  const str = String(scope).trim();
  return str === '' ? '*' : str;
}

function validateScopeFlag(rawScope) {
  if (rawScope === undefined) return '*';
  if (typeof rawScope !== 'string') {
    throw new Error('Invalid --scope value');
  }
  if (rawScope === '' || /[\s\]]/.test(rawScope)) {
    throw new Error(`Invalid --scope "${rawScope}": scope must be non-empty and cannot contain whitespace or "]"`);
  }
  return rawScope;
}

function estimateTokens(text) {
  const str = String(text || '');
  const cjkMatches = str.match(/[\u4e00-\u9fff]/g);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const otherCount = str.length - cjkCount;
  return Math.ceil(cjkCount * 1.5 + otherCount * 0.25);
}

function globToRegex(glob) {
  const norm = String(glob || '*').trim().replace(/^\.\//, '');
  let re = '^';
  for (let i = 0; i < norm.length; i++) {
    const ch = norm[i];
    if (ch === '*') {
      if (norm[i + 1] === '*') {
        if (norm[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else if ('.+^${}()|[]\\'.includes(ch)) {
      re += '\\' + ch;
    } else {
      re += ch;
    }
  }
  re += '$';
  return new RegExp(re);
}

function singleGlobMatches(pattern, target) {
  const p = normalizeScope(pattern).replace(/^\.\//, '');
  const t = normalizeScope(target).replace(/^\.\//, '');
  if (p === '*' || p === '**') return true;
  if (p === t) return true;
  if (!p.includes('*') && !p.includes('?')) {
    const pDir = p.endsWith('/') ? p : `${p}/`;
    if (t.startsWith(pDir)) return true;
  }
  return globToRegex(p).test(t);
}

/**
 * Returns specificity tier for how well `entryScope` matches `activeScope`:
 *   3 = exact match (non-wildcard)
 *   2 = specific glob/prefix overlap (non-wildcard)
 *   1 = wildcard '*' match
 *   0 = no match
 */
function scopeMatchTier(entryScope, activeScope) {
  const es = normalizeScope(entryScope).replace(/^\.\//, '');
  const as = normalizeScope(activeScope).replace(/^\.\//, '');
  if (es === '*') return 1;
  if (as === '*') return 0;
  if (es === as) return 3;
  if (singleGlobMatches(es, as) || singleGlobMatches(as, es)) return 2;
  return 0;
}

function tokenizeList(text) {
  const normalized = String(text || '').toLowerCase();
  const latin = normalized.match(/[a-z0-9_.-]{2,}/g) || [];
  const cjkChars = normalized.match(/[\u4e00-\u9fff]/g) || [];
  const cjkBigrams = [];
  for (let i = 0; i < cjkChars.length - 1; i++) {
    cjkBigrams.push(cjkChars[i] + cjkChars[i + 1]);
  }
  return [...latin, ...cjkChars, ...cjkBigrams];
}

function compareRecencyDesc(a, b) {
  if (a.date !== b.date) return a.date > b.date ? -1 : 1;
  return b.order - a.order;
}

function computeBm25Scores(entries, queryText) {
  const scores = new Map();
  const qTokens = Array.from(new Set(tokenizeList(queryText)));
  if (qTokens.length === 0 || entries.length === 0) {
    for (const e of entries) scores.set(e.order, 0);
    return scores;
  }

  const N = entries.length;
  const docTokenCounts = new Map();
  const docLengths = new Map();
  const df = new Map();
  let totalLen = 0;

  for (const e of entries) {
    const tokens = tokenizeList(`${e.type} ${e.scope} ${e.source} ${e.summary}`);
    const counts = new Map();
    for (const tok of tokens) {
      counts.set(tok, (counts.get(tok) || 0) + 1);
    }
    docTokenCounts.set(e.order, counts);
    docLengths.set(e.order, tokens.length);
    totalLen += tokens.length;

    for (const qt of qTokens) {
      if (counts.has(qt)) {
        df.set(qt, (df.get(qt) || 0) + 1);
      }
    }
  }

  const avgdl = totalLen / N || 1;
  const k1 = 1.2;
  const b = 0.75;

  for (const e of entries) {
    const counts = docTokenCounts.get(e.order);
    const dl = docLengths.get(e.order) || 0;
    let bm25 = 0;
    for (const qt of qTokens) {
      const tf = counts.get(qt) || 0;
      if (tf === 0) continue;
      const docFreq = df.get(qt) || 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const denom = tf + k1 * (1 - b + b * (dl / avgdl));
      bm25 += idf * ((tf * (k1 + 1)) / (denom || 1));
    }
    scores.set(e.order, bm25);
  }

  return scores;
}

function queryLearnings(filePath, flags) {
  const hasLimit = flags.limit !== undefined;
  const limit = hasLimit ? Number(flags.limit) : Infinity;
  if (hasLimit && (!Number.isInteger(limit) || limit < 1)) {
    throw new Error(`Invalid --limit: ${flags.limit}`);
  }

  const maxTokens = flags['max-tokens'] !== undefined ? Number(flags['max-tokens']) : DEFAULT_MAX_TOKENS;
  if (!Number.isInteger(maxTokens) || maxTokens < 1) {
    throw new Error(`Invalid --max-tokens: ${flags['max-tokens']}`);
  }

  const hasScope = flags.scope !== undefined;
  const activeScope = hasScope ? validateScopeFlag(flags.scope) : null;

  if (!fs.existsSync(filePath)) {
    emitJson({
      total: 0,
      matched: 0,
      pinned_tokens: 0,
      total_tokens_est: 0,
      superseded_filtered: 0,
      entries: [],
      message: 'No learnings recorded yet.',
    }, flags);
    return;
  }

  const allEntries = parseEntries(fs.readFileSync(filePath, 'utf8'));
  const activeEntries = allEntries.filter((e) => !e.superseded_by);
  const supersededFiltered = allEntries.length - activeEntries.length;

  const q = typeof flags.query === 'string' ? flags.query.trim() : '';
  const pinBudget = Math.floor(maxTokens * 0.4);
  const selected = [];
  const selectedOrders = new Set();
  let pinnedTokens = 0;
  let totalTokensEst = 0;

  // Hard-pin matching [CORRECTION] and [DEAD_END] entries when scope is active or no query narrows ranking.
  const shouldPin = hasScope || !q;
  if (shouldPin) {
    const scopeForPin = hasScope ? activeScope : '*';
    const pinCandidates = activeEntries
      .filter((e) => PINNED_TYPES.has(e.type))
      .map((e) => ({ entry: e, tier: scopeMatchTier(e.scope, scopeForPin) }))
      .filter((item) => item.tier > 0)
      .sort((a, b) => (b.tier - a.tier) || compareRecencyDesc(a.entry, b.entry));

    for (const { entry, tier } of pinCandidates) {
      if (selected.length >= limit) break;
      const tok = estimateTokens(entry.line);
      if (pinnedTokens + tok > pinBudget || totalTokensEst + tok > maxTokens) {
        continue;
      }
      const { order, ...rest } = entry;
      selected.push({
        ...rest,
        pinned: true,
        scope_tier: tier,
        tokens_est: tok,
        score: tier,
      });
      selectedOrders.add(order);
      pinnedTokens += tok;
      totalTokensEst += tok;
    }
  }

  // Fill remaining budget via pure-JS BM25 + scope match bonus + recency tie-break.
  const remainingPool = activeEntries.filter((e) => !selectedOrders.has(e.order));
  const bm25Scores = computeBm25Scores(remainingPool, q);
  const SCOPE_BONUS = { 3: 1.5, 2: 0.75, 1: 0.2, 0: 0 };

  const rankedRemaining = remainingPool
    .map((entry) => {
      const tier = hasScope ? scopeMatchTier(entry.scope, activeScope) : 0;
      const bm25 = bm25Scores.get(entry.order) || 0;
      const bonus = hasScope ? (SCOPE_BONUS[tier] || 0) : 0;
      const score = Number((bm25 + bonus).toFixed(6));
      return { entry, tier, score };
    })
    .sort((a, b) => (b.score - a.score) || compareRecencyDesc(a.entry, b.entry));

  for (const { entry, tier, score } of rankedRemaining) {
    if (selected.length >= limit) break;
    const tok = estimateTokens(entry.line);
    if (totalTokensEst + tok > maxTokens) {
      continue;
    }
    const { order, ...rest } = entry;
    selected.push({
      ...rest,
      pinned: false,
      scope_tier: tier,
      tokens_est: tok,
      score,
    });
    totalTokensEst += tok;
  }

  emitJson({
    total: allEntries.length,
    matched: selected.length,
    pinned_tokens: pinnedTokens,
    total_tokens_est: totalTokensEst,
    superseded_filtered: supersededFiltered,
    entries: selected,
  }, flags);
}

async function appendLearning(filePath, flags) {
  const type = String(flags.type || '').toUpperCase();
  const source = String(flags.source || '').trim();
  const summary = String(flags.summary || '').replace(/\r?\n/g, ' ').trim();
  const scope = validateScopeFlag(flags.scope);

  if (!VALID_TYPES.has(type)) {
    throw new Error(`Invalid --type "${flags.type}"; expected VALIDATED | DEAD_END | DECISION | CORRECTION`);
  }
  if (!source) {
    throw new Error('Missing required --source');
  }
  if (!summary) {
    throw new Error('Missing required --summary');
  }

  const targetPath = flags['resolve-origin'] ? resolveOriginLearningsPath(filePath) : filePath;

  await withLock(targetPath, () => {
    const dir = path.dirname(targetPath);
    fs.mkdirSync(dir, { recursive: true });

    let existingContent = '';
    if (fs.existsSync(targetPath)) {
      existingContent = fs.readFileSync(targetPath, 'utf8');
    } else {
      existingContent = '# Autoresearch Learnings\n<!-- next_id: 1 -->\n\nCurated cross-session validated insights, dead-ends, decisions, and corrections.\n\n';
    }

    const entries = parseEntries(existingContent);
    const norm = normalizeSummary(summary);
    const dup = entries.find(
      (e) =>
        !e.superseded_by &&
        e.type === type &&
        normalizeScope(e.scope) === scope &&
        normalizeSummary(e.summary) === norm
    );
    if (dup) {
      emitJson({
        status: 'duplicate',
        total: entries.length,
        consolidation_recommended: entries.length > 100,
        file: targetPath,
        entry: dup.line,
      }, flags);
      return;
    }

    const assignedNum = computeNextId(existingContent, entries);
    const assignedId = formatId(assignedNum);
    const nextId = assignedNum + 1;

    const today = new Date().toISOString().slice(0, 10);
    const scopePart = scope !== '*' ? ` [scope:${scope}]` : '';
    const newLine = `- [${today}] [${assignedId}] [${type}]${scopePart} (${source}) ${summary}`;

    let updated = upsertNextIdHeader(existingContent, nextId);
    if (!updated.endsWith('\n')) updated += '\n';
    updated += newLine + '\n';
    writeAtomic(targetPath, updated);

    const newTotal = entries.length + 1;
    emitJson({
      status: 'appended',
      id: assignedId,
      next_id: nextId,
      total: newTotal,
      consolidation_recommended: newTotal > 100,
      file: targetPath,
      entry: newLine,
    }, flags);
  });
}

async function supersedeLearning(filePath, flags) {
  const targetId = String(flags.id || '').trim();
  const byId = String(flags.by || '').trim();

  if (!/^L-\d+$/.test(targetId)) {
    throw new Error(`Invalid or missing --id "${flags.id}"; expected L-xxx`);
  }
  if (!/^L-\d+$/.test(byId)) {
    throw new Error(`Invalid or missing --by "${flags.by}"; expected L-xxx`);
  }
  if (targetId === byId) {
    throw new Error(`Cannot supersede entry ${targetId} by itself`);
  }

  const targetPath = flags['resolve-origin'] ? resolveOriginLearningsPath(filePath) : filePath;

  await withLock(targetPath, () => {
    if (!fs.existsSync(targetPath)) {
      throw new Error(`Learnings file not found: ${targetPath}`);
    }
    const content = fs.readFileSync(targetPath, 'utf8');
    const entries = parseEntries(content);
    const target = entries.find((e) => e.id === targetId);
    if (!target) {
      throw new Error(`Entry ${targetId} not found in ${targetPath}`);
    }
    const replacement = entries.find((e) => e.id === byId);
    if (!replacement) {
      throw new Error(`Superseding entry ${byId} not found in ${targetPath}`);
    }

    if (target.superseded_by === byId) {
      emitJson({
        status: 'already_superseded',
        id: targetId,
        superseded_by: byId,
        file: targetPath,
        entry: target.line,
      }, flags);
      return;
    }
    if (target.superseded_by) {
      throw new Error(`Entry ${targetId} is already superseded by ${target.superseded_by}`);
    }

    const lines = content.split(/\r?\n/);
    const origLine = lines[target.order].replace(/\s+$/, '');
    const updatedLine = `${origLine} [superseded_by:${byId}]`;
    lines[target.order] = updatedLine;
    const trailingNewline = content.endsWith('\n') ? '\n' : '';
    const body = lines.join('\n');
    writeAtomic(targetPath, body.endsWith('\n') ? body : body + trailingNewline);

    emitJson({
      status: 'superseded',
      id: targetId,
      superseded_by: byId,
      file: targetPath,
      entry: updatedLine.trim(),
    }, flags);
  });
}

function planConsolidation(content) {
  const allEntries = parseEntries(content);
  const preservedNextId = computeNextId(content, allEntries);

  const supersededEntries = [];
  const activeEntries = [];
  for (const e of allEntries) {
    if (e.superseded_by) {
      supersededEntries.push(e);
    } else {
      activeEntries.push(e);
    }
  }

  // Keep the newest entry per (type, scope, normalizeSummary(summary)).
  const latestByKey = new Map();
  for (const e of activeEntries) {
    const key = `${e.type}\0${normalizeScope(e.scope)}\0${normalizeSummary(e.summary)}`;
    latestByKey.set(key, e);
  }

  const keptEntries = [];
  const foldedDuplicates = [];
  for (const e of activeEntries) {
    const key = `${e.type}\0${normalizeScope(e.scope)}\0${normalizeSummary(e.summary)}`;
    if (latestByKey.get(key) === e) {
      keptEntries.push(e);
    } else {
      foldedDuplicates.push(e);
    }
  }

  const removeOrders = new Set([
    ...supersededEntries.map((e) => e.order),
    ...foldedDuplicates.map((e) => e.order),
  ]);

  return {
    allEntries,
    keptEntries,
    foldedDuplicates,
    supersededEntries,
    removeOrders,
    preservedNextId,
  };
}

async function consolidateLearnings(filePath, flags) {
  const apply = Boolean(flags.apply);
  const targetPath = flags['resolve-origin'] ? resolveOriginLearningsPath(filePath) : filePath;
  const archivePath = path.join(path.dirname(targetPath), 'LEARNINGS-archive.md');

  if (!apply) {
    if (!fs.existsSync(targetPath)) {
      emitJson({
        status: 'dry_run',
        applied: false,
        file: targetPath,
        archive_file: archivePath,
        total: 0,
        kept: 0,
        duplicates_folded: 0,
        superseded_archived: 0,
        next_id: 1,
        folded_entries: [],
        archived_entries: [],
      }, flags);
      return;
    }
    const plan = planConsolidation(fs.readFileSync(targetPath, 'utf8'));
    emitJson({
      status: 'dry_run',
      applied: false,
      file: targetPath,
      archive_file: archivePath,
      total: plan.allEntries.length,
      kept: plan.keptEntries.length,
      duplicates_folded: plan.foldedDuplicates.length,
      superseded_archived: plan.supersededEntries.length,
      next_id: plan.preservedNextId,
      folded_entries: plan.foldedDuplicates.map((e) => e.line),
      archived_entries: plan.supersededEntries.map((e) => e.line),
    }, flags);
    return;
  }

  await withLock(targetPath, () => {
    if (!fs.existsSync(targetPath)) {
      emitJson({
        status: 'consolidated',
        applied: true,
        file: targetPath,
        archive_file: archivePath,
        total: 0,
        kept: 0,
        duplicates_folded: 0,
        superseded_archived: 0,
        next_id: 1,
        folded_entries: [],
        archived_entries: [],
      }, flags);
      return;
    }

    const content = fs.readFileSync(targetPath, 'utf8');
    const plan = planConsolidation(content);

    if (plan.supersededEntries.length > 0) {
      let archiveContent = '';
      if (fs.existsSync(archivePath)) {
        archiveContent = fs.readFileSync(archivePath, 'utf8');
      } else {
        archiveContent = '# Autoresearch Learnings Archive\n\nArchived superseded entries.\n\n';
      }
      if (!archiveContent.endsWith('\n')) archiveContent += '\n';
      archiveContent += plan.supersededEntries.map((e) => e.line).join('\n') + '\n';
      writeAtomic(archivePath, archiveContent);
    }

    const rawLines = content.split(/\r?\n/);
    const filteredLines = rawLines.filter((_, idx) => !plan.removeOrders.has(idx));
    let newContent = filteredLines.join('\n');
    newContent = upsertNextIdHeader(newContent, plan.preservedNextId);
    if (!newContent.endsWith('\n')) newContent += '\n';
    writeAtomic(targetPath, newContent);

    emitJson({
      status: 'consolidated',
      applied: true,
      file: targetPath,
      archive_file: archivePath,
      total: plan.allEntries.length,
      kept: plan.keptEntries.length,
      duplicates_folded: plan.foldedDuplicates.length,
      superseded_archived: plan.supersededEntries.length,
      next_id: plan.preservedNextId,
      folded_entries: plan.foldedDuplicates.map((e) => e.line),
      archived_entries: plan.supersededEntries.map((e) => e.line),
    }, flags);
  });
}

function parsePlaybookEntries(content) {
  const lines = content.split(/\r?\n/);
  const entries = [];
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    const m = trimmed.match(PLAYBOOK_LINE_RE);
    if (!m) return;
    entries.push({
      line: trimmed,
      date: m[1],
      category: m[2],
      pinned: PLAYBOOK_PIN_RE.test(trimmed),
      scope: m[3] || '*',
      source: m[4],
      summary: m[5].trim(),
      order: idx,
    });
  });
  return entries;
}

function splitContentLines(content) {
  if (!content) return [];
  const normalized = content.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (normalized.endsWith('\n')) lines.pop();
  return lines;
}

async function appendPlaybook(filePath, flags) {
  const category = String(flags.category || '').trim().toUpperCase();
  if (category === 'DEAD_END') {
    throw new Error(
      'Invalid --category "DEAD_END": keep [DEAD_END] entries in LEARNINGS.md via "learnings.mjs append --type DEAD_END"; playbook only accepts PROBE | BASELINE | SEARCH | TRAP'
    );
  }
  if (!PLAYBOOK_CATEGORIES.has(category)) {
    throw new Error(
      `Invalid --category "${flags.category || ''}"; expected PROBE | BASELINE | SEARCH | TRAP`
    );
  }

  const source = String(flags.source || '').trim();
  const summary = String(flags.summary || '').replace(/\r?\n/g, ' ').trim();
  const scope = validateScopeFlag(flags.scope);
  const pin = Boolean(flags.pin);
  const prune = Boolean(flags.prune);
  const maxLines =
    flags['max-lines'] !== undefined ? Number(flags['max-lines']) : DEFAULT_PLAYBOOK_MAX_LINES;

  if (!source) {
    throw new Error('Missing required --source');
  }
  if (!summary) {
    throw new Error('Missing required --summary');
  }
  if (!Number.isInteger(maxLines) || maxLines < 1) {
    throw new Error(`Invalid --max-lines: ${flags['max-lines']}`);
  }

  const targetPath = flags['resolve-origin']
    ? resolveOriginLearningsPath(filePath, 'autoresearch/playbook.md')
    : filePath;

  await withLock(targetPath, () => {
    const fileExists = fs.existsSync(targetPath);
    const existingContent = fileExists
      ? fs.readFileSync(targetPath, 'utf8')
      : '# Autoresearch Playbook\n\n';

    const existingEntries = parsePlaybookEntries(existingContent);
    const baseLines =
      existingContent.length > 0
        ? splitContentLines(existingContent)
        : ['# Autoresearch Playbook', ''];
    const currentLines = fileExists && existingContent.length > 0 ? baseLines.length : 0;

    const norm = normalizeSummary(summary);
    const dup = existingEntries.find(
      (e) =>
        e.category === category &&
        normalizeScope(e.scope) === scope &&
        normalizeSummary(e.summary) === norm
    );
    if (dup) {
      emitJson({
        ok: true,
        status: 'duplicate',
        written: false,
        file: targetPath,
        entry: dup.line,
        total: existingEntries.length,
        current_lines: currentLines,
        max_lines: maxLines,
      }, flags);
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const pinPart = pin ? ' [PIN]' : '';
    const scopePart = scope !== '*' ? ` [scope:${scope}]` : '';
    const newLine = `- [${today}] [${category}]${pinPart}${scopePart} (${source}) ${summary}`;

    const projectedLines = baseLines.length + 1;
    if (projectedLines > maxLines && !prune) {
      emitJson({
        ok: true,
        status: 'cap_exceeded',
        written: false,
        file: targetPath,
        current_lines: currentLines,
        projected_lines: projectedLines,
        max_lines: maxLines,
      }, flags);
      return;
    }

    const removeOrders = new Set();
    const evicted = [];
    if (projectedLines > maxLines && prune) {
      const evictable = existingEntries.filter((e) => !e.pinned);
      for (const candidate of evictable) {
        if (baseLines.length - removeOrders.size + 1 <= maxLines) break;
        removeOrders.add(candidate.order);
        evicted.push(candidate.line);
      }
      const postPruneLines = baseLines.length - removeOrders.size + 1;
      if (postPruneLines > maxLines) {
        emitJson({
          ok: true,
          status: existingEntries.length > 0 ? 'cap_exceeded_all_pinned' : 'cap_exceeded',
          written: false,
          file: targetPath,
          current_lines: currentLines,
          projected_lines: postPruneLines,
          max_lines: maxLines,
          pinned_count: existingEntries.filter((e) => e.pinned).length,
        }, flags);
        return;
      }
    }

    const updatedLines = baseLines.filter((_, idx) => !removeOrders.has(idx));
    updatedLines.push(newLine);
    writeAtomic(targetPath, updatedLines.join('\n') + '\n');

    emitJson({
      ok: true,
      status: 'appended',
      written: true,
      file: targetPath,
      entry: newLine,
      total: existingEntries.length - evicted.length + 1,
      pinned: pin,
      current_lines: updatedLines.length,
      max_lines: maxLines,
      evicted_count: evicted.length,
      evicted,
    }, flags);
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 2 || args[0] === '--help' || args[0] === '-h') usage();
  const cmd = args[0];
  const { flags, positional } = parseFlags(args.slice(1));
  if (flags.help) usage();
  if (positional.length !== 1) usage();
  const filePath = positional[0];

  if (cmd === 'query') {
    queryLearnings(filePath, flags);
  } else if (cmd === 'append') {
    await appendLearning(filePath, flags);
  } else if (cmd === 'supersede') {
    await supersedeLearning(filePath, flags);
  } else if (cmd === 'consolidate') {
    await consolidateLearnings(filePath, flags);
  } else if (cmd === 'playbook') {
    await appendPlaybook(filePath, flags);
  } else {
    usage();
  }
}

main().catch((err) => {
  console.error(`ERROR: ${err.message}`);
  process.exit(2);
});
