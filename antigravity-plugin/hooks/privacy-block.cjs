'use strict';

// Antigravity PreToolUse hook: prompts for confirmation before accessing sensitive
// files (.env, keys, credentials) via read_file/write_file/edit_file/run_command.
// Always fails open on unexpected errors.

const path = require('path');
const {
  isEnabled,
  readStdinJson,
  shellSegments,
  emitPreToolAllow,
  emitPreTool
} = require('./lib/agy-hook-utils.cjs');

const HOOK_NAME = 'privacy-block';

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
  if (!isEnabled(HOOK_NAME)) emitPreToolAllow();

  const stdin = readStdinJson();
  if (!stdin || !stdin.toolCall) emitPreToolAllow();

  const { name, args = {} } = stdin.toolCall;

  if (name === 'read_file' || name === 'write_file' || name === 'edit_file') {
    const targetPath = typeof args.Path === 'string' ? args.Path : '';
    if (isSensitive(targetPath)) {
      emitPreTool(
        'ask',
        'Autoresearch privacy-block: this file appears sensitive (.env, key, or credentials). Confirm access to proceed.'
      );
    }
    emitPreToolAllow();
  }

  if (name === 'run_command') {
    const command = typeof args.CommandLine === 'string' ? args.CommandLine : '';
    if (command && commandTouchesSensitive(command)) {
      emitPreTool(
        'ask',
        'Autoresearch privacy-block: command accesses a sensitive file (.env, key, or credentials). Confirm to proceed.'
      );
    }
  }

  emitPreToolAllow();
} catch {
  emitPreToolAllow();
}
