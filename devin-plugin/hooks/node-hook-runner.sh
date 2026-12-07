#!/usr/bin/env bash
# Run Devin hook scripts with a Node binary even when GUI launches omit it from PATH.
# Fails open with `{}` so a missing runtime never blocks a session.

find_node() {
  if command -v node >/dev/null 2>&1; then
    command -v node
    return 0
  fi
  for candidate in /opt/homebrew/bin/node /usr/local/bin/node; do
    if [[ -x "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  local newest
  newest="$(ls -d "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null \
    | awk -F'/versions/node/' '{v=$2; sub(/\/bin\/node$/, "", v); gsub(/^v/, "", v); split(v,p,"."); printf "%010d%010d%010d %s\n", p[1]+0, p[2]+0, p[3]+0, $0}' \
    | sort -n | tail -1 | cut -d' ' -f2-)"
  if [[ -n "$newest" && -x "$newest" ]]; then
    printf '%s\n' "$newest"
    return 0
  fi
  return 1
}

NODE_BIN="$(find_node)" || {
  printf '{}'
  exit 0
}

# The hook process inherits DEVIN_PROJECT_DIR, HOME, PATH, TMPDIR/TEMP/TMP, and
# every AR_* variable from Devin. No shell profile is loaded, keeping stdout JSON-only.
exec "$NODE_BIN" "$@"
