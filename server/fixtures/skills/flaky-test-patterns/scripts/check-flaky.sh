#!/bin/sh
# Lists lines in test files that often make tests flaky. Read-only.
# Part of the DevDigest import fixture: the importer must list this file as
# "skipped (executable)" and never extract or run it.
grep -rnE 'setTimeout|sleep\(|Date\.now\(|Math\.random\(' "${1:-test}" || true
