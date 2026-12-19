'use strict';

// Codex UserPromptSubmit hook: injects concise active-run context (latest
// iteration/metric and safety invariants) only when an autoresearch run is active.
// Always fails open on unexpected errors.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  isEnabled,
  readStdinJson,
  getProjectDir,
  realpathSafe,
  findActiveRun,
  readTsvTail,
  emitPass,
  emitAdditionalContext
} = require('./lib/codex-hook-utils.cjs');

const HOOK_NAME = 'iteration-context';

function shouldSkipDuplicate(activeDir, fingerprint, allowPeriodicRefresh = false) {
  if (process.env.AR_DISABLE_DEDUP === '1') return false;
  try {
    const key = crypto.createHash('sha256').update(realpathSafe(activeDir)).digest('hex').slice(0, 16);
    const cachePath = path.join(os.tmpdir(), `ar-codex-ic-${key}.json`);
    let prev = null;
    if (fs.existsSync(cachePath)) {
      try {
        prev = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      } catch {
        prev = null;
      }
    }
    if (prev && prev.fingerprint === fingerprint) {
      if (!allowPeriodicRefresh || (prev.skips || 0) < 4) {
        fs.writeFileSync(cachePath, JSON.stringify({ fingerprint, skips: (prev.skips || 0) + 1 }), 'utf8');
        return true;
      }
    }
    fs.writeFileSync(cachePath, JSON.stringify({ fingerprint, skips: 0 }), 'utf8');
  } catch {
    // non-fatal
  }
  return false;
}

try {
  if (!isEnabled(HOOK_NAME)) emitPass();

  const stdin = readStdinJson();
  if (!stdin) emitPass();

  const cwd = getProjectDir(stdin);
  const active = findActiveRun(cwd);
  if (!active) emitPass();

  const relDir = path.relative(cwd, active.dir) || 'autoresearch';
  const parts = [`[autoresearch active: ${relDir}${active.isWorktree ? ' (worktree)' : ''}]`];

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
      const idxMap = new Map();
      (tail.headers || []).forEach((h, idx) => idxMap.set(h.toLowerCase(), idx));

      const pickCol = (names) => {
        for (const name of names) {
          if (idxMap.has(name)) {
            const val = cols[idxMap.get(name)];
            if (val !== undefined && val.trim() !== '') return val.trim();
          }
        }
        return '';
      };

      const iter = pickCol(['iteration', 'round']) || (cols[0] ? cols[0].trim() : '?');
      const metricRaw = pickCol(['metric', 'metric_value', 'error_count']);
      const metric = metricRaw && metricRaw !== '-' ? metricRaw : '';
      const status = pickCol(['status', 'judge_verdict', 'validation_status']);
      const category = !metric ? pickCol(['category']) : '';

      const segs = [`last_iter=${iter}`];
      if (metric) segs.push(`metric=${metric}`);
      if (status) segs.push(`status=${status}`);
      if (category) segs.push(`category=${category.slice(0, 32)}`);
      parts.push(segs.join(' '));
    }
  }

  const manifestPath = path.join(active.dir, 'rsi-manifest.json');
  const isRsiRun = fs.existsSync(manifestPath);
  let rsiManifest = null;
  if (isRsiRun) {
    try {
      rsiManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch { /* ignore unreadable manifest */ }
  }

  const simFilePath = path.join(active.dir, 'sim-memory.json');
  if (fs.existsSync(simFilePath)) {
    try {
      const sim = JSON.parse(fs.readFileSync(simFilePath, 'utf8'));
      const probs = Array.isArray(sim?.problems) ? sim.problems : [];
      const attempts = probs.reduce((acc, p) => acc + (Array.isArray(p?.attempts) ? p.attempts.length : 0), 0);
      parts.push(`sim_problems=${probs.length} sim_attempts=${attempts}`);
    } catch { /* ignore unreadable sim */ }
  }

  const swarmStatePath = path.join(active.dir, 'swarm-state.json');
  if (fs.existsSync(swarmStatePath)) {
    try {
      const ss = JSON.parse(fs.readFileSync(swarmStatePath, 'utf8'));
      const probesUsed = Number(ss?.probes_used) || 0;
      const probeBudget = Number(ss?.probe_budget) || 0;
      const localStreak = Number(ss?.local_discard_streak) || 0;
      const pivotAfter = Number(ss?.pivot_after) || 5;
      if (probesUsed > 0) parts.push(probeBudget > 0 ? `probes=${probesUsed}/${probeBudget}` : `probes=${probesUsed}`);
      if (localStreak > 0) parts.push(`local_discard_streak=${localStreak}`);
      if (ss?.status === 'active' && (localStreak >= pivotAfter || (probeBudget > 0 && probesUsed >= probeBudget))) {
        parts.push('ACTION=PIVOT_RECOMMENDED');
      }
    } catch { /* ignore unreadable swarm */ }
  }

  let hasAlert = false;
  if (isRsiRun) {
    const lc = rsiManifest?.loop_control;
    if (lc && typeof lc === 'object') {
      if (Number(lc.consecutive_non_keep) > 0) {
        parts.push(`stale_streak=${Number(lc.consecutive_non_keep)}`);
      }
      if (lc.recommended_action === 'trigger_fork') {
        parts.push('ACTION=TRIGGER_FORK (run fork-prep & fork-and-flush)');
        hasAlert = true;
      } else if (lc.recommended_action === 'early_stop') {
        parts.push('ACTION=EARLY_STOP (plateau reached; proceed to Critic & finalize)');
        hasAlert = true;
      }
    }
    const regretPath = path.join(active.dir, 'regret-digest.json');
    if (fs.existsSync(regretPath)) {
      try {
        const rd = JSON.parse(fs.readFileSync(regretPath, 'utf8'));
        const rc = rd && typeof rd.counts === 'object' ? rd.counts : null;
        if (rc) {
          const r = Number(rc.regressed) || 0;
          const g = (Number(rc.bounded_count) > 0 || Number(rc.unsolved_gap) > 0 || Number(rc.mastered) > 0)
            ? String(Number(rc.unsolved_gap) || 0)
            : 'na';
          const m = Number(rc.mastered) || 0;
          const pin = Number(rc.pinned) || 0;
          const src = String(rd.source || 'none');
          parts.push(`regret=R:${r}(${src})/G:${g}/M:${m}(pin:${pin})`);
          if (r > 0) {
            parts.push('ACTION=FIX_REGRESSIONS');
            hasAlert = true;
          }
        }
      } catch { /* ignore unreadable regret-digest */ }
    }
    parts.push('eval_flags: --iteration --problem-id --action --predict-buckets --description');
  }
  parts.push('Invariants: keep holdout sets untouched; never push/deploy without explicit approval.');

  const msg = parts.join(' | ');
  if (shouldSkipDuplicate(active.dir, msg, hasAlert)) {
    emitPass();
  }
  emitAdditionalContext(stdin.hook_event_name || 'UserPromptSubmit', msg);
} catch {
  emitPass();
}
