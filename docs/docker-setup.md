# Production Compose setup

For a new installation create a private `.env.docker` at the repository root using the following example. **Replace every `REPLACE_` placeholder before starting.** Use different strong random values for each login. The administrator password must match in both locations. Percent-encode special characters in URLs only. Use at least 32 random bytes for the session secret and a strong initial password with upper and lower case letters and digits. Never commit the resulting file.

```dotenv
POSTGRES_DB=business_app_starter
POSTGRES_USER=starter_admin
POSTGRES_PASSWORD=REPLACE_ADMIN_PASSWORD
POSTGRES_ADMIN_DATABASE_URL=postgresql://starter_admin:REPLACE_ADMIN_PASSWORD@postgres:5432/business_app_starter
MIGRATION_DATABASE_URL=postgresql://starter_migrator:REPLACE_MIGRATOR_PASSWORD@postgres:5432/business_app_starter
APP_DATABASE_URL=postgresql://starter_app:REPLACE_APP_PASSWORD@postgres:5432/business_app_starter
WORKER_DATABASE_URL=postgresql://starter_worker:REPLACE_WORKER_PASSWORD@postgres:5432/business_app_starter
BETTER_AUTH_SECRET=REPLACE_SESSION_SECRET
INITIAL_ADMIN_EMAIL=admin@example.org
INITIAL_ADMIN_PASSWORD=REPLACE_INITIAL_PASSWORD
BASE_PATH=
```

Set the real administrator email and `AUTH_BASE_URL` for your deployment. Check interpolation with `pnpm docker config --quiet` (without `--quiet` it prints sensitive values). Start a new database with `pnpm docker up -d`. The migration service provisions the three non-administrator roles before running Prisma, reconciles permissions and seeds the first administrator. Both runtimes wait for it to succeed.

For an existing volume, keep its original bootstrap user and database. Follow the [ownership transition](runtime-credentials.md#postgresql-rollout) before upgrading a shared login. Use `sh scripts/deploy.sh` for subsequent deployments: it checks migration status with the existing migration login before rotating backups or installing CLI artifacts. The migration service checks status again before applying changes.

## Restore

Only restore trusted application dumps. Configure the target, run `pnpm docker build migrate` and `pnpm docker up -d --wait postgres`, then run:

```sh
RESTORE_CONFIRM=restore BACKUP_FILE=./backups/postgres/selected.dump sh scripts/restore-postgres.sh
```

- For a split-role dump use the original role names. The script provisions configured logins before `pg_restore` so archived ownership and grants can resolve. Any additional archived roles must already exist.
- For a **legacy shared-login application-only dump**, also set `RESTORE_LEGACY=true`. This discards archived ownership and grants, creates objects as the migration role, then installs current runtime permissions. Use an empty target or one where the migration role already owns the application objects. Do not use this mode for unrelated objects or custom grants.
- On an empty replacement database only, set `SKIP_PRE_RESTORE_BACKUP=true` because an empty database has no table data to back up. Otherwise keep the safety backup. For inspection before restart set `RESTORE_RESTART_SERVICES=false`.

The script stops both runtimes before provisioning. The restore runs in a single transaction; login changes and subsequent migrations are separate. If a step fails, keep services stopped, correct the failure and verify ownership, audit counts and permissions before restarting. See [PostgreSQL rollout](runtime-credentials.md#postgresql-rollout).
