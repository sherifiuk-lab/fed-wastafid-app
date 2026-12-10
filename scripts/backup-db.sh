#!/usr/bin/env bash
# Full logical backup of a Supabase database (roles, schema, data), per Supabase's
# "Backup and Restore using the CLI" guide. Run it on your own machine; needs the Supabase CLI and Docker.
#
#   ./scripts/backup-db.sh "<connection string>" [output dir]
#
# The connection string holds the database password: pass it from your shell, never commit it.
# Vault secrets are skipped on purpose: they are encrypted per project and are recreated with
# supabase/maintenance/prod_setup_secrets.sql (see docs/PRODUCTION_DB.md).
set -euo pipefail

DB_URL="${1:?usage: backup-db.sh <connection string> [output dir]}"
OUT="${2:-backups/$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$OUT"

supabase db dump --db-url "$DB_URL" -f "$OUT/roles.sql" --role-only
supabase db dump --db-url "$DB_URL" -f "$OUT/schema.sql"
supabase db dump --db-url "$DB_URL" -f "$OUT/data.sql" --use-copy --data-only \
  -x "storage.buckets_vectors" -x "storage.vector_indexes" -x "vault.secrets"

echo "Backup written to $OUT"
ls -lh "$OUT"
