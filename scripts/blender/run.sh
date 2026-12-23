#!/bin/sh
# scripts/blender/run.sh <name> [args…]   runs scripts/blender/<name>.py headless through the memory gate.
# Output: .assets-raw/blender/<name>.glb. Queue time counts: call it in the background.
cd "$(dirname "$0")/../.." || exit 1
n=$1; shift
exec "$HOME/.claude/bin/heavy-gate" -l "blender-$n" -- "${BLENDER:-blender}" -b --factory-startup --python-exit-code 1 -P "scripts/blender/$n.py" -- "$@"
