#!/usr/bin/env bash
# Autoresearch installer — supports Claude Code, OpenCode, OpenAI Codex, pi, Muse, Devin, and DeepSeek Harness (DSH), local or global.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

TOOL=""
LOCATION=""
CONFIG_DIR=""
FORCE=0

cancelled() { printf "\nInstallation cancelled\n"; exit 0; }
trap cancelled INT

usage() {
  cat <<'EOF'
Usage: ./scripts/install.sh [options]

Options:
  --claude            Install for Claude Code
  --opencode          Install for OpenCode
  --codex             Install for OpenAI Codex
  --pi                Install for pi (coding agent)
  --muse              Install for Muse
  --devin             Install for Devin (CLI / Desktop)
  --dsh               Install for DeepSeek Harness (DSH)
  -g, --global        Install globally
  -l, --local         Install in the current project
  -c, --config-dir    Override the global config directory
  --force             Replace existing files without prompting
  -h, --help          Show this help message

Examples:
  ./scripts/install.sh                          # interactive
  ./scripts/install.sh --claude --global
  ./scripts/install.sh --opencode --local
  ./scripts/install.sh --codex --global
  ./scripts/install.sh --pi --global
  ./scripts/install.sh --muse --global
  ./scripts/install.sh --devin --global
  ./scripts/install.sh --dsh --global
EOF
}

expand_path() {
  local raw="$1"
  if [[ "$raw" == ~* ]]; then
    printf '%s\n' "${raw/#\~/$HOME}"
  else
    printf '%s\n' "$raw"
  fi
}

is_interactive() { [[ -t 0 && -t 1 ]]; }

die() { printf 'Error: %s\n' "$1" >&2; exit 1; }

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --claude)
        if [[ -n "$TOOL" && "$TOOL" != "claude" ]]; then die "choose only one tool"; fi
        TOOL="claude" ;;
      --opencode)
        if [[ -n "$TOOL" && "$TOOL" != "opencode" ]]; then die "choose only one tool"; fi
        TOOL="opencode" ;;
      --codex)
        if [[ -n "$TOOL" && "$TOOL" != "codex" ]]; then die "choose only one tool"; fi
        TOOL="codex" ;;
      --pi)
        if [[ -n "$TOOL" && "$TOOL" != "pi" ]]; then die "choose only one tool"; fi
        TOOL="pi" ;;
      --muse)
        if [[ -n "$TOOL" && "$TOOL" != "muse" ]]; then die "choose only one tool"; fi
        TOOL="muse" ;;
      --devin)
        if [[ -n "$TOOL" && "$TOOL" != "devin" ]]; then die "choose only one tool"; fi
        TOOL="devin" ;;
      --dsh)
        if [[ -n "$TOOL" && "$TOOL" != "dsh" ]]; then die "choose only one tool"; fi
        TOOL="dsh" ;;
      -g|--global)
        if [[ -n "$LOCATION" && "$LOCATION" != "global" ]]; then die "choose --global or --local"; fi
        LOCATION="global" ;;
      -l|--local)
        if [[ -n "$LOCATION" && "$LOCATION" != "local" ]]; then die "choose --global or --local"; fi
        LOCATION="local" ;;
      -c|--config-dir)
        shift
        if [[ $# -eq 0 ]]; then die "--config-dir requires a path"; fi
        CONFIG_DIR="$(expand_path "$1")" ;;
      --config-dir=*)
        CONFIG_DIR="$(expand_path "${1#*=}")"
        if [[ -z "$CONFIG_DIR" ]]; then die "--config-dir requires a path"; fi ;;
      --force) FORCE=1 ;;
      -h|--help) usage; exit 0 ;;
      *) die "unknown argument: $1" ;;
    esac
    shift
  done
  if [[ -n "$CONFIG_DIR" && "$LOCATION" == "local" ]]; then
    die "--config-dir can only be used with --global"
  fi
}

get_global_dir() {
  local tool="$1"
  if [[ -n "$CONFIG_DIR" ]]; then printf '%s\n' "$CONFIG_DIR"; return; fi
  case "$tool" in
    claude)
      if [[ -n "${CLAUDE_CONFIG_DIR:-}" ]]; then
        expand_path "$CLAUDE_CONFIG_DIR"
      else
        printf '%s\n' "$HOME/.claude"
      fi ;;
    opencode)
      if [[ -n "${OPENCODE_CONFIG_DIR:-}" ]]; then expand_path "$OPENCODE_CONFIG_DIR"
      elif [[ -n "${OPENCODE_CONFIG:-}" ]]; then dirname "$(expand_path "$OPENCODE_CONFIG")"
      elif [[ -n "${XDG_CONFIG_HOME:-}" ]]; then printf '%s\n' "$(expand_path "$XDG_CONFIG_HOME")/opencode"
      else printf '%s\n' "$HOME/.config/opencode"; fi ;;
    codex)
      if [[ -n "${CODEX_HOME:-}" ]]; then expand_path "$CODEX_HOME"
      else printf '%s\n' "$HOME/.codex"; fi ;;
    pi)
      if [[ -n "${PI_CODING_AGENT_DIR:-}" ]]; then expand_path "$PI_CODING_AGENT_DIR"
      else printf '%s\n' "$HOME/.pi/agent"; fi ;;
    muse)
      if [[ -n "${MUSE_CONFIG_DIR:-}" ]]; then expand_path "$MUSE_CONFIG_DIR"
      elif [[ -n "${XDG_CONFIG_HOME:-}" ]]; then printf '%s\n' "$(expand_path "$XDG_CONFIG_HOME")/muse"
      else printf '%s\n' "$HOME/.config/muse"; fi ;;
    devin)
      if [[ -n "${DEVIN_CONFIG_DIR:-}" ]]; then expand_path "$DEVIN_CONFIG_DIR"
      elif [[ -n "${XDG_CONFIG_HOME:-}" ]]; then printf '%s\n' "$(expand_path "$XDG_CONFIG_HOME")/devin"
      else printf '%s\n' "$HOME/.config/devin"; fi ;;
    dsh)
      if [[ -n "${DSH_HOME:-}" ]]; then expand_path "$DSH_HOME"
      else printf '%s\n' "$HOME/.dsh"; fi ;;
  esac
}

get_target_dir() {
  local tool="$1" location="$2"
  if [[ "$location" == "local" ]]; then
    case "$tool" in
      claude) printf '%s\n' "$PWD/.claude" ;;
      opencode) printf '%s\n' "$PWD/.opencode" ;;
      codex) printf '%s\n' "$PWD/.codex" ;;
      pi) printf '%s\n' "$PWD/.pi" ;;
      muse) printf '%s\n' "$PWD/.agents" ;;
      devin) printf '%s\n' "$PWD/.devin" ;;
      dsh) printf '%s\n' "$PWD/.dsh" ;;
    esac
    return
  fi
  get_global_dir "$tool"
}

prompt_tool() {
  local answer
  printf 'Select the tool to install:\n  1) Claude Code\n  2) OpenCode\n  3) OpenAI Codex\n  4) pi (coding agent)\n  5) Muse\n  6) Devin (CLI / Desktop)\n  7) DeepSeek Harness (DSH)\nChoice [1]: '
  read -r answer || cancelled
  case "${answer:-1}" in
    1) TOOL="claude" ;;
    2) TOOL="opencode" ;;
    3) TOOL="codex" ;;
    4) TOOL="pi" ;;
    5) TOOL="muse" ;;
    6) TOOL="devin" ;;
    7) TOOL="dsh" ;;
    *) die "invalid selection: $answer" ;;
  esac
}

prompt_location() {
  local global_dir answer local_dir
  global_dir="$(get_global_dir "$TOOL")"
  case "$TOOL" in claude) local_dir="$PWD/.claude" ;; opencode) local_dir="$PWD/.opencode" ;; codex) local_dir="$PWD/.codex" ;; pi) local_dir="$PWD/.pi" ;; muse) local_dir="$PWD/.agents" ;; devin) local_dir="$PWD/.devin" ;; dsh) local_dir="$PWD/.dsh" ;; esac
  printf 'Install location:\n  1) Global (%s)\n  2) Local  (%s)\nChoice [1]: ' "$global_dir" "$local_dir"
  read -r answer || cancelled
  case "${answer:-1}" in
    1) LOCATION="global" ;;
    2) LOCATION="local" ;;
    *) die "invalid selection: $answer" ;;
  esac
}

ensure_context() {
  if [[ -z "$TOOL" ]]; then
    if is_interactive; then prompt_tool; else TOOL="claude"; fi
  fi
  if [[ -z "$LOCATION" ]]; then
    if is_interactive; then prompt_location; else LOCATION="global"; fi
  fi
}

sync_dir() {
  local src="$1" dst="$2" parent stage backup=""
  [[ -n "$dst" && "$dst" =~ ^/.{3,}/.{1,}/.{1,} ]] || die "sync_dir: refusing unsafe destination path: ${dst:-<empty>}"
  parent="$(dirname "$dst")"
  mkdir -p "$parent"
  stage="$(mktemp -d "$parent/.autoresearch-stage-XXXXXX")"
  if ! cp -R "$src/." "$stage/"; then
    rm -rf "$stage"
    die "sync_dir: failed staging $src"
  fi
  if [[ -e "$dst" || -L "$dst" ]]; then
    backup="$parent/.autoresearch-bak-$$"
    rm -rf "$backup"
    mv "$dst" "$backup"
  fi
  if ! mv "$stage" "$dst"; then
    rm -rf "$stage"
    [[ -n "$backup" && -e "$backup" ]] && mv "$backup" "$dst"
    die "sync_dir: failed placing $dst"
  fi
  [[ -n "$backup" && -e "$backup" ]] && rm -rf "$backup"
  return 0
}
sync_file() { mkdir -p "$(dirname "$2")"; cp "$1" "$2"; }

confirm_overwrite() {
  local target_root="$1" existing
  if [[ "$TOOL" == "pi" ]]; then
    existing="$target_root/extensions/autoresearch-pi"
  elif [[ "$TOOL" == "dsh" && ! -d "$target_root/skills/autoresearch" && ! -L "$target_root/skills/autoresearch" && -d "$target_root/plugins/dsh-autoresearch-guard" ]]; then
    existing="$target_root/plugins/dsh-autoresearch-guard"
  else
    existing="$target_root/skills/autoresearch"
  fi
  if [[ $FORCE -eq 1 ]]; then return 0; fi
  if [[ ! -d "$existing" && ! -L "$existing" ]]; then return 0; fi
  if ! is_interactive; then return 0; fi
  local answer
  printf 'Existing autoresearch files found in %s. Replace? [Y/n]: ' "$target_root"
  read -r answer || cancelled
  case "${answer:-Y}" in
    [yY]|[yY][eE][sS]|'') ;;
    *) printf 'Skipped.\n'; exit 0 ;;
  esac
}

install_claude() {
  local t="$1" hooks_file
  hooks_file="$t/settings.json"
  if [[ -f "$hooks_file" ]]; then
    node - "$hooks_file" <<'NODE'
const fs = require('fs');
const file = process.argv[2];
let settings;
try {
  settings = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch {
  console.error('Refusing to overwrite unreadable or malformed Claude settings.');
  process.exit(1);
}
if (!settings || Array.isArray(settings) || typeof settings !== 'object' ||
    (settings.hooks !== undefined && (!settings.hooks || Array.isArray(settings.hooks) || typeof settings.hooks !== 'object'))) {
  console.error('Refusing to overwrite malformed Claude settings.');
  process.exit(1);
}
NODE
  fi
  mkdir -p "$t/skills" "$t/commands" "$t/hooks"
  sync_dir "$REPO_ROOT/.claude/skills/autoresearch" "$t/skills/autoresearch"
  if [[ -d "$REPO_ROOT/.claude/commands/autoresearch" ]]; then
    sync_dir "$REPO_ROOT/.claude/commands/autoresearch" "$t/commands/autoresearch"
  fi
  if [[ -f "$REPO_ROOT/.claude/commands/autoresearch.md" ]]; then
    sync_file "$REPO_ROOT/.claude/commands/autoresearch.md" "$t/commands/autoresearch.md"
  fi
  sync_dir "$REPO_ROOT/.claude/hooks/autoresearch" "$t/hooks/autoresearch"
  node - "$hooks_file" "$t/hooks/autoresearch" <<'NODE'
const fs = require('fs');
const path = require('path');
const configuredFile = process.argv[2];
const file = fs.existsSync(configuredFile) ? fs.realpathSync(configuredFile) : configuredFile;
const root = process.argv[3];
let settings = {};
if (fs.existsSync(file)) {
  try {
    settings = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    console.error('Refusing to overwrite unreadable or malformed Claude settings.');
    process.exit(1);
  }
  if (!settings || Array.isArray(settings) || typeof settings !== 'object') {
    console.error('Refusing to overwrite malformed Claude settings.');
    process.exit(1);
  }
}
const command = (name) => `bash "${root}/node-hook-runner.sh" "${root}/${name}"`;
if (settings.hooks !== undefined && (!settings.hooks || Array.isArray(settings.hooks) || typeof settings.hooks !== 'object')) {
  console.error('Refusing to overwrite malformed Claude hook settings.');
  process.exit(1);
}
settings.hooks = settings.hooks || {};
const merge = (event, registrations) => {
  const existing = Array.isArray(settings.hooks[event]) ? settings.hooks[event] : [];
  const filtered = existing.flatMap((group) => {
    if (!group || !Array.isArray(group.hooks)) return [group];
    const hooks = group.hooks.filter((hook) => !JSON.stringify(hook).replace(/\\\\/g, '/').includes('/hooks/autoresearch/'));
    return hooks.length > 0 ? [{ ...group, hooks }] : [];
  });
  settings.hooks[event] = [...filtered, ...registrations];
};
merge('PreToolUse', [{
  matcher: 'Write|Bash|Glob|Grep|Read|Edit',
  hooks: [
    { type: 'command', command: command('scout-block.cjs'), timeout: 10 },
    { type: 'command', command: command('privacy-block.cjs'), timeout: 10 },
    { type: 'command', command: command('dangerous-cmd-block.cjs'), timeout: 10 },
    { type: 'command', command: command('eval-guard.cjs'), timeout: 10 }
  ]
}, {
  matcher: 'Skill',
  hooks: [{ type: 'command', command: command('run-marker.cjs'), timeout: 10 }]
}]);
merge('UserPromptSubmit', [{ hooks: [
  { type: 'command', command: command('iteration-context.cjs'), timeout: 10 },
  { type: 'command', command: command('dev-rules-reminder.cjs'), timeout: 10 },
  { type: 'command', command: command('simplify-gate.cjs'), timeout: 30 }
] }]);
merge('SubagentStart', [{ hooks: [{ type: 'command', command: command('subagent-context.cjs'), timeout: 10 }] }]);
merge('SessionStart', [{ hooks: [{ type: 'command', command: command('session-init.cjs'), timeout: 15 }] }]);
merge('SessionEnd', [{ hooks: [{ type: 'command', command: command('stop-notify.cjs'), timeout: 15 }] }]);
const temporary = `${file}.autoresearch-${process.pid}.tmp`;
try {
  const mode = fs.existsSync(file) ? fs.statSync(file).mode & 0o777 : 0o600;
  fs.writeFileSync(temporary, JSON.stringify(settings, null, 2) + '\n', { mode });
  fs.renameSync(temporary, file);
} catch (error) {
  try { fs.unlinkSync(temporary); } catch {}
  throw error;
}
NODE
}

install_opencode() {
  local t="$1" src
  mkdir -p "$t/skills" "$t/commands" "$t/agents"
  sync_dir "$REPO_ROOT/.opencode/skills/autoresearch" "$t/skills/autoresearch"
  for src in "$REPO_ROOT"/.opencode/commands/autoresearch*.md; do
    if [[ -f "$src" ]]; then
      sync_file "$src" "$t/commands/$(basename "$src")"
    fi
  done
  sync_file "$REPO_ROOT/.opencode/agents/docs-manager.md" "$t/agents/docs-manager.md"
}

install_codex() {
  local t="$1" hooks_file hook_root agent_toml
  hooks_file="$t/hooks.json"
  hook_root="$t/hooks/autoresearch"
  if [[ -f "$hooks_file" ]]; then
    node - "$hooks_file" <<'NODE'
const fs = require('fs');
const file = process.argv[2];
let doc;
try {
  doc = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch {
  console.error('Refusing to overwrite unreadable or malformed Codex hooks.json.');
  process.exit(1);
}
if (!doc || Array.isArray(doc) || typeof doc !== 'object' ||
    (doc.hooks !== undefined && (!doc.hooks || Array.isArray(doc.hooks) || typeof doc.hooks !== 'object'))) {
  console.error('Refusing to overwrite malformed Codex hooks.json.');
  process.exit(1);
}
NODE
  fi

  mkdir -p "$t/skills" "$t/agents" "$t/hooks"
  sync_dir "$REPO_ROOT/.agents/skills/autoresearch" "$t/skills/autoresearch"
  for agent_toml in "$REPO_ROOT"/plugins/autoresearch/agents/autoresearch-*.toml; do
    [[ -f "$agent_toml" ]] && sync_file "$agent_toml" "$t/agents/$(basename "$agent_toml")"
  done
  sync_dir "$REPO_ROOT/plugins/autoresearch/hooks" "$hook_root"
  chmod +x "$hook_root/node-hook-runner.sh" 2>/dev/null || true

  node - "$hooks_file" "$hook_root" <<'NODE'
const fs = require('fs');
const path = require('path');
const configuredFile = process.argv[2];
const file = fs.existsSync(configuredFile) ? fs.realpathSync(configuredFile) : configuredFile;
const root = process.argv[3];

let document = {};
if (fs.existsSync(file)) {
  try {
    document = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    console.error('Refusing to overwrite unreadable or malformed Codex hooks.json.');
    process.exit(1);
  }
  if (!document || Array.isArray(document) || typeof document !== 'object') {
    console.error('Refusing to overwrite malformed Codex hooks.json.');
    process.exit(1);
  }
}
if (document.hooks !== undefined && (!document.hooks || Array.isArray(document.hooks) || typeof document.hooks !== 'object')) {
  console.error('Refusing to overwrite malformed Codex hook settings.');
  process.exit(1);
}
document.hooks = document.hooks || {};

const command = (name) => `bash "${root}/node-hook-runner.sh" "${root}/${name}"`;
const merge = (event, registrations) => {
  const existing = Array.isArray(document.hooks[event]) ? document.hooks[event] : [];
  const filtered = existing.flatMap((group) => {
    if (!group || !Array.isArray(group.hooks)) return [group];
    const hooks = group.hooks.filter((hook) => !JSON.stringify(hook).replace(/\\\\/g, '/').includes('/hooks/autoresearch/'));
    return hooks.length > 0 ? [{ ...group, hooks }] : [];
  });
  document.hooks[event] = [...filtered, ...registrations];
};

merge('PreToolUse', [
  {
    matcher: '^(Bash|bash|shell|exec_command|local_shell)$',
    hooks: [
      { type: 'command', command: command('dangerous-cmd-block.cjs'), timeout: 10 },
      { type: 'command', command: command('privacy-block.cjs'), timeout: 10 },
      { type: 'command', command: command('eval-guard.cjs'), timeout: 10 }
    ]
  },
  {
    matcher: '^(apply_patch|Write|Edit|Read|Glob|Grep|write_file|edit_file|read_file|view_file)$',
    hooks: [
      { type: 'command', command: command('privacy-block.cjs'), timeout: 10 },
      { type: 'command', command: command('eval-guard.cjs'), timeout: 10 }
    ]
  }
]);
merge('UserPromptSubmit', [
  {
    hooks: [
      { type: 'command', command: command('iteration-context.cjs'), timeout: 10 }
    ]
  }
]);
merge('SubagentStart', [
  {
    hooks: [
      { type: 'command', command: command('subagent-context.cjs'), timeout: 10 }
    ]
  }
]);

const temporary = `${file}.autoresearch-${process.pid}.tmp`;
try {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const mode = fs.existsSync(file) ? fs.statSync(file).mode & 0o777 : 0o600;
  fs.writeFileSync(temporary, JSON.stringify(document, null, 2) + '\n', { mode });
  fs.renameSync(temporary, file);
} catch (error) {
  try { fs.unlinkSync(temporary); } catch {}
  throw error;
}
NODE

  printf '\nTo enable Multi-Agent Swarm in Codex, add this to %s/config.toml:\n\n' "$t"
  cat <<'TOML'
[features]
multi_agent = true

[agents]
max_threads = 6
max_depth = 1
TOML
  printf '\nThen run /hooks in Codex CLI to review and trust the installed autoresearch hooks\n(and ensure [features] hooks = true if hooks are disabled).\n\n'
}

install_pi() {
  # pi auto-discovers extensions under <config>/extensions/<name>/index.ts.
  # We copy the whole pi-extension/ bundle (src + skills + prompts) so the
  # extension is self-contained: guardrails + skill + 14 prompt templates.
  local t="$1"
  mkdir -p "$t/extensions"
  sync_dir "$REPO_ROOT/pi-extension" "$t/extensions/autoresearch-pi"
}

install_muse() {
  local t="$1"
  # Codex installs from `npx skills` share .agents/skills; never replace one silently.
  if [[ $FORCE -ne 1 ]] && grep -qF '$autoresearch' "$t/skills/autoresearch/SKILL.md" 2>/dev/null; then
    die "$t/skills/autoresearch holds the Codex copy of autoresearch; installing Muse there would replace it. Use --global for Muse, or pass --force to replace it."
  fi
  mkdir -p "$t/skills"
  sync_dir "$REPO_ROOT/.muse/skills/autoresearch" "$t/skills/autoresearch"
}

install_devin() {
  local t="$1" hook_root
  hook_root="$t/hooks/autoresearch"
  mkdir -p "$t/skills" "$t/hooks"
  sync_dir "$REPO_ROOT/devin-plugin/skills/autoresearch" "$t/skills/autoresearch"
  sync_dir "$REPO_ROOT/devin-plugin/hooks" "$hook_root"
  chmod +x "$hook_root/node-hook-runner.sh" 2>/dev/null || true

  node - "$t" "$hook_root" "$LOCATION" <<'NODE'
const fs = require('fs');
const path = require('path');
const target = process.argv[2];
const root = process.argv[3];
const location = process.argv[4];
const isGlobal = location === 'global';
const file = isGlobal ? path.join(target, 'config.json') : path.join(target, 'hooks.v1.json');

let document = {};
if (fs.existsSync(file)) {
  try {
    document = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    console.error(`Refusing to overwrite unreadable or malformed Devin ${path.basename(file)}.`);
    process.exit(1);
  }
  if (!document || Array.isArray(document) || typeof document !== 'object') {
    console.error(`Refusing to overwrite malformed Devin ${path.basename(file)}.`);
    process.exit(1);
  }
}

if (isGlobal) {
  if (document.hooks !== undefined && (!document.hooks || Array.isArray(document.hooks) || typeof document.hooks !== 'object')) {
    console.error('Refusing to overwrite malformed Devin hook settings.');
    process.exit(1);
  }
  document.hooks = document.hooks || {};
}
const hooksObject = isGlobal ? document.hooks : document;
const command = (name) => `bash "${root}/node-hook-runner.sh" "${root}/${name}"`;

const merge = (event, registrations) => {
  const existing = Array.isArray(hooksObject[event]) ? hooksObject[event] : [];
  const filtered = existing.flatMap((group) => {
    if (!group || !Array.isArray(group.hooks)) return [group];
    const hooks = group.hooks.filter((hook) => !String(hook && hook.command || '').replace(/\\\\/g, '/').includes('/hooks/autoresearch/'));
    return hooks.length > 0 ? [{ ...group, hooks }] : [];
  });
  hooksObject[event] = [...filtered, ...registrations];
};

merge('PreToolUse', [
  {
    matcher: '^exec$',
    hooks: [
      { type: 'command', command: command('dangerous-cmd-block.cjs'), timeout: 10 },
      { type: 'command', command: command('privacy-block.cjs'), timeout: 10 },
      { type: 'command', command: command('eval-guard.cjs'), timeout: 10 }
    ]
  },
  {
    matcher: '^(read|write|edit|apply_patch|notebook_read|notebook_edit|grep|glob|find_file_by_name)$',
    hooks: [
      { type: 'command', command: command('privacy-block.cjs'), timeout: 10 },
      { type: 'command', command: command('eval-guard.cjs'), timeout: 10 }
    ]
  }
]);
merge('UserPromptSubmit', [
  {
    matcher: '',
    hooks: [
      { type: 'command', command: command('iteration-context.cjs'), timeout: 10 }
    ]
  }
]);

const temporary = `${file}.autoresearch-${process.pid}.tmp`;
try {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const mode = fs.existsSync(file) ? fs.statSync(file).mode & 0o777 : 0o600;
  fs.writeFileSync(temporary, JSON.stringify(document, null, 2) + '\n', { mode });
  fs.renameSync(temporary, file);
} catch (error) {
  try { fs.unlinkSync(temporary); } catch {}
  throw error;
}
NODE
}

install_dsh() {
  local t="$1" skill_dst plugin_dst
  skill_dst="$t/skills/autoresearch"
  plugin_dst="$t/plugins/dsh-autoresearch-guard"
  mkdir -p "$t/skills" "$plugin_dst"
  if [[ -L "$skill_dst" ]]; then
    rm -f "$skill_dst"
  fi
  sync_dir "$REPO_ROOT/dsh-plugin/skills/autoresearch" "$skill_dst"
  sync_file "$REPO_ROOT/dsh-plugin/package.json" "$plugin_dst/package.json"
  sync_file "$REPO_ROOT/dsh-plugin/cordis.patch.yml" "$plugin_dst/cordis.patch.yml"
  sync_dir "$REPO_ROOT/dsh-plugin/lib" "$plugin_dst/lib"
  printf '\nTo enable the 0-tool Cordis eval-guard in DSH, add this to your profile cordis.patch.yml:\n\n'
  cat <<'YAML'
- insert:
    - id: autoresearch-guard
      name: 'dsh-autoresearch-guard'
      config: { skill: true, guard: true }
YAML
  printf '\n'
}

main() {
  parse_args "$@"
  ensure_context
  command -v node >/dev/null 2>&1 || die "Node.js 18 or newer is required by the Autoresearch runtime"
  local node_major
  node_major="$(node -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null)" \
    || die "Node.js 18 or newer is required by the Autoresearch runtime"
  [[ "$node_major" =~ ^[0-9]+$ && "$node_major" -ge 18 ]] \
    || die "Node.js 18 or newer is required by the Autoresearch runtime"
  local target_root
  target_root="$(get_target_dir "$TOOL" "$LOCATION")"
  confirm_overwrite "$target_root"

  local label
  case "$TOOL" in claude) label="Claude Code" ;; opencode) label="OpenCode" ;; codex) label="OpenAI Codex" ;; pi) label="pi (coding agent)" ;; muse) label="Muse" ;; devin) label="Devin (CLI / Desktop)" ;; dsh) label="DeepSeek Harness (DSH)" ;; esac
  printf 'Installing Autoresearch for %s (%s)\nTarget: %s\n' "$label" "$LOCATION" "$target_root"

  case "$TOOL" in
    claude) install_claude "$target_root" ;;
    opencode) install_opencode "$target_root" ;;
    codex) install_codex "$target_root" ;;
    pi) install_pi "$target_root" ;;
    muse) install_muse "$target_root" ;;
    devin) install_devin "$target_root" ;;
    dsh) install_dsh "$target_root" ;;
  esac

  case "$TOOL" in
    codex) printf 'Done. Use $autoresearch in Codex to start.\n' ;;
    pi) printf 'Done. Run /autoresearch in pi to start. (Restart pi or run /reload if already open.)\n' ;;
    muse) printf 'Done. In Muse, ask to use the autoresearch skill to start (e.g. "autoresearch plan: ...").\n' ;;
    devin) printf 'Done. Run /autoresearch in Devin CLI or Devin Desktop to start.\n' ;;
    dsh) printf 'Done. Use autoresearch in DeepSeek Harness (DSH) to start.\n' ;;
    *) printf 'Done. Run /autoresearch to start.\n' ;;
  esac
}

main "$@"
