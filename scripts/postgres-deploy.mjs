import { execFileSync } from "node:child_process";

// Both production targets must finish permission reconciliation before seeding
// or releasing a runtime. Run Prisma's local JS entry point on Windows and Linux.
function run(...args) {
  execFileSync(process.execPath, args, { stdio: "inherit" });
}

const provision = "scripts/postgres-provision-roles.mjs";
run(provision);
run("scripts/prisma-predeploy-check.js");
run(
  "node_modules/prisma/build/index.js",
  "migrate",
  "deploy",
  "--config",
  "prisma.config.ts",
);
run(provision, "--reconcile");
