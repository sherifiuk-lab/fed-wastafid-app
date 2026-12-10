-- Compare fed-dev and fed-prod after a restore (docs/PRODUCTION_DB.md). Read-only.
-- Run on both projects; every row should match (vault values are not shown, only names).
-- row_counts are Postgres estimates: run `analyze;` on the new project first so they are fresh.
select 'extensions' as check, string_agg(extname, ', ' order by extname) as value from pg_extension
union all
select 'cron_jobs', string_agg(jobname || ' @ ' || schedule, ', ' order by jobname) from cron.job
union all
select 'vault_secret_names', string_agg(name, ', ' order by name) from vault.secrets
union all
select 'realtime_tables', string_agg(tablename, ', ' order by tablename)
  from pg_publication_tables where pubname = 'supabase_realtime'
union all
select 'public_functions', count(*)::text
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
union all
select 'rls_policies', count(*)::text from pg_policies where schemaname in ('public', 'storage')
union all
select 'auth_users', count(*)::text from auth.users
union all
select 'storage_buckets', string_agg(id, ', ' order by id) from storage.buckets
union all
select 'row_counts', string_agg(relname || '=' || n_live_tup, ', ' order by relname)
  from pg_stat_user_tables where schemaname = 'public';
