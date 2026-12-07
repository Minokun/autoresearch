#!/usr/bin/env node

// Deterministic branch-budget planner, winner selector, and multi-seed confirmer
// for autoresearch Fork-and-Flush and algorithm experiments.
//
// Usage:
//   node scripts/fork-select.mjs plan-branches [--iterations N] [--forks K] [--guided R] [--shared-resource]
//   node scripts/fork-select.mjs select <results.json> --incumbent <num> [--direction higher_is_better|lower_is_better]
//   node scripts/fork-select.mjs confirm-seeds <seeds.json> --incumbent <num> [--direction higher_is_better|lower_is_better] [--min-delta D]

import fs from 'node:fs';

function usage() {
  console.error(
    'Usage:\n' +
    '  fork-select.mjs plan-branches [--iterations N] [--forks K] [--guided R] [--shared-resource]\n' +
    '  fork-select.mjs select <results.json> --incumbent <num> [--direction higher_is_better|lower_is_better]\n' +
    '  fork-select.mjs confirm-seeds <seeds.json> --incumbent <num> [--direction higher_is_better|lower_is_better] [--min-delta D]'
  );
  process.exit(2);
}

function isBetter(a, b, direction) {
  return direction === 'lower_is_better' ? a < b : a > b;
}

function isAtLeastAsGood(a, b, direction) {
  return direction === 'lower_is_better' ? a <= b : a >= b;
}

function deltaFromIncumbent(val, incumbent, direction) {
  return direction === 'lower_is_better' ? incumbent - val : val - incumbent;
}

function parseFlags(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const tok = args[i];
    if (tok === '--shared-resource') {
      flags['shared-resource'] = true;
    } else if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq !== -1) {
        flags[tok.slice(2, eq)] = tok.slice(eq + 1);
      } else if (i + 1 < args.length && !args[i + 1].startsWith('--')) {
        flags[tok.slice(2)] = args[++i];
      } else {
        flags[tok.slice(2)] = true;
      }
    } else {
      positional.push(tok);
    }
  }
  return { flags, positional };
}

function planBranches(flags) {
  const rawN = flags.iterations;
  const bounded = rawN !== undefined && rawN !== 'unlimited';
  const totalN = bounded ? Number(rawN) : null;
  if (bounded && (!Number.isFinite(totalN) || totalN < 1)) {
    throw new Error(`Invalid --iterations: ${rawN}`);
  }

  const sharedResource = Boolean(flags['shared-resource']);
  let k = flags.forks !== undefined ? Number(flags.forks) : 4;
  if (!Number.isInteger(k) || k < 1) {
    throw new Error(`Invalid --forks: ${flags.forks}`);
  }

  let branchBudget = bounded ? Math.max(2, Math.round(0.06 * totalN)) : 2;
  if (bounded && totalN < 16) {
    if (flags.forks === undefined || k > 2) k = 2;
    branchBudget = 2;
    const cap = Math.max(4, Math.floor(0.35 * totalN));
    while (k > 1 && k * branchBudget > cap) {
      k -= 1;
    }
  }
  if (sharedResource && flags.forks === undefined && k > 2) {
    k = 2;
  }

  const guidedRatio = flags.guided !== undefined ? Number(flags.guided) : 0.5;
  if (!Number.isFinite(guidedRatio) || guidedRatio < 0 || guidedRatio > 1) {
    throw new Error(`Invalid --guided: ${flags.guided}`);
  }

  const guidedCount = Math.floor(k * guidedRatio);
  const randomCount = k - guidedCount;
  const branches = [];
  for (let i = 0; i < randomCount; i++) {
    branches.push({ branch_id: `fork-${i + 1}`, kind: 'random', budget: branchBudget });
  }
  for (let i = 0; i < guidedCount; i++) {
    branches.push({ branch_id: `fork-${randomCount + i + 1}`, kind: 'guided', budget: branchBudget });
  }

  return {
    total_iterations: totalN,
    forks: k,
    branch_budget: branchBudget,
    total_round_iterations: k * branchBudget,
    guided_ratio: guidedRatio,
    guided_count: guidedCount,
    random_count: randomCount,
    shared_resource: sharedResource,
    execution_mode: sharedResource ? 'pipeline' : 'parallel',
    branches
  };
}

function selectWinner(resultsPath, flags) {
  if (!fs.existsSync(resultsPath)) {
    throw new Error(`Missing results JSON: ${resultsPath}`);
  }
  const inc = Number(flags.incumbent);
  if (!Number.isFinite(inc)) {
    throw new Error(`Valid --incumbent number is required (got ${flags.incumbent})`);
  }
  const direction = flags.direction || 'higher_is_better';
  if (direction !== 'higher_is_better' && direction !== 'lower_is_better') {
    throw new Error(`Invalid --direction: ${direction}`);
  }

  const raw = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
  const entries = Array.isArray(raw) ? raw : (Array.isArray(raw?.branches) ? raw.branches : null);
  if (!entries || entries.length === 0) {
    throw new Error('results.json must be a non-empty array of branch results');
  }

  const valid = entries.filter((b) => {
    const st = String(b?.status || '').toLowerCase();
    return st !== 'crash' && st !== 'error' && typeof b?.best_metric === 'number' && Number.isFinite(b.best_metric);
  });

  if (valid.length === 0) {
    return {
      winner: null,
      all_failed: true,
      beat_incumbent: false,
      handover_winner: false,
      incumbent_metric: inc,
      direction,
      valid_branches: 0,
      total_branches: entries.length
    };
  }

  let best = valid[0];
  for (let i = 1; i < valid.length; i++) {
    if (isBetter(valid[i].best_metric, best.best_metric, direction)) {
      best = valid[i];
    }
  }

  const beatIncumbent = isBetter(best.best_metric, inc, direction);
  const tiedOrBetter = isAtLeastAsGood(best.best_metric, inc, direction);

  return {
    winner: best.branch_id || null,
    kind: best.kind || 'unknown',
    best_metric: best.best_metric,
    best_sha: best.best_sha || null,
    kept_commits: Array.isArray(best.kept_commits) ? best.kept_commits : [],
    incumbent_metric: inc,
    delta: deltaFromIncumbent(best.best_metric, inc, direction),
    beat_incumbent: beatIncumbent,
    // Per Fork-and-Flush protocol: on a tie, fresh-context branch wins; even if none beat incumbent, handover leader.
    adopt_commits: beatIncumbent || (tiedOrBetter && Boolean(best.best_sha)),
    handover_winner: true,
    all_failed: false,
    valid_branches: valid.length,
    total_branches: entries.length
  };
}

function confirmSeeds(seedsPath, flags) {
  if (!fs.existsSync(seedsPath)) {
    throw new Error(`Missing seeds JSON: ${seedsPath}`);
  }
  const inc = Number(flags.incumbent);
  if (!Number.isFinite(inc)) {
    throw new Error(`Valid --incumbent number is required (got ${flags.incumbent})`);
  }
  const direction = flags.direction || 'higher_is_better';
  if (direction !== 'higher_is_better' && direction !== 'lower_is_better') {
    throw new Error(`Invalid --direction: ${direction}`);
  }
  const minDelta = flags['min-delta'] !== undefined ? Number(flags['min-delta']) : 0;
  if (!Number.isFinite(minDelta) || minDelta < 0) {
    throw new Error(`Invalid --min-delta: ${flags['min-delta']}`);
  }

  const raw = JSON.parse(fs.readFileSync(seedsPath, 'utf8'));
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.seeds) ? raw.seeds : null);
  if (!list || list.length === 0) {
    throw new Error('seeds.json must be a non-empty array');
  }

  const parsed = list.map((item, idx) => {
    if (typeof item === 'number' && Number.isFinite(item)) {
      return { seed: idx, metric: item };
    }
    if (item && typeof item.metric === 'number' && Number.isFinite(item.metric)) {
      return { seed: item.seed ?? idx, metric: item.metric };
    }
    return null;
  }).filter(Boolean);

  if (parsed.length === 0) {
    return {
      verdict: 'DISCARD_NOISE',
      reason: 'no-valid-seed-metrics',
      samples: 0,
      incumbent_metric: inc
    };
  }

  const vals = parsed.map((p) => p.metric);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const variance = vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / vals.length;
  const stddev = Math.sqrt(variance);
  const worst = direction === 'lower_is_better' ? Math.max(...vals) : Math.min(...vals);
  const meanDelta = deltaFromIncumbent(mean, inc, direction);

  const passesMinDelta = meanDelta > 0 && meanDelta >= minDelta;
  const passesSigma = stddev === 0 ? meanDelta > 0 : meanDelta >= 1.5 * stddev;
  const confirmed = passesMinDelta && passesSigma;

  return {
    verdict: confirmed ? 'CONFIRMED' : 'DISCARD_NOISE',
    direction,
    samples: parsed.length,
    incumbent_metric: inc,
    mean_metric: Number(mean.toPrecision(8)),
    stddev_metric: Number(stddev.toPrecision(8)),
    worst_seed_metric: worst,
    mean_delta: Number(meanDelta.toPrecision(8)),
    min_delta: minDelta,
    passes_min_delta: passesMinDelta,
    passes_1_5_sigma: passesSigma
  };
}

try {
  const args = process.argv.slice(2);
  if (args.length < 1) usage();
  const cmd = args[0];
  const { flags, positional } = parseFlags(args.slice(1));

  if (cmd === 'plan-branches') {
    process.stdout.write(JSON.stringify(planBranches(flags), null, 2) + '\n');
  } else if (cmd === 'select') {
    if (positional.length !== 1) usage();
    process.stdout.write(JSON.stringify(selectWinner(positional[0], flags), null, 2) + '\n');
  } else if (cmd === 'confirm-seeds') {
    if (positional.length !== 1) usage();
    process.stdout.write(JSON.stringify(confirmSeeds(positional[0], flags), null, 2) + '\n');
  } else {
    usage();
  }
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(2);
}
