-- Outage fix (11 Dec 2026): ad_stats and community_counters change on every ad view.
-- With them in supabase_realtime, every open browser got every change and refetched,
-- so load grew with users x views. The app polls both every 1-2 minutes instead.
-- Counting is unchanged: record_ad_view etc. still write the same rows.
-- Undo: alter publication supabase_realtime add table public.ad_stats, public.community_counters;
do $$
declare t text;
begin
  foreach t in array array['ad_stats', 'community_counters'] loop
    if exists (select 1 from pg_publication_tables
               where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $$;
