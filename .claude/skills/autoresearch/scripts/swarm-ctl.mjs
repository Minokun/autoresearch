#!/usr/bin/env node

// Zero-dependency state & board controller for multi-agent autoresearch swarms.
// Protects swarm-state.json and append-only swarm-board.jsonl with an exclusive
// file lock (<run_dir>/.swarm.lock) supporting backoff retry and >30s stale expiry.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const STALE_LOCK_MS = 30_000;
const LOCK_TIMEOUT_MS = 45_000;

const VALID_MODES = new Set(['experiment', 'debate', 'pipeline']);
const VALID_DIRECTIONS = new Set(['higher_is_better', 'lower_is_better']);
const VALID_PROPOSE_CHANNELS = new Set(['debate', 'wildcard', 'pipeline']);
const VALID_VERDICTS = new Set(['challenge', 'approve', 'block_cheat']);
const VALID_REVISE_ACTIONS = new Set(['implement', 'drop']);
const VALID_OUTCOMES = new Set([
  'promoted',
  'discarded',
  'discarded_noise',
  'rejected_cheat',
  'stale_base',
  'repair_requested',
]);
const VALID_CHANGE_KINDS = new Set(['structural_new', 'bugfix_on_prior', 'param_tweak']);
const VALID_CLOSE_REASONS = new Set([
  'converged',
  'budget_exhausted',
  'plateau',
  'user_stop',
  'found_repro',
  'pivot_scope',
  'scope_exhausted',
]);
const VALID_BOARD_CHANNELS = new Set([
  'control',
  'debate',
  'submit',
  'wildcard',
  'pipeline',
  'all',
]);
const IN_FLIGHT_PROPOSAL_STATES = new Set([
  'PROPOSED',
  'REVISED',
  'IMPLEMENTING',
]);
const REPAIR_PROPOSAL_STATES = new Set(['REPAIR_REQUESTED']);
const TERMINAL_PROPOSAL_STATES = new Set([
  'PROMOTED',
  'DISCARDED',
  'DISCARDED_NOISE',
  'DISCARDED_LOCAL',
  'VERIFIED_NO_CHANGE',
  'REJECTED_CHEAT',
  'STALE_BASE',
  'DROPPED',
]);
const TERMINAL_CANDIDATE_STATES = new Set([
  'PROMOTED',
  'DISCARDED',
  'DISCARDED_NOISE',
  'REJECTED_CHEAT',
  'STALE_BASE',
]);

const BOOLEAN_FLAGS = new Set([
  'shared-resource', 'require-pre-reg', 'force', 'slim', 'summary', 'pretty', 'help',
  'invalidate-repairs', 'skip-repair-cleanup',
]);
let PRETTY_JSON = process.env.AR_PRETTY_JSON === '1';

const HASH_SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  '.autoresearch-worktrees',
  'autoresearch',
  '.venv',
  'venv',
  '__pycache__',
]);

const DEDUP_CANDIDATE_STATES = new Set([
  'QUEUED_FOR_GATE',
  'GATE_VERIFY',
  'REPAIR_REQUESTED',
  'PROMOTED',
  'DISCARDED_NOISE',
  'REJECTED_CHEAT',
  'DISCARDED',
]);

const DEDUP_OUTCOMES = new Set([
  'promoted',
  'discarded_noise',
  'rejected_cheat',
  'discarded',
  'repair_requested',
]);

class CliError extends Error {
  constructor(message, { exitCode = 2, reason = 'invalid_args', extra = {} } = {}) {
    super(message);
    this.exitCode = exitCode;
    this.reason = reason;
    this.extra = extra;
  }
}

class RejectError extends Error {
  constructor(payload, exitCode = 3) {
    super(payload?.reason || 'rejected');
    this.payload = payload;
    this.exitCode = exitCode;
  }
}

function reject3(payload) {
  throw new RejectError(payload, 3);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function emit(obj, exitCode = 0) {
  process.stdout.write(JSON.stringify(obj, null, PRETTY_JSON ? 2 : undefined) + '\n');
  if (exitCode !== 0) {
    process.exit(exitCode);
  }
}

function summarizeBoardEvent(ev) {
  const out = { ...ev };
  for (const key of ['hypothesis', 'description', 'evidence', 'text']) {
    if (typeof out[key] === 'string' && out[key].length > 160) {
      out[key] = out[key].slice(0, 157) + '...';
    }
  }
  return out;
}

const SWARM_HELP = {
  top: [
    'Usage: swarm-ctl.mjs <subcommand> [flags]',
    '',
    'Subcommands:',
    '  init           Initialize swarm-state.json & swarm-board.jsonl',
    '  propose        Submit a hypothesis proposal (debate|wildcard|pipeline)',
    '  critique       Post live-critic verdict (challenge|approve|block_cheat)',
    '  revise         Worker action after critique (implement|drop)',
    '  discard-local  Record local fast-verify failure and unlock scopes',
    '  submit         Enqueue verified candidate commit onto evaluation gate',
    '  next-eval      Pop next QUEUED_FOR_GATE candidate (marks stale bases STALE_BASE)',
    '  resolve        Finalize GATE_VERIFY outcome (promoted|discarded|discarded_noise|rejected_cheat|stale_base)',
    '  board          Read swarm-board.jsonl incrementally (--since, --channel, --limit)',
    '  status         Inspect swarm state & stall detection',
    '  sync-incumbent Synchronize incumbent SHA/metric and mark stale queued candidates',
    '  close          Close swarm (converged|budget_exhausted|plateau|user_stop|found_repro|pivot_scope|scope_exhausted)',
    '  hash-files     Compute deterministic SHA256 hash over scoped files',
    '',
    'Valid Enums (case-insensitive):',
    '  --mode         experiment | debate | pipeline',
    '  --direction    higher_is_better | lower_is_better',
    '  --channel      debate | wildcard | pipeline (board adds: control | submit | all)',
    '  --change-kind  structural_new | bugfix_on_prior | param_tweak',
    '  --verdict      challenge | approve | block_cheat',
    '  --action       implement | drop',
    '  --outcome      promoted | discarded | discarded_noise | rejected_cheat | stale_base',
    '  --reason       converged | budget_exhausted | plateau | user_stop | found_repro | pivot_scope | scope_exhausted',
  ],
  init: [
    'Usage: swarm-ctl.mjs init --run-dir <dir> --mode <experiment|debate|pipeline> --incumbent-sha <sha> [--incumbent-metric <num>] [--direction <higher_is_better|lower_is_better>] [--budget <N>] [--critique-cap <N>] [--shared-resource] [--pretty]',
  ],
  propose: [
    'Usage: swarm-ctl.mjs propose --state <path> --worker <name> --channel <debate|wildcard|pipeline> --problem-id <id> --hypothesis <text> [--write-scopes <csv>] [--base-sha <sha>] [--axis <name>] [--change-kind <structural_new|bugfix_on_prior|param_tweak>] [--slim]',
  ],
  critique: [
    'Usage: swarm-ctl.mjs critique --state <path> --proposal <P-001> --critic <name> --verdict <challenge|approve|block_cheat> --notes <text>',
  ],
  revise: [
    'Usage: swarm-ctl.mjs revise --state <path> --proposal <P-001> --worker <name> --action <implement|drop> [--notes <text>]',
  ],
  resolve: [
    'Usage: swarm-ctl.mjs resolve --state <path> --candidate <C-001> --outcome <promoted|discarded|discarded_noise|rejected_cheat|stale_base|repair_requested> [--new-incumbent-sha <sha> | --new-sha <sha>] [--new-metric <num>] [--repair-token <tok>] [--repair-expires-at <iso>] [--notes <text>] [--slim]',
  ],
  'repair-abandon': [
    'Usage: swarm-ctl.mjs repair-abandon --state <path> --candidate <C-001> --worker <name> [--reason <text>]',
  ],
  close: [
    'Usage: swarm-ctl.mjs close --state <path> --reason <converged|budget_exhausted|plateau|user_stop|found_repro|pivot_scope|scope_exhausted>',
  ],
  'sync-incumbent': [
    'Usage: swarm-ctl.mjs sync-incumbent --state <path> --incumbent-sha <sha> [--incumbent-metric <num>] [--reason <text>] [--invalidate-repairs] [--skip-repair-cleanup]',
  ],
};

function printHelp(subcmd) {
  const key = subcmd && SWARM_HELP[subcmd] ? subcmd : 'top';
  process.stdout.write(SWARM_HELP[key].join('\n') + '\n');
}

function parseArgs(argv) {
  if (argv.length === 0) {
    throw new CliError(
      'Usage: swarm-ctl.mjs <init|propose|critique|revise|discard-local|submit|next-eval|resolve|board|status|close|hash-files> [flags]',
      { exitCode: 2, reason: 'usage' }
    );
  }
  const subcommand = argv[0];
  if (subcommand === '--help' || subcommand === '-h' || subcommand === 'help') {
    return { subcommand: '__help__', flags: {}, positional: argv.slice(1) };
  }
  const flags = {};
  const positional = [];

  for (let i = 1; i < argv.length; i += 1) {
    const tok = argv[i];
    if (!tok.startsWith('--')) {
      if (tok === '-h') {
        flags.help = true;
      } else {
        positional.push(tok);
      }
      continue;
    }
    const eqIdx = tok.indexOf('=');
    if (eqIdx !== -1) {
      const key = tok.slice(2, eqIdx);
      const rawVal = tok.slice(eqIdx + 1);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = rawVal === 'true' || rawVal === '1';
      } else {
        flags[key] = rawVal;
      }
      continue;
    }
    const key = tok.slice(2);
    if (BOOLEAN_FLAGS.has(key)) {
      flags[key] = true;
      continue;
    }
    if (i + 1 >= argv.length) {
      throw new CliError(`Missing value for flag --${key}`);
    }
    flags[key] = argv[++i];
  }

  if (flags.pretty !== undefined) {
    PRETTY_JSON = Boolean(flags.pretty);
  }
  return { subcommand, flags, positional };
}

function requireString(flags, name) {
  const val = flags[name];
  if (typeof val !== 'string' || val.trim() === '') {
    throw new CliError(`Missing or empty required flag --${name}`);
  }
  return val.trim();
}

function optionalString(flags, name, fallback = undefined) {
  const val = flags[name];
  if (val === undefined) return fallback;
  if (typeof val !== 'string') {
    throw new CliError(`Flag --${name} requires a string value`);
  }
  return val;
}

function parseFiniteNumber(raw, flagName) {
  if (raw === '' || raw === true || raw === false) {
    throw new CliError(`Invalid numeric value for --${flagName}: ${raw}`);
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new CliError(`Invalid numeric value for --${flagName}: ${raw}`);
  }
  return num;
}

function parseInteger(raw, flagName, { min = 0 } = {}) {
  const num = parseFiniteNumber(raw, flagName);
  if (!Number.isInteger(num) || num < min) {
    throw new CliError(`Flag --${flagName} must be an integer >= ${min}, got: ${raw}`);
  }
  return num;
}

function parseCsvList(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function scopeMatches(pattern, target) {
  const p = pattern.trim().replace(/^\.\//, '');
  const t = target.trim().replace(/^\.\//, '');
  if (!p || !t) return false;
  if (p === t) return true;
  const starIdx = p.indexOf('*');
  if (starIdx !== -1) {
    const prefix = p.slice(0, starIdx);
    if (prefix === '') return true;
    const prefixNoSlash = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
    return t.startsWith(prefix) || t === prefixNoSlash;
  }
  const pDir = p.endsWith('/') ? p : `${p}/`;
  return t.startsWith(pDir);
}

function scopesOverlap(a, b) {
  return scopeMatches(a, b) || scopeMatches(b, a);
}

async function withLock(runDir, fn) {
  fs.mkdirSync(runDir, { recursive: true });
  const lockPath = path.join(runDir, '.swarm.lock');
  const token = `${process.pid}-${crypto.randomUUID()}`;
  const startMs = Date.now();
  let attempt = 0;

  while (true) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      try {
        fs.writeFileSync(
          fd,
          JSON.stringify({ pid: process.pid, token, acquired_at: new Date().toISOString() }) + '\n',
          'utf8'
        );
      } finally {
        fs.closeSync(fd);
      }
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') {
        throw err;
      }

      let isStale = false;
      try {
        const stat = fs.statSync(lockPath);
        if (Date.now() - stat.mtimeMs > STALE_LOCK_MS) {
          isStale = true;
        }
      } catch (statErr) {
        if (statErr.code === 'ENOENT') {
          continue;
        }
      }

      if (isStale) {
        try {
          fs.unlinkSync(lockPath);
        } catch (unlinkErr) {
          if (unlinkErr.code !== 'ENOENT') {
            throw unlinkErr;
          }
        }
        continue;
      }

      if (Date.now() - startMs > LOCK_TIMEOUT_MS) {
        throw new CliError(`Timed out waiting for lock ${lockPath}`, {
          exitCode: 1,
          reason: 'lock_timeout',
        });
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
      // Ignore if lock was already removed or invalidated.
    }
  }
}

function readState(statePath) {
  if (!fs.existsSync(statePath)) {
    throw new CliError(`State file not found: ${statePath}`, {
      exitCode: 2,
      reason: 'state_not_found',
    });
  }
  const raw = fs.readFileSync(statePath, 'utf8');
  return JSON.parse(raw);
}

function writeStateAtomic(statePath, state) {
  const dir = path.dirname(statePath);
  const tmpPath = path.join(
    dir,
    `.swarm-state.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`
  );
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, statePath);
}

function appendBoardEvent(boardPath, state, channel, type, payload = {}) {
  const ts = new Date().toISOString();
  const seq = state.next_seq;
  state.next_seq += 1;
  state.last_event_at = ts;
  const event = {
    seq,
    ts,
    channel,
    type,
    ...payload,
  };
  fs.appendFileSync(boardPath, JSON.stringify(event) + '\n', 'utf8');
  return event;
}

function readBoardEvents(boardPath) {
  if (!fs.existsSync(boardPath)) return [];
  const raw = fs.readFileSync(boardPath, 'utf8');
  const events = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    events.push(JSON.parse(trimmed));
  }
  return events;
}

function resolvePaths(flags) {
  const statePath = path.resolve(requireString(flags, 'state'));
  const runDir = path.dirname(statePath);
  const boardPath = path.join(runDir, 'swarm-board.jsonl');
  return { statePath, runDir, boardPath };
}

function formatId(prefix, index) {
  return `${prefix}-${String(index).padStart(3, '0')}`;
}

function isIsoExpired(iso, nowMs = Date.now()) {
  if (typeof iso !== 'string' || iso.trim() === '') return false;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return false;
  return ms <= nowMs;
}

function writeFileAtomicSync(fp, data) {
  const tmpPath = `${fp}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  try {
    fs.writeFileSync(tmpPath, data, 'utf8');
    fs.renameSync(tmpPath, fp);
  } catch (err) {
    try { fs.rmSync(tmpPath, { force: true }); } catch { /* ignore */ }
    throw err;
  }
}

// Acquire <run_dir>/.repair.lock strictly OUTSIDE .swarm.lock (zero lock nesting).
function cleanupRepairTokensOutsideSwarmLock(runDir, tokens, reasonText = 'swarm_cleanup') {
  const uniqueTokens = Array.from(new Set((tokens || []).filter((t) => typeof t === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(t))));
  if (uniqueTokens.length === 0) return [];
  const repairsDir = path.join(runDir, 'repairs');
  if (!fs.existsSync(repairsDir)) return [];
  const lockPath = path.join(runDir, '.repair.lock');
  const lockToken = crypto.randomUUID();
  const hostname = os.hostname();
  const deadline = Date.now() + 10_000;
  let acquired = false;

  while (!acquired) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      try {
        fs.writeFileSync(fd, JSON.stringify({
          pid: process.pid,
          host: hostname,
          token: lockToken,
          acquired_at: new Date().toISOString(),
          lease_sec: 60,
        }) + '\n', 'utf8');
      } finally {
        fs.closeSync(fd);
      }
      acquired = true;
      break;
    } catch (err) {
      if (!err || err.code !== 'EEXIST') return [];
      let reclaim = false;
      try {
        const holder = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
        const ageSec = (Date.now() - Date.parse(String(holder?.acquired_at || ''))) / 1000;
        if (holder?.host === hostname && Number.isInteger(Number(holder?.pid))) {
          try { process.kill(Number(holder.pid), 0); } catch (ke) { if (ke && ke.code === 'ESRCH') reclaim = true; }
        } else if (Number.isFinite(ageSec) && ageSec >= 300) {
          reclaim = true;
        }
      } catch {
        try { if ((Date.now() - fs.statSync(lockPath).mtimeMs) / 1000 >= 300) reclaim = true; } catch { continue; }
      }
      if (reclaim) {
        try { fs.rmSync(lockPath, { force: true }); } catch { /* retry */ }
        continue;
      }
      if (Date.now() >= deadline) return [];
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }

  const cleaned = [];
  try {
    const nowIso = new Date().toISOString();
    for (const tok of uniqueTokens) {
      const fp = path.join(repairsDir, `${tok}.json`);
      if (!fs.existsSync(fp)) continue;
      try {
        const doc = JSON.parse(fs.readFileSync(fp, 'utf8'));
        if (doc && (doc.status === 'pending' || doc.status === 'checked_out')) {
          doc.status = 'exhausted';
          doc.attempts_left = 0;
          doc.settle_reason = reasonText;
          doc.settled_at = nowIso;
          writeFileAtomicSync(fp, JSON.stringify(doc, null, 2) + '\n');
          cleaned.push(tok);
        }
      } catch { /* ignore unreadable token */ }
    }
  } finally {
    try {
      const cur = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
      if (cur?.token === lockToken) fs.rmSync(lockPath, { force: true });
    } catch { /* ignore */ }
  }
  return cleaned;
}

function outcomeToState(outcome) {
  switch (outcome) {
    case 'promoted':
      return 'PROMOTED';
    case 'discarded':
      return 'DISCARDED';
    case 'discarded_noise':
      return 'DISCARDED_NOISE';
    case 'rejected_cheat':
      return 'REJECTED_CHEAT';
    case 'stale_base':
      return 'STALE_BASE';
    case 'repair_requested':
      return 'REPAIR_REQUESTED';
    default:
      throw new CliError(`Unsupported outcome: ${outcome}`);
  }
}

async function cmdInit(flags) {
  const runDir = path.resolve(requireString(flags, 'run-dir'));
  const mode = requireString(flags, 'mode').toLowerCase();
  if (!VALID_MODES.has(mode)) {
    throw new CliError(`Invalid --mode "${mode}". Must be experiment|debate|pipeline.`);
  }
  const incumbentSha = requireString(flags, 'incumbent-sha');
  const incumbentMetric =
    flags['incumbent-metric'] !== undefined
      ? parseFiniteNumber(flags['incumbent-metric'], 'incumbent-metric')
      : null;
  const direction = optionalString(flags, 'direction', 'higher_is_better').trim().toLowerCase();
  if (!VALID_DIRECTIONS.has(direction)) {
    throw new CliError(
      `Invalid --direction "${direction}". Must be higher_is_better or lower_is_better.`
    );
  }
  const budget =
    flags.budget !== undefined ? parseInteger(flags.budget, 'budget', { min: 1 }) : 20;
  const probeBudget =
    flags['probe-budget'] !== undefined
      ? parseInteger(flags['probe-budget'], 'probe-budget', { min: 1 })
      : Math.max(budget * 2, 12);
  const pivotAfter =
    flags['pivot-after'] !== undefined
      ? parseInteger(flags['pivot-after'], 'pivot-after', { min: 1 })
      : 5;
  const critiqueCap =
    flags['critique-cap'] !== undefined
      ? parseInteger(flags['critique-cap'], 'critique-cap', { min: 0 })
      : 1;
  const sharedResource = Boolean(flags['shared-resource']);
  const requirePreReg = Boolean(flags['require-pre-reg']);

  const statePath = path.join(runDir, 'swarm-state.json');
  const boardPath = path.join(runDir, 'swarm-board.jsonl');

  await withLock(runDir, () => {
    const nowIso = new Date().toISOString();
    const state = {
      version: '1.0.0',
      status: 'active',
      mode,
      incumbent_sha: incumbentSha,
      incumbent_metric: incumbentMetric,
      direction,
      budget,
      evaluations_used: 0,
      probe_budget: probeBudget,
      probes_used: 0,
      local_discard_streak: 0,
      pivot_after: pivotAfter,
      critique_cap: critiqueCap,
      shared_resource: sharedResource,
      require_pre_reg: requirePreReg,
      next_seq: 1,
      proposals: [],
      candidates: [],
      last_event_at: nowIso,
    };

    fs.writeFileSync(boardPath, '', 'utf8');
    const event = appendBoardEvent(boardPath, state, 'control', 'init', {
      mode,
      incumbent_sha: incumbentSha,
      incumbent_metric: incumbentMetric,
      direction,
      budget,
      critique_cap: critiqueCap,
      shared_resource: sharedResource,
      require_pre_reg: requirePreReg,
    });
    writeStateAtomic(statePath, state);

    emit({
      ok: true,
      state_path: statePath,
      board_path: boardPath,
      seq: event.seq,
      state,
    });
  });
}

async function cmdPropose(flags) {
  const { statePath, runDir, boardPath } = resolvePaths(flags);
  const worker = requireString(flags, 'worker');
  const channel = requireString(flags, 'channel').toLowerCase();
  if (!VALID_PROPOSE_CHANNELS.has(channel)) {
    throw new CliError(`Invalid --channel "${channel}". Must be debate|wildcard|pipeline.`);
  }
  const problemId = requireString(flags, 'problem-id');
  const hypothesis = requireString(flags, 'hypothesis');
  const writeScopes = parseCsvList(optionalString(flags, 'write-scopes', ''));
  const explicitBaseSha = optionalString(flags, 'base-sha', undefined);
  const axisRaw = optionalString(flags, 'axis', undefined);
  const axis = axisRaw && axisRaw.trim() !== '' ? axisRaw.trim() : undefined;
  const changeKindRaw = optionalString(flags, 'change-kind', undefined);
  const changeKind = changeKindRaw && changeKindRaw.trim() !== '' ? changeKindRaw.trim().toLowerCase() : undefined;
  if (changeKind && !VALID_CHANGE_KINDS.has(changeKind)) {
    throw new CliError(
      `Invalid --change-kind "${changeKind}". Must be structural_new|bugfix_on_prior|param_tweak.`
    );
  }
  const mechSigRaw = optionalString(flags, 'mechanism-sig', undefined);
  const mechanismSig = mechSigRaw && mechSigRaw.trim() !== '' ? mechSigRaw.trim() : undefined;
  const competingHypRaw = optionalString(flags, 'competing-hypothesis', undefined);
  const competingHypothesis = competingHypRaw && competingHypRaw.trim() !== '' ? competingHypRaw.trim() : undefined;
  const abortIfRaw = optionalString(flags, 'abort-if', undefined);
  const abortIf = abortIfRaw && abortIfRaw.trim() !== '' ? abortIfRaw.trim() : undefined;
  const force = Boolean(flags.force);

  await withLock(runDir, () => {
    const state = readState(statePath);
    if (state.status !== 'active') {
      reject3({ ok: false, reason: 'not_active', status: state.status });
    }
    if (state.evaluations_used >= state.budget) {
      reject3({
        ok: false,
        reason: 'budget_exhausted',
        evaluations_used: state.evaluations_used,
        budget: state.budget,
      });
    }

    if (
      state.require_pre_reg === true &&
      state.mode === 'experiment' &&
      changeKind !== 'bugfix_on_prior' &&
      !force
    ) {
      const missing = [];
      if (!competingHypothesis) missing.push('--competing-hypothesis');
      if (!abortIf) missing.push('--abort-if');
      if (missing.length > 0) {
        throw new CliError(
          `Pre-registration required for experiment proposals: missing ${missing.join(', ')}`,
          {
            exitCode: 2,
            reason: 'missing_pre_registration',
            extra: { missing },
          }
        );
      }
    }

    if (!force && changeKind === 'param_tweak') {
      const priorTweaks = state.proposals.filter((existing) => {
        if (existing.state === 'DROPPED' || existing.change_kind !== 'param_tweak') return false;
        if (axis && existing.axis === axis) return true;
        if (!axis && writeScopes.length > 0 && Array.isArray(existing.write_scopes)) {
          return writeScopes.some((s1) => existing.write_scopes.some((s2) => scopesOverlap(s1, s2)));
        }
        return false;
      });
      if (priorTweaks.length >= 1) {
        reject3({
          ok: false,
          reason: 'low_novelty_param_tweak',
          axis: axis || null,
          prior_param_tweaks: priorTweaks.map((p) => p.id),
        });
      }
    }

    if (!force && mechanismSig && changeKind !== 'bugfix_on_prior') {
      const dupMech = state.proposals.filter(
        (existing) => existing.state !== 'DROPPED' && existing.mechanism_sig === mechanismSig
      );
      if (dupMech.length > 0) {
        reject3({
          ok: false,
          reason: 'duplicate_mechanism',
          mechanism_sig: mechanismSig,
          conflict_with: dupMech.map((p) => p.id),
        });
      }
    }

    if (!force) {
      const conflicts = [];
      for (const existing of state.proposals) {
        if (!IN_FLIGHT_PROPOSAL_STATES.has(existing.state) && !REPAIR_PROPOSAL_STATES.has(existing.state)) continue;
        const sameProblem = existing.problem_id === problemId;
        const overlappingScopes = [];
        for (const s1 of writeScopes) {
          for (const s2 of existing.write_scopes || []) {
            if (scopesOverlap(s1, s2)) {
              overlappingScopes.push([s1, s2]);
            }
          }
        }
        if (sameProblem || overlappingScopes.length > 0) {
          conflicts.push({
            id: existing.id,
            worker: existing.worker,
            problem_id: existing.problem_id,
            state: existing.state,
            same_problem: sameProblem,
            overlapping_scopes: overlappingScopes,
          });
        }
      }
      if (conflicts.length > 0) {
        reject3({
          ok: false,
          reason: 'scope_conflict',
          conflict_with: conflicts.map((c) => c.id),
          conflicts,
        });
      }
    }

    const nowIso = new Date().toISOString();
    const id = formatId('P', state.proposals.length + 1);
    const initialState =
      channel === 'wildcard' || channel === 'pipeline' ? 'IMPLEMENTING' : 'PROPOSED';
    const baseSha = explicitBaseSha || state.incumbent_sha;

    const proposal = {
      id,
      worker,
      channel,
      problem_id: problemId,
      hypothesis,
      write_scopes: writeScopes,
      base_sha: baseSha,
      ...(axis ? { axis } : {}),
      ...(changeKind ? { change_kind: changeKind } : {}),
      ...(mechanismSig ? { mechanism_sig: mechanismSig } : {}),
      ...(competingHypothesis ? { competing_hypothesis: competingHypothesis } : {}),
      ...(abortIf ? { abort_if: abortIf } : {}),
      state: initialState,
      critique_rounds: 0,
      created_at: nowIso,
      updated_at: nowIso,
    };

    state.proposals.push(proposal);
    const event = appendBoardEvent(boardPath, state, channel, 'proposal_created', {
      proposal_id: id,
      worker,
      problem_id: problemId,
      hypothesis,
      write_scopes: writeScopes,
      base_sha: baseSha,
      ...(axis ? { axis } : {}),
      ...(changeKind ? { change_kind: changeKind } : {}),
      ...(mechanismSig ? { mechanism_sig: mechanismSig } : {}),
      ...(competingHypothesis ? { competing_hypothesis: competingHypothesis } : {}),
      ...(abortIf ? { abort_if: abortIf } : {}),
      state: initialState,
    });
    writeStateAtomic(statePath, state);

    if (flags.slim) {
      emit({
        ok: true,
        id: proposal.id,
        proposal_id: proposal.id,
        state: proposal.state,
        base_sha: proposal.base_sha,
        incumbent_sha: state.incumbent_sha,
        seq: event.seq,
      });
      return;
    }

    emit({ ok: true, proposal, seq: event.seq });
  });
}

async function cmdCritique(flags) {
  const { statePath, runDir, boardPath } = resolvePaths(flags);
  const proposalId = requireString(flags, 'proposal');
  const critic = requireString(flags, 'critic');
  const verdict = requireString(flags, 'verdict').toLowerCase();
  if (!VALID_VERDICTS.has(verdict)) {
    throw new CliError(
      `Invalid --verdict "${verdict}". Must be challenge, approve, or block_cheat.`
    );
  }
  const notes = requireString(flags, 'notes');

  await withLock(runDir, () => {
    const state = readState(statePath);
    if (state.status !== 'active') {
      reject3({ ok: false, reason: 'not_active', status: state.status });
    }
    const proposal = state.proposals.find((p) => p.id === proposalId);
    if (!proposal) {
      throw new CliError(`Proposal not found: ${proposalId}`, {
        exitCode: 2,
        reason: 'proposal_not_found',
        extra: { proposal_id: proposalId },
      });
    }
    if (TERMINAL_PROPOSAL_STATES.has(proposal.state) || REPAIR_PROPOSAL_STATES.has(proposal.state)) {
      reject3({
        ok: false,
        reason: 'invalid_proposal_state',
        proposal_id: proposalId,
        state: proposal.state,
      });
    }

    if (verdict === 'challenge' && proposal.critique_rounds >= state.critique_cap) {
      reject3({
        ok: false,
        reason: 'critique_cap_reached',
        critique_cap: state.critique_cap,
        critique_rounds: proposal.critique_rounds,
        proposal_id: proposalId,
      });
    }

    const nowIso = new Date().toISOString();
    if (verdict === 'challenge') {
      proposal.critique_rounds += 1;
      proposal.state = 'REVISED';
    } else if (verdict === 'approve') {
      proposal.state = 'IMPLEMENTING';
    } else if (verdict === 'block_cheat') {
      proposal.state = 'REJECTED_CHEAT';
    }
    proposal.updated_at = nowIso;

    const event = appendBoardEvent(boardPath, state, 'debate', 'proposal_critiqued', {
      proposal_id: proposal.id,
      critic,
      verdict,
      notes,
      state: proposal.state,
      critique_rounds: proposal.critique_rounds,
    });
    writeStateAtomic(statePath, state);

    if (flags.slim) {
      emit({
        ok: true,
        id: proposal.id,
        proposal_id: proposal.id,
        state: proposal.state,
        base_sha: proposal.base_sha,
        incumbent_sha: state.incumbent_sha,
        seq: event.seq,
      });
      return;
    }

    emit({ ok: true, proposal, seq: event.seq });
  });
}

async function cmdRevise(flags) {
  const { statePath, runDir, boardPath } = resolvePaths(flags);
  const proposalId = requireString(flags, 'proposal');
  const worker = requireString(flags, 'worker');
  const action = requireString(flags, 'action').toLowerCase();
  if (!VALID_REVISE_ACTIONS.has(action)) {
    throw new CliError(`Invalid --action "${action}". Must be implement or drop.`);
  }
  const notes = optionalString(flags, 'notes', '');

  await withLock(runDir, () => {
    const state = readState(statePath);
    if (state.status !== 'active') {
      reject3({ ok: false, reason: 'not_active', status: state.status });
    }
    const proposal = state.proposals.find((p) => p.id === proposalId);
    if (!proposal) {
      throw new CliError(`Proposal not found: ${proposalId}`, {
        exitCode: 2,
        reason: 'proposal_not_found',
        extra: { proposal_id: proposalId },
      });
    }
    const allowedDrop = action === 'drop' && proposal.state === 'IMPLEMENTING';
    if (proposal.state !== 'REVISED' && proposal.state !== 'PROPOSED' && !allowedDrop) {
      reject3({
        ok: false,
        reason: 'invalid_proposal_state',
        proposal_id: proposalId,
        state: proposal.state,
      });
    }

    const nowIso = new Date().toISOString();
    proposal.state = action === 'implement' ? 'IMPLEMENTING' : 'DROPPED';
    proposal.updated_at = nowIso;

    const event = appendBoardEvent(boardPath, state, 'debate', 'proposal_revised', {
      proposal_id: proposal.id,
      worker,
      action,
      notes,
      state: proposal.state,
    });
    writeStateAtomic(statePath, state);

    if (flags.slim) {
      emit({
        ok: true,
        id: proposal.id,
        proposal_id: proposal.id,
        state: proposal.state,
        base_sha: proposal.base_sha,
        incumbent_sha: state.incumbent_sha,
        seq: event.seq,
      });
      return;
    }

    emit({ ok: true, proposal, seq: event.seq });
  });
}

async function cmdDiscardLocal(flags) {
  const { statePath, runDir, boardPath } = resolvePaths(flags);
  const proposalId = requireString(flags, 'proposal');
  const worker = requireString(flags, 'worker');
  const reason = requireString(flags, 'reason');
  const fastMetric =
    flags['fast-metric'] !== undefined
      ? parseFiniteNumber(flags['fast-metric'], 'fast-metric')
      : null;
  const rawScopeHash = optionalString(flags, 'scope-hash', undefined);
  const scopeHash =
    rawScopeHash !== undefined && rawScopeHash.trim() !== '' ? rawScopeHash.trim() : undefined;
  const axisRaw = optionalString(flags, 'axis', undefined);
  const axis = axisRaw && axisRaw.trim() !== '' ? axisRaw.trim() : undefined;
  const changeKindRaw = optionalString(flags, 'change-kind', undefined);
  const changeKind = changeKindRaw && changeKindRaw.trim() !== '' ? changeKindRaw.trim().toLowerCase() : undefined;
  if (changeKind && !VALID_CHANGE_KINDS.has(changeKind)) {
    throw new CliError(
      `Invalid --change-kind "${changeKind}". Must be structural_new|bugfix_on_prior|param_tweak.`
    );
  }
  const evidence = optionalString(flags, 'evidence', '');
  const outcomeRaw = optionalString(flags, 'outcome', 'discard-local').trim().toLowerCase();
  if (!['discard-local', 'verified-no-change'].includes(outcomeRaw)) {
    throw new CliError(
      `Invalid --outcome "${outcomeRaw}". Must be discard-local or verified-no-change.`,
      { exitCode: 2, reason: 'invalid_outcome' }
    );
  }

  await withLock(runDir, () => {
    const state = readState(statePath);
    if (state.status !== 'active') {
      reject3({ ok: false, reason: 'not_active', status: state.status });
    }
    const proposal = state.proposals.find((p) => p.id === proposalId);
    if (!proposal) {
      throw new CliError(`Proposal not found: ${proposalId}`, {
        exitCode: 2,
        reason: 'proposal_not_found',
        extra: { proposal_id: proposalId },
      });
    }
    if (!IN_FLIGHT_PROPOSAL_STATES.has(proposal.state)) {
      reject3({
        ok: false,
        reason: 'invalid_proposal_state',
        proposal_id: proposalId,
        state: proposal.state,
      });
    }

    const nowIso = new Date().toISOString();
    const resolvedAxis = axis || proposal.axis;
    const resolvedKind = changeKind || proposal.change_kind;
    proposal.state = outcomeRaw === 'verified-no-change' ? 'VERIFIED_NO_CHANGE' : 'DISCARDED_LOCAL';
    proposal.updated_at = nowIso;
    if (resolvedAxis && !proposal.axis) proposal.axis = resolvedAxis;
    if (resolvedKind && !proposal.change_kind) proposal.change_kind = resolvedKind;
    proposal.local_result = {
      worker,
      reason,
      outcome: outcomeRaw,
      ...(fastMetric !== null ? { fast_metric: fastMetric } : {}),
      ...(scopeHash ? { scope_hash: scopeHash } : {}),
      ...(resolvedAxis ? { axis: resolvedAxis } : {}),
      ...(resolvedKind ? { change_kind: resolvedKind } : {}),
      ...(evidence ? { evidence } : {}),
      recorded_at: nowIso,
    };

    const probeBudget =
      Number.isInteger(state.probe_budget) && state.probe_budget > 0
        ? state.probe_budget
        : Math.max((state.budget || 20) * 2, 12);
    const pivotAfter =
      Number.isInteger(state.pivot_after) && state.pivot_after > 0 ? state.pivot_after : 5;
    state.probe_budget = probeBudget;
    state.pivot_after = pivotAfter;
    state.probes_used = (Number(state.probes_used) || 0) + 1;
    state.local_discard_streak = (Number(state.local_discard_streak) || 0) + 1;
    const pivotRecommended =
      state.local_discard_streak >= pivotAfter || state.probes_used >= probeBudget;

    const event = appendBoardEvent(boardPath, state, 'submit', 'proposal_discarded_local', {
      proposal_id: proposal.id,
      problem_id: proposal.problem_id,
      worker,
      reason,
      outcome: outcomeRaw,
      ...(fastMetric !== null ? { fast_metric: fastMetric } : {}),
      ...(resolvedAxis ? { axis: resolvedAxis } : {}),
      ...(resolvedKind ? { change_kind: resolvedKind } : {}),
      ...(evidence ? { evidence } : {}),
      probes_used: state.probes_used,
      probe_budget: probeBudget,
      local_discard_streak: state.local_discard_streak,
      pivot_recommended: pivotRecommended,
      state: proposal.state,
    });
    writeStateAtomic(statePath, state);

    if (flags.slim) {
      emit({
        ok: true,
        id: proposal.id,
        proposal_id: proposal.id,
        state: proposal.state,
        probes_used: state.probes_used,
        probe_budget: probeBudget,
        local_discard_streak: state.local_discard_streak,
        pivot_recommended: pivotRecommended,
        seq: event.seq,
      });
      return;
    }

    emit({
      ok: true,
      proposal,
      probes_used: state.probes_used,
      probe_budget: probeBudget,
      local_discard_streak: state.local_discard_streak,
      pivot_recommended: pivotRecommended,
      seq: event.seq,
    });
  });
}

async function cmdSubmit(flags) {
  const { statePath, runDir, boardPath } = resolvePaths(flags);
  const proposalId = requireString(flags, 'proposal');
  const worker = requireString(flags, 'worker');
  const sha = requireString(flags, 'sha');
  const baseSha = requireString(flags, 'base-sha');
  if (flags['fast-metric'] === undefined) {
    throw new CliError('Missing required flag --fast-metric');
  }
  const fastMetric = parseFiniteNumber(flags['fast-metric'], 'fast-metric');
  const predictBuckets = parseCsvList(optionalString(flags, 'predict-buckets', ''));
  const description = optionalString(flags, 'description', '');
  const rawScopeHash = optionalString(flags, 'scope-hash', undefined);
  const scopeHash =
    rawScopeHash !== undefined && rawScopeHash.trim() !== '' ? rawScopeHash.trim() : undefined;
  const rawRepairOf = optionalString(flags, 'repair-of', undefined);
  const repairOf = rawRepairOf !== undefined && rawRepairOf.trim() !== '' ? rawRepairOf.trim() : undefined;
  const force = Boolean(flags.force);

  const postLockResult = await withLock(runDir, () => {
    const state = readState(statePath);
    if (state.status !== 'active') {
      reject3({ ok: false, reason: 'not_active', status: state.status });
    }
    const proposal = state.proposals.find((p) => p.id === proposalId);
    if (!proposal) {
      throw new CliError(`Proposal not found: ${proposalId}`, {
        exitCode: 2,
        reason: 'proposal_not_found',
        extra: { proposal_id: proposalId },
      });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let parentCand = null;

    if (repairOf) {
      parentCand = state.candidates.find((c) => c.repair_token === repairOf && c.proposal_id === proposalId) || null;
      if (!parentCand || parentCand.worker !== worker || parentCand.state !== 'REPAIR_REQUESTED' || proposal.state !== 'REPAIR_REQUESTED') {
        reject3({
          ok: false,
          reason: 'invalid_repair_parent',
          proposal_id: proposalId,
          repair_token: repairOf,
          parent_state: parentCand?.state || null,
          proposal_state: proposal.state,
        });
      }
      if (baseSha !== state.incumbent_sha || parentCand.base_sha !== state.incumbent_sha) {
        parentCand.state = 'STALE_BASE';
        parentCand.outcome = 'stale_base';
        parentCand.current_incumbent_sha = state.incumbent_sha;
        parentCand.updated_at = nowIso;
        proposal.state = 'STALE_BASE';
        proposal.updated_at = nowIso;
        appendBoardEvent(boardPath, state, 'control', 'repair_rejected_stale', {
          candidate_id: parentCand.id,
          proposal_id: proposal.id,
          repair_token: repairOf,
          incumbent_sha: state.incumbent_sha,
        });
        writeStateAtomic(statePath, state);
        return {
          rejectPayload: { ok: false, reason: 'stale_base', candidate_id: parentCand.id, proposal_id: proposal.id, repair_token: repairOf, incumbent_sha: state.incumbent_sha },
          tokensToInvalidate: [repairOf],
          cleanupReason: 'swarm_repair_stale_base',
        };
      }
      if (isIsoExpired(parentCand.repair_expires_at, nowMs)) {
        parentCand.state = 'DISCARDED';
        parentCand.outcome = 'discarded';
        parentCand.notes = 'repair_ttl_expired';
        parentCand.updated_at = nowIso;
        proposal.state = 'DISCARDED';
        proposal.updated_at = nowIso;
        appendBoardEvent(boardPath, state, 'control', 'repair_ttl_expired', {
          candidate_id: parentCand.id,
          proposal_id: proposal.id,
          repair_token: repairOf,
        });
        writeStateAtomic(statePath, state);
        return {
          rejectPayload: { ok: false, reason: 'repair_ttl_expired', candidate_id: parentCand.id, proposal_id: proposal.id, repair_token: repairOf },
          tokensToInvalidate: [repairOf],
          cleanupReason: 'repair_ttl_expired',
        };
      }
      if (state.evaluations_used >= state.budget) {
        parentCand.state = 'DISCARDED';
        parentCand.outcome = 'discarded';
        parentCand.notes = 'repair_budget_exhausted';
        parentCand.updated_at = nowIso;
        proposal.state = 'DISCARDED';
        proposal.updated_at = nowIso;
        appendBoardEvent(boardPath, state, 'control', 'repair_budget_exhausted', {
          candidate_id: parentCand.id,
          proposal_id: proposal.id,
          repair_token: repairOf,
        });
        writeStateAtomic(statePath, state);
        return {
          rejectPayload: { ok: false, reason: 'budget_exhausted', candidate_id: parentCand.id, proposal_id: proposal.id, repair_token: repairOf, evaluations_used: state.evaluations_used, budget: state.budget },
          tokensToInvalidate: [repairOf],
          cleanupReason: 'repair_budget_exhausted',
        };
      }
    } else {
      if (state.evaluations_used >= state.budget) {
        reject3({
          ok: false,
          reason: 'budget_exhausted',
          evaluations_used: state.evaluations_used,
          budget: state.budget,
        });
      }
      if (TERMINAL_PROPOSAL_STATES.has(proposal.state) || REPAIR_PROPOSAL_STATES.has(proposal.state)) {
        reject3({
          ok: false,
          reason: 'invalid_proposal_state',
          proposal_id: proposalId,
          state: proposal.state,
        });
      }
    }

    if (scopeHash && !force) {
      const dup = state.candidates.find((c) => {
        if (c.base_sha !== baseSha || c.scope_hash !== scopeHash) return false;
        if (c.state === 'STALE_BASE' || c.outcome === 'stale_base') return false;
        return DEDUP_CANDIDATE_STATES.has(c.state) || DEDUP_OUTCOMES.has(c.outcome);
      });
      if (dup) {
        reject3({
          ok: false,
          reason: 'duplicate_scope_hash',
          duplicate_of: dup.id,
          scope_hash: scopeHash,
          evaluations_used: state.evaluations_used,
          budget: state.budget,
        });
      }
    }

    const id = formatId('C', state.candidates.length + 1);
    state.evaluations_used += 1;

    const isStale = baseSha !== state.incumbent_sha;
    const candState = isStale ? 'STALE_BASE' : 'QUEUED_FOR_GATE';
    const candidate = {
      id,
      proposal_id: proposal.id,
      worker,
      sha,
      base_sha: baseSha,
      ...(scopeHash ? { scope_hash: scopeHash } : {}),
      ...(repairOf && parentCand ? { repair_of_token: repairOf, repair_parent_id: parentCand.id } : {}),
      fast_metric: fastMetric,
      predict_buckets: predictBuckets,
      description,
      state: candState,
      ...(isStale ? { current_incumbent_sha: state.incumbent_sha } : {}),
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (parentCand) {
      parentCand.state = 'DISCARDED';
      parentCand.outcome = 'discarded';
      parentCand.superseded_by = id;
      parentCand.repair_candidate_id = id;
      parentCand.updated_at = nowIso;
      proposal.state = 'IMPLEMENTING';
    }

    state.candidates.push(candidate);
    proposal.updated_at = nowIso;

    const event = appendBoardEvent(boardPath, state, 'submit', 'candidate_submitted', {
      candidate_id: id,
      proposal_id: proposal.id,
      worker,
      sha,
      base_sha: baseSha,
      ...(scopeHash ? { scope_hash: scopeHash } : {}),
      ...(repairOf ? { repair_of_token: repairOf } : {}),
      fast_metric: fastMetric,
      predict_buckets: predictBuckets,
      description,
      state: candState,
      ...(isStale ? { current_incumbent_sha: state.incumbent_sha } : {}),
    });
    writeStateAtomic(statePath, state);

    if (flags.slim) {
      return {
        emitPayload: {
          ok: true,
          id: candidate.id,
          proposal_id: candidate.proposal_id,
          state: candidate.state,
          base_sha: candidate.base_sha,
          incumbent_sha: state.incumbent_sha,
          evaluations_used: state.evaluations_used,
          budget: state.budget,
          stop_recommended: state.evaluations_used >= state.budget,
          seq: event.seq,
        },
      };
    }

    return {
      emitPayload: {
        ok: true,
        candidate,
        evaluations_used: state.evaluations_used,
        budget: state.budget,
        seq: event.seq,
      },
    };
  });

  if (postLockResult?.tokensToInvalidate?.length) {
    cleanupRepairTokensOutsideSwarmLock(runDir, postLockResult.tokensToInvalidate, postLockResult.cleanupReason);
  }
  if (postLockResult?.rejectPayload) {
    reject3(postLockResult.rejectPayload);
  }
  emit(postLockResult.emitPayload);
}

async function cmdNextEval(flags) {
  const { statePath, runDir, boardPath } = resolvePaths(flags);

  const nextEvalRes = await withLock(runDir, () => {
    const state = readState(statePath);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const staleCandidates = [];
    const expiredRepairs = [];
    const tokensToInvalidate = [];
    const eligible = [];

    state.candidates.forEach((cand, idx) => {
      if (cand.state === 'REPAIR_REQUESTED') {
        if (isIsoExpired(cand.repair_expires_at, nowMs)) {
          cand.state = 'DISCARDED';
          cand.outcome = 'discarded';
          cand.notes = 'repair_ttl_expired';
          cand.updated_at = nowIso;
          const prop = state.proposals.find((p) => p.id === cand.proposal_id);
          if (prop && prop.state === 'REPAIR_REQUESTED') {
            prop.state = 'DISCARDED';
            prop.updated_at = nowIso;
          }
          expiredRepairs.push(cand);
          if (cand.repair_token) tokensToInvalidate.push(cand.repair_token);
        }
        return;
      }
      if (cand.state !== 'QUEUED_FOR_GATE') return;
      if (cand.base_sha !== state.incumbent_sha) {
        cand.state = 'STALE_BASE';
        cand.current_incumbent_sha = state.incumbent_sha;
        cand.updated_at = nowIso;
        staleCandidates.push(cand);
      } else {
        eligible.push({ cand, idx });
      }
    });

    eligible.sort((a, b) => {
      const diff =
        state.direction === 'higher_is_better'
          ? b.cand.fast_metric - a.cand.fast_metric
          : a.cand.fast_metric - b.cand.fast_metric;
      if (diff !== 0) return diff;
      const tA = Date.parse(a.cand.created_at);
      const tB = Date.parse(b.cand.created_at);
      if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) {
        return tA - tB;
      }
      return a.idx - b.idx;
    });

    let selected = null;
    if (eligible.length > 0) {
      selected = eligible[0].cand;
      selected.state = 'GATE_VERIFY';
      selected.updated_at = nowIso;
    }

    if (staleCandidates.length > 0 || expiredRepairs.length > 0 || selected !== null) {
      if (staleCandidates.length > 0) {
        appendBoardEvent(boardPath, state, 'control', 'candidates_marked_stale', {
          candidate_ids: staleCandidates.map((c) => c.id),
          incumbent_sha: state.incumbent_sha,
        });
      }
      if (expiredRepairs.length > 0) {
        appendBoardEvent(boardPath, state, 'control', 'repairs_expired', {
          candidate_ids: expiredRepairs.map((c) => c.id),
          repair_tokens: tokensToInvalidate,
        });
      }
      if (selected !== null) {
        appendBoardEvent(boardPath, state, 'control', 'gate_verify_started', {
          candidate_id: selected.id,
          proposal_id: selected.proposal_id,
          fast_metric: selected.fast_metric,
        });
      }
      writeStateAtomic(statePath, state);
    }

    if (flags.slim) {
      const staleIds = staleCandidates.map((c) => c.id);
      const expiredIds = expiredRepairs.map((c) => c.id);
      return {
        tokensToInvalidate,
        emitPayload: {
          ok: true,
          id: selected ? selected.id : null,
          proposal_id: selected ? selected.proposal_id : null,
          state: selected ? selected.state : null,
          ...(selected ? { sha: selected.sha, base_sha: selected.base_sha, fast_metric: selected.fast_metric } : {}),
          incumbent_sha: state.incumbent_sha,
          evaluations_used: state.evaluations_used,
          budget: state.budget,
          stop_recommended: state.evaluations_used >= state.budget,
          ...(staleIds.length > 0 ? { stale_ids: staleIds } : {}),
          ...(expiredIds.length > 0 ? { expired_repair_ids: expiredIds } : {}),
        },
      };
    }

    return {
      tokensToInvalidate,
      emitPayload: {
        ok: true,
        candidate: selected,
        stale_candidates: staleCandidates,
        ...(expiredRepairs.length > 0 ? { expired_repairs: expiredRepairs } : {}),
      },
    };
  });
  if (nextEvalRes.tokensToInvalidate.length > 0) {
    cleanupRepairTokensOutsideSwarmLock(runDir, nextEvalRes.tokensToInvalidate, 'repair_ttl_expired');
  }
  emit(nextEvalRes.emitPayload);
}

async function cmdResolve(flags) {
  const { statePath, runDir, boardPath } = resolvePaths(flags);
  const candidateId = requireString(flags, 'candidate');
  const outcome = requireString(flags, 'outcome').toLowerCase();
  if (!VALID_OUTCOMES.has(outcome)) {
    throw new CliError(
      `Invalid --outcome "${outcome}". Must be ${Array.from(VALID_OUTCOMES).join('|')}.`
    );
  }
  const newIncumbentSha = optionalString(flags, 'new-incumbent-sha', optionalString(flags, 'new-sha', undefined));
  const newMetric =
    flags['new-metric'] !== undefined
      ? parseFiniteNumber(flags['new-metric'], 'new-metric')
      : undefined;
  const rawRepairToken = optionalString(flags, 'repair-token', undefined);
  const repairToken = rawRepairToken !== undefined ? rawRepairToken.trim() : undefined;
  const rawRepairExpiresAt = optionalString(flags, 'repair-expires-at', undefined);
  const repairExpiresAt = rawRepairExpiresAt !== undefined ? rawRepairExpiresAt.trim() : undefined;
  const notes = optionalString(flags, 'notes', '');

  if (outcome === 'promoted' && (!newIncumbentSha || newIncumbentSha.trim() === '')) {
    throw new CliError('Outcome "promoted" requires --new-incumbent-sha', {
      exitCode: 2,
      reason: 'missing_new_incumbent_sha',
    });
  }
  if (outcome === 'repair_requested') {
    if (!repairToken || !repairExpiresAt || !Number.isFinite(Date.parse(repairExpiresAt))) {
      throw new CliError('Outcome "repair_requested" requires --repair-token <tok> and valid ISO --repair-expires-at <iso>', {
        exitCode: 2,
        reason: 'missing_repair_metadata',
      });
    }
  }

  const resolveRes = await withLock(runDir, () => {
    const state = readState(statePath);
    const candidate = state.candidates.find((c) => c.id === candidateId);
    if (!candidate) {
      throw new CliError(`Candidate not found: ${candidateId}`, {
        exitCode: 2,
        reason: 'candidate_not_found',
        extra: { candidate_id: candidateId },
      });
    }
    if (TERMINAL_CANDIDATE_STATES.has(candidate.state)) {
      const hint = candidate.state === 'STALE_BASE'
        ? 'Candidate is STALE_BASE after an incumbent promotion. Sync worktree (rsi-gate.mjs worktree-sync), cherry-pick or replay onto the new incumbent_sha, re-verify locally, and submit a fresh candidate with the new --base-sha.'
        : 'Candidate is already in a terminal state and cannot be resolved again.';
      reject3({
        ok: false,
        reason: 'invalid_candidate_state',
        candidate_id: candidateId,
        state: candidate.state,
        hint,
      });
    }

    const nowIso = new Date().toISOString();
    const tokensToInvalidate = [];
    let cleanupReason = 'swarm_cleanup';
    let effectiveOutcome = outcome;
    let effectiveNotes = notes;

    if (candidate.state === 'REPAIR_REQUESTED') {
      if (outcome !== 'discarded' && outcome !== 'stale_base') {
        reject3({
          ok: false,
          reason: 'invalid_repair_resolution',
          candidate_id: candidateId,
          state: candidate.state,
          outcome,
        });
      }
      if (candidate.repair_token) tokensToInvalidate.push(candidate.repair_token);
      cleanupReason = outcome === 'stale_base' ? 'swarm_repair_stale_base' : 'swarm_repair_discarded';
    } else if (outcome === 'repair_requested') {
      if (candidate.base_sha !== state.incumbent_sha) {
        effectiveOutcome = 'stale_base';
        effectiveNotes = effectiveNotes || 'repair_base_stale';
        tokensToInvalidate.push(repairToken);
        cleanupReason = 'swarm_repair_stale_base';
      } else if (state.evaluations_used >= state.budget) {
        effectiveOutcome = 'discarded';
        effectiveNotes = effectiveNotes || 'repair_budget_exhausted';
        tokensToInvalidate.push(repairToken);
        cleanupReason = 'repair_budget_exhausted';
      }
    }

    const nextState = outcomeToState(effectiveOutcome);
    candidate.state = nextState;
    candidate.outcome = effectiveOutcome;
    if (effectiveNotes) candidate.notes = effectiveNotes;
    if (effectiveOutcome === 'repair_requested') {
      candidate.repair_token = repairToken;
      candidate.repair_expires_at = repairExpiresAt;
    } else {
      candidate.resolved_at = nowIso;
    }
    candidate.updated_at = nowIso;

    const proposal = state.proposals.find((p) => p.id === candidate.proposal_id) || null;
    if (proposal) {
      proposal.state = nextState;
      proposal.updated_at = nowIso;
    }

    const rebaseCandidates = [];
    let incumbentEvent = null;

    if (effectiveOutcome === 'promoted') {
      const prevSha = state.incumbent_sha;
      const nextSha = newIncumbentSha.trim();
      candidate.new_incumbent_sha = nextSha;
      if (newMetric !== undefined) {
        candidate.new_metric = newMetric;
        state.incumbent_metric = newMetric;
      }
      state.incumbent_sha = nextSha;
      state.local_discard_streak = 0;

      for (const other of state.candidates) {
        if (other.id === candidate.id) continue;
        if ((other.state === 'QUEUED_FOR_GATE' || other.state === 'REPAIR_REQUESTED') && other.base_sha !== state.incumbent_sha) {
          const wasRepair = other.state === 'REPAIR_REQUESTED';
          other.state = 'STALE_BASE';
          other.current_incumbent_sha = state.incumbent_sha;
          other.updated_at = nowIso;
          rebaseCandidates.push(other);
          if (wasRepair) {
            other.outcome = 'stale_base';
            const otherProp = state.proposals.find((p) => p.id === other.proposal_id);
            if (otherProp && otherProp.state === 'REPAIR_REQUESTED') {
              otherProp.state = 'STALE_BASE';
              otherProp.updated_at = nowIso;
            }
            if (other.repair_token) tokensToInvalidate.push(other.repair_token);
            cleanupReason = 'swarm_repair_stale_base';
          }
        }
      }

      appendBoardEvent(boardPath, state, 'control', 'candidate_resolved', {
        candidate_id: candidate.id,
        proposal_id: candidate.proposal_id,
        outcome: effectiveOutcome,
        state: nextState,
        notes: effectiveNotes,
      });

      incumbentEvent = appendBoardEvent(boardPath, state, 'control', 'incumbent_updated', {
        candidate_id: candidate.id,
        proposal_id: candidate.proposal_id,
        previous_incumbent_sha: prevSha,
        incumbent_sha: state.incumbent_sha,
        incumbent_metric: state.incumbent_metric,
        rebase_candidates: rebaseCandidates.map((c) => c.id),
      });
    } else {
      appendBoardEvent(boardPath, state, 'control', 'candidate_resolved', {
        candidate_id: candidate.id,
        proposal_id: candidate.proposal_id,
        outcome: effectiveOutcome,
        state: nextState,
        ...(effectiveOutcome === 'repair_requested' ? { repair_token: repairToken, repair_expires_at: repairExpiresAt } : {}),
        notes: effectiveNotes,
      });
    }

    writeStateAtomic(statePath, state);

    if (flags.slim) {
      const rebaseIds = rebaseCandidates.map((c) => c.id);
      return {
        tokensToInvalidate,
        cleanupReason,
        emitPayload: {
          ok: true,
          id: candidate.id,
          proposal_id: candidate.proposal_id,
          state: candidate.state,
          base_sha: candidate.base_sha,
          incumbent_sha: state.incumbent_sha,
          ...(state.incumbent_metric !== null && state.incumbent_metric !== undefined
            ? { incumbent_metric: state.incumbent_metric }
            : {}),
          evaluations_used: state.evaluations_used,
          budget: state.budget,
          stop_recommended: state.evaluations_used >= state.budget,
          ...(incumbentEvent ? { seq: incumbentEvent.seq } : {}),
          ...(rebaseIds.length > 0 ? { rebase_ids: rebaseIds } : {}),
        },
      };
    }

    return {
      tokensToInvalidate,
      cleanupReason,
      emitPayload: {
        ok: true,
        candidate,
        proposal,
        incumbent_sha: state.incumbent_sha,
        incumbent_metric: state.incumbent_metric,
        rebase_candidates: rebaseCandidates,
        stop_recommended: state.evaluations_used >= state.budget,
        ...(incumbentEvent ? { seq: incumbentEvent.seq } : {}),
      },
    };
  });
  if (resolveRes.tokensToInvalidate.length > 0) {
    cleanupRepairTokensOutsideSwarmLock(runDir, resolveRes.tokensToInvalidate, resolveRes.cleanupReason);
  }
  emit(resolveRes.emitPayload);
}

async function cmdBoard(flags) {
  const { statePath, runDir, boardPath } = resolvePaths(flags);
  const channel = optionalString(flags, 'channel', 'all').trim().toLowerCase();
  if (!VALID_BOARD_CHANNELS.has(channel)) {
    throw new CliError(
      `Invalid --channel "${channel}". Must be control|debate|submit|wildcard|pipeline|all.`
    );
  }
  const excludeChannels = new Set(parseCsvList(optionalString(flags, 'exclude-channel', '')));
  const since =
    flags.since !== undefined ? parseInteger(flags.since, 'since', { min: 0 }) : 0;
  const limit =
    flags.limit !== undefined ? parseInteger(flags.limit, 'limit', { min: 1 }) : null;
  const summary = Boolean(flags.summary);

  await withLock(runDir, () => {
    const state = readState(statePath);
    const matched = readBoardEvents(boardPath).filter((ev) => {
      if (ev.seq <= since) return false;
      if (channel !== 'all' && ev.channel !== channel) return false;
      if (excludeChannels.has(ev.channel)) return false;
      return true;
    });

    const total = matched.length;
    const sliced = limit !== null ? matched.slice(-limit) : matched;
    const truncated = total > sliced.length;
    const events = summary ? sliced.map(summarizeBoardEvent) : sliced;
    const lastSeq =
      events.length > 0
        ? events[events.length - 1].seq
        : (matched.length > 0 ? matched[matched.length - 1].seq : (state.next_seq > 1 ? state.next_seq - 1 : 0));

    emit({
      ok: true,
      events,
      total,
      returned: events.length,
      truncated,
      last_seq: lastSeq,
      next_seq: state.next_seq,
    });
  });
}

async function cmdStatus(flags) {
  const { statePath, runDir } = resolvePaths(flags);
  const stallSec =
    flags['stall-sec'] !== undefined
      ? parseFiniteNumber(flags['stall-sec'], 'stall-sec')
      : 300;
  if (stallSec < 0) {
    throw new CliError('Flag --stall-sec must be >= 0');
  }

  await withLock(runDir, () => {
    const state = readState(statePath);
    const lastMs = Date.parse(state.last_event_at);
    const elapsedSec = Number.isFinite(lastMs) ? Math.max(0, (Date.now() - lastMs) / 1000) : 0;
    const stalled = state.status === 'active' && elapsedSec > stallSec;

    const activeProposals = state.proposals
      .filter((p) => IN_FLIGHT_PROPOSAL_STATES.has(p.state) || REPAIR_PROPOSAL_STATES.has(p.state))
      .map((p) => ({
        id: p.id,
        worker: p.worker,
        channel: p.channel,
        problem_id: p.problem_id,
        state: p.state,
        critique_rounds: p.critique_rounds,
        write_scopes: p.write_scopes,
      }));

    const repairCandidates = state.candidates
      .filter((c) => c.state === 'REPAIR_REQUESTED')
      .map((c) => ({
        id: c.id,
        proposal_id: c.proposal_id,
        worker: c.worker,
        base_sha: c.base_sha,
        repair_token: c.repair_token || null,
        repair_expires_at: c.repair_expires_at || null,
      }));

    const queuedCandidates = state.candidates
      .filter((c) => c.state === 'QUEUED_FOR_GATE')
      .map((c) => ({
        id: c.id,
        proposal_id: c.proposal_id,
        worker: c.worker,
        sha: c.sha,
        base_sha: c.base_sha,
        fast_metric: c.fast_metric,
        state: c.state,
      }));

    const staleCandidates = state.candidates
      .filter((c) => c.state === 'STALE_BASE')
      .map((c) => ({
        id: c.id,
        proposal_id: c.proposal_id,
        worker: c.worker,
        sha: c.sha,
        base_sha: c.base_sha,
        current_incumbent_sha: c.current_incumbent_sha || state.incumbent_sha,
      }));

    const probesUsed = Number(state.probes_used) || 0;
    const probeBudget =
      Number.isInteger(state.probe_budget) && state.probe_budget > 0
        ? state.probe_budget
        : Math.max((state.budget || 20) * 2, 12);
    const localDiscardStreak = Number(state.local_discard_streak) || 0;
    const pivotAfter =
      Number.isInteger(state.pivot_after) && state.pivot_after > 0 ? state.pivot_after : 5;
    const pivotRecommended =
      localDiscardStreak >= pivotAfter || probesUsed >= probeBudget;

    emit({
      ok: true,
      status: state.status,
      mode: state.mode,
      incumbent_sha: state.incumbent_sha,
      incumbent_metric: state.incumbent_metric,
      evaluations_used: state.evaluations_used,
      budget: state.budget,
      probes_used: probesUsed,
      probe_budget: probeBudget,
      local_discard_streak: localDiscardStreak,
      pivot_recommended: pivotRecommended,
      active_proposals: activeProposals,
      repair_candidates: repairCandidates,
      queued_candidates: queuedCandidates,
      stale_candidates: staleCandidates,
      stalled,
      elapsed_sec: Math.round(elapsedSec * 1000) / 1000,
      last_event_at: state.last_event_at,
    });
  });
}

async function cmdSyncIncumbent(flags) {
  const { statePath, runDir, boardPath } = resolvePaths(flags);
  const incumbentSha = requireString(flags, 'incumbent-sha');
  const hasMetric = flags['incumbent-metric'] !== undefined;
  const incumbentMetric = hasMetric
    ? parseFiniteNumber(flags['incumbent-metric'], 'incumbent-metric')
    : undefined;
  const reason = optionalString(flags, 'reason', 'incumbent_amended').trim() || 'incumbent_amended';
  const invalidateRepairs = Boolean(flags['invalidate-repairs']);
  const skipRepairCleanup = Boolean(flags['skip-repair-cleanup']);

  const syncRes = await withLock(runDir, () => {
    const state = readState(statePath);
    if (state.status !== 'active') {
      reject3({ ok: false, reason: 'not_active', status: state.status });
    }

    const nowIso = new Date().toISOString();
    const prevIncumbentSha = state.incumbent_sha;
    const prevIncumbentMetric = state.incumbent_metric;
    state.incumbent_sha = incumbentSha;
    if (hasMetric) {
      state.incumbent_metric = incumbentMetric;
    }

    const staleCandidates = [];
    const tokensToInvalidate = [];
    for (const cand of state.candidates || []) {
      if (cand.state === 'QUEUED_FOR_GATE' && (cand.base_sha !== incumbentSha || invalidateRepairs)) {
        cand.state = 'STALE_BASE';
        cand.current_incumbent_sha = incumbentSha;
        cand.updated_at = nowIso;
        staleCandidates.push(cand.id);
      } else if (cand.state === 'REPAIR_REQUESTED' && (cand.base_sha !== incumbentSha || invalidateRepairs)) {
        cand.state = 'STALE_BASE';
        cand.outcome = 'stale_base';
        cand.current_incumbent_sha = incumbentSha;
        cand.updated_at = nowIso;
        staleCandidates.push(cand.id);
        const prop = (state.proposals || []).find((p) => p.id === cand.proposal_id);
        if (prop && prop.state === 'REPAIR_REQUESTED') {
          prop.state = 'STALE_BASE';
          prop.updated_at = nowIso;
        }
        if (cand.repair_token) tokensToInvalidate.push(cand.repair_token);
      }
    }

    const event = appendBoardEvent(boardPath, state, 'control', 'incumbent_amended', {
      prev_incumbent_sha: prevIncumbentSha,
      incumbent_sha: incumbentSha,
      prev_incumbent_metric: prevIncumbentMetric,
      incumbent_metric: state.incumbent_metric,
      stale_candidates: staleCandidates,
      reason,
    });
    writeStateAtomic(statePath, state);

    return {
      tokensToInvalidate,
      emitPayload: {
        ok: true,
        incumbent_sha: state.incumbent_sha,
        incumbent_metric: state.incumbent_metric,
        stale_candidates: staleCandidates,
        seq: event.seq,
      },
    };
  });
  if (!skipRepairCleanup && syncRes.tokensToInvalidate.length > 0) {
    cleanupRepairTokensOutsideSwarmLock(runDir, syncRes.tokensToInvalidate, 'swarm_sync_incumbent');
  }
  emit(syncRes.emitPayload);
}

async function cmdRepairAbandon(flags) {
  const { statePath, runDir, boardPath } = resolvePaths(flags);
  const candidateId = requireString(flags, 'candidate');
  const worker = requireString(flags, 'worker');
  const reason = optionalString(flags, 'reason', 'repair_abandoned').trim() || 'repair_abandoned';

  const res = await withLock(runDir, () => {
    const state = readState(statePath);
    const cand = state.candidates.find((c) => c.id === candidateId);
    if (!cand) {
      throw new CliError(`Candidate not found: ${candidateId}`, { exitCode: 2, reason: 'candidate_not_found' });
    }
    if (cand.worker !== worker) {
      reject3({ ok: false, reason: 'worker_mismatch', expected_worker: cand.worker, actual_worker: worker });
    }
    if (cand.state !== 'REPAIR_REQUESTED') {
      reject3({ ok: false, reason: 'invalid_candidate_state', candidate_id: candidateId, state: cand.state });
    }
    const nowIso = new Date().toISOString();
    cand.state = 'DISCARDED';
    cand.outcome = 'discarded';
    cand.notes = reason;
    cand.resolved_at = nowIso;
    cand.updated_at = nowIso;
    const prop = state.proposals.find((p) => p.id === cand.proposal_id);
    if (prop && prop.state === 'REPAIR_REQUESTED') {
      prop.state = 'DISCARDED';
      prop.updated_at = nowIso;
    }
    const event = appendBoardEvent(boardPath, state, 'control', 'repair_abandoned', {
      candidate_id: cand.id,
      proposal_id: cand.proposal_id,
      worker,
      repair_token: cand.repair_token || null,
      reason,
    });
    writeStateAtomic(statePath, state);
    return {
      tokensToInvalidate: cand.repair_token ? [cand.repair_token] : [],
      emitPayload: { ok: true, id: cand.id, proposal_id: cand.proposal_id, state: cand.state, seq: event.seq },
    };
  });
  if (res.tokensToInvalidate.length > 0) {
    cleanupRepairTokensOutsideSwarmLock(runDir, res.tokensToInvalidate, 'repair_abandoned');
  }
  emit(res.emitPayload);
}

async function cmdClose(flags) {
  const { statePath, runDir, boardPath } = resolvePaths(flags);
  const reason = requireString(flags, 'reason').toLowerCase();
  if (!VALID_CLOSE_REASONS.has(reason)) {
    throw new CliError(
      `Invalid --reason "${reason}". Must be converged|budget_exhausted|plateau|user_stop|found_repro|pivot_scope|scope_exhausted.`
    );
  }

  const closeRes = await withLock(runDir, () => {
    const state = readState(statePath);
    if (state.status === 'closed') {
      reject3({
        ok: false,
        reason: 'already_closed',
        close_reason: state.close_reason,
        closed_at: state.closed_at,
      });
    }

    const nowIso = new Date().toISOString();
    const tokensToInvalidate = [];
    for (const cand of state.candidates || []) {
      if (cand.state === 'REPAIR_REQUESTED') {
        cand.state = 'DISCARDED';
        cand.outcome = 'discarded';
        cand.notes = 'swarm_closed';
        cand.updated_at = nowIso;
        const prop = (state.proposals || []).find((p) => p.id === cand.proposal_id);
        if (prop && prop.state === 'REPAIR_REQUESTED') {
          prop.state = 'DISCARDED';
          prop.updated_at = nowIso;
        }
        if (cand.repair_token) tokensToInvalidate.push(cand.repair_token);
      }
    }
    state.status = 'closed';
    state.close_reason = reason;
    state.closed_at = nowIso;

    const event = appendBoardEvent(boardPath, state, 'control', 'closed', {
      reason,
      closed_at: nowIso,
      evaluations_used: state.evaluations_used,
      budget: state.budget,
      incumbent_sha: state.incumbent_sha,
      incumbent_metric: state.incumbent_metric,
    });
    writeStateAtomic(statePath, state);

    return {
      tokensToInvalidate,
      emitPayload: {
        ok: true,
        status: state.status,
        close_reason: state.close_reason,
        closed_at: state.closed_at,
        seq: event.seq,
      },
    };
  });
  if (closeRes.tokensToInvalidate.length > 0) {
    cleanupRepairTokensOutsideSwarmLock(runDir, closeRes.tokensToInvalidate, 'swarm_closed');
  }
  emit(closeRes.emitPayload);
}

function globToRegex(globPattern) {
  const normalized = globPattern.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  let regexStr = '^';
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        if (normalized[i + 2] === '/') {
          regexStr += '(?:.*/)?';
          i += 2;
        } else {
          regexStr += '.*';
          i += 1;
        }
      } else {
        regexStr += '[^/]*';
      }
    } else if (ch === '?') {
      regexStr += '[^/]';
    } else if ('.+^$()[]{}|\\'.includes(ch)) {
      regexStr += `\\${ch}`;
    } else {
      regexStr += ch;
    }
  }
  regexStr += '$';
  return new RegExp(regexStr);
}

function collectFiles(rootDir, currentDir, relPrefix, out) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (HASH_SKIP_DIRS.has(entry.name)) continue;
      const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      collectFiles(rootDir, path.join(currentDir, entry.name), nextRel, out);
    } else if (entry.isFile()) {
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      out.push(relPath);
    }
  }
}

async function cmdHashFiles(flags) {
  const rootDir = path.resolve(requireString(flags, 'root'));
  let rootStat;
  try {
    rootStat = fs.statSync(rootDir);
  } catch {
    throw new CliError(`Root directory not found: ${rootDir}`, {
      exitCode: 2,
      reason: 'root_not_found',
    });
  }
  if (!rootStat.isDirectory()) {
    throw new CliError(`--root must be a directory: ${rootDir}`, {
      exitCode: 2,
      reason: 'invalid_root',
    });
  }

  const globs = parseCsvList(optionalString(flags, 'globs', ''));
  const globRegexes = globs.map((g) => globToRegex(g));

  const allFiles = [];
  collectFiles(rootDir, rootDir, '', allFiles);

  const matched =
    globRegexes.length > 0
      ? allFiles.filter((relPath) => globRegexes.some((re) => re.test(relPath)))
      : allFiles;

  matched.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const hash = crypto.createHash('sha256');
  for (const relPath of matched) {
    const absPath = path.join(rootDir, ...relPath.split('/'));
    const buf = fs.readFileSync(absPath);
    hash.update(`${relPath}\0${buf.length}\0`);
    hash.update(buf);
  }

  emit({
    ok: true,
    scope_hash: hash.digest('hex'),
    file_count: matched.length,
  });
}

async function main() {
  try {
    const { subcommand, flags, positional } = parseArgs(process.argv.slice(2));
    if (subcommand === '__help__') {
      printHelp(positional[0]);
      return;
    }
    if (flags.help) {
      printHelp(subcommand);
      return;
    }
    switch (subcommand) {
      case 'init':
        await cmdInit(flags);
        break;
      case 'propose':
        await cmdPropose(flags);
        break;
      case 'critique':
        await cmdCritique(flags);
        break;
      case 'revise':
        await cmdRevise(flags);
        break;
      case 'discard-local':
        await cmdDiscardLocal(flags);
        break;
      case 'submit':
        await cmdSubmit(flags);
        break;
      case 'next-eval':
        await cmdNextEval(flags);
        break;
      case 'resolve':
        await cmdResolve(flags);
        break;
      case 'board':
        await cmdBoard(flags);
        break;
      case 'status':
        await cmdStatus(flags);
        break;
      case 'sync-incumbent':
        await cmdSyncIncumbent(flags);
        break;
      case 'repair-abandon':
        await cmdRepairAbandon(flags);
        break;
      case 'close':
        await cmdClose(flags);
        break;
      case 'hash-files':
        await cmdHashFiles(flags);
        break;
      default:
        throw new CliError(`Unknown subcommand: ${subcommand}`);
    }
  } catch (err) {
    if (err instanceof RejectError) {
      emit(err.payload, err.exitCode);
      return;
    }
    if (err instanceof CliError) {
      emit(
        {
          ok: false,
          reason: err.reason,
          error: err.message,
          ...err.extra,
        },
        err.exitCode
      );
      return;
    }
    emit(
      {
        ok: false,
        reason: 'internal_error',
        error: err?.message || String(err),
      },
      1
    );
  }
}

main();
