#!/bin/sh
# Installs agents-brief: the Herdr mod (linked, shown in the active layout's "agents" block)
# and the reporter hooks for Claude Code, Codex and agy. Safe to run again.
# Pass agent names to limit the hooks: ./install.sh claude agy
set -eu
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "agents-brief: Node 22 or newer is needed" >&2; exit 1; }
command -v herdr-app >/dev/null || { echo "agents-brief: herdr-app is not on PATH" >&2; exit 1; }
node scripts/mod.mjs install
node scripts/hooks.mjs install "$@"
