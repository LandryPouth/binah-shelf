-- The read-only role of the nightly backup (story 13-04). Run by the owner, once per database,
-- connected to that database as the role that owns the tables (the one of DATABASE_URL):
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/prisma/sql/backup-role.sql
--   psql "$DATABASE_URL" -c '\password binah_backup'   -- asks for it, nothing is written down here
--
-- Create it with this file, not in the provider's console: Neon's console gives its roles admin rights.
-- No password here: until \password is run, the role cannot sign in.

-- Run again on a restored database: the role belongs to the server and may already exist there.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'binah_backup') THEN
    CREATE ROLE binah_backup WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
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
