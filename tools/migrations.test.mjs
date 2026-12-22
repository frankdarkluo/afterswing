import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const directory = new URL('../backend/database/supabase/migrations/', import.meta.url)
const files = readdirSync(directory).sort()
const sql = (file) => readFileSync(new URL(file, directory), 'utf8')
const notebook = '20261214000100_notebook.sql'
const sync = '20261214000200_local_sync.sql'
const external = '20261222070000_external_training.sql'

test('migration names have unique 14-digit timestamps and preserve the two deployed scripts', () => {
  const versions = new Set()
  for (const file of files) {
    assert.match(file, /^\d{14}_[a-z0-9_]+\.sql$/)
    const version = file.slice(0, 14)
    assert.ok(!versions.has(version), `Duplicate migration version: ${version}`)
    versions.add(version)
  }
  assert.deepEqual(files.slice(0, 3), [notebook, sync, external])
  // Source bytes at 53f7881, allowing Git's Windows checkout line endings.
  const digest = (file) => createHash('sha256').update(sql(file).replaceAll('\r\n', '\n')).digest('hex')
  assert.equal(digest(notebook), '0259a82576d81d63ba285b926ea7e654fdff690404d93bbb49cdbc511c3e8233')
  assert.equal(digest(sync), '9132860899837b2d2d5a17d47c754c494f842fc5c186e7c4a4662d2796c30748')
})

test('manual migration cutover changes only version IDs and rejects unsafe histories', async (t) => {
  const pg = await PGlite.create()
  t.after(() => pg.close())
  const check = sql('../../maintenance/check.sql')
  const verify = sql('../../maintenance/verify.sql')
  const backup = sql('../../maintenance/backup.sql')
  const script = sql('../../maintenance/renumber.sql')
  const row = async (query) => (await pg.query(query)).rows[0]
  await pg.exec(`create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
    insert into auth.users values (auth.uid());
    create schema supabase_migrations;
    create table supabase_migrations.schema_migrations (
      version text primary key, name text, statements text[], extra jsonb);
    insert into supabase_migrations.schema_migrations values
      ('202612140001', 'notebook', array['one','two'], '{"keep":true}'),
      ('20261214', 'local_sync', null, null);`)
  for (const file of [notebook, sync, external]) await pg.exec(sql(file))
  assert.equal((await row('show lock_timeout')).lock_timeout, '0')
  await pg.exec(`select public.apply_notebook_change(auth.uid(), gen_random_uuid(), 'demo',
      'training', 0, 1, '{"id":"demo","blocks":[]}');
    insert into public.records(id,user_id,data) values ('legacy',auth.uid(),'{"test":true}');`)
  const contents = () => row(`select
    (select jsonb_agg(e) from public.notebook_entries e) as notes,
    (select jsonb_agg(r) from public.notebook_receipts r) as receipts,
    (select jsonb_agg(l) from public.records l) as legacy`)
  const before = await contents()
  const expected = { history: 'old', rls_tables: 4, policies: 3, sequences: 2, rpcs: 3, history_access: true }
  assert.deepEqual(await row(check), expected)
  const matches = { columns_ok: true, constraints_ok: true, policies_ok: true, rpcs_ok: true,
    notebook_access_ok: true, history_hooks_ok: true, constraint_baseline: '49f28ba' }
  await pg.exec('begin read only')
  assert.deepEqual(await row(verify), matches)
  await pg.exec('rollback')
  // Reproduce the only SQL difference between 077a76c and 49f28ba.
  await pg.exec(`begin;
    alter table public.notebook_entries drop constraint notebook_entries_entity_type_check,
      add constraint notebook_entries_entity_type_check check (entity_type in ('training','coach','profile'));`)
  assert.deepEqual(await row(check), expected)
  assert.deepEqual(await row(verify), { ...matches, constraints_ok: false, constraint_baseline: '077a76c' })
  await pg.exec(`alter table public.records add constraint extra check (server_version > 0)`)
  assert.deepEqual(await row(verify), { ...matches, constraints_ok: false, constraint_baseline: 'other' })
  await pg.exec('alter table public.records drop constraint extra')
  await pg.exec(sql(external))
  assert.equal((await row('show lock_timeout')).lock_timeout, '3s')
  assert.doesNotMatch(sql(external), /\bnowait\b/i)
  assert.deepEqual(await row(verify), matches)
  assert.deepEqual(await contents(), before)
  await pg.exec(`select public.apply_notebook_change(auth.uid(), gen_random_uuid(), 'watch',
    'external-training', 0, 1, '{"id":"watch","type":"external-training"}')`)
  await pg.exec(`alter table public.notebook_entries drop constraint notebook_entries_entity_type_check,
    add constraint notebook_entries_entity_type_check check (entity_type <> '')`)
  await assert.rejects(pg.exec(sql(external)), /unexpected notebook entry type constraint/)
  await pg.exec('rollback')
  // Same names and counts, different definitions. Only the second check should notice.
  await pg.exec(`begin;
    alter table public.records add column extra text;
    alter table public.sync_changes add constraint positive_version check (server_version > 0);
    alter policy records_owner on public.records using (false);
    alter function public.push_changes(jsonb) set search_path = pg_catalog;
    revoke select on public.notebook_entries from authenticated;
    create table public.history_link (version text references supabase_migrations.schema_migrations(version));`)
  assert.deepEqual(await row(check), expected)
  assert.deepEqual(await row(verify), { columns_ok: false, constraints_ok: false, policies_ok: false,
    rpcs_ok: false, notebook_access_ok: false, history_hooks_ok: false, constraint_baseline: 'other' })
  await pg.exec('rollback')
  const original = await row(backup)
  const run = (direction, stamp = original.backup_stamp) =>
    pg.exec(script.replace("'STOP'", `'${direction}'`).replace('PASTE_BACKUP_STAMP', stamp))
  await assert.rejects(pg.exec(script), /choose forward or rollback/)
  await assert.rejects(run('forward', 'stale'), /matching the backup/)
  await assert.rejects(run('rollback'), /unexpected source/)
  assert.deepEqual(await row(backup), original)

  await run('forward')
  assert.deepEqual(await row(check), { ...expected, history: 'new' })
  assert.deepEqual(await row(verify), matches)
  assert.deepEqual(await contents(), before)
  const upgraded = await row(backup)
  assert.deepEqual(upgraded.history_backup, original.history_backup.map((r) => ({
    ...r, version: (r.name === 'notebook' ? notebook : sync).slice(0, 14),
  })))
  await assert.rejects(run('forward'), /already switched/)
  await pg.exec(`begin; insert into supabase_migrations.schema_migrations (version,name)
    values ('20261222070000','external_training')`)
  assert.equal((await row(check)).history, 'current')
  await assert.rejects(run('rollback'), /matching the backup/)
  await pg.exec('rollback')
  await run('rollback')
  assert.deepEqual(await row(backup), original)
  assert.deepEqual(await row(check), expected)
  assert.deepEqual(await contents(), before)

  // A constraint failure must not leave a partially switched history.
  await pg.exec(`alter table supabase_migrations.schema_migrations
    add constraint fail_sync check (version <> '20261214000200')`)
  await assert.rejects(run('forward'), /fail_sync/)
  assert.deepEqual(await row(backup), original)
  await pg.exec('alter table supabase_migrations.schema_migrations drop constraint fail_sync')
  await pg.exec('alter table public.records disable row level security')
  assert.equal((await row(check)).rls_tables, 3)
  await pg.exec('alter table public.records enable row level security')
  for (const change of [
    `update supabase_migrations.schema_migrations set version='20261214000100' where name='notebook'`,
    `update supabase_migrations.schema_migrations set name='other' where name='local_sync'`,
    `insert into supabase_migrations.schema_migrations values ('20261215000000','later')`,
    `delete from supabase_migrations.schema_migrations where name='notebook'`,
  ]) {
    await pg.exec('begin; ' + change)
    assert.equal((await row(check)).history, 'STOP')
    const unexpected = await row(backup)
    await pg.exec('savepoint before_attempt')
    await assert.rejects(run('forward', unexpected.backup_stamp), /STOP:/)
    await pg.exec('rollback to before_attempt')
    assert.deepEqual(await row(backup), unexpected)
    await pg.exec('rollback')
  }
})
