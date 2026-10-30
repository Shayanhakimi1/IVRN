-- One-time database bootstrap (run as a PostgreSQL superuser via psql).
-- Creates the two application roles and the dev/test databases.
--
--   psql -h localhost -U postgres -d postgres \
--        -v migrator_pw='...' -v rw_pw='...' -f scripts/db/bootstrap.sql
--
-- app_migrator: owns the schema and runs migrations (DDL).
-- app_rw:       the role the application connects with; DML only, no DDL (requirements §11.1).

SELECT format('CREATE ROLE app_migrator LOGIN PASSWORD %L', :'migrator_pw')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_migrator') \gexec
SELECT format('CREATE ROLE app_rw LOGIN PASSWORD %L', :'rw_pw')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rw') \gexec

SELECT 'CREATE DATABASE webphysio_dev OWNER app_migrator ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'webphysio_dev') \gexec
SELECT 'CREATE DATABASE webphysio_test OWNER app_migrator ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'webphysio_test') \gexec

\connect webphysio_dev
\ir bootstrap-db.sql
\connect webphysio_test
\ir bootstrap-db.sql
