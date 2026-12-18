create sequence if not exists public.record_version_seq as bigint;

grant usage, select on sequence public.record_version_seq to authenticated;

create table if not exists public.records (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb,
  server_version bigint not null default nextval('record_version_seq'),
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  unique (user_id, server_version)
);

create table if not exists public.sync_changes (
  user_id uuid not null references auth.users(id) on delete cascade,
  change_id uuid not null,
  record_id text not null,
  server_version bigint not null,
  created_at timestamptz not null default now(),
  primary key (user_id, change_id)
);

alter table public.records enable row level security;
alter table public.sync_changes enable row level security;

drop policy if exists records_owner on public.records;
create policy records_owner on public.records
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists sync_changes_owner on public.sync_changes;
create policy sync_changes_owner on public.sync_changes
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.push_changes(changes jsonb)
returns table(change_id uuid, record_id text, server_version bigint)
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  item jsonb;
  prior public.sync_changes%rowtype;
  current public.records%rowtype;
  next_version bigint;
begin
  if uid is null then
    raise exception 'authentication required';
  end if;

  for item in select * from jsonb_array_elements(changes)
  loop
    select * into prior
      from public.sync_changes sc
      where sc.user_id = uid
        and sc.change_id = (item->>'change_id')::uuid;

    if found then
      change_id := prior.change_id;
      record_id := prior.record_id;
      server_version := prior.server_version;
      return next;
      continue;
    end if;

    select * into current
      from public.records r
      where r.user_id = uid
        and r.id = item->>'record_id'
      for update;

    if found and coalesce((item->>'base_version')::bigint, 0) <> current.server_version then
      raise exception 'sync conflict for record %', item->>'record_id'
        using errcode = '40001';
    end if;

    if not found and coalesce((item->>'base_version')::bigint, 0) <> 0 then
      raise exception 'sync conflict for missing record %', item->>'record_id'
        using errcode = '40001';
    end if;

    if item->'data' is null or item->'data' = 'null'::jsonb then
      insert into public.records(id, user_id, data, deleted_at, updated_at)
      values (
        item->>'record_id',
        uid,
        null,
        now(),
        now()
      )
      on conflict (user_id, id) do update
        set data = null,
            deleted_at = now(),
            updated_at = now(),
            server_version = nextval('record_version_seq')
      returning records.server_version into next_version;
    else
      insert into public.records(id, user_id, data, deleted_at, updated_at)
      values (
        item->>'record_id',
        uid,
        item->'data',
        null,
        now()
      )
      on conflict (user_id, id) do update
        set data = excluded.data,
            deleted_at = null,
            updated_at = now(),
            server_version = nextval('record_version_seq')
      where public.records.deleted_at is null
      returning records.server_version into next_version;

      if next_version is null then
        raise exception 'deleted record cannot be resurrected'
          using errcode = '40001';
      end if;
    end if;

    insert into public.sync_changes(user_id, change_id, record_id, server_version)
    values (
      uid,
      (item->>'change_id')::uuid,
      item->>'record_id',
      next_version
    );

    change_id := (item->>'change_id')::uuid;
    record_id := item->>'record_id';
    server_version := next_version;
    return next;
  end loop;
end;
$$;

create or replace function public.pull_changes(after_version bigint default 0, page_size integer default 100)
returns table(id text, data jsonb, server_version bigint)
language sql
security invoker
set search_path = public
as $$
  select r.id,
         case when r.deleted_at is null then r.data else null end,
         r.server_version
    from public.records r
   where r.user_id = auth.uid()
     and r.server_version > greatest(after_version, 0)
   order by r.server_version
   limit least(greatest(page_size, 1), 500);
$$;

revoke all on function public.push_changes(jsonb) from public;
revoke all on function public.pull_changes(bigint, integer) from public;
grant execute on function public.push_changes(jsonb) to authenticated;
grant execute on function public.pull_changes(bigint, integer) to authenticated;
