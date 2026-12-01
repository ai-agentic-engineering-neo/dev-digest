#!/usr/bin/env bash
# Builds a tiny git repo in the current dir: base commit on main (also origin/main), the change as a
# commit on `feature`, plus this repo's .claude/skills so reviewers and pr-self-review scripts exist.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
skills="$(cd "$here/../../.." && pwd)"
g() { git -c user.name=eval -c user.email=eval@example.test "$@"; }
g init -q -b main
cp -R "$here/files/base/." .
mkdir -p .claude/skills
tar -C "$skills" --exclude='*-workspace' --exclude='results' -cf - . | tar -C .claude/skills -xf -
printf '.claude/pr-self-review/\nnode_modules/\n' > .gitignore
g add -A && g commit -qm base
g update-ref refs/remotes/origin/main main
g checkout -qb feature
cp -R "$here/files/change/." .
g add -A && g commit -qm "feature change"
