#!/usr/bin/env node

// Cross-session knowledge compounding helper for autoresearch/LEARNINGS.md.
//
// Usage:
//   node scripts/learnings.mjs query <learnings.md> [--query <text>] [--limit 5]
//   node scripts/learnings.mjs append <learnings.md> --type <VALIDATED|DEAD_END|DECISION> --source <run-dir> --summary <text>

import fs from 'node:fs';
import path from 'node:path';

const VALID_TYPES = new Set(['VALIDATED', 'DEAD_END', 'DECISION']);

function usage() {
  console.error(
    'Usage:\n' +
    '  learnings.mjs query <learnings.md> [--query <text>] [--limit 5]\n' +
    '  learnings.mjs append <learnings.md> --type <VALIDATED|DEAD_END|DECISION> --source <run-dir> --summary <text>'
  );
  process.exit(2);
}

function parseFlags(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const tok = args[i];
    if (tok.startsWith('--')) {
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

function parseEntries(content) {
  const lines = content.split(/\r?\n/);
  const entries = [];
  const lineRe = /^-\s+\[(\d{4}-\d{2}-\d{2})\]\s+\[(VALIDATED|DEAD_END|DECISION)\]\s+\(([^)]+)\)\s+(.+)$/;
  lines.forEach((line, idx) => {
    const m = line.trim().match(lineRe);
    if (m) {
      entries.push({
        line: line.trim(),
        date: m[1],
        type: m[2],
        source: m[3],
        summary: m[4].trim(),
        order: idx
      });
    }
  });
  return entries;
}

function tokenize(text) {
  const normalized = String(text || '').toLowerCase();
  const latin = normalized.match(/[a-z0-9_.-]{2,}/g) || [];
  const cjkChars = normalized.match(/[\u4e00-\u9fff]/g) || [];
  const cjkBigrams = [];
  for (let i = 0; i < cjkChars.length - 1; i++) {
    cjkBigrams.push(cjkChars[i] + cjkChars[i + 1]);
  }
  return new Set([...latin, ...cjkChars, ...cjkBigrams]);
}

function queryLearnings(filePath, flags) {
  const limit = flags.limit !== undefined ? Number(flags.limit) : 5;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(`Invalid --limit: ${flags.limit}`);
  }
  if (!fs.existsSync(filePath)) {
    process.stdout.write(JSON.stringify({ total: 0, matched: 0, entries: [], message: 'No learnings recorded yet.' }, null, 2) + '\n');
    return;
  }
  const entries = parseEntries(fs.readFileSync(filePath, 'utf8'));
  const q = typeof flags.query === 'string' ? flags.query.trim() : '';

  let selected;
  if (!q) {
    selected = [...entries].reverse().slice(0, limit);
  } else {
    const qTokens = tokenize(q);
    selected = entries
      .map((entry) => {
        const textTokens = tokenize(`${entry.type} ${entry.source} ${entry.summary}`);
        let overlap = 0;
        for (const t of qTokens) {
          if (textTokens.has(t)) overlap += 1;
        }
        return { ...entry, score: overlap };
      })
      .sort((a, b) => (b.score - a.score) || (b.order - a.order))
      .slice(0, limit)
      .map(({ score, order, ...rest }) => ({ ...rest, score }));
  }

  process.stdout.write(JSON.stringify({
    total: entries.length,
    matched: selected.length,
    entries: selected
  }, null, 2) + '\n');
}

function normalizeSummary(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function appendLearning(filePath, flags) {
  const type = String(flags.type || '').toUpperCase();
  const source = String(flags.source || '').trim();
  const summary = String(flags.summary || '').replace(/\r?\n/g, ' ').trim();

  if (!VALID_TYPES.has(type)) {
    throw new Error(`Invalid --type "${flags.type}"; expected VALIDATED | DEAD_END | DECISION`);
  }
  if (!source) {
    throw new Error('Missing required --source');
  }
  if (!summary) {
    throw new Error('Missing required --summary');
  }

  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  let existingContent = '';
  if (fs.existsSync(filePath)) {
    existingContent = fs.readFileSync(filePath, 'utf8');
  } else {
    existingContent = '# Autoresearch Learnings\n\nCurated cross-session validated insights, dead-ends, and decisions.\n\n';
  }

  const entries = parseEntries(existingContent);
  const norm = normalizeSummary(summary);
  const dup = entries.find((e) => e.type === type && normalizeSummary(e.summary) === norm);
  if (dup) {
    process.stdout.write(JSON.stringify({
      status: 'duplicate',
      total: entries.length,
      consolidation_recommended: entries.length > 100,
      entry: dup.line
    }, null, 2) + '\n');
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const newLine = `- [${today}] [${type}] (${source}) ${summary}`;
  const separator = existingContent.endsWith('\n') ? '' : '\n';
  fs.writeFileSync(filePath, existingContent + separator + newLine + '\n', 'utf8');

  const newTotal = entries.length + 1;
  process.stdout.write(JSON.stringify({
    status: 'appended',
    total: newTotal,
    consolidation_recommended: newTotal > 100,
    entry: newLine
  }, null, 2) + '\n');
}

try {
  const args = process.argv.slice(2);
  if (args.length < 2) usage();
  const cmd = args[0];
  const { flags, positional } = parseFlags(args.slice(1));
  if (positional.length !== 1) usage();
  const filePath = positional[0];

  if (cmd === 'query') {
    queryLearnings(filePath, flags);
  } else if (cmd === 'append') {
    appendLearning(filePath, flags);
  } else {
    usage();
  }
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(2);
}
