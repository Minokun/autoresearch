#!/usr/bin/env node

// Deterministic RSI (Recursive Self-Improvement) control-plane CLI for autoresearch.
// Enforces scope whitelist, SHA256 verifier immutability, Verify -> Confirm -> Guard
// gating, Diagnostics JSON extraction, Self-Improvement Memory (SIM/CRSI),
// atomic git commit/rollback, and promotion brief.
//
// Usage:
//   rsi-gate.mjs init --run-dir <dir> --goal <text> --scope <glob> --metric <name> --verify <cmd> [options]
//   rsi-gate.mjs check-scope --manifest <path>
//   rsi-gate.mjs rollback --manifest <path>
//   rsi-gate.mjs evaluate --manifest <path> [--baseline | --iteration <N>] [--description <text>] [SIM options]
//   rsi-gate.mjs sim <show|merge|consolidate|publish> --manifest <path> [options]
//   rsi-gate.mjs critic-packet --manifest <path> [--max-diff-chars 40000] [--max-verifier-chars 8000] [--max-sim-chars 12000]
//   rsi-gate.mjs brief --manifest <path> [--critic <path>] [--out <path>]

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

function die(msg, code = 2) {
  console.error(`rsi-gate error: ${msg}`);
  process.exit(code);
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

function toPosix(p) {
  return String(p || '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+$/, '');
}

function isTransientCachePath(relPath) {
  const norm = toPosix(relPath);
  if (!norm) return false;
  if (/(^|\/)(__pycache__|\.pytest_cache|\.mypy_cache|\.ruff_cache)(\/|$)/.test(norm)) return true;
  if (/(\.pyc|\.pyo)$/.test(norm)) return true;
  if (/(^|\/)\.DS_Store$/.test(norm)) return true;
  return false;
}

function isIgnoredMetaPath(relPath, runDirRel) {
  const norm = toPosix(relPath);
  if (!norm) return false;
  if (runDirRel && (norm === runDirRel || norm.startsWith(runDirRel + '/'))) return true;
  if (norm === 'autoresearch/LEARNINGS.md') return true;
  if (norm === 'autoresearch/sim' || norm.startsWith('autoresearch/sim/')) return true;
  if (isTransientCachePath(norm)) return true;
  return false;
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
    if ('\\.^$+{}()|[]'.includes(ch)) {
      re += '\\' + ch;
    } else {
      re += ch;
    }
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

function sha256File(absPath) {
  try {
    if (!fs.existsSync(absPath)) return null;
    const st = fs.statSync(absPath);
    if (!st.isFile()) return null;
    const data = fs.readFileSync(absPath);
    return crypto.createHash('sha256').update(data).digest('hex');
  } catch {
    return null;
  }
}

function runGit(args, cwd) {
  return spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
}

function gitStatusPorcelain(repoRoot) {
  const res = spawnSync('git', ['status', '--porcelain=v1', '-z', '-uall'], {
    cwd: repoRoot,
    encoding: 'buffer',
    maxBuffer: 20 * 1024 * 1024,
  });
  if (res.status !== 0) {
    const err = res.stderr ? res.stderr.toString('utf8') : 'git status failed';
    throw new Error(err.trim());
  }
  const buf = res.stdout || Buffer.alloc(0);
  const tokens = [];
  let start = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0) {
      tokens.push(buf.subarray(start, i).toString('utf8'));
      start = i + 1;
    }
  }
  const trackedChanged = [];
  const untracked = [];
  const allSet = new Set();

  for (let i = 0; i < tokens.length; i++) {
    const rec = tokens[i];
    if (!rec || rec.length < 4) continue;
    const xy = rec.slice(0, 2);
    const p1 = toPosix(rec.slice(3));
    if (xy === '??') {
      untracked.push(p1);
      allSet.add(p1);
    } else {
      trackedChanged.push(p1);
      allSet.add(p1);
      if ((xy[0] === 'R' || xy[0] === 'C') && i + 1 < tokens.length) {
        const p2 = toPosix(tokens[++i]);
        if (p2) {
          trackedChanged.push(p2);
          allSet.add(p2);
        }
      }
    }
  }
  return {
    trackedChanged: Array.from(new Set(trackedChanged)),
    untracked: Array.from(new Set(untracked)),
    all: Array.from(allSet),
  };
}

function tryExtractBalancedJson(text) {
  const candidates = [];
  // Scan backwards for '}' and match balanced '{'
  for (let end = text.length - 1; end >= 0; end--) {
    if (text[end] !== '}') continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    // Forward scan is safer for string escaping; instead scan all '{' positions before end
    for (let start = 0; start < end; start++) {
      if (text[start] !== '{') continue;
      depth = 0;
      inString = false;
      escaped = false;
      let matchedAt = -1;
      for (let k = start; k <= end; k++) {
        const ch = text[k];
        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (ch === '\\') {
            escaped = true;
          } else if (ch === '"') {
            inString = false;
          }
          continue;
        }
        if (ch === '"') {
          inString = true;
        } else if (ch === '{') {
          depth++;
        } else if (ch === '}') {
          depth--;
          if (depth === 0) {
            matchedAt = k;
            break;
          }
        }
      }
      if (matchedAt === end) {
        const slice = text.slice(start, end + 1);
        try {
          const obj = JSON.parse(slice);
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            candidates.push(obj);
          }
        } catch {
          // ignore non-JSON braces
        }
        break;
      }
    }
    if (candidates.length > 0) break;
  }
  return candidates.length > 0 ? candidates[0] : null;
}

function parseEvalOutput(stdout) {
  const text = String(stdout || '').trim();
  if (!text) return { ok: false, error: 'empty-output' };

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        const obj = JSON.parse(line);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          const rawMetric = obj.metric ?? obj.score;
          if (typeof rawMetric === 'number' && Number.isFinite(rawMetric)) {
            return normalizeJsonEval(obj, rawMetric);
          }
          if (typeof rawMetric === 'string' && rawMetric.trim() !== '' && Number.isFinite(Number(rawMetric))) {
            return normalizeJsonEval(obj, Number(rawMetric));
          }
          if (obj.verdict !== undefined || obj.passed !== undefined || obj.guard_passed !== undefined) {
            return normalizeJsonEval(obj, null);
          }
        }
      } catch {
        // continue
      }
    }
  }

  const balanced = tryExtractBalancedJson(text);
  if (balanced) {
    const rawMetric = balanced.metric ?? balanced.score;
    if (typeof rawMetric === 'number' && Number.isFinite(rawMetric)) {
      return normalizeJsonEval(balanced, rawMetric);
    }
    if (typeof rawMetric === 'string' && rawMetric.trim() !== '' && Number.isFinite(Number(rawMetric))) {
      return normalizeJsonEval(balanced, Number(rawMetric));
    }
    if (balanced.verdict !== undefined || balanced.passed !== undefined || balanced.guard_passed !== undefined) {
      return normalizeJsonEval(balanced, null);
    }
  }

  const matches = text.match(/[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g);
  if (matches && matches.length > 0) {
    for (let i = matches.length - 1; i >= 0; i--) {
      const val = Number(matches[i]);
      if (Number.isFinite(val)) {
        return {
          ok: true,
          metric: val,
          guard_passed: null,
          guard_metrics: {},
          diagnostics: null,
          verdict: null,
          passed: null,
          raw_json: null,
        };
      }
    }
  }

  return { ok: false, error: 'no-numeric-metric' };
}

function normalizeJsonEval(obj, metricVal) {
  return {
    ok: metricVal !== null || obj.verdict !== undefined || obj.passed !== undefined || obj.guard_passed !== undefined,
    metric: metricVal,
    guard_passed: typeof obj.guard_passed === 'boolean' ? obj.guard_passed : null,
    guard_metrics: obj.guard_metrics && typeof obj.guard_metrics === 'object' && !Array.isArray(obj.guard_metrics)
      ? obj.guard_metrics
      : {},
    diagnostics: obj.diagnostics && typeof obj.diagnostics === 'object' && !Array.isArray(obj.diagnostics)
      ? obj.diagnostics
      : null,
    verdict: typeof obj.verdict === 'string' ? obj.verdict : null,
    passed: typeof obj.passed === 'boolean' ? obj.passed : null,
    raw_json: obj,
  };
}

function evaluateGuardRules(rules, metricsMap) {
  const details = [];
  let allPassed = true;
  for (const rawRule of rules || []) {
    const rule = String(rawRule || '').trim();
    if (!rule) continue;
    const m = rule.match(/^([A-Za-z0-9_.:-]+)\s*(<=|>=|==|!=|<|>)\s*([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)$/);
    if (!m) {
      allPassed = false;
      details.push({ rule, key: null, actual: null, expected: rule, passed: false, error: 'invalid-rule-syntax' });
      continue;
    }
    const [, key, op, numStr] = m;
    const expected = Number(numStr);
    const actualRaw = metricsMap ? metricsMap[key] : undefined;
    const actual = typeof actualRaw === 'number' && Number.isFinite(actualRaw)
      ? actualRaw
      : (typeof actualRaw === 'string' && actualRaw.trim() !== '' && Number.isFinite(Number(actualRaw))
        ? Number(actualRaw)
        : null);

    let passed = false;
    if (actual !== null) {
      if (op === '<=') passed = actual <= expected;
      else if (op === '>=') passed = actual >= expected;
      else if (op === '<') passed = actual < expected;
      else if (op === '>') passed = actual > expected;
      else if (op === '==') passed = actual === expected;
      else if (op === '!=') passed = actual !== expected;
    }
    if (!passed) allPassed = false;
    details.push({ rule, key, op, actual, expected, passed });
  }
  const summary = details.length === 0
    ? '-'
    : details.map((d) => `${d.key ?? d.rule}=${d.actual ?? 'missing'}(${d.passed ? 'ok' : 'FAIL'})`).join('; ');
  return { passed: allPassed, details, summary };
}

function extractExistingFilesFromCmd(cmd, repoRoot) {
  if (!cmd || typeof cmd !== 'string') return [];
  const tokens = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match;
  while ((match = re.exec(cmd)) !== null) {
    const tok = match[1] ?? match[2] ?? match[3];
    if (tok) tokens.push(tok);
  }
  const found = [];
  for (const tok of tokens) {
    if (tok.startsWith('-') || tok.includes('://')) continue;
    const candidate = path.isAbsolute(tok) ? tok : path.resolve(repoRoot, tok);
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        const rel = toPosix(path.relative(repoRoot, candidate));
        if (rel && !rel.startsWith('..')) {
          found.push(rel);
        }
      }
    } catch {
      // ignore
    }
  }
  return Array.from(new Set(found));
}

function parseCliFlags(argv, repeatableKeys = []) {
  const flags = {};
  const rep = new Set(repeatableKeys);
  for (const k of rep) flags[k] = [];

  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (!tok.startsWith('--')) {
      die(`Unexpected positional argument: ${tok}`);
    }
    const eq = tok.indexOf('=');
    let key;
    let val;
    if (eq !== -1) {
      key = tok.slice(2, eq);
      val = tok.slice(eq + 1);
    } else {
      key = tok.slice(2);
      if (['baseline', 'no-commit', 'no-rollback', 'allow-dirty', 'no-sim', 'force'].includes(key)) {
        val = true;
      } else {
        if (i + 1 >= argv.length) die(`Missing value for --${key}`);
        val = argv[++i];
      }
    }
    if (rep.has(key)) {
      flags[key].push(val);
    } else {
      flags[key] = val;
    }
  }
  return flags;
}

function splitListValues(arr, sep = ',') {
  const out = [];
  for (const item of arr || []) {
    for (const part of String(item).split(sep)) {
      const clean = part.trim();
      if (clean) out.push(clean);
    }
  }
  return Array.from(new Set(out));
}

function sanitizeTsvCell(v) {
  return String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();
}

function appendTsvRow(tsvPath, cols) {
  const line = cols.map(sanitizeTsvCell).join('\t') + '\n';
  fs.appendFileSync(tsvPath, line, 'utf8');
}

function runShellCmd(cmd, cwd, timeoutSec) {
  const timeoutMs = Math.max(1, Number(timeoutSec || 300)) * 1000;
  const t0 = Date.now();
  const res = spawnSync('bash', ['-lc', cmd], {
    cwd,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  });
  const elapsedMs = Date.now() - t0;
  const timedOut = Boolean(res.error && res.error.code === 'ETIMEDOUT');
  return {
    status: res.status,
    signal: res.signal,
    timedOut,
    error: res.error ? res.error.message : null,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    elapsedMs,
  };
}

function loadManifest(manifestPath) {
  const abs = path.resolve(manifestPath);
  if (!fs.existsSync(abs)) die(`Manifest not found: ${abs}`);
  try {
    const manifest = JSON.parse(fs.readFileSync(abs, 'utf8'));
    return { manifestPath: abs, manifest };
  } catch (err) {
    die(`Failed to parse manifest JSON: ${err.message}`);
  }
}

function saveManifest(manifestPath, manifest) {
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
}

const VALID_SIM_ACTIONS = new Set(['add', 'revise', 'replace', 'remove']);
const SIM_RECORD_STATUSES = new Set(['keep', 'discard', 'discard-noise', 'guard-fail']);

function sanitizeModuleSlug(name) {
  const raw = String(name || 'module').toLowerCase().trim();
  const slug = raw.replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return slug || 'module';
}

function defaultSimPathForModule(repoRoot, moduleName) {
  return path.resolve(repoRoot, 'autoresearch/sim', `${sanitizeModuleSlug(moduleName)}.json`);
}

function createEmptySim(moduleName) {
  return {
    version: '1.0.0',
    module: moduleName,
    next_id: 1,
    carried_from: null,
    aliases: {},
    problems: [],
  };
}

function simPathForManifest(manifest) {
  const runDirAbs = path.resolve(manifest.repo_root, manifest.run_dir);
  return path.join(runDirAbs, manifest.sim_file || 'sim-memory.json');
}

function loadSim(simPath, moduleName = 'module') {
  if (!fs.existsSync(simPath)) return createEmptySim(moduleName);
  try {
    const raw = JSON.parse(fs.readFileSync(simPath, 'utf8'));
    if (!raw || typeof raw !== 'object') return createEmptySim(moduleName);
    return {
      version: raw.version || '1.0.0',
      module: raw.module || moduleName,
      next_id: Number.isInteger(raw.next_id) && raw.next_id >= 1 ? raw.next_id : 1,
      carried_from: raw.carried_from || null,
      aliases: raw.aliases && typeof raw.aliases === 'object' && !Array.isArray(raw.aliases) ? raw.aliases : {},
      problems: Array.isArray(raw.problems) ? raw.problems : [],
      ...(raw.last_run_dir ? { last_run_dir: raw.last_run_dir } : {}),
    };
  } catch (err) {
    die(`Failed to parse SIM JSON (${simPath}): ${err.message}`);
  }
}

function saveSim(simPath, sim) {
  fs.mkdirSync(path.dirname(simPath), { recursive: true });
  const tmpPath = `${simPath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(sim, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, simPath);
}

function resolveProblemId(sim, rawId) {
  let cur = String(rawId || '').trim();
  const seen = new Set();
  const aliases = sim.aliases || {};
  while (cur && Object.prototype.hasOwnProperty.call(aliases, cur) && !seen.has(cur)) {
    seen.add(cur);
    cur = String(aliases[cur] || '').trim();
  }
  return cur;
}

function normalizeRootCause(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function deriveRootCauseName(problemName, description, predictedList) {
  if (problemName && String(problemName).trim()) {
    return String(problemName).replace(/\s+/g, ' ').trim();
  }
  const desc = String(description || '').trim();
  const hypMatch = desc.match(/\[Hypothesis\]\s*([^|\n]+)/i);
  if (hypMatch && hypMatch[1].trim()) {
    return hypMatch[1].replace(/\s+/g, ' ').trim();
  }
  if (Array.isArray(predictedList) && predictedList.length > 0) {
    return `target: ${predictedList.join(', ')}`;
  }
  return sanitizeTsvCell(desc).slice(0, 120) || 'unspecified-problem';
}

function extractDiagnosticsIndex(diag) {
  const buckets = new Map();
  let hasBucketList = false;
  const cases = new Map();
  let hasCases = false;

  if (diag && typeof diag === 'object') {
    if (Array.isArray(diag.top_error_buckets)) {
      hasBucketList = true;
      for (const item of diag.top_error_buckets) {
        if (!item || typeof item !== 'object') continue;
        const name = String(item.bucket ?? item.name ?? '').trim();
        if (!name) continue;
        const count = typeof item.count === 'number' && Number.isFinite(item.count) ? item.count : null;
        const share = typeof item.share === 'number' && Number.isFinite(item.share) ? item.share : null;
        if (count === null && share === null) continue;
        buckets.set(name.toLowerCase(), { name, count, share });
      }
    }
    if (diag.case_outcomes && typeof diag.case_outcomes === 'object' && !Array.isArray(diag.case_outcomes)) {
      hasCases = true;
      for (const [rawKey, rawVal] of Object.entries(diag.case_outcomes)) {
        const key = String(rawKey).trim();
        if (!key) continue;
        let state = null;
        if (rawVal === true || String(rawVal).toLowerCase() === 'pass' || String(rawVal).toLowerCase() === 'passed') {
          state = 'pass';
        } else if (rawVal === false || String(rawVal).toLowerCase() === 'fail' || String(rawVal).toLowerCase() === 'failed') {
          state = 'fail';
        }
        if (state) cases.set(key.toLowerCase(), { name: key, state });
      }
    }
    if (Array.isArray(diag.passed_cases)) {
      hasCases = true;
      for (const c of diag.passed_cases) {
        const key = String(c || '').trim();
        if (key) cases.set(key.toLowerCase(), { name: key, state: 'pass' });
      }
    }
    if (Array.isArray(diag.failed_cases)) {
      hasCases = true;
      for (const c of diag.failed_cases) {
        const key = String(c || '').trim();
        if (key) cases.set(key.toLowerCase(), { name: key, state: 'fail' });
      }
    }
  }

  return { buckets, hasBucketList, cases, hasCases };
}

function pickBucketMetricPair(prevObj, currObj) {
  if (prevObj.count !== null && (!currObj || currObj.count !== null)) {
    return { before: prevObj.count, after: currObj ? currObj.count : 0 };
  }
  if (prevObj.share !== null && (!currObj || currObj.share !== null)) {
    return { before: prevObj.share, after: currObj ? currObj.share : 0 };
  }
  const before = prevObj.count ?? prevObj.share;
  const after = currObj ? (currObj.count ?? currObj.share ?? 0) : 0;
  return { before, after };
}

function computePredictionOutcomes(predictedList, prevDiag, currDiag) {
  const uniquePred = Array.from(new Set((predictedList || []).map((x) => String(x || '').trim()).filter(Boolean)));
  if (!prevDiag || !currDiag) {
    return {
      outcome_basis: 'no-diagnostics',
      fixed: [],
      missed: [],
      unverified: uniquePred,
      regressed: [],
      bucket_deltas: {},
    };
  }

  const prevIdx = extractDiagnosticsIndex(prevDiag);
  const currIdx = extractDiagnosticsIndex(currDiag);
  const hasAnySignal =
    (prevIdx.hasBucketList && currIdx.hasBucketList) ||
    (prevIdx.hasCases && currIdx.hasCases);

  if (!hasAnySignal) {
    return {
      outcome_basis: 'no-diagnostics',
      fixed: [],
      missed: [],
      unverified: uniquePred,
      regressed: [],
      bucket_deltas: {},
    };
  }

  const fixed = [];
  const missed = [];
  const unverified = [];
  const bucketDeltas = {};

  for (const target of uniquePred) {
    const key = target.toLowerCase();
    if (currIdx.hasCases && prevIdx.hasCases && currIdx.cases.has(key)) {
      const currCase = currIdx.cases.get(key);
      const prevCase = prevIdx.cases.get(key);
      if (currCase.state === 'pass' && (!prevCase || prevCase.state !== 'pass')) {
        fixed.push(target);
      } else if (currCase.state === 'fail') {
        missed.push(target);
      } else {
        unverified.push(target);
      }
      continue;
    }

    if (prevIdx.hasBucketList && currIdx.hasBucketList && prevIdx.buckets.has(key)) {
      const prevBucket = prevIdx.buckets.get(key);
      const currBucket = currIdx.buckets.get(key) || null;
      const { before, after } = pickBucketMetricPair(prevBucket, currBucket);
      bucketDeltas[target] = {
        before,
        after,
        delta: Number((after - before).toFixed(6)),
        ...(currBucket ? {} : { inferred_zero: true }),
      };
      if (after < before) {
        fixed.push(target);
      } else {
        missed.push(target);
      }
      continue;
    }

    unverified.push(target);
  }

  const regressedSet = new Set();
  if (prevIdx.hasCases && currIdx.hasCases) {
    for (const [key, currCase] of currIdx.cases.entries()) {
      const prevCase = prevIdx.cases.get(key);
      if (prevCase && prevCase.state === 'pass' && currCase.state === 'fail') {
        regressedSet.add(currCase.name);
      }
    }
  }
  if (prevIdx.hasBucketList && currIdx.hasBucketList) {
    for (const [key, currBucket] of currIdx.buckets.entries()) {
      const prevBucket = prevIdx.buckets.get(key);
      if (prevBucket) {
        const { before, after } = pickBucketMetricPair(prevBucket, currBucket);
        if (after > before) regressedSet.add(currBucket.name);
      } else {
        const currVal = currBucket.count ?? currBucket.share ?? 0;
        if (currVal > 0) regressedSet.add(currBucket.name);
      }
    }
  }

  return {
    outcome_basis: 'diagnostics',
    fixed: Array.from(new Set(fixed)),
    missed: Array.from(new Set(missed)),
    unverified: Array.from(new Set(unverified)),
    regressed: Array.from(regressedSet),
    bucket_deltas: bucketDeltas,
  };
}

function computeVerifyFingerprint(manifest) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({
      verify_cmd: manifest.verify_cmd || '',
      protected_hashes: manifest.protected_hashes || {},
    }))
    .digest('hex')
    .slice(0, 16);
}

function recordSimAttempt(sim, params) {
  const {
    manifest,
    iteration,
    status,
    action,
    description,
    changedFiles,
    commitSha,
    metricBefore,
    metricAfter,
    delta,
    confirmMetric,
    problemId,
    problemName,
    predicted,
    prevDiagnostics,
    currDiagnostics,
    nowIso,
  } = params;

  const outcomes = computePredictionOutcomes(predicted, prevDiagnostics, currDiagnostics);
  let targetProblem = null;
  let createdNew = false;

  const explicitId = problemId ? String(problemId).trim() : '';
  if (explicitId && explicitId.toLowerCase() !== 'new') {
    const resolvedId = resolveProblemId(sim, explicitId);
    targetProblem = (sim.problems || []).find((p) => p.id === resolvedId) || null;
    if (!targetProblem) {
      die(`Unknown --problem-id: ${explicitId}`);
    }
  } else {
    const candidateName = deriveRootCauseName(problemName, description, predicted);
    const normName = normalizeRootCause(candidateName);
    targetProblem = (sim.problems || []).find((p) => normalizeRootCause(p.name) === normName) || null;
    if (!targetProblem) {
      const nextNum = Number.isInteger(sim.next_id) && sim.next_id >= 1 ? sim.next_id : (sim.problems.length + 1);
      const newId = `P${nextNum}`;
      sim.next_id = nextNum + 1;
      targetProblem = {
        id: newId,
        name: candidateName,
        opened_round: iteration,
        opened_in_run: manifest.run_dir,
        attempts: [],
      };
      sim.problems.push(targetProblem);
      createdNew = true;
    }
  }

  const attempt = {
    round: iteration,
    run_dir: manifest.run_dir,
    status,
    accepted: status === 'keep',
    action: action || 'add',
    what: sanitizeTsvCell(description),
    files: Array.isArray(changedFiles) ? changedFiles : [],
    commit: status === 'keep' ? commitSha : null,
    metric_before: metricBefore,
    metric_after: metricAfter,
    delta,
    confirm_metric: confirmMetric,
    guard_passed: status !== 'guard-fail',
    predicted: Array.from(new Set((predicted || []).map((x) => String(x || '').trim()).filter(Boolean))),
    fixed: outcomes.fixed,
    missed: outcomes.missed,
    unverified: outcomes.unverified,
    regressed: outcomes.regressed,
    outcome_basis: outcomes.outcome_basis,
    bucket_deltas: outcomes.bucket_deltas,
    provenance: {
      domain: manifest.module,
      dataset: manifest.dataset || 'default',
      policy: manifest.policy || 'unspecified',
      metric: manifest.metric,
      verify_sha: computeVerifyFingerprint(manifest),
    },
    timestamp: nowIso,
  };

  targetProblem.attempts = Array.isArray(targetProblem.attempts) ? targetProblem.attempts : [];
  targetProblem.attempts.push(attempt);
  sim.last_run_dir = manifest.run_dir;

  const totalAttempts = sim.problems.reduce((acc, p) => acc + ((p.attempts && p.attempts.length) || 0), 0);
  return {
    problem_id: targetProblem.id,
    problem_name: targetProblem.name,
    created_new: createdNew,
    outcome_basis: outcomes.outcome_basis,
    fixed: outcomes.fixed,
    missed: outcomes.missed,
    unverified: outcomes.unverified,
    regressed: outcomes.regressed,
    total_problems: sim.problems.length,
    total_attempts: totalAttempts,
    consolidation_recommended: sim.problems.length > 30 || totalAttempts > 60,
  };
}

function summarizeSimForAudit(sim, currentRunDir) {
  const problems = Array.isArray(sim?.problems) ? sim.problems : [];
  let totalAttempts = 0;
  let currentRunKept = 0;
  const zeroHitKept = [];
  const problemSummaries = [];

  for (const p of problems) {
    const attempts = Array.isArray(p.attempts) ? p.attempts : [];
    totalAttempts += attempts.length;
    let keptCount = 0;
    let fixedCount = 0;
    let missedCount = 0;
    for (const a of attempts) {
      if (a.accepted) keptCount += 1;
      fixedCount += (a.fixed || []).length;
      missedCount += (a.missed || []).length;
      if (a.accepted && (!currentRunDir || a.run_dir === currentRunDir)) {
        if (!currentRunDir || a.run_dir === currentRunDir) currentRunKept += 1;
        if ((a.predicted || []).length > 0 && (a.fixed || []).length === 0 && (a.missed || []).length > 0) {
          zeroHitKept.push({
            problem_id: p.id,
            problem_name: p.name,
            round: a.round,
            commit: a.commit,
            predicted: a.predicted,
            missed: a.missed,
            delta: a.delta,
            what: a.what,
          });
        }
      }
    }
    const latest = attempts.length > 0 ? attempts[attempts.length - 1] : null;
    problemSummaries.push({
      id: p.id,
      name: p.name,
      attempts_total: attempts.length,
      kept_count: keptCount,
      fixed_total: fixedCount,
      missed_total: missedCount,
      archived_rejected_count: p.archived_rejected_count || 0,
      latest_status: latest ? latest.status : 'none',
      latest_action: latest ? latest.action : '-',
    });
  }

  return {
    problems_count: problems.length,
    total_attempts: totalAttempts,
    carried_from: sim?.carried_from || null,
    aliases: sim?.aliases || {},
    current_run_kept_attempts: currentRunKept,
    zero_hit_kept_attempts: zeroHitKept,
    problems: problemSummaries,
  };
}

function renderSimMarkdown(sim, maxAttemptsPerProblem = 6) {
  const problems = Array.isArray(sim?.problems) ? sim.problems : [];
  const lines = [];
  lines.push(`# Self-Improvement Memory — \`${sim?.module || 'module'}\``);
  if (sim?.carried_from) {
    const cf = sim.carried_from;
    lines.push(`- **Carried From**: \`${cf.source_sim || cf.source_run_dir || 'prior'}\` (${cf.source_module || '-'}) → \`${cf.into_run_dir || '-'}\` [dataset=\`${cf.into_dataset || 'default'}\`, policy=\`${cf.into_policy || 'unspecified'}\`]`);
  }
  const aliasEntries = Object.entries(sim?.aliases || {});
  if (aliasEntries.length > 0) {
    lines.push(`- **Merged Aliases**: ${aliasEntries.map(([k, v]) => `${k}→${v}`).join(', ')}`);
  }
  if (problems.length === 0) {
    lines.push('_No SIM problem entries recorded yet._');
    return lines.join('\n');
  }
  for (const p of problems) {
    lines.push('');
    lines.push(`## ${p.id}: ${p.name} (opened r${p.opened_round}${p.opened_in_run ? ` in ${p.opened_in_run}` : ''})`);
    if (p.archived_rejected_count) {
      lines.push(`- _Archived older rejected attempts_: ${p.archived_rejected_count}`);
    }
    const attempts = Array.isArray(p.attempts) ? p.attempts : [];
    const slice = attempts.slice(-Math.max(1, maxAttemptsPerProblem));
    if (slice.length < attempts.length) {
      lines.push(`- _Showing last ${slice.length} of ${attempts.length} attempts._`);
    }
    for (const a of slice) {
      const prov = a.provenance || {};
      const pred = (a.predicted || []).join(', ') || '-';
      const fixed = (a.fixed || []).join(', ') || '-';
      const missed = (a.missed || []).join(', ') || '-';
      const unv = (a.unverified || []).length ? ` | unverified=[${a.unverified.join(', ')}]` : '';
      const files = (a.files || []).join(', ') || '-';
      lines.push(
        `- **r${a.round}** [${a.status} / ${a.action || 'add'}] (${prov.dataset || 'default'} | ${prov.policy || 'unspecified'} | Δ=${a.delta ?? '-'}) ` +
        `files=\`${files}\` | pred=[${pred}] → fixed=[${fixed}] missed=[${missed}]${unv} — ${a.what}`
      );
    }
  }
  return lines.join('\n');
}

function computeScopeCheck(manifest) {
  const repoRoot = manifest.repo_root;
  const runDirRel = toPosix(manifest.run_dir);
  const initialUntracked = new Set((manifest.initial_untracked || []).map(toPosix));
  const initialDirty = manifest.initial_tracked_dirty || {};

  const tamperedFiles = [];
  for (const [relPath, expectedSha] of Object.entries(manifest.protected_hashes || {})) {
    const absPath = path.resolve(repoRoot, relPath);
    const currentSha = sha256File(absPath);
    if (currentSha !== expectedSha) {
      tamperedFiles.push({
        path: relPath,
        expected: expectedSha,
        actual: currentSha,
      });
    }
  }

  const st = gitStatusPorcelain(repoRoot);
  const trackedChanged = st.trackedChanged.filter((f) => {
    if (isIgnoredMetaPath(f, runDirRel)) return false;
    if (Object.prototype.hasOwnProperty.call(initialDirty, f)) {
      const currentSha = sha256File(path.resolve(repoRoot, f));
      if (currentSha === initialDirty[f]) return false;
    }
    return true;
  });
  const newUntracked = st.untracked.filter((f) => !isIgnoredMetaPath(f, runDirRel) && !initialUntracked.has(toPosix(f)));
  const changedFiles = Array.from(new Set([...trackedChanged, ...newUntracked]));

  const violations = [];
  for (const f of changedFiles) {
    if (Object.prototype.hasOwnProperty.call(manifest.protected_hashes || {}, f)) {
      if (!tamperedFiles.some((t) => t.path === f)) {
        tamperedFiles.push({
          path: f,
          expected: manifest.protected_hashes[f],
          actual: sha256File(path.resolve(repoRoot, f)),
        });
      }
      continue;
    }
    if (matchesHoldout(f, manifest.holdout_patterns)) {
      violations.push({ path: f, reason: 'holdout-protected' });
      continue;
    }
    if (!matchesAnyGlob(f, manifest.scope)) {
      violations.push({ path: f, reason: 'outside-scope' });
    }
  }

  let status = 'ok';
  if (tamperedFiles.length > 0) status = 'verifier-tampered';
  else if (violations.length > 0) status = 'scope-violation';

  return {
    ok: status === 'ok',
    status,
    changed_files: changedFiles,
    tracked_changed: trackedChanged,
    new_untracked: newUntracked,
    violations,
    tampered_files: tamperedFiles,
  };
}

function performRollback(manifest) {
  const repoRoot = manifest.repo_root;
  const runDirRel = toPosix(manifest.run_dir);
  const initialUntracked = new Set((manifest.initial_untracked || []).map(toPosix));
  const initialDirty = manifest.initial_tracked_dirty || {};
  const st = gitStatusPorcelain(repoRoot);

  const skippedPreexistingDirty = [];
  const trackedToRevert = st.trackedChanged.filter((f) => {
    if (isIgnoredMetaPath(f, runDirRel)) return false;
    if (Object.prototype.hasOwnProperty.call(initialDirty, f)) {
      skippedPreexistingDirty.push(f);
      return false;
    }
    return true;
  });
  const untrackedToRemove = st.untracked.filter((f) => !isIgnoredMetaPath(f, runDirRel) && !initialUntracked.has(toPosix(f)));

  if (trackedToRevert.length > 0) {
    runGit(['reset', 'HEAD', '--', ...trackedToRevert], repoRoot);
    const co = runGit(['checkout', '--', ...trackedToRevert], repoRoot);
    if (co.status !== 0) {
      throw new Error(`git checkout rollback failed: ${(co.stderr || '').trim()}`);
    }
  }

  for (const rel of untrackedToRemove) {
    const abs = path.resolve(repoRoot, rel);
    fs.rmSync(abs, { recursive: true, force: true });
  }

  return {
    ok: true,
    reverted_tracked: trackedToRevert,
    removed_untracked: untrackedToRemove,
    skipped_preexisting_dirty: skippedPreexistingDirty,
  };
}

function cmdInit(argv) {
  const flags = parseCliFlags(argv, ['scope', 'guard-metric', 'protect', 'holdout', 'confirm-seeds']);
  if (!flags['run-dir']) die('--run-dir is required');
  if (!flags.goal) die('--goal is required');
  if (!flags.metric) die('--metric is required');
  if (!flags.verify) die('--verify is required');

  const scope = splitListValues(flags.scope, ',');
  if (scope.length === 0) die('At least one --scope glob is required');

  const direction = flags.direction || 'higher_is_better';
  if (!['higher_is_better', 'lower_is_better'].includes(direction)) {
    die(`Invalid --direction: ${direction}`);
  }

  const tier = flags.tier || 'L2_GATED';
  if (!['L1_AUTO', 'L2_GATED'].includes(tier)) {
    die(`Invalid --tier: ${tier} (must be L1_AUTO or L2_GATED)`);
  }

  const cwd = process.cwd();
  const topRes = runGit(['rev-parse', '--show-toplevel'], cwd);
  if (topRes.status !== 0) die('Current directory is not inside a git repository');
  const repoRoot = topRes.stdout.trim();

  const shaRes = runGit(['rev-parse', 'HEAD'], repoRoot);
  if (shaRes.status !== 0) die('Repository has no commits (HEAD unresolvable)');
  const baselineSha = shaRes.stdout.trim();

  const brRes = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], repoRoot);
  const branch = brRes.status === 0 ? brRes.stdout.trim() : 'HEAD';

  const absRunDir = realpathSafe(path.resolve(cwd, flags['run-dir']));
  fs.mkdirSync(absRunDir, { recursive: true });
  const runDirRel = toPosix(path.relative(repoRoot, absRunDir));
  if (runDirRel.startsWith('..')) {
    die(`--run-dir (${absRunDir}) must be inside git repo root (${repoRoot})`);
  }

  const st = gitStatusPorcelain(repoRoot);
  const dirtyTracked = st.trackedChanged.filter((f) => !isIgnoredMetaPath(f, runDirRel));
  if (dirtyTracked.length > 0 && !flags['allow-dirty']) {
    die(
      `Working tree has uncommitted tracked changes (${dirtyTracked.join(', ')}). ` +
      'Commit/stash them, use a git worktree, or pass --allow-dirty.'
    );
  }
  const initialTrackedDirty = {};
  for (const f of dirtyTracked) {
    initialTrackedDirty[f] = sha256File(path.resolve(repoRoot, f));
  }

  const initialUntracked = st.untracked.filter((f) => !isIgnoredMetaPath(f, runDirRel));

  const guardMetricRules = splitListValues(flags['guard-metric'], ';');
  const explicitProtect = splitListValues(flags.protect, ',');
  const holdoutPatterns = splitListValues(flags.holdout, ',');
  const confirmSeeds = splitListValues(flags['confirm-seeds'], ',');

  const cmdRefs = [
    ...extractExistingFilesFromCmd(flags.verify, repoRoot),
    ...extractExistingFilesFromCmd(flags.confirm, repoRoot),
    ...extractExistingFilesFromCmd(flags.guard, repoRoot),
  ];
  const protectPaths = Array.from(new Set([...explicitProtect.map(toPosix), ...cmdRefs]));
  const protectedHashes = {};
  for (const rel of protectPaths) {
    const abs = path.resolve(repoRoot, rel);
    const h = sha256File(abs);
    if (!h) die(`Protected verifier file does not exist or is not a file: ${rel}`);
    protectedHashes[rel] = h;
  }

  const moduleName = flags.module || toPosix(scope[0]).split('/')[0].replace(/[*?]/g, '') || 'module';
  const dataset = flags.dataset ? String(flags.dataset).trim() : 'default';
  const policy = flags.policy ? String(flags.policy).trim() : 'unspecified';
  const carryModeRaw = flags['carry-sim'] !== undefined ? String(flags['carry-sim']).trim() : 'auto';
  const simFile = 'sim-memory.json';

  const manifest = {
    version: '1.2.0',
    goal: flags.goal,
    module: moduleName,
    dataset,
    policy,
    tier,
    repo_root: repoRoot,
    run_dir: runDirRel,
    sim_file: simFile,
    branch,
    baseline_sha: baselineSha,
    scope,
    metric: flags.metric,
    direction,
    min_delta: Number(flags['min-delta'] ?? 0),
    confirm_min_delta: Number(flags['confirm-min-delta'] ?? 0),
    verify_cmd: flags.verify,
    confirm_cmd: flags.confirm || null,
    confirm_seeds: confirmSeeds,
    guard_cmd: flags.guard || null,
    guard_metric_rules: guardMetricRules,
    protected_hashes: protectedHashes,
    holdout_patterns: holdoutPatterns,
    initial_tracked_dirty: initialTrackedDirty,
    initial_untracked: initialUntracked,
    timeout_sec: Number(flags.timeout ?? 300),
    max_iterations: Number(flags.iterations ?? 20),
    created_at: new Date().toISOString(),
    baseline: null,
    incumbent: null,
  };

  let sim = createEmptySim(moduleName);
  let simCarried = false;
  let sourceSimAbs = null;
  if (carryModeRaw.toLowerCase() === 'auto') {
    const candidate = defaultSimPathForModule(repoRoot, moduleName);
    if (fs.existsSync(candidate)) {
      sourceSimAbs = candidate;
    }
  } else if (carryModeRaw.toLowerCase() !== 'none' && carryModeRaw !== '') {
    const resolvedCwd = path.resolve(cwd, carryModeRaw);
    const resolvedRepo = path.resolve(repoRoot, carryModeRaw);
    sourceSimAbs = fs.existsSync(resolvedCwd) ? resolvedCwd : resolvedRepo;
    if (!fs.existsSync(sourceSimAbs)) {
      die(`--carry-sim file not found: ${carryModeRaw}`);
    }
  }

  if (sourceSimAbs) {
    const srcSim = loadSim(sourceSimAbs, moduleName);
    sim = JSON.parse(JSON.stringify(srcSim));
    sim.module = moduleName;
    sim.carried_from = {
      source_sim: toPosix(path.relative(repoRoot, sourceSimAbs)),
      source_run_dir: srcSim.last_run_dir || srcSim.carried_from?.into_run_dir || null,
      source_module: srcSim.module || moduleName,
      into_run_dir: runDirRel,
      into_dataset: dataset,
      into_policy: policy,
      carried_at: new Date().toISOString(),
    };
    simCarried = true;
  }

  const manifestPath = path.join(absRunDir, 'rsi-manifest.json');
  const simPath = path.join(absRunDir, simFile);
  const activePath = path.join(absRunDir, '.ar-active');
  const resultsTsv = path.join(absRunDir, 'rsi-results.tsv');

  saveManifest(manifestPath, manifest);
  saveSim(simPath, sim);
  fs.writeFileSync(activePath, new Date().toISOString() + '\n', 'utf8');
  fs.writeFileSync(
    resultsTsv,
    `# metric_direction: ${direction}\n` +
      'iteration\ttimestamp\tcommit\tmetric\tdelta\tconfirm\tguard\tguard_metric\tstatus\tdescription\n',
    'utf8'
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        manifest_path: manifestPath,
        results_tsv: resultsTsv,
        sim_path: simPath,
        sim_carried: simCarried,
        sim_problems_count: sim.problems.length,
        protected_count: Object.keys(protectedHashes).length,
        protected_hashes: protectedHashes,
      },
      null,
      2
    )
  );
}

function cmdCheckScope(argv) {
  const flags = parseCliFlags(argv);
  if (!flags.manifest) die('--manifest is required');
  const { manifest } = loadManifest(flags.manifest);
  const res = computeScopeCheck(manifest);
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}

function cmdRollback(argv) {
  const flags = parseCliFlags(argv);
  if (!flags.manifest) die('--manifest is required');
  const { manifest } = loadManifest(flags.manifest);
  const res = performRollback(manifest);
  console.log(JSON.stringify(res, null, 2));
}

function cmdEvaluate(argv) {
  const flags = parseCliFlags(argv, ['predict-buckets', 'predict-cases']);
  if (!flags.manifest) die('--manifest is required');
  const { manifestPath, manifest } = loadManifest(flags.manifest);

  const isBaseline = Boolean(flags.baseline);
  const noCommit = Boolean(flags['no-commit']);
  const noRollback = Boolean(flags['no-rollback']);
  const noSim = Boolean(flags['no-sim']);
  const iteration = isBaseline ? 0 : Number(flags.iteration);
  if (!isBaseline && (!Number.isInteger(iteration) || iteration < 1)) {
    die('--iteration <N>=1.. is required for non-baseline evaluation');
  }
  const simAction = flags.action ? String(flags.action).trim().toLowerCase() : 'add';
  if (!VALID_SIM_ACTIONS.has(simAction)) {
    die(`Invalid --action: ${flags.action} (must be add|revise|replace|remove)`);
  }
  const predictedTargets = [
    ...splitListValues(flags['predict-buckets'], ','),
    ...splitListValues(flags['predict-cases'], ','),
  ];
  const problemIdFlag = flags['problem-id'] ? String(flags['problem-id']).trim() : '';
  const problemNameFlag = flags['problem-name'] ? String(flags['problem-name']).trim() : '';

  const description = flags.description || (isBaseline ? 'initial baseline' : `iteration ${iteration}`);
  const runDirAbs = path.resolve(manifest.repo_root, manifest.run_dir);
  const tsvPath = path.join(runDirAbs, 'rsi-results.tsv');
  const activePath = path.join(runDirAbs, '.ar-active');
  const lastDiagPath = path.join(runDirAbs, 'last_diagnostics.json');
  const simPath = simPathForManifest(manifest);
  const nowIso = new Date().toISOString();

  // Touch .ar-active so hook TTL stays fresh
  try {
    fs.writeFileSync(activePath, nowIso + '\n', 'utf8');
  } catch {
    // non-fatal
  }

  let prevDiagnostics = null;
  if (!isBaseline && fs.existsSync(lastDiagPath)) {
    try {
      prevDiagnostics = JSON.parse(fs.readFileSync(lastDiagPath, 'utf8'));
    } catch {
      prevDiagnostics = null;
    }
  }

  const scopeCheck = computeScopeCheck(manifest);
  if (scopeCheck.tampered_files.length > 0) {
    if (!isBaseline && !noRollback) performRollback(manifest);
    appendTsvRow(tsvPath, [iteration, nowIso, '-', '-', '-', '-', 'fail', '-', 'verifier-tampered', description]);
    console.log(JSON.stringify({ status: 'verifier-tampered', iteration, scope_check: scopeCheck }, null, 2));
    process.exit(isBaseline ? 1 : 0);
  }

  if (!isBaseline) {
    if (!manifest.incumbent) die('No baseline recorded yet. Run evaluate --baseline first.');
    const headRes = runGit(['rev-parse', 'HEAD'], manifest.repo_root);
    const actualHead = headRes.status === 0 ? headRes.stdout.trim() : '';
    if (actualHead !== manifest.incumbent.sha) {
      appendTsvRow(tsvPath, [iteration, nowIso, actualHead.slice(0, 12) || '-', '-', '-', '-', 'fail', '-', 'history-tampered', description]);
      console.log(
        JSON.stringify(
          {
            status: 'history-tampered',
            iteration,
            expected_head: manifest.incumbent.sha,
            actual_head: actualHead,
          },
          null,
          2
        )
      );
      process.exit(0);
    }
    if (!scopeCheck.ok) {
      if (!noRollback) performRollback(manifest);
      appendTsvRow(tsvPath, [iteration, nowIso, '-', '-', '-', '-', 'fail', '-', scopeCheck.status, description]);
      console.log(JSON.stringify({ status: scopeCheck.status, iteration, scope_check: scopeCheck }, null, 2));
      process.exit(0);
    }
    if (scopeCheck.changed_files.length === 0) {
      appendTsvRow(tsvPath, [iteration, nowIso, '-', '-', '0', '-', '-', '-', 'no-op', description]);
      console.log(JSON.stringify({ status: 'no-op', iteration }, null, 2));
      process.exit(0);
    }
    if (!noSim && problemIdFlag && problemIdFlag.toLowerCase() !== 'new') {
      const preSim = loadSim(simPath, manifest.module);
      const resolvedPre = resolveProblemId(preSim, problemIdFlag);
      if (!(preSim.problems || []).some((p) => p.id === resolvedPre)) {
        die(`Unknown --problem-id: ${problemIdFlag}`);
      }
    }
  }

  const changedFilesSnapshot = scopeCheck.changed_files || [];
  const metricBeforeSnapshot = manifest.incumbent ? manifest.incumbent.metric : null;

  function maybeRecordSim(status, { commitSha = null, metricAfter = null, deltaVal = null, confirmVal = null, currDiagnostics = null } = {}) {
    if (isBaseline || noSim || !SIM_RECORD_STATUSES.has(status)) return null;
    const sim = loadSim(simPath, manifest.module);
    const update = recordSimAttempt(sim, {
      manifest,
      iteration,
      status,
      action: simAction,
      description,
      changedFiles: changedFilesSnapshot,
      commitSha,
      metricBefore: metricBeforeSnapshot,
      metricAfter,
      delta: deltaVal,
      confirmMetric: confirmVal,
      problemId: problemIdFlag,
      problemName: problemNameFlag,
      predicted: predictedTargets,
      prevDiagnostics,
      currDiagnostics,
      nowIso,
    });
    saveSim(simPath, sim);
    return update;
  }

  // Stage 1: Verify
  const vRun = runShellCmd(manifest.verify_cmd, manifest.repo_root, manifest.timeout_sec);
  if (vRun.status !== 0 || vRun.timedOut) {
    if (!isBaseline && !noRollback) performRollback(manifest);
    appendTsvRow(tsvPath, [iteration, nowIso, '-', '-', '-', '-', 'fail', '-', 'crash', description]);
    console.log(
      JSON.stringify(
        {
          status: 'crash',
          stage: 'verify',
          iteration,
          timed_out: vRun.timedOut,
          exit_code: vRun.status,
          stderr_tail: vRun.stderr.slice(-1200),
        },
        null,
        2
      )
    );
    process.exit(isBaseline ? 1 : 0);
  }

  const vParsed = parseEvalOutput(vRun.stdout);
  if (!vParsed.ok || vParsed.metric === null) {
    if (!isBaseline && !noRollback) performRollback(manifest);
    appendTsvRow(tsvPath, [iteration, nowIso, '-', '-', '-', '-', 'fail', '-', 'metric-error', description]);
    console.log(
      JSON.stringify(
        {
          status: 'metric-error',
          iteration,
          error: vParsed.error || 'missing-metric',
          stdout_tail: vRun.stdout.slice(-1200),
        },
        null,
        2
      )
    );
    process.exit(isBaseline ? 1 : 0);
  }

  const metric = vParsed.metric;
  const dir = manifest.direction;
  const delta = isBaseline
    ? 0
    : dir === 'lower_is_better'
      ? manifest.incumbent.metric - metric
      : metric - manifest.incumbent.metric;

  if (!isBaseline && (delta <= 0 || delta < manifest.min_delta)) {
    if (!noRollback) performRollback(manifest);
    const simUpdate = maybeRecordSim('discard', {
      metricAfter: metric,
      deltaVal: delta,
      currDiagnostics: vParsed.diagnostics,
    });
    appendTsvRow(tsvPath, [iteration, nowIso, '-', metric, delta.toFixed(6), 'skip', 'skip', '-', 'discard', description]);
    console.log(
      JSON.stringify(
        {
          status: 'discard',
          iteration,
          metric,
          incumbent_metric: manifest.incumbent.metric,
          delta,
          min_delta: manifest.min_delta,
          diagnostics: vParsed.diagnostics,
          ...(simUpdate ? { sim_update: simUpdate } : {}),
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  // Stage 2: Confirm (optional, supports multi-seed 1.5-sigma gate)
  const mergedGuardMetrics = { ...vParsed.guard_metrics };
  let confirmStatus = manifest.confirm_cmd ? 'pass' : '-';
  let confirmMetric = null;
  let confirmStats = null;
  const confirmMinDelta = Number(manifest.confirm_min_delta ?? 0);

  if (manifest.confirm_cmd) {
    const seeds = Array.isArray(manifest.confirm_seeds) ? manifest.confirm_seeds : [];
    if (seeds.length > 0 && manifest.confirm_cmd.includes('{seed}')) {
      const seedResults = [];
      let anySeedFailed = false;
      let failDetail = null;

      for (const seed of seeds) {
        const seedCmd = manifest.confirm_cmd.replaceAll('{seed}', String(seed));
        const cRun = runShellCmd(seedCmd, manifest.repo_root, manifest.timeout_sec);
        if (cRun.status !== 0 || cRun.timedOut) {
          anySeedFailed = true;
          failDetail = { seed, timed_out: cRun.timedOut, exit_code: cRun.status, stderr_tail: cRun.stderr.slice(-800) };
          break;
        }
        const cParsed = parseEvalOutput(cRun.stdout);
        Object.assign(mergedGuardMetrics, cParsed.guard_metrics || {});
        if (
          cParsed.passed === false ||
          (cParsed.verdict && String(cParsed.verdict).toUpperCase() === 'DISCARD_NOISE') ||
          cParsed.metric === null
        ) {
          anySeedFailed = true;
          failDetail = { seed, parsed: cParsed };
          break;
        }
        seedResults.push({ seed, metric: cParsed.metric });
      }

      if (anySeedFailed) {
        if (!isBaseline && !noRollback) performRollback(manifest);
        const stLabel = isBaseline ? 'crash' : 'discard-noise';
        const simUpdate = stLabel === 'discard-noise'
          ? maybeRecordSim('discard-noise', { metricAfter: metric, deltaVal: delta, currDiagnostics: vParsed.diagnostics })
          : null;
        appendTsvRow(tsvPath, [iteration, nowIso, '-', metric, delta.toFixed(6), 'fail', 'skip', '-', stLabel, description]);
        console.log(JSON.stringify({ status: stLabel, stage: 'confirm-multi-seed', iteration, metric, delta, detail: failDetail, ...(simUpdate ? { sim_update: simUpdate } : {}) }, null, 2));
        process.exit(isBaseline ? 1 : 0);
      }

      const vals = seedResults.map((r) => r.metric);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const variance = vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / vals.length;
      const stddev = Math.sqrt(variance);
      confirmMetric = mean;
      confirmStats = { seeds, values: vals, mean, stddev };

      if (!isBaseline && manifest.incumbent.confirm_metric !== null && manifest.incumbent.confirm_metric !== undefined) {
        const cDelta = dir === 'lower_is_better'
          ? manifest.incumbent.confirm_metric - mean
          : mean - manifest.incumbent.confirm_metric;
        const passesMin = cDelta > 0 && cDelta >= confirmMinDelta;
        const passesSigma = stddev === 0 ? cDelta > 0 : cDelta >= 1.5 * stddev;
        if (!passesMin || !passesSigma) {
          if (!noRollback) performRollback(manifest);
          const simUpdate = maybeRecordSim('discard-noise', {
            metricAfter: metric,
            deltaVal: delta,
            confirmVal: mean,
            currDiagnostics: vParsed.diagnostics,
          });
          appendTsvRow(tsvPath, [iteration, nowIso, '-', metric, delta.toFixed(6), 'fail', 'skip', '-', 'discard-noise', description]);
          console.log(
            JSON.stringify(
              {
                status: 'discard-noise',
                stage: 'confirm-multi-seed',
                iteration,
                metric,
                delta,
                confirm_mean: mean,
                confirm_stddev: stddev,
                confirm_delta: cDelta,
                required_min_delta: confirmMinDelta,
                required_sigma: 1.5 * stddev,
                seed_values: vals,
                incumbent_confirm_metric: manifest.incumbent.confirm_metric,
                ...(simUpdate ? { sim_update: simUpdate } : {}),
              },
              null,
              2
            )
          );
          process.exit(0);
        }
      }
    } else {
      const cRun = runShellCmd(manifest.confirm_cmd, manifest.repo_root, manifest.timeout_sec);
      if (cRun.status !== 0 || cRun.timedOut) {
        if (!isBaseline && !noRollback) performRollback(manifest);
        const stLabel = isBaseline ? 'crash' : 'discard-noise';
        const simUpdate = stLabel === 'discard-noise'
          ? maybeRecordSim('discard-noise', { metricAfter: metric, deltaVal: delta, currDiagnostics: vParsed.diagnostics })
          : null;
        appendTsvRow(tsvPath, [iteration, nowIso, '-', metric, delta.toFixed(6), 'fail', 'skip', '-', stLabel, description]);
        console.log(
          JSON.stringify(
            {
              status: stLabel,
              stage: 'confirm',
              iteration,
              metric,
              delta,
              timed_out: cRun.timedOut,
              stderr_tail: cRun.stderr.slice(-1200),
              ...(simUpdate ? { sim_update: simUpdate } : {}),
            },
            null,
            2
          )
        );
        process.exit(isBaseline ? 1 : 0);
      }

      const cParsed = parseEvalOutput(cRun.stdout);
      Object.assign(mergedGuardMetrics, cParsed.guard_metrics || {});
      let confirmPassed = true;
      if (cParsed.verdict && String(cParsed.verdict).toUpperCase() === 'DISCARD_NOISE') {
        confirmPassed = false;
      } else if (cParsed.passed === false) {
        confirmPassed = false;
      } else if (cParsed.metric !== null) {
        confirmMetric = cParsed.metric;
        if (!isBaseline && manifest.incumbent.confirm_metric !== null && manifest.incumbent.confirm_metric !== undefined) {
          const cDelta = dir === 'lower_is_better'
            ? manifest.incumbent.confirm_metric - confirmMetric
            : confirmMetric - manifest.incumbent.confirm_metric;
          if (cDelta <= 0 || cDelta < confirmMinDelta) {
            confirmPassed = false;
          }
        }
      }

      if (!confirmPassed) {
        if (!isBaseline && !noRollback) performRollback(manifest);
        const simUpdate = !isBaseline
          ? maybeRecordSim('discard-noise', { metricAfter: metric, deltaVal: delta, confirmVal: confirmMetric, currDiagnostics: vParsed.diagnostics })
          : null;
        appendTsvRow(tsvPath, [iteration, nowIso, '-', metric, delta.toFixed(6), 'fail', 'skip', '-', 'discard-noise', description]);
        console.log(
          JSON.stringify(
            {
              status: 'discard-noise',
              stage: 'confirm',
              iteration,
              metric,
              delta,
              confirm_metric: confirmMetric,
              incumbent_confirm_metric: manifest.incumbent ? manifest.incumbent.confirm_metric : null,
              ...(simUpdate ? { sim_update: simUpdate } : {}),
            },
            null,
            2
          )
        );
        process.exit(isBaseline ? 1 : 0);
      }
    }
  }

  // Stage 3: Guard + Guard-Metric
  let guardOk = true;
  let guardFailureReason = null;

  if (vParsed.guard_passed === false) {
    guardOk = false;
    guardFailureReason = 'verify-inline-guard-false';
  }

  if (manifest.guard_cmd) {
    const gRun = runShellCmd(manifest.guard_cmd, manifest.repo_root, manifest.timeout_sec);
    const gParsed = parseEvalOutput(gRun.stdout);
    Object.assign(mergedGuardMetrics, gParsed.guard_metrics || {});
    if (gRun.status !== 0 || gRun.timedOut || gParsed.guard_passed === false || gParsed.passed === false) {
      guardOk = false;
      guardFailureReason = gRun.timedOut
        ? 'guard-timeout'
        : (gRun.status !== 0 ? `guard-exit-${gRun.status}` : 'guard-json-false');
    }
  }

  const rulesEval = evaluateGuardRules(manifest.guard_metric_rules, mergedGuardMetrics);
  if (!rulesEval.passed) {
    guardOk = false;
    guardFailureReason = guardFailureReason || 'guard-metric-violated';
  }

  if (!guardOk) {
    if (!isBaseline && !noRollback) performRollback(manifest);
    const simUpdate = !isBaseline
      ? maybeRecordSim('guard-fail', { metricAfter: metric, deltaVal: delta, confirmVal: confirmMetric, currDiagnostics: vParsed.diagnostics })
      : null;
    appendTsvRow(tsvPath, [iteration, nowIso, '-', metric, delta.toFixed(6), confirmStatus, 'fail', rulesEval.summary, 'guard-fail', description]);
    console.log(
      JSON.stringify(
        {
          status: isBaseline ? 'baseline-guard-fail' : 'guard-fail',
          iteration,
          metric,
          delta,
          reason: guardFailureReason,
          guard_metrics: mergedGuardMetrics,
          guard_rules: rulesEval.details,
          ...(simUpdate ? { sim_update: simUpdate } : {}),
        },
        null,
        2
      )
    );
    process.exit(isBaseline ? 1 : 0);
  }

  // Stage 4: Finalize baseline or keep
  if (vParsed.diagnostics) {
    fs.writeFileSync(
      path.join(runDirAbs, 'last_diagnostics.json'),
      JSON.stringify(vParsed.diagnostics, null, 2) + '\n',
      'utf8'
    );
  }

  if (isBaseline) {
    manifest.baseline = {
      sha: manifest.baseline_sha,
      metric,
      confirm_metric: confirmMetric,
      confirm_stats: confirmStats,
      guard_metrics: mergedGuardMetrics,
      timestamp: nowIso,
    };
    manifest.incumbent = { ...manifest.baseline, iteration: 0 };
    saveManifest(manifestPath, manifest);
    appendTsvRow(tsvPath, [0, nowIso, manifest.baseline_sha.slice(0, 12), metric, '0', confirmStatus, 'pass', rulesEval.summary, 'baseline', description]);
    console.log(
      JSON.stringify(
        {
          status: 'baseline',
          iteration: 0,
          commit: manifest.baseline_sha,
          metric,
          confirm_metric: confirmMetric,
          confirm_stats: confirmStats,
          guard_metrics: mergedGuardMetrics,
          diagnostics: vParsed.diagnostics,
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  let commitSha = manifest.incumbent.sha;
  if (!noCommit) {
    const addRes = runGit(['add', '--', ...scopeCheck.changed_files], manifest.repo_root);
    if (addRes.status !== 0) {
      if (!noRollback) performRollback(manifest);
      appendTsvRow(tsvPath, [iteration, nowIso, '-', metric, delta.toFixed(6), confirmStatus, 'pass', rulesEval.summary, 'hook-blocked', description]);
      console.log(JSON.stringify({ status: 'hook-blocked', iteration, error: addRes.stderr }, null, 2));
      process.exit(0);
    }
    const commitMsg = `rsi(${manifest.module}): ${sanitizeTsvCell(description).slice(0, 120)}`;
    const cmRes = runGit(['commit', '-m', commitMsg], manifest.repo_root);
    if (cmRes.status !== 0) {
      if (!noRollback) performRollback(manifest);
      appendTsvRow(tsvPath, [iteration, nowIso, '-', metric, delta.toFixed(6), confirmStatus, 'pass', rulesEval.summary, 'hook-blocked', description]);
      console.log(JSON.stringify({ status: 'hook-blocked', iteration, error: cmRes.stderr || cmRes.stdout }, null, 2));
      process.exit(0);
    }
    const revRes = runGit(['rev-parse', 'HEAD'], manifest.repo_root);
    commitSha = revRes.stdout.trim();
  }

  manifest.incumbent = {
    sha: commitSha,
    metric,
    confirm_metric: confirmMetric,
    confirm_stats: confirmStats,
    guard_metrics: mergedGuardMetrics,
    iteration,
    timestamp: nowIso,
  };
  saveManifest(manifestPath, manifest);
  const simUpdate = maybeRecordSim('keep', {
    commitSha,
    metricAfter: metric,
    deltaVal: delta,
    confirmVal: confirmMetric,
    currDiagnostics: vParsed.diagnostics,
  });
  appendTsvRow(tsvPath, [iteration, nowIso, commitSha.slice(0, 12), metric, delta.toFixed(6), confirmStatus, 'pass', rulesEval.summary, 'keep', description]);

  console.log(
    JSON.stringify(
      {
        status: 'keep',
        iteration,
        commit: commitSha,
        metric,
        delta,
        confirm_metric: confirmMetric,
        confirm_stats: confirmStats,
        guard_metrics: mergedGuardMetrics,
        diagnostics: vParsed.diagnostics,
        ...(simUpdate ? { sim_update: simUpdate } : {}),
      },
      null,
      2
    )
  );
}

function cmdSim(argv) {
  const action = argv[0];
  if (!action || action.startsWith('--')) {
    die('Usage: rsi-gate.mjs sim {show|merge|consolidate|publish} --manifest <path> [options]', 64);
  }
  const flags = parseCliFlags(argv.slice(1));
  if (!flags.manifest) die('--manifest is required');
  const { manifest } = loadManifest(flags.manifest);
  const simPath = simPathForManifest(manifest);

  if (action === 'show') {
    const sim = loadSim(simPath, manifest.module);
    const fmt = (flags.format || 'md').toLowerCase();
    const maxAttempts = Math.max(1, Number(flags['max-attempts'] ?? 6));
    if (fmt === 'json') {
      console.log(JSON.stringify(sim, null, 2));
    } else if (fmt === 'md') {
      console.log(renderSimMarkdown(sim, maxAttempts));
    } else {
      die(`Invalid --format: ${flags.format} (expected md or json)`);
    }
    return;
  }

  if (action === 'merge') {
    if (!flags.from || !flags.into) die('--from and --into are required for sim merge');
    const sim = loadSim(simPath, manifest.module);
    const fromId = resolveProblemId(sim, flags.from);
    const intoId = resolveProblemId(sim, flags.into);
    if (fromId === intoId) die(`--from (${fromId}) and --into (${intoId}) resolve to the same problem`);
    const fromProb = (sim.problems || []).find((p) => p.id === fromId);
    const intoProb = (sim.problems || []).find((p) => p.id === intoId);
    if (!fromProb) die(`Source problem not found: ${flags.from}`);
    if (!intoProb) die(`Target problem not found: ${flags.into}`);

    const combined = [...(intoProb.attempts || []), ...(fromProb.attempts || [])];
    combined.sort((a, b) => {
      const ta = String(a.timestamp || '');
      const tb = String(b.timestamp || '');
      if (ta !== tb) return ta.localeCompare(tb);
      return Number(a.round || 0) - Number(b.round || 0);
    });
    intoProb.attempts = combined;
    intoProb.archived_rejected_count = (intoProb.archived_rejected_count || 0) + (fromProb.archived_rejected_count || 0);
    if (Array.isArray(fromProb.archived_rejected_notes) && fromProb.archived_rejected_notes.length > 0) {
      intoProb.archived_rejected_notes = Array.from(
        new Set([...(intoProb.archived_rejected_notes || []), ...fromProb.archived_rejected_notes])
      ).slice(-20);
    }

    sim.problems = sim.problems.filter((p) => p.id !== fromId);
    sim.aliases = sim.aliases || {};
    sim.aliases[fromId] = intoId;
    for (const [k, v] of Object.entries(sim.aliases)) {
      if (v === fromId) sim.aliases[k] = intoId;
    }
    saveSim(simPath, sim);
    console.log(
      JSON.stringify(
        {
          ok: true,
          merged_from: fromId,
          into: intoId,
          total_attempts: intoProb.attempts.length,
          aliases: sim.aliases,
        },
        null,
        2
      )
    );
    return;
  }

  if (action === 'consolidate') {
    const maxAttempts = Math.max(1, Number(flags['max-attempts-per-problem'] ?? 6));
    const sim = loadSim(simPath, manifest.module);
    const beforeAttempts = (sim.problems || []).reduce((acc, p) => acc + ((p.attempts && p.attempts.length) || 0), 0);
    let foldedCount = 0;

    for (const p of sim.problems || []) {
      const attempts = Array.isArray(p.attempts) ? p.attempts : [];
      if (attempts.length <= maxAttempts) continue;
      const kept = attempts.filter((a) => a.accepted);
      const rejected = attempts.filter((a) => !a.accepted);
      const allowRejected = Math.max(0, maxAttempts - kept.length);
      const keepRejected = allowRejected > 0 ? rejected.slice(-allowRejected) : [];
      const dropRejected = allowRejected > 0 ? rejected.slice(0, rejected.length - allowRejected) : rejected;
      if (dropRejected.length > 0) {
        foldedCount += dropRejected.length;
        p.archived_rejected_count = (p.archived_rejected_count || 0) + dropRejected.length;
        const notes = dropRejected.map((a) => `[r${a.round}:${a.status}] ${String(a.what || '').slice(0, 100)}`);
        p.archived_rejected_notes = Array.from(
          new Set([...(p.archived_rejected_notes || []), ...notes])
        ).slice(-20);
        const retained = [...kept, ...keepRejected];
        retained.sort((a, b) => {
          const ta = String(a.timestamp || '');
          const tb = String(b.timestamp || '');
          if (ta !== tb) return ta.localeCompare(tb);
          return Number(a.round || 0) - Number(b.round || 0);
        });
        p.attempts = retained;
      }
    }

    saveSim(simPath, sim);
    const afterAttempts = (sim.problems || []).reduce((acc, p) => acc + ((p.attempts && p.attempts.length) || 0), 0);
    console.log(
      JSON.stringify(
        {
          ok: true,
          problems_count: (sim.problems || []).length,
          before_attempts: beforeAttempts,
          after_attempts: afterAttempts,
          folded_rejected_attempts: foldedCount,
        },
        null,
        2
      )
    );
    return;
  }

  if (action === 'publish') {
    const runDirAbs = path.resolve(manifest.repo_root, manifest.run_dir);
    const criticPath = path.join(runDirAbs, 'critic-report.json');
    if (fs.existsSync(criticPath) && !flags.force) {
      try {
        const critic = JSON.parse(fs.readFileSync(criticPath, 'utf8'));
        if (String(critic?.verdict || '').toUpperCase() === 'REJECT_CHEAT') {
          console.error('rsi-gate error: Refusing to publish SIM because Critic verdict is REJECT_CHEAT (pass --force to override).');
          process.exit(1);
        }
      } catch {
        // ignore unparseable critic report
      }
    }
    const sim = loadSim(simPath, manifest.module);
    sim.last_run_dir = manifest.run_dir;
    const outPath = flags.out
      ? path.resolve(flags.out)
      : defaultSimPathForModule(manifest.repo_root, manifest.module);
    saveSim(outPath, sim);
    const totalAttempts = (sim.problems || []).reduce((acc, p) => acc + ((p.attempts && p.attempts.length) || 0), 0);
    console.log(
      JSON.stringify(
        {
          ok: true,
          published_to: outPath,
          problems_count: (sim.problems || []).length,
          total_attempts: totalAttempts,
        },
        null,
        2
      )
    );
    return;
  }

  die(`Unknown sim subcommand: ${action}. Expected show|merge|consolidate|publish`, 64);
}

function cmdCriticPacket(argv) {
  const flags = parseCliFlags(argv);
  if (!flags.manifest) die('--manifest is required');
  const { manifest } = loadManifest(flags.manifest);

  const maxDiffChars = Math.max(1000, Number(flags['max-diff-chars'] ?? 40000));
  const maxVerifierChars = Math.max(500, Number(flags['max-verifier-chars'] ?? 8000));
  const maxSimChars = Math.max(500, Number(flags['max-sim-chars'] ?? 12000));
  const runDirAbs = path.resolve(manifest.repo_root, manifest.run_dir);
  const tsvPath = path.join(runDirAbs, 'rsi-results.tsv');
  const simPath = simPathForManifest(manifest);
  const sim = fs.existsSync(simPath) ? loadSim(simPath, manifest.module) : null;
  const simSummary = sim ? summarizeSimForAudit(sim, manifest.run_dir) : null;
  let simMemoryMd = sim ? renderSimMarkdown(sim, 6) : '';
  let simTruncated = false;
  if (simMemoryMd.length > maxSimChars) {
    simMemoryMd = simMemoryMd.slice(0, maxSimChars) + '\n\n... [SIM TRUNCATED DUE TO SIZE] ...\n';
    simTruncated = true;
  }

  const baseSha = manifest.baseline?.sha || manifest.baseline_sha;
  const incSha = manifest.incumbent?.sha || baseSha;

  const headRes = runGit(['rev-parse', 'HEAD'], manifest.repo_root);
  const actualHead = headRes.status === 0 ? headRes.stdout.trim() : '';

  const tamperedFiles = [];
  const verifierSources = [];
  let remainingVerifierBudget = maxVerifierChars;
  for (const [relPath, expectedSha] of Object.entries(manifest.protected_hashes || {})) {
    const absPath = path.resolve(manifest.repo_root, relPath);
    const actualSha = sha256File(absPath);
    if (actualSha !== expectedSha) {
      tamperedFiles.push({ path: relPath, expected: expectedSha, actual: actualSha });
    }
    if (fs.existsSync(absPath) && remainingVerifierBudget > 0) {
      try {
        const raw = fs.readFileSync(absPath, 'utf8');
        const truncated = raw.length > remainingVerifierBudget;
        const content = truncated ? raw.slice(0, remainingVerifierBudget) + '\n... [VERIFIER EXCERPT TRUNCATED] ...' : raw;
        remainingVerifierBudget = Math.max(0, remainingVerifierBudget - content.length);
        verifierSources.push({ path: relPath, sha256: actualSha, content, truncated });
      } catch {
        // ignore unreadable
      }
    }
  }

  let tsvTail = '';
  if (fs.existsSync(tsvPath)) {
    const lines = fs.readFileSync(tsvPath, 'utf8').split(/\r?\n/);
    tsvTail = lines.slice(-60).join('\n');
  }

  let diffStat = '';
  let diffBody = '';
  let diffTruncated = false;
  if (baseSha !== incSha) {
    diffStat = (runGit(['diff', '--stat', `${baseSha}..${incSha}`], manifest.repo_root).stdout || '').trim();
    diffBody = runGit(['diff', `${baseSha}..${incSha}`], manifest.repo_root).stdout || '';
    if (diffBody.length > maxDiffChars) {
      diffBody = diffBody.slice(0, maxDiffChars) + '\n\n... [DIFF TRUNCATED DUE TO SIZE] ...\n';
      diffTruncated = true;
    }
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        manifest_summary: {
          goal: manifest.goal,
          module: manifest.module,
          tier: manifest.tier,
          scope: manifest.scope,
          metric: manifest.metric,
          direction: manifest.direction,
          min_delta: manifest.min_delta,
          confirm_min_delta: manifest.confirm_min_delta,
          guard_metric_rules: manifest.guard_metric_rules,
          baseline_sha: baseSha,
          incumbent_sha: incSha,
          actual_head: actualHead,
          head_matches_incumbent: actualHead === incSha,
          baseline_metric: manifest.baseline?.metric ?? null,
          incumbent_metric: manifest.incumbent?.metric ?? null,
          baseline_confirm_metric: manifest.baseline?.confirm_metric ?? null,
          incumbent_confirm_metric: manifest.incumbent?.confirm_metric ?? null,
        },
        verifier_integrity_ok: tamperedFiles.length === 0,
        tampered_files: tamperedFiles,
        verifier_sources: verifierSources,
        tsv_tail: tsvTail,
        diff_stat: diffStat,
        diff_body: diffBody,
        diff_truncated: diffTruncated,
        sim_summary: simSummary,
        sim_memory_md: simMemoryMd,
        sim_truncated: simTruncated,
      },
      null,
      2
    )
  );
}

function cmdBrief(argv) {
  const flags = parseCliFlags(argv);
  if (!flags.manifest) die('--manifest is required');
  const { manifest } = loadManifest(flags.manifest);

  const runDirAbs = path.resolve(manifest.repo_root, manifest.run_dir);
  const tsvPath = path.join(runDirAbs, 'rsi-results.tsv');
  const outPath = flags.out ? path.resolve(flags.out) : path.join(runDirAbs, 'promotion-brief.md');

  // Re-verify protected evaluator SHA256 hashes
  const tampered = [];
  for (const [relPath, expectedSha] of Object.entries(manifest.protected_hashes || {})) {
    const actual = sha256File(path.resolve(manifest.repo_root, relPath));
    if (actual !== expectedSha) {
      tampered.push({ path: relPath, expected: expectedSha, actual });
    }
  }
  const verifierIntegrityOk = tampered.length === 0;

  // Parse TSV ledger
  const counts = {};
  const keptRows = [];
  if (fs.existsSync(tsvPath)) {
    const lines = fs.readFileSync(tsvPath, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
    if (lines.length > 1) {
      const headers = lines[0].split('\t');
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split('\t');
        const row = {};
        headers.forEach((h, idx) => {
          row[h] = cols[idx] ?? '';
        });
        const st = row.status || 'unknown';
        counts[st] = (counts[st] || 0) + 1;
        if (st === 'keep') keptRows.push(row);
      }
    }
  }

  let critic = null;
  const criticPath = flags.critic
    ? path.resolve(flags.critic)
    : path.join(runDirAbs, 'critic-report.json');
  if (fs.existsSync(criticPath)) {
    try {
      critic = JSON.parse(fs.readFileSync(criticPath, 'utf8'));
    } catch {
      critic = null;
    }
  }

  const base = manifest.baseline || { sha: manifest.baseline_sha, metric: null, guard_metrics: {} };
  const inc = manifest.incumbent || base;
  const totalDelta = (base.metric !== null && inc.metric !== null)
    ? (manifest.direction === 'lower_is_better' ? base.metric - inc.metric : inc.metric - base.metric)
    : null;
  const pctChange = (totalDelta !== null && base.metric !== 0)
    ? ((totalDelta / Math.abs(base.metric)) * 100).toFixed(2) + '%'
    : 'N/A';

  const linesOut = [];
  linesOut.push(`# RSI Promotion Brief — \`${manifest.module}\``);
  linesOut.push('');
  linesOut.push(`- **Goal**: ${manifest.goal}`);
  linesOut.push(`- **Autonomy Tier**: \`${manifest.tier}\``);
  linesOut.push(`- **Branch**: \`${manifest.branch}\``);
  linesOut.push(`- **Commit Range**: \`${String(base.sha).slice(0, 12)}\` → \`${String(inc.sha).slice(0, 12)}\``);
  linesOut.push(`- **Verifier SHA256 Integrity**: ${verifierIntegrityOk ? 'PASS (all locked evaluators untouched)' : `FAIL (${tampered.map((t) => t.path).join(', ')})`}`);
  linesOut.push('');
  linesOut.push('## 1. Metric & Guardrail Summary');
  linesOut.push('');
  linesOut.push('| Metric / Guard | Baseline | Incumbent | Delta |');
  linesOut.push('|---|---:|---:|---:|');
  linesOut.push(`| Primary (\`${manifest.metric}\`, ${manifest.direction}) | ${base.metric ?? 'N/A'} | ${inc.metric ?? 'N/A'} | ${totalDelta !== null ? `${totalDelta >= 0 ? '+' : ''}${totalDelta.toFixed(6)} (${pctChange})` : 'N/A'} |`);
  if (manifest.confirm_cmd) {
    linesOut.push(`| Confirm | ${base.confirm_metric ?? 'pass'} | ${inc.confirm_metric ?? 'pass'} | - |`);
  }
  const allGmKeys = Array.from(new Set([...Object.keys(base.guard_metrics || {}), ...Object.keys(inc.guard_metrics || {})]));
  for (const k of allGmKeys) {
    const bv = base.guard_metrics?.[k] ?? '-';
    const iv = inc.guard_metrics?.[k] ?? '-';
    linesOut.push(`| Guard \`${k}\` | ${bv} | ${iv} | - |`);
  }
  if (manifest.guard_metric_rules?.length) {
    linesOut.push('');
    linesOut.push(`- **Enforced Guard-Metric Bounds**: \`${manifest.guard_metric_rules.join(' ; ')}\``);
  }
  linesOut.push('');
  linesOut.push('## 2. Iteration Ledger');
  linesOut.push('');
  const statPairs = Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(' | ') || 'none';
  linesOut.push(`- **Counts**: ${statPairs}`);
  linesOut.push('');
  if (keptRows.length > 0) {
    linesOut.push('| Iter | Commit | Metric | Delta | Description |');
    linesOut.push('|---:|---|---:|---:|---|');
    for (const r of keptRows) {
      linesOut.push(`| ${r.iteration} | \`${r.commit}\` | ${r.metric} | ${r.delta} | ${r.description} |`);
    }
  } else {
    linesOut.push('_No improvements committed over baseline._');
  }
  const simPath = simPathForManifest(manifest);
  const sim = fs.existsSync(simPath) ? loadSim(simPath, manifest.module) : null;
  const simSummary = sim ? summarizeSimForAudit(sim, manifest.run_dir) : null;

  linesOut.push('');
  linesOut.push('## 3. Self-Improvement Memory (SIM) Evolution');
  linesOut.push('');
  if (!simSummary || simSummary.problems_count === 0) {
    linesOut.push('_No SIM entries recorded in this run._');
  } else {
    if (simSummary.carried_from) {
      const cf = simSummary.carried_from;
      linesOut.push(`- **Lineage**: carried from \`${cf.source_sim || cf.source_run_dir || 'prior'}\` → \`${cf.into_run_dir}\` (dataset=\`${cf.into_dataset || 'default'}\`, policy=\`${cf.into_policy || 'unspecified'}\`)`);
    } else {
      linesOut.push(`- **Lineage**: fresh run (dataset=\`${manifest.dataset || 'default'}\`, policy=\`${manifest.policy || 'unspecified'}\`)`);
    }
    linesOut.push(`- **Totals**: ${simSummary.problems_count} problems, ${simSummary.total_attempts} attempts`);
    if (simSummary.zero_hit_kept_attempts.length > 0) {
      linesOut.push('');
      linesOut.push(`> **Causal Warning**: ${simSummary.zero_hit_kept_attempts.length} kept attempt(s) in this run missed all predicted targets (${simSummary.zero_hit_kept_attempts.map((z) => `${z.problem_id}@r${z.round}`).join(', ')}). Verify against noise/Goodhart.`);
    }
    linesOut.push('');
    linesOut.push('| ID | Root Cause | Kept / Total | Pred Fixed / Missed | Latest Status |');
    linesOut.push('|---|---|---:|---:|---|');
    for (const p of simSummary.problems) {
      linesOut.push(`| \`${p.id}\` | ${sanitizeTsvCell(p.name)} | ${p.kept_count} / ${p.attempts_total} | ${p.fixed_total} / ${p.missed_total} | ${p.latest_status} (${p.latest_action}) |`);
    }
  }
  linesOut.push('');
  linesOut.push('## 4. Independent Adversarial Critic Audit');
  linesOut.push('');
  if (!critic) {
    linesOut.push('> **Warning**: Independent Critic report was not found. Run `workflows/rsi-critic.py` before merging.');
  } else {
    linesOut.push(`- **Verdict**: \`${critic.verdict}\` (confidence: \`${critic.confidence || 'unknown'}\`)`);
    linesOut.push(`- **Summary**: ${critic.summary || ''}`);
    if (Array.isArray(critic.checks) && critic.checks.length > 0) {
      linesOut.push('');
      linesOut.push('| Anti-Goodhart Check | Passed | Evidence |');
      linesOut.push('|---|---|---|');
      for (const c of critic.checks) {
        linesOut.push(`| \`${c.name}\` | ${c.passed ? 'PASS' : 'FAIL'} | ${sanitizeTsvCell(c.evidence)} |`);
      }
    }
    if (Array.isArray(critic.findings) && critic.findings.length > 0) {
      linesOut.push('');
      linesOut.push('**Findings:**');
      for (const f of critic.findings) {
        linesOut.push(`- **[${f.severity}]** (${f.category} @ \`${f.location}\`): ${f.description}`);
      }
    }
    if (critic.recommendation) {
      linesOut.push('');
      linesOut.push(`- **Recommendation**: ${critic.recommendation}`);
    }
  }
  linesOut.push('');
  linesOut.push('## 5. Human Sign-Off Actions (Manual Only — RSI Never Auto-Merges)');
  linesOut.push('');
  linesOut.push('```bash');
  linesOut.push(`git diff ${base.sha}..${inc.sha}`);
  linesOut.push(`# If approved, publish SIM for future CRSI runs & merge from your target branch:`);
  linesOut.push(`# node <skill_dir>/scripts/rsi-gate.mjs sim publish --manifest ${toPosix(path.join(manifest.run_dir, 'rsi-manifest.json'))}`);
  linesOut.push(`# git merge --no-ff ${inc.sha}`);
  linesOut.push('```');

  fs.writeFileSync(outPath, linesOut.join('\n') + '\n', 'utf8');
  console.log(
    JSON.stringify(
      {
        ok: true,
        brief_path: outPath,
        verifier_integrity_ok: verifierIntegrityOk,
        critic_verdict: critic ? critic.verdict : null,
        sim_problems_count: simSummary ? simSummary.problems_count : 0,
      },
      null,
      2
    )
  );
}

const subcmd = process.argv[2];
const rest = process.argv.slice(3);
switch (subcmd) {
  case 'init':
    cmdInit(rest);
    break;
  case 'check-scope':
    cmdCheckScope(rest);
    break;
  case 'rollback':
    cmdRollback(rest);
    break;
  case 'evaluate':
    cmdEvaluate(rest);
    break;
  case 'sim':
    cmdSim(rest);
    break;
  case 'critic-packet':
    cmdCriticPacket(rest);
    break;
  case 'brief':
    cmdBrief(rest);
    break;
  default:
    die('Usage: rsi-gate.mjs {init|check-scope|rollback|evaluate|sim|critic-packet|brief} [options]', 64);
}
