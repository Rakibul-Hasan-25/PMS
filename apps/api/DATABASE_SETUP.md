# Database setup

The current migration runner upgrades an existing PMS database. It is not a
fresh database bootstrap tool. Before running `npm run db:migrate`, the database
must already have the Better Auth tables and a `schema_migrations` table whose
history includes migrations 001 through 011. Migration 004 is recorded under
the historical name `004_create_audit_logs.sql`.

Do not mark migrations as applied by hand or run the historical files against
an existing database just to satisfy the runner. Back up the database and
verify its schema and migration history before applying migrations.

The checked-in historical migrations do not currently reproduce the schema
expected by the application: migration 003 removes medicine master ID columns
that migration 014 and the medicine repository later use. Better Auth's base
schema is also not supplied by the PMS migration files. A fresh installation
therefore requires a separately verified baseline and Better Auth setup before
it can be supported safely.

Once an existing database has the verified baseline and connection settings,
run the upgrade from `apps/api`:

```powershell
npm run db:migrate
```

The runner applies pending migrations starting at 012, one transaction per
file, and uses a PostgreSQL advisory lock to prevent concurrent migration runs.
