#!/bin/bash
# Builds groups in parallel: all.sh "a b c" "d e f" …   (run through heavy-gate: ~1.2 GB per group)
export NODE_OPTIONS=--max-old-space-size=2500
for g in "$@"; do node scripts/assets/build.mjs $g 2>&1 | grep -v prune & done; wait
