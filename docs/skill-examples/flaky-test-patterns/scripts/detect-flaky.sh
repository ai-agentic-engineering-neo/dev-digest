#!/bin/sh
# Example executable that ships with the skill archive.
# DevDigest's importer lists this file as "skipped — executable" and never reads,
# stores or runs it: skills are text only.
grep -rn "setTimeout\|Math.random" "${1:-.}" --include='*.test.ts'
