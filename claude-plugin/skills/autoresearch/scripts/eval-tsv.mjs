#!/usr/bin/env node

// Deterministic TSV analyzer, anti-amnesia tailer, and cross-run comparator for autoresearch evals.
// Usage:
//   node scripts/eval-tsv.mjs analyze <results.tsv> [--format text|json|md] [--pretty]
//   node scripts/eval-tsv.mjs compare <baseline.tsv> <candidate.tsv> [--format text|json|md] [--force] [--pretty]
//   node scripts/eval-tsv.mjs tail <results.tsv> [--rows 5] [--format text|json|md] [--pretty]

import fs from 'node:fs';
import path from 'node:path';

function usage() {
  console.error(
    'Usage:\n' +
    '  eval-tsv.mjs analyze <results.tsv> [--format text|json|md] [--pretty]\n' +
    '  eval-tsv.mjs compare <baseline.tsv> <candidate.tsv> [--format text|json|md] [--force] [--pretty]\n' +
    '  eval-tsv.mjs tail <results.tsv> [--rows 5] [--format text|json|md] [--pretty]'
  );
  process.exit(2);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  if (args.length < 2) usage();
  const cmd = args[0];
  let format = 'text';
  let force = false;
  let rows = 5;
  let pretty = process.env.AR_PRETTY_JSON === '1';
  const positional = [];

  for (let i = 1; i < args.length; i++) {
    const tok = args[i];
    if (tok === '--format' && args[i + 1]) {
      format = args[++i];
    } else if (tok.startsWith('--format=')) {
      format = tok.slice('--format='.length);
    } else if (tok === '--rows' && args[i + 1] !== undefined) {
      rows = Number(args[++i]);
    } else if (tok.startsWith('--rows=')) {
      rows = Number(tok.slice('--rows='.length));
    } else if (tok === '--force') {
      force = true;
    } else if (tok === '--pretty') {
      pretty = true;
    } else if (tok.startsWith('--pretty=')) {
      const v = tok.slice('--pretty='.length);
      pretty = v === 'true' || v === '1';
    } else if (tok.startsWith('-')) {
      console.error(`Unknown option: ${tok}`);
      process.exit(2);
    } else {
      positional.push(tok);
    }
  }

  if (!['text', 'json', 'md'].includes(format)) {
    console.error(`Invalid --format: ${format}`);
    process.exit(2);
  }
  if (!Number.isInteger(rows) || rows < 1) {
    console.error(`Invalid --rows: ${rows} (must be integer >= 1)`);
    process.exit(2);
  }
  return { cmd, positional, format, force, rows, pretty };
}

function parseTsv(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing TSV file: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    throw new Error(`Empty TSV file: ${filePath}`);
  }

  let direction = null;
  let headerIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#')) {
      const m = line.match(/metric_direction\s*:\s*(higher_is_better|lower_is_better)/i);
      if (m) direction = m[1].toLowerCase();
      continue;
    }
    headerIdx = i;
    break;
  }

  if (headerIdx === -1) {
    throw new Error(`No header row found in TSV: ${filePath}`);
  }

  const headers = lines[headerIdx].split('\t').map((h) => h.trim());
  if (headers.length < 2) {
    throw new Error(`TSV header must be tab-separated (>=2 columns): ${filePath}`);
  }

  const colIndex = new Map();
  headers.forEach((h, idx) => colIndex.set(h, idx));
  // Legacy aliases
  if (!colIndex.has('metric')) {
    if (colIndex.has('metric_value')) colIndex.set('metric', colIndex.get('metric_value'));
    else if (colIndex.has('error_count')) colIndex.set('metric', colIndex.get('error_count'));
  }

  if (!direction) {
    const base = path.basename(filePath).toLowerCase();
    if (colIndex.has('error_count') || base.includes('fix')) {
      direction = 'lower_is_better';
    } else {
      direction = 'higher_is_better';
    }
  }

  const rows = [];
  const rawDataLines = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#')) continue;
    rawDataLines.push(line);
    const cols = line.split('\t');
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] !== undefined ? cols[idx].trim() : '';
    });
    if (!obj.metric && colIndex.has('metric')) {
      const idx = colIndex.get('metric');
      obj.metric = cols[idx] !== undefined ? cols[idx].trim() : '';
    }
    rows.push(obj);
  }

  if (rows.length === 0) {
    throw new Error(`No data rows in TSV: ${filePath}`);
  }

  return { filePath, direction, headers, rows, rawHeaderLine: lines[headerIdx], rawDataLines };
}

function isBetter(a, b, direction) {
  return direction === 'lower_is_better' ? a < b : a > b;
}

function fmtNum(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return 'N/A';
  if (Number.isInteger(n)) return String(n);
  return Number(n.toPrecision(6)).toString();
}

function analyzeTsv(filePath) {
  const parsed = parseTsv(filePath);
  const { direction, rows } = parsed;

  const statusCounts = {};
  const numericPoints = [];
  const keptChanges = [];
  let currentKeepStreak = 0;
  let longestKeepStreak = 0;

  rows.forEach((row, idx) => {
    const status = (row.status || 'unknown').toLowerCase();
    statusCounts[status] = (statusCounts[status] || 0) + 1;

    if (status === 'keep' || status === 'keep (reworked)') {
      currentKeepStreak += 1;
      if (currentKeepStreak > longestKeepStreak) longestKeepStreak = currentKeepStreak;
    } else if (status !== 'baseline') {
      currentKeepStreak = 0;
    }

    const mVal = row.metric !== undefined && row.metric !== '' && row.metric !== '-'
      ? Number(row.metric)
      : NaN;
    if (Number.isFinite(mVal)) {
      numericPoints.push({
        index: idx,
        iteration: row.iteration || String(idx),
        value: mVal,
        status,
        description: row.description || ''
      });
    }
  });

  const nonBaseline = rows.filter((r) => (r.status || '').toLowerCase() !== 'baseline');
  const keptCount = (statusCounts.keep || 0) + (statusCounts['keep (reworked)'] || 0);
  const keepRate = nonBaseline.length > 0 ? keptCount / nonBaseline.length : 0;

  let startMetric = null;
  let finalMetric = null;
  let bestMetric = null;
  let bestIteration = null;
  let iterationsToBest = 0;
  let mean = null;
  let stddev = null;
  let netImprovement = null;
  let improvementPct = null;
  let biggestGain = null;
  let plateauStartIter = null;
  let plateauLength = 0;

  if (numericPoints.length > 0) {
    startMetric = numericPoints[0].value;
    finalMetric = numericPoints[numericPoints.length - 1].value;

    let bestPt = numericPoints[0];
    let runningBest = numericPoints[0].value;
    let nonImprovingRun = 0;
    let runStartIter = null;

    for (let i = 0; i < numericPoints.length; i++) {
      const pt = numericPoints[i];
      if (isBetter(pt.value, bestPt.value, direction)) {
        bestPt = pt;
      }
      if (i > 0) {
        const prev = numericPoints[i - 1];
        const rawDelta = pt.value - prev.value;
        const gain = direction === 'lower_is_better' ? -rawDelta : rawDelta;
        if (gain > 0 && (!biggestGain || gain > biggestGain.gain)) {
          biggestGain = {
            iteration: pt.iteration,
            gain,
            from: prev.value,
            to: pt.value,
            description: pt.description
          };
        }
        if (pt.status === 'keep' || pt.status === 'keep (reworked)') {
          keptChanges.push({
            iteration: pt.iteration,
            gain,
            metric: pt.value,
            description: pt.description
          });
        }
        if (isBetter(pt.value, runningBest, direction)) {
          runningBest = pt.value;
          nonImprovingRun = 0;
          runStartIter = null;
        } else {
          if (nonImprovingRun === 0) runStartIter = pt.iteration;
          nonImprovingRun += 1;
          if (nonImprovingRun >= 3 && nonImprovingRun > plateauLength) {
            plateauLength = nonImprovingRun;
            plateauStartIter = runStartIter;
          }
        }
      }
    }

    bestMetric = bestPt.value;
    bestIteration = bestPt.iteration;
    iterationsToBest = numericPoints.findIndex((p) => p === bestPt);

    const vals = numericPoints.map((p) => p.value);
    mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / vals.length;
    stddev = Math.sqrt(variance);

    netImprovement = direction === 'lower_is_better'
      ? startMetric - bestMetric
      : bestMetric - startMetric;
    if (startMetric !== 0) {
      improvementPct = (netImprovement / Math.abs(startMetric)) * 100;
    }
  }

  keptChanges.sort((a, b) => b.gain - a.gain);

  return {
    file: filePath,
    direction,
    total_rows: rows.length,
    iterations_executed: nonBaseline.length,
    status_counts: statusCounts,
    keep_rate: Number((keepRate * 100).toFixed(2)),
    longest_keep_streak: longestKeepStreak,
    numeric_samples: numericPoints.length,
    start_metric: startMetric,
    final_metric: finalMetric,
    best_metric: bestMetric,
    best_iteration: bestIteration,
    iterations_to_best: iterationsToBest,
    mean_metric: mean,
    stddev_metric: stddev,
    net_improvement: netImprovement,
    improvement_pct: improvementPct !== null ? Number(improvementPct.toFixed(2)) : null,
    plateau_detected: plateauLength >= 3,
    plateau_start_iteration: plateauStartIter,
    plateau_length: plateauLength,
    biggest_gain: biggestGain,
    top_kept_changes: keptChanges.slice(0, 3)
  };
}

function compareTsvs(baselinePath, candidatePath, force) {
  const base = analyzeTsv(baselinePath);
  const cand = analyzeTsv(candidatePath);

  if (!force && base.direction !== cand.direction) {
    throw new Error(
      `Metric direction mismatch: baseline=${base.direction}, candidate=${cand.direction} (pass --force to compare anyway)`
    );
  }
  if (base.best_metric === null || cand.best_metric === null) {
    throw new Error('Cannot compare TSVs without numeric metric columns.');
  }

  const dir = cand.direction;
  const bestDiff = dir === 'lower_is_better'
    ? base.best_metric - cand.best_metric
    : cand.best_metric - base.best_metric;
  const bestPct = base.best_metric !== 0
    ? Number(((bestDiff / Math.abs(base.best_metric)) * 100).toFixed(2))
    : null;

  const combinedStd = Math.sqrt(
    ((base.stddev_metric || 0) ** 2 + (cand.stddev_metric || 0) ** 2) / 2
  );
  const significant = combinedStd > 0 ? Math.abs(bestDiff) >= 1.5 * combinedStd : bestDiff !== 0;

  let verdict = 'TIE_OR_NOISE';
  if (bestDiff > 0 && significant) verdict = 'BETTER';
  else if (bestDiff < 0 && significant) verdict = 'WORSE';

  return {
    direction: dir,
    verdict,
    best_improvement_over_baseline: bestDiff,
    best_improvement_pct: bestPct,
    combined_stddev: combinedStd,
    exceeds_1_5_sigma: significant,
    keep_rate_delta_pct: Number((cand.keep_rate - base.keep_rate).toFixed(2)),
    baseline: base,
    candidate: cand
  };
}

function formatAnalyzeText(res, asMd) {
  const h = asMd ? '## ' : '';
  const s = asMd ? '### ' : '';
  const lines = [
    `${h}Evals Summary (${path.basename(res.file)})`,
    `- Direction: ${res.direction} | Rows: ${res.total_rows} (executed: ${res.iterations_executed})`,
    `- Statuses: ${Object.entries(res.status_counts).map(([k, v]) => `${k}=${v}`).join(', ')} | Keep rate: ${res.keep_rate}% | Longest keep streak: ${res.longest_keep_streak}`,
    `${s}Metrics`,
    `- Start: ${fmtNum(res.start_metric)} | Best: ${fmtNum(res.best_metric)} (iter ${res.best_iteration ?? 'N/A'}) | Final: ${fmtNum(res.final_metric)}`,
    `- Net improvement: ${fmtNum(res.net_improvement)} (${res.improvement_pct !== null ? res.improvement_pct + '%' : 'N/A'}) | Mean±Std: ${fmtNum(res.mean_metric)} ± ${fmtNum(res.stddev_metric)}`,
    `- Plateau: ${res.plateau_detected ? `YES (len=${res.plateau_length} starting iter ${res.plateau_start_iteration})` : 'NO'}`
  ];
  if (res.biggest_gain) {
    lines.push(`- Biggest single gain: iter ${res.biggest_gain.iteration} (+${fmtNum(res.biggest_gain.gain)}, ${res.biggest_gain.description})`);
  }
  if (res.top_kept_changes.length > 0) {
    lines.push(`${s}Top Kept Changes`);
    res.top_kept_changes.forEach((c, idx) => {
      lines.push(`${idx + 1}. iter ${c.iteration} (+${fmtNum(c.gain)} → ${fmtNum(c.metric)}): ${c.description}`);
    });
  }
  return lines.join('\n') + '\n';
}

function formatCompareText(res, asMd) {
  const h = asMd ? '## ' : '';
  const lines = [
    `${h}Evals Comparison Verdict: ${res.verdict}`,
    `- Direction: ${res.direction}`,
    `- Baseline (${path.basename(res.baseline.file)}): best=${fmtNum(res.baseline.best_metric)} (iter ${res.baseline.best_iteration}), mean±std=${fmtNum(res.baseline.mean_metric)}±${fmtNum(res.baseline.stddev_metric)}, keep_rate=${res.baseline.keep_rate}%`,
    `- Candidate (${path.basename(res.candidate.file)}): best=${fmtNum(res.candidate.best_metric)} (iter ${res.candidate.best_iteration}), mean±std=${fmtNum(res.candidate.mean_metric)}±${fmtNum(res.candidate.stddev_metric)}, keep_rate=${res.candidate.keep_rate}%`,
    `- Best delta (candidate vs baseline): ${fmtNum(res.best_improvement_over_baseline)} (${res.best_improvement_pct !== null ? res.best_improvement_pct + '%' : 'N/A'})`,
    `- Significance check (|delta| >= 1.5 * combined_std=${fmtNum(res.combined_stddev)}): ${res.exceeds_1_5_sigma ? 'YES' : 'NO'}`,
    `- Keep rate delta: ${res.keep_rate_delta_pct >= 0 ? '+' : ''}${res.keep_rate_delta_pct}%`
  ];
  return lines.join('\n') + '\n';
}

function summarizePriorNegatives(priorRows) {
  const negativeCounts = {};
  const failedItems = [];
  let negativeTotal = 0;

  for (const r of priorRows) {
    const st = String(r.status || '').toLowerCase().trim();
    if (!st || st === 'baseline' || st === 'keep' || st === 'keep (reworked)') continue;
    negativeTotal += 1;
    negativeCounts[st] = (negativeCounts[st] || 0) + 1;
    const iter = String(r.iteration || '?').trim();
    const desc = String(r.description || '').replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    const shortDesc = desc.length > 60 ? desc.slice(0, 57) + '...' : desc;
    failedItems.push(`r${iter}(${st})${shortDesc ? `:${shortDesc}` : ''}`);
  }

  if (negativeTotal === 0) {
    return {
      summary: '[Prior negative/dead-ends: none]',
      counts: {},
      total: 0,
      items: [],
    };
  }

  const countPairs = Object.entries(negativeCounts)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');
  const preview = [];
  let len = 0;
  for (let i = failedItems.length - 1; i >= 0; i--) {
    const item = failedItems[i];
    if (preview.length >= 6 || (preview.length > 0 && len + item.length + 2 > 260)) break;
    preview.unshift(item);
    len += item.length + 2;
  }
  const omitted = failedItems.length - preview.length;
  const descPart = preview.join('; ') + (omitted > 0 ? `; +${omitted} earlier` : '');
  return {
    summary: `[Prior negative/dead-ends: ${negativeTotal} (${countPairs}) — ${descPart}]`,
    counts: negativeCounts,
    total: negativeTotal,
    items: failedItems,
  };
}

function tailTsv(filePath, rowCount) {
  const parsed = parseTsv(filePath);
  const { headers, rows, rawHeaderLine, rawDataLines } = parsed;
  const tailCount = Math.min(rows.length, Math.max(1, rowCount));
  const splitIdx = rows.length - tailCount;
  const priorRows = rows.slice(0, splitIdx);
  const tailRows = rows.slice(splitIdx);
  const tailRawLines = rawDataLines.slice(splitIdx);
  const priorNeg = summarizePriorNegatives(priorRows);

  return {
    file: filePath,
    total_rows: rows.length,
    tail_rows_count: tailRows.length,
    prior_rows_count: priorRows.length,
    prior_negative_total: priorNeg.total,
    prior_negative_counts: priorNeg.counts,
    prior_negative_summary: priorNeg.summary,
    headers,
    header_line: rawHeaderLine,
    tail_lines: tailRawLines,
    rows: tailRows,
  };
}

function formatTailText(res, asMd) {
  if (asMd) {
    return [
      `## Evals Tail (${path.basename(res.file)}, last ${res.tail_rows_count} of ${res.total_rows} rows)`,
      res.prior_negative_summary,
      '```tsv',
      res.header_line,
      ...res.tail_lines,
      '```',
      '',
    ].join('\n');
  }
  return [
    res.header_line,
    ...res.tail_lines,
    res.prior_negative_summary,
    '',
  ].join('\n');
}

function stringifyJson(obj, pretty) {
  return JSON.stringify(obj, null, pretty ? 2 : undefined);
}

try {
  const { cmd, positional, format, force, rows, pretty } = parseArgs(process.argv);
  if (cmd === 'analyze') {
    if (positional.length !== 1) usage();
    const res = analyzeTsv(positional[0]);
    if (format === 'json') process.stdout.write(stringifyJson(res, pretty) + '\n');
    else process.stdout.write(formatAnalyzeText(res, format === 'md'));
  } else if (cmd === 'compare') {
    if (positional.length !== 2) usage();
    const res = compareTsvs(positional[0], positional[1], force);
    if (format === 'json') process.stdout.write(stringifyJson(res, pretty) + '\n');
    else process.stdout.write(formatCompareText(res, format === 'md'));
  } else if (cmd === 'tail') {
    if (positional.length !== 1) usage();
    const res = tailTsv(positional[0], rows);
    if (format === 'json') process.stdout.write(stringifyJson(res, pretty) + '\n');
    else process.stdout.write(formatTailText(res, format === 'md'));
  } else {
    usage();
  }
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(2);
}
