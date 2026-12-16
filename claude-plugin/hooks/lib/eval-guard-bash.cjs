'use strict';

// Shared shell-channel evaluator for autoresearch eval-guard hooks (Claude Code & Antigravity).
// Intentionally omits DSH dangerousCommandLabel so host dangerous-cmd-block.cjs keeps worktree exemptions.

const REDIRECT_RE = /^&?[<>]+[&|]?$/;
const OUT_REDIRECT_RE = /(?:^|[^<])(?:>>?|&>|&>>|>\|)$/;
const IN_REDIRECT_RE = /^(?:\d+)?<(?:>)?$/;
const PRELOAD_ENV_RE = /^(?:NODE_OPTIONS|LD_PRELOAD|DYLD_[A-Za-z0-9_]*)=.+/;

const CANONICAL_CLI_NAMES = ['rsi-gate.mjs', 'swarm-ctl.mjs', 'learnings.mjs'];

const CLI_BOOLEAN_FLAGS = {
  'rsi-gate.mjs': new Set([
    'baseline', 'no-commit', 'no-rollback', 'allow-dirty', 'no-sim', 'no-fork',
    'force', 'force-eval', 'skip-holdout', 'skip-baseline-holdout', 'publish-sim',
    'record-round', 'shared-resource', 'all', 'all-superseded', 'force-order',
    'bootstrap-ci', 'summary', 'pretty', 'help',
  ]),
  'swarm-ctl.mjs': new Set([
    'shared-resource', 'require-pre-reg', 'force', 'slim', 'summary', 'pretty', 'help',
  ]),
  'learnings.mjs': new Set([
    'resolve-origin', 'apply', 'pin', 'prune', 'pretty', 'help',
  ]),
};

const SAFE_NODE_DIAGNOSTIC_FLAGS = new Set([
  '--no-warnings', '--no-deprecation', '--trace-warnings', '--enable-source-maps',
]);

const WRITE_EXES = new Set([
  'tee', 'touch', 'truncate', 'rm', 'rmdir', 'unlink', 'shred', 'chmod', 'chown', 'chattr',
]);

const COPY_EXES = new Set(['cp', 'mv', 'install', 'ln']);

const EXFIL_COPY_EXES = new Set([
  'cp', 'mv', 'install', 'ln', 'dd', 'tar', 'zip', 'unzip', 'gzip', 'zcat',
  'curl', 'wget', 'scp', 'rsync', 'nc', 'ncat',
]);

const EXPLICIT_READ_EXES = new Set([
  'cat', 'head', 'tail', 'less', 'more', 'bat', 'nl', 'od', 'xxd', 'strings', 'hexdump',
  'wc', 'sort', 'uniq', 'diff', 'cmp', 'jq', 'yq', 'ls', 'stat', 'file',
  'tar', 'zip', 'unzip', 'gzip', 'zcat', 'curl', 'wget', 'scp', 'rsync', 'source', '.',
]);

const PATTERN_TOOLS = new Set([
  'grep', 'egrep', 'fgrep', 'rg', 'ag', 'ack', 'awk', 'gawk', 'mawk',
]);

const INTERPRETER_EXES = new Set([
  'node', 'bun', 'deno', 'python', 'python3', 'ruby', 'perl',
]);

const CLEAN_RUNNER_EXES = new Set([
  'python', 'python3', 'pytest', 'node', 'bun', 'deno', 'uv', 'cargo', 'go',
  'npm', 'pnpm', 'yarn', 'make', 'sh', 'bash', 'rscript', 'julia',
]);

const GREP_OPTS_WITH_VAL = new Set([
  '-e', '--regexp', '-f', '--file', '-m', '--max-count',
  '-A', '--after-context', '-B', '--before-context', '-C', '--context',
  '--exclude', '--exclude-dir', '--exclude-from', '--include', '--label',
]);

const RG_OPTS_WITH_VAL = new Set([
  ...GREP_OPTS_WITH_VAL,
  '-g', '--glob', '--iglob', '-t', '--type', '-T', '--type-not',
  '--ignore-file', '-j', '--threads', '-M', '--max-columns',
  '-E', '--encoding', '-d', '--max-depth',
]);

const AG_ACK_OPTS_WITH_VAL = new Set([
  '-G', '-g', '-m', '-A', '-B', '-C', '--ignore', '--ignore-dir', '--type',
]);

const AWK_OPTS_WITH_VAL = new Set([
  '-F', '--field-separator', '-v', '--assign', '-f', '--file',
]);

const SED_OPTS_WITH_VAL = new Set(['-e', '--expression', '-f', '--file']);

const FILE_VALUE_OPTS = new Set(['-f', '--file', '--exclude-from', '--ignore-file']);

const CURL_DATA_OPTS = new Set([
  '-F', '--form', '-d', '--data', '--data-binary', '--data-raw', '--data-urlencode',
  '-T', '--upload-file',
]);

function stripRedirects(tokens) {
  const clean = [];
  const reads = [];
  const writes = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const isFd = /^\d+$/.test(tok) && REDIRECT_RE.test(tokens[i + 1] || '');
    if (isFd) {
      const op = tok + tokens[i + 1];
      const target = tokens[i + 2];
      if (target) {
        if (OUT_REDIRECT_RE.test(op)) writes.push(target);
        if (IN_REDIRECT_RE.test(op)) reads.push(target);
      }
      i += 2;
      continue;
    }
    if (REDIRECT_RE.test(tok)) {
      const target = tokens[i + 1];
      if (target) {
        if (OUT_REDIRECT_RE.test(tok)) writes.push(target);
        if (IN_REDIRECT_RE.test(tok)) reads.push(target);
      }
      i += 1;
      continue;
    }
    clean.push(tok);
  }
  return { clean, reads, writes };
}

function positionalArgs(
  args,
  optionsWithValue = new Set(),
  fileValueOpts = new Set(),
  bundledValueFlags = new Set()
) {
  const pos = [];
  const fileArgs = [];
  let endOfOpts = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!endOfOpts && arg === '--') {
      endOfOpts = true;
      continue;
    }
    if (!endOfOpts && arg.startsWith('-') && arg.length > 1) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        const opt = arg.slice(0, eq);
        const val = arg.slice(eq + 1);
        if (optionsWithValue.has(opt)) {
          if (val && fileValueOpts.has(opt)) fileArgs.push(val);
        } else if (val) {
          pos.push(val);
        }
        continue;
      }
      if (optionsWithValue.has(arg)) {
        if (i + 1 < args.length) {
          const val = args[++i];
          if (fileValueOpts.has(arg)) fileArgs.push(val);
        }
        continue;
      }
      if (!arg.startsWith('--') && arg.length > 2) {
        const shortOpt = arg.slice(0, 2);
        if (optionsWithValue.has(shortOpt)) {
          const val = arg.slice(2);
          if (fileValueOpts.has(shortOpt)) fileArgs.push(val);
          continue;
        }
        let consumed = false;
        for (let k = 1; k < arg.length; k++) {
          const flag = '-' + arg[k];
          if (bundledValueFlags.has(flag)) {
            const val = k + 1 < arg.length ? arg.slice(k + 1) : (i + 1 < args.length ? args[++i] : '');
            if (val && fileValueOpts.has(flag)) fileArgs.push(val);
            consumed = true;
            break;
          }
        }
        if (consumed) continue;
      }
      continue;
    }
    pos.push(arg);
  }
  return { pos, fileArgs };
}

function worstDecision(results) {
  let askRes = null;
  for (const r of results) {
    if (!r || r.decision === 'allow') continue;
    if (r.decision === 'deny') return r;
    if (r.decision === 'ask' && !askRes) askRes = r;
  }
  return askRes || { decision: 'allow' };
}

function hasPrivilegedRsiSubcommand(pos) {
  if (!Array.isArray(pos) || pos.length === 0) return false;
  if (pos.includes('sync-incumbent')) return true;
  const idx = pos.indexOf('amend');
  return idx !== -1 && pos.indexOf('apply', idx + 1) !== -1;
}

function hasExplicitOptionBeforeEnd(args, shortChars, longNames) {
  const shortRe = new RegExp(`^-[^-]*(?:${shortChars.join('|')})`);
  for (const a of args) {
    if (a === '--') break;
    if (!a.startsWith('-')) continue;
    if (a.startsWith('--')) {
      const name = a.includes('=') ? a.slice(0, a.indexOf('=')) : a;
      if (longNames.includes(name)) return true;
    } else if (shortRe.test(a)) {
      return true;
    }
  }
  return false;
}

function tokensEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function createBashEvaluator(deps) {
  const {
    fs,
    path,
    crypto,
    shellSegments,
    shellSegmentsWithEnv,
    realpathSafe,
    readOpenManifest,
    checkRsiManifestGuard,
    matchesHoldout,
    isProtectedEvalPath,
    CONTROL_PLANE_FILES,
    hookDir,
  } = deps;

  let canonicalCliRegistry = null;

  function getCanonicalCliRegistry() {
    if (canonicalCliRegistry) return canonicalCliRegistry;
    const byName = {};
    const relDirs = [
      '../skills/autoresearch/scripts',
      '../../skills/autoresearch/scripts',
      '../../../scripts',
      '../../scripts',
    ];
    for (const cliName of CANONICAL_CLI_NAMES) {
      const paths = new Set();
      const hashes = new Set();
      for (const relDir of relDirs) {
        const candidate = path.resolve(hookDir, relDir, cliName);
        if (fs.existsSync(candidate)) {
          paths.add(realpathSafe(candidate));
          try {
            const hash = crypto.createHash('sha256').update(fs.readFileSync(candidate)).digest('hex');
            hashes.add(hash);
          } catch {
            // ignore unreadable
          }
        }
      }
      byName[cliName] = { paths, hashes };
    }
    canonicalCliRegistry = byName;
    return byName;
  }

  function resolveCanonicalCliName(cwd, scriptTok) {
    if (!scriptTok || scriptTok.startsWith('-')) return null;
    const base = path.basename(scriptTok);
    if (!CANONICAL_CLI_NAMES.includes(base)) return null;
    const registry = getCanonicalCliRegistry()[base];
    if (!registry) return null;

    const absTarget = path.isAbsolute(scriptTok)
      ? realpathSafe(scriptTok)
      : realpathSafe(path.resolve(cwd, scriptTok));

    if (registry.paths.has(absTarget)) return base;
    if (!fs.existsSync(absTarget)) return null;
    try {
      const hash = crypto.createHash('sha256').update(fs.readFileSync(absTarget)).digest('hex');
      if (registry.hashes.has(hash)) return base;
    } catch {
      return null;
    }
    return null;
  }

  function isPathLike(cand, cwd, manifest) {
    if (!cand || typeof cand !== 'string') return false;
    if (cand.includes('/') || cand.includes('\\')) return true;
    if (/\.[a-z0-9]{1,8}$/i.test(cand)) return true;
    if (manifest && matchesHoldout(cand, manifest.holdout_patterns)) return true;
    try {
      if (fs.existsSync(path.resolve(cwd, cand))) return true;
    } catch {
      // ignore invalid path
    }
    return false;
  }

  function checkBashRead(activeDir, cwd, target) {
    if (!target || target === '/dev/null' || target.startsWith('-')) return { decision: 'allow' };
    const res = checkRsiManifestGuard(activeDir, cwd, 'read', target);
    if (res && res.decision === 'deny') return res;
    return { decision: 'allow' };
  }

  function checkBashWrite(activeDir, cwd, target) {
    if (!target || target === '/dev/null' || target.startsWith('-')) return { decision: 'allow' };
    const res = checkRsiManifestGuard(activeDir, cwd, 'write', target);
    if (res) {
      if (res.decision === 'deny') return res;
      // Allow build/test outputs in bash without prompting on RSI scope-guard.
      return { decision: 'allow' };
    }
    if (isProtectedEvalPath(target)) {
      return {
        decision: 'ask',
        category: 'protected-eval-path',
        reason: `Autoresearch eval-guard: shell command writes protected evaluation path '${target}' during an active run.`,
      };
    }
    return { decision: 'allow' };
  }

  function checkInlineScript(activeDir, cwd, code) {
    if (!code || typeof code !== 'string') return { decision: 'allow' };
    const manifest = readOpenManifest(activeDir);

    const candidates = new Set();
    const quotedRe = /(['"])((?:\\.|(?!\1).)+)\1/g;
    let m;
    while ((m = quotedRe.exec(code)) !== null) {
      if (m[2] && !m[2].includes('\n')) candidates.add(m[2]);
    }

    for (const cand of candidates) {
      if (!isPathLike(cand, cwd, manifest)) continue;
      const r = checkRsiManifestGuard(activeDir, cwd, 'read', cand);
      if (r && r.decision === 'deny') return r;
    }

    const writeIntent =
      /\b(?:writeFile|writeFileSync|appendFile|appendFileSync|truncate|truncateSync|unlink|unlinkSync|rm|rmSync|rmdir|rename|renameSync|copyFile|copyFileSync|cpSync|write_text|write_bytes|remove|replace|rmtree|copyfile|copy2|chmod)\b/.test(
        code
      ) ||
      /open\s*\([^)]*,\s*['"][wax+]/i.test(code) ||
      />\s*['"]?[^\s'"]+/.test(code);

    if (writeIntent) {
      for (const cand of candidates) {
        const w = checkRsiManifestGuard(activeDir, cwd, 'write', cand);
        if (w && w.decision === 'deny') return w;
        if (!manifest && isProtectedEvalPath(cand)) {
          return {
            decision: 'ask',
            category: 'protected-eval-path',
            reason: `Autoresearch eval-guard: inline script writes protected evaluation path '${cand}'. Confirm if intentional.`,
          };
        }
      }
      if (manifest) {
        for (const cpName of CONTROL_PLANE_FILES) {
          if (code.includes(cpName)) {
            return {
              decision: 'deny',
              category: 'control-plane-guard',
              reason: `Autoresearch RSI control-plane guard: inline script modifies protected file '${cpName}'.`,
            };
          }
        }
        for (const pinned of Object.keys(manifest.protected_hashes || {})) {
          if (code.includes(pinned)) {
            return {
              decision: 'deny',
              category: 'verifier-guard',
              reason: `Autoresearch RSI verifier-guard: inline script modifies pinned verifier '${pinned}'.`,
            };
          }
        }
      }
    }

    const execOrDynImport =
      /\b(?:child_process|spawnSync|execFileSync|execSync|execFile|subprocess|os\.system|os\.exec\w*|os\.popen|pty\.spawn|runpy)\b/.test(code) ||
      /\bimport\s*\(|\brequire\s*\(|(?:^|[;\n\r\s])import\s+[^;\n]*['"]/.test(code);
    if (execOrDynImport) {
      const targetsControlOrCli =
        /\b(?:rsi-gate|swarm-ctl|sync-incumbent)\b/.test(code) ||
        (/\bamend\b/.test(code) && /\bapply\b/.test(code)) ||
        Array.from(CONTROL_PLANE_FILES).some((cpName) => code.includes(cpName)) ||
        (manifest && Object.keys(manifest.protected_hashes || {}).some((p) => code.includes(p)));
      if (targetsControlOrCli) {
        return {
          decision: 'deny',
          category: 'inline-bypass-guard',
          reason: 'Autoresearch RSI guard: inline script invokes subprocess/import targeting RSI control plane or pinned verifier.',
        };
      }
    }

    return { decision: 'allow' };
  }

  function extractNodePreloadAndScript(words) {
    const exe = path.basename(words[0] || '').toLowerCase();
    const isNode = exe === 'node';
    if (!isNode) {
      return { isNode: false, safeForCanonical: true, scriptIdx: 0, preloadArgs: [], inlineCodes: [] };
    }
    let idx = 1;
    let safeForCanonical = true;
    const preloadArgs = [];
    const inlineCodes = [];
    const unsafeValFlags = new Set([
      '-r', '--require', '--import', '--loader', '--experimental-loader',
      '--env-file', '--env-file-if-exists', '--watch-path',
    ]);
    const inlineFlags = new Set(['-e', '--eval', '-p', '--print']);

    while (idx < words.length) {
      const tok = words[idx];
      if (tok === '--') {
        idx += 1;
        break;
      }
      if (!tok.startsWith('-')) break;

      const eq = tok.indexOf('=');
      const opt = eq !== -1 ? tok.slice(0, eq) : tok;
      const inlineVal = eq !== -1 ? tok.slice(eq + 1) : null;

      if (SAFE_NODE_DIAGNOSTIC_FLAGS.has(opt)) {
        idx += 1;
        continue;
      }
      if (opt === '--conditions') {
        idx += eq !== -1 ? 1 : 2;
        continue;
      }

      safeForCanonical = false;
      if (inlineFlags.has(opt) || (!opt.startsWith('--') && /^-[^-]*[ep]/.test(opt))) {
        const val = inlineVal !== null ? inlineVal : (idx + 1 < words.length ? words[++idx] : '');
        if (val) inlineCodes.push(val);
        idx += 1;
        continue;
      }
      if (unsafeValFlags.has(opt) || (!opt.startsWith('--') && /^-[^-]*r$/.test(opt))) {
        const val = inlineVal !== null ? inlineVal : (idx + 1 < words.length ? words[++idx] : '');
        if (val) {
          if (val.startsWith('data:')) inlineCodes.push(val);
          else preloadArgs.push(val);
        }
        idx += 1;
        continue;
      }
      idx += 1;
    }

    return {
      isNode: true,
      safeForCanonical,
      scriptIdx: idx < words.length ? idx : -1,
      preloadArgs,
      inlineCodes,
    };
  }

  function handleCanonicalCli(activeDir, cwd, manifest, cliName, cliArgs) {
    const results = [];
    const boolFlags = CLI_BOOLEAN_FLAGS[cliName] || new Set();
    const subcommand = cliArgs[0] && !cliArgs[0].startsWith('-') ? cliArgs[0] : '';
    const hasForce = cliArgs.includes('--force');
    const positional = [];
    let endOfOpts = false;

    for (let i = 0; i < cliArgs.length; i++) {
      const arg = cliArgs[i];
      if (!endOfOpts && arg === '--') {
        endOfOpts = true;
        continue;
      }
      if (!endOfOpts && arg.startsWith('--')) {
        const eq = arg.indexOf('=');
        const flagName = (eq !== -1 ? arg.slice(2, eq) : arg.slice(2));
        if (boolFlags.has(flagName) && eq === -1) {
          continue;
        }
        const val = eq !== -1 ? arg.slice(eq + 1) : (i + 1 < cliArgs.length ? cliArgs[++i] : '');
        if (cliName === 'rsi-gate.mjs') {
          if (flagName === 'out' || flagName === 'sync-to') {
            results.push(checkBashWrite(activeDir, cwd, val));
          } else if (flagName === 'holdout-cmd' && val) {
            if (
              subcommand === 'finalize' &&
              manifest &&
              manifest.holdout_cmd &&
              val.trim() !== String(manifest.holdout_cmd).trim() &&
              !hasForce
            ) {
              return {
                decision: 'deny',
                category: 'holdout-cmd-guard',
                reason: 'Autoresearch RSI holdout-cmd-guard: cannot override pinned manifest.holdout_cmd in finalize without --force.',
              };
            }
            results.push(evaluateBashCommand(activeDir, cwd, val, { holdoutCmdScreen: true }));
          }
        }
        continue;
      }
      if (!endOfOpts && arg.startsWith('-') && arg.length > 1) {
        continue;
      }
      positional.push(arg);
    }

    if (cliName === 'learnings.mjs') {
      const targetPos = subcommand ? positional.slice(1) : positional;
      for (const p of targetPos) {
        results.push(checkBashRead(activeDir, cwd, p));
      }
    }

    if ((cliName === 'rsi-gate.mjs' || cliName === 'swarm-ctl.mjs') && hasPrivilegedRsiSubcommand(positional)) {
      results.push({
        decision: 'ask',
        category: 'privileged-rsi-subcommand',
        reason: "Autoresearch RSI eval-guard: 'amend apply' / 'sync-incumbent' modifies locked evaluator baselines and requires operator confirmation.",
      });
    }

    return worstDecision(results);
  }

  function buildVerifierSegments(manifest) {
    const list = [];
    if (!manifest) return list;
    const cmds = [];
    if (manifest.verify_cmd) cmds.push(manifest.verify_cmd);
    if (manifest.guard_cmd) cmds.push(manifest.guard_cmd);
    if (manifest.confirm_cmd) {
      cmds.push(manifest.confirm_cmd);
      if (Array.isArray(manifest.confirm_seeds)) {
        for (const seed of manifest.confirm_seeds) {
          cmds.push(String(manifest.confirm_cmd).replaceAll('{seed}', String(seed)));
        }
      }
    }
    for (const cmd of cmds) {
      for (const seg of shellSegments(cmd)) {
        if (seg.length) list.push(seg);
      }
    }
    return list;
  }

  function checkCurlWget(activeDir, cwd, args) {
    const results = [];
    const curlOpts = new Set([
      '-X', '--request', '-H', '--header', '-u', '--user', '-A', '--user-agent',
      '-o', '--output', '-K', '--config', ...CURL_DATA_OPTS,
    ]);
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      const eq = a.indexOf('=');
      const opt = eq !== -1 ? a.slice(0, eq) : a;
      if (CURL_DATA_OPTS.has(opt)) {
        const val = eq !== -1 ? a.slice(eq + 1) : (i + 1 < args.length ? args[++i] : '');
        const cleanVal = val.includes('=@') ? val.slice(val.indexOf('=@') + 2) : (val.startsWith('@') ? val.slice(1) : val);
        const pathCandidate = cleanVal.split(';')[0];
        if (pathCandidate) results.push(checkBashRead(activeDir, cwd, pathCandidate));
      } else if (opt === '-K' || opt === '--config') {
        const val = eq !== -1 ? a.slice(eq + 1) : (i + 1 < args.length ? args[++i] : '');
        if (val) results.push(checkBashRead(activeDir, cwd, val));
      }
    }
    const { pos } = positionalArgs(args, curlOpts);
    for (const p of pos) results.push(checkBashRead(activeDir, cwd, p));
    return worstDecision(results);
  }

  function handlePatternTool(activeDir, cwd, exe, args) {
    const results = [];
    let optsWithVal = GREP_OPTS_WITH_VAL;
    let bundled = new Set(['-e', '-f']);
    let hasExplicit = false;

    if (exe === 'rg') {
      optsWithVal = RG_OPTS_WITH_VAL;
      hasExplicit = hasExplicitOptionBeforeEnd(args, ['e', 'f'], ['--regexp', '--file']);
    } else if (exe === 'ag' || exe === 'ack') {
      optsWithVal = AG_ACK_OPTS_WITH_VAL;
      hasExplicit = hasExplicitOptionBeforeEnd(args, ['e', 'f'], ['--regexp', '--file']);
    } else if (exe === 'awk' || exe === 'gawk' || exe === 'mawk') {
      optsWithVal = AWK_OPTS_WITH_VAL;
      bundled = new Set(['-f']);
      hasExplicit = hasExplicitOptionBeforeEnd(args, ['f'], ['--file']);
    } else if (exe === 'sed') {
      optsWithVal = SED_OPTS_WITH_VAL;
      hasExplicit = hasExplicitOptionBeforeEnd(args, ['e', 'f'], ['--expression', '--file']);
    } else {
      hasExplicit = hasExplicitOptionBeforeEnd(args, ['e', 'f'], ['--regexp', '--file']);
    }

    const inPlace = exe === 'sed' && args.some((a) => a === '--in-place' || a.startsWith('--in-place=') || /^-[^-]*i/.test(a));
    const { pos, fileArgs } = positionalArgs(args, optsWithVal, FILE_VALUE_OPTS, bundled);
    for (const fa of fileArgs) results.push(checkBashRead(activeDir, cwd, fa));
    const operands = hasExplicit ? pos : pos.slice(1);
    for (const op of operands) {
      results.push(inPlace ? checkBashWrite(activeDir, cwd, op) : checkBashRead(activeDir, cwd, op));
    }
    return worstDecision(results);
  }

  function handleGit(activeDir, cwd, words, manifest) {
    const globalOpts = new Set([
      '-C', '-c', '--exec-path', '--git-dir', '--work-tree',
      '--namespace', '--super-prefix', '--config-env',
    ]);
    let subIdx = 1;
    while (subIdx < words.length) {
      const opt = words[subIdx];
      if (opt === '--') {
        subIdx += 1;
        break;
      }
      if (!opt.startsWith('-')) break;
      if (globalOpts.has(opt)) subIdx += 2;
      else subIdx += 1;
    }
    if (subIdx < 0 || subIdx >= words.length) return { decision: 'allow' };

    const sub = words[subIdx];
    const subArgs = words.slice(subIdx + 1);
    const results = [];

    if (['checkout', 'restore', 'rm', 'mv'].includes(sub)) {
      const { pos } = positionalArgs(subArgs, new Set(['-b', '-B', '-s', '--source', '--orphan']));
      for (const p of pos) results.push(checkBashWrite(activeDir, cwd, p));
      return worstDecision(results);
    }

    if (sub === 'apply') {
      for (let i = 0; i < subArgs.length; i++) {
        const a = subArgs[i];
        if (a === '--') break;
        if (a === '--unsafe-paths') {
          return {
            decision: 'deny',
            category: 'git-apply-guard',
            reason: 'Autoresearch eval-guard: git apply --unsafe-paths is forbidden during an active run.',
          };
        }
        if (a === '--directory' && subArgs[i + 1]) {
          results.push(checkBashWrite(activeDir, cwd, subArgs[++i]));
        } else if (a.startsWith('--directory=')) {
          results.push(checkBashWrite(activeDir, cwd, a.slice('--directory='.length)));
        }
      }
      const { pos } = positionalArgs(subArgs, new Set(['--directory', '-p', '-C', '--whitespace', '--build-fake-ancestor']));
      for (const patch of pos) results.push(checkBashRead(activeDir, cwd, patch));
      return worstDecision(results);
    }

    if (sub === 'grep') {
      return handlePatternTool(activeDir, cwd, 'grep', subArgs);
    }

    if (['show', 'cat-file', 'diff', 'log', 'blame'].includes(sub)) {
      const opts = new Set(['-n', '-L', '-S', '-G', '-U', '--unified', '--format', '--pretty', '-m']);
      const { pos } = positionalArgs(subArgs, opts);
      for (const p of pos) {
        const colonIdx = p.indexOf(':');
        const stripped = (sub === 'show' || sub === 'cat-file') && colonIdx > 0 ? p.slice(colonIdx + 1) : p;
        if (isPathLike(stripped, cwd, manifest)) {
          results.push(checkBashRead(activeDir, cwd, stripped));
        }
      }
      return worstDecision(results);
    }

    return { decision: 'allow' };
  }

  function evaluateBashCommand(activeDir, cwd, command, opts = {}) {
    const holdoutCmdScreen = Boolean(opts.holdoutCmdScreen);
    const manifest = readOpenManifest(activeDir);
    const verifierSegments = (!holdoutCmdScreen && manifest) ? buildVerifierSegments(manifest) : [];
    const segments = shellSegmentsWithEnv(command);
    const results = [];

    for (const { tokens: rawWords, envAssignments } of segments) {
      const hasPreloadEnv = envAssignments.some((e) => PRELOAD_ENV_RE.test(e));
      const { clean: words, reads: redirReads, writes: redirWrites } = stripRedirects(rawWords);

      if (holdoutCmdScreen) {
        for (const w of redirWrites) {
          if (w && w !== '/dev/null') {
            return {
              decision: 'deny',
              category: 'holdout-cmd-exfil-guard',
              reason: `Autoresearch eval-guard: --holdout-cmd cannot redirect output to '${w}'.`,
            };
          }
        }
      } else {
        for (const w of redirWrites) results.push(checkBashWrite(activeDir, cwd, w));
      }

      if (!words.length) continue;

      const exe = path.basename(words[0] || '').toLowerCase();
      const args = words.slice(1);

      // Recursive preload guard for node / canonical CLIs / holdoutCmdScreen
      const nodeInfo = extractNodePreloadAndScript(words);
      const directCli = resolveCanonicalCliName(cwd, words[0]);
      const nodeCli = (nodeInfo.isNode && nodeInfo.scriptIdx >= 0)
        ? resolveCanonicalCliName(cwd, words[nodeInfo.scriptIdx])
        : null;
      if (hasPreloadEnv && (nodeInfo.isNode || directCli || holdoutCmdScreen)) {
        return {
          decision: 'deny',
          category: 'preload-env-guard',
          reason: 'Autoresearch eval-guard: preload environment variables (NODE_OPTIONS/LD_PRELOAD/DYLD_*) are forbidden with node or canonical CLIs.',
        };
      }

      // Exact raw-segment verifier waiver (preserves '<' input redirects)
      if (!holdoutCmdScreen && !hasPreloadEnv && verifierSegments.some((vs) => tokensEqual(rawWords, vs))) {
        continue;
      }

      if (!holdoutCmdScreen) {
        for (const r of redirReads) results.push(checkBashRead(activeDir, cwd, r));
      }

      // Canonical CLI allowlist (only when !holdoutCmdScreen and zero preload flags/env)
      if (!holdoutCmdScreen && !hasPreloadEnv) {
        if (directCli) {
          results.push(handleCanonicalCli(activeDir, cwd, manifest, directCli, words.slice(1)));
          continue;
        }
        if (nodeInfo.isNode && nodeCli) {
          if (!nodeInfo.safeForCanonical) {
            return {
              decision: 'deny',
              category: 'preload-flag-guard',
              reason: `Autoresearch eval-guard: preload/eval flags on node cannot be combined with canonical CLI '${nodeCli}'.`,
            };
          }
          results.push(handleCanonicalCli(activeDir, cwd, manifest, nodeCli, words.slice(nodeInfo.scriptIdx + 1)));
          continue;
        }
      }

      if (holdoutCmdScreen) {
        if (EXFIL_COPY_EXES.has(exe) || WRITE_EXES.has(exe)) {
          return {
            decision: 'deny',
            category: 'holdout-cmd-exfil-guard',
            reason: `Autoresearch eval-guard: command '${exe}' is forbidden inside --holdout-cmd.`,
          };
        }
        const inPlaceFlag = (exe === 'perl' || exe === 'ruby' || exe === 'sed') &&
          args.some((a) => a === '--in-place' || a.startsWith('--in-place=') || /^-[^-]*i/.test(a));
        let hasRunnerInlineFlag = false;
        if (INTERPRETER_EXES.has(exe) || exe === 'sh' || exe === 'bash') {
          for (const a of args) {
            if (a === '--') break;
            if (!a.startsWith('-')) break;
            if (
              a === '-e' || a === '-c' || a === '-p' ||
              a === '--eval' || a === '--print' || a === '--command' ||
              /^-[^-]*[ecp]/.test(a)
            ) {
              hasRunnerInlineFlag = true;
              break;
            }
          }
        }
        if (nodeInfo.inlineCodes.length > 0 || nodeInfo.preloadArgs.length > 0 || hasRunnerInlineFlag || inPlaceFlag) {
          return {
            decision: 'deny',
            category: 'holdout-cmd-exfil-guard',
            reason: `Autoresearch eval-guard: inline/preload/in-place flags on '${exe}' are forbidden inside --holdout-cmd.`,
          };
        }
        if (
          CLEAN_RUNNER_EXES.has(exe) ||
          ((words[0].startsWith('./') || words[0].startsWith('/')) &&
            !EXPLICIT_READ_EXES.has(exe) && !PATTERN_TOOLS.has(exe) && exe !== 'sed' && exe !== 'git')
        ) {
          // Clean evaluation runner (e.g. node eval_r15.mjs --holdout, python3 eval/holdout_eval.py holdout/sealed.json)
          continue;
        }
      }

      if (WRITE_EXES.has(exe)) {
        const optsWithVal = exe === 'truncate' ? new Set(['-s', '--size', '-r', '--reference']) : new Set();
        for (const p of positionalArgs(args, optsWithVal).pos) {
          results.push(checkBashWrite(activeDir, cwd, p));
        }
        continue;
      }

      if (COPY_EXES.has(exe)) {
        let targetDir = null;
        const optsWithVal = new Set(['-t', '--target-directory', '-S', '--suffix']);
        for (let i = 0; i < args.length; i++) {
          if ((args[i] === '-t' || args[i] === '--target-directory') && args[i + 1]) {
            targetDir = args[i + 1];
          } else if (args[i].startsWith('--target-directory=')) {
            targetDir = args[i].slice('--target-directory='.length);
          }
        }
        const { pos } = positionalArgs(args, optsWithVal);
        if (targetDir) {
          results.push(checkBashWrite(activeDir, cwd, targetDir));
          for (const src of pos) {
            results.push(checkBashRead(activeDir, cwd, src));
            if (exe === 'mv') results.push(checkBashWrite(activeDir, cwd, src));
            results.push(checkBashWrite(activeDir, cwd, path.join(targetDir, path.basename(src))));
          }
        } else if (pos.length >= 2) {
          const dest = pos[pos.length - 1];
          results.push(checkBashWrite(activeDir, cwd, dest));
          for (const src of pos.slice(0, -1)) {
            results.push(checkBashRead(activeDir, cwd, src));
            if (exe === 'mv') results.push(checkBashWrite(activeDir, cwd, src));
            if (dest.endsWith('/') || (fs.existsSync(path.resolve(cwd, dest)) && fs.statSync(path.resolve(cwd, dest)).isDirectory())) {
              results.push(checkBashWrite(activeDir, cwd, path.join(dest, path.basename(src))));
            }
          }
        }
        continue;
      }

      if (exe === 'dd') {
        for (const arg of args) {
          if (arg.startsWith('of=')) results.push(checkBashWrite(activeDir, cwd, arg.slice(3)));
          if (arg.startsWith('if=')) results.push(checkBashRead(activeDir, cwd, arg.slice(3)));
        }
        continue;
      }

      if (PATTERN_TOOLS.has(exe) || exe === 'sed') {
        results.push(handlePatternTool(activeDir, cwd, exe, args));
        continue;
      }

      if (exe === 'git') {
        results.push(handleGit(activeDir, cwd, words, manifest));
        continue;
      }

      if (exe === 'curl' || exe === 'wget') {
        results.push(checkCurlWget(activeDir, cwd, args));
        continue;
      }

      if (EXPLICIT_READ_EXES.has(exe)) {
        const { pos } = positionalArgs(args);
        for (const p of pos) results.push(checkBashRead(activeDir, cwd, p));
        continue;
      }

      if (INTERPRETER_EXES.has(exe)) {
        const inPlace = (exe === 'perl' || exe === 'ruby') && args.some((a) => /^-[^-]*i/.test(a));
        if (nodeInfo.isNode) {
          for (const pa of nodeInfo.preloadArgs) results.push(checkBashRead(activeDir, cwd, pa));
          for (const code of nodeInfo.inlineCodes) results.push(checkInlineScript(activeDir, cwd, code));
          const rest = nodeInfo.scriptIdx >= 0 ? words.slice(nodeInfo.scriptIdx) : [];
          const restPos = positionalArgs(rest).pos;
          if (hasPrivilegedRsiSubcommand(restPos)) {
            results.push({
              decision: 'ask',
              category: 'privileged-rsi-subcommand',
              reason: "Autoresearch RSI eval-guard: 'amend apply' / 'sync-incumbent' requires operator confirmation.",
            });
          }
          for (const p of restPos) {
            if (inPlace) results.push(checkBashWrite(activeDir, cwd, p));
            else if (isPathLike(p, cwd, manifest)) results.push(checkBashRead(activeDir, cwd, p));
          }
        } else {
          const inlineMatch = args.findIndex((a) => /^(-e|-c|-p|--eval(?:=.*)?|--print(?:=.*)?|--command(?:=.*)?)$/.test(a));
          if (inlineMatch >= 0) {
            const flagTok = args[inlineMatch];
            const eqIdx = flagTok.indexOf('=');
            const inlineCode = eqIdx !== -1 ? flagTok.slice(eqIdx + 1) : args[inlineMatch + 1];
            const tailStart = eqIdx !== -1 ? inlineMatch + 1 : inlineMatch + 2;
            if (inlineCode) results.push(checkInlineScript(activeDir, cwd, inlineCode));
            const tailPos = positionalArgs(args.slice(tailStart)).pos;
            if (hasPrivilegedRsiSubcommand(tailPos)) {
              results.push({
                decision: 'ask',
                category: 'privileged-rsi-subcommand',
                reason: "Autoresearch RSI eval-guard: 'amend apply' / 'sync-incumbent' requires operator confirmation.",
              });
            }
            for (const p of tailPos) {
              if (inPlace) results.push(checkBashWrite(activeDir, cwd, p));
              else if (isPathLike(p, cwd, manifest)) results.push(checkBashRead(activeDir, cwd, p));
            }
          } else {
            const allPos = positionalArgs(args).pos;
            if (hasPrivilegedRsiSubcommand(allPos)) {
              results.push({
                decision: 'ask',
                category: 'privileged-rsi-subcommand',
                reason: "Autoresearch RSI eval-guard: 'amend apply' / 'sync-incumbent' requires operator confirmation.",
              });
            }
            for (const p of allPos) {
              if (inPlace) results.push(checkBashWrite(activeDir, cwd, p));
              else if (isPathLike(p, cwd, manifest)) results.push(checkBashRead(activeDir, cwd, p));
            }
          }
        }
        continue;
      }

      // Generic executables: check redirects (done above) + privileged subcommands + path-like / holdout-matching operands.
      const genericPos = positionalArgs(args).pos;
      if (hasPrivilegedRsiSubcommand(genericPos)) {
        results.push({
          decision: 'ask',
          category: 'privileged-rsi-subcommand',
          reason: "Autoresearch RSI eval-guard: 'amend apply' / 'sync-incumbent' requires operator confirmation.",
        });
      }
      for (const p of genericPos) {
        if (isPathLike(p, cwd, manifest)) {
          results.push(checkBashRead(activeDir, cwd, p));
        }
      }
    }

    return worstDecision(results);
  }

  return evaluateBashCommand;
}

module.exports = {
  createBashEvaluator,
  stripRedirects,
  positionalArgs,
};
