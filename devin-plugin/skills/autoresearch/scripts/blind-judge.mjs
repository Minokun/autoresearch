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
    '  blind-judge.mjs tally <mapping.json> <votes.json> [--pretty]'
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

function tally(mappingPath, votesPath) {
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
  for (const name of Object.values(mapping)) {
    voteCounts[name] = 0;
    bordaScores[name] = 0;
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

    return {
      judge: v.judge !== undefined ? v.judge : idx + 1,
      winner_label: label,
      winner: realWinner,
      ranking: realRanking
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

  const agreementRate = Number((maxVotes / votes.length).toFixed(3));
  return {
    winner,
    tie: leaders.length > 1,
    tie_broken: tieBroken,
    tied_candidates: leaders.length > 1 ? leaders : [],
    agreement_rate: agreementRate,
    vote_counts: voteCounts,
    borda_scores: bordaScores,
    resolved_votes: resolvedVotes
  };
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
    const positional = [];
    for (let i = 1; i < args.length; i++) {
      const tok = args[i];
      if (tok === '--pretty') prettyFlag = true;
      else if (tok.startsWith('--pretty=')) {
        const v = tok.slice('--pretty='.length);
        prettyFlag = v === 'true' || v === '1';
      } else if (tok.startsWith('-')) usage();
      else positional.push(tok);
    }
    if (positional.length !== 2) usage();
    const pretty = isPrettyEnabled(prettyFlag);
    process.stdout.write(stringifyJson(tally(positional[0], positional[1]), pretty) + '\n');
  } else {
    usage();
  }
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(2);
}
