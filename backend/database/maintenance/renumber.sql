-- Manual cutover only. NOT a migration. See docs/handoff/sync.md before use.
-- In the SQL Editor copy only, replace STOP and the backup fingerprint.
do $cutover$
declare
  direction constant text := 'STOP';
  backup_stamp constant text := 'PASTE_BACKUP_STAMP';
  old_ids constant jsonb := '{"notebook":"202612140001","local_sync":"20261214"}';
  new_ids constant jsonb := '{"notebook":"20261214000100","local_sync":"20261214000200"}';
  source_ids jsonb;
  target_ids jsonb;
  actual_ids jsonb;
  stamp text;
  changed integer;
begin
  set local search_path = pg_catalog;
  if direction = 'forward' then
    source_ids := old_ids;
    target_ids := new_ids;
  elsif direction = 'rollback' then
    source_ids := new_ids;
    target_ids := old_ids;
  else
    raise exception 'STOP: choose forward or rollback only after preflight and backup';
  end if;

  lock table supabase_migrations.schema_migrations in exclusive mode nowait;
  if row_security_active('supabase_migrations.schema_migrations'::regclass)
     or exists (select 1 from pg_trigger
                where tgrelid = 'supabase_migrations.schema_migrations'::regclass and not tgisinternal)
     or exists (select 1 from pg_constraint
                where confrelid = 'supabase_migrations.schema_migrations'::regclass) then
    raise exception 'STOP: review visibility, triggers or foreign keys on migration history';
  end if;

  -- Check the complete history before and after the update, including extra metadata columns.
  for pass in 1..2 loop
    select jsonb_object_agg(m.name, m.version),
           md5(jsonb_agg(to_jsonb(m) - 'version' order by m.name)::text)
      into actual_ids, stamp
      from supabase_migrations.schema_migrations m
      having count(*) = 2;
    if stamp is distinct from backup_stamp then
      raise exception 'STOP: expected exactly two rows matching the backup';
    end if;
    if pass = 1 then
      if actual_ids is distinct from source_ids then
        raise exception 'STOP: unexpected source versions or already switched';
      end if;
      update supabase_migrations.schema_migrations m
        set version = target_ids ->> m.name
        where m.version = (source_ids ->> m.name);
      get diagnostics changed = row_count;
      if changed <> 2 then
        raise exception 'STOP: expected two version updates';
      end if;
    elsif actual_ids is distinct from target_ids then
      raise exception 'STOP: unexpected final versions';
    end if;
  end loop;
end;
$cutover$;
