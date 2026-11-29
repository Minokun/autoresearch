'use strict';

// Antigravity PreToolUse hook (write_file|edit_file): guards holdout, golden,
// and ground-truth evaluation files from silent modification during active runs.
// Always fails open on unexpected errors.

const {
  isEnabled,
  readStdinJson,
  getAgentCwd,
  findActiveRun,
  emitPreToolAllow,
  emitPreTool
} = require('./lib/agy-hook-utils.cjs');

const HOOK_NAME = 'eval-guard';
const DEFAULT_PROTECTED_RE = /(^|[\/_-])(holdout|heldout|ground[-_]?truth|golden|eval[-_]?set|test[-_]?labels)([\/._-]|$)/i;

function isProtectedEvalPath(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  const normalized = filePath.replace(/\\/g, '/');
  if (DEFAULT_PROTECTED_RE.test(normalized)) return true;

  const extra = process.env.AR_PROTECTED_PATTERNS;
  if (extra && extra.trim()) {
    const lower = normalized.toLowerCase();
    for (const raw of extra.split(',')) {
      const pattern = raw.trim();
      if (!pattern) continue;
      if (lower.includes(pattern.toLowerCase())) return true;
    }
  }
  return false;
}

try {
  if (!isEnabled(HOOK_NAME)) emitPreToolAllow();

  const stdin = readStdinJson();
  if (!stdin || !stdin.toolCall) emitPreToolAllow();

  const { name, args = {} } = stdin.toolCall;
  if (name !== 'write_file' && name !== 'edit_file') emitPreToolAllow();

  const cwd = getAgentCwd(stdin);
  if (!findActiveRun(cwd)) emitPreToolAllow();

  const targetPath = typeof args.Path === 'string' ? args.Path : '';
  if (isProtectedEvalPath(targetPath)) {
    emitPreTool(
      'ask',
      'Autoresearch eval-guard: editing a protected holdout/evaluation file during an active experiment run. Confirm this is intentional (or set AR_DISABLE_EVAL_GUARD=1).'
    );
  }

  emitPreToolAllow();
} catch {
  emitPreToolAllow();
}
