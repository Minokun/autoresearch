#!/usr/bin/env node

import fs from 'node:fs';

const VALID_TYPES = new Set(['numeric_regex', 'json_path', 'regex_match', 'regex_absent']);
const VALID_DIRECTIONS = new Set(['higher_is_better', 'lower_is_better']);

function fail(reason, error, code = 2) {
  process.stderr.write(JSON.stringify({ ok: false, reason, error }) + '\n');
  process.exit(code);
}

function parseCli(argv) {
  let configPath = null;
  let strictExit = false;
  let expectFail = false;
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok === '--help' || tok === '-h') {
      process.stdout.write('Usage: assert-eval.mjs --config <path.json> [--strict-exit | --expect-fail] < input.txt\n');
      process.exit(0);
    }
    if (tok === '--cmd' || tok.startsWith('--cmd=')) {
      fail('forbidden_flag', '--cmd is forbidden; pipe command output to stdin');
    }
    if (tok === '--strict-exit') strictExit = true;
    else if (tok === '--expect-fail') expectFail = true;
    else if (tok === '--config') configPath = argv[++i] ?? fail('invalid_args', 'Missing --config value');
    else if (tok.startsWith('--config=')) configPath = tok.slice('--config='.length);
    else fail('invalid_args', `Unknown argument: ${tok}`);
  }
  if (strictExit && expectFail) fail('invalid_args', '--strict-exit and --expect-fail are mutually exclusive');
  if (!configPath?.trim()) fail('invalid_args', 'Missing required --config <path.json>');
  return { configPath: configPath.trim(), strictExit, expectFail };
}

function isUnsafeRegex(pattern) {
  if (/\\[1-9]\d*(?:[+*?]|\{\d+,?\d*\})/.test(pattern)) return true;
  const stack = [];
  let inClass = false;
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === '\\') {
      if (i + 1 < pattern.length && /[1-9]/.test(pattern[i + 1]) && stack.length > 0) {
        stack[stack.length - 1].hasBackref = true;
      }
      i += 1;
      continue;
    }
    if (inClass) { if (ch === ']') inClass = false; continue; }
    if (ch === '[') { inClass = true; continue; }
    if (ch === '(') {
      stack.push({ hasQ: false, hasBackref: false });
      const look = pattern.slice(i, i + 4);
      if (look.startsWith('(?:') || look.startsWith('(?=') || look.startsWith('(?!')) i += 2;
      else if (look === '(?<=' || look === '(?<!') i += 3;
    } else if (ch === ')') {
      const grp = stack.pop();
      const outer = pattern.slice(i + 1).match(/^(?:([+*])|\{(\d+)(?:,(\d*))?\})/);
      const repeats = outer && (outer[1] || (outer[3] !== undefined ? outer[3] === '' || Number(outer[3]) > 1 : Number(outer[2]) > 1));
      if (grp && repeats && (grp.hasQ || grp.hasBackref)) return true;
      if (grp && stack.length > 0 && (grp.hasQ || outer)) stack[stack.length - 1].hasQ = true;
    } else if (stack.length > 0 && (ch === '+' || ch === '*' || ch === '?' || ch === '{')) {
      const m = ch === '{' ? pattern.slice(i).match(/^\{\d+,?\d*\}/) : null;
      if (ch !== '{' || m) {
        stack[stack.length - 1].hasQ = true;
        if (m) i += m[0].length - 1;
      }
    }
  }
  return false;
}

function compileRegex(pattern, flags = '', ruleId = '') {
  if (typeof pattern !== 'string' || !pattern.length) fail('invalid_config', `Rule "${ruleId}" requires non-empty pattern`);
  if (pattern.length > 256 || isUnsafeRegex(pattern)) fail('unsafe_regex', `Rule "${ruleId}" rejected by ReDoS guard`);
  try { return new RegExp(pattern, flags); } catch (err) { fail('invalid_regex', `Rule "${ruleId}" invalid regex: ${err.message}`); }
}

function isUnescapedQuote(str, idx) {
  let bs = 0;
  for (let j = idx - 1; j >= 0 && str[j] === '\\'; j -= 1) bs += 1;
  return bs % 2 === 0;
}

function extractLastJson(text) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try { return JSON.parse(trimmed); } catch { /* scan below */ }
  const lines = trimmed.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const l = lines[i].trim();
    if ((l.startsWith('{') && l.endsWith('}')) || (l.startsWith('[') && l.endsWith(']'))) {
      try { return JSON.parse(l); } catch { /* continue */ }
    }
  }
  for (let end = trimmed.length - 1; end >= 0; end -= 1) {
    const closeCh = trimmed[end];
    if (closeCh !== '}' && closeCh !== ']') continue;
    const openCh = closeCh === '}' ? '{' : '[';
    let depth = 0, inStr = false;
    for (let i = end; i >= 0; i -= 1) {
      if (trimmed[i] === '"' && isUnescapedQuote(trimmed, i)) inStr = !inStr;
      if (inStr) continue;
      if (trimmed[i] === closeCh) depth += 1;
      else if (trimmed[i] === openCh) depth -= 1;
      if (depth === 0) {
        try { return JSON.parse(trimmed.slice(i, end + 1)); } catch { break; }
      }
    }
  }
  return null;
}

function resolveJsonPath(root, pathStr) {
  if (root == null) return { found: false, value: null };
  const cleaned = pathStr.trim().replace(/^\$\.?/, '');
  const segs = [];
  const tokenRe = /([^.[\]]+)|\[(?:'([^']*)'|"([^"]*)"|(\d+))\]/g;
  for (let m; (m = tokenRe.exec(cleaned)) !== null;) segs.push(m[1] ?? m[2] ?? m[3] ?? m[4]);
  let cur = root;
  for (const seg of segs) {
    if (cur == null || typeof cur !== 'object') return { found: false, value: null };
    if (Array.isArray(cur)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return { found: false, value: null };
      cur = cur[idx];
    } else if (Object.prototype.hasOwnProperty.call(cur, seg)) {
      cur = cur[seg];
    } else return { found: false, value: null };
  }
  return { found: true, value: cur };
}

function loadConfig(configPath) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(configPath, 'utf8')); }
  catch (err) { fail('invalid_config', `Failed to read/parse config ${configPath}: ${err.message}`); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('invalid_config', 'Config JSON must be an object');
  if (raw.direction !== undefined && !VALID_DIRECTIONS.has(raw.direction)) fail('invalid_config', `Invalid direction: ${raw.direction}`);
  if (raw.pass_threshold !== undefined && !Number.isFinite(raw.pass_threshold)) fail('invalid_config', 'pass_threshold must be a finite number');
  if (!Array.isArray(raw.rules) || !raw.rules.length) fail('invalid_config', 'Config must contain a non-empty rules array');

  return {
    ...raw,
    rules: raw.rules.map((r, i) => {
      if (!r || typeof r !== 'object' || Array.isArray(r) || typeof r.id !== 'string' || !r.id.trim()) {
        fail('invalid_config', `Rule ${i} requires a non-empty string id`);
      }
      if (!VALID_TYPES.has(r.type)) fail('invalid_config', `Rule "${r.id}" invalid type: ${r.type}`);
      const weight = r.weight === undefined ? 1 : r.weight;
      if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0) fail('invalid_config', `Rule "${r.id}" invalid weight`);
      if (r.min !== undefined && !Number.isFinite(r.min)) fail('invalid_config', `Rule "${r.id}" invalid min`);
      if (r.max !== undefined && !Number.isFinite(r.max)) fail('invalid_config', `Rule "${r.id}" invalid max`);
      if (r.type === 'json_path') {
        if (typeof r.path !== 'string' || !r.path.trim()) fail('invalid_config', `Rule "${r.id}" requires non-empty path`);
        return { ...r, weight, regex: null };
      }
      return { ...r, weight, regex: compileRegex(r.pattern, r.flags || '', r.id) };
    }),
  };
}

function checkBounds(rule, num) {
  if (rule.min !== undefined && num < rule.min) return `below_min(${num}<${rule.min})`;
  if (rule.max !== undefined && num > rule.max) return `above_max(${num}>${rule.max})`;
  if (rule.equals !== undefined && num !== rule.equals) return `not_equal(${num}!=${rule.equals})`;
  return null;
}

function main() {
  const { configPath, strictExit, expectFail } = parseCli(process.argv.slice(2));
  const config = loadConfig(configPath);
  const stdinText = fs.readFileSync(0, 'utf8');
  const parsedJson = config.rules.some((r) => r.type === 'json_path') ? extractLastJson(stdinText) : null;

  const guardMetrics = {};
  const failedRules = [];
  let guardPassed = true, totalWeight = 0, passedWeight = 0, singleNumeric = null;

  for (const rule of config.rules) {
    const hasConstraint = rule.type === 'regex_match' || rule.type === 'regex_absent' ||
      rule.min !== undefined || rule.max !== undefined || rule.equals !== undefined;
    const isGuard = rule.guard !== undefined ? Boolean(rule.guard) : hasConstraint;
    let passed = false, value = null, reason = null;

    if (rule.type === 'numeric_regex') {
      rule.regex.lastIndex = 0;
      const m = rule.regex.exec(stdinText);
      const rawCap = m ? (m[rule.group ?? 1] ?? m[0]) : null;
      const num = rawCap !== null && String(rawCap).trim() !== '' ? Number(rawCap) : NaN;
      if (Number.isFinite(num)) {
        value = num;
        reason = checkBounds(rule, num);
        passed = reason === null;
        if (config.rules.length === 1) singleNumeric = num;
      } else reason = m ? 'non_numeric_capture' : 'no_match';
    } else if (rule.type === 'json_path') {
      const res = resolveJsonPath(parsedJson, rule.path);
      if (!res.found) reason = parsedJson === null ? 'invalid_json_stdin' : 'path_not_found';
      else {
        value = res.value;
        if (rule.min !== undefined || rule.max !== undefined) {
          const num = typeof value === 'number' ? value : Number(value);
          if (value === null || value === '' || typeof value === 'boolean' || !Number.isFinite(num)) reason = 'non_numeric_value';
          else { value = num; reason = checkBounds(rule, num); }
        } else if (rule.equals !== undefined && value !== rule.equals) reason = `not_equal(${value}!=${rule.equals})`;
        else if (value == null) reason = 'null_value';
        passed = reason === null;
        if (config.rules.length === 1 && typeof value === 'number' && Number.isFinite(value)) singleNumeric = value;
      }
    } else if (rule.type === 'regex_match') {
      rule.regex.lastIndex = 0;
      value = rule.regex.test(stdinText);
      passed = value;
      if (!passed) reason = 'pattern_not_matched';
    } else {
      rule.regex.lastIndex = 0;
      value = !rule.regex.test(stdinText);
      passed = value;
      if (!passed) reason = 'forbidden_pattern_found';
    }

    guardMetrics[rule.id] = value;
    totalWeight += rule.weight;
    if (passed) passedWeight += rule.weight;
    else {
      failedRules.push({ id: rule.id, type: rule.type, reason, value });
      if (isGuard) guardPassed = false;
    }
  }

  const metric = singleNumeric !== null ? singleNumeric : (totalWeight > 0 ? Math.round((passedWeight / totalWeight) * 1e6) / 1e6 : 0);
  if (config.pass_threshold !== undefined) {
    const ok = config.direction === 'lower_is_better' ? metric <= config.pass_threshold : metric >= config.pass_threshold;
    if (!ok) {
      guardPassed = false;
      failedRules.push({ id: 'pass_threshold', type: 'threshold', reason: `threshold_failed(${metric})`, value: metric });
    }
  }

  const topErrorBuckets = failedRules.slice(0, 5).map((r) => ({
    bucket: r.id, count: 1, share: Math.round((1 / failedRules.length) * 1000) / 1000,
  }));

  process.stdout.write(JSON.stringify({
    ok: true,
    metric,
    ...(config.metric_name ? { metric_name: config.metric_name } : {}),
    guard_passed: guardPassed,
    guard_metrics: guardMetrics,
    diagnostics: { top_error_buckets: topErrorBuckets, failed_rules: failedRules },
  }, null, 2) + '\n');

  if (expectFail) {
    process.exit(!guardPassed || failedRules.length > 0 ? 0 : 1);
  }
  process.exit(strictExit && !guardPassed ? 1 : 0);
}

main();
