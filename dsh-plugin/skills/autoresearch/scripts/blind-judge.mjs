#!/usr/bin/env node

// Deterministic label randomizer and blind-vote de-anonymizer for autoresearch:reason.
// Usage:
//   node scripts/blind-judge.mjs prepare <candidates.json> [--seed N]
//   node scripts/blind-judge.mjs tally <mapping.json> <votes.json>

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const HELP_TEXT = {
  top: [
    'Usage:',
    '  blind-judge.mjs prepare (<candidates.json> | --cand <Name>=<filePath> ...) [--out-mapping <path>] [--out-packet <path>] [--seed N] [--pretty]',
    '  blind-judge.mjs tally <mapping.json> <votes.json> [--incumbent <name>] [--min-score-delta <num>] [--append-tsv <path> --round <N> --convergence-count <N> [--verdict <text>] [--description <text>]] [--pretty]',
    '',
    'Commands:',
    '  prepare  Randomize candidate labels (Label-X, Label-Y, Label-Z) from JSON or --cand markdown files',
    '  tally    De-anonymize judge votes, apply materiality gate, and optionally append a reason-results.tsv row',
  ],
  prepare: [
    'Usage: blind-judge.mjs prepare (<candidates.json> | --cand <Name>=<filePath> ...) [options]',
    '',
    'Options:',
    '  --cand <Name>=<filePath>  Repeatable candidate spec (reads Markdown/text directly, no JSON wrapper needed)',
    '  --out-mapping <path>      Write mapping JSON directly to file',
    '  --out-packet <path>       Write anonymized Markdown evaluation packet directly to file',
    '  --seed <N>                Deterministic PRNG seed',
    '  --pretty                  Pretty-print JSON stdout',
  ],
  tally: [
    'Usage: blind-judge.mjs tally <mapping.json> <votes.json> [options]',
    '',
    'Options:',
    '  --incumbent <name>        Incumbent candidate name (e.g. Candidate-A) for Round >= 2 materiality gating',
    '  --min-score-delta <num>   Minimum mean score delta over incumbent (default 3)',
    '  --append-tsv <path>       Append deterministic round row to reason-results.tsv (creates header if missing)',
    '  --round <N>               Round number (required with --append-tsv)',
    '  --convergence-count <N>   Convergence counter (required with --append-tsv)',
    '  --verdict <text>          Override judge_verdict column in appended TSV row',
    '  --description <text>      Description column for appended TSV row',
    '  --timestamp <iso>         ISO timestamp override for appended TSV row',
    '  --pretty                  Pretty-print JSON stdout',
  ],
};

function printHelp(subcmd) {
  const key = subcmd && HELP_TEXT[subcmd] ? subcmd : 'top';
  process.stdout.write(HELP_TEXT[key].join('\n') + '\n');
}

function usage() {
  console.error(HELP_TEXT.top.slice(0, 3).join('\n'));
  process.exit(2);
}

function isPrettyEnabled(flagVal) {
  if (flagVal !== undefined) return Boolean(flagVal);
  return process.env.AR_PRETTY_JSON === '1';
}

function stringifyJson(obj, pretty) {
  return JSON.stringify(obj, null, pretty ? 2 : undefined);
}

function makeRng(seedArg) {
  if (seedArg === undefined) {
    return () => crypto.randomInt(0, 1_000_000) / 1_000_000;
  }
  let state = Number(seedArg) >>> 0;
  if (!Number.isFinite(Number(seedArg))) {
    throw new Error(`Invalid --seed: ${seedArg}`);
  }
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function labelForIndex(i) {
  const letters = 'XYZABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (i < 3) return `Label-${letters[i]}`;
  return `Label-${i + 1}`;
}

function loadCandidatesFromSpecs(specs) {
  const out = {};
  for (const spec of specs) {
    const eq = spec.indexOf('=');
    if (eq <= 0 || eq === spec.length - 1) {
      throw new Error(`Invalid --cand value '${spec}': expected <Name>=<filePath>`);
    }
    const candName = spec.slice(0, eq).trim();
    const filePath = spec.slice(eq + 1).trim();
    if (!candName || !filePath) {
      throw new Error(`Invalid --cand value '${spec}': empty name or filePath`);
    }
    if (!fs.existsSync(filePath)) {
      throw new Error(`Candidate file not found for '${candName}': ${filePath}`);
    }
    out[candName] = fs.readFileSync(filePath, 'utf8');
  }
  return out;
}

function renderBlindPacketMarkdown(anonymized) {
  const sections = ['# Blind Evaluation Packet', ''];
  for (const [label, content] of Object.entries(anonymized)) {
    sections.push(`## ${label}`, '', String(content).trimEnd(), '', '---', '');
  }
  return sections.join('\n');
}

function prepare(candidatesInput, seedArg, outOptions = {}) {
  const raw = typeof candidatesInput === 'string'
    ? JSON.parse(fs.readFileSync(candidatesInput, 'utf8'))
    : candidatesInput;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('candidates.json must be an object mapping candidate names to content');
  }
  const names = Object.keys(raw);
  if (names.length < 2) {
    throw new Error('At least 2 candidates are required');
  }

  const rng = makeRng(seedArg);
  const shuffled = [...names];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const mapping = {};
  const anonymized = {};
  shuffled.forEach((candidateName, idx) => {
    const label = labelForIndex(idx);
    mapping[label] = candidateName;
    anonymized[label] = raw[candidateName];
  });

  const out = { mapping, anonymized };
  if (outOptions.outMapping) {
    const outMapPath = path.resolve(outOptions.outMapping);
    fs.mkdirSync(path.dirname(outMapPath), { recursive: true });
    fs.writeFileSync(outMapPath, JSON.stringify({ mapping }, null, 2) + '\n', 'utf8');
    out.mapping_path = outMapPath;
  }
  if (outOptions.outPacket) {
    const outPktPath = path.resolve(outOptions.outPacket);
    fs.mkdirSync(path.dirname(outPktPath), { recursive: true });
    fs.writeFileSync(outPktPath, renderBlindPacketMarkdown(anonymized), 'utf8');
    out.packet_path = outPktPath;
  }

  return out;
}

function tally(mappingPath, votesPath, options = {}) {
  const mapRaw = JSON.parse(fs.readFileSync(mappingPath, 'utf8'));
  const mapping = mapRaw && typeof mapRaw.mapping === 'object' && !Array.isArray(mapRaw.mapping)
    ? mapRaw.mapping
    : mapRaw;
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
    throw new Error('mapping.json must be an object (or contain a mapping object)');
  }

  const votesRaw = JSON.parse(fs.readFileSync(votesPath, 'utf8'));
  const votes = Array.isArray(votesRaw)
    ? votesRaw
    : (Array.isArray(votesRaw && votesRaw.votes) ? votesRaw.votes : null);
  if (!votes || votes.length === 0) {
    throw new Error('votes.json must be a non-empty array of judge votes');
  }

  const voteCounts = {};
  const bordaScores = {};
  const scoreSums = {};
  const scoreCounts = {};
  let decisiveVotes = 0;
  let marginalVotes = 0;
  let incumbentDecisiveVotes = 0;
  let incumbentMarginalVotes = 0;
  let hasAnyScores = false;
  const incumbentOpt = (options.incumbent !== undefined && options.incumbent !== null && String(options.incumbent).trim() !== '')
    ? String(options.incumbent).trim()
    : null;

  for (const name of Object.values(mapping)) {
    voteCounts[name] = 0;
    bordaScores[name] = 0;
    scoreSums[name] = 0;
    scoreCounts[name] = 0;
  }

  const resolvedVotes = votes.map((v, idx) => {
    const label = v && v.winner;
    if (!label || !Object.prototype.hasOwnProperty.call(mapping, label)) {
      throw new Error(`Vote #${idx + 1} has unknown winner label: ${label}`);
    }
    const realWinner = mapping[label];
    voteCounts[realWinner] += 1;

    let realRanking = [];
    if (Array.isArray(v.ranking)) {
      realRanking = v.ranking.map((rLabel) => {
        if (!Object.prototype.hasOwnProperty.call(mapping, rLabel)) {
          throw new Error(`Vote #${idx + 1} has unknown ranking label: ${rLabel}`);
        }
        return mapping[rLabel];
      });
      const n = realRanking.length;
      realRanking.forEach((cand, pos) => {
        bordaScores[cand] = (bordaScores[cand] || 0) + (n - pos);
      });
    }

    let realScores;
    if (v && v.scores && typeof v.scores === 'object' && !Array.isArray(v.scores)) {
      realScores = {};
      for (const [sLabel, rawScore] of Object.entries(v.scores)) {
        if (!Object.prototype.hasOwnProperty.call(mapping, sLabel)) {
          throw new Error(`Vote #${idx + 1} has unknown scores label: ${sLabel}`);
        }
        const num = Number(rawScore);
        if (!Number.isFinite(num)) {
          throw new Error(`Vote #${idx + 1} has invalid score for ${sLabel}: ${rawScore}`);
        }
        const candName = mapping[sLabel];
        realScores[candName] = num;
        scoreSums[candName] = (scoreSums[candName] || 0) + num;
        scoreCounts[candName] = (scoreCounts[candName] || 0) + 1;
        hasAnyScores = true;
      }
    }

    let marginClass;
    if (v && v.margin_class !== undefined && v.margin_class !== null) {
      const normalizedMargin = String(v.margin_class).trim().toLowerCase();
      if (normalizedMargin !== 'decisive' && normalizedMargin !== 'marginal') {
        throw new Error(`Vote #${idx + 1} has invalid margin_class: ${v.margin_class}`);
      }
      marginClass = normalizedMargin;
      if (marginClass === 'decisive') decisiveVotes += 1;
      else marginalVotes += 1;
      if (incumbentOpt && (!realRanking || realRanking.length < 2 || realRanking[1] === incumbentOpt)) {
        if (marginClass === 'decisive') incumbentDecisiveVotes += 1;
        else incumbentMarginalVotes += 1;
      }
    }

    return {
      judge: v.judge !== undefined ? v.judge : idx + 1,
      winner_label: label,
      winner: realWinner,
      ranking: realRanking,
      ...(realScores ? { scores: realScores } : {}),
      ...(marginClass ? { margin_class: marginClass } : {}),
    };
  });

  const maxVotes = Math.max(...Object.values(voteCounts));
  const leaders = Object.keys(voteCounts).filter((k) => voteCounts[k] === maxVotes);

  let winner = leaders[0];
  let tieBroken = null;
  if (leaders.length > 1) {
    if (leaders.includes('Candidate-AB')) {
      winner = 'Candidate-AB';
      tieBroken = 'synthesized';
    } else {
      leaders.sort((a, b) => (bordaScores[b] || 0) - (bordaScores[a] || 0));
      winner = leaders[0];
      tieBroken = 'borda';
    }
  }

  let candidateScores = null;
  if (hasAnyScores) {
    candidateScores = {};
    for (const cand of Object.keys(scoreCounts)) {
      if (scoreCounts[cand] > 0) {
        candidateScores[cand] = Number((scoreSums[cand] / scoreCounts[cand]).toFixed(3));
      }
    }
  }

  const agreementRate = Number((maxVotes / votes.length).toFixed(3));
  const tie = leaders.length > 1;
  const result = {
    winner,
    tie,
    tie_broken: tieBroken,
    tied_candidates: tie ? leaders : [],
    agreement_rate: agreementRate,
    vote_counts: voteCounts,
    borda_scores: bordaScores,
    ...(candidateScores ? { candidate_scores: candidateScores } : {}),
    resolved_votes: resolvedVotes
  };

  if (options.incumbent !== undefined && options.incumbent !== null && String(options.incumbent).trim() !== '') {
    const incumbent = String(options.incumbent).trim();
    const minScoreDelta = options.minScoreDelta !== undefined ? options.minScoreDelta : 3;
    const scoreDeltaVsIncumbent = (
      candidateScores &&
      Object.prototype.hasOwnProperty.call(candidateScores, winner) &&
      Object.prototype.hasOwnProperty.call(candidateScores, incumbent)
    )
      ? Number((candidateScores[winner] - candidateScores[incumbent]).toFixed(3))
      : null;

    let materialUpgrade = true;
    if (winner === incumbent) {
      materialUpgrade = false;
    } else if (tie && leaders.includes(incumbent)) {
      materialUpgrade = false;
    } else if (scoreDeltaVsIncumbent !== null && scoreDeltaVsIncumbent < minScoreDelta) {
      materialUpgrade = false;
    } else if (incumbentMarginalVotes > 0 && incumbentMarginalVotes > incumbentDecisiveVotes) {
      materialUpgrade = false;
    }

    result.incumbent = incumbent;
    result.material_upgrade = materialUpgrade;
    result.effective_incumbent = materialUpgrade ? winner : incumbent;
    result.score_delta_vs_incumbent = scoreDeltaVsIncumbent;
    result.min_score_delta = minScoreDelta;
    result.margin_votes = { decisive: decisiveVotes, marginal: marginalVotes };
  }

  return result;
}

function sanitizeTsvField(val) {
  return String(val === undefined || val === null ? '' : val).replace(/[\t\r\n]+/g, ' ').trim();
}

function appendReasonTsvRow(tsvPath, result, opts) {
  const roundNum = Number(opts.round);
  if (!Number.isInteger(roundNum) || roundNum < 0) {
    throw new Error(`--round must be a non-negative integer when --append-tsv is used (got '${opts.round}')`);
  }
  const convNum = Number(opts.convergenceCount);
  if (!Number.isInteger(convNum) || convNum < 0) {
    throw new Error(`--convergence-count must be a non-negative integer when --append-tsv is used (got '${opts.convergenceCount}')`);
  }
  const resolvedPath = path.resolve(tsvPath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  const header = 'round\ttimestamp\tcandidate_label\tjudge_verdict\tconvergence_count\tdescription\n';
  if (!fs.existsSync(resolvedPath) || fs.statSync(resolvedPath).size === 0) {
    fs.writeFileSync(resolvedPath, header, 'utf8');
  }
  const ts = opts.timestamp ? sanitizeTsvField(opts.timestamp) : new Date().toISOString();
  const candidateLabel = sanitizeTsvField(result.effective_incumbent || result.winner);
  let verdictText;
  if (opts.verdict !== undefined && String(opts.verdict).trim() !== '') {
    verdictText = sanitizeTsvField(opts.verdict);
  } else if (result.material_upgrade === false && result.winner !== result.incumbent) {
    verdictText = 'winner (marginal)';
  } else {
    verdictText = `winner (${Number(result.agreement_rate || 0).toFixed(3)})`;
  }
  const desc = sanitizeTsvField(opts.description || `${candidateLabel} selected (${verdictText})`);
  const row = [roundNum, ts, candidateLabel, verdictText, convNum, desc].join('\t') + '\n';
  fs.appendFileSync(resolvedPath, row, 'utf8');
  return {
    path: resolvedPath,
    round: roundNum,
    candidate_label: candidateLabel,
    judge_verdict: verdictText,
    convergence_count: convNum,
  };
}

try {
  const args = process.argv.slice(2);
  const cmd = args[0];
  let prettyFlag;
  if (cmd === '--help' || cmd === '-h' || cmd === 'help') {
    printHelp(args[1]);
    process.exit(0);
  }
  if (cmd === 'prepare') {
    if (args.length < 2) usage();
    let seed;
    let outMapping;
    let outPacket;
    const candSpecs = [];
    const positional = [];
    for (let i = 1; i < args.length; i++) {
      const tok = args[i];
      if (tok === '--help' || tok === '-h') {
        printHelp('prepare');
        process.exit(0);
      } else if (tok === '--seed' && args[i + 1] !== undefined) seed = args[++i];
      else if (tok.startsWith('--seed=')) seed = tok.slice('--seed='.length);
      else if (tok === '--cand' && args[i + 1] !== undefined) candSpecs.push(args[++i]);
      else if (tok.startsWith('--cand=')) candSpecs.push(tok.slice('--cand='.length));
      else if (tok === '--out-mapping' && args[i + 1] !== undefined) outMapping = args[++i];
      else if (tok.startsWith('--out-mapping=')) outMapping = tok.slice('--out-mapping='.length);
      else if (tok === '--out-packet' && args[i + 1] !== undefined) outPacket = args[++i];
      else if (tok.startsWith('--out-packet=')) outPacket = tok.slice('--out-packet='.length);
      else if (tok === '--pretty') prettyFlag = true;
      else if (tok.startsWith('--pretty=')) {
        const v = tok.slice('--pretty='.length);
        prettyFlag = v === 'true' || v === '1';
      } else if (tok.startsWith('-')) usage();
      else positional.push(tok);
    }
    if (candSpecs.length > 0 && positional.length > 0) {
      throw new Error('Cannot pass both positional <candidates.json> and --cand flags');
    }
    if (candSpecs.length === 0 && positional.length !== 1) usage();
    const candidatesInput = candSpecs.length > 0 ? loadCandidatesFromSpecs(candSpecs) : positional[0];
    const pretty = isPrettyEnabled(prettyFlag);
    process.stdout.write(stringifyJson(prepare(candidatesInput, seed, { outMapping, outPacket }), pretty) + '\n');
  } else if (cmd === 'tally') {
    if (args.length < 3) {
      if (args.includes('--help') || args.includes('-h')) {
        printHelp('tally');
        process.exit(0);
      }
      usage();
    }
    let incumbent;
    let minScoreDelta;
    let appendTsv;
    let roundOpt;
    let convergenceCountOpt;
    let verdictOpt;
    let descriptionOpt;
    let timestampOpt;
    const positional = [];
    for (let i = 1; i < args.length; i++) {
      const tok = args[i];
      if (tok === '--help' || tok === '-h') {
        printHelp('tally');
        process.exit(0);
      } else if (tok === '--incumbent' && args[i + 1] !== undefined) incumbent = args[++i];
      else if (tok.startsWith('--incumbent=')) incumbent = tok.slice('--incumbent='.length);
      else if (tok === '--min-score-delta' && args[i + 1] !== undefined) minScoreDelta = args[++i];
      else if (tok.startsWith('--min-score-delta=')) minScoreDelta = tok.slice('--min-score-delta='.length);
      else if (tok === '--append-tsv' && args[i + 1] !== undefined) appendTsv = args[++i];
      else if (tok.startsWith('--append-tsv=')) appendTsv = tok.slice('--append-tsv='.length);
      else if (tok === '--round' && args[i + 1] !== undefined) roundOpt = args[++i];
      else if (tok.startsWith('--round=')) roundOpt = tok.slice('--round='.length);
      else if (tok === '--convergence-count' && args[i + 1] !== undefined) convergenceCountOpt = args[++i];
      else if (tok.startsWith('--convergence-count=')) convergenceCountOpt = tok.slice('--convergence-count='.length);
      else if (tok === '--verdict' && args[i + 1] !== undefined) verdictOpt = args[++i];
      else if (tok.startsWith('--verdict=')) verdictOpt = tok.slice('--verdict='.length);
      else if (tok === '--description' && args[i + 1] !== undefined) descriptionOpt = args[++i];
      else if (tok.startsWith('--description=')) descriptionOpt = tok.slice('--description='.length);
      else if (tok === '--timestamp' && args[i + 1] !== undefined) timestampOpt = args[++i];
      else if (tok.startsWith('--timestamp=')) timestampOpt = tok.slice('--timestamp='.length);
      else if (tok === '--pretty') prettyFlag = true;
      else if (tok.startsWith('--pretty=')) {
        const v = tok.slice('--pretty='.length);
        prettyFlag = v === 'true' || v === '1';
      } else if (tok.startsWith('-')) usage();
      else positional.push(tok);
    }
    if (positional.length !== 2) usage();
    let parsedMinDelta;
    if (minScoreDelta !== undefined) {
      parsedMinDelta = Number(minScoreDelta);
      if (!Number.isFinite(parsedMinDelta) || parsedMinDelta < 0) {
        throw new Error(`Invalid --min-score-delta: ${minScoreDelta}`);
      }
    }
    const pretty = isPrettyEnabled(prettyFlag);
    const result = tally(positional[0], positional[1], { incumbent, minScoreDelta: parsedMinDelta });
    if (appendTsv) {
      result.tsv_appended = appendReasonTsvRow(appendTsv, result, {
        round: roundOpt,
        convergenceCount: convergenceCountOpt,
        verdict: verdictOpt,
        description: descriptionOpt,
        timestamp: timestampOpt,
      });
    }
    process.stdout.write(stringifyJson(result, pretty) + '\n');
  } else {
    usage();
  }
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(2);
}
