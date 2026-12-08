#!/bin/sh
# Removes agents-brief: puts the layout's previous agents mod back, removes the mod link and
# the hook entries. Files are restored byte for byte when nothing else changed in them.
set -eu
cd "$(dirname "$0")"
node scripts/hooks.mjs uninstall "$@"
node scripts/mod.mjs uninstall
