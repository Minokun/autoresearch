'use strict';

const fs = require('fs');
const path = require('path');

function isEnabled(hookName) {
  if (process.env.AR_DISABLE_HOOKS === '1') return false;
  const envKey = 'AR_DISABLE_' + hookName.replace(/-/g, '_').toUpperCase();
  return process.env[envKey] !== '1';
}

function readStdinJson() {
  try {
    const raw = fs.readFileSync(0, 'utf8');
    if (!raw || !raw.trim()) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function getAgentCwd(stdin) {
  if (stdin && typeof stdin.cwd === 'string' && stdin.cwd.trim()) {
    return stdin.cwd;
  }
  if (stdin && Array.isArray(stdin.workspacePaths) && typeof stdin.workspacePaths[0] === 'string') {
    return stdin.workspacePaths[0];
  }
  return process.cwd();
}

function findActiveRun(cwd, ttlMs) {
  if (process.env.AR_ACTIVE === '1') {
    return { dir: path.join(cwd, 'autoresearch'), stateFile: null, tsvFile: null };
  }
  const maxAge = typeof ttlMs === 'number'
    ? ttlMs
    : Number(process.env.AR_ACTIVE_TTL_MS || 2 * 60 * 60 * 1000);
  const now = Date.now();
  const arDir = path.join(cwd, 'autoresearch');
  let entries;
  try {
    entries = fs.readdirSync(arDir);
  } catch {
    return null;
  }

  let best = null;
  let bestMtime = 0;

  for (const name of entries) {
    const subdir = path.join(arDir, name);
    let stat;
    try {
      stat = fs.statSync(subdir);
    } catch {
      continue;
    }
    if (!stat.isDirectory()) continue;

    let files;
    try {
      files = fs.readdirSync(subdir);
    } catch {
      continue;
    }

    let stateFile = null;
    let tsvFile = null;
    let dirLatest = 0;

    for (const f of files) {
      if (f !== '.ar-active' && f !== 'orchestrator-state.json' && !f.endsWith('-results.tsv') && !f.endsWith('.tsv')) {
        continue;
      }
      const fp = path.join(subdir, f);
      let fstat;
      try {
        fstat = fs.statSync(fp);
      } catch {
        continue;
      }
      if (now - fstat.mtimeMs > maxAge) continue;
      if (fstat.mtimeMs > dirLatest) dirLatest = fstat.mtimeMs;
      if (f === 'orchestrator-state.json') stateFile = fp;
      if (f.endsWith('.tsv')) tsvFile = fp;
    }

    if (dirLatest > 0 && dirLatest > bestMtime) {
      bestMtime = dirLatest;
      best = { dir: subdir, stateFile, tsvFile };
    }
  }

  return best;
}

function readTsvTail(filePath, n) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/).filter((l) => l.trim());
    const headerLines = lines.filter((l) => l.startsWith('#') || l.startsWith('iteration\t') || l.startsWith('round\t'));
    const dataLines = lines.filter((l) => !l.startsWith('#') && !l.startsWith('iteration\t') && !l.startsWith('round\t'));
    const header = headerLines.length > 0 ? headerLines[headerLines.length - 1] : '';
    return { header, rows: dataLines.slice(-n), total: dataLines.length };
  } catch {
    return null;
  }
}

function tokenizeShell(command) {
  const segments = [];
  const substitutions = [];
  let tokens = [];
  let token = '';
  let quote = '';
  let lineStart = true;
  const heredocs = [];
  let heredocBody = '';
  const forks = [];
  let ampRedirect = false;
  const shellFed = /(?:^|[\s|;&(/])(?:ba|z|da|k|fi)?sh(?=[\s;|&)<]|$)/.test(command);

  const pushToken = () => {
    if (token) tokens.push(token);
    token = '';
  };
  const pushSegment = () => {
    pushToken();
    if (tokens.length) segments.push(tokens);
    for (const at of forks) if (tokens.length > at) segments.push(tokens.slice(at));
    forks.length = 0;
    tokens = [];
  };

  for (let i = 0; i < command.length; i++) {
    const char = command[i];
    if (heredocs.length && lineStart) {
      const lineEnd = command.indexOf('\n', i);
      const end = lineEnd === -1 ? command.length : lineEnd;
      const line = command.slice(i, end);
      if ((heredocs[0].strip ? line.replace(/^\t+/, '') : line) === heredocs[0].word) {
        if (shellFed && heredocBody) substitutions.push(heredocBody);
        heredocs.shift();
        heredocBody = '';
      } else {
        heredocBody += line + '\n';
      }
      i = lineEnd === -1 ? command.length : lineEnd;
      lineStart = true;
      continue;
    }
    if (char === '\\' && quote !== "'") {
      if (i + 1 < command.length) token += command[++i];
      continue;
    }
    if (char === "'" || char === '"') {
      if (!quote) quote = char;
      else if (quote === char) quote = '';
      else token += char;
      continue;
    }
    if (char === '$' && command[i + 1] === '(' && quote !== "'") {
      let depth = 1;
      let inner = '';
      let innerQuote = '';
      i += 2;
      for (; i < command.length && depth > 0; i++) {
        const current = command[i];
        if (current === '\\' && innerQuote !== "'" && i + 1 < command.length) {
          inner += current + command[++i];
        } else if (current === "'" || current === '"') {
          if (!innerQuote) innerQuote = current;
          else if (innerQuote === current) innerQuote = '';
          inner += current;
        } else if (!innerQuote && current === '(') {
          depth += 1;
          inner += current;
        } else if (!innerQuote && current === ')' && --depth === 0) {
          break;
        } else {
          inner += current;
        }
      }
      i -= 1;
      substitutions.push(inner);
      token += '$()';
      continue;
    }
    if (char === '`' && quote !== "'") {
      let inner = '';
      for (i += 1; i < command.length && command[i] !== '`'; i++) {
        if (command[i] === '\\' && i + 1 < command.length) inner += command[i++] + command[i];
        else inner += command[i];
      }
      substitutions.push(inner);
      token += '``';
      continue;
    }
    if (!quote && /[\t ]/.test(char)) {
      pushToken();
      continue;
    }
    if (!quote && char === '#' && !token) {
      pushSegment();
      const lineEnd = command.indexOf('\n', i);
      if (lineEnd === -1) break;
      i = lineEnd - 1;
      lineStart = true;
      continue;
    }
    if (!quote && char === '&' && command[i + 1] === '>') {
      pushToken();
      if (tokens.length) segments.push([...tokens]);
      ampRedirect = true;
      continue;
    }
    if (!quote && (char === '\n' || char === ';' || char === '|' || char === '&' || char === '(' || char === ')')) {
      pushSegment();
      if (char === '|' && command[i + 1] === '|') i += 1;
      if (char === '&' && command[i + 1] === '&') i += 1;
      lineStart = char === '\n';
      continue;
    }
    if (!quote && (char === '<' || char === '>')) {
      pushToken();
      let redirect = (ampRedirect ? '&' : '') + char;
      if (ampRedirect) forks.push(tokens.length);
      ampRedirect = false;
      while (command[i + 1] === redirect.slice(-1)) redirect += command[++i];
      if (/^[<>]$/.test(redirect) && /[&|>]/.test(command[i + 1] || '')) redirect += command[++i];
      tokens.push(redirect);
      lineStart = false;
      if (redirect === '<<') {
        let next = i + 1;
        const strip = command[next] === '-';
        if (strip) next += 1;
        while (/[\t ]/.test(command[next] || '')) next += 1;
        const match = command.slice(next).match(/^(?:'[^']*'|"(?:[^"\\]|\\.)*"|\\.|[^ \t\n;|&<>()'"\\])+/);
        const end = next + (match ? match[0].length : 0);
        if (
          (command[end] !== undefined && !/[ \t\n;|&<>)]/.test(command[end])) ||
          /[$`]/.test(match ? match[0] : '')
        ) {
          heredocs.push({ word: '\n', strip });
        } else if (match) {
          const word = match[0].replace(
            /'([^']*)'|"((?:[^"\\]|\\.)*)"|\\(.)/g,
            (_m, sq, dq, esc) =>
              sq ?? (dq !== undefined ? dq.replace(/\\([$`"\\])/g, '$1') : (esc ?? ''))
          );
          heredocs.push({ word, strip });
        }
      }
      continue;
    }
    token += char;
    lineStart = false;
  }
  pushSegment();
  if (heredocBody && (shellFed || heredocs.length)) substitutions.push(heredocBody);
  return { segments, substitutions };
}

const REDIRECT = /^&?[<>]+[&|]?$/;

function unwrapCommand(tokens) {
  let index = 0;
  const moved = [];
  while (index < tokens.length) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index])) {
      index += 1;
      continue;
    }
    const fd = /^\d+$/.test(tokens[index]) && REDIRECT.test(tokens[index + 1] || '') ? 1 : 0;
    if (REDIRECT.test(tokens[index + fd] || '')) {
      moved.push(...tokens.slice(index, index + fd + 2));
      index += fd + 2;
      continue;
    }
    const executable = path.basename(tokens[index]).toLowerCase();
    if (executable === 'command' || executable === 'builtin' || executable === 'nohup' || executable === 'exec') {
      index += 1;
      while (tokens[index] && tokens[index].startsWith('-')) index += 1;
      continue;
    }
    if (executable === 'env') {
      index += 1;
      while (tokens[index]) {
        const option = tokens[index];
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(option)) index += 1;
        else if (option === '-S' || option === '--split-string') return [];
        else if (['-u', '--unset', '-C', '--chdir'].includes(option)) index += 2;
        else if (option.startsWith('-')) index += 1;
        else break;
      }
      continue;
    }
    if (executable === 'sudo') {
      index += 1;
      const optionsWithValue = new Set([
        '-C', '-D', '-g', '-h', '-p', '-R', '-r', '-T', '-t', '-U', '-u',
        '--chdir', '--close-from', '--group', '--host', '--prompt', '--role', '--type', '--user'
      ]);
      while (tokens[index] && tokens[index].startsWith('-')) {
        const option = tokens[index++];
        if (optionsWithValue.has(option)) index += 1;
      }
      continue;
    }
    break;
  }
  return tokens.slice(index).concat(moved);
}

function shellSegments(command, depth = 0) {
  if (depth > 8 || typeof command !== 'string') return [];
  const parsed = tokenizeShell(command);
  const segments = [];
  for (const original of parsed.segments) {
    if (path.basename(original[0] || '').toLowerCase() === 'env') {
      const splitIndex = original.findIndex((item) => item === '-S' || item === '--split-string');
      if (splitIndex >= 0 && original[splitIndex + 1]) {
        segments.push(...shellSegments(original[splitIndex + 1], depth + 1));
        continue;
      }
    }
    let tokens = unwrapCommand(original);
    if (!tokens.length) continue;
    while (tokens.length && /^(?:if|then|elif|else|fi|while|until|do|done|for|case|esac|select|time|!|\{|\})$/.test(tokens[0])) {
      tokens = tokens.slice(1);
    }
    if (!tokens.length) continue;
    segments.push(tokens);
    const executable = path.basename(tokens[0]).toLowerCase();
    if (['sh', 'bash', 'dash', 'zsh', 'ksh'].includes(executable)) {
      const commandIndex = tokens.findIndex((item, index) => index > 0 && (/^-[^-]*c/.test(item) || item === '--command'));
      if (commandIndex >= 0 && tokens[commandIndex + 1]) {
        segments.push(...shellSegments(tokens[commandIndex + 1], depth + 1));
      }
    }
    if (executable === 'xargs') {
      let commandIndex = 1;
      while (tokens[commandIndex] && tokens[commandIndex].startsWith('-')) {
        const option = tokens[commandIndex++];
        if (['-a', '--arg-file', '-d', '--delimiter', '-E', '-I', '--replace', '-L', '--max-lines', '-n', '--max-args', '-P', '--max-procs', '-s', '--max-chars'].includes(option)) {
          commandIndex += 1;
        }
      }
      if (tokens[commandIndex]) segments.push(tokens.slice(commandIndex));
    }
    if (executable === 'find') {
      for (let i = 1; i < tokens.length; i++) {
        if ((tokens[i] === '-exec' || tokens[i] === '-execdir') && tokens[i + 1]) {
          const end = tokens.findIndex((item, index) => index > i && (item === ';' || item === '+'));
          segments.push(tokens.slice(i + 1, end === -1 ? undefined : end));
        }
      }
    }
    if (executable === 'eval' && tokens[1]) {
      segments.push(...shellSegments(tokens.slice(1).join(' '), depth + 1));
    }
  }
  for (const substitution of parsed.substitutions) {
    segments.push(...shellSegments(substitution, depth + 1));
  }
  return segments;
}

function emitJson(obj) {
  process.stdout.write(JSON.stringify(obj));
}

function emitPreToolAllow() {
  emitJson({ decision: 'allow' });
  process.exit(0);
}

function emitInvocationNoop() {
  emitJson({});
  process.exit(0);
}

function emitPreTool(decision, reason) {
  const payload = { decision };
  if (reason) payload.reason = reason;
  emitJson(payload);
  process.exit(0);
}

function emitInjectSystemMessage(text) {
  emitJson({
    injectSteps: [
      {
        systemMessage: {
          systemMessage: text
        }
      }
    ]
  });
  process.exit(0);
}

module.exports = {
  isEnabled,
  readStdinJson,
  getAgentCwd,
  findActiveRun,
  readTsvTail,
  shellSegments,
  emitPreToolAllow,
  emitInvocationNoop,
  emitPreTool,
  emitInjectSystemMessage
};
