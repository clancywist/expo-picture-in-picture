#!/bin/bash
# Tire la trace autoritative depuis le device. Elle est écrite dans le conteneur de l'app, donc
# elle survit à la perte du réseau et à une app bloquée — c'est tout l'intérêt du canal fichier.
#
# Usage : tools/pull-trace.sh [suffixe]
#   PIP_DEVICE  identifiant du device (défaut : le seul device connecté)
#   PIP_BUNDLE  bundle identifier de l'app (défaut : celui de l'app d'exemple)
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
  echo "aucun device connecté, ou plusieurs : poser PIP_DEVICE=<identifiant>" >&2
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

echo "$DEST ($(wc -l < "$DEST" | tr -d ' ') lignes)"
node "$(dirname "$0")/analyse-trace.js" "$DEST"
