#!/usr/bin/env bash
# Prints a hash of the exact state under review: HEAD + all tracked changes + untracked file contents.
# A report is valid only while this value is unchanged.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
{
  git rev-parse HEAD
  git diff HEAD
  git ls-files --others --exclude-standard -z | xargs -0 shasum 2>/dev/null || true
} | shasum | cut -d' ' -f1
