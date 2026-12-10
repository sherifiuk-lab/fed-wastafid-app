-- Vault secrets for a NEW project, e.g. the test project (docs/DATABASES.md, step 3.4).
-- Run in the SQL Editor of that project. Safe to run more than once.
-- Replace the two values below in the editor only; never commit real values, never reuse production secrets.
do $$
declare
  v_project_url text := 'https://<NEW_REF>.supabase.co';
  v_dispatch    text := '<same random string as the PUSH_DISPATCH_SECRET function secret>';
  v_id uuid;
begin
  if v_project_url like '%<%' or v_dispatch like '%<%' then
    raise exception 'Fill in v_project_url and v_dispatch first';
  end if;

  select id into v_id from vault.secrets where name = 'fw_project_url';
  if v_id is null then
    perform vault.create_secret(v_project_url, 'fw_project_url');
  else
    perform vault.update_secret(v_id, v_project_url);
  end if;

  select id into v_id from vault.secrets where name = 'fw_push_dispatch_secret';
  if v_id is null then
    perform vault.create_secret(v_dispatch, 'fw_push_dispatch_secret');
  else
    perform vault.update_secret(v_id, v_dispatch);
  end if;
end $$;
