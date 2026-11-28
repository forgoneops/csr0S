#!/usr/bin/env bash
# Put the package built by tools/package-linux.sh on your own server, so the app's Updates card can find it.
# Writes dist/latest.json with the package address and copies both files to the server folder that is served over your tailnet.
# Needs ~/.config/caesaros/instances.env (outside the repo) with CAESAROS_VPS=<user@host> and CAESAROS_UPDATE_BASE=<https address of that folder>.
# Usage: tools/publish-update.sh            (build the package first: tools/package-linux.sh)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "${CAESAROS_ENV:-$HOME/.config/caesaros/instances.env}" ] && . "${CAESAROS_ENV:-$HOME/.config/caesaros/instances.env}"
DEST="${CAESAROS_VPS:?set CAESAROS_VPS in ~/.config/caesaros/instances.env}"; BASE="${CAESAROS_UPDATE_BASE:?set CAESAROS_UPDATE_BASE (the https address of the served folder)}"
PKG="$ROOT/dist/caesaros-linux-x64.tar.gz"; FEED="$ROOT/dist/latest.json"
[ -f "$PKG" ] && [ -f "$FEED" ] || { echo "build the package first: tools/package-linux.sh"; exit 2; }
OUT="$(mktemp -d)"; trap 'rm -rf "$OUT"' EXIT
bun -e 'const f=JSON.parse(await Bun.file(process.argv[1]).text()); f.url=process.argv[2].replace(/\/$/,"")+"/"+f.file; await Bun.write(process.argv[3], JSON.stringify(f)+"\n");' "$FEED" "$BASE" "$OUT/latest.json"
# the package first, the feed last: a client never reads a feed that points at a file that is not there yet
scp -q -o BatchMode=yes "$PKG" "$DEST:caesaros-updates/.caesaros-linux-x64.tar.gz.part" && ssh -o BatchMode=yes "$DEST" 'mv ~/caesaros-updates/.caesaros-linux-x64.tar.gz.part ~/caesaros-updates/caesaros-linux-x64.tar.gz'
scp -q -o BatchMode=yes "$OUT/latest.json" "$DEST:caesaros-updates/.latest.json.part" && ssh -o BatchMode=yes "$DEST" 'mv ~/caesaros-updates/.latest.json.part ~/caesaros-updates/latest.json'
echo "published $(bun -e 'console.log(JSON.parse(await Bun.file(process.argv[1]).text()).version)' "$OUT/latest.json") to $BASE"
