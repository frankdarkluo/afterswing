-- Read only. No notebook contents, migration bodies or user identifiers.
select
  case array_agg(version || ':' || name order by version)
    when array['20261214:local_sync', '202612140001:notebook'] then 'old'
    when array['20261214000100:notebook', '20261214000200:local_sync'] then 'new'
    when array['20261214000100:notebook', '20261214000200:local_sync', '20261222070000:external_training'] then 'current'
    else 'STOP'
  end as history,
  (select count(*) from pg_class
   where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity
     and relname in ('notebook_entries', 'notebook_receipts', 'records', 'sync_changes')) as rls_tables,
  (select count(*) from pg_policies where schemaname = 'public'
   and (tablename, policyname) in (('notebook_entries', 'read_own_notebook'),
                                  ('records', 'records_owner'), ('sync_changes', 'sync_changes_owner'))) as policies,
  (select count(*) from pg_class
   where relnamespace = 'public'::regnamespace and relkind = 'S'
     and relname in ('notebook_revision', 'record_version_seq')) as sequences,
  (select count(*) from pg_proc
   where oid in (to_regprocedure('public.apply_notebook_change(uuid,uuid,text,text,bigint,bigint,jsonb)'),
                 to_regprocedure('public.push_changes(jsonb)'),
                 to_regprocedure('public.pull_changes(bigint,integer)'))
     and has_function_privilege('authenticated', oid, 'EXECUTE')) as rpcs,
  has_table_privilege('supabase_migrations.schema_migrations', 'UPDATE')
    and not row_security_active('supabase_migrations.schema_migrations'::regclass) as history_access
from supabase_migrations.schema_migrations;
