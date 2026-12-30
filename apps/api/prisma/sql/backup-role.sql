-- The read-only role of the nightly backup (story 13-04). Run by the owner, once per database,
-- connected to that database as the role that owns the tables (the one of DATABASE_URL):
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/prisma/sql/backup-role.sql
--
-- then give it a password (docs/ops/backups.md, « Rôle de lecture »).
--
-- Create it with this file, not in the provider's console: Neon's console gives its roles admin rights.
-- No password here: until one is set, the role cannot sign in.
-- Its limits: it reads every table of the schema, personal data included, and it can still create
-- temporary tables (granted to every role by PostgreSQL) once it switches the read-only default off.

-- Run again on a restored database: the role belongs to the server and may already exist there.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'binah_backup') THEN
    CREATE ROLE binah_backup WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
  END IF;
  -- A role made elsewhere (a console, an older script) may hold rights a read-only one must not.
  IF EXISTS (SELECT FROM pg_roles r WHERE r.rolname = 'binah_backup' AND (
       r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls
       OR EXISTS (SELECT FROM pg_auth_members m WHERE m.member = r.oid))) THEN
    RAISE EXCEPTION 'binah_backup already exists with admin rights or memberships: drop it or strip them, then run this file again';
  END IF;
  -- Nor may it own anything, or write here: directly, through PUBLIC, or on the tables to come.
  IF EXISTS (SELECT FROM pg_roles r WHERE r.rolname = 'binah_backup' AND (
       EXISTS (SELECT FROM pg_shdepend d
         WHERE d.refclassid = 'pg_authid'::regclass AND d.refobjid = r.oid AND d.deptype = 'o')
       OR has_database_privilege(r.oid, current_database(), 'CREATE')
       OR EXISTS (SELECT FROM pg_namespace n
         WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
           AND has_schema_privilege(r.oid, n.oid, 'CREATE'))
       OR EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
           AND CASE
             WHEN c.relkind = 'S' THEN has_sequence_privilege(r.oid, c.oid, 'USAGE, UPDATE')
             WHEN c.relkind IN ('r', 'p', 'v', 'm', 'f') THEN
               has_table_privilege(r.oid, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
               OR has_any_column_privilege(r.oid, c.oid, 'INSERT, UPDATE, REFERENCES')
           END)
       OR EXISTS (SELECT FROM pg_default_acl d, aclexplode(d.defaclacl) a
         WHERE a.grantee = r.oid AND d.defaclobjtype IN ('r', 'S') AND a.privilege_type <> 'SELECT'))) THEN
    RAISE EXCEPTION 'binah_backup already exists and owns objects or can write: drop it or revoke those rights, then run this file again';
  END IF;
END
$$;

-- A second guard only (a session may switch it off): the rights below are what keeps it read-only.
ALTER ROLE binah_backup SET default_transaction_read_only = on;

GRANT USAGE ON SCHEMA public TO binah_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO binah_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO binah_backup;

-- Tables of the next migrations, created by the role running this file.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO binah_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO binah_backup;
