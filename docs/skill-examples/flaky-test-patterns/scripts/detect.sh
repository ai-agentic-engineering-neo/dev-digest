#!/usr/bin/env sh
# Lists test lines that often cause flakiness (real sleeps, wall clock, randomness).
#
# This file is part of the example ON PURPOSE: skill import takes markdown only, so
# the import preview must list it under "Ignored files". DevDigest never extracts
# or executes it. It is read-only: it only runs grep.
#
#   sh detect.sh [directory]

grep -rnE 'setTimeout|sleep\(|Date\.now\(\)|new Date\(\)|Math\.random\(\)' \
  --include='*.test.ts' --include='*.test.tsx' \
  --exclude-dir=node_modules \
  -- "${1:-.}" || echo 'no matches'
