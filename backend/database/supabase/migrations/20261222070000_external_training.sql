-- 077a76c and 49f28ba shipped different checks under the same version.
do $$
declare
  rule text;
begin
  set local lock_timeout = '3s';
  lock table public.notebook_entries in access exclusive mode;
  select pg_get_constraintdef(oid) into strict rule from pg_catalog.pg_constraint
    where conrelid = 'public.notebook_entries'::regclass
      and conname = 'notebook_entries_entity_type_check' and contype = 'c' and convalidated;
  if rule = $v4$CHECK ((entity_type = ANY (ARRAY['training'::text, 'coach'::text, 'profile'::text, 'external-training'::text])))$v4$ then
    return;
  end if;
  if rule <> $v3$CHECK ((entity_type = ANY (ARRAY['training'::text, 'coach'::text, 'profile'::text])))$v3$ then
    raise exception 'STOP: unexpected notebook entry type constraint';
  end if;
  alter table public.notebook_entries
    drop constraint notebook_entries_entity_type_check,
    add constraint notebook_entries_entity_type_check check (entity_type in ('training','coach','profile','external-training'));
end $$;
