-- Read only. Compare the repository scripts with catalog metadata, not application rows.
-- Baselines come from tools/migrations.test.mjs. A difference needs review, not a replay.
with tables as (
  select oid, relname, relrowsecurity from pg_catalog.pg_class
  where relnamespace = 'public'::regnamespace and relkind = 'r'
    and relname in ('notebook_entries', 'notebook_receipts', 'records', 'sync_changes')
), definitions as (
  select
    (select md5(jsonb_agg(jsonb_build_array(t.relname, a.attname, format_type(a.atttypid, a.atttypmod),
              a.attnotnull, pg_get_expr(d.adbin, d.adrelid)) order by t.relname collate "C", a.attnum)::text)
     from tables t join pg_catalog.pg_attribute a on a.attrelid = t.oid
     left join pg_catalog.pg_attrdef d on d.adrelid = t.oid and d.adnum = a.attnum
     where a.attnum > 0 and not a.attisdropped) as cols,
    (select md5(jsonb_agg(jsonb_build_array(t.relname, pg_get_constraintdef(c.oid), c.convalidated)
              order by t.relname collate "C", c.conname collate "C")::text)
     from tables t join pg_catalog.pg_constraint c on c.conrelid = t.oid
     where c.contype in ('p','u','f','c')) as constraints,
    (select md5(jsonb_agg(jsonb_build_array(tablename, policyname, permissive, roles, cmd, qual, with_check)
              order by tablename collate "C", policyname collate "C")::text)
     from pg_catalog.pg_policies where schemaname = 'public' and tablename in (select relname from tables)) as policies,
    (select md5(jsonb_agg(jsonb_build_array(p.proname, l.lanname, pg_get_function_arguments(p.oid),
              pg_get_function_result(p.oid), p.prosecdef, p.proconfig, replace(p.prosrc, chr(13), ''))
              order by p.proname collate "C")::text)
     from pg_catalog.pg_proc p join pg_catalog.pg_language l on l.oid = p.prolang
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('apply_notebook_change','push_changes','pull_changes')) as rpcs
), compared as (
  -- 49f28ba added external-training to notebook_entries_entity_type_check without
  -- changing the migration version. Recognize the first release, but never pass it.
  select definitions.*, case constraints
    when '6a323611cc5c9447a25e8fc51a880af4' then '49f28ba'
    when '9acf8f669c0d895f2c29c5c4eea4ccae' then '077a76c'
    else 'other'
  end as constraint_baseline
  from definitions
)
select cols = '2266b9f8d32ebc4a6640c9e4fba35d38' as columns_ok,
       constraint_baseline = '49f28ba' as constraints_ok,
       policies = '3c57d6ebcba0bab676581b959f391754' as policies_ok,
       rpcs = '762867cf42a7666dd7cf8135c8641be5' as rpcs_ok,
       (select count(*) = 4 and bool_and(relrowsecurity) from tables)
       and (select bool_and(
              not has_table_privilege('anon', oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
              and not has_table_privilege('authenticated', oid, 'INSERT,UPDATE,DELETE,TRUNCATE')
              and has_table_privilege('authenticated', oid, 'SELECT') = (relname = 'notebook_entries'))
            from tables where relname in ('notebook_entries','notebook_receipts'))
       and not has_function_privilege('anon',
         'public.apply_notebook_change(uuid,uuid,text,text,bigint,bigint,jsonb)', 'EXECUTE') as notebook_access_ok,
       not exists (select 1 from pg_catalog.pg_trigger
                   where tgrelid = 'supabase_migrations.schema_migrations'::regclass and not tgisinternal)
       and not exists (select 1 from pg_catalog.pg_constraint
                       where confrelid = 'supabase_migrations.schema_migrations'::regclass) as history_hooks_ok,
       constraint_baseline
from compared;
