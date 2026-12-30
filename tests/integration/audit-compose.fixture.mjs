import { appendFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(5);
appendFileSync("calls", `${args.join(" ")}\n`);
const id = process.env.AUDIT_TEST_CONTAINER;
if (args[0] === "exec" && id) {
  execFileSync("docker", ["exec", "-i", id, ...args.slice(3)], {
    stdio: "inherit",
  });
} else if (args[0] === "run" && id) {
  const run = (...argv) =>
    execFileSync(process.execPath, argv, {
      cwd: process.env.AUDIT_TEST_ROOT,
      stdio: "inherit",
    });
  if (args.includes("--entrypoint"))
    run(...args.slice(args.indexOf("migrate") + 1));
  else {
    run("scripts/postgres-deploy.mjs");
    run("scripts/seed-initial-admin.mjs");
  }
} else if (args.includes("run")) {
  console.error("fixture rejected predeploy");
  process.exit(1);
}
