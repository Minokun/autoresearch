/**
 * dsh-autoresearch-guard — DeepSeek Harness (DSH) 0-LLM-tool Cordis plugin.
 *
 * - Registers ZERO LLM tools (never calls ctx.tools.register).
 * - Registers `ctx.tools.guard` for synchronous monotonic denial of holdout reads/writes,
 *   pinned verifier edits, RSI control-plane edits, and destructive bash commands.
 * - Registers `ctx.on('tools/pre-execute', ...)` to surface `ask` prompts for out-of-scope
 *   edits or non-RSI protected-eval edits.
 * - Registers the bundled `autoresearch` skill on `ctx.get('skills')` when present.
 *
 * @module dsh-autoresearch-guard
 */

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateToolCall } from './eval-guard-core.js';

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_DIR = join(PACKAGE_ROOT, 'skills', 'autoresearch');
const SKILL_FILE = join(SKILL_DIR, 'SKILL.md');

export const name = 'dsh-autoresearch-guard';
export const inject = ['tools'];

function parseFrontmatter(raw) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
  if (!match) return { data: {}, body: raw };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line.trim());
    if (!kv) continue;
    let val = kv[2].trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    data[kv[1]] = val;
  }
  return { data, body: raw.slice(match[0].length) };
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function parseArgs(raw) {
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' ? raw : {};
}

function resolveExecCwd(ctx, exec) {
  try {
    const wd = ctx.get?.('workingDirectory');
    const session = exec?.agent?.session;
    const dir = wd?.get?.(session);
    if (typeof dir === 'string' && dir.trim()) return dir;
  } catch {
    // ignore workingDirectory lookup errors and fall back
  }
  if (typeof exec?.cwd === 'string' && exec.cwd.trim()) return exec.cwd;
  return process.cwd();
}

function registerGuards(ctx) {
  const disposeGuard = ctx.tools.guard((exec) => {
    const args = parseArgs(exec?.arguments ?? exec?.args);
    const cwd = resolveExecCwd(ctx, exec);
    const verdict = evaluateToolCall({ toolName: exec?.name, args, cwd });
    if (verdict.decision === 'deny') {
      return { reason: verdict.reason || 'Blocked by autoresearch eval-guard.' };
    }
    return undefined;
  });

  const disposePreExecute = ctx.on('tools/pre-execute', async (exec, next) => {
    const args = parseArgs(exec?.arguments ?? exec?.args);
    const cwd = resolveExecCwd(ctx, exec);
    const verdict = evaluateToolCall({ toolName: exec?.name, args, cwd });
    if (verdict.decision === 'ask') {
      const reason = verdict.reason || 'Autoresearch eval-guard confirmation required.';
      return {
        kind: 'ask',
        reason,
        displayReason: reason,
      };
    }
    return next();
  });

  if (typeof ctx.effect === 'function') {
    ctx.effect(function* () {
      yield async () => {
        if (typeof disposePreExecute === 'function') disposePreExecute();
        if (typeof disposeGuard === 'function') disposeGuard();
      };
    }, 'dsh-autoresearch-guard hooks');
  }
}

async function registerSkill(ctx) {
  const skills = ctx.get?.('skills');
  if (!skills || typeof skills.register !== 'function' || !existsSync(SKILL_FILE)) {
    return false;
  }

  const raw = await readFile(SKILL_FILE, 'utf8');
  const { data, body } = parseFrontmatter(raw);
  const skillName = nonEmptyString(data.name) ?? 'autoresearch';
  const description =
    nonEmptyString(data.description) ??
    'Autonomous iteration & RSI (Recursive Self-Improvement) loop against any metric.';

  const dispose = skills.register({
    name: skillName,
    description,
    invocation: { modelInvocable: true, userInvocable: true },
    source: 'bundled',
    provider: 'dsh-autoresearch-guard',
    resourceBase: { kind: 'directory', path: SKILL_DIR },
    path: SKILL_FILE,
    content: body.trim(),
  });

  if (typeof ctx.effect === 'function') {
    ctx.effect(function* () {
      yield async () => {
        if (typeof dispose === 'function') dispose();
      };
    }, 'dsh-autoresearch-guard skill registration');
  }
  return true;
}

export async function apply(ctx, config = {}) {
  const guardEnabled = config?.guard !== false;
  const skillEnabled = config?.skill !== false;

  if (guardEnabled) {
    registerGuards(ctx);
  }
  const skillRegistered = skillEnabled ? await registerSkill(ctx) : false;

  ctx.logger?.info?.(
    `dsh-autoresearch-guard: mounted (0 tools registered, guard ${guardEnabled ? 'on' : 'off'}, skill ${skillRegistered ? 'registered' : 'skipped'})`
  );
}
