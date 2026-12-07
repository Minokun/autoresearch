'use strict';

// Devin PreToolUse hook (exec): blocks destructive shell commands
// during an active autoresearch run. Allows --force-with-lease / --force-if-includes.
// Always fails open on unexpected errors.

const path = require('path');
const {
  isEnabled,
  readStdinJson,
  getProjectDir,
  findActiveRun,
  shellSegments,
  emitPass,
  emitBlock
} = require('./lib/devin-hook-utils.cjs');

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

function commandLabel(command) {
  for (const words of shellSegments(command)) {
    const executable = path.basename(words[0] || '');
    if (executable === 'rm') {
      const rmArgs = words.slice(1);
      const short = rmArgs.filter((w) => /^-[^-]/.test(w)).join('');
      const recursive = /[rR]/.test(short) || rmArgs.some((w) => /^--r/.test(w));
      const force = short.includes('f') || rmArgs.some((w) => /^--f/.test(w));
      if (recursive && force) return 'recursive forced removal';
    }
    if (executable !== 'git') continue;
    const subcommandIndex = gitSubcommandIndex(words);
    if (subcommandIndex < 0 || subcommandIndex >= words.length) continue;
    const subcommand = words[subcommandIndex];
    const args = words.slice(subcommandIndex + 1);
    if (subcommand === 'push' && args.some(isForcePushArg)) return 'forced git push';
    if (subcommand === 'reset' && args.includes('--hard')) return 'hard git reset';
    if (subcommand === 'clean' && args.some((a) => /^-[^-]*f/.test(a) || a === '--force')) return 'forced git clean';
    if (subcommand === 'branch') {
      const flags = args.filter((a) => a.startsWith('-'));
      const hasDelete = flags.some((a) => a === '--delete' || /^-[^-]*[dD]/.test(a));
      const hasForce = flags.some((a) => a === '--force' || /^-[^-]*[fD]/.test(a));
      if (hasDelete && hasForce) return 'forced branch deletion';
    }
    if ((subcommand === 'checkout' || subcommand === 'restore') && args.includes('.')) {
      return `git ${subcommand} of working tree`;
    }
  }
  return null;
}

try {
  if (!isEnabled(HOOK_NAME)) emitPass();

  const stdin = readStdinJson();
  if (!stdin || stdin.tool_name !== 'exec') emitPass();

  const cwd = getProjectDir(stdin);
  if (!findActiveRun(cwd)) emitPass();

  const command = typeof stdin.tool_input?.command === 'string' ? stdin.tool_input.command : '';
  if (!command) emitPass();

  const label = commandLabel(command);
  if (label) {
    emitBlock(
      `BLOCKED by autoresearch (${label}) during active run. Set AR_DISABLE_DANGEROUS_CMD_BLOCK=1 to override.`
    );
  }

  emitPass();
} catch {
  emitPass();
}
