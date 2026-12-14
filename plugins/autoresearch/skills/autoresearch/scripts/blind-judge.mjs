#!/usr/bin/env node

// Deterministic label randomizer and blind-vote de-anonymizer for autoresearch:reason.
// Usage:
//   node scripts/blind-judge.mjs prepare <candidates.json> [--seed N]
//   node scripts/blind-judge.mjs tally <mapping.json> <votes.json>

import fs from 'node:fs';
import crypto from 'node:crypto';

function usage() {
  console.error(
    'Usage:\n' +
    '  blind-judge.mjs prepare <candidates.json> [--seed N] [--pretty]\n' +
    '  blind-judge.mjs tally <mapping.json> <votes.json> [--incumbent <name>] [--min-score-delta <num>] [--pretty]'
  );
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

function prepare(candidatesPath, seedArg) {
  const raw = JSON.parse(fs.readFileSync(candidatesPath, 'utf8'));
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

  return { mapping, anonymized };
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

try {
  const args = process.argv.slice(2);
  const cmd = args[0];
  let prettyFlag;
  if (cmd === 'prepare') {
    if (args.length < 2) usage();
    let seed;
    const positional = [];
    for (let i = 1; i < args.length; i++) {
      const tok = args[i];
      if (tok === '--seed' && args[i + 1] !== undefined) seed = args[++i];
      else if (tok.startsWith('--seed=')) seed = tok.slice('--seed='.length);
      else if (tok === '--pretty') prettyFlag = true;
      else if (tok.startsWith('--pretty=')) {
        const v = tok.slice('--pretty='.length);
        prettyFlag = v === 'true' || v === '1';
      } else if (tok.startsWith('-')) usage();
      else positional.push(tok);
    }
    if (positional.length !== 1) usage();
    const pretty = isPrettyEnabled(prettyFlag);
    process.stdout.write(stringifyJson(prepare(positional[0], seed), pretty) + '\n');
  } else if (cmd === 'tally') {
    if (args.length < 3) usage();
    let incumbent;
    let minScoreDelta;
    const positional = [];
    for (let i = 1; i < args.length; i++) {
      const tok = args[i];
      if (tok === '--incumbent' && args[i + 1] !== undefined) incumbent = args[++i];
      else if (tok.startsWith('--incumbent=')) incumbent = tok.slice('--incumbent='.length);
      else if (tok === '--min-score-delta' && args[i + 1] !== undefined) minScoreDelta = args[++i];
      else if (tok.startsWith('--min-score-delta=')) minScoreDelta = tok.slice('--min-score-delta='.length);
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
    process.stdout.write(stringifyJson(tally(positional[0], positional[1], { incumbent, minScoreDelta: parsedMinDelta }), pretty) + '\n');
  } else {
    usage();
  }
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(2);
}
