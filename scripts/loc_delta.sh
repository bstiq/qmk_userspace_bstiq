#!/usr/bin/env bash
# Count code lines (no blanks, no comment-only lines) added and removed since a base commit.
# Untracked files count as fully added, since git diff doesn't see them.
#
# usage: bash scripts/loc_delta.sh [base] [path...]    base defaults to HEAD
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

base="${1:-HEAD}"
shift || true

{
    git diff --no-color -U0 "$base" -- "$@"
    git ls-files --others --exclude-standard -- "$@" | while read -r f; do
        git diff --no-color -U0 --no-index /dev/null "$f" || true
    done
} | awk '
    # deleted files have "+++ /dev/null", so take the name from "---" first
    /^--- /    { file = substr($2, 3); next }
    /^\+\+\+ / { if ($2 != "/dev/null") file = substr($2, 3); next }
    /^[+-]/ {
        sign = substr($0, 1, 1)
        line = substr($0, 2)
        gsub(/^[ \t]+|[ \t]+$/, "", line)
        if (line == "") next
        # "#" is a comment in make/shell, but code (#include, #define) in C
        if (file ~ /\.(c|h)$/ && line ~ /^(\/\/|\/\*|\*)/) next
        if (file ~ /(\.mk|\.sh|Makefile)$/ && line ~ /^#/) next
        if (!(file in seen)) { seen[file] = 1; order[++n] = file }
        if (sign == "+") add[file]++; else del[file]++
    }
    END {
        for (i = 1; i <= n; i++) {
            f = order[i]
            printf "%6d + %6d -  %s\n", add[f], del[f], f
            ta += add[f]; td += del[f]
        }
        printf "%6d + %6d -  total code lines\n", ta, td
    }'
