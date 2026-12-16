'use strict';

// Codex PreToolUse hook: escalates access to sensitive files (.env, keys,
// credentials) for confirmation while an autoresearch run is active.
// Always fails open on unexpected errors.

const path = require('path');
const {
  isEnabled,
  readStdinJson,
  getProjectDir,
  findActiveRun,
  shellSegments,
  extractToolPaths,
  extractCommand,
  emitPass,
  emitAsk
} = require('./lib/codex-hook-utils.cjs');

const HOOK_NAME = 'privacy-block';
const SHELL_TOOLS = new Set(['Bash', 'bash', 'shell', 'exec_command', 'local_shell', 'exec']);

const SENSITIVE_BASENAMES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  '.env.development',
  'id_rsa',
  'id_ed25519',
  'credentials.json',
  'credentials.yaml'
]);

const SENSITIVE_EXTS = new Set(['.pem', '.key', '.p12', '.pfx']);

const ALLOWED_EXCEPTIONS = new Set([
  '.env.example',
  '.env.sample',
  '.env.template',
  '.env.test'
]);

function isSensitive(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  const base = path.basename(normalized);

  if (ALLOWED_EXCEPTIONS.has(base)) return false;
  if (SENSITIVE_BASENAMES.has(base)) return true;
  if (SENSITIVE_EXTS.has(path.extname(base))) return true;
  if (normalized.includes('/.ssh/') || normalized.startsWith('.ssh/')) return true;
  if (normalized.endsWith('/.aws/credentials') || normalized === '.aws/credentials') return true;
  return false;
}

function isRemoteOperand(token) {
  if (/^[a-zA-Z]:[\\/]/.test(token)) return false;
  return /^[^/\s:]+(?:@[^/\s:]+)?:/.test(token);
}

function commandTouchesSensitive(command) {
  const clearOps = new Set([
    'cat', 'head', 'tail', 'less', 'more', 'grep', 'cp', 'mv', 'scp', 'rsync',
    'curl', 'wget', 'tee', 'sed', 'awk', 'chmod', 'chown', 'rm', 'truncate',
    'source', '.'
  ]);

  for (const tokens of shellSegments(command)) {
    const executable = path.basename(tokens[0] || '').toLowerCase();
    if (clearOps.has(executable)) {
      const operands = (executable === 'grep' || executable === 'sed' || executable === 'awk')
        ? tokens.slice(2)
        : tokens.slice(1);
      for (const token of operands) {
        const operand = token.replace(/^(?:--upload-file|-T|--data-binary|--data|--data-raw|--output|-o)=?/, '');
        if (operand && !operand.startsWith('-') && !isRemoteOperand(operand) && isSensitive(operand)) {
          return true;
        }
      }
    }
    for (let i = 0; i < tokens.length - 1; i++) {
      if (/^&?[<>]+[&|]?$/.test(tokens[i]) && isSensitive(tokens[i + 1])) return true;
    }
  }
  return false;
}

try {
  if (!isEnabled(HOOK_NAME)) emitPass();

  const stdin = readStdinJson();
  if (!stdin || typeof stdin.tool_name !== 'string') emitPass();

  const cwd = getProjectDir(stdin);
  if (!findActiveRun(cwd)) emitPass();

  if (SHELL_TOOLS.has(stdin.tool_name)) {
    const command = extractCommand(stdin.tool_input);
    if (command && commandTouchesSensitive(command)) {
      emitAsk('Autoresearch privacy-block: command accesses a sensitive file (.env, key, or credentials). Confirm access or set AR_DISABLE_PRIVACY_BLOCK=1 to override.');
    }
    emitPass();
  }

  for (const targetPath of extractToolPaths(stdin.tool_name, stdin.tool_input)) {
    if (isSensitive(targetPath)) {
      emitAsk('Autoresearch privacy-block: this file appears sensitive (.env, key, or credentials). Confirm access or set AR_DISABLE_PRIVACY_BLOCK=1 to override.');
    }
  }

  emitPass();
} catch {
  emitPass();
}
