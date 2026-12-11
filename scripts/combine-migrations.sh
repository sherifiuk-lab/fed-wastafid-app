#!/usr/bin/env bash
# Joins supabase/migrations/*.sql, in order, into a few files small enough to paste into the
# Supabase SQL Editor of a NEW, empty project (docs/DATABASES.md, step 3). Every migration is
# idempotent, so re-running a part is safe. Output goes to build-sql/ (git-ignored).
set -euo pipefail

cd "$(dirname "$0")/.."
OUT=build-sql
LIMIT=${LIMIT:-180000}   # bytes per part
rm -rf "$OUT"; mkdir -p "$OUT"

part=1; size=0
file=$(printf '%s/part_%02d.sql' "$OUT" "$part")
for m in supabase/migrations/*.sql; do
  s=$(wc -c < "$m")
  if (( size > 0 && size + s > LIMIT )); then
    part=$((part + 1)); size=0
    file=$(printf '%s/part_%02d.sql' "$OUT" "$part")
  fi
  printf -- '-- ===== %s =====\n' "$(basename "$m")" >> "$file"
  cat "$m" >> "$file"
  printf '\n' >> "$file"
  size=$((size + s))
done

echo "Paste these into the SQL Editor of the new project, in this order:"
ls -1 "$OUT"
