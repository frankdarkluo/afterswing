-- Read only. Export the entire result privately; do not share it or add it to Git.
-- Exclude only the version from the stamp so the original backup works for rollback.
select md5(jsonb_agg(to_jsonb(m) - 'version' order by m.name)::text) as backup_stamp,
       jsonb_agg(to_jsonb(m) order by m.name) as history_backup
from supabase_migrations.schema_migrations m;
