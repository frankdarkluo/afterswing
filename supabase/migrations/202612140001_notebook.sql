-- One envelope per entity. Only the RPC may mutate it, even for its owner.
-- Coaching hypotheses and feedback stay in coach turns, separate from explicit profiles.
create sequence public.notebook_revision;
create table public.notebook_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_id text not null check(length(entity_id) between 1 and 128),
  entity_type text not null check(entity_type in ('training','coach','profile','external-training')),
  change_id uuid not null,
  revision bigint not null,
  created_ms bigint not null check (created_ms between 0 and 9007199254740991),
  updated_at timestamptz not null default now(),
  deleted boolean not null,
  payload jsonb,
  primary key(user_id,entity_id),
  unique(user_id,revision),
  check ((entity_type='profile') = (entity_id='profile')),
  check ((deleted and payload is null) or
         (not deleted and payload is not null and jsonb_typeof(payload)='object'
           and (payload->>'id') is not distinct from entity_id
           and coalesce(payload->>'type','training')=entity_type
           and (entity_type<>'training' or jsonb_typeof(payload->'blocks') is not distinct from 'array')))
);
-- Retain only identifiers for idempotent retries, never old versions of deleted text.
create table public.notebook_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  change_id uuid not null,
  entity_id text not null,
  revision bigint not null,
  primary key(user_id,change_id)
);
alter table public.notebook_entries enable row level security;
alter table public.notebook_receipts enable row level security;
revoke all on public.notebook_entries, public.notebook_receipts from public, anon, authenticated;
revoke all on sequence public.notebook_revision from public, anon, authenticated;
grant select on public.notebook_entries to authenticated;
create policy read_own_notebook on public.notebook_entries for select to authenticated
  using (user_id = (select auth.uid()));

create function public.apply_notebook_change(
  p_owner uuid, p_change uuid, p_id text, p_type text, p_base bigint,
  p_created_ms bigint, p_data jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  current_row public.notebook_entries%rowtype;
  receipt public.notebook_receipts%rowtype;
  rev bigint;
begin
  if uid is null or uid is distinct from p_owner then
    raise exception 'Account mismatch' using errcode='42501';
  end if;
  -- Allocate revisions in commit order per user. A later page cannot skip a slow commit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 0));
  select * into receipt from public.notebook_receipts where user_id=uid and change_id=p_change;
  if found then
    if receipt.entity_id is distinct from p_id then raise exception 'Wrong receipt'; end if;
    return jsonb_build_object('ack',p_change,'revision',receipt.revision);
  end if;
  select * into current_row from public.notebook_entries where user_id=uid and entity_id=p_id;
  if found then
    if current_row.revision is distinct from p_base or current_row.deleted
        or current_row.entity_type is distinct from p_type then
      return jsonb_build_object('conflict',to_jsonb(current_row));
    end if;
  elsif p_base is distinct from 0::bigint then
    raise exception 'Missing base revision';
  end if;
  rev := nextval('public.notebook_revision');
  insert into public.notebook_entries(user_id,entity_id,entity_type,change_id,revision,created_ms,deleted,payload)
    values (uid,p_id,p_type,p_change,rev,p_created_ms,p_data is null,p_data)
  on conflict (user_id,entity_id) do update set
    change_id=p_change,revision=rev,updated_at=now(),deleted=p_data is null,payload=p_data;
  insert into public.notebook_receipts values (uid,p_change,p_id,rev);
  return jsonb_build_object('ack',p_change,'revision',rev);
end;
$$;
revoke all on function public.apply_notebook_change(uuid,uuid,text,text,bigint,bigint,jsonb) from public, anon;
grant execute on function public.apply_notebook_change(uuid,uuid,text,text,bigint,bigint,jsonb) to authenticated;
