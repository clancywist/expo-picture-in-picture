#!/bin/bash
# Pulls the authoritative trace off the device. It is written inside the app container, so it survives
# losing the network and survives a hung app — which is the whole point of the file channel.
#
# Usage: tools/pull-trace.sh [suffix]
#   PIP_DEVICE  device identifier (default: the only connected device)
#   PIP_BUNDLE  bundle identifier of the app (default: the example app's)
set -euo pipefail

BUNDLE=${PIP_BUNDLE:-com.clancywist.expopictureinpicture}
OUT=${PIP_TRACES:-traces}
SUFFIX=${1:-$(date +%H%M%S)}

if [ -z "${PIP_DEVICE:-}" ]; then
  PIP_DEVICE=$(xcrun devicectl list devices --quiet --json-output /dev/stdout \
    | /usr/bin/python3 -c '
import json, sys
devices = json.load(sys.stdin)["result"]["devices"]
usable = [d["identifier"] for d in devices
          if d["connectionProperties"].get("tunnelState") == "connected"]
print(usable[0] if len(usable) == 1 else "")')
fi

if [ -z "$PIP_DEVICE" ]; then
  echo "no connected device, or more than one: set PIP_DEVICE=<identifier>" >&2
  xcrun devicectl list devices >&2
  exit 1
fi

mkdir -p "$OUT"
DEST="$OUT/trace-$SUFFIX.log"

xcrun devicectl device copy from \
  --device "$PIP_DEVICE" \
  --domain-type appDataContainer \
  --domain-identifier "$BUNDLE" \
  --source Documents/trace.log \
  --destination "$DEST" \
  --quiet

echo "$DEST ($(wc -l < "$DEST" | tr -d ' ') lines)"
node "$(dirname "$0")/analyse-trace.js" "$DEST"
