#!/usr/bin/env bash
# Emit the change-stat line that opens every pull request description.
#
#   > 🧠 **Logic:** +897 / −243 (23 files) · 🧪 **Tests:** +943 / −2 (8 files) · 📚 **Docs:** +0 / −0 (0 files)
#
# Usage: change-stats.sh [base-ref]      (default: origin/main)
#
# Note the characters: U+2212 MINUS SIGN (not a hyphen) and U+00B7 MIDDLE DOT.
set -euo pipefail

BASE="${1:-origin/main}"

git diff --numstat "${BASE}...HEAD" | awk '
{
  add = ($1 == "-") ? 0 : $1
  del = ($2 == "-") ? 0 : $2
  path = $3
  for (i = 4; i <= NF; i++) path = path " " $i

  # The agent definition is behavior, not documentation, even when it is Markdown.
  if (path ~ /^agent\//)
    cat = "logic"
  else if (path ~ /(\.test\.|\.spec\.|__tests__\/|__mocks__\/|(^|\/)e2e\/|\/test\/|vitest\.config|playwright\.config)/)
    cat = "tests"
  else if (path ~ /(\.md$|\.mdx$|^docs\/|LICENSE)/)
    cat = "docs"
  else
    cat = "logic"

  a[cat] += add; d[cat] += del; n[cat] += 1
}
END {
  printf "> 🧠 **Logic:** +%d / \342\210\222%d (%d files) \302\267 🧪 **Tests:** +%d / \342\210\222%d (%d files) \302\267 📚 **Docs:** +%d / \342\210\222%d (%d files)\n",
    a["logic"]+0, d["logic"]+0, n["logic"]+0,
    a["tests"]+0, d["tests"]+0, n["tests"]+0,
    a["docs"]+0,  d["docs"]+0,  n["docs"]+0
}'
