import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  readFileSync,
  readdirSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  copyFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { Client } from "pg";

const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
const provision = "scripts/postgres-provision-roles.mjs";
const insert = `INSERT INTO "AuditEntry" (id, action, "entityType", "entityId", "actorId", "scopeId", details)
  VALUES ($1,'AUTH_LOGIN_REJECTED','LoginAttempt','attempt',$2,$3,'{}') RETURNING *`;

async function fixture(t, entry = provision) {
  const password = randomUUID();
  const id = docker(
    "run",
    "--rm",
    "-d",
    "-p",
    "127.0.0.1::5432",
    "-e",
    `POSTGRES_PASSWORD=${password}`,
    "-e",
    "POSTGRES_DB=audit_test",
    "postgres:18-alpine",
  );
  const connections = [];
  t.after(async () => {
    try {
      await Promise.all(connections.map((db) => db.end()));
    } finally {
      docker("rm", "-fv", id);
    }
  });
  const host = docker("port", id, "5432/tcp");
  assert.match(host, /^127\.0\.0\.1:\d+$/);
  const url = (role, secret = randomUUID()) => {
    const value = new URL(`postgresql://${host}/audit_test`);
    value.username = role;
    value.password = secret;
    return value.href;
  };
  const env = {
    ...process.env,
    DOTENV_CONFIG_PATH: "tests/unused-audit-fixture",
    POSTGRES_ADMIN_DATABASE_URL: url("postgres", password),
    APP_DATABASE_URL: url("audit_app"),
    WORKER_DATABASE_URL: url("audit_worker"),
    MIGRATION_DATABASE_URL: url("audit_owner"),
  };
  env.DATABASE_URL = env.MIGRATION_DATABASE_URL;
  async function connect(connectionString) {
    const db = new Client({ connectionString });
    await db.connect();
    connections.push(db);
    return db;
  }
  let admin;
  for (let attempt = 0; ; attempt++) {
    try {
      admin = await connect(env.POSTGRES_ADMIN_DATABASE_URL);
      break;
    } catch (error) {
      if (attempt >= 60) throw error;
      await delay(500);
    }
  }
  const node = (...args) =>
    execFileSync(process.execPath, args, { env, stdio: "pipe" });
  if (!entry) return { admin, env, node, id, connect };
  node(entry);
  return {
    node,
    admin,
    owner: await connect(env.MIGRATION_DATABASE_URL),
    app: await connect(env.APP_DATABASE_URL),
    worker: await connect(env.WORKER_DATABASE_URL),
  };
}

async function seed(app) {
  await app.query(`INSERT INTO "User" (id,email,name,"authMethod","updatedAt") VALUES ('actor','audit@example.com','Test','LOCAL',now());
    INSERT INTO "Scope" (id,name,code,"updatedAt") VALUES ('scope','Scope','scope',now())`);
  return (await app.query(insert, ["known", "actor", "scope"])).rows;
}

async function verify({ app, worker, owner }, original) {
  const history = () =>
    app.query(`SELECT * FROM "AuditEntry" WHERE id='known'`);
  assert.deepEqual((await history()).rows, original);
  assert.equal(
    (await app.query(insert, ["anonymous", null, null])).rows[0].actorId,
    null,
  );
  await app.query(
    `INSERT INTO "BackgroundJob" (id,"jobType",payload,"updatedAt") VALUES ('job','test','{}',now())`,
  );
  assert.equal(
    (
      await worker.query(
        `UPDATE "BackgroundJob" SET result='ok' WHERE id='job' RETURNING id`,
      )
    ).rowCount,
    1,
  );
  await assert.rejects(worker.query('SELECT * FROM "AuditEntry"'), {
    code: "42501",
  });
  await assert.rejects(
    worker.query(insert.replace(" RETURNING *", ""), ["worker", null, null]),
    {
      code: "42501",
    },
  );
  for (const db of [app, worker]) {
    for (const statement of [
      `UPDATE "AuditEntry" SET details='changed'`,
      `DELETE FROM "AuditEntry"`,
      `TRUNCATE "AuditEntry"`,
      `ALTER TABLE "AuditEntry" ADD COLUMN extra text`,
      `DROP TABLE "AuditEntry"`,
    ]) {
      await assert.rejects(db.query(statement), { code: "42501" }, statement);
    }
  }
  for (const table of ['"User"', '"Scope"']) {
    await assert.rejects(app.query(`UPDATE ${table} SET id='changed'`), {
      code: "23001",
    });
    await assert.rejects(app.query(`DELETE FROM ${table}`), { code: "23001" });
  }
  assert.deepEqual((await history()).rows, original);
  await owner.query("CREATE TABLE future_table (id int)");
  await assert.rejects(app.query("UPDATE future_table SET id=2"), {
    code: "42501",
  });
  await assert.rejects(app.query("SELECT * FROM future_table"), {
    code: "42501",
  });
}

test("fresh migration permits appends but protects history from both runtime logins", async (t) => {
  const db = await fixture(t, "scripts/postgres-deploy.mjs");
  await verify(db, await seed(db.app));
});

test("upgrade and repeated provisioning preserve pre-existing events and remove legacy grants", async (t) => {
  const db = await fixture(t);
  await db.owner.query(
    "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO audit_app",
  );
  await db.owner.query(
    "ALTER DEFAULT PRIVILEGES GRANT UPDATE ON TABLES TO audit_app",
  );
  const root = "prisma/migrations";
  const directories = readdirSync(root)
    .filter((name) => /^\d/.test(name))
    .sort();
  const apply = (name) =>
    db.owner.query(readFileSync(`${root}/${name}/migration.sql`, "utf8"));
  const boundary = "20261230000000_restrict_audit_parents";
  for (const name of directories.filter((name) => name < boundary))
    await apply(name);
  const original = await seed(db.app);
  assert.equal(
    (await db.app.query('UPDATE "AuditEntry" SET details=details')).rowCount,
    1,
  );
  for (const name of directories.filter((name) => name >= boundary))
    await apply(name);
  await db.owner.query('GRANT ALL ON "AuditEntry" TO PUBLIC, audit_worker');
  db.node(provision, "--reconcile");
  db.node(provision);
  db.node(provision, "--reconcile");
  await verify(db, original);
  await db.admin.query(
    'CREATE ROLE inherited_writer; GRANT UPDATE(details) ON "AuditEntry" TO inherited_writer; GRANT inherited_writer TO audit_app',
  );
  assert.throws(() => db.node(provision, "--reconcile"), /unsafe runtime/i);
  await db.admin.query(
    'REVOKE inherited_writer FROM audit_app; ALTER TABLE "AuditEntry" OWNER TO audit_app',
  );
  assert.throws(() => db.node(provision, "--reconcile"), /ownership/i);
});

// Exercise the real shell entry points without binding any developer Compose
// project. Dispatch database commands only to this fixture's container.
function shellFixture(t) {
  const cwd = mkdtempSync(resolve(".audit-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(`${cwd}/scripts`);
  for (const file of ["deploy.sh", "restore-postgres.sh", "backup-postgres.sh"])
    copyFileSync(`scripts/${file}`, `${cwd}/scripts/${file}`);
  copyFileSync(
    "tests/integration/audit-compose.fixture.mjs",
    `${cwd}/scripts/docker-compose.mjs`,
  );
  return cwd;
}

test("failed predeploy stops before backup retention and CLI publication", (t) => {
  const cwd = shellFixture(t);
  assert.throws(
    () =>
      execFileSync("sh", ["scripts/deploy.sh"], {
        cwd,
        env: {
          ...process.env,
          AUDIT_TEST_CONTAINER: "",
          BACKUP_DIR: "./backups",
          APP_VERSION: "test",
          CLI_RELEASES_BUILD_DURING_DEPLOY: "false",
          CLI_RELEASES_SOURCE_DIR: "",
        },
        stdio: "pipe",
      }),
    (error) => {
      assert.match(error.message, /fixture rejected predeploy/);
      assert.doesNotMatch(
        error.stdout.toString(),
        /CLI release artifacts|Pre-deploy PostgreSQL backup/,
      );
      return true;
    },
  );
  const calls = readFileSync(`${cwd}/calls`, "utf8");
  assert.match(
    calls,
    /run --rm --entrypoint node migrate scripts\/prisma-predeploy-check.js/,
  );
  assert.doesNotMatch(calls, /pg_dump/);
});

test("Compose setup points to a complete four-login example", (t) => {
  const cwd = shellFixture(t);
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [resolve("scripts/docker-compose.mjs"), "config", "--quiet"],
        { cwd, stdio: "pipe" },
      ),
    /docs\/docker-setup.md/,
  );
  const text = readFileSync("docs/docker-setup.md", "utf8").replaceAll(
    "\r",
    "",
  );
  const sample = text.split("```dotenv\n")[1].split("```")[0];
  const settings = Object.fromEntries(
    sample
      .trim()
      .split("\n")
      .map((line) => line.split("=")),
  );
  copyFileSync("docker-compose.yml", `${cwd}/docker-compose.yml`);
  const { services } = JSON.parse(
    execFileSync(
      "docker",
      [
        "compose",
        "-p",
        "auditsetup",
        "-f",
        "docker-compose.yml",
        "config",
        "--format",
        "json",
      ],
      {
        cwd,
        env: { ...process.env, ...settings, COMPOSE_DISABLE_ENV_FILE: "1" },
        encoding: "utf8",
      },
    ),
  );
  const migration = services.migrate.environment;
  const urls = ["POSTGRES_ADMIN", "MIGRATION", "APP", "WORKER"].map(
    (name) => new URL(migration[`${name}_DATABASE_URL`]),
  );
  assert.equal(new Set(urls.map((url) => url.username)).size, 4);
  assert.equal(new Set(urls.map((url) => url.password)).size, 4);
  for (const url of urls)
    assert.equal(
      `${url.host}${url.pathname}`,
      `postgres:5432/${settings.POSTGRES_DB}`,
    );
  assert.equal(urls[0].username, settings.POSTGRES_USER);
  assert.equal(urls[0].password, settings.POSTGRES_PASSWORD);
  assert.equal(
    services.app.environment.DATABASE_URL,
    settings.APP_DATABASE_URL,
  );
  assert.equal(
    services.worker.environment.DATABASE_URL,
    settings.WORKER_DATABASE_URL,
  );
  assert.match(services.migrate.command.join(" "), /postgres-deploy.mjs/);
  for (const runtime of [services.app, services.worker]) {
    assert.equal(
      runtime.depends_on.migrate.condition,
      "service_completed_successfully",
    );
    assert.equal(runtime.environment.POSTGRES_ADMIN_DATABASE_URL, undefined);
    assert.equal(runtime.environment.MIGRATION_DATABASE_URL, undefined);
  }
});

for (const legacy of [false, true]) {
  test(`restore ${legacy ? "legacy shared-owner" : "split-role"} archive on a fresh PostgreSQL cluster`, async (t) => {
    const cwd = shellFixture(t);
    const source = await fixture(t, null);
    if (legacy) {
      source.env.MIGRATION_DATABASE_URL =
        source.env.POSTGRES_ADMIN_DATABASE_URL;
      source.node(
        "node_modules/prisma/build/index.js",
        "migrate",
        "deploy",
        "--config",
        "prisma.config.ts",
      );
    } else source.node("scripts/postgres-deploy.mjs");
    await source.admin.query(insert, ["restored", null, null]);
    const dump = execFileSync("docker", [
      "exec",
      source.id,
      "pg_dump",
      "-U",
      "postgres",
      "-Fc",
      "audit_test",
    ]);
    writeFileSync(`${cwd}/test.dump`, dump);
    const target = await fixture(t, null);
    execFileSync("sh", ["scripts/restore-postgres.sh", "test.dump"], {
      cwd,
      stdio: "pipe",
      env: {
        ...target.env,
        AUDIT_TEST_ROOT: process.cwd(),
        AUDIT_TEST_CONTAINER: target.id,
        RESTORE_CONFIRM: "restore",
        RESTORE_LEGACY: String(legacy),
        SKIP_PRE_RESTORE_BACKUP: "true",
        RESTORE_RESTART_SERVICES: "false",
        POSTGRES_USER: "postgres",
        POSTGRES_DB: "audit_test",
        BACKUP_FILE: "",
        INITIAL_ADMIN_EMAIL: "test@example.org",
        INITIAL_ADMIN_PASSWORD: `Aa1${randomUUID()}`,
      },
    });
    const app = await target.connect(target.env.APP_DATABASE_URL);
    assert.equal(
      (await app.query(`SELECT id FROM "AuditEntry" WHERE id='restored'`))
        .rowCount,
      1,
    );
    assert.equal(
      (
        await app.query(
          `SELECT tableowner FROM pg_tables WHERE tablename='AuditEntry'`,
        )
      ).rows[0].tableowner,
      "audit_owner",
    );
    await assert.rejects(app.query('DELETE FROM "AuditEntry"'), {
      code: "42501",
    });
    assert.equal((await app.query('SELECT id FROM "User"')).rowCount, 1);
  });
}
