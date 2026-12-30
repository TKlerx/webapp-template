import { Client } from "pg";

function readRequiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} must be set`);
  }
  return value;
}

function parseRoleUrl(name) {
  const databaseUrl = new URL(readRequiredEnv(name));
  if (
    !["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
    [...databaseUrl.searchParams.keys()].some((key) =>
      ["user", "host", "port", "database", "options"].includes(key),
    ) ||
    (databaseUrl.searchParams.get("schema") ?? "public") !== "public"
  )
    throw new Error(
      `${name} must target PostgreSQL public without connection overrides`,
    );
  if (!databaseUrl.username || !databaseUrl.password) {
    throw new Error(`${name} must include username and password`);
  }

  return {
    target: `${databaseUrl.hostname}:${databaseUrl.port || 5432}${databaseUrl.pathname}`,
    username: decodeURIComponent(databaseUrl.username),
    password: decodeURIComponent(databaseUrl.password),
  };
}

function quoteIdentifier(identifier) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function quoteLiteral(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

async function ensureLoginRole(client, role) {
  const existing = await client.query(
    "select 1 from pg_roles where rolname = $1",
    [role.username],
  );

  const roleName = quoteIdentifier(role.username);
  const password = quoteLiteral(role.password);

  if (existing.rowCount === 0) {
    await client.query(
      `create role ${roleName} with login password ${password}`,
    );
    return;
  }

  await client.query(`alter role ${roleName} with login password ${password}`);
}

async function grantRuntimeAccess(client, role, migrationRole) {
  const roleName = quoteIdentifier(role.username);
  const migrationRoleName = quoteIdentifier(migrationRole.username);

  const { rows } = await client.query(`SELECT tablename FROM pg_tables
    WHERE schemaname='public' AND tablename NOT IN ('AuditEntry','_prisma_migrations')`);
  for (const { tablename } of rows) {
    await client.query(
      `grant select, insert, update, delete on public.${quoteIdentifier(tablename)} to ${roleName}`,
    );
  }
  await client.query(
    `revoke all on public."AuditEntry" from public, ${roleName}`,
  );
  await client.query(
    `grant select, insert on public."AuditEntry" to ${roleName}`,
  );
  await client.query(
    `grant usage, select, update on all sequences in schema public to ${roleName}`,
  );
  await client.query(
    `alter default privileges for role ${migrationRoleName} in schema public grant usage, select, update on sequences to ${roleName}`,
  );
}

const workerTableGrants = {
  BackgroundJob: "select, insert, update",
  InboundEmail: "select, insert, update",
  Notification: "select, update",
  NotificationAttempt: "select, insert, update",
  NotificationEvent: 'select (id, "eventType")',
  TeamsInboundMessage: "select, insert",
  TeamsIntakeSubscription: "select, update",
  TeamsIntegrationConfig: "select",
  TeamsOutboundMessage: "select, update",
};

async function grantWorkerAccess(client, worker, migration) {
  const workerRole = quoteIdentifier(worker.username);
  const migrationRole = quoteIdentifier(migration.username);

  await client.query(
    `revoke all on all tables in schema public from ${workerRole}`,
  );
  await client.query(
    `revoke all on all sequences in schema public from ${workerRole}`,
  );
  await client.query(
    `alter default privileges for role ${migrationRole} in schema public revoke all on sequences from ${workerRole}`,
  );
  const { rows } = await client.query(
    "select tablename from pg_tables where schemaname = 'public' and tablename = any($1)",
    [Object.keys(workerTableGrants)],
  );
  for (const { tablename } of rows) {
    await client.query(
      `grant ${workerTableGrants[tablename]} on table public.${quoteIdentifier(tablename)} to ${workerRole}`,
    );
  }
}

async function bootstrap(client, { app, worker, migration }) {
  for (const role of [app, worker, migration])
    await ensureLoginRole(client, role);
  await client.query(
    `grant create, usage on schema public to ${quoteIdentifier(migration.username)}`,
  );
  await client.query(
    `grant usage on schema public to ${quoteIdentifier(app.username)}, ${quoteIdentifier(worker.username)}`,
  );
}

async function reconcile(client, roles) {
  const {
    rows: [owner],
  } = await client.query(`SELECT tableowner FROM pg_tables
    WHERE schemaname='public' AND tablename='AuditEntry' AND tableowner=current_user`);
  if (owner?.tableowner !== roles.migration.username)
    throw new Error("AuditEntry ownership must belong to the migration role");
  const runtime = [roles.app.username, roles.worker.username];
  // Dedicated logins: even NOINHERIT membership can permit SET ROLE.
  const unsafe = await client.query(
    `SELECT 1 FROM pg_roles r
    WHERE r.rolname=ANY($1) AND (r.rolsuper OR r.rolcreaterole OR r.rolbypassrls
      OR EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid)
      OR EXISTS (SELECT FROM pg_database WHERE datname=current_database() AND datdba=r.oid)
      OR EXISTS (SELECT FROM pg_namespace WHERE nspname='public' AND nspowner=r.oid))`,
    [runtime],
  );
  if (unsafe.rowCount)
    throw new Error(
      "Unsafe runtime role: use unprivileged logins without memberships or ownership",
    );
  // Schema-local revokes cannot undo global default grants.
  const grantees = runtime.map(quoteIdentifier).join(", ");
  for (const scope of ["", "in schema public"]) {
    await client.query(
      `alter default privileges ${scope} revoke all on tables from public, ${grantees}`,
    );
  }
  await grantRuntimeAccess(client, roles.app, roles.migration);
  await grantWorkerAccess(client, roles.worker, roles.migration);
  const excess = await client.query(
    `SELECT 1 FROM pg_roles r WHERE rolname=ANY($1) AND (
    has_table_privilege(r.oid,'public."AuditEntry"','UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR has_any_column_privilege(r.oid,'public."AuditEntry"','UPDATE,REFERENCES')
    OR (rolname=$2 AND has_any_column_privilege(r.oid,'public."AuditEntry"','SELECT,INSERT'))
    OR (rolname=$3 AND NOT (has_table_privilege(r.oid,'public."AuditEntry"','SELECT')
      AND has_table_privilege(r.oid,'public."AuditEntry"','INSERT'))))`,
    [runtime, roles.worker.username, roles.app.username],
  );
  if (excess.rowCount)
    throw new Error("Unsafe runtime privileges on AuditEntry");
}

async function main() {
  const roles = {
    app: parseRoleUrl("APP_DATABASE_URL"),
    worker: parseRoleUrl("WORKER_DATABASE_URL"),
    migration: parseRoleUrl("MIGRATION_DATABASE_URL"),
  };
  const post = process.argv.includes("--reconcile");
  const logins = Object.values(roles);
  if (!post) logins.push(parseRoleUrl("POSTGRES_ADMIN_DATABASE_URL"));
  if (
    new Set(logins.map((role) => role.username)).size !== logins.length ||
    logins.some((role) => role.target !== roles.migration.target)
  ) {
    throw new Error(
      "Provisioning requires distinct roles on the same database",
    );
  }
  const client = new Client({
    connectionString: readRequiredEnv(
      post ? "MIGRATION_DATABASE_URL" : "POSTGRES_ADMIN_DATABASE_URL",
    ),
  });
  await client.connect();
  try {
    await client.query("begin");
    if (post) await reconcile(client, roles);
    else await bootstrap(client, roles);
    await client.query("commit");
    if (process.argv.includes("--restore-owner")) {
      process.stdout.write(roles.migration.username);
      return;
    }
    console.log(
      post ? "PostgreSQL grants reconciled." : "PostgreSQL logins provisioned.",
    );
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(
    error.code
      ? `PostgreSQL provisioning failed (${error.code})`
      : error.message,
  );
  process.exitCode = 1;
});
