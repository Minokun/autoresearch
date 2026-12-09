'use strict';

// Antigravity PreToolUse hook (run_command): blocks destructive shell commands
// during an active autoresearch run. Allows --force-with-lease / --force-if-includes.
// Always fails open on unexpected errors.

const path = require('path');
const {
  isEnabled,
  readStdinJson,
  getAgentCwd,
  findActiveRun,
  shellSegments,
  emitPreToolAllow,
  emitPreTool
} = require('./lib/agy-hook-utils.cjs');

const HOOK_NAME = 'dangerous-cmd-block';

function gitSubcommandIndex(words) {
  const optionsWithValue = new Set([
    '-C', '-c', '--exec-path', '--git-dir', '--work-tree', '--namespace',
    '--super-prefix', '--config-env'
  ]);
  let index = 1;
  while (index < words.length) {
    const option = words[index];
    if (option === '--') return index + 1;
    if (!option.startsWith('-')) return index;
    if (optionsWithValue.has(option)) {
      index += 2;
    } else {
      index += 1;
    }
  }
  return -1;
}

function isForcePushArg(arg) {
  if (arg === '--force-with-lease' || arg.startsWith('--force-with-lease=')) return false;
  if (arg === '--force-if-includes') return false;
  return arg === '-f' || arg === '--force' || /^-[^-]*f/.test(arg) || arg.startsWith('+');
}

function isSafeAutoresearchWorktreePath(raw) {
  if (typeof raw !== 'string' || !raw) return false;
  if (/[$`*?~\\]|(^|\/)\.\.(\/|$)/.test(raw)) return false;
  const norm = raw.replace(/\/+/g, '/').replace(/\/$/, '');
  const idx = norm.indexOf('.autoresearch-worktrees/');
  if (idx < 0) return false;
  if (idx > 0 && norm[idx - 1] !== '/') return false;
  const tail = norm.slice(idx + '.autoresearch-worktrees/'.length);
  return tail.length > 0 && !tail.startsWith('.');
}

function isSafeTempBranchName(raw) {
  if (typeof raw !== 'string' || !raw) return false;
  if (raw.includes('..')) return false;
  return /^(rsi-cand-|ar-tmp-|ar-fork-)[A-Za-z0-9._/-]+$/.test(raw);
}

function extractPositionalArgs(tokens) {
  const out = [];
  let afterDashDash = false;
  for (const tok of tokens) {
    if (!afterDashDash && tok === '--') {
      afterDashDash = true;
      continue;
    }
    if (!afterDashDash && tok.startsWith('-')) continue;
    out.push(tok);
  }
  return out;
}

function extractSafeSingleGitC(words, subcommandIndex) {
  const dirs = [];
  for (let i = 1; i < subcommandIndex; i++) {
    const w = words[i];
    if (w === '--git-dir' || w.startsWith('--git-dir=') || w === '--work-tree' || w.startsWith('--work-tree=')) {
      return null;
    }
    if (w === '-C' && i + 1 < subcommandIndex) {
      dirs.push(words[i + 1]);
      i += 1;
    } else if (w.startsWith('-C') && w.length > 2) {
      dirs.push(w.slice(2));
    }
  }
  return dirs.length === 1 && isSafeAutoresearchWorktreePath(dirs[0]) ? dirs[0] : null;
}

function commandLabel(command) {
  for (const words of shellSegments(command)) {
    const executable = path.basename(words[0] || '');
    if (executable === 'rm') {
      const rmArgs = words.slice(1);
      const short = rmArgs.filter((w) => /^-[^-]/.test(w)).join('');
      const recursive = /[rR]/.test(short) || rmArgs.some((w) => /^--r/.test(w));
      const force = short.includes('f') || rmArgs.some((w) => /^--f/.test(w));
      if (recursive && force) {
        const targets = extractPositionalArgs(rmArgs);
        if (targets.length === 0 || !targets.every(isSafeAutoresearchWorktreePath)) {
          return 'recursive forced removal';
        }
      }
    }
    if (executable !== 'git') continue;
    const subcommandIndex = gitSubcommandIndex(words);
    if (subcommandIndex < 0 || subcommandIndex >= words.length) continue;
    const subcommand = words[subcommandIndex];
    const args = words.slice(subcommandIndex + 1);
    if (subcommand === 'push' && args.some(isForcePushArg)) return 'forced git push';
    if (subcommand === 'reset' && args.includes('--hard')) {
      if (!extractSafeSingleGitC(words, subcommandIndex)) return 'hard git reset';
    }
    if (subcommand === 'clean' && args.some((a) => /^-[^-]*f/.test(a) || a === '--force')) return 'forced git clean';
    if (subcommand === 'branch') {
      const flags = args.filter((a) => a.startsWith('-'));
      const hasDelete = flags.some((a) => a === '--delete' || /^-[^-]*[dD]/.test(a));
      const hasForce = flags.some((a) => a === '--force' || /^-[^-]*[fD]/.test(a));
      if (hasDelete && hasForce) {
        const branches = extractPositionalArgs(args);
        if (branches.length === 0 || !branches.every(isSafeTempBranchName)) {
          return 'forced branch deletion';
        }
      }
    }
    if ((subcommand === 'checkout' || subcommand === 'restore') && args.includes('.')) {
      return `git ${subcommand} of working tree`;
    }
  }
  return null;
}

try {
  if (!isEnabled(HOOK_NAME)) emitPreToolAllow();

  const stdin = readStdinJson();
  if (!stdin || !stdin.toolCall || stdin.toolCall.name !== 'run_command') emitPreToolAllow();

  const cwd = getAgentCwd(stdin);
  if (!findActiveRun(cwd)) emitPreToolAllow();

  const args = stdin.toolCall.args || {};
  const command = typeof args.CommandLine === 'string' ? args.CommandLine : '';
  if (!command) emitPreToolAllow();

  const label = commandLabel(command);
  if (label) {
    emitPreTool(
      'deny',
      `BLOCKED by autoresearch (${label}) during active run. Set AR_DISABLE_DANGEROUS_CMD_BLOCK=1 to override.`
    );
  }

  emitPreToolAllow();
} catch {
  emitPreToolAllow();
}
